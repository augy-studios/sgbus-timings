# New Year fireworks

On New Year's Day, by the device's own clock and time zone, fireworks burst over the app for
about 8 seconds each time it opens. They're on unless turned off in Settings. The website, the
Android app and the desktop app work the same way: `main-site/js/fireworks.js` and
`flutter/lib/widgets/fireworks.dart` are kept in step. The bot and the command line have none.
It's built like the snow (`docs/snow-spec.md`), and the two share their rules where they can.

## When

- **The day:** 1 January, 00:00 to 23:59, in the device's local time (the site's `new Date()`
  local fields, the app's `When.now().toLocal()`). Not Singapore's: someone abroad gets their own
  midnight.
- **A show** plays:
  - when the app opens that day;
  - when it comes back to the front after 10 minutes or more away (as birthday confetti does);
  - when midnight comes while it's open (checked once a minute);
  - when the setting's turned on that day.
- **Snow gives way:** while it's the fireworks' day and the fireworks are allowed, the snow
  doesn't fall, so the user's New Year ends the snow at their midnight. With the fireworks off,
  the snow carries on through 1 January as before. `Snow`'s own check asks `Fireworks`.

## The setting

- `sgbus_fireworks`: missing means on, `off` means off.
- Settings, **You**, right after Snow: **New Year fireworks**, On and Off (`data-fireworks="on|off"`
  on the site, a `Choice` in the app). The note says "Fireworks each time you open the app on New
  Year's Day."
- Words: `settings.fireworks` ("New Year fireworks"), `settings.fireworks_note`, and the short
  label `settings.short.fireworks` ("Fireworks").
- Synced as the `fireworks` setting, on or off, starting on.
- Off stops a show at once.
- **Under automation** (`navigator.webdriver`, `FLUTTER_TEST`), it only plays with
  `sgbus_fireworks` set to `on` itself, as the snow does.

## A show

- **Length:** 7 seconds of launches, then the last sparks fade, about 9 seconds in all. Then the
  layer is taken away, with no loop or ticker left running.
- **Launches:** one every 0.35 to 0.8 seconds, from a random x in the middle 80% of the bottom
  edge. Each is a small bright point with a short fading trail, rising for 0.7 to 1.1 seconds,
  slowing as it climbs, to 6–24% of the height from the top: the greeting's band, above the bus
  times, so the sparks fall over the top of the screen and are faint by the time they reach the
  cards.
- **The burst:** at the top, 40 to 70 sparks fly out in a ring at slightly uneven speeds. Each
  burst is one colour, from a festive set:
  - gold `#ffd166`, pink `#ff5d8f`, sky `#4cc9f0`, green `#06d6a0`, violet `#9b5de5`, white
    `#ffffff`;
  - with sometimes a second, smaller ring of white or gold inside.
- **Sparks:** under gravity (about 60 px/s²) and drag, so they slow and droop. Each fades over 1.1
  to 1.6 seconds (bright for most of it: opacity × (1 − age²)), with a solid core in its colour
  and a short soft glow, 2 to 3 px across, a fainter streak just behind it, and twinkles a little
  in its last third. No white centre: it would vanish on a light page.
- **Safe for the eyes:** no flash of the whole screen, and no background dimming. Only the sparks
  are drawn, so the app shows through everywhere else. No burst ring is wider than 40% of the
  screen's width, and nothing's more than 0.9 opaque: the site's canvas is at CSS opacity 0.9, so
  overlapping sparks can't add up past it, and the app's sparks are at most 0.9 each.
- **Never in the way:** any touch, click, scroll, wheel or key press ends the show. No more
  launches, and the sparks there fade out over 300 ms. The tap or scroll still does what it
  does, as the layer lets it through. A show over 5 seconds needs a way to stop it (WCAG 2.2.2),
  and using the app is that way.
- **In words too:** on the fireworks' day the greeting says "Happy New Year, Sam!" (`greet.newYear`,
  "Happy New Year", the name as the other greetings have it), with fireworks on or off. A
  birthday's greeting wins on the day.
- **Over everything,** as the snow: taps and scrolls go through, it's hidden from screen readers,
  and it's never focused. It's over the snow, which isn't falling then anyway.
- **Reduce motion,** "a few gentle bursts": no rockets. Four bursts appear in place, one every
  1.6 seconds, each 24 sparks spreading slowly at a third of the speed, with no gravity, twinkle
  or trail. They fade over 2.2 seconds and are drawn 20 times a second.

## Keeping it light

- **Site:** one `<canvas class="fireworks">`, made for the show and removed after it,
  `pointer-events: none`, `aria-hidden`, with a z-index above `.snow`. Its pixel ratio is capped
  at 2. A glow sprite for each colour is drawn once to an offscreen canvas, and the sparks are
  copied with `drawImage`. There's one `requestAnimationFrame` loop, `dt` is capped at 50 ms,
  and the show pauses while the page is hidden.
- **App:** one `CustomPaint` under `IgnorePointer`, `ExcludeSemantics` and a `RepaintBoundary`,
  with one `Ticker` repainting through a `Listenable` and no rebuild per frame. Sparks are
  `drawCircle` (a soft one under a small one for the glow). The ticker runs only during a show
  and stops while the app is in the background. It's mounted beside `Snow` in
  `MaterialApp.builder` (`lib/app/app.dart`).
- **No allocation in a show:** the sparks are a pool made once (the site's typed arrays, the
  app's fixed list). A burst takes free slots, and a dead spark frees its slot. They're drawn
  colour by colour, so the paint or `globalAlpha` changes as little as it can.
- **At most** 500 sparks alive at once. When the pool's full, a burst takes what's free.
- **Slow devices:** if the first second's average frame time is above 28 ms, later bursts have
  half the sparks.

## Checks

- Site: `scripts/fireworks-test.cjs`.
  - On 1 January, local time, with `on`, a show plays: a canvas appears with pixels drawn. It
    lets taps through, and it's gone after about 10 seconds.
  - On 31 December and 2 January, none.
  - With `off`, or under webdriver with no `on`, none.
  - Coming back after 10 minutes away replays it, and coming back sooner doesn't.
  - Reduce motion gives 4 bursts and no rockets.
  - Snow doesn't fall on the fireworks' day with fireworks on, and does with them off.
  - No page errors.
- App: `test/fireworks_test.dart`.
  - The day's edges in local time.
  - The setting, and `FLUTTER_TEST` without `on`.
  - A show starts and its ticker stops after it.
  - Taps go through.
  - Reduce motion's four bursts.
  - Snow giving way on the day.

## Lunar New Year

Fireworks on the first two days of Lunar New Year too, for those using the app in English or
Chinese.

- **The days:** the first and second days of Lunar New Year, by the device's local date, as
  Singapore's two public holidays fall. The first days are kept in a table in both
  `fireworks.js` and `fireworks.dart`, in step, through 2040. Add the years after that before
  2040 ends.
  - 2026-02-17, 2027-02-06, 2028-01-26, 2029-02-13, 2030-02-03
  - 2031-01-23, 2032-02-11, 2033-01-31, 2034-02-19, 2035-02-08
  - 2036-01-28, 2037-02-15, 2038-02-04, 2039-01-24, 2040-02-12
- **Only in English or Chinese:** the language the app's showing (`I18n.lang()` on the site, the
  app's own), `en` or `zh-SG`. In Malay or Tamil there are no Lunar New Year fireworks or
  greeting, and its switch is hidden.
- **Shows:** as on 1 January. On each open, on coming back after 10 minutes away, at midnight
  when the day starts, and when its switch is turned on that day. The rockets, the bursts,
  stopping on any touch, reduce motion and the limits are all the same.
- **Red and gold:** red `#e63946`, bright red `#ff4d4d`, gold `#ffd166` and amber `#ffb703`,
  with pink `#ff5d8f` now and then (one burst in eight). The inner ring is always gold.
- **Greeting:** "Happy Lunar New Year, Sam!" (`greet.lunarNewYear`, "Happy Lunar New Year"; in
  Chinese 新年快乐). Only in English or Chinese, whether or not the fireworks are on. A birthday
  wins.
- **Its own switch:** `sgbus_fireworks_lny`, where missing means on and `off` means off.
  - Settings, **You**, right after New Year fireworks: **Lunar New Year fireworks**, On and Off
    (`data-fireworks-lny`), shown only in English or Chinese.
  - The note says "Red and gold fireworks each time you open the app on the first two days of
    Lunar New Year."
  - Words: `settings.fireworks_lny`, `settings.fireworks_lny_note` and
    `settings.short.fireworks_lny` ("Lunar New Year").
  - Synced as `fireworks.lny`.
  - Under automation it only plays with `sgbus_fireworks_lny` set to `on`.
- **Checks:** a show on each of the two days in English and in Chinese, with red and gold sparks.
  None in Malay or Tamil, none on the third day, none with its switch off. The switch is hidden
  in Malay and Tamil. The greeting follows the same rules.

## National Day

Fireworks on Singapore's National Day, 9 August, every year, in every language.

- **The day:** 9 August, 00:00 to 23:59 by the device's local date, as with the other days.
- **Shows:** as on 1 January, with the same triggers, behaviour and limits.
- **Red and white,** the flag's colours: red `#ef3340` and bright red `#ff4d4d` in about half the
  bursts, and white `#ffffff` in the other half. The inner ring is always white.
- **Greeting:** "Happy National Day, Sam!" (`greet.nationalDay`, "Happy National Day"). In Chinese
  国庆日快乐, in Malay Selamat Hari Kebangsaan, in Tamil இனிய தேசிய தின வாழ்த்துகள். It shows
  whether or not the fireworks are on. A birthday wins.
- **Its own switch:** `sgbus_fireworks_ndp`, where missing means on and `off` means off.
  - Settings, **You**, right after Lunar New Year fireworks: **National Day fireworks**, On and
    Off (`data-fireworks-ndp`).
  - The note says "Red and white fireworks each time you open the app on National Day, 9 August."
  - Words: `settings.fireworks_ndp`, `settings.fireworks_ndp_note` and `settings.short.fireworks_ndp`
    ("National Day").
  - Synced as `fireworks.ndp`.
  - Under automation it only plays with `sgbus_fireworks_ndp` set to `on`.
- **Checks:** a show on 9 August in every language, with red and white sparks. None on 8 or
  10 August, none with its switch off. The greeting shows on the day.

## Diwali

Fireworks on Deepavali and its eve, for those using the app in English or Tamil.

- **The days:** Deepavali (Singapore's public holiday) and the day before it, by the device's local
  date, as the other days. The days are kept in a table in `fireworks.js`, `fireworks.dart` and
  Android's `SeasonIcon.java`, in step, through 2040. Add the years after that before 2040 ends.
  - 2026-11-08, 2027-10-28 (both MOM's), 2028-10-17, 2029-11-05, 2030-10-26
  - 2031-11-14, 2032-11-02, 2033-10-22, 2034-11-11, 2035-10-31
  - 2036-10-19, 2037-11-07, 2038-10-27, 2039-10-17, 2040-11-04
  - Singapore follows the Tamil observance, which is sometimes a day before North India's Lakshmi
    Puja. The years after 2027 are calendar-based: check each against MOM's list when it's
    published, and correct the three tables together.
  - When Deepavali falls on a Sunday, the Monday in lieu (2026-11-09) is not a show day.
- **Only in English or Tamil:** `en` or `ta`. In Chinese or Malay there are no Diwali fireworks,
  greeting or icon, and its switch is hidden.
- **Shows:** as on 1 January, with the same triggers, stopping, reduce motion and limits, on both
  days.
- **Lamp colours:** saffron `#ff9933`, gold `#ffd166` and marigold `#ffb703`, with magenta
  `#e0218a` now and then (one burst in eight). The inner ring is always gold.
- **Greeting:** "Happy Diwali, Sam! 🪔" (`greet.diwali`, "Happy Diwali"; the 🪔 is added after the
  greeting, and the name as the other greetings have it). Without a name, "Happy Diwali! 🪔". In
  Tamil இனிய தீபாவளி நல்வாழ்த்துகள். On both days, whether or not the fireworks are on. A
  birthday wins.
- **Its own switch:** `sgbus_fireworks_diwali`, where missing means on and `off` means off.
  - Settings, **You**, right after National Day fireworks: **Diwali fireworks**, On and Off
    (`data-fireworks-diwali`), shown only in English or Tamil.
  - The note says "Gold and saffron fireworks each time you open the app on Deepavali and its eve."
  - Words: `settings.fireworks_diwali`, `settings.fireworks_diwali_note` and
    `settings.short.fireworks_diwali` ("Diwali").
  - Synced as `fireworks.diwali`.
  - Under automation it only plays with `sgbus_fireworks_diwali` set to `on`.
- **Checks:** a show on each of the two days in English and Tamil, with warm sparks. None in Chinese
  or Malay, none on the day after or two days before, none with its switch off. The switch is hidden
  in Chinese and Malay. The greeting follows the same rules.
