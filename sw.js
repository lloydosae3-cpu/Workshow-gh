/* WorkShow GH - service worker
   Saves the app files on the phone so the app opens fast,
   and still opens with a weak connection. */

const CACHE = "workshow-gh-v12";
const FILES = [
  "./", "index.html", "style.css", "app.js", "firebase.js",
  "manifest.json", "icon-192.png", "icon-512.png"
];

// 1. When installed: save the app files (one missing file will not stop the rest)
self.addEventListener("install", function (e) {
  e.waitUntil(
    caches.open(CACHE).then(function (cache) {
      return Promise.all(FILES.map(function (f) {
        return cache.add(f).catch(function () {});
      }));
    })
  );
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

// 3. Show the saved copy instantly, then refresh it in the background
self.addEventListener("fetch", function (e) {
  if (e.request.method !== "GET") return;
  const url = new URL(e.request.url);
  if (url.origin !== location.origin) return;   // leave videos and Firebase alone

  e.respondWith(
    caches.open(CACHE).then(function (cache) {
      return cache.match(e.request).then(function (cached) {
        const fresh = fetch(e.request).then(function (res) {
          cache.put(e.request, res.clone());
          return res;
        }).catch(function () { return cached || cache.match("index.html"); });
        return cached || fresh;
      });
    })
  );
});

// END OF FILE