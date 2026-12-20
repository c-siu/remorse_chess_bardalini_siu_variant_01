/*
 * Reading and writing move lists for Remorse Chess.
 * Plain script: window.RemorseNotation in the browser, CommonJS in Node.
 *
 * Accepted input (mixed freely):
 *  - standard algebraic: e4 Nf3 exd5 O-O e8=Q Nbd7 R1e2
 *  - long algebraic, as the game log writes it: d2–d4 Nb8–d7 b5×c4 a4×b3 e.p. b7×c8=Q
 *  - move numbers (12. or 12...), "You:"/"Computer:"/"White:"/"Black:" labels, check marks
 *  - die rolls: "{3}" right after a capture, or the game log's own "rolled 3" text
 * A capture that needs a roll and has none given rolls at random.
 * A pasted game log can therefore be used as it is: its event text is skipped.
 * A first line "Rules: Proselytizing" (or the old "Super-preaching", or "No preaching", "Preaching") names the variant.
 */
(function (root) {
  'use strict';
  const E = (typeof module !== 'undefined' && module.exports) ? require('./engine.js') : root.RemorseEngine;

  // Long-algebraic move: optional piece letter, from-square, separator, to-square, promotion.
  // A promotion letter needs "=", or must not run on into a word (a log line reads "c8=QPawn…",
  // and an event such as "…c6Black knight…" must not read as promotion to a bishop).
  const LONG = /\b([KQRBN]?)([a-h][1-8])\s*[-–—x×:]\s*([a-h][1-8])(?:\s*=\s*([QRBN])|([QRBN])(?![a-z]))?(?:\s*e\.?p\.?)?|\b(O-O-O|O-O|0-0-0|0-0)\b/g;

  // "Super-preaching" was the old name of proselytizing; games copied before 2026-12-19 use it.
  const RULES = { 'no preaching': 'none', preaching: 'standard', 'super-preaching': 'super', proselytizing: 'super' };
  const RULES_LINE = /^\s*Rules:\s*(no preaching|preaching|super-preaching|proselytizing)\s*$/im;
  const RULES_NAMES = { none: 'No preaching', standard: 'Preaching', super: 'Proselytizing' };
  // The variant named on a "Rules:" line, or null.
  function readRules(text) {
    const m = text.match(RULES_LINE);
    return m ? RULES[m[1].toLowerCase()] : null;
  }

  // Split the text into move tokens, each with the roll given for it (or null).
  function tokenize(text) {
    const out = [];
    text = text.replace(RULES_LINE, '');
    const long = [...text.matchAll(LONG)];
    if (long.some((m) => m[2])) {
      // Long notation (or a pasted log): take each move match; whatever follows it up to the
      // next move is its commentary, where a roll may be stated.
      for (let i = 0; i < long.length; i++) {
        const m = long[i];
        const tail = text.slice(m.index + m[0].length, i + 1 < long.length ? long[i + 1].index : text.length);
        const roll = tail.match(/^\s*\{\s*([1-6])\s*\}/) || tail.match(/rolled\s+([1-6])/);
        out.push({ text: m[0], roll: roll ? +roll[1] : null });
      }
      return out;
    }
    // Standard algebraic: whitespace-separated words.
    for (let w of text.replace(/\{\s*([1-6])\s*\}/g, '{$1} ').split(/\s+/)) {
      w = w.replace(/^(\d+\.+|\.\.\.)/, '');
      if (!w || /^(You|Computer|White|Black):?$/i.test(w) || /^(1-0|0-1|1\/2-1\/2|\*)$/.test(w)) continue;
      const roll = w.match(/^\{([1-6])\}$/);
      if (roll) { if (out.length) out[out.length - 1].roll = +roll[1]; continue; }
      const inline = w.match(/\{([1-6])\}/);
      out.push({ text: w.replace(/\{[1-6]\}/, ''), roll: inline ? +inline[1] : null });
    }
    return out;
  }

  // Find the legal move a token names, or null (or 'ambiguous').
  function resolve(st, token) {
    const moves = E.legalMoves(st);
    const t = token.replace(/[+#!?]/g, '').replace(/\s*e\.?p\.?$/, '').trim();
    const castle = t.match(/^(O-O-O|0-0-0|O-O|0-0)$/);
    if (castle) {
      const side = castle[1].length > 3 ? 'Q' : 'K';
      return moves.find((m) => m.castle === side) || null;
    }
    const m = t.replace(/[-–—x×:\s]/g, '').match(/^([KQRBN])?([a-h])?([1-8])?([a-h][1-8])=?([QRBN])?$/);
    if (!m) return null;
    const [, piece, file, rank, to, promo] = m;
    const type = piece || 'P';
    const toSq = E.sqIndex(to);
    const found = moves.filter((mv) => {
      const p = st.board[mv.from];
      // With a full from-square (g1-f3) the piece letter may be left out.
      if (mv.to !== toSq || mv.castle) return false;
      if (p.type !== type && (piece || !(file && rank))) return false;
      if (file && 'abcdefgh'[mv.from & 7] !== file) return false;
      if (rank && String((mv.from >> 3) + 1) !== rank) return false;
      if (mv.promo && mv.promo !== (promo || 'Q')) return false;
      if (!mv.promo && promo) return false;
      return true;
    });
    if (found.length === 1) return found[0];
    return found.length ? 'ambiguous' : null;
  }

  // Play a move list from the start. Returns {steps: [{before, move, roll}], st} or {error, steps, st}.
  // opts: {variant, rng}; a "Rules:" line in the text overrides opts.variant.
  function playText(text, opts) {
    opts = opts || {};
    let st = E.newGame({ variant: readRules(text) || opts.variant });
    const steps = [];
    for (const tok of tokenize(text)) {
      if (st.result) return { error: `The game is already over (${st.result.text}) before "${tok.text}".`, steps, st };
      const mv = resolve(st, tok.text);
      const who = `move ${Math.floor(st.turnNo / 2) + 1}, ${E.COLOR_NAMES[st.turn]}`;
      if (mv === 'ambiguous') return { error: `"${tok.text}" (${who}) fits more than one move; say which piece, e.g. Nbd7.`, steps, st };
      if (!mv) return { error: `"${tok.text}" (${who}) is not a legal move here.`, steps, st };
      const roll = E.needsRoll(st, mv) ? (tok.roll || 1 + Math.floor((opts.rng || Math.random)() * 6)) : null;
      steps.push({ before: st, move: mv, roll });
      st = E.applyMove(st, mv, roll ? { roll } : {});
    }
    return { steps, st };
  }

  // Write a move list that playText reads back exactly: long notation, rolls in braces.
  // steps: [{before, move, roll}]
  function writeText(steps) {
    if (!steps.length) return '';
    let out = '', lastTurn = -1;
    for (const { before, move, roll } of steps) {
      const newTurn = before.turnNo !== lastTurn;
      if (newTurn && before.turn === E.W) out += (out ? '\n' : '') + (Math.floor(before.turnNo / 2) + 1) + '. ';
      else if (newTurn && !out) out += (Math.floor(before.turnNo / 2) + 1) + '... ';
      else out += newTurn ? ' ' : ', ';
      out += E.moveText(before, move) + (roll ? `{${roll}}` : '');
      lastTurn = before.turnNo;
    }
    return `Rules: ${RULES_NAMES[steps[0].before.variant]}\n` + out;
  }

  const api = { tokenize, resolve, playText, writeText, readRules, RULES_NAMES };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.RemorseNotation = api;
})(typeof window !== 'undefined' ? window : globalThis);
