// Small synthesized sounds, so there are no audio files to load.
import { store } from './i18n.js';

let ctx = null;
let on = store.read('shil-sound') !== 'off';

export const soundOn = () => on;
export function toggleSound() {
  on = !on;
  store.write('shil-sound', on ? 'on' : 'off');
  return on;
}

function noise(len, freq, q, gain, slide = freq) {
  const src = ctx.createBufferSource();
  const buf = ctx.createBuffer(1, ctx.sampleRate * len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  src.buffer = buf;
  const f = ctx.createBiquadFilter();
  f.type = 'bandpass'; f.Q.value = q;
  f.frequency.setValueAtTime(freq, ctx.currentTime);
  f.frequency.exponentialRampToValueAtTime(slide, ctx.currentTime + len);
  const g = ctx.createGain();
  g.gain.setValueAtTime(gain, ctx.currentTime);
  g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + len);
  src.connect(f).connect(g).connect(ctx.destination);
  src.start();
}

function tone(freq, at, len, gain = 0.08, type = 'triangle') {
  const t = ctx.currentTime + at;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.value = freq;
  g.gain.setValueAtTime(0.001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.02);
  g.gain.exponentialRampToValueAtTime(0.001, t + len);
  o.connect(g).connect(ctx.destination);
  o.start(t); o.stop(t + len);
}

const SOUNDS = {
  play: () => noise(0.09, 2400, 0.9, 0.35, 900),
  deal: () => noise(0.06, 1900 + Math.random() * 900, 0.9, 0.24, 800),
  draw: () => noise(0.12, 1500, 0.9, 0.3, 3200),
  forgot: () => { tone(330, 0, 0.16, 0.09); tone(233, 0.13, 0.3, 0.1); },
  take: () => { noise(0.35, 700, 0.8, 0.4, 160); tone(110, 0, 0.35, 0.14); },
  burn: () => { noise(0.9, 500, 0.5, 0.5, 2600); tone(82, 0, 0.7, 0.12, 'sawtooth'); },
  skip: () => { tone(520, 0, 0.12); tone(390, 0.1, 0.18); },
  reverse: () => { tone(390, 0, 0.12); tone(520, 0.1, 0.18); },
  flip: () => { noise(0.12, 1200, 1, 0.3, 2600); tone(660, 0.05, 0.15, 0.05); },
  shil: () => { tone(196, 0, 0.5, 0.12, 'sawtooth'); tone(147, 0.18, 0.7, 0.14, 'sawtooth'); noise(0.5, 300, 0.6, 0.4, 120); },
  turn: () => { tone(587, 0, 0.14, 0.05); tone(784, 0.1, 0.2, 0.05); },
  out: () => [523, 659, 784].forEach((f, i) => tone(f, i * 0.1, 0.25, 0.07)),
  over: () => [294, 262, 220, 147].forEach((f, i) => tone(f, i * 0.18, 0.4, 0.09)),
};

export function sound(name) {
  if (!on || !SOUNDS[name]) return;
  try {
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') ctx.resume();
    SOUNDS[name]();
  } catch { /* no audio on this device */ }
}
