/*
 * Remorse Chess game server (Cloudflare Worker + Durable Objects). See OPERATING.md.
 *
 * One Durable Object ("Game") per online game, named by the game's id. It keeps the game's
 * moves, checks every move with the site's own rules engine (../../engine.js), rolls the dice,
 * and passes each move to both players. A game is deleted 2 days after its last move.
 * A second Durable Object ("Limits") caps the number of new games a day.
 *
 * HTTP
 *   POST /new  body {color, moves}  ->  {id, token} | {error}
 *     color: the creator's side ('w' | 'b'); moves: an opening, [{from, to, promo, roll}].
 *   GET /game/<id>  (WebSocket)
 * Messages, as JSON. Page -> server:
 *   {t: 'hello', v: engineHash, token}    first message; token: the seat's, from the player's personal
 *                                         link or this browser's storage (none: the invite link)
 *   {t: 'move', g, n, from, to, promo}    move number n (0-based) of game generation g
 *   {t: 'new', color, moves}              creator only: a new game (or "Play on") in place of this one
 *   {t: 'playon', g, k}                   ask to carry on from the position after the first k moves
 *   {t: 'answer', yes}                    the other player accepts or declines that
 *   {t: 'cancel'}                         the asker withdraws it
 *   {t: 'sync'}                           please send the whole game again
 * Server -> page:
 *   {t: 'sync', g, you, creator, token, moves, peers, paired}   the whole game; you: this page's side;
 *                                     paired: a second player has joined (now or earlier)
 *   {t: 'move', g, n, from, to, promo, roll}            move n was played (roll: the server's die)
 *   {t: 'presence', peers, paired}                      peers: {w, b}, which sides are connected
 *   {t: 'ask', ask, end}   the "Play on" request: ask {by: side, k} or null; end: 'declined' |
 *                          'cancelled' | 'moved' when one ends (sync also carries ask)
 *   {t: 'error', code, text}                            then, for most codes, the socket is closed
 * The page sends "ping" every so often; the server answers "pong" without waking the game.
 */
import { DurableObject } from 'cloudflare:workers';
import E from '../../engine.js';
import { ENGINE_HASH } from './engine-version.js';

const VARIANT = 'super';                 // the site plays proselytizing only
const TTL_MS = 2 * 24 * 3600 * 1000;     // a game is deleted this long after its last move
                                         // (GAME_TTL_SECONDS in .dev.vars shortens it for local tests)
const MAX_MOVES = 1500;                  // longest game kept
const MAX_MESSAGE = 64 * 1024;           // bytes: a 'new' message carries the whole opening
const MAX_SOCKETS = 8;                   // open sockets per game (two players, reconnects, strays)
const RATE_WINDOW_MS = 60 * 1000;
const RATE_MAX = 120;                    // messages per socket per minute
const ID_RE = /^[a-z0-9]{10}$/;

// Close codes the page understands.
const CLOSE = { replaced: 4000, bad: 4400, full: 4403, gone: 4404, version: 4409, rate: 4429 };

// ---------- helpers ----------

function rollDie() {
  const b = new Uint8Array(1);
  do crypto.getRandomValues(b); while (b[0] >= 252); // 252 = 6 * 42: no bias
  return 1 + (b[0] % 6);
}

function randomString(n, alphabet) {
  const b = new Uint8Array(n);
  crypto.getRandomValues(b);
  let s = '';
  for (const x of b) s += alphabet[x % alphabet.length]; // 256 % 32 = 0 and 256 % 64 = 0: no bias
  return s;
}
const newId = () => randomString(10, 'abcdefghijkmnpqrstuvwxyz23456789');
const newToken = () => randomString(16, 'abcdefghijkmnpqrstuvwxyz23456789'); // 80 bits

// Play a list of moves from the start. A capture that needs a die uses the roll given, if it is
// 1–6, and otherwise rolls here. Returns {st, moves} (moves as stored), or null if a move is illegal.
function replay(list) {
  if (!Array.isArray(list) || list.length > MAX_MOVES) return null;
  let st = E.newGame({ variant: VARIANT });
  const moves = [];
  for (const pm of list) {
    if (!pm || typeof pm !== 'object' || st.result) return null;
    const r = step(st, pm, pm.roll);
    if (!r) return null;
    st = r.st;
    moves.push(r.move);
  }
  return { st, moves };
}

// One move: {st, move} or null if it is not legal here.
function step(st, pm, roll) {
  const promo = pm.promo || null;
  const m = E.legalMoves(st).find((x) => x.from === pm.from && x.to === pm.to && (x.promo || null) === promo);
  if (!m) return null;
  let r = null;
  if (E.needsRoll(st, m)) r = Number.isInteger(roll) && roll >= 1 && roll <= 6 ? roll : rollDie();
  return { st: E.applyMove(st, m, r ? { roll: r } : {}), move: { from: m.from, to: m.to, promo, roll: r } };
}

const json = (data, status, headers) => new Response(JSON.stringify(data), {
  status: status || 200, headers: Object.assign({ 'Content-Type': 'application/json' }, headers || {}),
});

// ---------- the Worker: routes requests ----------

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.pathname === '/') return new Response('Remorse Chess game server.\n', { headers: { 'Content-Type': 'text/plain' } });

    const origin = req.headers.get('Origin');
    const allowed = (env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
    if (!origin || !allowed.includes(origin)) return new Response('Forbidden\n', { status: 403 });
    const cors = { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' };

    if (url.pathname === '/new') {
      if (req.method === 'OPTIONS') {
        return new Response(null, { status: 204, headers: Object.assign({
          'Access-Control-Allow-Methods': 'POST', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '86400',
        }, cors) });
      }
      if (req.method !== 'POST') return new Response('Method not allowed\n', { status: 405, headers: cors });
      const text = await req.text();
      if (text.length > MAX_MESSAGE) return json({ error: 'too-long' }, 413, cors);
      let body;
      try { body = JSON.parse(text); } catch (e) { return json({ error: 'bad' }, 400, cors); }
      if (!body || (body.color !== 'w' && body.color !== 'b') || !Array.isArray(body.moves)) return json({ error: 'bad' }, 400, cors);
      const cap = parseInt(env.NEW_GAMES_PER_DAY, 10) || 50;
      if (!(await env.LIMITS.get(env.LIMITS.idFromName('global')).take(cap))) return json({ error: 'limit' }, 429, cors);
      for (let tries = 0; tries < 3; tries++) {
        const id = newId();
        const r = await env.GAME.get(env.GAME.idFromName(id)).create(id, body.color, body.moves);
        if (r.error === 'exists') continue;
        return json(r, r.error ? 400 : 200, cors);
      }
      return json({ error: 'busy' }, 503, cors);
    }

    const m = url.pathname.match(/^\/game\/([a-z0-9]+)$/);
    if (m && ID_RE.test(m[1])) {
      if (req.headers.get('Upgrade') !== 'websocket') return new Response('Expected a WebSocket\n', { status: 426 });
      return env.GAME.get(env.GAME.idFromName(m[1])).fetch(req);
    }
    return new Response('Not found\n', { status: 404 });
  },
};

// ---------- one game ----------
// Stored under 'game': {id, created, last, gen, creatorColor, seats: {creator, guest}, moves, ask}.
// ask: an open "Play on" request {by: seat, k, g}, or null.
// gen counts new games (and "Play on") within this link, so that a stale move is not applied.
// Each socket's attachment: {seat: null | 'creator' | 'guest'}.

export class Game extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.game = undefined; // undefined: not loaded yet; null: no such game
    this.st = null;        // the engine state after game.moves (rebuilt after the object wakes)
    this.rate = new Map(); // socket -> {t0, n}
    this.ttl = (parseInt(env.GAME_TTL_SECONDS, 10) * 1000) || TTL_MS;
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  async load() {
    if (this.game === undefined) {
      this.game = (await this.ctx.storage.get('game')) || null;
      this.st = null;
      if (this.game) {
        const r = replay(this.game.moves);
        // After a change to the rules, a stored game may no longer replay: it is deleted.
        if (!r) { await this.ctx.storage.deleteAll(); this.game = null; } else this.st = r.st;
      }
    }
    return this.game;
  }

  state() {
    return this.st;
  }

  async save() {
    this.game.last = Date.now();
    await this.ctx.storage.put('game', this.game);
    if ((await this.ctx.storage.getAlarm()) === null) await this.ctx.storage.setAlarm(this.game.last + this.ttl);
  }

  // Called by the Worker for POST /new.
  async create(id, color, list) {
    if (await this.load()) return { error: 'exists' };
    const r = replay(list);
    if (!r) return { error: 'opening' };
    const now = Date.now();
    this.game = { id, created: now, last: now, gen: 1, creatorColor: color, seats: { creator: newToken(), guest: null }, moves: r.moves };
    this.st = r.st;
    await this.save();
    return { id, token: this.game.seats.creator };
  }

  async fetch() {
    const open = this.ctx.getWebSockets();
    if (open.length >= MAX_SOCKETS) {
      // Make room by dropping sockets that never said hello.
      for (const ws of open) if (!(ws.deserializeAttachment() || {}).seat) this.closeWith(ws, CLOSE.bad, 'no hello');
      if (this.ctx.getWebSockets().filter((ws) => ws.readyState === WebSocket.OPEN).length >= MAX_SOCKETS) {
        return new Response('Too many connections\n', { status: 429 });
      }
    }
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ seat: null });
    return new Response(null, { status: 101, webSocket: client });
  }

  // The side a seat plays.
  colorOf(seat) {
    return seat === 'creator' ? this.game.creatorColor : E.other(this.game.creatorColor);
  }

  seated(except) {
    return this.ctx.getWebSockets().filter((ws) => ws !== except && ws.readyState === WebSocket.OPEN &&
      (ws.deserializeAttachment() || {}).seat);
  }

  peers(except) {
    const p = { w: false, b: false };
    for (const ws of this.seated(except)) p[this.colorOf(ws.deserializeAttachment().seat)] = true;
    return p;
  }

  send(ws, msg) {
    try { ws.send(JSON.stringify(msg)); } catch (e) { /* closing */ }
  }

  closeWith(ws, code, reason) {
    try { ws.close(code, reason); } catch (e) { /* already closed */ }
  }

  fail(ws, code, text, close) {
    this.send(ws, { t: 'error', code, text });
    if (close) this.closeWith(ws, CLOSE[code] || CLOSE.bad, code);
  }

  syncFor(ws) {
    const seat = ws.deserializeAttachment().seat;
    return {
      t: 'sync', g: this.game.gen, you: this.colorOf(seat), creator: seat === 'creator',
      token: this.game.seats[seat], moves: this.game.moves, peers: this.peers(), paired: !!this.game.seats.guest,
      ask: this.askFor(),
    };
  }

  // The open "Play on" request, as the pages see it: {by: side, k} or null.
  askFor() {
    const a = this.game.ask;
    return a && a.g === this.game.gen ? { by: this.colorOf(a.by), k: a.k } : null;
  }

  // Tell both players about the request (end: why it ended, when it did).
  broadcastAsk(end) {
    const msg = { t: 'ask', ask: this.askFor(), end: end || null };
    for (const s of this.seated()) this.send(s, msg);
  }

  // Tell the players who is connected. gone: a socket that is closing (left out of the count too);
  // joined: a socket that has just been sent the whole game (not told again).
  broadcastPresence(gone, joined) {
    const peers = this.peers(gone);
    const paired = !!this.game.seats.guest;
    for (const ws of this.seated(gone)) if (ws !== joined) this.send(ws, { t: 'presence', peers, paired });
  }

  // Too many messages from one socket: it is closed.
  overRate(ws) {
    const now = Date.now();
    let r = this.rate.get(ws);
    if (!r || now - r.t0 > RATE_WINDOW_MS) { r = { t0: now, n: 0 }; this.rate.set(ws, r); }
    return ++r.n > RATE_MAX;
  }

  async webSocketMessage(ws, data) {
    if (typeof data !== 'string' || data.length > MAX_MESSAGE) return this.fail(ws, 'bad', 'Message refused.', true);
    if (this.overRate(ws)) return this.fail(ws, 'rate', 'Too many messages.', true);
    let msg;
    try { msg = JSON.parse(data); } catch (e) { return this.fail(ws, 'bad', 'Message refused.', true); }
    if (!msg || typeof msg !== 'object') return this.fail(ws, 'bad', 'Message refused.', true);

    if (!(await this.load())) return this.fail(ws, 'gone', 'This game no longer exists.', true);
    const seat = (ws.deserializeAttachment() || {}).seat;

    if (msg.t === 'hello') {
      if (msg.v !== ENGINE_HASH) return this.fail(ws, 'version', 'The page and the game server run different versions of the rules.', true);
      if (seat) return this.send(ws, this.syncFor(ws));
      const g = this.game;
      let mine = null;
      if (typeof msg.token === 'string' && msg.token) {
        if (msg.token === g.seats.creator) mine = 'creator';
        else if (msg.token === g.seats.guest) mine = 'guest';
      }
      // Without a valid token (the invite link), a browser takes the second seat if it is free,
      // or if its player is not connected: the same friend in another browser, say an app's
      // built-in one. That seat's old token then stops working. The creator's seat is reached
      // only with its token (the creator's personal link, or this browser's stored seat).
      if (!mine) {
        const guestHere = this.seated(ws).some((s) => s.deserializeAttachment().seat === 'guest');
        if (g.seats.guest && guestHere) return this.fail(ws, 'full', 'Both players are connected to this game.', true);
        mine = 'guest';
        g.seats.guest = newToken();
        await this.ctx.storage.put('game', g);
      }
      // The same player on a newer connection: drop the old one.
      for (const old of this.seated(ws)) if (old.deserializeAttachment().seat === mine) this.closeWith(old, CLOSE.replaced, 'replaced');
      ws.serializeAttachment({ seat: mine });
      this.send(ws, this.syncFor(ws));
      this.broadcastPresence(null, ws);
      return;
    }

    if (!seat) return this.fail(ws, 'bad', 'Say hello first.', true);

    if (msg.t === 'sync') return this.send(ws, this.syncFor(ws));

    if (msg.t === 'move') {
      const g = this.game, st = this.state();
      // A move for an older game, or out of step: the page gets the whole game again.
      if (msg.g !== g.gen || msg.n !== g.moves.length) return this.send(ws, this.syncFor(ws));
      if (st.result || st.turn !== this.colorOf(seat)) return this.send(ws, this.syncFor(ws));
      if (g.moves.length >= MAX_MOVES) return this.fail(ws, 'too-long', 'This game is too long for the server.', false);
      const r = step(st, msg, null); // the server rolls; a roll sent by the page is ignored
      if (!r) return this.send(ws, this.syncFor(ws));
      g.moves.push(r.move);
      this.st = r.st;
      const hadAsk = !!this.askFor();
      g.ask = null; // a move ends any "Play on" request
      await this.save();
      const out = Object.assign({ t: 'move', g: g.gen, n: g.moves.length - 1 }, r.move);
      for (const s of this.seated()) this.send(s, out);
      if (hadAsk) this.broadcastAsk('moved');
      return;
    }

    // "Play on": either player asks to carry on from the position after the first k moves;
    // the other accepts (the later moves are dropped) or declines; the asker may cancel.
    if (msg.t === 'playon') {
      const g = this.game;
      if (msg.g !== g.gen || !Number.isInteger(msg.k) || msg.k < 0 || msg.k >= g.moves.length) return this.send(ws, this.syncFor(ws));
      g.ask = { by: seat, k: msg.k, g: g.gen };
      await this.ctx.storage.put('game', g);
      this.broadcastAsk();
      return;
    }
    if (msg.t === 'answer') {
      const g = this.game, a = this.askFor();
      if (!a || g.ask.by === seat) return this.send(ws, this.syncFor(ws));
      if (!msg.yes) {
        g.ask = null;
        await this.ctx.storage.put('game', g);
        this.broadcastAsk('declined');
        return;
      }
      const r = replay(g.moves.slice(0, a.k));
      g.gen++;
      g.moves = r.moves;
      g.ask = null;
      this.st = r.st;
      await this.save();
      for (const s of this.seated()) this.send(s, this.syncFor(s));
      return;
    }
    if (msg.t === 'cancel') {
      const g = this.game;
      if (!this.askFor() || g.ask.by !== seat) return this.send(ws, this.syncFor(ws));
      g.ask = null;
      await this.ctx.storage.put('game', g);
      this.broadcastAsk('cancelled');
      return;
    }

    if (msg.t === 'new') {
      if (seat !== 'creator') return this.fail(ws, 'not-creator', 'Only the player who started this online game can start a new one in it.', false);
      if (msg.color !== 'w' && msg.color !== 'b') return this.fail(ws, 'bad', 'Message refused.', true);
      const r = replay(msg.moves);
      if (!r) return this.fail(ws, 'opening', 'The opening moves could not be played.', false);
      const g = this.game;
      g.gen++;
      g.creatorColor = msg.color;
      g.moves = r.moves;
      g.ask = null;
      this.st = r.st;
      await this.save();
      for (const s of this.seated()) this.send(s, this.syncFor(s));
      return;
    }

    this.fail(ws, 'bad', 'Message refused.', true);
  }

  async webSocketClose(ws, code) {
    this.rate.delete(ws);
    this.closeWith(ws, code === 1005 || code === 1006 ? 1000 : code, 'closed');
    if (await this.load()) this.broadcastPresence(ws);
  }

  async webSocketError(ws) {
    this.rate.delete(ws);
    if (await this.load()) this.broadcastPresence(ws);
  }

  // 2 days after the last move the game is deleted, with everything it stored.
  async alarm() {
    const g = await this.load();
    if (g && Date.now() < g.last + this.ttl) {
      await this.ctx.storage.setAlarm(g.last + this.ttl);
      return;
    }
    for (const ws of this.ctx.getWebSockets()) {
      this.send(ws, { t: 'error', code: 'gone', text: 'This game no longer exists.' });
      this.closeWith(ws, CLOSE.gone, 'gone');
    }
    await this.ctx.storage.deleteAll();
    this.game = null;
    this.st = null;
  }
}

// ---------- the daily cap on new games ----------

export class Limits extends DurableObject {
  // Count one new game today (UTC); false if today's cap is reached.
  async take(cap) {
    const day = new Date().toISOString().slice(0, 10);
    const rec = await this.ctx.storage.get('day');
    const n = rec && rec.day === day ? rec.n : 0;
    if (n >= cap) return false;
    await this.ctx.storage.put('day', { day, n: n + 1 });
    return true;
  }
}
