// Grokbot, and whichever mini bots Grokbot has added. Arms only move when something real happened.
const TAU = Math.PI * 2;
const PLAIN = '#f4f3ef';
const ARMS = [
  { job: 'find', a: -158 }, { job: null, a: -115 }, { job: null, a: -66 }, { job: 'learn', a: -22 },
  { job: 'buy', a: 20 }, { job: 'flow', a: 66 }, { job: 'sell', a: 116 }, { job: 'safety', a: 160 }
];
const WIN = [243, 207, 91], LOSS = [169, 147, 255], WHITE = [246, 245, 241];
const ease = (x) => (x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2);
const outBack = (x) => 1 + 2.2 * (x - 1) ** 3 + 1.2 * (x - 1) ** 2;
const mix = (a, b, k) => a + (b - a) * k;
const rgb = (c, k = 1) => `rgb(${c.map((v) => Math.round(v * k)).join()})`;

export function createBots(canvas, stage) {
  const g = canvas.getContext('2d');
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const arms = ARMS.map((d, i) => ({ ...d, a: (d.a * Math.PI) / 180, i, queue: [], desk: d.job, job: null, pts: [] }));
  let small = []; // { id, job, color, el, hop, look }
  const color = (job) => small.find((m) => m.job === job)?.color || PLAIN;
  const pictures = new Map();
  let W = 0, H = 0, dpr = 1, last = 0, clock = 0, gaze = [0, 0], gazeTo = [0, 0], gazeUntil = 0, blinkAt = 3, mood = { c: WHITE, k: 0 }, studying = false, dead = false, pops = [], stars = [];

  function size() {
    dpr = Math.min(2, devicePixelRatio || 1); W = innerWidth; H = innerHeight;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    let s = 11; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    stars = Array.from({ length: 46 }, () => [r(), r(), 0.4 + r() * 0.9, r() * TAU]);
  }
  addEventListener('resize', size); size();

  const picture = (src) => {
    if (!src) return null;
    if (!pictures.has(src)) { const im = new Image(); im.referrerPolicy = 'no-referrer'; im.src = src; pictures.set(src, im); if (pictures.size > 150) pictures.delete(pictures.keys().next().value); }
    const im = pictures.get(src);
    return im.complete && im.naturalWidth ? im : null;
  };

  /** act({ job, target: () => Element, icon, sym, label, tone, carry: 'in' | 'out' }) */
  function act(e) {
    for (const m of small) if (m.job === e.job) m.hop = 0;
    picture(e.icon);
    const arm = arms.find((a) => a.desk === e.job);
    if (!arm || calm.matches) return;
    if (arm.queue.length > 1) arm.queue.splice(0, e.urgent ? 2 : 1); // stay with the present, never replay a backlog
    arm.queue.push(e);
  }
  function feel(pct) { mood = { c: pct >= 0 ? WIN : LOSS, k: 1 }; }

  function token(x, y, r, e) {
    const im = picture(e.icon);
    g.save();
    g.beginPath(); g.arc(x, y, r + 2.5, 0, TAU); g.fillStyle = e.tone || color(e.job); g.fill();
    g.beginPath(); g.arc(x, y, r, 0, TAU); g.fillStyle = '#1d1d21'; g.fill(); g.clip();
    if (im) g.drawImage(im, x - r, y - r, r * 2, r * 2);
    else { g.fillStyle = '#f4f3ef'; g.font = `600 ${r}px Figtree`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText((e.sym || '?')[0], x, y + 1); }
    g.restore();
    if (e.label) {
      g.font = '600 12px Figtree'; const w = g.measureText(e.label).width + 14;
      const lx = Math.max(4, Math.min(W - w - 4, x - w / 2)), ly = y - r - 27;
      g.beginPath(); g.roundRect(lx, ly, w, 20, 6); g.fillStyle = e.tone || color(e.job); g.fill();
      g.fillStyle = '#101012'; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillText(e.label, lx + 7, ly + 10.5);
    }
  }

  function eyes(x, y, r, look, tilt, open) {
    g.save(); g.translate(x + look[0] * r * 0.3, y + look[1] * r * 0.26); g.rotate(tilt); g.fillStyle = '#101012';
    const w = r * 0.19, h = Math.max(r * 0.07, r * 0.52 * open);
    for (const s of [-1, 1]) { g.beginPath(); g.roundRect(s * r * 0.23 - w / 2, -h / 2, w, h, Math.min(w, h) / 2); g.fill(); }
    g.restore();
  }
  function ball(x, y, r, c) {
    const f = g.createRadialGradient(x - r * 0.35, y - r * 0.45, r * 0.1, x, y, r * 1.08);
    f.addColorStop(0, rgb(c.map((v) => mix(v, 255, 0.55)))); f.addColorStop(0.55, rgb(c)); f.addColorStop(1, rgb(c, 0.66));
    g.beginPath(); g.arc(x, y, r, 0, TAU); g.fillStyle = f; g.fill();
  }

  function drawArm(arm, cx, cy, R, body, dt) {
    const wave = calm.matches ? 0 : clock;
    const dir = [Math.cos(arm.a), Math.sin(arm.a)], side = [-dir[1], dir[0]];
    const A = [cx + dir[0] * R * 0.72, cy + dir[1] * R * 0.72];
    const curl = (arm.i % 2 ? 1 : -1), sway = Math.sin(wave * 0.9 + arm.i * 1.7);
    const len = R * (arm.desk ? 1.75 : 1.45) + Math.sin(wave * 0.6 + arm.i) * R * 0.08;
    const rest = [A[0] + dir[0] * len + side[0] * curl * R * (0.35 + sway * 0.22), A[1] + dir[1] * len * 0.92 + side[1] * curl * R * (0.35 + sway * 0.22)];
    if (!arm.job && arm.queue.length) {
      const e = arm.queue.shift(), el = e.target?.(), b = el?.getBoundingClientRect();
      if (b?.width && b.bottom > 60 && b.top < H) {
        const p = [b.left + Math.min(b.width / 2, 60), Math.min(H - 14, b.top + Math.min(b.height / 2, 60))];
        arm.job = { e, t: 0, p, hit: false };
        gazeTo = [Math.max(-1, Math.min(1, (p[0] - cx) / (R * 4))), Math.max(-1, Math.min(1, (p[1] - cy) / (R * 4)))]; gazeUntil = clock + 1.1;
      }
    }
    let k = 0, u = null;
    const j = arm.job;
    if (j) {
      j.t += dt * (arm.queue.length ? 1.6 : 1);
      const reach = 0.42, hold = 0.2, home = 0.72;
      if (j.t < reach) { k = ease(j.t / reach); if (j.e.carry === 'out') u = k * 0.94; }
      else if (j.t < reach + hold) { k = 1; if (j.e.carry) u = 0.96; if (!j.hit) { j.hit = true; pops.push({ p: j.p, t: 0, c: j.e.tone || color(j.e.job) }); } }
      else if (j.t < reach + hold + home) { const q = (j.t - reach - hold) / home; k = 1 - ease(q); if (j.e.carry === 'in') u = 0.96 * (1 - ease(q)); }
      else arm.job = null;
    }
    const tip = j ? [mix(rest[0], j.p[0], k), mix(rest[1], j.p[1], k)] : rest;
    const span = Math.hypot(tip[0] - A[0], tip[1] - A[1]);
    const C1 = [A[0] + dir[0] * span * 0.42, A[1] + dir[1] * span * 0.42];
    const C2 = [mix(tip[0] - side[0] * curl * R * 0.75, mix(A[0], tip[0], 0.7), k), mix(tip[1] - side[1] * curl * R * 0.75, mix(A[1], tip[1], 0.7) - R * 0.25, k)];
    const at = (v) => { const w = 1 - v, a = w ** 3, b = 3 * w * w * v, c = 3 * w * v * v, d = v ** 3; return [a * A[0] + b * C1[0] + c * C2[0] + d * tip[0], a * A[1] + b * C1[1] + c * C2[1] + d * tip[1]]; };
    const N = 30, pts = [], base = R * 0.27;
    for (let n = 0; n <= N; n++) {
      const v = n / N, p = at(v), q = at(Math.min(1, v + 0.01)), o = at(Math.max(0, v - 0.01));
      const l = Math.hypot(q[0] - o[0], q[1] - o[1]) || 1, nx = -(q[1] - o[1]) / l, ny = (q[0] - o[0]) / l;
      const wob = Math.sin(v * 7 - wave * 1.9 + arm.i * 2) * R * 0.075 * Math.sin(v * Math.PI) * (1 + k * 0.6);
      pts.push([p[0] + nx * wob, p[1] + ny * wob, nx, ny, mix(base, R * 0.035, v ** 0.8)]);
    }
    const shape = (grow) => { g.beginPath(); pts.forEach((p, n) => g[n ? 'lineTo' : 'moveTo'](p[0] + p[2] * (p[4] + grow), p[1] + p[3] * (p[4] + grow))); for (let n = N; n >= 0; n--) { const p = pts[n]; g.lineTo(p[0] - p[2] * (p[4] + grow), p[1] - p[3] * (p[4] + grow)); } g.closePath(); };
    shape(2.5); g.fillStyle = 'rgba(7,7,8,.55)'; g.fill();
    shape(0); g.fillStyle = rgb(body, 0.93); g.fill();
    g.save(); g.clip(); // soft shadow along the lower side, so an arm reads as round
    g.beginPath(); pts.forEach((p, n) => g[n ? 'lineTo' : 'moveTo'](p[0] + p[4] * 0.55, p[1] + p[4] * 1.15));
    g.strokeStyle = 'rgba(40,36,60,.26)'; g.lineWidth = R * 0.2; g.stroke(); g.restore();
    g.fillStyle = 'rgba(16,16,18,.8)';
    for (let n = 5; n < N - 1; n++) { const p = pts[n], r = p[4] * 0.13; if (r < 0.45) continue; for (const s of [-0.45, 0.45]) { g.beginPath(); g.arc(p[0] + p[2] * p[4] * s, p[1] + p[3] * p[4] * s, r, 0, TAU); g.fill(); } }
    if (j && u !== null && u > 0.12) { const f = u * N, n = Math.min(N - 1, Math.floor(f)), a = pts[n], b = pts[n + 1]; arm.token = [mix(a[0], b[0], f - n), mix(a[1], b[1], f - n), j.e]; } else arm.token = null;
  }

  function drawMinis(cx, cy, live, dt) {
    for (const m of small) {
      if (!m.el.offsetParent) continue;
      const r = m.el.getBoundingClientRect();
      if (r.bottom < 0 || r.top > H) continue;
      m.hop += dt;
      const q = Math.min(1, m.hop / 0.55), up = live * Math.sin(q * Math.PI) * 5, sq = live * (q < 1 ? Math.sin(q * TAU) * 0.13 : 0);
      const mx = r.left + 20, my = r.top + 19 - up, c = m.color.match(/\w\w/g).map((h) => parseInt(h, 16));
      const look = q < 1 ? [0.2, 0.75] : [Math.max(-1, Math.min(1, (cx - mx) / 300)) * 0.7, Math.max(-1, Math.min(1, (cy - my) / 300)) * 0.6];
      m.look = m.look.map((v, i) => mix(v, look[i], 1 - Math.exp(-dt * 10)));
      // little feet, so a mini reads as its own small worker
      g.strokeStyle = rgb(c, 0.8); g.lineWidth = 4; g.lineCap = 'round';
      for (const s of [-1, 1]) { g.beginPath(); g.moveTo(mx + s * 7, my + 11); g.quadraticCurveTo(mx + s * 11, my + 19, mx + s * (16 + sq * 14), my + 15 + Math.sin(clock * 2.2 * live + s) * 1.2); g.stroke(); }
      g.save(); g.translate(mx, my); g.scale(1 + sq, 1 - sq); ball(0, 0, 15.5, c); eyes(0, 0, 15.5, m.look, 0.14, clock % 4.3 > 4.18 ? 0.12 : 1); g.restore();
      if (m.job === 'learn' && studying) { g.strokeStyle = m.color; g.lineWidth = 2; g.beginPath(); g.arc(mx, my, 19, clock * 5, clock * 5 + 1.8); g.stroke(); }
    }
  }

  function frame(ms) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, (ms - last) / 1000 || 0); last = ms;
    if (document.hidden) return;
    clock += dt;
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
    if (!stage.offsetParent) { drawMinis(W / 2, H * 0.4, calm.matches ? 0 : 1, dt); return; } // another screen is open
    const b = stage.getBoundingClientRect(), R = Math.max(40, Math.min(74, b.height * 0.155, b.width * 0.13));
    const live = calm.matches ? 0 : 1;
    const cx = b.left + b.width / 2 + Math.sin(clock * 0.5) * 6 * live, cy = b.top + b.height * 0.47 + Math.sin(clock * 1.1) * 5 * live;
    mood.k = Math.max(0, mood.k - dt / 2.4);
    const body = WHITE.map((v, i) => mix(dead ? v * 0.45 : v, mood.c[i], Math.min(1, mood.k * 1.6)));
    if (clock > gazeUntil) gazeTo = [Math.sin(clock * 0.37) * 0.35 * live, Math.sin(clock * 0.53) * 0.2 * live];
    gaze = gaze.map((v, i) => mix(v, gazeTo[i], 1 - Math.exp(-dt * 9)));
    if (b.bottom > 0 && b.top < H) {
      for (const [x, y, r, p] of stars) { g.globalAlpha = 0.18 + 0.22 * Math.sin(clock * 0.7 * live + p) ** 2; g.fillStyle = '#fff'; g.beginPath(); g.arc(b.left + x * b.width, b.top + y * b.height, r, 0, TAU); g.fill(); }
      g.globalAlpha = 1;
      if (mood.k > 0) { const f = g.createRadialGradient(cx, cy, R * 0.8, cx, cy, R * 3); f.addColorStop(0, `rgba(${mood.c.join()},${0.42 * mood.k})`); f.addColorStop(1, `rgba(${mood.c.join()},0)`); g.fillStyle = f; g.beginPath(); g.arc(cx, cy, R * 3, 0, TAU); g.fill(); }
      const order = [...arms].sort((p, q) => (p.job ? 1 : 0) - (q.job ? 1 : 0));
      for (const arm of order) drawArm(arm, cx, cy, R, body, dt);
      ball(cx, cy, R, body);
      if (clock > blinkAt + 0.16) blinkAt = clock + 2.4 + ((clock * 7919) % 3);
      eyes(cx, cy, R, gaze, 0.12 - gaze[0] * 0.4, dead || clock > blinkAt ? 0.12 : 1);
      for (const arm of arms) if (arm.token) token(arm.token[0], arm.token[1], Math.max(12, R * 0.2), arm.token[2]);
    }
    for (const p of pops) { p.t += dt; const q = p.t / 0.5; if (q >= 1) continue; g.globalAlpha = 1 - q; g.strokeStyle = p.c; g.lineWidth = 2; g.beginPath(); g.arc(p.p[0], p.p[1], 8 + 20 * outBack(Math.min(1, q)), 0, TAU); g.stroke(); g.globalAlpha = 1; }
    pops = pops.filter((p) => p.t < 0.5);
    drawMinis(cx, cy, live, dt);
  }
  requestAnimationFrame(frame);
  return { act, feel, seat(list) { small = list.map((m) => ({ hop: 9, look: [0, 0], ...small.find((o) => o.id === m.id), ...m })); }, study(v) { studying = v; }, die(v) { dead = v; } };
}
