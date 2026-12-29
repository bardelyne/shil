// Runs a match. The same class drives solo games and online rooms:
// seats are the local player, bots, or remote players with a send function.
import { newRound, act, viewFor, LOSSES_TO_END } from './engine.js';
import { botMove } from './bot.js';

const TURN_LIMIT = 60000; // online only: after this a bot plays the turn

export class Match {
  // seats: [{ name, kind: 'me' | 'bot' | 'remote' }], onUpdate(seat, view, events)
  constructor(seats, onUpdate, { timed = false, speed = 1 } = {}) {
    this.seats = seats.map(s => ({ ...s, losses: 0 }));
    this.onUpdate = onUpdate;
    this.timed = timed;
    this.speed = speed;
    this.round = 0;
    this.timer = null;
    this.nextRound();
  }

  nextRound() {
    if (this.matchLoser() >= 0) { this.seats.forEach(s => { s.losses = 0; }); this.round = 0; }
    this.round++;
    this.state = newRound(this.seats);
    this.push([{ e: 'deal' }]);
  }

  matchLoser() {
    return this.seats.findIndex(s => s.losses >= LOSSES_TO_END);
  }

  act(seat, action) {
    const ev = act(this.state, seat, action);
    if (!ev) return false;
    if (this.state.phase === 'over') this.seats[this.state.loser].losses++;
    this.push(ev);
    return true;
  }

  // A remote player dropped: a bot keeps the seat warm until they return.
  setAway(seat, away) {
    this.seats[seat].away = away;
    this.push([]);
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
    const auto = i => this.seats[i].kind === 'bot' || this.seats[i].away;
    // Keep a running clock when someone merely joins or leaves mid-turn.
    const resume = !events.length && this.deadline ? this.deadline - Date.now() : 0;
    clearTimeout(this.timer);
    this.deadline = 0;
    if (s.phase === 'over') return;

    if (s.phase === 'swap') {
      const i = s.players.findIndex((p, k) => !p.ready && auto(k));
      if (i >= 0) this.timer = setTimeout(() => this.autoMove(i), 350 * this.speed);
      else if (this.timed) this.arm(() => s.players.forEach((p, k) => { if (!p.ready) this.act(k, { t: 'ready' }); }), resume);
      return;
    }
    const seat = s.turn;
    if (auto(seat)) {
      // Leave time to read what just happened.
      const heavy = events.some(e => ['burn', 'take', 'shil', 'flip', 'blind', 'start'].includes(e.e));
      this.timer = setTimeout(() => this.autoMove(seat), (heavy ? 2000 : 1150) * this.speed);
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
    this.act(seat, botMove(viewFor(this.state, seat)));
  }

  stop() {
    clearTimeout(this.timer);
    this.onUpdate = () => {};
  }
}
