/**
 * App-shell cache only. Patient inputs are never written here.
 * They live in the page's memory until it is refreshed.
 */
const CACHE = "hpp-dose-check-v29";
const ASSETS = [
  "./",
  "./index.html",
  "./css/styles.css",
  "./js/engine.js",
  "./js/strings.js",
  "./js/display.js",
  "./js/build.js",
  "./js/logo.js",
  "./js/app.js",
  "./manifest.webmanifest",
  "./icon.svg",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/apple-touch-icon.png",
  "./fonts/IBMPlexSans-Regular.woff2",
  "./fonts/IBMPlexSans-SemiBold.woff2",
  "./fonts/IBMPlexSans-Bold.woff2",
  "./fonts/IBMPlexMono-Regular.woff2",
  "./fonts/IBMPlexMono-SemiBold.woff2",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(ASSETS)),
  );
});

let claimWhenActive = false;

self.addEventListener("message", (event) => {
  if (event.data === "skip-waiting") {
    claimWhenActive = true;
    self.skipWaiting();
  }
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => {
        if (claimWhenActive) return self.clients.claim();
        return undefined;
      }),
  );
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  event.respondWith(
    caches.match(event.request).then((cached) => {
      if (cached) return cached;
      return fetch(event.request).then((response) => {
        if (response && response.ok && new URL(event.request.url).origin === self.location.origin) {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(event.request, copy));
        }
        return response;
      });
    }),
  );
});
