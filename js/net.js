// Online rooms. The room server deals the cards; this file only sends what the
// player does and passes on what the server lets them see.
import { MAX_PLAYERS } from './engine.js';
import { botNames } from './i18n.js';
import { randomText } from './text.js';

export const SERVER = 'wss://shil.shil-game.workers.dev';
const BEAT = 20000;    // how often to check the connection
const ANSWER = 5000;   // how long the server gets to answer a check
const PATIENCE = 12000;
const TRIES = 8;

const pause = ms => new Promise(r => setTimeout(r, ms));

// Is this seat's game still running? True or false, or null when there is no answer.
export function findGame(code, key) {
  return new Promise(done => {
    const ws = new WebSocket(`${SERVER}/room/${code}`);
    const end = found => { clearTimeout(timer); done(found); ws.close(); };
    const timer = setTimeout(() => end(null), PATIENCE);
    ws.onopen = () => ws.send(JSON.stringify({ t: 'peek', key }));
    ws.onmessage = ({ data }) => end(JSON.parse(data).t === 'here');
    ws.onclose = () => end(null);
  });
}

export class OnlineRoom {
  // on: { lobby(list, you, host), view(view, events), status(text | null), lost() }
  static async create(name, on) {
    for (let tries = 0; ; tries++) {
      const room = new OnlineRoom(randomText(5), name, on);
      try { await room.connect(true); return room; }
      catch (e) { if (e.message !== 'taken' || tries > 3) throw e; }
    }
  }

  // Pass the key of an earlier seat to get that seat back.
  static async join(code, name, on, key) {
    const room = new OnlineRoom(code, name, on, key);
    await room.connect();
    return room;
  }

  constructor(code, name, on, key) {
    Object.assign(this, { code, name, on, isHost: false, seated: false, done: false, list: [] });
    // The key lets a reloaded or dropped tab take its own seat back.
    try {
      this.key = key || sessionStorage.getItem('shil-key-' + code) || randomText(20);
      sessionStorage.setItem('shil-key-' + code, this.key);
    } catch { this.key = key || randomText(20); }
    this.back = () => { if (!document.hidden) this.check(); };
    document.addEventListener('visibilitychange', this.back);
    addEventListener('online', this.back);
  }

  async connect(create = false) {
    const ws = this.ws = new WebSocket(`${SERVER}/room/${this.code}`);
    try {
      await new Promise((ok, fail) => {
        const timer = setTimeout(() => fail(new Error('netFail')), PATIENCE);
        const stop = why => { clearTimeout(timer); fail(new Error(why)); };
        ws.onopen = () => ws.send(JSON.stringify({ t: 'hello', name: this.name, key: this.key, create }));
        ws.onclose = () => { stop('netFail'); if (this.ws === ws) this.retry(); };
        ws.onmessage = ({ data }) => {
          if (this.ws !== ws) return;
          this.asked = false;
          if (data === 'pong') return;
          const m = JSON.parse(data);
          // The same seat was opened in another tab: let that one have it.
          if (m.t === 'moved') { this.leave(); this.on.lost(); return; }
          if (m.t !== 'lobby' && m.t !== 'view') return stop(m.t);
          clearTimeout(timer);
          this.seated = true;
          this.isHost = m.host;
          ok();
          if (m.t === 'lobby') { this.list = m.list; this.on.lobby(m.list, m.you, m.host); }
          else this.on.view(m.view, m.events);
        };
      });
    } catch (e) {
      this.ws = null;
      ws.close();
      if (!this.seated) this.leave();
      throw e;
    }
    this.asked = false;
    clearInterval(this.beat);
    this.beat = setInterval(() => this.check(), BEAT);
  }

  // Asks the server for a sign of life, and reconnects if none comes.
  check() {
    const ws = this.ws;
    if (!ws || ws.readyState !== 1 || !this.seated) return;
    this.asked = true;
    ws.send('ping');
    setTimeout(() => {
      if (!this.asked || this.ws !== ws) return;
      this.ws = null;
      ws.close();
      this.retry();
    }, ANSWER);
  }

  async retry() {
    if (this.done || this.retrying || !this.seated) return;
    this.retrying = true;
    clearInterval(this.beat);
    this.on.status('reconnecting');
    for (let i = 0; i < TRIES && !this.done; i++) {
      await pause(Math.min(500 * 2 ** i, 8000) * (0.7 + Math.random() * 0.6));
      if (this.done) return;
      try { await this.connect(); this.retrying = false; this.on.status(null); return; }
      catch (e) { if (e.message !== 'netFail') break; }
    }
    if (this.done) return;
    this.leave();
    this.on.lost();
  }

  send(m) { if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(m)); }
  act(a) { this.send({ t: 'act', a }); }
  start() { this.send({ t: 'start' }); }
  nextRound() { this.send({ t: 'next' }); }

  bots(change) {
    if (change > 0 && this.list.length >= MAX_PLAYERS) return;
    const used = new Set(this.list.map(s => s.name));
    this.send({ t: 'bots', change, name: botNames().find(n => !used.has(n)) });
  }

  leave() {
    this.done = true;
    clearInterval(this.beat);
    document.removeEventListener('visibilitychange', this.back);
    removeEventListener('online', this.back);
    const ws = this.ws;
    this.ws = null;
    ws?.close();
  }
}
