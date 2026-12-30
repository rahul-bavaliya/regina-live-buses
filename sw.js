// Lets the installed app open quickly, and open at all without a signal. Bus positions are never stored.
const CACHE = 'regina-buses-v1';
const SHELL = ['./', 'app.js', 'vendor/maplibre-gl.js', 'vendor/maplibre-gl.css', 'data/network.json', 'data/timetable.json', 'data/streets.json', 'manifest.webmanifest', 'icons/icon-192.png'];
const FONTS = ['fonts.googleapis.com', 'fonts.gstatic.com'];

self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));

self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url), own = u.origin === location.origin;
  if (r.method !== 'GET' || (own && u.pathname.startsWith('/api/')) || (!own && !FONTS.includes(u.host))) return;
  const key = r.mode === 'navigate' ? './' : r;
  const fresh = fetch(r).then(async res => {
    if (res.ok || res.type === 'opaque') { const c = await caches.open(CACHE); await c.put(key, res.clone()); }
    return res;
  });
  if (!own) { e.respondWith(caches.match(key).then(hit => hit || fresh)); fresh.catch(() => {}); return; }
  // Newest version first; fall back to the stored copy when offline or after four slow seconds.
  e.respondWith((async () => {
    const hit = await caches.match(key); if (!hit) return fresh;
    const slow = new Promise(ok => setTimeout(ok, 4000, hit));
    return Promise.race([fresh.catch(() => hit), slow]);
  })());
  e.waitUntil(fresh.catch(() => {}));
});
