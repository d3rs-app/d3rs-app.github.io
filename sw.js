/* D3RS service worker. Caches this app's own files only.
   Scope is the directory that contains sw.js, so a copy served from
   any path still caches that copy and not the rest of the host. */
const CACHE = "d3rs-shell-v0.5.0";

function here(path) {
  return new URL(path, self.location);
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const response = await fetch(here("./precache.json"));
      if (!response.ok) throw new Error("precache list missing");
      const files = await response.json();
      const cache = await caches.open(CACHE);
      await cache.addAll(files.map((path) => here(path)));
      const index = await cache.match(here("./index.html"));
      if (index) await cache.put(here("./"), index.clone());
      await self.skipWaiting();
    })()
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)));
      await self.clients.claim();
    })()
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.endsWith("/sw.js")) return;
  if (!url.pathname.startsWith(new URL("./", self.location).pathname)) return;

  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      const cached = await cache.match(request, { ignoreSearch: true });
      if (cached) return cached;
      try {
        const fresh = await fetch(request);
        if (fresh && fresh.ok) await cache.put(request, fresh.clone());
        return fresh;
      } catch (err) {
        if (request.mode === "navigate") {
          const index = await cache.match(here("./index.html"));
          if (index) return index;
        }
        throw err;
      }
    })()
  );
});
