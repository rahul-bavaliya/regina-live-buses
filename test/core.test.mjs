import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import { createRequire } from 'node:module';
const C = createRequire(import.meta.url)('../core.js'), json = f => JSON.parse(fs.readFileSync(new URL('../cities/' + f, import.meta.url)));
const line = pts => { const d = { path: pts }; d.cum = C.measure(pts); return d; };

test('paths survive storing and reading', () => { const p = [[-104.61, 50.45], [-104.6, 50.451]]; assert.deepEqual(C.decode(C.encode(p)), p); });
test('a bus is matched to the side of the street it is driving on', () => {
  const d = line([[-104.62, 50.45], [-104.60, 50.45], [-104.60, 50.4501], [-104.62, 50.4501]]), end = d.cum.at(-1);
  assert.ok(C.project(d, [-104.61, 50.45005], 90).m < end / 2); assert.ok(C.project(d, [-104.61, 50.45005], 270).m > end / 2);
});
test('a bus rounds a sharp corner gradually', () => {
  const d = line([[-104.62, 50.45], [-104.61, 50.45], [-104.61, 50.46]]), at = d.cum[1]; let h = C.glide(d, at - 40).h, most = 0; assert.ok(Math.abs(h - 90) < 1);
  for (let m = at - 39.5; m <= at + 40; m += .5) { const g = C.glide(d, m).h, step = Math.abs(C.turn(h, g)); most = Math.max(most, step); h = g; } assert.ok(Math.abs(C.turn(0, h)) < 1); assert.ok(most < 4, `turned ${most} degrees in half a metre`);
});
test('after midnight still counts as the evening before', () => {
  const c = C.clock(Date.parse('2026-12-30T06:30:00Z'), 'America/Regina', { '2026-12-29': 'a', '2026-12-30': 'b' }); assert.equal(c.service, 'a'); assert.equal(Math.round(c.min), 1470);
});
test('daylight time follows the city, not Regina', () => { const at = Date.parse('2027-07-01T16:00:00Z'); assert.equal(C.clock(at, 'America/Toronto', {}).min, 720); assert.equal(C.clock(at, 'America/Regina', {}).min, 600); });
test('special days', () => {
  const days = { '2026-12-28': 'wk', '2026-12-31': null, '2027-01-01': 'none' };
  assert.equal(C.serviceOn('2026-12-31', days).state, 'unknown'); assert.equal(C.serviceOn('2027-01-01', days).state, 'none'); assert.deepEqual(C.serviceOn('2027-01-04', days), { service: 'wk', state: 'old' });
});
test('12-hour feed times land in the right half of the day', () => {
  const at = (now, ...ts) => C.readTimes(ts.map(time => ({ time })), now).map(a => Math.round(a.t));
  assert.deepEqual(at(722, '12:02:55', '12:59:00', '01:05:00'), [723, 779, 785]); assert.deepEqual(at(1430, '11:55:00', '12:10:00'), [1435, 1450]); assert.deepEqual(at(500, '08:19:00'), [499]);
});
test('later trips come from the timetable without repeating the live one', () => {
  const m = C.merge([{ r: '4', t: 605, bus: 9 }], [{ r: '4', t: 600 }, { r: '4', t: 630 }, { r: '7', t: 610 }]); assert.deepEqual(m.map(a => a.r + a.t), ['4605', '7610', '4630']);
});
test('stops ahead come in order and carry the lateness', () => {
  const d = line([[-104.62, 50.45], [-104.58, 50.45]]); d.stops = ['a', 'b', 'c']; d.at = [500, 1200, 2000];
  const out = C.ahead({ d, m: 600, day: { a: [600], b: [600], c: [603] }, now: 602, offset: 240, speed: 30 }); assert.deepEqual(out, [{ stop: 'b', eta: 604 }, { stop: 'c', eta: 607 }]);
});
test('every city has complete, consistent data', () => {
  for (const c of json('index.json')) {
    const n = json(c.id + '/network.json'), t = json(c.id + '/timetable.json'); assert.ok(Object.keys(n.stops).length > 10);
    for (const [r, x] of Object.entries(n.routes)) for (const [k, d] of Object.entries(x.dirs)) { assert.ok(d.path.length >= 4 && d.path.length % 2 === 0, r); assert.ok(d.stops.every(s => n.stops[s]), r); for (const p in t[r]?.[k] || {}) assert.ok(Object.values(n.days).includes(p) || p === 'saturday', `${r} ${p}`); }
    for (const s of Object.values(n.stops)) assert.ok(s[1] > c.bounds[0][1] && s[1] < c.bounds[1][1] && s[2] > c.bounds[0][0] && s[2] < c.bounds[1][0], s[0]);
  }
});
test('reads shops out of a map tile', () => {
  const got = C.tilePoints(Buffer.from('Gi4KBXdhdGVyEhESAgAAGAMiCQkAABISAAASDxoFY2xhc3MiBgoEbGFrZSiAIHgCGm0KA3BvaRIREgYAAAEBAgIYASIFCYAggBASDRIEAAMBBBgBIgMJJ2QaBG5hbWUaBWNsYXNzGgRyYW5rIgoKCENhZsOpIMOJIgYKBGNhZmUiAyCsAiILCglOZXh0IGRvb3IiBgoEc2hvcCiAIHgC', 'base64'), 'poi', 14, 3431, 5525); assert.equal(got.length, 1);
  assert.equal(got[0].name, 'Café É'); assert.equal(got[0].rank, 300); assert.ok(Math.abs(got[0].lng - (3431.5 / 16384 * 360 - 180)) < 1e-9); assert.ok(got[0].lat > 50.4 && got[0].lat < 50.6);
});
const ahead = (items, i, s) => ({ x: items[i].x + Math.sin(items[i].h * Math.PI / 180) * s, y: items[i].y + Math.cos(items[i].h * Math.PI / 180) * s, h: items[i].h });
test('buses parked on one spot line up in order', () => {
  const items = [[1, 0], [2, 0], [3, 5], [4, -4], [5, 60]].map(([id, y]) => ({ id, x: id % 2, y, h: 0, k: 1, parked: true })), S = C.queue(items, (i, s) => ahead(items, i, s)), y = items.map((a, i) => a.y + S[i]);
  assert.equal(S[4], 0); assert.equal(S[2], 0); const sorted = [...y].sort((a, b) => b - a); for (let i = 1; i < 5; i++) assert.ok(sorted[i - 1] - sorted[i] > 13, sorted.join()); assert.ok(y[3] < y[0] && y[3] < y[1]);
});
test('buses on opposite sides of a street stay where they are', () => { const items = [{ id: 1, x: 0, y: 0, h: 0, k: 1, parked: true }, { id: 2, x: -5.2, y: 1, h: 180, k: 1, parked: true }]; assert.deepEqual(C.queue(items, (i, s) => ahead(items, i, s)), [0, 0]); });
test('labels never cover each other', () => {
  const L = Array.from({ length: 9 }, (_, i) => ({ x: 100 + i, y: 100 + i % 3, w: 40, h: 34 })), O = C.nudge(L, 140); for (let i = 0; i < 9; i++) for (let j = i + 1; j < 9; j++) assert.ok(Math.abs(L[i].x + O[i][0] - L[j].x - O[j][0]) > 37 || Math.abs(L[i].y + O[i][1] - L[j].y - O[j][1]) > 31);
});
test('names the stop a bus is reaching, and reads traffic only from open road', () => {
  const d = { stops: ['a', 'b', 'c'], at: [200, 600, 1000], cum: [0, 2000] };
  assert.equal(C.approach(d, 300, 30), null); assert.deepEqual(C.approach(d, 450, 30), { stop: 'b', at: false, gap: 150 }); assert.equal(C.approach(d, 610, 0).at, true); assert.equal(C.approach(d, 610, 30, 500).stop, 'c');
  assert.equal(C.telling(d, 600, 0), false); assert.equal(C.telling(d, 400, 0), true); assert.equal(C.telling(d, 50, 0), false); assert.equal(C.telling(d, 600, 40), true);
  assert.deepEqual([C.pace(5, 1), C.pace(5, 3), C.pace(18, 3), C.pace(40, 1)], ['slow', 'jam', 'slow', 'clear']);
});
test('signals the way the bus is about to turn, and at stops', () => {
  const d = { ...line([[-104.62, 50.45], [-104.61, 50.45], [-104.61, 50.46]]), stops: ['a'], at: [300] }, corner = d.cum[1];
  assert.equal(C.signal(d, corner - 100, 40), ''); assert.equal(C.signal(d, corner - 30, 40), 'left'); assert.equal(C.signal(d, corner + 30, 40), '');
  const e = { ...line([[-104.62, 50.45], [-104.61, 50.45], [-104.61, 50.44]]), stops: [], at: [] }; assert.equal(C.signal(e, e.cum[1] - 30, 40), 'right');
  assert.equal(C.signal(d, 260, 20), 'right'); assert.equal(C.signal(d, 260, 50), ''); assert.equal(C.signal(d, 300, 0), 'both'); assert.equal(C.signal(d, 312, 12), 'left');
});
test('stops stand on the kerb, clear of every street a bus uses', () => {
  const east = line([[-104.62, 50.45], [-104.60, 50.45]]), north = line([[-104.61, 50.44], [-104.61, 50.46]]), S = { a: ['A', 50.45, -104.615], b: ['B', 50.45, -104.6101] };
  const at = (d, id) => C.project(d, [S[id][2], S[id][1]]).m, dirs = [{ ...east, stops: ['a', 'b'], at: [at(east, 'a'), at(east, 'b')] }, { ...north, stops: [], at: [] }], K = C.kerbs(dirs, S);
  for (const id of ['a', 'b']) for (const d of [east, north]) assert.ok(C.project(d, [K[id][0], K[id][1]]).off > 8.4, id); assert.ok(K.a[1] < 50.45, 'right-hand side of an eastbound bus');
});
