/* Remorse Chess: board interface. Play against the computer, a friend online, or both sides here. */
(function () {
  'use strict';
  const E = window.RemorseEngine;
  const AI = window.RemorseAI;

  const GLYPH = { K: '♚', Q: '♛', R: '♜', B: '♝', N: '♞', P: '♟' };
  const TEXT = '︎'; // ask for text, not emoji, presentation
  const STRENGTH = {
    easy: { timeMs: 150, maxDepth: 2 },
    normal: { timeMs: 900, maxDepth: 6 },
    strong: { timeMs: 2500, maxDepth: 8 },
  };
  const PIPS = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };

  const $ = (id) => document.getElementById(id);
  const boardEl = $('board');

  // mode: 'computer' (the computer plays the other side), 'online' (a friend in another browser)
  // or 'local' (both sides on this computer). human: the side this browser plays (computer and online).
  let mode = 'computer';
  let st, human, flipped, selected, log, thinking, pendingPromo, lastRoll, aiTimer;
  let strength = 'normal'; // the computer's strength, set by New game for the game it starts
  // The tutorial, while one is running (mode 'tutorial'): {allow(m, st), roll(m, st), hint(), played(st)}.
  let tut = null;
  // Every move of the game in order, as {before, move, roll, after}; drives replay and the move list.
  let timeline = [];
  // Replay position: -1 = live game; k = the position after timeline[k - 1] (0 = the start).
  let view = -1;
  let infoSq = -1;   // the square of the piece the Selected piece box describes
  // The app plays super-preaching only (RULES.md §2b).
  const VARIANT = 'super';

  // May this browser move for this colour now?
  const mayMove = (c) => mode === 'local' || (c === human && (mode === 'tutorial' ? !!tut && tut.ready()
    : mode !== 'online' || window.RemorseNet.connected()));
  // The moves the player may make now: all legal moves, or in the tutorial those the lesson asks for.
  const playable = () => (tut ? E.legalMoves(st).filter((m) => tut.allow(m, st)) : E.legalMoves(st));

  // Start a game. opts: {mode, color, steps}: steps (from RemorseNotation.playText) are
  // played first as the opening.
  function newGame(opts) {
    clearTimeout(aiTimer);
    const steps = opts.steps || [];
    mode = opts.mode || mode;
    human = opts.color;
    flipped = human === 'b';
    selected = -1;
    log = [];
    timeline = [];
    view = -1;
    thinking = false;
    pendingPromo = null;
    lastRoll = null;
    renderDie(null);
    $('dice-text').textContent = 'No die rolled yet.';
    $('piece-info').textContent = 'Click a piece to see its state.';
    infoSq = -1;
    if (mode !== 'tutorial') tut = null;
    st = opts.state || (steps.length ? steps[0].before : E.newGame({ variant: VARIANT }));
    for (const step of steps) record(step.before, step.move, step.roll ? { roll: step.roll } : {});
    if (mode === 'local') flipped = st.turn === 'b';
    render();
    maybeComputer();
    if (mode === 'online' && !opts.remote) Online.gameChanged();
  }

  // The position on the board: the live one, or the one being replayed.
  const shown = () => (view < 0 ? st : view === 0 ? (timeline[0] ? timeline[0].before : st) : timeline[view - 1].after);

  // ---------- rendering ----------

  function render() {
    const S = shown();
    // The Selected piece box follows the clicked piece, so that it is never out of date.
    if (infoSq >= 0) $('piece-info').textContent = S.board[infoSq] ? E.describePiece(S, infoSq) : 'Click a piece to see its state.';
    boardEl.innerHTML = '';
    boardEl.classList.toggle('replaying', view >= 0);
    const targets = new Map();
    if (selected >= 0 && view < 0) for (const m of playable()) if (m.from === selected) targets.set(m.to, m);
    const hint = tut && view < 0 ? tut.hint() : new Set();
    const last = new Set();
    for (const m of S.moves) { last.add(m.from); last.add(m.to); }
    // Usually only the side to move can be in check, but a desertion can uncover the other king.
    const checked = new Set(S.result ? [] : ['w', 'b'].filter((c) => E.inCheck(S, c)).map((c) => E.kingSquare(S.board, c)));

    for (let row = 0; row < 8; row++) {
      for (let col = 0; col < 8; col++) {
        const rank = flipped ? row : 7 - row;
        const file = flipped ? 7 - col : col;
        const s = rank * 8 + file;
        const el = document.createElement('div');
        el.className = 'sq ' + ((rank + file) % 2 ? 'light' : 'dark');
        if (last.has(s)) el.classList.add('last');
        if (s === selected) el.classList.add('sel');
        if (hint.has(s) && s !== selected) el.classList.add('hint');
        if (checked.has(s)) el.classList.add('check');
        if (targets.has(s)) {
          el.classList.add('target');
          if (E.victimSquare(st, targets.get(s)) >= 0) el.classList.add('capture');
        }
        el.dataset.sq = s;
        el.setAttribute('role', 'gridcell');
        el.setAttribute('aria-label', E.sqName(s) + (S.board[s] ? ' ' + describeShort(S.board[s]) : ''));
        if (col === 0) el.appendChild(coord('rank', rank + 1));
        if (row === 7) el.appendChild(coord('file', 'abcdefgh'[file]));
        const p = S.board[s];
        if (p) {
          const marker = markerFor(p, S);
          if (marker) el.appendChild(marker);
          const pe = document.createElement('span');
          pe.className = 'piece ' + p.color;
          pe.textContent = GLYPH[p.type] + TEXT;
          el.appendChild(pe);
        }
        boardEl.appendChild(el);
      }
    }
    renderStatus();
    renderCounts(S);
    renderLog();
    renderReplay();
    $('rp-playon').hidden = mode === 'tutorial' || (mode === 'online' && window.RemorseNet.role() !== 'host');
    $('rp-playon').disabled = view < 0;
    $('copy-moves').disabled = !timeline.length;
  }

  function coord(kind, text) {
    const c = document.createElement('span');
    c.className = 'coord ' + kind;
    c.textContent = text;
    return c;
  }
  // Concentric circles around a piece show its mental state:
  //   unaffected: 1 solid circle in the piece's own colour   guilt-ridden: 1 dashed grey
  //   devastated: 1-3 solid grey (1 with 3 moves left to save it, 3 with 1 move left)
  //   berserk: 1-3 dashed red (1 + captures since turning berserk)   bloodlust: 3 solid red
  //   knight with its free capture still unused: 1 dotted circle in its own colour
  // Pending absolution makes the circles rotate (solid ones get a few long gaps so the turning shows). An absolved piece shows a small corner badge
  // instead, saying what its next ordinary capture would bring back: a grey dashed ring
  // (guilt-ridden) or a grey disc (devastated).
  const SVGNS = 'http://www.w3.org/2000/svg';
  function markerSpec(p, state) {
    state = state || st;
    const own = p.color === 'w' ? 'white' : 'black';
    if (p.type === 'N' && !p.state && p.free) return { n: 1, color: own, dotted: true };
    // Kings are always stoic: they wear the stoic circle. Bishops never show a mental state.
    if (p.type === 'K') return { n: 1, color: own, dashed: false };
    if (p.type === 'B' || !p.state) return null;
    switch (p.state) {
      case 'unaffected': return { n: 1, color: own, dashed: false };
      case 'guilt': return { n: 1, color: 'grey', dashed: true };
      case 'devastated': {
        // More circles, closer to desertion: 1 with 3 moves left, 3 with 1 move left.
        let left = 0;
        for (let k = 1; k <= E.DESERT_TURNS; k++) if (p.devTurn + 2 * k >= state.turnNo) left++;
        const n = p.absolved ? 1 : Math.min(3, Math.max(1, E.DESERT_TURNS + 1 - left));
        return { n, color: 'grey', dashed: false };
      }
      case 'berserk': return { n: Math.min(3, p.berserkCaptures + 1), color: 'red', dashed: true };
      case 'bloodlust': return { n: 3, color: 'red', dashed: false };
    }
    return null;
  }
  function markerFor(p, state) {
    const spec = markerSpec(p, state);
    if (!spec) return null;
    const svg = document.createElementNS(SVGNS, 'svg');
    svg.setAttribute('viewBox', '0 0 100 100');
    if (p.absolved) {
      svg.setAttribute('class', 'corner m-' + spec.color);
      const c = document.createElementNS(SVGNS, 'circle');
      c.setAttribute('cx', 50);
      c.setAttribute('cy', 50);
      if (spec.dashed) {
        c.setAttribute('r', 38);
        c.setAttribute('fill', 'rgba(255,255,255,0.55)');
        c.setAttribute('stroke-dasharray', '24 14');
      } else {
        c.setAttribute('r', 44);
        c.setAttribute('class', 'disc');
      }
      svg.appendChild(c);
      return svg;
    }
    svg.setAttribute('class', 'marker m-' + spec.color + (E.isPending(p) ? ' pending' : ''));
    for (let i = 0; i < spec.n; i++) {
      const c = document.createElementNS(SVGNS, 'circle');
      c.setAttribute('cx', 50);
      c.setAttribute('cy', 50);
      c.setAttribute('r', 46 - i * 6.5);
      if (spec.dashed) c.setAttribute('stroke-dasharray', '7 5');
      else if (!spec.dotted && E.isPending(p)) c.setAttribute('stroke-dasharray', '40 9');
      if (spec.dotted) { c.setAttribute('stroke-dasharray', '0.1 9'); c.setAttribute('stroke-linecap', 'round'); c.setAttribute('stroke-width', 6); }
      svg.appendChild(c);
    }
    return svg;
  }
  function describeShort(p) {
    return `${E.COLOR_NAMES[p.color]} ${E.PIECE_NAMES[p.type]}` + (p.state && p.type !== 'K' ? `, ${E.STATE_NAMES[p.state]}` : '') +
      (p.absolved ? ', absolved' : '');
  }

  // Pieces left on each side. Bishops are split by the colour of square they stand on.
  const COUNT_COLS = [
    { key: 'Q', label: GLYPH.Q, title: 'Queens' },
    { key: 'R', label: GLYPH.R, title: 'Rooks' },
    { key: 'BL', label: GLYPH.B, title: 'Light-squared bishops', sq: 'light' },
    { key: 'BD', label: GLYPH.B, title: 'Dark-squared bishops', sq: 'dark' },
    { key: 'N', label: GLYPH.N, title: 'Knights' },
    { key: 'P', label: GLYPH.P, title: 'Pawns' },
  ];
  function renderCounts(S) {
    const n = { w: {}, b: {} };
    for (let s = 0; s < 64; s++) {
      const p = S.board[s];
      if (!p || p.type === 'K') continue;
      const key = p.type === 'B' ? ((s >> 3) + (s & 7)) % 2 ? 'BL' : 'BD' : p.type;
      n[p.color][key] = (n[p.color][key] || 0) + 1;
    }
    const t = $('counts');
    t.innerHTML = '';
    const head = t.insertRow();
    head.insertCell().textContent = '';
    for (const c of COUNT_COLS) {
      const th = document.createElement('th');
      th.title = c.title;
      th.innerHTML = `<span class="cglyph${c.sq ? ' on-' + c.sq : ''}">${c.label}${TEXT}</span>`;
      head.appendChild(th);
    }
    const tot = document.createElement('th');
    tot.textContent = 'Total';
    head.appendChild(tot);
    for (const color of ['w', 'b']) {
      const row = t.insertRow();
      const name = document.createElement('th');
      name.textContent = E.COLOR_NAMES[color];
      name.className = 'side';
      row.appendChild(name);
      let total = 0;
      for (const c of COUNT_COLS) {
        const v = n[color][c.key] || 0;
        total += v;
        const td = row.insertCell();
        td.textContent = v;
        if (!v) td.className = 'zero';
      }
      row.insertCell().textContent = total;
    }
  }

  function renderStatus() {
    const card = document.querySelector('.status');
    card.classList.toggle('over', !!st.result);
    let main, sub = '';
    if (st.result) {
      main = st.result.winner ? `${E.COLOR_NAMES[st.result.winner]} wins.` : 'Draw.';
      sub = st.result.text;
    } else {
      const side = E.COLOR_NAMES[st.turn];
      main = thinking ? `${side} is thinking…` : `${side} to move`;
      if (st.extra) {
        const p = st.board[st.extra.sq];
        sub = `${side}'s ${E.STATE_NAMES[p.state]} ${E.PIECE_NAMES[p.type]} on ${E.sqName(st.extra.sq)} must move again` +
          (st.extra.kind === 'bloodlust' ? ', by capturing.' : '.');
      } else if (E.inCheck(st, st.turn)) sub = 'Check.';
      if (mode === 'online' && !window.RemorseNet.connected()) sub = (sub ? sub + ' ' : '') + 'Not connected to your friend yet.';
    }
    $('status').textContent = main;
    $('substatus').textContent = sub;
  }

  function renderLog() {
    const ol = $('log');
    ol.innerHTML = '';
    const viewTurn = view > 0 ? timeline[view - 1].before.turnNo : -1;
    for (const entry of log) {
      const li = document.createElement('li');
      if (timeline.length) {
        li.classList.add('jump');
        li.title = 'Show this position';
        li.onclick = () => { let k = 0; timeline.forEach((t, i) => { if (t.before.turnNo === entry.turnNo) k = i + 1; }); showReplay(k); };
      }
      if (entry.turnNo === viewTurn) li.classList.add('current');
      const mv = document.createElement('span');
      mv.className = 'mv';
      mv.textContent = `${entry.no}${entry.who === 'w' ? '.' : '...'} ${entry.moves.join(', ')}`;
      li.appendChild(mv);
      for (const t of entry.events) {
        const ev = document.createElement('span');
        ev.className = 'ev';
        ev.textContent = t;
        li.appendChild(ev);
      }
      ol.appendChild(li);
    }
    const cur = ol.querySelector('.current');
    if (cur) {
      // Scroll only the log box to show the current turn, never the page (that would pull the
      // board out of view while stepping through a replay).
      const r = cur.getBoundingClientRect(), o = ol.getBoundingClientRect();
      if (r.top < o.top) ol.scrollTop -= o.top - r.top;
      else if (r.bottom > o.bottom) ol.scrollTop += r.bottom - o.bottom;
    }
    else if (view < 0) ol.scrollTop = ol.scrollHeight;
  }

  // ---------- replay ----------

  // The move number of a turn, as the log, the replay bar and Copy moves all write it.
  const moveNo = (s) => Math.floor(s.turnNo / 2) + 1;

  function renderReplay() {
    const k = view < 0 ? timeline.length : view, n = timeline.length;
    $('rp-first').disabled = $('rp-prev').disabled = k === 0;
    $('rp-next').disabled = $('rp-last').disabled = k === n;
    const last = n ? moveNo(timeline[n - 1].before) : 0;
    let txt = 'Starting position.';
    if (k === 0) $('rp-pos').textContent = n ? `Start (${last} move${last === 1 ? '' : 's'})` : 'Start';
    else {
      const t = timeline[k - 1], b = t.before;
      $('rp-pos').textContent = `Move ${moveNo(b)} of ${last}, ${E.COLOR_NAMES[b.turn]}${b.extra ? ' (extra move)' : ''}`;
      txt = `${moveNo(b)}${b.turn === 'w' ? '.' : '...'} ${E.moveText(b, t.move)}${t.roll ? `{${t.roll}}` : ''}`;
      const ev = t.after.events.map((e) => e.text).join(' ');
      if (ev) txt += ' — ' + ev;
    }
    $('rp-move').textContent = txt;
  }
  function showReplay(k) {
    k = Math.max(0, Math.min(timeline.length, k));
    view = k === timeline.length ? -1 : k;
    selected = -1;
    const t = k > 0 ? timeline[k - 1] : null;
    if (t && t.roll) { renderDie(t.roll); $('dice-text').textContent = rollText(t.after.events.find((e) => e.type === 'roll')); }
    render();
  }
  const replayPos = () => (view < 0 ? timeline.length : view);
  // Carry on from the replayed position (the later moves are dropped), same opponent, same side.
  function playOn() {
    if (view < 0) return;
    rewind(replayPos(), mode === 'online');
  }
  // Rebuild the game from its first k moves, keeping the board orientation.
  // tell: online host, so the guest gets the shortened game.
  function rewind(k, tell) {
    const keep = flipped;
    if (pendingPromo) { $('promo').hidden = true; pendingPromo = null; }
    newGame({ mode, color: human, steps: timeline.slice(0, k), remote: !tell });
    if (mode !== 'local') flipped = keep; // both sides here: the side to move sits at the bottom
    render();
  }

  // The die box's text for a roll: who rolled, the temperament, and what it means for the piece.
  const ROLL_MEANING = {
    1: 'pacifist. Every capture renders it devastated and immobile.',
    2: 'conscientious. Every capture renders it remorseful and unable to capture.',
    3: 'conscientious. Every capture renders it remorseful and unable to capture.',
    4: 'stoic. Making a capture has no effect on the piece.',
    5: 'stoic. Making a capture has no effect on the piece.',
    6: 'aggressive. It has gone berserk, and every capture earns it an extra move.',
  };
  const rollText = (e) => `${e.text.replace(/ rolled .*$/, '')} rolled ${e.roll}: ${ROLL_MEANING[e.roll]}`;

  function renderDie(roll, animate) {
    const die = $('die');
    die.innerHTML = '';
    if (!roll) return;
    for (let i = 0; i < 9; i++) {
      const cell = document.createElement('span');
      if (PIPS[roll].includes(i)) cell.className = 'pip';
      die.appendChild(cell);
    }
    if (animate) {
      die.classList.remove('rolling');
      void die.offsetWidth;
      die.classList.add('rolling');
    }
  }

  // ---------- playing moves ----------

  // Apply a move to the live game and log it, without rendering or the computer's reply.
  function record(before, m, opts) {
    const text = E.moveText(before, m);
    st = E.applyMove(before, m, opts || {});
    // One log entry per turn; an extra move joins the turn it belongs to.
    const cont = before.extra && log.length && log[log.length - 1].turnNo === before.turnNo;
    if (!cont) log.push({ turnNo: before.turnNo, no: moveNo(before), who: before.turn, moves: [], events: [] });
    const entry = log[log.length - 1];
    let roll = null;
    for (const e of st.events) {
      entry.events.push(e.text);
      if (e.type === 'roll') {
        roll = e.roll;
        lastRoll = e;
        renderDie(e.roll, true);
        $('dice-text').textContent = rollText(e);
      }
    }
    entry.moves.push(text + (roll ? `{${roll}}` : ''));
    timeline.push({ before, move: m, roll, after: st });
  }

  // remote: the move came from the other browser (online), so it is not sent back.
  function play(m, opts, remote) {
    if (tut && !(opts && opts.roll) && E.needsRoll(st, m)) opts = Object.assign({}, opts, { roll: tut.roll(m, st) });
    if (m.from === infoSq) infoSq = m.to;
    record(st, m, opts);
    // Both sides on this computer: turn the board at each new turn (an extra move is the same turn).
    if (mode === 'local') flipped = st.turn === 'b';
    if (mode === 'online' && !remote) Online.sendMove(timeline.length - 1);
    selected = st.extra && mayMove(st.turn) ? st.extra.sq : -1;
    if (selected >= 0) infoSq = selected;
    render();
    maybeComputer();
    if (tut) tut.played(st, m, opts);
  }

  function maybeComputer() {
    if (mode !== 'computer' || st.result || st.turn === human) return;
    thinking = true;
    render();
    aiTimer = setTimeout(() => {
      const r = AI.chooseMove(st, STRENGTH[strength]);
      thinking = false;
      if (r.move) play(r.move);
      else render();
    }, 60);
  }

  function onClick(ev) {
    const el = ev.target.closest('.sq');
    if (!el || pendingPromo) return;
    const s = +el.dataset.sq;
    const S = shown();
    const p = S.board[s];
    if (p) infoSq = s;
    // The tutorial may ask the player to attempt a move that is not allowed; it handles that click.
    if (tut && view < 0 && tut.click(s)) { selected = -1; render(); return; }
    if (view >= 0 || st.result || thinking || !mayMove(st.turn)) { selected = -1; render(); return; }

    const moves = playable();
    if (selected >= 0) {
      const options = moves.filter((m) => m.from === selected && m.to === s);
      if (options.length) {
        if (options.length > 1) askPromotion(options);
        else play(options[0]);
        return;
      }
    }
    if (st.extra) { selected = st.extra.sq; render(); return; } // the owed move must be made by that piece
    selected = p && p.color === st.turn && moves.some((m) => m.from === s) ? s : -1;
    render();
  }

  function askPromotion(options) {
    pendingPromo = options;
    const box = $('promo');
    const buttons = box.querySelector('.promo-buttons');
    buttons.innerHTML = '';
    for (const m of options) {
      const b = document.createElement('button');
      b.textContent = GLYPH[m.promo] + TEXT;
      b.title = E.PIECE_NAMES[m.promo] + (m.promo === 'B' ? ' (loses its temperament and mental state)' : '');
      b.onclick = () => { box.hidden = true; pendingPromo = null; play(m); };
      buttons.appendChild(b);
    }
    box.hidden = false;
  }

  // The marker drawing is shared with marker-table.html, which has no board.
  window.RemorseMarkers = { markerFor };
  if (!boardEl) return;

  boardEl.addEventListener('click', onClick);
  // New game: the settings in this form apply only to the game it starts.
  // Only the settings that matter for the chosen opponent are shown.
  const showNewGameFields = () => {
    $('side-label').hidden = $('opponent').value === 'local';
    $('strength-label').hidden = $('opponent').value !== 'computer';
  };
  $('opponent').onchange = showNewGameFields;
  showNewGameFields();
  $('start').onclick = () => {
    const opponent = $('opponent').value, color = $('side').value, text = $('opening').value.trim();
    const err = $('opening-error');
    const fail = (msg) => { err.textContent = msg; err.hidden = false; };
    err.hidden = true;
    let steps = [];
    if (text) {
      const NT = window.RemorseNotation;
      const rules = NT.readRules(text);
      if (rules && rules !== VARIANT) return fail(`Opening not used: it was played with "${NT.RULES_NAMES[rules]}", and this app plays proselytizing only.`);
      const r = NT.playText(text, { variant: VARIANT });
      if (r.error) return fail(`Opening not used: ${r.error}`);
      steps = r.steps;
    }
    if (opponent === 'online' && !window.RemorseNet.available()) return fail('Online play needs an internet connection (the connection library did not load). Reload the page and try again.');
    strength = $('strength').value;
    if (opponent === 'online') Online.startHosting();
    else if (mode === 'online') Online.leave();
    newGame({ mode: opponent, color, steps });
  };
  $('copy-moves').onclick = () => {
    const text = window.RemorseNotation.writeText(timeline);
    const done = () => { $('copy-moves').textContent = 'Copied'; setTimeout(() => { $('copy-moves').textContent = 'Copy moves'; }, 1500); };
    if (navigator.clipboard) navigator.clipboard.writeText(text).then(done, () => window.prompt('Copy the moves:', text));
    else window.prompt('Copy the moves:', text);
  };
  $('rp-first').onclick = () => showReplay(0);
  $('rp-prev').onclick = () => showReplay(replayPos() - 1);
  $('rp-next').onclick = () => showReplay(replayPos() + 1);
  $('rp-last').onclick = () => showReplay(timeline.length);
  $('rp-playon').onclick = playOn;
  document.addEventListener('keydown', (e) => {
    if (!timeline.length || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
    if (e.key === 'ArrowLeft') { showReplay(replayPos() - 1); e.preventDefault(); }
    if (e.key === 'ArrowRight') { showReplay(replayPos() + 1); e.preventDefault(); }
    if (e.key === 'Home') { showReplay(0); e.preventDefault(); }
    if (e.key === 'End') { showReplay(timeline.length); e.preventDefault(); }
  });
  $('flip').onclick = () => { flipped = !flipped; render(); };

  // Hook for scripted testing.
  window.RemorseUI = {
    state: () => st,
    setState(s) { clearTimeout(aiTimer); st = s; selected = -1; view = -1; render(); maybeComputer(); },
    timeline: () => timeline,
    showReplay,
    click(name) { onClick({ target: boardEl.querySelector(`[data-sq="${E.sqIndex(name)}"]`) }); },
    // The tutorial (tutorial.js) drives the board through these.
    tutorial: {
      // Set up a lesson position; hooks: {allow, roll, hint, ready, played}.
      start(state, hooks) {
        if (mode === 'online') Online.leave();
        tut = hooks;
        newGame({ mode: 'tutorial', color: 'w', state });
      },
      // Play a scripted move (from/to as square names); false if it is not legal.
      play(from, to, roll) {
        const m = E.legalMoves(st).find((x) => E.sqName(x.from) === from && E.sqName(x.to) === to);
        if (!m) return false;
        play(m, roll ? { roll } : {});
        return true;
      },
      refresh() { render(); },
      stop() { tut = null; newGame({ mode: 'computer', color: 'w' }); },
    },
  };

  // ---------- online play ----------
  // Messages between the two browsers:
  //   {t: 'sync', game, guest, moves}  host -> guest: the whole game (on connecting and on a new game)
  //   {t: 'move', game, n, from, to, promo, roll}  either way: move number n (0-based) was just played
  //   {t: 'resync'}  guest -> host: please send the whole game again
  // game is an id for the current game, so a move from a game that has been replaced is ignored.
  // The host's browser keeps the game in localStorage, so a reload carries on with it.
  const Online = (() => {
    const NET = window.RemorseNet;
    const STORE = 'remorse-online-host';
    let gameId = null;
    const linkFor = (id) => location.href.split('#')[0] + '#join=' + id;
    const packMove = (t) => ({ from: t.move.from, to: t.move.to, promo: t.move.promo || null, roll: t.roll || null });
    const store = (data) => { try { localStorage.setItem(STORE, JSON.stringify(data)); } catch (e) { /* storage off */ } };
    const stored = () => { try { return JSON.parse(localStorage.getItem(STORE)); } catch (e) { return null; } };

    function setStatus(text, ok) {
      $('net-status').textContent = text;
      $('net-status').classList.toggle('ok', !!ok);
      render();
    }

    // Replay a packed move list from the start; null if a move does not fit.
    function unpack(moves) {
      let s = E.newGame({ variant: VARIANT });
      const steps = [];
      for (const pm of moves) {
        const m = E.legalMoves(s).find((x) => x.from === pm.from && x.to === pm.to && (x.promo || null) === pm.promo);
        if (!m || (E.needsRoll(s, m) && !pm.roll)) return null;
        steps.push({ before: s, move: m, roll: pm.roll });
        s = E.applyMove(s, m, pm.roll ? { roll: pm.roll } : {});
      }
      return steps;
    }

    function syncMsg() {
      return { t: 'sync', game: gameId, guest: E.other(human), moves: timeline.map(packMove) };
    }
    function save() {
      if (NET.role() === 'host') store({ id: hostIdNow, color: human, game: gameId, moves: timeline.map(packMove) });
    }

    let hostIdNow = null;
    function showLink(id, isHost) {
      $('online').hidden = false;
      $('net-role').textContent = isHost ? 'Send this link to your friend. When they open it, you are connected.' : 'You joined a friend\'s game.';
      $('net-link').value = isHost ? linkFor(id) : '';
      $('net-link-row').hidden = !isHost;
    }

    const handlers = {
      status: setStatus,
      id(id) { hostIdNow = id; window.history.replaceState(null, '', '#host=' + id); showLink(id, true); save(); },
      connected() { if (NET.role() === 'host') NET.send(syncMsg()); render(); },
      message(msg) {
        if (!msg || typeof msg !== 'object') return;
        if (msg.t === 'resync' && NET.role() === 'host') NET.send(syncMsg());
        else if (msg.t === 'sync' && NET.role() === 'guest') {
          const steps = unpack(msg.moves || []);
          if (!steps) { setStatus('The game sent by the host could not be replayed here.'); return; }
          // Keep the board the way round the guest had it, unless this is a different game.
          const keepFlip = gameId === msg.game ? flipped : null;
          gameId = msg.game;
          newGame({ mode: 'online', color: msg.guest, steps, remote: true });
          if (keepFlip !== null) { flipped = keepFlip; render(); }
        } else if (msg.t === 'move') {
          if (msg.game !== gameId) return;
          if (msg.n < timeline.length) return; // already have it
          const m = msg.n === timeline.length && !st.result &&
            E.legalMoves(st).find((x) => x.from === msg.from && x.to === msg.to && (x.promo || null) === msg.promo);
          if (!m || (E.needsRoll(st, m) && !msg.roll)) {
            if (NET.role() === 'guest') NET.send({ t: 'resync' });
            else NET.send(syncMsg());
            return;
          }
          if (pendingPromo) { $('promo').hidden = true; pendingPromo = null; }
          view = -1;
          play(m, msg.roll ? { roll: msg.roll } : {}, true);
          save();
        }
      },
    };

    return {
      startHosting() {
        gameId = Math.random().toString(36).slice(2, 10);
        if (NET.role() !== 'host') NET.host(null, handlers);
      },
      // A new game (or play-on) on the host: tell the guest.
      gameChanged() {
        if (NET.role() !== 'host') return;
        save();
        NET.send(syncMsg());
      },
      sendMove(k) {
        NET.send(Object.assign({ t: 'move', game: gameId, n: k }, packMove(timeline[k])));
        save();
      },
      leave() {
        NET.close();
        try { localStorage.removeItem(STORE); } catch (e) { /* storage off */ }
        window.history.replaceState(null, '', location.pathname + location.search);
        $('online').hidden = true;
      },
      // On page load: #host=id resumes hosting, #join=id joins.
      resume() {
        const m = location.hash.match(/^#(host|join)=([\w-]+)$/);
        if (!m || !NET.available()) return false;
        if (m[1] === 'join') {
          gameId = null;
          showLink(m[2], false);
          newGame({ mode: 'online', color: 'b', remote: true });
          NET.join(m[2], handlers);
          return true;
        }
        const saved = stored();
        if (!saved || saved.id !== m[2]) { window.history.replaceState(null, '', location.pathname + location.search); return false; }
        gameId = saved.game;
        hostIdNow = saved.id;
        NET.host(saved.id, handlers);
        newGame({ mode: 'online', color: saved.color, steps: unpack(saved.moves) || [], remote: true });
        return true;
      },
    };
  })();
  $('net-copy').onclick = () => {
    const text = $('net-link').value;
    const done = () => { $('net-copy').textContent = 'Copied'; setTimeout(() => { $('net-copy').textContent = 'Copy link'; }, 1500); };
    if (navigator.clipboard) navigator.clipboard.writeText(text).then(done, () => $('net-link').select());
    else $('net-link').select();
  };
  $('net-leave').onclick = () => { Online.leave(); newGame({ mode: 'computer', color: human }); };

  if (!Online.resume()) newGame({ mode: 'computer', color: 'w' });
})();
