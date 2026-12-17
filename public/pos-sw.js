// Keeps the counter billing and kitchen screens working with no internet, and helps guests on a weak connection (the file keeps its
// first name so devices that already installed it keep working).
// Keeps the counter billing and kitchen screens working with no internet. It only touches /kitchen/pos, /kitchen and the site's own script and
// style files; every other request goes straight to the network as normal. Bills themselves are saved by the page.
const CACHE = "birch-pos-v3";
const PAGES = ["/kitchen/pos", "/kitchen", "/kitchen/kots"];

// Every deploy brings new script files, and the old ones are never asked for again. Keep the newest few hundred so the
// cache cannot grow without end on a phone or the kitchen tablet. Saved pages (not under /_next/static) are kept.
const MAX_STATIC = 400;
async function trim(c) {
  const files = (await c.keys()).filter((r) => new URL(r.url).pathname.startsWith("/_next/static/"));
  for (const r of files.slice(0, Math.max(0, files.length - MAX_STATIC))) await c.delete(r);
}

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(Promise.all([self.clients.claim(), caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k))))])));

// The page tells us which files it loaded, so the first visit is cached too, not only the second.
self.addEventListener("message", (e) => {
  if (e.data?.type !== "warm") return;
  e.waitUntil(
    caches.open(CACHE).then(async (c) => {
      for (const u of [...(e.data.urls || []), ...(PAGES.includes(e.data.page) ? [e.data.page] : [])]) {
        try {
          if (await c.match(u)) continue;
          const r = await fetch(u, { credentials: "same-origin" });
          if (r.ok && !r.redirected) await c.put(u, r);
        } catch {}
      }
      await trim(c);
    }),
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  // Guests: the menu and a table's order page. The network gets 3 seconds; after that a phone that has seen the page before is shown
  // its saved copy (and the fresh copy still arrives in the background for next time). A first visit always waits for the network.
  // The server still checks every price and dish when an order is placed, so a saved page can never change what is charged.
  if (req.mode === "navigate" && (url.pathname === "/menu" || url.pathname.startsWith("/t/"))) {
    e.respondWith(
      (async () => {
        const cache = await caches.open(CACHE);
        const hit = await cache.match(req);
        const net = fetch(req).then((r) => {
          if (r.ok && !r.redirected) cache.put(req, r.clone());
          return !r.ok && hit ? hit : r;
        });
        if (!hit) return net;
        net.catch(() => {}); // if the saved copy wins the race, a later network failure is not an error
        return Promise.race([net, new Promise((done) => setTimeout(() => done(hit), 3000))]).catch(() => hit);
      })(),
    );
    return;
  }
  const isStatic = url.pathname.startsWith("/_next/static/");
  const isPage = PAGES.includes(url.pathname) && req.mode === "navigate";
  if (!isStatic && !isPage) return;
  if (isStatic) {
    // Files with a hash in the name never change: cache first.
    e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((r) => { if (r.ok) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(req, copy).then(() => trim(c))); } return r; })));
    return;
  }
  // The page: fresh from the network when there is one, the saved copy when there is not.
  e.respondWith(
    fetch(req).then((r) => { if (r.ok && !r.redirected) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(url.pathname, copy)); } return r; }).catch(() => caches.match(url.pathname).then((hit) => hit || Response.error())),
  );
});
