// Lets Clipzer Studio open without internet. Online, the newest files always win.
const CACHE = "clipzer-studio";
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try { const res = await fetch(e.request); if (res.ok && res.status === 200) cache.put(e.request, res.clone()); return res; }
    catch { return (await cache.match(e.request, { ignoreSearch: true })) || Response.error(); }
  })());
});
