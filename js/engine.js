// Shil! rules engine. Pure logic: no DOM, no timers, no network.
// A card is { id, v } where v is 0-13, FLIP or SHIL.

export const FLIP = 14;
export const SHIL = 15;
export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 6;
export const LOSSES_TO_END = 3;
export const HAND = 3;
export const FORGOT = 3; // cards drawn by a player who forgot to draw

// Four copies of each of the 16 cards. Six players need 54 for the deal.
export const COPIES = 4;

const ANYTIME = new Set([0, 8, 9, FLIP, SHIL]);

export function buildDeck() {
  const cards = [];
  for (let v = 0; v <= SHIL; v++) {
    for (let i = 0; i < COPIES; i++) cards.push({ id: cards.length, v });
  }
  return cards;
}

export function shuffle(cards, rnd = Math.random) {
  for (let i = cards.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [cards[i], cards[j]] = [cards[j], cards[i]];
  }
  return cards;
}

// The number the next player has to answer, or null when the pile is empty.
// See-through (9) and Flip cards show whatever lies beneath them.
export function pileValue(pile) {
  if (!pile.length) return null;
  for (let i = pile.length - 1; i >= 0; i--) {
    if (pile[i].v !== 9 && pile[i].v !== FLIP) return pile[i].v;
  }
  return pile.some(c => c.v === 9) ? 9 : 0;
}

export function fits(v, value) {
  if (value === null || ANYTIME.has(v)) return true;
  return value === 5 ? v <= 5 : v === 5 ? value < 5 : v >= value;
}

export function newRound(seats, rnd = Math.random) {
  const stock = shuffle(buildDeck(), rnd);
  const players = seats.map(() => ({
    down: stock.splice(0, 3), up: stock.splice(0, 3), hand: stock.splice(0, 3),
    ready: false, out: false, due: false, fine: false,
  }));
  return { phase: 'swap', players, stock, pile: [], burned: 0, turn: -1, dir: 1, order: [], loser: -1 };
}

export const cardsLeft = p => p.hand.length + p.up.length + p.down.length;
const active = s => s.players.filter(p => !p.out).length;

export function zoneOf(p) {
  return p.hand.length ? 'hand' : p.up.length ? 'up' : 'down';
}

// Seat reached after `steps` moves, counting only players who are still in.
function step(s, from, steps) {
  const n = s.players.length;
  let i = from;
  while (steps > 0) {
    i = (i + s.dir + n) % n;
    if (!s.players[i].out) steps--;
  }
  return i;
}

// How many cards a player has to draw now: back up to 3 after their last play,
// or the penalty for having forgotten, which waits until it is their turn.
export function owed(s, seat) {
  const p = s.players[seat];
  if (p.fine) return s.phase === 'play' && s.turn === seat ? Math.min(FORGOT, s.stock.length) : 0;
  if (!p.due || p.out || !['play', 'target', 'answer'].includes(s.phase)) return 0;
  return Math.max(0, Math.min(HAND - p.hand.length, s.stock.length));
}

function draw(s, seat, n) {
  const p = s.players[seat];
  n = Math.min(n, s.stock.length);
  for (let i = 0; i < n; i++) p.hand.push(s.stock.pop());
  p.due = p.fine = false;
  return n;
}

// Everyone holding the lowest number. The first of them to throw it starts.
function open(s, rnd) {
  for (let v = 1; v <= 13; v++) {
    const who = s.players.map((p, i) => (p.hand.some(c => c.v === v) ? i : -1)).filter(i => i >= 0);
    if (!who.length) continue;
    s.phase = 'open';
    s.first = { v, who };
    s.turn = who.length === 1 ? who[0] : -1;
    return { e: 'start', p: s.turn, v, who };
  }
  s.phase = 'play';
  s.turn = Math.floor(rnd() * s.players.length);
  return { e: 'start', p: s.turn, v: null, who: [s.turn] };
}

function retire(s, seat, ev) {
  const p = s.players[seat];
  if (p.out || cardsLeft(p)) return;
  p.out = true;
  s.order.push(seat);
  ev.push({ e: 'out', p: seat, rank: s.order.length });
}

// Ends the move: retire the player if they are empty, then pass the turn.
function finish(s, seat, ev, { again = false, steps = 1 } = {}) {
  const p = s.players[seat];
  retire(s, seat, ev);
  if (active(s) <= 1) {
    s.loser = s.players.findIndex(q => !q.out);
    s.phase = 'over';
    s.turn = -1;
    ev.push({ e: 'over', p: s.loser });
    return;
  }
  s.phase = 'play';
  if (again && !p.out) return;
  s.turn = step(s, seat, steps);
}

function burn(s, seat, ev, why) {
  s.burned += s.pile.length;
  ev.push({ e: 'burn', p: seat, why, n: s.pile.length });
  s.pile = [];
}

// Cards have already left the player's zone; put them on the pile.
function land(s, seat, cards, ev) {
  const p = s.players[seat];
  const v = cards[0].v;
  const before = pileValue(s.pile);
  p.due = true;

  if (v === SHIL) {
    s.burned += cards.length;
    if (!s.pile.length) return finish(s, seat, ev);
    s.chain = [seat];
    return choose(s, seat, ev);
  }

  if (v === FLIP) {
    for (const c of cards) {
      s.pile.push(c);
      if (s.pile.length > 1) s.pile.push(s.pile.shift());
    }
    ev.push({ e: 'flip', p: seat, card: s.pile[s.pile.length - 1] });
    return finish(s, seat, ev);
  }

  s.pile.push(...cards);

  if (v === 8) {
    burn(s, seat, ev, 'burn');
    return finish(s, seat, ev, { again: true });
  }
  const top = s.pile.slice(-4);
  if (top.length === 4 && top.every(c => c.v === v)) {
    burn(s, seat, ev, 'four');
    return finish(s, seat, ev, { again: true });
  }

  // Skip and Reverse only work when they land on something lower.
  const lower = before === null || before < v;
  if (v === 6 && lower) {
    const skipped = [];
    for (let k = 1; k <= cards.length; k++) skipped.push(step(s, seat, k));
    ev.push({ e: 'skip', p: seat, who: skipped });
    // Count seats before retiring this player so the skip lands on the right people.
    const out = cardsLeft(p) === 0;
    let to = step(s, seat, cards.length + 1);
    if (out && to === seat) to = step(s, seat, 1);
    finish(s, seat, ev, { again: true });
    if (s.phase === 'play') s.turn = to;
    return;
  }
  if (v === 7 && lower && active(s) > 2 && cards.length % 2) {
    s.dir = -s.dir;
    ev.push({ e: 'reverse', p: seat, dir: s.dir });
  }
  finish(s, seat, ev);
}

// Shil: the thrower picks who takes the pile, even a player who is already out.
// s.chain lists everyone who has thrown one, starting with whose turn it was.
function choose(s, seat, ev) {
  s.phase = 'target';
  s.turn = seat;
  if (s.players.length === 2) aim(s, seat, 1 - seat, ev);
}

// Someone holding a Shil of their own may answer instead of taking the pile.
const answers = p => (p.out || zoneOf(p) === 'down' ? [] : p[zoneOf(p)].filter(c => c.v === SHIL));

function aim(s, seat, target, ev) {
  s.chain ??= [seat]; // rooms saved by an older version have none
  if (!answers(s.players[target]).length) return dump(s, seat, target, ev);
  s.phase = 'answer';
  s.turn = target;
  ev.push({ e: 'aim', p: seat, target }); // also starts a fresh clock for the target
}

function dump(s, seat, target, ev) {
  const n = s.pile.length;
  s.players[target].hand.push(...s.pile);
  s.pile = [];
  ev.push({ e: 'shil', p: seat, target, n });
  if (s.players[target].out) {
    Object.assign(s.players[target], { out: false, due: false, fine: false });
    s.order = s.order.filter(i => i !== target);
    ev.push({ e: 'back', p: target });
  }
  const chain = s.chain;
  s.chain = null;
  chain.forEach(i => retire(s, i, ev));
  finish(s, chain[0], ev);
}

function takePile(s, seat) {
  const n = s.pile.length;
  s.players[seat].hand.push(...s.pile);
  s.pile = [];
  return n;
}

export function canTake(s, seat) {
  const p = s.players[seat];
  const zone = zoneOf(p);
  if (zone === 'down' || !s.pile.length || owed(s, seat)) return false;
  const value = pileValue(s.pile);
  return !p[zone].some(c => fits(c.v, value));
}

// Applies one action for one seat. Returns a list of public events,
// or null when the action is not allowed (the state is then unchanged).
// `spare` lists seats that get a normal draw instead of the penalty, for when
// the next player was too quick to give them a fair chance.
export function act(s, seat, a, rnd = Math.random, spare = null) {
  if (!s.players[seat] || !a || typeof a !== 'object') return null;

  if (a.t === 'draw') {
    const n = owed(s, seat);
    return n ? [{ e: 'draw', p: seat, n: draw(s, seat, n) }] : null;
  }

  // Picking a target or answering a Shil does not count as the next player's move.
  const late = s.phase === 'play' ? s.players.map((_, i) => i).filter(i => i !== seat && owed(s, i)) : [];
  const ev = move(s, seat, a, rnd);
  if (!ev || s.phase === 'over') return ev;
  s.players[seat].fine = false; // nothing was left to draw
  // Someone else has played, so anyone who had not drawn yet forgot to.
  for (const i of late) {
    if (spare?.has(i)) {
      const n = owed(s, i);
      if (n) ev.push({ e: 'draw', p: i, n: draw(s, i, n) });
    } else {
      s.players[i].due = false;
      s.players[i].fine = true;
      ev.push({ e: 'forgot', p: i, n: FORGOT });
    }
  }
  return ev;
}

function move(s, seat, a, rnd) {
  const p = s.players[seat];
  const ev = [];

  if (s.phase === 'swap') {
    if (p.ready) return null;
    if (a.t === 'swap') {
      const h = p.hand.findIndex(c => c.id === a.hand);
      const u = p.up.findIndex(c => c.id === a.up);
      if (h < 0 || u < 0) return null;
      [p.hand[h], p.up[u]] = [p.up[u], p.hand[h]];
      return ev;
    }
    if (a.t !== 'ready') return null;
    p.ready = true;
    ev.push({ e: 'ready', p: seat });
    if (s.players.every(q => q.ready)) {
      ev.push(open(s, rnd));
    }
    return ev;
  }

  if (s.phase === 'open') {
    if (a.t !== 'play' || !s.first.who.includes(seat) || !Array.isArray(a.ids) || !a.ids.length) return null;
    const cards = p.hand.filter(c => a.ids.includes(c.id));
    if (cards.length !== a.ids.length || cards.some(c => c.v !== s.first.v)) return null;
    s.phase = 'play';
    s.turn = seat;
    if (s.first.who.length > 1) ev.push({ e: 'fastest', p: seat });
  }

  if (s.turn !== seat) return null;

  if (s.phase === 'target') {
    const t = a.target;
    if (a.t !== 'target' || !Number.isInteger(t) || t === seat || !s.players[t]) return null;
    aim(s, seat, t, ev);
    return ev;
  }
  if (s.phase === 'answer') {
    const by = s.chain[s.chain.length - 1];
    if (a.t === 'accept') { dump(s, by, seat, ev); return ev; }
    const card = a.t === 'play' && Array.isArray(a.ids) && a.ids.length === 1 && answers(p).find(c => c.id === a.ids[0]);
    if (!card) return null;
    const zone = zoneOf(p);
    p[zone] = p[zone].filter(c => c !== card);
    p.due = true;
    s.burned++;
    s.chain.push(seat);
    ev.push({ e: 'play', p: seat, cards: [card], zone }, { e: 'answer', p: seat, to: by });
    choose(s, seat, ev);
    return ev;
  }
  if (s.phase !== 'play') return null;

  const zone = zoneOf(p);
  // You should draw first. Throwing from your hand anyway costs 3 cards and the turn.
  const hasty = owed(s, seat) > 0;
  if (hasty && (a.t !== 'play' || zone !== 'hand')) return null;

  if (a.t === 'play') {
    if (zone === 'down' || !Array.isArray(a.ids) || !a.ids.length) return null;
    const ids = new Set(a.ids);
    const cards = p[zone].filter(c => ids.has(c.id));
    if (cards.length !== a.ids.length || cards.some(c => c.v !== cards[0].v)) return null;
    if (cards[0].v === SHIL && cards.length > 1) return null;
    if (!fits(cards[0].v, pileValue(s.pile))) return null;
    p[zone] = p[zone].filter(c => !ids.has(c.id));
    ev.push({ e: 'play', p: seat, cards, zone });
    if (hasty) ev.push({ e: 'hasty', p: seat, n: draw(s, seat, FORGOT) });
    land(s, seat, cards, ev);
    // Not even a burn or a skip gives another go.
    if (hasty && s.phase === 'play' && s.turn === seat) s.turn = step(s, seat, 1);
    return ev;
  }

  if (a.t === 'blind') {
    if (zone !== 'down' || !Number.isInteger(a.i) || !p.down[a.i]) return null;
    const [card] = p.down.splice(a.i, 1);
    const ok = fits(card.v, pileValue(s.pile));
    ev.push({ e: 'blind', p: seat, card, ok });
    if (ok) {
      ev.push({ e: 'play', p: seat, cards: [card], zone });
      land(s, seat, [card], ev);
    } else {
      p.hand.push(card);
      ev.push({ e: 'take', p: seat, n: takePile(s, seat) + 1 });
      finish(s, seat, ev);
    }
    return ev;
  }

  if (a.t === 'take') {
    if (!canTake(s, seat)) return null;
    ev.push({ e: 'take', p: seat, n: takePile(s, seat) });
    finish(s, seat, ev);
    return ev;
  }
  return null;
}

// What one seat is allowed to know. This is all the screen, the bots and
// online players ever receive.
export function viewFor(s, seat) {
  return {
    you: seat,
    phase: s.phase,
    turn: s.turn,
    dir: s.dir,
    stock: s.stock.length,
    burned: s.burned,
    pileCount: s.pile.length,
    pileTop: s.pile.slice(-4),
    value: pileValue(s.pile),
    order: s.order.slice(),
    loser: s.loser,
    hand: s.players[seat] ? s.players[seat].hand.slice() : [],
    first: s.phase === 'open' ? s.first : null,
    owe: s.players[seat] ? owed(s, seat) : 0,
    fine: !!s.players[seat]?.fine,
    by: s.phase === 'answer' ? s.chain[s.chain.length - 1] : -1,
    canTake: s.phase === 'play' && s.turn === seat && canTake(s, seat),
    players: s.players.map(p => ({
      handN: p.hand.length, up: p.up.slice(), downN: p.down.length, ready: p.ready, out: p.out,
    })),
  };
}
