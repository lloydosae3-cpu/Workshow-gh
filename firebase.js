/* ==========================================================
   WorkShow GH - firebase.js (free version, no card needed)
   Firebase = login + database.  Cloudinary = video storage.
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
  firebaseReady = true;
} catch (err) {
  console.log("Firebase error:", err);
}

// ---------- 4. LOGIN WITH GOOGLE ----------
function friendlyLoginError(err) {
  const code = err && err.code;
  if (code === "auth/configuration-not-found" || code === "auth/operation-not-allowed") {
    return "Google login is not turned on yet. In Firebase open Authentication > Sign-in method > Google > Enable.";
  }
  if (code === "auth/unauthorized-domain") {
    return "This website address is not allowed yet. In Firebase open Authentication > Settings > Authorized domains and add it.";
  }
  if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request") {
    return "Login was cancelled.";
  }
  if (code === "auth/network-request-failed") {
    return "No internet connection.";
  }
  return (err && err.message) || "Something went wrong.";
}

function loginWithGoogle() {
  const provider = new firebase.auth.GoogleAuthProvider();
  return auth.signInWithPopup(provider).catch(function (err) {
    // some phones block the popup: try the full-page login instead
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

// ---------- 5. VIDEO LENGTH CHECK (1 to 5 minutes) ----------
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

// ---------- 6. UPLOAD VIDEO TO CLOUDINARY ----------
function uploadToCloudinary(file, onProgress) {
  return new Promise(function (resolve, reject) {
    if (file.size > MAX_VIDEO_MB * 1024 * 1024) {
      reject(new Error("Video is too big. Maximum is " + MAX_VIDEO_MB + "MB. Try recording in 720p."));
      return;
    }
    const form = new FormData();
    form.append("file", file);
    form.append("upload_preset", UPLOAD_PRESET);

    const xhr = new XMLHttpRequest();
    xhr.open("POST", "https://api.cloudinary.com/v1_1/" + CLOUD_NAME + "/video/upload");

    xhr.upload.onprogress = function (e) {
      if (e.lengthComputable && onProgress) onProgress(Math.round(e.loaded / e.total * 100));
    };
    xhr.onload = function () {
      try {
        const data = JSON.parse(xhr.responseText);
        if (xhr.status === 200 && data.secure_url) resolve(data.secure_url);
        else reject(new Error((data.error && data.error.message) || "Upload failed"));
      } catch (e) { reject(new Error("Upload failed")); }
    };
    xhr.onerror = function () { reject(new Error("No internet connection")); };
    xhr.send(form);
  });
}

// ---------- 7. UPLOAD + SAVE TO DATABASE ----------
// info = { title, trade, area, price, whatsapp }
function uploadVideo(file, info, onProgress) {
  const user = currentUser();
  if (!user) return Promise.reject(new Error("Please login first"));

  return uploadToCloudinary(file, onProgress).then(function (videoUrl) {
    let phone = String(info.whatsapp).replace(/\D/g, "");
    if (phone.startsWith("0")) phone = "233" + phone.slice(1);

    return db.collection("videos").add({
      title: info.title,
      trade: info.trade,
      area: info.area,
      price: info.price,
      phone: phone,
      name: user.displayName || "Artisan",
      videoUrl: videoUrl,
      ownerId: user.uid,
      verified: false,
      likes: 0,
      createdAt: firebase.firestore.FieldValue.serverTimestamp()
    });
  });
}

// ---------- 8. LOAD VIDEOS FOR THE FEED ----------
function loadVideosFromFirebase() {
  return db.collection("videos").orderBy("createdAt", "desc").limit(50).get()
    .then(function (snap) {
      return snap.docs.map(function (doc) {
        const d = doc.data();
        d.id = doc.id;
        d.photo = "https://ui-avatars.com/api/?background=ffc800&color=000&size=200&name=" +
          encodeURIComponent(d.name || "Artisan");
        return d;
      });
    });
}

// ---------- 9. LIKE COUNT (+1 or -1) ----------
function changeLikeInFirebase(videoId, amount) {
  return db.collection("videos").doc(videoId).update({
    likes: firebase.firestore.FieldValue.increment(amount)
  });
}