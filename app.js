/* ==========================================================
   WorkShow GH - app.js (complete)  -  PART 1 of 3
   ========================================================== */

// ---------- 0. SETTINGS ----------
const MIN_SECONDS = 15;          // shortest video that can be posted
const MAX_SECONDS = 180;         // longest video that can be posted: 3 minutes

// ---------- 1. PICTURES THAT NEED NO INTERNET (so they can never "disappear") ----------
const DEFAULT_AVATAR = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="#ffc800"/><circle cx="50" cy="38" r="18" fill="#000"/><path d="M14 92c4-24 20-34 36-34s32 10 36 34z" fill="#000"/></svg>');

function avatar(name) {
  const letter = String(name || "").trim().charAt(0).toUpperCase();
  if (!letter) return DEFAULT_AVATAR;
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="#ffc800"/><text x="50" y="50" dy=".35em" text-anchor="middle" font-family="Arial, sans-serif" font-size="46" font-weight="700" fill="#000">' + esc(letter) + '</text></svg>';
  return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
}

// ---------- 2. STATE (everything the app remembers while it is open) ----------
let videos = [];              // the list Home shows (real posts from the shared database)
let currentCat = "All";
let searchText = "";
let profileKey = null;        // who we are looking at (owner id or phone)
let soundOn = false;          // turns on after your first tap
let nearOn = false;           // "Near me" switch
let myLoc = null;             // the customer's location (stays on their phone)
let postLoc = null;           // the artisan's location when posting
let profiles = {};            // saved profiles: name, photo, bio...
let upload = null;            // the video that is uploading right now
let feedOverride = null;      // set when a video is opened from Explore
let shownIds = "";            // which videos Home is showing
let wakeLock = null;
let toastTimer = null;
let refreshing = false;
let postDraft = null;         // the video chosen on the Post page (with its trim and cover)
let ed = null;                // the video editor while it is open
let menuVideoId = null;       // the video the 3-dots menu is about
let feedLoaded = false;       // true once the first load has finished
let feedError = "";           // why the last load failed (empty when it worked)

// Explore
let exploreItems = [], exploreCursor = null, exploreDone = false;
let exploreLoading = false, exploreError = false;
let explorePages = 0, exploreLoadedAt = 0, exploreShown = 0;
let exploreCat = "All", exploreText = "";

function loadList(key) {
  try { return JSON.parse(localStorage.getItem(key)) || []; }
  catch (e) { return []; }
}
function saveList(key, list) {
  try { localStorage.setItem(key, JSON.stringify(list)); } catch (e) {}
}
let likedIds = loadList("ws_likes");
let savedIds = loadList("ws_saves");
let viewedIds = loadList("ws_viewed");   // videos this phone already counted a view for

// ---------- 3. HELPERS ----------
function $(id) { return document.getElementById(id); }

function on(id, eventName, fn) {          // safe: does nothing if the element is missing
  const el = $(id);
  if (el) el.addEventListener(eventName, fn);
}

// the saved sign-in is restored by Firebase a moment after the app opens.
// Until then we must not treat you as "signed out".
function authPending() { return typeof authIsReady !== "undefined" && !authIsReady; }
function whenAuth(fn) { if (typeof afterAuth === "function") afterAuth(fn); else fn(); }

// ---------- 3b. SETUP CHECK: tells you if index.html or firebase.js is an old version ----------
(function checkSetup() {
  const needIds = [
    "feed", "feedEmpty", "pullIndicator", "topbar", "backExplore",
    "page-explore", "exploreInput", "exploreSearchBtn", "exploreCats", "exploreGrid",
    "colA", "colB", "exploreMsg", "exploreMore",
    "uploadChip", "uploadThumb", "uploadPct", "ringFg", "uploadBox", "uploadErr",
    "btnRetryUpload", "btnDiscardUpload", "toast", "toastText", "toastBtn",
    "vidMenu", "menuSave", "menuDelete", "confirmBox", "btnConfirmDelete", "btnCancelDelete",
    "delAccBox", "btnConfirmDelAcc", "btnCancelDelAcc", "rowDelete",
    "postBox", "postBoxEmpty", "postPreview", "postBadge", "postEditHint", "postChange", "postFile",
    "editor", "edVideo", "edStage", "edPlay", "edTimeline", "edFrames", "edDimL", "edDimR",
    "edSel", "edHL", "edHR", "edHead", "edInfo", "edNext", "edAdjust", "edBack",
    "edCover", "edCoverRow", "edCoverDone"
  ];
  const needFns = [
    "publishPost", "newPostId", "postExists", "loadVideoPage", "loadVideosFromCache",
    "loadVideosFromFirebase", "loadProfilesFromCache", "uploadToCloudinary", "uploadImage",
    "saveProfile", "loadProfiles", "changeLikeInFirebase", "addViewInFirebase", "deletePost",
    "deleteMyAccount", "afterAuth"
  ];
  const missingIds = needIds.filter(function (id) { return !document.getElementById(id); });
  const missingFns = needFns.filter(function (n) { return typeof window[n] !== "function"; });
  if (!missingIds.length && !missingFns.length) return;

  const d = document.createElement("div");
  d.style.cssText = "position:fixed;left:0;right:0;top:0;z-index:2000;background:#b00020;color:#fff;padding:10px;font-size:12px;line-height:1.4";
  d.textContent =
    (missingIds.length ? "index.html is missing: " + missingIds.join(", ") + ". " : "") +
    (missingFns.length ? "firebase.js is an old version, missing: " + missingFns.join(", ") + "." : "");
  document.body.appendChild(d);
})();

// the splash fades out, then is removed so its videos stop playing
function hideSplash() {
  const s = $("splash");
  if (s) {
    s.className = "hide";
    setTimeout(function () { if (s.parentNode) s.parentNode.removeChild(s); }, 600);
  }
}
setTimeout(hideSplash, window.SPLASH_MS || 5000);
on("splash", "click", hideSplash);        // a tap or the Skip button ends it sooner

function esc(text) {
  return String(text).replace(/[&<>"']/g, function (c) {
    return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
  });
}

function cleanPhone(num) {
  let p = String(num).replace(/\D/g, "");
  if (p.startsWith("0")) p = "233" + p.slice(1);
  return p;
}

function whatsappLink(v) {
  const msg = "Hi, I saw your video on WorkShow GH, I need a " + v.trade.toLowerCase();
  return "https://wa.me/" + cleanPhone(v.phone) + "?text=" + encodeURIComponent(msg);
}

function ownerKey(v) { return v.ownerId || v.phone; }

function isLiked(id) { return likedIds.includes(id); }

function likeCount(v) {
  return v.real ? v.likes : v.likes + (isLiked(v.id) ? 1 : 0);
}

function findVideo(id) {
  return videos.find(function (x) { return x.id === id; }) ||
         exploreItems.find(function (x) { return x.id === id; }) || null;
}

// makes #hashtags yellow and tappable
function captionHTML(text) {
  return String(text).split(/(#[A-Za-z0-9_]+)/).map(function (part) {
    if (/^#[A-Za-z0-9_]+$/.test(part)) {
      return '<span class="hashtag" data-tag="' + esc(part.slice(1)) + '">' + esc(part) + "</span>";
    }
    return esc(part);
  }).join("");
}

function distanceKm(lat1, lon1, lat2, lon2) {
  const R = 6371;
  const toRad = function (x) { return x * Math.PI / 180; };
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
            Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
            Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return 2 * R * Math.asin(Math.sqrt(a));
}

function formatKm(km) {
  if (km < 1) return "Under 1 km away";
  return (km < 10 ? km.toFixed(1) : Math.round(km)) + " km away";
}

// 475 -> 475, 1000 -> 1K, 1200 -> 1.2K, 2000000 -> 2M
function formatCount(n) {
  n = Math.max(0, Math.floor(n || 0));
  function one(x) { return (Math.floor(x * 10) / 10).toFixed(1).replace(/\.0$/, ""); }
  if (n >= 1000000) return one(n / 1000000) + "M";
  if (n >= 1000) return one(n / 1000) + "K";
  return String(n);
}

function viewsText(n) {
  n = Math.max(0, Math.floor(n || 0));
  return n === 1 ? "1 view" : formatCount(n) + " views";
}

function fmtTime(s) {
  s = Math.max(0, Math.round(s));
  return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
}

function round1(n) { return Math.round(n * 10) / 10; }

// the message bar above the bottom menu. type: "success", "error" or nothing
function toast(text, btnText, onBtn, type) {
  const t = $("toast");
  if (!t) return;
  const icon = type === "success" ? "✓ " : type === "error" ? "✕ " : "";
  $("toastText").textContent = icon + text;
  const b = $("toastBtn");
  b.classList.toggle("hidden", !btnText);
  b.textContent = btnText || "";
  b.onclick = function () { t.classList.add("hidden"); if (onBtn) onBtn(); };
  t.className = "toast" + (type ? " " + type : "");      // also makes it visible
  clearTimeout(toastTimer);
  toastTimer = setTimeout(function () { t.classList.add("hidden"); }, type === "error" ? 10000 : 6000);
}

// ---------- 4. FILTER (category + search + near me) ----------
function getFiltered() {
  if (feedOverride) return feedOverride.slice();     // opened from Explore: swipe through those videos

  const skip = ["in", "at", "near"];
  const words = searchText.toLowerCase().split(/\s+/)
    .filter(function (w) { return w && !skip.includes(w); });

  // every public video from every creator. Nothing here depends on who is signed in.
  const list = videos.filter(function (v) {
    if (v.hidden === true || v.visibility === "private") return false;
    if (currentCat !== "All" && !v.trade.toLowerCase().includes(currentCat.toLowerCase())) return false;
    const text = (v.trade + " " + v.area + " " + v.name + " " + v.title).toLowerCase();
    return words.every(function (w) { return text.includes(w); });
  });

  // work out how far each video is, then put the closest first
  list.forEach(function (v) {
    const hasPlace = typeof v.lat === "number" && typeof v.lng === "number";
    v.km = (nearOn && myLoc && hasPlace) ? distanceKm(myLoc.lat, myLoc.lng, v.lat, v.lng) : null;
  });
  if (nearOn && myLoc) {
    list.sort(function (a, b) {
      if (a.km === null && b.km === null) return 0;
      if (a.km === null) return 1;
      if (b.km === null) return -1;
      return a.km - b.km;
    });
  }
  return list;
}

// ---------- 5. LOAD VIDEOS (saved copy first, then the shared database) ----------
function mergeProfiles(map) {                     // never replaces what we know with less
  if (map) profiles = Object.assign({}, profiles, map);
}

function applyProfileTo(v) {
  const p = profiles[v.ownerId];
  if (p) {
    if (p.name) v.name = p.name;
    if (p.photo) v.photo = p.photo;
  }
}

// put the saved profile pictures on what is already on screen (no redraw)
function updateAvatars() {
  document.querySelectorAll(".video-card").forEach(function (card) {
    const v = findVideo(card.dataset.id);
    const img = card.querySelector(".avatar-btn");
    if (v && img) {
      applyProfileTo(v);
      if (v.photo && img.getAttribute("src") !== v.photo) img.src = v.photo;
    }
  });
  document.querySelectorAll(".ecard").forEach(function (card) {
    const v = findVideo(card.dataset.id);
    const img = card.querySelector(".eavatar");
    if (v && img) {
      applyProfileTo(v);
      if (v.photo && img.getAttribute("src") !== v.photo) img.src = v.photo;
    }
  });
}

function loadErrorMessage(err) {
  const code = err && err.code;
  const msg = (err && err.message) || "";
  if (code === "permission-denied") return "The database refused to share the videos. The Firestore rules must be published again.";
  if (code === "unavailable" || /offline|unavailable|network/i.test(msg)) return "Cannot reach the video database. Check your connection and try again.";
  return "Could not load the videos (" + (code || "error") + ").";
}

function showRealVideos(list) {
  list.forEach(function (v) { v.real = true; applyProfileTo(v); });
  videos = list;
  const ids = list.map(function (v) { return v.id; }).join(",");
  if (ids !== shownIds) {                // only redraw when something changed
    shownIds = ids;
    if (!feedOverride) renderFeed();
  }
  if ($("page-profile").classList.contains("active")) renderProfile();
}

function loadVideos(keepFeed) {
  if (!keepFeed) {
    shownIds = "";
    videos = [];
    renderFeed();
  }
  if (!firebaseReady) { feedLoaded = true; updateFeedEmpty(); return Promise.resolve(); }

  // 1) what this phone saved last time shows at once, with the saved profile pictures
  const fromCache = keepFeed ? Promise.resolve([[], {}])
    : Promise.resolve().then(function () {
        return Promise.all([loadVideosFromCache(), loadProfilesFromCache()]);
      }).catch(function () { return [[], {}]; });

  return fromCache.then(function (c) {
    mergeProfiles(c[1]);
    if (c[0].length) showRealVideos(c[0]);
    // 2) then the newest public videos from the shared database, straight from the SERVER
    return Promise.all([
      loadVideosFromFirebase(),
      loadProfiles().catch(function () { return null; })
    ]);
  }).then(function (r) {
    mergeProfiles(r[1]);
    feedError = "";
    showRealVideos(r[0]);
    updateAvatars();
    feedLoaded = true;
    updateFeedEmpty();
  }).catch(function (err) {
    const details = (err && err.code ? err.code + ": " : "") +
  (err && err.message ? err.message : String(err));

console.log("Could not load videos:", details);
feedError = details;
    feedLoaded = true;
    updateFeedEmpty();
    toast(feedError, "Retry", function () { loadVideos(true); }, "error");
  });
}

// ---------- 6. THE FEED ----------
// a trimmed post only plays between its start and end time
function trimOf(vid) {
  const s = parseFloat(vid.dataset.start), e = parseFloat(vid.dataset.end);
  return (isFinite(s) && isFinite(e) && e > s) ? { s: s, e: e } : null;
}
function fixTrim(vid) {
  const t = trimOf(vid);
  if (t && (vid.currentTime < t.s - 0.3 || vid.currentTime >= t.e)) vid.currentTime = t.s;
}
function setupTrim(vid) {
  if (!trimOf(vid)) return;
  vid.addEventListener("loadedmetadata", function () { fixTrim(vid); });
  vid.addEventListener("timeupdate", function () { fixTrim(vid); });
}

function cardHTML(v) {
  const liked = isLiked(v.id);
  const saved = savedIds.includes(v.id);
  const heart = '<svg viewBox="0 0 24 24" width="38" height="38" fill="currentColor"><path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/></svg>';
  const mark = '<svg viewBox="0 0 24 24" width="38" height="38" fill="currentColor"><path d="M17 3H7c-1.1 0-1.99.9-1.99 2L5 21l7-3 7 3V5c0-1.1-.9-2-2-2z"/></svg>';
  const shareIcon = '<svg viewBox="0 0 24 24" width="36" height="36" fill="currentColor"><path d="M18 16.08c-.76 0-1.44.3-1.96.77L8.91 12.7c.05-.23.09-.46.09-.7s-.04-.47-.09-.7l7.05-4.11c.54.5 1.25.81 2.04.81 1.66 0 3-1.34 3-3s-1.34-3-3-3-3 1.34-3 3c0 .24.04.47.09.7L8.04 9.81C7.5 9.31 6.79 9 6 9c-1.66 0-3 1.34-3 3s1.34 3 3 3c.79 0 1.5-.31 2.04-.81l7.12 4.16c-.05.21-.08.43-.08.65 0 1.61 1.31 2.92 2.92 2.92 1.61 0 2.92-1.31 2.92-2.92s-1.31-2.92-2.92-2.92z"/></svg>';
  const far = (v.km !== null && v.km !== undefined) ? " &nbsp;•&nbsp; " + formatKm(v.km) : "";

  const hasTrim = typeof v.trimStart === "number" && typeof v.trimEnd === "number" && v.trimEnd > v.trimStart;
  const trimAttr = hasTrim ? ' data-start="' + v.trimStart + '" data-end="' + v.trimEnd + '"' : "";
  const frag = hasTrim ? "#t=" + v.trimStart : "";
  const poster = v.thumb ? ' poster="' + esc(v.thumb) + '"' : "";

  return `
  <div class="video-card" data-id="${esc(v.id)}" data-owner="${esc(ownerKey(v))}">
    <video src="${esc(v.videoUrl)}${frag}"${trimAttr}${poster} loop muted playsinline preload="metadata"></video>
    <div class="play-indicator"><svg viewBox="0 0 64 64"><circle cx="32" cy="32" r="31" fill="rgba(0,0,0,0.4)"/><path d="M25 18 L48 32 L25 46 Z" fill="#fff"/></svg></div>

    <div class="video-info">
      <span class="artisan-name">${esc(v.name)}</span>
      ${v.verified ? '<span class="badge">✔ Verified</span>' : ""}
      <br>
      <span class="trade-tag">${esc(v.trade)}</span>
      <p class="video-title">${captionHTML(v.title)}</p>
      <p class="video-meta">📍 ${esc(v.area)}${far}</p>
      <a class="btn-whatsapp" href="${whatsappLink(v)}" target="_blank" rel="noopener">
        WhatsApp
      </a>
    </div>

    <div class="side-actions">
      <img class="avatar-btn artisan-name" src="${esc(v.photo || DEFAULT_AVATAR)}" alt="" onerror="if(this.getAttribute('src')!==DEFAULT_AVATAR)this.src=DEFAULT_AVATAR">
      <button class="action-btn btn-like ${liked ? "active" : ""}">
        ${heart}<small>${formatCount(likeCount(v))}</small>
      </button>
      <button class="action-btn btn-save ${saved ? "active" : ""}">
        ${mark}<small>${saved ? "Saved" : "Save"}</small>
      </button>
      <button class="action-btn btn-share">
        ${shareIcon}<small>Share</small>
      </button>
    </div>
  </div>`;
}

// a view counts when someone watches a video for 2 seconds
function startViewTimer(vid) {
  const card = vid.closest(".video-card");
  if (!card || !firebaseReady) return;
  const id = card.dataset.id;
  const v = findVideo(id);
  if (!v || !v.real) return;
  if (viewedIds.includes(id)) return;                 // already counted on this phone
  const me = currentUser();
  if (me && v.ownerId === me.uid) return;             // your own views do not count
  clearTimeout(vid._viewTimer);
  vid._viewTimer = setTimeout(function () {
    if (vid.paused || viewedIds.includes(id)) return;
    viewedIds.push(id);
    viewedIds = viewedIds.slice(-500);
    saveList("ws_viewed", viewedIds);
    v.views = (v.views || 0) + 1;
    addViewInFirebase(id).catch(function (err) { console.log("View not counted:", err); });
  }, 2000);
}
function stopViewTimer(vid) { clearTimeout(vid._viewTimer); }

// stop every feed video, so nothing keeps playing in the background
function pauseAllFeed() {
  document.querySelectorAll("#feed video").forEach(function (v) {
    v._active = false;
    if (!v.paused) v.pause();
    stopViewTimer(v);
  });
}

// the one video that is on screen plays. Every other video is stopped first.
function playOnly(vid, card) {
  document.querySelectorAll("#feed video").forEach(function (o) {
    if (o !== vid) { o._active = false; if (!o.paused) o.pause(); stopViewTimer(o); }
  });
  vid._active = true;
  if (card) card.classList.remove("paused");
  fixTrim(vid);
  vid.muted = !soundOn;
  const p = vid.play();
  if (p && p.catch) {
    p.catch(function (err) {
      if (!vid._active || (err && err.name === "AbortError")) return;   // we scrolled away: do not restart it
      vid.muted = true;                                                 // phone blocked sound: play without it
      vid.play().catch(function () { if (vid._active && card) card.classList.add("paused"); });
    });
  }
  startViewTimer(vid);
}

// resume the video that is on screen (after another page, the editor, or coming back to the app)
function playCurrent() {
  const feed = $("feed");
  if (!$("page-feed").classList.contains("active")) return;
  const card = feed.children[Math.round(feed.scrollTop / (feed.clientHeight || 1))];
  if (!card || card.classList.contains("paused")) return;     // you paused it yourself: leave it paused
  const vid = card.querySelector("video");
  if (vid) playOnly(vid, card);
}

const observer = new IntersectionObserver(function (entries) {
  entries.forEach(function (entry) {
    const vid = entry.target;
    const card = vid.closest(".video-card");
    if (entry.isIntersecting) {
      playOnly(vid, card);
    } else {
      vid._active = false;
      vid.pause();
      stopViewTimer(vid);
      if (card) card.classList.remove("paused");
    }
  });
}, { root: $("feed"), threshold: 0.7 });

function updateFeedEmpty() {
  const has = $("feed").querySelector(".video-card") !== null;
  const filtering = currentCat !== "All" || searchText !== "" || nearOn || !!feedOverride;
  let text;
  if (!feedLoaded && firebaseReady) text = "Loading videos...";
  else if (feedError && !has) text = "Could not load the videos. Pull down or tap Retry to try again.";
  else if (filtering) text = "No videos found. Try another search.";
  else text = "No videos yet. Tap + to be the first to post.";
  $("feedEmpty").textContent = text;
  $("feedEmpty").classList.toggle("hidden", has);
}

function renderFeed() {
  pauseAllFeed();
  const list = getFiltered();
  const feed = $("feed");
    feed.innerHTML = list.map(function (v) {
    try { return cardHTML(v); }
    catch (e) { console.log("Skipped a broken post:", v && v.id, e); return ""; }   // one bad post never blanks the feed
  }).join("");
  feed.scrollTop = 0;
  updateFeedEmpty();
  feed.querySelectorAll("video").forEach(function (vid) {
    setupTrim(vid);
    observer.observe(vid);
  });
}

// ===== END OF PART 1 (paste Part 2 below this line) =====

// ==========================================================
//   PART 2 of 3
// ==========================================================

// ---------- 7. LIKE (with reaction), SAVE, SHARE ----------
function toggleInList(list, id) {
  const i = list.indexOf(id);
  if (i === -1) list.push(id); else list.splice(i, 1);
}

function refreshCard(id) {
  const v = findVideo(id);
  if (!v) return;
  document.querySelectorAll('.video-card[data-id="' + id + '"]').forEach(function (card) {
    const saved = savedIds.includes(id);
    card.querySelector(".btn-like").classList.toggle("active", isLiked(id));
    card.querySelector(".btn-like small").textContent = formatCount(likeCount(v));
    card.querySelector(".btn-save").classList.toggle("active", saved);
    card.querySelector(".btn-save small").textContent = saved ? "Saved" : "Save";
  });
}

// like reaction: workwear emojis float up from the like button
const REACTIONS = ["❤️", "🔧", "🛠️", "🔥", "⚡",];

function burstReaction(btn) {
  const card = btn.closest(".video-card");
  if (!card) return;
  const cardBox = card.getBoundingClientRect();
  const b = btn.getBoundingClientRect();
  const x = b.left - cardBox.left + b.width / 2;
  const y = b.top - cardBox.top + b.height / 2;

  for (let i = 0; i < 7; i++) {
    const s = document.createElement("span");
    s.className = "float-emoji";
    s.textContent = REACTIONS[Math.floor(Math.random() * REACTIONS.length)];
    s.style.left = x + "px";
    s.style.top = y + "px";
    s.style.fontSize = (22 + Math.random() * 16) + "px";
    s.style.setProperty("--dx", (Math.random() * 120 - 140) + "px");   // drift left, into the video
    s.style.setProperty("--rot", (Math.random() * 60 - 30) + "deg");
    s.style.animationDelay = (i * 70) + "ms";
    card.appendChild(s);
    setTimeout(function () { s.remove(); }, 1500 + i * 70);
  }

  btn.classList.remove("pop");          // restart the heart pop
  void btn.offsetWidth;
  btn.classList.add("pop");
  if (navigator.vibrate) navigator.vibrate(25);
}

function toggleLike(id) {
  // the saved account may still be restoring: wait for it instead of asking you to sign in again
  if (authPending()) { whenAuth(function () { toggleLike(id); }); return; }

  const v = findVideo(id);
  if (!v) return;

  // Likes are counted in the shared database, so liking needs an account (watching does not)
  if (v.real && firebaseReady && !currentUser()) {
    openLogin("Sign in to like this video.");
    return;
  }

  toggleInList(likedIds, id);
  saveList("ws_likes", likedIds);

  if (v.real && firebaseReady) {
    const change = isLiked(id) ? 1 : -1;
    v.likes = Math.max(0, v.likes + change);
    changeLikeInFirebase(id, change).catch(function (err) { console.log(err); });
  }
  refreshCard(id);

  if (isLiked(id)) {                    // reaction only when you like, not when you unlike
    const btn = document.querySelector('.video-card[data-id="' + id + '"] .btn-like');
    if (btn) burstReaction(btn);
  }
}

function toggleSave(id) {
  toggleInList(savedIds, id);
  saveList("ws_saves", savedIds);
  refreshCard(id);
}

// Share: opens the phone's share list (WhatsApp, Telegram, SMS...).
// If the phone can't do that, it opens WhatsApp with the message ready.
function shareVideo(id) {
  const v = findVideo(id);
  if (!v) return;
  const link = location.href.split("#")[0];
  const text = v.name + " - " + v.trade + " in " + v.area + " on WorkShow GH";

  if (navigator.share) {
    navigator.share({ title: "WorkShow GH", text: text, url: link })
      .catch(function () {});                  // you closed the share list: nothing to do
  } else {
    window.open("https://wa.me/?text=" + encodeURIComponent(text + " " + link), "_blank");
  }
}

// all taps inside the feed are handled here
$("feed").addEventListener("click", function (e) {
  const card = e.target.closest(".video-card");
  if (!card) return;
  const id = card.dataset.id;

  if (e.target.closest(".btn-like")) { toggleLike(id); return; }
  if (e.target.closest(".btn-save")) { toggleSave(id); return; }
  if (e.target.closest(".btn-share")) { shareVideo(id); return; }
  if (e.target.closest(".artisan-name")) { openProfile(card.dataset.owner); return; }

  // tap a #hashtag = search for it
  const tag = e.target.closest(".hashtag");
  if (tag) {
    const q = "#" + tag.dataset.tag;
    $("searchInput").value = q;
    searchText = q;
    renderFeed();
    return;
  }

  if (e.target.closest(".video-info")) return;   // WhatsApp link opens by itself

  // tap on the video = pause / play (a big play symbol shows while it is paused)
  const vid = card.querySelector("video");
  if (vid.paused) {
    card.classList.remove("paused");
    playOnly(vid, card);
  } else {
    vid.pause();
    card.classList.add("paused");
  }
});

// first tap anywhere turns the sound on (no speaker button needed)
document.addEventListener("click", function () {
  if (soundOn) return;
  soundOn = true;
  document.querySelectorAll("#feed video").forEach(function (vid) {
    if (!vid.paused) vid.muted = false;            // only the video that is playing
  });
}, { once: true });

// ---------- 8. SIGN IN ----------
function openLogin(message) {
  $("loginMsg").textContent = message || "";
  $("loginBox").classList.remove("hidden");
}
function closeLogin() {
  $("loginBox").classList.add("hidden");
}

on("btnGoogle", "click", function () {
  if (!firebaseReady) {
    $("loginMsg").textContent = "Firebase is not set up yet. Check firebase.js.";
    return;
  }
  $("loginMsg").textContent = "Opening Google...";
  loginWithGoogle().then(function () {
    closeLogin();
  }).catch(function (err) {
    $("loginMsg").textContent = "Sign in failed: " + (err.message || err);
  });
});
on("btnLoginClose", "click", closeLogin);

// ---------- 8b. ACCOUNT SWITCHER ----------
let accounts = loadList("ws_accounts");       // accounts used on this phone

function rememberAccount(user) {
  accounts = accounts.filter(function (a) { return a.uid !== user.uid; });
  accounts.unshift({
    uid: user.uid,
    name: user.displayName || "Me",
    email: user.email || "",
    photo: user.photoURL || avatar(user.displayName || "Me")
  });
  accounts = accounts.slice(0, 5);
  saveList("ws_accounts", accounts);
}

function renderAccounts() {
  const me = currentUser();
  $("accountsList").innerHTML = accounts.map(function (a) {
    const tick = me && me.uid === a.uid ? '<span class="tick">✔</span>' : "";
    return '<div class="account-item" data-uid="' + esc(a.uid) + '" data-email="' + esc(a.email) + '">' +
      '<img src="' + esc(a.photo || DEFAULT_AVATAR) + '" alt="" onerror="if(this.getAttribute(\'src\')!==DEFAULT_AVATAR)this.src=DEFAULT_AVATAR">' +
      '<div class="who">' + esc(a.name) + '<small>' + esc(a.email) + '</small></div>' + tick + '</div>';
  }).join("");
}

on("btnAccounts", "click", function () {
  renderAccounts();
  $("accountsBox").classList.remove("hidden");
});
on("btnAccountsClose", "click", function () {
  $("accountsBox").classList.add("hidden");
});
on("btnAddAccount", "click", function () {
  loginWithGoogle().catch(function (err) {
    $("accountsBox").classList.add("hidden");
    toast(err.message || "Could not sign in.", null, null, "error");
  });
});
$("accountsList").addEventListener("click", function (e) {
  const item = e.target.closest(".account-item");
  if (!item) return;
  const me = currentUser();
  if (me && me.uid === item.dataset.uid) { $("accountsBox").classList.add("hidden"); return; }
  loginWithGoogle(item.dataset.email).catch(function (err) {
    toast(err.message || "Could not sign in.", null, null, "error");
  });
});

// ---------- 9. PAGES + BOTTOM MENU ----------
// fills the Post form with what is saved in your profile
function prefillPost() {
  const user = currentUser();
  const p = user ? (profiles[user.uid] || {}) : {};
  if (p.phone && !$("postWhatsapp").value) $("postWhatsapp").value = "0" + cleanPhone(p.phone).slice(3);
  if (p.trade && !$("postTrade").value) $("postTrade").value = p.trade;
  if (p.area && !$("postArea").value) $("postArea").value = p.area;
}

// leaving the videos opened from Explore: Home goes back to normal
function leaveOverride() {
  feedOverride = null;
  document.body.classList.remove("from-explore");
  $("backExplore").classList.add("hidden");
  renderFeed();
}

function showPage(name) {
  // the account may still be restoring: wait for it instead of asking you to sign in again
  if ((name === "post" || name === "edit") && authPending()) {
    whenAuth(function () { showPage(name); });
    return;
  }
  if (name === "profile" && !profileKey) { openLogin("Sign in to view your profile."); return; }
  if (name === "post" && !currentUser()) { openLogin("Sign in to post your work."); return; }
  if (name === "edit" && !currentUser()) { openLogin("Sign in to edit your profile."); return; }

  const page = $("page-" + name);
  if (!page) return;                                  // that page is missing from index.html

  if (name !== "feed" && feedOverride) leaveOverride();
  if (name !== "feed") pauseAllFeed();                // nothing keeps playing behind another page

  document.querySelectorAll(".page").forEach(function (p) { p.classList.remove("active"); });
  page.classList.add("active");

  // settings, info and edit pages count as part of Profile
  const tab = (name === "settings" || name === "info" || name === "edit") ? "profile" : name;
  document.querySelectorAll(".nav-btn").forEach(function (b) {
    b.classList.toggle("active", b.dataset.page === tab);
  });

  // no logo / search / category bar on Profile, Settings and Explore
  document.body.classList.toggle("no-topbar", tab === "profile" || name === "explore");
  document.body.classList.toggle("solid-top", name !== "feed");

  if (name === "saved") renderSaved();
  if (name === "profile") renderProfile();
  if (name === "settings") syncSettings();
  if (name === "explore") openExplore();
  if (name === "post") { $("postMsg").textContent = ""; prefillPost(); }
  if (name === "feed") setTimeout(playCurrent, 80);
}

document.querySelectorAll(".nav-btn").forEach(function (btn) {
  btn.addEventListener("click", function () {
    const page = btn.dataset.page;
    if (page === "profile") {
      whenAuth(function () {                 // wait for the saved account before deciding
        const user = currentUser();
        profileKey = user ? user.uid : null; // the Profile button shows YOUR profile
        showPage("profile");
      });
      return;
    }
    if (page === "feed" && feedOverride) leaveOverride();
    showPage(page);
  });
});

// ---------- 10. CATEGORIES (Home) ----------
document.querySelectorAll(".chip").forEach(function (chip) {
  chip.addEventListener("click", function () {
    currentCat = chip.dataset.cat;
    if (currentCat === "All") { searchText = ""; $("searchInput").value = ""; }
    document.querySelectorAll(".chip").forEach(function (c) {
      c.classList.toggle("active", c === chip);
    });
    showPage("feed");
    renderFeed();
  });
});

// ---------- 11. SEARCH (with history) ----------
let searchHistory = loadList("ws_history");     // last searches, saved on this phone

function renderHistory() {
  const box = $("searchHistory");
  if (!searchHistory.length) {
    box.innerHTML = "";                         // no suggestion text under the search bar
    return;
  }
  box.innerHTML =
    '<div class="history-head"><span>Recent searches</span>' +
    '<button id="btnClearHistory" class="history-clear">Clear</button></div>' +
    searchHistory.map(function (t) {
      return '<div class="history-item" data-q="' + esc(t) + '">' +
             '<span>🕘</span><span class="history-text">' + esc(t) + '</span></div>';
    }).join("");
}

function addHistory(text) {
  searchHistory = searchHistory.filter(function (t) { return t.toLowerCase() !== text.toLowerCase(); });
  searchHistory.unshift(text);                  // newest first
  searchHistory = searchHistory.slice(0, 6);    // keep only the last 6
  saveList("ws_history", searchHistory);
}

function runSearch(text) {
  searchText = text.trim();
  if (searchText) addHistory(searchText);
  $("searchBox").classList.add("hidden");
  showPage("feed");
  renderFeed();
}

$("btnSearch").addEventListener("click", function () {
  renderHistory();
  $("searchBox").classList.remove("hidden");
  $("searchInput").focus();
});
$("btnSearchClose").addEventListener("click", function () {
  $("searchBox").classList.add("hidden");
});
$("searchInput").addEventListener("keyup", function (e) {
  if (e.key === "Enter") runSearch($("searchInput").value);
});
$("searchHistory").addEventListener("click", function (e) {
  if (e.target.closest("#btnClearHistory")) {
    searchHistory = [];
    saveList("ws_history", searchHistory);
    renderHistory();
    return;
  }
  const item = e.target.closest(".history-item");
  if (item) {
    $("searchInput").value = item.dataset.q;
    runSearch(item.dataset.q);
  }
});

// ---------- 11b. NEAR ME ----------
function locationMessage(err) {
  if (err && err.code === 1) return "Location is blocked. On your phone open Settings > Apps > WorkShow (or Chrome) > Permissions > Location and allow it.";
  if (err && err.code === 2) return "Your phone could not find its location. Turn on Location (GPS) in the quick settings and try again.";
  return "It took too long. Turn on Location (GPS) and try again.";
}

function setNear(turnOn, stay) {
  const chip = $("chipNear");
  if (!turnOn) {
    nearOn = false;
    chip.classList.remove("active");
    syncSettings();
    renderFeed();
    return;
  }
  if (!navigator.geolocation) { toast("This phone cannot share its location.", null, null, "error"); return; }
  chip.textContent = "📍 Locating...";
  navigator.geolocation.getCurrentPosition(function (pos) {
    myLoc = { lat: pos.coords.latitude, lng: pos.coords.longitude };
    nearOn = true;
    chip.textContent = "📍 Near me";
    chip.classList.add("active");
    syncSettings();
    if (!stay) showPage("feed");
    renderFeed();
  }, function (err) {
    chip.textContent = "📍 Near me";
    syncSettings();
    if (location.protocol === "file:") {
      toast("Near me only works on the live website, not in the editor preview.", null, null, "error");
    } else {
      toast(locationMessage(err), null, null, "error");
    }
  }, { enableHighAccuracy: false, timeout: 20000, maximumAge: 600000 });
}
on("chipNear", "click", function () { setNear(!nearOn); });

// artisan: save the general location of their work when posting
on("btnLocate", "click", function () {
  function save(lat, lng) {
    postLoc = {
      lat: Math.round(lat * 100) / 100,         // rounded to about 1 km
      lng: Math.round(lng * 100) / 100
    };
    $("locMsg").textContent = "Location saved ✅ Only your general area is shared, not your exact spot.";
  }
  if (myLoc) { save(myLoc.lat, myLoc.lng); return; }     // already found by Near me
  if (!navigator.geolocation) { $("locMsg").textContent = "This phone cannot share its location."; return; }
  $("locMsg").textContent = "Finding your location... this can take up to 20 seconds.";
  navigator.geolocation.getCurrentPosition(function (pos) {
    save(pos.coords.latitude, pos.coords.longitude);
  }, function (err) {
    $("locMsg").textContent = locationMessage(err);
  }, { enableHighAccuracy: false, timeout: 20000, maximumAge: 600000 });
});

// ---------- 11c. EXPLORE (same layout as TikTok's Explore) ----------
const HEART_OUTLINE = '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path d="M16.5 3c-1.74 0-3.41.81-4.5 2.09C10.91 3.81 9.24 3 7.5 3 4.42 3 2 5.42 2 8.5c0 3.78 3.4 6.86 8.55 11.54L12 21.35l1.45-1.32C18.6 15.36 22 12.28 22 8.5 22 5.42 19.58 3 16.5 3zm-4.4 15.55l-.1.1-.1-.1C7.14 14.24 4 11.39 4 8.5 4 6.5 5.5 5 7.5 5c1.54 0 3.04.99 3.57 2.36h1.87C13.46 5.99 14.96 5 16.5 5c2 0 3.5 1.5 3.5 3.5 0 2.89-3.14 5.74-7.9 10.05z"/></svg>';

// the picture for a video: the cover the artisan chose, or a still from the video
function posterUrl(v, width) {
  if (v.thumb) return v.thumb;
  if (!v.videoUrl || v.videoUrl.indexOf("res.cloudinary.com") === -1) return "";
  const at = typeof v.trimStart === "number" ? v.trimStart : 1;
  return v.videoUrl
    .replace("/video/upload/", "/video/upload/so_" + at + ",w_" + width + ",q_auto:low/")
    .replace(/\.(mp4|mov|webm|3gp|m4v)(\?.*)?$/i, ".jpg");
}

function exploreFiltered() {
  const words = exploreText.toLowerCase().split(/\s+/)
    .filter(function (w) { return w && w !== "in" && w !== "at"; });
  return exploreItems.filter(function (v) {
    if (v.hidden === true || v.visibility === "private" || !v.videoUrl) return false;
    if (exploreCat !== "All" && v.trade.toLowerCase().indexOf(exploreCat.toLowerCase()) === -1) return false;
    const text = (v.trade + " " + v.area + " " + v.name + " " + v.title).toLowerCase();
    return words.every(function (w) { return text.indexOf(w) !== -1; });
  });
}

function exploreCardHTML(v) {
  const img = posterUrl(v, 360);
  return '<div class="ecard" data-id="' + esc(v.id) + '">' +
    '<div class="ethumb">' +
      (img ? '<img loading="lazy" src="' + esc(img) + '" alt="" onerror="this.style.display=\'none\'">'
           : '<div class="eblank">▶</div>') +
      '<span class="etrade">' + esc(v.trade) + '</span>' +
    '</div>' +
    '<p class="ecap">' + esc(v.title) + '</p>' +
    '<div class="emeta">' +
      '<img class="eavatar" src="' + esc(v.photo || DEFAULT_AVATAR) + '" alt="" onerror="if(this.getAttribute(\'src\')!==DEFAULT_AVATAR)this.src=DEFAULT_AVATAR">' +
      '<span class="ename">' + esc(v.name) + '</span>' +
      '<span class="elikes">' + HEART_OUTLINE + formatCount(v.likes) + '</span>' +
    '</div></div>';
}

// append = true: only add the new cards, so the page does not jump
function renderExplore(append) {
  if (!$("colA") || !$("colB")) return;
  const list = exploreFiltered();
  if (!append) {
    $("colA").innerHTML = "";
    $("colB").innerHTML = "";
    exploreShown = 0;
  }
    for (let i = exploreShown; i < list.length; i++) {
    let html = "";
    try { html = exploreCardHTML(list[i]); } catch (e) { console.log("Skipped a broken post:", e); }
    (i % 2 === 0 ? $("colA") : $("colB")).insertAdjacentHTML("beforeend", html);
  }
  exploreShown = list.length;

  let msg = "";
  if (!firebaseReady) msg = "Explore needs a connection to the database.";
  else if (exploreError) msg = 'Could not load videos. <button id="exploreRetry" class="link-btn">Try again</button>';
  else if (exploreLoading) msg = "Loading...";
  else if (!list.length && exploreDone) msg = "No videos found. Try another search or trade.";
  if ($("exploreMsg")) $("exploreMsg").innerHTML = msg;
}

function resetExplore() {
  exploreItems = [];
  exploreCursor = null;
  exploreDone = false;
  exploreError = false;
  explorePages = 0;
  exploreLoadedAt = 0;
}

function exploreFill() {      // keep loading pages until the filter shows enough videos
  if (exploreFiltered().length < 8 && !exploreDone && !exploreError && explorePages < 10) loadExplorePage();
}

function loadExplorePage() {
  if (exploreLoading || exploreDone || !firebaseReady) return Promise.resolve();
  exploreLoading = true;
  exploreError = false;
  explorePages++;
  renderExplore(true);
  return loadVideoPage(exploreCursor, 20).then(function (page) {
    page.items.forEach(applyProfileTo);
    exploreItems = exploreItems.concat(page.items);
    exploreCursor = page.cursor;
    exploreDone = page.done;
    exploreLoadedAt = Date.now();
  }).catch(function (err) {
    console.log("Explore error:", err);
    exploreError = true;
  }).then(function () {
    exploreLoading = false;
    renderExplore(true);
    exploreFill();
  });
}

function openExplore() {
  if (exploreLoadedAt && Date.now() - exploreLoadedAt > 120000) resetExplore();   // older than 2 minutes
  renderExplore(false);
  if (!exploreItems.length) loadExplorePage(); else exploreFill();
}

function runExploreSearch() {
  exploreText = $("exploreInput").value.trim();
  renderExplore(false);
  exploreFill();
}

// tap a card: the normal full-screen feed opens on that video (same like, save, share, WhatsApp)
function openFromExplore(id) {
  feedOverride = exploreFiltered();
  document.body.classList.add("from-explore");
  $("backExplore").classList.remove("hidden");
  showPage("feed");
  renderFeed();
  const card = $("feed").querySelector('[data-id="' + id + '"]');
  if (card) card.scrollIntoView({ block: "start" });
}

// connect the Explore controls (only if this part of index.html exists)
if ($("exploreGrid") && $("exploreCats") && $("exploreMsg") && $("exploreMore") && $("page-explore")) {
  on("exploreSearchBtn", "click", runExploreSearch);
  on("exploreInput", "keyup", function (e) { if (e.key === "Enter") runExploreSearch(); });

  $("exploreCats").addEventListener("click", function (e) {
    const b = e.target.closest(".ecat");
    if (!b) return;
    exploreCat = b.dataset.cat;
    document.querySelectorAll(".ecat").forEach(function (c) { c.classList.toggle("active", c === b); });
    renderExplore(false);
    exploreFill();
  });

  $("exploreMsg").addEventListener("click", function (e) {
    if (e.target.closest("#exploreRetry")) { exploreError = false; loadExplorePage(); }
  });

  $("exploreGrid").addEventListener("click", function (e) {
    const c = e.target.closest(".ecard");
    if (c) openFromExplore(c.dataset.id);
  });

  // load the next page when you reach the bottom
  new IntersectionObserver(function (entries) {
    if (entries[0].isIntersecting) loadExplorePage();
  }, { root: $("page-explore"), rootMargin: "500px" }).observe($("exploreMore"));
}
on("backExplore", "click", function () { showPage("explore"); });

// ===== END OF PART 2 (paste Part 3 below this line) =====

// ==========================================================
//   PART 3 of 3
// ==========================================================

// a picture that fails to load falls back to the default avatar instead of an empty circle
["profPhoto", "editPhoto"].forEach(function (id) {
  const img = $(id);
  if (img) img.onerror = function () {
    if (this.getAttribute("src") !== DEFAULT_AVATAR) this.src = DEFAULT_AVATAR;
  };
});

// ---------- 12. SAVED PAGE + PROFILE PAGE ----------
// the small picture on a tile: the cover the artisan chose, or the first frame of the video
function thumbMedia(v) {
  if (v.thumb) return '<img src="' + esc(v.thumb) + '" alt="" loading="lazy">';
  const at = typeof v.trimStart === "number" ? round1(v.trimStart + 0.1) : 0.5;
  return '<video src="' + esc(v.videoUrl) + '#t=' + at + '" muted playsinline preload="metadata"></video>';
}

function gridHTML(list) {
  return list.map(function (v) {
    return '<div class="thumb" data-id="' + esc(v.id) + '">' + thumbMedia(v) +
      '<span>' + esc(v.title) + '</span></div>';
  }).join("");
}

// videos on a profile: the number of views, no caption, and 3 dots on your own videos
function profileGridHTML(list, isMe) {
  return list.map(function (v) {
    return '<div class="thumb ptile" data-id="' + esc(v.id) + '">' +
      thumbMedia(v) +
      '<div class="pviews">' + viewsText(v.views) + '</div>' +
      (isMe && v.real ? '<button class="pmore" data-id="' + esc(v.id) + '" aria-label="More">⋯</button>' : "") +
      '</div>';
  }).join("");
}

// tap a small video -> jump to it in Home
function goToVideo(id) {
  if (feedOverride) leaveOverride();
  currentCat = "All";
  searchText = "";
  $("searchInput").value = "";
  document.querySelectorAll(".chip").forEach(function (c) {
    c.classList.toggle("active", c.dataset.cat === "All");
  });
  showPage("feed");
  renderFeed();
  const card = $("feed").querySelector('[data-id="' + id + '"]');
  if (card) card.scrollIntoView({ block: "start" });
}

function onGridClick(e) {
  const thumb = e.target.closest(".thumb");
  if (thumb) goToVideo(thumb.dataset.id);
}
$("savedList").addEventListener("click", onGridClick);
$("profVideos").addEventListener("click", function (e) {
  const more = e.target.closest(".pmore");
  if (more) { openVideoMenu(more.dataset.id); return; }
  onGridClick(e);
});

function renderSaved() {
  const seen = {};
  const all = videos.concat(exploreItems).filter(function (v) {
    if (seen[v.id]) return false;
    seen[v.id] = true;
    return true;
  });
  const list = all.filter(function (v) { return savedIds.includes(v.id); });
  $("savedList").innerHTML = list.length
    ? gridHTML(list)
    : '<p class="muted" style="grid-column:1/4">Nothing saved yet. Tap the bookmark on a video.</p>';
}

function openProfile(key) {
  profileKey = key;
  showPage("profile");
}

function renderProfile() {
  const user = currentUser();
  const isMe = !!user && profileKey === user.uid;
  const list = videos.filter(function (v) { return ownerKey(v) === profileKey; });
  const a = list[0];
  const p = profiles[profileKey] || {};

  if (!a && !isMe && !p.name) return;

  const name = p.name || (isMe ? (user.displayName || "Me") : a.name);
  const photo = p.photo || (isMe ? (user.photoURL || avatar(name)) : (a.photo || avatar(name)));
  const trade = p.trade || (a ? a.trade : "");
  const area = p.area || (a ? a.area : "");
  const phone = p.phone || (a ? a.phone : "");

  $("profPhoto").src = photo;
  $("profName").innerHTML = esc(name) +
    (a && a.verified ? ' <span class="badge">✔ Verified</span>' : "");
  $("profBio").textContent = p.bio || "";
  $("profTrade").textContent = trade ? "🛠 " + trade : "";
  $("profArea").textContent = area ? "📍 " + area : "";
  $("profPhone").textContent = phone ? "📞 0" + cleanPhone(phone).slice(3) : "";

  let likes = 0;
  list.forEach(function (v) { likes += v.likes || 0; });
  $("statVideos").textContent = list.length;
  $("statLikes").textContent = formatCount(likes);

  const wa = $("profWhatsapp");
  const canChat = !isMe && !!phone;
  wa.classList.toggle("hidden", !canChat);
  if (canChat) wa.href = whatsappLink({ trade: trade || "service", phone: phone });

  $("btnAccounts").classList.toggle("hidden", !isMe);
  $("btnMore").classList.toggle("hidden", !isMe);
  $("btnEditProfile").classList.toggle("hidden", !isMe);

  $("profVideos").innerHTML = list.length
    ? profileGridHTML(list, isMe)
    : '<p class="muted" style="grid-column:1/4">No videos yet. Tap + to post your first one.</p>';
}

// ---------- 12b. MENU ON YOUR OWN VIDEOS (3 dots) ----------
function openVideoMenu(id) {
  menuVideoId = id;
  $("vidMenu").classList.remove("hidden");
}
function closeVideoMenu() { $("vidMenu").classList.add("hidden"); }

on("vidMenu", "click", function (e) {
  if (e.target.id === "vidMenu") closeVideoMenu();            // a tap outside closes it
});

// the name of the downloaded file
function downloadName(v) {
  const slug = String(v.title || "video")
    .replace(/#[A-Za-z0-9_]+/g, "")
    .replace(/[^A-Za-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 30);
  return "WorkShow_" + (slug || "video");
}

// the original video file goes to your phone's Downloads
function saveToDevice(v) {
  if (!v || !v.videoUrl) return;
  let url = v.videoUrl;
  if (url.indexOf("res.cloudinary.com") !== -1 && url.indexOf("/video/upload/") !== -1) {
    url = url.replace("/video/upload/", "/video/upload/fl_attachment:" + downloadName(v) + "/");
  }
  const a = document.createElement("a");
  a.href = url;
  a.download = downloadName(v);
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
  toast("Saving to your phone...");
}

on("menuSave", "click", function () {
  const v = findVideo(menuVideoId);
  closeVideoMenu();
  saveToDevice(v);
});
on("menuDelete", "click", function () {
  closeVideoMenu();
  $("confirmBox").classList.remove("hidden");
});
on("btnCancelDelete", "click", function () { $("confirmBox").classList.add("hidden"); });

on("btnConfirmDelete", "click", function () {
  const id = menuVideoId;
  const v = findVideo(id);
  const user = currentUser();
  const btn = $("btnConfirmDelete");
  if (!v || !user || v.ownerId !== user.uid) { $("confirmBox").classList.add("hidden"); return; }

  btn.disabled = true;
  btn.textContent = "Deleting...";
  deletePost(id).then(function () {
    videos = videos.filter(function (x) { return x.id !== id; });
    exploreItems = exploreItems.filter(function (x) { return x.id !== id; });
    likedIds = likedIds.filter(function (x) { return x !== id; });
    savedIds = savedIds.filter(function (x) { return x !== id; });
    saveList("ws_likes", likedIds);
    saveList("ws_saves", savedIds);
    shownIds = "";
    resetExplore();
    $("confirmBox").classList.add("hidden");
    renderProfile();
    if (!feedOverride) renderFeed();
    toast("Video deleted", null, null, "success");
  }).catch(function (err) {
    $("confirmBox").classList.add("hidden");
    toast((err && err.message) || "Could not delete the video. Try again.", null, null, "error");
  }).then(function () {
    btn.disabled = false;
    btn.textContent = "Delete";
  });
});

// ---------- 13. POST A VIDEO ----------
function setPostMsg(text) { $("postMsg").textContent = text; }

// --- a hidden copy of the video that we can jump around in, to take pictures of single frames ---
function openFrameVideo(url) {
  return new Promise(function (resolve, reject) {
    const v = document.createElement("video");
    let done = false;
    let timer = null;
    function end(ok, err) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      if (ok) resolve(v); else reject(err || new Error("Could not read this video."));
    }
    timer = setTimeout(function () {
      end(false, new Error("This video took too long to open. Try another one."));
    }, 20000);
    v.muted = true;
    v.preload = "auto";
    v.setAttribute("playsinline", "");
    v.onloadeddata = function () { end(true); };
    v.onerror = function () { end(false, new Error("Could not read this video. Try an MP4 file.")); };
    v.src = url;
  });
}

function grabFrame(v, time, width, quality) {
  return new Promise(function (resolve) {
    let done = false;
    function finish() {
      if (done) return;
      done = true;
      v.onseeked = null;
      try {
        const h = Math.round(width * (v.videoHeight / v.videoWidth)) || Math.round(width * 16 / 9);
        const c = document.createElement("canvas");
        c.width = width;
        c.height = h;
        c.getContext("2d").drawImage(v, 0, 0, width, h);
        resolve({ canvas: c, url: c.toDataURL("image/jpeg", quality) });
      } catch (e) { resolve(null); }
    }
    const t = Math.max(0, Math.min(time, Math.max(0, (v.duration || time) - 0.05)));
    if (Math.abs(v.currentTime - t) < 0.03) { setTimeout(finish, 40); return; }
    v.onseeked = finish;
    setTimeout(finish, 3000);                        // never wait forever
    try { v.currentTime = t; } catch (e) { finish(); }
  });
}

// pictures are taken one at a time, so the hidden video never gets two jobs at once
let frameQueue = Promise.resolve();
let frameGen = 0;                                    // a new number cancels the waiting jobs
function queueFrame(time, width, quality, gen) {
  const job = frameQueue.then(function () {
    if (gen !== undefined && gen !== frameGen) return null;
    if (!postDraft) return null;
    return grabFrame(postDraft.fv, time, width, quality);
  });
  frameQueue = job.catch(function () {});
  return job;
}

function coverTimeOf(d) {
  if (d.coverTime !== null && d.coverTime >= d.start && d.coverTime <= d.end) return d.coverTime;
  return Math.min(d.start + 1, Math.max(d.start, d.end - 0.1));
}

// the cover picture that will be uploaded with the post
function makeCover(d) {
  return queueFrame(coverTimeOf(d), 480, 0.85).then(function (r) {
    if (!r) return;
    d.coverUrl = r.url;
    return new Promise(function (res) {
      r.canvas.toBlob(function (b) { d.coverBlob = b; res(); }, "image/jpeg", 0.85);
    });
  });
}

function disposeDraft(d) {
  if (!d) return;
  try { d.fv.removeAttribute("src"); d.fv.load(); } catch (e) {}
  if (d.url) URL.revokeObjectURL(d.url);
}

function clearDraft() {
  frameGen++;
  disposeDraft(postDraft);
  postDraft = null;
  $("postFile").value = "";
  const pv = $("postPreview");
  pv.pause();
  pv.removeAttribute("src");
  pv.removeAttribute("poster");
  pv.load();
  pv.classList.add("hidden");
  $("postBoxEmpty").classList.remove("hidden");
  $("postBadge").classList.add("hidden");
  $("postEditHint").classList.add("hidden");
  $("postChange").classList.add("hidden");
  $("postBox").classList.remove("filled");
}

// the square on the Post page shows the video with its chosen cover
function showDraft() {
  const d = postDraft;
  if (!d) return;
  const pv = $("postPreview");
  pv.classList.remove("hidden");
  pv.poster = d.coverUrl || "";
  pv.src = d.url + "#t=" + d.start.toFixed(1);
  $("postBoxEmpty").classList.add("hidden");
  $("postBadge").textContent = fmtTime(d.end - d.start);
  $("postBadge").classList.remove("hidden");
  $("postEditHint").classList.remove("hidden");
  $("postChange").classList.remove("hidden");
  $("postBox").classList.add("filled");
}

// a video was picked from the gallery
function loadDraft(file) {
  if (!/^video\//.test(file.type) && !/\.(mp4|mov|m4v|webm|3gp)$/i.test(file.name)) {
    toast("Please choose a video file (MP4, MOV, WebM or 3GP).", null, null, "error");
    return;
  }
  if (file.size > MAX_VIDEO_MB * 1048576) {
    toast("This video is over " + MAX_VIDEO_MB + " MB. Record in 720p to make it smaller.", null, null, "error");
    return;
  }
  const url = URL.createObjectURL(file);
  setPostMsg("Reading your video...");

  openFrameVideo(url).then(function (fv) {
    const D = fv.duration;
    if (!isFinite(D) || D < MIN_SECONDS) {
      throw new Error("Video is too short. Minimum is " + MIN_SECONDS + " seconds.");
    }
    const old = postDraft;
    const d = {
      file: file, url: url, fv: fv, D: D,
      start: 0, end: Math.min(D, MAX_SECONDS),
      coverTime: null, coverBlob: null, coverUrl: ""
    };
    postDraft = d;
    disposeDraft(old);
    return makeCover(d).then(function () { showDraft(); setPostMsg(""); });
  }).catch(function (err) {
    URL.revokeObjectURL(url);
    setPostMsg("");
    toast((err && err.message) || "Could not read this video.", null, null, "error");
  });
}

// --- the full-screen editor: trim handles on a frame timeline, and a cover picker ---
function layoutTimeline() {
  if (!ed) return;
  const l = ed.start / ed.D * 100, r = ed.end / ed.D * 100;
  $("edSel").style.left = l + "%";
  $("edSel").style.width = (r - l) + "%";
  $("edDimL").style.width = l + "%";
  $("edDimR").style.width = (100 - r) + "%";
  $("edInfo").textContent = fmtTime(ed.start) + " – " + fmtTime(ed.end) + "  ·  " +
    Math.round(ed.end - ed.start) + "s selected";
}

function seekPreview(t) {
  ed.pendingT = t;
  if (ed.sk) return;
  ed.sk = true;
  requestAnimationFrame(function () {
    ed.sk = false;
    if (ed) $("edVideo").currentTime = ed.pendingT;
  });
}

function resumePreview() {
  if (!ed) return;
  const v = $("edVideo");
  v.currentTime = ed.start;
  v.play().catch(function () {});
}

function edTick() {
  if (!ed || !ed.open) return;
  const v = $("edVideo");
  if (!ed.drag && !v.paused && (v.currentTime >= ed.end || v.currentTime < ed.start - 0.3)) {
    v.currentTime = ed.start;                         // plays only the part you selected, again and again
  }
  $("edHead").style.left = Math.min(100, Math.max(0, v.currentTime / ed.D * 100)) + "%";
  const coverOpen = !$("edCover").classList.contains("hidden");
  $("edPlay").classList.toggle("hidden", !v.paused || !!ed.drag || coverOpen);
  ed.raf = requestAnimationFrame(edTick);
}

function buildFrames() {
  const box = $("edFrames");
  box.innerHTML = "";
  const N = 8, gen = frameGen, D = ed.D;
  for (let i = 0; i < N; i++) {
    const cell = document.createElement("div");
    box.appendChild(cell);
    queueFrame((i + 0.5) * D / N, 90, 0.6, gen).then(function (r) {
      if (r) cell.style.backgroundImage = "url(" + r.url + ")";
    });
  }
}

function openEditor() {
  const d = postDraft;
  if (!d) return;
  pauseAllFeed();                                     // nothing plays behind the editor
  frameGen++;
  ed = { d: d, D: d.D, start: d.start, end: d.end, coverTime: d.coverTime,
         coverTimes: [], open: true, raf: 0, drag: null, sk: false, pendingT: 0 };
  $("edCover").classList.add("hidden");
  $("editor").classList.remove("hidden");
  const v = $("edVideo");
  v.onloadedmetadata = function () { v.currentTime = ed ? ed.start : 0; v.play().catch(function () {}); };
  v.src = d.url;
  layoutTimeline();
  buildFrames();
  edTick();
}

function closeEditor() {
  frameGen++;
  if (ed) { ed.open = false; cancelAnimationFrame(ed.raf); }
  ed = null;
  const v = $("edVideo");
  v.pause();
  v.removeAttribute("src");
  v.load();
  $("edCover").classList.add("hidden");
  $("editor").classList.add("hidden");
  playCurrent();
}

function bindHandle(el, which) {
  el.addEventListener("pointerdown", function (e) {
    if (!ed) return;
    e.preventDefault();
    ed.drag = which;
    el.setPointerCapture(e.pointerId);
    $("edVideo").pause();
  });
  el.addEventListener("pointermove", function (e) {
    if (!ed || ed.drag !== which) return;
    const rect = $("edTimeline").getBoundingClientRect();
    let t = (e.clientX - rect.left) / rect.width * ed.D;
    t = Math.max(0, Math.min(ed.D, t));
    if (which === "start") {
      // not later than 15 seconds before the end, and not more than 3 minutes before it
      ed.start = Math.max(Math.max(0, ed.end - MAX_SECONDS), Math.min(t, ed.end - MIN_SECONDS));
      seekPreview(ed.start);
    } else {
      ed.end = Math.min(Math.min(ed.D, ed.start + MAX_SECONDS), Math.max(t, ed.start + MIN_SECONDS));
      seekPreview(Math.max(ed.start, ed.end - 0.3));
    }
    layoutTimeline();
  });
  const up = function () {
    if (ed && ed.drag === which) { ed.drag = null; resumePreview(); }
  };
  el.addEventListener("pointerup", up);
  el.addEventListener("pointercancel", up);
}

// the cover picker: frames from the part you selected
function markCover(i) {
  document.querySelectorAll("#edCoverRow .ec-item").forEach(function (b, n) {
    b.classList.toggle("sel", n === i);
  });
}

function openCoverPicker() {
  if (!ed) return;
  $("edVideo").pause();
  $("edCover").classList.remove("hidden");
  const row = $("edCoverRow");
  row.innerHTML = "";
  const N = 8, span = ed.end - ed.start, gen = frameGen;
  ed.coverTimes = [];
  for (let i = 0; i < N; i++) {
    const t = ed.start + (i + 0.5) * span / N;
    ed.coverTimes.push(t);
    const b = document.createElement("button");
    b.className = "ec-item";
    b.dataset.i = String(i);
    row.appendChild(b);
    queueFrame(t, 120, 0.6, gen).then(function (r) {
      if (r) b.style.backgroundImage = "url(" + r.url + ")";
    });
  }
  // keep the cover you chose before, if it is still inside the selected part
  let best = 0;
  if (ed.coverTime !== null && ed.coverTime >= ed.start && ed.coverTime <= ed.end) {
    let diff = Infinity;
    ed.coverTimes.forEach(function (t, i) {
      if (Math.abs(t - ed.coverTime) < diff) { diff = Math.abs(t - ed.coverTime); best = i; }
    });
  }
  ed.coverTime = ed.coverTimes[best];
  markCover(best);
  $("edVideo").currentTime = ed.coverTime;
}

// connect the Post box and the editor (only if this part of index.html exists)
if ($("postBox") && $("editor") && $("edTimeline") && $("edHL") && $("edHR")) {
  on("postBox", "click", function () {
    if (postDraft) openEditor(); else $("postFile").click();      // preview: edit. empty box: open the gallery
  });
  on("postChange", "click", function () { $("postFile").click(); });
  on("postFile", "change", function () {
    const f = $("postFile").files[0];
    $("postFile").value = "";                 // lets you pick the same video again later
    if (f) loadDraft(f);
  });

  bindHandle($("edHL"), "start");
  bindHandle($("edHR"), "end");

  on("edStage", "click", function () {
    if (!ed || ed.drag || !$("edCover").classList.contains("hidden")) return;
    const v = $("edVideo");
    if (v.paused) v.play().catch(function () {}); else v.pause();
  });

  on("edBack", "click", closeEditor);

  on("edAdjust", "click", function () {
    if (!ed) return;
    if ($("edCover").classList.contains("hidden")) openCoverPicker();
    else { $("edCover").classList.add("hidden"); resumePreview(); }
  });

  $("edCoverRow").addEventListener("click", function (e) {
    const b = e.target.closest(".ec-item");
    if (!b || !ed) return;
    const i = parseInt(b.dataset.i, 10);
    ed.coverTime = ed.coverTimes[i];
    markCover(i);
    $("edVideo").currentTime = ed.coverTime;      // shows the cover you picked
  });
  on("edCoverDone", "click", function () {
    $("edCover").classList.add("hidden");
    resumePreview();
  });

  on("edNext", "click", function () {
    if (!ed) return;
    const btn = $("edNext");
    const d = ed.d;
    d.start = ed.start;
    d.end = ed.end;
    d.coverTime = ed.coverTime;
    btn.disabled = true;
    btn.textContent = "Preparing...";
    frameGen++;                               // stop the timeline pictures: the cover comes first
    makeCover(d).catch(function () {}).then(function () {
      closeEditor();
      showDraft();
      btn.disabled = false;
      btn.textContent = "Next";
    });
  });
}

// --- the upload itself ---
// the screen must stay on, or the phone may pause the upload
function keepAwake(enable) {
  try {
    if (enable && navigator.wakeLock && !wakeLock) {
      navigator.wakeLock.request("screen").then(function (l) {
        wakeLock = l;
        l.addEventListener("release", function () { wakeLock = null; });
      }).catch(function () {});
    } else if (!enable && wakeLock) {
      wakeLock.release();
      wakeLock = null;
    }
  } catch (e) {}
}

// the percentage is the REAL upload progress. It stops at 99% until the post is saved.
function setUploadPercent(p) {
  p = Math.max(0, Math.min(99, Math.round(p)));
  $("uploadPct").textContent = p + "%";
  $("ringFg").style.strokeDashoffset = String(125.66 * (1 - p / 100));
}

// a finished upload whose post was not saved yet is remembered, so nothing is lost
function savePending(u) {
  const user = currentUser();
  try {
    localStorage.setItem("ws_pending", JSON.stringify({
      id: u.id, url: u.url, info: u.info, uid: user ? user.uid : ""
    }));
  } catch (e) {}
}
function clearPending() { try { localStorage.removeItem("ws_pending"); } catch (e) {} }

function checkPending(user) {
  if (upload) return;
  let p = null;
  try { p = JSON.parse(localStorage.getItem("ws_pending")); } catch (e) {}
  if (!p || !p.url || p.uid !== user.uid) return;

  // a slow save can finish after the app was closed, so look before asking you to retry
  postExists(p.id).then(function (snap) {
    if (snap && snap.metadata.hasPendingWrites) {
      toast("Your last video is still saving. It will appear when you are online.");
      return;
    }
    if (snap) {
      clearPending();
      resetExplore();
      loadVideos(true);
      toast("Your last video is live", null, null, "success");
      return;
    }
    upload = { file: null, info: p.info, id: p.id, url: p.url, percent: 99, coverBlob: null, running: false };
    $("uploadThumb").removeAttribute("src");
    setUploadPercent(99);
    failUpload("Your last video was uploaded but not published yet.");
  });
}

function failUpload(message, detail) {
  keepAwake(false);
  const chip = $("uploadChip");
  chip.classList.remove("hidden");
  chip.classList.add("failed");
  $("uploadPct").textContent = "!";
  const box = $("uploadErr");
  box.style.whiteSpace = "pre-line";
  box.textContent = message +
    (upload && upload.url ? " Your video is already uploaded, so only saving the post is left." : "") +
    (detail ? "\n\n" + detail : "");
  toast("Could not save your video. " + message, "Retry", function () {
    $("uploadBox").classList.add("hidden");
    runUpload();
  }, "error");
}

// put the new post at the top of Home without making you lose your place
function addToFeed(video) {
  applyProfileTo(video);
  videos = videos.filter(function (v) { return v.id !== video.id; });
  videos.unshift(video);
  if (feedOverride) return;
  if (!getFiltered().some(function (v) { return v.id === video.id; })) return;

  const feed = $("feed");
  const atTop = feed.scrollTop < 5;
  feed.insertAdjacentHTML("afterbegin", cardHTML(video));
  const first = feed.firstElementChild;
  const vid = first.querySelector("video");
  setupTrim(vid);
  observer.observe(vid);
  $("feedEmpty").classList.add("hidden");
  if (!atTop) feed.scrollTop += first.offsetHeight;      // keep watching the same video
}

function finishUpload(video) {
  clearPending();
  keepAwake(false);
  upload = null;
  $("uploadChip").classList.add("hidden");
  $("uploadChip").classList.remove("failed");
  $("uploadBox").classList.add("hidden");
  resetExplore();
  addToFeed(video);
  toast("Your video is live", "View", function () { goToVideo(video.id); }, "success");
}

function runUpload() {
  const u = upload;
  if (!u || u.running) return;                  // never two uploads of the same video at once
  u.running = true;
  const chip = $("uploadChip");
  chip.classList.remove("hidden");
  chip.classList.remove("failed");
  setUploadPercent(u.percent || 0);
  keepAwake(true);

  // the cover picture is small, so it goes up alongside the video
  const coverP = (u.info.thumb || !u.coverBlob) ? Promise.resolve(u.info.thumb || "")
    : uploadImage(u.coverBlob).then(function (url) { u.info.thumb = url; return url; })
        .catch(function () { return ""; });          // no cover? the post is still published

  // step 1: the video file goes to Cloudinary (skipped on a retry: it is already uploaded)
  const videoP = u.url ? Promise.resolve(u.url)
    : uploadToCloudinary(u.file, function (p) { u.percent = p; setUploadPercent(p); }, u.chunkState || (u.chunkState = {})).then(function (url) {
        u.url = url;
        savePending(u);
        return url;
      });

  // step 2: the post is saved in the database. It is only "live" when the server confirms it.
  let slowTimer = null;
  Promise.all([videoP, coverP]).then(function (r) {
    savePending(u);
    setUploadPercent(99);
    slowTimer = setTimeout(function () {
      toast("Slow connection. Your video is uploaded and your post is still saving...");
    }, 20000);
    return publishPost(u.id, r[0], u.info);
  }).then(function (video) {
    clearTimeout(slowTimer);
    u.running = false;
    finishUpload(video);
  }).catch(function (err) {
    clearTimeout(slowTimer);
    u.running = false;
    failUpload((err && err.message) || "Upload failed.", err && err.detail);
  });
}

function startUpload(file, info, coverBlob, coverUrl) {
  upload = { file: file, info: info, id: newPostId(), url: "", percent: 0, coverBlob: coverBlob || null, running: false };
  if (coverUrl) $("uploadThumb").src = coverUrl; else $("uploadThumb").removeAttribute("src");
  runUpload();
}

on("uploadChip", "click", function () {
  if (upload && $("uploadChip").classList.contains("failed")) $("uploadBox").classList.remove("hidden");
});
on("btnRetryUpload", "click", function () {
  $("uploadBox").classList.add("hidden");
  runUpload();
});
on("btnDiscardUpload", "click", function () {
  clearPending();
  keepAwake(false);
  upload = null;
  $("uploadBox").classList.add("hidden");
  $("uploadChip").classList.add("hidden");
});

// a failed upload tries again by itself when the connection returns or you come back to the app
function autoResume() {
  const u = upload;
  if (!u || u.running || navigator.onLine === false) return;
  if (!$("uploadChip").classList.contains("failed")) return;
  u.auto = (u.auto || 0) + 1;
  if (u.auto > 3) return;                         // after 3 automatic tries, wait for you to tap Retry
  $("uploadBox").classList.add("hidden");
  runUpload();
}
window.addEventListener("online", function () {
  autoResume();
  if (feedError) loadVideos(true);                // the videos could not load earlier: try again now
});
document.addEventListener("visibilitychange", function () {
  if (document.hidden) { pauseAllFeed(); return; }     // the app is hidden: nothing keeps playing
  playCurrent();                                       // back again: the video on screen resumes
  if (upload && upload.running) keepAwake(true);       // the screen lock is released when the app is hidden
  autoResume();
});

on("btnUpload", "click", function () {
  if (!firebaseReady) { toast("Firebase is not set up yet. Check firebase.js.", null, null, "error"); return; }
  if (!currentUser()) { openLogin("Sign in to post your work."); return; }
  if (upload) { toast("Another video is still uploading. Please wait for it to finish.", null, null, "error"); return; }

  const d = postDraft;
  if (!d) { setPostMsg("Please choose a video first."); return; }

  const info = {
    title: $("postTitle").value.trim(),
    trade: $("postTrade").value.trim(),
    area: $("postArea").value.trim(),
    whatsapp: $("postWhatsapp").value.trim()
  };
  if (!info.title || !info.trade || !info.area) { setPostMsg("Please fill in every box."); return; }
  if (info.whatsapp.replace(/\D/g, "").length < 9) { setPostMsg("Enter a valid WhatsApp number."); return; }

  const len = d.end - d.start;
  if (len < MIN_SECONDS - 0.1) { setPostMsg("Your selected part is too short. Minimum is " + MIN_SECONDS + " seconds."); return; }
  if (len > MAX_SECONDS + 0.1) { setPostMsg("Your selected part is too long. Maximum is " + Math.round(MAX_SECONDS / 60) + " minutes."); return; }

  info.trade = info.trade.charAt(0).toUpperCase() + info.trade.slice(1);   // "welder" becomes "Welder"
  info.trimStart = round1(d.start);
  info.trimEnd = round1(d.end);
  info.duration = round1(len);
  const mine = profiles[currentUser().uid] || {};
  if (mine.photo) info.ownerPhoto = mine.photo;       // the permanent picture link, saved with the post
  if (postLoc) { info.lat = postLoc.lat; info.lng = postLoc.lng; }

  startUpload(d.file, info, d.coverBlob, d.coverUrl);   // uploads in the background
  clearDraft();                                          // so the same video cannot be posted twice
  $("postTitle").value = "";
  setPostMsg("");
  showPage("feed");
});

// ---------- 13b. SETTINGS ----------
const SUPPORT_PHONE = "23324157319";    // put your support WhatsApp number here, like 233241234567

// Simple starting texts. Have them checked before the Play Store version.
const INFO = {
  guidelines: {
    title: "Community Guidelines",
    text: [
      "WorkShow GH helps artisans show real work and helps customers find them.",
      "Post only your own work. Do not upload other people's videos as yours.",
      "Be honest about your trade, your area and your WhatsApp number.",
      "No nudity, violence, hate, scams or illegal services.",
      "Be respectful to everyone. Videos that break these rules can be removed."
    ]
  },
  terms: {
    title: "Terms of Service",
    text: [
      "WorkShow GH connects customers with artisans. We are not part of any agreement, price or payment between them.",
      "Artisans are responsible for their videos, their services and the quality of their work.",
      "You must own or have permission to use the videos you post. By posting, you allow WorkShow GH to show them in the app.",
      "We may remove videos or accounts that break the community guidelines.",
      "These terms may change as the app grows."
    ]
  },
  privacy: {
    title: "Privacy Policy",
    text: [
      "When you sign in with Google, we receive your name, email and photo.",
      "We store the videos, captions, area and WhatsApp number you post. These are public so customers can find and contact you.",
      "If you add your location when posting, only a general area (about 1 km) is saved.",
      "A customer's location is used on their phone to sort videos. We do not save it.",
      "Your data is stored with Google Firebase and Cloudinary. We do not sell your data.",
      "You can delete your account any time in Settings. This removes your profile and your posts from the app. The video files themselves may stay in our storage until we remove them."
    ]
  }
};

function syncSettings() {
  $("switchNear").classList.toggle("on", nearOn);
}

on("btnMore", "click", function () { showPage("settings"); });
on("btnSettingsBack", "click", function () { showPage("profile"); });
on("btnInfoBack", "click", function () { showPage("settings"); });

on("rowNear", "click", function () { setNear(!nearOn, true); });

on("rowSupport", "click", function () {
  if (SUPPORT_PHONE.indexOf("X") !== -1) { toast("The support number is not set yet.", null, null, "error"); return; }
  window.open("https://wa.me/" + SUPPORT_PHONE + "?text=" +
    encodeURIComponent("Hi WorkShow GH support, I need help with"), "_blank");
});

document.querySelectorAll("[data-info]").forEach(function (row) {
  row.addEventListener("click", function () {
    const d = INFO[row.dataset.info];
    $("infoTitle").textContent = d.title;
    $("infoBody").innerHTML = d.text.map(function (t) { return "<p>" + esc(t) + "</p>"; }).join("");
    showPage("info");
  });
});

on("rowSwitch", "click", function () {
  renderAccounts();
  $("accountsBox").classList.remove("hidden");
});

on("rowLogout", "click", function () {
  logout().then(function () {
    profileKey = null;
    showPage("feed");
  });
});

// ---------- 13d. DELETE ACCOUNT ----------
on("rowDelete", "click", function () {
  if (upload) { toast("Wait for your video upload to finish first.", null, null, "error"); return; }
  $("delAccBox").classList.remove("hidden");
});
on("btnCancelDelAcc", "click", function () { $("delAccBox").classList.add("hidden"); });

on("btnConfirmDelAcc", "click", function () {
  const user = currentUser();
  if (!user) { $("delAccBox").classList.add("hidden"); return; }
  const btn = $("btnConfirmDelAcc");
  btn.disabled = true;
  btn.textContent = "Deleting...";

  deleteMyAccount().then(function () {
    accounts = accounts.filter(function (a) { return a.uid !== user.uid; });
    saveList("ws_accounts", accounts);
    clearPending();
    delete profiles[user.uid];
    profileKey = null;
    resetExplore();
    $("delAccBox").classList.add("hidden");
    showPage("feed");
    loadVideos();
    toast("Your account was deleted", null, null, "success");
  }).catch(function (err) {
    $("delAccBox").classList.add("hidden");
    toast((err && err.message) || "Could not delete your account. Try again.", null, null, "error");
  }).then(function () {
    btn.disabled = false;
    btn.textContent = "Delete my account";
  });
});

// ---------- 13c. EDIT PROFILE (like TikTok) ----------
const FIELDS = {
  name:  { label: "Profile name", max: 40, hint: "Your name or business name" },
  bio:   { label: "Bio", max: 150, multiline: true, hint: "e.g. Plumber with 10 years experience in Accra" },
  trade: { label: "Trade", max: 30, list: "tradeList", hint: "e.g. Plumber, Welder, Mason" },
  area:  { label: "Area", max: 60, hint: "e.g. Madina, Accra" },
  phone: { label: "WhatsApp number", max: 15, type: "tel", hint: "e.g. 0241234567" }
};
let editKey = null;

// show the new name and photo on the videos in Home
function applyProfileToVideos() {
  videos.forEach(applyProfileTo);
  if (!feedOverride) renderFeed();
}

function renderEditRows() {
  const user = currentUser();
  if (!user) return;
  const p = profiles[user.uid] || {};
  const vals = {
    name: p.name || user.displayName || "",
    bio: p.bio || "",
    trade: p.trade || "",
    area: p.area || "",
    phone: p.phone ? "0" + cleanPhone(p.phone).slice(3) : ""
  };
  $("editRows").innerHTML = Object.keys(FIELDS).map(function (k) {
    const v = vals[k];
    return '<button class="edit-row" data-field="' + k + '">' +
      '<div class="edit-col"><small>' + FIELDS[k].label + '</small>' +
      '<span class="' + (v ? "" : "empty-val") + '">' +
      (v ? esc(v) : "Add " + FIELDS[k].label.toLowerCase()) + '</span></div>' +
      '<span class="pen">✎</span></button>';
  }).join("");
}

function openEdit() {
  const user = currentUser();
  if (!user) return;
  const p = profiles[user.uid] || {};
  $("editPhoto").src = p.photo || user.photoURL || avatar(user.displayName || "Me");
  $("editMsg").textContent = "";
  renderEditRows();
  showPage("edit");
}

on("btnEditProfile", "click", openEdit);
on("btnEditBack", "click", function () { showPage("profile"); });

// ----- edit one field -----
function openField(key) {
  const user = currentUser();
  if (!user) return;
  const cfg = FIELDS[key];
  editKey = key;
  const p = profiles[user.uid] || {};
  let cur = p[key] || "";
  if (key === "name" && !cur) cur = user.displayName || "";
  if (key === "phone" && cur) cur = "0" + cleanPhone(cur).slice(3);

  $("fieldTitle").textContent = cfg.label;
  $("fieldArea").classList.toggle("hidden", !cfg.multiline);
  $("fieldInput").classList.toggle("hidden", !!cfg.multiline);
  const box = cfg.multiline ? $("fieldArea") : $("fieldInput");
  box.value = cur;
  box.maxLength = cfg.max;
  box.placeholder = cfg.hint;
  $("fieldInput").type = cfg.type || "text";
  if (cfg.list) $("fieldInput").setAttribute("list", cfg.list);
  else $("fieldInput").removeAttribute("list");
  $("fieldMsg").textContent = "";
  $("fieldBox").classList.remove("hidden");
  box.focus();
}

$("editRows").addEventListener("click", function (e) {
  const row = e.target.closest(".edit-row");
  if (row) openField(row.dataset.field);
});
on("btnFieldCancel", "click", function () { $("fieldBox").classList.add("hidden"); });

on("btnFieldSave", "click", function () {
  const user = currentUser();
  if (!user || !editKey || !firebaseReady) return;
  const cfg = FIELDS[editKey];
  let val = (cfg.multiline ? $("fieldArea") : $("fieldInput")).value.trim();

  if (editKey === "name" && !val) { $("fieldMsg").textContent = "Please enter a name."; return; }
  if (editKey === "phone" && val) {
    if (val.replace(/\D/g, "").length < 9) { $("fieldMsg").textContent = "Enter a valid WhatsApp number."; return; }
    val = cleanPhone(val);
  }
  if (editKey === "trade" && val) val = val.charAt(0).toUpperCase() + val.slice(1);

  const data = {};
  data[editKey] = val;
  const btn = $("btnFieldSave");
  btn.disabled = true;
  $("fieldMsg").textContent = "Saving...";

  saveProfile(user.uid, data).then(function () {
    profiles[user.uid] = Object.assign({}, profiles[user.uid] || {}, data);
    $("fieldBox").classList.add("hidden");
    renderEditRows();
    applyProfileToVideos();
    toast("Profile saved", null, null, "success");
  }).catch(function (err) {
    $("fieldMsg").textContent = "Could not save. Try again.";
    toast((err && err.message) || "Could not save your profile.", null, null, "error");
  }).then(function () {
    btn.disabled = false;
  });
});

// ----- change photo: pick, move and zoom, then save -----
const CROP = 300;                 // size of the crop square on screen
let cropImg = null, cropScale = 1, cropMin = 1, cropX = 0, cropY = 0;

function drawCrop() {
  const c = $("cropCanvas").getContext("2d");
  c.fillStyle = "#000";
  c.fillRect(0, 0, CROP, CROP);
  c.drawImage(cropImg, cropX, cropY, cropImg.width * cropScale, cropImg.height * cropScale);
}

function limitCrop() {        // the photo must always cover the square
  const w = cropImg.width * cropScale;
  const h = cropImg.height * cropScale;
  cropX = Math.min(0, Math.max(CROP - w, cropX));
  cropY = Math.min(0, Math.max(CROP - h, cropY));
}

function openCrop(file) {
  const img = new Image();
  img.onload = function () {
    cropImg = img;
    cropMin = Math.max(CROP / img.width, CROP / img.height);
    cropScale = cropMin;
    cropX = (CROP - img.width * cropScale) / 2;
    cropY = (CROP - img.height * cropScale) / 2;
    $("cropZoom").value = 100;
    drawCrop();
    $("cropBox").classList.remove("hidden");
  };
  img.onerror = function () { toast("Could not read this photo.", null, null, "error"); };
  img.src = URL.createObjectURL(file);
}

document.querySelectorAll(".pick-photo").forEach(function (el) {
  el.addEventListener("click", function () { $("editFile").click(); });
});
on("editFile", "change", function () {
  const file = $("editFile").files[0];
  if (file) openCrop(file);
  $("editFile").value = "";
});

// zoom with the slider (the middle of the photo stays in place)
on("cropZoom", "input", function () {
  const cx = (CROP / 2 - cropX) / cropScale;
  const cy = (CROP / 2 - cropY) / cropScale;
  cropScale = cropMin * ($("cropZoom").value / 100);
  cropX = CROP / 2 - cx * cropScale;
  cropY = CROP / 2 - cy * cropScale;
  limitCrop();
  drawCrop();
});

// move the photo with your finger
(function () {
  const cv = $("cropCanvas");
  let dragging = false, lastX = 0, lastY = 0;
  cv.addEventListener("pointerdown", function (e) {
    dragging = true;
    lastX = e.clientX;
    lastY = e.clientY;
    cv.setPointerCapture(e.pointerId);
  });
  cv.addEventListener("pointermove", function (e) {
    if (!dragging || !cropImg) return;
    const k = CROP / cv.clientWidth;
    cropX += (e.clientX - lastX) * k;
    cropY += (e.clientY - lastY) * k;
    lastX = e.clientX;
    lastY = e.clientY;
    limitCrop();
    drawCrop();
  });
  const stop = function () { dragging = false; };
  cv.addEventListener("pointerup", stop);
  cv.addEventListener("pointercancel", stop);
})();

on("btnCropCancel", "click", function () { $("cropBox").classList.add("hidden"); });

on("btnCropDone", "click", function () {
  const user = currentUser();
  if (!user || !cropImg || !firebaseReady) return;

  const out = document.createElement("canvas");
  out.width = 400;
  out.height = 400;
  const k = 400 / CROP;
  out.getContext("2d").drawImage(cropImg, cropX * k, cropY * k,
    cropImg.width * cropScale * k, cropImg.height * cropScale * k);

  $("cropBox").classList.add("hidden");
  $("editPhoto").src = out.toDataURL("image/jpeg", 0.8);      // a preview only. The saved picture is the online link below.
  $("editMsg").textContent = "Uploading photo...";

  out.toBlob(function (blob) {
    if (!blob) {
      $("editMsg").textContent = "";
      toast("Could not read this photo.", null, null, "error");
      return;
    }
    uploadImage(blob).then(function (url) {
      // the permanent online link is what gets saved in your profile (never a temporary one)
      return saveProfile(user.uid, { photo: url }).then(function () { return url; });
    }).then(function (url) {
      profiles[user.uid] = Object.assign({}, profiles[user.uid] || {}, { photo: url });
      $("editPhoto").src = url;
      $("editMsg").textContent = "";
      applyProfileToVideos();
      updateAvatars();
      toast("Profile photo saved", null, null, "success");
    }).catch(function (err) {
      $("editMsg").textContent = "";
      toast((err && err.message) || "Could not save the photo.", null, null, "error");
    });
  }, "image/jpeg", 0.88);
});

// ---------- 14. START THE APP ----------

if (firebaseReady) {
  auth.onAuthStateChanged(function (user) {
    if (user) {
      closeLogin();
      rememberAccount(user);
      checkPending(user);                 // a video that uploaded but was never published
      $("accountsBox").classList.add("hidden");
      if ($("page-profile").classList.contains("active")) {
        profileKey = user.uid;
        renderProfile();
      }
    } else if (["page-profile", "page-post", "page-edit", "page-settings"].some(function (id) {
      return $(id).classList.contains("active");
    })) {
      profileKey = null;                  // signed out while on an account page: back to Home
      showPage("feed");
    }
    // the videos are public, but if the first load came back empty, ask again now
    if (feedLoaded && !$("feed").querySelector(".video-card")) loadVideos(true);
  });
}
loadVideos();                             // public videos load for everyone, signed in or not

// ---------- 15. PULL DOWN TO REFRESH ----------
function resetPull() {
  const ind = $("pullIndicator");
  ind.style.transition = "";
  ind.style.opacity = 0;
  ind.style.transform = "translateY(0)";
  ind.classList.remove("loading");
}

function refreshFeed() {
  if (refreshing) return;
  refreshing = true;
  const ind = $("pullIndicator");
  ind.style.transition = "";
  ind.style.opacity = 1;
  ind.style.transform = "translateY(50px)";
  ind.classList.add("loading");
  const minWait = new Promise(function (r) { setTimeout(r, 800); });
  Promise.all([loadVideos(true), minWait]).then(function () {
    refreshing = false;
    resetPull();
  });
}

(function () {
  const feed = $("feed");
  const ind = $("pullIndicator");
  let startY = 0, pull = 0, pulling = false;

  feed.addEventListener("touchstart", function (e) {
    pulling = feed.scrollTop <= 0 && !refreshing;      // only when you are on the first video
    startY = e.touches[0].clientY;
    pull = 0;
  }, { passive: true });

  feed.addEventListener("touchmove", function (e) {
    if (!pulling) return;
    pull = e.touches[0].clientY - startY;
    if (pull > 0) {
      ind.style.transition = "none";
      ind.style.opacity = Math.min(pull / 80, 1);
      ind.style.transform = "translateY(" + (Math.min(pull, 140) * 0.45) + "px)";
    }
  }, { passive: true });

  feed.addEventListener("touchend", function () {
    if (!pulling) return;
    pulling = false;
    if (pull > 80) refreshFeed(); else resetPull();
  }, { passive: true });

  feed.addEventListener("touchcancel", function () {
    pulling = false;
    resetPull();
  }, { passive: true });
})();
// ---------- 16. CONNECTION CHECK: tap the "WorkShow GH" logo 5 times ----------
(function () {
  const logo = document.querySelector(".logo");
  if (!logo) return;
  let taps = 0, timer = null;
  logo.addEventListener("click", function () {
    taps++;
    clearTimeout(timer);
    timer = setTimeout(function () { taps = 0; }, 2500);
    if (taps >= 5) {
      taps = 0;
      toast("Checking the connection...");
      runDiagnostics().then(function (text) { alert(text); });
    }
  });
})();
// END OF FILE