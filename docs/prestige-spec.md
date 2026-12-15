# Prestige: the Easter eggs again (Augy, 15 December 2026)

Once all nine Easter eggs are found, the uwuCoins page offers **Prestige**: the eggs go back on
the wheel to be won again, what they unlocked stays, and a feat not yet done is done.
The website (`main-site/js/eggs.js`, `js/coins.js`) and the app
(`flutter/lib/data/rewards.dart`, `features/coins/coins.dart`) do it in step. The Telegram bot
keeps no eggs (its wheel's egg slot sends a link opened on the site or in the app), so it gets
nothing new.

## Storage

- `sgbus_eggs` stays the eggs found **this round** (`{ id: when }`). The wheel's egg slot, the
  "x of 9 Easter eggs found" count and "every egg found" all read it.
- `sgbus_eggs_ever` (new): every egg ever found, `{ id: when }`, the union of all rounds. What an
  egg unlocks (the Your colours secret, its colour preset) reads **this**, so nothing is lost when
  `sgbus_eggs` is emptied. On first load, fill it from `sgbus_eggs` if it's missing.
- `sgbus_prestige` (new): the level, a whole number as a string, `"0"` or missing at first.

## Prestige

Offered on the uwuCoins page, under the "x of 9 Easter eggs found" line, only while all nine are
found this round. A button **Prestige** (a star icon) and a short note. Tapping it asks first:

- Title: "Confirm prestige?" (Augy's words, 15 December 2026)
- Text: "You’ll lose all 9 eggs but you get to keep their colours, so you get to earn the eggs
  again. You'll be granted completion on 1 random feat." With every feat done already, the
  last sentence is "Every feat's done already, so you'll get {coins} uwuCoins instead."
  (`coins.prestigeAskAllDone`).
- Buttons: **Prestige** and Cancel.

On Prestige:

1. Copy `sgbus_eggs` into `sgbus_eggs_ever`, then empty `sgbus_eggs`.
2. Raise `sgbus_prestige` by one.
3. Pick a feat not done yet (not in `sgbus_feats`), at random, and do it as a feat is done
   (`Eggs.feat(id)` on the site and its app twin): marked done, its 100 uwuCoins, said as usual.
   If every feat is done already, add 100 uwuCoins instead, with the coins log's reason
   `prestige`.
4. Say it: "Prestige {n}! {feat} is done for you." or "Prestige {n}! Every feat's done already,
   so here's {coins} uwuCoins." (a toast or the page's own message, as the page says other
   things).

The level shows as "★ Prestige {n}" beside the eggs count on the uwuCoins page and at the top
of Achievements, once it's 1 or more.

## An egg won again

After a prestige, the wheel's egg slot works as before: an event's colours while they're due,
else an egg not found **this round**, else 80 uwuCoins (`EGG_GONE_COINS`). An egg won that's
already in `sgbus_eggs_ever` shows the usual egg window, with the line "Its colours are already
yours. Here's {coins} uwuCoins for finding it again.", and adds 80 uwuCoins (reason
`eggAgain`). The bot's egg links (`api/share.js`, kind `egg`) open the same way.

## Sync

Easter eggs, feats and prestige go through Sync (the site's `js/sync.js`, the app's
`lib/sync/` and `features/sync/`), in step, as one new item kind, `eggs`, offered like the
others: each side sees the other's and ticks it to take it. One item a device:
`{ level, eggs, ever, feats }` (`sgbus_prestige`, `sgbus_eggs`, `sgbus_eggs_ever`,
`sgbus_feats`), keyed by its content so an identical one shows as already there. It reads
"Easter eggs and feats", with "★ Prestige {level} · {e} of 9 Easter eggs · {f} of 9 feats".

Taking it merges, never takes anything away:

- `ever`: both together.
- `feats`: both together, each keeping the earlier date. A feat new to this device is marked done
  without paying its 100 uwuCoins again (coins sync as each device's balance already), and isn't
  said.
- `level`: the higher.
- `eggs` (this round): the higher level's; on the same level, both together.
- Then settle what the eggs unlock (the secret, the presets) from `ever`.

The bot keeps no eggs, so the kind isn't offered to it (each side's `kinds`).

## Sharing

Achievements' Share card (the site's `js/share.js`, `Share.feat`; the app's twin) shows
"★ Prestige {n}" beside the feats count from level 1.

## Words (the site's, `main-site/i18n`, synced into the app)

| Key | English |
| --- | --- |
| `coins.prestige` | Prestige |
| `coins.prestigeNote` | All nine found. Prestige to put them back on the wheel: you keep their colours, and a feat you haven't done is done for you. |
| `coins.prestigeAsk` | Confirm prestige? |
| `coins.prestigeAskText` | You’ll lose all 9 eggs but you get to keep their colours, so you get to earn the eggs again. You'll be granted completion on 1 random feat. |
| `coins.prestigeAskAllDone` | You’ll lose all 9 eggs but you get to keep their colours, so you get to earn the eggs again. Every feat's done already, so you'll get {coins} uwuCoins instead. |
| `coins.prestigeLevel` | Prestige {n} |
| `coins.prestigeDone` | Prestige {n}! {feat} is done for you. |
| `coins.prestigeAllDone` | Prestige {n}! Every feat's done already, so here's {coins} uwuCoins. |
| `coins.eggAgain` | Its colours are already yours. Here's {coins} uwuCoins for finding it again. |
| `coins.log.prestige` | Prestige |
| `coins.log.eggAgain` | An Easter egg found again |
| `sync.kind.eggs` | Easter eggs and feats |
| `sync.eggsSub` | ★ Prestige {level} · {eggs} of 9 Easter eggs · {feats} of 9 feats |

The site adds them with zh-SG, ms and ta translations; the app uses the same keys with `tr`.
