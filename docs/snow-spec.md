# Snow

Snowflakes fall over the app every year from 1 December to New Year's Day. They're on unless
turned off in Settings. The website, the Android app and the desktop app do the same, in step:
`main-site/js/snow.js` and `flutter/lib/widgets/snow.dart`. The bot and the command line have none.

## When

- In season from 1 December 00:00 to 1 January 23:59, Singapore time, every year. The site reads
  Singapore's date as `js/when.js` does, and the app from `When.now()`.
- It's checked when the app opens, when it comes back to the front, and once a minute. The snow
  starts and stops by itself as the season starts and ends.

## The setting

- `sgbus_snow`: missing means on, `off` means off. Settings, **You**, right after Birthday
  confetti: **Snow**, On and Off (`data-snow="on|off"` on the site, a `Choice` in the app). The
  note says "Snowflakes fall over the app from 1 December to New Year's Day." The words are
  `settings.snow` ("Snow") and `settings.snow_note`, and the short label is `settings.short.snow`.
- Synced as the `snow` setting (`js/sync.js` and `lib/features/sync/sync.dart`), on or off,
  starting on.
- Turning it off stops the snow at once, and turning it on starts it at once when in season.
- **Under automation** (`navigator.webdriver` on the site, `FLUTTER_TEST` in the app), it only
  snows when `sgbus_snow` is set to `on` itself. Otherwise every browser test, widget test and
  screenshot taken in December would have snow, and a widget test's settle would never end.

## The look

As in the reference screenshots (a chat app and a language app, December 2026):

- About three in four are soft round dots, 3 to 7 px across. The rest are six-armed flakes, 9 to
  16 px across, of thin lines with a short branch near each tip.
- Colour: a pale sky blue in light looks (`#9fd8f5`), and white in dark ones. Each flake has its
  own opacity, 0.55 to 0.9, a little lower for the small far ones.
- It sits over everything, modals and sheets too, and never takes a tap. Taps and scrolls go
  straight through it, it's hidden from screen readers, and it's never focused.

## The motion

- Bigger flakes are nearer, so they fall faster: 18 to 55 px a second by size. Each sways
  sideways on its own sine wave, 6 to 18 px wide, every 3 to 7 seconds. The six-armed ones turn
  slowly, up to 20° a second either way.
- A flake that falls off the bottom comes back above the top at a new random x.
- Movement is by the time since the last frame, capped at 50 ms, so a dropped frame never makes
  the snow jump.
- How many: one for each 9,000 px² of the window (CSS px on the site, logical px in the app),
  at least 12 and at most 80. A phone gets about 40.
- **Reduce motion** (`prefers-reduced-motion: reduce` on the site, `MediaQuery.disableAnimations`
  in the app): a third as many flakes, falling at 40% speed, with no sway and no turning, drawn
  20 times a second.

## Keeping it light

- **Site:** one `<canvas class="snow">`, fixed over the viewport, `pointer-events: none`,
  `aria-hidden`, with a z-index above every modal. Its pixel ratio is capped at 2. Each flake shape
  and size is drawn once to a small offscreen canvas (a sprite) and copied with `drawImage` each
  frame, so there are no paths per frame. One `requestAnimationFrame` loop paces itself to 60
  frames a second, or 20 with reduce motion. It stops entirely while the page is hidden, and
  resizes only on window resize.
- **App:** one `CustomPaint` under `IgnorePointer`, `ExcludeSemantics` and a `RepaintBoundary`,
  driven by one `Ticker` that marks only the painter for repaint (a `Listenable`), with no
  widget rebuilt per frame. The six-armed flake is a `Path` built once per size and drawn
  translated and rotated, and the dots are `drawCircle`. The ticker stops while the app is in
  the background or hidden (`AppLifecycleState` paused, hidden or detached; a desktop window
  that only lost focus keeps its snow) and out of season. It's mounted once, over every screen,
  in `MaterialApp.builder` (`lib/app/app.dart`), outside the bug report's screenshot.
- **Slow devices:** for the first 3 seconds the frame times are watched. If the average is above
  28 ms (fewer than about 35 frames a second), the flakes are halved once, and that holds for the
  visit.

## Checks

- Site: `scripts/snow-test.cjs` (Playwright). In season it snows, with taps going through it. It
  stops out of season, with the setting off, under webdriver with no `on`, and while hidden. Reduce
  motion gives fewer flakes. It runs without page errors.
- App: `test/snow_test.dart`. Season edges, the setting, `FLUTTER_TEST` without `on`, taps going
  through, reduce motion's count, and the ticker stopping when off.

## Christmas

On 24 and 25 December the snow keeps falling as usual, and Christmas adds a greeting and an app icon of its own, with its own switch (`docs/christmas-spec.md`).
