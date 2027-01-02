// Runs a match. The same class drives solo games in the browser and online
// rooms on the server: seats are the local player, bots, or remote players.
import { newRound, act, owed, viewFor, LOSSES_TO_END } from './engine.js';
import { botMove } from './bot.js';

// 6s and 7s are shown one card at a time: when the first one acts, and how long each takes.
export const BEAT_FIRST = 420, BEAT = 750;

const TURN_LIMIT = 60000; // online only: after this a bot plays the turn
const RETURN_TIME = 10000; // how long a dropped player has before a bot plays for them

// Fair shuffles that nobody can predict from cards they have already seen.
const random = () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32;

export class Match {
  // seats: [{ name, kind: 'me' | 'bot' | 'remote' }], onUpdate(seat, view, events)
  // `wake(at)` asks for a call to fire() at that time, or for none when null.
  constructor(seats, onUpdate, { timed = false, speed = 1, wake = null, saved = null } = {}) {
    this.onUpdate = onUpdate;
    this.timed = timed;
    this.speed = speed;
    this.timer = null;
    this.wake = wake || (at => {
      clearTimeout(this.timer);
      if (at !== null) this.timer = setTimeout(() => this.fire(), Math.max(0, at - Date.now()));
    });
    if (saved) { Object.assign(this, { log: [] }, saved); return; }
    this.seats = seats.map(s => ({ ...s, losses: 0 }));
    this.round = 0;
    this.log = [];        // finished rounds of this match: { order, loser }
    this.next = null;     // what happens by itself: { at, seat }, seat -1 = ready everyone
    this.deadline = 0;    // when the player's time runs out, 0 = no limit
    this.nextRound();
  }

  // Everything needed to carry on later: pass it back as `saved`.
  save() {
    const { seats, state, round, log, next, deadline } = this;
    return { seats, state, round, log, next, deadline };
  }

  nextRound() {
    if (this.matchLoser() >= 0) { this.seats.forEach(s => { s.losses = 0; }); this.round = 0; this.log = []; }
    this.round++;
    this.state = newRound(this.seats, random);
    this.push([{ e: 'deal' }]);
  }

  matchLoser() {
    return this.seats.findIndex(s => s.losses >= LOSSES_TO_END);
  }

  act(seat, action) {
    const s = this.state;
    const ev = act(s, seat, action, random);
    if (!ev) return false;
    this.seats.forEach((_, i) => {
      if (this.auto(i) && owed(s, i)) ev.push(...act(s, i, { t: 'draw' }));
    });
    if (s.phase === 'over') {
      this.seats[s.loser].losses++;
      this.log.push({ order: s.order.slice(), loser: s.loser });
    }
    this.push(ev);
    return true;
  }

  auto(i) { return this.seats[i].kind === 'bot' || !!this.seats[i].away; }

  // A remote player dropped: a bot keeps the seat warm until they return.
  setAway(seat, away) {
    this.seats[seat].away = away;
    this.seats[seat].backBy = away ? Date.now() + RETURN_TIME : 0;
    this.push(away && act(this.state, seat, { t: 'draw' }) || []);
  }

  view(seat) {
    const v = viewFor(this.state, seat);
    v.round = this.round;
    v.log = this.log;
    v.matchLoser = this.matchLoser();
    v.timeLeft = this.deadline ? Math.max(0, this.deadline - Date.now()) : 0;
    v.players.forEach((p, i) => {
      const s = this.seats[i];
      Object.assign(p, { name: s.name, bot: s.kind === 'bot', away: !!s.away, losses: s.losses });
    });
    return v;
  }

  push(events) {
    this.schedule(events);
    this.seats.forEach((s, i) => { if (s.kind !== 'bot' && !s.away) this.onUpdate(i, this.view(i), events); });
  }

  schedule(events) {
    const s = this.state;
    const auto = i => this.auto(i);
    // Keep a running clock when someone merely draws, joins or leaves.
    const resume = events.every(e => e.e === 'draw') && this.deadline ? this.deadline - Date.now() : 0;
    this.next = null;
    this.deadline = 0;

    if (s.phase === 'swap') {
      const i = s.players.findIndex((p, k) => !p.ready && auto(k));
      if (i >= 0) this.plan(i, 350);
      else this.limit(-1, resume);
    } else if (s.phase === 'open') {
      // Bots need a moment to spot the card, so a quick player can beat them.
      const bots = s.first.who.filter(auto);
      const race = s.first.who.length > 1;
      if (bots.length) this.plan(bots[Math.floor(Math.random() * bots.length)], race ? 2300 + Math.random() * 1700 : 2000);
      else this.limit(s.first.who[0], resume);
    } else if (s.phase !== 'over') {
      if (auto(s.turn)) {
        // Leave time to read what just happened.
        const heavy = events.some(e => ['burn', 'take', 'shil', 'flip', 'blind', 'start'].includes(e.e));
        const beats = events.reduce((n, e) => n + (e.e === 'skip' ? e.who.length : e.e === 'reverse' ? e.n : 0), 0);
        this.plan(s.turn, beats ? BEAT_FIRST + beats * BEAT + 700 : heavy ? 2000 : 1150);
      } else this.limit(s.turn, resume);
    }
    this.wake(this.next ? this.next.at : null);
  }

  plan(seat, ms) { this.next = { at: Math.max(Date.now() + ms * this.speed, this.seats[seat].backBy || 0), seat }; }

  // Online, a bot plays for anyone who takes too long.
  limit(seat, resume) {
    if (!this.timed) return;
    this.deadline = Date.now() + (resume > 0 ? resume : TURN_LIMIT);
    this.next = { at: this.deadline, seat };
  }

  fire() {
    const n = this.next;
    if (!n) return;
    if (Date.now() < n.at) return this.wake(n.at);
    this.next = null;
    if (n.seat >= 0) this.autoMove(n.seat);
    else this.state.players.forEach((p, k) => { if (!p.ready) this.act(k, { t: 'ready' }); });
  }

  autoMove(seat) {
    if (owed(this.state, seat)) this.act(seat, { t: 'draw' });
    this.act(seat, botMove(viewFor(this.state, seat)));
  }

  stop() {
    this.wake(null);
    this.onUpdate = () => {};
  }
}
