# Seasonal app icon

The app's icon wears the season the app is in: snowflakes while it snows, fireworks on a
fireworks day, a Santa hat at Christmas. Static, never animated. Done as SG PSI does its live icon (`LiveIcon.java` there).

## The icons

Six, drawn by `scripts/season-icons.py` from the bus face (`main-site/sgbusicon1.png`). Never edit
them by hand: change the script and run it again from the repo root.

| Kind | Look | When |
| --- | --- | --- |
| `snow` | Icy blue sky, flakes, snow on the roof and a drift at the wheels | It's snowing in the app |
| `newyear` | Night sky, gold, pink and sky-blue bursts | New Year's Day's fireworks |
| `lunar` | Red sky, gold bursts | Lunar New Year's fireworks |
| `national` | Night sky, red and white bursts | National Day's fireworks |
| `diwali` | Warm night sky, glowing diyas and gold bursts | Deepavali's and its eve's fireworks |
| `christmas` | Snowy evening sky, the bus in a Santa hat | Christmas Eve and Day (`docs/christmas-spec.md`) |

Files: `flutter/android/app/src/main/res/mipmap-*/ic_launcher_<kind>.png`,
`flutter/assets/season/<kind>.png` (512 px), `main-site/images/season/<kind>.png` (512 px) and
`<kind>-64.png` (the tab's icon).

## Which one

The same rules as the snow and the fireworks (`docs/snow-spec.md`, `docs/fireworks-spec.md`), in
step in `js/season-icon.js`, `flutter/lib/widgets/season_icon.dart` and `SeasonIcon.java`:

1. A fireworks day whose switch is on and whose language gets it (Lunar New Year only in English
   or Chinese, Diwali only in English or Tamil) wears that day's fireworks. Local date. New Year's
   Day first, as the shows go: New Year's Day, Lunar New Year, National Day, Diwali.
2. Otherwise, on 24 and 25 December (local date) with Christmas's switch on: `christmas`.
3. Otherwise, in snow's season (1 December to 1 January, Singapore's date) with Snow on: `snow`.
   On New Year's Day with its fireworks off, it's still `snow`, as the snow still falls.
4. Otherwise the usual icon.

Reduce motion makes no difference: the icon doesn't move. Under automation (webdriver,
`FLUTTER_TEST`) the switches count as off unless set to `on`, as they do for the snow and fireworks.

## The switch

**Seasonal app icon**, On (the default) or Off, in Settings → You, after the fireworks' switches.
Key `sgbus_season_icon` (missing is on, `off` is off). Kept on the device, not synced: it's about
this device's icon. Off, every icon is the usual one. Turning off Snow, Christmas or a day's fireworks also
takes that icon away, as there's nothing to match.

## Where it shows

- **Android's launcher icon.** One `activity-alias` per icon in the manifest, each the launcher
  entry for `.MainActivity` with the app shortcuts: `.IconDefault` (enabled), `.IconSnow`,
  `.IconNewYear`, `.IconLunar`, `.IconNational`, `.IconDiwali` and `.IconChristmas` (disabled). `SeasonIcon.java` enables the one
  wanted first, then disables the others, with `DONT_KILL_APP`.
  - It switches only while the app is off screen (`MainActivity`'s `onStop`), never while it's
    open, because some launchers close an app whose launcher entry changes. Nor while a trip or a
    Get Off Alert is running.
  - A WorkManager job (`SeasonIconWorker`, about every 3 hours) keeps it right when the app isn't
    opened: the season starting, a day ending.
  - Its rules read the app's settings from Flutter's preferences (`flutter.ls.<key>`).
  - After a switch the place shortcuts are published again (`PlaceShortcuts`).
  - On first switch some launchers move the home screen's icon or drop it to the app list. The
    guide says so.
- **The app's own icon** beside the greeting on Glance and Bus timings (`greeting.dart`), on
  Android and desktop. The desktop's splash too.
- **The website:** the tab's icon and the logo beside the greeting. An installed web app's own
  icon is fixed by the browser and can't change.

The desktop's taskbar, Dock and tray icons stay as they are.

## Not possible

Launcher icons can't animate on Android, and the Play Store's icon is one fixed picture for
everyone. An installed web app's icon doesn't change once installed.

## Checks

`scripts/season-icon-test.cjs` and the app's `test/season_icon_test.dart`: which icon on each day,
the switch, the language gate, the tab's icon and logo following the setting.
