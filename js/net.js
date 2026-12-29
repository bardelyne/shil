// Online rooms over WebRTC. PeerJS only introduces the players to each other;
// after that, cards travel directly between the browsers.
import { MAX_PLAYERS } from './engine.js';
import { Match } from './host.js';
import { botNames } from './i18n.js';

const LIB = 'https://cdn.jsdelivr.net/npm/peerjs@1.5.5/dist/peerjs.min.js';
const LIB_HASH = 'sha256-dgTYwxvsTxNLDRXC2AsdCV6hivAFNU9DnxQpH817QWg=';
const PREFIX = 'shil-card-game-';
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const PING = 4000;
const GONE = 15000;

let loading = null;
function loadPeer() {
  loading ??= new Promise((ok, fail) => {
    const s = document.createElement('script');
    s.src = LIB; s.integrity = LIB_HASH; s.crossOrigin = 'anonymous';
    s.onload = () => ok(window.Peer);
    s.onerror = () => { loading = null; s.remove(); fail(new Error('netFail')); };
    document.head.append(s);
  });
  return loading;
}

const randomText = n => Array.from(crypto.getRandomValues(new Uint8Array(n)), b => LETTERS[b % LETTERS.length]).join('');
export const cleanCode = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);
export const cleanName = s => (typeof s === 'string' ? s : '').replace(/\s+/g, ' ').trim().slice(0, 14);

function openPeer(Peer, id) {
  return new Promise((ok, fail) => {
    const peer = id ? new Peer(id) : new Peer();
    const timer = setTimeout(() => { peer.destroy(); fail(new Error('netFail')); }, 15000);
    peer.once('open', () => { clearTimeout(timer); ok(peer); });
    peer.once('error', e => { clearTimeout(timer); peer.destroy(); fail(new Error(e.type === 'unavailable-id' ? 'taken' : 'netFail')); });
  });
}

// ---------- host ----------
export class HostRoom {
  // on: { lobby(list), view(view, events) }
  static async open(name, on) {
    const Peer = await loadPeer();
    for (let tries = 0; ; tries++) {
      const code = randomText(5);
      try { return new HostRoom(await openPeer(Peer, PREFIX + code), code, name, on); }
      catch (e) { if (e.message !== 'taken' || tries > 3) throw new Error('netFail'); }
    }
  }

  constructor(peer, code, name, on) {
    Object.assign(this, { peer, code, on, isHost: true, match: null });
    this.seats = [{ kind: 'me', name }];
    peer.on('connection', c => this.accept(c));
    // Losing the introduction server does not hurt players already connected.
    peer.on('disconnected', () => { if (!peer.destroyed) setTimeout(() => { if (!peer.destroyed) peer.reconnect(); }, 2000); });
    peer.on('error', () => {});
    this.pulse = setInterval(() => this.checkPulse(), PING);
    this.lobby();
  }

  accept(conn) {
    let seat = null;
    conn.on('data', m => {
      if (!m || typeof m !== 'object') return;
      if (seat) seat.seen = Date.now();
      if (m.t === 'hello' && !seat) seat = this.seatFor(conn, m);
      else if (m.t === 'act' && seat && seat.conn === conn && this.match) this.match.act(this.seats.indexOf(seat), m.a);
    });
    conn.on('close', () => { if (seat && seat.conn === conn) this.drop(seat); });
    conn.on('error', () => {});
  }

  seatFor(conn, m) {
    const key = typeof m.key === 'string' ? m.key.slice(0, 40) : '';
    let seat = key && this.seats.find(s => s.key === key);
    if (seat) {
      const old = seat.conn;
      seat.conn = conn; seat.seen = Date.now();
      if (old && old !== conn) old.close();
      if (this.match) this.match.setAway(this.seats.indexOf(seat), false);
      else this.lobby();
      return seat;
    }
    if (this.match || this.seats.length >= MAX_PLAYERS) {
      conn.send({ t: 'full' });
      setTimeout(() => conn.close(), 500);
      return null;
    }
    seat = { kind: 'remote', key, conn, seen: Date.now(), name: cleanName(m.name) || 'Player ' + (this.seats.length + 1) };
    this.seats.push(seat);
    this.lobby();
    return seat;
  }

  drop(seat) {
    seat.conn = null;
    const i = this.seats.indexOf(seat);
    if (i < 0) return;
    if (this.match) this.match.setAway(i, true);
    else { this.seats.splice(i, 1); this.lobby(); }
  }

  checkPulse() {
    for (const s of this.seats.slice()) {
      if (s.kind !== 'remote' || !s.conn) continue;
      if (Date.now() - s.seen > GONE) { const c = s.conn; this.drop(s); c.close(); }
      else if (s.conn.open) s.conn.send({ t: 'ping' });
    }
  }

  bots(change) {
    if (this.match) return;
    if (change > 0 && this.seats.length < MAX_PLAYERS) {
      const used = new Set(this.seats.map(s => s.name));
      this.seats.push({ kind: 'bot', name: botNames().find(n => !used.has(n)) || 'Bot' });
    } else if (change < 0) {
      const i = this.seats.findLastIndex(s => s.kind === 'bot');
      if (i > 0) this.seats.splice(i, 1);
    }
    this.lobby();
  }

  lobby() {
    const list = this.seats.map(s => ({ name: s.name, kind: s.kind === 'me' ? 'host' : s.kind }));
    this.on.lobby(list, 0);
    this.seats.forEach((s, i) => { if (s.conn) this.send(s, { t: 'lobby', list, you: i }); });
  }

  start() {
    if (this.match || this.seats.length < 2) return;
    this.match = new Match(this.seats.map(({ name, kind }) => ({ name, kind })), (i, view, events) => {
      if (i === 0) this.on.view(view, events);
      else this.send(this.seats[i], { t: 'view', view, events });
    }, { timed: true });
  }

  send(seat, msg) { if (seat.conn && seat.conn.open) seat.conn.send(msg); }
  act(a) { this.match?.act(0, a); }
  nextRound() { if (this.match?.state.phase === 'over') this.match.nextRound(); }

  leave() {
    clearInterval(this.pulse);
    this.match?.stop();
    this.seats.forEach(s => { if (s.conn) this.send(s, { t: 'bye' }); });
    setTimeout(() => this.peer.destroy(), 300);
  }
}

// ---------- guest ----------
export class GuestRoom {
  static async join(code, name, on) {
    const Peer = await loadPeer();
    const room = new GuestRoom(code, name, on, Peer);
    await room.connect();
    return room;
  }

  constructor(code, name, on, Peer) {
    Object.assign(this, { code, name, on, Peer, isHost: false, seated: false, done: false });
    // The key lets a reloaded or dropped tab take its own seat back.
    try {
      this.key = sessionStorage.getItem('shil-key-' + code) || randomText(20);
      sessionStorage.setItem('shil-key-' + code, this.key);
    } catch { this.key = randomText(20); }
  }

  async connect() {
    this.peer?.destroy();
    this.peer = await openPeer(this.Peer);
    await new Promise((ok, fail) => {
      const conn = this.peer.connect(PREFIX + this.code, { reliable: true });
      this.conn = conn;
      const timer = setTimeout(() => fail(new Error('noRoom')), 15000);
      const stop = why => { clearTimeout(timer); fail(new Error(why)); };
      this.peer.on('error', e => stop(e.type === 'peer-unavailable' ? 'noRoom' : 'netFail'));
      conn.on('open', () => conn.send({ t: 'hello', name: this.name, key: this.key }));
      conn.on('data', m => {
        if (!m || typeof m !== 'object') return;
        this.seen = Date.now();
        if (m.t === 'ping') conn.send({ t: 'pong' });
        else if (m.t === 'full') stop('full');
        else if (m.t === 'bye') this.end();
        else if (m.t === 'lobby' || m.t === 'view') {
          clearTimeout(timer); this.seated = true; ok();
          if (m.t === 'lobby') this.on.lobby(m.list, m.you);
          else this.on.view(m.view, m.events);
        }
      });
      conn.on('close', () => { if (this.conn === conn) this.retry(); });
    }).catch(e => { if (!this.seated) this.peer.destroy(); throw e; });
    this.seen = Date.now();
    clearInterval(this.pulse);
    this.pulse = setInterval(() => { if (Date.now() - this.seen > GONE) this.retry(); }, PING);
  }

  async retry() {
    if (this.done || this.retrying || !this.seated) return;
    this.retrying = true;
    clearInterval(this.pulse);
    this.on.status?.('reconnecting');
    for (let i = 0; i < 4 && !this.done; i++) {
      try { await this.connect(); this.retrying = false; this.on.status?.(null); return; }
      catch { await new Promise(r => setTimeout(r, 2500)); }
    }
    this.end();
  }

  end() {
    if (this.done) return;
    this.leave();
    this.on.lost();
  }

  act(a) { if (this.conn?.open) this.conn.send({ t: 'act', a }); }

  leave() {
    this.done = true;
    clearInterval(this.pulse);
    this.peer?.destroy();
  }
}
