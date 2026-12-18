# Christmas

On Christmas Eve and Christmas Day the greeting wishes you a merry Christmas, and the app's icon
wears Christmas. For every language. There are no fireworks, and the snow (`docs/snow-spec.md`)
keeps falling as usual. The website, the Android app and the desktop app work the same way:
`main-site/js/snow.js` (`isChristmas`, `christmasToday`), `flutter/lib/widgets/christmas.dart` and
Android's `SeasonIcon.java` are kept in step.

## When

- **The days:** 24 and 25 December, 00:00 to 23:59, by the device's local date, as the fireworks'
  days. Not Singapore's.

## The greeting

- "Merry Christmas, Sam! 🎄" (`greet.christmas`, "Merry Christmas"; the 🎄 is added after the
  greeting). Without a name, "Merry Christmas! 🎄".
- In Chinese 圣诞快乐, in Malay Selamat Hari Krismas, in Tamil இனிய கிறிஸ்துமஸ் வாழ்த்துகள்.
- A birthday's greeting wins. With the switch off, the usual greeting shows.

## The switch

- `sgbus_christmas`: missing means on, `off` means off.
- Settings, **You**, right after Snow: **Christmas**, On and Off (`data-christmas="on|off"` on the
  site, a `Choice` in the app). The note says "A Christmas icon and greeting on 24 and 25 December."
- Words: `settings.christmas`, `settings.christmas_note` and `settings.short.christmas`
  ("Christmas").
- Synced as the `christmas` setting, on or off, starting on.
- Turning it off takes the greeting and the icon away at once. The snow's own switch is separate.
- **Under automation** (`navigator.webdriver`, `FLUTTER_TEST`), it only counts as on with
  `sgbus_christmas` set to `on` itself, as the snow does.

## The icon

A `christmas` seasonal icon (`docs/season-icon-spec.md`): the bus face in a Santa hat on a snowy
evening sky. It's picked after a fireworks day and before the snow's icon. With the switch off, the
snow's icon shows if it's snowing.

## Checks

- Site: `scripts/fireworks-test.cjs` (section 10) and `scripts/season-icon-test.cjs`.
- App: `test/fireworks_test.dart` and `test/season_icon_test.dart`.
- The greeting and the icon on 24 and 25 December in every language, not on the 23rd or 26th, not
  with the switch off, and not under automation without `on`. The snow still falls.
