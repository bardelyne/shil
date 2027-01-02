// Computer players. They only see what viewFor() gives their seat.
import { FLIP, SHIL, fits } from './engine.js';

// How much a card is worth holding on to. Higher = keep for later.
const WORTH = { 0: 22, 5: 7, 6: 8, 7: 7.5, 8: 11.5, 9: 9.5, 10: 10, 11: 11, 12: 12, 13: 13, [FLIP]: 21, [SHIL]: 30 };
const worth = v => WORTH[v] ?? v;

const left = p => p.handN + p.up.length + p.downN;

function nextSeat(view) {
  const n = view.players.length;
  let i = view.you;
  do i = (i + view.dir + n) % n; while (view.players[i].out && i !== view.you);
  return i;
}

// Strong cards go face-up for the end game; weak ones stay in hand to go first.
export function botSwap(view) {
  const up = view.players[view.you].up;
  const low = up.reduce((a, b) => (worth(a.v) <= worth(b.v) ? a : b));
  const high = view.hand.reduce((a, b) => (worth(a.v) >= worth(b.v) ? a : b));
  return worth(high.v) > worth(low.v) ? { t: 'swap', hand: high.id, up: low.id } : { t: 'ready' };
}

export function botMove(view, rnd = Math.random) {
  const me = view.players[view.you];

  if (view.phase === 'swap') return botSwap(view);

  if (view.phase === 'open') {
    return { t: 'play', ids: view.hand.filter(c => c.v === view.first.v).map(c => c.id) };
  }

  if (view.phase === 'target') {
    // Bring someone back, or hand the pile to whoever is closest to getting out.
    const gone = view.players.flatMap((p, i) => (p.out && i !== view.you ? [i] : []));
    if (gone.length && rnd() < 0.6) return { t: 'target', target: gone[Math.floor(rnd() * gone.length)] };
    const others = view.players.map((p, i) => ({ i, n: left(p), out: p.out })).filter(o => o.i !== view.you && !o.out);
    others.sort((a, b) => a.n - b.n);
    return { t: 'target', target: others[0].i };
  }

  if (view.phase === 'answer') {
    // Worth a Shil only when the pile would hurt.
    const card = (view.hand.length ? view.hand : me.up).find(c => c.v === SHIL);
    return card && (view.pileCount >= 3 || left(me) <= 3) ? { t: 'play', ids: [card.id] } : { t: 'accept' };
  }

  if (view.owe) return { t: 'draw' };

  const cards = view.hand.length ? view.hand : me.up;
  if (!cards.length) return { t: 'blind', i: Math.floor(rnd() * me.downN) };

  const groups = new Map();
  for (const c of cards) if (fits(c.v, view.value)) groups.set(c.v, [...(groups.get(c.v) || []), c]);
  if (!groups.size) return { t: 'take' };

  const late = view.stock === 0;
  // Two careful bots can trade the same few cards forever, so now and then they
  // play something unexpected, or only part of a set.
  const odd = [...groups.values()].filter(all => all[0].v !== SHIL);
  if (odd.length && rnd() < (late ? 0.15 : 0.05)) {
    const all = odd[Math.floor(rnd() * odd.length)];
    return { t: 'play', ids: all.slice(0, 1 + Math.floor(rnd() * all.length)).map(c => c.id) };
  }
  const danger = left(view.players[nextSeat(view)]) <= 3;
  let best = null;
  for (const [v, all] of groups) {
    let onTop = 0;
    for (let i = view.pileTop.length - 1; i >= 0 && view.pileTop[i].v === v; i--) onTop++;
    const four = v !== FLIP && v !== SHIL && onTop + all.length >= 4;

    // Number cards go down together; the powerful ones are spent one at a time.
    const single = v === 0 || v === 8 || v === 9 || v === FLIP || v === SHIL;
    const use = single && !four && !(late && all.length === cards.length && v !== SHIL) ? all.slice(0, 1) : all;

    let cost = worth(v) - (use.length - 1) * 3;
    if (four) cost -= 15;
    if (v === 8) cost -= Math.min(view.pileCount, 12);
    if (v === SHIL) cost -= view.pileCount * 2.5;
    if ((v === SHIL || v === FLIP || v === 9) && !view.pileCount) cost += 15;
    if (danger && (v === 5 || v === 6 || (v >= 10 && v <= 13))) cost -= 6;
    cost += rnd() * 1.5;
    if (!best || cost < best.cost) best = { cost, use };
  }
  return { t: 'play', ids: best.use.map(c => c.id) };
}
