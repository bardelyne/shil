// Embers, fire, smoke and shockwaves, drawn on one canvas above the table.
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const canvas = document.getElementById('fx');
const g = canvas.getContext('2d');
const MAX = 520;

let W = 0, H = 0, last = 0, running = false, drift = 0;
let parts = [];
let waves = [];

function resize() {
  const dpr = Math.min(devicePixelRatio || 1, 1.5);
  W = innerWidth; H = innerHeight;
  canvas.width = W * dpr; canvas.height = H * dpr;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
}

// Soft round sprites, drawn once and reused for every particle.
function sprite(stops) {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const x = c.getContext('2d');
  const r = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  stops.forEach(([at, col]) => r.addColorStop(at, col));
  x.fillStyle = r; x.fillRect(0, 0, 64, 64);
  return c;
}
const S = {
  ember: sprite([[0, 'rgba(255,236,196,1)'], [0.18, 'rgba(255,150,92,.95)'], [0.45, 'rgba(255,80,66,.35)'], [1, 'rgba(255,60,50,0)']]),
  flame: sprite([[0, 'rgba(255,210,130,.8)'], [0.3, 'rgba(255,112,58,.55)'], [0.65, 'rgba(214,40,36,.25)'], [1, 'rgba(120,10,20,0)']]),
  smoke: sprite([[0, 'rgba(70,64,72,.5)'], [0.5, 'rgba(48,44,52,.25)'], [1, 'rgba(30,28,34,0)']]),
  ghost: sprite([[0, 'rgba(232,255,252,1)'], [0.25, 'rgba(134,222,215,.7)'], [0.6, 'rgba(80,170,175,.2)'], [1, 'rgba(60,140,150,0)']]),
  ash: sprite([[0, 'rgba(190,182,178,.9)'], [0.4, 'rgba(120,112,112,.5)'], [1, 'rgba(60,56,60,0)']]),
};

const R = (a, b) => a + Math.random() * (b - a);

function add(p) {
  if (parts.length >= MAX || calm.matches || document.hidden) return;
  parts.push({ vx: 0, vy: 0, ax: 0, ay: 0, grow: 0, sway: 0, age: 0, seed: R(0, 9), alpha: 1, ...p });
}

function ambient(dt) {
  drift += dt;
  if (drift < 0.13) return;
  drift = 0;
  add({ air: true, s: 'ember', x: R(0, W), y: H + 8, vy: R(-62, -24), vx: R(-10, 10), size: R(3, 9), life: R(6, 12), sway: R(8, 26), alpha: R(0.35, 0.9) });
  if (Math.random() < 0.16) {
    add({ air: true, s: 'smoke', x: R(-40, W), y: R(H * 0.35, H), vx: R(6, 20), vy: R(-12, -4), size: R(160, 340), life: R(8, 14), grow: 14, alpha: 0.5 });
  }
}

function frame(now) {
  if (!running) return;
  const dt = Math.min(0.05, (now - last) / 1000 || 0.016);
  last = now;
  g.clearRect(0, 0, W, H);
  ambient(dt);
  parts = parts.filter(p => (p.age += dt) < p.life);
  for (const pass of ['source-over', 'lighter']) {
    g.globalCompositeOperation = pass;
    for (const p of parts) {
      const solid = p.s === 'smoke' || p.s === 'ash';
      if (solid !== (pass === 'source-over')) continue;
      p.vx += p.ax * dt; p.vy += p.ay * dt;
      p.x += (p.vx + Math.sin(p.age * 2.2 + p.seed) * p.sway) * dt;
      p.y += p.vy * dt;
      p.size = Math.max(0.5, p.size + p.grow * dt);
      const k = p.age / p.life;
      const flick = p.s === 'ember' ? 0.7 + 0.3 * Math.sin(p.age * 11 + p.seed) : 1;
      g.globalAlpha = Math.max(0, p.alpha * Math.min(1, k * 7) * (1 - k) * 1.3 * flick) > 1 ? 1 : Math.max(0, p.alpha * Math.min(1, k * 7) * (1 - k) * 1.3 * flick);
      g.drawImage(S[p.s], p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    }
  }
  waves = waves.filter(w => (w.age += dt) < w.life);
  for (const w of waves) {
    const k = w.age / w.life, e = 1 - (1 - k) ** 3;
    g.globalAlpha = (1 - k) * 0.8;
    g.strokeStyle = w.color; g.lineWidth = 1 + (1 - k) * w.width;
    g.beginPath(); g.arc(w.x, w.y, w.from + (w.to - w.from) * e, 0, 7); g.stroke();
  }
  g.globalAlpha = 1;
  requestAnimationFrame(frame);
}

function start() {
  if (running || calm.matches || document.hidden) return;
  running = true; last = performance.now();
  requestAnimationFrame(frame);
}
function stop() { running = false; parts = []; waves = []; g.clearRect(0, 0, W, H); }

addEventListener('resize', resize);
document.addEventListener('visibilitychange', () => (document.hidden ? stop() : start()));
calm.addEventListener('change', () => (calm.matches ? stop() : start()));
resize(); start();

// ---------- effects ----------
// One screen's effects must not play on over the next. Only what drifts in the air stays.
export function clearEffects() { parts = parts.filter(p => p.air); waves = []; }

export const center = r => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 });

export function burst({ x, y }, n = 22, kind = 'ember', power = 190) {
  for (let i = 0; i < n; i++) {
    const a = R(0, 6.283), v = R(0.25, 1) * power;
    add({ s: kind, x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, ay: kind === 'ember' ? 120 : 0, size: R(4, 13), life: R(0.4, 1.1), grow: -4 });
  }
}

export function wave({ x, y }, to = 220, color = '#ff5f57', from = 20) {
  if (!calm.matches && !document.hidden) waves.push({ x, y, from, to, color, width: 7, age: 0, life: 0.7 });
}

// A fire that burns over a rectangle for a while, then leaves smoke and ash.
export function fire(r, seconds = 1.1, strength = 1) {
  const end = performance.now() + seconds * 1000;
  const id = setInterval(() => {
    if (performance.now() > end || document.hidden) { clearInterval(id); smoke(r, 9); return; }
    for (let i = 0; i < 9 * strength; i++) {
      add({ s: 'flame', x: r.left + R(-0.08, 1.08) * r.width, y: r.top + R(0.45, 1.02) * r.height, vx: R(-16, 16), vy: R(-250, -90), size: R(0.28, 0.62) * r.width, grow: -46, life: R(0.35, 0.8), sway: 26, alpha: 0.85 });
    }
    add({ s: 'ember', x: r.left + R(0, 1) * r.width, y: r.top + R(0, 0.8) * r.height, vx: R(-70, 70), vy: R(-330, -140), ay: 60, size: R(4, 10), life: R(0.8, 1.8), sway: 40 });
    add({ s: 'ash', x: r.left + R(0, 1) * r.width, y: r.top + R(0, 0.6) * r.height, vx: R(-40, 40), vy: R(-140, -50), ay: 50, size: R(3, 7), life: R(1.2, 2.4), sway: 30 });
  }, 34);
}

// Small flames and sparks rising off a glowing ring.
export function ringFire({ x, y }, radius, heat = 1) {
  for (let i = 0; i < heat; i++) {
    const a = R(0, 6.283), px = x + Math.cos(a) * radius, py = y + Math.sin(a) * radius;
    add({ s: 'flame', x: px, y: py, vx: R(-8, 8), vy: R(-0.75, -0.3) * radius, size: R(0.2, 0.42) * radius, grow: -0.2 * radius, life: R(0.45, 0.95), sway: 14, alpha: 0.7 });
    if (Math.random() < 0.25) add({ s: 'ember', x: px, y: py, vx: Math.cos(a) * R(6, 34), vy: R(-90, -30), size: R(3, 8), life: R(1, 2.4), sway: 26 });
  }
}

export function smoke(r, n = 8) {
  for (let i = 0; i < n; i++) {
    add({ s: 'smoke', x: r.left + R(0, 1) * r.width, y: r.top + R(0.2, 0.9) * r.height, vx: R(-24, 24), vy: R(-70, -22), size: R(50, 120), grow: 46, life: R(1.1, 2.2), alpha: 0.9 });
  }
}

// Particles falling into a point: the void of the Zero card.
export function implode({ x, y }, radius = 190, n = 46) {
  for (let i = 0; i < n; i++) {
    const a = R(0, 6.283), d = R(0.5, 1) * radius, life = R(0.5, 0.9), v = d / life;
    const c = Math.cos(a), s = Math.sin(a);
    add({ s: i % 3 ? 'ash' : 'ghost', x: x + c * d, y: y + s * d, vx: -c * v - s * v * 0.6, vy: -s * v + c * v * 0.6, ax: s * v * 1.2, ay: -c * v * 1.2, size: R(4, 11), life });
  }
}

// Pale wisps circling a point: Skip and See-through.
export function wisps({ x, y }, radius = 70, n = 34) {
  for (let i = 0; i < n; i++) {
    const a = (i / n) * 6.283, v = R(60, 130);
    add({ s: 'ghost', x: x + Math.cos(a) * radius, y: y + Math.sin(a) * radius, vx: -Math.sin(a) * v, vy: Math.cos(a) * v - 26, ax: -Math.cos(a) * v * 1.6, ay: -Math.sin(a) * v * 1.6, size: R(5, 16), life: R(0.6, 1.3), alpha: 0.8 });
  }
}

// Sparks shed by a card while it flies. Follows the element until it lands.
export function trail(node, ms, kind = 'ember') {
  if (calm.matches) return;
  const end = performance.now() + ms;
  (function drop() {
    if (performance.now() > end || !node.isConnected) return;
    const r = node.getBoundingClientRect();
    for (let i = 0; i < 2; i++) add({ s: kind, x: r.left + R(0.2, 0.8) * r.width, y: r.top + R(0.2, 0.8) * r.height, vx: R(-22, 22), vy: R(-24, 24), ay: 40, size: R(4, 10), life: R(0.3, 0.8), alpha: 0.8 });
    requestAnimationFrame(drop);
  })();
}
