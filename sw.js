const C = "contas-v1";
const ARQ = ["./", "index.html", "app.css", "app.js", "sync.js", "firebase-config.js", "manifest.webmanifest", "icon-192.png", "icon-512.png", "contas-e-gastos.html"];
self.addEventListener("install", e => e.waitUntil(caches.open(C).then(c => c.addAll(ARQ)).then(() => self.skipWaiting())));
self.addEventListener("activate", e => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || (u.origin !== location.origin && u.hostname !== "www.gstatic.com")) return;
  e.respondWith(fetch(e.request).then(r => {
    if (r.ok) { const copia = r.clone(); caches.open(C).then(c => c.put(e.request, copia)); }
    return r;
  }).catch(() => caches.match(e.request)));
});
