# Mini games

Short games that earn uwuCoins (Augy, 18 December 2026). Eight, each a mini version of one of the
uwuapps games, after Morphe Manager's mini games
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
- **A game:** the picker gives way to the game. Above the field, one row: the score, the best,
  and Pause (real-time games only) and Restart. The field fills the width, at the game's aspect
  ratio. Paused, a veil over the field says *Paused* and *Tap to carry on*. A round over, a veil
  says *Round over*, the points, the coins won, *New best!* when it is, and *Play again*.
- Every tap on a card, a button or the field (where a game's tiles are) gives the tiniest buzz,
  at the touch (Augy): 6 ms on the site (`haptic('tick')`, from a `pointerdown` on the page), a
  selection click in the app (a `Listener` round the page). One tap buzzes once: a game's own
  `tap` within 60 ms of the last buzz is left out; `hit` and `win` always come.
- A game left (Back, Settings closed, the tab hidden, the app in the background) pauses. A
  real-time game waits behind its Paused veil; leaving the game for the picker ends the round
  with nothing paid for it unless it was over.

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

Each game's own rules and points are written at the top of its script, and in step with its Dart port.

## Coins

A round over pays `coins(points)`: `0` for no points; otherwise `round(points / perCoin)`, at
least 1 and at most `MAX_ROUND_COINS` (15). `perCoin` is each game's, in the table in `games.js`
and `mini_games.dart`, set so that an ordinary round gives about 5 and a very good one 15. There's
no daily cap (Augy's pick). The coins go in through `Coins.add(n, { why: 'game', game, points })`,
and History says *Mini game: 2048, 1,234 points*.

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
  return { pause() {}, resume() {}, destroy() {} };
});
```

`games.js` loads the script the first time the game opens, calls the factory for each round
(Restart and Play again destroy the old one first), and calls `pause` and `resume` itself.
Keyboard: arrows, space and letters reach the game while it's open (`keydown` on `document`,
ignored while a text box other than the game's own has focus). Touch: swipes and taps on the field.
Every colour comes from the theme, so it reads in light, dark and High contrast.

## A game's widget (the app)

```dart
class MiniGameHost {
  void score(int n);                 // as ctx.score
  void stat(String s);               // as ctx.stat
  void over();                       // as ctx.over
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
