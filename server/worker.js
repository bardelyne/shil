// Shil! room server for Cloudflare Workers. Each room is one Durable Object,
// which sleeps between moves while its players stay connected.
import { DurableObject } from 'cloudflare:workers';
import { Room } from './room.js';

const SITES = new Set(['https://bardelyne.github.io', 'http://localhost:8791']);
const MAX_SOCKETS = 12;

export class ShilRoom extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    // Answers the players' heartbeat without waking the room.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
    ctx.blockConcurrencyWhile(async () => {
      let alarmAt; // unknown after waking, so the first call always writes
      const setAlarm = at => {
        if (at === alarmAt) return;
        alarmAt = at;
        if (at === null) ctx.storage.deleteAlarm(); else ctx.storage.setAlarm(at);
      };
      this.rang = () => { alarmAt = undefined; };
      this.room = new Room({
        sockets: () => ctx.getWebSockets(),
        save: data => { ctx.storage.put('room', data); },
        clear: () => { setAlarm(null); ctx.storage.deleteAll(); },
        alarm: setAlarm,
        heard: ws => Math.max(ws.deserializeAttachment()?.at || 0, ctx.getWebSocketAutoResponseTimestamp(ws)?.getTime() || 0),
      }, await ctx.storage.get('room'));
    });
  }

  fetch() {
    if (this.ctx.getWebSockets().length >= MAX_SOCKETS) return new Response('Too many connections', { status: 503 });
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server);
    return new Response(null, { status: 101, webSocket: client });
  }

  webSocketMessage(ws, text) { this.room.message(ws, text); }
  webSocketClose(ws) { this.room.close(ws); try { ws.close(); } catch { /* already closed */ } }
  webSocketError(ws) { this.room.close(ws); }
  alarm() { this.rang(); this.room.alarm(); }
}

export default {
  fetch(request, env) {
    const code = new URL(request.url).pathname.match(/^\/room\/([A-Z0-9]{5})$/)?.[1];
    if (!code) return new Response('Shil! room server is running.');
    if (request.headers.get('Upgrade') !== 'websocket') return new Response('Expected a WebSocket', { status: 426 });
    if (!SITES.has(request.headers.get('Origin'))) return new Response('Not allowed from this site', { status: 403 });
    return env.ROOMS.getByName(code).fetch(request);
  },
};
