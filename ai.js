/*
 * Computer opponent for Remorse Chess.
 * Expectimax search: alpha-beta at the players' choices, a probability-weighted average over
 * die rolls, iterative deepening against a time budget, and a short capture-only search at
 * the horizon. Plain script: window.RemorseAI in the browser, CommonJS in Node.
 */
(function (root) {
  'use strict';
  const E = (typeof module !== 'undefined' && module.exports) ? require('./engine.js') : root.RemorseEngine;

  const VALUE = { P: 100, N: 300, B: 260, R: 500, Q: 900, K: 0 };
  const WIN = 1e6;
  // Distinct roll outcomes and their probabilities (2 = 3, 4 = 5).
  const ROLLS = [[1, 1 / 6], [2, 2 / 6], [4, 2 / 6], [6, 1 / 6]];

  class Timeout extends Error {}

  // Worth of a piece given its mental state, as a multiple of its material value.
  function stateFactor(st, p) {
    if (p.type === 'K' || p.type === 'B') return 1;
    const pending = E.isPending(p);
    switch (p.state) {
      case null: return 1;
      case 'unaffected': return 1.05;
      case 'guilt': return p.absolved ? 0.95 : pending ? 0.85 : 0.55;
      case 'devastated': {
        if (p.absolved) return 0.9;
        if (pending) return 0.75;
        const left = E.devastatedMovesLeft(st, st.board.indexOf(p));
        return left >= 2 ? 0.3 : 0.12;
      }
      case 'berserk': return 1.2;
      case 'bloodlust': return 0.85; // dangerous to its own side too
      default: return 1;
    }
  }

  // Static evaluation from White's point of view.
  function evaluate(st) {
    let score = 0;
    for (let s = 0; s < 64; s++) {
      const p = st.board[s];
      if (!p) continue;
      let v = VALUE[p.type] * stateFactor(st, p);
      const f = s & 7, r = s >> 3;
      if (p.type === 'P') v += 6 * (p.color === 'w' ? r - 1 : 6 - r);
      if (p.type === 'N' || p.type === 'Q') v += 8 - 2 * (Math.abs(3.5 - f) + Math.abs(3.5 - r));
      // Impaired pieces want a bishop or king nearby.
      if (E.isImpaired(p) && !E.isPending(p)) v -= 4 * nearestAbsolver(st, s, p.color);
      // Being preached to costs a rung at the end of its side's turn.
      // Super-preaching: a preached devastated piece is about to change sides.
      if (E.isPreached(st.board, s, st.variant)) v *= st.variant === 'super' && p.state === 'devastated' && !p.absolved ? -0.6 : 0.8;
      score += p.color === 'w' ? v : -v;
    }
    if (E.inCheck(st, st.turn)) score += st.turn === 'w' ? -25 : 25;
    return score;
  }

  function nearestAbsolver(st, s, color) {
    let best = 8;
    for (let t = 0; t < 64; t++) {
      const q = st.board[t];
      if (q && q.color === color && (q.type === 'B' || q.type === 'K')) {
        const d = Math.max(Math.abs((t & 7) - (s & 7)), Math.abs((t >> 3) - (s >> 3)));
        if (d < best) best = d;
      }
    }
    return best;
  }

  function terminal(st, ply) {
    const w = st.result.winner;
    if (!w) return 0;
    return (w === 'w' ? 1 : -1) * (WIN - ply);
  }

  function orderMoves(st, moves) {
    const key = (m) => {
      const vs = E.victimSquare(st, m);
      if (vs < 0) return m.promo === 'Q' ? 800 : 0;
      const v = st.board[vs];
      return (v.color === st.board[m.from].color ? -1000 : 1000) + VALUE[v.type] - VALUE[st.board[m.from].type] / 10;
    };
    return moves.map((m) => [key(m), m]).sort((a, b) => b[0] - a[0]).map((x) => x[1]);
  }

  function makeSearch(deadline) {
    let nodes = 0;
    const tick = () => { if ((++nodes & 255) === 0 && Date.now() > deadline) throw new Timeout(); };

    // Value of playing m in st.
    function moveValue(st, m, depth, ply, alpha, beta, quiesce) {
      if (E.needsRoll(st, m)) {
        let sum = 0;
        for (const [roll, prob] of ROLLS) {
          sum += prob * next(E.applyMove(st, m, { roll }), st, depth, ply, -Infinity, Infinity, quiesce);
        }
        return sum;
      }
      return next(E.applyMove(st, m, {}), st, depth, ply, alpha, beta, quiesce);
    }
    function next(child, parent, depth, ply, alpha, beta, quiesce) {
      // An extra move by the same side does not use up depth.
      const d = child.turn === parent.turn && !child.result ? depth : depth - 1;
      return quiesce ? qsearch(child, ply + 1, alpha, beta, d) : search(child, d, ply + 1, alpha, beta);
    }

    function search(st, depth, ply, alpha, beta) {
      tick();
      if (st.result) return terminal(st, ply);
      if (depth <= 0) return qsearch(st, ply, alpha, beta, 2);
      const max = st.turn === 'w';
      let best = max ? -Infinity : Infinity;
      for (const m of orderMoves(st, E.legalMoves(st))) {
        const v = moveValue(st, m, depth, ply, alpha, beta, false);
        if (max) { if (v > best) best = v; if (v > alpha) alpha = v; }
        else { if (v < best) best = v; if (v < beta) beta = v; }
        if (alpha >= beta) break;
      }
      return best;
    }

    // Captures only, with a stand-pat option, to calm the position before evaluating.
    function qsearch(st, ply, alpha, beta, left) {
      tick();
      if (st.result) return terminal(st, ply);
      const stand = evaluate(st);
      if (left <= 0 && !st.extra) return stand;
      const max = st.turn === 'w';
      let best = stand;
      // A forced extra move cannot be skipped: no stand-pat then.
      const moves = E.legalMoves(st).filter((m) => st.extra || E.victimSquare(st, m) >= 0);
      if (st.extra) best = max ? -Infinity : Infinity;
      if (!st.extra) { if (max) alpha = Math.max(alpha, stand); else beta = Math.min(beta, stand); if (alpha >= beta) return stand; }
      for (const m of orderMoves(st, moves)) {
        const v = moveValue(st, m, left, ply, alpha, beta, true);
        if (max) { if (v > best) best = v; if (v > alpha) alpha = v; }
        else { if (v < best) best = v; if (v < beta) beta = v; }
        if (alpha >= beta) break;
      }
      if (best === Infinity || best === -Infinity) return stand;
      return best;
    }

    return { moveValue, nodes: () => nodes };
  }

  // Choose a move for the side to move. opts: {timeMs, maxDepth, rng}
  function chooseMove(st, opts) {
    opts = opts || {};
    const timeMs = opts.timeMs || 1000;
    const maxDepth = opts.maxDepth || 6;
    const rng = opts.rng || Math.random;
    const moves = E.legalMoves(st);
    if (moves.length <= 1) return { move: moves[0] || null, depth: 0, score: 0 };
    const deadline = Date.now() + timeMs;
    const S = makeSearch(deadline);
    const sign = st.turn === 'w' ? 1 : -1;
    // Shuffle first so that equally good moves are picked at random.
    let ordered = moves.slice();
    for (let i = ordered.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [ordered[i], ordered[j]] = [ordered[j], ordered[i]];
    }
    ordered = orderMoves(st, ordered); // stable sort keeps the shuffle among equals
    let bestMove = ordered[0], bestScore = -Infinity, reached = 0;
    for (let depth = 1; depth <= maxDepth; depth++) {
      try {
        let alpha = -Infinity, best = null;
        const rest = [];
        for (const m of ordered) {
          // Scores from the mover's point of view. Moves that fail low only get a bound,
          // so a move replaces the best only if it is strictly better.
          const v = sign * S.moveValue(st, m, depth, 0, sign > 0 ? alpha : -Infinity, sign > 0 ? Infinity : -alpha, false);
          if (v > alpha || best === null) { if (best) rest.unshift(best); best = m; alpha = v; }
          else rest.push(m);
        }
        bestMove = best;
        bestScore = alpha;
        ordered = [best].concat(rest);
        reached = depth;
        if (Math.abs(bestScore) > WIN / 2) break; // forced result found
      } catch (e) {
        if (!(e instanceof Timeout)) throw e;
        break;
      }
    }
    return { move: bestMove, depth: reached, score: bestScore, nodes: S.nodes() };
  }

  const api = { chooseMove, evaluate };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.RemorseAI = api;
})(typeof window !== 'undefined' ? window : globalThis);
