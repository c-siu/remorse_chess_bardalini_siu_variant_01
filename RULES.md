# Remorse Chess — reference rules

Source: rules as given by the user on 2026-11-24, following Bardelo Bardalini's
video "Remorse Chess: Official Rules" (https://www.youtube.com/watch?v=8S2HKO2sQAo).
These override the web versions (nabous.dev, v1Labs, remorsechess.com), which differ.

Everything not stated here follows ordinary chess.

The app plays super-preaching (§2b) only, from 2026-11-30. §2a and the no-preaching option are kept
here for reference; the engine still supports them, but the app no longer offers them.

## 0. Starting position

With preaching or super-preaching (§2a, §2b), as in ordinary chess.

Without preaching, as in ordinary chess except that the b- and g-pawns start one square forward:
White on b3 and g3, Black on b6 and g6 (b2, g2, b7 and g7 are empty). Since bishops
cannot capture, on b2/g2 these pawns would have no defender; on b3/g3 they are guarded
by the neighbouring pawns. They have no double step, since they are not on their
starting rank.

## 1. Aggressiveness and mental states

A piece's first capture sets its **aggressiveness** for good: roll one six-sided die. The
roll is the aggressiveness. It has no name, only its value, and it decides what that capture
and every later capture by the piece does to it:

| Aggressiveness | Mental state a capture gives the piece |
|---|---|
| 1 | devastated |
| 2, 3 | guilt-ridden |
| 4, 5 | nothing: it stays unaffected |
| 6 | berserk (can later turn into bloodlust) |

**Devastated**, **guilt-ridden**, **berserk** and **bloodlust** are **mental states**. Unaffected
means no mental state. Absolution (§2) clears devastated and guilt-ridden; the piece's
aggressiveness brings the state back at its next capture. Berserk and bloodlust are never
cleared. Preaching (§2a) can also give a piece a mental state, without any capture.

A piece that has never captured is **fresh**: it has no aggressiveness yet and plays as normal.

- **Unaffected:** plays as normal chess.
- **Guilt-ridden:** can move and block, but cannot capture and cannot give check.
- **Devastated:** cannot move and cannot give check. It deserts (leaves the board) after
  **3 full turns** unless it is absolved first.
  - How turns are counted (user's examples, for a White piece):
    - 1 turn: W captures, B, W, B → deserts.
    - 2 turns: W captures, B, W, B, W, B → deserts.
    - 3 turns: W captures, B, W, B, W, B, W, B → deserts.
    - In general, n turns: the owner gets n moves, and the piece deserts after
      the opponent's next move (2n + 1 moves after the capture).
    - So desertion always happens right after the opponent's move and right
      before the owner's own move.
  - The piece is saved if a friendly bishop or king *arrives* next to it before the
    deadline, even though absolution completes only after the next friendly move.
  - Desertion is not a capture.
  - If your own piece's desertion uncovers an attack on your king, you are in
    check, and you get out of it on the move that follows.
  - Your opponent's devastated piece deserts right after your move. You may not
    make a move that leaves your king exposed once it has gone, since your opponent
    would then take your king. If every move does that, you are checkmated.
- **Berserk:** see §4.
- **Bloodlust:** see §4.

### Mercy capture
En passant counts as a capture.

Capturing a devastated piece is a mercy capture. It does not affect the capturing
piece (no roll, no change of aggressiveness or mental state). In every other way it is an ordinary
capture: it counts toward bloodlust, and it earns a berserk piece its extra move.

### No qualm: capturing berserk and bloodlust pieces
Added by the user on 2026-11-26, to balance the game. Capturing a **berserk** or
**bloodlust** piece costs the capturer nothing, exactly as a mercy capture does: no roll, no
change of aggressiveness or mental state, no relapse of an absolved piece, and a knight keeps
its free capture. It still counts toward bloodlust and earns a berserk capturer its extra move.

Any piece able to capture may also take a **friendly** bloodlust piece, with no qualm (§4).

## 2. Absolution

- A devastated or guilt-ridden piece is absolved when it stands on any of the 8
  squares next to a friendly **bishop** or the friendly **king** (sides or diagonals).
- Absolution takes one full turn. The piece gets back its ability to move and capture
  only after the first friendly move that is made while the bishop or king is next to it.
- So if a friendly bishop is already next to a piece when it captures, that piece
  loses its ability to capture and/or move for just one turn.
- Once absolution has started, it completes even if:
  - the bishop is captured, or
  - the absolved piece moves away from the bishop or king during the waiting move.
- One bishop (or the king) absolves every eligible piece next to it at once.
- An absolved piece that captures again goes straight back to its mental state
  (devastated or guilt-ridden). There is no new roll.
- A mercy capture does not send an absolved piece back. Example: an absolved
  guilt-ridden piece makes a mercy capture (still absolved), then a non-mercy
  capture, and becomes guilt-ridden again. The same holds for devastated pieces.

## 2a. Preaching

Added by the user on 2026-11-25. Preaching is a game option with three settings: none,
preaching (this section) and super-preaching (§2b). The default is preaching.

- An enemy bishop next to a piece preaches to it, unless a friendly bishop or the
  friendly king is also next to the piece.
- Kings, bishops, berserk and bloodlust pieces are immune. Fresh pieces (never
  captured) and absolved pieces count as unaffected.
- Ladder: unaffected → guilt-ridden → devastated (1 ring) → 2 rings → 3 rings → deserts.
- At the end of the owner's turn, each piece still being preached to goes one rung
  down. So the owner always gets one move to react: move the piece away, or bring a
  bishop or the king next to it.
- An absolution or restoration under way protects the piece from preaching until it
  completes, even if the bishop or king that started it has gone. At the end of a turn,
  check preaching first, then complete absolutions; the other way round, the absolution
  would be undone the moment it completed, as if it had never happened. The piece then
  has one move as a healthy piece before preaching can reach it again.
- A devastated piece's ordinary countdown keeps running, so preaching adds one
  ring per turn on top of it. A 3-ring piece that is preached to deserts at the end of
  its owner's turn. The ordinary countdown goes on after the bishop leaves.
- Restoration: a friendly bishop or the king next to the piece restores the mental state it
  had before preaching, after one turn (timed like absolution, §2). A guilt-ridden
  or devastated state is absolved at the same time. Until it is restored, a preached
  piece keeps its lowered mental state.
- Desertion is not a capture. A move may not leave your own king exposed once your
  preached piece deserts at the end of that turn.

## 2b. Super-preaching (option)

Added by the user on 2026-11-25. As preaching (§2a), with these changes:

- Ladder: unaffected (or fresh) → guilt-ridden → devastated → converted.
- Conversion happens only through preaching: a devastated piece still being preached to at
  the end of its owner's turn converts, whatever its ring count. Preaching adds no rings.
- Otherwise devastated pieces work as usual: the 3-turn countdown runs, and a piece not
  absolved in time deserts.
- A converted piece changes colour and joins the other side at once (it can move on that
  side's very next turn).
- Conversion includes absolution: at the moment of conversion the piece's mental state goes
  back to what it was before any capture, so it plays normally. Its aggressiveness is
  unchanged (a fresh piece stays fresh), so its next capture brings its mental state back,
  as for any absolved piece. Preaching it had suffered is wiped.
- A converted pawn has no double step, even on its new side's second rank: a pawn may
  double-step only on its first move of the game, and moves made before converting count.
- Your own king in check after the updates (from the user, 2026-12-04). After your move,
  the mental-state and allegiance updates that follow it can put your own king in check
  (for example, your preached piece converts and checks your king).
  - If the move definitely puts your own king in check this way, it is illegal.
  - If the move comes with a die roll, and the roll's outcome together with the updates puts
    your own king in check, you lose. For example, a fresh piece that captures next to an
    enemy bishop and rolls devastated converts at once: in `1. d4 a5 2. a3 d5 3. Bg5 b5
    4. b3 Nc6 5. e3 e5 6. Bd3 Qe7 7. h4 exd4{3} 8. e4 Qxe4{1}` the queen converts and checks
    its own king, and White wins. With any other roll the game goes on.

## 3. Bishops

- Bishops are pacifists: they cannot capture.
- A piece that captures a bishop becomes **devastated**, unless the capturer is a
  king, berserk, or bloodlust.
- This change is permanent. The piece's aggressiveness is now 1, whatever
  it was before. If it is absolved and captures again, it becomes devastated again.

## 3a. Knights: one free capture

Added by the user on 2026-11-25. Knights are trained militants, and in practice they
deploy first and defend the e4/e5 pawns, so each knight gets one free capture.

- A knight's first capture is free: no die roll and no aggressiveness. The knight stays
  fresh, and its next capture rolls the die as a first capture normally does.
- A mercy capture does not use up the free capture (it has no effect on the capturer anyway).
- Capturing a bishop uses up the free capture, and the knight is still devastated (§3).
- Only the four starting knights have it. A pawn that promotes to a knight does not
  (in a physical game nobody could keep track of which pawns had captured).
- Marker: a dotted circle in the knight's own colour (white or black) while the free
  capture is unused.

## 4. Berserk and Bloodlust

**Berserk**
- The capture that rolls the 6 does **not** earn an extra move. Extra moves start
  from the berserk piece's next capture.
- When a berserk piece captures (mercy captures included), it must make one extra
  move.
- The extra move may be any legal move. It may not capture a friendly piece, except a
  bloodlust one (§1, no qualm).
  If the piece has no legal move, it stays where it is.
- This does not chain: if the extra move is also a capture, it does not earn
  another extra move.

**Bloodlust**
- A berserk piece becomes bloodlust once it has made 3 captures (mercy captures
  included), not counting the capture that made it berserk.
- A bloodlust piece moves only by capturing. It may capture friendly pieces.
- Its own side may capture it: any friendly piece able to capture may take it, as an
  ordinary move, with no qualm. So may the enemy (§1).
- Its owner does not have to move it: they may move another piece instead.
- It still gets an extra move after capturing (two moves in a row). The extra move
  must also be a capture, and it may also take a friendly piece. If no legal capture
  is available, the piece stays where it is.
- It may capture its own king only if that is its owner's only legal move. Doing so
  loses the game.
- Its ordinary move may not put its own king in check. Its forced extra capture may,
  and if it does, its owner loses.
- A move that leads straight to a loss is illegal. So a capture by a berserk or
  bloodlust piece is illegal if every extra capture it would then be forced to make
  takes or exposes its own king.

**Win by berserk check**
- If a berserk or bloodlust piece captures and then gives check to the enemy king,
  with its extra move still to come (so it could take the king), that player wins
  at once.
- This applies only after a capture. A berserk piece that gives check with a
  non-capturing move gives ordinary check.

## 4a. Check and attacked squares

- Guilt-ridden pieces, devastated pieces and bishops cannot capture, so they do not
  attack any square for check purposes:
  - The enemy king may stand on a square they would otherwise attack.
  - They cannot pin pieces.

## 5. Kings

- Kings are always unaffected: they never roll and never have a mental state.
- Kings absolve the same way bishops do (§2), and shield and restore pieces from
  preaching (§2a).
- A king that captures a bishop is not devastated.

## 6. Promotion

- Promoting does not reset a piece's aggressiveness or mental state.
- Exception: a pawn that promotes to a bishop becomes an unaffected pacifist bishop.

## 7. End of the game

A player wins by any of these:
- ordinary checkmate;
- capturing the opponent's king with a berserk or bloodlust piece's extra move. In
  practice the game ends as soon as the check is given (§4);
- the opponent's bloodlust piece having, as its only legal extra move, the capture
  of its own king. (A berserk piece's extra move cannot capture friendly pieces, so
  only a bloodlust piece can be forced into this.)

A player with no legal move who is not in check is stalemated, and the game is a draw.

