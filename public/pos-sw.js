// Keeps the counter billing screen working with no internet. It only touches /kitchen/pos and the site's own script and
// style files; every other request goes straight to the network as normal. Bills themselves are saved by the page.
const CACHE = "birch-pos-v1";
const PAGE = "/kitchen/pos";

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(Promise.all([self.clients.claim(), caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k))))])));

// The page tells us which files it loaded, so the first visit is cached too, not only the second.
self.addEventListener("message", (e) => {
  if (e.data?.type !== "warm") return;
  e.waitUntil(
    caches.open(CACHE).then(async (c) => {
      for (const u of [...(e.data.urls || []), e.data.page || PAGE]) {
        try {
          if (await c.match(u)) continue;
          const r = await fetch(u, { credentials: "same-origin" });
          if (r.ok && !r.redirected) await c.put(u, r);
        } catch {}
      }
    }),
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  const isStatic = url.pathname.startsWith("/_next/static/");
  const isPage = url.pathname === PAGE && req.mode === "navigate";
  if (!isStatic && !isPage) return;
  if (isStatic) {
    // Files with a hash in the name never change: cache first.
    e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((r) => { if (r.ok) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); } return r; })));
    return;
  }
  // The page: fresh from the network when there is one, the saved copy when there is not.
  e.respondWith(
    fetch(req).then((r) => { if (r.ok && !r.redirected) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(PAGE, copy)); } return r; }).catch(() => caches.match(PAGE).then((hit) => hit || Response.error())),
  );
});
