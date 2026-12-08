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

let authIsReady = false;                 // true once Firebase has restored the saved sign-in (or found none)
let authWaiting = [];
function markAuthReady() {
  if (authIsReady) return;
  authIsReady = true;
  const list = authWaiting;
  authWaiting = [];
  list.forEach(function (fn) { try { fn(); } catch (e) { console.log(e); } });
}
// run something once we know whether you are signed in (instead of guessing "signed out")
function afterAuth(fn) { if (authIsReady) fn(); else authWaiting.push(fn); }

try {
  firebase.initializeApp(firebaseConfig);
  auth = firebase.auth();
  db = firebase.firestore();

  // use the slower but more reliable connection method (works on networks that break the normal one)
  try { db.settings({ experimentalForceLongPolling: true, merge: true }); }
  catch (e) { console.log("Firestore settings:", e); }

  db.enablePersistence({ synchronizeTabs: true }).catch(function (err) {
    console.log("Offline cache not available:", err && err.code);
  });

  // keep the sign-in saved on the phone, so it survives closing the app
  auth.setPersistence(firebase.auth.Auth.Persistence.LOCAL).catch(function (err) {
    console.log("Sign-in persistence:", err && err.code);
  });
  auth.onAuthStateChanged(markAuthReady);   // the first answer = the saved sign-in was restored (or there is none)
  setTimeout(markAuthReady, 4000);          // never wait forever
  firebaseReady = true;
} catch (err) {
  console.log("Firebase error:", err);
  markAuthReady();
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
 
// is Cloudinary reachable from this phone right now? (any answer, even an error page, means yes)
function probeCloudinary() {
  return Promise.race([
    fetch("https://api.cloudinary.com/v1_1/" + CLOUD_NAME + "/video/upload",
          { method: "GET", mode: "no-cors", cache: "no-store" })
      .then(function () { return true; }, function () { return false; }),
    new Promise(function (resolve) { setTimeout(function () { resolve(false); }, 8000); })
  ]);
}

// wait until the phone says it is online again (but never more than a minute)
function waitOnline(next) {
  if (navigator.onLine !== false) { next(); return; }
  let done = false;
  function go() {
    if (done) return;
    done = true;
    window.removeEventListener("online", go);
    next();
  }
  window.addEventListener("online", go);
  setTimeout(go, 60000);
}

// state (optional) remembers how far the upload got, so a Retry continues instead of starting again
function uploadToCloudinary(file, onProgress, state) {
  state = state || {};
  return new Promise(function (resolve, reject) {
    if (file.size > MAX_VIDEO_MB * 1024 * 1024) {
      reject(new Error("Video is too big. Maximum is " + MAX_VIDEO_MB + "MB. Try recording in 720p."));
      return;
    }

    const CHUNK = 6000000;                        // pieces of 6 MB (Cloudinary needs at least 5 MB)
    const total = file.size;
    const single = total <= CHUNK;                // a small video goes in one piece
    const pieces = single ? 1 : Math.ceil(total / CHUNK);
    const t0 = Date.now();

    function newId() { return Date.now() + "-" + Math.random().toString(36).slice(2); }
    if (!state.id) { state.id = newId(); state.start = 0; }

    function details(reason) {
      return "Details: " + reason +
        " | piece " + (Math.floor(state.start / CHUNK) + 1) + " of " + pieces +
        " | " + Math.round((Date.now() - t0) / 1000) + "s" +
        " | file " + (total / 1048576).toFixed(1) + " MB (" + (single ? "one piece" : "pieces") + ")";
    }

    // all tries used: find out WHY before telling the user
    function giveUp(reason) {
      probeCloudinary().then(function (reachable) {
        let msg;
        if (navigator.onLine === false) {
          msg = "Your phone is offline. Turn on mobile data or Wi-Fi, then tap Retry.";
        } else if (!reachable) {
          msg = "Cannot reach the video server. Your signal may be too weak or blocked. Try again, or use Wi-Fi.";
        } else {
          msg = "The upload was interrupted. Tap Retry. It continues from where it stopped.";
        }
        const err = new Error(msg);
        err.detail = details(reason) + " | phone online: " + (navigator.onLine !== false) +
          " | server reachable: " + reachable;
        reject(err);
      });
    }

    function sendPiece(triesLeft, attempt) {
      const start = state.start;
      const end = Math.min(start + CHUNK, total);
      const form = new FormData();
      form.append("file", single ? file : file.slice(start, end), file.name || "video.mp4");
      form.append("upload_preset", UPLOAD_PRESET);

      const xhr = new XMLHttpRequest();
      xhr.open("POST", "https://api.cloudinary.com/v1_1/" + CLOUD_NAME + "/video/upload");
      if (!single) {
        xhr.setRequestHeader("X-Unique-Upload-Id", state.id);
        xhr.setRequestHeader("Content-Range", "bytes " + start + "-" + (end - 1) + "/" + total);
      }
      xhr.timeout = 0;                            // no fixed limit: a slow upload may take minutes

      let lastMove = Date.now(), sentAll = false, finished = false, ticker = null;
      function stop() { finished = true; clearInterval(ticker); }

      function tryAgain(reason) {
        stop();
        if (triesLeft > 1) {
          if (attempt === 1 && typeof toast === "function") toast("Weak connection. Trying again...");
          const wait = Math.min(30000, 2000 * Math.pow(2, attempt - 1));     // 2s, 4s, 8s, 16s, 30s
          setTimeout(function () {
            waitOnline(function () { sendPiece(triesLeft - 1, attempt + 1); });
          }, wait);
        } else {
          giveUp(reason);
        }
      }

      // a piece that makes no progress for a minute is cancelled and tried again
      ticker = setInterval(function () {
        if (Date.now() - lastMove > (sentAll ? 300000 : 60000)) xhr.abort();
      }, 5000);

      xhr.upload.onprogress = function (e) {
        lastMove = Date.now();
        if (e.lengthComputable && onProgress) {
          const sent = start + Math.min(e.loaded, end - start);
          onProgress(Math.min(100, Math.round(sent / total * 100)));
        }
      };
      xhr.upload.onload = function () { sentAll = true; lastMove = Date.now(); };

      xhr.onload = function () {
        if (finished) return;
        stop();
        let data = {};
        try { data = JSON.parse(xhr.responseText); } catch (e) {}

        if (xhr.status !== 200) {
          const m = (data.error && data.error.message) || ("HTTP " + xhr.status);
          if (start > 0 && !state.restarted && xhr.status >= 400 && xhr.status < 500) {
            state.restarted = true;               // the server forgot the earlier pieces: start over once
            state.id = newId();
            state.start = 0;
            sendPiece(6, 1);
            return;
          }
          if (xhr.status >= 500 || xhr.status === 429 || xhr.status === 408) { tryAgain("server busy: " + m); return; }
          const err = new Error("The video server refused the upload: " + m);
          err.detail = details("HTTP " + xhr.status + " " + m);
          reject(err);
          return;
        }

        if (end >= total) {
          if (data.secure_url) resolve(data.secure_url);
          else reject(new Error("Upload finished but no video link came back. Tap Retry."));
        } else {
          state.start = end;                      // remember this piece arrived
          sendPiece(6, 1);
        }
      };
      xhr.onerror = function () { if (!finished) tryAgain("connection error (status " + xhr.status + ")"); };
      xhr.onabort = function () { if (!finished) tryAgain("no progress for a minute"); };
      xhr.send(form);
    }

    sendPiece(6, 1);
  });
}
// ---------- 7. UPLOAD + SAVE TO DATABASE ----------
// info = { title, trade, area, whatsapp, lat (optional), lng (optional) }
// ---------- 7. SAVE THE POST (the video is already uploaded) ----------

function withTimeout(promise, ms, message) {
  return new Promise(function (resolve, reject) {
    const t = setTimeout(function () { reject(new Error(message)); }, ms);
    promise.then(function (v) { clearTimeout(t); resolve(v); },
                 function (e) { clearTimeout(t); reject(e); });
  });
}

// one id per post, made before uploading, so a retry can never create a duplicate
function newPostId() { return db.collection("videos").doc().id; }


// a clear message for each kind of saving problem
function saveErrorMessage(err) {
  const code = err && err.code;
  const msg = (err && err.message) || "";
  if (code === "permission-denied") return "Saving was refused. Sign out, sign in again and tap Retry.";
  if (code === "unauthenticated") return "You are signed out. Sign in again and tap Retry.";
  if (code === "unavailable" || /offline|network|unavailable/i.test(msg)) {
    return "No connection to the database right now. Tap Retry when you are online.";
  }
  return msg || "Could not save the post.";
}

// if an earlier try already saved this post, it is found here (so it is never saved twice)
function postExists(id) {
  return db.collection("videos").doc(id).get()
    .then(function (snap) { return snap.exists ? snap : null; })
    .catch(function () { return null; });        // cannot check right now: carry on
}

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
    visibility: "public",
    createdAt: firebase.firestore.FieldValue.serverTimestamp()
  };
  if (typeof info.lat === "number" && typeof info.lng === "number") {
    doc.lat = info.lat;
    doc.lng = info.lng;
  }
  if (typeof info.trimStart === "number" && typeof info.trimEnd === "number") {
    doc.trimStart = info.trimStart;
    doc.trimEnd = info.trimEnd;
    if (typeof info.duration === "number") doc.duration = info.duration;
  }
  if (info.thumb) doc.thumb = info.thumb;
  if (info.ownerPhoto) doc.ownerPhoto = info.ownerPhoto;    // the creator's picture, saved with the post
  const ref = db.collection("videos").doc(id);

  // this finishes only when the server has confirmed the post is saved.
  // The same id every time means a retry can never make a second post.
  return ref.set(doc).then(function () {
    const v = Object.assign({}, doc, { id: id, real: true, createdAt: new Date() });
      v.photo = doc.ownerPhoto || (typeof avatar === "function" ? avatar(doc.name || "Artisan") : "");
    return v;
  }).catch(function (err) {
    if (err && err.code === "permission-denied") {
      // an earlier try may have saved this exact post already: check before giving up
      return postExists(id).then(function (snap) {
        if (snap && snap.data().ownerId === user.uid) return docToVideo(snap);
        throw new Error(saveErrorMessage(err));
      });
    }
    throw new Error(saveErrorMessage(err));
  });
}
// ---------- 8. LOAD VIDEOS FOR THE FEED ----------

// the profiles saved on this phone: they show the pictures at once, even before the network answers
function loadProfilesFromCache() {
  return db.collection("profiles").limit(300).get({ source: "cache" }).then(function (snap) {
    const map = {};
    snap.forEach(function (doc) { map[doc.id] = doc.data(); });
    return map;
  }).catch(function () { return {}; });
}

// the copy saved on this phone: shows the videos at once, even on a slow network
function loadVideosFromCache() {
  return db.collection("videos").orderBy("createdAt", "desc").limit(50).get({ source: "cache" })
    .then(function (snap) { return snap.docs.map(docToVideo); })
    .catch(function () { return []; });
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
  if (data.photo && !/^https:\/\//i.test(data.photo)) {
    return Promise.reject(new Error("The profile picture must be saved online first."));
  }
  data.updatedAt = firebase.firestore.FieldValue.serverTimestamp();
  return withTimeout(db.collection("profiles").doc(uid).set(data, { merge: true }), 25000,
    "Slow connection. Your change is kept on this phone and will save when you are online.");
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
// ---------- 8. LOAD VIDEOS (Firestore connection first, plain HTTPS as a backup) ----------
// make every post safe to draw, even if an old post is missing some fields
function normalizeVideo(d) {
  d.real = true;
  d.title = String(d.title || "");
  d.trade = String(d.trade || "Artisan");
  d.area = String(d.area || "");
  d.name = String(d.name || "Artisan");
  d.phone = String(d.phone || "");
  d.likes = Number(d.likes) || 0;
  d.views = Number(d.views) || 0;
  d.photo = d.ownerPhoto || (typeof avatar === "function" ? avatar(d.name) : "");
  return d;
}

function docToVideo(doc) {
  const d = doc.data();
  d.id = doc.id;
  return normalizeVideo(d);
}

// --- reading over plain HTTPS: works even when Firestore's own connection is blocked ---
function fsValue(v) {
  if (!v) return null;
  if ("stringValue" in v) return v.stringValue;
  if ("integerValue" in v) return Number(v.integerValue);
  if ("doubleValue" in v) return v.doubleValue;
  if ("booleanValue" in v) return v.booleanValue;
  if ("timestampValue" in v) return v.timestampValue;
  if ("mapValue" in v) {
    const o = {}, f = v.mapValue.fields || {};
    Object.keys(f).forEach(function (k) { o[k] = fsValue(f[k]); });
    return o;
  }
  if ("arrayValue" in v) return (v.arrayValue.values || []).map(fsValue);
  return null;
}

function restDoc(doc) {
  const f = doc.fields || {}, d = {};
  Object.keys(f).forEach(function (k) { d[k] = fsValue(f[k]); });
  d.id = String(doc.name || "").split("/").pop();
  return d;
}

function restUrl(collection, size, token, order) {
  return "https://firestore.googleapis.com/v1/projects/" + firebaseConfig.projectId +
    "/databases/(default)/documents/" + collection + "?pageSize=" + size +
    (order ? "&orderBy=" + encodeURIComponent(order) : "") +
    (token ? "&pageToken=" + encodeURIComponent(token) : "") +
    "&key=" + firebaseConfig.apiKey;
}

function restGet(url) {
  return fetch(url, { cache: "no-store" }).then(function (r) {
    return r.json().catch(function () { return {}; }).then(function (j) {
      if (!r.ok) {
        const e = new Error((j.error && j.error.message) || ("HTTP " + r.status));
        e.code = String((j.error && j.error.status) || r.status).toLowerCase().replace(/_/g, "-");
        throw e;
      }
      return j;
    });
  });
}

function restPage(token, size) {
  return restGet(restUrl("videos", size, token, "createdAt desc")).then(function (j) {
    return {
      items: (j.documents || []).map(function (d) { return normalizeVideo(restDoc(d)); })
        .filter(function (v) { return v.videoUrl; }),
      cursor: { restToken: j.nextPageToken || "" },
      done: !j.nextPageToken
    };
  });
}

function loadVideosViaRest(size) {
  return restPage("", size || 50).then(function (p) { return p.items; });
}

function loadProfilesViaRest() {
  return restGet(restUrl("profiles", 300, "", "")).then(function (j) {
    const map = {};
    (j.documents || []).forEach(function (d) { const o = restDoc(d); map[o.id] = o; });
    return map;
  });
}

function loadVideosFromFirebase() {
  return db.collection("videos").orderBy("createdAt", "desc").limit(50).get({ source: "server" })
    .then(function (snap) {
      return snap.docs.map(docToVideo).filter(function (v) { return v.videoUrl; });
    })
    .catch(function (sdkErr) {
      console.log("Firestore connection failed, reading over plain HTTPS:", sdkErr);
      return loadVideosViaRest(50).catch(function () { throw sdkErr; });
    });
}

function loadProfiles() {
  return db.collection("profiles").limit(300).get({ source: "server" }).then(function (snap) {
    const map = {};
    snap.forEach(function (doc) { map[doc.id] = doc.data(); });
    return map;
  }).catch(function (err) {
    return loadProfilesViaRest().catch(function () { throw err; });
  });
}

// one page of videos for Explore
function loadVideoPage(cursor, size) {
  size = size || 20;
  if (cursor && cursor.restToken !== undefined) return restPage(cursor.restToken, size);
  let q = db.collection("videos").orderBy("createdAt", "desc").limit(size);
  if (cursor) q = q.startAfter(cursor);
  return q.get({ source: "server" }).then(function (snap) {
    return {
      items: snap.docs.map(docToVideo).filter(function (v) { return v.videoUrl; }),
      cursor: snap.docs.length ? snap.docs[snap.docs.length - 1] : cursor,
      done: snap.docs.length < size
    };
  }).catch(function (err) {
    if (cursor) throw err;                  // already started with the normal connection
    return restPage("", size);              // first page: read over plain HTTPS instead
  });
}

// ---------- 13. CONNECTION CHECK (tap the logo 5 times) ----------
function runDiagnostics() {
  const lines = [];
  const add = function (t) { lines.push(t); };
  const user = currentUser();
  add("Online: " + (navigator.onLine !== false) + " | Signed in: " + (user ? "yes" : "no"));

  // 1) what the shared database really holds, read over plain HTTPS
  let first = null;
  return loadVideosViaRest(100).then(function (list) {
    add("SERVER (plain HTTPS): " + list.length + " video(s)");
    const owners = {};
    list.forEach(function (v) { const k = String(v.ownerId || "?").slice(0, 6); owners[k] = (owners[k] || 0) + 1; });
    add("Owners: " + (Object.keys(owners).map(function (k) { return k + " x" + owners[k]; }).join(", ") || "none"));
    list.slice(0, 3).forEach(function (v) { add(" - " + v.title.slice(0, 22) + " (" + v.trade + ")"); });
    first = list[0] || null;
  }).catch(function (e) {
    add("SERVER (plain HTTPS) failed: " + (e.code || "") + " " + e.message);
  }).then(function () {
    // 2) is the first video file reachable?
    if (!first) return;
    return fetch(first.videoUrl, { headers: { Range: "bytes=0-1" } }).then(function (r) {
      add("First video file: " + (r.ok ? "reachable" : "HTTP " + r.status));
    }).catch(function () { add("First video file: could not check"); });
  }).then(function () {
    // 3) the normal Firestore connection
    return db.collection("videos").orderBy("createdAt", "desc").limit(100).get({ source: "server" })
      .then(function (snap) { add("SDK from server: " + snap.size + " video(s)"); })
      .catch(function (e) { add("SDK from server failed: " + (e.code || "") + " " + e.message); });
  }).then(function () {
    // 4) posts that exist only on this phone
    return db.collection("videos").get({ source: "cache" }).then(function (snap) {
      let pending = 0;
      snap.forEach(function (d) { if (d.metadata.hasPendingWrites) pending++; });
      add("On this phone: " + snap.size + " | only on this phone, not saved to the server: " + pending);
    }).catch(function () { add("Phone copy: not available"); });
  }).then(function () {
    return withTimeout(db.waitForPendingWrites(), 10000, "timeout").then(
      function () { add("Waiting saves: all sent to the server"); },
      function () { add("Waiting saves: still waiting for the server"); });
  }).then(function () { return lines.join("\n"); });
}
// END OF FILE
