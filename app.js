/* ==========================================================
   WorkShow GH - app.js (complete, fixed)
   ========================================================== */

// ---------- 0. SETTINGS ----------
const MIN_SECONDS = 15;    // minimum video length: 15 seconds
const MAX_SECONDS = 300;   // maximum video length: 5 minutes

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

// hide the splash screen after 3 seconds at most
function hideSplash() {
  const s = $("splash");
  if (s) s.className = "hide";
}
setTimeout(hideSplash, 3000);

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
function loadVideos() {
  videos = DUMMY.slice();
  renderFeed();                          // show the test videos right away

  if (!firebaseReady) return;

  loadVideosFromFirebase().then(function (list) {
    if (!list.length) return;            // nothing posted yet: keep the feed as it is
    list.forEach(function (v) { v.real = true; });
    videos = list.concat(DUMMY);         // real videos first, test ones after
    renderFeed();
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
function showPage(name) {
  if (name === "profile" && !profileKey) { openLogin("Sign in to view your profile."); return; }
  if (name === "post" && !currentUser()) { openLogin("Sign in to post your work."); return; }

  document.querySelectorAll(".page").forEach(function (p) { p.classList.remove("active"); });
  $("page-" + name).classList.add("active");

  // settings and info pages count as part of Profile
  const tab = (name === "settings" || name === "info") ? "profile" : name;
  document.querySelectorAll(".nav-btn").forEach(function (b) {
    b.classList.toggle("active", b.dataset.page === tab);
  });

  // no logo / search / category bar on profile and settings
  document.body.classList.toggle("no-topbar", tab === "profile");

  if (name === "saved") renderSaved();
  if (name === "profile") renderProfile();
  if (name === "settings") syncSettings();
  if (name === "post") $("postMsg").textContent = "";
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

// ================= PART 2 STARTS HERE =================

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
  }, function () {
    chip.textContent = "📍 Near me";
    syncSettings();
    alert("Location is blocked. In Chrome, tap the lock icon next to the address, then Permissions, and allow Location.");
  }, { enableHighAccuracy: false, timeout: 10000, maximumAge: 600000 });
}
on("chipNear", "click", function () { setNear(!nearOn); });

// artisan: save the general location of their work when posting
on("btnLocate", "click", function () {
  if (!navigator.geolocation) { $("locMsg").textContent = "This phone cannot share its location."; return; }
  $("locMsg").textContent = "Finding your location...";
  navigator.geolocation.getCurrentPosition(function (pos) {
    postLoc = {
      lat: Math.round(pos.coords.latitude * 100) / 100,     // rounded to about 1 km
      lng: Math.round(pos.coords.longitude * 100) / 100
    };
    $("locMsg").textContent = "Location saved ✅ Only your general area is shared, not your exact spot.";
  }, function () {
    $("locMsg").textContent = "Could not get your location. You can still post without it.";
  }, { timeout: 10000 });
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

  if (!a && !isMe) return;

  const name = isMe ? (user.displayName || "Me") : a.name;
  $("profPhoto").src = isMe ? (user.photoURL || avatar(name)) : a.photo;
  $("profName").innerHTML = esc(name) +
    (a && a.verified ? ' <span class="badge">✔ Verified</span>' : "");
  $("profTrade").textContent = a ? "🛠 " + a.trade : "";
  $("profArea").textContent = a ? "📍 " + a.area : "";
  $("profPhone").textContent = a ? "📞 0" + cleanPhone(a.phone).slice(3) : "";

  const wa = $("profWhatsapp");
  wa.classList.toggle("hidden", isMe || !a);
  if (a) wa.href = whatsappLink(a);

  $("btnAccounts").classList.toggle("hidden", !isMe);
  $("btnMore").classList.toggle("hidden", !isMe);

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
      setPostMsg("Uploading... " + percent + "%");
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

// ---------- 13b. SETTINGS ----------
const SUPPORT_PHONE = "233241573199";    // put your support WhatsApp number here, like 233241234567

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

// END OF FILE
