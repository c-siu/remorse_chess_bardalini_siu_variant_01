// Tests the game server through its real interface (HTTP and WebSockets).
// Needs the local server running: `npm run dev` in another terminal (it reads .dev.vars, where
// games are deleted after 45 seconds). Then: `npm test`. SERVER=... tests another address.
import { ENGINE_HASH } from '../src/engine-version.js';

const BASE = process.env.SERVER || 'http://127.0.0.1:8787';
const ORIGIN = process.env.ORIGIN || 'http://localhost:8000';
const WS_BASE = BASE.replace(/^http/, 'ws');
const sq = (n) => 'abcdefgh'.indexOf(n[0]) + 8 * (+n[1] - 1);

let failed = 0, passed = 0;
function check(cond, what) {
  if (cond) passed++;
  else { failed++; console.log('FAIL: ' + what); }
}

async function newGame(color, moves, origin) {
  const r = await fetch(BASE + '/new', {
    method: 'POST', headers: { Origin: origin || ORIGIN, 'Content-Type': 'text/plain' },
    body: JSON.stringify({ color, moves: moves || [] }),
  });
  return { status: r.status, body: await r.json().catch(() => null) };
}

// A connection that collects messages; next(pred) waits for a matching one.
function connect(id, origin) {
  const ws = new WebSocket(WS_BASE + '/game/' + id, { headers: { Origin: origin || ORIGIN } });
  const c = { ws, msgs: [], waiters: [], closed: null };
  ws.onmessage = (e) => {
    if (e.data === 'pong') return;
    const m = JSON.parse(e.data);
    c.msgs.push(m);
    c.waiters = c.waiters.filter((w) => !(w.pred(m) && (w.res(m), true)));
  };
  ws.onclose = (e) => { c.closed = e.code; c.waiters.forEach((w) => w.rej(new Error('closed ' + e.code))); };
  c.opened = new Promise((res, rej) => { ws.onopen = res; ws.onerror = () => rej(new Error('ws error')); });
  c.send = (m) => ws.send(typeof m === 'string' ? m : JSON.stringify(m));
  c.next = (pred, ms) => new Promise((res, rej) => {
    const seen = c.msgs.find(pred);
    if (seen) { c.msgs.splice(c.msgs.indexOf(seen), 1); return res(seen); }
    const w = { pred, res: (m) => { c.msgs.splice(c.msgs.indexOf(m), 1); clearTimeout(w.t); res(m); }, rej };
    w.t = setTimeout(() => rej(new Error('timeout waiting')), ms || 3000);
    c.waiters.push(w);
  });
  c.waitClose = (ms) => new Promise((res) => {
    if (c.closed !== null) return res(c.closed);
    const t = setTimeout(() => res(null), ms || 3000);
    ws.addEventListener('close', (e) => { clearTimeout(t); res(e.code); });
  });
  return c;
}
const isT = (t) => (m) => m.t === t;
const quiet = async (c, ms) => { await new Promise((r) => setTimeout(r, ms || 300)); return c.msgs.length === 0; };

async function main() {
  // --- HTTP ---
  let r = await fetch(BASE + '/');
  check(r.status === 200, 'GET / answers');
  r = await fetch(BASE + '/new', { method: 'POST', body: '{"color":"w","moves":[]}' });
  check(r.status === 403, 'POST /new without Origin is refused');
  check((await newGame('w', [], 'https://evil.example')).status === 403, 'POST /new from another site is refused');
  check((await newGame('x', [])).status === 400, 'bad colour refused');
  check((await newGame('w', [{ from: sq('e2'), to: sq('e5') }])).body.error === 'opening', 'illegal opening refused');

  // --- two players ---
  const g = await newGame('w', []);
  check(g.status === 200 && /^[a-z0-9]{10}$/.test(g.body.id) && g.body.token, 'new game: id and token');
  const id = g.body.id;

  const a = connect(id); await a.opened;
  a.send({ t: 'hello', v: ENGINE_HASH, token: g.body.token });
  let s = await a.next(isT('sync'));
  check(s.you === 'w' && s.creator === true && s.moves.length === 0 && s.g === 1, 'creator gets the game as White');

  const b = connect(id); await b.opened;
  b.send({ t: 'hello', v: ENGINE_HASH });
  s = await b.next(isT('sync'));
  check(s.you === 'b' && s.creator === false && s.token && s.peers.w && s.peers.b, 'guest gets Black and a token');
  const guestToken = s.token;
  let p = await a.next(isT('presence'));
  check(p.peers.w && p.peers.b, 'creator told the guest arrived');

  // A third person is refused.
  const c = connect(id); await c.opened;
  c.send({ t: 'hello', v: ENGINE_HASH });
  let e = await c.next(isT('error'));
  check(e.code === 'full' && (await c.waitClose()) === 4403, 'third person refused');

  // While both players are connected, a third person is refused (above). A browser without a
  // seat may take a seat whose player is away: here the guest's, then the guest comes back.
  // (Checked after the reload test below.)

  // Wrong engine version.
  const d = connect(id); await d.opened;
  d.send({ t: 'hello', v: 'old', token: guestToken });
  e = await d.next(isT('error'));
  check(e.code === 'version' && (await d.waitClose()) === 4409, 'other engine version refused');

  // Moves.
  b.send({ t: 'move', g: 1, n: 0, from: sq('e7'), to: sq('e5') });
  s = await b.next(isT('sync'));
  check(s.moves.length === 0, 'move out of turn not played (sync returned)');
  a.send({ t: 'move', g: 1, n: 0, from: sq('e2'), to: sq('e4') });
  let ma = await a.next(isT('move')), mb = await b.next(isT('move'));
  check(ma.n === 0 && mb.n === 0 && mb.from === sq('e2') && mb.roll === null, 'move reaches both');
  b.send({ t: 'move', g: 1, n: 1, from: sq('d7'), to: sq('d5') });
  await a.next(isT('move')); await b.next(isT('move'));
  a.send({ t: 'move', g: 1, n: 2, from: sq('e4'), to: sq('d5'), roll: 6 });
  ma = await a.next(isT('move')); mb = await b.next(isT('move'));
  check(ma.roll >= 1 && ma.roll <= 6 && ma.roll === mb.roll, 'capture: the server rolls, both get the same roll (' + ma.roll + ')');
  a.send({ t: 'move', g: 1, n: 3, from: sq('g1'), to: sq('f3') });
  s = await a.next(isT('sync'));
  check(s.moves.length === 3, 'move when it is not your turn returns sync');
  a.send({ t: 'move', g: 1, n: 1, from: sq('g1'), to: sq('f3') });
  s = await a.next(isT('sync'));
  check(s.moves.length === 3, 'out-of-step move number returns sync');

  // The guest reloads: same seat, old connection dropped.
  const b2 = connect(id); await b2.opened;
  b2.send({ t: 'hello', v: ENGINE_HASH, token: guestToken });
  s = await b2.next(isT('sync'));
  check(s.you === 'b' && s.moves.length === 3 && s.moves[2].roll === ma.roll, 'guest reconnects to the same game');
  check((await b.waitClose()) === 4000, 'old guest connection replaced');

  // The guest is away: a new browser takes their seat, and the old token no longer works.
  b2.ws.close();
  await a.next(isT('presence'));
  const t3 = connect(id); await t3.opened;
  t3.send({ t: 'hello', v: ENGINE_HASH });
  s = await t3.next(isT('sync'));
  check(s.you === 'b' && s.token && s.token !== guestToken && s.moves.length === 3, 'newcomer takes the seat of an away player');
  const t3Token = s.token;
  const old = connect(id); await old.opened;
  old.send({ t: 'hello', v: ENGINE_HASH, token: guestToken });
  e = await old.next(isT('error'));
  check(e.code === 'full' && (await old.waitClose()) === 4403, 'old token refused while both seats are connected');
  t3.ws.close();
  await a.next(isT('presence'));
  const b2b = connect(id); await b2b.opened;
  b2b.send({ t: 'hello', v: ENGINE_HASH, token: t3Token });
  s = await b2b.next(isT('sync'));
  check(s.you === 'b', 'seat holder reconnects with the new token');
  check(s.token.length === 16, 'tokens are 16 characters');
  a.msgs.length = 0;

  // New game in place: only the creator.
  b2b.send({ t: 'new', color: 'w', moves: [] });
  e = await b2b.next(isT('error'));
  check(e.code === 'not-creator', 'guest may not start a new game');
  a.send({ t: 'new', color: 'b', moves: [{ from: sq('d2'), to: sq('d4') }] });
  const sa = await a.next((m) => m.t === 'sync' && m.g === 2), sb = await b2b.next((m) => m.t === 'sync' && m.g === 2);
  check(sa.you === 'b' && sb.you === 'w' && sa.moves.length === 1 && sb.creator === false, 'creator starts a new game with sides swapped');
  b2b.send({ t: 'move', g: 1, n: 1, from: sq('g8'), to: sq('f6') });
  s = await b2b.next(isT('sync'));
  check(s.g === 2 && s.moves.length === 1, 'move from the old game returns sync');

  // "Play on" by agreement. Creator (a) is Black, guest (b2b) White; moves so far: d2–d4.
  a.msgs.length = 0; b2b.msgs.length = 0;
  a.send({ t: 'move', g: 2, n: 1, from: sq('g8'), to: sq('f6') });
  await a.next(isT('move')); await b2b.next(isT('move'));
  b2b.send({ t: 'move', g: 2, n: 2, from: sq('c2'), to: sq('c4') });
  await a.next(isT('move')); await b2b.next(isT('move'));
  b2b.send({ t: 'playon', g: 2, k: 1 });
  let ka = await a.next(isT('ask')), kb = await b2b.next(isT('ask'));
  check(ka.ask && ka.ask.by === 'w' && ka.ask.k === 1 && kb.ask && kb.ask.k === 1, 'play-on request reaches both');
  a.send({ t: 'sync' });
  s = await a.next(isT('sync'));
  check(s.ask && s.ask.k === 1, 'the request is in the whole game (after a reload)');
  b2b.send({ t: 'answer', yes: true });
  s = await b2b.next(isT('sync'));
  check(s.moves.length === 3 && s.g === 2, 'the asker cannot accept their own request');
  a.send({ t: 'cancel' });
  s = await a.next(isT('sync'));
  check(s.ask && s.g === 2, 'only the asker can cancel');
  a.send({ t: 'answer', yes: false });
  ka = await a.next(isT('ask')); kb = await b2b.next(isT('ask'));
  check(!ka.ask && ka.end === 'declined' && kb.end === 'declined', 'declined: both told');
  a.send({ t: 'playon', g: 2, k: 2 });
  await b2b.next(isT('ask'));
  a.send({ t: 'cancel' });
  kb = await b2b.next(isT('ask'));
  check(!kb.ask && kb.end === 'cancelled', 'cancelled: the other is told');
  a.send({ t: 'playon', g: 2, k: 3 });
  s = await a.next(isT('sync'));
  check(!s.ask, 'cannot ask to play on from the current position');
  a.send({ t: 'playon', g: 2, k: 1 });
  await a.next(isT('ask')); await b2b.next(isT('ask'));
  b2b.send({ t: 'answer', yes: true });
  const pa = await a.next((m) => m.t === 'sync' && m.g === 3), pb = await b2b.next((m) => m.t === 'sync' && m.g === 3);
  check(pa.moves.length === 1 && pb.moves.length === 1 && pa.you === 'b' && !pa.ask, 'accepted: both get the shortened game, same sides');
  b2b.send({ t: 'playon', g: 3, k: 0 });
  await a.next(isT('ask')); await b2b.next(isT('ask'));
  a.send({ t: 'move', g: 3, n: 1, from: sq('g8'), to: sq('f6') });
  await a.next(isT('move'));
  kb = await b2b.next(isT('ask'));
  check(!kb.ask && kb.end === 'moved', 'a move ends the request');

  // Presence when one leaves.
  a.msgs.length = 0;
  b2b.ws.close();
  p = await a.next(isT('presence'));
  check(p.peers.b === true && p.peers.w === false, 'creator told the guest left');

  // Junk and flooding.
  const j = connect(id); await j.opened;
  j.send('not json');
  check((await j.waitClose()) === 4400, 'junk closes the socket');
  const f = connect(id); await f.opened;
  f.send({ t: 'hello', v: ENGINE_HASH, token: t3Token });
  await f.next(isT('sync'));
  for (let i = 0; i < 130; i++) f.send({ t: 'sync' });
  check((await f.waitClose(5000)) === 4429, 'flooding closes the socket');

  // The creator is away and the guest is here: a newcomer without a token is refused (the
  // creator's seat needs its token); the creator comes back with theirs.
  {
    const g2 = await newGame('w', []);
    const c1 = connect(g2.body.id); await c1.opened;
    c1.send({ t: 'hello', v: ENGINE_HASH, token: g2.body.token }); await c1.next(isT('sync'));
    const c2 = connect(g2.body.id); await c2.opened;
    c2.send({ t: 'hello', v: ENGINE_HASH }); await c2.next(isT('sync'));
    c1.ws.close(); await c2.next((m) => m.t === 'presence' && !m.peers.w);
    const c3 = connect(g2.body.id); await c3.opened;
    c3.send({ t: 'hello', v: ENGINE_HASH });
    e = await c3.next(isT('error'));
    check(e.code === 'full', 'newcomer cannot take the creator\'s seat');
    const c4 = connect(g2.body.id); await c4.opened;
    c4.send({ t: 'hello', v: ENGINE_HASH, token: g2.body.token });
    s = await c4.next(isT('sync'));
    check(s.you === 'w' && s.creator, 'creator returns with their token');
    c2.ws.close(); c4.ws.close();
  }

  // Unknown game.
  const u = connect('zzzzzzzzzz'); await u.opened;
  u.send({ t: 'hello', v: ENGINE_HASH });
  e = await u.next(isT('error'));
  check(e.code === 'gone' && (await u.waitClose()) === 4404, 'unknown game: gone');

  // Deletion after GAME_TTL_SECONDS without a move (45 s in .dev.vars).
  if (!process.env.SKIP_TTL) {
    console.log('waiting for the game to expire…');
    const code = await a.waitClose(70000);
    check(code === 4404, 'game deleted after its lifetime (close ' + code + ')');
    const v = connect(id); await v.opened;
    v.send({ t: 'hello', v: ENGINE_HASH, token: g.body.token });
    e = await v.next(isT('error'));
    check(e.code === 'gone', 'deleted game stays gone');
  }

  console.log(`${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}

main().catch((err) => { console.log('ERROR: ' + err.stack); process.exit(1); });
