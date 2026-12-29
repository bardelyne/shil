// The home page: the cover art taken apart and brought to life.
import { ringFire, wave, burst, center } from './fx.js';

const home = document.getElementById('home');
const stage = document.getElementById('stage');
const orbit = document.getElementById('orbit');
const heart = document.getElementById('heart');
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const COUNT = 8;
const CYCLE = 14;   // seconds between two flips of the same card

// Real cards circle the ring face down. Each turns over now and then, and
// picks its next face while its back is showing.
export function buildHome(art, back, values) {
  const bag = [];
  const nextFace = () => {
    if (!bag.length) bag.push(...[...values].sort(() => Math.random() - 0.5));
    return `url(${art(bag.pop())})`;
  };
  for (let i = 0; i < COUNT; i++) {
    const orb = document.createElement('div');
    orb.className = 'orb';
    orb.style.setProperty('--at', `${(i / COUNT) * 360}deg`);
    orb.style.setProperty('--in', `${0.25 + i * 0.07}s`);
    const flip = document.createElement('div');
    flip.className = 'flip';
    flip.style.animationDuration = `${CYCLE}s`;
    flip.style.animationDelay = `${-((i * 3) % COUNT) * (CYCLE / COUNT)}s`;
    const front = document.createElement('i'), rear = document.createElement('i');
    front.className = 'face';
    front.style.backgroundImage = nextFace();
    rear.style.backgroundImage = `url(${back})`;
    flip.addEventListener('animationiteration', () => { front.style.backgroundImage = nextFace(); });
    flip.append(rear, front);
    orb.append(flip);
    orbit.append(orb);
  }
}

const awake = () => !home.hidden && !document.hidden && !calm.matches && !document.querySelector('dialog[open]');

// Fire licks around the ring, and flares when a button is about to start a game.
let heat = 2;
setInterval(() => {
  if (!awake()) return;
  const r = heart.getBoundingClientRect();
  if (r.bottom > 0) ringFire(center(r), r.width * 0.54, heat);
}, 70);

function flare(on) {
  heat = on ? 6 : 2;
  stage.classList.toggle('blaze', on);
}
for (const b of home.querySelectorAll('.btn')) {
  b.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') flare(true); });
  b.addEventListener('pointerleave', () => flare(false));
  b.addEventListener('click', () => {
    flare(false);
    if (!awake()) return;
    const at = center(heart.getBoundingClientRect());
    burst(at, 40, 'ember', 420);
    wave(at, heart.offsetWidth * 1.4);
  }, true);
}

// The layers sit at different depths and lean towards the pointer.
let tx = 0, ty = 0, x = 0, y = 0, moving = false;
function lean() {
  x += (tx - x) * 0.08; y += (ty - y) * 0.08;
  stage.style.setProperty('--px', x.toFixed(4));
  stage.style.setProperty('--py', y.toFixed(4));
  moving = !home.hidden && Math.abs(tx - x) + Math.abs(ty - y) > 0.002;
  if (moving) requestAnimationFrame(lean);
}
addEventListener('pointermove', e => {
  if (e.pointerType !== 'mouse' || home.hidden || calm.matches) return;
  tx = (e.clientX / innerWidth) * 2 - 1;
  ty = (e.clientY / innerHeight) * 2 - 1;
  if (!moving) { moving = true; requestAnimationFrame(lean); }
}, { passive: true });
