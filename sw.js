/* WorkShow GH - service worker
   Saves the app files on the phone so the app opens fast
   and still opens with a weak connection. */

const CACHE = "workshow-gh-v1";
const FILES = ["./", "index.html", "style.css", "app.js", "firebase.js", "manifest.json"];

// 1. When installed: save the app files
self.addEventListener("install", function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(FILES); }));
  self.skipWaiting();
});

// 2. When activated: delete old saved versions
self.addEventListener("activate", function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k !== CACHE; })
        .map(function (k) { return caches.delete(k); }));
    })
  );
  self.clients.claim();
});

// 3. On every request: try the internet first, use the saved copy if offline
self.addEventListener("fetch", function (e) {
  if (e.request.method !== "GET") return;

  const url = new URL(e.request.url);
  if (url.origin !== location.origin) return;   // leave videos and Firebase alone

  e.respondWith(
    fetch(e.request)
      .then(function (res) {
        const copy = res.clone();
        caches.open(CACHE).then(function (c) { c.put(e.request, copy); });
        return res;
      })
      .catch(function () {
        return caches.match(e.request).then(function (r) {
          return r || caches.match("index.html");
        });
      })
  );
});

