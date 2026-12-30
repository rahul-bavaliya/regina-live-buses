/* Builds cities/<id>/network.json and timetable.json from the city's official GTFS timetable.
     node scripts/build-city.mjs regina            downloads the file named in cities/index.json
     node scripts/build-city.mjs regina <folder>   uses an unzipped copy
   Nothing is written unless the result looks healthy next to what is there now. */
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { createHash } from 'node:crypto'; import zlib from 'node:zlib'; import { createRequire } from 'node:module'; import { pathToFileURL } from 'node:url';
const Core = createRequire(import.meta.url)('../core.js');

function table(dir, name, need = true) {
  const f = path.join(dir, name); if (!fs.existsSync(f)) { if (need) throw new Error(`${name} is missing from the timetable file`); return []; }
  const rows = []; let row = [], cell = '', q = false; const s = fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) { if (c !== '"') cell += c; else if (s[i + 1] === '"') { cell += '"'; i++; } else q = false; }
    else if (c === '"') q = true; else if (c === ',') { row.push(cell.trim()); cell = ''; }
    else if (c === '\n') { row.push(cell.trim()); if (row.length > 1 || row[0]) rows.push(row); row = []; cell = ''; }
    else if (c !== '\r') cell += c;
  }
  if (cell || row.length) { row.push(cell.trim()); rows.push(row); }
  const h = rows.shift(); return rows.map(r => Object.fromEntries(h.map((k, i) => [k, r[i] ?? ''])));
}
const day = s => `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`, shift = (iso, n) => new Date(Date.parse(iso + 'T12:00Z') + n * 864e5).toISOString().slice(0, 10);
const minutes = t => { const [h, m, s] = t.split(':').map(Number); return h * 60 + m + (s >= 30 ? 1 : 0); };
const top = counts => [...counts].sort((a, b) => b[1] - a[1])[0]?.[0];
const calm = s => s === s.toUpperCase() ? s.toLowerCase().replace(/(^|[\s\/(-])\p{L}/gu, c => c.toUpperCase()) : s;
function simplify(p, eps) {
  if (p.length < 3) return p; const [a, b] = [p[0], p.at(-1)], k = Math.cos(a[1] * Math.PI / 180), dx = (b[0] - a[0]) * k, dy = b[1] - a[1], L = Math.hypot(dx, dy); let far = 0, at = 0;
  for (let i = 1; i < p.length - 1; i++) { const x = (p[i][0] - a[0]) * k, y = p[i][1] - a[1], d = L ? Math.abs(x * dy - y * dx) / L : Math.hypot(x, y); if (d > far) { far = d; at = i; } }
  return far > eps ? [...simplify(p.slice(0, at + 1), eps).slice(0, -1), ...simplify(p.slice(at), eps)] : [a, b];
}

// Files in a zip archive, by bare name.
export function unzip(b) {
  let e = b.length - 22; while (e >= 0 && b.readUInt32LE(e) !== 0x06054b50) e--; if (e < 0) throw new Error('The timetable download is not a zip file');
  const out = []; let p = b.readUInt32LE(e + 16);
  for (let n = b.readUInt16LE(e + 10); n--;) {
    const how = b.readUInt16LE(p + 10), size = b.readUInt32LE(p + 20), nl = b.readUInt16LE(p + 28), at = b.readUInt32LE(p + 42), name = b.toString('utf8', p + 46, p + 46 + nl), from = at + 30 + b.readUInt16LE(at + 26) + b.readUInt16LE(at + 28), raw = b.subarray(from, from + size);
    if (!name.endsWith('/')) out.push([name.split('/').pop(), how === 8 ? zlib.inflateRawSync(raw) : raw]); p += 46 + nl + b.readUInt16LE(p + 30) + b.readUInt16LE(p + 32);
  }
  return out;
}

export function build(dir, city, today) {
  const say = s => calm(s).replace(/\p{L}+/gu, w => city.words?.[w] || w);   // the city's own short forms, spelled out
  const cal = table(dir, 'calendar.txt', false), extra = table(dir, 'calendar_dates.txt', false), week = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
  const trips = table(dir, 'trips.txt'), used = new Set(trips.map(t => t.service_id));
  const last = [...cal.map(c => c.end_date), ...extra.filter(e => e.exception_type === '1').map(e => e.date)].sort().at(-1); if (!last) throw new Error('The timetable has no dates');
  // Each date gets the exact set of services that run, so holidays and special days need no guessing.
  const days = {}, sets = new Map(), active = new Set();
  for (let d = shift(today, -1), n = 0; d <= day(last) && n < 200; d = shift(d, 1), n++) {
    const raw = d.replaceAll('-', ''), wd = week[new Date(d + 'T12:00Z').getUTCDay()], on = new Set(cal.filter(c => c[wd] === '1' && c.start_date <= raw && c.end_date >= raw).map(c => c.service_id));
    for (const e of extra) if (e.date === raw) e.exception_type === '1' ? on.add(e.service_id) : on.delete(e.service_id);
    const ids = [...on].filter(s => used.has(s)).sort(); if (!ids.length) { days[d] = 'none'; continue; }
    const key = ids.join('|'); if (!sets.has(key)) sets.set(key, { id: 's' + createHash('sha1').update(key).digest('hex').slice(0, 6), ids: new Set(ids) }); days[d] = sets.get(key).id; ids.forEach(s => active.add(s));
  }
  const routeInfo = new Map(table(dir, 'routes.txt').map(r => [r.route_id, r])), rid = r => r.route_short_name || r.route_id;
  const live = new Map(trips.filter(t => active.has(t.service_id) && routeInfo.has(t.route_id)).map(t => [t.trip_id, { r: rid(routeInfo.get(t.route_id)), k: t.direction_id === '1' ? '1' : '0', shape: t.shape_id, head: t.trip_headsign, sv: t.service_id, calls: [] }]));
  for (const s of table(dir, 'stop_times.txt')) live.get(s.trip_id)?.calls.push([+s.stop_sequence, s.stop_id, s.departure_time || s.arrival_time, s.pickup_type]);
  const shapes = new Map(); for (const p of table(dir, 'shapes.txt', false)) (shapes.get(p.shape_id) || shapes.set(p.shape_id, []).get(p.shape_id)).push([+p.shape_pt_sequence, +p.shape_pt_lon, +p.shape_pt_lat]);
  const place = new Map(table(dir, 'stops.txt').map(s => [s.stop_id, s])), ll = id => [+place.get(id).stop_lon, +place.get(id).stop_lat];

  const dirs = {}, tt = {}, serve = {};
  for (const t of live.values()) {
    t.calls = t.calls.filter(c => place.has(c[1])).sort((a, b) => a[0] - b[0]); if (t.calls.length < 2) continue;
    const D = (dirs[t.r] ??= {})[t.k] ??= { patterns: new Map(), heads: new Map() }, key = t.calls.map(c => c[1]).join('>'), P = D.patterns.get(key) || D.patterns.set(key, { n: 0, stops: t.calls.map(c => c[1]), shapes: new Map() }).get(key);
    P.n++; P.shapes.set(t.shape, (P.shapes.get(t.shape) || 0) + 1); if (t.head) D.heads.set(t.head, (D.heads.get(t.head) || 0) + 1);
    for (const c of t.calls) (serve[c[1]] ??= new Set()).add(t.r);
    for (const [, stop, time, pickup] of t.calls.slice(0, -1)) {          // nobody boards at the last stop
      if (!time || pickup === '1') continue;
      for (const s of sets.values()) if (s.ids.has(t.sv)) (((tt[t.r] ??= {})[t.k] ??= {})[s.id] ??= {})[stop] = [...(tt[t.r][t.k][s.id][stop] || []), minutes(time)];
    }
  }
  for (const r in tt) for (const k in tt[r]) for (const s in tt[r][k]) for (const p in tt[r][k][s]) tt[r][k][s][p] = [...new Set(tt[r][k][s][p])].sort((a, b) => a - b);
  const byId = new Map([...routeInfo.values()].map(r => [rid(r), r])), routes = {};
  for (const r of Object.keys(dirs).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))) {
    const info = byId.get(r), heads = [], out = {};
    for (const k of Object.keys(dirs[r]).sort()) {
      const D = dirs[r][k], main = [...D.patterns.values()].sort((a, b) => b.stops.length - a.stops.length || b.n - a.n)[0], sh = shapes.get(top(main.shapes));
      out[k] = { path: Core.encode(simplify(sh ? sh.sort((a, b) => a[0] - b[0]).map(p => [p[1], p[2]]) : main.stops.map(ll), .00004)), stops: main.stops }; if (D.heads.size) heads[k] = say(top(D.heads));
    }
    routes[r] = { name: say(info.route_long_name || info.route_desc || 'Route ' + r).replace(new RegExp(`^${r.replace(/\W/g, '\\$&')} - `), ''), colour: city.colours?.[r] || (/^[0-9a-f]{6}$/i.test(info.route_color) ? '#' + info.route_color : '#888888'), dirs: out };
    if (heads.length) routes[r].heads = Array.from(heads, h => h || '');
  }
  const stops = Object.fromEntries(Object.keys(serve).sort().map(id => [id, [place.get(id).stop_name.trim(), +(+place.get(id).stop_lat).toFixed(5), +(+place.get(id).stop_lon).toFixed(5), [...serve[id]].sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))]]));
  return { network: { from: Object.keys(days)[0], to: Object.keys(days).at(-1), days, stops, routes }, timetable: tt };
}

export function problems(next, prev, today) {
  const n = next.network, size = o => Object.keys(o).length, out = [];
  if (n.to < shift(today, 1)) out.push(`the timetable ended on ${n.to}`);
  if (!Object.entries(n.days).some(([d, s]) => d >= today && s !== 'none')) out.push('no service on any day ahead');
  if (size(n.stops) < 2 || !size(n.routes)) out.push('no stops or routes');
  if (prev) { if (size(n.stops) < size(prev.stops) * .7) out.push(`stops fell from ${size(prev.stops)} to ${size(n.stops)}`); if (size(n.routes) < size(prev.routes) * .7) out.push(`routes fell from ${size(prev.routes)} to ${size(n.routes)}`); }
  return out;
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const root = path.join(import.meta.dirname, '..'), [id, folder] = process.argv.slice(2), city = JSON.parse(fs.readFileSync(path.join(root, 'cities/index.json'))).find(c => c.id === id);
  if (!city) { console.error('Name a city from cities/index.json'); process.exit(1); }
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: city.timezone }).format(new Date()); let dir = folder;
  if (!dir) {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gtfs-')); const r = await fetch(city.gtfs, { signal: AbortSignal.timeout(120000) }); if (!r.ok) throw new Error(`${city.gtfs} answered ${r.status}`);
    for (const [name, data] of unzip(Buffer.from(await r.arrayBuffer()))) if (/^[\w-]+\.txt$/.test(name)) fs.writeFileSync(path.join(dir, name), data);
  }
  const at = path.join(root, 'cities', id), old = path.join(at, 'network.json'), prev = fs.existsSync(old) ? JSON.parse(fs.readFileSync(old)) : null, next = build(dir, city, today), bad = problems(next, prev, today);
  if (bad.length) { console.error('Not saved: ' + bad.join('; ')); process.exit(1); }
  fs.mkdirSync(at, { recursive: true }); fs.writeFileSync(old, JSON.stringify(next.network)); fs.writeFileSync(path.join(at, 'timetable.json'), JSON.stringify(next.timetable));
  console.log(`${city.name}: ${Object.keys(next.network.stops).length} stops, ${Object.keys(next.network.routes).length} routes, ${next.network.from} to ${next.network.to}`);
}
