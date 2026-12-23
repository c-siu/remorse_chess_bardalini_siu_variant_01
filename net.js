/*
 * Remorse Chess: the link to the game server for online play (server/ in this repository).
 * The server keeps each online game, checks the moves, rolls the dice, and passes every move
 * to both players. This file only carries messages; ui.js decides what they mean.
 *
 *   RemorseNet.create(color, moves)  - start a game on the server: Promise of its id (or an Error with .code)
 *   RemorseNet.open(id, handlers, token) - connect to game id, and stay connected (reconnecting as
 *                                      needed); token: the seat's, from a personal link (else stored)
 *   RemorseNet.send(msg)             - send a message; false if not connected
 *   RemorseNet.retry()               - try to connect again at once
 *   RemorseNet.close()               - leave (this browser keeps its seat in the game)
 * handlers: {sync(msg), move(msg), presence(msg), ask(msg), error(msg), state(name)}
 * state names: 'connecting', 'open' (connected and up to date), 'reconnecting', 'unreachable',
 *   and the final ones (no more retries): 'gone', 'full', 'version', 'replaced', 'nofile'.
 *
 * The server address can be changed for testing with ?server=http://127.0.0.1:8787 in the
 * page address (remembered in this browser; ?server= with nothing resets it).
 */
(function () {
  'use strict';
  const DEFAULT_SERVER = 'https://remorse-chess.xjy123.workers.dev';
  const SEATS = 'remorse-online-seats'; // {gameId: token}: this browser's seat in each game
  const CONNECT_TIMEOUT_MS = 15000;
  const PING_MS = 25000, PONG_TIMEOUT_MS = 10000;
  const BACKOFF_MS = [1000, 2000, 4000, 8000, 15000, 30000];
  const FINAL = { 4403: 'full', 4404: 'gone', 4409: 'version', 4000: 'replaced' };

  function server() {
    try {
      const q = new URLSearchParams(location.search);
      if (q.has('server')) {
        if (q.get('server')) localStorage.setItem('remorse-server', q.get('server'));
        else localStorage.removeItem('remorse-server');
      }
      return (localStorage.getItem('remorse-server') || DEFAULT_SERVER).replace(/\/$/, '');
    } catch (e) { return DEFAULT_SERVER; }
  }

  const seats = () => { try { return JSON.parse(localStorage.getItem(SEATS)) || {}; } catch (e) { return {}; } };
  function setSeat(id, token) {
    const all = seats();
    if (all[id] === token) return;
    all[id] = token;
    try { localStorage.setItem(SEATS, JSON.stringify(all)); } catch (e) { /* storage off: the seat lasts this page only */ }
  }
  let memSeat = {}; // for browsers that refuse localStorage

  // The SHA-256 of the engine.js this page runs: the server refuses a page whose rules differ.
  let hashP = null;
  function engineHash() {
    if (!hashP) {
      hashP = fetch('engine.js', { cache: 'no-cache' })
        .then((r) => { if (!r.ok) throw new Error('engine.js ' + r.status); return r.arrayBuffer(); })
        .then((buf) => crypto.subtle.digest('SHA-256', buf))
        .then((d) => Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, '0')).join(''))
        .catch(() => { hashP = null; return null; });
    }
    return hashP;
  }

  let ws = null, gameId = null, h = {}, state = null, synced = false;
  let tries = 0, retryTimer = null, connectTimer = null, pingTimer = null, pongTimer = null, closed = true;

  function setState(s) {
    if (s === state) return;
    state = s;
    h.state && h.state(s);
  }

  function clearTimers() {
    clearTimeout(retryTimer); clearTimeout(connectTimer); clearInterval(pingTimer); clearTimeout(pongTimer);
    retryTimer = connectTimer = pingTimer = pongTimer = null;
  }

  function drop() {
    clearTimers();
    if (ws) {
      const old = ws;
      ws = null;
      old.onopen = old.onmessage = old.onclose = old.onerror = null;
      try { old.close(1000); } catch (e) { /* already closed */ }
    }
    synced = false;
  }

  function scheduleRetry() {
    if (closed) return;
    const wait = BACKOFF_MS[Math.min(tries, BACKOFF_MS.length - 1)];
    tries++;
    setState(tries > 3 ? 'unreachable' : 'reconnecting');
    retryTimer = setTimeout(connect, wait);
  }

  async function connect() {
    drop();
    if (closed) return;
    if (location.protocol === 'file:') { setState('nofile'); return; }
    if (state !== 'reconnecting' && state !== 'unreachable') setState('connecting');
    const v = await engineHash();
    if (closed) return;
    let sock;
    try { sock = new WebSocket(server().replace(/^http/, 'ws') + '/game/' + gameId); } catch (e) { scheduleRetry(); return; }
    ws = sock;
    connectTimer = setTimeout(() => { if (ws === sock && !synced) { drop(); scheduleRetry(); } }, CONNECT_TIMEOUT_MS);
    sock.onopen = () => {
      sock.send(JSON.stringify({ t: 'hello', v, token: seats()[gameId] || memSeat[gameId] || null }));
      pingTimer = setInterval(() => {
        if (sock.readyState !== 1) return;
        sock.send('ping');
        clearTimeout(pongTimer);
        pongTimer = setTimeout(() => { if (ws === sock) { drop(); scheduleRetry(); } }, PONG_TIMEOUT_MS);
      }, PING_MS);
    };
    sock.onmessage = (e) => {
      if (ws !== sock) return;
      if (e.data === 'pong') { clearTimeout(pongTimer); return; }
      let msg;
      try { msg = JSON.parse(e.data); } catch (err) { return; }
      if (msg.t === 'sync') {
        if (msg.token) { setSeat(gameId, msg.token); memSeat[gameId] = msg.token; }
        synced = true;
        tries = 0;
        clearTimeout(connectTimer);
        setState('open');
        h.sync && h.sync(msg);
      } else if (msg.t === 'move') h.move && h.move(msg);
      else if (msg.t === 'presence') h.presence && h.presence(msg);
      else if (msg.t === 'ask') h.ask && h.ask(msg);
      else if (msg.t === 'error') h.error && h.error(msg);
    };
    sock.onclose = (e) => {
      if (ws !== sock) return;
      drop();
      if (FINAL[e.code]) { setState(FINAL[e.code]); return; }
      scheduleRetry();
    };
    sock.onerror = () => { /* onclose follows */ };
  }

  // Come back at once when the phone wakes up or the network returns.
  const wake = () => {
    if (closed || document.hidden || ['gone', 'full', 'version', 'replaced', 'nofile'].includes(state)) return;
    if (!ws || (state !== 'open' && state !== 'connecting')) { tries = 0; connect(); }
    else if (ws.readyState === 1) { ws.send('ping'); clearTimeout(pongTimer); const s = ws; pongTimer = setTimeout(() => { if (ws === s) { drop(); scheduleRetry(); } }, PONG_TIMEOUT_MS); }
  };
  document.addEventListener('visibilitychange', wake);
  window.addEventListener('online', wake);

  function open(id, handlers, token) {
    close();
    if (token) { setSeat(id, token); memSeat[id] = token; }
    closed = false;
    gameId = id;
    h = handlers || {};
    state = null;
    tries = 0;
    connect();
  }

  function close() {
    closed = true;
    drop();
    gameId = null;
    state = null;
  }

  async function create(color, moves) {
    if (location.protocol === 'file:') { const e = new Error('nofile'); e.code = 'nofile'; throw e; }
    let r, body = null;
    try {
      r = await fetch(server() + '/new', { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ color, moves }) });
      body = await r.json();
    } catch (e) { const err = new Error('unreachable'); err.code = 'unreachable'; throw err; }
    if (!body || !body.id) { const err = new Error(body && body.error || 'unreachable'); err.code = (body && body.error) || 'unreachable'; throw err; }
    setSeat(body.id, body.token);
    memSeat[body.id] = body.token;
    return body.id;
  }

  window.RemorseNet = {
    create, open, close,
    send(msg) { if (ws && ws.readyState === 1 && synced) { ws.send(JSON.stringify(msg)); return true; } return false; },
    retry() { if (!closed) { tries = 0; connect(); } },
    connected: () => state === 'open',
    state: () => state,
    gameId: () => gameId,
    token: () => (gameId && (seats()[gameId] || memSeat[gameId])) || null,
  };
})();
