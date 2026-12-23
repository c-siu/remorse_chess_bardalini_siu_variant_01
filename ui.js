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
    : mode !== 'online' || Online.canMove()));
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
    $('rp-playon').hidden = mode === 'tutorial';
    $('rp-playon').disabled = view < 0 || (mode === 'online' && Online.asking());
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
      if (mode === 'online' && !window.RemorseNet.connected()) sub = (sub ? sub + ' ' : '') + 'Not connected to the game server.';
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
  // Online, this asks the other player, who accepts or declines (the server then starts the
  // shortened game, and both browsers get it from there).
  function playOn() {
    if (view < 0) return;
    if (mode === 'online') Online.askPlayOn(replayPos());
    else rewind(replayPos());
  }
  // Rebuild the game from its first k moves, keeping the board orientation.
  function rewind(k) {
    const keep = flipped;
    if (pendingPromo) { $('promo').hidden = true; pendingPromo = null; }
    newGame({ mode, color: human, steps: timeline.slice(0, k) });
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

  // Online, a move made here goes to the server, and is played when the server sends it back
  // (with its die roll, if it needs one). remote: the move came from the server.
  function play(m, opts, remote) {
    if (mode === 'online' && !remote) { Online.sendMove(m); selected = -1; render(); return; }
    if (tut && !(opts && opts.roll) && E.needsRoll(st, m)) opts = Object.assign({}, opts, { roll: tut.roll(m, st) });
    if (m.from === infoSq) infoSq = m.to;
    record(st, m, opts);
    // Both sides on this computer: turn the board at each new turn (an extra move is the same turn).
    if (mode === 'local') flipped = st.turn === 'b';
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
    strength = $('strength').value;
    if (opponent === 'online') { Online.start(color, steps, fail); return; }
    if (mode === 'online') Online.leave();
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
  // The game lives on the game server (net.js, server/). Both browsers send their moves there; the
  // server checks them, rolls the dice, and sends each move to both, so a move is played here only
  // when it comes back. The player who started the online game (the creator) may start a new game
  // in it, or "Play on"; the other player then gets the other side. The link is #game=<id>; this
  // browser's seat in the game is kept in localStorage (net.js), so a reload carries on.
  const Online = (() => {
    const NET = window.RemorseNet;
    let gen = 0;           // the game's number within this link (a new game or "Play on" adds one)
    let creator = false, paired = false, peers = { w: false, b: false };
    let pending = false;   // a move of ours is on its way to the server
    let notice = '';       // a one-off message from the server (shown until the next change)
    // The invite link (for the friend) and this player's personal link (the seat's token in it).
    const linkFor = (id, token) => location.href.split('#')[0] + '#game=' + id + (token ? '-' + token : '');
    const pack = (t) => ({ from: t.move.from, to: t.move.to, promo: t.move.promo || null, roll: t.roll || null });

    // Replay a list of moves from the start; null if a move does not fit.
    function unpack(moves) {
      let s = E.newGame({ variant: VARIANT });
      const steps = [];
      for (const pm of moves) {
        const m = E.legalMoves(s).find((x) => x.from === pm.from && x.to === pm.to && (x.promo || null) === (pm.promo || null));
        if (!m || (E.needsRoll(s, m) && !pm.roll)) return null;
        steps.push({ before: s, move: m, roll: pm.roll });
        s = E.applyMove(s, m, pm.roll ? { roll: pm.roll } : {});
      }
      return steps;
    }

    const STATE_TEXT = {
      connecting: 'Connecting to the game server…',
      reconnecting: 'Connection lost. Reconnecting…',
      unreachable: 'Cannot reach the game server. Still trying; check your internet connection.',
      gone: 'This game no longer exists. Online games are deleted 2 days after their last move.',
      full: 'Both players are connected to this game right now, so this browser cannot join it. If you are one of them, close the game in your other browser or app, then press Try again.',
      version: 'The site has been updated since this page was opened. Reload the page to carry on.',
      replaced: 'This game is open in another tab or window.',
      nofile: 'Online play needs the page opened from the web, not from a file on this computer.',
    };
    const RETRY = { reconnecting: 'Try again', unreachable: 'Try again', replaced: 'Play here', version: 'Reload', full: 'Try again' };

    function show() {
      if (!NET.gameId()) return;
      const state = NET.state();
      $('online').hidden = false;
      // Before the server has answered, this page does not yet know its side.
      const you = state === 'open' || gen ? `You play ${E.COLOR_NAMES[human]}. ` : '';
      $('net-role').textContent = you + (creator
        ? (paired ? `Your friend plays ${E.COLOR_NAMES[E.other(human)]}.`
          : `Send this link to your friend. The first person to open it plays ${E.COLOR_NAMES[E.other(human)]}.`)
        : 'Your friend started this online game.');
      $('net-link-row').hidden = !creator;
      $('net-link').value = linkFor(NET.gameId());
      const token = NET.token();
      $('net-mine-label').hidden = $('net-mine-row').hidden = !(token && (state === 'open' || gen));
      $('net-mine').value = token ? linkFor(NET.gameId(), token) : '';
      let text = STATE_TEXT[state] || '', ok = false;
      if (state === 'open') {
        if (!paired) text = creator ? 'Waiting for your friend to open the link…' : 'Waiting for your friend…';
        else if (peers[E.other(human)]) { text = 'Connected: your friend is here.'; ok = true; } else text = 'Your friend is not connected at the moment. You can still move: they will see it when they come back.';
      }
      if (notice) text = notice + ' ' + text;
      $('net-status').textContent = text;
      $('net-status').classList.toggle('ok', ok);
      $('net-retry').hidden = !RETRY[state];
      $('net-retry').textContent = RETRY[state] || '';
      $('net-note').textContent = 'Only the two of you can play in this game. It is kept on the game server and deleted 2 days after its last move. ' +
        'Either of you can ask to play on from an earlier position ("Play on" under the board); the other accepts or declines. ' +
        (creator ? 'You started this online game, so only you can start a new game in it ("New game…" with "A friend online").'
          : 'Your friend started this online game, so only they can start a new game in it.');
    }

    // ----- the "Play on" request: {by: side, k} (carry on after the first k moves), or null -----
    let ask = null;
    function askPosition(k) {
      if (k === 0) return 'the starting position';
      const t = timeline[k - 1];
      if (!t) return 'an earlier position';
      const b = t.before, a = t.after;
      return `after move ${moveNo(b)}${b.turn === 'w' ? '.' : '...'} ${E.moveText(b, t.move)}${t.roll ? `{${t.roll}}` : ''} ` +
        `(${E.COLOR_NAMES[a.turn]} to move${a.extra ? ', an extra move' : ''})`;
    }
    let askShownFor = null; // the request the box was placed for (it stays where it was dragged)
    function showAsk() {
      const box = $('ask');
      if (!ask || mode !== 'online') { box.hidden = true; askShownFor = null; return; }
      const mine = ask.by === human;
      $('ask-head').textContent = mine ? 'Play on: waiting' : 'Play on?';
      $('ask-text').textContent = mine
        ? `You asked your friend to play on from ${askPosition(ask.k)}. Waiting for their answer…`
        : `Your friend asks to play on from ${askPosition(ask.k)}. The later moves would be dropped.`;
      $('ask-yes').hidden = mine;
      $('ask-no').textContent = mine ? 'Cancel' : 'Decline';
      box.hidden = false;
      const key = ask.by + ask.k + ':' + gen;
      if (askShownFor !== key) {
        askShownFor = key;
        // Start near the top of the board, in the middle.
        box.style.left = Math.max(0, (boardEl.clientWidth - box.offsetWidth) / 2) + 'px';
        box.style.top = Math.round(boardEl.clientHeight * 0.06) + 'px';
      }
    }
    const ASK_END = {
      declined: (mine) => (mine ? 'Your friend declined to play on.' : ''),
      cancelled: (mine) => (mine ? '' : 'Your friend withdrew the request to play on.'),
      moved: () => 'The request to play on ended with a move.',
    };

    const handlers = {
      state(s) {
        if (s !== 'open') pending = false;
        show();
        render();
      },
      sync(msg) {
        const steps = unpack(msg.moves || []);
        if (!steps) { notice = 'The game sent by the server could not be replayed here. Reload the page.'; show(); return; }
        // The same game again (after reconnecting): keep the board the way round it was.
        const same = mode === 'online' && msg.g === gen && msg.you === human;
        const keepFlip = flipped, keepView = same && timeline.length === steps.length ? view : -1;
        gen = msg.g; creator = !!msg.creator; paired = !!msg.paired; peers = msg.peers || peers;
        ask = msg.ask || null;
        pending = false;
        notice = '';
        if (pendingPromo) { $('promo').hidden = true; pendingPromo = null; }
        newGame({ mode: 'online', color: msg.you, steps, remote: true });
        if (same) { flipped = keepFlip; view = keepView; }
        // The address bar shows this player's personal link, so that it is in the browser's history.
        if (msg.token) window.history.replaceState(null, '', '#game=' + NET.gameId() + '-' + msg.token);
        showAsk();
        show();
        render();
      },
      move(msg) {
        if (msg.g !== gen || msg.n < timeline.length) return;
        const m = msg.n === timeline.length && !st.result &&
          E.legalMoves(st).find((x) => x.from === msg.from && x.to === msg.to && (x.promo || null) === (msg.promo || null));
        if (!m || (E.needsRoll(st, m) && !msg.roll)) { NET.send({ t: 'sync' }); return; }
        pending = false;
        notice = '';
        if (pendingPromo) { $('promo').hidden = true; pendingPromo = null; }
        view = -1;
        play(m, msg.roll ? { roll: msg.roll } : {}, true);
        show();
      },
      presence(msg) {
        peers = msg.peers || peers;
        paired = !!msg.paired;
        show();
      },
      ask(msg) {
        const was = ask;
        ask = msg.ask || null;
        if (!ask && was && msg.end && ASK_END[msg.end]) notice = ASK_END[msg.end](was.by === human);
        showAsk();
        show();
        render();
      },
      error(msg) {
        if (STATE_TEXT[msg.code]) return; // the connection closes; its state says why
        notice = msg.text || 'The game server refused that.';
        show();
      },
    };

    function enter(id, color, token) {
      window.history.replaceState(null, '', '#game=' + id + (token ? '-' + token : ''));
      gen = 0; creator = false; paired = false; peers = { w: false, b: false }; pending = false; notice = '';
      newGame({ mode: 'online', color, remote: true });
      NET.open(id, handlers, token);
      show();
    }

    // When the daily allowance of new games resets (midnight UTC), in the player's own time.
    function resetTime() {
      const d = new Date();
      return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1)).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    }
    const CREATE_ERROR = {
      limit: () => `Online play has reached today's limit of new games. Try again after midnight UTC (${resetTime()} your time).`,
      unreachable: () => 'Cannot reach the game server. Check your internet connection and try again.',
      nofile: () => STATE_TEXT.nofile,
      opening: () => 'The game server could not play these opening moves.',
    };

    return {
      canMove: () => NET.connected() && !pending,
      isCreator: () => creator,
      // New game… with "A friend online": in the creator's online game, a new game there (same
      // link, same friend); otherwise a new online game with its own link.
      async start(color, steps, fail) {
        const moves = steps.map((t) => ({ from: t.move.from, to: t.move.to, promo: t.move.promo || null, roll: t.roll || null }));
        if (mode === 'online' && creator && NET.gameId()) {
          if (!NET.send({ t: 'new', color, moves })) fail('Not connected to the game server. Wait until it connects, then press Start game again.');
          return;
        }
        $('start').disabled = true;
        try {
          const id = await NET.create(color, moves);
          enter(id, color);
        } catch (e) {
          fail((CREATE_ERROR[e.code] || (() => 'The game server did not start the game. Try again later.'))());
        } finally { $('start').disabled = false; }
      },
      // "Play on" (creator only): the game from these steps, as a new game in this link.
      // "Play on" from the position after the first k moves: a request to the other player.
      askPlayOn(k) {
        if (ask) return;
        if (!NET.send({ t: 'playon', g: gen, k })) { notice = 'Not connected to the game server.'; show(); }
      },
      asking: () => !!ask,
      answerAsk(yes) {
        if (!ask) return;
        NET.send(ask.by === human ? { t: 'cancel' } : { t: 'answer', yes });
      },
      showAskPosition() { if (ask) showReplay(ask.k); },
      sendMove(m) {
        if (!NET.send({ t: 'move', g: gen, n: timeline.length, from: m.from, to: m.to, promo: m.promo || null })) return;
        pending = true;
      },
      retry() {
        if (NET.state() === 'version') location.reload();
        else NET.retry();
      },
      // Leave the online game. This browser keeps its seat: opening the link again carries on.
      leave() {
        NET.close();
        ask = null;
        showAsk();
        creator = false;
        pending = false;
        window.history.replaceState(null, '', location.pathname + location.search);
        $('online').hidden = true;
      },
      // On page load: #game=id carries on with (or joins) that game.
      resume() {
        // #game=<id> is the invite link; #game=<id>-<token> a player's personal link.
        const m = location.hash.match(/^#game=([a-z0-9]{10})(?:-([A-Za-z0-9_-]{10,64}))?$/);
        if (!m) {
          if (/^#(host|join)=/.test(location.hash)) window.history.replaceState(null, '', location.pathname + location.search);
          return false;
        }
        enter(m[1], 'w', m[2]);
        return true;
      },
    };
  })();
  $('net-retry').onclick = () => Online.retry();
  $('ask-show').onclick = () => Online.showAskPosition();
  $('ask-yes').onclick = () => Online.answerAsk(true);
  $('ask-no').onclick = () => Online.answerAsk(false);
  // The request box can be dragged anywhere over the board (mouse, pen or finger), by any part
  // but its buttons; the board under it and the replay bar keep working.
  (() => {
    const box = $('ask');
    let drag = null;
    box.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button')) return;
      drag = { id: e.pointerId, dx: e.clientX - box.offsetLeft, dy: e.clientY - box.offsetTop };
      try { box.setPointerCapture(e.pointerId); } catch (err) { /* old browser */ }
      e.preventDefault();
    });
    box.addEventListener('pointermove', (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const maxX = Math.max(0, boardEl.clientWidth - box.offsetWidth), maxY = Math.max(0, boardEl.clientHeight - box.offsetHeight);
      box.style.left = Math.min(maxX, Math.max(0, e.clientX - drag.dx)) + 'px';
      box.style.top = Math.min(maxY, Math.max(0, e.clientY - drag.dy)) + 'px';
    });
    const end = (e) => { if (drag && e.pointerId === drag.id) drag = null; };
    box.addEventListener('pointerup', end);
    box.addEventListener('pointercancel', end);
  })();
  const copyButton = (button, input) => {
    const label = $(button).textContent;
    $(button).onclick = () => {
      const text = $(input).value;
      const done = () => { $(button).textContent = 'Copied'; setTimeout(() => { $(button).textContent = label; }, 1500); };
      if (navigator.clipboard) navigator.clipboard.writeText(text).then(done, () => $(input).select());
      else $(input).select();
    };
  };
  copyButton('net-copy', 'net-link');
  copyButton('net-mine-copy', 'net-mine');
  $('net-leave').onclick = () => { Online.leave(); newGame({ mode: 'computer', color: human }); };

  if (!Online.resume()) newGame({ mode: 'computer', color: 'w' });
})();
