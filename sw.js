/* Offline: everything the game needs is cached on the first visit. Same-origin files only; the room signalling server (PeerJS) is never cached. */
const V = 'sevivon-v17';
const FILES = ['./', 'index.html', 'style.css', 'fonts.css', 'content.js', 'logic.js', 'app.js', 'scene.js', 'game.js', 'remote.js', 'rooms.js', 'vendor/three.min.js', 'vendor/peerjs.min.js', 'icon.svg', 'icon-192.png', 'icon-512.png', 'dida-logo.svg', 'manifest.webmanifest',
  'fonts/frank-ruhl-libre-hebrew-900-normal.woff2', 'fonts/frank-ruhl-libre-latin-900-normal.woff2', 'fonts/frank-ruhl-libre-hebrew-700-normal.woff2', 'fonts/frank-ruhl-libre-latin-700-normal.woff2',
  'fonts/karantina-hebrew-400-normal.woff2', 'fonts/karantina-hebrew-700-normal.woff2', 'fonts/karantina-latin-400-normal.woff2', 'fonts/karantina-latin-700-normal.woff2', 'fonts/rubik-hebrew-400-normal.woff2', 'fonts/rubik-latin-400-normal.woff2', 'fonts/rubik-hebrew-600-normal.woff2', 'fonts/rubik-latin-600-normal.woff2', 'fonts/rubik-hebrew-800-normal.woff2', 'fonts/rubik-latin-800-normal.woff2'];
self.addEventListener('install', e => { e.waitUntil(caches.open(V).then(c => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== location.origin) return;
  // pages: network first so a new version shows up, cache when offline. assets: cache first, refreshed in the background.
  if (r.mode === 'navigate') { e.respondWith(fetch(r).then(x => { const c = x.clone(); caches.open(V).then(ca => ca.put('index.html', c)); return x; }).catch(() => caches.match('index.html'))); return; }
  e.respondWith(caches.match(r).then(hit => { const net = fetch(r).then(x => { if (x.ok) { const c = x.clone(); caches.open(V).then(ca => ca.put(r, c)); } return x; }).catch(() => hit); return hit || net; }));
});
