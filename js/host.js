// Runs a match. The same class drives solo games and online rooms:
// seats are the local player, bots, or remote players with a send function.
import { newRound, act, owed, viewFor, LOSSES_TO_END } from './engine.js';
import { botMove } from './bot.js';

const TURN_LIMIT = 60000; // online only: after this a bot plays the turn
const DRAW_TIME = 4500;   // how long a bot waits for someone who has not drawn
const GRACE = 2000;       // no penalty when the next player was quicker than this

export class Match {
  // seats: [{ name, kind: 'me' | 'bot' | 'remote' }], onUpdate(seat, view, events)
  constructor(seats, onUpdate, { timed = false, speed = 1 } = {}) {
    this.seats = seats.map(s => ({ ...s, losses: 0 }));
    this.onUpdate = onUpdate;
    this.timed = timed;
    this.speed = speed;
    this.round = 0;
    this.timer = null;
    this.dueAt = [];
    this.nextRound();
  }

  nextRound() {
    if (this.matchLoser() >= 0) { this.seats.forEach(s => { s.losses = 0; }); this.round = 0; }
    this.round++;
    this.state = newRound(this.seats);
    this.dueAt = [];
    this.push([{ e: 'deal' }]);
  }

  matchLoser() {
    return this.seats.findIndex(s => s.losses >= LOSSES_TO_END);
  }

  act(seat, action) {
    const s = this.state, now = Date.now();
    const spare = new Set(this.dueAt.map((at, i) => (at && now - at < GRACE ? i : -1)));
    const ev = act(s, seat, action, Math.random, spare);
    if (!ev) return false;
    this.seats.forEach((_, i) => {
      if (this.auto(i) && owed(s, i)) ev.push(...act(s, i, { t: 'draw' }));
      this.dueAt[i] = owed(s, i) ? this.dueAt[i] || now : 0;
    });
    if (this.state.phase === 'over') this.seats[this.state.loser].losses++;
    this.push(ev);
    return true;
  }

  auto(i) { return this.seats[i].kind === 'bot' || !!this.seats[i].away; }

  // A remote player dropped: a bot keeps the seat warm until they return.
  setAway(seat, away) {
    this.seats[seat].away = away;
    this.push(away && act(this.state, seat, { t: 'draw' }) || []);
  }

  view(seat) {
    const v = viewFor(this.state, seat);
    v.round = this.round;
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
    clearTimeout(this.timer);
    this.deadline = 0;
    if (s.phase === 'over') return;

    if (s.phase === 'swap') {
      const i = s.players.findIndex((p, k) => !p.ready && auto(k));
      if (i >= 0) this.timer = setTimeout(() => this.autoMove(i), 350 * this.speed);
      else if (this.timed) this.arm(() => s.players.forEach((p, k) => { if (!p.ready) this.act(k, { t: 'ready' }); }), resume);
      return;
    }
    if (s.phase === 'open') {
      // Bots need a moment to spot the card, so a quick player can beat them.
      const bots = s.first.who.filter(auto);
      const race = s.first.who.length > 1;
      if (bots.length) {
        const i = bots[Math.floor(Math.random() * bots.length)];
        this.timer = setTimeout(() => this.autoMove(i), (race ? 2300 + Math.random() * 1700 : 2000) * this.speed);
      } else if (this.timed) this.arm(() => this.autoMove(s.first.who[0]), resume);
      return;
    }
    const seat = s.turn;
    if (auto(seat)) {
      // Leave time to read what just happened.
      const heavy = events.some(e => ['burn', 'take', 'shil', 'flip', 'blind', 'start'].includes(e.e));
      this.timer = setTimeout(() => this.autoMove(seat), Math.max(heavy ? 2000 : 1150, s.players.some((_, i) => owed(s, i)) ? DRAW_TIME : 0) * this.speed);
    } else if (this.timed) {
      this.arm(() => this.autoMove(seat), resume);
    }
  }

  arm(fn, resume) {
    const ms = resume > 0 ? resume : TURN_LIMIT;
    this.deadline = Date.now() + ms;
    this.timer = setTimeout(fn, ms);
  }

  autoMove(seat) {
    if (owed(this.state, seat)) this.act(seat, { t: 'draw' });
    this.act(seat, botMove(viewFor(this.state, seat)));
  }

  stop() {
    clearTimeout(this.timer);
    this.onUpdate = () => {};
  }
}
