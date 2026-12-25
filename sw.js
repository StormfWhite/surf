// The app shell works offline and shows weekend alerts; data is cached by the app itself.
const VERSION = 'surf-v11';
const SHELL = ['./', 'index.html', 'style.css', 'spots.json', 'correction.json', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png',
  'js/app.js', 'js/state.js', 'js/sheet.js', 'js/format.js', 'js/data.js', 'js/score.js', 'js/charts.js', 'js/newspot.js', 'js/outlook.js', 'js/cam.js', 'js/alert-rule.js', 'js/vapid.js',
  'js/views/spots.js', 'js/views/forecast.js', 'js/views/map.js', 'js/views/buoys.js', 'js/views/more.js',
  'vendor/leaflet.js', 'vendor/leaflet.css'];

self.addEventListener('install', (e) => {
  // 'reload' skips the browser's own cache, so one version never mixes old and new files
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION && k !== 'surf-data').map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
// saved files only: an update arrives as a whole, when VERSION changes
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith(caches.open(VERSION).then((c) => c.match(e.request, { ignoreSearch: true })).then((hit) => hit || fetch(e.request)));
});

self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data.json(); } catch { d = { body: e.data?.text() }; }
  e.waitUntil(self.registration.showNotification(d.title || 'Surf', { body: d.body || '', tag: d.tag || 'surf', icon: 'icon-192.png', badge: 'icon-192.png' }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((cs) => {
    for (const c of cs) { c.postMessage({ open: '#spots' }); return c.focus(); }
    return self.clients.openWindow(new URL('./#spots', self.registration.scope).href);
  }));
});
