/* ==========================================================
   WorkShow GH - firebase.js (complete, free version)
   Firebase = sign in + database.  Cloudinary = videos and photos.
   ========================================================== */

// ---------- 1. FIREBASE CONFIG ----------
const firebaseConfig = {
  apiKey: "AIzaSyAujhYE200bEPugcLxyW0nmFmzikEWukd4",
  authDomain: "workshow-gh.firebaseapp.com",
  projectId: "workshow-gh",
  storageBucket: "workshow-gh.firebasestorage.app",
  messagingSenderId: "522020877243",
  appId: "1:522020877243:web:a547dffd4207a0654c8a9e"
};

// ---------- 2. CLOUDINARY SETTINGS ----------
const CLOUD_NAME = "lnu7tpgg";
const UPLOAD_PRESET = "workshow_unsigned";
const MAX_VIDEO_MB = 100;          // free Cloudinary limit

// ---------- 3. START FIREBASE ----------
let auth = null, db = null;
let firebaseReady = false;

try {
  firebase.initializeApp(firebaseConfig);
  auth = firebase.auth();
  db = firebase.firestore();
    db.enablePersistence({ synchronizeTabs: true }).catch(function (err) {
    console.log("Offline cache not available:", err && err.code);
  });
  firebaseReady = true;
} catch (err) {
  console.log("Firebase error:", err);
}

// ---------- 4. SIGN IN WITH GOOGLE ----------
function friendlyLoginError(err) {
  const code = err && err.code;
  if (code === "auth/configuration-not-found" || code === "auth/operation-not-allowed") {
    return "Google sign in is not turned on yet. In Firebase open Authentication > Sign-in method > Google > Enable.";
  }
  if (code === "auth/unauthorized-domain") {
    return "This website address is not allowed yet. In Firebase open Authentication > Settings > Authorized domains and add it.";
  }
  if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request") {
    return "Sign in was cancelled.";
  }
  if (code === "auth/network-request-failed") {
    return "No internet connection.";
  }
  return (err && err.message) || "Something went wrong.";
}

// email (optional): go straight to that Google account.
// No email: Google shows the account chooser.
function loginWithGoogle(email) {
  const provider = new firebase.auth.GoogleAuthProvider();
  provider.setCustomParameters(email ? { login_hint: email } : { prompt: "select_account" });
  return auth.signInWithPopup(provider).catch(function (err) {
    // some phones block the popup: try the full-page sign in instead
    if (err.code === "auth/popup-blocked" ||
        err.code === "auth/operation-not-supported-in-this-environment") {
      return auth.signInWithRedirect(provider);
    }
    throw new Error(friendlyLoginError(err));
  });
}

function logout() {
  return auth.signOut();
}

function currentUser() {
  return auth ? auth.currentUser : null;
}

// ---------- 5. VIDEO LENGTH CHECK ----------
function getVideoDuration(file) {
  return new Promise(function (resolve, reject) {
    const url = URL.createObjectURL(file);
    const v = document.createElement("video");
    v.preload = "metadata";
    v.onloadedmetadata = function () {
      URL.revokeObjectURL(url);
      resolve(v.duration);
    };
    v.onerror = function () { reject(new Error("Cannot read this video")); };
    v.src = url;
  });
}

// ---------- 6. UPLOAD VIDEO TO CLOUDINARY (in pieces, with retries) ----------
function uploadToCloudinary(file, onProgress) {
  return new Promise(function (resolve, reject) {
    if (file.size > MAX_VIDEO_MB * 1024 * 1024) {
      reject(new Error("Video is too big. Maximum is " + MAX_VIDEO_MB + "MB. Try recording in 720p."));
      return;
    }

    const CHUNK = 6000000;                       // send in 6 MB pieces
    const total = file.size;
    const single = total <= CHUNK;               // a small video goes in one piece
    const uploadId = Date.now() + "-" + Math.random().toString(36).slice(2);
    let start = 0;

    function sendPiece(triesLeft) {
      const end = Math.min(start + CHUNK, total);
      const form = new FormData();
      form.append("file", single ? file : file.slice(start, end), file.name || "video.mp4");
      form.append("upload_preset", UPLOAD_PRESET);

      const xhr = new XMLHttpRequest();
      xhr.open("POST", "https://api.cloudinary.com/v1_1/" + CLOUD_NAME + "/video/upload");
      if (!single) {
        xhr.setRequestHeader("X-Unique-Upload-Id", uploadId);
        xhr.setRequestHeader("Content-Range", "bytes " + start + "-" + (end - 1) + "/" + total);
      }
      xhr.timeout = 180000;                      // 3 minutes per piece

      function tryAgain(message) {
        if (triesLeft > 1) {
          setTimeout(function () { sendPiece(triesLeft - 1); }, 1500);
        } else {
          reject(new Error(message));
        }
      }

      xhr.upload.onprogress = function (e) {
        if (e.lengthComputable && onProgress) {
          const sent = start + Math.min(e.loaded, end - start);
          onProgress(Math.min(100, Math.round(sent / total * 100)));
        }
      };
      xhr.onload = function () {
        let data = {};
        try { data = JSON.parse(xhr.responseText); } catch (e) {}
        if (xhr.status !== 200) {
          tryAgain((data.error && data.error.message) || "Upload failed (" + xhr.status + ")");
          return;
        }
        if (end >= total) {
          if (data.secure_url) resolve(data.secure_url);
          else reject(new Error("Upload finished but no video link came back. Try again."));
        } else {
          start = end;
          sendPiece(3);
        }
      };
      xhr.onerror = function () { tryAgain("No internet connection"); };
      xhr.ontimeout = function () { tryAgain("The connection is too slow"); };
      xhr.send(form);
    }

    sendPiece(3);
  });
}

// ---------- 7. UPLOAD + SAVE TO DATABASE ----------
// info = { title, trade, area, whatsapp, lat (optional), lng (optional) }
// ---------- 7. SAVE THE POST (the video is already uploaded) ----------
function docToVideo(doc) {
  const d = doc.data();
  d.id = doc.id;
  d.real = true;
  d.photo = "https://ui-avatars.com/api/?background=ffc800&color=000&size=200&name=" +
    encodeURIComponent(d.name || "Artisan");
  return d;
}

function withTimeout(promise, ms, message) {
  return new Promise(function (resolve, reject) {
    const t = setTimeout(function () { reject(new Error(message)); }, ms);
    promise.then(function (v) { clearTimeout(t); resolve(v); },
                 function (e) { clearTimeout(t); reject(e); });
  });
}

// one id per post, made before uploading, so a retry can never create a duplicate
function newPostId() { return db.collection("videos").doc().id; }

// info = { title, trade, area, whatsapp, lat, lng, trimStart, trimEnd, duration, thumb }
function publishPost(id, videoUrl, info) {
  const user = currentUser();
  if (!user) return Promise.reject(new Error("Please sign in first"));

  let phone = String(info.whatsapp).replace(/\D/g, "");
  if (phone.startsWith("0")) phone = "233" + phone.slice(1);

  const doc = {
    title: info.title,
    trade: info.trade,
    area: info.area,
    phone: phone,
    name: user.displayName || "Artisan",
    videoUrl: videoUrl,
    ownerId: user.uid,
    verified: false,
    likes: 0,
    views: 0,
    createdAt: firebase.firestore.FieldValue.serverTimestamp()
  };
  if (typeof info.lat === "number" && typeof info.lng === "number") {
    doc.lat = info.lat;
    doc.lng = info.lng;
  }
  if (typeof info.trimStart === "number" && typeof info.trimEnd === "number") {
    doc.trimStart = info.trimStart;           // the app plays only this part of the video
    doc.trimEnd = info.trimEnd;
    if (typeof info.duration === "number") doc.duration = info.duration;
  }
  if (info.thumb) doc.thumb = info.thumb;     // the cover picture the artisan chose

  const ref = db.collection("videos").doc(id);
  // success only counts when the SERVER confirms the post exists
  return withTimeout(ref.get({ source: "server" }), 15000,
      "Could not reach the server. Check your connection and retry.")
    .then(function (snap) {
      if (snap.exists) return snap;                      // saved earlier: never save twice
      return withTimeout(ref.set(doc), 20000,
          "Saving the post is taking too long. Check your connection and retry.")
        .then(function () { return ref.get({ source: "server" }); });
    })
    .then(docToVideo);
}

// ---------- 8. LOAD VIDEOS FOR THE FEED ----------
// ---------- 8. LOAD VIDEOS ----------
function loadVideosFromFirebase() {
  return db.collection("videos").orderBy("createdAt", "desc").limit(50).get()
    .then(function (snap) { return snap.docs.map(docToVideo); });
}

// the copy saved on this phone: shows the videos at once, even on a slow network
function loadVideosFromCache() {
  return db.collection("videos").orderBy("createdAt", "desc").limit(50).get({ source: "cache" })
    .then(function (snap) { return snap.docs.map(docToVideo); })
    .catch(function () { return []; });
}

// one page of videos for Explore
function loadVideoPage(cursor, size) {
  size = size || 20;
  let q = db.collection("videos").orderBy("createdAt", "desc").limit(size);
  if (cursor) q = q.startAfter(cursor);
  return q.get().then(function (snap) {
    return {
      items: snap.docs.map(docToVideo),
      cursor: snap.docs.length ? snap.docs[snap.docs.length - 1] : cursor,
      done: snap.docs.length < size
    };
  });
}

// ---------- 9. LIKE COUNT (+1 or -1) ----------
function changeLikeInFirebase(videoId, amount) {
  return db.collection("videos").doc(videoId).update({
    likes: firebase.firestore.FieldValue.increment(amount)
  });
}

// ---------- 10. PROFILES ----------
// upload a profile photo to Cloudinary
function uploadImage(blob) {
  return new Promise(function (resolve, reject) {
    const form = new FormData();
    form.append("file", blob, "photo.jpg");
    form.append("upload_preset", UPLOAD_PRESET);

    const xhr = new XMLHttpRequest();
    xhr.open("POST", "https://api.cloudinary.com/v1_1/" + CLOUD_NAME + "/image/upload");
    xhr.onload = function () {
      try {
        const data = JSON.parse(xhr.responseText);
        if (xhr.status === 200 && data.secure_url) resolve(data.secure_url);
        else reject(new Error((data.error && data.error.message) || "Photo upload failed"));
      } catch (e) { reject(new Error("Photo upload failed")); }
    };
    xhr.onerror = function () { reject(new Error("No internet connection")); };
    xhr.send(form);
  });
}

function saveProfile(uid, data) {
  data.updatedAt = firebase.firestore.FieldValue.serverTimestamp();
  return db.collection("profiles").doc(uid).set(data, { merge: true });
}

function loadProfiles() {
  return db.collection("profiles").limit(300).get().then(function (snap) {
    const map = {};
    snap.forEach(function (doc) { map[doc.id] = doc.data(); });
    return map;
  });
}
// ---------- 11. VIEWS AND DELETE ----------
function addViewInFirebase(videoId) {
  return db.collection("videos").doc(videoId).update({
    views: firebase.firestore.FieldValue.increment(1)
  });
}

function deletePost(videoId) {
  return withTimeout(db.collection("videos").doc(videoId).delete(), 15000,
    "No connection. Check your internet and try again.");
}

// ---------- 12. DELETE ACCOUNT ----------
function deleteMyAccount() {
  const user = currentUser();
  if (!user) return Promise.reject(new Error("Please sign in first"));

  const provider = new firebase.auth.GoogleAuthProvider();
  if (user.email) provider.setCustomParameters({ login_hint: user.email });

  // 1) Google confirms it is really you (needed before an account can be deleted)
  return user.reauthenticateWithPopup(provider).then(function () {
    // 2) find all your videos
    return db.collection("videos").where("ownerId", "==", user.uid).get();
  }).then(function (snap) {
    // 3) delete the videos and your profile together
    const batch = db.batch();
    snap.docs.forEach(function (d) { batch.delete(d.ref); });
    batch.delete(db.collection("profiles").doc(user.uid));
    return withTimeout(batch.commit(), 30000, "No connection. Check your internet and try again.");
  }).then(function () {
    // 4) finally the account itself
    return user.delete();
  }).catch(function (err) {
    const code = err && err.code;
    if (code === "auth/user-mismatch") throw new Error("Please choose the same Google account you are signed in with.");
    if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request") {
      throw new Error("Your account was not deleted. The Google window was closed.");
    }
    throw err;
  });
}
// END OF FILE
