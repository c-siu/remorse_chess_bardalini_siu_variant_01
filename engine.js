/*
 * Remorse Chess rules engine. Implements RULES.md.
 * Plain script: in the browser it defines window.RemorseEngine; in Node it is a CommonJS module.
 *
 * Board: array of 64, index = rank*8 + file, a1 = 0, h8 = 63.
 * A "turn" is one player's whole turn, including a berserk/bloodlust extra move.
 * state.turnNo counts turns from 0; end-of-turn bookkeeping (preaching, absolution, desertion,
 * game end) runs once per turn.
 */
(function (root) {
  'use strict';

  const W = 'w', B = 'b';
  const FILES = 'abcdefgh';
  const DESERT_TURNS = 3; // a devastated piece survives this many of its owner's turns
  const ROLL_TABLE = { 1: 'devastated', 2: 'guilt', 3: 'guilt', 4: 'unaffected', 5: 'unaffected', 6: 'berserk' };
  const STATE_NAMES = {
    devastated: 'devastated', guilt: 'remorseful', unaffected: 'capture-ready',
    berserk: 'berserk', bloodlust: 'bloodlust',
  };
  // A piece's temperament is lasting, revealed by its first die roll; the engine stores it as the
  // mental state that roll gave (kept in p.pre while proselytizing has pushed the piece down).
  const TEMPERAMENT_NAMES = {
    devastated: 'pacifist', guilt: 'conscientious', unaffected: 'stoic', berserk: 'aggressive', bloodlust: 'aggressive',
  };
  // The piece's temperament, or null if it has not yet revealed one (or is a king or bishop).
  const temperamentOf = (p) => {
    const base = p.pre ? p.pre.state : p.state;
    return base ? TEMPERAMENT_NAMES[base] : null;
  };
  const PIECE_NAMES = { P: 'pawn', N: 'knight', B: 'bishop', R: 'rook', Q: 'queen', K: 'king' };
  const COLOR_NAMES = { w: 'White', b: 'Black' };

  const KNIGHT = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]];
  const KING = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
  const ORTH = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  const DIAG = [[1, 1], [1, -1], [-1, 1], [-1, -1]];

  const other = (c) => (c === W ? B : W);
  const at = (f, r) => (f < 0 || f > 7 || r < 0 || r > 7 ? -1 : r * 8 + f);
  const sqName = (s) => FILES[s & 7] + ((s >> 3) + 1);
  const sqIndex = (name) => FILES.indexOf(name[0]) + 8 * (parseInt(name[1], 10) - 1);

  // ---------- piece status ----------

  // Guilt-ridden or devastated and not (yet) absolved.
  const isImpaired = (p) => (p.state === 'guilt' || p.state === 'devastated') && !p.absolved;
  const isPending = (p) => p.pendingTurn >= 0;
  // Bishops are pacifists; impaired pieces cannot capture (so they give no check and pin nothing).
  const canCapture = (p) => p.type !== 'B' && !isImpaired(p);
  const canMove = (p) => !(p.state === 'devastated' && !p.absolved);

  function makePiece(color, type, id, extra) {
    return Object.assign({
      id, color, type,
      state: type === 'K' ? 'unaffected' : null, // null = has never captured
      absolved: false,
      pendingTurn: -1,     // turn at which absolution started, -1 if none
      devTurn: -1,         // turn at which it (last) became devastated
      berserkCaptures: 0,  // captures since turning berserk
      pre: null,           // {state, absolved} before preaching first pushed it down; restored by a friendly bishop/king
      moved: false,        // has moved at some point in the game (a converted pawn keeps this)
      // Knights are trained militants: their first capture is free (no roll). Mercy captures
      // do not use it up; capturing a bishop does (and still devastates).
      free: type === 'N' && !(extra && extra.state),
    }, extra || {});
  }

  function pieceLabel(p, sq) {
    return `${COLOR_NAMES[p.color]} ${PIECE_NAMES[p.type]}` + (sq >= 0 ? ` on ${sqName(sq)}` : '');
  }

  // ---------- state ----------

  function emptyState() {
    return {
      board: new Array(64).fill(null),
      turn: W,
      turnNo: 0,
      castling: { wK: true, wQ: true, bK: true, bQ: true },
      ep: -1,             // en passant target square, valid for the first move of a turn
      extra: null,        // {sq, kind: 'berserk'|'bloodlust'} while an extra move is owed
      halfmove: 0,        // turns since the last capture, pawn move, conversion or desertion
      irreversible: false,
      result: null,       // {winner: 'w'|'b'|null, reason, text}
      hist: null,         // linked list of position keys, for repetition
      track: true,
      events: [],         // what happened in the last applyMove
      moves: [],          // sub-moves of the current/last turn, for highlighting
      nextId: 1,
      variant: 'standard', // 'none' (no preaching), 'standard' (preaching) or 'super' (super-preaching: no desertion; preaching converts)
    };
  }

  function newGame(opts) {
    const st = emptyState();
    st.variant = (opts && opts.variant) || 'standard';
    const back = ['R', 'N', 'B', 'Q', 'K', 'B', 'N', 'R'];
    // Without preaching, the b- and g-pawns start one square forward (b3, g3, b6, g6): bishops
    // cannot capture, so on b2/g2 those pawns would have no defender. Pawns there have no double
    // step. With preaching (either kind) the usual starting position is used.
    const advanced = (f) => st.variant === 'none' && (f === 1 || f === 6);
    for (let f = 0; f < 8; f++) {
      st.board[f] = makePiece(W, back[f], st.nextId++);
      st.board[(advanced(f) ? 16 : 8) + f] = makePiece(W, 'P', st.nextId++);
      st.board[(advanced(f) ? 40 : 48) + f] = makePiece(B, 'P', st.nextId++);
      st.board[56 + f] = makePiece(B, back[f], st.nextId++);
    }
    st.hist = { key: positionKey(st), prev: null };
    return st;
  }

  // For tests and custom positions. pieces: [{sq: 'e1', color, type, ...piece fields}]
  function setup(opts) {
    const st = emptyState();
    st.turn = opts.turn || W;
    st.turnNo = opts.turnNo || 0;
    st.castling = Object.assign({ wK: false, wQ: false, bK: false, bQ: false }, opts.castling || {});
    st.ep = opts.ep ? sqIndex(opts.ep) : -1;
    st.variant = opts.variant || 'standard';
    for (const d of opts.pieces) {
      const { sq, color, type, ...rest } = d;
      st.board[sqIndex(sq)] = makePiece(color, type, st.nextId++, rest);
    }
    st.track = opts.track !== false;
    st.hist = { key: positionKey(st), prev: null };
    return st;
  }

  function clone(st) {
    return {
      board: st.board.map((p) => (p ? Object.assign({}, p) : null)),
      turn: st.turn,
      turnNo: st.turnNo,
      castling: Object.assign({}, st.castling),
      ep: st.ep,
      extra: st.extra ? Object.assign({}, st.extra) : null,
      halfmove: st.halfmove,
      irreversible: st.irreversible,
      result: st.result,
      hist: st.hist,
      track: st.track,
      events: [],
      moves: st.extra ? st.moves.slice() : [],
      nextId: st.nextId,
      variant: st.variant,
    };
  }

  function positionKey(st) {
    let k = st.turn + st.ep + (st.castling.wK ? 'K' : '') + (st.castling.wQ ? 'Q' : '') +
      (st.castling.bK ? 'k' : '') + (st.castling.bQ ? 'q' : '') + '|';
    for (let s = 0; s < 64; s++) {
      const p = st.board[s];
      if (!p) { k += '.'; continue; }
      k += p.color + p.type + (p.state ? p.state[0] + p.state[1] : '-') + (p.absolved ? 'a' : '') +
        (isPending(p) ? 'p' : '') +
        (p.state === 'devastated' && !p.absolved && !isPending(p) ? st.turnNo - p.devTurn : '') +
        (p.state === 'berserk' ? p.berserkCaptures : '') + (p.free ? 'f' : '') + (p.type === 'P' && p.moved ? 'm' : '') + (p.pre ? 'r' + (p.pre.state || '-') + (p.pre.absolved ? 'a' : '') : '') + ',';
    }
    return k;
  }

  function kingSquare(board, color) {
    for (let s = 0; s < 64; s++) {
      const p = board[s];
      if (p && p.type === 'K' && p.color === color) return s;
    }
    return -1;
  }

  // ---------- attacks ----------

  // Is square sq attacked by a piece of colour `by` that is able to capture?
  function attacked(sq, by, board) {
    const f = sq & 7, r = sq >> 3;
    const can = (q) => q && q.color === by && canCapture(q);
    const pr = by === W ? r - 1 : r + 1; // rank an attacking pawn stands on
    for (const df of [-1, 1]) {
      const t = at(f + df, pr);
      if (t >= 0 && can(board[t]) && board[t].type === 'P') return true;
    }
    for (const [df, dr] of KNIGHT) {
      const t = at(f + df, r + dr);
      if (t >= 0 && can(board[t]) && board[t].type === 'N') return true;
    }
    for (const [df, dr] of KING) {
      const t = at(f + df, r + dr);
      if (t >= 0 && can(board[t]) && board[t].type === 'K') return true;
    }
    for (const [df, dr] of ORTH) {
      for (let i = 1; ; i++) {
        const t = at(f + df * i, r + dr * i);
        if (t < 0) break;
        const q = board[t];
        if (!q) continue;
        if (can(q) && (q.type === 'R' || q.type === 'Q')) return true;
        break; // any piece, capable or not, blocks the ray
      }
    }
    for (const [df, dr] of DIAG) {
      for (let i = 1; ; i++) {
        const t = at(f + df * i, r + dr * i);
        if (t < 0) break;
        const q = board[t];
        if (!q) continue;
        if (can(q) && q.type === 'Q') return true; // bishops cannot capture
        break;
      }
    }
    return false;
  }

  // Does the piece on `from` attack square `to`? (geometry plus ability to capture)
  function pieceAttacks(board, from, to) {
    const p = board[from];
    if (!p || !canCapture(p)) return false;
    const df = (to & 7) - (from & 7), dr = (to >> 3) - (from >> 3);
    const adf = Math.abs(df), adr = Math.abs(dr);
    switch (p.type) {
      case 'P': return adf === 1 && dr === (p.color === W ? 1 : -1);
      case 'N': return (adf === 1 && adr === 2) || (adf === 2 && adr === 1);
      case 'K': return Math.max(adf, adr) === 1;
      case 'R': if (df && dr) return false; break;
      case 'Q': if (df && dr && adf !== adr) return false; break;
      default: return false;
    }
    if (!df && !dr) return false;
    const sf = Math.sign(df), sr = Math.sign(dr);
    for (let f = (from & 7) + sf, r = (from >> 3) + sr; at(f, r) !== to; f += sf, r += sr) {
      if (board[at(f, r)]) return false;
    }
    return true;
  }

  function inCheck(st, color) {
    const ks = kingSquare(st.board, color);
    return ks >= 0 && attacked(ks, other(color), st.board);
  }

  // ---------- move generation ----------

  // Pseudo-legal moves of the piece on s (own-king safety not checked).
  function pseudoMoves(st, s, allowOwnKing) {
    const b = st.board, p = b[s], out = [];
    if (!p || !canMove(p)) return out;
    const f = s & 7, r = s >> 3, c = p.color;
    const blood = p.state === 'bloodlust';
    const cap = canCapture(p);
    const lastRank = c === W ? 7 : 0;

    const emit = (m) => {
      if (p.type === 'P' && (m.to >> 3) === lastRank) {
        for (const promo of ['Q', 'R', 'B', 'N']) out.push(Object.assign({}, m, { promo }));
      } else out.push(m);
    };
    const capture = (t) => {
      const q = b[t];
      if (q.color === c) {
        // Anyone able to capture may take a friendly bloodlust piece, with no qualm.
        if (!blood) { if (cap && q.state === 'bloodlust') emit({ from: s, to: t, friendly: true }); return; }
        if (q.type === 'K') { if (allowOwnKing) emit({ from: s, to: t, ownKing: true }); return; }
        emit({ from: s, to: t, friendly: true });
        return;
      }
      if (!cap || q.type === 'K') return;
      emit({ from: s, to: t });
    };
    const quiet = (t, extra) => { if (!blood) emit(Object.assign({ from: s, to: t }, extra)); };

    if (p.type === 'N' || p.type === 'K') {
      for (const [df, dr] of p.type === 'N' ? KNIGHT : KING) {
        const t = at(f + df, r + dr);
        if (t < 0) continue;
        if (b[t]) capture(t); else quiet(t);
      }
      if (p.type === 'K' && !st.extra) castlingMoves(st, s, out);
    } else if (p.type === 'P') {
      const dir = c === W ? 1 : -1;
      const t1 = at(f, r + dir);
      if (t1 >= 0 && !b[t1]) {
        quiet(t1);
        const t2 = at(f, r + 2 * dir);
        // Only a pawn's very first move of the game; moves made before a conversion count.
        if (r === (c === W ? 1 : 6) && !p.moved && !b[t2]) quiet(t2, { double: true });
      }
      for (const df of [-1, 1]) {
        const t = at(f + df, r + dir);
        if (t < 0) continue;
        if (b[t]) capture(t);
        else if (t === st.ep && cap) {
          const v = b[t - 8 * dir];
          if (v && v.type === 'P' && v.color !== c) emit({ from: s, to: t, ep: true });
        }
      }
    } else {
      const dirs = p.type === 'R' ? ORTH : p.type === 'B' ? DIAG : ORTH.concat(DIAG);
      for (const [df, dr] of dirs) {
        for (let i = 1; ; i++) {
          const t = at(f + df * i, r + dr * i);
          if (t < 0) break;
          if (!b[t]) { quiet(t); continue; }
          capture(t);
          break;
        }
      }
    }
    return out;
  }

  function castlingMoves(st, s, out) {
    const b = st.board, p = b[s], c = p.color, e = other(c);
    if (s !== (c === W ? 4 : 60)) return;
    const rookOK = (q) => b[q] && b[q].type === 'R' && b[q].color === c && canMove(b[q]);
    if (st.castling[c + 'K'] && !b[s + 1] && !b[s + 2] && rookOK(s + 3) &&
      !attacked(s, e, b) && !attacked(s + 1, e, b) && !attacked(s + 2, e, b)) {
      out.push({ from: s, to: s + 2, castle: 'K' });
    }
    if (st.castling[c + 'Q'] && !b[s - 1] && !b[s - 2] && !b[s - 3] && rookOK(s - 4) &&
      !attacked(s, e, b) && !attacked(s - 1, e, b) && !attacked(s - 2, e, b)) {
      out.push({ from: s, to: s - 2, castle: 'Q' });
    }
  }

  // Board after the move, ignoring mental-state effects (enough to test king safety).
  function boardAfter(board, m) {
    const b = board.slice(), p = b[m.from];
    if (m.ep) b[m.to + (p.color === W ? -8 : 8)] = null;
    b[m.to] = p;
    b[m.from] = null;
    if (m.castle === 'K') { b[m.from + 1] = b[m.from + 3]; b[m.from + 3] = null; }
    if (m.castle === 'Q') { b[m.from - 1] = b[m.from - 4]; b[m.from - 4] = null; }
    return b;
  }

  // What happens to the piece on s at the end of the current turn (turn st.turnNo, played by
  // st.turn), given the board as it will stand then: 'desert', 'convert' or null.
  //  - Standard: the opponent's devastated pieces whose time has run out desert, and so do the
  //    mover's own 3-ring devastated pieces that are still being preached to.
  //  - Super-preaching: as standard, except that the mover's own devastated pieces still being
  //    preached to convert instead (whatever their ring count).
  // A move may not leave the mover's king exposed once this has happened.
  function turnEndFate(st, board, s) {
    const p = board[s];
    if (!p || p.state !== 'devastated' || p.absolved || isPending(p)) return null;
    const own = p.color === st.turn;
    if (st.variant === 'super' && own && isPreached(board, s, st.variant)) return 'convert';
    const age = st.turnNo - p.devTurn;
    if (!own) return age >= 2 * DESERT_TURNS + 1 ? 'desert' : null;
    return age >= 2 * DESERT_TURNS && isPreached(board, s, st.variant) ? 'desert' : null;
  }
  function afterTurnEnd(st, board) {
    let b = board;
    for (let s = 0; s < 64; s++) {
      const fate = turnEndFate(st, board, s);
      if (!fate) continue;
      if (b === board) b = board.slice();
      b[s] = fate === 'desert' ? null : convertedPiece(board[s]);
    }
    return b;
  }
  // The piece as it joins the other side: it keeps the state its die roll gave it (fresh if it
  // never captured), but not its absolution.
  // Conversion includes absolution: the piece's mental state goes back to what it was before
  // any capture (its aggressiveness is kept, so its next capture brings the state back).
  function convertedPiece(p) {
    const base = p.pre ? p.pre.state : p.state;
    return Object.assign({}, p, {
      color: other(p.color), state: base, absolved: base === 'guilt' || base === 'devastated', pendingTurn: -1,
      devTurn: -1, pre: null,
    });
  }

  function leavesKingInCheck(st, m) {
    const color = st.board[m.from].color;
    const b = afterTurnEnd(st, boardAfter(st.board, m));
    const ks = kingSquare(b, color);
    return ks >= 0 && attacked(ks, other(color), b);
  }

  // Moves for an owed extra move. doomed = a bloodlust piece whose only captures lose.
  function extraInfo(st) {
    const { sq, kind } = st.extra;
    if (kind === 'berserk') {
      return { moves: pseudoMoves(st, sq, false).filter((m) => !leavesKingInCheck(st, m)), doomed: false };
    }
    const all = pseudoMoves(st, sq, true); // a bloodlust piece only captures
    const safe = all.filter((m) => !m.ownKing && !leavesKingInCheck(st, m));
    return { moves: safe, doomed: safe.length === 0 && all.length > 0 };
  }

  // A move that leads straight to a loss is illegal: a berserk or bloodlust capture whose
  // forced extra capture could only take or expose its own king.
  function losesAtOnce(st, m) {
    const p = st.board[m.from];
    if (p.state !== 'berserk' && p.state !== 'bloodlust') return false;
    if (victimSquare(st, m) < 0 || m.ownKing) return false;
    const r = applyMove(st, m, {});
    return !!r.result && r.result.reason === 'bloodlust-forced';
  }

  function legalMoves(st) {
    if (st.result) return [];
    if (st._legal) return st._legal;
    let res;
    if (st.extra) res = extraInfo(st).moves;
    else {
      res = [];
      for (let s = 0; s < 64; s++) {
        const p = st.board[s];
        if (!p || p.color !== st.turn) continue;
        for (const m of pseudoMoves(st, s, false)) if (!leavesKingInCheck(st, m) && !losesAtOnce(st, m)) res.push(m);
      }
      if (!res.length) {
        // Last resort: a bloodlust piece may take its own king (and so lose).
        for (let s = 0; s < 64; s++) {
          const p = st.board[s];
          if (p && p.color === st.turn && p.state === 'bloodlust') {
            for (const m of pseudoMoves(st, s, true)) if (m.ownKing) res.push(m);
          }
        }
      }
    }
    Object.defineProperty(st, '_legal', { value: res, enumerable: false, configurable: true });
    return res;
  }

  function findMove(st, from, to, promo) {
    return legalMoves(st).find((m) => m.from === from && m.to === to && (!m.promo || m.promo === (promo || 'Q'))) || null;
  }

  function victimSquare(st, m) {
    if (m.ep) return m.to + (st.board[m.from].color === W ? -8 : 8);
    return st.board[m.to] ? m.to : -1;
  }

  const isMercyVictim = (v) => v.state === 'devastated' && !v.absolved;
  // Captures with no qualm: no roll, no relapse, free capture kept (RULES.md §1, mercy and §4).
  const isQualmFreeVictim = (v) => isMercyVictim(v) || v.state === 'berserk' || v.state === 'bloodlust';

  // Will this move need a die roll? (first ordinary capture by a fresh piece)
  function needsRoll(st, m) {
    const vs = victimSquare(st, m);
    if (vs < 0) return false;
    const p = st.board[m.from], v = st.board[vs];
    return p.type !== 'K' && p.state === null && !p.free && v.type !== 'B' && !isQualmFreeVictim(v);
  }

  // ---------- applying moves ----------

  function rollDie(rng) { return 1 + Math.floor((rng || Math.random)() * 6); }

  // Mental-state effect of a capture. Returns true if the capturer earns an extra move.
  function resolveCapture(st, p, sq, victim, opts) {
    const ev = st.events;
    if (p.type === 'K') return false; // kings are always unaffected
    const mercy = isMercyVictim(victim);
    if (p.state === 'berserk' || p.state === 'bloodlust') {
      if (p.state === 'berserk') {
        p.berserkCaptures++;
        if (p.berserkCaptures >= 3) {
          p.state = 'bloodlust';
          ev.push({ type: 'bloodlust', sq, text: `${pieceLabel(p, sq)} has made 3 captures since going berserk: it is now bloodlust.` });
        }
      }
      return true;
    }
    if (victim.type === 'B') {
      p.free = false;
      p.pre = null;
      p.state = 'devastated';
      p.absolved = false;
      p.pendingTurn = -1;
      p.devTurn = st.turnNo;
      ev.push({ type: 'devastated', sq, text: `${pieceLabel(p, sq)} captured a bishop, which is sacrilege: it becomes a pacifist, and is immediately devastated.` });
      return false;
    }
    if (mercy) {
      ev.push({ type: 'mercy', sq, text: `Blameless capture: ${pieceLabel(p, sq)} is not affected.` });
      return false;
    }
    if (victim.state === 'berserk' || victim.state === 'bloodlust') {
      ev.push({ type: 'noqualm', sq, text: `${pieceLabel(p, sq)} took a ${STATE_NAMES[victim.state]} piece. Blameless capture: it is not affected.` });
      return false;
    }
    if (p.state === null && p.free) {
      p.free = false;
      ev.push({ type: 'free', sq, text: `${pieceLabel(p, sq)} used its free capture: no roll. Its next capture rolls the die.` });
      return false;
    }
    if (p.state === null) {
      const roll = opts.roll || rollDie(opts.rng);
      p.state = ROLL_TABLE[roll];
      if (p.state === 'devastated') p.devTurn = st.turnNo;
      ev.push({ type: 'roll', sq, roll, state: p.state, text: `${pieceLabel(p, sq)} rolled ${roll}: its temperament is ${TEMPERAMENT_NAMES[p.state]}, so it is ${STATE_NAMES[p.state]}.` });
      return false;
    }
    if (p.state === 'guilt' || p.state === 'devastated') { // must have been absolved to capture
      p.absolved = false;
      p.pendingTurn = -1;
      if (p.state === 'devastated') p.devTurn = st.turnNo;
      ev.push({ type: 'relapse', sq, text: `${pieceLabel(p, sq)} captured again: it is ${STATE_NAMES[p.state]} once more.` });
    }
    return false;
  }

  function finish(st, winner, reason, text) {
    st.result = { winner, reason, text };
    st.extra = null;
    st.events.push({ type: 'end', text });
  }

  // Apply a legal move. opts: {roll, rng}. Returns a new state.
  function applyMove(st0, m, opts) {
    opts = opts || {};
    const st = clone(st0);
    const b = st.board, p = b[m.from], c = p.color;
    const wasExtra = !!st.extra;
    st.moves.push({ from: m.from, to: m.to });

    const vs = victimSquare(st0, m);
    const victim = vs >= 0 ? b[vs] : null;
    if (vs >= 0) b[vs] = null;
    b[m.to] = p;
    b[m.from] = null;
    p.moved = true;
    if (m.castle === 'K') { b[m.from + 1] = b[m.from + 3]; b[m.from + 3] = null; }
    if (m.castle === 'Q') { b[m.from - 1] = b[m.from - 4]; b[m.from - 4] = null; }

    // castling rights
    const corners = { 0: 'wQ', 7: 'wK', 56: 'bQ', 63: 'bK' };
    if (p.type === 'K') { st.castling[c + 'K'] = false; st.castling[c + 'Q'] = false; }
    if (corners[m.from]) st.castling[corners[m.from]] = false;
    if (corners[m.to]) st.castling[corners[m.to]] = false;

    st.ep = m.double ? (m.from + m.to) / 2 : -1;
    if (victim || p.type === 'P') st.irreversible = true;

    if (victim && victim.type === 'K') {
      finish(st, other(c), 'own-king', `${pieceLabel(p, m.to)} took its own king: self-checkmate. ${COLOR_NAMES[other(c)]} wins.`);
      return st;
    }

    let extraDue = false;
    if (victim) {
      if (victim.color === c) st.events.push({ type: 'friendly', sq: m.to, text: `${pieceLabel(p, m.to)} took its own ${PIECE_NAMES[victim.type]}.` });
      extraDue = resolveCapture(st, p, m.to, victim, opts);
    }
    if (m.promo) {
      p.type = m.promo;
      if (m.promo === 'B') {
        Object.assign(p, { state: 'unaffected', absolved: false, pendingTurn: -1, devTurn: -1, berserkCaptures: 0, free: false, pre: null });
        extraDue = false;
      }
      st.events.push({ type: 'promo', sq: m.to, text: `Pawn promoted to ${PIECE_NAMES[m.promo]}${m.promo === 'B' ? ' (it loses its temperament and mental state)' : ''}.` });
    }

    if (wasExtra) {
      st.extra = null;
      endTurn(st);
      return st;
    }
    if (extraDue) {
      const ks = kingSquare(b, other(c));
      if (ks >= 0 && pieceAttacks(b, m.to, ks)) {
        finish(st, c, 'berserk-check', `${pieceLabel(p, m.to)} captured and now checks the king, which it would take on its extra move. ${COLOR_NAMES[c]} wins.`);
        return st;
      }
      st.extra = { sq: m.to, kind: p.state === 'bloodlust' ? 'bloodlust' : 'berserk' };
      const info = extraInfo(st);
      if (info.doomed) {
        finish(st, other(c), 'bloodlust-forced', `${pieceLabel(p, m.to)} must capture again, and every capture open to it takes or exposes its own king: self-checkmate. ${COLOR_NAMES[other(c)]} wins.`);
        return st;
      }
      if (info.moves.length) {
        st.events.push({ type: 'extra', sq: m.to, text: `${pieceLabel(p, m.to)} must make an extra move${st.extra.kind === 'bloodlust' ? ', and it must be a capture' : ''}.` });
        return st; // same player moves again
      }
      st.events.push({ type: 'noextra', sq: m.to, text: `${pieceLabel(p, m.to)} owes an extra move but has none, so it stays.` });
      st.extra = null;
    }
    endTurn(st);
    return st;
  }

  function adjacentAbsolver(b, s, color) {
    const f = s & 7, r = s >> 3;
    for (const [df, dr] of KING) {
      const t = at(f + df, r + dr);
      if (t >= 0 && b[t] && b[t].color === color && (b[t].type === 'B' || b[t].type === 'K')) return true;
    }
    return false;
  }

  function adjacentEnemyBishop(b, s, color) {
    const f = s & 7, r = s >> 3;
    for (const [df, dr] of KING) {
      const t = at(f + df, r + dr);
      if (t >= 0 && b[t] && b[t].color !== color && b[t].type === 'B') return true;
    }
    return false;
  }
  // Preaching (RULES.md §2a): an enemy bishop next to a piece with no friendly bishop or king next to it.
  const preachable = (p) => p.type !== 'K' && p.type !== 'B' && p.state !== 'berserk' && p.state !== 'bloodlust';
  // variant: 'none' turns preaching off; anything else (default) has it.
  function isPreached(b, s, variant) {
    if (variant === 'none') return false;
    const p = b[s];
    return !!p && preachable(p) && adjacentEnemyBishop(b, s, p.color) && !adjacentAbsolver(b, s, p.color);
  }

  // One rung down the ladder: plays normally -> guilt-ridden -> devastated 1, 2, 3 rings -> deserts.
  // Returns 'desert', 'convert' (super-preaching) or false.
  function preachStep(st, p, s) {
    const t = st.turnNo, ev = st.events;
    if (p.state === 'devastated' && !p.absolved && st.variant === 'super') {
      ev.push({ type: 'converted', sq: s, text: `${pieceLabel(p, s)} is converted by the opposing bishop and joins ${COLOR_NAMES[other(p.color)]}.` });
      return 'convert';
    }
    if (p.state === 'devastated' && !p.absolved) {
      p.devTurn -= 2; // one ring on top of the ordinary countdown
      if (t - p.devTurn >= 2 * DESERT_TURNS) {
        ev.push({ type: 'deserted', sq: s, text: `${pieceLabel(p, s)} was proselytized past its third ring and deserts.` });
        return 'desert';
      }
      ev.push({ type: 'preached', sq: s, text: `${pieceLabel(p, s)} is proselytized by an opposing bishop: its devastation deepens.` });
      return false;
    }
    if (p.state === 'guilt' && !p.absolved) {
      if (!p.pre) p.pre = { state: 'guilt', absolved: false }; // a rolled guilt-ridden state, kept for restoring or converting
      p.state = 'devastated';
      p.devTurn = t;
      ev.push({ type: 'preached', sq: s, text: `${pieceLabel(p, s)} is proselytized by an opposing bishop: it is now devastated.` });
      return false;
    }
    // Plays normally (fresh, unaffected, or absolved): becomes guilt-ridden.
    if (!p.pre) p.pre = { state: p.state, absolved: p.absolved };
    p.state = 'guilt';
    p.absolved = false;
    p.devTurn = -1;
    ev.push({ type: 'preached', sq: s, text: `${pieceLabel(p, s)} is proselytized by an opposing bishop: it is now remorseful.` });
    return false;
  }

  // Checkmate is impossible, even with the defender's help, when besides kings and bishops (which never
  // give check) the board holds nothing, or a single knight and no bishops: as in ordinary chess, a king
  // and knight cannot mate a bare king. With a bishop on the board a lone knight can mate (the defender's
  // own bishop may block its king's flight square), and two knights can, so play goes on.
  function insufficientMaterial(b) {
    let bishops = 0;
    const rest = [];
    for (const p of b) {
      if (!p || p.type === 'K') continue;
      if (p.type === 'B') bishops++;
      else rest.push(p);
    }
    return rest.length === 0 || (rest.length === 1 && rest[0].type === 'N' && bishops === 0);
  }

  function endTurn(st) {
    const b = st.board, t = st.turnNo, c = st.turn, ev = st.events;
    // 0. preaching: the mover's pieces still preached to after its move go one rung down
    const preached = [], converted = [];
    for (let s = 0; s < 64; s++) if (b[s] && b[s].color === c && !isPending(b[s]) && isPreached(b, s, st.variant)) preached.push(s);
    for (const s of preached) {
      const r = preachStep(st, b[s], s);
      if (r === 'desert') b[s] = null;
      else if (r === 'convert') { converted.push({ s, label: pieceLabel(b[s], s) }); b[s] = convertedPiece(b[s]); }
      if (r) st.irreversible = true; // a conversion or desertion resets the fifty-move count
    }
    // 1. absolutions that started before this turn complete at the end of the owner's turn
    for (let s = 0; s < 64; s++) {
      const p = b[s];
      if (p && p.color === c && isPending(p) && p.pendingTurn < t) {
        p.pendingTurn = -1;
        p.devTurn = -1;
        if (p.pre) {
          // Restored to its state before preaching; a guilt-ridden or devastated state is absolved too.
          p.state = p.pre.state;
          p.absolved = p.state === 'guilt' || p.state === 'devastated';
          p.pre = null;
          ev.push({ type: 'restored', sq: s, text: `${pieceLabel(p, s)} is restored to ${p.state ? STATE_NAMES[p.state] : 'capture-ready'}${p.absolved ? ', absolved' : ''}.` });
        } else {
          p.absolved = true;
          ev.push({ type: 'absolved', sq: s, text: `${pieceLabel(p, s)} is absolved.` });
        }
      }
    }
    // 2. absolution starts for impaired pieces next to a friendly bishop or king
    for (let s = 0; s < 64; s++) {
      const p = b[s];
      if (p && (isImpaired(p) || p.pre) && !isPending(p) && adjacentAbsolver(b, s, p.color)) {
        p.pendingTurn = t;
        ev.push({ type: 'pending', sq: s, text: `${pieceLabel(p, s)} is next to a friendly bishop or the friendly king: ${p.pre ? 'restoration' : 'absolution'} takes effect after its side's next move.` });
      }
    }
    // 3. desertion of devastated pieces whose time ran out
    for (let s = 0; s < 64; s++) {
      const p = b[s];
      if (p && p.state === 'devastated' && !p.absolved && !isPending(p) && t - p.devTurn >= 2 * DESERT_TURNS + 1) {
        b[s] = null;
        st.irreversible = true;
        ev.push({ type: 'deserted', sq: s, text: `${pieceLabel(p, s)} was not absolved in time and deserts.` });
      }
    }
    // 3b. once every state and allegiance is updated, the mover's own king must not be in check.
    // A move that certainly does this is illegal (leavesKingInCheck); this catches the case a die
    // roll decides, e.g. a fresh piece capturing next to an enemy bishop, rolling devastated and
    // converting at once. The mover loses.
    const myKing = kingSquare(b, c);
    if (myKing >= 0 && attacked(myKing, other(c), b)) {
      const by = converted.find((x) => pieceAttacks(b, x.s, myKing));
      const why = by ? `${by.label} converted to ${COLOR_NAMES[other(c)]} and now checks ${COLOR_NAMES[c]}'s king`
        : `After the conversions, ${COLOR_NAMES[c]}'s king is in check`;
      finish(st, other(c), 'converted-check', `${why}: self-checkmate. ${COLOR_NAMES[other(c)]} wins.`);
      return;
    }
    // 4. hand over the turn
    st.halfmove = st.irreversible ? 0 : st.halfmove + 1;
    st.irreversible = false;
    st.turn = other(c);
    st.turnNo = t + 1;
    st.extra = null;

    // 5. game end
    const moves = legalMoves(st);
    if (!moves.length) {
      const ks = kingSquare(b, st.turn);
      if (inCheck(st, st.turn)) finish(st, c, 'checkmate', `Checkmate. ${COLOR_NAMES[c]} wins.`);
      else if (ks >= 0 && attacked(ks, c, afterTurnEnd(st, b))) {
        finish(st, c, 'checkmate', `Checkmate: every move leaves ${COLOR_NAMES[st.turn]}'s king exposed once a devastated piece deserts or converts. ${COLOR_NAMES[c]} wins.`);
      } else finish(st, null, 'stalemate', `${COLOR_NAMES[st.turn]} has no legal move: stalemate, a draw.`);
      return;
    }
    if (moves.every((m) => m.ownKing)) {
      finish(st, c, 'forced-own-king', `${COLOR_NAMES[st.turn]}'s only legal move is a bloodlust piece taking its own king: self-checkmate. ${COLOR_NAMES[c]} wins.`);
      return;
    }
    if (insufficientMaterial(b)) {
      finish(st, null, 'material', 'Insufficient material: nobody can be checkmated. Draw.');
      return;
    }
    if (st.halfmove >= 100) {
      finish(st, null, 'fifty', 'Fifty turns each without a capture, pawn move, conversion or desertion: draw.');
      return;
    }
    if (st.track) {
      const key = positionKey(st);
      let n = 1;
      for (let h = st.hist; h; h = h.prev) if (h.key === key) n++;
      st.hist = { key, prev: st.hist };
      if (n >= 3) finish(st, null, 'repetition', 'The same position has occurred three times: draw.');
    }
  }

  // ---------- helpers for the UI ----------

  // For a devastated piece: how many more of its owner's moves remain to bring a bishop or king next to it.
  function devastatedMovesLeft(st, s) {
    const p = st.board[s];
    if (!p || p.state !== 'devastated' || p.absolved || isPending(p)) return null;
    let n = 0;
    for (let k = 1; k <= DESERT_TURNS; k++) {
      const turn = p.devTurn + 2 * k;
      if (turn >= st.turnNo) n++;
    }
    return n;
  }

  function describePiece(st, s) {
    const p = st.board[s];
    if (!p) return '';
    const name = pieceLabel(p, s);
    if (p.type === 'K') return `${name}. Temperament: stoic. Kings are always stoic and capture-ready. A king absolves and restores adjacent friendly pieces as a bishop does, but it does not proselytize.`;
    if (p.type === 'B') return `${name}. An absolute pacifist: it never captures. It absolves adjacent remorseful or devastated friendly pieces${st.variant === 'none' ? '' : ', and proselytizes adjacent opposing pieces that have no bishop or king of their own side beside them'}. Capturing it is sacrilege: the capturer becomes a pacifist, and is immediately devastated (kings and berserk and bloodlust pieces are exempt).`;
    let txt;
    switch (p.state) {
      case null: txt = p.free ? 'Capture-ready; has not captured yet. Knights are trained warriors: its first capture is free, rolling no die and leaving it capture-ready (a blameless capture does not use this up; a sacrilege does, and still devastates it). The capture after that rolls the die.' : 'Capture-ready; has not captured yet. Its next capture rolls the die.'; break;
      case 'unaffected': txt = 'Capture-ready: plays as in ordinary chess.'; break;
      case 'guilt': txt = p.absolved ? 'Remorseful but absolved: capture-ready until its next capture that is not blameless.' : 'Remorseful: may move, but cannot capture, so it gives no check and pins nothing.'; break;
      case 'devastated':
        if (p.absolved) txt = 'Devastated but absolved: capture-ready until its next capture that is not blameless.';
        else {
          const left = devastatedMovesLeft(st, s);
          txt = 'Devastated: cannot move or capture, so it gives no check and pins nothing.' + (isPending(p) ? '' : ` Its side has ${left} move${left === 1 ? '' : 's'} left to bring a friendly bishop or the friendly king next to it, or it deserts.`);
        }
        break;
      case 'berserk': txt = `Berserk: every capture earns a compulsory extra move. ${3 - p.berserkCaptures} more capture${3 - p.berserkCaptures === 1 ? '' : 's'} and it becomes bloodlust. Capturing it is blameless.`; break;
      case 'bloodlust': txt = 'Bloodlust: may move only to make a capture, of friendly or opposing pieces, and its extra move must also be a capture if one is available. Friendly pieces may capture it too, blamelessly, as may opposing ones.'; break;
    }
    if (p.pre) txt += ` Proselytizing pushed it down from ${p.pre.state ? STATE_NAMES[p.pre.state] + (p.pre.absolved ? ' (absolved)' : '') : 'capture-ready'}; a friendly bishop or the friendly king next to it restores that.`;
    if (isPreached(st.board, s, st.variant)) txt += ' Being proselytized: if an opposing bishop is still next to it, with no friendly bishop or king, after its side\'s next move, it falls one step (' + (st.variant === 'super' ? 'remorseful, then devastated, then converted to the other side; a devastated piece still deserts when its own countdown runs out' : 'remorseful, then devastated, then one more ring each turn, then it deserts') + ').';
    if (isPending(p)) txt += ` ${p.pre ? 'Restoration' : 'Absolution'} under way: it takes effect after its side's next move.`;
    const temper = temperamentOf(p);
    return `${name}. ${temper ? `Temperament: ${temper}. ` : ''}${txt}`;
  }

  const LETTER = { P: '', N: 'N', B: 'B', R: 'R', Q: 'Q', K: 'K' };
  function moveText(st, m) {
    const p = st.board[m.from];
    if (m.castle) return m.castle === 'K' ? 'O-O' : 'O-O-O';
    const cap = victimSquare(st, m) >= 0;
    return LETTER[p.type] + sqName(m.from) + (cap ? '×' : '–') + sqName(m.to) + (m.promo ? '=' + m.promo : '') + (m.ep ? ' e.p.' : '');
  }

  const api = {
    W, B, ROLL_TABLE, STATE_NAMES, TEMPERAMENT_NAMES, temperamentOf, PIECE_NAMES, COLOR_NAMES, DESERT_TURNS, isPreached,
    newGame, setup, clone, legalMoves, findMove, applyMove, needsRoll, inCheck, attacked,
    kingSquare, sqName, sqIndex, isImpaired, isPending, canCapture, canMove,
    devastatedMovesLeft, describePiece, moveText, victimSquare, other,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.RemorseEngine = api;
})(typeof window !== 'undefined' ? window : globalThis);
