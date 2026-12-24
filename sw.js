// The app shell works offline; data is cached by the app itself.
const VERSION = 'surf-v2';
const SHELL = ['./', 'index.html', 'style.css', 'js/app.js', 'js/data.js', 'js/score.js', 'js/charts.js', 'js/newspot.js', 'spots.json', 'correction.json',
  'vendor/leaflet.js', 'vendor/leaflet.css', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION && k !== 'surf-data').map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
// saved copy answers at once, a fresh one is fetched behind it: updates land on the next launch
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith(caches.open(VERSION).then((c) => c.match(e.request, { ignoreSearch: true }).then((hit) => {
    const fresh = fetch(e.request, { cache: 'no-cache' }).then((r) => { if (r.ok) c.put(e.request, r.clone()); return r; });
    if (hit) { e.waitUntil(fresh.catch(() => {})); return hit; }
    return fresh;
  })));
});
