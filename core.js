/* City-neutral transit maths. Used by the page and by the tests; touches no page and no network. */
(function (root, make) { if (typeof module === 'object' && module.exports) module.exports = make(); else root.Core = make(); })(typeof self !== 'undefined' ? self : this, function () {
  const RAD = Math.PI / 180;
  const dist = (a, b) => Math.hypot((a[0] - b[0]) * 111320 * Math.cos((a[1] + b[1]) / 2 * RAD), (a[1] - b[1]) * 111200);
  const bearing = (a, b) => (Math.atan2((b[0] - a[0]) * Math.cos(a[1] * RAD), b[1] - a[1]) / RAD + 360) % 360;
  const turn = (a, b) => ((b - a + 540) % 360 + 360) % 360 - 180;

  // Paths are stored as whole-number steps of 0.00001 degree: [lat, lng, dLat, dLng, ...]
  const encode = pts => { const out = []; let y = 0, x = 0; for (const [lng, lat] of pts) { const Y = Math.round(lat * 1e5), X = Math.round(lng * 1e5); out.push(Y - y, X - x); y = Y; x = X; } return out; };
  const decode = a => { const p = []; let y = 0, x = 0; for (let i = 0; i < a.length; i += 2) p.push([(x += a[i + 1]) / 1e5, (y += a[i]) / 1e5]); return p; };
  const measure = path => { const cum = [0]; for (let i = 1; i < path.length; i++) cum.push(cum[i - 1] + dist(path[i - 1], path[i])); return cum; };

  // Nearest spot on a path. With a heading, prefers the stretch going the same way; without, the earliest one.
  function project(d, pt, head = null, lo = 0, hi = Infinity) {
    const kx = 111320 * Math.cos(pt[1] * RAD), ky = 111200; let best = { cost: Infinity, m: lo, off: Infinity };
    for (let i = 1; i < d.path.length; i++) {
      if (d.cum[i] < lo || d.cum[i - 1] > hi) continue;
      const a = d.path[i - 1], b = d.path[i], bx = (b[0] - a[0]) * kx, by = (b[1] - a[1]) * ky, L2 = bx * bx + by * by; if (!L2) continue;
      const ax = (pt[0] - a[0]) * kx, ay = (pt[1] - a[1]) * ky, t = Math.max(0, Math.min(1, (ax * bx + ay * by) / L2)), off = Math.hypot(ax - bx * t, ay - by * t);
      const m = d.cum[i - 1] + (d.cum[i] - d.cum[i - 1]) * t; if (m < lo || m > hi) continue;
      const cost = off + (head == null ? (m - lo) * .02 : Math.abs(turn(head, bearing(a, b))) * 1.2);
      if (cost < best.cost) best = { cost, m, off };
    }
    return best;
  }
  function along(d, m) {
    const n = d.cum.length; m = Math.max(0, Math.min(d.cum[n - 1], m)); let i = 1, hi = n - 1; while (i < hi) { const c = (i + hi) >> 1; if (d.cum[c] < m) i = c + 1; else hi = c; }
    const a = d.path[i - 1], b = d.path[i], t = (m - d.cum[i - 1]) / (d.cum[i] - d.cum[i - 1] || 1);
    return { p: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], h: bearing(a, b) };
  }

  // Where a bus really drives: in the right-hand lane, rounding each corner in a curve. Its two axles follow that curve, so the body swings round between them.
  const SWEEP = 15, PULL = Array.from({ length: 13 }, (_, i) => { const u = (i - 6) / 7; return [u * SWEEP, (1 + Math.cos(u * Math.PI)) / 14]; });
  function lane(d, m, aside) {
    let x = 0, y = 0, sum = 0; for (const [off, w] of PULL) { const a = along(d, m + off), r = a.h * RAD; x += w * (a.p[0] + Math.cos(r) * aside / (111320 * Math.cos(a.p[1] * RAD))); y += w * (a.p[1] - Math.sin(r) * aside / 111200); sum += w; }
    return [x / sum, y / sum];
  }
  function glide(d, m, aside = 2.6) {
    const back = lane(d, m - 3, aside), front = lane(d, m + 3.1, aside), ahead = lane(d, m + 4.6, aside), h = dist(back, front) > .4 ? bearing(back, front) : along(d, m).h;
    return { p: [(back[0] + front[0]) / 2, (back[1] + front[1]) / 2], h, steer: Math.max(-38, Math.min(38, turn(h, bearing(front, ahead)))) };
  }

  // Local service day: minutes since midnight, running past 1440 until 3 am, and which timetable applies.
  const fmts = {};
  function clock(ts, tz, days) {
    const f = fmts[tz] ||= new Intl.DateTimeFormat('en-CA', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
    const v = Object.fromEntries(f.formatToParts(ts).map(p => [p.type, p.value])); let min = +v.hour * 60 + +v.minute + v.second / 60, iso = `${v.year}-${v.month}-${v.day}`;
    if (min < 180) { min += 1440; iso = new Date(Date.parse(iso + 'T12:00Z') - 864e5).toISOString().slice(0, 10); }
    return { min, iso, ...serviceOn(iso, days) };
  }
  // state: 'ok', 'none' (no buses that day), 'unknown' (not in the data) or 'old' (timetable has ended; same weekday borrowed)
  function serviceOn(iso, days) {
    if (iso in days) { const s = days[iso]; return s === 'none' ? { service: null, state: 'none' } : s == null ? { service: null, state: 'unknown' } : { service: s, state: 'ok' }; }
    const wd = x => new Date(x + 'T12:00Z').getUTCDay(), same = Object.keys(days).filter(k => wd(k) === wd(iso) && days[k] && days[k] !== 'none').sort();
    const all = same.map(k => days[k]), usual = all.sort((a, b) => all.filter(x => x === b).length - all.filter(x => x === a).length)[0];
    return usual ? { service: usual, state: 'old' } : { service: null, state: 'unknown' };
  }
  const hhmm = m => { m = Math.floor(m + 1e-6) % 1440; const h = Math.floor(m / 60); return `${h % 12 || 12}:${String(m % 60).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`; };

  // TransitLive sends 12-hour times with no am or pm, soonest first.
  function readTimes(list, now) {
    let floor = now - 2;
    return list.map(a => { const [h, m, s] = a.time.split(':').map(Number); let t = (h % 12) * 60 + m + (s || 0) / 60; while (t < floor) t += 720; floor = Math.max(floor, t - 1); return { r: a.r, line: a.line, t, bus: a.bus }; });
  }
  // Live times first, then later trips on each route from the timetable.
  function merge(live, planned) {
    const end = {}; for (const a of live) end[a.r] = Math.max(end[a.r] ?? 0, a.t);
    return live.concat(planned.filter(a => end[a.r] == null || a.t > end[a.r] + 10)).sort((a, b) => a.t - b.t);
  }
  // When a bus reaches the stops ahead: timetable plus its own lateness, never faster than it could drive.
  function ahead({ d, m, day, now, offset, speed, count = 8 }) {
    const out = [], off = offset > 0 || speed >= 5 ? offset / 60 : 0; let prev = now, drift = 0;
    for (let i = 0; i < d.stops.length && out.length < count; i++) {
      const gap = d.at[i] - m; if (gap < 15) continue;
      const soonest = now + gap / 600, guess = Math.max(soonest, now + gap / 330); let best = null, eta = null;
      for (const t of day[d.stops[i]] || []) { const e = Math.abs(t + off - guess); if (e < 12 && (!best || e < best.e)) best = { e, t: t + off }; }
      if (best) { eta = best.t + drift; if (eta < soonest) { drift += soonest - eta; eta = soonest; } prev = eta = Math.max(prev, eta); }
      out.push({ stop: d.stops[i], eta });
    }
    return out;
  }

  // Buses reported at the same spot stand one behind another, in the order they really are. Each item is { id, x, y, h, k, parked } in metres, k its drawn size;
  // at(i, shift) gives an item's place after moving that many metres along its own way. Returns each item's shift.
  function queue(items, at) {
    const P = items.map(a => ({ x: a.x, y: a.y, h: a.h })), S = items.map(() => 0), far = items.map(a => a.k * 14), pairs = [];
    for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) if (items[i].parked === items[j].parked && Math.hypot(P[i].x - P[j].x, P[i].y - P[j].y) < (far[i] + far[j]) * 4) {
      const r = P[i].h * RAD, on = (P[j].x - P[i].x) * Math.sin(r) + (P[j].y - P[i].y) * Math.cos(r), byId = items[i].id < items[j].id, last = Math.abs(turn(P[i].h, P[j].h)) < 60 && Math.abs(on) >= 2 ? (on < 0 ? j : i) : byId ? j : i; pairs.push([i, j, last]);   // the one further back gives way; a level pair goes by bus number
    }
    for (let round = 0, moved = true; moved && round < 40; round++) {
      moved = false;
      for (const [i, j, back] of pairs) {
        const k = Math.max(items[i].k, items[j].k), len = 13.6 * k, bend = Math.abs(turn(P[i].h, P[j].h)), dx = P[j].x - P[i].x, dy = P[j].y - P[i].y, r = P[i].h * RAD, on = dx * Math.sin(r) + dy * Math.cos(r), side = Math.abs(dx * Math.cos(r) - dy * Math.sin(r)), wide = bend > 120 ? Math.min(3 * k, 4.5) : 3 * k;
        const lead = back === j ? -on : on, need = bend < 60 ? (side < wide && lead > -len ? len - lead : 0) : bend > 120 ? (side < wide ? len - Math.abs(on) : 0) : (len + wide) / 2 - Math.hypot(dx, dy); if (need < .3) continue;
        const o = back === i ? j : i;
        const q = P[back].h * RAD, ahead = (P[back].x - P[o].x) * Math.sin(q) + (P[back].y - P[o].y) * Math.cos(q); S[back] += (bend >= 60 && ahead > 0 ? 1 : -1) * need; P[back] = at(back, S[back]); moved = true;
      }
    }
    return S;
  }
  // The stop a bus is at, or about to reach: { stop, at, gap }. d is its path, m how far along it is.
  function approach(d, m, speed, reach = 220) {
    for (let i = 0; i < d.stops.length; i++) { const gap = d.at[i] - m; if (gap < -28 || gap < 0 && speed >= 10) continue; if (gap > reach) return null; return { stop: d.stops[i], at: gap < 28 && speed < 10, gap: Math.max(0, gap) }; }
    return null;
  }
  // How far along its path each stop sits. A stop this path does not pass is left at the one before, so it cannot throw off the rest.
  function seat(d, stops) { let from = 0; return d.stops.map(id => { const p = project(d, [stops[id][2], stops[id][1]], null, from, from + 4000); if (p.off < 80) from = p.m; return from; }); }
  // Puts every stop on the kerb to the right of its bus, at least `clear` metres from the middle of any street that buses use.
  // Returns { id: [lng, lat, heading, side] }; side is the end of the stop with more room for a shelter.
  function kerbs(dirs, stops, clear = 8.6) {
    const ref = dirs[0]?.path[0] || [0, 0], kx = 111320 * Math.cos(ref[1] * RAD), ky = 111200, grid = new Map(), cell = 40, out = {}, key = (x, y) => Math.floor(x / cell) + '/' + Math.floor(y / cell);
    for (const d of dirs) for (let i = 1; i < d.path.length; i++) {
      const s = [d.path[i - 1][0] * kx, d.path[i - 1][1] * ky, d.path[i][0] * kx, d.path[i][1] * ky], n = Math.ceil(Math.hypot(s[2] - s[0], s[3] - s[1]) / 20) || 1, seen = new Set();
      for (let q = 0; q <= n; q++) { const c = key(s[0] + (s[2] - s[0]) * q / n, s[1] + (s[3] - s[1]) * q / n); if (!seen.has(c)) { seen.add(c); if (!grid.has(c)) grid.set(c, []); grid.get(c).push(s); } }
    }
    const near = (x, y) => { let best = [1e9, 0, 0]; for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (const s of grid.get(key(x + a * cell, y + b * cell)) || []) { const vx = s[2] - s[0], vy = s[3] - s[1], q = Math.max(0, Math.min(1, ((x - s[0]) * vx + (y - s[1]) * vy) / (vx * vx + vy * vy || 1))), px = s[0] + vx * q, py = s[1] + vy * q, m = Math.hypot(x - px, y - py); if (m < best[0]) best = [m, px, py, Math.atan2(vx, vy)]; } return best; };
    const settle = (id, p, h) => {
      const r = h * RAD, rx = Math.cos(r), ry = -Math.sin(r), X = p[0] * kx, Y = p[1] * ky, off = Math.max(clear + .2, Math.min(15, (stops[id][2] * kx - X) * rx + (stops[id][1] * ky - Y) * ry)); let x = X + rx * off, y = Y + ry * off, best = [x, y, near(x, y)[0]];
      for (let q = 0; q < 40 && best[2] < clear; q++) { const [m, px, py] = near(x, y), push = clear - m + .15; if (m < .05) { x += rx * push; y += ry * push; } else { x += (x - px) / m * push; y += (y - py) / m * push; } const now = near(x, y)[0]; if (now > best[2]) best = [x, y, now]; }
      const room = s => Math.min(...[3, 7, 11].map(q => near(best[0] + rx * 1.6 + Math.sin(r) * q * s, best[1] + ry * 1.6 + Math.cos(r) * q * s)[0]));
      out[id] = [best[0] / kx, best[1] / ky, h, room(1) > room(-1) + .5 ? 1 : -1];
    };
    for (const d of dirs) d.stops.forEach((id, i) => { const a = along(d, d.at[i]); if (!out[id] && dist(a.p, [stops[id][2], stops[id][1]]) <= 80) settle(id, a.p, a.h); });
    // A stop off its own route's line still keeps clear of the nearest street; without one, it stays where it is.
    for (const id in stops) if (!out[id]) { const x = stops[id][2] * kx, y = stops[id][1] * ky, [m, px, py, a] = near(x, y); if (m > 30) out[id] = [x / kx, y / ky, 0, -1]; else settle(id, [px / kx, py / ky], a / RAD + ((x - px) * Math.cos(a) - (y - py) * Math.sin(a) < 0 ? 180 : 0)); }
    return out;
  }
  // Which signal a bus should show: 'left', 'right', 'both' (doors open at a stop) or ''. v is its speed in km/h.
  function signal(d, m, v) {
    for (let q = 2; q <= 42; q += 4) { const t = turn(along(d, m + q - 12).h, along(d, m + q + 10).h); if (Math.abs(t) > 48) return t > 0 ? 'right' : 'left'; }                     // a real corner, not a road that curves
    for (const a of d.at) { const gap = a - m; if (Math.abs(gap) < 28 && v < 5) return 'both'; if (gap > 0 && gap < 60 && v < 30) return 'right'; if (gap <= 0 && gap > -25 && v < 28) return 'left'; }   // pulling in, then pulling out
    return '';
  }
  // Is a bus's speed a sign of the traffic? Not when it is serving a stop, or waiting at the end of its route.
  function telling(d, m, speed) { const end = d.cum[d.cum.length - 1]; return m > 120 && m < end - 120 && !(speed < 15 && d.at.some(a => Math.abs(a - m) < 45)); }
  const pace = (v, n) => v < 12 ? (n > 1 ? 'jam' : 'slow') : v < 24 ? 'slow' : 'clear';

  // Pushes labels apart on screen until none covers another. Items are { x, y, w, h, fixed }; returns how far each moved, at most `most`.
  function nudge(items, most) {
    const O = items.map(() => [0, 0]);
    for (let round = 0, moved = true; moved && round < 24; round++) {
      moved = false;
      for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
        const a = items[i], b = items[j], dx = b.x + O[j][0] - a.x - O[i][0], dy = b.y + O[j][1] - a.y - O[i][1], ox = (a.w + b.w) / 2 - Math.abs(dx), oy = (a.h + b.h) / 2 - Math.abs(dy); if (ox < .5 || oy < .5 || a.fixed && b.fixed) continue;
        // Labels keep the order their buses are in, so a queue reads front to back.
        const sx = (b.x - a.x || 1) < 0 ? -1 : 1, sy = (b.y - a.y || 1) < 0 ? -1 : 1, px = (a.w + b.w) / 2 - sx * dx, py = (a.h + b.h) / 2 - sy * dy, n = px < py ? 0 : 1, way = n ? sy : sx, by = Math.min(px, py) + .5, share = a.fixed ? 0 : b.fixed ? 1 : .5; O[i][n] -= way * by * share; O[j][n] += way * by * (1 - share); moved = true;
      }
      for (const o of O) { const l = Math.hypot(...o); if (l > most) { o[0] *= most / l; o[1] *= most / l; } }
    }
    return O;
  }

  // Reads the named points in one layer of a vector map tile: [{ lng, lat, name, class, … }].
  function tilePoints(buf, layer, z, tx, ty) {
    const B = new Uint8Array(buf), out = [], text = (a, b) => new TextDecoder().decode(B.subarray(a, b));
    const num = c => { let v = 0, m = 1, b; do { b = B[c.i++]; v += (b & 127) * m; m *= 128; } while (b & 128); return v; };
    const walk = (a, b, on) => { const c = { i: a }; while (c.i < b) { const t = num(c), f = Math.floor(t / 8), k = t % 8; if (k === 2) { const n = num(c), s = c.i; c.i += n; on(f, s, c.i); } else if (k === 0) on(f, num(c)); else c.i += k === 5 ? 4 : 8; } };
    walk(0, B.length, (f, a, b) => {
      if (f !== 3) return; let name = '', size = 4096; const keys = [], vals = [], feats = [];
      walk(a, b, (g, x, y) => { if (g === 1) name = text(x, y); else if (g === 2) feats.push([x, y]); else if (g === 3) keys.push(text(x, y)); else if (g === 4) { let v = null; walk(x, y, (h, p, q) => { v = h === 1 ? text(p, q) : p; }); vals.push(v); } else if (g === 5) size = x; });
      if (name !== layer) return;
      for (const [x, y] of feats) {
        const p = {}; let kind = 0, at = null;
        walk(x, y, (g, s, e) => { if (g === 2) { const c = { i: s }; while (c.i < e) p[keys[num(c)]] = vals[num(c)]; } else if (g === 3) kind = s; else if (g === 4) { const c = { i: s }, zz = n => n % 2 ? -(n + 1) / 2 : n / 2; num(c); at = [zz(num(c)), zz(num(c))]; } });
        if (kind !== 1 || !at || at[0] < 0 || at[1] < 0 || at[0] >= size || at[1] >= size) continue;          // the tile's margin repeats its neighbours
        const n = 2 ** z; out.push({ ...p, lng: (tx + at[0] / size) / n * 360 - 180, lat: Math.atan(Math.sinh(Math.PI * (1 - 2 * (ty + at[1] / size) / n))) / RAD });
      }
    });
    return out;
  }

  // Keeps a colour's hue but lifts it until it shows on a dark map.
  function lift(hex) {
    let [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn; let h = 0, l = (mx + mn) / 2; const s = d ? d / (1 - Math.abs(2 * l - 1)) : 0;
    if (d) h = 60 * (mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4);
    const lum = () => .2126 * r ** 2.2 + .7152 * g ** 2.2 + .0722 * b ** 2.2;
    while (lum() < .27 && l < .9) { l += .02; const f = n => { const k = (n + h / 30) % 12; return l - Math.min(s, .85) * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)); }; r = f(0); g = f(8); b = f(4); }
    return '#' + [r, g, b].map(v => Math.round(v * 255).toString(16).padStart(2, '0')).join('');
  }
  return { dist, bearing, turn, encode, decode, measure, project, along, glide, clock, serviceOn, hhmm, readTimes, merge, ahead, lift, tilePoints, queue, nudge, approach, signal, seat, kerbs, telling, pace };
});
