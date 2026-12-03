/* ==========================================================
   WorkShow GH - app.js (complete)  -  PART 1 of 2
   ========================================================== */

// ---------- 0. SETTINGS ----------
const MIN_SECONDS = 15;    // minimum video length: 15 seconds
const MAX_SECONDS = 180;   // maximum video length: 3 minutes

// ---------- 1. DUMMY DATA (so the feed is never empty) ----------
const SAMPLE = "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/";

function avatar(name) {
  return "https://ui-avatars.com/api/?background=ffc800&color=000&size=200&name=" +
    encodeURIComponent(name);
}

const DUMMY = [
  { id: "v1", title: "Fixing a leaking kitchen pipe #plumber #madina", name: "Kofi Mensah", trade: "Plumber",
    area: "Madina, Accra", phone: "233240000001", verified: true,
    photo: avatar("Kofi Mensah"), videoUrl: SAMPLE + "ForBiggerBlazes.mp4", likes: 124 },
  { id: "v2", title: "New bathroom installation #plumber", name: "Kofi Mensah", trade: "Plumber",
    area: "Madina, Accra", phone: "233240000001", verified: true,
    photo: avatar("Kofi Mensah"), videoUrl: SAMPLE + "ForBiggerEscapes.mp4", likes: 89 },
  { id: "v3", title: "Borehole pump repair #plumber #tema", name: "Yaw Boateng", trade: "Plumber",
    area: "Tema, Accra", phone: "233240000002", verified: false,
    photo: avatar("Yaw Boateng"), videoUrl: SAMPLE + "ForBiggerFun.mp4", likes: 45 },
  { id: "v4", title: "Kente-style dress for a wedding #tailor #osu", name: "Ama Serwaa", trade: "Tailor",
    area: "Osu, Accra", phone: "233240000003", verified: true,
    photo: avatar("Ama Serwaa"), videoUrl: SAMPLE + "ForBiggerJoyrides.mp4", likes: 310 },
  { id: "v5", title: "Men's suit, made to measure #tailor", name: "Kwame Asante", trade: "Tailor",
    area: "Dansoman, Accra", phone: "233240000004", verified: false,
    photo: avatar("Kwame Asante"), videoUrl: SAMPLE + "ForBiggerMeltdowns.mp4", likes: 67 },
  { id: "v6", title: "Knotless braids, full head #hair #eastlegon", name: "Efua Hair Studio", trade: "Hair stylist",
    area: "East Legon, Accra", phone: "233240000005", verified: true,
    photo: avatar("Efua Hair"), videoUrl: SAMPLE + "ForBiggerBlazes.mp4", likes: 502 },
  { id: "v7", title: "Wig installation and styling #hair #madina", name: "Abena Styles", trade: "Hair stylist",
    area: "Madina, Accra", phone: "233240000006", verified: false,
    photo: avatar("Abena Styles"), videoUrl: SAMPLE + "ForBiggerEscapes.mp4", likes: 178 }
];

// approximate locations so you can test "Near me" with the dummy videos
const DUMMY_COORDS = {
  v1: [5.67, -0.17], v2: [5.67, -0.17], v3: [5.67, -0.02], v4: [5.56, -0.18],
  v5: [5.55, -0.26], v6: [5.64, -0.16], v7: [5.67, -0.17]
};
DUMMY.forEach(function (v) {
  const c = DUMMY_COORDS[v.id];
  if (c) { v.lat = c[0]; v.lng = c[1]; }
});

// ---------- 2. STATE ----------
let videos = DUMMY.slice();   // the list the feed shows
let currentCat = "All";
let searchText = "";
let profileKey = null;        // who we are looking at (owner id or phone)
let soundOn = false;          // turns on after your first tap
let nearOn = false;           // "Near me" switch
let myLoc = null;             // the customer's location (stays on their phone)
let postLoc = null;           // the artisan's location when posting
let profiles = {};            // saved profiles: name, photo, bio...

function loadList(key) {
  try { return JSON.parse(localStorage.getItem(key)) || []; }
  catch (e) { return []; }
}
function saveList(key, list) {
  try { localStorage.setItem(key, JSON.stringify(list)); } catch (e) {}
}
let likedIds = loadList("ws_likes");
let savedIds = loadList("ws_saves");

// ---------- 3. HELPERS ----------
function $(id) { return document.getElementById(id); }

function on(id, eventName, fn) {          // safe: does nothing if the element is missing
  const el = $(id);
  if (el) el.addEventListener(eventName, fn);
}

// hide the splash screen after 3 seconds at most (a tap skips it)
function hideSplash() {
  const s = $("splash");
  if (s) s.className = "hide";
}
setTimeout(hideSplash, 3000);
on("splash", "click", hideSplash);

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
  // real videos: the number already includes your like. Dummy videos: we add +1 ourselves.
  return v.real ? v.likes : v.likes + (isLiked(v.id) ? 1 : 0);
}

function findVideo(id) {
  return videos.find(function (x) { return x.id === id; });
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

// ---------- 4. FILTER (category + search + near me) ----------
function getFiltered() {
  const skip = ["in", "at", "near"];
  const words = searchText.toLowerCase().split(/\s+/)
    .filter(function (w) { return w && !skip.includes(w); });

  const list = videos.filter(function (v) {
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

// ---------- 5. LOAD VIDEOS (test videos first, then Firebase) ----------
function loadVideos(keepFeed) {
  if (!keepFeed) {
    videos = DUMMY.slice();
    renderFeed();                        // show the test videos right away
  }
  if (!firebaseReady) return Promise.resolve();

  return Promise.all([
    loadVideosFromFirebase(),
    loadProfiles().catch(function () { return {}; })
  ]).then(function (results) {
    const list = results[0];
    profiles = results[1];
    if (list.length) {
      list.forEach(function (v) {
        v.real = true;
        const p = profiles[v.ownerId];
        if (p) {                         // use the name and photo from the profile
          if (p.name) v.name = p.name;
          if (p.photo) v.photo = p.photo;
        }
      });
      videos = list.concat(DUMMY);       // real videos first, test ones after
      renderFeed();
    }
    if ($("page-profile").classList.contains("active")) renderProfile();
  }).catch(function (err) {
    console.log("Could not load videos:", err);   // the feed stays as it is
  });
}

// ---------- 6. THE FEED ----------
function cardHTML(v) {
  const liked = isLiked(v.id);
  const saved = savedIds.includes(v.id);
  const heart = '<svg viewBox="0 0 24 24" width="38" height="38" fill="currentColor"><path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/></svg>';
  const mark = '<svg viewBox="0 0 24 24" width="38" height="38" fill="currentColor"><path d="M17 3H7c-1.1 0-1.99.9-1.99 2L5 21l7-3 7 3V5c0-1.1-.9-2-2-2z"/></svg>';
  const shareIcon = '<svg viewBox="0 0 24 24" width="36" height="36" fill="currentColor"><path d="M18 16.08c-.76 0-1.44.3-1.96.77L8.91 12.7c.05-.23.09-.46.09-.7s-.04-.47-.09-.7l7.05-4.11c.54.5 1.25.81 2.04.81 1.66 0 3-1.34 3-3s-1.34-3-3-3-3 1.34-3 3c0 .24.04.47.09.7L8.04 9.81C7.5 9.31 6.79 9 6 9c-1.66 0-3 1.34-3 3s1.34 3 3 3c.79 0 1.5-.31 2.04-.81l7.12 4.16c-.05.21-.08.43-.08.65 0 1.61 1.31 2.92 2.92 2.92 1.61 0 2.92-1.31 2.92-2.92s-1.31-2.92-2.92-2.92z"/></svg>';
  const far = (v.km !== null && v.km !== undefined) ? " &nbsp;•&nbsp; " + formatKm(v.km) : "";

  return `
  <div class="video-card" data-id="${v.id}" data-owner="${esc(ownerKey(v))}">
    <video src="${esc(v.videoUrl)}" loop muted playsinline preload="metadata"></video>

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
      <img class="avatar-btn artisan-name" src="${esc(v.photo)}" alt="">
      <button class="action-btn btn-like ${liked ? "active" : ""}">
        ${heart}<small>${likeCount(v)}</small>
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

// plays only the video you are looking at
const observer = new IntersectionObserver(function (entries) {
  entries.forEach(function (entry) {
    const vid = entry.target;
    if (entry.isIntersecting) {
      vid.muted = !soundOn;
      vid.play().catch(function () {
        vid.muted = true;                       // phone blocked sound: play without it
        vid.play().catch(function () {});
      });
    } else {
      vid.pause();
    }
  });
}, { root: $("feed"), threshold: 0.7 });

function renderFeed() {
  const list = getFiltered();
  const feed = $("feed");
  feed.innerHTML = list.map(cardHTML).join("");
  feed.scrollTop = 0;
  $("feedEmpty").classList.toggle("hidden", list.length > 0);
  feed.querySelectorAll("video").forEach(function (vid) { observer.observe(vid); });
}

// ---------- 7. LIKE, SAVE, SHARE ----------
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
    card.querySelector(".btn-like small").textContent = likeCount(v);
    card.querySelector(".btn-save").classList.toggle("active", saved);
    card.querySelector(".btn-save small").textContent = saved ? "Saved" : "Save";
  });
}
// like reaction: emojis float up from the like button
const REACTIONS = ["❤️", "🔧", "🛠️",  "🔥", "⚡", "🔨", ];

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
  const v = findVideo(id);
  if (!v) return;

  // Likes on real videos are counted in Firebase, so you must be signed in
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

  // tap on the video = pause / play
  const vid = card.querySelector("video");
  if (vid.paused) vid.play(); else vid.pause();
});

// first tap anywhere turns the sound on (no speaker button needed)
document.addEventListener("click", function () {
  if (soundOn) return;
  soundOn = true;
  document.querySelectorAll("#feed video").forEach(function (vid) { vid.muted = false; });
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
      '<img src="' + esc(a.photo) + '" alt="">' +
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
    alert(err.message);
  });
});
$("accountsList").addEventListener("click", function (e) {
  const item = e.target.closest(".account-item");
  if (!item) return;
  const me = currentUser();
  if (me && me.uid === item.dataset.uid) { $("accountsBox").classList.add("hidden"); return; }
  loginWithGoogle(item.dataset.email).catch(function (err) { alert(err.message); });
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

function showPage(name) {
  if (name === "profile" && !profileKey) { openLogin("Sign in to view your profile."); return; }
  if (name === "post" && !currentUser()) { openLogin("Sign in to post your work."); return; }
  if (name === "edit" && !currentUser()) { openLogin("Sign in to edit your profile."); return; }

  document.querySelectorAll(".page").forEach(function (p) { p.classList.remove("active"); });
  $("page-" + name).classList.add("active");

  // settings, info and edit pages count as part of Profile
  const tab = (name === "settings" || name === "info" || name === "edit") ? "profile" : name;
  document.querySelectorAll(".nav-btn").forEach(function (b) {
    b.classList.toggle("active", b.dataset.page === tab);
  });

  // no logo / search / category bar on profile and settings
  document.body.classList.toggle("no-topbar", tab === "profile");
  document.body.classList.toggle("solid-top", name !== "feed");

  if (name === "saved") renderSaved();
  if (name === "profile") renderProfile();
  if (name === "settings") syncSettings();
  if (name === "post") { $("postMsg").textContent = ""; prefillPost(); }
}

document.querySelectorAll(".nav-btn").forEach(function (btn) {
  btn.addEventListener("click", function () {
    if (btn.dataset.page === "profile") {
      const user = currentUser();
      profileKey = user ? user.uid : null;      // the Profile button shows YOUR profile
    }
    showPage(btn.dataset.page);
  });
});

// ---------- 10. CATEGORIES ----------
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

// ===== END OF PART 1 (paste Part 2 below this line) =====

// ==========================================================
//   PART 2 of 2
// ==========================================================

// ---------- 11. SEARCH (with history) ----------
let searchHistory = loadList("ws_history");     // last searches, saved on this phone

function renderHistory() {
  const box = $("searchHistory");
  if (!searchHistory.length) {
    box.innerHTML = '<p class="muted">Try: Plumber in Madina</p>';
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
  if (!navigator.geolocation) { alert("This phone cannot share its location."); return; }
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
      alert("Near me only works on the live website, not in the editor preview.");
    } else {
      alert(locationMessage(err));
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

// ---------- 12. SAVED PAGE + PROFILE PAGE ----------
function gridHTML(list) {
  return list.map(function (v) {
    return `<div class="thumb" data-id="${v.id}">
      <video src="${esc(v.videoUrl)}#t=0.5" muted playsinline preload="metadata"></video>
      <span>${esc(v.title)}</span>
    </div>`;
  }).join("");
}

// tap a small video -> jump to it in the feed
function goToVideo(id) {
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
$("profVideos").addEventListener("click", onGridClick);

function renderSaved() {
  const list = videos.filter(function (v) { return savedIds.includes(v.id); });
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
  const photo = p.photo || (isMe ? (user.photoURL || avatar(name)) : a.photo);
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
  $("statLikes").textContent = likes;

  const wa = $("profWhatsapp");
  const canChat = !isMe && !!phone;
  wa.classList.toggle("hidden", !canChat);
  if (canChat) wa.href = whatsappLink({ trade: trade || "service", phone: phone });

  $("btnAccounts").classList.toggle("hidden", !isMe);
  $("btnMore").classList.toggle("hidden", !isMe);
  $("btnEditProfile").classList.toggle("hidden", !isMe);

  $("profVideos").innerHTML = list.length
    ? gridHTML(list)
    : '<p class="muted" style="grid-column:1/4">No videos yet. Tap + to post your first one.</p>';
}

// ---------- 13. POST A VIDEO ----------
function setPostMsg(text) { $("postMsg").textContent = text; }

on("btnUpload", "click", function () {
  if (!firebaseReady) { setPostMsg("Firebase is not set up yet. Check firebase.js."); return; }
  if (!currentUser()) { openLogin("Sign in to post your work."); return; }

  const file = $("postFile").files[0];
  const info = {
    title: $("postTitle").value.trim(),
    trade: $("postTrade").value.trim(),
    area: $("postArea").value.trim(),
    whatsapp: $("postWhatsapp").value.trim()
  };

  if (!file) { setPostMsg("Please choose a video."); return; }
  if (!info.title || !info.trade || !info.area) { setPostMsg("Please fill in every box."); return; }
  if (info.whatsapp.replace(/\D/g, "").length < 9) { setPostMsg("Enter a valid WhatsApp number."); return; }
  info.trade = info.trade.charAt(0).toUpperCase() + info.trade.slice(1);   // "welder" becomes "Welder"
  if (postLoc) { info.lat = postLoc.lat; info.lng = postLoc.lng; }

  const btn = $("btnUpload");
  setPostMsg("Checking video...");

  getVideoDuration(file).then(function (secs) {
    if (secs < MIN_SECONDS) throw new Error("Video is too short. Minimum is " + MIN_SECONDS + " seconds.");
    if (secs > MAX_SECONDS) throw new Error("Video is too long. Maximum is " + Math.round(MAX_SECONDS / 60) + " minutes.");

    btn.disabled = true;
    $("postProgress").value = 0;
    $("postProgress").classList.remove("hidden");
    setPostMsg("Uploading... please wait");

    return uploadVideo(file, info, function (percent) {
      $("postProgress").value = percent;
      setPostMsg(percent >= 100 ? "Finishing up... please wait" : "Uploading... " + percent + "%");
    }).then(function () {
      setPostMsg("Done! Your video is live ✅");
      $("postFile").value = "";
      $("postTitle").value = "";
      loadVideos();
      showPage("feed");
    });
  }).catch(function (err) {
    setPostMsg((err && err.message) || "Upload failed. Try again.");
  }).then(function () {
    btn.disabled = false;
    $("postProgress").classList.add("hidden");
  });
});

// show the size of the chosen video
on("postFile", "change", function () {
  const f = $("postFile").files[0];
  if (!f) return;
  const mb = Math.round(f.size / 1048576);
  setPostMsg(mb > 50
    ? "Video size: " + mb + " MB. This is big and can take several minutes on mobile data. Recording in 720p makes videos much smaller."
    : "Video size: " + mb + " MB");
});

// ---------- 13b. SETTINGS ----------
const SUPPORT_PHONE = "233XXXXXXXXX";    // put your support WhatsApp number here, like 233241234567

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
      "To remove your videos or account, contact support."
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
  if (SUPPORT_PHONE.indexOf("X") !== -1) { alert("The support number is not set yet."); return; }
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

// ---------- 13c. EDIT PROFILE (like TikTok) ----------
const FIELDS = {
  name:  { label: "Profile name", max: 40, hint: "Your name or business name" },
  bio:   { label: "Bio", max: 150, multiline: true, hint: "e.g. Plumber with 10 years experience in Accra" },
  trade: { label: "Trade", max: 30, list: "tradeList", hint: "e.g. Plumber, Welder, Mason" },
  area:  { label: "Area", max: 60, hint: "e.g. Madina, Accra" },
  phone: { label: "WhatsApp number", max: 15, type: "tel", hint: "e.g. 0241234567" }
};
let editKey = null;

// show the new name and photo on the videos in the feed
function applyProfileToVideos() {
  videos.forEach(function (v) {
    const p = profiles[v.ownerId];
    if (p) {
      if (p.name) v.name = p.name;
      if (p.photo) v.photo = p.photo;
    }
  });
  renderFeed();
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
  }).catch(function (err) {
    $("fieldMsg").textContent = (err && err.message) || "Could not save. Try again.";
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
  img.onerror = function () { $("editMsg").textContent = "Could not read this photo."; };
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
  $("editPhoto").src = out.toDataURL("image/jpeg", 0.8);      // show it straight away
  $("editMsg").textContent = "Uploading photo...";

  out.toBlob(function (blob) {
    if (!blob) { $("editMsg").textContent = "Could not read this photo."; return; }
    uploadImage(blob).then(function (url) {
      return saveProfile(user.uid, { photo: url }).then(function () { return url; });
    }).then(function (url) {
      profiles[user.uid] = Object.assign({}, profiles[user.uid] || {}, { photo: url });
      $("editMsg").textContent = "Photo updated ✅";
      applyProfileToVideos();
    }).catch(function (err) {
      $("editMsg").textContent = (err && err.message) || "Could not upload the photo.";
    });
  }, "image/jpeg", 0.88);
});

// ---------- 14. START THE APP ----------
if (firebaseReady) {
  auth.onAuthStateChanged(function (user) {
    if (user) {
      closeLogin();
      rememberAccount(user);
      $("accountsBox").classList.add("hidden");
      if ($("page-profile").classList.contains("active")) {
        profileKey = user.uid;
        renderProfile();
      }
    }
  });
}
loadVideos();

// ---------- 15. PULL DOWN TO REFRESH ----------
let refreshing = false;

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

// END OF FILE