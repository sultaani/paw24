/* Pleasant Art World admin: keeps app files on the phone and falls back to saved pages when the signal drops. */
const STATIC = "paw-static-v1";
const PAGES = "paw-pages-v1";
const OFFLINE_URL = "/offline.html";

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches.open(STATIC).then((c) => c.addAll([OFFLINE_URL, "/logo.png", "/icons/icon-192.png"])).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => ![STATIC, PAGES].includes(k) && k.startsWith("paw-")).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

const isStatic = (url) => url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/") || url.pathname === "/logo.png" || /\.(?:woff2?|png|webp|svg|ico)$/.test(url.pathname);

function withTimeout(promise, ms) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("timeout")), ms);
    promise.then((v) => { clearTimeout(t); resolve(v); }, (e) => { clearTimeout(t); reject(e); });
  });
}

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;

  // Files whose names change when their content changes: keep forever, never ask the network twice.
  if (isStatic(url)) {
    e.respondWith(
      caches.open(STATIC).then(async (cache) => {
        const hit = await cache.match(req);
        if (hit) return hit;
        const res = await fetch(req);
        if (res.ok) cache.put(req, res.clone());
        return res;
      })
    );
    return;
  }

  // Admin pages opened directly: use the network, but if it is slow or gone, show the last copy of that page.
  if (req.mode === "navigate" && url.pathname.startsWith("/admin") && url.pathname !== "/admin/login") {
    e.respondWith((async () => {
      const cache = await caches.open(PAGES);
      const key = url.pathname + url.search;
      const saved = (await cache.match(key)) || (await cache.match(url.pathname));
      try {
        const res = saved ? await withTimeout(fetch(req), 6000) : await fetch(req);
        if (res.ok && !res.redirected && (res.headers.get("content-type") || "").includes("text/html")) cache.put(key, res.clone());
        return res;
      } catch {
        return saved || (await caches.match(OFFLINE_URL)) || Response.error();
      }
    })());
  }
});
