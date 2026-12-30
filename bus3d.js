/* Draws the buses, a bus interior and stop signs as real 3D models inside the map, in metres: x right, y forward, z up. */
(function () {
  const BODY = [-1, 0, 0], hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
  const DARK = hex('#15121f'), GLASS = hex('#2c2850'), TRIM = hex('#e9e5f7'), TYRE = hex('#0c0a14'), HUB = hex('#a9a3c4'), LAMP = hex('#fff3d0'), TAIL = hex('#ff3b30'), LED = hex('#ffb347'), POLE = hex('#ffc93c'), SEAT = hex('#5b4fa8'), SEAT2 = hex('#6f62c4'), FLOOR = hex('#3a3557'), WALL = hex('#cfc8e6'), CORAL = hex('#ff8d6e');
  const FONT = ['01110100011001110101110011000101110', '00100011000010000100001000010001110', '01110100010000100010001000100011111', '11111000100010000010000011000101110', '00010001100101010010111110001000010', '11111100001111000001000011000101110', '00110010001000011110100011000101110', '11111000010001000100010000100001000', '01110100011000101110100011000101110', '01110100011000101111000010001001100'];

  // Triangles with a normal, colour and glow per corner.
  function mesh() {
    const v = [];
    const tri = (a, b, c, n, col, glow) => { for (const p of [a, b, c]) v.push(...p, ...n, ...col, glow); };
    const face = (pts, col, glow = 0) => {
      const [a, b, c] = pts, u = b.map((x, i) => x - a[i]), w = c.map((x, i) => x - a[i]), n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], L = Math.hypot(...n) || 1;
      for (let i = 1; i < pts.length - 1; i++) tri(pts[0], pts[i], pts[i + 1], n.map(x => x / L), col, glow);
    };
    const box = (x0, x1, y0, y1, z0, z1, col, glow = 0) => {
      face([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], col, glow); face([[x1, y1, z0], [x0, y1, z0], [x0, y1, z1], [x1, y1, z1]], col, glow);
      face([[x0, y1, z0], [x0, y0, z0], [x0, y0, z1], [x0, y1, z1]], col, glow); face([[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]], col, glow);
      face([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], col, glow); face([[x0, y1, z0], [x1, y1, z0], [x1, y0, z0], [x0, y0, z0]], col, glow);
    };
    // A cross-section pulled along the bus.
    const pull = (pts, y0, y1, col) => { for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; face([[a[0], y1, a[1]], [a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]]], col); } face(pts.map(p => [p[0], y0, p[1]]), col); face([...pts].reverse().map(p => [p[0], y1, p[1]]), col); };
    const wheel = (x0, x1, y, r) => { const N = 16, at = (i, k = r) => [Math.cos(i / N * 2 * Math.PI) * k + y, Math.sin(i / N * 2 * Math.PI) * k + r]; for (let i = 0; i < N; i++) { const a = at(i), b = at(i + 1); face([[x0, ...a], [x0, ...b], [x1, ...b], [x1, ...a]], TYRE); } for (const x of [x0, x1]) { const s = x === (Math.abs(x0) > Math.abs(x1) ? x0 : x1); face(Array.from({ length: N }, (_, i) => [x, ...at(i)]), TYRE); if (s) face(Array.from({ length: N }, (_, i) => { const p = at(i, r * .55); return [x * 1.006, p[0], p[1] + r * .45 - r * .45]; }), HUB); } };
    return { v, face, box, pull, wheel };
  }
  // The route number as lit dots. dir 1 reads from the front, -1 from the back.
  function sign(m, text, y, z, px, dir) {
    const s = text.replace(/\D/g, ''), w = s.length * 6 - 1;
    [...s].forEach((ch, n) => [...FONT[ch]].forEach((on, i) => { if (on === '1') { const col = n * 6 + i % 5, row = Math.floor(i / 5), x = dir * (w / 2 - col - .5) * px, zz = z + (3 - row) * px, q = px * .42; m.box(x - q, x + q, y - .012, y + .012, zz - q, zz + q, LED, 1); } }));
  }
  function outside(route) {
    const m = mesh(), W = 1.27, L = 6.1;
    m.pull([[-W, .34], [W, .34], [W, 2.75], [W - .1, 2.98], [W - .32, 3.1], [-W + .32, 3.1], [-W + .1, 2.98], [-W, 2.75]], -L, L, BODY);
    m.box(-W - .01, W + .01, -L - .01, L + .01, .3, .46, DARK);                                                    // skirt
    for (const s of [-1, 1]) {
      const x = s * (W + .012), a = Math.min(x, x - s * .02), b = Math.max(x, x - s * .02);
      m.box(a, b, -5.7, 5.5, 1.28, 2.5, GLASS); for (let y = -4.2; y < 5; y += 1.55) m.box(Math.min(x, x + s * .008), Math.max(x, x + s * .008), y - .05, y + .05, 1.28, 2.5, BODY);
      m.box(a, b, -5.9, 5.9, .92, 1.04, TRIM);
      for (const y of [-3.35, 3.7]) { m.box(Math.min(x, x + s * .006), Math.max(x, x + s * .006), y - .62, y + .62, .3, 1.02, DARK); m.wheel(s * (W - .3), s * (W + .03), y, .48); }
      m.box(s * 1.2 - .12, s * 1.2 + .12, L + .2, L + .3, 1.95, 2.35, DARK); m.box(s * 1.2 - .03, s * 1.2 + .03, L - .1, L + .22, 2.3, 2.36, DARK);   // mirrors
    }
    for (const y of [4.95, -.6]) { m.box(W + .014, W + .03, y - .6, y + .6, .45, 2.5, GLASS); m.box(W + .03, W + .036, y - .025, y + .025, .45, 2.5, TRIM); }            // doors, on the curb side
    m.box(-1.14, 1.14, L, L + .03, 1.05, 2.38, GLASS); m.box(-.02, .02, L + .03, L + .04, 1.05, 2.38, DARK);        // windscreen
    m.box(-1.05, 1.05, L, L + .03, 2.46, 2.95, DARK); sign(m, route, L + .045, 2.705, .058, 1);
    for (const s of [-1, 1]) { m.box(s * .92 - .17, s * .92 + .17, L, L + .05, .66, .86, LAMP, 1); m.box(s * .6 - .08, s * .6 + .08, L, L + .04, .7, .82, TRIM, .5); m.box(s * 1.08 - .09, s * 1.08 + .09, -L - .04, -L, .7, 1.1, TAIL, 1); m.box(s * .8 - .1, s * .8 + .1, L, L + .02, 3, 3.05, LED, 1); }
    m.box(-.5, .5, L, L + .035, .58, .7, DARK); m.box(-.95, .95, -L - .03, -L, 1.5, 2.35, GLASS); m.box(-.5, .5, -L - .035, -L, 2.45, 2.92, DARK); sign(m, route, -L - .045, 2.685, .05, -1);
    m.box(-.7, .7, -4.9, -2.4, 3.08, 3.32, TRIM); m.box(-.55, .55, 1, 2.6, 3.08, 3.24, TRIM);                        // rooftop units
    return m.v;
  }
  function inside() {
    const m = mesh(), W = 1.22, L = 6;
    m.box(-W, W, -L, L, .26, .34, FLOOR); m.box(-.32, .32, -L, 4.6, .34, .345, hex('#4a4470')); m.box(-W, W, -L, L, 2.84, 2.94, WALL);
    for (const s of [-1, 1]) {
      const a = s < 0 ? -W - .06 : W, b = s < 0 ? -W : W + .06;
      m.box(a, b, -L, s > 0 ? 4.3 : L, .3, 1.2, WALL); m.box(a, b, -L, L, 2.44, 2.9, WALL); for (let y = -5.7; y < 6; y += 1.55) m.box(a, b, y - .05, y + .05, 1.2, 2.44, DARK);
      m.box(s * .72 - .05, s * .72 + .05, -5.6, 5, 2.825, 2.84, LAMP, 1);                                            // ceiling lights
      m.box(s * .46 - .016, s * .46 + .016, -5.3, 4, 2.2, 2.232, POLE); for (let y = -4.6; y < 4.2; y += 1.7) m.box(s * .46 - .016, s * .46 + .016, y - .016, y + .016, .34, 2.84, POLE);
      for (let y = -5.3; y < 3.2; y += .86) { if (s > 0 && y > -1.5 && y < .2) continue; const c = Math.round(y / .86) % 2 ? SEAT : SEAT2; m.box(s * .82 - .36, s * .82 + .36, y, y + .44, .74, .84, c); m.box(s * .82 - .36, s * .82 + .36, y - .07, y + .02, .8, 1.42, c); m.box(s * .82 - .3, s * .82 + .3, y - .08, y - .07, 1.3, 1.38, POLE); m.box(s * .9 - .05, s * .9 + .05, y + .1, y + .3, .34, .74, DARK); }
    }
    m.box(-W, W, -L - .06, -L, .3, 2.9, WALL);
    m.box(-W, W, L - .1, L, .3, 1.08, DARK); m.box(-W, W, L - .14, L, 2.42, 2.9, DARK); m.box(-W - .02, -W + .1, L - .14, L, 1, 2.5, DARK); m.box(W - .1, W + .02, L - .14, L, 1, 2.5, DARK); m.box(-.02, .02, L - .05, L, 1.08, 2.42, DARK); // windscreen frame
    m.box(-1.16, -.12, 5.35, L - .1, .9, 1.12, hex('#262138')); m.box(-.98, -.32, 5.34, 5.36, .98, 1.08, hex('#8fe0c8'), 1);       // dashboard
    m.box(.35, .39, 4.25, 4.29, .34, 2.84, POLE); m.box(.5, .74, 4.75, 5, .34, 1.28, hex('#4b4378')); m.box(.52, .72, 4.74, 4.752, 1.06, 1.22, hex('#8fe0c8'), 1); // farebox
    m.box(-1.18, -.1, 4.02, 4.06, .34, 1.3, hex('#58508a'));                                                     // screen behind the driver
    m.box(-.96, -.36, 4.2, 4.72, .7, .84, SEAT); m.box(-.96, -.36, 4.12, 4.24, .8, 1.5, SEAT); m.box(-.88, -.44, 4.3, 4.52, .84, 1.5, hex('#28406e')); m.box(-.77, -.55, 4.3, 4.52, 1.54, 1.8, hex('#b98262')); m.box(-.79, -.53, 4.28, 4.56, 1.74, 1.86, hex('#1c2c50'));
    for (const s of [-1, 1]) m.box(-.66 + s * .26 - .05, -.66 + s * .26 + .05, 4.5, 5.02, 1.24, 1.34, hex('#28406e'));
    const N = 18; for (let i = 0; i < N; i++) { const p = k => { const a = k / N * 2 * Math.PI; return [-.66 + Math.cos(a) * .27, 5.1 + Math.sin(a) * .1, 1.28 + Math.sin(a) * .2]; }, a = p(i), b = p(i + 1), t = .022; m.face([[a[0], a[1] - t, a[2] - t], [b[0], b[1] - t, b[2] - t], [b[0], b[1] + t, b[2] + t], [a[0], a[1] + t, a[2] + t]], TYRE); m.face([[a[0] - t, a[1], a[2] + t], [b[0] - t, b[1], b[2] + t], [b[0] + t, b[1], b[2] - t], [a[0] + t, a[1], a[2] - t]], TYRE); }
    return m.v;
  }
  function stopSign() { const m = mesh(); m.box(-.05, .05, -.05, .05, 0, 2.7, TRIM); m.box(-.42, .42, -.04, .04, 2.2, 3.05, TRIM); for (const y of [-.05, .05]) m.box(-.35, .35, y - .01, y + .01, 2.27, 2.98, CORAL, .6); for (const y of [-.065, .065]) { m.box(-.2, .2, y - .01, y + .01, 2.45, 2.82, TRIM, .7); } return m.v; }

  window.Bus3D = function () {
    let gl, prog, loc, ready = false; const store = {};
    const buf = (key, make) => store[key] ||= (() => { const v = new Float32Array(make()), b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, v, gl.STATIC_DRAW); return { b, n: v.length / 10 }; })();
    const shader = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
    const mul = (a, b) => { const o = new Array(16).fill(0); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]; return o; };
    function draw(main, thing, key, make) {
      const M = maplibregl.MercatorCoordinate.fromLngLat([thing.lng, thing.lat]), s = M.meterInMercatorCoordinateUnits() * (thing.k || 1), a = thing.h * Math.PI / 180, c = Math.cos(a), n = Math.sin(a), g = buf(key, make);
      gl.uniformMatrix4fv(loc.m, false, new Float32Array(mul(main, [c * s, n * s, 0, 0, n * s, -c * s, 0, 0, 0, 0, s, 0, M.x, M.y, 0, 1])));
      const E = -.55, N = -.35; gl.uniform3f(loc.sun, E * c - N * n, E * n + N * c, .76); gl.uniform3fv(loc.body, thing.rgb ||= hex(thing.c || '#ffffff'));
      gl.bindBuffer(gl.ARRAY_BUFFER, g.b); for (const [at, size, off] of [[loc.p, 3, 0], [loc.n, 3, 12], [loc.c, 4, 24]]) { gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, size, gl.FLOAT, false, 40, off); }
      gl.drawArrays(gl.TRIANGLES, 0, g.n);
    }
    const layer = {
      id: 'bodies', type: 'custom', renderingMode: '3d', buses: [], stops: [], cabin: null,
      onAdd(map, g) {
        gl = g; for (const k in store) delete store[k]; prog = gl.createProgram();
        gl.attachShader(prog, shader(gl.VERTEX_SHADER, 'attribute vec3 p,n;attribute vec4 c;uniform mat4 m;uniform vec3 sun,body;varying vec3 v;void main(){gl_Position=m*vec4(p,1.);vec3 b=c.r<0.?body:c.rgb;float l=.74+.42*max(0.,dot(n,normalize(sun)))+.12*n.z;v=mix(b*l*vec3(1.04,.97,.98),b,c.a);}'));
        gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, 'precision mediump float;varying vec3 v;void main(){gl_FragColor=vec4(v,1.);}')); gl.linkProgram(prog);
        loc = { p: gl.getAttribLocation(prog, 'p'), n: gl.getAttribLocation(prog, 'n'), c: gl.getAttribLocation(prog, 'c'), m: gl.getUniformLocation(prog, 'm'), sun: gl.getUniformLocation(prog, 'sun'), body: gl.getUniformLocation(prog, 'body') }; ready = true;
      },
      onRemove() { ready = false; },
      render(g, args) {
        if (!ready || !(this.buses.length || this.stops.length || this.cabin)) return; const main = args.defaultProjectionData.mainMatrix;
        if (gl.bindVertexArray) gl.bindVertexArray(null); gl.useProgram(prog); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); gl.disable(gl.STENCIL_TEST);
        for (const s of this.stops) draw(main, s, 'stop', stopSign);
        for (const b of this.buses) draw(main, b, 'bus' + b.r, () => outside(b.r));
        if (this.cabin) { gl.depthRange(0, 1); gl.clear(gl.DEPTH_BUFFER_BIT); draw(main, this.cabin, 'cabin', inside); }   // the cabin is always nearest
      }
    };
    return layer;
  };
})();
