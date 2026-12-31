// Lets the installed app open quickly, and open at all without a signal. Bus positions are never stored.
const CACHE = 'regina-buses-v13';
const SHELL = ['./', 'boot.js', 'core.js', 'bus3d.js', 'game.js', 'app.js', 'vendor/maplibre-gl.js', 'vendor/three.module.min.js', 'vendor/three.core.min.js', 'vendor/maplibre-gl.css', 'fonts/anybody.woff2', 'fonts/instrument-sans.woff2', 'cities/index.json', 'cities/regina/network.json', 'cities/regina/timetable.json', 'cities/regina/streets.json', 'manifest.webmanifest', 'icons/icon-192.png'];

self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));

self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url), own = u.origin === location.origin;
  if (r.method !== 'GET' || (own && u.pathname.startsWith('/api/')) || !own) return;
  const key = r.mode === 'navigate' ? './' : r;
  const fresh = fetch(r).then(async res => {
    if (res.ok) { const c = await caches.open(CACHE); await c.put(key, res.clone()); }
    return res;
  });
  // Newest version first; fall back to the stored copy when offline or after four slow seconds.
  e.respondWith((async () => {
    const hit = await caches.match(key, { ignoreSearch: r.mode === 'navigate' }); if (!hit) return fresh;
    const slow = new Promise(ok => setTimeout(ok, 4000, hit));
    return Promise.race([fresh.catch(() => hit), slow]);
  })());
  e.waitUntil(fresh.catch(() => {}));
});
