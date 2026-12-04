# Remorse Chess — Bardalini rules, Siu variant 01

Remorse Chess was invented by **Bardelo Bardalini**, in his YouTube video
["Remorse Chess: Official Rules"](https://www.youtube.com/watch?v=8S2HKO2sQAo)
([@bardelo_bardalini](https://www.youtube.com/@bardelo_bardalini), 22 November 2026).
This is a browser app for one variant of his rules (Siu variant 01), always with
super-preaching. The rules it plays are in [RULES.md](RULES.md).

## Playing

Open `index.html` in a browser (double-click it, or `firefox index.html`). No server or
install is needed. Online play needs an internet connection.

### Playing a friend on another computer

1. Open "New game…", set Opponent to "A friend online", choose your side, and press Start game.
2. Copy the link in the "Online game" card and send it to your friend.
3. When they open it, both pages say "Connected" and you play. Your friend gets the other side.

The two browsers talk to each other directly (WebRTC through [PeerJS](https://peerjs.com/); its free
public server only introduces them). Each die roll is made by the browser of the player who
captures, and is sent along with the move. If either of you reloads the page, the game carries
on: the host's browser keeps the game. Undo is off in online games. Only the host can start a new
game or "Play on from here"; the guest then gets the other side of it. On some strict networks
(some office or university Wi-Fi) the browsers cannot reach each other; try another network.

- Click a piece, then a highlighted square. Dots mark moves; rings mark captures.
- Circles around a piece show its mental state: one solid white or black, the piece's own colour (unaffected), one dashed grey
  (guilt-ridden), 1–3 grey (devastated: more circles as time to save it runs out), 1–3 dashed red (berserk),
  three red (bloodlust). A dotted white or black circle around a knight means its free first capture (no die roll) is still unused. Rotating circles mean absolution is under way. An absolved piece has a small corner
  badge instead: a dashed grey ring (its next ordinary capture makes it guilt-ridden again) or
  a grey disc (devastated again). The legend beside the board explains them.
- The die panel shows the latest roll; the game log lists every move and what it caused.
- "New game…" starts a game. Every game uses super-preaching (RULES.md §2b), where preached
  pieces end up changing sides. Choose:
  - the opponent: the computer, a friend online, or both sides on this computer (the board turns
    at every turn, so the side to move is at the bottom);
  - your side;
  - optionally, opening moves for the game to start from: standard notation (`1. e4 e5 2. Nf3`),
    long notation (`d2–d4`), or a game log pasted as it is. A capture's die roll can be given in
    braces (`exd5{4}`); otherwise it is rolled.
- "Copy moves" copies the game so far, die rolls included, in a form "New game…" reads back. Its
  first line is `Rules: Super-preaching`; a pasted game played under other preaching rules is refused.
- Undo goes back as far as you like, through a pasted opening to the starting position. Against
  the computer it goes back to your previous turn; with both sides on one computer, one move.
- A bar under the board replays the game, during play or after it: step with the buttons or the
  arrow keys, or click a turn in the log. "Play on from here" carries on from the position shown and
  drops the later moves (online, only the host can do this).
- "Computer" sets how long the computer thinks (Easy ≈ 0.15 s, Normal ≈ 1 s, Strong ≈ 2.5 s).

## Files

| File | What it is |
|---|---|
| `engine.js` | The rules: move generation, captures and dice, preaching, absolution, desertion, game end |
| `notation.js` | Reading and writing move lists (openings, copied games, pasted logs) |
| `ai.js` | The computer: expectimax search (averages over die rolls), iterative deepening |
| `ui.js`, `index.html`, `style.css` | The board interface |
| `net.js` | The link between two browsers for online play |


## Decisions the rules leave open

The engine follows RULES.md. Where the rules are silent, it does this:

1. **Becoming bloodlust mid-turn.** If a berserk piece's capture is its third since turning
   berserk, it becomes bloodlust at once, so its extra move follows bloodlust rules (must
   capture, may take a friendly piece).
2. **Berserk pawn promoting to a bishop** becomes an unaffected pacifist and loses the
   extra move it would have earned.
3. **Mercy capture** means capturing a piece that is devastated and not yet absolved,
   including one whose absolution is under way.
4. **Draws** besides stalemate: the fifty-move rule (counted in turns; a capture, a pawn move, a
   conversion or a desertion resets the count), threefold repetition
   (aggressiveness and mental states included), and a board with only kings and bishops (nobody can give check).
5. **Turn counting.** A berserk piece's extra move belongs to the same turn, so it does not
   advance desertion, preaching or absolution clocks.
6. **Preaching during absolution.** A piece whose absolution or restoration is already under
   way is not preached to on that turn; the absolution completes first.
