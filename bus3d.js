/* Draws lifelike buses, a bus interior and stop signs inside the map, with real daylight, reflections and shadows.
   Everything is modelled here in metres: x right, y forward, z up. No downloaded models. */
import * as THREE from './vendor/three.module.min.js';

const W = 1.275, L = 6.1, Z0 = .3, FRONT_AXLE = 3.12, REAR_AXLE = -3.02, WHEEL = .485, V = (x, y, z) => new THREE.Vector3(x, y, z);

/* ---------- body surface ---------- */
// The nose is bowed and leans back; the tail is nearly flat. s is 1 at the edge of the end and 0 at its middle.
const nose = (s, z) => .27 * Math.sqrt(1 - s ** 12) + .2 * (1 - s * s) - Math.max(0, z - 1.05) * .13 * (1 - s ** 12);
const tail = s => .13 * Math.sqrt(1 - s ** 14) + .05 * (1 - s * s);
const YF = L - .47, YB = -L + .18, MID = 1.5;
const BAYS = [[-5.9, REAR_AXLE - .64, 2.4], [REAR_AXLE - .64, REAR_AXLE + .64, 1.36], [REAR_AXLE + .64, FRONT_AXLE - .64, 2.4], [FRONT_AXLE - .64, FRONT_AXLE + .64, 1.36], [FRONT_AXLE + .64, 5.55, 2.4]];   // floor pieces between the wheels
const RING = (() => {
  const p = [], side = z => W - Math.max(0, z - 1.1) ** 2 * .02, r = .27, top = 3.02, zs = [Z0, .34, .42, .7, 1, 1.3, 1.6, 1.9, 2.2, 2.45, 2.6, top - r];
  for (const z of zs) p.push([side(z), z]);
  const x0 = side(top - r); for (let i = 1; i <= 9; i++) { const a = i / 9 * Math.PI / 2; p.push([x0 - r + Math.cos(a) * r, top - r + Math.sin(a) * r]); }
  for (const f of [.75, .5, .25]) p.push([(x0 - r) * f, top + .035 * (1 - f * f)]);
  return [...p, [0, top + .035], ...p.slice().reverse().map(([x, z]) => [-x, z]), [-1.1, Z0 - .001], [-.5, Z0 - .001], [.5, Z0 - .001], [1.1, Z0 - .001], p[0]];
})();
// How far out towards the edge of the end a point sits, so parts can be laid on the curved nose.
const edge = (x, z) => { let s = 0; for (let i = 0; i < 22; i++) { const m = 1 - i / 22; const inside = q => { const zz = (z - MID) / q + MID, xx = Math.abs(x) / q; if (zz < Z0 || zz > 3.05) return false; const lim = zz > 2.75 ? W - .27 + Math.sqrt(Math.max(0, .27 ** 2 - (zz - 2.75) ** 2)) : W; return xx <= lim; }; if (!inside(m)) return Math.min(1, m + 1 / 22); s = m; } return s; };
const noseY = (x, z) => YF + nose(Math.min(.995, edge(x, z)), z);

function shell(shrink = 1) {
  const S = [1, .996, .988, .976, .96, .94, .915, .88, .82, .74, .62, .48, .32, .16, .02], rows = [];
  for (const s of [...S].reverse()) rows.push(RING.map(([x, z]) => V(x * s, YB - tail(s), (z - MID) * s + MID)));
  for (let i = 1; i < 14; i++) rows.push(RING.map(([x, z]) => V(x, YB + (YF - YB) * i / 14, z)));
  for (const s of S) rows.push(RING.map(([x, z]) => { const zz = (z - MID) * s + MID; return V(x * s, YF + nose(s, zz), zz); }));
  const n = rows.map((r, i) => r.map((p, j) => { const a = rows[Math.max(0, i - 1)][j], b = rows[Math.min(rows.length - 1, i + 1)][j], c = r[Math.max(0, j - 1)], d = r[Math.min(r.length - 1, j + 1)]; return b.clone().sub(a).cross(d.clone().sub(c)).normalize(); }));
  const pos = [], nor = [], uv = [], q = V(0, 0, 0);
  for (let i = 0; i < rows.length - 1; i++) for (let j = 0; j < RING.length - 1; j++) {
    if (j >= RING.length - 6 && i >= S.length - 1 && i < rows.length - S.length) continue;                          // the belly is modelled around the wheels instead
    const k = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]]; q.set(0, 0, 0); k.forEach(([a, b]) => q.add(n[a][b])); q.normalize();
    const zone = Math.abs(q.y) > .6 ? (q.y > 0 ? 'front' : 'back') : q.z > .75 ? 'roof' : q.z < -.75 ? 'belly' : q.x > 0 ? 'right' : 'left';
    for (const t of [0, 1, 2, 0, 2, 3]) { const [a, b] = k[t], p = rows[a][b], m = n[a][b]; pos.push(p.x * shrink, p.y * (shrink === 1 ? 1 : .996), (p.z - MID) * shrink + MID); nor.push(m.x, m.y, m.z); uv.push(...place(zone, p)); }
  }
  const g = geo(pos, nor, uv); if (shrink !== 1) g.setAttribute('color', new THREE.Float32BufferAttribute(pos.flatMap((v, i) => i % 3 ? [] : pos[i + 1] > 5.15 || (pos[i + 2] < 1.05 && Math.min(Math.abs(pos[i + 1] - FRONT_AXLE), Math.abs(pos[i + 1] - REAR_AXLE)) < .9) ? [.03, .035, .04] : [1, 1, 1]), 3)); return g;
}
function geo(pos, nor, uv) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); return g; }

/* ---------- painted panels: one sheet holds both sides (top half) and both ends (bottom half) ---------- */
const N = 2048, SX = N / 12.4, SZ = 512 / 3.2, EX = 1024 / 2.7, EZ = 1024 / 3.2;
const SHEET = { right: [N / 2, 512, SX, SZ], left: [N / 2, 1024, SX, SZ], front: [512, 2048, EX, EZ], back: [1536, 2048, EX, EZ] };
function place(zone, p) {
  if (zone === 'roof') return [.5, 1 - 20 / N]; if (zone === 'belly') return [.5, 1 - (512 - 2.67 * SZ + 6) / N];
  const [ox, oy, sx, sz] = SHEET[zone], h = { right: p.y, left: -p.y, front: -p.x, back: p.x }[zone]; return [(ox + h * sx) / N, 1 - (oy - p.z * sz) / N];
}
function panels() {
  const make = (fill) => { const c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d'); if (fill) { g.fillStyle = fill; g.fillRect(0, 0, N, N); } return g; };
  const paint = make('#eef0ef'), surf = make('rgb(128,70,0)'), glass = make(), wrap = make(), all = [paint, surf, glass, wrap];
  const on = zone => { const [ox, oy, sx, sz] = SHEET[zone]; all.forEach(g => { g.restore(); g.save(); const half = zone === 'front' ? [0, 1024, 1024, 1024] : zone === 'back' ? [1024, 1024, 1024, 1024] : [0, oy - 512, N, 512]; g.beginPath(); g.rect(...half); g.clip(); g.transform(sx, 0, 0, -sz, ox, oy); }); };
  const path = (g, x0, x1, z0, z1, r) => { g.beginPath(); g.roundRect(x0, z0, x1 - x0, z1 - z0, r); };
  // rough and metal run 0 to 255; bump 128 is level.
  const block = (x0, x1, z0, z1, r, col, rough = 70, bump = 128, metal = 0) => { path(paint, x0, x1, z0, z1, r); paint.fillStyle = col; paint.fill(); path(surf, x0, x1, z0, z1, r); surf.fillStyle = `rgb(${bump},${rough},${metal})`; surf.fill(); };
  const pane = (x0, x1, z0, z1, r, tint = 'rgba(12,17,19,.5)') => { path(paint, x0, x1, z0, z1, r); paint.globalCompositeOperation = 'destination-out'; paint.fill(); paint.globalCompositeOperation = 'source-over'; path(glass, x0 - .01, x1 + .01, z0 - .01, z1 + .01, r); glass.fillStyle = tint; glass.fill(); };
  const seam = (x0, z0, x1, z1, w = .009) => { for (const [g, c] of [[paint, 'rgba(70,74,76,.75)'], [surf, 'rgb(70,150,0)']]) { g.beginPath(); g.moveTo(x0, z0); g.lineTo(x1, z1); g.strokeStyle = c; g.lineWidth = w; g.stroke(); } };
  const hatch = (x0, x1, z0, z1, r = .02) => { for (const [g, c] of [[paint, 'rgba(70,74,76,.7)'], [surf, 'rgb(75,150,0)']]) { path(g, x0, x1, z0, z1, r); g.strokeStyle = c; g.lineWidth = .009; g.stroke(); } };
  const louvre = (x0, x1, z0, z1, step = .045) => { block(x0, x1, z0, z1, .015, '#1d1f20', 170, 90); for (let z = z0 + step * .4; z < z1 - step * .3; z += step) block(x0 + .015, x1 - .015, z, z + step * .45, 0, '#3f4344', 130, 165); };
  const dirt = (x0, x1, z0, z1, a) => { const g = paint.createLinearGradient(0, z0, 0, z1); g.addColorStop(0, `rgba(120,112,100,${a})`); g.addColorStop(1, 'rgba(120,112,100,0)'); paint.globalCompositeOperation = 'source-atop'; paint.fillStyle = g; paint.fillRect(x0, z0, x1 - x0, z1 - z0); paint.globalCompositeOperation = 'source-over'; };

  for (const zone of ['right', 'left']) {
    on(zone); const m = zone === 'right' ? 1 : -1, X = (a, b, f, ...r) => m > 0 ? f(a, b, ...r) : f(-b, -a, ...r), R = zone === 'right';
    wrap.fillStyle = '#fff';                                                                                        // sweep in the route's colour
    wrap.beginPath(); wrap.moveTo(-6.3 * m, .3); wrap.lineTo(-6.3 * m, 3.05); wrap.lineTo(-5.15 * m, 3.05); wrap.bezierCurveTo(-4.75 * m, 1.6, -4.1 * m, .99, -2.2 * m, .93); wrap.lineTo(5.75 * m, .9); wrap.lineTo(-1 * m, .82); wrap.bezierCurveTo(-1.9 * m, .8, -2.1 * m, .6, -2.2 * m, .3); wrap.fill();
    wrap.globalCompositeOperation = 'destination-out'; X(-4.95, 6.3, (a, b) => { path(wrap, a, b, 1.08, 2.64, .06); wrap.fill(); }); wrap.globalCompositeOperation = 'source-over';
    X(-4.95, 6.3, block, 1.08, 2.64, .06, '#08090a', 14, 122);                                                     // flush black glazing
    const openings = R ? [[4.18, 5.42, 'door'], [2.62, 4.02], [1.02, 2.52], [-.86, .5, 'door'], [-2.42, -1.02], [-3.78, -2.52], [-4.85, -3.88]] : [[4.3, 5.4, 'driver'], [2.72, 4.14], [1.2, 2.62], [-.32, 1.1], [-1.84, -.42], [-3.36, -1.94], [-4.85, -3.46]];
    for (const [a, b, kind] of openings) {
      if (kind === 'door') {
        X(a - .05, b + .05, block, .36, 2.68, .05, '#0b0c0d', 60, 112); const c = (a + b) / 2;
        for (const [p, q] of [[a + .03, c - .025], [c + .025, b - .03]]) { X(p + .05, q - .05, pane, .5, 2.52, .05, 'rgba(12,17,19,.36)'); }
        X(c - .012, c + .012, block, .38, 2.62, 0, '#2b2d2e', 200, 90); X(a, b, block, .36, .385, 0, '#d9b52a', 160);
      } else {
        X(a, b, pane, kind ? 1.0 : 1.17, 2.52, .055, kind ? 'rgba(12,17,19,.28)' : 'rgba(10,15,17,.76)'); if (kind) X(a - .05, b + .05, (p, q) => { paint.strokeStyle = '#0a0b0c'; paint.lineWidth = .05; path(paint, p + .03, q - .03, .98, 2.54, .06); paint.stroke(); });
        X(a, b, (p, q) => { paint.fillStyle = '#0c0d0e'; paint.fillRect(p, 2.08, q - p, .032); surf.fillStyle = 'rgb(150,70,0)'; surf.fillRect(p, 2.08, q - p, .032); });
      }
    }
    for (let y = -4.6; y < 5.6; y += 1.46) if (!R || !(y > 4.1 || (y > -.95 && y < .6))) seam(y * m, .42, y * m, 1.08); seam(-5.95 * m, 2.7, 5.6 * m, 2.7, .012); seam(-5.95 * m, .62, (R ? -.95 : 5.5) * m, .62); if (R) seam(.6 * m, .62, 4.1 * m, .62);
    X(-5.86, -5.02, hatch, 1.2, 2.55); if (!R) X(-5.76, -5.12, louvre, 1.3, 2.45); X(-5.8, -4.75, louvre, .55, 1.02); X(-4.5, -3.75, hatch, .66, 1.0); X(1.5, 2.3, hatch, .45, .82); if (!R) { X(.2, .5, hatch, .7, .9); X(4.4, 5.3, hatch, .5, .88); }
    for (let y = -4.4; y < 5.5; y += .73) X(y, y + .012, block, 2.735, 2.747, .006, '#b9bcbb', 120, 170);
    X(-2.0, 4.1, block, Z0, .4, 0, '#191a1b', 215, 120); X(-6.2, -3.6, block, Z0, .4, 0, '#191a1b', 215, 120);
    X(-4.62, -4.52, block, .5, .54, .01, '#8e1710', 30, 150); X(5.55, 5.64, block, .78, .83, .01, '#e08a1c', 30, 150); X(.72, .84, block, .74, .775, .01, '#e08a1c', 30, 150); X(-5.98, -5.9, block, 2.8, 2.83, .01, '#a81a12', 30, 150);
    dirt(-6.3, 6.3, .3, .95, .5); for (const y of [FRONT_AXLE - .9, REAR_AXLE - .95]) { const c = paint.createRadialGradient(y * m, .45, .1, y * m, .45, .85); c.addColorStop(0, 'rgba(116,108,96,.5)'); c.addColorStop(1, 'rgba(116,108,96,0)'); paint.globalCompositeOperation = 'source-atop'; paint.fillStyle = c; paint.fillRect(y * m - 1, .3, 2, 1); paint.globalCompositeOperation = 'source-over'; }
    for (const y of [FRONT_AXLE, REAR_AXLE]) {
      const arch = (g, r) => { g.beginPath(); g.moveTo(y * m - r, 0); g.lineTo(y * m - r, .5); g.arc(y * m, .5, r, Math.PI, 0, true); g.lineTo(y * m + r, 0); g.closePath(); };
      arch(wrap, .64); wrap.globalCompositeOperation = 'destination-out'; wrap.fill(); wrap.globalCompositeOperation = 'source-over';
      arch(paint, .63); paint.fillStyle = '#141516'; paint.fill(); arch(surf, .63); surf.fillStyle = 'rgb(170,205,0)'; surf.fill(); arch(paint, .575); paint.globalCompositeOperation = 'destination-out'; paint.fill(); paint.globalCompositeOperation = 'source-over';
    }
  }

  on('front');
  block(-1.4, 1.4, 1.02, 2.98, .22, '#08090a', 14, 126); for (const s of [-1, 1]) pane(...(s < 0 ? [-1.165, -.018] : [.018, 1.165]), 1.14, 2.4, .1, 'rgba(14,20,22,.24)');
  block(-1.02, 1.02, 2.5, 2.88, .04, '#050505', 10, 134); block(-1.4, 1.4, Z0, .5, .02, '#1a1b1c', 200, 118); seam(-1.4, .98, 1.4, .98); seam(-1.4, .52, 1.4, .52, .014); hatch(-.62, .62, .56, .93, .03);
  for (const s of [-1, 1]) { const x = s * .93; block(x - .27, x + .27, .6, .88, .08, '#0b0c0e', 24, 105); hatch(x - .27, x + .27, .6, .88, .08); block(x - .05, x + .05, 2.905, 2.93, .01, '#d98a20', 30, 150); }
  for (const x of [-.18, 0, .18]) block(x - .04, x + .04, 2.905, 2.93, .01, '#d98a20', 30, 150); block(-.155, .155, .33, .47, .01, '#e6e8e4', 120, 140); dirt(-1.4, 1.4, .3, .75, .45);

  on('back'); wrap.fillStyle = '#fff'; wrap.fillRect(-1.4, .5, 2.8, 2.6);
  for (const g of [wrap]) { g.globalCompositeOperation = 'destination-out'; g.fillRect(-.82, .62, 1.64, 1.1); path(g, -.72, .72, 2.3, 2.75, .05); g.fill(); for (const s of [-1, 1]) { path(g, s * 1.05 - .13, s * 1.05 + .13, .72, 1.62, .06); g.fill(); } g.globalCompositeOperation = 'source-over'; }
  block(-1.4, 1.4, Z0, .52, .02, '#1a1b1c', 200, 118); louvre(-.8, .8, .64, 1.7, .06); hatch(-.88, .88, .56, 2.16, .04); block(-.72, .72, 2.3, 2.75, .05, '#070809', 14, 134); hatch(-.95, .95, 2.22, 2.84, .03); block(-.155, .155, 1.8, 1.95, .01, '#e6e8e4', 120, 140);
  for (const x of [-.6, .6]) block(x - .05, x + .05, 1.88, 1.93, .01, '#2a2c2d', 90, 170); for (const s of [-1, 1]) block(s * 1.05 - .12, s * 1.05 + .12, .73, 1.61, .06, '#121314', 60, 110); dirt(-1.4, 1.4, .3, 1.7, .55);
  all.forEach(g => g.restore());
  const tex = (g, srgb) => { const t = new THREE.CanvasTexture(g.canvas); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
  return { paint: tex(paint, true), surf: tex(surf), glass: tex(glass, true), wrap: tex(wrap, true) };
}

/* ---------- parts ---------- */
// Collects shapes that share a material into one mesh, each with its own colour.
function kit() {
  const bins = {}, c = new THREE.Color(), m = new THREE.Matrix4();
  const add = (bin, g, col, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => {
    g = g.index ? g.toNonIndexed() : g; m.makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z); g.applyMatrix4(m); const b = bins[bin] ||= { p: [], n: [], u: [], c: [] }; c.set(col);
    const P = g.attributes.position.array, U = g.attributes.uv?.array; for (const v of P) b.p.push(v); for (const v of g.attributes.normal.array) b.n.push(v); for (let i = 0; i < P.length / 3; i++) { b.c.push(c.r, c.g, c.b); b.u.push(U ? U[i * 2] : 0, U ? U[i * 2 + 1] : 0); }
  };
  const done = () => Object.fromEntries(Object.entries(bins).map(([k, b]) => { const g = geo(b.p, b.n, b.u); g.setAttribute('color', new THREE.Float32BufferAttribute(b.c, 3)); return [k, g]; }));
  return { add, done };
}
// A box with rounded edges, w by d by h, centred.
function soft(w, d, h, r = .02, n = 3) {
  r = Math.min(r, w / 2, d / 2, h / 2); const g = new THREE.BoxGeometry(1, 1, 1, n * 2, n * 2, n * 2).toNonIndexed(), P = g.attributes.position, Q = g.attributes.normal, H = [w / 2 - r, d / 2 - r, h / 2 - r], v = V(0, 0, 0), c = V(0, 0, 0);
  const f = (t, half) => { const s = Math.sign(t), a = Math.abs(t) * 2; return a >= .999 ? [s * half, s] : [s * (a * n < n - 1 + 1e-6 && n > 1 ? half : half), s * a]; };
  for (let i = 0; i < P.count; i++) { const e = [P.getX(i), P.getY(i), P.getZ(i)].map((t, k) => Math.abs(t) < 1e-6 ? [0, 0] : f(t, H[k])); c.set(e[0][0], e[1][0], e[2][0]); v.set(e[0][1], e[1][1], e[2][1]); const big = Math.max(Math.abs(v.x), Math.abs(v.y), Math.abs(v.z)); if (big < 1) v.divideScalar(big); for (const k of ['x', 'y', 'z']) v[k] = Math.abs(v[k]) < 1 ? Math.sign(v[k]) * Math.max(0, (Math.abs(v[k]) * n - 1) / (n - 1)) : v[k]; for (const [k, a] of [['x', 0], ['y', 1], ['z', 2]]) if (v[k] === 0 && e[a][0]) c[k] = e[a][0]; v.normalize(); P.setXYZ(i, c.x + v.x * r, c.y + v.y * r, c.z + v.z * r); Q.setXYZ(i, v.x, v.y, v.z); }
  return g;
}
const rod = (a, b, r = .017, n = 10) => { const d = b.clone().sub(a), g = new THREE.CylinderGeometry(r, r, d.length(), n, 1); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.clone().normalize())); const p = a.clone().add(b).multiplyScalar(.5); return g.translate(p.x, p.y, p.z); };
const bend = (pts, r = .017) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, false, 'catmullrom', .15), pts.length * 8, r, 8);
const disc = (r, d, n = 28) => new THREE.CylinderGeometry(r, r, d, n).rotateZ(Math.PI / 2);        // faces sideways
const lamp = (r, d = .02) => new THREE.SphereGeometry(r, 18, 9, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, d / r, 1);   // dome facing forward

function trim() {
  const { add, done } = kit(), D = '#17191a';
  for (const s of [-1, 1]) {
    const lx = s * .93, ly = noseY(lx, .74);
    for (const [dx, r] of [[-.13, .068], [.03, .068]]) { const x = lx + s * dx, y = noseY(x, .74); add('gloss', new THREE.TorusGeometry(r + .012, .012, 8, 24).rotateX(Math.PI / 2), '#8d9294', x, y + .004, .74); add('white', lamp(r, .035), '#fff6e6', x, y, .74); }
    { const x = lx + s * .175, y = noseY(x, .74); add(s < 0 ? 'amberL' : 'amberR', soft(.05, .03, .16, .014), '#fff', x, y, .74, 0, 0, -s * .5); }
    add('white', bend([-.22, -.1, .05, .18].map(d => { const x = lx + s * d; return V(x, noseY(x, .635) + .006, .635 + Math.max(0, d) * .1); }), .009), '#eef4ff');
    for (const [z, k, c] of [[1.5, 'red', '#ff1a10'], [1.28, 'red', '#ff1a10'], [1.06, s < 0 ? 'amberL' : 'amberR', '#fff'], [.85, 'gloss', '#e9ecec']]) { add('gloss', new THREE.TorusGeometry(.085, .01, 8, 22).rotateX(Math.PI / 2), '#2b2e30', s * 1.05, -L - .005, z); add(k, lamp(.078, .025).rotateX(Math.PI), c, s * 1.05, -L + .012, z); }
    for (const y of [4.02, -4.2]) add(s < 0 ? 'amberL' : 'amberR', soft(.02, .16, .06, .008), '#fff', s * (W + .006), y, 1.01);            // side repeaters
    // mirrors
    const mx = s * 1.42; add('matte', bend([V(s * 1.12, YF + .12, 2.72), V(s * 1.3, YF + .42, 2.74), V(s * 1.44, YF + .48, 2.6), V(s * 1.45, YF + .47, 2.42)], .024), D); add('matte', soft(.27, .13, .46, .055, 4), D, mx, YF + .46, 2.17, 0, 0, s * .12); add('mirror', soft(.215, .01, .27, .004), '#dfe7ea', mx, YF + .391, 2.24, 0, 0, s * .12); add('mirror', soft(.2, .01, .11, .004), '#dfe7ea', mx, YF + .391, 2.02, .12, 0, s * .12);
    // wipers
    const p = x => V(x, noseY(x, 1.16) + .04, 1.1); const a = p(s * .62), tip = V(s * .2, noseY(s * .2, 1.75) + .035, 1.75); add('matte', rod(a, tip, .011), D); add('matte', rod(V(s * .2, noseY(s * .2, 1.28) + .026, 1.28), V(s * .2, noseY(s * .2, 2.2) + .026, 2.2), .009), '#0c0d0e');
    // wheel wells
    for (const y of [FRONT_AXLE, REAR_AXLE]) { add('matte', new THREE.CylinderGeometry(.6, .6, .52, 28, 1, true, -Math.PI / 2, Math.PI).rotateZ(Math.PI / 2), '#0b0c0c', s * .985, y, .5); add('matte', new THREE.BoxGeometry(.02, 1.2, .82), '#080909', s * .73, y, .69); for (const e of [-1, 1]) add('matte', new THREE.BoxGeometry(.52, .012, .24), '#0b0c0c', s * .985, y + e * .6, .4); }
  }
  // folded bike rack
  const ry = noseY(0, .7) + .12; for (const [z0, z1, y, w] of [[.5, 1.02, ry, .78], [.52, .96, ry + .07, .72]]) add('steel', bend([V(-w, y - .04, z0), V(-w, y + .02, z1), V(-w + .1, y + .02, z1 + .05), V(w - .1, y + .02, z1 + .05), V(w, y + .02, z1), V(w, y - .04, z0)], .015), '#7e8486'); for (const x of [-.4, 0, .4]) add('steel', rod(V(x, ry, .5), V(x, ry + .04, 1.05), .012), '#7e8486'); add('steel', rod(V(-.78, ry - .03, .5), V(.78, ry - .03, .5), .02), '#6d7375'); for (const x of [-.5, .5]) add('matte', soft(.07, .2, .07, .01), D, x, ry - .1, .5);
  // roof
  add('gloss', soft(1.95, 2.5, .24, .09, 5), '#e9ebea', 0, -3.9, 3.12); for (let i = 0; i < 3; i++) { add('matte', new THREE.CylinderGeometry(.27, .27, .02, 28).rotateX(Math.PI / 2), '#141617', 0, -4.7 + i * .8, 3.245); add('steel', new THREE.TorusGeometry(.27, .014, 8, 28), '#969c9e', 0, -4.7 + i * .8, 3.25); for (let k = 0; k < 3; k++) add('steel', soft(.5, .012, .012, .004), '#8a9092', 0, -4.7 + i * .8, 3.257, 0, 0, k * Math.PI / 3); }
  add('gloss', soft(1.9, 4.4, .2, .09, 5), '#eceeed', 0, .3, 3.1); for (const y of [-1, .3, 1.6]) add('matte', soft(1.905, .012, .202, .09, 5), '#777b7c', 0, y, 3.1); add('matte', soft(.62, .62, .07, .03), '#cfd2d1', 0, 3.5, 3.08); add('matte', new THREE.CylinderGeometry(.045, .06, .09, 16).rotateX(Math.PI / 2), '#111', .35, 4.6, 3.09); add('matte', rod(V(-.3, 4.4, 3.04), V(-.3, 4.28, 3.4), .006), '#111');
  // belly, so the ground does not show through
  for (const [a, b, w] of BAYS) add('matte', new THREE.BoxGeometry(w, b - a, .05), '#0b0c0c', 0, (a + b) / 2, .31);
  return done();
}
// What is left of the trim when a bus is small on screen.
function plain() {
  const { add, done } = kit(), box = (w, d, h) => new THREE.BoxGeometry(w, d, h);
  add('matte', box(1.95, 2.5, .24), '#dfe2e1', 0, -3.9, 3.12); add('matte', box(1.9, 4.4, .2), '#e4e6e5', 0, .3, 3.1); for (let i = 0; i < 3; i++) add('matte', new THREE.CylinderGeometry(.27, .27, .02, 12).rotateX(Math.PI / 2), '#141617', 0, -4.7 + i * .8, 3.245); for (const [a, b, w] of BAYS) add('matte', box(w, b - a, .05), '#0b0c0c', 0, (a + b) / 2, .31);
  for (const s of [-1, 1]) { add('white', box(.36, .08, .14), '#fff', s * .93, noseY(.93, .74), .74); add('red', box(.17, .04, .5), '#f00', s * 1.05, -L - .01, 1.35); add('matte', box(.24, .12, .44), '#17191a', s * 1.4, YF + .46, 2.17); for (const y of [FRONT_AXLE, REAR_AXLE]) { add('matte', disc(WHEEL, .28, 18), '#18191a', s * 1.1, y, WHEEL); add('matte', disc(.29, .02, 14), '#a9afb1', s * 1.243, y, WHEEL); } }
  return done();
}
function wheel() {
  const { add, done } = kit(), R = WHEEL, prof = [[.29, -.135], [.32, -.142], [.4, -.145], [.455, -.135], [R - .006, -.115], [R, -.09], [R, -.05], [R - .012, -.046], [R - .012, -.036], [R, -.032], [R, .032], [R - .012, .036], [R - .012, .046], [R, .05], [R, .09], [R - .006, .115], [.455, .135], [.4, .145], [.32, .142], [.29, .135]].map(p => new THREE.Vector2(...p));
  add('rubber', new THREE.LatheGeometry(prof, 44).rotateZ(-Math.PI / 2), '#1a1a1b');
  const rim = [[.0, .06], [.085, .06], [.09, .03], [.15, .025], [.2, .0], [.245, .045], [.262, .1], [.285, .128], [.296, .132], [.296, .1]].map(p => new THREE.Vector2(...p));
  for (const s of [-1, 1]) { add('alloy', new THREE.LatheGeometry(s > 0 ? rim : rim.map(p => new THREE.Vector2(p.x, -p.y)).reverse(), 44).rotateZ(-Math.PI / 2), '#c3c8ca'); add('alloy', disc(.075, .05), '#8f9597', s * .075); for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2; add('alloy', disc(.014, .03, 6), '#e2e5e6', s * .04, Math.cos(a) * .125, Math.sin(a) * .125); add('hole', disc(.022, .006, 14), '#070707', s * .034, Math.cos(a + .31) * .222, Math.sin(a + .31) * .222); } }
  return done();
}
function cabin() {
  const { add, done } = kit(), G = '#8e9497', DK = '#24282b', Y = '#f0b81c';
  // floor, with the raised rear section
  for (const [a, b, w] of BAYS) { const w1 = w > 2 ? 2.46 : 1.4, y1 = Math.max(a, -1.95), y2 = Math.min(b, -1.95); if (b > y1) add('floor', new THREE.BoxGeometry(w1, b - y1, .03), '#6b7074', 0, (y1 + b) / 2, .36); if (y2 > a) add('floor', new THREE.BoxGeometry(w1, y2 - a, .42), '#6b7074', 0, (a + y2) / 2, .54); } add('matte', soft(.8, .05, .015, .005), Y, 0, -1.96, .755); add('matte', soft(.8, .3, .2, .01), '#62676b', 0, -1.85, .46); add('matte', soft(1.2, .04, .012, .004), Y, .62, 4.12, .378);
  // walls below the windows, ceiling coves with light strips and advert rails
  for (const s of [-1, 1]) {
    add('matte', soft(.05, 11, .07, .02), '#aab0b2', s * 1.215, -.4, 1.1); add('matte', soft(.36, 10.2, .05, .02), '#d9dcdb', s * .98, -.6, 2.72, 0, s * .72, 0); add('glow', soft(.07, 9.8, .012, .005), '#fffaf0', s * .74, -.6, 2.862, 0, s * .25, 0); add('matte', soft(.02, 10, .03, .005), '#5b6063', s * 1.13, -.6, 2.6);
    const ads = ['#d9d6cb', '#c9803a', '#e7e4da', '#47705a', '#8a3d45', '#dcd3b8', '#35507e']; ads.forEach((c, i) => add('matte', soft(.25, .98, .006, .002, 2), c, s * .965, 2.9 - i * 1.18, 2.695, 0, s * .72, 0));
    // yellow rails, poles and hand straps
    add('gloss', bend([V(s * .9, 4, 2.6), V(s * .82, 3.8, 2.15), V(s * .46, 3.2, 2.12), V(s * .44, -4.9, 2.2), V(s * .44, -5.3, 2.6)], .016), Y);
    for (const y of [2.55, .72, -1.2, -2.9, -4.5]) { if (s > 0 && y === 2.55) continue; add('gloss', rod(V(s * .44, y, y < -1.9 ? .75 : .37), V(s * .44, y, 2.88)), Y); add('matte', soft(.05, .035, .1, .014), '#c62a22', s * .44 - s * .01, y + .028, 1.45); }
    for (let y = 3; y > -4.6; y -= .62) { add('matte', soft(.028, .006, .15, .002, 2), '#2a2d30', s * .44, y, 2.05); add('matte', new THREE.TorusGeometry(.052, .009, 8, 18), '#33373a', s * .44, y, 1.93, Math.PI / 2, 0, 0); }
    for (const [y, z] of [[FRONT_AXLE, .37], [REAR_AXLE, .75]]) { add('matte', soft(.54, 1.3, .05, .02), '#8a9093', s * .95, y, 1.125); add('matte', new THREE.BoxGeometry(.03, 1.28, 1.12 - z), '#7f8588', s * .69, y, (1.12 + z) / 2); for (const e of [-1, 1]) add('matte', new THREE.BoxGeometry(.54, .03, 1.12 - z), '#7f8588', s * .95, y + e * .63, (1.12 + z) / 2); }
  }
  // seats
  const seat = (x, y, z, r = 0) => {
    const c = Math.cos(r), n = Math.sin(r), at = (dx, dy) => [x + dx * c - dy * n, y + dx * n + dy * c], put = (bin, g, col, dx, dy, dz, rx = 0) => { g.rotateX(rx); add(bin, g, col, ...at(dx, dy), z + dz, 0, 0, r); };
    put('matte', soft(.43, .43, .045, .02), '#4a4f53', 0, 0, .4); put('fabric', soft(.4, .4, .06, .028), '#fff', 0, .01, .44); put('matte', soft(.44, .05, .62, .035, 4), '#4a4f53', 0, -.245, .74, .16); put('fabric', soft(.385, .045, .5, .022), '#fff', 0, -.205, .72, .16); put('gloss', bend([V(-.19, -.29, .98), V(-.17, -.32, 1.09), V(.17, -.32, 1.09), V(.19, -.29, .98)], .013), Y, 0, 0, 0); put('steel', rod(V(0, 0, 0), V(0, 0, .38), .025), '#878d90', 0, 0, 0);
  };
  for (const y of [1.98, 1.14, .3, -.54, -1.38]) { seat(-.98, y, .37); seat(-.55 - .02, y, .37); } for (const y of [1.98, 1.14]) seat(.98, y, .37); seat(.98, -1.38, .37);
  for (const y of [-2.16, -4.0, -4.75]) for (const s of [-1, 1]) { seat(s * .98, y, .75); seat(s * .57, y, .75); } for (const x of [-.98, -.55, 0, .55, .98]) seat(x, -5.45, .75);
  // driver's place
  const dx = -.7; add('matte', soft(.98, .035, 1.05, .015), '#565c60', dx - .02, 3.98, .92); add('clear', soft(.92, .012, .85, .004), '#dfe9ec', dx - .02, 3.98, 1.86); add('gloss', rod(V(-.2, 3.98, .37), V(-.2, 3.98, 2.3)), Y);
  add('matte', soft(.5, .48, .13, .05, 4), '#1d2022', dx, 4.5, .84); add('matte', soft(.48, .11, .72, .05, 4), '#1d2022', dx, 4.24, 1.2, .1); add('matte', soft(.27, .09, .2, .045, 4), '#1d2022', dx, 4.18, 1.68, .1); add('matte', new THREE.CylinderGeometry(.09, .13, .42, 16).rotateX(Math.PI / 2), '#2a2d30', dx, 4.5, .56);
  // driver
  const J = '#1f2d44', skin = '#b8866a'; add('cloth', new THREE.CapsuleGeometry(.165, .3, 8, 20).scale(1.18, 1, .78).rotateX(Math.PI / 2), J, dx, 4.45, 1.2); add('cloth', new THREE.CapsuleGeometry(.075, .27, 6, 14).rotateZ(Math.PI / 2), J, dx, 4.45, 1.42); add('skin', new THREE.CylinderGeometry(.052, .06, .12, 14).rotateX(Math.PI / 2), skin, dx, 4.46, 1.54); add('skin', new THREE.SphereGeometry(.105, 24, 18).scale(.86, 1, 1.18), skin, dx, 4.475, 1.68); add('cloth', new THREE.SphereGeometry(.113, 24, 12, 0, Math.PI * 2, 0, 1.75).rotateX(Math.PI / 2).scale(.9, 1.02, .98), '#2a211c', dx, 4.462, 1.695, .28);
  for (const s of [-1, 1]) { add('skin', new THREE.SphereGeometry(.02, 10, 8).scale(.5, 1, 1.5), skin, dx + s * .092, 4.47, 1.67); add('cloth', bend([V(dx + s * .21, 4.45, 1.41), V(dx + s * .28, 4.55, 1.18), V(dx + s * .25, 4.82, 1.2)], .047), J); add('skin', new THREE.SphereGeometry(.043, 14, 10), skin, dx + s * .235, 4.88, 1.225); add('cloth', bend([V(dx + s * .1, 4.5, .95), V(dx + s * .13, 4.85, .97), V(dx + s * .13, 4.95, .55)], .072), '#1b1e24'); }
  add('matte', new THREE.TorusGeometry(.235, .016, 12, 40), '#121415', dx, 4.95, 1.17, -.55, 0, 0); for (const a of [0, 2.1, 4.2]) add('matte', rod(V(0, 0, -.03), V(Math.cos(a) * .23, Math.sin(a) * .23, 0), .012), '#17191b', dx, 4.95, 1.17, -.55, 0, 0); add('matte', rod(V(dx, 4.97, 1.14), V(dx, 5.2, .7), .035), '#17191b');
  // dash, screens, fare box, sun blinds and the housing behind the sign
  add('matte', soft(1.12, .42, .2, .07, 5), '#202427', dx + .06, 5.32, 1.03); add('matte', soft(1.05, .3, .7, .06), '#2b3033', dx + .06, 5.36, .7); add('matte', soft(.5, .16, .13, .05, 4), '#181b1d', dx, 5.17, 1.13); add('screen', new THREE.BoxGeometry(.34, .004, .075), '#9fd4e8', dx, 5.086, 1.135, -.1); add('matte', soft(.27, .035, .19, .012), '#101213', dx + .42, 5.12, 1.32, -.1, 0, -.35); add('screen', new THREE.BoxGeometry(.235, .004, .15), '#bfe0b4', dx + .414, 5.1, 1.32, -.1, 0, -.35); add('matte', soft(1.24, .34, .5, .06), '#33383b', .6, 5.44, .66);
  add('steel', soft(.24, .28, .82, .03), '#a7adb0', .02, 4.68, .78); add('matte', soft(.25, .29, .14, .03), '#1c4f7c', .02, 4.68, 1.25); add('screen', new THREE.BoxGeometry(.12, .004, .07), '#dff0ff', .02, 4.532, 1.26); add('gloss', bend([V(.32, 4.1, .37), V(.32, 4.1, 1.05), V(.34, 4.5, 1.1), V(.34, 5.2, 1.0)], .016), Y);
  add('matte', soft(2.34, .5, .46, .05), '#2a2e31', 0, 5.3, 2.72); add('matte', soft(.82, .02, .2, .008), '#101213', -.64, 5.38, 2.4, .2); add('matte', soft(.4, .02, .16, .03), '#15181a', .1, 5.0, 2.45, .25); add('mirror', soft(.36, .004, .12, .02), '#dfe7ea', .1, 4.988, 2.45, .25); add('next', new THREE.PlaneGeometry(1.3, .125).rotateX(Math.PI / 2), '#fff', 0, 5.045, 2.7); for (const s of [-1, 1]) add('matte', soft(.1, .16, 1.5, .04), '#2a2e31', s * 1.17, 5.6, 1.8, 0, 0, -s * .5);
  add('matte', soft(2.2, .3, 1.3, .06), '#7f8588', 0, -5.76, 1.4);
  return done();
}
function stopPost() {
  const { add, done } = kit(); add('steel', rod(V(0, 0, 0), V(0, 0, 2.95), .03, 14), '#a3a9ab'); add('matte', new THREE.CylinderGeometry(.09, .1, .04, 18).rotateX(Math.PI / 2), '#6f7476', 0, 0, .02); add('matte', soft(.02, .24, .34, .006), '#d7dad9', .05, 0, 1.45); add('steel', soft(.05, .46, .64, .02), '#c9cdcd', 0, .27, 2.6); return done();
}
// A glass shelter beside the pole, open towards the road. x points away from the road, y along the kerb from the pole.
function shelter(len) {
  const { add, done } = kit(), F = '#23272b', x0 = 1.0, x1 = 2.55, y0 = 1.0, y1 = y0 + len, mid = (y0 + y1) / 2, bays = Math.round(len / 1.55), step = len / bays, box = (w, d, h) => new THREE.BoxGeometry(w, d, h);
  add('stone', box(3.3, len + 2.2, .12), '#a3a4a6', 1.35, mid - .35, .06); for (let i = 1; i < bays + 1; i++) add('stone', box(3.28, .02, .004), '#7d7f82', 1.35, y0 - .6 + i * step, .122);
  for (let i = 0; i <= bays; i++) { const y = y0 + i * step; add('steel', soft(.07, .07, 2.42, .012), F, x1, y, 1.3); if (i === 0 || i === bays || i === 1) add('steel', soft(.07, .07, 2.42, .012), F, x0, y, 1.3); add('steel', soft(x1 - x0 + .7, .06, .07, .012), F, (x0 + x1) / 2 - .12, y, 2.54); }
  for (const x of [x0, x1]) add('steel', soft(.08, len + .1, .09, .015), F, x, mid, 2.52); add('steel', soft(.05, len, .05, .01), F, x1, mid, .3);
  const pane = (w, d, x, y) => { add('pane', box(w, d, 1.98), '#dff2f2', x, y, 1.38); };                                                  // walls
  for (let i = 0; i < bays; i++) { const y = y0 + (i + .5) * step; pane(.014, step - .1, x1, y); for (const z of [1.02, 1.12, 1.55]) add('matte', box(.018, step - .14, .028), '#f1f5f5', x1, y, z); }
  for (const y of [y0, y1]) { pane(x1 - x0 - .1, .014, (x0 + x1) / 2, y); for (const z of [1.02, 1.12]) add('matte', box(x1 - x0 - .14, .018, .028), '#f1f5f5', (x0 + x1) / 2, y, z); } pane(.014, step - .1, x0, y0 + step / 2); for (const z of [1.02, 1.12]) add('matte', box(.018, step - .14, .028), '#f1f5f5', x0, y0 + step / 2, z);
  const rw = x1 - x0 + .75, rx = (x0 + x1) / 2 - .16; add('roof', box(rw, len + .5, .03), '#bfe0e2', rx, mid, 2.62); for (let i = 0; i <= bays; i++) add('steel', box(rw, .05, .05), F, rx, y0 + i * step, 2.645); for (const s of [-1, 1]) add('steel', soft(.06, len + .56, .1, .015), F, rx + s * rw / 2, mid, 2.62); for (const y of [y0 - .26, y1 + .26]) add('steel', soft(rw + .06, .06, .1, .015), F, rx, y, 2.62);
  add('steel', soft(.05, len + .1, .34, .012), '#17395f', rx - rw / 2 - .03, mid, 2.76);                                                    // name board
  add('pool', new THREE.PlaneGeometry(4.6, len + 3), '#fff', (x0 + x1) / 2 - .5, mid, .13);                                     // lamplight on the ground after dark
  add('light', box(.09, len - .5, .02), '#fff', (x0 + x1) / 2, mid, 2.555);
  const by = len > 5 ? mid + .9 : mid + .5, bl = len > 5 ? len * .5 : 1.7; for (const x of [2.02, 2.16, 2.3]) add('wood', soft(.11, bl, .035, .01), '#a77a4d', x, by, .56); add('wood', soft(.03, bl, .16, .01), '#a77a4d', 2.41, by, .86); for (const s of [-1, 0, 1]) { add('steel', soft(.36, .05, .05, .01), F, 2.18, by + s * bl * .42, .52); add('steel', soft(.05, .05, .42, .01), F, 2.18, by + s * bl * .42, .32); }
  add('steel', soft(1.24, .13, 1.96, .03), F, (x0 + x1) / 2 + .02, y1 - .1, 1.32); for (const s of [-1, 1]) add('poster', new THREE.PlaneGeometry(1.08, 1.74).rotateX(Math.PI / 2).rotateZ(s > 0 ? Math.PI : 0), '#fff', (x0 + x1) / 2 + .02, y1 - .1 + s * .068, 1.34);
  add('steel', new THREE.CylinderGeometry(.21, .19, .82, 20).rotateX(Math.PI / 2), '#3c4347', 1.35, y0 - .72, .53); add('steel', new THREE.CylinderGeometry(.225, .225, .05, 20).rotateX(Math.PI / 2), '#1c2022', 1.35, y0 - .72, .95);
  add('steel', soft(.09, 1.36, .24, .02), '#111417', x0 + .28, mid, 2.32); for (const s of [-1, 1]) add('steel', box(.02, .02, .1), F, x0 + .28, mid + s * .5, 2.48);   // departure board
  if (len > 5) for (const y of [mid - 1.6, mid + 1.6]) { add('steel', soft(.16, .9, .07, .02), '#8f979b', x1 - .32, y, 2.46); add('heat', box(.05, .78, .01), '#ff7a3a', x1 - .32, y, 2.42); }
  return done();
}
function poster() {
  const c = document.createElement('canvas'); c.width = 320; c.height = 512; const g = c.getContext('2d'); g.fillStyle = '#f4f1ff'; g.fillRect(0, 0, 320, 512); g.fillStyle = '#17395f'; g.fillRect(0, 0, 320, 86); g.fillStyle = '#fff'; g.font = '800 34px Anybody, sans-serif'; g.textAlign = 'center'; g.fillText('Bus routes', 160, 56);
  g.lineCap = g.lineJoin = 'round'; g.lineWidth = 9; [['#46B9A2', [30, 180, 140, 180, 140, 330, 290, 330]], ['#D26900', [60, 440, 60, 250, 220, 250, 220, 130]], ['#9161AD', [290, 170, 180, 170, 180, 420, 90, 420]], ['#009500', [30, 300, 250, 300, 250, 450]], ['#3478CB', [110, 120, 110, 380, 290, 380]]].forEach(([col, p]) => { g.strokeStyle = col; g.beginPath(); g.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.stroke(); });
  g.fillStyle = '#fff'; g.strokeStyle = '#17395f'; g.lineWidth = 4; for (const [x, y] of [[140, 180], [140, 300], [180, 250], [220, 250], [180, 330], [110, 300], [250, 330], [180, 380]]) { g.beginPath(); g.arc(x, y, 9, 0, 7); g.fill(); g.stroke(); } const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
function board(text, len) {                               // the stop's name on the shelter's front edge
  const key = 'name|' + len + text; if (signs.has(key)) return signs.get(key); const c = document.createElement('canvas'), g = c.getContext('2d'); const w = c.width = Math.round(len * 212); c.height = 72; g.fillStyle = '#17395f'; g.fillRect(0, 0, w, 72); let z = 50; do g.font = `700 ${z}px "Instrument Sans", sans-serif`; while (g.measureText(text).width > w - 44 && --z > 20); g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, w / 2, 39);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; signs.set(key, t); return t;
}
function stopFace() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 360; const g = c.getContext('2d'); g.fillStyle = '#f7f8f6'; g.fillRect(0, 0, 256, 360); g.fillStyle = '#17497f'; g.fillRect(12, 12, 232, 232); g.fillStyle = '#fff'; g.beginPath(); g.roundRect(68, 48, 120, 140, 18); g.fill(); g.fillRect(84, 186, 24, 24); g.fillRect(148, 186, 24, 24); g.fillStyle = '#17497f'; g.beginPath(); g.roundRect(82, 76, 92, 56, 6); g.fill(); g.fillRect(98, 57, 60, 10); g.beginPath(); g.arc(92, 160, 9, 0, 7); g.arc(164, 160, 9, 0, 7); g.fill(); g.font = '700 58px "Instrument Sans", sans-serif'; g.textAlign = 'center'; g.fillText('BUS', 128, 318);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

/* ---------- amber LED signs ---------- */
const signs = new Map();
function led(text, cols, rows) {
  const key = text + cols; if (signs.has(key)) return signs.get(key); if (signs.size > 160) { const [k, t] = signs.entries().next().value; t.dispose(); signs.delete(k); }
  const a = document.createElement('canvas'); a.width = cols; a.height = rows; const g = a.getContext('2d', { willReadFrequently: true }); g.fillStyle = '#fff'; g.textBaseline = 'alphabetic';
  let size = rows * 1.28; do { g.font = `700 ${size}px "Arial Narrow", "Instrument Sans", Arial, sans-serif`; size -= .5; } while (g.measureText(text).width > cols - 4 && size > 7); g.textAlign = 'center'; g.fillText(text, cols / 2, rows / 2 + size * .37);
  const d = g.getImageData(0, 0, cols, rows).data, k = 6, b = document.createElement('canvas'); b.width = cols * k; b.height = rows * k; const h = b.getContext('2d'); h.fillStyle = '#060504'; h.fillRect(0, 0, b.width, b.height);
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) { const v = d[(y * cols + x) * 4 + 3]; h.fillStyle = v > 110 ? '#ffab2e' : '#17110a'; h.beginPath(); h.arc((x + .5) * k, (y + .5) * k, k * (v > 110 ? .46 : .3), 0, 7); h.fill(); }
  const t = new THREE.CanvasTexture(b); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; signs.set(key, t); return t;
}
function signFront(x0, x1, z0, z1, off) { const pos = [], uv = [], nor = [], K = 14, at = i => { const x = x1 - (x1 - x0) * i / K; return [x, i / K]; }; for (let i = 0; i < K; i++) { const [a, u] = at(i), [b, v] = at(i + 1), P = (x, z, t, w) => { pos.push(x, noseY(x, z) + off, z); nor.push(0, 1, 0); uv.push(t, w); }; P(a, z0, u, 0); P(b, z0, v, 0); P(b, z1, v, 1); P(a, z0, u, 0); P(b, z1, v, 1); P(a, z1, u, 1); } return geo(pos, nor, uv); }

/* ---------- sky and light ---------- */
// Where the sun is: height above the horizon and compass bearing, in radians.
export function sun(date, lat, lng) {
  const r = Math.PI / 180, d = date / 864e5 - 10957.5, g = (357.529 + .98560028 * d) * r, q = 280.459 + .98564736 * d, l = (q + 1.915 * Math.sin(g) + .02 * Math.sin(2 * g)) * r, e = 23.439 * r;
  const ra = Math.atan2(Math.cos(e) * Math.sin(l), Math.cos(l)), dec = Math.asin(Math.sin(e) * Math.sin(l)), H = ((18.697374558 + 24.06570982441908 * d) * 15 + lng) * r - ra, f = lat * r;
  return { up: Math.asin(Math.sin(f) * Math.sin(dec) + Math.cos(f) * Math.cos(dec) * Math.cos(H)), way: Math.atan2(-Math.cos(dec) * Math.sin(H), Math.sin(dec) * Math.cos(f) - Math.cos(dec) * Math.cos(H) * Math.sin(f)) };
}
const mix = (a, b, t) => a.map((x, i) => x + (b[i] - x) * Math.min(1, Math.max(0, t)));
export function light(date, lat, lng) {
  const s = sun(date, lat, lng), deg = s.up * 180 / Math.PI, day = Math.min(1, Math.max(0, (deg + 5) / 13)), low = Math.max(0, 1 - Math.abs(deg - 1) / 11), night = 1 - day;
  return { deg, day, low, night, dir: [Math.sin(s.way) * Math.cos(s.up), Math.cos(s.way) * Math.cos(s.up), Math.sin(s.up)], sun: mix([1, .55, .28], [1, .94, .84], (deg - 1) / 16), power: Math.max(0, Math.min(1, (deg + 1) / 7)) * 3.4,
    zenith: mix(mix([.012, .018, .045], [.1, .14, .32], day * 1.6), [.17, .36, .72], day), horizon: mix(mix([.035, .038, .07], [.95, .5, .34], low), [.74, .84, .95], day - low * .55), ground: mix([.02, .02, .026], [.2, .2, .2], day) };
}
function skyMap(renderer, lit) {
  const sc = new THREE.Scene(), m = new THREE.ShaderMaterial({ side: THREE.BackSide, uniforms: { a: { value: lit.zenith }, b: { value: lit.horizon }, g: { value: lit.ground }, s: { value: lit.dir }, c: { value: lit.sun }, p: { value: lit.power } },
    vertexShader: 'varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: 'varying vec3 d;uniform vec3 a,b,g,s,c;uniform float p;float h(vec2 q){return fract(sin(dot(q,vec2(41.3,289.1)))*4375.5);}float n(vec2 q){vec2 i=floor(q),f=fract(q);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}void main(){vec3 r=normalize(d);float z=r.z;vec3 k=mix(b,a,pow(clamp(z,0.,1.),.45));if(z>0.){vec2 q=r.xy/(z+.18)*1.7;float f=n(q)*.55+n(q*2.1)*.28+n(q*4.3)*.17;k=mix(k,b*1.25,smoothstep(.48,.8,f)*.75*smoothstep(0.,.25,z));}float e=max(0.,dot(r,normalize(s)));k+=c*p*(pow(e,400.)*8.+pow(e,18.)*.35);gl_FragColor=vec4(mix(g,k,smoothstep(-.02,.015,z)),1.);}' });
  sc.add(new THREE.Mesh(new THREE.SphereGeometry(50, 48, 32), m));
  // a rough street around the bus, only ever seen in reflections
  let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647; for (let i = 0; i < 34; i++) { const a = i / 34 * Math.PI * 2 + rnd() * .1, h = 1.5 + rnd() * 5, t = .55 + rnd() * .5, b = new THREE.Mesh(new THREE.BoxGeometry(2 + rnd() * 4, 1, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(...mix([.03, .03, .045], [.27, .26, .25], lit.day).map(v => v * t)) })); b.position.set(Math.cos(a) * 24, Math.sin(a) * 24, h / 2 - .6); b.rotation.z = a + Math.PI / 2; sc.add(b); if (lit.night > .3 && i % 3 === 0) { const o = new THREE.Mesh(new THREE.SphereGeometry(.35, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 5.5, 2.6) })); o.position.set(Math.cos(a) * 15, Math.sin(a) * 15, 5); sc.add(o); } }
  return bake(renderer, sc);
}
function roomMap(renderer) {
  const sc = new THREE.Scene(), box = new THREE.Mesh(new THREE.BoxGeometry(4, 12, 3), [.42, .42, .55, .55, .5, .16].map(v => new THREE.MeshBasicMaterial({ side: THREE.BackSide, color: new THREE.Color(v, v, v * .98) }))); sc.add(box); for (const s of [-1, 1]) { const m = new THREE.Mesh(new THREE.BoxGeometry(.25, 11, .05), new THREE.MeshBasicMaterial({ color: new THREE.Color(7, 6.8, 6.4) })); m.position.set(s * .8, 0, 1.4); sc.add(m); const w = new THREE.Mesh(new THREE.BoxGeometry(.05, 11, 1.2), new THREE.MeshBasicMaterial({ color: new THREE.Color(.95, 1, 1.05) })); w.position.set(s * 1.9, 0, .3); sc.add(w); } return bake(renderer, sc);
}
function bake(renderer, scene) { const g = new THREE.PMREMGenerator(renderer), t = g.fromScene(scene, .01, .1, 100); g.dispose(); scene.traverse(o => { o.geometry?.dispose(); [].concat(o.material || []).forEach(m => m.dispose()); }); return t; }
const fade = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; };

/* ---------- the scene ---------- */
const MAX = 90;
export function build(renderer) {
  renderer.autoClear = false; renderer.debug.checkShaderErrors = /[?&]debug/.test(location.search);   /* Windows graphics drivers fill the console with harmless notes otherwise */ renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const scene = new THREE.Scene(), tex = panels(), std = o => new THREE.MeshStandardMaterial(o), room = roomMap(renderer).texture;
  const hull = shell(), T = trim(), WH = wheel(), C = cabin(), P = stopPost();
  const weave = fade(128, 128, g => { g.fillStyle = '#23406e'; g.fillRect(0, 0, 128, 128); for (let i = 0; i < 900; i++) { g.fillStyle = ['#2d5088', '#1a3158', '#3a6aa8', '#c98a3a'][i % 13 ? i % 3 : 3]; g.fillRect(Math.random() * 128, Math.random() * 128, 3, 2); } }); weave.wrapS = weave.wrapT = THREE.RepeatWrapping;
  const M = {
    body: new THREE.MeshPhysicalMaterial({ map: tex.paint, roughnessMap: tex.surf, roughness: 1, metalnessMap: tex.surf, metalness: 1, bumpMap: tex.surf, bumpScale: 1.2, clearcoat: .7, clearcoatRoughness: .06, alphaTest: .5 }),
    wrap: new THREE.MeshPhysicalMaterial({ map: tex.wrap, roughness: .3, clearcoat: .7, clearcoatRoughness: .06, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }),
    glass: new THREE.MeshPhysicalMaterial({ map: tex.glass, roughness: .03, metalness: 0, ior: 1.9, transparent: true, depthWrite: false, alphaTest: .02, envMapIntensity: 1.25 }),
    far: std({ map: tex.glass, color: '#10161a', roughness: .05, alphaTest: .02, envMapIntensity: 1.1 }),
    lining: std({ map: tex.paint, vertexColors: true, color: '#d3d6d5', roughness: .75, emissive: '#5b5d5c', emissiveIntensity: .35, side: THREE.BackSide, alphaTest: .5, envMap: room, envMapIntensity: .8 }),
    matte: std({ vertexColors: true, roughness: .62, side: THREE.DoubleSide }), gloss: std({ vertexColors: true, roughness: .28 }), steel: std({ vertexColors: true, roughness: .32, metalness: .9 }), alloy: std({ vertexColors: true, roughness: .34, metalness: .85, side: THREE.DoubleSide }), rubber: std({ vertexColors: true, roughness: .92 }), hole: std({ color: '#050505', roughness: 1 }), mirror: std({ vertexColors: true, roughness: .03, metalness: 1 }),
    white: std({ color: '#dfe6ea', emissive: '#fff1d8', roughness: .15 }), red: new THREE.MeshBasicMaterial({ toneMapped: false }), amberL: new THREE.MeshBasicMaterial({ toneMapped: false }), amberR: new THREE.MeshBasicMaterial({ toneMapped: false }), led: new THREE.MeshBasicMaterial({ toneMapped: false }),
    dark: new THREE.MeshBasicMaterial({ map: fade(64, 256, g => { g.filter = 'blur(7px)'; g.fillStyle = '#000'; g.fillRect(14, 18, 36, 220); }), transparent: true, opacity: .62, depthWrite: false }),
    beam: new THREE.MeshBasicMaterial({ map: fade(128, 256, g => { g.scale(1, 2.4); const q = g.createRadialGradient(64, 62, 2, 64, 54, 50); q.addColorStop(0, 'rgba(255,238,205,.7)'); q.addColorStop(.45, 'rgba(255,232,190,.25)'); q.addColorStop(1, 'rgba(255,230,180,0)'); g.fillStyle = q; g.fillRect(0, 0, 128, 107); }), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })
  };
  const inside = { matte: std({ vertexColors: true, roughness: .7, envMap: room, envMapIntensity: .95 }), gloss: std({ vertexColors: true, roughness: .3, envMap: room }), steel: std({ vertexColors: true, roughness: .35, metalness: .85, envMap: room }), floor: std({ vertexColors: true, roughness: .55, envMap: room, envMapIntensity: .7 }), fabric: std({ map: weave, roughness: .95, envMap: room }), cloth: std({ vertexColors: true, roughness: .9, envMap: room }), skin: std({ vertexColors: true, roughness: .55, envMap: room }), mirror: std({ vertexColors: true, roughness: .04, metalness: 1, envMap: room }), clear: std({ vertexColors: true, roughness: .04, transparent: true, opacity: .13, depthWrite: false, envMap: room }), screen: new THREE.MeshBasicMaterial({ vertexColors: true }), glow: new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }), next: new THREE.MeshBasicMaterial({ toneMapped: false }) };
  // Reflections stay at full strength on see-through glass.
  M.glass.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', 'vec3 shine=totalSpecular;float a0=diffuseColor.a*opacity,a1=clamp(a0+max(shine.r,max(shine.g,shine.b)),0.,1.);gl_FragColor=vec4((totalDiffuse*a0+shine)/max(a1,.001),a1);'); };
  Object.assign(M, { pane: new THREE.MeshPhysicalMaterial({ color: '#d5ecec', roughness: .03, ior: 1.7, transparent: true, opacity: .25, depthWrite: false, side: THREE.DoubleSide, envMapIntensity: 1.1 }), roof: new THREE.MeshPhysicalMaterial({ color: '#9fc7cb', roughness: .12, ior: 1.6, transparent: true, opacity: .42, depthWrite: false, side: THREE.DoubleSide }), stone: std({ vertexColors: true, roughness: .95 }), wood: std({ vertexColors: true, roughness: .6 }), pool: new THREE.MeshBasicMaterial({ map: fade(128, 128, g => { const q = g.createRadialGradient(64, 64, 4, 64, 64, 62); q.addColorStop(0, 'rgba(255,236,200,.95)'); q.addColorStop(.55, 'rgba(255,230,190,.5)'); q.addColorStop(1, 'rgba(255,228,180,0)'); g.fillStyle = q; g.fillRect(0, 0, 128, 128); }), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }), light: new THREE.MeshBasicMaterial({ color: '#fff4da', toneMapped: false }), heat: new THREE.MeshBasicMaterial({ color: '#ff7a3a', toneMapped: false }), poster: new THREE.MeshBasicMaterial({ map: poster() }) });
  M.pane.onBeforeCompile = M.roof.onBeforeCompile = M.glass.onBeforeCompile;
  M.lining.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', 'diffuseColor.a*=texture2D(map,vMapUv).a;'); };
  const many = (g, m, n = MAX, cast = true, order = 0) => { const o = new THREE.InstancedMesh(g, m, n); o.frustumCulled = false; o.castShadow = cast; o.receiveShadow = cast; o.renderOrder = order; o.count = 0; o.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(o); return o; };
  const flat = (w, h, y, z) => new THREE.PlaneGeometry(w, h).translate(0, y, z);
  const outer = [many(hull, M.body), many(hull, M.wrap, MAX, false, 1)], fine = Object.entries(T).map(([k, g]) => many(g, M[k], 30)), coarse = Object.entries(plain()).map(([k, g]) => many(g, M[k], MAX, false)), paintOver = outer[1], glassNear = many(hull, M.glass, 30, false, 4), glassFar = many(hull, M.far, MAX, false), blob = many(flat(4.2, 14.4, 0, .025), M.dark, MAX, false, -2), beam = many(flat(7, 16, 14, .03), M.beam, MAX, false, -1), wheels = Object.entries(WH).map(([k, g]) => many(g, M[k], 120)), inner = [many(shell(.985), M.lining, 30, false), ...Object.entries(C).map(([k, g]) => many(g, inside[k], 30, k !== 'glow' && k !== 'clear' && k !== 'next', k === 'clear' ? 2 : 0))];
  for (const o of inner) if (o.material === inside.next) inner.next = o;
  const posts = Object.entries(P).map(([k, g]) => many(g, M[k], 60)), faces = many(new THREE.PlaneGeometry(.42, .59).rotateX(Math.PI / 2), std({ map: stopFace(), roughness: .35, side: THREE.DoubleSide }), 120, false);
  const huts = [4.65, 9.3].map(len => ({ len, n: 0, parts: Object.entries(shelter(len)).map(([k, g]) => many(g, M[k], 24, !['pane', 'roof', 'light', 'poster', 'heat', 'pool'].includes(k), k === 'pane' || k === 'roof' ? 3 : 0)) })), tiles = [], flip = new THREE.Matrix4();
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(70, 70), new THREE.ShadowMaterial({ opacity: .5, depthWrite: false })); ground.receiveShadow = true; ground.renderOrder = -1; ground.position.z = .02; scene.add(ground);
  const sunLight = new THREE.DirectionalLight('#fff', 3); sunLight.castShadow = true; sunLight.shadow.mapSize.set(2048, 2048); Object.assign(sunLight.shadow.camera, { left: -17, right: 17, top: 17, bottom: -17, near: 1, far: 140 }); sunLight.shadow.bias = -.0004; sunLight.shadow.normalBias = .025; sunLight.shadow.radius = 3; scene.add(sunLight, sunLight.target);
  // Brake lights glow when a bus slows or waits; its signals show which way it is turning.
  const lamps = [...fine.map(o => [o, true]), ...coarse.map(o => [o, false])].filter(([o]) => [M.red, M.amberL, M.amberR].includes(o.material));
  const lamp = (b, i, full) => { const beat = performance.now() % 720 < 380; for (const [o, f] of lamps) if (f === full) o.setColorAt(i, col.set(o.material === M.red ? (b.brake ? '#ff2a1c' : '#6d0f0a') : beat && (b.signal === 'both' || b.signal === (o.material === M.amberL ? 'left' : 'right')) ? '#ffb62e' : '#7a430a')); };
  const SG = { front: signFront(-.93, .93, 2.54, 2.84, .012), side: flat(1.1, .17, 0, 0), back: flat(.92, .27, 0, 0) }; SG.side.rotateX(Math.PI / 2).rotateZ(Math.PI / 2).translate(W - .018, 3.32, 2.36); SG.back.rotateX(Math.PI / 2).translate(0, -L - .012, 2.525);
  const plates = [], spare = []; let env = null, when = 0; const spun = new Map(), m = new THREE.Matrix4(), base = new THREE.Matrix4(), t = new THREE.Matrix4(), col = new THREE.Color(), q = new THREE.Quaternion(), Zup = V(0, 0, 1);
  const pose = (o, b) => o.compose(V(b.x, b.y, 0), q.setFromAxisAngle(Zup, -b.h * Math.PI / 180), V(b.k || 1, b.k || 1, b.k || 1));

  function relight(date, lat, lng) {
    if (Math.abs(date - when) < 240000) return; when = +date; const lit = light(+date, lat, lng), old = env; env = skyMap(renderer, lit); scene.environment = env.texture; old?.dispose(); api.lit = lit;
    scene.environmentIntensity = .85 + lit.night * 1.5; const moon = lit.power < .15; sunLight.color.setRGB(...(moon ? [.55, .66, 1] : lit.sun)); sunLight.intensity = moon ? .35 : lit.power; sunLight.dir = moon ? V(.35, -.4, .8).normalize() : V(...lit.dir).setZ(Math.max(.13, lit.dir[2])).normalize(); ground.material.opacity = moon ? .28 : .3 + lit.day * .22;
    M.white.emissiveIntensity = 1.3 + lit.night * 5; M.dark.opacity = .4 + lit.day * .25; beam.visible = lit.night > .35; M.beam.opacity = lit.night * .8; M.pool.opacity = lit.night * .55; for (const k in inside) if (inside[k].envMap) inside[k].envMapIntensity = .95 + lit.night * .9; M.lining.envMapIntensity = .8 + lit.night; renderer.toneMappingExposure = 1;
  }
  // buses: { x, y (metres from the focus), h, k, c, r, line, id }; rich: life size, with interiors and shadows
  function set(buses, stops, me, rich, focus) {
    const list = me ? [me, ...buses] : buses; let n = 0, near = 0, far = 0, w = 0, s = 0; const now = performance.now();
    for (const b of list) {
      if (n >= MAX) break; pose(base, b); const full = rich && Math.hypot(b.x - focus.x, b.y - focus.y) < 110 && near < (api.ease > 1 ? 1 : 30); outer.forEach(o => o.setMatrixAt(n, base)); blob.setMatrixAt(n, base); beam.setMatrixAt(n, base); paintOver.setColorAt(n, col.set(b.c || '#8b9396'));
      let a = spun.get(b.id); if (!a) spun.set(b.id, a = { r: 0 }); if (a.gx != null) { const d = Math.hypot(b.gx - a.gx, b.gy - a.gy); if (d < 30) a.r += d / WHEEL; } a.gx = b.gx; a.gy = b.gy; a.t = now;
      if (full) for (const x of [-1, 1]) for (const y of [FRONT_AXLE, REAR_AXLE]) { t.makeRotationX(-a.r); if (y > 0) t.premultiply(m.makeRotationZ(-(b.wheel || 0) * Math.PI / 180)); t.setPosition(x * 1.1, y, WHEEL); m.multiplyMatrices(base, t); wheels.forEach(o => o.setMatrixAt(w, m)); w++; }
      if (full) { glassNear.setMatrixAt(near, base); inner.forEach(o => o.setMatrixAt(near, base)); fine.forEach(o => o.setMatrixAt(near, base)); lamp(b, near, true); near++; } else { glassFar.setMatrixAt(far, base); coarse.forEach(o => o.setMatrixAt(far, base)); lamp(b, far, false); far++; }
      if ((full || !rich && (b.k || 1) < 6) && s < 120) for (const [k, text, cols, rows] of [['front', `${b.r ? b.r + '  ' : ''}${b.line || 'Not in service'}`, 160, 24], ['side', `${b.r ? b.r + ' ' : ''}${b.line || ''}`, 112, 16], ['back', b.r || '-', 56, 16]]) { const p = plates[s] ||= (() => { const o = new THREE.Mesh(SG.front, M.led.clone()); o.matrixAutoUpdate = false; o.frustumCulled = false; scene.add(o); return o; })(); p.geometry = SG[k]; const map = led(text, cols, rows); if (p.material.map !== map) { p.material.map = map; p.material.needsUpdate = true; } p.matrix.copy(base); p.matrixWorldNeedsUpdate = true; p.visible = true; s++; }
      n++;
    }
    for (let i = s; i < plates.length; i++) plates[i].visible = false; if (spun.size > 400) for (const [k, a] of spun) if (now - a.t > 60000) spun.delete(k);
    const put = (o, c) => { o.count = c; o.instanceMatrix.needsUpdate = true; if (o.instanceColor) o.instanceColor.needsUpdate = true; }; [...outer, blob, beam].forEach(o => put(o, n)); wheels.forEach(o => put(o, w)); put(glassNear, near); inner.forEach(o => put(o, near)); fine.forEach(o => put(o, near)); put(glassFar, far); coarse.forEach(o => put(o, far));
    let p = 0; for (const b of stops) { if (p >= 60) break; pose(base, b); posts.forEach(o => o.setMatrixAt(p, base)); for (const e of [0, 1]) { t.makeRotationZ(Math.PI / 2 * (e ? -1 : 1)).setPosition(e ? -.032 : .032, .27, 2.6); faces.setMatrixAt(p * 2 + e, m.multiplyMatrices(base, t)); } p++; } posts.forEach(o => put(o, p)); put(faces, p * 2);
    // glass shelters at the busy stops, each with its name and the next departures
    huts.forEach(h => h.n = 0); let q2 = 0; for (const b of stops) {
      const hut = huts[b.big - 1]; if (!hut || hut.n >= 24) continue; pose(base, b); const side = b.side < 0 ? -1 : 1; m.multiplyMatrices(base, side < 0 ? flip.makeTranslation(0, -hut.len - 2, 0) : flip.identity()); hut.parts.forEach(o => o.setMatrixAt(hut.n, m)); hut.n++;
      if (q2 < 24) for (const [map, w, h, x, z] of [[board(b.name, hut.len), hut.len + .08, .33, .115, 2.76], ...(b.board ? [[led(b.board, 132, 16), 1.28, .155, 1.232, 2.32]] : [])]) { const o = tiles[q2] ||= (() => { const n = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(Math.PI / 2).rotateZ(-Math.PI / 2), new THREE.MeshBasicMaterial({ toneMapped: false })); n.matrixAutoUpdate = false; n.frustumCulled = false; scene.add(n); return n; })(); if (o.material.map !== map) { o.material.map = map; o.material.needsUpdate = true; } o.matrix.copy(m).multiply(t.makeScale(1, w, h).setPosition(x, 1 + hut.len / 2, z)); o.matrixWorldNeedsUpdate = true; o.visible = true; q2++; }
    }
    for (let i = q2; i < tiles.length; i++) tiles[i].visible = false; huts.forEach(h => h.parts.forEach(o => put(o, h.n)));
    sunLight.target.position.set(focus.x, focus.y, 0); sunLight.position.copy(sunLight.dir || V(.4, -.5, .7)).multiplyScalar(60).add(sunLight.target.position); ground.position.set(focus.x, focus.y, .02); sunLight.castShadow = ground.visible = rich && !api.ease;
    if (me) { inside.next.map = led(me.next || me.line || '', 166, 16); inside.next.needsUpdate ||= !inside.next.seen; inside.next.seen = true; }
    M.glass.opacity = me ? .45 : 1; glassNear.renderOrder = me ? 1 : 4;
  }
  const api = { scene, relight, set, lit: null, ease: 0, dispose() { scene.traverse(o => { o.geometry?.dispose(); }); env?.dispose(); } };
  return api;
}

/* ---------- inside the map ---------- */
export function create(map, gl) {
  const canvas = map.getCanvas(), renderer = new THREE.WebGLRenderer({ canvas, context: gl, antialias: true }); const S = build(renderer), cam = new THREE.PerspectiveCamera(); cam.matrixAutoUpdate = cam.matrixWorldAutoUpdate = false;
  const mul = (a, b) => { const o = new Array(16).fill(0); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]; return o; };
  // Split the map's combined matrix into a camera position, a direction and a lens, which reflections and light need.
  function aim(main, at, close) {
    const u = at.meterInMercatorCoordinateUnits(), M = mul(main, [u, 0, 0, 0, 0, -u, 0, 0, 0, 0, u, 0, at.x, at.y, 0, 1]), row = i => V(M[i], M[4 + i], M[8 + i]), X = row(0), Y = row(1), F = row(3), d = [M[12], M[13], M[15]];
    const c1 = Y.clone().cross(F), c2 = F.clone().cross(X), c3 = X.clone().cross(Y), det = X.dot(c1), eye = c1.multiplyScalar(-d[0]).add(c2.multiplyScalar(-d[1])).add(c3.multiplyScalar(-d[2])).divideScalar(det), ws = F.length(), back = F.clone().divideScalar(-ws), up = Y.clone().addScaledVector(back, -Y.dot(back)).normalize(), right = up.clone().cross(back);
    cam.matrixWorld.makeBasis(right, up, back).setPosition(eye); cam.matrixWorldInverse.copy(cam.matrixWorld).invert(); const P = mul(M, cam.matrixWorld.elements).map(v => v / ws);
    if (close) { const n = .06, f = 400; P[2] = P[6] = 0; P[10] = -(f + n) / (f - n); P[14] = -2 * f * n / (f - n); }
    cam.projectionMatrix.fromArray(P); cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert(); return ws;
  }
  let last = 0, pace = 16, seen = 0;                                                                                // on slow devices, drop shadows first and then the other buses' interiors
  return {
    get lit() { return S.lit; },
    render(layer, args) {
      const { buses, stops, cabin, focus } = layer; if (!focus || !(buses.length || stops.length || cabin)) return; const at = maplibregl.MercatorCoordinate.fromLngLat(focus), u = at.meterInMercatorCoordinateUnits();
      const local = t => { const p = maplibregl.MercatorCoordinate.fromLngLat([t.lng, t.lat]); return { ...t, x: (p.x - at.x) / u, y: (at.y - p.y) / u, gx: p.x / u, gy: p.y / u }; };
      const t = performance.now(), gap = t - last; last = t; if (layer.rich && gap < 1500) { pace += (gap - pace) * .08; if (++seen > 40 && pace > 55 && S.ease < 2) { S.ease++; seen = 0; pace = 30; } }
      renderer.resetState(); renderer.setPixelRatio(1); renderer.setViewport(0, 0, canvas.width, canvas.height); S.relight(layer.when ? layer.when() : Date.now(), focus[1], focus[0]); renderer.resetState();
      aim(args.defaultProjectionData.mainMatrix, at, !!cabin); S.set(buses.map(local), stops.map(local), cabin && local(cabin), layer.rich, { x: 0, y: 0 });
      if (cabin) { gl.depthMask(true); gl.clearDepth(1); gl.clear(gl.DEPTH_BUFFER_BIT); renderer.resetState(); }
      renderer.render(S.scene, cam); renderer.resetState();
    }
  };
}
