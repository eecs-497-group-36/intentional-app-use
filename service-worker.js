const CACHE_PREFIX = "kaizen-shell-";
const CACHE = `${CACHE_PREFIX}v5`;
const SHELL = [
  "./", "index.html", "kaizen.css", "nature.css", "app.js", "manifest.webmanifest",
  "assets/pip-panda.png", "assets/kaizen-icon-192.png", "assets/kaizen-icon-512.png"
];
const scope = self.registration.scope;
const shellUrls = SHELL.map((path) => new URL(path, scope).href);

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(shellUrls)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(
    keys.filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE).map((key) => caches.delete(key))
  )).then(() => self.clients.claim()));
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || !url.href.startsWith(scope) || url.pathname.startsWith(new URL("api/", scope).pathname)) return;

  if (request.mode === "navigate") {
    event.respondWith(fetch(request).catch(async () => {
      const cache = await caches.open(CACHE);
      return await cache.match(request) || await cache.match(new URL("index.html", scope)) || Response.error();
    }));
  } else if (shellUrls.includes(url.href)) {
    event.respondWith(caches.open(CACHE).then(async (cache) => await cache.match(request) || fetch(request)));
  }
});
