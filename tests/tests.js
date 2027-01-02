// Open tests/index.html through any local web server to run these.
import { FLIP, SHIL, buildDeck, newRound, act, owed, fits, pileValue, viewFor, cardsLeft } from '../js/engine.js';
import { botMove } from '../js/bot.js';
import { Match } from '../js/host.js';
import { Room } from '../server/room.js';

const lines = [];
let failed = 0;
function test(name, fn) {
  try { fn(); lines.push('ok    ' + name); }
  catch (e) { failed++; lines.push('FAIL  ' + name + '\n      ' + e.message); }
}
function eq(got, want, what = '') {
  const a = JSON.stringify(got), b = JSON.stringify(want);
  if (a !== b) throw new Error(`${what} got ${a}, wanted ${b}`);
}

let uid = 1000;
const C = v => ({ id: uid++, v });
// A state in the middle of play. hands: arrays of values.
function table(hands, pile = [], extra = {}) {
  return {
    phase: 'play', stock: [], pile: pile.map(C), burned: 0, turn: 0, dir: 1, order: [], loser: -1,
    players: hands.map(h => ({ hand: h.map(C), up: [], down: [C(1)], ready: true, out: false })), ...extra,
  };
}
const play = (s, seat, v, n = 1) =>
  act(s, seat, { t: 'play', ids: s.players[seat].hand.filter(c => c.v === v).slice(0, n).map(c => c.id) });

// Small seeded generator so a failing game can be replayed.
const seeded = a => () => {
  a = (a + 0x6d2b79f5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

test('deck has 4 copies of all 16 cards', () => {
  const d = buildDeck();
  eq(d.length, 64); eq(new Set(d.map(c => c.id)).size, 64);
  for (let v = 0; v <= SHIL; v++) eq(d.filter(c => c.v === v).length, 4, v);
});
test('deal is 3 down, 3 up, 3 in hand', () => {
  const s = newRound([0, 0, 0, 0, 0, 0]);
  s.players.forEach(p => eq([p.down.length, p.up.length, p.hand.length], [3, 3, 3]));
  eq(s.stock.length, 10);
});
test('equal or higher is playable, lower is not', () => {
  eq([fits(7, 7), fits(10, 7), fits(6, 7), fits(1, null)], [true, true, false, true]);
});
test('cards on the table keep their places', () => {
  const s = newRound([0, 0], seeded(5)); const p = s.players[0];
  Object.assign(s, { phase: 'play', turn: 0, stock: [], pile: [] }); p.hand = []; p.up = [C(12), C(1), C(5)]; p.down = [C(2), C(3), C(4)];
  const go = a => { s.turn = 0; s.pile = []; return act(s, 0, a); }, at = () => { const v = viewFor(s, 1).players[0]; return [v.up.map(c => c.v), v.upAt, v.downAt]; };
  go({ t: 'play', ids: [p.up[1].id] }); eq(at(), [[12, 5], [0, 2], [0, 1, 2]], 'the middle one left');
  go({ t: 'play', ids: [p.up[0].id] }); eq(at(), [[5], [2], [0, 1, 2]]);
  go({ t: 'play', ids: [p.up[0].id] }); go({ t: 'blind', i: 1 }); eq(at(), [[], [], [0, 2]], 'hidden cards too');
  delete p.downAt; eq(viewFor(s, 1).players[0].downAt, [0, 1], 'rooms from before');
});
test('0, Flip and Shil go on anything', () => {
  for (const v of [0, FLIP, SHIL]) { eq(fits(v, 13), true, v); eq(fits(v, 5), true, v); }
});
test('8 and 9 are placed like any other number', () => {
  eq([null, 0, 7, 8, 9, 12].map(on => fits(8, on)), [true, true, true, true, false, false]);
  eq([null, 0, 8, 9, 10, 12].map(on => fits(9, on)), [true, true, true, true, false, false]);
  eq([fits(8, 5), fits(9, 5)], [false, false], 'a 5 asks for 5 or less');
  const s = table([[9, 8, 1], [1]], [12]); eq([play(s, 0, 9), play(s, 0, 8), viewFor(s, 0).canTake], [null, null, true]);
  const g = table([[9, 1], [8, 7, 1]], [7]); play(g, 0, 9); eq([pileValue(g.pile), !!play(g, 1, 8)], [7, true], 'an 8 answers the 7 under a 9');
});
test('5 goes on lower numbers and must be answered with 5 or less', () => {
  eq([fits(5, 4), fits(5, 5), fits(5, 6), fits(3, 5), fits(6, 5), fits(13, 5)], [true, true, false, true, false, false]);
});
test('see-through shows the card beneath, or counts as 9 alone', () => {
  eq([pileValue([C(9)]), pileValue([C(12), C(9)]), pileValue([C(4), C(9), C(FLIP)])], [9, 12, 4]);
});
test('a 9 on another 9, or brought up by a flip, counts as 9', () => {
  eq([pileValue([C(7), C(9), C(9)]), pileValue([C(5), C(9), C(9), C(9)])], [9, 9]);
  const s = table([[FLIP, 1], [8, 9, 12]], [9, 4, 12]); play(s, 0, FLIP);
  eq([s.pile.map(c => c.v), viewFor(s, 1).value], [[4, 12, FLIP, 9], 9]); eq(play(s, 1, 8), null); eq(!!play(s, 1, 9), true);
  const two = table([[9, 9, 1], [1]], [3]); play(two, 0, 9, 2); eq(pileValue(two.pile), 9, 'two together');
  const plain = table([[9, 1], [1]], [4, 12]); plain.pile = [C(12), C(4)]; play(plain, 0, 9); eq(pileValue(plain.pile), 4, 'one 9 is still see-through');
  const t = table([[FLIP, 1], [1]], [9, 12]); play(t, 0, FLIP); act(t, 1, { t: 'take' });
  eq(t.players[1].hand.some(c => 'up' in c), false, 'in the hand it is an ordinary 9 again');
});
test('the lowest card in hand is thrown first', () => {
  const s = table([[4, 6, 7], [0, 3, 9], [8, 11, 12]], [], { phase: 'swap', turn: -1 });
  s.players.forEach(p => { p.ready = false; });
  act(s, 0, { t: 'ready' }); act(s, 1, { t: 'ready' });
  eq(act(s, 2, { t: 'ready' }).pop(), { e: 'start', p: 1, v: 3, who: [1] });
  eq([play(s, 0, 4), play(s, 1, 9)], [null, null], 'only the 3 may be thrown');
  play(s, 1, 3); eq([s.phase, s.turn, s.pile.length], ['play', 2, 1]);
});
test('a tie for the lowest goes to whoever throws first', () => {
  const s = table([[4, 6], [2, 9], [2, 11], [5]], [], { phase: 'swap', turn: -1 });
  s.players.forEach(p => { p.ready = false; });
  [0, 1, 2, 3].forEach(i => act(s, i, { t: 'ready' }));
  eq([s.phase, s.turn, s.first], ['open', -1, { v: 2, who: [1, 2] }]);
  eq(play(s, 0, 4), null);
  eq(play(s, 2, 2)[0], { e: 'fastest', p: 2 });
  eq(play(s, 1, 2), null, 'too late'); eq(s.turn, 3);
});
test('swap moves cards only before you are ready', () => {
  const s = newRound([0, 0]);
  const p = s.players[0], h = p.hand[0].id, u = p.up[0].id;
  act(s, 0, { t: 'swap', hand: h, up: u });
  eq([p.hand[0].id, p.up[0].id], [u, h]);
  act(s, 0, { t: 'ready' });
  eq(act(s, 0, { t: 'swap', hand: u, up: h }), null);
});
test('you draw by hand, back to 3 and never above', () => {
  const s = table([[4, 4, 6], [1]], [2], { stock: [10, 11, 12, 13].map(C) });
  play(s, 0, 4, 2); eq([s.players[0].hand.length, owed(s, 0)], [1, 2]);
  act(s, 0, { t: 'draw' }); eq([s.players[0].hand.length, s.stock.length], [3, 2]);
  eq(act(s, 0, { t: 'draw' }), null, 'only once');
  const t = table([[4, 5, 6, 7, 7], [1]], [2], { stock: [10].map(C) });
  play(t, 0, 4); eq([owed(t, 0), act(t, 0, { t: 'draw' })], [0, null]);
});
test('you can draw any time until you play again, and the next player playing costs nothing', () => {
  const make = () => { const s = table([[4, 6, 7], [5, 5, 9], [13, 13, 13]], [2], { stock: [10, 11, 12, 13, 1].map(C) }); play(s, 0, 4); return s; };
  const s = make(); eq(play(s, 1, 9).map(e => e.e), ['play']); eq([s.players[0].hand.length, owed(s, 0)], [2, 1], 'no penalty yet');
  eq(act(s, 0, { t: 'draw' }), [{ e: 'draw', p: 0, n: 1 }], 'on someone else\'s turn');
  const o = make(); play(o, 1, 9); play(o, 2, 13); eq(o.turn, 0); act(o, 0, { t: 'draw' }); eq([o.players[0].hand.length, owed(o, 0), o.turn], [3, 0, 0], 'or on your own');
});
test('throwing again without having drawn costs 3 cards and the turn', () => {
  const at = (hands, pile, extra) => { const s = table(hands, pile, { stock: [10, 11, 12, 13, 1].map(C), ...extra }); s.players[0].due = true; return s; };
  const s = at([[4, 6], [1], [1]], [2]);
  eq(play(s, 0, 4).map(e => [e.e, e.n]), [['play', undefined], ['forgot', 3]]);
  eq([s.players[0].hand.length, s.pile.length, s.turn, owed(s, 0)], [4, 2, 1, 0]);
  const b = at([[8, 6], [1], [1]], [2]); play(b, 0, 8); eq([b.pile.length, b.turn], [0, 1], 'a burn gives no extra go');
  const k = at([[6, 1], [1]], [2]); play(k, 0, 6); eq(k.turn, 1, 'nor does a skip');
  const o = at([[4], [1], [1]], [2]); o.players[0].down = []; play(o, 0, 4); eq([o.players[0].out, o.players[0].hand.length], [false, 3], 'not out');
  const h = at([[SHIL, 4], [1], [1]], [2]); play(h, 0, SHIL); eq([h.phase, h.players[0].hand.length], ['target', 4]); act(h, 0, { t: 'target', target: 2 }); eq(h.turn, 1);
  const u = at([[], [1]], [2]); u.players[0].up = [C(4)]; act(u, 0, { t: 'play', ids: [u.players[0].up[0].id] }); eq([u.players[0].hand.length, u.turn], [3, 1], 'also from the visible row');
  const d = at([[], [1]], [2]); d.players[0].down = [C(4), C(5)]; act(d, 0, { t: 'blind', i: 0 }); eq([d.players[0].hand.length, d.turn], [3, 1], 'also a hidden card');
  const bad = at([[3, 6], [1]], [5]); eq([play(bad, 0, 6), bad.players[0].hand.length], [null, 2], 'a card that does not fit costs nothing');
  const e = at([[4, 6], [1]], [2], { stock: [] }); eq(play(e, 0, 4).length, 1, 'no stock, nothing to forget');
  const full = at([[4, 6, 7, 9], [1]], [2]); eq(play(full, 0, 4).length, 1, 'nor with 3 or more cards');
  const t = at([[3, 4], [1]], [12]); eq(act(t, 0, { t: 'take' }).length, 1, 'taking the pile is not a throw');
});
test('after a burn you can draw first and keep your extra turn', () => {
  const s = table([[8, 6, 7], [1]], [2], { stock: [10, 11].map(C) }); play(s, 0, 8);
  eq(s.turn, 0); act(s, 0, { t: 'draw' }); play(s, 0, 6); eq([s.players[0].hand.length], [2]);
});
test('different numbers cannot be played together', () => {
  const s = table([[4, 6], [1]], [2]);
  eq(act(s, 0, { t: 'play', ids: s.players[0].hand.map(c => c.id) }), null);
});
test('same card listed twice is rejected', () => {
  const s = table([[4, 6], [1]], [2]); const id = s.players[0].hand[0].id;
  eq(act(s, 0, { t: 'play', ids: [id, id] }), null);
});
test('taking the pile is only allowed with nothing to play', () => {
  const s = table([[3, 13], [1]], [12]); eq(act(s, 0, { t: 'take' }), null);
  const t = table([[3, 4], [1]], [2, 12]); act(t, 0, { t: 'take' });
  eq([t.players[0].hand.length, t.pile.length, t.turn], [4, 0, 1]);
});
test('skip passes one player each', () => {
  const s = table([[6, 6, 1], [1], [1], [1]], [2]); play(s, 0, 6); eq(s.turn, 2);
  const t = table([[6, 6, 1], [1], [1], [1]], [2]); play(t, 0, 6, 2); eq(t.turn, 3);
});
test('three 6s skip three times, the thrower too', () => {
  const go = n => { const s = table([[6, 6, 6, 1], ...Array(n - 1).fill([1])], [2]); return [play(s, 0, 6, 3).find(e => e.e === 'skip').who, s.turn]; };
  eq([2, 3, 4, 5].map(go), [[[1, 0, 1], 0], [[1, 2, 0], 1], [[1, 2, 3], 0], [[1, 2, 3], 4]]);
  const out = table([[6, 6, 6], [1], [1]], [2]); out.players[0].down = [];
  eq([play(out, 0, 6, 3).find(e => e.e === 'skip').who, out.turn], [[1, 2, 1], 2], 'not once they are out');
  const end = table([[6], [1]], [2]); end.players[0].down = []; eq([!!play(end, 0, 6), end.phase, end.loser], [true, 'over', 1]);
});
test('every 7 turns the direction again', () => {
  const go = n => { const s = table([[7, 7, 7, 1], [1], [1], [1]], [2]), e = play(s, 0, 7, n).find(e => e.e === 'reverse'); return [e.n, e.dir, s.dir, s.turn]; };
  eq([1, 2, 3].map(go), [[1, -1, -1, 3], [2, 1, 1, 1], [3, -1, -1, 3]]);
});
test('skip with two players gives you another turn', () => {
  const s = table([[6, 1], [1]], [2]); play(s, 0, 6); eq(s.turn, 0);
});
test('6 and 7 work on an equal card too, and on what a 9 shows', () => {
  const s = table([[6, 1], [6, 1], [1], [1]], [6]); play(s, 0, 6); eq(s.turn, 2);
  const t = table([[7, 1], [1], [7, 1]], [2]); play(t, 0, 7); eq([t.dir, t.turn], [-1, 2]); play(t, 2, 7); eq([t.dir, t.turn], [1, 0]);
  const g = table([[6, 1], [1], [1]], [6, 9]); play(g, 0, 6); eq(g.turn, 2);
  eq([5, 6, 7, 8, 9].map(v => [v - 1, v, v + 1].map(on => fits(v, on))), [[true, true, false], [false, true, false], [true, true, false], [true, true, false], [true, true, false]]);
});
test('skip played as a last card still skips', () => {
  const s = table([[6], [1], [1], [1]], [2]); s.players[0].down = [];
  play(s, 0, 6); eq([s.players[0].out, s.turn], [true, 2]);
});
test('reverse changes direction with 3+, not with 2', () => {
  const s = table([[7, 1], [1], [1]], [2]); play(s, 0, 7); eq([s.dir, s.turn], [-1, 2]);
  const t = table([[7, 1], [1]], [2]); play(t, 0, 7); eq([t.dir, t.turn], [1, 1]);
});
test('burn clears the pile and plays again', () => {
  const s = table([[8, 1], [1]], [2, 7]); play(s, 0, 8); eq([s.pile.length, s.turn, s.burned], [0, 0, 3]);
});
test('fourth equal card burns even across players', () => {
  const s = table([[4, 1], [1]], [2, 4, 4, 4]); play(s, 0, 4); eq([s.pile.length, s.turn], [0, 0]);
  const t = table([[4, 1], [1]], [4, 2, 4, 4]); play(t, 0, 4); eq([t.pile.length, t.turn], [5, 1]);
});
test('flip brings the bottom card to the top', () => {
  const s = table([[FLIP, 1], [1]], [3, 7, 13]); play(s, 0, FLIP);
  eq([s.pile.map(c => c.v), pileValue(s.pile)], [[7, 13, FLIP, 3], 3]);
});
test('flip on an empty pile lets anything follow', () => {
  const s = table([[FLIP, 1], [1]]); play(s, 0, FLIP); eq(pileValue(s.pile), 0);
});
test('Shil makes a chosen player take the pile, then leaves the game', () => {
  const s = table([[SHIL, 1], [1], [1]], [3, 7]); play(s, 0, SHIL); eq(s.phase, 'target');
  eq(act(s, 0, { t: 'target', target: 0 }), null, 'self');
  act(s, 0, { t: 'target', target: 2 });
  eq([s.players[2].hand.length, s.pile.length, s.burned, s.turn], [3, 0, 1, 1]);
});
test('Shil can bring back a player who already got out', () => {
  const s = table([[SHIL, 1], [1], []], [3, 7]); s.players[2] = { ...s.players[2], down: [], out: true }; s.order = [2];
  play(s, 0, SHIL); eq(s.phase, 'target');
  eq(act(s, 0, { t: 'target', target: 2 }).map(e => e.e), ['shil', 'back']);
  eq([s.players[2].out, s.players[2].hand.length, s.order, s.turn], [false, 2, [], 1]);
  play(s, 1, 1); eq(s.turn, 2, 'they play again');
  const t = table([[SHIL], [1], []], [3]); t.players[0].down = []; t.players[2] = { ...t.players[2], down: [], out: true }; t.order = [2];
  play(t, 0, SHIL); act(t, 0, { t: 'target', target: 2 });
  eq([t.phase, t.order, t.players[0].out, t.turn], ['play', [0], true, 1], 'thrown as a last card');
});
test('bringing a winner back moves everyone behind them up a place', () => {
  const s = table([[SHIL, 1, 2], [], [], [], [1, 1]], [3]);
  for (const i of [1, 2, 3]) s.players[i] = { ...s.players[i], down: [], out: true };
  s.order = [1, 2, 3];
  play(s, 0, SHIL); act(s, 0, { t: 'target', target: 1 }); eq(s.order, [2, 3], '2nd is now 1st and 3rd is 2nd');
  eq(s.turn, 1); eq(play(s, 1, 3).find(e => e.e === 'out').rank, 3, 'the old 1st gets out again as 3rd'); eq(s.order, [2, 3, 1]);
});
test('Shil can be answered with another Shil', () => {
  const make = (extra = {}) => { const s = table([[SHIL, 1], [SHIL, 1], [1]], [3, 7, 9], { stock: [10, 11, 12, 13].map(C), ...extra }); play(s, 0, SHIL); return s; };
  const s = make(); eq(act(s, 0, { t: 'target', target: 1 }).map(e => e.e), ['aim']); eq([s.phase, s.turn, viewFor(s, 1).by], ['answer', 1, 0]);
  eq([act(s, 0, { t: 'accept' }), play(s, 1, 1), act(s, 1, { t: 'take' })], [null, null, null]);
  eq(play(s, 1, SHIL).map(e => e.e), ['play', 'answer']); eq([s.phase, s.turn, s.burned, owed(s, 0), owed(s, 1)], ['target', 1, 2, 2, 2]);
  eq(act(s, 1, { t: 'target', target: 0 }).map(e => e.e), ['shil']); eq([s.players[0].hand.length, s.phase, s.turn], [4, 'play', 1], 'the turn passes as usual');
  const a = make(); act(a, 0, { t: 'target', target: 1 }); act(a, 1, { t: 'accept' }); eq([a.players[1].hand.length, a.turn, a.chain], [5, 1, null]);
  const n = make(); act(n, 0, { t: 'target', target: 2 }); eq([n.phase, n.players[2].hand.length], ['play', 4], 'no Shil, no answer');
  const d = table([[SHIL, 1], [SHIL, 1]], [3, 7]); play(d, 0, SHIL); eq([d.phase, d.turn], ['answer', 1]); play(d, 1, SHIL); eq([d.players[0].hand.length, d.phase, d.turn], [3, 'play', 1], 'two players');
  const l = table([[SHIL], [SHIL], [1]], [3]); l.players[0].down = []; l.players[1].down = [];
  play(l, 0, SHIL); act(l, 0, { t: 'target', target: 1 }); play(l, 1, SHIL); act(l, 1, { t: 'target', target: 2 });
  eq([l.order, l.phase, l.loser], [[0, 1], 'over', 2], 'both were on their last card');
  const u = table([[SHIL, 1], [], [1]], [3]); u.players[1].up = [C(SHIL)]; play(u, 0, SHIL); act(u, 0, { t: 'target', target: 1 }); eq(u.phase, 'answer', 'from the visible row once the hand is empty');
});
test('a bot whose cards change while it answers does not get stuck', () => {
  const s = table([[SHIL, 1], [], [1]], [3, 7, 9], { stock: [10, 11, 12].map(C) }); s.players[1].up = [C(SHIL)];
  play(s, 0, SHIL); s.players[1].due = true; act(s, 0, { t: 'target', target: 1 }); act(s, 1, { t: 'draw' });
  const a = botMove(viewFor(s, 1)); eq(a, { t: 'accept' }); eq(!!act(s, 1, a), true);
});
test('whoever answers a Shil gets a full turn of time', () => {
  const m = new Match([0, 1, 2].map(i => ({ name: 'P' + i, kind: 'remote' })), () => {}, { timed: true, wake: () => {} });
  m.state = table([[SHIL, 1], [SHIL, 1], [1]], [3, 7, 9]); m.act(0, { t: 'play', ids: [m.state.players[0].hand[0].id] });
  m.deadline = Date.now() + 1000; m.act(0, { t: 'target', target: 1 }); eq([m.state.phase, m.deadline - Date.now() > 50000], ['answer', true]);
});
test('Shil as a last card still picks a target before you leave', () => {
  const s = table([[SHIL], [1], [1]], [3, 7]); s.players[0].down = [];
  play(s, 0, SHIL); eq([s.phase, s.players[0].out], ['target', false]);
  act(s, 0, { t: 'target', target: 1 }); eq([s.players[0].out, s.turn], [true, 1]);
});
test('a blind card that does not fit comes back with the pile', () => {
  const s = table([[], [1]], [3, 12]); s.players[0].down = [C(4), C(13)];
  act(s, 0, { t: 'blind', i: 0 });
  eq([s.players[0].hand.map(c => c.v).sort((a, b) => a - b), s.players[0].down.length, s.turn], [[3, 4, 12], 1, 1]);
});
test('the last player with cards loses', () => {
  const s = table([[13], [1]], [3]); s.players[0].down = [];
  const ev = play(s, 0, 13); eq([s.phase, s.loser, ev.pop()], ['over', 1, { e: 'over', p: 1 }]);
});
test('views never leak hidden cards', () => {
  const s = newRound([0, 0, 0]);
  const text = JSON.stringify(viewFor(s, 0));
  const hidden = [...s.stock, ...s.players[0].down, ...s.players[1].down, ...s.players[1].hand, ...s.players[2].hand];
  for (const c of hidden) if (text.includes(`"id":${c.id},`)) throw new Error('leaked card ' + c.id);
});
test('junk from the network is refused without changes', () => {
  const s = table([[4, 1], [1]], [2]); const before = JSON.stringify(s);
  for (const a of [null, 1, 'x', {}, { t: 'play' }, { t: 'play', ids: [] }, { t: 'play', ids: ['4'] }, { t: 'play', ids: [null] },
    { t: 'blind', i: 0 }, { t: 'blind', i: 'length' }, { t: 'target', target: 1 }, { t: 'ready' }]) eq(act(s, 0, a), null, JSON.stringify(a));
  eq(act(s, 1, { t: 'take' }), null); eq(JSON.stringify(s), before);
});

// ---------- the room server, with a pretend clock and connections ----------
const realNow = Date.now;
let clock = 0;
const online = (name, fn) => test(name, () => { clock = 1e12; Date.now = () => clock; try { fn(); } finally { Date.now = realNow; } });

// `nap` rebuilds the room from its saved copy before every event, the way
// Cloudflare does after the room has slept.
function lounge({ nap = true } = {}) {
  const L = { saved: null, at: null, writes: 0, cleared: 0, sockets: [], onSend: null };
  const io = {
    sockets: () => L.sockets.filter(ws => ws.open),
    save: d => { L.saved = JSON.stringify(d); L.writes++; },
    clear: () => { L.saved = null; L.at = null; L.cleared++; },
    alarm: at => { if (at !== L.at) L.writes++; L.at = at; },
    heard: ws => ws.heard,
  };
  const wake = () => { if (nap || !L.room) L.room = new Room(io, L.saved && JSON.parse(L.saved)); return L.room; };
  L.connect = () => {
    const ws = {
      open: true, heard: 0, got: [], tag: null,
      send(t) { if (!this.open) throw new Error('closed'); const m = JSON.parse(t); this.got.push(m); L.onSend?.(this, m, t); },
      close() { this.open = false; },
      serializeAttachment(d) { this.tag = d && { ...d }; }, deserializeAttachment() { return this.tag; },
      say(m) { wake().message(this, typeof m === 'string' ? m : JSON.stringify(m)); },
      drop() { this.open = false; wake().close(this); },
      last() { return this.got[this.got.length - 1]; },
    };
    L.sockets.push(ws);
    return ws;
  };
  L.join = (n, extra = {}) => { const ws = L.connect(); ws.key = 'secret-key-of-' + n; ws.say({ t: 'hello', name: n, key: ws.key, ...extra }); return ws; };
  L.ring = () => { clock = Math.max(clock, L.at); L.at = null; wake().alarm(); };
  L.state = () => JSON.parse(L.saved).match.state;
  return L;
}

online('a room opens, fills up and refuses strangers', () => {
  const L = lounge();
  eq(L.join('Lost').last(), { t: 'noRoom' }); eq(L.saved, null);
  const a = L.join('Ann', { create: true }), b = L.join('Bob');
  eq(b.last(), { t: 'lobby', list: [{ name: 'Ann', kind: 'host' }, { name: 'Bob', kind: 'remote' }], you: 1, host: false });
  eq(L.join('Eve', { create: true }).last(), { t: 'taken' });
  b.say({ t: 'start' }); b.say({ t: 'bots', change: 1, name: 'X' }); eq(JSON.parse(L.saved).seats.length, 2, 'guests cannot run the room');
  for (let i = 0; i < 6; i++) a.say({ t: 'bots', change: 1, name: 'B' + i });
  eq(a.last().list.length, 6); eq(L.join('Seven').last(), { t: 'full' });
  a.say({ t: 'bots', change: -1 }); eq(b.last().list.length, 5);
  a.say({ t: 'start' }); eq([a.last().t, b.last().t], ['view', 'view']);
  eq(L.join('Late').last(), { t: 'full' });
});
online('no message ever contains a card its player may not see', () => {
  const allowed = new Set(['play', 'flip', 'blind']);
  let checked = 0, moves = 0, bad = null;
  for (let g = 0; g < 25; g++) {
    const L = lounge({ nap: g % 2 === 0 });
    const people = ['Ann', 'Bob', 'Cat'].map((n, i) => L.join(n, { create: !i }));
    people[0].say({ t: 'bots', change: 1, name: 'Bot' });
    // The room ignores errors while sending, so keep the first one and report it below.
    L.onSend = (ws, m, text) => { try { inspect(ws, m, text); } catch (e) { bad ??= e; } };
    const inspect = (ws, m, text) => {
      for (const o of people) if (text.includes(o.key)) throw new Error('a seat key was sent');
      if (m.t !== 'view') return;
      const s = L.room.match?.state;
      if (!s) return;
      const me = people.indexOf(ws), secret = new Set([...s.stock, ...s.players.flatMap((p, i) => [...p.down, ...(i === me ? [] : p.hand)])].map(c => c.id));
      const look = o => { if (!o || typeof o !== 'object') return; if ('v' in o && 'id' in o && secret.has(o.id)) throw new Error('leaked ' + JSON.stringify(o)); Object.values(o).forEach(look); };
      look(m.view);
      for (const e of m.events) if (!allowed.has(e.e) && (e.card || e.cards)) throw new Error('card in event ' + e.e);
      eq(Object.keys(m.view.players[0]).sort(), ['away', 'bot', 'downAt', 'downN', 'handN', 'losses', 'name', 'out', 'ready', 'up', 'upAt']);
      if (m.view.players.some(p => [...p.upAt, ...p.downAt].some(n => ![0, 1, 2].includes(n)))) throw new Error('places are only 0, 1 or 2');
      checked++;
    };
    people[0].say({ t: 'start' });
    for (let k = 0; L.state().phase !== 'over'; k++, moves++) {
      if (k > 3000) throw new Error('never ends');
      const i = people.findIndex((ws, i) => { const v = ws.last().view; return v.phase === 'swap' ? !v.players[i].ready : v.owe || v.turn === i || (v.phase === 'open' && v.first.who.includes(i)); });
      if (i < 0) { L.ring(); continue; }
      clock += 700;
      const v = people[i].last().view;
      people[i].say({ t: 'act', a: v.owe ? { t: 'draw' } : botMove(v) });
    }
    if (bad) throw bad;
    eq(people[0].last().view.phase, 'over');
    if (g === 24) lines.push(`      ${checked} messages checked, about ${Math.round(L.writes)} saves in the last round`);
  }
});
online('coming back while a bot is about to play for you cancels its move', () => {
  // b's turn in each kind of moment a bot could be deciding.
  const moments = {
    play: s => { s.phase = 'play'; s.pile = [C(3)]; },
    target: s => { s.phase = 'target'; s.chain = [1]; s.pile = [C(3), C(7)]; },
    answer: s => { s.phase = 'answer'; s.chain = [0]; s.pile = [C(3), C(7)]; },
  };
  const move = { play: h => ({ t: 'play', ids: [h[1].id] }), target: () => ({ t: 'target', target: 2 }), answer: () => ({ t: 'accept' }) };
  for (const [name, setUp] of Object.entries(moments)) {
    const L = lounge({ nap: false });
    const a = L.join('Ann', { create: true }), b = L.join('Bob'); L.join('Cat'); a.say({ t: 'start' });
    const m = L.room.match; m.state.players.forEach(p => { p.ready = true; p.due = false; });
    m.state.turn = 1; m.state.players[1].hand = [SHIL, 5, 9].map(C); setUp(m.state); m.push([]); L.room.settle();
    b.drop(); const due = L.at; eq([m.next.seat, due - clock <= 10000], [1, true], name + ': the bot is waiting to play');
    clock = due - 1; const b2 = L.join('Bob');
    const before = JSON.stringify(m.state);
    eq([m.next.seat, m.next.at - clock], [1, 60000], name + ': a full turn of your own');
    clock = due + 5; L.room.alarm(); eq(JSON.stringify(m.state), before, name + ': a late alarm plays nothing');
    b2.say({ t: 'act', a: move[name](m.state.players[1].hand) }); eq(JSON.stringify(m.state) !== before, true, name + ': you play it yourself');
    // One moment too late: the bot has played, and you simply carry on from there.
    const K = lounge({ nap: false }); const c = K.join('Ann', { create: true }), d = K.join('Bob'); K.join('Cat'); c.say({ t: 'start' });
    const k = K.room.match; k.state.players.forEach(p => { p.ready = true; p.due = false; });
    k.state.turn = 1; k.state.players[1].hand = [SHIL, 5, 9].map(C); setUp(k.state); k.push([]); K.room.settle();
    d.drop(); K.ring(); const d2 = K.join('Bob'); eq(d2.last().view.hand.map(x => x.id), k.state.players[1].hand.map(x => x.id), name + ': what the bot left');
    eq(d2.last().view.players[1].away, false);
  }
});
online('the homepage can ask whether a game is still there, without touching it', () => {
  const L = lounge();
  const peek = key => { const ws = L.connect(); ws.say({ t: 'peek', key }); eq(ws.open, false, 'hangs up'); return ws.last(); };
  eq(peek('secret-key-of-Ann'), { t: 'noRoom' }); eq(L.saved, null, 'asking opens no room');
  const a = L.join('Ann', { create: true }), b = L.join('Bob');
  eq(peek('secret-key-of-Bob').t, 'noRoom', 'nothing to return to before the start');
  a.say({ t: 'bots', change: 1, name: 'Bot' }); a.say({ t: 'start' }); b.drop();
  const n = a.got.length;
  eq([peek('secret-key-of-Bob').t, peek('some-other-key-123').t, peek().t], ['here', 'noRoom', 'noRoom']);
  eq([a.got.length, a.last().view.players[1].away], [n, true], 'nobody notices');
  a.drop(); clock += 60000; const at = L.at; peek('secret-key-of-Ann'); eq(L.at, at, 'asking does not keep an empty room open');
  clock = at; L.ring(); eq(peek('secret-key-of-Ann').t, 'noRoom');
});
online('a dropped player gets their own seat and hand back, and only with their key', () => {
  const L = lounge();
  const a = L.join('Ann', { create: true }), b = L.join('Bob');
  a.say({ t: 'start' });
  const hand = b.last().view.hand;
  b.drop();
  eq(a.last().view.players[1].away, true);
  const thief = L.connect(); thief.say({ t: 'hello', name: 'Bob', key: 'some-other-key-123' }); eq(thief.last(), { t: 'full' });
  a.say({ t: 'act', a: { t: 'ready' } });
  eq(L.at - clock, 10000, 'time to come back');
  const b2 = L.join('Bob');
  eq([b2.last().view.you, b2.last().view.hand, a.last().view.players[1].away], [1, hand, false]);
  const b3 = L.join('Bob'); eq([b2.open, b2.last(), b3.last().view.you], [false, { t: 'moved' }, 1], 'second tab takes over');
});
online('when the host leaves, the next player runs the room', () => {
  const L = lounge();
  const a = L.join('Ann', { create: true }); a.say({ t: 'bots', change: 1, name: 'Bot' });
  const b = L.join('Bob'), c = L.join('Cat');
  a.drop(); eq([b.last().host, c.last().host], [true, false]);
  b.say({ t: 'start' }); eq([b.last().host, b.last().view.players.length], [true, 3]);
  b.drop(); eq(c.last().host, true);
  for (let k = 0; k < 3000 && L.state().phase !== 'over'; k++) L.ring();
  c.say({ t: 'next' }); eq([c.last().view.phase, c.last().view.round], ['swap', 2]);
});
online('someone who stops playing is played for, and silence counts as leaving', () => {
  const L = lounge();
  const a = L.join('Ann', { create: true }), b = L.join('Bob');
  a.say({ t: 'start' });
  const t0 = clock; L.ring(); eq(clock - t0, 60000); eq(L.state().phase, 'open');
  L.ring(); eq(L.state().phase, 'play');
  a.heard = clock + 1e6; b.heard = clock - 131000; L.ring(); eq(a.last().view.players[1].away, true);
});
online('an empty room stands still, then is deleted', () => {
  const L = lounge();
  const a = L.join('Ann', { create: true }); a.say({ t: 'bots', change: 1, name: 'Bot' }); a.say({ t: 'start' });
  a.drop(); const before = JSON.stringify(L.state());
  eq(L.at - clock, 600000); clock += 300000;
  const a2 = L.join('Ann'); eq(a2.last().view.you, 0); eq(JSON.stringify(L.state()), before);
  a2.drop(); L.ring(); eq([L.cleared, L.saved, L.at], [1, null, null]);
  eq(L.join('Ann').last(), { t: 'noRoom' });
});
online('junk and floods do not hurt the room', () => {
  const L = lounge({ nap: false });
  const a = L.join('Ann', { create: true }), b = L.join('Bob');
  a.say({ t: 'start' }); const before = JSON.stringify(L.state());
  for (const m of ['', 'x', 'null', '[]', '1', '{"t":"act"}', '{"t":"act","a":{"t":"play","ids":[null]}}', '{"t":"act","a":{"t":"swap","hand":{},"up":[]}}', '{"t":"hello"}', '{"t":"next"}']) b.say(m);
  eq(JSON.stringify(L.state()), before);
  for (let i = 0; i < 60; i++) b.say('{}');
  eq([b.open, a.open, a.last().view.players[1].away], [false, true, true]);
  a.say('x'.repeat(5000)); eq(a.open, false);
});

let answered = 0;
const stats = {};
test('the rounds log keeps every place until a new match starts', () => {
  const m = new Match([0, 1, 2].map(i => ({ name: 'P' + i, kind: 'remote' })), () => {}, { timed: true, wake: () => {} });
  const finish = () => { Object.assign(m.state, table([[4], [], [1, 1]], [2])); m.state.players[0].down = []; Object.assign(m.state.players[1], { down: [], out: true }); m.state.order = [1]; m.act(0, { t: 'play', ids: [m.state.players[0].hand[0].id] }); };
  finish(); eq([m.view(0).log, m.view(2).log.length], [[{ order: [1, 0], loser: 2 }], 1]);
  m.nextRound(); finish(); eq(m.view(1).log.length, 2);
  const back = new Match(null, () => {}, { timed: true, wake: () => {}, saved: JSON.parse(JSON.stringify(m.save())) }); eq(back.view(0).log.length, 2, 'survives sleeping');
  const old = JSON.parse(JSON.stringify(m.save())); delete old.log; eq(new Match(null, () => {}, { wake: () => {}, saved: old }).view(0).log, [], 'rooms from before the log');
  m.nextRound(); finish(); eq([m.matchLoser(), m.view(0).log.length], [2, 3]); m.nextRound(); eq(m.view(0).log, []);
});
test('3000 bot games finish with every card accounted for', () => {
  for (let g = 0; g < 3000; g++) {
    const rnd = seeded(g), n = 2 + (g % 5);
    const s = newRound(Array(n).fill(0), rnd);
    let moves = 0;
    while (s.phase !== 'over') {
      const seat = s.phase === 'swap' ? s.players.findIndex(p => !p.ready) : s.phase === 'open' ? s.first.who[Math.floor(rnd() * s.first.who.length)] : s.turn;
      if (s.players[seat].out) throw new Error(`game ${g}: turn went to a finished player`);
      const a = botMove(viewFor(s, seat), rnd);
      if (s.phase === 'answer' && a.t === 'play') answered++;
      if (!act(s, seat, a, rnd)) throw new Error(`game ${g}: bot tried ${JSON.stringify(a)} in ${s.phase}`);
      if (owed(s, seat) && rnd() < 0.8) act(s, seat, { t: 'draw' }); // sometimes forgets
      const again = s.players[s.turn], loose = s.phase === 'play' && owed(s, s.turn) && again.hand.find(c => fits(c.v, pileValue(s.pile)));
      if (loose && rnd() < 0.3 && !act(s, s.turn, { t: 'play', ids: [loose.id] }, rnd)) throw new Error('forgetful throw refused');
      const total = s.stock.length + s.pile.length + s.burned + s.players.reduce((t, p) => t + cardsLeft(p), 0);
      if (total !== 64) throw new Error(`game ${g}: ${total} cards`);
      if (++moves > 5000) throw new Error(`game ${g} with ${n} players never ends`);
    }
    eq(s.order.length, n - 1);
    const st = (stats[n] ??= { games: 0, moves: 0, max: 0 });
    st.games++; st.moves += moves; st.max = Math.max(st.max, moves);
  }
});

for (const [n, s] of Object.entries(stats)) lines.push(`      ${n} players: ${Math.round(s.moves / s.games)} moves on average, longest ${s.max}`);
// Every file the page loads must carry the stamp of its current contents.
{
  const read = async f => (await fetch(`../${f}`, { cache: 'no-store' })).arrayBuffer();
  const html = new TextDecoder().decode(await read('index.html'));
  const found = [...html.matchAll(/(style\.css|js\/\w+\.js)\?v=(\w+)/g)];
  const old = [];
  for (const [, file, v] of found) {
    const hash = await crypto.subtle.digest('SHA-256', await read(file));
    if ([...new Uint8Array(hash)].map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 10) !== v) old.push(file);
  }
  test('index.html has fresh stamps (run python stamp.py)', () => { eq(old.join(), ''); eq(found.length, 12); });
}

lines.push(`      ${answered} Shils were answered`, '', failed ? `${failed} FAILED` : 'all passed');
const out = document.getElementById('out');
out.textContent = lines.join('\n');
out.className = failed ? 'bad' : '';
window.testsFailed = failed;
