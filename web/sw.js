// Caches the app shell only. Never caches provider API or video traffic.
const V = 'shell-v4', FILES = ['./', 'index.html', 'styles.css', 'manifest.json', 'icon.svg',
  'js/app.js', 'js/store.js', 'js/teams.js', 'js/espn.js', 'js/match.js', 'js/xtream.js', 'js/m3u.js', 'js/epg.js'];
self.addEventListener('install', e => e.waitUntil(caches.open(V).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== V).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;   // network for everything else
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(r => { const cp = r.clone(); caches.open(V).then(c => c.put(e.request, cp)); return r; }).catch(() => caches.match(e.request)));
});
