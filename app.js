/* Regina live buses. Plain script, no build step. */
(async () => {
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const getJSON = async u => { const r = await fetch(u); if (!r.ok) throw new Error(u + ' ' + r.status); return r.json(); };
const KX = 70870, KY = 111200;                       // metres per degree at Regina
const POLL = 5000, still = matchMedia('(prefers-reduced-motion:reduce)').matches;
const phone = () => innerWidth <= 760;

/* ---------- data ---------- */
let net, times, streets;
try {
  [net, times, streets] = await Promise.all(['data/network.json', 'data/timetable.json', 'data/streets.json'].map(getJSON));
} catch (e) { $('state').textContent = 'The route data did not load. Check your connection and reload the page.'; return; }

const decode = a => { const p = []; let y = 0, x = 0; for (let i = 0; i < a.length; i += 2) p.push([(x += a[i + 1]) / 1e5, (y += a[i]) / 1e5]); return p; };
const dist = (a, b) => Math.hypot((a[0] - b[0]) * KX, (a[1] - b[1]) * KY);
const bearing = (a, b) => (Math.atan2((b[0] - a[0]) * KX, (b[1] - a[1]) * KY) * 180 / Math.PI + 360) % 360;
const turn = (a, b) => ((b - a + 540) % 360) - 180;

// The City's colours are kept in hue but lifted, so the near-black ones still show on a dark map.
function lift(hex) {
  let [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn; let h = 0, l = (mx + mn) / 2;
  const s = d ? d / (1 - Math.abs(2 * l - 1)) : 0;
  if (d) h = mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h *= 60; const lum = () => .2126 * r ** 2.2 + .7152 * g ** 2.2 + .0722 * b ** 2.2;
  while (lum() < .27 && l < .9) { l += .02; const f = n => { const k = (n + h / 30) % 12; return l - Math.min(s, .85) * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)); }; r = f(0); g = f(8); b = f(4); }
  return '#' + [r, g, b].map(v => Math.round(v * 255).toString(16).padStart(2, '0')).join('');
}
const HEAD = { 16: ['Lakeridge and Hawkstone'], 1: ['GTH', 'Broad North'], 15: ['Heritage West'], 17: ['Maple Ridge West'], 40: ['Albert South', 'Albert North'], 50: ['Victoria East', 'Victoria Downtown'], 60: ['Arcola East', 'Arcola Downtown'] };
// Several official colours are near-identical once lifted; these keep the family but stay apart.
const APART = { 6: '#6fae7c', 8: '#e8708f', 22: '#84c23c', 12: '#22b64a', 50: '#cf8468', 60: '#ff5c4d', 21: '#f58a7a' };
const R = net.routes, S = net.stops;
for (const id in R) {
  const r = R[id]; r.id = id; r.name = r.name.replace(/^\d+ - /, ''); r.c = APART[id] || lift(r.colour); r.heads = HEAD[id] || r.name.split(' - ');
  for (const k in r.dirs) {
    const d = r.dirs[k]; d.path = decode(d.path); d.cum = [0];
    for (let i = 1; i < d.path.length; i++) d.cum.push(d.cum[i - 1] + dist(d.path[i - 1], d.path[i]));
    let from = 0;                                    // where each stop sits along the line
    d.stops = d.stops.filter(s => S[s]);
    d.at = d.stops.map(s => { const p = project(d, [S[s][2], S[s][1]], null, from, from + 4000); from = p.m; return p.m; });
  }
}
const OFF = { id: '0', c: '#8f86b8', name: 'Not in service', heads: [] };
const routeOf = id => R[id] || OFF;
const css = r => `--c:${r.c};--t:#1b1733`;

function project(d, pt, head = null, lo = 0, hi = Infinity) {
  let best = { cost: Infinity, m: lo, off: Infinity };
  for (let i = 1; i < d.path.length; i++) {
    if (d.cum[i] < lo || d.cum[i - 1] > hi) continue;
    const a = d.path[i - 1], b = d.path[i], L = d.cum[i] - d.cum[i - 1]; if (!L) continue;
    const ax = (pt[0] - a[0]) * KX, ay = (pt[1] - a[1]) * KY, bx = (b[0] - a[0]) * KX, by = (b[1] - a[1]) * KY;
    const t = Math.max(0, Math.min(1, (ax * bx + ay * by) / (L * L))), off = Math.hypot(ax - bx * t, ay - by * t);
    const m = d.cum[i - 1] + L * t; if (m < lo || m > hi) continue;
    const cost = off + (head == null ? (m - lo) * .02 : Math.abs(turn(head, bearing(a, b))) * 1.2);
    if (cost < best.cost) best = { cost, m, off };
  }
  return best;
}
function along(d, m) {
  const n = d.cum.length; m = Math.max(0, Math.min(d.cum[n - 1], m)); let i = 1; while (i < n - 1 && d.cum[i] < m) i++;
  const a = d.path[i - 1], b = d.path[i], t = (m - d.cum[i - 1]) / (d.cum[i] - d.cum[i - 1] || 1);
  return { p: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], h: bearing(a, b) };
}

/* ---------- clock: Regina stays on UTC-6 all year ---------- */
let skew = 0;                                        // a replay runs on the time it was recorded
const now = () => Date.now() + skew;
function clock() {
  const d = new Date(now() - 216e5); let min = d.getUTCHours() * 60 + d.getUTCMinutes() + d.getUTCSeconds() / 60, day = d;
  if (min < 180) { day = new Date(d - 864e5); min += 1440; }
  const iso = day.toISOString().slice(0, 10), w = day.getUTCDay();
  const service = iso in net.exceptions ? net.exceptions[iso] : w === 0 ? 'sunday' : w === 6 ? 'saturday' : 'weekday';
  return { min, service };
}
const hhmm = m => { m = Math.round(m) % 1440; const h = Math.floor(m / 60); return `${h % 12 || 12}:${String(m % 60).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`; };
const wait = (m, n) => m - n < 1 ? '<b>Now</b>' : m - n < 60 ? `<b>${Math.floor(m - n)}</b> min` : `<b>${hhmm(m).replace(/ .m/, '')}</b> ${hhmm(m).slice(-2)}`;

/* ---------- map ---------- */
let sel = null;
const HOME = { center: [-104.606, 50.446], zoom: 11.9, pitch: 69, bearing: -14 };
const pad = () => phone() ? { top: 60, bottom: Math.round(innerHeight * (sel ? .54 : .42)), left: 0, right: 0 } : { left: 390, right: 0, top: 0, bottom: 0 };
const fc = f => ({ type: 'FeatureCollection', features: f });
const lines = arr => ({ type: 'Feature', properties: {}, geometry: { type: 'MultiLineString', coordinates: arr.map(decode) } });
const src = data => ({ type: 'geojson', data });
const w = (...s) => ['interpolate', ['exponential', 1.6], ['zoom'], ...s];
let map;
try {
  map = new maplibregl.Map({
    container: 'map', ...HOME, minZoom: 9.5, maxZoom: 18, maxPitch: 78, attributionControl: false, maxBounds: [[-105.3, 50.1], [-103.9, 50.8]],
    style: {
      version: 8, glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
      sources: { streets: src(lines(streets.minor)), mains: src(lines(streets.major)), routes: src(fc(Object.values(R).flatMap(r => Object.entries(r.dirs).map(([k, d]) => ({ type: 'Feature', properties: { r: r.id, k: r.id + '-' + k, c: r.c }, geometry: { type: 'LineString', coordinates: d.path } }))))), stops: src(fc(Object.entries(S).map(([id, s]) => ({ type: 'Feature', properties: { id, rs: '|' + s[3].join('|') + '|' }, geometry: { type: 'Point', coordinates: [s[2], s[1]] } })))), trails: src(fc([])), bodies: src(fc([])), towers: src(fc([])), pick: src(fc([])) },
      layers: [
        { id: 'land', type: 'background', paint: { 'background-color': '#1b1733' } },
        { id: 'streets', type: 'line', source: 'streets', paint: { 'line-color': '#39325f', 'line-width': w(10, .4, 13, 1, 16, 7, 18, 22) } },
        { id: 'mains', type: 'line', source: 'mains', layout: { 'line-cap': 'round' }, paint: { 'line-color': '#5a508c', 'line-width': w(10, .8, 13, 2, 16, 12, 18, 34) } },
        { id: 'routes', type: 'line', source: 'routes', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['get', 'c'], 'line-width': w(10, 1, 13, 2, 16, 4), 'line-opacity': .38 } },
        { id: 'route-on', type: 'line', source: 'routes', filter: ['==', ['get', 'r'], ''], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['get', 'c'], 'line-width': w(10, 3, 13, 5, 16, 11) } },
        { id: 'trails', type: 'line', source: 'trails', layout: { 'line-cap': 'butt', 'line-join': 'round' }, paint: { 'line-color': ['get', 'c'], 'line-opacity': ['get', 'o'], 'line-width': w(10, 3, 13, 6, 16, 14) } },
        { id: 'stops', type: 'circle', source: 'stops', minzoom: 13.2, paint: { 'circle-radius': w(13, 2.5, 16, 7), 'circle-color': '#1b1733', 'circle-stroke-color': '#f4f1ff', 'circle-stroke-width': w(13, 1.2, 16, 3), 'circle-pitch-alignment': 'map' } },
        { id: 'towers', type: 'fill-extrusion', source: 'towers', maxzoom: 14.6, paint: {
          'fill-extrusion-color': ['interpolate', ['linear'], ['get', 'n'], 0, '#6257a8', 40, '#8c7ee0', 110, '#dca0ea', 220, '#ff8d6e', 420, '#ffd2b0'],
          'fill-extrusion-height': ['interpolate', ['linear'], ['zoom'], 11, ['*', ['get', 'n'], 4.5], 13, ['*', ['get', 'n'], 1.8], 14.5, ['*', ['get', 'n'], .5]],
          'fill-extrusion-opacity': ['interpolate', ['linear'], ['zoom'], 13.6, .9, 14.5, 0], 'fill-extrusion-vertical-gradient': true } },
        { id: 'pick', type: 'circle', source: 'pick', paint: { 'circle-radius': 11, 'circle-color': '#ff8d6e', 'circle-stroke-color': '#f4f1ff', 'circle-stroke-width': 4, 'circle-pitch-alignment': 'map' } },
        { id: 'bodies', type: 'fill-extrusion', source: 'bodies', paint: { 'fill-extrusion-color': ['get', 'c'], 'fill-extrusion-height': ['get', 'h'], 'fill-extrusion-base': ['get', 'z'], 'fill-extrusion-opacity': 1 } }
      ]
    }
  });
} catch (e) { $('state').textContent = 'This browser cannot draw the map because WebGL is turned off. Search still works.'; }
if (map) {
  map.addControl(new maplibregl.AttributionControl({ compact: true, customAttribution: 'Streets © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors. Transit data: City of Regina' }));
  if (phone()) document.querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show'), document.querySelector('.maplibregl-ctrl-attrib')?.removeAttribute('open'); map.setPadding(pad()); map.setVerticalFieldOfView(48);
  await new Promise(r => map.loaded() ? r() : map.once('load', r));
  map.setSky({ 'sky-color': '#4b3f86', 'horizon-color': '#ff9a78', 'fog-color': '#6a4a80', 'sky-horizon-blend': .7, 'horizon-fog-blend': .6, 'fog-ground-blend': .75, 'atmosphere-blend': 0 });
  map.setLight({ anchor: 'map', color: '#ffd9cc', intensity: .45, position: [1.4, 250, 50] });
  for (const [t, y, x] of [['Downtown', 50.4515, -104.611], ['University', 50.4125, -104.588], ['Airport', 50.4335, -104.656], ['Harbour Landing', 50.3985, -104.655], ['Normanview', 50.4775, -104.664], ['Global Transportation Hub', 50.4475, -104.752]]) {
    const e = document.createElement('div'); e.className = 'place'; e.textContent = t; new maplibregl.Marker({ element: e }).setLngLat([x, y]).addTo(map);
  }
}

// Every stop becomes a tower as tall as its number of departures today.
let towers = true, calls = {};
function buildTowers() {
  const service = clock().service || 'weekday', n = calls = {};
  for (const r in times) for (const k in times[r]) { const day = times[r][k][service] || {}; for (const s in day) n[s] = (n[s] || 0) + day[s].length; }
  for (const id in n) if (!S[id]) delete n[id];
  if (!map) return;
  map.getSource('towers').setData(fc(Object.keys(n).filter(id => S[id]).map(id => {
    const [, y, x, rs] = S[id], ring = []; for (let i = 0; i <= 6; i++) { const a = i * Math.PI / 3; ring.push([x + Math.cos(a) * 42 / KX, y + Math.sin(a) * 42 / KY]); }
    return { type: 'Feature', properties: { id, n: n[id], rs: '|' + rs.join('|') + '|' }, geometry: { type: 'Polygon', coordinates: [ring] } };
  })));
}

// When the public vector tiles can be reached, swap the plain street grid for water, parks, buildings and street names.
async function richBase() {
  if (!map) return;
  try { await getJSON('https://tiles.openfreemap.org/planet'); } catch { return; }
  map.addSource('ofm', { type: 'vector', url: 'https://tiles.openfreemap.org/planet' });
  const add = (l, before) => map.addLayer({ source: 'ofm', ...l }, before);
  const cls = (...c) => ['match', ['get', 'class'], c, true, false];
  add({ id: 'green', type: 'fill', 'source-layer': 'landcover', filter: cls('grass', 'wood'), paint: { 'fill-color': '#23274a' } }, 'streets');
  add({ id: 'park', type: 'fill', 'source-layer': 'park', paint: { 'fill-color': '#25304f' } }, 'streets');
  add({ id: 'water', type: 'fill', 'source-layer': 'water', paint: { 'fill-color': '#3d5a9c' } }, 'streets');
  add({ id: 'r1', type: 'line', 'source-layer': 'transportation', filter: cls('minor', 'service'), paint: { 'line-color': '#39325f', 'line-width': w(11, .3, 13, 1, 16, 8, 18, 26) } }, 'routes');
  add({ id: 'rail', type: 'line', 'source-layer': 'transportation', filter: cls('rail'), paint: { 'line-color': '#463d70', 'line-width': 1, 'line-dasharray': [4, 3] } }, 'routes');
  add({ id: 'r2', type: 'line', 'source-layer': 'transportation', filter: cls('tertiary', 'secondary', 'primary', 'trunk', 'motorway'), layout: { 'line-cap': 'round' }, paint: { 'line-color': '#5a508c', 'line-width': w(10, .8, 13, 2.4, 16, 14, 18, 40) } }, 'routes');
  map.setLayoutProperty('streets', 'visibility', 'none'); map.setLayoutProperty('mains', 'visibility', 'none');
  add({ id: 'names', type: 'symbol', 'source-layer': 'transportation_name', minzoom: 13, layout: { 'symbol-placement': 'line', 'text-field': ['get', 'name'], 'text-font': ['Noto Sans Regular'], 'text-size': 12 }, paint: { 'text-color': '#d9d2f5', 'text-halo-color': '#1b1733', 'text-halo-width': 1.5 } });
  add({ id: 'buildings', type: 'fill-extrusion', 'source-layer': 'building', minzoom: 13, filter: ['!=', ['get', 'hide_3d'], true], paint: { 'fill-extrusion-color': '#564c86', 'fill-extrusion-height': ['coalesce', ['get', 'render_height'], 5], 'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0], 'fill-extrusion-opacity': .82 } }, 'bodies');
}

/* ---------- buses ---------- */
const buses = new Map();
let mode = '', failed = 0, follow = false, ride = false;

function status(b) {
  if (b.r === '0' || b.line === 'Off Route') return ['Off route', ''];
  const m = Math.round(b.offset / 60);
  if (b.offset <= -120 && b.speed < 5) return ['Waiting', 'early'];
  return m >= 3 ? [`${m} min late`, 'late'] : m <= -2 ? [`${-m} min early`, 'early'] : ['On time', 'ok'];
}
function locate(b) {                                 // which way along its route a bus is heading, and how far
  const r = R[b.r]; b.track = null; if (!r || b.line === 'Off Route') return;
  let best = null;
  for (const k in r.dirs) {
    const p = project(r.dirs[k], [b.lng, b.lat], b.dir), named = r.heads[k] && r.heads[k].toLowerCase() === b.line.toLowerCase();
    const cost = p.cost - (named ? 260 : 0); if (p.off < 180 && (!best || cost < best.cost)) best = { k, m: p.m, cost };
  }
  b.track = best;
}
function take(list) {
  const seen = new Set(), t = performance.now();
  for (const n of list) {
    seen.add(n.b); let b = buses.get(n.b);
    if (!b) {
      b = { x: n.lng, y: n.lat, h: n.dir, trail: [[n.lng, n.lat]] }; buses.set(n.b, b);
      if (map) {
        const el = b.el = document.createElement('button'); el.className = 'bus'; el.innerHTML = '<span></span>';
        el.onclick = e => { e.stopPropagation(); open({ bus: n.b }); };
        b.mk = new maplibregl.Marker({ element: el, anchor: 'center', offset: [0, wasNear ? -34 : 0] }).setLngLat([n.lng, n.lat]).addTo(map);
      }
    }
    const jump = dist([b.x, b.y], [n.lng, n.lat]) > 900;
    Object.assign(b, n, { fx: jump ? n.lng : b.x, fy: jump ? n.lat : b.y, fh: b.h, t0: t }); if (jump) b.trail = [];
    if (mode === 'live' || !b.track) locate(b);
    paint(b);
  }
  for (const [id, b] of buses) if (!seen.has(id)) { b.mk?.remove(); buses.delete(id); }
}
function paint(b) {
  if (!b.el) return; const r = routeOf(b.r), on = sel?.bus === b.b;
  b.el.style.cssText += css(r); b.el.firstChild.textContent = r === OFF ? '–' : b.r;
  b.el.setAttribute('aria-label', r === OFF ? `Bus ${b.b}, not in service` : `Route ${b.r} to ${b.line}, ${status(b)[0]}`);
  const dim = sel && (sel.route ? b.r !== sel.route : sel.stop ? !S[sel.stop][3].includes(b.r) : !on && b.r !== buses.get(sel.bus)?.r);
  b.el.classList.toggle('on', on); b.el.classList.toggle('dim', !!dim); b.el.classList.toggle('still', b.speed < 3); b.dim = !!dim;
}
const repaint = () => buses.forEach(paint);

// Replay: carry each recorded bus on along its real route, pausing at stops, turning back at the end.
function drive(b, dt) {
  if (!b.track) return; const d = R[b.r].dirs[b.track.k], end = d.cum.at(-1);
  if (b.hold > 0) { b.hold -= dt; b.speed = 0; return; }
  const next = d.at.find(m => m > b.track.m + 4) ?? end, gap = next - b.track.m;
  const v = Math.max(2.5, Math.min(11.5, 2.5 + gap / 14)); b.track.m += Math.min(v * dt, gap); b.speed = Math.round(v * 3.6);
  if (gap <= v * dt + 4 && ((b.b * 7 + Math.round(next)) % 3 === 0)) b.hold = 9;
  if (b.track.m >= end - 5) {
    const other = R[b.r].dirs[1 - b.track.k] ? String(1 - b.track.k) : b.track.k, q = R[b.r].dirs[other], p = along(d, end).p;
    if (dist(p, q.path[0]) < 500) { b.track = { k: other, m: 0 }; b.line = R[b.r].heads[other] || b.line; }
    b.hold = 90;
  }
  const a = along(d, b.track.m); b.x = a.p[0]; b.y = a.p[1]; b.h += turn(b.h, a.h) * Math.min(1, dt * 5); b.lng = b.x; b.lat = b.y; b.dir = b.h;
}
let last = performance.now(), drawn = 0, wasNear = null;
function frame(t) {
  requestAnimationFrame(frame); const dt = Math.min(1, (t - last) / 1000); last = t;
  const slow = t - drawn > (still ? 1000 : 90), brg = map ? map.getBearing() : 0;
  for (const b of buses.values()) {
    if (mode === 'replay') drive(b, dt);
    else { const k = still ? 1 : Math.min(1, (t - b.t0) / POLL); b.x = b.fx + (b.lng - b.fx) * k; b.y = b.fy + (b.lat - b.fy) * k; b.h = b.fh + turn(b.fh, b.dir) * Math.min(1, k * 2); }
    if (!b.mk) continue;
    b.mk.setLngLat([b.x, b.y]);
    if (slow) { const up = !wasNear ? 0 : ride && sel?.bus === b.b ? -92 : -34; if (b.up !== up) { b.up = up; b.mk.setOffset([0, up]); } const e = b.trail.at(-1); if (!e || dist(e, [b.x, b.y]) > 18) { b.trail.push([b.x, b.y]); if (b.trail.length > 19) b.trail.shift(); } b.el.style.setProperty('--h', (b.h - brg) + 'deg'); b.el.classList.toggle('still', b.speed < 3); }
  }
  if (map && slow) { drawn = t; $('map').classList.toggle('riding', ride); draw(); }
  if (map && follow && sel?.bus && buses.has(sel.bus) && !map.isMoving()) { const b = buses.get(sel.bus); if (ride) { const near = Math.min(1, dt * 2.2); map.jumpTo({ center: [b.x, b.y], zoom: map.getZoom() + (17.4 - map.getZoom()) * near, pitch: map.getPitch() + (74 - map.getPitch()) * near, bearing: brg + turn(brg, b.h) * near }); } else map.jumpTo({ center: [b.x, b.y] }); }
}
function draw() {
  const z = map.getZoom(), px = 78271.5 * .637 / 2 ** z, near = z > 13; if (near !== wasNear) { wasNear = near; $('map').classList.toggle('near', near);  }
  const trails = [], bodies = [];
  for (const b of buses.values()) {
    const c = routeOf(b.r).c;
    if (!b.dim) { const T = b.trail, n = Math.max(1, Math.ceil(T.length / 5)); for (let i = 0; i < T.length - 1; i += n) trails.push({ type: 'Feature', properties: { c, o: .08 + .7 * i / T.length }, geometry: { type: 'LineString', coordinates: [...T.slice(i, i + n + 1), ...(i + n >= T.length - 1 ? [[b.x, b.y]] : [])] } }); }
    if (!near || b.dim) continue;
    const big = ride && sel?.bus === b.b ? 2.6 : 1, L = Math.max(6.2, 25 * px * big), W = Math.max(1.4, 8 * px * big), H = Math.max(3.2, 15 * px * big), a = b.h * Math.PI / 180, sin = Math.sin(a), cos = Math.cos(a);
    const [sx, sy] = [L, W]; const part = (l0, l1, w0, w1, base, h, col) => { const m = (w0 + w1) / 2; bodies.push({ type: 'Feature', properties: { c: col, h, z: base }, geometry: { type: 'Polygon', coordinates: [[[l0, w0], [l1, w0], [l1, w1], [l0, w1], [l0, w0]].map(([f, q]) => [b.x + (f * sin + q * cos) / KX, b.y + (f * cos - q * sin) / KY])] } }); };
    for (const at of [-.62, .6]) for (const q of [-1, 1]) part(sx * (at - .13), sx * (at + .13), q > 0 ? sy * .7 : -sy * 1.06, q > 0 ? sy * 1.06 : -sy * .7, 0, H * .3, '#0d0a1c');   // wheels
    part(-sx, sx, -sy, sy, H * .12, H * .46, c);                                                       // lower body
    part(-sx * .98, sx * .98, -sy * .95, sy * .95, H * .46, H * .8, '#2b2650');                            // glass
    for (const f of [-1, -.5, -.02, .46, .9]) part(sx * f, sx * (f + .07), -sy, sy, H * .46, H * .8, c); // window posts
    part(-sx, sx, -sy, sy, H * .8, H * .92, c); part(-sx * .55, sx * .3, -sy * .55, sy * .55, H * .92, H * 1.04, '#f4f1ff'); // roof and rooftop unit
    for (const q of [-.78, .48]) { part(sx, sx * 1.025, sy * q, sy * (q + .3), H * .2, H * .34, '#fff6d8'); part(-sx * 1.025, -sx, sy * q, sy * (q + .3), H * .2, H * .34, '#ff4a3d'); } // lights
  }
  map.getSource('trails').setData(fc(trails)); map.getSource('bodies').setData(fc(bodies));
}

/* ---------- predictions ---------- */
// The timetable plus the bus's own offset gives its time at each stop ahead.
function ahead(b, count = 8) {
  if (!b.track) return []; const r = R[b.r], d = r.dirs[b.track.k], tt = times[b.r]?.[b.track.k], { min, service } = clock(), day = tt?.[service] || {};
  const out = []; let prev = min, drift = 0;
  for (let i = 0; i < d.stops.length && out.length < count; i++) {
    const gap = d.at[i] - b.track.m; if (gap < 15) continue;
    const soonest = min + gap / 600, guess = Math.max(soonest, min + gap / 330), off = b.offset > 0 || b.speed >= 5 ? b.offset / 60 : 0;
    let best = null; for (const t of day[d.stops[i]] || []) { const e = Math.abs(t + off - guess); if (e < 12 && (best == null || e < best.e)) best = { e, t: t + off }; }
    let eta = null; if (best) { eta = best.t + drift; if (eta < soonest) { drift += soonest - eta; eta = soonest; } eta = Math.max(prev, eta); prev = eta; }
    out.push({ stop: d.stops[i], eta });
  }
  return out;
}
function scheduled(stop) {
  const { min, service } = clock(), out = [];
  for (const r of S[stop][3]) for (const k in times[r] || {}) for (const t of times[r][k][service]?.[stop] || []) if (t >= min - .5) out.push({ r, line: R[r].heads[k] || R[r].name, t });
  return out.sort((a, b) => a.t - b.t);
}
async function arrivals(stop) {
  if (mode !== 'live') return scheduled(stop);
  try {
    const { min } = clock(); let floor = min - 2;     // the feed sends 12-hour times with no am or pm, in order
    const list = (await getJSON('/api/arrivals?stop=' + stop)).arrivals.map(a => {
      const [h, m] = a.time.split(':').map(Number); let t = (h % 12) * 60 + m; while (t < floor) t += 720; floor = t;
      return { r: a.r, line: a.line, t, bus: a.bus };
    });
    // The feed returns a short list, so later trips on each route come from the timetable.
    const end = {}; for (const a of list) end[a.r] = Math.max(end[a.r] ?? 0, a.t);
    return list.concat(scheduled(stop).filter(a => end[a.r] == null || a.t > end[a.r] + 10)).sort((a, b) => a.t - b.t);
  } catch { return scheduled(stop); }
}

/* ---------- saved stops ---------- */
let saved = []; try { saved = JSON.parse(localStorage.getItem('saved-stops') || '[]').filter(s => S[s]); } catch {}
const save = id => { saved = saved.includes(id) ? saved.filter(s => s !== id) : [id, ...saved]; try { localStorage.setItem('saved-stops', JSON.stringify(saved)); } catch {} };

/* ---------- panel ---------- */
const chip = id => `<span class="chip" style="${css(routeOf(id))}">${esc(id === '0' ? '–' : id)}</span>`;
const stopRow = (id, extra = '') => `<button class="row" data-stop="${id}"><span class="pole"></span><span><strong>${esc(S[id][0])}</strong><small>Stop ${id}, route${S[id][3].length > 1 ? 's' : ''} ${S[id][3].join(', ')}</small></span><span class="eta"><small>${extra}</small></span></button>`;
const busRow = b => { const [t, c] = status(b); return `<button class="row" data-bus="${b.b}">${chip(b.r)}<span><strong>${esc(b.r === '0' ? 'Not in service' : b.line)}</strong><small>Bus ${b.b}</small></span><span class="eta"><small class="${c}">${t}</small></span></button>`; };
const TABS = ['routes', 'buses', 'stops', 'about'];
let tab = 'routes', stack = [];
const label = x => !x ? tab === 'about' ? 'the menu' : `all ${tab}` : x.stop ? `stop ${x.stop}` : x.bus ? `bus ${x.bus}` : `route ${x.route}`;
const backBtn = () => `<button class="back" data-back>Back to ${label(stack.at(-1))}</button>`;
let nearby = null;
const views = {
  routes() {
    const { all, n } = pulse(), out = new Set(all.map(b => b.r)), late = all.filter(b => status(b)[1] === 'late').sort((a, b) => b.offset - a.offset);
    return `<div class="keys">${Object.values(R).map(r => `<button class="key${out.has(r.id) || !all.length ? '' : ' none'}" style="${css(r)}" data-route="${r.id}" aria-label="Route ${r.id}, ${esc(r.name)}" title="${esc(r.name)}">${r.id}</button>`).join('')}</div>` +
      (map && towers ? '<p class="note">Each tower on the map is a stop. The taller it is, the more buses call there today.</p>' : '') +
      (all.length ? `<h2>${all.length} buses in service</h2><div class="split"><i style="--n:${n.ok};background:#2fb58f"></i><i style="--n:${n.early};background:#7f9cf0"></i><i style="--n:${n.late};background:#ff8d6e"></i></div><p class="tally"><span><b>${n.ok}</b> on time</span><span><b>${n.early}</b> early or waiting</span><span><b>${n.late}</b> late</span></p>` + (late.length ? `<h2>Running late</h2>${late.map(busRow).join('')}` : '') : mode === 'live' ? '<p class="note">No buses are reporting right now. Pick a route to see its stops.</p>' : '');
  },
  buses() {
    const { all } = pulse(); all.sort((a, b) => a.r - b.r || (a.line < b.line ? -1 : 1));
    return `<h2>${all.length} buses in service</h2>` + (all.length ? all.map(busRow).join('') : '<p class="note">No buses are reporting right now.</p>');
  },
  stops() {
    const busy = Object.keys(calls).sort((a, b) => calls[b] - calls[a]).slice(0, 12);
    return ($('me').hidden ? '' : '<div class="acts"><button class="act" data-near>Find stops near me</button></div>') +
      (nearby ? `<h2>Near you</h2>${nearby.map(([id, m]) => stopRow(id, m + ' m')).join('')}` : '') +
      `<h2>Saved stops</h2>${saved.length ? saved.map(x => stopRow(x)).join('') : '<p class="note">Open a stop and choose “Save” to keep it here.</p>'}` +
      `<h2>Busiest today</h2>${busy.map(x => stopRow(x, calls[x] + ' buses')).join('')}`;
  },
  about() {
    return `<h2>Reading the map</h2><p>Each numbered label is a bus on that route, and its point shows which way it is heading. A bus with a dash is not in service.</p><p>Tap a stop to see every route that calls there and where its buses are. Tap a bus to see its next stops, or ride along behind it.</p><h2>How times work</h2><p>Times at a stop come from TransitLive when it is answering, and from the timetable when it is not. A bus’s next-stop times are estimates.</p>` +
      `<p class="credit">An independent map, not run by the City of Regina. Bus positions come from <a href="https://transitlive.com/mobile/livemap.php" target="_blank" rel="noopener">TransitLive</a>. Timetable valid to ${new Date(net.end + 'T12:00Z').toLocaleDateString('en-CA', { month: 'long', day: 'numeric', year: 'numeric' })}. Contains information licensed under the Open Government Licence – City of Regina.</p>`;
  }
};

function pulse() {
  const all = [...buses.values()].filter(b => b.r !== '0' && b.line !== 'Off Route'), n = { ok: 0, late: 0, early: 0 };
  all.forEach(b => n[status(b)[1] || 'ok']++); return { all, n };
}
function header() {
  const t = hhmm(clock().min);
  $('state').innerHTML = mode === 'live' ? (failed > 2 ? navigator.onLine ? '<b>Positions are paused.</b> TransitLive is not answering; trying again.' : '<b>You are offline.</b> Timetables still work.' : `<b>Live</b> at ${t}`) : mode === 'replay' ? `<b>Replay</b> of Tuesday, December 29, ${t}` : 'Finding buses…';
}
// Everything that serves one stop: each route, its next times, and every bus out on it.
function groups(stop, list) {
  return S[stop][3].map(id => {
    const next = list.filter(a => a.r === id), out = [...buses.values()].filter(b => b.r === id && b.line !== 'Off Route').map(b => {
      let away = null, gone = false;
      if (b.track) { const d = R[id].dirs[b.track.k], i = d.stops.findIndex((x, n) => x === stop && d.at[n] > b.track.m - 25); gone = i < 0 && d.stops.includes(stop); if (i >= 0) away = Math.max(0, i - d.at.findIndex(m => m > b.track.m + 15)); }
      return { b, away, gone, eta: next.find(a => a.bus === b.b)?.t };
    }).sort((x, y) => (x.away ?? 999) - (y.away ?? 999));
    return { id, next, out };
  }).sort((x, y) => (x.next[0]?.t ?? 9e9) - (y.next[0]?.t ?? 9e9));
}
function groupHTML({ id, next, out }, min) {
  const r = R[id], lines = [...new Set(next.map(a => a.line))];
  return `<section class="grp" style="${css(r)}"><button class="row" data-route="${id}">${chip(id)}<span><strong>${esc(lines.join(' / ') || r.name)}</strong><small>${next.length > 1 ? 'Then ' + next.slice(1, 4).map(a => hhmm(a.t).replace(/ .m/, '')).join(', ') : next.length ? 'Last one today' : 'No more here today'}</small></span><span class="eta">${next[0] ? wait(next[0].t, min) + `<small>${hhmm(next[0].t)}</small>` : ''}</span></button>` +
    (out.length ? out.map(({ b, away, gone, eta }) => { const [t, c] = status(b); return `<button class="mini" data-bus="${b.b}"><span><b>Bus ${b.b}</b> ${away == null ? (gone ? 'has passed, going to ' : 'going to ') + esc(b.line) : away === 0 ? 'arrives here next' : `${away + 1} stops away`}</span><small class="${c}">${eta && away != null ? hhmm(eta) : t}</small></button>`; }).join('') : '<p class="mini">No bus out on this route right now</p>') + '</section>';
}
let token = 0;
async function render(keep) {
  const B = $('body'), y = B.scrollTop, q = $('q').value.trim().toLowerCase(), me = ++token; let html = '';
  $('clear').hidden = !q; header(); document.querySelectorAll('#nav button').forEach(b => b.setAttribute('aria-current', b.dataset.tab === tab && !sel && !q ? 'page' : 'false'));
  if (q) html = search(q);
  else if (sel?.stop) {
    const id = sel.stop, s = S[id], list = await arrivals(id); if (me !== token) return; const { min } = clock();
    html = `<div class="top stop"><div><h2>${esc(s[0])}</h2><p>Stop ${id}, ${s[3].length} route${s[3].length > 1 ? 's' : ''}</p></div><button class="keep" data-save="${id}" aria-pressed="${saved.includes(id)}">${saved.includes(id) ? 'Saved' : 'Save'}</button></div>` +
      groups(id, list).map(g => groupHTML(g, min)).join('') + backBtn();
  } else if (sel?.bus && buses.has(sel.bus)) {
    const b = buses.get(sel.bus), r = routeOf(b.r), [st, c] = status(b), { min } = clock(), next = ahead(b);
    html = `<div class="top" style="${css(r)}"><span class="num">${esc(b.r === '0' ? '–' : b.r)}</span><div><h2>${esc(b.r === '0' ? 'Not in service' : b.line)}</h2><p>Bus ${b.b}</p></div></div>
      <div class="facts"><div><b class="${c}">${st}</b>${c === 'early' && st === 'Waiting' ? 'holding for its departure time' : 'against the timetable'}</div><div><b>${b.speed < 3 ? 'Stopped' : b.speed + ' km/h'}</b>${b.speed < 3 ? 'right now' : 'current speed'}</div></div>
      <div class="acts">${map ? `<button class="act" data-ride aria-pressed="${ride}">${ride ? 'Leave the bus' : 'Ride along'}</button>` : ''}${R[b.r] ? `<button class="act alt" data-route="${b.r}">See route ${b.r}</button>` : ''}</div>` +
      (next.length ? `<h2>Next stops</h2><ul class="line" style="${css(r)}">${next.map(n => `<li><button class="row" data-stop="${n.stop}"><span><strong>${esc(S[n.stop][0])}</strong><small>Stop ${n.stop}</small></span><span class="eta">${n.eta ? wait(n.eta, min) + `<small>${hhmm(n.eta)}</small>` : ''}</span></button></li>`).join('')}</ul>` : '') + backBtn();
  } else if (sel?.route) {
    const r = R[sel.route], list = [...buses.values()].filter(b => b.r === r.id).sort((a, b) => a.line < b.line ? -1 : 1);
    html = `<div class="top" style="${css(r)}"><span class="num">${r.id}</span><div><h2>${esc(r.name)}</h2><p>${list.length} bus${list.length === 1 ? '' : 'es'} out now</p></div></div>` + (list.length ? list.map(busRow).join('') : '<p class="note">No bus is reporting on this route right now.</p>') +
      Object.entries(r.dirs).map(([k, d]) => `<h2>Stops toward ${esc(r.heads[k] || r.name)}</h2><ul class="line" style="${css(r)}">${d.stops.map(s => `<li><button class="row" data-stop="${s}"><span><strong>${esc(S[s][0])}</strong></span><span class="eta"><small>${s}</small></span></button></li>`).join('')}</ul>`).join('') + backBtn();
  } else {
    if (sel) { sel = null; follow = false; }
    html = views[tab]();
  }
  const f = document.activeElement?.closest?.('#body [data-stop],#body [data-bus],#body [data-route],#body [data-save],#body [data-ride]'), key = f && Object.entries(f.dataset)[0];
  B.innerHTML = html; B.scrollTop = keep ? y : 0;
  if (keep && key) B.querySelector(`[data-${key[0]}="${key[1]}"]`)?.focus({ preventScroll: true });
}
function search(q) {
  const words = q.replace(/[@&]/g, ' ').split(/\s+/).filter(Boolean), num = q.replace(/^(stop|bus|route)\s+/, '');
  const rs = Object.values(R).filter(r => r.id === num || (q.length > 2 && r.name.toLowerCase().includes(q)));
  const bs = [...buses.values()].filter(b => String(b.b) === num);
  const ss = Object.keys(S).filter(id => id === num.padStart(4, '0') && num.length > 1 || words.every(w => (S[id][0] + ' ' + id).toLowerCase().includes(w))).slice(0, 30);
  return (rs.map(r => `<button class="row" data-route="${r.id}">${chip(r.id)}<span><strong>${esc(r.name)}</strong><small>Route ${r.id}</small></span></button>`).join('') + bs.map(busRow).join('') + ss.map(s => stopRow(s)).join('')) || `<p class="note">Nothing matches “${esc(q)}”. Try a street name like Albert, or the four-digit number on the bus stop sign.</p>`;
}

/* ---------- choosing things ---------- */
const side = rs => ['match', ['get', 'r'], ...rs.flatMap((id, i) => [id, (i - (rs.length - 1) / 2) * Math.min(4, 14 / rs.length)]), 0];
function open(next, fly = true, back = false) {
  if (!next) stack = []; else if (!back && JSON.stringify(sel) !== JSON.stringify(next)) stack.push(sel);
  if (next?.stop && !S[next.stop] || next?.route && !R[next.route]) next = null;
  sel = next; follow = !!next?.bus; ride = false; $('q').value = '';
  const route = sel?.route || (sel?.bus && buses.get(sel.bus)?.r) || '';
  try { history.replaceState(null, '', sel ? `#${Object.keys(sel)[0]}-${Object.values(sel)[0]}` : location.pathname + location.search); } catch {}
  $('dock').classList.toggle('has', !!sel); if (phone()) sheet(sel ? 56 : 46);
  if (map) {
    const rs = sel?.stop ? S[sel.stop][3] : [route]; 
    const serve = sel?.stop ? rs.flatMap(id => Object.keys(R[id].dirs).filter(k => R[id].dirs[k].stops.includes(sel.stop)).map(k => id + '-' + k)) : null; // the direction that calls at this stop is bright, the way back faint
    map.setFilter('route-on', serve ? ['in', ['get', 'k'], ['literal', serve]] : ['in', ['get', 'r'], ['literal', rs]]);
    map.setPaintProperty('routes', 'line-opacity', sel?.stop ? ['case', ['in', ['get', 'r'], ['literal', rs]], .3, .05] : sel ? .07 : .38);
    map.setFilter('stops', route ? ['in', `|${route}|`, ['get', 'rs']] : null); map.setLayerZoomRange('stops', route ? 11.5 : 13.2, 24);
    map.setFilter('towers', route ? ['in', `|${route}|`, ['get', 'rs']] : null); showTowers();
    map.getSource('pick').setData(fc(sel?.stop ? [{ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [S[sel.stop][2], S[sel.stop][1]] } }] : []));
    // Routes sharing a street are drawn side by side while a stop is selected.
    const near = sel?.stop ? rs : []; map.setPaintProperty('route-on', 'line-offset', near.length > 1 ? ['interpolate', ['linear'], ['zoom'], 10, 0, 12, ['*', .5, side(near)], 14, side(near), 17, ['*', 2.5, side(near)]] : 0);
    map.setPaintProperty('route-on', 'line-width', near.length > 1 ? w(10, 1.5, 13, 3, 16, near.length > 5 ? 4 : 7) : w(10, 3, 13, 5, 16, 11));
    if (fly) {
      const go = { duration: still ? 0 : 1100, padding: pad() }, flat = map.getPitch() < 5;
      if (sel?.stop) {                               // the stop, plus the nearest bus coming on each route
        const at = [S[sel.stop][2], S[sel.stop][1]]; let far = 500;
        for (const g of groups(sel.stop, [])) { const o = g.out[0]; if (o?.away != null) far = Math.max(far, Math.min(3200, dist(at, [o.b.x, o.b.y]))); }
        const view = Math.min(innerHeight, innerWidth) * (phone() ? .3 : .3);
        map.easeTo({ center: at, zoom: Math.max(11.8, Math.min(14.8, Math.log2(78271.5 * .637 * view / far))), pitch: flat ? 0 : 50, ...go });
      }
      else if (sel?.bus && buses.has(sel.bus)) { const b = buses.get(sel.bus); map.easeTo({ center: [b.x, b.y], zoom: Math.max(map.getZoom(), 15), pitch: flat ? 0 : 68, ...go }); }
      else if (sel?.route) { const bb = new maplibregl.LngLatBounds(); Object.values(R[sel.route].dirs).forEach(d => d.path.forEach(p => bb.extend(p))); const cam = map.cameraForBounds(bb, { padding: 50 }); map.easeTo({ center: bb.getCenter(), zoom: Math.min(cam?.zoom ?? 12, 13.5), pitch: flat ? 0 : 45, ...go }); }
    }
  }
  repaint(); render();
}
const showTowers = () => map?.setLayoutProperty('towers', 'visibility', towers && !sel?.bus && !sel?.stop ? 'visible' : 'none');
$('sky').onclick = () => { towers = !towers; $('sky').setAttribute('aria-pressed', towers); showTowers(); render(true); };
function sheet(v) { document.documentElement.style.setProperty('--sheet', v + 'dvh'); }

$('body').addEventListener('click', e => {
  const t = e.target.closest('[data-stop],[data-bus],[data-route],[data-save],[data-ride],[data-back],[data-near]'); if (!t) return; const d = t.dataset;
  if ('back' in d) { const to = stack.pop(); if (to) open(to, true, true); else { open(null, false); fit(); } } else if ('near' in d) $('me').click(); else if (d.save) { save(d.save); render(true); } else if ('ride' in d) { ride = !ride; follow = true; if (!ride) map.easeTo({ zoom: 15, pitch: 68, duration: 900 }); render(true); }
  else open(d.stop ? { stop: d.stop } : d.bus ? { bus: +d.bus } : { route: d.route });
});
$('nav').addEventListener('click', e => {
  const t = e.target.closest('[data-tab]'); if (!t) return; const was = sel; tab = t.dataset.tab; open(null, false);
  try { history.replaceState(null, '', '#' + tab); } catch {} if (was) fit();
});
$('q').addEventListener('input', () => { if (phone()) sheet(82); render(); });
$('q').addEventListener('keydown', e => { if (e.key === 'Enter') $('body').querySelector('.row')?.click(); if (e.key === 'Escape') { $('q').value = ''; render(); } });
$('clear').onclick = () => { $('q').value = ''; $('q').focus(); render(); };
addEventListener('keydown', e => { if (e.key === '/' && document.activeElement !== $('q')) { e.preventDefault(); $('q').focus(); } });

const fit = () => map?.easeTo({ ...HOME, zoom: phone() ? 10.7 : HOME.zoom, pitch: $('tilt').textContent === 'Tilt' ? 0 : HOME.pitch, bearing: $('tilt').textContent === 'Tilt' ? 0 : HOME.bearing, padding: pad(), duration: still ? 0 : 900 });
$('home').onclick = () => { follow = false; fit(); };
$('in').onclick = () => map?.zoomIn(); $('out').onclick = () => map?.zoomOut();
$('tilt').onclick = () => { const flat = $('tilt').textContent === 'Flat'; $('tilt').textContent = flat ? 'Tilt' : 'Flat'; map?.easeTo({ pitch: flat ? 0 : HOME.pitch, bearing: flat ? 0 : -14, duration: still ? 0 : 700 }); };
$('me').onclick = () => navigator.geolocation.getCurrentPosition(p => {
  const at = [p.coords.longitude, p.coords.latitude]; nearby = Object.keys(S).map(id => [id, Math.round(dist(at, [S[id][2], S[id][1]]))]).sort((a, b) => a[1] - b[1]).slice(0, 5);
  tab = 'stops'; open(null, false); if (!map) return; const e = document.createElement('div'); e.className = 'me'; window.meMark?.remove(); window.meMark = new maplibregl.Marker({ element: e }).setLngLat(at).addTo(map); map.easeTo({ center: at, zoom: 15 });
}, () => { $('state').textContent = 'Your location is blocked. Allow it in the browser’s site settings, or search for a street.'; });
if (map) {
  map.on('click', e => { const f = map.queryRenderedFeatures([[e.point.x - 9, e.point.y - 9], [e.point.x + 9, e.point.y + 9]], { layers: towers && map.getZoom() < 14 ? ['stops', 'towers'] : ['stops'] })[0]; if (f) open({ stop: f.properties.id }); });
  map.on('mouseenter', 'stops', () => map.getCanvas().style.cursor = 'pointer'); map.on('mouseleave', 'stops', () => map.getCanvas().style.cursor = '');
  map.on('dragstart', () => { if (follow) { follow = ride = false; render(true); } });
  addEventListener('resize', () => map.setPadding(pad()));
}
{ // drag the sheet on phones
  let y0 = null, h0; const g = $('grip'), low = () => Math.min(40, 262 / innerHeight * 100), pct = () => $('dock').offsetHeight / innerHeight * 100;
  g.onpointerdown = e => { y0 = e.clientY; h0 = pct(); g.setPointerCapture(e.pointerId); $('dock').style.transition = 'none'; };
  g.onpointermove = e => { if (y0 != null) sheet(Math.max(low(), Math.min(88, h0 + (y0 - e.clientY) / innerHeight * 100))); };
  g.onpointerup = g.onpointercancel = e => { if (y0 == null) return; const moved = Math.abs(e.clientY - y0) > 6, p = pct(); y0 = null; $('dock').style.transition = ''; sheet(!moved ? (p > 60 ? low() : 85) : p < 38 ? low() : p < 66 ? 46 : 85); };
}

/* ---------- start: live feed if there is one, otherwise the recording ---------- */
let live = false, noFeed = false;
const PREVIEW = /claude/.test(location.hostname) || new URLSearchParams(location.search).has('replay'); // hosts with no bus feed play the recording
async function poll() {
  if (document.hidden && mode) return;
  try {
    const d = await getJSON('/api/buses'); if (!Array.isArray(d.buses)) throw 0;
    const first = !live; live = true; mode = 'live'; failed = 0; take(d.buses); header(); if (first) { richBase(); if (!sel) render(); } return true;
  } catch (e) { noFeed = !live && / 404$/.test(e.message || ''); failed++; header(); return false; }
}
async function replay() {
  mode = 'replay'; skew = Date.UTC(2026, 11, 29, 20, 13, 20) - Date.now();
  const [h, ...rows] = (await (await fetch('data/snapshot.csv')).text()).trim().split('\n').map(l => l.split(','));
  take(rows.map(v => { const o = Object.fromEntries(h.map((k, i) => [k, v[i]])); for (const k of ['b', 'dir', 'offset', 'speed', 'lng', 'lat']) o[k] = +o[k]; return o; }));
  buses.forEach(b => { if (b.speed < 5) b.hold = Math.min(240, Math.max(4, -b.offset)); });
  $('replay').hidden = false; $('replay').textContent = 'Preview: real positions recorded at 2:13 pm, December 29. Movement after that is simulated.';
}
render();
if (PREVIEW || (!await poll() && noFeed)) await replay();
else {
  mode = 'live'; if (!live) failed = 3;        // no signal yet: the timetable still works while it retries
  setInterval(poll, POLL); addEventListener('visibilitychange', () => document.hidden || poll()); addEventListener('online', poll);
  $('me').hidden = !navigator.geolocation;
}
buildTowers();
requestAnimationFrame(frame);
const link = () => { const m = location.hash.match(/^#(stop|bus|route)-(\d+)$/); if (m) open({ [m[1]]: m[1] === 'bus' ? +m[2] : m[2] }); else if (TABS.includes(location.hash.slice(1))) { tab = location.hash.slice(1); open(null, false); } };
if (phone()) fit(); link(); if (!sel) render(); addEventListener('hashchange', link);
/* ---------- install: one tap on Android and Windows, a short how-to on iPhone and iPad ---------- */
{
  const btn = $('install'), app = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true; let ask = null;
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  if (!PREVIEW && 'serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  if (!PREVIEW && !app) {
    if (ios) btn.hidden = false;
    ask = window.installAsk || null; if (ask) btn.hidden = false;
    addEventListener('beforeinstallprompt', e => { e.preventDefault(); ask = e; btn.hidden = false; });
    addEventListener('appinstalled', () => { btn.hidden = true; ask = null; });
    btn.onclick = async () => { if (!ask) return $('how').showModal(); const a = ask; ask = null; btn.hidden = true; await a.prompt(); };
  }
}
setInterval(() => { header(); if (!$('q').value) render(true); }, 10000);
})();
