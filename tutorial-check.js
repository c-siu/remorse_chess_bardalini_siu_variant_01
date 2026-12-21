// Plays every tutorial lesson (every part of it) through the engine and prints what happens.
// Run: node tutorial-check.js. Exits with an error if a scripted move is illegal, a roll is
// missing or unneeded, a "try" move is in fact legal, or a game ends before the last step of a part.
// Where a task lets the player choose, every accepted move is played through; the printout follows
// the demo move.
'use strict';
const E = require('./engine.js');
const { LESSONS, matches, scriptOk, resolveReply, flexibleStep } = require('./tutorial.js');

let bad = 0;
const fail = (path, msg) => { bad++; console.log(`    !! ${path ? `[after ${path}] ` : ''}${msg}`); };
const find = (st, from, to) => E.legalMoves(st).filter((m) => E.sqName(m.from) === from && (!to || E.sqName(m.to) === to));
const name = (m) => `${E.sqName(m.from)}–${E.sqName(m.to)}`;
let branches = 0, answeredChecks = 0;

// Play steps[k..] from st. print: this is the demo line, whose events are printed.
function playFrom(st, steps, k, partRoll, print, path) {
  if (k === steps.length) {
    branches++;
    if (print && st.result) console.log('    result: ' + st.result.text);
    return;
  }
  const step = steps[k];
  const tag = `step ${k + 1}`;
  if (step.replyOn && !(step.after || '').includes(step.replyOn)) fail(path, `${tag}: reply phrase "${step.replyOn}" is not in the after-text`);
  for (const x of [].concat(step.arrowAfter || [])) {
    if (x.on && !(step.after || '').includes(x.on)) fail(path, `${tag}: arrow phrase "${x.on}" is not in the after-text`);
    if (x.until && !(step.after || '').includes(x.until)) fail(path, `${tag}: arrow end phrase "${x.until}" is not in the after-text`);
  }
  if (step.select) {
    const p = st.board[E.sqIndex(step.select)];
    if (!p) fail(path, `${tag}: no piece on ${step.select} to click`);
    if (print) console.log(`    ${k + 1}. click ${step.select}`);
    return playFrom(st, steps, k + 1, partRoll, print, path);
  }
  if (step.try) {
    const t = step.try, p = st.board[E.sqIndex(t.from)];
    if (!p || p.color !== 'w') fail(path, `${tag}: no White piece on ${t.from} to try with`);
    if (find(st, t.from, t.to).length) fail(path, `${tag}: the "try" ${t.from}–${t.to} is legal, but should be refused`);
    if (print) console.log(`    ${k + 1}. try ${t.from}–${t.to}: refused`);
    return playFrom(st, steps, k + 1, partRoll, print, path);
  }
  const roll = step.roll || partRoll;
  const fixed = step.allow.length === 1 && step.allow[0].to;
  const cands = E.legalMoves(st).filter((m) => step.allow.some((a) => matches(E, st, m, a)) &&
    (fixed || scriptOk(E, st, m, step, roll)));
  if (!cands.length) return fail(path, `${tag}: no accepted move`);
  if (step.allow.some((a) => !a.to) && !step.demo) fail(path, `${tag}: a task with a choice needs a demo move`);
  for (const a of step.allow) if (a.to && !cands.some((m) => matches(E, st, m, a))) fail(path, `${tag}: ${a.from}–${a.to} is not accepted`);
  const demo = step.demo && cands.find((m) => E.sqName(m.from) === step.demo.from && E.sqName(m.to) === step.demo.to);
  if (print && step.demo && !demo) fail(path, `${tag}: the demo move is not accepted`);
  const first = demo || cands[0];
  for (const m of [first, ...cands.filter((x) => x !== first)]) {
    const line = print && m === first;
    const needs = E.needsRoll(st, m);
    if (needs && !roll) fail(path, `${tag}: ${name(m)} needs a roll`);
    if (!needs && step.roll) fail(path, `${tag}: roll given, but ${name(m)} needs none`);
    let s = E.applyMove(st, m, needs ? { roll } : {});
    const ev = s.events.map((e) => e.text);
    let ok = true;
    for (const r of step.reply || []) {
      if (s.result) { fail(path, `${tag} ${name(m)}: game over before reply: ${s.result.text}`); ok = false; break; }
      const rm = resolveReply(E, s, r, flexibleStep(step));
      if (!rm) { fail(path, `${tag} ${name(m)}: reply ${r.from}–${r.to} is not legal`); ok = false; break; }
      if (name(rm) !== `${r.from}–${r.to}`) { answeredChecks++; ev.push(`(check: Black answers ${name(rm)} instead)`); }
      if (E.needsRoll(s, rm) !== !!r.roll) fail(path, `${tag}: reply ${r.from}–${r.to} roll ${r.roll ? 'not needed' : 'missing'}`);
      s = E.applyMove(s, rm, r.roll ? { roll: r.roll } : {});
      ev.push(...s.events.map((e) => e.text));
    }
    if (line) console.log(`    ${k + 1}. ${name(m)}${roll && needs ? ` {${roll}}` : ''}${cands.length > 1 ? ` (1 of ${cands.length})` : ''}: ${ev.join(' | ') || '(nothing)'}`);
    if (!ok) continue;
    if (s.result && k < steps.length - 1) { fail(path, `${tag} ${name(m)}: game ended early: ${s.result.text}`); continue; }
    playFrom(s, steps, k + 1, partRoll, line, path ? `${path}, ${name(m)}` : name(m));
  }
}

LESSONS.forEach((L, i) => {
  console.log(`\n${i + 1}. ${L.title}`);
  const parts = L.parts || [{}];
  parts.forEach((p, j) => {
    if (L.parts) console.log(`  part ${j + 1}${p.seen ? ` (${p.seen})` : ''}`);
    const pieces = p.pieces !== undefined ? p.pieces : L.pieces;
    const st = pieces ? E.setup({ variant: 'super', turn: 'w', pieces }) : E.newGame({ variant: 'super' });
    if (st.result) fail('', 'game already over at the start: ' + st.result.text);
    playFrom(st, p.steps || L.steps, 0, p.roll, true, '');
  });
});
console.log(`\nLines where Black had to answer a check instead of its scripted reply: ${answeredChecks}.`);
console.log(bad ? `\n${bad} problem(s).` : `\nAll lessons play through (${branches} lines of play).`);
process.exit(bad ? 1 : 0);
