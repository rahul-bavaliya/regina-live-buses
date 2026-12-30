import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { build, problems, unzip } from '../scripts/build-city.mjs';
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gtfs-test-')), put = (f, s) => fs.writeFileSync(path.join(dir, f), '\uFEFF' + s.trim().replaceAll('\n', '\r\n'));
put('calendar.txt', `service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date\nWK,1,1,1,1,1,0,0,20261201,20270115\nOLD,1,1,1,1,1,0,0,20260101,20260601`);
put('calendar_dates.txt', `service_id,date,exception_type\nWK,20261231,2\nNYE,20261231,1\nWK,20270101,2`);
put('routes.txt', `route_id,route_short_name,route_long_name,route_color\nr1,4,"HILLSDALE - WALSH ACRES",CC0000`);
put('trips.txt', `route_id,service_id,trip_id,direction_id,shape_id,trip_headsign\nr1,WK,t1,0,,HILLSDALE\nr1,NYE,t2,0,,HILLSDALE\nr1,OLD,t3,1,,GONE`);
put('stops.txt', `stop_id,stop_name,stop_lat,stop_lon\n0001,"Albert St @ 13th Ave, north",50.44,-104.61\n0002,B St,50.45,-104.61\n0003,C St,50.46,-104.61`);
put('stop_times.txt', `trip_id,arrival_time,departure_time,stop_id,stop_sequence\nt1,08:00:00,08:00:00,0001,1\nt1,08:05:40,08:05:40,0002,2\nt1,08:10:00,08:10:00,0003,3\nt2,25:10:00,25:10:00,0001,1\nt2,25:20:00,25:20:00,0002,2\nt3,09:00:00,09:00:00,0003,1\nt3,09:10:00,09:10:00,0001,2`);
const made = build(dir, { colours: {}, words: { Walsh: 'WALSH' } }, '2026-12-30'), n = made.network;

test('holidays and special days use the services that really run', () => {
  assert.equal(n.days['2027-01-01'], 'none'); assert.equal(n.days['2027-01-02'], 'none'); assert.notEqual(n.days['2026-12-31'], n.days['2026-12-30']); assert.equal(n.days['2027-01-04'], n.days['2026-12-30']);
  assert.deepEqual(made.timetable['4'][0][n.days['2026-12-31']], { '0001': [1510] });
});
test('times round, last stops are left out, ended services are dropped', () => { assert.deepEqual(made.timetable['4'][0][n.days['2026-12-30']], { '0001': [480], '0002': [486] }); assert.deepEqual(Object.keys(n.routes['4'].dirs), ['0']); });
test('names are readable', () => { assert.equal(n.routes['4'].name, 'Hillsdale - WALSH Acres'); assert.deepEqual(n.routes['4'].heads, ['Hillsdale']); assert.equal(n.stops['0001'][0], 'Albert St @ 13th Ave, north'); });
test('a broken timetable is refused', () => {
  assert.deepEqual(problems(made, null, '2026-12-30'), []); assert.match(problems(made, null, '2027-02-01')[0], /ended/);
  assert.match(problems(made, { stops: Object.fromEntries(Array.from({ length: 900 }, (_, i) => [i, 1])), routes: {} }, '2026-12-30')[0], /fell from 900/);
});
test('zip files are read without any outside tool', () => {
  const b = Buffer.from('UEsDBBQAAAAIAGBxnl0EwCbcBwAAABIAAAAKAAAAZmVlZC9hLnR4dEtMSk5ERQBQSwECFAMUAAAACABgcZ5dBMAm3AcAAAASAAAACgAAAAAAAAAAAAAAgAEAAAAAZmVlZC9hLnR4dFBLBQYAAAAAAQABADgAAAAvAAAAAAA=', 'base64'); assert.throws(() => unzip(Buffer.from('nope'))); assert.deepEqual(unzip(b).map(([n, d]) => [n, String(d)]), [['a.txt', 'abcabcabcabcabcabc']]);
});
