/* Pick-up Run: a small driving game for the wait. Collect riders, dodge snow, and pull into the right lane at each stop.
   It is drawn on a plain canvas so it is light on a phone's battery, and it hands the player back when the real bus is close. */
const read = () => { try { return +localStorage.getItem('run-best') || 0; } catch { return 0; } }, store = v => { try { localStorage.setItem('run-best', v); } catch {} };
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function start(root, opt) {
  root.innerHTML = '<canvas></canvas><div class="g-top"><button data-g="close" aria-label="Close game">×</button><div class="g-due" role="status"></div><div class="g-score"></div></div><div class="g-say" aria-live="polite"></div><div class="g-card"></div>'; root.hidden = false;
  const cv = root.querySelector('canvas'), g = cv.getContext('2d'), dueEl = root.querySelector('.g-due'), scoreEl = root.querySelector('.g-score'), sayEl = root.querySelector('.g-say'), card = root.querySelector('.g-card'), before = document.activeElement;
  let W, H, state = 'ready', things, lane, x, lives, score, run, dist, speed, row, gate, stopNo, shake, floats, warned = false, last = 0, id = 0, over = 0;
  const size = () => { const r = Math.min(2, devicePixelRatio || 1); W = innerWidth; H = innerHeight; cv.width = W * r; cv.height = H * r; g.setTransform(r, 0, 0, r, 0, 0); };
  const reset = () => { things = []; lane = 0; x = 0; lives = 3; score = 0; run = 0; dist = 0; speed = .34; row = .5; gate = 9; stopNo = 0; shake = 0; floats = []; over = 0; };
  const say = (t, ms = 1300) => { sayEl.textContent = t; clearTimeout(say.t); say.t = setTimeout(() => sayEl.textContent = '', ms); };
  const show = html => { card.innerHTML = html; card.hidden = false; card.querySelector('.act')?.focus({ preventScroll: true }); }, hide = () => { card.hidden = true; };
  const due = () => { const d = opt.due(); dueEl.hidden = !d; if (d) { const h = `Route ${esc(d.route)}<b>${d.min < 1 ? 'Now' : Math.floor(d.min) + ' min'}</b>`; if (dueEl.innerHTML !== h) dueEl.innerHTML = h; dueEl.classList.toggle('soon', d.min < 2); } return d; };
  const tally = () => { const h = `${score}<small>${lives > 0 ? '●'.repeat(lives) + '○'.repeat(3 - lives) : ''}</small>`; if (scoreEl.innerHTML !== h) { scoreEl.innerHTML = h; scoreEl.setAttribute('aria-label', `${score} points, ${lives} of 3 chances left`); } };

  function ready() {
    state = 'ready'; show(`<h2>Pick-up Run</h2><p>Drive route ${esc(opt.route)} while you wait.</p><ul><li>Tap or swipe left and right to change lanes. Arrow keys work too.</li><li>Collect riders. Dodge snow and potholes.</li><li>Be in the right lane at each stop for 5 extra points.</li></ul><button class="act" data-g="go">Start driving</button>`);
  }
  function go() { reset(); state = 'run'; hide(); last = performance.now(); tally(); say(opt.stops[0] ? `First stop: ${opt.stops[0]}` : 'Go!', 1800); }
  function pause(title, text) { if (state !== 'run') return; state = 'pause'; show(`<h2>${title}</h2><p>${text}</p><button class="act" data-g="on">Keep playing</button><button class="act alt" data-g="close">Back to the map</button>`); }
  function end() {
    state = 'end'; const best = read(), fresh = score > best; if (fresh) store(score);
    show(`<h2>${fresh && score ? 'New best!' : 'End of the line'}</h2><div class="big">${score}</div><p>${fresh ? best ? `You beat your old best of ${best}.` : 'That is the one to beat.' : `Your best is ${best}.`} You passed ${stopNo} stop${stopNo === 1 ? '' : 's'}.</p><button class="act" data-g="go">Drive again</button><button class="act alt" data-g="share">Share score</button><button class="act alt" data-g="close">Back to the map</button>`);
  }
  function close() { cancelAnimationFrame(id); clearInterval(tick); off.forEach(f => f()); root.hidden = true; root.innerHTML = ''; before?.focus?.(); opt.done(); }
  async function share() { const text = `I scored ${score} driving route ${opt.route} in Pick-up Run while waiting for my bus in ${opt.city}.`; try { if (navigator.share) await navigator.share({ text, url: opt.link }); else { await navigator.clipboard.writeText(`${text} ${opt.link}`); say('Copied. Paste it anywhere.', 2200); } } catch {} }

  // The real bus comes first: one warning when it is close, and the game stops when it arrives.
  const tick = setInterval(() => {
    const d = due(); if (!d) return;
    if (d.min < .4) { if (state === 'run') { const s = score; if (s > read()) store(s); } if (state !== 'gone') { state = 'gone'; navigator.vibrate?.([200, 100, 200]); show(`<h2>Your bus is here</h2><p>Route ${esc(d.route)} is arriving at ${esc(d.stop)}. Look up and wave!</p><button class="act" data-g="close">Show my bus</button>`); } }
    else if (d.min < 2 && !warned) { warned = true; if (state === 'run') { navigator.vibrate?.(200); pause('Time to look up', `Route ${esc(d.route)} is about ${Math.max(1, Math.floor(d.min))} min from ${esc(d.stop)}.`); } }
  }, 500);

  const steer = n => { if (state === 'run') lane = Math.max(-1, Math.min(1, lane + n)); };
  let sx = null, moved = false; const off = [], on = (el, ev, f, o) => { el.addEventListener(ev, f, o); off.push(() => el.removeEventListener(ev, f, o)); };
  on(root, 'click', e => { const k = e.target.closest('[data-g]')?.dataset.g; if (k === 'close') close(); else if (k === 'go') go(); else if (k === 'on') { state = 'run'; hide(); last = performance.now(); } else if (k === 'share') share(); });
  on(cv, 'pointerdown', e => { sx = e.clientX; moved = false; }); on(cv, 'pointermove', e => { if (sx != null && Math.abs(e.clientX - sx) > 34) { steer(Math.sign(e.clientX - sx)); sx = e.clientX; moved = true; } });
  on(cv, 'pointerup', e => { if (sx != null && !moved) steer(e.clientX < W / 2 ? -1 : 1); sx = null; }); on(cv, 'pointercancel', () => sx = null);
  on(window, 'keydown', e => { if (['ArrowLeft', 'a'].includes(e.key)) steer(-1); else if (['ArrowRight', 'd'].includes(e.key)) steer(1); else if (e.key === 'Escape') state === 'run' ? pause('Paused', 'Your score is safe.') : close(); else if (e.key === 'Tab') { const b = [...root.querySelectorAll('button')].filter(q => q.offsetParent), i = b.indexOf(document.activeElement); e.preventDefault(); b[(i + (e.shiftKey ? -1 : 1) + b.length) % b.length]?.focus(); return; } else return; e.preventDefault(); e.stopPropagation(); }, true);
  on(window, 'resize', size); on(document, 'visibilitychange', () => { if (document.hidden) pause('Paused', 'Your score is safe.'); });

  /* ---------- road ---------- */
  const L = () => Math.min(W * .27, 150), hor = () => H * .4, base = () => H * .84, f = z => .09 / (z + .09), at = (l, z) => [W / 2 + l * L() * f(z), hor() + (base() - hor()) * f(z), f(z)];
  function spawn() {
    const lanes = [-1, 0, 1].sort(() => Math.random() - .5), hard = Math.min(.75, .3 + dist / 60), bad = Math.random() < hard ? (Math.random() < hard - .2 ? 2 : 1) : 0;    // one lane is always open
    lanes.slice(0, bad).forEach(l => things.push({ l, z: 1.15, k: Math.random() < .55 ? 'snow' : 'hole' })); if (Math.random() < .72) { const l = lanes[2], n = Math.random() < .3 ? 3 : 1; for (let i = 0; i < n; i++) things.push({ l, z: 1.15 + i * .1, k: 'rider', c: ['#ffb45c', '#6fd08c', '#8fc3ff', '#ff9ee0'][Math.floor(Math.random() * 4)] }); }
  }
  function step(dt) {
    dist += dt; speed = Math.min(.85, .34 + dist * .006); x += (lane - x) * (1 - Math.exp(-dt * 13)); shake = Math.max(0, shake - dt * 3); over = Math.max(0, over - dt);
    if ((row -= dt * speed) < 0) { row = .3; if (gate > 1.6) spawn(); }
    if ((gate -= dt) < 0) { gate = 13; things.push({ l: 1, z: 1.15, k: 'stop', name: opt.stops[stopNo % (opt.stops.length || 1)] || 'Next stop' }); }
    for (const t of things) {
      t.z -= dt * speed; if (t.done || t.z > .03) continue; t.done = true; const hit = Math.abs(x - t.l) < .55;
      if (t.k === 'stop') { stopNo++; if (hit) { score += 5; floats.push({ s: '+5', l: x, a: 1 }); say(`Right on time: ${t.name}`); } else say(`Missed ${t.name}`); }
      else if (hit && t.k === 'rider') { t.gone = true; run++; const p = run >= 10 ? 2 : 1; score += p; floats.push({ s: '+' + p, l: x, a: 1 }); if (run === 10) say('10 in a row. Double points!'); }
      else if (hit && !over) { lives--; run = 0; shake = opt.still ? 0 : 1; over = 1.2; navigator.vibrate?.(60); if (lives < 1) { tally(); return end(); } say(t.k === 'snow' ? 'Into the snowbank!' : 'Pothole!'); }
      else if (t.k === 'rider') run = 0;
    }
    things = things.filter(t => t.z > -.06 && !t.gone); floats.forEach(q => q.a -= dt * 1.2); floats = floats.filter(q => q.a > 0); tally();
  }
  const box = (a, b, w, h, r, c) => { g.fillStyle = c; g.beginPath(); g.roundRect(a, b, w, h, r); g.fill(); };
  function paint(t) {
    const h = hor(), b = base(); g.save(); if (shake) g.translate(Math.sin(t / 18) * 9 * shake, 0);
    let q = g.createLinearGradient(0, 0, 0, h); q.addColorStop(0, '#141033'); q.addColorStop(.6, '#43307a'); q.addColorStop(1, '#ff9070'); g.fillStyle = q; g.fillRect(-20, 0, W + 40, h + 2);
    for (let i = 0; i < 46; i++) { g.fillStyle = `rgba(255,255,255,${.25 + .5 * Math.abs(Math.sin(i * 9.1 + (opt.still ? 0 : t / 1400)))})`; g.fillRect((i * 97.3) % W, (i * 53.7) % (h * .55), 1.6, 1.6); }
    g.globalCompositeOperation = 'lighter'; for (let n = 0; n < 3; n++) { g.beginPath(); for (let i = 0; i <= 24; i++) g.lineTo(i / 24 * W, h * (.2 + n * .1) + Math.sin(i * .27 + n * 2.4 + (opt.still ? 0 : t / 2300)) * h * .035); for (let i = 24; i >= 0; i--) g.lineTo(i / 24 * W, h * (.42 + n * .1) + Math.sin(i * .27 + n * 2.4 + (opt.still ? 0 : t / 2300)) * h * .035); q = g.createLinearGradient(0, h * .15, 0, h * .7); q.addColorStop(0, 'rgba(60,220,160,0)'); q.addColorStop(.6, `rgba(${[60, 80, 150][n]},220,${[160, 200, 220][n]}  ,.13)`); q.addColorStop(1, 'rgba(60,220,160,0)'); g.fillStyle = q; g.fill(); } g.globalCompositeOperation = 'source-over';   // northern lights
    for (let i = 0; i < 26; i++) { const u = Math.abs(Math.sin(i * 12.9) * 43.7) % 1, m = Math.exp(-(((i - 13) / 5) ** 2)), bw = W / 25, bh = h * (.03 + .05 * u + .2 * m * (.5 + u * .5)); g.fillStyle = '#241b46'; g.fillRect(i * bw - 6, h - bh, bw * .86, bh + 1); g.fillStyle = '#ffd08a'; for (let a = 0; a < bh / 9 - 1; a++) if ((i * 7 + a * 5) % 4 === 0) g.fillRect(i * bw - 2 + (a % 3) * bw * .24, h - bh + 5 + a * 9, 2.4, 3.4); }
    q = g.createLinearGradient(0, h, 0, H); q.addColorStop(0, '#8f86b8'); q.addColorStop(1, '#dcd8f0'); g.fillStyle = q; g.fillRect(-20, h, W + 40, H - h);                      // snowy ground
    const quad = (l1, l2, z1, z2, c) => { const [ax, ay] = at(l1, z1), [bx] = at(l2, z1), [cx, cy] = at(l2, z2), [dx] = at(l1, z2); g.fillStyle = c; g.beginPath(); g.moveTo(ax, ay); g.lineTo(bx, ay); g.lineTo(cx, cy); g.lineTo(dx, cy); g.fill(); };
    quad(-1.72, 1.72, 3, -.045, '#c9c4e2'); quad(-1.6, 1.6, 3, -.045, '#37334f'); const roll = road % .16;
    for (let z = 1.5 - roll; z > -.045; z -= .16) for (const l of [-.5, .5]) quad(l - .02, l + .02, z + .07, Math.max(-.045, z), '#f0c95a');
    for (const s of [...(things || [])].sort((m, n) => n.z - m.z)) {
      const [px, py, k] = at(s.l, s.z), u = L() * k;
      if (s.k === 'hole') { g.fillStyle = '#14111f'; g.beginPath(); g.ellipse(px, py, u * .34, u * .1, 0, 0, 7); g.fill(); g.strokeStyle = '#59547a'; g.lineWidth = Math.max(1, u * .02); g.stroke(); }
      else if (s.k === 'snow') { g.fillStyle = '#aeb4dd'; g.beginPath(); g.ellipse(px, py, u * .42, u * .12, 0, 0, 7); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.arc(px - u * .13, py - u * .06, u * .2, Math.PI, 0); g.arc(px + u * .13, py - u * .04, u * .24, Math.PI, 0); g.fill(); }
      else if (s.k === 'rider') { const w = opt.still ? 0 : Math.sin(t / 110) * .5; g.fillStyle = 'rgba(15,12,30,.35)'; g.beginPath(); g.ellipse(px, py, u * .16, u * .05, 0, 0, 7); g.fill(); g.lineCap = 'round'; g.strokeStyle = '#1b1733'; g.lineWidth = u * .07; g.beginPath(); g.moveTo(px - u * .05, py - u * .2); g.lineTo(px - u * .05, py - u * .02); g.moveTo(px + u * .05, py - u * .2); g.lineTo(px + u * .05, py - u * .02); g.stroke(); g.strokeStyle = s.c; g.beginPath(); g.moveTo(px + u * .1, py - u * .42); g.lineTo(px + u * (.2 + w * .1), py - u * .62); g.stroke(); box(px - u * .12, py - u * .48, u * .24, u * .32, u * .09, s.c); g.fillStyle = '#d9a27e'; g.beginPath(); g.arc(px, py - u * .57, u * .1, 0, 7); g.fill(); g.fillStyle = '#c8342b'; g.beginPath(); g.arc(px, py - u * .6, u * .105, Math.PI, 0); g.fill(); }
      else { const [ex] = at(1.72, s.z); quad(.5, 1.6, s.z + .05, s.z - .02, 'rgba(255,141,110,.55)'); g.fillStyle = '#c5c9d6'; g.fillRect(ex, py - u * 1.35, Math.max(1.5, u * .05), u * 1.35); const fs = Math.max(8, Math.min(19, u * .17)); g.font = `600 ${fs}px "Instrument Sans",sans-serif`; const tw = g.measureText(s.name).width + fs, sx2 = Math.min(ex - tw * .5, W - tw - 6); box(sx2, py - u * 1.35 - fs * 1.8, tw, fs * 1.8, fs * .4, '#ff8d6e'); g.fillStyle = '#1b1733'; g.textBaseline = 'middle'; g.textAlign = 'left'; g.fillText(s.name, sx2 + fs * .5, py - u * 1.35 - fs * .88); }
    }
    // the bus, seen from behind, signalling as it changes lane
    const u = L(), bx = W / 2 + (x || 0) * u, bw = u * .84, bh = bw * 1.12, by = b + H * .015 - bh, lean = ((lane || 0) - (x || 0)) * .06, beat = t % 420 < 220;
    if (!(over > 0 && Math.floor(t / 90) % 2)) {
      g.save(); g.translate(bx, b + H * .015); g.rotate(lean); g.translate(-bx, -(b + H * .015)); g.fillStyle = 'rgba(12,9,26,.45)'; g.beginPath(); g.ellipse(bx, b + H * .016, bw * .6, bw * .11, 0, 0, 7); g.fill();
      box(bx - bw * .42, b - bw * .1, bw * .18, bw * .2, 4, '#14111f'); box(bx + bw * .24, b - bw * .1, bw * .18, bw * .2, 4, '#14111f'); box(bx - bw / 2, by, bw, bh * .93, bw * .09, '#f2f0f7'); box(bx - bw / 2, by + bh * .4, bw, bh * .4, 0, opt.colour); box(bx - bw * .4, by + bh * .1, bw * .8, bh * .24, bw * .04, '#0d0a05');
      g.fillStyle = '#ffb53d'; g.font = `800 ${bh * .2}px Anybody,sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(opt.route, bx, by + bh * .23); box(bx - bw * .27, by + bh * .5, bw * .54, bh * .24, bw * .03, 'rgba(20,16,34,.75)'); for (let i = 0; i < 4; i++) box(bx - bw * .22, by + bh * (.535 + i * .05), bw * .44, bh * .018, 1, 'rgba(255,255,255,.22)'); box(bx - bw / 2, by + bh * .82, bw, bh * .11, bw * .04, '#1b1733');
      for (const s of [-1, 1]) { box(bx + s * bw * .41 - bw * .045, by + bh * .47, bw * .09, bh * .12, 3, over > 0 ? '#ff3a2a' : '#8d1a12'); box(bx + s * bw * .41 - bw * .045, by + bh * .62, bw * .09, bh * .09, 3, beat && Math.sign(Math.round(((lane || 0) - (x || 0)) * 12)) === s ? '#ffc23d' : '#8a5212'); } g.restore();
    }
    g.textAlign = 'center'; g.textBaseline = 'alphabetic'; for (const s of floats || []) { g.globalAlpha = s.a; g.fillStyle = '#fff'; g.strokeStyle = '#141028'; g.lineWidth = 5; g.lineJoin = 'round'; g.font = '800 30px Anybody,sans-serif'; const fx = W / 2 + s.l * u, fy = by - 8 - (1 - s.a) * 46; g.strokeText(s.s, fx, fy); g.fillText(s.s, fx, fy); } g.globalAlpha = 1; g.restore();
  }
  let road = 0;
  function loop(t) { id = requestAnimationFrame(loop); const dt = Math.min(.05, (t - last) / 1000 || 0); last = t; if (state === 'run') { road += dt * speed; step(dt); } else if (state === 'ready' && !opt.still) road += dt * .12; paint(t); }
  size(); reset(); tally(); due(); ready(); id = requestAnimationFrame(loop);
}
