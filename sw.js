const CACHE_NAME = "yks-pano-v47";
const FONT_CACHE = "yks-pano-fonts-v1";
const ASSETS = [
  "./",
  "./index.html",
  "./styles.min.css",
  "./app.min.js",
  "./manifest.webmanifest?v=43",
  "./icon.svg?v=43",
  "./icon-192.png?v=43",
  "./icon-512.png?v=43",
  "./apple-touch-icon.png?v=43"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS))
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME && k !== FONT_CACHE).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);

  // Google Fonts: persistent cache-first for instant offline typography
  if (url.origin === "https://fonts.googleapis.com" || url.origin === "https://fonts.gstatic.com") {
    event.respondWith(
      caches.open(FONT_CACHE).then((cache) =>
        cache.match(event.request).then((cached) => {
          if (cached) return cached;
          return fetch(event.request).then((res) => {
            if (res && (res.status === 200 || res.type === "opaque")) {
              cache.put(event.request, res.clone());
            }
            return res;
          }).catch(() => cached);
        })
      )
    );
    return;
  }

  if (url.origin !== self.location.origin) return;

  // Encrypted data, HTML shell, JS & CSS: network-first (always fresh & version-matched when online, cached offline)
  const isFreshFirst =
    url.pathname.endsWith(".json") ||
    url.pathname.endsWith("/") ||
    url.pathname.endsWith(".html") ||
    url.pathname.endsWith(".js") ||
    url.pathname.endsWith(".css");
  if (isFreshFirst) {
    event.respondWith(
      fetch(event.request)
        .then((res) => {
          if (res && res.status === 200) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
          }
          return res;
        })
        .catch(() => caches.match(event.request))
    );
    return;
  }

  // Static shell & lazy-loaded modules (styles.min.css, app/cards/sim.min.js, icons): stale-while-revalidate
  event.respondWith(
    caches.match(event.request).then((cached) => {
      const net = fetch(event.request)
        .then((res) => {
          if (res && res.status === 200) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
          }
          return res;
        })
        .catch(() => cached);
      return cached || net;
    })
  );
});
