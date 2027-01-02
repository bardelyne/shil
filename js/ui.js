import { FLIP, SHIL, MIN_PLAYERS, MAX_PLAYERS, LOSSES_TO_END, fits } from './engine.js';
import { Match, BEAT_FIRST, BEAT } from './host.js';
import { OnlineRoom, findGame } from './net.js';
import { cleanCode, cleanName } from './text.js';
import { t, setLang, getLang, cardInfo, cardName, SPECIALS, store, botNames } from './i18n.js';
import { sound, soundOn, toggleSound } from './sound.js';
import { makeDrag } from './drag.js';
import { buildHome } from './home.js';
import { clearEffects, center, burst, wave, fire, smoke, implode, wisps, trail } from './fx.js';

const $ = id => document.getElementById(id);
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const FILE = { [FLIP]: 'flip', [SHIL]: 'shil' };
const art = v => `assets/cards/${FILE[v] ?? v}.webp`;
const BACK = 'assets/cards/back.webp';
const SHORT = { [FLIP]: '⇅', [SHIL]: '!' };

function el(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
}
const wait = ms => new Promise(r => setTimeout(r, ms));

// ---------- state ----------
let solo = null;         // Match when playing bots
let room = null;         // OnlineRoom when online
let view = null;         // what this seat can see
let picked = [];         // selected card ids
let swapPick = null;     // hand card waiting to be traded
let soloPlayers = Math.min(MAX_PLAYERS, Math.max(MIN_PLAYERS, Number(store.read('shil-players')) || 4));
let bannerTimer, resultTimer, clockTimer, turnEnds = 0;

const nameOf = i => (i === view.you ? t('you') : view.players[i].name);
const send = a => (solo ? solo.act(0, a) : room?.act(a));

// ---------- screens ----------
function show(id) {
  if ($(id).hidden) clearEffects();
  for (const s of document.querySelectorAll('.screen')) s.hidden = s.id !== id;
}

function applyText() {
  document.querySelectorAll('[data-t]').forEach(n => { n.textContent = t(n.dataset.t); });
  document.querySelectorAll('[data-lang]').forEach(n => { n.lang = getLang() === 'ar' ? 'en' : 'ar'; });
  $('code').placeholder = 'ABCDE';
  renderCounts();
  renderRules();
  if (view) render();
}

function renderCounts() {
  $('counts').replaceChildren(...Array.from({ length: MAX_PLAYERS - MIN_PLAYERS + 1 }, (_, i) => {
    const n = i + MIN_PLAYERS;
    const b = el('button', 'count', n);
    b.type = 'button';
    b.setAttribute('aria-pressed', n === soloPlayers);
    b.onclick = () => {
      soloPlayers = n;
      store.write('shil-players', n);
      for (const o of $('counts').children) o.setAttribute('aria-pressed', o === b);
    };
    return b;
  }));
}

function renderRules() {
  const body = $('rulesBody');
  body.replaceChildren();
  for (const k of ['r1', 'r2', 'r9', 'r3', 'r10', 'r4', 'r5', 'r6', 'r8']) {
    body.append(el('h3', '', t(k)), el('p', '', t(k + 't')));
  }
  const list = el('ul', 'specials');
  for (const v of SPECIALS) {
    const [name, text] = cardInfo(v);
    const li = el('li');
    const img = el('img');
    img.src = art(v); img.alt = ''; img.loading = 'lazy'; img.width = 326; img.height = 442;
    const d = el('div');
    d.append(el('strong', '', v <= 13 ? `${v} · ${name}` : name), el('p', '', text));
    li.append(img, d);
    list.append(li);
  }
  body.append(el('h3', '', t('r7')), list);
}

const myName = () => {
  const n = cleanName($('name').value);
  store.write('shil-name', n);
  return n;
};

// ---------- solo ----------
function startSolo() {
  solo?.stop();
  myName();
  const names = botNames().slice(0, soloPlayers - 1);
  const seats = [{ name: t('you'), kind: 'me' }, ...names.map(name => ({ name, kind: 'bot' }))];
  resetTable();
  show('game');
  solo = new Match(seats, (_, v, ev) => onView(v, ev));
}

function resetTable() {
  dropDeal(); drag.cancel(); dropped.clear(); trade = null;
  endStage();
  view = null; picked = []; swapPick = null;
  clearTimeout(resultTimer);
  $('banner').textContent = '';
  if ($('result').open) $('result').close();
}

// ---------- online ----------
const roomEvents = {
  lobby(list, you, host) {
    show('lobby');
    $('people').replaceChildren(...list.map((p, i) => {
      const li = el('li');
      const n = el('span', 'who', p.name); n.dir = 'auto';
      li.append(n, el('span', 'tag', i === you ? t('you') : p.kind === 'host' ? t('host') : p.kind === 'bot' ? t('bot') : ''));
      return li;
    }));
    $('hostTools').hidden = !host;
    $('startRoom').hidden = !host;
    $('startRoom').disabled = list.length < MIN_PLAYERS;
    $('botPlus').disabled = list.length >= MAX_PLAYERS;
    $('botMinus').disabled = !list.some(p => p.kind === 'bot');
    $('lobbyMsg').textContent = !host ? t('waiting') : list.length < MIN_PLAYERS ? t('needTwo') : t('onlineNote');
  },
  view(v, ev) { show('game'); onView(v, ev || []); keepSeat(); },
  status(s) { $('status').textContent = s ? t(s) : ''; if (!s && view) render(); },
  lost() { quit(); $('netMsg').textContent = t('lost'); },
};

// The seat of the last online game stays in this browser, so closing the tab or
// restarting the phone does not lose it.
const seat = () => { try { return JSON.parse(store.read('shil-seat')); } catch { return null; } };
function keepSeat() {
  if (room && view) store.write('shil-seat', JSON.stringify({ code: room.code, key: room.key }));
}
async function offerReturn() {
  const s = seat();
  const found = s?.key ? await findGame(s.code, s.key) : false;
  if (seat()?.key !== s?.key) return; // another game started meanwhile
  if (!found && s && found !== null) store.write('shil-seat', '');
  $('comeBack').hidden = found === false;
  $('comeBackCode').textContent = s?.code || '';
}
async function comeBack() {
  const s = seat();
  if (!s) return offerReturn();
  const why = await goOnline(() => OnlineRoom.join(s.code, myName(), roomEvents, s.key));
  if (why !== 'noRoom' && why !== 'full') return;
  await offerReturn();
  $('netMsg').textContent = t('gameGone');
}
// Someone who lost their seat's tab can also just type the code again.
async function joinRoom(code) {
  try { return await OnlineRoom.join(code, myName(), roomEvents); }
  catch (e) {
    const s = seat();
    if (e.message !== 'full' || s?.code !== code) throw e;
    return OnlineRoom.join(code, myName(), roomEvents, s.key);
  }
}

// Resolves to the reason when it did not work.
async function goOnline(open) {
  const msg = $('netMsg');
  let why = '';
  const buttons = [$('comeBack'), $('create'), $('solo'), ...$('joinForm').querySelectorAll('button')];
  msg.textContent = t('connecting');
  buttons.forEach(b => { b.disabled = true; });
  try {
    resetTable();
    room = await open();
    $('roomCode').textContent = room.code;
    keepSeat();
    // A reload keeps the code, so you can walk straight back in.
    history.replaceState(null, '', '?room=' + room.code);
    msg.textContent = '';
  } catch (e) {
    room = null;
    why = e.message;
    msg.textContent = t(['noRoom', 'full'].includes(e.message) ? e.message : 'netFail');
  }
  buttons.forEach(b => { b.disabled = false; });
  return why;
}

function quit() {
  solo?.stop(); solo = null;
  room?.leave(); room = null;
  resetTable();
  clearInterval(clockTimer);
  $('status').textContent = '';
  if ($('confirm').open) $('confirm').close();
  if (location.search) history.replaceState(null, '', location.pathname);
  show('home');
  offerReturn();
}

// ---------- incoming updates ----------
function onView(v, events) {
  const before = view;
  const from = snapshot(events, v);
  view = v;
  // Drawing (or a friend's connection) must not cut short the 6s and 7s being shown.
  if (!events.every(e => e.e === 'draw')) setStage(events);
  if (events.some(e => e.e === 'deal')) resetForDeal();
  else if (v.phase !== 'swap') dropDeal();
  const mine = [...v.hand, ...v.players[v.you].up].map(c => c.id);
  drag.settle(d => (d.kind === 'swap' ? v.players[v.you].up.some(c => c.id === trade?.hand) : d.kind === 'blind' ? v.players[v.you].downN < d.downN : !mine.includes(d.keys[0])));
  picked = picked.filter(id => mine.includes(id));
  if (!v.hand.some(c => c.id === swapPick)) swapPick = null;
  if (v.pileCount || before?.turn !== v.turn) warned = null;
  turnEnds = v.timeLeft ? Date.now() + v.timeLeft : 0;
  render();
  if ($('log').open) renderLog();
  showTrade();
  play(events, from, before);
  dropped.clear();
  if (!stage && ['play', 'open', 'answer'].includes(v.phase) && v.turn === v.you && (!before || before.turn !== v.you)) setTimeout(() => sound('turn'), 350);
  if (v.phase === 'over' && $('result').open) showResult(); // the host may have changed
  else if (v.phase === 'over') {
    clearTimeout(resultTimer);
    resultTimer = setTimeout(showResult, events.length ? 2300 : 0);
  }
}

function resetForDeal() {
  dropDeal();
  picked = []; swapPick = null;
  clearTimeout(resultTimer);
  if ($('result').open) $('result').close();
}

// ---------- drawing the table ----------
function cardFace(c, tag = 'button') {
  const b = el(tag, 'card');
  b.style.backgroundImage = `url(${art(c.v)})`;
  b.dataset.id = c.id;
  b.setAttribute('aria-label', cardInfo(c.v) && c.v <= 13 ? `${c.v} ${cardName(c.v)}` : cardName(c.v));
  if (tag !== 'button') b.setAttribute('role', 'img');
  return b;
}
function cardBack(tag = 'div') {
  const b = el(tag, 'card back');
  b.style.backgroundImage = `url(${BACK})`;
  return b;
}

const racing = () => view.phase === 'open' && view.first.who.length > 1;
const myTurn = () => !stage && (view.turn === view.you || (view.phase === 'open' && view.first.who.includes(view.you)));
const zone = () => (view.hand.length ? 'hand' : view.players[view.you].up.length ? 'up' : 'down');

function render() {
  const me = view.players[view.you];
  $('game').dataset.phase = view.phase;
  $('game').classList.toggle('my-turn', myTurn());
  setFlow();
  renderOpponents();
  renderCenter();
  renderSlots(me);
  renderHand(me);
  renderActs(me);
  dressDeal();
  showFrost();
  tick();
}

// Several 6s or 7s act one card at a time. Until the last one has, `stage` holds
// whose turn and which direction to show, and nobody's turn has started yet.
let stage = null;
function endStage() {
  stage?.timers.forEach(clearTimeout);
  stage = null;
}
function setStage(events) {
  endStage();
  const skip = events.find(e => e.e === 'skip'), reverse = events.find(e => e.e === 'reverse');
  if (still() || !(skip || reverse)) return;
  const n = skip ? skip.who.length : reverse.n ?? 1;
  stage = { turn: (skip || reverse).p, dir: !skip && n % 2 ? -view.dir : view.dir, who: skip?.who, n, timers: [] };
}
function playStage(lines) {
  const now = stage;
  const tell = text => say([...lines, text].join(' · '), 3200);
  const shout = (v, k, tone = '') => {
    document.querySelectorAll('.callout.beat').forEach(n => n.remove());
    callout(cardName(v) + (now.n > 1 ? ` ×${k}` : ''), 'beat ' + tone);
  };
  const skipOne = k => {
    const i = now.who[k - 1];
    now.turn = i;
    $('opps').querySelectorAll('.seat').forEach(n => n.classList.toggle('turn', +n.dataset.seat === i));
    freeze(i);
    shout(6, k, 'pale');
    sound('skip');
    tell(t('evSkip', now.who.slice(0, k).map(nameOf).join(getLang() === 'ar' ? '، ' : ', ')));
  };
  const turnOnce = k => {
    now.dir = -now.dir;
    setFlow();
    shout(7, k);
    sound('reverse');
    blaze(BEAT - 100);
    const back = now.dir === 1 ? -1 : 1;
    $('wheel').animate([{ transform: 'rotate(0)' }, { transform: `rotate(${back * 360}deg)` }], { duration: now.n > 1 ? BEAT : 1100, easing: 'cubic-bezier(.3,0,.15,1)' });
    wave(center(pileBox()), pileBox().width * 2.6);
    tell(t('evReverse') + (now.n > 1 ? ` ×${k}` : ''));
  };
  for (let k = 1; k <= now.n; k++) now.timers.push(setTimeout(() => (now.who ? skipOne : turnOnce)(k), BEAT_FIRST + (k - 1) * BEAT));
  now.timers.push(setTimeout(() => {
    stage = null;
    render();
    if (view.turn === view.you) sound('turn');
  }, BEAT_FIRST + now.n * BEAT));
}

// A skipped player freezes for a moment, even if the table is redrawn meanwhile.
const FREEZE = 1100;
const frost = new Map(); // seat: when it froze
function freeze(i) {
  const n = seatNode(i);
  if (!n) return;
  wisps(center(rect(n)), 56, 40);
  n.classList.remove('frozen'); void n.offsetWidth;
  frost.set(i, Date.now());
  showFrost();
}
function showFrost() {
  for (const [i, at] of frost) {
    const n = seatNode(i), left = at + FREEZE - Date.now();
    if (left <= 0) { frost.delete(i); continue; }
    if (!n || n.classList.contains('frozen')) continue;
    n.style.animationDelay = `${left - FREEZE}ms`;
    n.classList.add('frozen');
    setTimeout(() => { if (frost.get(i) === at || !frost.has(i)) { n.classList.remove('frozen'); n.style.animationDelay = ''; } }, left);
  }
}

// The wheel and its arrows turn the way play is going. They change direction from
// where they are, so nothing jumps.
const FULL_TURNS = 2.1e9; // a whole number of turns for every ring, far from either end
function setFlow() {
  const dir = stage ? stage.dir : view.dir;
  $('ring').classList.toggle('ccw', dir === 1);
  for (const a of $('wheel').getAnimations({ subtree: true })) {
    if (a.animationName !== 'spin') continue;
    if (a.currentTime < FULL_TURNS / 2) a.currentTime += FULL_TURNS;
    if (a.playbackRate !== -dir) a.playbackRate = -dir;
  }
}

function pips(n) {
  const s = el('span', 'pips');
  s.setAttribute('aria-label', `${t('losses')}: ${n}`);
  for (let i = 0; i < LOSSES_TO_END; i++) s.append(el('i', i < n ? 'on' : ''));
  return s;
}

// What lies in each of a player's three places: the card on top, and the number
// of the hidden card under it (-1 for none). Empty places stay empty.
const spots = p => [0, 1, 2].map(c => ({
  up: p.up[p.upAt ? p.upAt.indexOf(c) : c],
  down: p.downAt ? p.downAt.indexOf(c) : p.downN > c ? c : -1,
}));

function renderOpponents() {
  const n = view.players.length;
  const box = $('opps');
  box.style.setProperty('--n', n - 1);
  const targeting = view.phase === 'target' && myTurn();
  const seats = [];
  // The next player sits on your right, so seats are laid out right to left.
  for (let k = n - 1; k >= 1; k--) {
    const i = (view.you + k) % n;
    const p = view.players[i];
    const can = targeting;
    const s = el(can ? 'button' : 'div', 'seat');
    s.dataset.seat = i;
    if (can) { s.classList.add('target'); s.onclick = () => send({ t: 'target', target: i }); }
    if ((stage ? stage.turn : view.turn) === i || (racing() && view.first.who.includes(i))) s.classList.add('turn');
    if (p.out) s.classList.add('gone');
    const head = el('div', 'seat-head');
    const nm = el('span', 'who', p.name); nm.dir = 'auto';
    head.append(nm, pips(p.losses));
    s.append(head);
    if (p.out) s.append(el('span', 'tag', t('places')[view.order.indexOf(i)]));
    else {
      const row = el('div', 'minis');
      for (const { up, down } of spots(p)) {
        const m = el('span', 'mini' + (up ? '' : down >= 0 ? ' back' : ' none'));
        if (up) {
          m.style.backgroundImage = `url(${art(up.v)})`;
          m.append(el('b', '', SHORT[up.v] ?? up.v));
          m.title = cardName(up.v);
        } else if (down >= 0) m.style.backgroundImage = `url(${BACK})`;
        const slot = el('span', 'mini-slot' + (up && down >= 0 ? ' over' : ''));
        slot.append(m);
        row.append(slot);
      }
      const h = el('span', 'in-hand', p.handN);
      h.setAttribute('aria-label', t('cards', p.handN));
      s.append(row, h);
      if (p.away) { s.classList.add('away'); s.append(el('span', 'tag', t('away'))); }
      if (view.phase === 'swap' && p.ready) s.classList.add('ready');
    }
    seats.push(s);
  }
  box.replaceChildren(...seats);
}

function stack(n, label, tag = 'div') {
  const d = el(tag, 'stack');
  if (n) d.append(cardBack());
  d.append(el('b', '', n), el('span', '', label));
  if (!n) d.classList.add('empty');
  return d;
}

function renderCenter() {
  // Always the same button, so it never gives away that you still have to draw.
  const canDraw = view.stock && ['play', 'target', 'answer'].includes(view.phase) && !view.players[view.you].out;
  const stock = stack(view.stock, t('stock'), canDraw ? 'button' : 'div');
  if (canDraw) stock.onclick = drawNow;
  $('stock').replaceChildren(stock);
  $('burned').replaceChildren(stack(view.burned, t('burned')));
  $('burned').classList.add('ash');
  const tilt = id => ((id * 37) % 17) - 8;
  let angle = 0;
  $('pile').replaceChildren(...view.pileTop.map((c, i, top) => {
    const d = cardFace(c, 'div');
    // A 9 lies straight on the card it shows, unless it counts as 9 itself.
    const glass = c.v === 9 && !c.up && top[i - 1]?.v !== 9 && view.pileCount > top.length - i;
    if (glass) d.classList.add('glass');
    else angle = tilt(c.id);
    d.style.setProperty('--tilt', angle + 'deg');
    return d;
  }));
  const need = $('need');
  need.dir = 'auto';
  if (['swap', 'open', 'over'].includes(view.phase)) need.textContent = '';
  else {
    const v = view.value;
    need.textContent = v === null || v === 0 ? t('anything') : v === 5 ? t('orLess') : t('orMore', v);
    if (view.pileCount) need.textContent += ` · ${t('cards', view.pileCount)}`;
  }
}

function renderSlots(me) {
  const z = zone();
  const box = $('slots');
  box.classList.toggle('big', view.phase === 'swap' || z !== 'hand');
  $('laidName').textContent = me.up.length || !me.downN ? t('upName') : t('downName');
  $('laidZone').hidden = me.out;
  // Light up the row to tap next.
  const swapping = view.phase === 'swap' && !me.ready;
  const playing = myTurn() && (view.phase === 'play' || view.phase === 'open');
  $('laidZone').classList.toggle('live', swapping ? swapPick !== null : playing && z !== 'hand');
  $('heldZone').classList.toggle('live', swapping ? swapPick === null : playing && z === 'hand');
  $('heldZone').classList.toggle('empty', !view.hand.length);
  const slots = [];
  for (const { up, down } of spots(me)) {
    const s = el('div', 'slot');
    if (up) {
      if (down >= 0) s.append(cardBack());
      const b = cardFace(up);
      if (view.phase === 'swap' && !me.ready) {
        b.classList.toggle('hint', swapPick !== null);
        b.onclick = () => {
          if (swapPick === null) return say(t('swapHint'));
          swapCards(swapPick, up.id);
        };
      } else setupPick(b, up, z === 'up');
      if (drag.held.has(up.id)) b.style.visibility = 'hidden';
      s.append(b);
    } else if (down >= 0) {
      const live = z === 'down' && myTurn() && view.phase === 'play';
      const b = cardBack(live ? 'button' : 'div');
      if (live) {
        b.classList.add('hint');
        b.dataset.down = down;
        if (drag.held.has('down' + down)) b.style.visibility = 'hidden';
        b.setAttribute('aria-label', t('blindHint'));
        b.onclick = () => send({ t: 'blind', i: down });
      }
      s.append(b);
    }
    slots.push(s);
  }
  box.replaceChildren(...slots);
}

const order = v => (v === SHIL ? 99 : v === FLIP ? 98 : v);

function renderHand(me) {
  const box = $('hand');
  const cards = view.hand.slice().sort((a, b) => order(a.v) - order(b.v) || a.id - b.id);
  box.style.setProperty('--count', cards.length);
  // A small hand fans out like held cards; a big one lies flat to stay readable.
  const n = cards.length, fan = n > 1 && n <= 8;
  box.replaceChildren(...cards.map((c, i) => {
    const b = cardFace(c);
    if (flying.has(c.id) || drag.held.has(c.id)) b.style.visibility = 'hidden';
    if (fan) {
      const k = i - (n - 1) / 2;
      b.style.rotate = `${k * Math.min(5, 20 / n)}deg`;
      b.style.translate = `0 ${k * k * (n > 5 ? 1.2 : 3)}px`;
    }
    if (view.phase === 'swap' && !me.ready) {
      b.classList.toggle('picked', swapPick === c.id);
      b.setAttribute('aria-pressed', swapPick === c.id);
      b.onclick = () => { swapPick = swapPick === c.id ? null : c.id; render(); };
    } else setupPick(b, c, true);
    return b;
  }));
  fitHand();
}
// A hand too wide for the screen scrolls sideways, so only upward drags lift a card.
const fitHand = () => {
  const box = $('hand'), at = box.scrollLeft;
  box.classList.remove('long'); // measure it fanned out, as it would be
  if (box.scrollWidth <= box.clientWidth + 1) return;
  box.classList.add('long');
  box.scrollLeft = at;
};
addEventListener('resize', fitHand);

// ---------- trading and dragging ----------
const dropped = new Map();   // where cards were let go, so they fly on from there
let trade = null;            // two cards changing places, and where each one was

function swapCards(hand, up, handBox, upBox) {
  const node = id => $('mine').querySelector(`[data-id="${id}"]`);
  swapPick = null;
  trade = { hand, up, handBox: handBox || rect(node(hand)), upBox: upBox || rect(node(up)) };
  send({ t: 'swap', hand, up });
  sound('play');
}

function showTrade() {
  if (!trade) return;
  const { hand, up, handBox, upBox } = trade;
  if (!view.players[view.you].up.some(c => c.id === hand)) return;
  trade = null;
  if (still()) return;
  const laid = $('slots').querySelector(`[data-id="${hand}"]`), taken = $('hand').querySelector(`[data-id="${up}"]`);
  if (laid) flyIn(laid, handBox, { ms: 260 });
  if (taken) flyToHand(taken, upBox, { ms: 380 });
}

const cardById = id => [...view.hand, ...view.players[view.you].up].find(c => c.id === id);

// A Shil on an empty pile is allowed but does nothing. The pile can vanish while
// you are already holding the card, so the first try only warns you.
let warned = null;
const needless = c => c?.v === SHIL && view.phase === 'play' && !view.pileCount && warned !== c.id
  && (view.hand.length ? view.hand : view.players[view.you].up).some(x => x.v !== SHIL);

const canThrow = d => {
  if (!myTurn()) return false;
  if (d.kind === 'blind') return view.phase === 'play' && zone() === 'down';
  const c = cardById(d.keys[0]);
  if (view.phase === 'answer') return c?.v === SHIL;
  if (needless(c)) return false;
  return !!c && (view.phase === 'open' ? c.v === view.first.v : view.phase === 'play' && fits(c.v, view.value));
};

function whyNot(d) {
  const c = cardById(d.keys[0]);
  if (view.phase === 'answer' && myTurn()) return t('answerHint', view.players[view.by].name);
  if (!myTurn()) return view.turn >= 0 && !stage ? t('turnOf', view.players[view.turn].name) : '';
  if (view.phase === 'open') return t('openHint', view.first.v);
  if (needless(c)) { warned = c.id; return t('shilEmpty'); }
  const info = c && cardInfo(c.v);
  return info ? `${info[0]}: ${info[1]}` : $('need').textContent.split(' · ')[0];
}

const drag = makeDrag($('mine'), {
  grab(node) {
    if (!view || view.phase === 'over' || view.phase === 'target') return null;
    if (node.dataset.down) {
      const i = Number(node.dataset.down);
      return { kind: 'blind', keys: ['down' + i], faces: [BACK], i, downN: view.players[view.you].downN };
    }
    const id = Number(node.dataset.id), c = cardById(id);
    if (!c) return null;
    const row = $('hand').contains(node) ? 'hand' : 'up';
    if (view.phase === 'swap') return view.players[view.you].ready ? null : { kind: 'swap', keys: [id], faces: [art(c.v)], row };
    if (row !== zone()) return null;
    // A picked card brings the others picked with it.
    const ids = picked.includes(id) ? [id, ...picked.filter(x => x !== id)] : [id];
    return { kind: 'play', keys: ids, faces: ids.map(x => art(cardById(x).v)) };
  },
  aim(d, { x, y, box }) {
    if (d.kind !== 'swap') {
      const r = rect($('ring').parentElement);
      const inside = x > r.left && x < r.right && y > r.top - 20 && y < Math.min(r.bottom, rect($('mine')).top + 20);
      return inside ? { pile: true, ok: canThrow(d) } : null;
    }
    // The nearest card of the other row, if the dragged card is close enough to it.
    const at = center(box);
    let best = null;
    for (const n of $(d.row === 'hand' ? 'slots' : 'hand').querySelectorAll('button.card')) {
      const r = rect(n), c = center(r);
      const far = Math.min(Math.hypot(c.x - at.x, c.y - at.y), Math.hypot(c.x - x, c.y - y));
      if (far < r.height * 0.75 && (!best || far < best.far)) best = { far, id: Number(n.dataset.id), ok: true };
    }
    return best;
  },
  over(d, spot) {
    $('ring').classList.toggle('open', !!d && d.kind !== 'swap' && canThrow(d));
    $('ring').classList.toggle('drop', !!spot?.pile && spot.ok);
    for (const n of $('mine').querySelectorAll('.card')) n.classList.toggle('drop', !!spot?.id && Number(n.dataset.id) === spot.id);
  },
  drop(d, spot, boxes) {
    if (!spot || !view) return false;
    if (d.kind === 'swap') {
      if (view.phase !== 'swap' || view.players[view.you].ready) return false;
      if (d.row === 'hand') swapCards(d.keys[0], spot.id, boxes[0]);
      else swapCards(spot.id, d.keys[0], null, boxes[0]);
      return true;
    }
    if (!canThrow(d)) { const why = whyNot(d); if (why) say(why, 4200); return false; }
    if (d.kind === 'blind') { dropped.set('blind', boxes[0]); send({ t: 'blind', i: d.i }); return true; }
    d.keys.forEach((id, i) => dropped.set(id, boxes[i]));
    send({ t: 'play', ids: d.keys });
    return true;
  },
  home: key => $('mine').querySelector(typeof key === 'string' ? `[data-down="${key.slice(4)}"]` : `[data-id="${key}"]`),
});

function setupPick(b, c, inZone) {
  const opening = view.phase === 'open';
  if (view.phase === 'answer' && myTurn() && inZone && c.v === SHIL) {
    b.classList.add('hint');
    b.onclick = () => send({ t: 'play', ids: [c.id] });
    return;
  }
  const live = inZone && myTurn() && (opening || view.phase === 'play');
  const ok = live && (opening ? c.v === view.first.v : fits(c.v, view.value));
  if (ok && racing()) {
    // No time to select and confirm in a race: one tap throws it.
    b.classList.add('hint');
    b.onclick = () => send({ t: 'play', ids: [c.id] });
    return;
  }
  b.classList.toggle('dim', live && !ok);
  b.classList.toggle('picked', picked.includes(c.id));
  b.setAttribute('aria-pressed', picked.includes(c.id));
  b.onclick = () => pick(c, ok);
  b.ondblclick = () => { if (ok) { if (!picked.includes(c.id)) picked = [c.id]; playPicked(); } };
}

function pick(c, ok) {
  const info = cardInfo(c.v);
  if (!ok) { if (info) say(`${info[0]}: ${info[1]}`, 3500); return; }
  const all = [...view.hand, ...view.players[view.you].up];
  const first = all.find(x => x.id === picked[0]);
  if (picked.includes(c.id)) picked = picked.filter(id => id !== c.id);
  else if (first && first.v === c.v && c.v !== SHIL) picked.push(c.id);
  else picked = [c.id];
  render();
}

const drawNow = () => { if (view.owe) send({ t: 'draw' }); else say(t('noDraw')); };

function playPicked() {
  if (!picked.length) return;
  const c = cardById(picked[0]);
  if (needless(c)) { warned = c.id; render(); say(t('shilEmpty'), 4200); return; }
  const ids = picked;
  send({ t: 'play', ids });
}

function renderActs(me) {
  const box = $('acts');
  const hint = el('p', 'hint');
  const out = [hint];
  const button = (label, fn, cls = 'hot') => { const b = el('button', 'btn ' + cls, label); b.onclick = fn; out.push(b); return b; };

  if (view.phase === 'swap') {
    hint.textContent = me.ready ? t('waitReady') : t('swapHint');
    if (!me.ready) button(t('ready'), () => send({ t: 'ready' }));
  } else if (view.phase === 'over') {
    hint.textContent = '';
  } else if (racing()) {
    hint.textContent = t('race', view.first.v);
    hint.classList.add('strong');
    const mine = view.hand.find(c => c.v === view.first.v);
    if (mine) button(t('throwIt', view.first.v), () => send({ t: 'play', ids: [mine.id] }));
  } else if (stage) {
    hint.textContent = ''; // the banner says what is happening
  } else if (!myTurn()) {
    const n = view.players[view.turn].name;
    const now = view.phase === 'target' ? t('targetOf', n) : view.phase === 'answer' ? t('answerOf', n) : t('turnOf', n);
    hint.textContent = me.out ? `${t('overWin')} · ${now}` : now;
  } else if (view.phase === 'answer') {
    hint.textContent = t('answerHint', view.players[view.by].name);
    hint.classList.add('strong');
    const own = (view.hand.length ? view.hand : me.up).find(c => c.v === SHIL);
    button(t('answerIt'), () => send({ t: 'play', ids: [own.id] }));
    button(t('take', view.pileCount), () => send({ t: 'accept' }), '');
  } else if (view.phase === 'target') {
    hint.textContent = view.players.some(p => p.out) ? t('targetBack') : t('targetHint');
    hint.classList.add('strong');
  } else if (zone() === 'down') {
    hint.textContent = t('blindHint');
    hint.classList.add('strong');
  } else if (view.canTake) {
    hint.textContent = t('noFit');
    button(t('take', view.pileCount), () => send({ t: 'take' }));
  } else {
    const card = [...view.hand, ...me.up].find(c => c.id === picked[0]);
    const info = card && cardInfo(card.v);
    hint.textContent = info ? info[1] : card ? '' : view.phase === 'open' ? t('openHint', view.first.v) : `${t('yourTurn')} · ${t('pick')}`;
    button(t('play', picked.length), playPicked).disabled = !picked.length;
  }
  box.replaceChildren(...out);
}

function tick() {
  clearInterval(clockTimer);
  const draw = () => {
    if (room?.retrying) return;
    const left = Math.ceil((turnEnds - Date.now()) / 1000);
    $('status').textContent = turnEnds && left <= 20 && left >= 0 ? t('seconds', left) : '';
  };
  draw();
  if (turnEnds) clockTimer = setInterval(draw, 500);
}

// ---------- events: messages, sounds, motion ----------
function say(text, ms = 2600) {
  const b = $('banner');
  b.textContent = text; b.dir = 'auto';
  b.classList.remove('in'); void b.offsetWidth; b.classList.add('in');
  clearTimeout(bannerTimer);
  bannerTimer = setTimeout(() => { b.textContent = ''; }, ms);
}

// The name of a special card, lit up like the title on the cover.
function callout(text, tone = '') {
  const c = el('div', 'callout ' + tone, text);
  c.dir = 'auto';
  const at = center(pileBox());
  c.style.left = at.x + 'px';
  c.style.top = at.y + 'px';
  c.style.setProperty('--size', pileBox().height + 'px');
  document.body.append(c);
  setTimeout(() => c.remove(), 1500);
}

const rect = n => n?.getBoundingClientRect();
const seatNode = i => (i === view.you ? $(view.hand.length ? 'hand' : 'slots') : $('opps').querySelector(`[data-seat="${i}"]`));
const seatRect = i => rect(seatNode(i));
const still = () => calm.matches || document.hidden;

// Where the cards of a play came from, measured before the table is redrawn.
function snapshot(events, next) {
  const from = { blind: dropped.get('blind') };
  if (!view || still()) return from;
  for (const e of events) {
    if (e.e !== 'play') continue;
    for (const c of e.cards) {
      from[c.id] = (e.p === next.you && (dropped.get(c.id) || (e.zone === 'down' && dropped.get('blind')))) || (e.p === next.you && rect($('mine').querySelector(`[data-id="${c.id}"]`))) || seatRect(e.p);
    }
  }
  return from;
}

// Flies a card in from another spot along an arc. With `flip` it leaves face
// down and turns over early, close to where it came from.
function flyIn(node, a, { ms = 430, delay = 0, flip = false, spin = 0 } = {}) {
  const b = rect(node);
  if (!a || !b?.width) return null;
  const now = center(b), src = center(a);
  const dx = src.x - now.x, dy = src.y - now.y;
  const s = Math.min(1.15, Math.max(0.35, a.height / b.height));
  const rest = getComputedStyle(node).transform;
  const end = rest === 'none' ? '' : rest;
  const lift = Math.min(90, Math.hypot(dx, dy) * 0.22);
  const at = (k, up, size, y, turn, offset) => ({ transform: `perspective(900px) translate(${dx * k}px,${dy * k - up}px) scale(${size}) rotateY(${y}deg) rotate(${turn}deg)`, offset });
  const mid = (s + 1.25) / 2;
  const path = flip
    ? [at(1, 0, s, 0, spin, 0), at(0.86, lift * 0.7, mid, 90, spin * 0.7, 0.36), at(0.86, lift * 0.7, mid, -90, spin * 0.7, 0.36), at(0.6, lift, mid * 1.05, 0, spin * 0.4, 0.62)]
    : [at(1, 0, s, 0, spin, 0), at(0.42, lift, mid, 0, spin * 0.4, 0.55)];
  path.push({ transform: `perspective(900px) translate(0,0) scale(1) rotateY(0deg) rotate(0deg) ${end}`, offset: 1 });
  const time = { duration: ms, delay, easing: 'cubic-bezier(.35,.1,.3,1)', fill: 'backwards' };
  if (flip) {
    // The back shows until the card is edge-on, then the face.
    const back = `url(${BACK})`, face = getComputedStyle(node).backgroundImage;
    node.animate([{ backgroundImage: back, offset: 0 }, { backgroundImage: back, offset: 0.36 }, { backgroundImage: face, offset: 0.36 }, { backgroundImage: face, offset: 1 }], time);
  }
  return node.animate(path, time);
}

// The hand scrolls, so it would cut off a card flying in. A stand-in makes the
// trip above everything else while the real card waits unseen.
const flying = new Set();
function flyToHand(node, a, opts) {
  const id = Number(node.dataset.id), r = rect(node), w = node.offsetWidth, h = node.offsetHeight;
  const n = el('div', 'ghost');
  n.style.cssText = `background-image:${node.style.backgroundImage.replaceAll('"', "'")};left:${r.left + (r.width - w) / 2}px;top:${r.top + (r.height - h) / 2}px;width:${w}px;height:${h}px;--tilt:${node.style.rotate || '0deg'}`;
  document.body.append(n);
  flying.add(id);
  node.style.visibility = 'hidden';
  const done = () => {
    n.remove();
    flying.delete(id);
    const now = $('hand').querySelector(`[data-id="${id}"]`);
    if (now && !drag.held.has(id)) now.style.visibility = '';
  };
  const anim = flyIn(n, a, opts);
  if (anim) anim.finished.then(done, done); else done();
}

function ghost(src, box, i = 0) {
  const n = el('div', 'ghost');
  n.style.cssText = `background-image:url(${src});left:${box.left}px;top:${box.top}px;width:${box.width}px;height:${box.height}px;--tilt:${(i * 23) % 19 - 9}deg`;
  document.body.append(n);
  return n;
}

function pileBox() {
  const p = $('pile');
  const r = rect(p);
  return { left: r.left, top: r.top, width: r.width, height: r.height };
}

function quake(node, hard = false) {
  node?.animate(
    [0, 1, -0.8, 0.6, -0.4, 0.2, 0].map((k, i) => ({ transform: `translate(${k * (hard ? 11 : 5)}px,${(i % 2 ? -k : k) * (hard ? 7 : 3)}px)` })),
    { duration: hard ? 480 : 300, easing: 'ease-out' });
}

function blaze(ms = 1300) {
  const r = $('ring');
  r.classList.add('blaze');
  clearTimeout(blaze.t);
  blaze.t = setTimeout(() => r.classList.remove('blaze'), ms);
}

// A played card arrives: sparks and a ripple through the circle.
async function landed(anim, v) {
  if (!anim) return;
  await anim.finished.catch(() => {});
  if (still()) return;
  const at = center(pileBox());
  const size = pileBox().width;
  if (v === 9) { wisps(at, size * 0.75); wave(at, size * 1.9, '#86ded7'); }
  else if (v === 0) { implode(at, size * 2.2); wave(at, 10, '#cfc7c3', size * 2); }
  else { burst(at, v >= 10 && v <= 13 ? 26 : 14, 'ember', 170 + size); wave(at, size * 1.4); }
  $('pile').animate([{ transform: 'scale(1.09)' }, { transform: 'scale(1)' }], { duration: 220, easing: 'ease-out' });
}

async function burnUp(cards, from, four) {
  const box = pileBox();
  const ghosts = cards.map((c, i) => ghost(art(c.v), box, i));
  const anims = ghosts.map((n, i) => { trail(n, 420); return flyIn(n, from[cards[i].id], { delay: i * 70, spin: -14 }); });
  await Promise.all(anims.filter(Boolean).map(a => a.finished.catch(() => {})));
  blaze(1700);
  sound('burn');
  callout(four ? '×4' : cardName(8));
  wave(center(box), box.width * 2.2, '#ff8a4c');
  burst(center(box), 46, 'ember', 420);
  fire(box, 1.15, 1.2);
  quake($('table'), true);
  await wait(180);
  ghosts.forEach(n => n.classList.add('burning'));
  await wait(1150);
  ghosts.forEach(n => n.remove());
}

// The shadow hand from the cover sweeps the pile over to one player.
async function sweep(n, to, { hand = false, delay = 0 } = {}) {
  const box = pileBox();
  const at = center(box);
  const target = seatRect(to);
  if (!target) return;
  const goal = to === view.you ? { x: target.left + target.width / 2, y: target.top + target.height * 0.6 } : center(target);
  const dx = goal.x - at.x, dy = goal.y - at.y;
  const stackOf = Array.from({ length: Math.min(n, 8) }, (_, i) => ghost(BACK, box, i));
  if (delay) await wait(delay);
  const ms = hand ? 760 : 520;

  if (hand) {
    const far = Math.hypot(dx, dy) || 1;
    const ux = dx / far, uy = dy / far;
    const size = Math.max(220, box.width * 3);
    const h = el('img', 'reach');
    h.src = 'assets/hand.webp'; h.alt = '';
    // The painted hand reaches down and to the left; turn it towards the target.
    const mirror = dx > 0 ? -1 : 1;
    const rest = Math.atan2(0.62, -0.78 * mirror);
    let angle = Math.atan2(uy, ux) - rest;
    angle = Math.atan2(Math.sin(angle), Math.cos(angle)) * (180 / Math.PI);
    h.style.cssText = `width:${size}px;left:${at.x - size / 2}px;top:${at.y - size * 0.38}px`;
    document.body.append(h);
    const pose = (k, s = 1) => `translate(${ux * k}px,${uy * k}px) rotate(${angle}deg) scale(${mirror * s},${s})`;
    h.animate([
      { transform: pose(-size * 1.15, 1.15), opacity: 0 },
      { transform: pose(-size * 0.42), opacity: 1, offset: 0.36 },
      { transform: pose(-size * 0.5), opacity: 1, offset: 0.48, easing: 'cubic-bezier(.6,0,.3,1)' },
      { transform: pose(far - size * 0.42), opacity: 1, offset: 0.82 },
      { transform: pose(far - size * 0.7), opacity: 0 },
    ], { duration: 1500, fill: 'both', easing: 'ease-out' }).finished.then(() => h.remove());
    await wait(720);
  }

  await Promise.all(stackOf.map((c, i) => {
    trail(c, ms);
    return c.animate([
      { transform: 'none', opacity: 1 },
      { transform: `translate(${dx * 0.5}px,${dy * 0.5 - (hand ? 0 : 34)}px) rotate(${(i - 3) * 9}deg) scale(.85)`, offset: 0.5 },
      { transform: `translate(${dx}px,${dy}px) rotate(${(i - 3) * 16}deg) scale(.42)`, opacity: 0.5 },
    ], { duration: ms, delay: i * (hand ? 14 : 42), easing: 'cubic-bezier(.5,0,.35,1)', fill: 'both' }).finished;
  }));
  stackOf.forEach(c => c.remove());
  if (still() || !view) return;
  smoke({ left: goal.x - 50, top: goal.y - 30, width: 100, height: 60 }, hand ? 9 : 5);
  burst(goal, hand ? 40 : 16, 'ember', hand ? 320 : 170);
  if (hand) wave(goal, 190);
  quake(seatNode(to), hand);
}

// The start of a round: a shuffle, then one card at a time around the table.
// First the hidden cards, then the visible ones on top of them, then the hands.
// `deal` knows what has landed, so the table can be redrawn at any moment.
let deal = null;
const ROWS = ['down', 'up', 'hand'];

function dressDeal() {
  if (!deal) return;
  const has = (i, row, c) => deal.landed.has(`${i}${row}${c}`);
  const see = (n, yes) => { if (n) n.style.visibility = yes ? '' : 'hidden'; };
  for (let c = 0; c < 3; c++) {
    const s = $('slots').children[c];
    see(s?.firstElementChild, has(view.you, 'down', c));
    see(s?.lastElementChild, has(view.you, 'up', c));
    see($('hand').children[c], has(view.you, 'hand', c));
  }
  for (const seat of $('opps').children) {
    const i = seat.dataset.seat;
    seat.classList.remove('ready');
    seat.querySelectorAll('.mini-slot').forEach((s, c) => {
      s.classList.toggle('bare', !has(i, 'down', c));
      see(s.firstElementChild, has(i, 'up', c));
    });
    const n = [0, 1, 2].filter(c => has(i, 'hand', c)).length, badge = seat.querySelector('.in-hand');
    if (badge) { badge.textContent = n; see(badge, n); }
  }
  const left = $('stock').querySelector('b');
  if (left) left.textContent = view.stock + deal.left;
}

// Where a dealt card comes to rest: its box, tilt and picture.
function dealSpot(i, row, c) {
  const flat = (r, w, h, src, tilt = '0deg') => ({ left: r.left + (r.width - w) / 2, top: r.top + (r.height - h) / 2, width: w, height: h, src, tilt });
  const of = n => n && flat(rect(n), n.offsetWidth, n.offsetHeight, n.style.backgroundImage.slice(5, -2), n.style.rotate || '0deg');
  if (i === view.you) {
    if (row === 'hand') return of($('hand').children[c]);
    const s = $('slots').children[c];
    return of(row === 'down' ? s?.firstElementChild : s?.lastElementChild);
  }
  const seat = seatNode(i), slot = seat?.querySelectorAll('.mini-slot')[c], mini = slot?.firstElementChild;
  if (!mini) return null;
  if (row === 'up') return of(mini);
  const w = mini.offsetWidth, h = mini.offsetHeight;
  if (row === 'down') return { left: rect(slot).left, top: rect(slot).top, width: w, height: h, src: BACK, tilt: '0deg' };
  return flat(rect(seat.querySelector('.in-hand')), w * 0.7, h * 0.7, BACK);
}

function dealCard(me, i, row, c) {
  const to = dealSpot(i, row, c), from = rect($('stock').querySelector('.card')) || rect($('stock'));
  me.left--;
  const land = () => { me.landed.add(`${i}${row}${c}`); if (deal === me) dressDeal(); };
  if (!to?.width || !from?.width) return land();
  const g = ghost(BACK, to);
  g.style.setProperty('--tilt', to.tilt);
  me.ghosts.add(g);
  const a = center(from), b = center(to), dx = a.x - b.x, dy = a.y - b.y;
  const size = from.height / to.height, lift = Math.min(70, Math.hypot(dx, dy) * 0.16);
  const mine = i === view.you, face = to.src !== BACK;
  const spin = dx > 0 ? 26 : -26;
  const at = (k, up, s, y, turn, offset) => ({ transform: `perspective(900px) translate(${dx * k}px,${dy * k - up}px) scale(${s}) rotateY(${y}deg) rotate(${turn}deg)`, offset });
  const mix = k => 1 + (size - 1) * k;
  const time = { duration: face ? 540 : 420, easing: 'cubic-bezier(.3,.1,.25,1)', fill: 'both' };
  // A card everyone may see turns over just above its place.
  const path = face
    ? [at(1, 0, size, 0, 0, 0), at(0.3, lift, mix(0.3) * 1.08, 0, spin * 0.5, 0.42), at(0.12, lift * 0.8, 1.16, 90, spin * 0.2, 0.62), at(0.12, lift * 0.8, 1.16, -90, spin * 0.2, 0.62), at(0, 10, 1.12, 0, 0, 0.84), at(0, 0, 1, 0, 0, 1)]
    : [at(1, 0, size, 0, 0, 0), at(0.4, lift, mix(0.4) * 1.05, 0, spin, 0.45), at(0, 6, 1.08, 0, 0, 0.84), at(0, 0, 1, 0, 0, 1)];
  if (face) {
    const back = `url(${BACK})`, front = `url(${to.src})`;
    g.animate([{ backgroundImage: back, offset: 0 }, { backgroundImage: back, offset: 0.62 }, { backgroundImage: front, offset: 0.62 }, { backgroundImage: front, offset: 1 }], time);
  }
  sound('deal');
  g.animate(path, time).finished.then(() => {
    g.remove(); me.ghosts.delete(g);
    if (deal !== me) return;
    land();
    if (mine) burst(b, face ? 7 : 4, 'ember', face ? 120 : 70);
  }, () => {});
}

// The deck splits in two and closes again.
async function shuffleDeck(me) {
  const top = $('stock').querySelector('.card');
  if (!top) return;
  const r = rect(top), box = { left: r.left, top: r.top, width: r.width, height: r.height };
  for (let i = 0; i < 8; i++) {
    const g = ghost(BACK, box);
    g.style.setProperty('--tilt', '0deg');
    me.ghosts.add(g);
    const side = i % 2 ? 1 : -1, x = side * r.width * 0.5, y = (i - 4) * 2;
    g.animate([
      { transform: 'none' },
      { transform: `translate(${x}px,${y}px) rotate(${side * 9}deg)`, offset: 0.35 },
      { transform: `translate(${x}px,${y}px) rotate(${side * 9}deg)`, offset: 0.45 },
      { transform: 'none' },
    ], { duration: 460, delay: i * 26, easing: 'ease-in-out', fill: 'both' }).finished.then(() => { g.remove(); me.ghosts.delete(g); }, () => {});
    setTimeout(() => { if (deal === me) sound('deal'); }, 200 + i * 42);
  }
  await wait(680);
}

async function dealOut() {
  const n = view.players.length;
  const me = deal = { landed: new Set(), ghosts: new Set(), left: n * 9 };
  $('game').classList.add('dealing');
  dressDeal();
  const gap = Math.min(140, Math.max(58, 3300 / (n * 9)));
  await shuffleDeck(me);
  for (const row of ROWS) {
    for (let c = 0; c < 3; c++) {
      for (let k = 0; k < n; k++) {
        if (deal !== me) return;
        dealCard(me, (view.you + k) % n, row, c);
        dressDeal();
        await wait(gap);
      }
    }
    await wait(row === 'hand' ? 560 : 230);
  }
  if (deal === me) finishDeal();
}

// Clears the deal away; every card is then simply where it belongs.
function dropDeal() {
  if (!deal) return;
  const { ghosts } = deal;
  deal = null;
  ghosts.forEach(g => g.remove());
  $('game').classList.remove('dealing');
}
function finishDeal() {
  if (!deal) return;
  dropDeal();
  if (view) render();
}

// Tapping the table skips the rest of the deal, and that tap does nothing else.
let skipTap = false;
$('game').addEventListener('pointerdown', e => {
  skipTap = !!deal && !e.target.closest('.bar');
  if (skipTap) finishDeal();
}, true);
$('game').addEventListener('click', e => {
  if (!skipTap) return;
  skipTap = false;
  e.stopPropagation(); e.preventDefault();
}, true);
document.addEventListener('visibilitychange', () => { if (document.hidden) finishDeal(); });

// Cards picked up from the stock turn over on their way to your hand.
function drawCards(before) {
  const had = new Set([...before.hand, ...before.players[before.you].up].map(c => c.id));
  const stock = rect($('stock').querySelector('.card')) || rect($('stock'));
  [...$('hand').children].filter(n => !had.has(Number(n.dataset.id)))
    .forEach((n, i) => flyToHand(n, stock, { delay: 120 + i * 150, flip: true, ms: 820 }));
}

// Cards going from the stock to another player.
function dealTo(seat, n) {
  const a = rect($('stock').querySelector('.card')) || rect($('stock')), b = seatRect(seat);
  if (!a.width || !b) return;
  for (let i = 0; i < Math.min(n, 3); i++) {
    const g = ghost(BACK, { left: a.left, top: a.top, width: 60, height: 81 }, i);
    g.animate([{ transform: 'none' }, { transform: `translate(${center(b).x - a.left - 30}px,${center(b).y - a.top - 40}px) scale(.45) rotate(160deg)`, opacity: 0.6 }],
      { duration: 420, delay: 380 + i * 110, easing: 'cubic-bezier(.4,0,.3,1)', fill: 'both' }).finished.then(() => g.remove());
  }
}

function play(events, from, before) {
  const has = k => events.find(e => e.e === k);
  const lines = [];
  view.players.forEach((p, i) => {
    if (before && !p.out && i !== view.you && !!p.away !== !!before.players[i]?.away) lines.push(t(p.away ? 'evAway' : 'evHere', p.name));
  });
  for (const e of events) {
    const who = e.p >= 0 && view.players[e.p] ? nameOf(e.p) : '';
    if (e.e === 'start') lines.push(e.who.length > 1 ? t('race', e.v) : t('evStart', who, e.v));
    if (e.e === 'fastest') lines.push(t('evFastest', who));
    if (e.e === 'forgot') lines.push(t('evForgot', who, e.n));
    if (e.e === 'blind' && !e.ok) lines.push(t('evBlindBad', who));
    if (e.e === 'take') lines.push(t('evTake', who, e.n));
    if (e.e === 'burn' && (e.why === 'four' || still())) lines.push(t(e.why === 'four' ? 'evFour' : 'evBurn'));
    if (e.e === 'skip' && !stage) lines.push(t('evSkip', e.who.map(nameOf).join(getLang() === 'ar' ? '، ' : ', ')));
    if (e.e === 'reverse' && !stage) lines.push(t('evReverse') + (e.n > 1 ? ` ×${e.n}` : ''));
    if (e.e === 'flip') lines.push(t('evFlip'));
    if (e.e === 'shil') lines.push(t('evShil', nameOf(e.target), e.n));
    if (e.e === 'answer') lines.push(t('evAnswer', who));
    if (e.e === 'play' && e.cards[0].v === SHIL && view.phase !== 'target' && !has('shil') && !has('aim') && !has('out')) lines.push(t('evWaste', who));
    if (e.e === 'back') lines.push(t('evBack', who));
    if (e.e === 'out') lines.push(t('evOut', who, t('places')[e.rank - 1]));
  }
  if (lines.length) say(lines.join(' · '), 3200);

  const loud = has('answer') ? 'shil' : ['over', 'shil', 'burn', 'take', 'out', 'skip', 'reverse', 'flip', 'forgot', 'play', 'draw'].find(k => has(k));
  if (still()) { sound(loud); return; }
  // The burn sound waits for the card to arrive.
  sound(['burn', 'skip', 'reverse'].includes(loud) ? 'play' : loud);

  if (has('deal')) { dealOut(); return; }

  const played = has('play'), burn = has('burn'), shil = has('shil'), take = has('take'), blind = has('blind');
  for (const e of events) {
    if (e.e === 'forgot') quake(seatNode(e.p));
    if (e.e !== 'draw' && e.e !== 'forgot') continue;
    if (e.p !== view.you) dealTo(e.p, e.n);
    else if (before) drawCards(before);
  }
  if (has('start')?.who.length > 1) { blaze(1500); wave(center(pileBox()), pileBox().width * 2.2); }

  if (burn && played) burnUp(played.cards, from, burn.why === 'four');
  else if (played && has('flip')) {
    // The flip card arrives, then the bottom card slides out from under the pile.
    const top = $('pile').lastElementChild;
    const own = $('pile').querySelector(`[data-id="${played.cards[0].id}"]`);
    if (own) { trail(own, 420); landed(flyIn(own, from[played.cards[0].id], { spin: 20 }), FLIP); }
    if (top && top !== own) {
      const h = pileBox().height;
      top.animate([
        { transform: 'translate(0,0) scale(.9)', zIndex: -1, opacity: 0, offset: 0 },
        { transform: 'translate(0,0) scale(.9)', zIndex: -1, opacity: 1, offset: 0.35 },
        { transform: `translate(${h * 0.75}px,${h * 0.12}px) rotate(16deg) scale(.95)`, zIndex: -1, offset: 0.62 },
        { transform: `translate(${h * 0.75}px,${-h * 0.1}px) rotate(10deg) scale(1.08)`, zIndex: 5, offset: 0.66 },
        { transform: getComputedStyle(top).transform, zIndex: 5, offset: 1 },
      ], { duration: 1300, easing: 'ease-in-out', fill: 'backwards' });
    }
    setTimeout(() => callout(cardName(FLIP)), 420);
  } else if (played) {
    played.cards.forEach((c, i) => {
      const node = $('pile').querySelector(`[data-id="${c.id}"]`);
      if (!node) return;
      trail(node, 420 + i * 70, c.v === 9 ? 'ghost' : 'ember');
      // Cards nobody could see before turn over on their way to the pile.
      const flip = played.zone === 'down' || (played.zone === 'hand' && played.p !== view.you);
      const a = flyIn(node, from[c.id], { delay: i * 70, spin: -16 + i * 8, flip, ms: flip ? 600 : 430 });
      if (i === played.cards.length - 1) landed(a, c.v);
    });
    const v = played.cards[0].v;
    if (v === 0 || v === 5 || v === 9) setTimeout(() => callout(cardName(v), v === 5 ? '' : 'pale'), 380);
  }

  // A Shil never stays on the pile, so show it arriving and burning away.
  if (played?.cards[0].v === SHIL && !shil) {
    const n = ghost(art(SHIL), pileBox(), 0);
    trail(n, 430);
    flyIn(n, from[played.cards[0].id], { spin: -14 });
    setTimeout(() => n.classList.add('burning'), 1000);
    setTimeout(() => n.remove(), 2000);
  }

  if (has('skip') || has('reverse')) playStage(lines);

  if (blind && !blind.ok) {
    const n = ghost(art(blind.card.v), pileBox(), 1);
    flyIn(n, from.blind || seatRect(blind.p), { flip: true, ms: 620 });
    setTimeout(() => n.remove(), 1100);
    sweep(take.n, take.p, { delay: 1100 });
  } else if (take) sweep(take.n, take.p);

  if (has('answer') && !shil) {
    const at = center(pileBox()), size = pileBox().width;
    blaze(1400);
    setTimeout(() => { callout('شيل!', 'huge'); wave(at, size * 2.2); burst(at, 40, 'ember', 380); quake($('table'), true); }, 300);
  }

  if (shil) {
    const box = pileBox();
    const n = ghost(art(SHIL), box, 0);
    n.classList.add('slam');
    blaze(2000);
    setTimeout(() => {
      setTimeout(() => callout('شيل!', 'huge'), 260);
      wave(center(box), box.width * 2.3);
      burst(center(box), 50, 'ember', 430);
      fire(box, 0.7);
      quake($('table'), true);
    }, 330);
    setTimeout(() => n.classList.add('burning'), 620);
    setTimeout(() => n.remove(), 1600);
    sweep(shil.n, shil.target, { hand: true, delay: 520 });
  }

  const gone = has('out');
  if (gone) setTimeout(() => {
    const n = view && seatNode(gone.p);
    if (n) { const at = center(rect(n)); burst(at, 60, 'ember', 380); wave(at, 200); }
  }, 600);
}

// ---------- round result ----------
// Every finished round of this match, newest first, with everyone's place in it.
function renderLog() {
  const log = view?.log || [];
  const rows = log.map(({ order, loser }, r) => {
    const li = el('li');
    const list = el('ol');
    [...order, loser].forEach((i, k) => {
      const lost = i === loser;
      const one = el('li', (lost ? 'lost' : 'p' + (k + 1)) + (i === view.you ? ' you' : ''));
      const n = el('span', 'who', nameOf(i)); n.dir = 'auto';
      one.append(el('b', 'place', lost ? t('last') : t('places')[k]), n);
      list.append(one);
    });
    li.append(el('h3', '', t('roundN', r + 1)), list);
    return li;
  }).reverse();
  $('rounds').replaceChildren(...(rows.length ? rows : [el('li', 'note', t('noRounds'))]));
}

function showResult() {
  if (!view || view.phase !== 'over') return;
  const chief = view.matchLoser;
  const who = chief >= 0 ? chief : view.loser;
  const mine = who === view.you;
  $('resultArt').src = art(mine ? SHIL : chief >= 0 ? 13 : 1);
  $('resultTitle').textContent = chief >= 0
    ? (mine ? t('matchLoseYou') : t('matchLose', nameOf(who)))
    : (mine ? t('overLoseYou') : t('overLose', nameOf(who)));
  $('resultTitle').classList.toggle('bad', mine);
  $('resultNote').textContent = chief >= 0 ? t('matchNote') : mine ? '' : t('overWin');
  // Final places. Someone a Shil brought back is ranked by when they got out again.
  $('scores').replaceChildren(...[...view.order, view.loser].map((i, k) => {
    const lost = i === view.loser;
    const li = el('li', (lost ? 'lost' : 'p' + (k + 1)) + (i === view.you ? ' you' : ''));
    li.style.setProperty('--k', k);
    const n = el('span', 'who', nameOf(i)); n.dir = 'auto';
    li.append(el('b', 'place', lost ? t('last') : t('places')[k]), n, pips(view.players[i].losses));
    return li;
  }));
  const host = solo || room?.isHost;
  $('next').hidden = !host;
  $('nextWait').hidden = !!host;
  $('next').textContent = t(chief >= 0 ? 'newMatch' : 'next');
  // The places appear one by one the first time only.
  $('scores').classList.toggle('reveal', !$('result').open);
  if (!$('result').open) $('result').showModal();
}

// ---------- wiring ----------
$('solo').onclick = startSolo;
$('create').onclick = () => goOnline(() => OnlineRoom.create(myName() || t('host'), roomEvents));
$('joinForm').onsubmit = e => {
  e.preventDefault();
  const code = cleanCode($('code').value);
  $('code').value = code;
  if (code.length !== 5) { $('netMsg').textContent = t('noRoom'); return; }
  goOnline(() => joinRoom(code));
};
$('comeBack').onclick = comeBack;
document.addEventListener('visibilitychange', () => { if (!document.hidden && !$('home').hidden) offerReturn(); });
$('copy').onclick = async () => {
  const url = `${location.origin}${location.pathname}?room=${room.code}`;
  try { await navigator.clipboard.writeText(url); $('copy').textContent = t('copied'); }
  catch { prompt(t('copy'), url); }
  setTimeout(() => { $('copy').textContent = t('copy'); }, 1800);
};
$('botPlus').onclick = () => room?.bots(1);
$('botMinus').onclick = () => room?.bots(-1);
$('startRoom').onclick = () => room?.start();
$('lobbyBack').onclick = quit;
$('leave').onclick = () => $('confirm').showModal();
$('leaveYes').onclick = quit;
$('resultLeave').onclick = quit;
$('result').addEventListener('cancel', e => e.preventDefault());
$('next').onclick = () => { if (solo) solo.nextRound(); else room?.nextRound(); };
$('mute').setAttribute('aria-pressed', soundOn());
$('mute').onclick = () => $('mute').setAttribute('aria-pressed', toggleSound());
document.querySelectorAll('[data-open]').forEach(b => { b.onclick = () => { if (b.dataset.open === 'log') renderLog(); $(b.dataset.open).showModal(); }; });
document.querySelectorAll('[data-close]').forEach(b => { b.onclick = () => b.closest('dialog').close(); });
document.querySelectorAll('[data-lang]').forEach(b => { b.onclick = () => { setLang(getLang() === 'ar' ? 'en' : 'ar'); applyText(); }; });
document.addEventListener('keydown', e => {
  if (e.key !== 'Enter' || $('game').hidden || !view || document.querySelector('dialog[open]')) return;
  if (picked.length && myTurn() && e.target.closest?.('.card')) { e.preventDefault(); playPicked(); }
});

for (let v = 0; v <= SHIL; v++) new Image().src = art(v);
for (const src of [BACK, 'assets/hand.webp']) new Image().src = src;

buildHome(art, BACK, Array.from({ length: SHIL + 1 }, (_, v) => v));

$('name').value = store.read('shil-name') || '';
setLang(getLang());
applyText();
const invited = cleanCode(new URLSearchParams(location.search).get('room'));
offerReturn();
if (invited) { $('code').value = invited; $('name').focus(); }
