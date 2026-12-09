// Offline-Speicher: immer zuerst beim Server nachfragen, nur ohne Netz aus dem Cache.
// Bei jeder neuen Version VERSION erhöhen (gleiche Nummer wie APP_VERSION in js/app.js und ?v= in index.html).
const VERSION = '6';
const CACHE = 'pizza-rechner-v' + VERSION;
const ASSETS = [
  './',
  'index.html',
  'css/style.css?v=' + VERSION,
  'js/app.js?v=' + VERSION,
  'manifest.webmanifest',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/apple-touch-icon.png'
];

self.addEventListener('install', e => {
  // cache: 'reload' holt die Dateien wirklich vom Server – nicht aus dem Browser-Zwischenspeicher,
  // sonst landen nach einem Update die alten Dateien im neuen Cache.
  e.waitUntil(
    caches.open(CACHE)
      .then(c => c.addAll(ASSETS.map(url => new Request(url, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(keys => {
      // Seiten, die noch von Versionen vor 6 stammen, haben keinen Update-Code – die einmal selbst neu laden
      const legacy = keys.some(k => /^pizza-rechner-v[1-5]$/.test(k));
      return Promise.all(keys.filter(k => k.startsWith('pizza-rechner-') && k !== CACHE).map(k => caches.delete(k)))
        .then(() => self.clients.claim())
        .then(() => legacy ? self.clients.matchAll({ type: 'window' }) : [])
        .then(list => Promise.all(list.map(c => c.navigate ? c.navigate(c.url).catch(() => {}) : null)));
    })
  );
});

// Die Seite fragt nach einem Update, welche Version jetzt aktiv ist (lädt nur neu, wenn sie veraltet ist)
self.addEventListener('message', e => {
  if (e.data === 'version' && e.source) e.source.postMessage({ type: 'version', version: VERSION });
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;

  // cache: 'no-cache' = beim Server nachfragen (schnelle 304-Antwort, wenn nichts neu ist).
  // Seitenaufrufe über die URL neu anfordern: Safari mag keine abgeleiteten Navigations-Requests.
  const network = req.mode === 'navigate'
    ? fetch(req.url, { cache: 'no-cache', credentials: 'same-origin', redirect: 'manual' })
    : fetch(req, { cache: 'no-cache' });

  e.respondWith(
    network
      .then(res => {
        if (res.ok) {
          const copy = res.clone();
          e.waitUntil(caches.open(CACHE).then(c => c.put(req, copy)));
        }
        return res;
      })
      .catch(() =>
        caches.match(req)
          .then(hit => hit || caches.match(req, { ignoreSearch: true }))
          .then(hit => hit || (req.mode === 'navigate' ? caches.match('./') : undefined))
          .then(hit => hit || Response.error())
      )
  );
});
