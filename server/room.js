// One online room. It deals the cards and keeps every hand, and sends each
// player only what viewFor() lets that seat see. Nothing here is tied to
// Cloudflare, so the tests can run it in a browser.
import { MAX_PLAYERS } from '../js/engine.js';
import { Match } from '../js/host.js';
import { cleanName } from '../js/text.js';

const KEEP = 10 * 60000;   // how long an empty room waits for someone to return
const SILENT = 130000;     // a connection quiet for this long is dead
const MAX_TEXT = 2000;     // longest message accepted
const MAX_RATE = 60;       // messages allowed per connection in RATE_TIME
const RATE_TIME = 10000;

// io: { sockets(), save(data), clear(), alarm(at | null), heard(ws) }
// Each socket carries the id of its seat as an attachment, which survives
// while the room sleeps.
export class Room {
  constructor(io, saved = null) {
    this.io = io;
    this.open = !!saved;
    this.seats = saved?.seats || [];
    this.nextId = saved?.nextId || 1;
    this.emptyAt = saved?.emptyAt || 0;
    this.rates = new WeakMap();
    this.match = saved?.match ? this.newMatch(saved.match) : null;
  }

  newMatch(saved = null) {
    const seats = this.seats.map(s => ({ name: s.name, kind: s.kind }));
    return new Match(seats, (i, view, events) => this.send(i, { t: 'view', view, events, host: i === this.host() }),
      { timed: true, wake: () => {}, saved });
  }

  // ---------- who is here ----------
  seatOf(ws) { return this.seats.findIndex(s => s.id === ws.deserializeAttachment()?.seat); }
  socketOf(i) { return this.io.sockets().find(ws => ws.deserializeAttachment()?.seat === this.seats[i].id); }
  here(i) { return this.seats[i].kind === 'remote' && !!this.socketOf(i); }
  // The first player still connected runs the room.
  host() { return this.seats.findIndex((_, i) => this.here(i)); }

  send(i, msg) { const ws = this.socketOf(i); if (ws) this.post(ws, msg); }
  post(ws, msg) { try { ws.send(JSON.stringify(msg)); } catch { /* it is closing; close() will follow */ } }

  refuse(ws, why) {
    this.post(ws, { t: why });
    this.shut(ws);
  }
  shut(ws) {
    ws.serializeAttachment(null);
    try { ws.close(1000); } catch { /* already closed */ }
  }

  // ---------- incoming ----------
  message(ws, text) {
    if (typeof text !== 'string' || text.length > MAX_TEXT || this.tooFast(ws)) { this.close(ws); this.shut(ws); return; }
    let m;
    try { m = JSON.parse(text); } catch { return; }
    if (!m || typeof m !== 'object') return;
    const i = this.seatOf(ws);
    if (i < 0) {
      if (m.t === 'hello') this.hello(ws, m);
      // The homepage asks whether a game someone left is still there.
      else if (m.t === 'peek') this.refuse(ws, this.match && this.seats.some(s => s.key && s.key === m.key) ? 'here' : 'noRoom');
    }
    else if (m.t === 'act') this.match?.act(i, m.a);
    else if (i !== this.host()) return;
    else if (m.t === 'bots') this.bots(m);
    else if (m.t === 'start') this.start();
    else if (m.t === 'next' && this.match?.state.phase === 'over') this.match.nextRound();
    this.settle();
  }

  tooFast(ws) {
    const now = Date.now();
    let r = this.rates.get(ws);
    if (!r || now - r.from > RATE_TIME) this.rates.set(ws, r = { from: now, n: 0 });
    return ++r.n > MAX_RATE;
  }

  hello(ws, m) {
    const key = typeof m.key === 'string' && m.key.length >= 10 ? m.key.slice(0, 40) : '';
    if (!key) return this.refuse(ws, 'full');
    if (!this.open && !m.create) return this.refuse(ws, 'noRoom');
    if (this.open && m.create) return this.refuse(ws, 'taken');
    this.open = true;

    // The key gives a reloaded or dropped player their own seat back.
    let i = this.seats.findIndex(s => s.key === key);
    if (i >= 0) {
      const old = this.socketOf(i);
      if (old) this.refuse(old, 'moved');
    } else {
      if (this.match || this.seats.length >= MAX_PLAYERS) return this.refuse(ws, 'full');
      i = this.seats.length;
      this.seats.push({ id: this.nextId++, kind: 'remote', key, name: cleanName(m.name) || 'Player ' + (i + 1) });
    }
    ws.serializeAttachment({ seat: this.seats[i].id, at: Date.now() });
    if (this.match) this.match.setAway(i, false);
    else this.lobby();
  }

  close(ws) {
    const i = this.seatOf(ws);
    if (i < 0) return;
    ws.serializeAttachment(null);
    if (this.match) this.match.setAway(i, true);
    else { this.seats.splice(i, 1); this.lobby(); }
    this.settle();
  }

  // Drops connections that died without saying so.
  sweep() {
    for (const ws of this.io.sockets()) {
      const heard = this.io.heard(ws);
      if (heard && Date.now() - heard > SILENT) { this.close(ws); this.shut(ws); }
    }
  }

  // ---------- lobby ----------
  bots({ change, name }) {
    if (this.match) return;
    if (change > 0 && this.seats.length < MAX_PLAYERS) this.seats.push({ id: this.nextId++, kind: 'bot', name: cleanName(name) || 'Bot' });
    else if (change < 0) {
      const i = this.seats.findLastIndex(s => s.kind === 'bot');
      if (i >= 0) this.seats.splice(i, 1);
    }
    this.lobby();
  }

  lobby() {
    const host = this.host();
    const list = this.seats.map((s, i) => ({ name: s.name, kind: i === host ? 'host' : s.kind }));
    this.seats.forEach((s, i) => { if (s.kind !== 'bot') this.send(i, { t: 'lobby', list, you: i, host: i === host }); });
  }

  start() {
    this.sweep();
    if (!this.match && this.seats.length > 1) this.match = this.newMatch();
  }

  // ---------- time ----------
  // After every event: save the room and ask to be woken for whatever is next.
  // While nobody is connected the match stands still.
  settle() {
    if (!this.open) return;
    const empty = this.host() < 0;
    this.emptyAt = empty ? this.emptyAt || Date.now() : 0;
    const { seats, nextId, emptyAt, match } = this;
    this.io.save({ seats, nextId, emptyAt, match: match?.save() || null });
    this.io.alarm(empty ? emptyAt + KEEP : match?.next?.at ?? null);
  }

  alarm() {
    if (!this.open) return;
    this.sweep();
    if (this.host() >= 0) this.match?.fire();
    else if (Date.now() >= this.emptyAt + KEEP) {
      Object.assign(this, { open: false, seats: [], match: null, emptyAt: 0 });
      this.io.clear();
      return;
    }
    this.settle();
  }
}
