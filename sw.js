/* Service worker : toujours la dernière version en ligne (le cache n'est qu'un secours hors ligne). */
var CACHE = "lincoln-v11";
self.addEventListener("install", function () { self.skipWaiting(); });
self.addEventListener("activate", function (e) {
  e.waitUntil(caches.keys().then(function (cles) {
    return Promise.all(cles.filter(function (c) { return c !== CACHE; }).map(function (c) { return caches.delete(c); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener("fetch", function (e) {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  // « no-cache » : le navigateur revérifie chaque fichier auprès du serveur au lieu de servir une copie de 10 min
  e.respondWith(fetch(e.request, { cache: "no-cache" }).then(function (r) {
    var copie = r.clone(); caches.open(CACHE).then(function (c) { c.put(e.request, copie); }); return r;
  }).catch(function () { return caches.match(e.request); }));
});
