/* Regina live buses. Plain script, no build step. */
(async () => {
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const getJSON = async u => { const r = await fetch(u); if (!r.ok) throw new Error(u + ' ' + r.status); return r.json(); };
const { dist, turn, decode, project, along, glide, hhmm } = Core;
const POLL = 5000, still = matchMedia('(prefers-reduced-motion:reduce)').matches;
const phone = () => innerWidth <= 760;

/* ---------- data ---------- */
let cities, city, net, times, streets;
try {
  cities = await getJSON('cities/index.json');
  const want = new URLSearchParams(location.search).get('city'); city = cities.find(c => c.id === want) || cities[0];
  [net, times, streets] = await Promise.all(['network', 'timetable', 'streets'].map(f => getJSON(`cities/${city.id}/${f}.json`)));
} catch (e) {
  $('state').textContent = 'The map data did not load.'; $('body').innerHTML = '<p class="note">Check your connection, then try again.</p><div class="acts"><button class="act" id="again">Try again</button></div>'; $('again').onclick = () => location.reload(); return;
}
const KX = 111320 * Math.cos(city.home.center[1] * Math.PI / 180), KY = 111200;   // metres per degree here
// Days the city has announced but its schedule file gets wrong. Listed in cities/index.json.
for (const [d, x] of Object.entries(city.corrections || {})) if (d in net.days || d >= net.from) net.days[d] = x.none ? 'none' : net.days[x.like] ?? net.days[d];
const R = net.routes, S = net.stops;
for (const id in R) {
  const r = R[id]; r.id = id; r.c = city.mapColours?.[id] || Core.lift(r.colour); r.heads = r.heads || city.heads?.[id] || r.name.split(' - ');
  for (const k in r.dirs) {
    const d = r.dirs[k]; d.path = decode(d.path); d.cum = Core.measure(d.path);                 // where each stop sits along the line
    d.stops = d.stops.filter(s => S[s]); d.at = Core.seat(d, S);
  }
}
// Where each stop is drawn: on the kerb, clear of every lane a bus uses. Busy stops get a glass shelter: 1 for a hundred buses on a weekday, 2 for a hundred and fifty.
const K = Core.kerbs(Object.values(R).flatMap(r => Object.values(r.dirs)), S), kerb = id => [K[id][0], K[id][1]], BIG = {};
for (const svc of new Set(Object.values(net.days).filter(x => x && x !== 'none'))) { const n = {}; for (const r in times) for (const k in times[r]) { const day = times[r][k][svc] || {}; for (const id in day) n[id] = (n[id] || 0) + day[id].length; } for (const id in n) if (S[id]) BIG[id] = Math.max(BIG[id] || 0, n[id] >= 150 ? 2 : n[id] >= 100 ? 1 : 0); }
const OFF = { id: '0', c: '#8f86b8', name: 'Not in service', heads: [] };
const routeOf = id => R[id] || OFF;
const css = r => `--c:${r.c};--t:#1b1733`;

/* ---------- clock ---------- */
let skew = 0;                                        // a replay runs on the time it was recorded
const now = () => Date.now() + skew;
const clock = () => Core.clock(now(), city.timezone, net.days);
const wait = (m, n) => m - n < 1 ? '<b>Now</b>' : m - n < 60 ? `<b>${Math.floor(m - n)}</b> min` : `<b>${hhmm(m).slice(0, -3)}</b> ${hhmm(m).slice(-2)}`;

const PREVIEW = /claude/.test(location.hostname) || new URLSearchParams(location.search).has('replay'); // hosts with no bus feed play the recording

/* ---------- map ---------- */
let sel = null;
const HOME = { center: city.home.center, zoom: city.home.zoom, pitch: 69, bearing: -14 };
let ride = false;
let pair = null, held = false, pin = null, framed = 0;
function slimmed() { return document.body.classList.contains('slim'); }        // phones: the small card instead of the full panel
function slim(on) { document.body.classList.toggle('slim', on); }
const pad = () => phone() ? { top: ride ? 0 : 60, bottom: ride ? 150 : Math.round(innerHeight * (slimmed() ? .28 : sel ? .54 : .38)), left: 0, right: 0 } : { left: 390, right: 0, top: 0, bottom: 0 };
const fc = f => ({ type: 'FeatureCollection', features: f });
const lines = arr => ({ type: 'Feature', properties: {}, geometry: { type: 'MultiLineString', coordinates: arr.map(decode) } });
const src = data => ({ type: 'geojson', data });
const w = (...s) => ['interpolate', ['exponential', 1.6], ['zoom'], ...s];
let map, model;
try {
  map = new maplibregl.Map({
    container: 'map', canvasContextAttributes: { antialias: true }, ...HOME, minZoom: 9.5, maxZoom: 20, maxPitch: 78, attributionControl: false, maxBounds: city.bounds,
    style: {
      version: 8, glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
      sources: { streets: src(lines(streets.minor)), mains: src(lines(streets.major)), routes: src(fc(Object.values(R).flatMap(r => Object.entries(r.dirs).map(([k, d]) => ({ type: 'Feature', properties: { r: r.id, k: r.id + '-' + k, c: r.c }, geometry: { type: 'LineString', coordinates: d.path } }))))), stops: src(fc(Object.entries(S).map(([id, s]) => ({ type: 'Feature', properties: { id, rs: '|' + s[3].join('|') + '|', q: -s[3].length }, geometry: { type: 'Point', coordinates: kerb(id) } })))), trails: src(fc([])), leg: src(fc([])), pulse: src(fc([])), towers: src(fc([])), pick: src(fc([])) },
      layers: [
        { id: 'land', type: 'background', paint: { 'background-color': '#1b1733' } },
        { id: 'streets', type: 'line', source: 'streets', paint: { 'line-color': '#39325f', 'line-width': w(10, .4, 13, 1, 16, 7, 18, 30, 20, 190, 22, 756) } },
        { id: 'mains', type: 'line', source: 'mains', layout: { 'line-cap': 'round' }, paint: { 'line-color': '#5a508c', 'line-width': w(10, .8, 13, 2, 16, 12, 18, 48, 20, 252, 22, 1008) } },
        { id: 'routes', type: 'line', source: 'routes', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['get', 'c'], 'line-width': w(10, 1, 13, 2, 16, 4), 'line-opacity': .38 } },
        { id: 'route-on', type: 'line', source: 'routes', filter: ['==', ['get', 'r'], ''], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['get', 'c'], 'line-width': w(10, 3, 13, 5, 16, 11, 18, 14, 22, 50) } },
        { id: 'trails', type: 'line', source: 'trails', layout: { 'line-cap': 'butt', 'line-join': 'round' }, paint: { 'line-color': ['get', 'c'], 'line-opacity': ['get', 'o'], 'line-width': w(10, 3, 13, 6, 16, 14) } },
        { id: 'leg-edge', type: 'line', source: 'leg', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#f4f1ff', 'line-width': w(10, 8, 13, 11, 16, 17) } },
        { id: 'leg', type: 'line', source: 'leg', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['get', 'c'], 'line-width': w(10, 4, 13, 6, 16, 10) } },
        { id: 'stops', type: 'circle', source: 'stops', minzoom: 13.2, paint: { 'circle-radius': w(13, 2.5, 16, 7), 'circle-color': '#1b1733', 'circle-stroke-color': '#f4f1ff', 'circle-stroke-width': w(13, 1.2, 16, 3), 'circle-pitch-alignment': 'map' } },
        { id: 'towers', type: 'fill-extrusion', source: 'towers', maxzoom: 14.6, paint: {
          'fill-extrusion-color': ['interpolate', ['linear'], ['get', 'n'], 0, '#6257a8', 40, '#8c7ee0', 110, '#dca0ea', 220, '#ff8d6e', 420, '#ffd2b0'],
          'fill-extrusion-height': ['interpolate', ['linear'], ['zoom'], 11, ['*', ['get', 'n'], 4.5], 13, ['*', ['get', 'n'], 1.8], 14.5, ['*', ['get', 'n'], .5]],
          'fill-extrusion-opacity': ['interpolate', ['linear'], ['zoom'], 13.6, .9, 14.5, 0], 'fill-extrusion-vertical-gradient': true } },
        { id: 'leg-flow', type: 'line', source: 'leg', paint: { 'line-color': '#ffffff', 'line-opacity': .85, 'line-width': w(10, 1.5, 13, 2.4, 16, 4), 'line-dasharray': [0, 4, 3] } },
        { id: 'pulse', type: 'circle', source: 'pulse', paint: { 'circle-radius': 10, 'circle-color': 'rgba(0,0,0,0)', 'circle-stroke-color': '#ff8d6e', 'circle-stroke-width': 3, 'circle-pitch-alignment': 'map' } },
        { id: 'stop-names', type: 'symbol', source: 'stops', minzoom: 14, layout: { 'icon-image': ['concat', 'nm|', ['get', 'id']], 'icon-anchor': 'top', 'icon-offset': [0, 8], 'icon-padding': 3, 'symbol-sort-key': ['get', 'q'] } },
        { id: 'pick', type: 'circle', source: 'pick', paint: { 'circle-radius': 11, 'circle-color': '#ff8d6e', 'circle-stroke-color': '#f4f1ff', 'circle-stroke-width': 4, 'circle-pitch-alignment': 'map' } }
      ]
    }
  });
} catch (e) { map = null; for (const id of ['sky', 'tilt', 'in', 'out', 'fit', 'sat', 'traffic']) $(id).hidden = true; $('map').innerHTML = '<div id="flat"><h2>The 3D map can’t run here</h2><p>This browser has 3D graphics (WebGL) turned off or missing. Try another browser, or turn on hardware acceleration in its settings. Stops, routes and live times still work.</p></div>'; }
if (map) {
  map.addControl(new maplibregl.AttributionControl({ compact: true, customAttribution: 'Streets © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors. Transit data: ' + esc(city.agency) }));
  if (phone()) document.querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show'), document.querySelector('.maplibregl-ctrl-attrib')?.removeAttribute('open'); map.setPadding(pad()); map.setVerticalFieldOfView(48);
  // Stop names are drawn here in the app's own type, one small picture each, as they come into view.
  map.on('styleimagemissing', e => {
    const s = e.id.startsWith('nm|') && S[e.id.slice(3)]; if (!s || map.hasImage(e.id)) return; const words = s[0].replace(/\s*\([NSEW]B\)$/, '').split(' @ '), lines = words.length === 2 ? [words[0] + ' @', words[1]] : words, c = document.createElement('canvas'), g = c.getContext('2d'), F = '600 26px "Instrument Sans", sans-serif';
    g.font = F; const wide = c.width = Math.ceil(Math.max(...lines.map(l => g.measureText(l).width))) + 16; c.height = lines.length * 31 + 12; g.font = F; g.textAlign = 'center'; g.lineJoin = 'round'; g.lineWidth = 8; g.strokeStyle = '#1b1733'; g.fillStyle = '#ffffff';
    for (const paint of ['strokeText', 'fillText']) lines.forEach((l, i) => g[paint](l, wide / 2, 29 + i * 31)); map.addImage(e.id, g.getImageData(0, 0, c.width, c.height), { pixelRatio: 2 });
  });
  await new Promise(r => map.loaded() ? r() : map.once('load', r));
  // The buses arrive a moment after the map, so a slow phone still gets a working map first.
  model = { id: 'bodies', type: 'custom', renderingMode: '3d', buses: [], stops: [], cabin: null, focus: null, rich: false, when: now,
    onAdd(m, gl) { !this.scene && import('./bus3d.js').then(x => { this.scene = x.create(m, gl); m.triggerRepaint(); }).catch(e => console.warn('3D buses are unavailable', e)); },
    render(gl, args) { this.scene?.render(this, args); } };
  map.addLayer(model);
  map.setSky({ 'sky-color': '#4b3f86', 'horizon-color': '#ff9a78', 'fog-color': '#6a4a80', 'sky-horizon-blend': .7, 'horizon-fog-blend': .6, 'fog-ground-blend': .75, 'atmosphere-blend': 0 });
  map.setLight({ anchor: 'map', color: '#ffd9cc', intensity: .45, position: [1.4, 250, 50] });
  for (const [t, y, x] of city.places || []) {
    const e = document.createElement('div'); e.className = 'place'; e.textContent = t; new maplibregl.Marker({ element: e }).setLngLat([x, y]).addTo(map);
  }
}

// Malls and shopping centres stay marked at every zoom.
if (map) for (const [name, y, x] of city.malls || []) {
  const e = document.createElement('button'); e.className = 'mall'; e.setAttribute('aria-label', name); e.innerHTML = `<i><svg viewBox="0 0 24 24"><path d="M4 20V9l2-4h12l2 4v11zM4 9h16M9 20v-6h6v6"/></svg></i><span>${esc(name)}</span>`; e.onclick = ev => { ev.stopPropagation(); pick({ name, type: 'mall', what: 'shopping centre', p: [x, y] }); };
  new maplibregl.Marker({ element: e, anchor: 'left', offset: [-15, 0] }).setLngLat([x, y]).addTo(map);
}

// Satellite pictures and live traffic. Both sit under the routes, so they work from every camera.
const recall = (k, d) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } }, keep = (k, v) => { try { localStorage.setItem(k, v); } catch {} };
let satellite = false, traffic = !PREVIEW && recall('traffic', '1') === '1', tomtom = false, base = false;
const DRAWN = ['streets', 'mains', 'green', 'park', 'water', 'r1', 'r2', 'rail'];
function showBase() {
  if (!map) return;
  if (satellite && !map.getSource('sat')) {
    map.addSource('sat', { type: 'raster', tileSize: 256, maxzoom: 19, tiles: ['https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'], attribution: 'Powered by <a href="https://www.esri.com">Esri</a>. Imagery: Esri, Maxar, Earthstar Geographics' });
    map.addLayer({ id: 'sat', type: 'raster', source: 'sat', paint: { 'raster-brightness-max': .88, 'raster-saturation': -.12 } }, 'streets');
  }
  if (map.getLayer('sat')) map.setLayoutProperty('sat', 'visibility', satellite ? 'visible' : 'none');
  for (const id of DRAWN) if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', satellite || (base && (id === 'streets' || id === 'mains')) ? 'none' : 'visible');
  if (map.getLayer('buildings')) map.setPaintProperty('buildings', 'fill-extrusion-color', satellite ? '#b9b3c9' : '#564c86');
}
const trafficTiles = () => [`${location.origin}/api/traffic?city=${city.id}&z={z}&x={x}&y={y}&t=${Math.floor(Date.now() / 120000)}`];
function showTraffic() {
  if (!map) return;
  $('key').hidden = !traffic; drawBusy(); if (!tomtom) return;
  if (traffic && !map.getSource('traffic')) { map.addSource('traffic', { type: 'raster', tileSize: 512, minzoom: 9, maxzoom: 17, tiles: trafficTiles(), attribution: 'Traffic © TomTom' }); map.addLayer({ id: 'traffic', type: 'raster', source: 'traffic', paint: { 'raster-opacity': .9 } }, 'routes'); }
  if (map.getLayer('traffic')) map.setLayoutProperty('traffic', 'visibility', traffic ? 'visible' : 'none');
}
// Without a traffic service, the buses themselves show it: where they crawl between stops, the road is busy.
const busy = new Map(); try { for (const [k, c] of JSON.parse(recall('busy-' + city.id, '[]'))) if (Date.now() - c.t < 6e5) busy.set(k, c); } catch {}
function feel(b) {
  const T = b.track; b.idle = b.speed < 3 ? (b.idle || 0) + 1 : 0; if (!T || T.off > 45 || b.idle > 18 || (b.offset <= -120 && b.speed < 5)) return; const d = R[b.r].dirs[T.k]; if (!Core.telling(d, T.m, b.speed)) return;
  const i = Math.floor(T.m / 110), a = along(d, (i + .5) * 110), key = [Math.round(a.p[0] * KX / 80), Math.round(a.p[1] * KY / 80), Math.round(((a.h % 360) + 360) % 360 / 45) % 8].join('/'), c = busy.get(key);   // routes on the same street share a stretch
  busy.set(key, c ? { ...c, v: c.v * .65 + b.speed * .35, n: c.n + 1, t: Date.now() } : { r: b.r, k: T.k, i, v: b.speed, n: 1, t: Date.now() });
}
function drawBusy() {
  if (!map) return; const on = traffic && !tomtom; if (!on) { if (map.getLayer('busy')) map.setLayoutProperty('busy', 'visibility', 'none'); return; }
  if (!map.getSource('busy')) {
    map.addSource('busy', { type: 'geojson', data: fc([]) });
    map.addLayer({ id: 'busy', type: 'line', source: 'busy', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['match', ['get', 'p'], 'jam', '#ff3547', 'slow', '#ffb22e', '#35d08a'], 'line-opacity': ['get', 'o'], 'line-width': w(10, 3.5, 13, 5, 16, 7, 18, 10, 20, 26, 22, 100), 'line-offset': w(10, 1.5, 13, 3, 16, 8, 18, 14, 20, 63, 22, 252) } }, 'pick');
  }
  map.setLayoutProperty('busy', 'visibility', 'visible'); const t = Date.now(), out = [];
  for (const [key, c] of busy) {
    const age = t - c.t, d = R[c.r]?.dirs[c.k]; if (age > 6e5 || !d) { busy.delete(key); continue; } const a = c.i * 110, z = a + 110, p = Core.pace(c.v, c.n);
    out.push({ type: 'Feature', properties: { p, o: (p === 'clear' ? .6 : .95) * (1 - age / 9e5) }, geometry: { type: 'LineString', coordinates: [along(d, a).p, ...d.path.filter((_, i) => d.cum[i] > a && d.cum[i] < z), along(d, z).p] } });
  }
  map.getSource('busy').setData(fc(out));
}
setInterval(() => { if (busy.size) keep('busy-' + city.id, JSON.stringify([...busy].slice(-600))); }, 30000);
setInterval(() => { if (traffic && !document.hidden) map?.getSource('traffic')?.setTiles(trafficTiles()); }, 120000);

// Every stop becomes a tower as tall as its number of departures today.
let towers = true, calls = {};
function buildTowers() {
  const service = clock().service || Object.values(net.days).find(x => x && x !== 'none'), n = calls = {};
  for (const r in times) for (const k in times[r]) { const day = times[r][k][service] || {}; for (const s in day) n[s] = (n[s] || 0) + day[s].length; }
  for (const id in n) if (!S[id]) delete n[id];
  if (!map) return;
  map.getSource('towers').setData(fc(Object.keys(n).filter(id => S[id]).map(id => {
    const rs = S[id][3], [x, y] = K[id], ring = []; for (let i = 0; i <= 6; i++) { const a = i * Math.PI / 3; ring.push([x + Math.cos(a) * 42 / KX, y + Math.sin(a) * 42 / KY]); }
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
  add({ id: 'r1', type: 'line', 'source-layer': 'transportation', filter: cls('minor', 'service'), paint: { 'line-color': '#39325f', 'line-width': w(11, .3, 13, 1, 16, 8, 18, 30, 20, 190, 22, 756) } }, 'routes');
  add({ id: 'rail', type: 'line', 'source-layer': 'transportation', filter: cls('rail'), paint: { 'line-color': '#463d70', 'line-width': 1, 'line-dasharray': [4, 3] } }, 'routes');
  add({ id: 'r2', type: 'line', 'source-layer': 'transportation', filter: cls('tertiary', 'secondary', 'primary', 'trunk', 'motorway'), layout: { 'line-cap': 'round' }, paint: { 'line-color': '#5a508c', 'line-width': w(10, .8, 13, 2.4, 16, 14, 18, 56, 20, 252, 22, 1008) } }, 'routes');
  add({ id: 'names', type: 'symbol', 'source-layer': 'transportation_name', minzoom: 13, layout: { 'symbol-placement': 'line', 'text-field': ['get', 'name'], 'text-font': ['Noto Sans Regular'], 'text-size': 12 }, paint: { 'text-color': '#d9d2f5', 'text-halo-color': '#1b1733', 'text-halo-width': 1.5 } });
  add({ id: 'buildings', type: 'fill-extrusion', 'source-layer': 'building', minzoom: 13, filter: ['!=', ['get', 'hide_3d'], true], paint: { 'fill-extrusion-color': '#564c86', 'fill-extrusion-height': ['coalesce', ['get', 'render_height'], 5], 'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0], 'fill-extrusion-opacity': .82 } }, 'bodies');
  base = true; showBase(); map.moveLayer('stop-names', 'bodies'); if (around) light();
}

/* ---------- stops and stores close by ---------- */
const KINDS = {
  stop: ['Bus stops', '#f4f1ff', 'M6 4h12a2 2 0 0 1 2 2v11H4V6a2 2 0 0 1 2-2zM4 11h16M7 17v3M17 17v3'], food: ['Groceries', '#6fd08c', 'M3 4h3l2 11h10l2-8H7M9 19.500h.1M17 19.500h.1'], eat: ['Food and coffee', '#ffb45c', 'M5 8h11v6a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5zM16 9h2a2.500 2.500 0 0 1 0 5h-2M8 5V3M12 5V3'],
  mall: ['Malls', '#ff9ee0', 'M4 20V9l2-4h12l2 4v11zM4 9h16M9 20v-6h6v6'], drug: ['Pharmacies', '#ff8f9c', 'M12 5v14M5 12h14'], fuel: ['Gas stations', '#8fc3ff', 'M5 20V5h9v15M3.500 20h12M7.500 8.500h4M14 11h2.500v6a1.500 1.500 0 0 0 3 0V9l-3-3'], shop: ['Stores', '#d9a8ff', 'M5 8h14l-1 12H6zM9 8V7a3 3 0 0 1 6 0v1']
};
const SORT = { mall: 'mall', department_store: 'mall', grocery: 'food', supermarket: 'food', convenience: 'food', greengrocer: 'food', butcher: 'food', bakery: 'eat', cafe: 'eat', fast_food: 'eat', restaurant: 'eat', bar: 'eat', pub: 'eat', beer: 'eat', ice_cream: 'eat', food_court: 'eat', pharmacy: 'drug', chemist: 'drug', fuel: 'fuel', shop: 'shop', clothing_store: 'shop', alcohol_shop: 'shop', music: 'shop', car: 'shop', laundry: 'shop' };
const LABEL = { fuel: 'gas station', clothes: 'clothing store', convenience: 'convenience store', chemist: 'drugstore', alcohol: 'liquor store', car: 'car dealer', hairdresser: 'hair salon', doityourself: 'hardware store', mobile_phone: 'phone store', shoes: 'shoe store', books: 'bookstore', gift: 'gift shop', furniture: 'furniture store', electronics: 'electronics store', sports: 'sports store', pet: 'pet store', beauty: 'beauty salon', optician: 'optician' };
let REACH = 600; const tidy = s => s.replace(/\s*\([NSEW]B\)$/, ''), tiles = {}; let around = recall('around', '1') === '1', kind = 'all', spot = null, spotted = '', close = { stops: [], stores: [], state: '' }, tileURL = '', card = null;
// Where "nearby" is measured from: the bus or stop you picked, else you, else the middle of the map.
function centre() {
  const b = buses.get(sel?.bus); if (sel?.stop) return { p: [S[sel.stop][2], S[sel.stop][1]], name: tidy(S[sel.stop][0]), stop: sel.stop }; if (b) return { p: [b.x, b.y], name: `bus ${b.b}` };
  if (tab === 'around' && spot) return spot; if (tab !== 'around' && map) { const c = map.getCenter(); return { p: [c.lng, c.lat], name: 'the middle of the map', quiet: true }; } if (here0) return { p: here0, name: 'you' }; const c = map?.getCenter(); return { p: c ? [c.lng, c.lat] : city.home.center, name: 'the middle of the map' };
}
let here0 = null;
async function storesNear([x, y]) {
  tileURL ||= (await getJSON('https://tiles.openfreemap.org/planet')).tiles[0]; const n = 2 ** 14, col = v => Math.floor((v + 180) / 360 * n), row = v => Math.floor((1 - Math.asinh(Math.tan(v * Math.PI / 180)) / Math.PI) / 2 * n), dx = REACH / KX, dy = REACH / KY, jobs = [];
  for (let i = col(x - dx); i <= col(x + dx); i++) for (let j = row(y + dy); j <= row(y - dy); j++) jobs.push(tiles[i + '/' + j] ||= fetch(tileURL.replace('{z}', 14).replace('{x}', i).replace('{y}', j)).then(r => { if (!r.ok) throw new Error('tile ' + r.status); return r.arrayBuffer(); }).then(b => Core.tilePoints(b, 'poi', 14, i, j)).catch(e => { delete tiles[i + '/' + j]; throw e; }));
  const seen = new Set(); return (await Promise.all(jobs)).flat().map(s => ({ name: s['name:latin'] || s.name, type: SORT[s.subclass] || SORT[s.class], what: LABEL[s.subclass] || String(s.subclass || s.class || '').replace(/_/g, ' '), p: [s.lng, s.lat], m: dist([x, y], [s.lng, s.lat]) }))
    .filter(s => { const k = s.name + '|' + Math.round(s.m / 25); return s.name && s.type && s.m <= REACH && !seen.has(k) && seen.add(k); }).concat(MALLS.map(m => ({ ...m, m: dist([x, y], m.p) })).filter(m => m.m <= REACH)).filter((s, i, A) => s.type !== 'mall' || !s.known && !A.some(q => q.known && dist(q.p, s.p) < 200) || s.known).sort((a, b) => a.m - b.m);
}
const MALLS = (city.malls || []).map(([name, y, x]) => ({ name, type: 'mall', what: 'shopping centre', p: [x, y], known: true }));
async function survey(force) {                       // look around the current centre and redraw
  if (!around) return; const c = centre(); REACH = c.quiet ? 1300 : 600;
  if (c.quiet && map.getZoom() < 13.8) { if (spot) { spot = null; close = { stops: [], stores: [], state: '' }; light(); } return; }
  const key = c.p.map(v => v.toFixed(5)).join(); if (!force && spot && dist(spot.p, c.p) < (ride ? 120 : c.quiet ? 300 : 60) && spot.name === c.name) return; spot = c; spotted = key;
  close.stops = Object.keys(S).map(id => ({ id, type: 'stop', name: tidy(S[id][0]), p: [S[id][2], S[id][1]], m: dist(c.p, [S[id][2], S[id][1]]) })).filter(s => !c.quiet && s.m <= REACH && s.id !== c.stop).sort((a, b) => a.m - b.m).slice(0, 14);
  if (!close.stores.length) close.state = 'wait'; light(); if (tab === 'around' && !sel) render(true);
  try { if (PREVIEW) throw 0; const got = (await storesNear(c.p)).slice(0, 160); if (spotted !== key) return; close.stores = got; close.state = got.length ? '' : 'none'; } catch { if (spotted !== key) return; close.stores = []; close.state = 'fail'; }
  light(); if (tab === 'around' && !sel) render(true);
}
const shown = () => [...close.stops, ...close.stores].filter(s => kind === 'all' || s.type === kind).sort((a, b) => a.m - b.m);
const marked = () => shown().filter(s => !s.known && (s.type !== 'stop' || tab === 'around' && !sel));      // stops already have their own ring and name
function light() {                                   // the coloured markers on the map
  if (!map) return; const ids = ['near-ring', 'near-icon', 'near-name'];
  if (!around) { ids.forEach(id => map.getLayer(id) && map.setLayoutProperty(id, 'visibility', 'none')); card?.remove(); return; }
  if (!map.getSource('near')) {
    for (const [k, [, colour, d]] of Object.entries(KINDS)) { const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = c.height = 60; g.beginPath(); g.arc(30, 30, 27, 0, 7); g.fillStyle = colour; g.fill(); g.lineWidth = 5; g.strokeStyle = '#1b1733'; g.stroke(); g.translate(13.2, 13.2); g.scale(1.4, 1.4); g.lineWidth = 2.3; g.lineCap = g.lineJoin = 'round'; g.stroke(new Path2D(d)); map.addImage('near-' + k, g.getImageData(0, 0, 60, 60), { pixelRatio: 2 }); }
    map.addSource('near', { type: 'geojson', data: fc([]) }); map.addSource('ring', { type: 'geojson', data: fc([]) });
    map.addLayer({ id: 'near-ring', type: 'line', source: 'ring', paint: { 'line-color': '#f4f1ff', 'line-opacity': .5, 'line-width': 2, 'line-dasharray': [2, 3] } });
    map.addLayer({ id: 'near-icon', type: 'symbol', source: 'near', layout: { 'icon-image': ['concat', 'near-', ['get', 'type']], 'icon-size': ['interpolate', ['linear'], ['zoom'], 13, .6, 15, .9, 17, 1.2], 'icon-allow-overlap': ['step', ['zoom'], false, 17, true], 'symbol-sort-key': ['get', 'm'] } });
    if (!PREVIEW) map.addLayer({ id: 'near-name', type: 'symbol', source: 'near', minzoom: 14.5, layout: { 'text-field': ['get', 'name'], 'text-font': ['Noto Sans Regular'], 'text-size': 13, 'text-offset': [0, 1.45], 'text-anchor': 'top', 'text-max-width': 9, 'symbol-sort-key': ['get', 'm'] }, paint: { 'text-color': '#f4f1ff', 'text-halo-color': '#1b1733', 'text-halo-width': 1.8 } });
  }
  ids.forEach(id => { if (map.getLayer(id)) { map.moveLayer(id, 'bodies'); map.setLayoutProperty(id, 'visibility', id === 'near-ring' && (ride || !spot || spot.quiet) ? 'none' : 'visible'); } });
  map.moveLayer('stop-names', 'bodies');            // a stop's name comes before a store's
  if (!spot) { map.getSource('near').setData(fc([])); return; }
  map.getSource('near').setData(fc(marked().map((s, i) => ({ type: 'Feature', properties: { i, type: s.type, name: s.known ? '' : s.name, m: s.m }, geometry: { type: 'Point', coordinates: s.p } }))));
  const ring = []; for (let i = 0; i <= 64; i++) { const a = i / 32 * Math.PI; ring.push([spot.p[0] + Math.cos(a) * REACH / KX, spot.p[1] + Math.sin(a) * REACH / KY]); } map.getSource('ring').setData(fc([{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: ring } }]));
}
const walk = m => `${metres(m)}, about ${Math.max(1, Math.round(m * 1.3 / 80))} min walk`;
function setAround(on = !around) {
  around = on; keep('around', on ? '1' : '0'); document.body.classList.toggle('nomalls', !on); spot = null; close = { stops: [], stores: [], state: '' }; layerButtons();
  if (!on) { light(); if (tab === 'around' && !sel) go({ tab: 'home' }); return; }
  survey(true); if (!sel && !ride) go({ tab: 'around' }); else if (!ride) zoomTo(spot.p, 15.4);
}
function zoomTo(p, zoom) { held = true; follow = false; map?.easeTo({ center: p, zoom, padding: pad(), duration: still ? 0 : 900 }); }
function pick(s) {                                   // a store's name, distance and closest bus stop
  if (s.type === 'stop') return go({ sel: { stop: s.id } }); if (!map) return; const by = spot && !spot.quiet && s.m != null;
  const id = Object.keys(S).sort((a, b) => dist(s.p, [S[a][2], S[a][1]]) - dist(s.p, [S[b][2], S[b][1]]))[0], from = !by || spot.name === 'the middle of the map' ? '' : `<p>${walk(s.m)} from ${esc(spot.name)}</p>`;
  card?.remove(); card = new maplibregl.Popup({ offset: 18, maxWidth: '270px', closeButton: true }).setLngLat(s.p).setHTML(`<strong>${esc(s.name)}</strong><p>${esc(s.what[0].toUpperCase() + s.what.slice(1))}</p>${from}<button class="act" data-near-stop="${id}">Closest stop: ${esc(tidy(S[id][0]))}</button>`).addTo(map);
  document.body.classList.add('pop'); card.on('close', () => document.body.classList.remove('pop')); card.getElement().querySelector('[data-near-stop]').onclick = () => { card.remove(); go({ sel: { stop: id } }); };
}

/* ---------- buses ---------- */
const buses = new Map();
let mode = '', failed = 0, lag = 0, follow = false;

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
    const cost = p.cost - (named ? 260 : 0); if (p.off < 180 && (!best || cost < best.cost)) best = { k, m: p.m, cost, off: p.off };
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
        el.onclick = e => { e.stopPropagation(); go({ sel: { bus: n.b } }); };
        b.mk = new maplibregl.Marker({ element: el, anchor: 'center', offset: [0, wasNear ? -34 : 0] }).setLngLat([n.lng, n.lat]).addTo(map);
      }
    }
    const was = b.run && b.track ? { k: b.track.k, m: b.goal ?? b.at } : null, rx = b.rx ?? b.x, ry = b.ry ?? b.y, jump = dist([rx, ry], [n.lng, n.lat]) > 900;
    Object.assign(b, n, { fx: jump ? n.lng : rx, fy: jump ? n.lat : ry, fh: b.h, t0: t }); if (jump) b.trail = [];
    if (mode === 'live' || !b.track) locate(b);
    if (mode === 'live') {                            // glide along the street between two reports, not in a straight line across blocks
      feel(b); const T = b.track, same = T && was && was.k === T.k && T.m > was.m - 60 && T.m < was.m + 700; b.run = T && T.off < 45 ? { m0: same ? was.m : T.m, m1: same ? Math.max(was.m, T.m) : T.m } : null; if (!same) b.at = b.run?.m0; b.goal = b.run?.m0;
    }
    paint(b);
  }
  if (traffic && !document.hidden) drawBusy();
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
  if (b.hold > 0) { b.hold -= dt; b.speed = 0; b.v = 0; return; }
  const next = d.at.find(m => m > b.track.m + 4) ?? end, gap = next - b.track.m;
  const bend = Math.max(...[2, 12, 24].map(q => Math.abs(turn(along(d, b.track.m + q - 14).h, along(d, b.track.m + q).h)))), want = Math.min(bend > 35 ? 5 : 11.5, Math.max(2.5, 2.5 + gap / 14));   // slow for corners
  const v = b.v = (b.v || 0) + Math.max(-2.6 * dt, Math.min(1.3 * dt, want - (b.v || 0))); b.moved = true; b.track.m += Math.min(v * dt, gap); b.speed = Math.round(v * 3.6);
  if (gap <= v * dt + 4 && ((b.b * 7 + Math.round(next)) % 3 === 0)) b.hold = 9;
  if (b.track.m >= end - 5) {
    const other = R[b.r].dirs[1 - b.track.k] ? String(1 - b.track.k) : b.track.k, q = R[b.r].dirs[other], p = along(d, end).p;
    if (dist(p, q.path[0]) < 500) { b.track = { k: other, m: 0 }; b.line = R[b.r].heads[other] || b.line; }
    b.hold = 90;
  }
  steer(b, d, b.track.m, dt); b.lng = b.x; b.lat = b.y; b.dir = b.h;
}
function steer(b, d, m, dt) {
  const near = (b.vf ?? 9) * 3.6 < 30 && d.at.some(q => q - m < 45 && q - m > -22); b.aside = (b.aside ?? 2.6) + ((near ? 4.2 : 2.6) - (b.aside ?? 2.6)) * (1 - Math.exp(-dt * 1.3)); const a = glide(d, m, b.aside);   // pulls in to the kerb at a stop, never over it
  [b.x, b.y] = a.p; b.h += turn(b.h, a.h) * (1 - Math.exp(-dt * 9)); b.wheel = a.steer; }
let last = performance.now(), drawn = 0, wasNear = null;
let broken = 0;
function frame(t) {
  requestAnimationFrame(frame);
  try { step(t); } catch (e) { if (!broken++) console.error('A map frame failed', e); }                       // never the same error sixty times a second
}
function step(t) {
  const dt = Math.min(1, (t - last) / 1000); last = t;
  const slow = t - drawn > (still ? 1000 : 90), brg = map ? map.getBearing() : 0;
  for (const b of buses.values()) {
    if (b.rx != null) { b.x = b.rx; b.y = b.ry; }                     // the reported place, before making room for others
    if (mode === 'replay') drive(b, dt);
    else {
      const k = still ? 1 : Math.min(1, (t - b.t0) / (POLL * 1.1));
      if (b.run) { b.goal = b.run.m0 + (b.run.m1 - b.run.m0) * k; b.at = still ? b.goal : b.at + (b.goal - b.at) * (1 - Math.exp(-dt * .9)); steer(b, R[b.r].dirs[b.track.k], b.at, dt); }   // eases off and pulls away instead of changing speed at once
      else { b.x = b.fx + (b.lng - b.fx) * k; b.y = b.fy + (b.lat - b.fy) * k; b.h += turn(b.h, b.park ?? b.dir) * (still ? 1 : 1 - Math.exp(-dt * 1.1)); b.wheel = 0; }
    }
    // Lights follow the movement on screen: brake when slowing or standing, signal before a corner and at stops.
    if (dt > 0) { const here = b.at ?? b.track?.m, v = here == null || b.lm == null || Math.abs(here - b.lm) > 60 ? b.speed / 3.6 : Math.max(0, here - b.lm) / dt; b.lm = here; b.vf = (b.vf ?? v) + (v - (b.vf ?? v)) * (1 - Math.exp(-dt * 4)); b.vs = (b.vs ?? v) + (v - (b.vs ?? v)) * (1 - Math.exp(-dt * .7)); b.brake = b.vf < 1 || b.vf < b.vs * .86; }
    if (slow) b.signal = b.track && R[b.r] && b.line !== 'Off Route' ? Core.signal(R[b.r].dirs[b.track.k], b.at ?? b.track.m, b.vf * 3.6) : b.vf > 1.5 && Math.abs(turn(b.h, b.dir)) > 25 ? (turn(b.h, b.dir) > 0 ? 'right' : 'left') : '';
    b.rx = b.x; b.ry = b.y; const ease = still ? 1 : 1 - Math.exp(-dt * 2.2); b.ox = (b.ox || 0) + ((b.tx || 0) - (b.ox || 0)) * ease; b.oy = (b.oy || 0) + ((b.ty || 0) - (b.oy || 0)) * ease; b.kk = (b.kk || 1) + ((b.tk || 1) - (b.kk || 1)) * ease; b.x += b.ox; b.y += b.oy;
    if (!b.mk) continue;
    b.mk.setLngLat([b.x, b.y]);
    if (slow) { const e = b.trail.at(-1); if (!e || dist(e, [b.x, b.y]) > 18) { b.trail.push([b.x, b.y]); if (b.trail.length > 19) b.trail.shift(); } b.el.style.setProperty('--h', (b.h - brg) + 'deg'); b.el.classList.toggle('still', b.speed < 3); }
  }
  if (map && slow) { drawn = t; makeRoom(); draw(); stopNames(); flow(t); nextSign(); labels(); if (ride && buses.has(sel?.bus)) lights(buses.get(sel.bus)); }
  if (map && wasNear) models();
  if (map && follow && sel?.bus && buses.has(sel.bus) && (ride || !phone() || !target()) && (ride || !map.isMoving())) { const b = buses.get(sel.bus); if (ride) aim(b, dt); else map.jumpTo({ center: [b.x, b.y] }); }
  else if (map && wasNear && slow) map.triggerRepaint();
}
// The stops around the view, nearest first, with what is due at the ones that have a shelter.
let stood = { t: 0, list: [] };
function standing(at, k) {
  const t = performance.now(); if (t - stood.t > 700 || dist(at, stood.at) > 60) {
    const far = ride ? 420 : 900, list = Object.keys(S).map(id => ({ id, m: dist(at, K[id]) })).filter(s => s.m < far).sort((a, b) => a.m - b.m).slice(0, 56), { min } = clock(); let boards = 0;
    stood = { t, at, list: list.map(({ id }) => ({ id, lng: K[id][0], lat: K[id][1], h: K[id][2], side: K[id][3], big: BIG[id] || 0, name: tidy(S[id][0]), board: BIG[id] && boards++ < 8 ? (heard[id]?.list.filter(a => a.t > min - .5) || coming(id)).slice(0, 2).map(a => `${a.r}  ${a.t - min < 1 ? 'Now' : Math.floor(a.t - min) + ' min'}`).join('    ') : '' })) };
  }
  return stood.list.map(s => ({ ...s, k }));
}
// Hand the 3D layer the buses near the view. Seen from above they are enlarged; on a ride they are life size.
function models() {
  model.rich = !!ride || map.getZoom() > 17; const c = map.getCenter(), at = ride ? [buses.get(sel.bus)?.x ?? c.lng, buses.get(sel.bus)?.y ?? c.lat] : [c.lng, c.lat], k = ride ? 1 : Math.max(1, Math.min(4.5, 4 * mpp())), out = []; model.cabin = null; model.stops = ride || map.getZoom() > 15 ? standing(at, k) : [];
  for (const b of buses.values()) {
    if ((b.dim && !ride) || dist(at, [b.x, b.y]) > (ride ? 900 : 6000)) continue; const r = routeOf(b.r), thing = { lng: b.x, lat: b.y, h: b.h, wheel: b.wheel || 0, k: ride ? 1 : Math.min(k, b.kk || k), id: b.b, brake: b.brake, signal: b.signal, r: r === OFF ? '' : b.r, line: r === OFF ? '' : b.line, c: r.c };
    if (ride === 'inside' && b.b === sel?.bus) model.cabin = thing; else out.push(thing);
  }
  model.focus = at; model.buses = out; const b = ride && buses.get(sel?.bus); if (model.cabin) { const n = ahead(b)[0]; model.cabin.next = n ? S[n.stop][0].replace(/\s*\([NSEW]B\)$/, '').replace(' @ ', ' / ') : b.line; }
}
// Buses at the same spot line up one behind another; a moving bus pulls out round a parked one.
function makeRoom() {
  const all = [...buses.values()].filter(b => !b.dim || ride), k = ride ? 1 : Math.max(1, Math.min(4.5, 4 * mpp())), X0 = city.home.center[0], Y0 = city.home.center[1];
  const it = all.map(b => ({ id: b.b, x: (b.rx - X0) * KX, y: (b.ry - Y0) * KY, h: b.h, parked: b.speed < 5, k: 1 }));
  // In a yard, buses out of service all face the same way, so their line is tidy.
  const idle = it.map((a, i) => [a, all[i]]).filter(([a, b]) => { b.park = null; if (a.parked && !b.track) { a.h = b.dir; return true; } }).sort((p, q) => p[0].id - q[0].id);
  idle.forEach(([a, b], i) => { const lead = idle.slice(0, i).find(([c]) => Math.hypot(a.x - c.x, a.y - c.y) < 30); if (lead) a.h = b.park = lead[0].h; });
  it.forEach((a, i) => { let near = 1e9, n = 0; for (const c of it) if (c !== a) { const m = Math.hypot(a.x - c.x, a.y - c.y); near = Math.min(near, m); if (m < 60) n++; } a.k = Math.max(Math.min(k, Math.max(1, 9 / (n + 2))), Math.min(k, near / 14)); all[i].tk = a.k; });   // a crowd is drawn smaller, so it fits
  const place = (i, s) => { const b = all[i], a = it[i]; if (b.track && (b.run || mode === 'replay' && b.moved)) { const g = glide(R[b.r].dirs[b.track.k], Math.max(0, (b.at ?? b.track.m) + s), b.aside); return { x: (g.p[0] - X0) * KX, y: (g.p[1] - Y0) * KY, h: g.h }; } const r = a.h * Math.PI / 180; return { x: a.x + Math.sin(r) * s, y: a.y + Math.cos(r) * s, h: a.h }; };
  const S = Core.queue(it, place), done = S.map((s, i) => s ? place(i, s) : it[i]);
  all.forEach((b, i) => {
    let { x, y } = done[i]; const a = it[i];
    if (!a.parked) { const r = a.h * Math.PI / 180, blocked = done.some((p, j) => { if (!it[j].parked || Math.abs(turn(p.h, a.h)) > 50) return false; const dx = p.x - x, dy = p.y - y, on = dx * Math.sin(r) + dy * Math.cos(r), side = dx * Math.cos(r) - dy * Math.sin(r), q = Math.max(a.k, it[j].k); return on > -14 * q && on < 24 * q && Math.abs(side) < 2.8 * q; }); if (blocked) { const w = 3.2 * Math.min(a.k, 3); x -= Math.cos(r) * w; y += Math.sin(r) * w; } }
    b.tx = (x - a.x) / KX; b.ty = (y - a.y) / KY;
  });
}
// The name of every stop that a bus is at, or about to reach.
const tags = new Map();
const nearStop = b => b?.track && R[b.r] && b.line !== 'Off Route' ? Core.approach(R[b.r].dirs[b.track.k], b.at ?? b.track.m, b.speed) : null;
function stopNames() {
  const want = new Map(); if (!ride && map.getZoom() >= 14.3) for (const b of buses.values()) { if (b.dim) continue; const a = nearStop(b); if (!a) continue; const q = want.get(a.stop) || { at: [], soon: [] }; q[a.at ? 'at' : 'soon'].push(b.r); want.set(a.stop, q); }
  for (const [id, t] of tags) if (!want.has(id)) { t.mk.remove(); tags.delete(id); }
  for (const [id, q] of want) {
    let t = tags.get(id); if (!t) { const e = document.createElement('div'); e.className = 'tag'; tags.set(id, t = { mk: new maplibregl.Marker({ element: e, anchor: 'top', offset: [0, 12] }).setLngLat(kerb(id)).addTo(map), was: '' }); }
    const say = (l, one, more) => l.length ? `${l.length > 1 ? 'Buses' : 'Bus'} ${[...new Set(l)].join(', ')} ${l.length > 1 ? more : one}` : '', h = `<strong>${esc(tidy(S[id][0]))}</strong><small>${[say(q.at, 'is here', 'are here'), say(q.soon, 'arriving', 'arriving')].filter(Boolean).join('. ')}</small>`; if (t.was !== h) { t.mk.getElement().innerHTML = t.was = h; t.mk.getElement().classList.toggle('here', q.at.length > 0); t.w = t.mk.getElement().offsetWidth; }
  }
}
// Dashes run along the line towards your stop, and a ring spreads from each stop a bus is reaching.
const DASH = [[0, 4, 3], [.5, 4, 2.5], [1, 4, 2], [1.5, 4, 1.5], [2, 4, 1], [2.5, 4, .5], [3, 4, 0], [0, .5, 3, 3.5], [0, 1, 3, 3], [0, 1.5, 3, 2.5], [0, 2, 3, 2], [0, 2.5, 3, 1.5], [0, 3, 3, 1], [0, 3.5, 3, .5]]; let dash = 0, ringed = '';
function flow(t) {
  if (still) return; if (!ride && (sel?.stop || sel?.bus)) map.setPaintProperty('leg-flow', 'line-dasharray', DASH[dash = (dash + 1) % DASH.length]);
  const ids = [...tags.keys()], key = ids.join(); if (key !== ringed) { ringed = key; map.getSource('pulse').setData(fc(ids.map(id => ({ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: kerb(id) } })))); }
  if (ids.length) { const p = t % 1700 / 1700; map.setPaintProperty('pulse', 'circle-radius', 8 + 30 * p); map.setPaintProperty('pulse', 'circle-stroke-opacity', .9 * (1 - p)); }
}
// The sign shown while riding: the next stop, then "Arriving at", then "Now at".
function nextSign() {
  const b = ride && buses.get(sel?.bus), n = $('nextstop'), a = nearStop(b), then = b && !a ? ahead(b, 1)[0] : null, id = a?.stop || then?.stop; n.hidden = !id; if (!id) return;
  const { min } = clock(), h = `<small>${a ? a.at ? 'Now at' : 'Arriving at' : 'Next stop' + (then.eta ? then.eta - min < 1 ? ', under a minute' : `, ${Math.floor(then.eta - min)} min` : '')}</small><strong>${esc(tidy(S[id][0]))}</strong>`; if (n.innerHTML !== h) n.innerHTML = h; n.classList.toggle('soon', !!a);
}
// Number labels never cover each other: they slide apart on screen.
function labels() {
  if (ride) return; const up = wasNear ? -34 : 0, W = innerWidth, H = innerHeight, list = [], size = wasNear ? [41, 36] : [32, 28];
  for (const b of buses.values()) { if (!b.mk) continue; if (b.dim) { if (b.up !== up) { b.up = up; b.lx = b.ly = 0; b.mk.setOffset([0, up]); } continue; } const p = map.project([b.x, b.y]); if (p.x > -60 && p.x < W + 60 && p.y > -60 && p.y < H + 60) list.push({ b, x: p.x, y: p.y + up, w: size[0] + (String(b.r).length > 2 ? 10 : 0), h: size[1] }); }
  if (pin) { const p = map.project(pin.getLngLat()); list.push({ x: p.x, y: p.y - 38, w: 84, h: 44, fixed: true }); }
  for (const t of tags.values()) { const p = map.project(t.mk.getLngLat()); if (p.x > 0 && p.x < W && p.y > 0 && p.y < H) list.push({ t, x: p.x, y: p.y + 34, w: (t.w || 150) + 4, h: 46 }); }
  const O = Core.nudge(list, wasNear ? 130 : 34); list.forEach(({ b, t }, i) => { if (t) t.mk.setOffset([Math.round(O[i][0]), Math.round(12 + O[i][1])]); if (!b) return; const e = still ? 1 : .35; b.lx = (b.lx || 0) + (O[i][0] - (b.lx || 0)) * e; b.ly = (b.ly || 0) + (O[i][1] - (b.ly || 0)) * e; b.up = null; b.mk.setOffset([Math.round(b.lx), Math.round(up + b.ly)]); });
}
const mpp = () => 78271.5 * Math.cos(city.home.center[1] * Math.PI / 180) / 2 ** map.getZoom();

/* ---------- riding along: three cameras tied to one bus ---------- */
let look = 0, cam = null, camBus = null, reach = 1;            // reach: 1 is the normal distance, less is closer
function nearer(f) {
  if (!ride) { held = true; return f < 1 ? map?.zoomIn() : map?.zoomOut(); }
  reach = Math.max(ride === 'inside' ? .35 : .55, Math.min(ride === 'inside' ? 1.5 : 4, reach * f)); lens();
}
function lens() { map?.setVerticalFieldOfView(ride === 'inside' ? 48 * reach : 48); }
const HANDLERS = ['dragPan', 'dragRotate', 'scrollZoom', 'touchZoomRotate', 'touchPitch', 'doubleClickZoom', 'keyboard'];
function aim(b, dt = 0) {
  if (camBus !== b.b || cam == null) { cam = b.h; camBus = b.b; } cam += turn(cam, b.h) * (still ? 1 : 1 - Math.exp(-dt * (ride === 'inside' ? 4 : 1.5)));   // the camera swings round a little after the bus
  const move = (p, deg, m) => { const a = deg * Math.PI / 180; return [p[0] + Math.sin(a) * m / KX, p[1] + Math.cos(a) * m / KY]; }, at = [b.x, b.y]; let eye, way, up, far;
  if (ride === 'inside') { shot = null; way = cam + look; eye = move(move(at, b.h, 1.35), b.h + 90, .12); up = 2.05; far = 30; }
  else { const front = ride === 'front', away = front ? (phone() ? 21 : 15) : 24, mid = front ? 1.5 : 2.4; const to = { off: front ? 197 : 0, away: away * reach, rise: (front ? 1.4 : 6.6) * reach ** .9, mid }, f = still ? 1 : 1 - Math.exp(-dt * 2.6);
    shot ||= { ...to, away: fresh ? 150 : 14, rise: fresh ? 95 : 3 }; fresh = false; shot.off += turn(shot.off, to.off) * f; for (const k of ['away', 'rise', 'mid']) shot[k] += (to[k] - shot[k]) * f;     // glides between views instead of cutting
    way = cam + look + shot.off; up = shot.mid + shot.rise; eye = move(at, way + 180, shot.away); far = shot.away * up / shot.rise; }
  map.jumpTo(map.calculateCameraOptionsFromTo(new maplibregl.LngLat(...eye), up, new maplibregl.LngLat(...move(eye, way, far)), 0));
}
// On a ride the map swaps its night colours for real ones: asphalt, dry grass and the sky as it is at this hour.
const DUSK = { 'sky-color': '#4b3f86', 'horizon-color': '#ff9a78', 'fog-color': '#6a4a80', 'sky-horizon-blend': .7, 'horizon-fog-blend': .6, 'fog-ground-blend': .75, 'atmosphere-blend': 0 }, kept = new Map();
const REAL = [['land', 'background-color', '#98947f', '#14161a'], ['streets', 'line-color', '#55585b', '#2a2c31'], ['mains', 'line-color', '#4c4f52', '#26282d'], ['r1', 'line-color', '#55585b', '#2a2c31'], ['r2', 'line-color', '#4c4f52', '#26282d'], ['rail', 'line-color', '#5f5a54', '#24262a'], ['green', 'fill-color', '#8a8d6c', '#14191a'], ['park', 'fill-color', '#83896a', '#141b1a'], ['water', 'fill-color', '#7d97a8', '#182230'], ['buildings', 'fill-extrusion-color', '#b9ada0', '#34343c'], ['route-on', 'line-opacity', .65, .65]];
let dressed = '';
function world() {
  if (!map) return; const lit = model.scene?.lit, want = ride && lit ? `${satellite}${base}${sel?.bus}${buses.get(sel?.bus)?.r}${Math.round(lit.deg)}` : ''; if (want === dressed) return; dressed = want;
  const set = (l, p, v) => map.getLayer(l) && map.setPaintProperty(l, p, v);
  if (!want) { for (const [k, v] of kept) set(...k.split('|'), v ?? undefined); kept.clear(); map.setSky(DUSK); showBase(); for (const id of ['lane', 'asphalt']) if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', 'none'); return; }
  const blend = (d, n) => typeof d === 'number' ? d : '#' + [1, 3, 5].map(i => Math.round(parseInt(n.slice(i, i + 2), 16) + (parseInt(d.slice(i, i + 2), 16) - parseInt(n.slice(i, i + 2), 16)) * lit.day).toString(16).padStart(2, '0')).join(''), css = c => `rgb(${c.map(v => Math.round(255 * Math.min(1, v) ** (1 / 2.2))).join(',')})`;
  for (const [l, p, d, n] of REAL) if (map.getLayer(l)) { const k = l + '|' + p; if (!kept.has(k)) kept.set(k, map.getPaintProperty(l, p)); set(l, p, blend(d, n)); }
  map.setSky({ 'sky-color': css(lit.zenith), 'horizon-color': css(lit.horizon), 'fog-color': css(lit.horizon.map(v => v * .85)), 'sky-horizon-blend': .9, 'horizon-fog-blend': .4, 'fog-ground-blend': .92, 'atmosphere-blend': 0 });
  if (!map.getLayer('lane')) map.addLayer({ id: 'lane', type: 'line', source: 'mains', paint: { 'line-color': '#d9b850', 'line-opacity': .75, 'line-width': ['interpolate', ['exponential', 2], ['zoom'], 14, .05, 22, 12], 'line-dasharray': [22, 40] } }, 'routes');
  // The bus's own road, in case the street map and the route line are a few metres apart.
  if (!map.getLayer('asphalt')) map.addLayer({ id: 'asphalt', type: 'line', source: 'routes', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-width': w(16, 8, 18, 48, 20, 252, 22, 1008) } }, 'lane');
  map.setPaintProperty('asphalt', 'line-color', blend('#4c4f52', '#26282d')); map.setFilter('asphalt', map.getFilter('route-on'));
  for (const id of ['lane', 'asphalt']) map.setLayoutProperty(id, 'visibility', satellite ? 'none' : 'visible');
}
let shot = null, fresh = false;                       // where the outside camera is on its way to its place
function setRide(view) {
  if (!ride && view) { shot = null; fresh = true; } if (view && view !== ride && !still && (view === 'inside' || ride === 'inside')) { const f = $('fade'); f.classList.remove('go'); void f.offsetWidth; f.classList.add('go'); }
  if (view) pin?.remove(), pin = null;
  const was = ride; ride = view || false; look = 0; reach = 1; lens(); if (!was) cam = null; follow = !!sel?.bus; document.body.classList.toggle('riding', !!ride); $('hud').hidden = !ride;
  document.querySelectorAll('#hud [data-ride]').forEach(b => b.setAttribute('aria-pressed', b.dataset.ride === ride));
  if (map && !was !== !ride) {
    HANDLERS.forEach(h => map[h][ride ? 'disable' : 'enable']()); map.stop();
    if (ride) { map.setMaxZoom(24); map.setMaxPitch(89); }
    else { const b = buses.get(sel?.bus); map.jumpTo({ zoom: 15.5, pitch: isFlat() ? 0 : 68, ...(b ? { center: [b.x, b.y] } : {}) }); map.setMaxPitch(78); map.setMaxZoom(20); model.cabin = null; model.stops = []; }
    map.setLayoutProperty('stops', 'visibility', ride ? 'none' : 'visible'); map.setLayoutProperty('stop-names', 'icon-anchor', ride ? 'bottom' : 'top'); map.setLayoutProperty('stop-names', 'icon-size', ride ? .55 : 1); map.setLayoutProperty('stop-names', 'icon-offset', ride ? [0, -96] : [0, 8]); if (around) light(); showTowers(); map.setPadding(pad());
  }
  if (map) nextSign(); world(); if (ride) hud(); else if (was && phone() && sel?.bus) { slim(true); held = false; track(true); }
}
function lights(b) { const l = $('hud-lights'); l.className = `${b.signal || ''}${b.brake ? ' brake' : ''}`; l.setAttribute('aria-label', [b.signal === 'both' ? 'Signals flashing' : b.signal ? `Signalling ${b.signal}` : '', b.brake ? 'Braking' : ''].filter(Boolean).join(', ')); }
function hud() {
  const b = buses.get(sel?.bus); if (!ride || !b) return; const T = target(), { min } = clock(), r = routeOf(b.r);
  $('hud-now').innerHTML = `${chip(b.r)}<span><strong>${esc(r === OFF ? 'Not in service' : b.line)}</strong><small>${T ? `${T.far < 30 ? 'Now at' : T.t - min < 1 ? 'Under 1 min to' : Math.floor(T.t - min) + ' min to'} ${esc(S[T.stop][0].replace(/\s*\([NSEW]B\)$/, ''))}` : `Bus ${b.b}`}</small></span><b>${b.speed < 3 ? 'Stopped' : Math.round(b.speed) + ' km/h'}</b>`; lights(b);
}

/* ---------- the bus you are waiting for: its way to your stop, on the map and in a slim card ---------- */
function target() {                                  // the bus and stop to follow: the chosen pair, else the soonest one
  if (sel?.stop) return leg(buses.get(pair?.stop === sel.stop ? pair.bus : 0), sel.stop) || leg(buses.get(coming(sel.stop)[0]?.bus), sel.stop);
  const b = buses.get(sel?.bus); return b ? leg(b, pair?.bus === b.b ? pair.stop : 0) || leg(b, ahead(b, 1)[0]?.stop) : null;
}
const metres = m => m < 950 ? `${Math.max(10, Math.round(m / 10) * 10)} m` : `${(m / 1000).toFixed(1)} km`;
function track(fly) {
  const T = target(), { min } = clock(), place = id => esc(S[id][0].replace(/\s*\([NSEW]B\)$/, ''));
  if (map) {
    if (T && !ride) { if (!pin) { const e = document.createElement('div'); e.className = 'due'; pin = new maplibregl.Marker({ element: e, anchor: 'bottom', offset: [0, -14] }); } const e = pin.getElement(), h = `<span>${T.t - min < 1 ? '<b>Now</b>' : wait(T.t, min)}</span>`; if (e.innerHTML !== h) e.innerHTML = h; pin.setLngLat(kerb(T.stop)).addTo(map); }
    else { pin?.remove(); pin = null; }
  }
  if (sel?.stop || sel?.bus) {
    const id = sel.stop, b = T?.b || buses.get(sel.bus), first = !T && id ? scheduled(id)[0] : null, r = b ? routeOf(b.r) : first ? R[first.r] : null, [st, c] = b ? status(b) : ['', ''], n = T ? Math.min(6, T.stops) : 0;
    const others = id ? coming(id).filter(a => a.bus !== T?.b.b).slice(0, 5) : [];
    const now = `<div class="c-top"><button data-card="back" aria-label="Back"><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg></button><span><strong>${id ? place(id) : 'Bus ' + sel.bus}</strong><small>${id ? 'Stop ' + id : b && b.speed >= 3 ? b.speed + ' km/h' : 'Stopped right now'}</small></span>${id ? `<button class="keep" data-card="save" aria-pressed="${saved.includes(id)}">${saved.includes(id) ? 'Saved' : 'Save'}</button>` : ''}</div>` +
      (r ? `<div class="c-now">${chip(r.id ?? b.r)}<span><strong>${esc(b ? (b.r === '0' ? 'Not in service' : b.line) : first.line)}</strong><small>${T ? (id ? (T.far < 40 ? 'At the stop' : `${metres(T.far)} away, ${T.stops ? `${T.stops} stop${T.stops > 1 ? 's' : ''} before yours` : 'yours is next'}`) : (a => a?.at ? `Now at ${place(a.stop)}` : a ? `Arriving at ${place(a.stop)}` : `${pair?.bus === b.b ? 'To' : 'Next'}: ${place(T.stop)}`)(nearStop(b))) : first ? 'From the timetable' : 'No stops ahead'}</small></span><span class="eta">${T ? wait(T.t, min) + `<small>${hhmm(T.t)}</small>` : first ? wait(first.t, min) + `<small>${hhmm(first.t)}</small>` : ''}</span></div>` : '<p class="note">No more buses listed here today.</p>') +
      (T ? `<div class="c-way" style="${css(r)}" role="img" aria-label="${T.stops} stops before this one"><i class="c-bus"></i>${'<i></i>'.repeat(n)}<i class="c-end"></i></div>` : '') +
      `<div class="c-more">${T ? `<small class="${c}">${st}</small>` : ''}${others.map(a => `<button data-track="${a.bus}" aria-label="Follow route ${esc(a.r)} instead">${chip(a.r)}${a.t - min < 1 ? 'Now' : Math.floor(a.t - min) + ' min'}</button>`).join('')}${b && !id && map ? '<button data-card="ride">Ride along</button>' : ''}<button data-card="all">${id ? 'All times' : 'All stops'}</button></div>`;
    if (now !== track.was) {                         // redraw only on a change, keeping the scroll and the focused button
      const C = $('card'), x = C.querySelector('.c-more')?.scrollLeft || 0, f = C.contains(document.activeElement) && Object.entries(document.activeElement.dataset)[0]; C.innerHTML = track.was = now; C.querySelector('.c-more').scrollLeft = x; if (f) C.querySelector(`[data-${f[0]}="${f[1]}"]`)?.focus();
    }
  }
  if (fly && T && map && !ride) {
    framed = performance.now(); const a = [T.b.x, T.b.y], z = [S[T.stop][2], S[T.stop][1]], box = new maplibregl.LngLatBounds(a, a).extend(z); for (const [i, p] of T.d.path.entries()) if (T.d.cum[i] > T.from && T.d.cum[i] < T.to) box.extend(p);
    const flat = isFlat(), low = slimmed() ? $('dock').offsetHeight || 210 : innerHeight * .4, room = { top: 120, bottom: low + 40, left: 50, right: 50 }; map.setPadding({ top: 0, bottom: 0, left: 0, right: 0 });
    const cam = map.cameraForBounds(box, { padding: room, bearing: 0, maxZoom: 16 }); if (cam) map.easeTo({ center: cam.center, zoom: cam.zoom - (flat ? 0 : .15), bearing: 0, pitch: flat ? 0 : 30, padding: { top: 0, bottom: 0, left: 0, right: 0 }, duration: still ? 0 : 1000 });
  }
}
$('card').addEventListener('click', e => {
  const t = e.target.closest('[data-card],[data-track]'); if (!t) return; const k = t.dataset.card;
  if (t.dataset.track) { pair = { bus: +t.dataset.track, stop: sel.stop }; held = false; track(true); }
  else if (k === 'back') back(); else if (k === 'save') { save(sel.stop); say(saved.includes(sel.stop) ? 'Stop saved' : 'Stop removed'); track(); } else if (k === 'ride') setRide('behind'); else { slim(false); sheet(72); }
});
setInterval(() => { hud(); world(); if (around && !document.hidden && mode) survey(); if (document.hidden || ride) return; track(phone() && slimmed() && !held && performance.now() - framed > 6000); }, 1000);
if (map) {                                           // drag to look around during a ride, double-tap to look ahead again
  const el = map.getCanvasContainer(), touch = new Map(); let x = null, gap = 0; const span = () => { const [a, b] = [...touch.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]); };
  el.addEventListener('wheel', e => { if (ride) { e.preventDefault(); nearer(Math.exp(Math.max(-60, Math.min(60, e.deltaY)) / 320)); } else held = true; }, { passive: false });
  el.addEventListener('touchstart', e => { if (e.touches.length > 1) held = true; }, { passive: true });
  el.addEventListener('pointerdown', e => { if (ride) { touch.set(e.pointerId, [e.clientX, e.clientY]); if (touch.size === 2) gap = span(); x = e.clientX; el.setPointerCapture?.(e.pointerId); } });
  el.addEventListener('pointermove', e => { if (ride && touch.has(e.pointerId)) touch.set(e.pointerId, [e.clientX, e.clientY]); if (ride && touch.size === 2) { const n = span(); if (gap && n) nearer(gap / n); gap = n; return; } if (ride && x != null) { look = turn(0, look + (ride === 'inside' ? -1 : 1) * (e.clientX - x) * .28); x = e.clientX; } });
  for (const k of ['pointerup', 'pointercancel']) el.addEventListener(k, e => { touch.delete(e.pointerId); x = null; }); el.addEventListener('dblclick', () => { look = 0; reach = 1; lens(); });
}
function draw() {
  const z = map.getZoom(), px = 78271.5 * Math.cos(city.home.center[1] * Math.PI / 180) / 2 ** z, near = z > 13; if (near !== wasNear) { wasNear = near; $('map').classList.toggle('near', near);  }
  const trails = [];
  for (const b of buses.values()) {
    const c = routeOf(b.r).c;
    if (!b.dim) { const T = b.trail, n = Math.max(1, Math.ceil(T.length / 5)); for (let i = 0; i < T.length - 1; i += n) trails.push({ type: 'Feature', properties: { c, o: .08 + .7 * i / T.length }, geometry: { type: 'LineString', coordinates: [...T.slice(i, i + n + 1), ...(i + n >= T.length - 1 ? [[b.x, b.y]] : [])] } }); }
  }
  const T = ride ? null : target(); map.getSource('leg').setData(fc(T && T.far > 5 ? [{ type: 'Feature', properties: { c: R[T.b.r].c }, geometry: { type: 'LineString', coordinates: [[T.b.x, T.b.y], ...T.d.path.filter((_, i) => T.d.cum[i] > T.from + 8 && T.d.cum[i] < T.to), along(T.d, T.to).p] } }] : []));
  map.getSource('trails').setData(fc(ride ? [] : trails)); if (!near) model.buses = [];
}

/* ---------- predictions ---------- */
// The timetable plus the bus's own offset gives its time at each stop ahead.
function ahead(b, count) {
  if (!b.track) return []; const { min, service } = clock();
  return Core.ahead({ d: R[b.r].dirs[b.track.k], m: b.track.m, day: times[b.r]?.[b.track.k]?.[service] || {}, now: min, offset: b.offset, speed: b.speed, count });
}
function scheduled(stop) {
  const { min, service } = clock(), out = [];
  for (const r of S[stop][3]) for (const k in times[r] || {}) for (const t of times[r][k][service]?.[stop] || []) if (t >= min - .5) out.push({ r, line: R[r].heads[k] || R[r].name, t });
  return out.sort((a, b) => a.t - b.t);
}
const heard = {};                                     // recent answers, so moving around the app does not repeat requests
async function arrivals(stop) {
  const own = () => Core.merge(coming(stop), scheduled(stop)); if (mode !== 'live') return own(); const h = heard[stop];
  if (h && Date.now() - h.at < 9000) return h.list;
  try {
    const list = Core.merge(Core.readTimes((await getJSON(`/api/arrivals?city=${city.id}&stop=${stop}`)).arrivals, clock().min), scheduled(stop)); heard[stop] = { at: Date.now(), list }; return list;
  } catch { return own(); }
}
// Buses still on their way to a stop, by our own estimate: soonest first.
function coming(stop) {
  return [...buses.values()].filter(b => b.track && S[stop][3].includes(b.r)).flatMap(b => { const l = leg(b, stop); return l ? [{ r: b.r, line: b.line, bus: b.b, t: l.t }] : []; }).sort((a, b) => a.t - b.t);
}
// One bus on its way to one stop: when, how many stops and how far.
function leg(b, stop) {
  if (!b?.track || !R[b.r]) return null; const d = R[b.r].dirs[b.track.k], m = b.at ?? b.track.m, i = d.stops.findIndex((x, n) => x === stop && d.at[n] > m - 10); if (i < 0) return null;
  const far = Math.max(0, d.at[i] - m), { min } = clock(), told = heard[stop]?.list.find(a => a.bus === b.b && a.t > min - 1)?.t, own = ahead(b, 99).find(n => n.stop === stop)?.eta;
  return { b, stop, d, from: m, to: d.at[i], far, stops: d.at.filter(x => x > m + 15 && x < d.at[i] - 1).length, t: far < 40 ? min : told ?? own ?? min + far / 330 };
}
// What a rider needs to know about today's timetable, if anything.
function notice() {
  const { state, iso } = clock(), said = city.corrections?.[iso]?.note; if (said && mode !== 'replay') return `<p class="notice">${esc(said)}</p>`;
  const end = new Date(net.to + 'T12:00Z').toLocaleDateString('en-CA', { month: 'long', day: 'numeric', timeZone: 'UTC' });
  const t = { none: `The city’s schedule file lists no trips for today, but buses may run on a holiday schedule. Live times still show; check with ${city.agency} for the rest.`, unknown: `${city.agency} runs a special schedule today that is not in this app. Only live times are shown.`, old: `The timetable here ended on ${end}. Times without a bus number may be wrong.` }[state];
  return t && mode !== 'replay' ? `<p class="notice">${esc(t)}</p>` : '';
}

/* ---------- saved stops ---------- */
let saved = []; try { saved = JSON.parse(localStorage.getItem('saved-stops' + (city.id === 'regina' ? '' : '-' + city.id)) || '[]').filter(s => S[s]); } catch {}
const save = id => { saved = saved.includes(id) ? saved.filter(s => s !== id) : [id, ...saved]; try { localStorage.setItem('saved-stops' + (city.id === 'regina' ? '' : '-' + city.id), JSON.stringify(saved)); } catch {} };

/* ---------- panel ---------- */
const chip = id => `<span class="chip" style="${css(routeOf(id))}">${esc(id === '0' ? '–' : id)}</span>`;
const stopRow = (id, extra = '') => `<button class="row" data-stop="${id}"><span class="pole"></span><span><strong>${esc(S[id][0])}</strong><small>Stop ${id}, route${S[id][3].length > 1 ? 's' : ''} ${S[id][3].join(', ')}</small></span><span class="eta"><small>${extra}</small></span></button>`;
const busRow = b => { const [t, c] = status(b); return `<button class="row" data-bus="${b.b}">${chip(b.r)}<span><strong>${esc(b.r === '0' ? 'Not in service' : b.line)}</strong><small>Bus ${b.b}</small></span><span class="eta"><small class="${c}">${t}</small></span></button>`; };
const VIEWS = { home: `${city.name} live buses`, routes: 'Routes', stops: 'Stops', buses: 'Buses', menu: 'Menu', around: 'Nearby', cities: 'Choose a city', help: 'How to use the map', about: 'About', privacy: 'Privacy' };
const TABOF = { around: 'stops', cities: 'menu', help: 'menu', about: 'menu', privacy: 'menu' };
let tab = 'home', nearby = null;
const link = (view, title, sub = '') => `<button class="item" data-view="${view}"><span><strong>${title}</strong>${sub ? `<small>${sub}</small>` : ''}</span><i></i></button>`;
const action = (id, title, sub = '') => `<button class="item" data-act="${id}"><span><strong>${title}</strong>${sub ? `<small>${sub}</small>` : ''}</span></button>`;
const toggle = (id, title, sub, on) => `<button class="item" role="switch" aria-checked="${on}" data-act="${id}"><span><strong>${title}</strong><small>${sub}</small></span><u></u></button>`;
const isFlat = () => $('tilt').textContent === 'Tilt';
const views = {
  around() {
    if (!around) { around = true; layerButtons(); survey(true); } const has = new Set([...close.stops, ...close.stores].map(s => s.type)), list = shown();
    return `<p class="note">Within ${REACH} m of ${esc(spot?.name || 'here')}</p><div class="kinds">${[['all', 'All'], ...Object.entries(KINDS).map(([k, v]) => [k, v[0]])].filter(([k]) => k === 'all' || has.has(k)).map(([k, t]) => `<button data-kind="${k}" aria-pressed="${kind === k}">${k === 'all' ? '' : `<i style="background:${KINDS[k][1]}"></i>`}${t}</button>`).join('')}</div>` +
      (close.state === 'wait' ? '<p class="note">Looking for stores…</p>' : close.state === 'fail' ? `<p class="note">${PREVIEW ? `Stores can’t load in this preview. <a href="${SITE}#around" target="_blank" rel="noopener">Open the live site</a> to see them.` : 'Stores did not load. Check your connection and try again.'}</p>` : close.state === 'none' ? '<p class="note">No stores are mapped this close, only bus stops.</p>' : '') +
      list.slice(0, 60).map((s, i) => `<button class="row" data-near="${i}"><span class="badge" style="background:${KINDS[s.type][1]}"><svg viewBox="0 0 24 24"><path d="${KINDS[s.type][2]}"/></svg></span><span><strong>${esc(s.type === 'stop' ? S[s.id][0] : s.name)}</strong><small>${s.type === 'stop' ? `Route${S[s.id][3].length > 1 ? 's' : ''} ${S[s.id][3].join(', ')}` : esc(s.what[0].toUpperCase() + s.what.slice(1))}</small></span><span class="eta"><small>${metres(s.m)}</small></span></button>`).join('') +
      '<div class="acts"><button class="act" data-act="hereabouts">Search around the map centre</button></div><p class="note">Stores come from OpenStreetMap and may be missing or out of date. Distances are in a straight line.</p>';
  },
  home() {
    const { all, n } = pulse(), out = new Set(all.map(b => b.r)), late = all.filter(b => status(b)[1] === 'late').sort((a, b) => b.offset - a.offset), { min } = clock();
    return notice() + `<div class="keys">${Object.values(R).map(r => `<button class="key${out.has(r.id) || !all.length ? '' : ' none'}" style="${css(r)}" data-route="${esc(r.id)}" aria-label="Route ${esc(r.id)}, ${esc(r.name)}" title="${esc(r.name)}">${esc(r.id)}</button>`).join('')}</div>` +
      (saved.length ? `<h2>Your stops</h2>${saved.slice(0, 5).map(x => { const next = (heard[x]?.list || scheduled(x)).filter(a => a.t > min - 1).slice(0, 2); return `<button class="row" data-stop="${esc(x)}">${next[0] ? chip(next[0].r) : '<span class="pole"></span>'}<span><strong>${esc(S[x][0])}</strong><small>${next[0] ? 'to ' + esc(next[0].line) + (next[1] ? `, then route ${esc(next[1].r)} at ${hhmm(next[1].t).slice(0, -3)}` : '') : ['unknown', 'none'].includes(clock().state) ? 'No live times right now' : 'No more buses listed today'}</small></span><span class="eta">${next[0] ? wait(next[0].t, min) : ''}</span></button>`; }).join('')}` : '') +
      (all.length ? `<h2>${all.length} buses in service</h2><div class="split"><i style="--n:${n.ok};background:#2fb58f"></i><i style="--n:${n.early};background:#7f9cf0"></i><i style="--n:${n.late};background:#ff8d6e"></i></div><p class="tally"><span><b>${n.ok}</b> on time</span><span><b>${n.early}</b> early or waiting</span><span><b>${n.late}</b> late</span></p>` + (late.length ? `<h2>Running late</h2>${late.slice(0, 6).map(busRow).join('')}` : '') : mode === 'live' && failed < 3 ? '<p class="note">No buses are out right now. Pick a route or search for a stop to see its times.</p>' : '') +
      (map && towers ? '<p class="note">Each tower on the map is a stop. The taller it is, the more buses call there today.</p>' : '');
  },
  routes() {
    const { all } = pulse();
    return Object.values(R).map(r => { const n = all.filter(b => b.r === r.id).length; return `<button class="row" data-route="${esc(r.id)}">${chip(r.id)}<span><strong>${esc(r.name)}</strong><small>${n ? `${n} bus${n > 1 ? 'es' : ''} out now` : 'No buses out now'}</small></span><span></span></button>`; }).join('');
  },
  buses() {
    const { all } = pulse(); all.sort((a, b) => a.r.localeCompare(b.r, 'en', { numeric: true }) || (a.line < b.line ? -1 : 1));
    return all.length ? `<p class="note">${all.length} in service now</p>` + all.map(busRow).join('') : '<p class="note">No buses are reporting right now.</p>';
  },
  stops() {
    const busy = Object.keys(calls).sort((a, b) => calls[b] - calls[a]).slice(0, 12);
    return ($('me').hidden ? '' : '<div class="acts"><button class="act" data-act="near">Find stops near me</button></div>') + link('around', 'Stops and stores nearby', 'Groceries, food, pharmacies, gas and more') +
      (nearby ? `<h2>Near you</h2>${nearby.map(([id, m]) => stopRow(id, m < 1000 ? m + ' m' : (m / 1000).toFixed(1) + ' km')).join('')}` : '') +
      `<h2>Saved stops</h2>${saved.length ? saved.map(x => stopRow(x)).join('') : '<p class="note">Open a stop and choose “Save” to keep it here and on the home screen.</p>'}` +
      `<h2>Busiest today</h2>${busy.map(x => stopRow(x, calls[x] + ' buses')).join('')}`;
  },
  menu() {
    return `<h2>City</h2>${link('cities', `${esc(city.name)}, ${esc(city.province)}`, 'Change city')}` +
      `<h2>Go to</h2>${$('me').hidden ? '' : action('near', 'Stops near me')}${link('stops', 'Saved stops', saved.length ? `${saved.length} saved` : 'None yet')}${link('buses', 'All buses in service')}` +
      (map ? `<h2>Map</h2>${toggle('tilt', '3D view', 'Turn off for a flat map', !isFlat())}${$('sat').hidden ? '' : toggle('sat', 'Satellite pictures', 'Aerial photos, taken months or years ago', satellite)}${$('traffic').hidden ? '' : toggle('traffic', 'Traffic', 'Red and orange streets are slow', traffic)}${toggle('towers', 'Stop towers', 'Height shows how busy each stop is', towers)}${action('fit', 'Show the whole city')}` : '') +
      `<h2>App</h2>${$('install').hidden ? '' : action('install', 'Install app', 'Opens from your home screen or taskbar')}${action('share', 'Share', 'Sends a link to what you are viewing')}${link('help', 'How to use the map')}<a class="item" href="https://github.com/rahul-bavaliya/regina-live-buses/issues/new" target="_blank" rel="noopener"><span><strong>Report a problem</strong><small>Opens GitHub, needs an account there</small></span></a>${link('privacy', 'Privacy')}${link('about', 'About')}`;
  },
  cities() {
    return cities.map(c => `<a class="item" href="?city=${encodeURIComponent(c.id)}"${c.id === city.id ? ' aria-current="true"' : ''}><span><strong>${esc(c.name)}, ${esc(c.province)}</strong><small>${esc(c.agency)}, live buses</small></span>${c.id === city.id ? '<b class="ok">Selected</b>' : '<i></i>'}</a>`).join('') + '<p class="note">More Canadian cities are planned.</p>';
  },
  help() {
    return '<h2>Reading the map</h2><p>Each numbered label is a bus on that route, and its point shows which way it is heading. A bus with a dash is not in service. Drag to move, pinch or scroll to zoom, and use two fingers or the right mouse button to turn the view.</p><h2>At a stop</h2><p>Tap a stop to see every route that calls there, the next times, and how many stops away each bus is. Choose “Save” to keep it on the home screen.</p><h2>On a bus</h2><p>Tap a bus for its next stops. “Ride inside” puts you in the bus, “Front” looks at it from the road ahead, and “Behind” follows it. Drag to look around.</p><h2>Satellite and traffic</h2><p>The Satellite button switches to aerial photos in any view, also while you ride. They are not live. The Traffic button colours streets by how fast buses moved there in the last 10 minutes: green is moving, orange is slow and red is very slow. Streets with no recent bus have no colour.</p><h2>Zoom and nearby</h2><p>Use + and −, pinch, or scroll to zoom. This works on a ride too. Stores appear on the map as you zoom in, and malls always show. “Nearby” turns them on and off, and lists what is around the stop, bus or place you are looking at.</p><h2>How times work</h2><p>Times at a stop are live predictions when available, then the timetable. A bus’s next-stop times are estimates. Get to the stop a few minutes early.</p>';
  },
  privacy() {
    return `<h2>What stays on your device</h2><p>Your location is used only in this app to find stops near you, and is never sent to us. Saved stops are kept in this browser. There are no accounts, ads or trackers.</p><h2>What is sent</h2><p>The app asks its own server for bus positions, and for times at the stop you open. Map drawings and store names come from OpenFreeMap, which can tell roughly which area you are viewing, and satellite pictures from Esri when you turn them on. Like any website, these services see your internet address when you connect.</p>`;
  },
  about() {
    return `<p>${esc(city.name)} live buses is an independent map. It is not run by ${esc(city.agency)} or the City of ${esc(city.name)}.</p><p>Bus positions and predictions come from <a href="${esc(city.feed.link)}" target="_blank" rel="noopener">${esc(city.feed.name)}</a>. The timetable here runs to ${new Date(net.to + 'T12:00Z').toLocaleDateString('en-CA', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' })}.</p><p>${esc(city.licence)}</p><p>Streets and buildings © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors, drawn with MapLibre and <a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a>.</p>`;
  }
};

function pulse() {
  const all = [...buses.values()].filter(b => b.r !== '0' && b.line !== 'Off Route'), n = { ok: 0, late: 0, early: 0 };
  all.forEach(b => n[status(b)[1] || 'ok']++); return { all, n };
}
function header() {
  const t = hhmm(clock().min), feed = esc(city.feed.name), old = lag > 20 ? `<b>Positions are ${lag} seconds old.</b>` : `<b>Live</b> at ${t}`;
  const h = mode === 'live' ? (failed > 2 ? navigator.onLine ? `<b>Bus positions are paused.</b> ${feed} is not answering; trying again.` : '<b>You are offline.</b> Timetables still work.' : old) : mode === 'replay' ? `<b>Replay</b> of ${esc(city.replay?.label || '')}, ${t}` : 'Finding buses…';
  if ($('state').innerHTML !== h) $('state').innerHTML = h;
  const title = sel?.stop ? `Stop ${sel.stop}` : sel?.bus ? `Bus ${sel.bus}` : sel?.route ? `Route ${sel.route}` : VIEWS[tab]; if ($('title').textContent !== title) { $('title').textContent = title; document.title = sel || tab !== 'home' ? `${title} | ${VIEWS.home}` : title; }
  const top = !sel && tab === 'home'; $('back').hidden = top; $('gohome').hidden = top;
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
  return `<section class="grp" style="${css(r)}"><button class="row" data-route="${id}">${chip(id)}<span><strong>${esc(lines.join(' / ') || r.name)}</strong><small>${next.length > 1 ? 'Then ' + next.slice(1, 4).map(a => hhmm(a.t).replace(/ .m/, '')).join(', ') : (clock().state === 'unknown' || (clock().state === 'none' && !city.corrections?.[clock().iso]?.none)) ? 'Later times not available' : next.length ? 'Last one today' : 'No more here today'}</small></span><span class="eta">${next[0] ? wait(next[0].t, min) + `<small>${hhmm(next[0].t)}</small>` : ''}</span></button>` +
    (out.length ? out.map(({ b, away, gone, eta }) => { const [t, c] = status(b); return `<button class="mini" data-bus="${b.b}"><span><b>Bus ${b.b}</b> ${away == null ? (gone ? 'has passed, going to ' : 'going to ') + esc(b.line) : away === 0 ? 'arrives here next' : `${away + 1} stops away`}</span><small class="${c}">${eta && away != null ? hhmm(eta) : t}</small></button>`; }).join('') : '<p class="mini">No bus out on this route right now</p>') + '</section>';
}
let token = 0;
async function render(keep) {
  document.body.dataset.view = sel ? 'one' : tab; const B = $('body'), y = B.scrollTop, q = $('q').value.trim().toLowerCase(), me = ++token; let html = '';
  $('clear').hidden = !q; header(); document.querySelectorAll('#nav button').forEach(b => b.setAttribute('aria-current', b.dataset.tab === (TABOF[tab] || tab) && !sel && !q ? 'page' : 'false'));
  if (q) html = search(q);
  else if (sel?.stop) {
    const id = sel.stop, s = S[id], list = await arrivals(id); if (me !== token) return; const { min } = clock();
    html = `<div class="top stop"><div><h2>${esc(s[0])}</h2><p>${s[3].length} route${s[3].length > 1 ? 's' : ''}</p></div><button class="keep" data-save="${id}" aria-pressed="${saved.includes(id)}">${saved.includes(id) ? 'Saved' : 'Save'}</button></div>` +
      notice() + groups(id, list).map(g => groupHTML(g, min)).join('') + action('stores', 'Stores near this stop', 'Groceries, food, pharmacies, gas and more');
  } else if (sel?.bus && buses.has(sel.bus)) {
    const b = buses.get(sel.bus), r = routeOf(b.r), [st, c] = status(b), { min } = clock(), next = ahead(b);
    html = `<div class="top" style="${css(r)}"><span class="num">${esc(b.r === '0' ? '–' : b.r)}</span><div><h2>${esc(b.r === '0' ? 'Not in service' : b.line)}</h2><p>Bus ${b.b}</p></div></div>
      <div class="facts"><div><b class="${c}">${st}</b>${c === 'early' && st === 'Waiting' ? 'holding for its departure time' : 'against the timetable'}</div><div><b>${b.speed < 3 ? 'Stopped' : b.speed + ' km/h'}</b>${b.speed < 3 ? 'right now' : 'current speed'}</div></div>
      <div class="acts">${map ? '<button class="act" data-ride="inside">Ride inside</button><button class="act alt" data-ride="front">Front</button><button class="act alt" data-ride="behind">Behind</button>' : ''}</div>` +
      (R[b.r] ? `<button class="item" data-route="${esc(b.r)}"><span><strong>See all of route ${esc(b.r)}</strong></span><i></i></button>` : '') +
      (next.length ? `<h2>Next stops</h2><ul class="line" style="${css(r)}">${next.map(n => `<li><button class="row" data-stop="${n.stop}"><span><strong>${esc(S[n.stop][0])}</strong><small>Stop ${n.stop}</small></span><span class="eta">${n.eta ? wait(n.eta, min) + `<small>${hhmm(n.eta)}</small>` : ''}</span></button></li>`).join('')}</ul>` : '');
  } else if (sel?.route) {
    const r = R[sel.route], list = [...buses.values()].filter(b => b.r === r.id).sort((a, b) => a.line < b.line ? -1 : 1);
    html = `<div class="top" style="${css(r)}"><span class="num">${r.id}</span><div><h2>${esc(r.name)}</h2><p>${list.length} bus${list.length === 1 ? '' : 'es'} out now</p></div></div>` + (list.length ? list.map(busRow).join('') : '<p class="note">No bus is reporting on this route right now.</p>') +
      Object.entries(r.dirs).map(([k, d]) => `<h2>Stops toward ${esc(r.heads[k] || r.name)}</h2><ul class="line" style="${css(r)}">${d.stops.map(s => `<li><button class="row" data-stop="${s}"><span><strong>${esc(S[s][0])}</strong></span><span class="eta"><small>${s}</small></span></button></li>`).join('')}</ul>`).join('');
  } else {
    if (sel) { sel = null; follow = false; if (ride) setRide(false); header(); }                                       // the bus went out of service
    html = views[tab]();
  }
  const f = document.activeElement?.closest?.('#body [data-near],#body [data-kind],#body [data-stop],#body [data-bus],#body [data-route],#body [data-save],#body [data-ride],#body [data-act]'), key = f && Object.entries(f.dataset)[0];
  B.innerHTML = html; B.scrollTop = keep ? y : 0;
  if (keep && key) B.querySelector(`[data-${key[0]}="${key[1]}"]`)?.focus({ preventScroll: true });
}
function search(q) {
  const words = q.replace(/[@&]/g, ' ').split(/\s+/).filter(Boolean), num = q.replace(/^(stop|bus|route)\s+/, '');
  const rs = Object.values(R).filter(r => r.id === num || (q.length > 2 && r.name.toLowerCase().includes(q)));
  const bs = [...buses.values()].filter(b => String(b.b) === num);
  const ss = Object.keys(S).filter(id => id === num.padStart(4, '0') && num.length > 1 || words.every(w => (S[id][0] + ' ' + id).toLowerCase().includes(w))).slice(0, 30);
  return (rs.map(r => `<button class="row" data-route="${r.id}">${chip(r.id)}<span><strong>${esc(r.name)}</strong><small>Route ${r.id}</small></span></button>`).join('') + bs.map(busRow).join('') + ss.map(s => stopRow(s)).join('')) || `<p class="note">Nothing matches “${esc(q)}”. Try a street name, or the number on the bus stop sign.</p>`;
}

/* ---------- choosing things ---------- */
const side = rs => ['match', ['get', 'r'], ...rs.flatMap((id, i) => [id, (i - (rs.length - 1) / 2) * Math.min(4, 14 / rs.length)]), 0];
// Every screen is a step in the browser's history, so the phone's own Back button works too.
const here = () => sel ? `${Object.keys(sel)[0]}-${Object.values(sel)[0]}` : tab;
let depth = 0;
function read(hash) { const m = hash.replace('#', '').match(/^(stop|bus|route)-([\w-]+)$/), v = hash.slice(1); return m ? { sel: { [m[1]]: m[1] === 'bus' ? +m[2] : m[2] } } : { tab: v in VIEWS ? v : 'home' }; }
function go(to, fly = true) {
  const a = sel, z = to.sel; pair = z?.bus && a?.stop && leg(buses.get(z.bus), a.stop) ? { bus: z.bus, stop: a.stop } : z?.stop && a?.bus && leg(buses.get(a.bus), z.stop) ? { bus: a.bus, stop: z.stop } : null;   // remembers which bus you are waiting for
  const was = here(); if (to.tab) tab = to.tab; open(to.sel || null, fly && !!to.sel); if (here() === was) return;
  try { history.pushState({ depth: ++depth }, '', '#' + here()); } catch {}
  if (!to.sel && fly && to.tab !== 'around' && /-\d/.test(was)) fit();
}
function back() { if (depth > 0) history.back(); else go({ tab: 'home' }); }
addEventListener('popstate', e => { const to = read(location.hash); depth = e.state?.depth ?? 0; if (to.tab) tab = to.tab; const was = sel; open(to.sel || null, !!to.sel); if (was && !to.sel && tab !== 'around') fit(); });
function open(next, fly = true) {
  if (next?.stop && !S[next.stop] || next?.route && !R[next.route]) next = null;
  sel = next; follow = !!next?.bus; $('q').value = ''; if (ride) setRide(false);
  const route = sel?.route || (sel?.bus && buses.get(sel.bus)?.r) || '';
  if (phone()) { sheet(sel ? 60 : tab === 'home' ? 40 : 66); slim(!!(sel?.stop || sel?.bus)); } held = false;
  if (map) {
    const rs = sel?.stop ? S[sel.stop][3] : [route]; 
    const serve = sel?.stop ? rs.flatMap(id => Object.keys(R[id].dirs).filter(k => R[id].dirs[k].stops.includes(sel.stop)).map(k => id + '-' + k)) : null; // the direction that calls at this stop is bright, the way back faint
    map.setFilter('route-on', serve ? ['in', ['get', 'k'], ['literal', serve]] : ['in', ['get', 'r'], ['literal', rs]]);
    map.setPaintProperty('routes', 'line-opacity', sel?.stop ? ['case', ['in', ['get', 'r'], ['literal', rs]], .3, .05] : sel ? .07 : .38);
    map.setFilter('stops', route ? ['in', `|${route}|`, ['get', 'rs']] : null); map.setLayerZoomRange('stops', route ? 11.5 : 13.2, 24);
    map.setFilter('stop-names', route ? ['in', `|${route}|`, ['get', 'rs']] : null);
    map.setFilter('towers', route ? ['in', `|${route}|`, ['get', 'rs']] : null); showTowers();
    map.getSource('pick').setData(fc(sel?.stop ? [{ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: kerb(sel.stop) } }] : []));
    // Routes sharing a street are drawn side by side while a stop is selected.
    const near = sel?.stop ? rs : []; map.setPaintProperty('route-on', 'line-offset', near.length > 1 ? ['interpolate', ['linear'], ['zoom'], 10, 0, 12, ['*', .5, side(near)], 14, side(near), 17, ['*', 2.5, side(near)]] : 0);
    map.setPaintProperty('route-on', 'line-width', near.length > 1 ? w(10, 1.5, 13, 3, 16, near.length > 5 ? 4 : 7) : w(10, 3, 13, 5, 16, 11, 18, 14, 22, 50));
    if (fly && !(phone() && target())) {
      const go = { duration: still ? 0 : 1100, padding: pad() }, flat = map.getPitch() < 5;
      if (sel?.stop) {                               // the stop, plus the nearest bus coming on each route
        const at = [S[sel.stop][2], S[sel.stop][1]]; let far = 500;
        for (const g of groups(sel.stop, [])) { const o = g.out[0]; if (o?.away != null) far = Math.max(far, Math.min(3200, dist(at, [o.b.x, o.b.y]))); }
        const view = Math.min(innerHeight, innerWidth) * (phone() ? .3 : .3);
        map.easeTo({ center: at, zoom: Math.max(11.8, Math.min(14.8, Math.log2(78271.5 * Math.cos(city.home.center[1] * Math.PI / 180) * view / far))), pitch: flat ? 0 : 50, ...go });
      }
      else if (sel?.bus && buses.has(sel.bus)) { const b = buses.get(sel.bus); map.easeTo({ center: [b.x, b.y], zoom: Math.max(map.getZoom(), 15), pitch: flat ? 0 : 68, ...go }); }
      else if (sel?.route) { const bb = new maplibregl.LngLatBounds(); Object.values(R[sel.route].dirs).forEach(d => d.path.forEach(p => bb.extend(p))); const cam = map.cameraForBounds(bb, { padding: 50 }); map.easeTo({ center: bb.getCenter(), zoom: Math.min(cam?.zoom ?? 12, 13.5), pitch: flat ? 0 : 45, ...go }); }
    }
  }
  if (map) map.setPaintProperty('route-on', 'line-opacity', sel?.stop || sel?.bus ? .45 : 1);
  card?.remove(); if (tab === 'around' && !sel) { around = true; layerButtons(); survey(true); if (fly !== null) zoomTo(spot.p, 15.2); if (phone()) sheet(46); } else if (around) survey();
  repaint(); track(fly && phone()); render(); if (sel?.stop || tab !== 'home') $('body').scrollTop = 0;
}
const showTowers = () => map?.setLayoutProperty('towers', 'visibility', towers && !ride && !sel?.bus && !sel?.stop ? 'visible' : 'none');
const setTowers = () => { towers = !towers; $('sky').setAttribute('aria-pressed', towers); showTowers(); render(true); };
$('sky').onclick = setTowers;
function sheet(v) { document.documentElement.style.setProperty('--sheet', v + 'dvh'); }

const say = t => { $('toast').textContent = t; $('toast').hidden = false; clearTimeout(say.t); say.t = setTimeout(() => $('toast').hidden = true, 3500); };
async function share() {
  const url = location.href, title = document.title;
  if (navigator.share) { try { await navigator.share({ title, url }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  try { await navigator.clipboard.writeText(url); say('Link copied'); } catch { say(url); }
}
const SITE = 'https://regina-live-buses.vercel.app/';
function layerButtons() {
  for (const [name, on] of [['sat', satellite], ['traffic', traffic], ['around', around]]) document.querySelectorAll(`[data-layer=${name}]`).forEach(b => { b.setAttribute('aria-pressed', on); b.hidden = $(name).hidden; });
}
const setSat = (on = !satellite) => {
  if (PREVIEW) { $('replay').innerHTML = `Satellite can’t load in this preview. <a href="${SITE}" target="_blank" rel="noopener">Open the live site</a> to use it.`; $('replay').hidden = false; return; }
  satellite = on; showBase(); world(); layerButtons(); try { localStorage.setItem('satellite', on ? '1' : ''); } catch {} if (tab === 'menu' && !sel) render(true);
};
const setTraffic = () => {
  if (PREVIEW) { $('replay').innerHTML = `Traffic needs live buses. <a href="${SITE}" target="_blank" rel="noopener">Open the live site</a> to see it.`; $('replay').hidden = false; return; }
  traffic = !traffic; keep('traffic', traffic ? '1' : '0'); if (traffic && !tomtom && !busy.size) say('Traffic fills in as buses move'); showTraffic(); layerButtons(); if (tab === 'menu' && !sel) render(true); };
document.addEventListener('click', e => { const l = e.target.closest('[data-layer]')?.dataset.layer; if (l) l === 'sat' ? setSat() : l === 'around' ? setAround() : setTraffic(); });
$('hud').addEventListener('click', e => { const v = e.target.closest('[data-ride]')?.dataset.ride; if (v) { setRide(v === 'leave' ? false : v); render(true); } });
addEventListener('keydown', e => { if (ride && (e.key === '+' || e.key === '=')) nearer(.8); if (ride && e.key === '-') nearer(1.25); if (e.key === 'Escape' && ride) { setRide(false); render(true); } });
const acts = { hereabouts: () => { const c = map?.getCenter(); if (c) { spot = { p: [c.lng, c.lat], name: 'the middle of the map' }; spotted = ''; survey(true); } }, stores: () => { const c = centre(); around = true; layerButtons(); spot = c; go({ tab: 'around' }); }, sat: () => setSat(), traffic: setTraffic, near: () => $('me').click(), tilt: () => { $('tilt').click(); render(true); }, towers: setTowers, fit: () => { if (phone()) sheet(40); fit(); }, install: () => $('install').click(), share };
$('body').addEventListener('click', e => {
  const t = e.target.closest('[data-stop],[data-bus],[data-route],[data-save],[data-ride],[data-view],[data-act],[data-near],[data-kind]'); if (!t) return; const d = t.dataset;
  if (d.kind) { kind = d.kind; light(); return render(true); } if (d.near) { const s = shown()[+d.near]; if (s.type !== 'stop' && map) { if (phone()) sheet(40); zoomTo(s.p, 16.5); } return pick(s); }
  if (d.view) go({ tab: d.view }); else if (d.act) acts[d.act](); else if (d.save) { save(d.save); say(saved.includes(d.save) ? 'Stop saved' : 'Stop removed'); render(true); }
  else if (d.ride) { setRide(d.ride); render(true); }
  else go({ sel: d.stop ? { stop: d.stop } : d.bus ? { bus: +d.bus } : { route: d.route } });
});
$('nav').addEventListener('click', e => { const t = e.target.closest('[data-tab]'); if (t) { $('q').value = ''; go({ tab: t.dataset.tab }); render(); } });
$('back').onclick = back; $('gohome').onclick = () => go({ tab: 'home' });
$('q').addEventListener('input', () => { if (phone()) sheet(82); render(); });
$('q').addEventListener('keydown', e => { if (e.key === 'Enter') $('body').querySelector('.row')?.click(); if (e.key === 'Escape') { $('q').value = ''; render(); } });
$('clear').onclick = () => { $('q').value = ''; $('q').focus(); render(); };
addEventListener('keydown', e => { if (e.key === '/' && document.activeElement !== $('q')) { e.preventDefault(); $('q').focus(); } });

const fit = (ms = 900) => map?.easeTo({ ...HOME, zoom: phone() ? city.home.phoneZoom : HOME.zoom, pitch: $('tilt').textContent === 'Tilt' ? 0 : HOME.pitch, bearing: $('tilt').textContent === 'Tilt' ? 0 : HOME.bearing, padding: pad(), duration: still ? 0 : ms });
$('fit').onclick = () => { if (phone() && target()) { held = false; return track(true); } follow = false; fit(); };
$('in').onclick = () => nearer(.75); $('out').onclick = () => nearer(1.34); $('hud-zoom').onclick = e => { const f = +e.target.closest('[data-zoom]')?.dataset.zoom; if (f) nearer(f); };
$('tilt').onclick = () => { const flat = $('tilt').textContent === 'Flat'; $('tilt').textContent = flat ? 'Tilt' : 'Flat'; map?.easeTo({ pitch: flat ? 0 : HOME.pitch, bearing: flat ? 0 : -14, duration: still ? 0 : 700 }); };
$('me').onclick = () => navigator.geolocation.getCurrentPosition(p => {
  const at = here0 = [p.coords.longitude, p.coords.latitude]; nearby = Object.keys(S).map(id => [id, Math.round(dist(at, [S[id][2], S[id][1]]))]).sort((a, b) => a[1] - b[1]).slice(0, 5);
  if (nearby[0][1] > 30000) { nearby = here0 = null; return say(`You are not near ${city.name}`); }
  go({ tab: 'stops' }, false); render(); if (!map) return; const e = document.createElement('div'); e.className = 'me'; window.meMark?.remove(); window.meMark = new maplibregl.Marker({ element: e }).setLngLat(at).addTo(map); map.easeTo({ center: at, zoom: 15 });
}, e => say(e.code === 1 ? 'Location is blocked. Allow it in your browser’s site settings.' : 'Your location could not be found. Try searching for a street.'), { timeout: 10000, maximumAge: 60000 });
if (map) {
  let told = 0; map.on('error', e => { if (!told++) console.info('Some map pictures did not load; the app will keep trying.', e.error?.message || ''); });   // one note, not one per tile
  map.on('click', e => { if (around) { const n = map.queryRenderedFeatures([[e.point.x - 10, e.point.y - 10], [e.point.x + 10, e.point.y + 10]], { layers: ['near-icon', 'near-name'].filter(id => map.getLayer(id)) })[0]; if (n) return pick(marked()[n.properties.i]); }
    const f = map.queryRenderedFeatures([[e.point.x - 9, e.point.y - 9], [e.point.x + 9, e.point.y + 9]], { layers: towers && map.getZoom() < 14 ? ['stops', 'towers'] : ['stops'] })[0]; if (f) go({ sel: { stop: f.properties.id } }); });
  map.on('mouseenter', 'stops', () => map.getCanvas().style.cursor = 'pointer'); map.on('mouseleave', 'stops', () => map.getCanvas().style.cursor = '');
  map.on('dragstart', () => { held = true; if (follow && !ride) { follow = false; render(true); } });
  addEventListener('resize', () => map.setPadding(pad()));
}
{ // drag the sheet on phones
  let y0 = null, h0; const g = $('grip'), low = () => Math.min(40, 262 / innerHeight * 100), pct = () => $('dock').offsetHeight / innerHeight * 100;
  g.onpointerdown = e => { if (slimmed()) { h0 = -1; y0 = e.clientY; g.setPointerCapture(e.pointerId); return; } y0 = e.clientY; h0 = pct(); g.setPointerCapture(e.pointerId); $('dock').style.transition = 'none'; };
  g.onpointermove = e => { if (y0 != null && h0 > 0) sheet(Math.max(low(), Math.min(88, h0 + (y0 - e.clientY) / innerHeight * 100))); };
  g.onpointerup = g.onpointercancel = e => { if (y0 == null) return; if (h0 < 0) { if (e.clientY - y0 < 12) { slim(false); sheet(72); } y0 = null; return; } const moved = Math.abs(e.clientY - y0) > 6, p = pct(); y0 = null; $('dock').style.transition = ''; if ((sel?.stop || sel?.bus) && (!moved || p < 45)) { slim(true); held = false; return track(true); } sheet(!moved ? (p > 60 ? low() : 85) : p < 38 ? low() : p < 66 ? 46 : 85); };
}

/* ---------- start: live feed if there is one, otherwise the recording ---------- */
let live = false, noFeed = false;
async function poll() {
  if (document.hidden && mode) return;
  try {
    const d = await getJSON('/api/buses?city=' + city.id); if (!Array.isArray(d.buses)) throw 0;
    const first = !live; live = true; mode = 'live'; failed = 0; lag = d.age || 0; take(d.buses); header(); if (first) { richBase(); if (!sel) render(); } return true;
  } catch (e) { noFeed = !live && / 404$/.test(e.message || ''); failed++; header(); return false; }
}
async function replay() {
  mode = 'replay'; skew = Date.parse(city.replay.at) - Date.now();
  const [h, ...rows] = (await (await fetch(`cities/${city.id}/snapshot.csv`)).text()).trim().split('\n').map(l => l.split(','));
  take(rows.map(v => { const o = Object.fromEntries(h.map((k, i) => [k, v[i]])); for (const k of ['b', 'dir', 'offset', 'speed', 'lng', 'lat']) o[k] = +o[k]; return o; }));
  buses.forEach(b => { if (b.speed < 5) b.hold = Math.min(240, Math.max(4, -b.offset)); });
  if (phone()) setTimeout(() => $('replay').hidden = true, 7000); $('replay').hidden = false; $('replay').textContent = 'Preview: real positions recorded at 2:13 pm, December 29. Movement after that is simulated.';
}
render();
if (map) { $('sat').hidden = $('traffic').hidden = false; document.body.classList.toggle('nomalls', !around); $('key').firstElementChild.textContent = 'Traffic, from bus speeds'; showTraffic(); let was = ''; try { was = localStorage.getItem('satellite'); } catch {} if (was && !PREVIEW) setSat(true); layerButtons(); }
if (PREVIEW || (!await poll() && noFeed)) await replay();
else {
  mode = 'live'; if (!live) failed = 3;        // no signal yet: the timetable still works while it retries
  let timer; const loop = () => { clearTimeout(timer); timer = setTimeout(async () => { await poll(); loop(); }, Math.min(30000, POLL * 2 ** Math.max(0, failed - 2))); };   // eases off while the feed is down
  loop(); addEventListener('visibilitychange', () => { if (!document.hidden) poll().then(loop); }); addEventListener('online', () => poll().then(loop));
  $('me').hidden = !navigator.geolocation; if (map && live) getJSON('/api/traffic?status').then(x => { tomtom = x.enabled; showTraffic(); }).catch(() => {});
}
buildTowers();
requestAnimationFrame(frame);
{ const to = read(location.hash); if (to.tab) tab = to.tab; try { history.replaceState({ depth: 0 }, ''); } catch {} if (phone()) fit(); if (to.sel) open(to.sel); else render(); }
const freshen = async () => { if (!sel && tab === 'home' && saved.length) { await Promise.all(saved.slice(0, 5).map(arrivals)); if (!sel && tab === 'home' && !$('q').value) render(true); } }; freshen();
if (map && !still && !sel && tab === 'home') { map.jumpTo({ center: HOME.center, zoom: (phone() ? city.home.phoneZoom : HOME.zoom) - 1, pitch: 25, bearing: HOME.bearing + 75, padding: pad() }); fit(2600); } else if (phone()) fit(); link(); if (!sel) render(); addEventListener('hashchange', link);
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
setInterval(() => { header(); if (!$('q').value && !document.hidden) { if (!TABOF[tab] && tab !== 'menu' || sel) render(true); freshen(); } }, 10000);
})();
