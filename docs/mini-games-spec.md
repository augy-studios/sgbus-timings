# Mini games

Short games that earn uwuCoins (Augy, 18 December 2026). Eleven: eight are each a mini version of one of
the uwuapps games, and Live Wire (22 December), Flow (28 December) and Queens (29 December) are after
Netflix Puzzled's Neon, Currents and Starstruck. The page is after Morphe Manager's mini games
(`MorpheApp/morphe-manager`, `ui/screen/games/`): a plain picker, and the game in its place.

The website is the spec: `main-site/js/games.js` and a script per game, `main-site/js/game-<id>.js`.
The app follows it, game for game, in `flutter/lib/data/mini_games.dart` and
`flutter/lib/features/games/`. The Telegram bot and the command line don't have them.

## The ways in

- Settings › Help and extras › Mini games (the site's `#settingsGames`, the app's ListTile).
- The uwuCoins page: *Play mini games* beside *See your achievements* (`#coinGames`).

On the site the page is a Settings view of its own, `data-settings-group="games"`, under Help and
extras (`data-settings-parent="help"`): Back from it goes to Help and extras, and Back from a game
goes to the picker (the step `games/<id>`). The app pushes `MiniGamesScreen` (`AppNav.open('games')`),
and Back from a game goes to the picker.

## The page

Minimal, as Morphe's:

- **The picker:** cards two to a row (more on a wide screen), each with its game's icon on a tile
  tinted with the game's colour, its name, a one-line hint, and a thin border in the game's
  colour. Under the hint, the best score once there is one.
- **A game:** the picker gives way to the game. Above the field, one row: the score, the best, Quit
  (2048, Live Wire, Flow and Queens), Pause (real-time games only) and Restart. The field fills the
  width, at the game's aspect ratio. Paused, a veil over the field says *Paused* and *Tap to carry
  on*. A round over, a veil says *Round over*, the points, the coins won, *New best!* when it is,
  and *Play again*.
- Every tap on a card, a button or the field (where a game's tiles are) gives the tiniest buzz,
  at the touch (Augy): 6 ms on the site (`haptic('tick')`, from a `pointerdown` on the page), a
  selection click in the app (a `Listener` round the page). One tap buzzes once: a game's own
  `tap` within 60 ms of the last buzz is left out; `hit` and `win` always come.
- A game left (Back, Settings closed, the tab hidden, the app in the background) pauses. A
  real-time game waits behind its Paused veil; leaving the game for the picker ends the round
  with nothing paid for it unless it was over.
- **Quit** (2048, Live Wire, Flow and Queens, whose rounds can go on for long): ends the round where
  it is, at once, as any other end does: its coins paid, its best kept, *Round over*. A game has it
  with `quit: true` in `games.js`'s table (`canQuit` in the app's) and a `finish()` (the app's
  `host.onQuit`).

## The games

The same difficulty for everyone, no choices to make first: not hard, quick, and fun to play again.
Points are as the full game scores them, scaled to the smaller round.

| id | Name | From | Hint | Colour | Real time |
| --- | --- | --- | --- | --- | --- |
| `2048` | 2048 | `2048-game` | Slide tiles to merge | `#F59563` | no |
| `snake` | Snake | `snake-game` (Classic) | Eat, grow, don’t bite yourself | `#26A69A` | yes |
| `stack` | Stack | `stack-game` | Drop each slab right on top | `#EC407A` | yes |
| `blocks` | Blocks | `tetris-game` | Fit the shapes, clear lines | `#7E57C2` | yes |
| `pairs` | Pairs | `memory-game` | Flip cards, find the match | `#42A5F5` | no |
| `station` | Station guess | `mrtguess-game` | Name the station, letter by letter | `#D42E12` | yes |
| `lines` | Line order | `mrtroute-game` | Which station comes next? | `#009645` | no |
| `wordrain` | Word Rain | `wordrain-game` | Type the words before they land | `#29B6F6` | yes |
| `livewire` | Live Wire | Neon (Netflix Puzzled) | Join each pair, never cross | `#14A3A8` | yes |
| `flow` | Flow | Currents (Netflix Puzzled) | One line, every number in order | `#6A6CF6` | yes |
| `queens` | Queens | Starstruck (Netflix Puzzled), Queens (LinkedIn) | One a row, column and colour | `#C2527A` | yes |

Each game's own rules and points are written at the top of its script, and in step with its Dart port.

### Live Wire's puzzles

The rules are Neon's, from
[Netflix's own help](https://games-netflix.helpshift.com/hc/en/8-netflix-puzzled/faq/2083-how-to-play-neon/):
a line between each pair of symbols, no two lines crossing, a tap on a symbol to take its line off, and a
hint that says when a line is wrong or where to start next. Filling the grid isn't one of its rules.

The help says nothing of the rest, so the mechanics come from the boards themselves (22 December 2026):
Augy's six screenshots, and the pictures of 62 solved daily boards, September to December 2026, that
[TechWiser posts](https://techwiser.com/netflix-puzzled-answers-today/). Of those 62:

| What | Boards | Ours |
| --- | --- | --- |
| Every dot has a wire on it, once solved | 62 | always |
| An uneven edge | 37 | often: up to 7 dots left out, up to 3 together |
| Holes | 19 | the same |
| Portals (one board with two sets) | 17 | `portals`, `two` |
| A grid of triangles, in rows (8) or in columns (5) | 13 | 3 in 10 of the second and third puzzles |
| Mixing: a lone red circle and a lone blue square both end at a shape that's half of each, which turns into a purple triangle and joins its twin | 8 | `mix` |
| Two parts, with only portals between | 2 | `parts` |

Nothing else turned up: no other colours mix, and nothing is one-way or crosses.

The missing stretches of grid rule out other answers. Put through a solver, each of
Augy's six has exactly one solution; put the stretches back into the diagonal one, and it has 273. So
ours are made the same way: a random path through every dot (a backbite walk), cut into wires, then stretches
of grid the solution doesn't use taken out until the solver finds no other way. A puzzle that can't be
made so is thrown away. So every one can be solved, in one way only, without guessing. They're made on the device, the next one while you play this one, and never stored.

A mix is as Neon's *Spider Web* (18 October 2026, Augy's screenshots, 28 December 2026). Red and blue end at one
symbol, half red circle and half blue square, with a small grey triangle in it; each half fills as its wire
comes. Purple's other symbol is a grey triangle with a padlock, and no wire can be drawn from either. With
both there, the two are purple triangles, to be joined. Red or blue taken off or cut locks purple again and
takes its wire off, so a purple wire can't cut them. A lone circle and a lone square look like a mistake,
so the rule stays over the board until purple is unlocked. The other notes go at the first wire.

A symbol is a glowing outline until its wire is joined, then it's filled, with a white dot (Augy, the same day).

That board's card also says *Fill the whole board*, a rule Netflix's help leaves out. Ours needn't: the one
answer goes through every dot.

The first puzzle of a round is always a plain 5 by 5. Red and blue into purple, and the two sets of
portals, are never told by colour alone: the shapes are a circle, a square and a triangle, and the second
set's rings are three-cornered.

### Flow's puzzles

One line from 1 through every number in order, over every square, ending at the last number, with walls in
the way. The name is Augy's. The rules are from Augy's screenshots of Currents (29 December 2026, *No Node
Left Unturned*); that board, put through our solver, has one answer, the one on the second screenshot. Both
checks keep it.

A round is a 5 by 5 with 5 or 6 numbers, a 6 by 6 with 6 to 8 and a 7 by 7 with 8 to 10. A random path
through every square is numbered, then a wall goes across any other way the solver finds, until there's one
answer. Of eight tries, the one with the fewest walls is kept: usually about 1, 2 and 4.

Arriving at the last number with squares still empty stops the line there, and the note says why. A step it
can't take reddens the square it's on for a moment.

### Queens' puzzles

One crown in each row, column and colour, none touching, not even at a corner. A tap draws an X, the next a
crown, the third clears it, and a crown draws its own X's, so nobody has to (what Augy likes in Starstruck, 29
December 2026; the crowns, for its stars, are his too). A quick double tap always leaves a crown, on a square with an X too, and a drag draws X's or
rubs them out. The board on Augy's screenshots has one answer in our solver, the one they show. Both checks
keep it.

A round is a 6 by 6, a 7 by 7 and an 8 by 8. Crowns go down at random and a colour grows from each. While the
solver finds another answer, one of its squares joins the colour next door, which rules it out. Then `logic`
has to solve the board as a player would, with no guess: a square goes if a crown there leaves a row, column
or colour with no room, or if two or three colours take up as many rows or columns. No board has more than
two colours of one square.

Thick lines part the colours, so it never rests on colour alone, and white marks are 3:1 or more on each.
Crowns that clash turn red, with a white frame.

## Coins

A round over pays `coins(points)`: `0` for no points; otherwise `round(points / perCoin)`, at
least 1 and at most `MAX_ROUND_COINS` (25). `perCoin` is each game's, in the table in `games.js`
and `mini_games.dart`, set so that
an ordinary round gives about 5 to 10 and a perfect one can reach 25 (Augy, 22 December 2026: 25 for
every game, up from 15). There's no daily cap (Augy's pick). The coins go in through
`Coins.add(n, { why: 'game', game, points })`, and History says *Mini game: 2048, 1,234 points*.

With uwuCoins hidden (Help and extras' Show uwuCoins off), the games still play and still pay,
quietly, and nothing about coins shows on the page (`.coinsOnly`).

## Best scores

Kept under `sgbus_games` as `{ best: { <id>: points }, played: { <id>: rounds } }`, and synced
(Augy's pick): the sync kind `games`, one item a device, `{ best }`, keyed by what's in it
(`games:<id>=<n>,…` sorted). Taking it keeps the higher best of each game, and takes nothing away.
The bot keeps no games, so it never says it keeps the kind. In step: `js/sync.js` and the app's
`features/sync/sync.dart`.

## A game's script (the site)

```js
MiniGames.define('<id>', (ctx) => {
  // ctx.field     the element to draw in, empty, its width set; set its height (or aspect-ratio)
  // ctx.score(n)  the round's points so far
  // ctx.stat(s)   a short word beside the score (a level, lives), or '' for none
  // ctx.over()    the round is over: its points are the last ctx.score
  // ctx.haptic(k) 'tap', 'hit' or 'win': a short buzz where the device has one ('tick', the
  //               tiniest, comes by itself with every tap on the page)
  // ctx.tr(key, en, vars)  words, as I18n.t
  // ctx.css(name) a theme colour, as getComputedStyle reads `--name`
  // ctx.reduced   prefers-reduced-motion
  // ctx.rail()    a promise of data/rail.json, fetched once
  // ctx.random    Math.random, or a seeded one under a test (MiniGames.seed)
  // finish() ends the round there: Quit's, and the checks'.
  return { pause() {}, resume() {}, destroy() {}, finish() {} };
});
```

`games.js` loads the script the first time the game opens, calls the factory for each round
(Restart and Play again destroy the old one first), and calls `pause` and `resume` itself.
Keyboard: arrows, space and letters reach the game while it's open (`keydown` on `document`,
ignored while a text box other than the game's own has focus). Touch: swipes and taps on the field.
Blocks takes `tetris-game`'s strokes, to the pixel and the millisecond: tap to turn, drag sideways to
move, drag down slowly to drop softly, flick down to drop hard, flick up to hold.
Every colour comes from the theme, so it reads in light, dark and High contrast. Live Wire's, Flow's and
Queens' fields are the exceptions, dark in every theme as the originals (Live Wire's neon on dark teal
was Augy's pick), and black in High contrast.

## A game's widget (the app)

```dart
class MiniGameHost {
  void score(int n);                 // as ctx.score
  void stat(String s);               // as ctx.stat
  void over();                       // as ctx.over
  VoidCallback? onQuit;              // set by a game with Quit: ends the round there
  void haptic(String kind);          // 'tap', 'hit', 'win'
  ValueListenable<bool> get paused;  // pause and carry on
  math.Random get random;
}
// lib/features/games/game_<id>.dart
Widget build<Id>Game(MiniGameHost host);
```

The widget is rebuilt with a new key for each round. It stops its ticker while `host.paused` is
true.

## Checks

`scripts/games-test.cjs` (the site, in Chrome: the ways in, the picker, a round of each game
played by script to its end, coins and bests, sync's merge), the app's `test/games_test.dart`, and a
`test/game_<id>_test.dart` for each game.
