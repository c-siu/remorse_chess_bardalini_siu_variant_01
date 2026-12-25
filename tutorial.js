/*
 * Remorse Chess: the interactive tutorial. It gets a new player started; the rules on the page are
 * the full reference. Each lesson sets up a small position on the real board; the player (White)
 * makes the move the task asks for, with the die roll fixed, and Black's replies are scripted, so
 * every outcome is the one the text explains. Texts are kept short: one idea per step.
 * Plain script: the lessons are also exported to Node, where tutorial-check.js plays them through.
 *
 * A lesson: {title, intro, pieces, steps, parts?, done?}
 *   parts: the lesson is played once per part; each part is a page of its own, reached with Next.
 *          A part may give its own {intro, pieces, steps}; otherwise it reuses the lesson's. Parts with
 *          {seen, rolls} replay the lesson's position with another die roll; the text lists the
 *          temperaments seen and still to see, with their die numbers. A part with {summary, tags}
 *          ("summary": the header's name for the page; any part may name itself with "label") has no moves: each tag {from, to, text} is a small box over the squares from..to (one
 *          rank), shown throughout the page; the text box keeps clear of them.
 * A step: {task, allow, demo?, roll?, reply?, after?}, or {task, try, after}, or {task, select, after}
 *   select: a square whose piece the player is to click (the Selected piece box then describes it)
 *   staged: {on, sq, piece}: on the after-text's sentence with "on", the board shows the piece on sq
 *          changed by "piece" (a state the game passes through at once); the real position returns after
 *   try:   {from, to}     a move the player attempts and the rules refuse (clicking from, then to);
 *          used wherever the text says something cannot be done
 *   allow: [{from, to?} | {piece}]  the moves the task accepts: no "to", any move of the piece on
 *          "from"; {piece: 'K'}, any move of White's piece of that type. Where the player has a
 *          choice, only moves after which Black's scripted reply is still legal are accepted
 *          (scriptOk), and tutorial-check.js plays every one of them
 *   demo:  {from, to}     the move shown in the check's printout when "allow" leaves a choice
 *   roll:  the die roll for the move, if it needs one
 *   reply: [{from, to, roll?}]  Black's scripted replies, played after the move
 *   after: shown once the move is made, one sentence at a time
 *   replyOn: a phrase of the after-text: Black's replies are played when the sentence containing it
 *          is shown. Without it, Black replies once the after-text has been read (on Next)
 *   arrow: {at, label, badge?}: a big arrow points at square "at" ('moved': the square White's piece
 *          moved to in this step, where the player chose it) (with badge, at the corner badge
 *          on it), with the label above it, while the task is current
 *   arrowAfter: the same once the step is done, over its after-text; "at" may be 'die' (or 'panel', a line
 *          from square "from" to the Selected piece box), and a list
 *          gives several. An entry with "until" ends at the after-text's sentence with that phrase. An entry with "on" appears only from the after-text's first sentence that
 *          contains that phrase (the one that names the marker); where entries start at different
 *          sentences, each shows until the next one starts. Used
 *          where the die or a marker first appears: the label says what the marker means. The die
 *          arrow starts from the piece that just moved, or, if the die is not beside the board, from
 *          the text that explains the roll
 * A lesson or part may have introArrow: an arrow entry (with "on") shown over its intro; "at" may also
 * be 'legend', a line from square "from" to the Markers box's line containing "item". In any arrow list,
 * {at: 'attack', from, to} draws a line from square to square (a piece attacking a king).
 * Black's knights that only make the scripted replies are stoic (state 'unaffected'), so that they wear the plain solid
 * circle, and the knight's dotted circle first appears in the Exceptions lesson, which explains it.
 */
(function (root) {
  'use strict';

  const K = (sq, color) => ({ sq, color, type: 'K' });
  const P = (type, sq, color, extra) => Object.assign({ sq, color, type }, extra || {});

  const LESSONS = [
    {
      title: 'Principle',
      intro: 'In Remorse Chess, a piece has emotional reactions after it has captured another piece. Its ' +
        'reaction depends on its temperament, which a die roll reveals at its first capture.',
      // Black's rook and pawn guard its king, so that White's free moves never give check.
      pieces: [K('g1', 'w'), P('R', 'a1', 'w'), K('h8', 'b'), P('R', 'g8', 'b'), P('N', 'b8', 'b', { state: 'unaffected' }),
        P('P', 'a6', 'b'), P('P', 'e6', 'b'), P('P', 'g7', 'b'), P('P', 'h7', 'b')],
      parts: [
        { seen: 'stoic', rolls: '4–5',
          seenLine: 'Having seen stoic pieces (die roll: 4–5), we will see the three other temperaments: ' +
            'conscientious (2–3), pacifist (1), aggressive (6).',
          steps: [
          { task: 'We will illustrate the four temperaments with an example of a rook. ' +
              'Capture the pawn on a6 with the rook, to reveal the first temperament: stoic.',
            allow: [{ from: 'a1', to: 'a6' }], roll: 5,
            arrowAfter: [{ at: 'die' }, { at: 'a6', on: 'solid circle', label: 'This solid white circle means stoic. The piece is ready to capture again.' },
              { at: 'b8', on: 'in black', label: 'This solid black circle means stoic too; the stoic circle matches the colour of the piece.' }],
            reply: [{ from: 'b8', to: 'd7' }],
            replyOn: 'Black replied', after: 'That capture rolled the die: it shows 5. A roll of 4 or 5 means the piece is stoic: the capture ' +
              'leaves it capture-ready, so it may go on capturing. The stoic marker is a solid circle with a matching colour. ' +
              'Black\'s knight wears the same circle in black. ' +
              'Black replied with its knight.' },
          { task: 'A stoic piece may go on capturing. Capture the pawn on e6 with the rook.', allow: [{ from: 'a6', to: 'e6' }],
            reply: [{ from: 'd7', to: 'c5' }],
            after: 'No die this time, as the rook\'s temperament is known. Being stoic, it is still ready to capture again.' },
        ] },
        { seen: 'conscientious', rolls: '2–3', steps: [
          { task: 'Capture the pawn on a6 with the rook again, this time to reveal the next temperament: conscientious.',
            allow: [{ from: 'a1', to: 'a6' }], roll: 3,
            arrowAfter: [{ at: 'die' }, { at: 'a6', on: 'dashed grey circle', label: 'This dashed grey circle means remorseful.' }],
            reply: [{ from: 'b8', to: 'd7' }],
            after: 'The die shows 3. A roll of 2 or 3 means the piece is conscientious.\u00a0The capture leaves it ' +
              'remorseful.\u00a0The remorse marker is a dashed grey circle.' },
          { task: 'A remorseful piece cannot capture. Try to capture the pawn on e6 with the rook.', try: { from: 'a6', to: 'e6' },
            after: 'Not allowed.\u00a0It may still move, though.' },
          { task: 'Move the rook to any square it can reach.',
            allow: [{ from: 'a6' }], demo: { from: 'a6', to: 'a3' },
            reply: [{ from: 'd7', to: 'c5' }],
            after: 'Remorse lasts until the piece is absolved, as lesson 3 shows.' },
        ] },
        { seen: 'pacifist', rolls: '1', steps: [
          { task: 'Capture the pawn on a6 with the rook again, this time to reveal the next temperament: pacifist.',
            allow: [{ from: 'a1', to: 'a6' }], roll: 1,
            arrowAfter: [{ at: 'die' }, { at: 'a6', on: 'solid grey circle', label: 'This solid grey circle means devastated.' }],
            reply: [{ from: 'b8', to: 'd7' }],
            after: 'The die shows 1. A roll of 1 means the piece is a pacifist.\u00a0The capture leaves it devastated.\u00a0' +
              'The devastation marker is a solid grey circle.' },
          { task: 'A devastated piece cannot move at all. Try to move the rook to a5.', try: { from: 'a6', to: 'a5' },
            after: 'Not allowed.' },
          { task: 'Move your king instead, to any square.', allow: [{ from: 'g1' }], demo: { from: 'g1', to: 'f1' },
            reply: [{ from: 'd7', to: 'c5' }],
            after: 'Lesson 2 shows what becomes of a devastated piece.' },
        ] },
        { seen: 'aggressive', rolls: '6', steps: [
          { task: 'Capture the pawn on a6 with the rook again, this time to reveal the last temperament: aggressive.',
            allow: [{ from: 'a1', to: 'a6' }], roll: 6,
            arrowAfter: [{ at: 'die' }, { at: 'a6', on: 'dashed red circle', label: 'This dashed red circle means berserk.' }],
            reply: [{ from: 'b8', to: 'd7' }],
            replyOn: 'Black replied',
            after: 'The die shows 6. A roll of 6 means the piece is aggressive.\u00a0The capture sends it berserk.\u00a0' +
              'The berserk marker is a dashed red circle. Black replied with its knight.' },
          { task: 'Each capture by a berserk piece, after the one that made it berserk, earns an extra move. ' +
              'Capture the pawn on e6 with the rook.', allow: [{ from: 'a6', to: 'e6' }],
            after: 'This capture earned the berserk rook an extra move, to be made at once.' },
          { task: 'Make the extra move: move the rook to any square it can reach.',
            allow: [{ from: 'e6' }], demo: { from: 'e6', to: 'e1' },
            reply: [{ from: 'd7', to: 'c5' }],
            replyOn: 'Black\'s turn',
            after: 'With the extra move made, it is Black\'s turn, whether or not the extra move was a capture.' },
        ] },
        { summary: 'summary of temperaments', intro: 'The four temperaments, each after its first capture.',
          // In the order of the die, 1 to 6, from left to right.
          pieces: [K('g1', 'w'), P('P', 'a5', 'w', { state: 'devastated', devTurn: 0 }), P('P', 'c5', 'w', { state: 'guilt' }),
            P('P', 'e5', 'w', { state: 'unaffected' }), P('P', 'g5', 'w', { state: 'berserk' }), K('h8', 'b')],
          steps: [],
          tags: [{ from: 'a6', to: 'b6', text: 'Pacifist (1): cannot move' },
            { from: 'c6', to: 'd6', text: 'Conscientious (2\u2060\u2013\u20603): cannot capture' },
            { from: 'e6', to: 'f6', text: 'Stoic (4\u2060\u2013\u20605): capture\u2011ready' },
            { from: 'g6', to: 'h6', text: 'Aggressive (6): extra move after capture' }] },
      ],
      done: 'A temperament never changes, so each piece rolls the die only once.',
    },
    {
      title: 'Devastation',
      intro: 'A devastated piece deserts and leaves the board after three turns, unless it is absolved in time.',
      // The pawn captures on a5, out of the king's reach in three moves, so it cannot be absolved.
      pieces: [K('g1', 'w'), P('P', 'b4', 'w'), K('h8', 'b'), P('N', 'b8', 'b', { state: 'unaffected' }), P('P', 'a5', 'b'), P('P', 'a7', 'b')],
      steps: [
        {
          task: 'Capture the pawn on a5 with your pawn.',
          allow: [{ from: 'b4', to: 'a5' }], roll: 1,
          reply: [{ from: 'b8', to: 'c6' }],
          replyOn: 'The die shows 1',
          after: 'The die shows 1: devastated. To help you track the desertion timeline, an additional grey circle is ' +
            'added after each of your moves.\u00a0After three circles, the piece deserts and leaves the board.',
          arrowAfter: { at: 'a5', until: 'To help you track', label: 'One solid grey circle: the first turn of devastation. The piece will desert in 3 turns.' },
        },
        {
          task: 'Move your king to any square, and watch the pawn\'s circles.',
          allow: [{ from: 'g1' }], demo: { from: 'g1', to: 'h1' },
          reply: [{ from: 'c6', to: 'e7' }],
          after: 'The pawn now has two circles: its second turn of devastation.', arrowAfter: { at: 'a5', label: 'Two solid grey circles: the second turn of devastation.' },
        },
        {
          task: 'Move your king again.',
          allow: [{ piece: 'K' }],
          demo: { from: 'h1', to: 'g1' },
          reply: [{ from: 'e7', to: 'g6' }],
          after: 'Three circles: its third turn. With three circles, one more move of yours remains; after it, at the end ' +
            'of Black\'s turn, the pawn deserts.', arrowAfter: { at: 'a5', label: 'Three solid grey circles: the third turn of devastation.' },
        },
        {
          task: 'Move your king once more.',
          allow: [{ piece: 'K' }],
          demo: { from: 'g1', to: 'h1' },
          reply: [{ from: 'g6', to: 'f8' }],
          replyOn: 'Black replied',
          after: 'That was the last move: the pawn deserts at the end of Black\'s turn. ' +
            'Black replied with its knight, and the pawn left the board. ' +
            'The next lesson shows how to save such a piece.',
        },
      ],
    },
    {
      title: 'Absolution',
      intro: 'Bishops and kings can absolve friendly remorseful or devastated pieces next to them. Absolution takes effect after its side\'s next move.',
      // Every piece stays on ranks 5 to 8, so that the box has the lower half of the board. The bishop on
      // b5 is next to no Black piece, and Black's knight never checks the king on h5, g5 or g6.
      pieces: [K('h5', 'w'), P('R', 'a5', 'w', { state: 'guilt' }), P('B', 'c6', 'w'),
        P('P', 'f6', 'w', { state: 'devastated', devTurn: -2 }), K('h8', 'b'), P('N', 'd8', 'b', { state: 'unaffected' }), P('P', 'a7', 'b'),
        P('P', 'e7', 'b')],
      steps: [
        {
          task: 'Your rook on a5 is remorseful. Move the bishop next to it (c6–b5).',
          allow: [{ from: 'c6', to: 'b5' }],
          reply: [{ from: 'd8', to: 'b7' }],
          arrowAfter: [{ at: 'a5', label: 'This rotating circle means absolution is under way.' },
            { at: 'f6', on: 'desertion clock', label: 'Two solid grey circles: the second turn of devastation.' }],
          after: 'The rook\'s absolution has begun: its circle rotates while absolution is under way. Meanwhile the pawn\'s desertion clock ' +
            'ran on: it now has two grey circles.',
        },
        {
          task: 'Until its absolution takes effect, the rook is still remorseful. ' +
            'Try to capture the pawn on a7 with the rook straight away.', try: { from: 'a5', to: 'a7' },
          after: 'Not allowed yet.',
        },
        {
          task: 'Your pawn on f6 is devastated. Move the king next to it (to g5 or g6) to absolve it.',
          allow: [{ from: 'h5', to: 'g5' }, { from: 'h5', to: 'g6' }],
          reply: [{ from: 'b7', to: 'd6' }],
          arrowAfter: [{ at: 'f6', on: 'pawn\'s absolution', label: 'These rotating circles mean absolution is under way.' },
            { at: 'a5', on: 'rook\'s absolution took effect', label: 'The grey circle is now gone.' },
            { at: 'a5', badge: true, on: 'small badge in the corner', label: 'This small dashed ring means an absolved conscientious piece.' }],
          after: 'Besides bishops, the king is the only piece that absolves. The pawn\'s absolution has begun: its circles rotate, and it can no longer desert. ' +
            'Meanwhile the rook\'s absolution took effect.\u00a0The grey dashed circle is now gone.\u00a0' +
            'The rook is no longer remorseful and can capture again. ' +
            'However, since absolution only changes the mental state but not the temperament, the rook remains conscientious.\u00a0' +
            'After the next capture, it will become remorseful again. The temperament is denoted by the small badge in the corner. ' +
            'The dashed badge recalls that it is conscientious, and that it will become remorseful again after subsequent captures.',
        },
        {
          task: 'Capture the pawn on a7 with the absolved rook.',
          allow: [{ from: 'a5', to: 'a7' }],
          reply: [{ from: 'd6', to: 'e8' }],
          after: 'The rook is conscientious, so it is remorseful again.\u00a0Note that no die roll is needed again. ' +
            'Meanwhile the pawn\'s absolution took effect: it now wears a solid grey badge, ' +
            'which recalls that it is a pacifist.',
          arrowAfter: { at: 'f6', badge: true, on: 'solid grey badge', label: 'This small grey disc means an absolved pacifist.' },
        },
        {
          task: 'The absolved pawn, too, keeps its temperament: pacifist. Capture the pawn on e7 with it.',
          allow: [{ from: 'f6', to: 'e7' }],
          reply: [{ from: 'e8', to: 'c7' }],
          arrowAfter: { at: 'e7', label: 'This solid grey circle: devastated again.' },
          after: 'No die again: its capture left it devastated once more.',
        },
      ],
      parts: [
        {},
        { summary: 'summary of absolution',
          intro: 'Absolution changes the mental state, not the temperament: the badge shows the temperament.',
          pieces: [K('g1', 'w'), P('R', 'c5', 'w', { state: 'guilt', absolved: true }),
            P('P', 'g5', 'w', { state: 'devastated', absolved: true }), K('h8', 'b')],
          steps: [],
          tags: [{ from: 'b6', to: 'd6', text: 'Absolved conscientious: will become remorseful again' },
            { from: 'f6', to: 'h6', text: 'Absolved pacifist: will become devastated again' }] },
      ],
    },    {
      title: 'Bloodlust',
      intro: 'An aggressive piece becomes bloodlust after three captures since going berserk: from then on, ' +
        'it may move only to make a capture. To help you track these captures, a berserk piece wears one dashed red ' +
        'circle, and an additional one is added after each capture.\u00a0At the third capture, the piece becomes ' +
        'bloodlust, and its three red circles turn solid.',
      // Black's pawns are all blocked, and White's king, knight and pawn on h6 keep Black's king to h8
      // and g8: Black's only moves are its king's, back and forth. No square the rook uses attacks it,
      // and after the capture on c5 the rook has nothing left to capture.
      pieces: [K('e7', 'w'), P('R', 'a4', 'w', { state: 'berserk' }), P('N', 'd7', 'w', { state: 'unaffected' }), P('P', 'c5', 'w'),
        P('P', 'b3', 'w'), P('P', 'd3', 'w'), P('P', 'f3', 'w'), P('P', 'h6', 'w'),
        K('h8', 'b'), P('P', 'b4', 'b'), P('P', 'd4', 'b'), P('P', 'f4', 'b'), P('P', 'f5', 'b'), P('P', 'h7', 'b')],
      steps: [
        {
          task: 'Your rook is berserk, and it has not captured since going berserk. ' +
            'This is annotated by the one dashed red circle. Capture the pawn on b4.',
          arrow: { at: 'a4', label: 'One dashed red circle: berserk, no captures yet.' },
          allow: [{ from: 'a4', to: 'b4' }],
          arrowAfter: { at: 'b4', label: 'Two dashed red circles: one capture.' },
          after: 'Two red circles: one capture. The capture earned an extra move.',
        },
        {
          task: 'Use the extra move to capture the pawn on d4.',
          allow: [{ from: 'b4', to: 'd4' }],
          reply: [{ from: 'h8', to: 'g8' }],
          arrowAfter: { at: 'd4', label: 'Three dashed red circles: two captures.' },
          replyOn: 'so Black moved its king',
          after: 'Three red circles: two captures. ' +
            'An extra move never earns another, so Black moved its king.',
        },
        {
          task: 'Capture the pawn on f4: the rook\'s third capture.',
          allow: [{ from: 'd4', to: 'f4' }],
          arrowAfter: { at: 'f4', label: 'Three solid red circles mean bloodlust.' },
          after: 'The rook is bloodlust.\u00a0From now on, it may move only to make a capture.\u00a0' +
            'Bloodlust is annotated by three solid red circles. ' +
            'The capture earned an extra move.\u00a0Now that the rook is bloodlust, it must capture if it can.',
        },
        {
          task: 'Try to make the extra move without capturing: the rook to e4.', try: { from: 'f4', to: 'e4' },
          after: 'Not allowed: a bloodlust piece may move only to make a capture.',
        },
        {
          task: 'Make the extra move by capturing the pawn on f5.',
          allow: [{ from: 'f4', to: 'f5' }],
          reply: [{ from: 'g8', to: 'h8' }],
          replyOn: 'Black moved its king',
          after: 'With the extra move made, Black moved its king.',
        },
        {
          task: 'A bloodlust piece may capture friendly pieces too. Capture your own pawn on c5.',
          allow: [{ from: 'f5', to: 'c5' }],
          reply: [{ from: 'h8', to: 'g8' }],
          replyOn: 'so Black moved its king',
          after: 'The capture earned an extra move, but there is nothing left to capture, so Black moved its king.',
        },
        {
          task: 'Your bloodlust rook now endangers your own pieces, but friendly pieces may capture it as well. ' +
            'Capture it with your knight on d7.',
          allow: [{ from: 'd7', to: 'c5' }],
          reply: [{ from: 'g8', to: 'h8' }],
          after: 'No die was rolled: capturing a bloodlust piece is blameless, as lesson 6 explains.',
        },
      ],
      parts: [
        {},
        { summary: 'summary of berserk and bloodlust',
          intro: 'Berserk and bloodlust side by side.',
          // Neither rook attacks Black's king on h8.
          pieces: [K('g1', 'w'), P('R', 'c5', 'w', { state: 'berserk' }), P('R', 'g5', 'w', { state: 'bloodlust', berserkCaptures: 3 }),
            K('h8', 'b')],
          steps: [],
          tags: [{ from: 'b6', to: 'd6', text: 'Berserk: an extra move after each capture' },
            { from: 'f6', to: 'h6', text: 'Bloodlust: moves only to capture, friend or foe' }] },
      ],
    },    {
      title: 'Bishops',
      intro: 'Bishops are absolute pacifists: they never capture. Instead, a bishop proselytizes every adjacent opposing piece, ' +
        'unless a friendly bishop or the friendly king is also next to it. A proselytized piece is worn down at the end of each of its side\'s turns.',
      // Every piece stays on ranks 1 to 4, so that the box has the upper half of the board. On e3 your
      // bishop is next to three Black knights: d4 alone, e2 next to its bishop (d1), f4 next to its king
      // (g4). Black's fourth knight makes the replies; it is never next to your bishop, and no knight
      // ever checks your king on h1.
      pieces: [K('h1', 'w'), P('B', 'c1', 'w'), P('Q', 'b1', 'w', { state: 'unaffected' }), K('g4', 'b'), P('N', 'a1', 'b', { state: 'unaffected' }),
        P('N', 'd4', 'b', { state: 'unaffected' }), P('N', 'e2', 'b', { state: 'unaffected' }), P('N', 'f4', 'b', { state: 'unaffected' }),
        P('B', 'd1', 'b')],
      steps: [
        {
          task: 'Move your bishop to e3 (c1–e3), next to three Black knights: one alone, one next to its bishop, and one next to its king.',
          allow: [{ from: 'c1', to: 'e3' }],
          reply: [{ from: 'a1', to: 'c2' }],
          replyOn: 'Black replied',
          after: 'Proselytizing takes effect at the end of Black\'s turn. ' +
            'Black replied with its fourth knight. At the end of its turn, the lone knight on d4 became remorseful. ' +
            'The knight on e2, next to its bishop, and the knight on f4, next to its king, were spared.',
        },
        {
          task: 'Bishops never capture. Try to capture the knight on d4 with your bishop.', try: { from: 'e3', to: 'd4' },
          after: 'Not allowed.',
        },
        {
          task: 'Proselytizing goes on while the knight on d4 stays next to your bishop, alone. Move your king to any square, and watch the knights.',
          allow: [{ from: 'h1' }], demo: { from: 'h1', to: 'h2' },
          reply: [{ from: 'c2', to: 'a3' }],
          replyOn: 'Black\'s next turn',
          after: 'Black\'s next turn ended with the knight on d4 still next to your bishop: it is devastated.',
        },
        {
          task: 'Move your king again, and watch the knights.',
          allow: [{ piece: 'K' }], demo: { from: 'h2', to: 'h1' },
          reply: [{ from: 'a3', to: 'c4' }],
          replyOn: 'At the end',
          after: 'At the end of Black\'s following turn, the knight on d4 converted: it has joined your side. ' +
            'The knights on e2 and f4 are still unharmed, as long as their bishop and their king stay next to them.',
        },
        {
          task: 'Capturing a bishop is sacrilege: the capturer becomes a pacifist, whatever its temperament, and is ' +
            'devastated at once. Capture the Black bishop on d1 with your stoic queen.',
          allow: [{ from: 'b1', to: 'd1' }],
          reply: [{ from: 'c4', to: 'b2' }],
          replyOn: 'With its bishop gone',
          after: 'Your stoic queen is now a pacifist, and devastated. ' +
            'With its bishop gone, the knight on e2 was proselytized at the end of Black\'s turn: it is remorseful.',
        },
      ],
    },
    {
      title: 'Exceptions',
      intro: 'There are a few exceptions: blameless captures; kings\' and the aggressives\' immunity to sacrilege ' +
        'and proselytizing; and the knight\'s free first capture. We start with blameless captures.',
      parts: [
        {
          label: 'blameless captures',
          intro: 'Capturing a devastated, berserk or bloodlust piece is a blameless capture, as it is out of mercy or ' +
            'righteousness.\u00a0As a result, the capturer\'s mental state does not change.',
          // Every piece of this lesson stays on ranks 1 to 4, so that the box has the upper half of the board.
          // Black's king steps between h1 and h2; no rook attacks either square.
          pieces: [K('e1', 'w'), P('R', 'a1', 'w', { state: 'guilt', absolved: true }), P('R', 'c1', 'w'),
            K('h1', 'b'), P('N', 'a3', 'b', { state: 'devastated', devTurn: -1 }), P('N', 'c3', 'b', { state: 'berserk' }),
            P('N', 'c4', 'b', { state: 'bloodlust', berserkCaptures: 3 })],
          steps: [
            {
              task: 'Your rook on a1 is an absolved conscientious piece: a capture would normally make it remorseful again. ' +
                'Capture the devastated knight on a3 with it.',
              allow: [{ from: 'a1', to: 'a3' }],
              reply: [{ from: 'h1', to: 'h2' }],
              after: 'A capture out of mercy: the rook is still absolved, and ready to capture again.',
            },
            {
              task: 'If a blameless capture is a piece\'s first capture, the die roll is postponed to its first capture ' +
                'that is not blameless. Your rook on c1 has not captured yet, so it has no circle. ' +
                'Capture the berserk knight on c3 with it.',
              allow: [{ from: 'c1', to: 'c3' }],
              reply: [{ from: 'h2', to: 'h1' }],
              after: 'A capture out of righteousness: no die, and still no circle.',
            },
            {
              task: 'Capture the bloodlust knight on c4.',
              allow: [{ from: 'c3', to: 'c4' }],
              reply: [{ from: 'h1', to: 'h2' }],
              after: 'Out of righteousness too: no die, no circle.',
            },
          ],
        },
        {
          label: 'immune pieces',
          intro: 'Kings, and berserk and bloodlust pieces, are immune to both sacrilege and proselytizing. ' +
            'Kings are also always stoic and capture-ready: they never roll the die.',
          // The pawns keep material on the board once the bishop is gone.
          pieces: [K('g1', 'w'), P('P', 'h2', 'w'), K('a4', 'b'), P('N', 'b1', 'b', { state: 'unaffected' }), P('B', 'f2', 'b'),
            P('P', 'h3', 'b')],
          steps: [
            {
              task: 'Your king wears the solid stoic circle. Capture the bishop on f2 with it.',
              allow: [{ from: 'g1', to: 'f2' }],
              reply: [{ from: 'b1', to: 'c3' }],
              after: 'No die, and no sacrilege: the king is still stoic and capture-ready.',
            },
          ],
        },
        {
          label: 'immune pieces',
          intro: 'A berserk piece capturing a bishop is not impacted by sacrilege.',
          pieces: [K('g1', 'w'), P('R', 'b1', 'w', { state: 'berserk' }), K('h3', 'b'), P('B', 'b4', 'b')],
          steps: [
            {
              task: 'Capture the Black bishop on b4 with your berserk rook.',
              allow: [{ from: 'b1', to: 'b4' }],
              after: 'Not impacted by sacrilege: the rook is still berserk.',
            },
          ],
        },
        {
          label: 'immune pieces',
          intro: 'Nor are kings and berserk pieces proselytized.',
          // The bishop's move to e2 puts it next to the pawn, the rook and the king at once, so all three share
          // one timeline. The king is not next to the pawn, so it does not shield it.
          pieces: [K('f1', 'w'), P('P', 'd2', 'w'), P('R', 'f2', 'w', { state: 'berserk' }), P('P', 'a2', 'w'),
            K('h4', 'b'), P('B', 'c4', 'b')],
          steps: [
            {
              task: 'Your pawn on d2, your berserk rook on f2 and your king on f1 are all next to e2, which the Black ' +
                'bishop can reach. Move your pawn on a2 one square, and watch Black\'s reply.',
              allow: [{ from: 'a2', to: 'a3' }],
              reply: [{ from: 'c4', to: 'e2' }],
              replyOn: 'Black\'s bishop',
              after: 'Black\'s bishop moved next to your three pieces. Proselytizing takes effect at the end of your turn, ' +
                'if your pieces are still next to the bishop.',
            },
            {
              task: 'Move the same pawn again, and watch your three pieces.',
              allow: [{ from: 'a3', to: 'a4' }],
              arrowAfter: { at: 'd2', on: 'was proselytized', label: 'This dashed grey circle: the pawn was proselytized, and is now remorseful.' },
              after: 'Your turn ended with all three still next to the Black bishop. The pawn was proselytized and is ' +
                'now remorseful; your king and your berserk rook were not.',
            },
          ],
        },
        {
          label: 'knights\' free capture',
          introArrow: { at: 'b1', on: 'dotted circle', label: 'This dotted white circle means the knight has not used the free first capture.' },
          intro: 'Last exception: Knights are trained warriors, so a knight\'s first (non-blameless) capture is free.\u00a0' +
            'After its first capture, the knight is ready to capture again, and the die roll is postponed until the next capture. ' +
            'A knight that has not captured is annotated by a dotted circle with a matching colour.',
          pieces: [K('g1', 'w'), P('N', 'b1', 'w'), K('h4', 'b'), P('N', 'a1', 'b', { state: 'unaffected' }),
            P('P', 'c3', 'b'), P('P', 'e4', 'b')],
          steps: [
            {
              task: 'Capture the pawn on c3 with it.',
              allow: [{ from: 'b1', to: 'c3' }], arrow: { at: 'b1', label: 'This dotted white circle means the knight has not used the free first capture.' },
              reply: [{ from: 'a1', to: 'b3' }],
              after: 'No die, and the dotted circle is gone because the first free capture has been used.',
            },
            {
              task: 'Capture the pawn on e4 with the same knight.',
              allow: [{ from: 'c3', to: 'e4' }], roll: 2,
              reply: [{ from: 'b3', to: 'd4' }],
              after: 'This capture rolled the die: it shows 2, so the knight is conscientious, and now remorseful. ' +
                'Being a trained warrior does not make a knight stoic.',
            },
          ],
        },
      ],
    },
    {
      title: 'Notable possibilities',
      intro: 'Three things that can happen suddenly.',
      parts: [
        {
          intro: 'A capture next to an opposing bishop can convert the capturer at once.',
          pieces: [K('g1', 'w'), P('P', 'e4', 'w', { state: 'devastated', absolved: true }), K('h8', 'b'), P('N', 'a8', 'b', { state: 'unaffected' }),
            P('P', 'd5', 'b'), P('B', 'c6', 'b'), P('P', 'h7', 'b')],
          steps: [{
            task: 'Your pawn on e4 has a grey corner badge: it is an absolved pacifist. ' +
              'Capture the pawn on d5 with it, next to the Black bishop.',
            allow: [{ from: 'e4', to: 'd5' }],
            reply: [{ from: 'a8', to: 'c7' }],
            // The board shows the devastated White pawn for one line, though the game converts it at once.
            staged: { on: 'Being a pacifist', sq: 'd5', piece: { color: 'w', state: 'devastated', absolved: false } },
            after: 'Being a pacifist, the pawn was devastated again. Being next to an opposing bishop, it ' +
              'converted straight away.\u00a0In a real game, this conversion happens instantly and the grey circle would not show.',
          }],
        },
        {
          intro: 'Such a sudden conversion can also decide the game.\u00a0If it happens that the converted piece checks its former ' +
            'king, its former side loses immediately, because the opponent can take the king on their turn.',
          pieces: [K('g1', 'w'), P('B', 'e5', 'w'), P('P', 'd6', 'w'), K('f8', 'b'), P('Q', 'd8', 'b'), P('P', 'h7', 'b')],
          steps: [{
            task: 'Move your king to h1, and watch Black\'s reply.',
            allow: [{ from: 'g1', to: 'h1' }],
            reply: [{ from: 'd8', to: 'd6', roll: 1 }],
            replyOn: 'Black\'s queen captured',
            // As in the first example, the board shows the devastated queen for one line.
            staged: { on: 'rolled 1', sq: 'd6', piece: { color: 'b', state: 'devastated', absolved: false } },
            arrowAfter: [{ at: 'die', from: 'd6', on: 'rolled 1', until: 'Being next to' },
              { at: 'attack', from: 'd6', to: 'f8', on: 'checks its former king' }],
            after: 'Black\'s queen captured next to your bishop and, as it happened, rolled 1: it was devastated. Being next to an opposing ' +
              'bishop, it converted straight away, and now checks its former king: White wins.',
          }],
        },
        {
          intro: 'Finally, if a berserk piece captures and then attacks the opposing king, its side wins at once, because it ' +
            'can use the extra move to capture the king.',
          pieces: [K('g1', 'w'), P('R', 'd1', 'w', { state: 'berserk' }), K('g8', 'b'), P('N', 'd8', 'b', { state: 'unaffected' }), P('P', 'h7', 'b')],
          steps: [{
            task: 'Capture the knight on d8 with your berserk rook.',
            allow: [{ from: 'd1', to: 'd8' }],
            arrowAfter: { at: 'attack', from: 'd8', to: 'g8' },
            after: 'The rook attacks the Black king, with its extra move still to come: White wins.',
          }],
        },
      ],
      done: 'Watch for these in your games.',
    },
    {
      title: 'Where to read more',
      intro: 'You know enough to start playing. Checkmate wins, as in ordinary chess. ' +
        'The Markers box under the board explains every circle you will see.',
      // The same, with a link (the page shows this one).
      introHtml: 'You know enough to start playing. Checkmate wins, as in ordinary chess. ' +
        'The <a href="#legend">Markers</a> box under the board explains every circle you will see.',
      // A line from the devastated pawn to the Markers box's line on devastation.
      introArrow: { at: 'legend', from: 'd3', item: 'Devastated:', on: 'Markers' },
      // On ranks 1 to 3, so that the box has the rest of the board.
      pieces: [K('f1', 'w'), P('P', 'd3', 'w', { state: 'devastated', devTurn: -4 }), P('P', 'a2', 'w'), K('h1', 'b'), P('P', 'a3', 'b')],
      steps: [
        {
          task: 'You can also click a piece to see what is happening to it. Click your pawn on d3.',
          select: 'd3',
          arrowAfter: { at: 'panel', from: 'd3' },
          after: 'The Selected piece box explains its state.',
        },
      ],
      done: 'The rules at the top of the page are the full reference.',
      doneHtml: 'The <a href="#rules">rules</a> at the top of the page are the full reference.',
    },
  ];

  // Whether White's move m (on state st) matches allow entry a.
  function matches(E, st, m, a) {
    if (a.piece) { const p = st.board[m.from]; return !!p && p.color === 'w' && p.type === a.piece; }
    return E.sqName(m.from) === a.from && (!a.to || E.sqName(m.to) === a.to);
  }
  // Black's reply r on state s: the scripted move if it is legal. Where the player chose White's move
  // (flexible) and gave check, so that the scripted move is illegal, Black's king steps out of check.
  function resolveReply(E, s, r, flexible) {
    const legal = E.legalMoves(s);
    const rm = legal.find((x) => E.sqName(x.from) === r.from && E.sqName(x.to) === r.to);
    if (rm || !flexible || !E.inCheck(s, 'b')) return rm || null;
    return legal.find((x) => s.board[x.from].type === 'K') || legal[0] || null;
  }
  // Whether the step leaves the player a choice of move.
  const flexibleStep = (step) => !(step.allow.length === 1 && step.allow[0].to);
  // Whether, after White's move m with the step's roll, Black's replies can be played.
  function scriptOk(E, st, m, step, roll) {
    let s = E.applyMove(st, m, E.needsRoll(st, m) && roll ? { roll } : {});
    for (const r of step.reply || []) {
      if (s.result) return false;
      const rm = resolveReply(E, s, r, flexibleStep(step));
      if (!rm) return false;
      s = E.applyMove(s, rm, r.roll ? { roll: r.roll } : {});
    }
    return true;
  }

  const api = { LESSONS, matches, scriptOk, resolveReply, flexibleStep };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; return; }
  root.RemorseTutorialLessons = api;

  // ---------- in the browser: the tutorial box, laid over empty squares of the board ----------
  // A page is one lesson, or one part of a lesson. It is shown one sentence (a "beat") at a time:
  // Next moves on by one sentence; a task's last sentence waits for the move instead. Back steps back
  // one sentence, undoing a move when it steps back past one (the page is replayed from its start).
  const E = root.RemorseEngine;
  const UI = root.RemorseUI && root.RemorseUI.tutorial;
  const $ = (id) => document.getElementById(id);
  if (!UI || !$('tutorial')) return;
  const REPLY_MS = 700;

  let L = 0;            // lesson shown
  let r = 0;            // part of the lesson
  let beats = [];       // this page's sentences: {kind: 'say' | 'task', text, html?, i?, arrow?, reply?}
  let b = 0;            // the beat shown
  let rec = [];         // per task of this page: the moves played, [{from, to, roll}], White's first,
                        // then Black's replies (filled in when they are played)
  let busy = false;     // the player's move is made; Black's replies are still to come
  let scripting = false;
  let armed = false;    // in a "try" step: the player has clicked the piece, and is to click the square
  let active = false;
  let timers = [];
  const lesson = () => LESSONS[L];
  const part = () => (lesson().parts ? lesson().parts[r] : {});
  const steps = () => part().steps || lesson().steps;
  const parts = () => (lesson().parts ? lesson().parts.length : 1);
  const cur = () => beats[b];
  const step = () => (cur() && cur().kind === 'task' ? steps()[cur().i] : null);
  const tasksBefore = (n) => beats.slice(0, n).filter((x) => x.kind === 'task').length;
  const lastPage = () => L === LESSONS.length - 1 && r === parts() - 1;

  // Sentences: split after . ! or ? where a new sentence (capital, link or bracket) begins.
  // A no-break space after a full stop keeps two sentences on one line.
  // (No lookbehind in the pattern: Safari before 16.4 cannot parse one, and would drop the whole file.)
  const sentences = (text) => text.replace(/([.!?])[ \n]+(?=[A-Z<(])/g, '$1\u0000').split('\u0000').filter(Boolean);

  function buildBeats() {
    const les = lesson(), pt = part(), out = [];
    const say = (text, arrow) => sentences(text).forEach((t) => out.push({ kind: 'say', text: t, arrow }));
    // introArrow: an arrow over the intro's sentences from the one containing its "on" phrase.
    const introArrows = (from, x) => {
      if (!x) return;
      const k = out.slice(from).findIndex((o) => (o.html || o.text).includes(x.on));
      if (k >= 0) out.slice(from + k).forEach((o) => { o.arrow = x; });
    };
    let n0 = out.length;
    if (r === 0 && les.introHtml) sentences(les.introHtml).forEach((h) => out.push({ kind: 'say', html: h }));
    else if (r === 0) say(les.intro);
    if (r === 0) introArrows(n0, les.introArrow);
    n0 = out.length;
    if (pt.intro) say(pt.intro);
    introArrows(n0, pt.introArrow);
    // Each task's reply is played on entering one beat: the after-text's sentence with replyOn, or
    // else the first beat after the step's text.
    const replyAt = [];
    steps().forEach((s, i) => {
      if (replyAt[i - 1] === 'next') replyAt[i - 1] = out.length;
      const ss = sentences(s.task);
      ss.slice(0, -1).forEach((t) => out.push({ kind: 'say', text: t, arrow: s.arrow }));
      // The task is shown under the line before it, which says why it is asked.
      const prev = out[out.length - 1];
      out.push({ kind: 'task', i, text: ss[ss.length - 1], arrow: s.arrow, context: prev && prev.text });
      if (s.after) {
        // Each arrow from the sentence that names its marker ("on"), until the next arrow's.
        const ss2 = sentences(s.after), list = [].concat(s.arrowAfter || []);
        const startOf = (x) => (x.on ? ss2.findIndex((t) => t.includes(x.on)) : 0);
        // Black's reply changes the board: arrows begun before it end there.
        const jr = s.replyOn ? ss2.findIndex((t) => t.includes(s.replyOn)) : -1;
        ss2.forEach((t, j) => {
          // "until": the arrow ends at the sentence containing that phrase.
          const ended = (x) => x.until && ss2.findIndex((t) => t.includes(x.until)) <= j;
          const begun = list.filter((x) => startOf(x) >= 0 && startOf(x) <= j && !ended(x) && !(jr >= 0 && j >= jr && startOf(x) < jr));
          const latest = Math.max(-1, ...begun.map(startOf));
          const now = begun.filter((x) => startOf(x) === latest);
          const stage = s.staged && t.includes(s.staged.on) ? s.staged : undefined;
          out.push({ kind: 'say', text: t, arrow: now.length ? now : undefined, stage });
        });
      }
      if (s.reply && s.reply.length) {
        const j = s.replyOn ? sentences(s.after).findIndex((t) => t.includes(s.replyOn)) : -1;
        replyAt[i] = j >= 0 ? out.length - sentences(s.after).length + j : 'next';
      }
    });
    if (replyAt[steps().length - 1] === 'next') replyAt[steps().length - 1] = out.length;
    const rounds = (les.parts || []).filter((x) => x.seen);
    if (pt.seen && r < rounds.length - 1) {
      // With the die numbers, so that what is left is easy to follow.
      const named = (x) => `${x.seen} (${x.rolls})`;
      if (pt.seenLine) say(pt.seenLine);
      else say(`Seen so far: ${rounds.slice(0, r + 1).map(named).join(', ')}. ` +
        `Still to see: ${rounds.slice(r + 1).map(named).join(', ')}.`);
    }
    replyAt.forEach((at, i) => { if (typeof at === 'number' && out[at]) out[at].reply = i; });
    if (r === parts() - 1) {
      if (les.doneHtml) sentences(les.doneHtml).forEach((h) => out.push({ kind: 'say', html: h }));
      else if (les.done) say(les.done);
    }
    return out;
  }

  const hooks = {
    ready: () => active && !busy && !!step(),
    allow: (m, st) => hooks.ready() && !!step().allow && step().allow.some((a) => matches(E, st, m, a)) &&
      (flexibleStep(step()) ? scriptOk(E, st, m, step(), hooks.roll()) &&
        !(lessonBox && lessonBox.squares && lessonBox.squares.has(E.sqName(m.to))) : true),
    roll: () => (step() && step().roll) || part().roll || null,
    hint() {
      const set = new Set();
      if (!hooks.ready()) return set;
      const t = step().try;
      if (step().select) set.add(E.sqIndex(step().select));
      else if (t) set.add(E.sqIndex(armed ? t.to : t.from));
      else for (const a of step().allow) {
        if (a.piece) { const st = root.RemorseUI.state(); st.board.forEach((p, i) => { if (p && p.color === 'w' && p.type === a.piece) set.add(i); }); }
        else { set.add(E.sqIndex(a.from)); if (a.to) set.add(E.sqIndex(a.to)); }
      }
      return set;
    },
    played(st, m, opts) {
      if (scripting || !step()) return;
      const i = cur().i;
      rec.length = i;
      rec[i] = [{ from: E.sqName(m.from), to: E.sqName(m.to), roll: (opts && opts.roll) || null }];
      enter(b + 1);
    },
    // A click on square s; true if the tutorial took it (a "try" step).
    click(s) {
      if (hooks.ready() && step().select) {
        if (s !== E.sqIndex(step().select)) return true;
        rec.length = cur().i;
        rec[cur().i] = [];
        enter(b + 1);
        return true;
      }
      if (!hooks.ready() || !step().try) return false;
      const t = step().try;
      if (s === E.sqIndex(t.from)) armed = true;
      else if (armed && s === E.sqIndex(t.to)) {
        armed = false;
        rec.length = cur().i;
        rec[cur().i] = [];
        enter(b + 1);
      } else armed = false;
      return true;
    },
  };

  function clearTimers() { timers.forEach(clearTimeout); timers = []; }

  // Black's replies to task i, chosen on the board as it stands.
  function replyMoves(i) {
    const s0 = steps()[i];
    return (s0.reply || []).map((rep) => ({ rep, flexible: flexibleStep(s0) }));
  }
  function playReply(i, rep, flexible) {
    const rm = resolveReply(E, root.RemorseUI.state(), rep, flexible);
    if (!rm) return;
    rec[i].push({ from: E.sqName(rm.from), to: E.sqName(rm.to), roll: rep.roll || null });
    scripting = true;
    UI.play(E.sqName(rm.from), E.sqName(rm.to), rep.roll);
    scripting = false;
  }

  // A staged beat shows a made-up position; the real one is kept here and put back on leaving.
  let realState = null;
  function unstage() { if (realState) { root.RemorseUI.setState(realState); realState = null; } }
  function stage() {
    const c = cur();
    // Not while Black's replies are still being played: the staged state is made from the position after them.
    if (!c || !c.stage || realState || busy) return;
    realState = root.RemorseUI.state();
    const s2 = (typeof structuredClone === 'function' ? structuredClone(realState) : JSON.parse(JSON.stringify(realState))), sq = E.sqIndex(c.stage.sq);
    s2.board[sq] = Object.assign({}, s2.board[sq], c.stage.piece, { devTurn: realState.turnNo - 1, pendingTurn: -1 });
    // The game's end, if the change being shown leads to one, is not announced before it happens.
    // (A game that ends leaves the turn with the side that ended it.)
    if (realState.result) { s2.result = null; s2.turn = realState.turn === 'w' ? 'b' : 'w'; }
    root.RemorseUI.setState(s2);
  }

  // Move on to beat n; if Black replies there, play the replies first, one by one.
  function enter(n) {
    unstage();
    b = n;
    const c = cur();
    if (!c || c.reply === undefined || !rec[c.reply] || rec[c.reply].length > 1) { render(); return; }
    const i = c.reply, list = replyMoves(i);
    busy = true;
    list.forEach((x, j) => timers.push(setTimeout(() => { playReply(i, x.rep, x.flexible); render(); }, REPLY_MS * (j + 1))));
    timers.push(setTimeout(() => { busy = false; render(); UI.refresh(); }, REPLY_MS * list.length + 150));
    render();
  }

  // White's move for task i when none was recorded: the demo move (or the only one).
  function defaultMove(i) {
    const s = steps()[i];
    if (s.try || s.select) return [];
    const w = s.demo || s.allow[0];
    return [{ from: w.from, to: w.to, roll: s.roll || part().roll || null }];
  }

  // Set up the page's position as it stands at beat n: White's moves of the tasks before it, and
  // Black's replies whose beat is not after it. Played at once, from the recorded moves.
  function setupBoard(n) {
    realState = null;
    clearTimers();
    busy = false;
    armed = false;
    const pieces = part().pieces || lesson().pieces;
    UI.start(pieces ? E.setup({ variant: 'super', turn: 'w', pieces }) : E.newGame({ variant: 'super' }), hooks);
    const replyBeat = [];
    beats.forEach((x, j) => { if (x.reply !== undefined) replyBeat[x.reply] = j; });
    for (let i = 0; i < tasksBefore(n); i++) {
      if (!rec[i] || !rec[i].length && !steps()[i].try && !steps()[i].select) rec[i] = defaultMove(i);
      const white = rec[i].slice(0, 1), replies = rec[i].slice(1);
      scripting = true;
      for (const mv of white) UI.play(mv.from, mv.to, mv.roll);
      scripting = false;
      if (replyBeat[i] === undefined || replyBeat[i] > n) { rec[i] = white; continue; }
      if (replies.length) {
        scripting = true;
        for (const mv of replies) UI.play(mv.from, mv.to, mv.roll);
        scripting = false;
      } else {
        rec[i] = white;
        for (const x of replyMoves(i)) playReply(i, x.rep, x.flexible);
      }
    }
  }

  // Show lesson n, part p, at its first beat (or its last, atEnd).
  function start(n, p, atEnd) {
    L = Math.max(0, Math.min(LESSONS.length - 1, n));
    r = p || 0;
    beats = buildBeats();
    rec = [];
    b = atEnd ? beats.length - 1 : 0;
    active = true;
    $('tutorial').hidden = false;
    setupBoard(b);
    render();
  }

  // Forward by one beat plays what happens there; any other jump rebuilds the board.
  function goTo(target) {
    if (target === b + 1 && !busy) { armed = false; enter(target); return; }
    setupBoard(target);
    b = target;
    render();
  }

  function exit() {
    unstage();
    clearTimers();
    active = false;
    $('tutorial').hidden = true;
    $('board').style.marginBottom = '';
    placeArrow();
    placeTags();
    UI.stop();
  }

  // The box's text for beat c (nx: the beat after it). A line that the next task repeats above itself
  // already holds the task's place, hidden.
  function fillText(c, nx) {
    const text = $('tut-text');
    const pair = c.context ? [c.context, c.text, false]
      : nx && nx.kind === 'task' && nx.context === c.text ? [c.text, nx.text, true] : null;
    if (c.html) text.innerHTML = c.html;
    else if (pair) {
      text.textContent = '';
      const ctx = document.createElement('span');
      ctx.className = 'tut-context';
      ctx.textContent = pair[0];
      const task = document.createElement('span');
      task.className = 'tut-task';
      task.textContent = pair[1];
      if (pair[2]) { task.style.visibility = 'hidden'; task.setAttribute('aria-hidden', 'true'); }
      text.append(ctx, task);
    } else text.textContent = c.text;
  }

  function render() {
    if (!active) return;
    stage();
    const les = lesson(), c = cur();
    $('tut-count').textContent = `Lesson ${L + 1} of ${LESSONS.length}: ${les.title}` +
      (!les.parts ? '' : part().label ? ` · ${part().label}` : part().summary ? ` · ${part().summary}`
        : part().seen ? ` · round ${r + 1} of ${les.parts.filter((x) => x.seen).length}`
        : les.parts.filter((x) => !x.summary).length > 1 ? ` · example ${r + 1} of ${les.parts.filter((x) => !x.summary).length}` : '');
    const text = $('tut-text');
    fillText(c, beats[b + 1]);
    text.className = 'tut-text' + (c.kind === 'task' ? (busy ? ' waiting' : ' task') : '');
    $('tut-back').disabled = (L === 0 && r === 0 && b === 0) || busy;
    $('tut-next').disabled = c.kind === 'task' || busy;
    $('tut-next').textContent = b === beats.length - 1 && lastPage() ? 'Finish' : 'Next \u203a';
    $('tut-prev-lesson').disabled = (L === 0 && r === 0 && b === 0) || busy;
    $('tut-next-lesson').disabled = L === LESSONS.length - 1 || busy;
    placeTags();
    placeBox();
    placeArrow();
  }

  // ---- the box: over the largest block of empty squares (at least 3 wide), kept while it stays empty
  let boxRect = null;   // {r1, r2, c1, c2} in rows and columns as the board is shown
  function emptyGrid() {
    const st = root.RemorseUI.state();
    const a1 = document.querySelector(`#board [data-sq="${E.sqIndex('a1')}"]`).getBoundingClientRect();
    const a8 = document.querySelector(`#board [data-sq="${E.sqIndex('a8')}"]`).getBoundingClientRect();
    const normal = a1.top > a8.top;
    const g = [...Array(8)].map(() => Array(8).fill(true));
    st.board.forEach((p, sq) => {
      if (!p) return;
      const name = E.sqName(sq), file = name.charCodeAt(0) - 97, rank = +name[1] - 1;
      g[normal ? 7 - rank : rank][normal ? file : 7 - file] = false;
    });
    // On a line that the next task repeats, keep clear of where Black's reply (played with the task) lands,
    // so that the box need not move when the task appears.
    const nx = beats[b + 1], c = cur();
    if (active && c && c.kind === 'say' && nx && nx.kind === 'task' && nx.context === c.text && nx.reply !== undefined) {
      for (const rep of steps()[nx.reply].reply || []) {
        const file = rep.to.charCodeAt(0) - 97, rank = +rep.to[1] - 1;
        g[normal ? 7 - rank : rank][normal ? file : 7 - file] = false;
      }
    }
    for (const t of (active && part().tags) || []) {
      const rank = +t.from[1] - 1;
      for (let file = t.from.charCodeAt(0) - 97; file <= t.to.charCodeAt(0) - 97; file++)
        g[normal ? 7 - rank : rank][normal ? file : 7 - file] = false;
    }
    return { g, normal };
  }

  // ---- tags: small boxes over squares, for the whole page
  let tagEls = [];
  function placeTags() {
    const list = (active && part().tags) || [];
    while (tagEls.length > list.length) tagEls.pop().remove();
    while (tagEls.length < list.length) {
      const el = document.createElement('div');
      el.className = 'tut-tag';
      document.body.appendChild(el);
      tagEls.push(el);
    }
    list.forEach((t, k) => {
      const el = tagEls[k];
      const a = document.querySelector(`#board [data-sq="${E.sqIndex(t.from)}"]`).getBoundingClientRect();
      const z = document.querySelector(`#board [data-sq="${E.sqIndex(t.to)}"]`).getBoundingClientRect();
      const l = Math.min(a.left, z.left), r = Math.max(a.right, z.right);
      el.textContent = t.text;
      el.style.left = `${l + window.scrollX + 2}px`;
      el.style.top = `${a.top + window.scrollY + 2}px`;
      el.style.width = `${r - l - 4}px`;
      el.style.height = `${a.height - 4}px`;
      // As large as fits.
      for (let size = 15; size >= 9; size--) {
        el.style.fontSize = `${size}px`;
        if (el.scrollHeight <= el.clientHeight + 1 && el.scrollWidth <= el.clientWidth + 1) break;
      }
    });
  }
  const allEmpty = (g, q) => {
    for (let y = q.r1; y <= q.r2; y++) for (let x = q.c1; x <= q.c2; x++) if (!g[y][x]) return false;
    return true;
  };
  function bestRect(g) {
    let best = null, score = -1;
    for (let r1 = 0; r1 < 8; r1++) for (let r2 = r1; r2 < 8; r2++)
      for (let c1 = 0; c1 < 8; c1++) for (let c2 = c1 + 2; c2 < 8; c2++) {
        const q = { r1, r2, c1, c2 };
        if (!allEmpty(g, q)) continue;
        // Area first; then width (text reads better wide); then nearness to the middle.
        const sc = (r2 - r1 + 1) * (c2 - c1 + 1) * 100 + (c2 - c1) * 10 - Math.abs((r1 + r2) / 2 - 3.5);
        if (sc > score) { score = sc; best = q; }
      }
    return best;
  }
  // One place and size for the box through a whole lesson: the largest block of squares that no piece
  // (or summary tag) occupies at any point of the lesson's demonstration line, the player's free moves
  // being kept out of it; sized for the lesson's longest text.
  function lessonOccupied(les) {
    const occ = new Set();
    for (const p of les.parts || [{}]) {
      const pieces = p.pieces || les.pieces;
      let s = pieces ? E.setup({ variant: 'super', turn: 'w', pieces }) : E.newGame({ variant: 'super' });
      const mark = () => s.board.forEach((q, i) => { if (q) occ.add(E.sqName(i)); });
      mark();
      for (const t of p.tags || []) {
        for (let f = t.from.charCodeAt(0); f <= t.to.charCodeAt(0); f++) occ.add(String.fromCharCode(f) + t.from[1]);
      }
      for (const st of p.steps || les.steps || []) {
        if (st.try || st.select) continue;
        const w = st.demo || st.allow[0];
        const m = E.legalMoves(s).find((x) => E.sqName(x.from) === w.from && (!w.to || E.sqName(x.to) === w.to));
        if (!m) break;
        s = E.applyMove(s, m, { roll: st.roll || p.roll });
        mark();
        for (const rp of st.reply || []) {
          const rm = resolveReply(E, s, rp, flexibleStep(st));
          if (!rm) break;
          s = E.applyMove(s, rm, rp.roll ? { roll: rp.roll } : {});
          mark();
        }
      }
    }
    return occ;
  }
  const BOX_FONT = 14;   // px, the box's text size throughout
  let lessonBox = null;   // {key, q, squares, size, h} for the lesson shown
  function measureBox(key, normal) {
    const name = (y, x) => String.fromCharCode(97 + (normal ? x : 7 - x)) + ((normal ? 7 - y : y) + 1);
    const occ = lessonOccupied(lesson());
    const g = [...Array(8)].map((_, y) => [...Array(8)].map((_, x) => !occ.has(name(y, x))));
    const box = $('tutorial');
    box.style.height = 'auto';
    box.style.maxHeight = 'none';
    // Every beat of every page of the lesson, measured at each font size.
    const keepR = r, all = [];
    for (let p = 0; p < parts(); p++) { r = p; const bs = buildBeats(); bs.forEach((x, j) => all.push([x, bs[j + 1]])); }
    r = keepR;
    const tallest = (sz) => {
      box.style.fontSize = `${sz}px`;
      let most = 0;
      for (const [x, nx] of all) { fillText(x, nx); most = Math.max(most, box.offsetHeight); }
      return most;
    };
    // One font size throughout the tutorial. Of the empty blocks the text fits in, the widest (the
    // buttons need room), and of those the highest.
    const size = BOX_FONT, sqPx = $('board').offsetWidth / 8, heights = new Map();
    const tallAt = (w) => {
      if (!heights.has(w)) { box.style.width = `${w}px`; heights.set(w, tallest(size)); }
      return heights.get(w);
    };
    const blocks = [];
    for (let r1 = 0; r1 < 8; r1++) for (let r2 = r1; r2 < 8; r2++)
      for (let c1 = 0; c1 < 8; c1++) for (let c2 = c1 + 2; c2 < 8; c2++) {
        const q = { r1, r2, c1, c2 };
        if (allEmpty(g, q)) blocks.push(q);
      }
    blocks.sort((a, z) => (z.c2 - z.c1) - (a.c2 - a.c1) || a.r1 - z.r1 || (z.r2 - z.r1) - (a.r2 - a.r1));
    let q = null, h = 0;
    for (const x of blocks) {
      if (x.c2 - x.c1 < 3) break;   // narrower than four squares leaves the buttons too little room
      const w = Math.round((x.c2 - x.c1 + 1) * sqPx - 4), hx = tallAt(w);
      if (hx <= (x.r2 - x.r1 + 1) * sqPx - 4) { q = x; h = hx; break; }
    }
    let below = false;
    if (!q) {
      // Too little room on the board: the box sits under the board, the full board's width.
      below = true;
      h = tallAt(Math.round(8 * sqPx - 4));
    }
    const squares = new Set();
    if (q) for (let y = q.r1; y <= q.r2; y++) for (let x = q.c1; x <= q.c2; x++) squares.add(name(y, x));
    fillText(cur(), beats[b + 1]);
    return { key, q, squares: below ? null : squares, size, h, below };
  }
  function placeBox() {
    const box = $('tutorial');
    if (!active) return;
    const { normal } = emptyGrid();
    const key = `${L}|${normal}|${$('board').offsetWidth}`;
    if (!lessonBox || lessonBox.key !== key) lessonBox = measureBox(key, normal);
    if (lessonBox.below) {
      const bd = $('board').getBoundingClientRect(), wrap = box.offsetParent.getBoundingClientRect();
      $('board').style.marginBottom = `${lessonBox.h + 8}px`;
      box.classList.add('below');
      box.style.left = `${bd.left - wrap.left + 2}px`;
      box.style.width = `${bd.width - 4}px`;
      box.style.maxHeight = 'none';
      box.style.fontSize = `${lessonBox.size}px`;
      box.style.height = `${lessonBox.h}px`;
      box.style.top = `${bd.bottom - wrap.top + 4}px`;
      return;
    }
    $('board').style.marginBottom = '';
    box.classList.remove('below');
    if (lessonBox.q) {
      const name = (y, x) => String.fromCharCode(97 + (normal ? x : 7 - x)) + ((normal ? 7 - y : y) + 1);
      const q = lessonBox.q;
      const tl = document.querySelector(`#board [data-sq="${E.sqIndex(name(q.r1, q.c1))}"]`).getBoundingClientRect();
      const br = document.querySelector(`#board [data-sq="${E.sqIndex(name(q.r2, q.c2))}"]`).getBoundingClientRect();
      const wrap = box.offsetParent.getBoundingClientRect();
      const room = br.bottom - tl.top - 4;
      box.style.left = `${tl.left - wrap.left + 2}px`;
      box.style.width = `${br.right - tl.left - 4}px`;
      box.style.maxHeight = 'none';
      box.style.fontSize = `${lessonBox.size}px`;
      box.style.height = `${lessonBox.h}px`;
      box.style.top = `${tl.top - wrap.top + 2 + Math.max(0, (room - lessonBox.h) / 2)}px`;
      return;
    }
    const { g } = emptyGrid();
    const fits = () => box.scrollHeight <= box.clientHeight + 1;
    const apply = (q) => {
      // Corner squares of the block, as shown.
      const sqAt = (y, x) => {
        const rank = normal ? 7 - y : y, file = normal ? x : 7 - x;
        return document.querySelector(`#board [data-sq="${E.sqIndex(String.fromCharCode(97 + file) + (rank + 1))}"]`);
      };
      const tl = sqAt(q.r1, q.c1).getBoundingClientRect(), br = sqAt(q.r2, q.c2).getBoundingClientRect();
      const wrap = box.offsetParent.getBoundingClientRect();
      const room = br.bottom - tl.top - 4;
      box.style.left = `${tl.left - wrap.left + 2}px`;
      box.style.width = `${br.right - tl.left - 4}px`;
      box.style.height = 'auto';
      box.style.maxHeight = `${room}px`;
      // As large as fits, sized to the text, and centred in the block.
      box.style.fontSize = `${BOX_FONT}px`;
      const ok = fits();
      box.style.top = `${tl.top - wrap.top + 2 + Math.max(0, (room - box.offsetHeight) / 2)}px`;
      return ok;
    };
    if (boxRect && allEmpty(g, boxRect) && apply(boxRect)) return;
    boxRect = bestRect(g);
    if (boxRect) apply(boxRect);
  }

  // ---- arrows
  let arrowEl = null, labelEl = null;
  function arrowTarget() {
    if (busy || !active || !cur()) return null;
    const a = cur().arrow;
    return a ? [].concat(a) : null;
  }
  // On a narrow screen the side panel falls below the board and the Markers box. While the tutorial
  // is open there, the die's box moves up to just under the board, and goes back afterwards.
  let dieHome = null;
  function arrange() {
    const card = $('die').closest('.card');
    if (!card) return;
    if (!dieHome) dieHome = { parent: card.parentNode, next: card.nextSibling };
    const wrap = $('board').closest('section'), aside = dieHome.parent.closest('aside') || dieHome.parent;
    const stacked = aside.getBoundingClientRect().top > wrap.getBoundingClientRect().top + 50;
    const info = $('piece-info').closest('.card');
    if (stacked && active) { $('replay').after(card); card.after(info); }
    else if (card.parentNode !== dieHome.parent) { dieHome.parent.insertBefore(card, dieHome.next); card.after(info); }
  }

  // The long arrow to the die, from the piece that just moved.
  let lineEl = null;
  // dst: an element off the board (the die, a box), or a square: the line then runs between the two
  // squares' centres. Either way it starts at the edge of the square "fromSq" and stops short of dst.
  function placeLine(fromSq, dst, toSquare) {
    const sqEl = fromSq && document.querySelector(`#board [data-sq="${E.sqIndex(fromSq)}"]`);
    if (!sqEl || !dst) { if (lineEl) lineEl.style.display = 'none'; return; }
    const d = dst.getBoundingClientRect();
    const a = sqEl.getBoundingClientRect();
    const cx = a.left + a.width / 2 + window.scrollX, cy = a.top + a.height / 2 + window.scrollY;
    const L = d.left + window.scrollX, T = d.top + window.scrollY;
    // Where the ray from (px, py) towards (qx, qy) leaves a box of half sizes hw, hh centred on (px, py).
    const edge = (px, py, qx, qy, hw, hh) => {
      const dx = qx - px, dy = qy - py, t = Math.min(dx ? hw / Math.abs(dx) : Infinity, dy ? hh / Math.abs(dy) : Infinity, 1);
      return [px + dx * t, py + dy * t];
    };
    let x2, y2;
    if (toSquare) {
      // The target square's edge, on the line between the centres.
      const tx = L + d.width / 2, ty = T + d.height / 2;
      [x2, y2] = edge(tx, ty, cx, cy, d.width / 2, d.height / 2);
    } else {
      // The nearest point of the element's edge.
      x2 = Math.max(L, Math.min(cx, L + d.width)); y2 = Math.max(T, Math.min(cy, T + d.height));
    }
    const [x1, y1] = edge(cx, cy, x2, y2, a.width / 2, a.height / 2);
    const len = Math.hypot(x2 - x1, y2 - y1) || 1;
    x2 -= ((x2 - x1) / len) * 6; y2 -= ((y2 - y1) / len) * 6;
    const pad = 30, ox = Math.min(x1, x2) - pad, oy = Math.min(y1, y2) - pad;
    if (!lineEl) {
      lineEl = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      lineEl.setAttribute('class', 'tut-line');
      lineEl.setAttribute('aria-hidden', 'true');
      document.body.appendChild(lineEl);
    }
    lineEl.hidden = false;
    lineEl.style.display = '';
    lineEl.style.left = `${ox}px`;
    lineEl.style.top = `${oy}px`;
    lineEl.setAttribute('width', Math.abs(x2 - x1) + 2 * pad);
    lineEl.setAttribute('height', Math.abs(y2 - y1) + 2 * pad);
    // The head: a triangle at (x2, y2) along the line's direction.
    const ux = (x2 - x1) / len, uy = (y2 - y1) / len, H = 26, W = 16;
    const bx = x2 - ux * H, by = y2 - uy * H;
    const head = `${x2 - ox},${y2 - oy} ${bx - uy * W - ox},${by + ux * W - oy} ${bx + uy * W - ox},${by - ux * W - oy}`;
    const line = `M${x1 - ox},${y1 - oy} L${bx - ox},${by - oy}`;
    lineEl.innerHTML = `<path class="under" d="${line}"/><path d="${line}"/><polygon points="${head}"/>`;
  }

  function placeArrow() {
    arrange();
    const list = arrowTarget() || [];
    const panel = list.find((x) => x.at === 'panel');
    const legend = list.find((x) => x.at === 'legend');
    const attack = list.find((x) => x.at === 'attack');
    document.querySelectorAll('.tut-pointed').forEach((x) => x.classList.remove('tut-pointed'));
    const dieE = list.find((x) => x.at === 'die');
    if (dieE) {
      const last = rec[tasksBefore(b) - 1];
      placeLine(dieE.from || (last && last[0] && last[0].to), $('die'));
    }
    else if (panel) placeLine(panel.from, $('piece-info'));
    else if (attack) placeLine(attack.from, document.querySelector(`#board [data-sq="${E.sqIndex(attack.to)}"]`), true);
    else if (legend) {
      const li = [...document.querySelectorAll('#legend li')].find((x) => x.textContent.includes(legend.item));
      placeLine(legend.from, li && (li.querySelector('.swatch') || li), true);
      if (li) li.classList.add('tut-pointed');
    }
    else if (lineEl) lineEl.style.display = 'none';
    const t = list.find((x) => !['die', 'panel', 'legend', 'attack'].includes(x.at));
    const last = rec[tasksBefore(b) - 1];
    const at = t && (t.at === 'moved' ? last && last[0] && last[0].to : t.at);
    const sq = at && document.querySelector(`#board [data-sq="${E.sqIndex(at)}"]`);
    // With badge: point at the absolved piece's corner badge rather than the whole square.
    const el = sq && ((t.badge && sq.querySelector('svg.corner')) || sq);
    if (!labelEl) {
      labelEl = document.createElement('div');
      labelEl.className = 'tut-label';
      document.body.appendChild(labelEl);
    }
    labelEl.hidden = !t;
    if (!el) { if (arrowEl) arrowEl.hidden = true; return; }
    if (!arrowEl) {
      arrowEl = document.createElement('div');
      arrowEl.className = 'tut-arrow';
      arrowEl.setAttribute('aria-hidden', 'true');
      arrowEl.innerHTML = '<svg viewBox="0 0 60 72"><path d="M20 2 H40 V38 H57 L30 70 L3 38 H20 Z"/></svg>';
      document.body.appendChild(arrowEl);
    }
    arrowEl.hidden = false;
    const r2 = el.getBoundingClientRect();
    labelEl.textContent = t.label || '';
    labelEl.hidden = !t.label;
    labelEl.style.width = '';
    const w = labelEl.offsetWidth, lh = t.label ? labelEl.offsetHeight : 0, page = document.documentElement.clientWidth;
    const cx = r2.left + window.scrollX + r2.width / 2;
    // Above the square, pointing down; or, where that would leave the board (top ranks), below it,
    // pointing up. The label sits beyond the arrow, kept inside the page.
    const up = r2.top - 70 - lh < $('board').getBoundingClientRect().top;
    arrowEl.classList.toggle('up', up);
    arrowEl.style.left = `${cx - 24}px`;
    arrowEl.style.top = `${up ? r2.bottom + window.scrollY + 4 : r2.top + window.scrollY - 62}px`;
    // The label: the clear spot nearest the arrow's tail, on the board, covering no piece, not the box
    // and not the arrow, trying a few widths; failing that, just beyond the arrow.
    const obstacles = [];
    root.RemorseUI.state().board.forEach((p, i) => {
      if (p) obstacles.push(document.querySelector(`#board [data-sq="${i}"]`).getBoundingClientRect());
    });
    if (!$('tutorial').hidden) obstacles.push($('tutorial').getBoundingClientRect());
    const ay = up ? r2.bottom + 4 : r2.top - 62;            // the arrow's top, in the viewport
    obstacles.push({ left: cx - window.scrollX - 24, right: cx - window.scrollX + 24, top: ay, bottom: ay + 58 });
    const bd = $('board').getBoundingClientRect();
    const tail = { x: cx - window.scrollX, y: up ? ay + 58 : ay };
    // A small gap is kept, so that a label never touches what it avoids.
    const clear = (x, y, wd, ht) => !obstacles.some((o) => x < o.right + 3 && x + wd > o.left - 3 && y < o.bottom + 3 && y + ht > o.top - 3);
    let best = null, bestD = Infinity;
    // First on the board itself; if no spot there is clear, also just beyond its edges.
    const areas = [
      { l: bd.left + 2, r: bd.right - 2, t: bd.top + 2, b: bd.bottom - 2 },
      { l: 8, r: page - 8, t: bd.top - 140, b: bd.bottom + 140 },
    ];
    for (const ar of areas) {
      for (const wd of [Math.min(240, bd.width - 8), Math.min(320, bd.width - 8), Math.min(480, bd.width - 8)]) {
        labelEl.style.width = `${wd}px`;
        const ht = labelEl.offsetHeight;
        for (let y = ar.t; y + ht <= ar.b; y += 6) {
          for (let x = ar.l; x + wd <= ar.r; x += 8) {
            if (!clear(x, y, wd, ht)) continue;
            const d = Math.hypot(x + wd / 2 - tail.x, (y < tail.y ? y + ht : y) - tail.y);
            if (d < bestD) { bestD = d; best = { x, y, wd }; }
          }
        }
      }
      if (best) break;
    }
    if (best) {
      labelEl.style.width = `${best.wd}px`;
      labelEl.style.left = `${best.x + window.scrollX}px`;
      labelEl.style.top = `${best.y + window.scrollY}px`;
    } else {
      labelEl.style.width = '';
      labelEl.style.left = `${Math.max(8, Math.min(cx - w / 2, page - w - 8))}px`;
      labelEl.style.top = `${(up ? r2.bottom + 70 : r2.top - 70 - lh) + window.scrollY}px`;
    }
  }
  window.addEventListener('resize', placeArrow);


  const open = (ev) => {
    if (ev) ev.preventDefault();
    start(0);
    $('board').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  };
  $('tut-start').onclick = open;
  // The Tutorial button under the title: down to the board, starting the tutorial unless it is running.
  if ($('tut-jump')) $('tut-jump').onclick = (ev) => {
    ev.preventDefault();
    if (!active) start(0);
    $('board').scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  $('tut-next').onclick = () => {
    if (b < beats.length - 1) goTo(b + 1);
    else if (r < parts() - 1) start(L, r + 1);
    else if (L === LESSONS.length - 1) exit();
    else start(L + 1);
  };
  $('tut-back').onclick = () => {
    if (b > 0) goTo(b - 1);
    else if (r > 0) start(L, r - 1, true);
    else if (L > 0) start(L - 1, (LESSONS[L - 1].parts || [0]).length - 1, true);
  };
  // The double arrows: to the start of this lesson (or, from its start, of the one before), and to the next.
  const jump = (n) => { unstage(); clearTimers(); busy = false; armed = false; start(n); };
  $('tut-prev-lesson').onclick = () => jump(b > 0 || r > 0 ? L : L - 1);
  $('tut-next-lesson').onclick = () => { if (L < LESSONS.length - 1) jump(L + 1); };
  $('tut-exit').onclick = exit;
  // A link to the rules from the tutorial's text opens them.
  $('tut-text').addEventListener('click', (ev) => {
    const a = ev.target.closest('a[href="#rules"]');
    if (a && $('rules')) $('rules').open = true;
  });
  // The tutorial opens with the page, unless the page was opened to resume or join an online game.
  if (!/^#game=/.test(location.hash)) start(0);
  $('start').addEventListener('click', () => { clearTimers(); active = false; $('tutorial').hidden = true; $('board').style.marginBottom = ''; placeArrow(); placeTags(); });
  window.addEventListener('resize', () => { if (active) { boxRect = null; lessonBox = null; placeTags(); placeBox(); placeArrow(); } });
})(typeof window !== 'undefined' ? window : globalThis);
