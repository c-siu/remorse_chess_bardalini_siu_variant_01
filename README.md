# Remorse Chess — Bardalini rules, Siu variant 01

Remorse Chess was invented by **Bardelo Bardalini**, in his YouTube video
["Remorse Chess: Official Rules"](https://www.youtube.com/watch?v=8S2HKO2sQAo)
([@bardelo_bardalini](https://www.youtube.com/@bardelo_bardalini), 22 November 2026).
This is a browser app for one variant of his rules (Siu variant 01), always with
proselytizing (called super-preaching in RULES.md and in the code). The page states the rules
in brief; the full reference is [RULES.md](RULES.md).

## Playing

Open `index.html` in a browser (double-click it, or `firefox index.html`). No server or
install is needed. Online play needs an internet connection.

### Playing a friend on another computer

1. Open "New game…", set Opponent to "A friend online", choose your side, and press Start game.
2. Copy the link in the "Online game" card and send it to your friend.
3. When they open it, both pages say "Connected" and you play. Your friend gets the other side;
   the "Online game" card says who plays which side.

Once you are in the game, the address bar holds your own link (the invite link plus a secret
part). It opens the game as you, on any device; the card shows it with a Copy button. If the
invite was opened first somewhere else (for example in an app's built-in browser) and that page has
gone, opening the invite again in another browser takes over the seat; while both players are
connected, anyone else is refused.

The game is kept on a small game server (in `server/`, on Cloudflare's free plan; see
[server/OPERATING.md](server/OPERATING.md)). The server checks every move, rolls the dice, and
passes each move to both players; only the two players can play in a game. If either of you reloads
the page or loses the connection for a while, the game carries on, and you may move while your friend is
away. Either player can press "Play on" to ask to carry on from an earlier position: the other
player gets a box over the board (it can be dragged out of the way, and the replay still works
while it is open) to accept or decline. Only the player who started the online game can start a new
game in it (with the same link); the other player then gets the other side. A game is deleted 2 days after its last
move. Online play needs the page opened from the web, not from a file.

- The tutorial opens with the page ("Skip tutorial" leaves it; the Tutorial button under the title, or "Start the tutorial"
  in the New game box, brings it back). It teaches the basics in eight short lessons on the real board, one sentence at a time in a see-through box laid over
  empty squares; Next › moves on, ‹ Back steps back (undoing a move if need be), and « and » jump to the start of the lesson (or the previous one) and to the next lesson.
- Click a piece, then a highlighted square. Dots mark moves; rings mark captures.
- Circles around a piece show its mental state: one solid white or black, the piece's own colour
  (stoic: a king, or a piece that has captured and is still capture-ready), one dashed grey (remorseful),
  1–3 grey (devastated: more circles as time to save it runs out), 1–3 dashed red (berserk), three red
  (bloodlust). A dotted white or black circle around a knight means its free first capture (no die roll)
  is still unused. Rotating circles mean absolution is under way. An absolved piece has a small corner
  badge instead: a dashed grey ring (its next capture that is not blameless makes it remorseful again) or
  a grey disc (devastated again). The Markers box under the board explains them.
- The die panel shows the latest roll; the game log lists every move and what it caused, in the
  same notation as "Copy moves" (`9. e5×f6{1}` for White, `9... g7×f6` for Black).
- "New game…" starts a game. Every game uses proselytizing (RULES.md §2b), where proselytized
  pieces end up changing sides. Choose:
  - the opponent: the computer, a friend online, or both sides on this computer (the board turns
    at every turn, so the side to move is at the bottom);
  - your side;
  - optionally, opening moves for the game to start from: standard notation (`1. e4 e5 2. Nf3`),
    long notation (`d2–d4`), or a game log pasted as it is. A capture's die roll can be given in
    braces (`exd5{4}`); otherwise it is rolled.
- "Copy moves" copies the game so far, die rolls included, in a form "New game…" reads back. Its
  first line is `Rules: Proselytizing` (games copied earlier say `Rules: Super-preaching`, which is
  read the same way); a pasted game played under other preaching rules is refused.
- A bar under the board replays the game, during play or after it: step with the buttons or the
  arrow keys, or click a turn in the log. "Play on" carries on from the position shown and
  drops the later moves, so stepping back and pressing it takes moves back, as far as the
  starting position (online, the other player is asked first).
- "Computer strength", in "New game…", sets how long the computer thinks for the game it starts
  (Easy ≈ 0.15 s, Normal ≈ 1 s, Strong ≈ 2.5 s).

## Files

| File | What it is |
|---|---|
| `engine.js` | The rules: move generation, captures and dice, preaching, absolution, desertion, game end |
| `notation.js` | Reading and writing move lists (openings, copied games, pasted logs) |
| `ai.js` | The computer: expectimax search (averages over die rolls), iterative deepening |
| `ui.js`, `index.html`, `style.css` | The board interface |
| `net.js` | The link to the game server for online play |
| `server/` | The game server for online play, with its tests and operating guide (OPERATING.md) |
| `tutorial.js` | The interactive tutorial: eight lessons on set positions, with fixed die rolls and scripted replies |
| `tutorial-check.js` | Plays every lesson through the engine (`node tutorial-check.js`); run it after changing a lesson |


## Decisions the rules leave open

The engine follows RULES.md. Where the rules are silent, it does this:

1. **Becoming bloodlust mid-turn.** If a berserk piece's capture is its third since turning
   berserk, it becomes bloodlust at once, so its extra move follows bloodlust rules (must
   capture, may take a friendly piece).
2. **Berserk pawn promoting to a bishop** loses its temperament and mental state, and loses the
   extra move it would have earned.
3. **Blameless capture of a devastated piece** (a mercy capture in RULES.md) means capturing a piece that is devastated and not yet absolved,
   including one whose absolution is under way.
4. **Draws** besides stalemate: the fifty-move rule (counted in turns; a capture, a pawn move, a
   conversion or a desertion resets the count), threefold repetition
   (aggressiveness and mental states included), and a board with only kings and bishops (nobody can give check).
5. **Turn counting.** A berserk piece's extra move belongs to the same turn, so it does not
   advance desertion, preaching or absolution clocks.
6. **Preaching during absolution.** A piece whose absolution or restoration is already under
   way is not preached to on that turn; the absolution completes first.
