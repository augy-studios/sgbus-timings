# SG Bus Timings: notes for Claude

The root `README.md` says what the project is, and each part's README has the full steps. This file
is the short list to know before changing anything.

The project is Augy's (`augyteo`). Decisions on features, releases and what goes into `main` are
his: ask, don't assume.

## This file

- **It's the source of truth for this repo.** Every session and every agent reads it first. Don't
  re-explore what it already says. Brief agents with it, so they don't have to.
- **Keep it true.** When a change makes anything here wrong, fix this file in the same commit: a
  new command, a moved folder, a new rule.
- **Keep it short.** Every session pays for every line. Put the full steps in the READMEs and point
  to them from here.

## Never

- Never read, write, print or commit a `.env` or `.env.local` file. The variable names are in
  `main-site/.env.example` and `telegram-bot/.env.example`; ask the owner to run anything that needs
  the real values.
- Never open, commit or upload the Android signing files (`flutter/android.keystore`,
  `flutter/keystore.properties`), `google-services.json` or the Firebase service account.
- Never open or commit the bot's database (`telegram-bot/data/bot.db`: users' chat IDs, names,
  birthdays and private calendar links) or its session files (`*.session`). A bot test run
  without its own `DB_PATH` can write into it: see *Tests and CI*.
- This repo is public. No tokens, keys, chat IDs or anyone's personal data in code, commits, docs,
  test fixtures or screenshots.
- Never run a second copy of the Telegram bot on the live bot's token.
- Never force-push.

## The parts

| Folder | What | Made with | Read first |
| --- | --- | --- | --- |
| `main-site/` | The website (a PWA, sgbus.uwuapps.org) and its API in `api/` | HTML, CSS and JavaScript, no framework or bundler; Vercel Functions | `main-site/README.md` |
| `flutter/` | The Android app and the desktop app (Windows, macOS, Linux) | Flutter 3.50.0, Java for Android's native parts (Kotlin only for Ask Gemini's AppFunctions) | `flutter/README.md` |
| `flutter/android/wear/` | The Wear OS watch app | Native Java, not Flutter | `flutter/android/wear/README.md` |
| `cli/` | `sgbus`, the command line for Linux and Windows | Node.js 18+, running the website's own scripts; `sgbus.exe` has Node inside | `cli/README.md`, `cli/windows/WINGET.md` |
| `telegram-bot/` | The bot, @sgbus_app, and its Mini App | Python 3.10+, Telethon, SQLite | `telegram-bot/README.md`, `SETUP.md` |
| `docs-site/` | The guide, guide.sgbus.uwuapps.org | Markdown and `build.mjs` | `docs-site/README.md` |
| `migrations/` | The website's Supabase SQL | | the file headers |
| `scripts/` | Checks and tests, and the scripts that make the vendored data | | `main-site/README.md`, "Checks" |
| `release/`, `announcement/` | Each version's CLI files, release notes and announcements | | `release/README.md` |
| `docs/` | Specs for the apps' parts (`android-app-spec.md` is the old Capacitor one) | | |

**The website is the spec.** The apps, the bot and the command line follow it feature for feature.
When porting, keep its storage keys, words and API calls (`flutter/PORTING.md`).

## One version everywhere

Every app shares one version number. Raise it in all three places together, or the builds stop:

- `version:` in `flutter/pubspec.yaml`: the name, then `+` and a versionCode that is always higher
  than the last (phones won't take it as an update otherwise).
- `appVersion` in `flutter/lib/app/version.dart` (`flutter/test/desktop/version_test.dart` checks
  it matches).
- `version` in `cli/package.json` (`cli/build.mjs` stops if it differs).

## Website (`main-site/`)

- **Run it:** from `main-site/`, `npm install`, then `vercel dev`, which runs the API too. The owner
  puts `LTA_ACCOUNT_KEY` in `.env.local`.
- One plain script per feature in `js/`, loaded by `<script>` tags; the shared Navigate engine is in
  `js/nav-core/`. The API is one Vercel Function per file in `api/`. Folders starting with `_` are
  helpers, not routes.
- **Service worker:** raise `VERSION` at the top of `sw.js` on every change to anything it serves,
  and add new files to its `ASSETS` list. Without the raise, nobody gets the update bar and the old
  cache keeps answering.
- **Liquid glass:** bars, trays, map controls, dropdowns and windows only; cards stay plain.
  `js/glass.js` lists what is glass; `liquid-glass.css`, `js/glass-page.js` and `js/glass-blobs.js` are copies of
  `docs/liquid-glass-spec.md`'s code, so don't edit them. The apps don't have it yet.
- **Words:** mark text in `index.html` with `data-i18n="key"` (or `data-i18n-title`,
  `-aria-label`, `-placeholder`, `-alt`), and in scripts with `tr('key', 'English')` or
  `I18n.t(…)`. Then, from the repo root, `node scripts/i18n-check.mjs --write`: it rewrites
  `main-site/i18n/en.json` and `WORDS_REV` in `js/i18n.js`, and says what each other language is
  missing. It only reads `index.html`, `script.js` and the scripts directly in `js/`, not
  `js/nav-core/`. Translations keep every `{placeholder}`, or the check fails. Then, from
  `flutter/`, `dart run tool/sync_i18n.dart`, so the app says the same.
  - Languages: English, Chinese (`zh-SG`), Malay (`ms`) and Tamil (`ta`). A missing translation
    falls back to English. The translations weren't made by native speakers.
- **Keep in step:** comments saying "in step with …" (the wording varies; search for it without
  regard to case) name code that must change together across the site, the API, the app and the
  bot. Search for them before changing shared logic. For example, the public holidays are in four
  places, and each year's go into all four: `js/when.js`, `js/nav-core/when.js`,
  `telegram-bot/src/when.py` and `flutter/lib/data/when.dart`. Each academic year's term dates go
  into `data/campus/config.json`.
- **Train times:** `api/trains.js` (a station) and `api/trains-all.js` (every station's usual
  day, for offline) read LTA's GTFS timetable and its disruption-only trip updates at run time
  (`api/_trains/`), never vendored. LTA has no live train times outside a disruption, so they're
  labelled timetable. `js/trains.js`, `flutter/lib/data/trains.dart` and
  `telegram-bot/src/trains.py` read them in step. `api/nav.js` marks a way's train among the
  day's last three from the same timetable (`api/_nav/last-trains.js`). Checks: `scripts/trains-test.mjs`, `.cjs` and
  `trains-a11y-test.cjs` (WCAG AA in light, dark and High contrast); the app's
  `test/trains_contrast_test.dart` (every look).
- **Crowd levels:** `api/crowd.js` (now) and `api/crowd-forecast.js` read LTA's platform crowd
  density for all 11 lines (`api/_crowd/lta.js`). `js/crowd.js`, `flutter/lib/data/crowd.dart` and
  `telegram-bot/src/crowd.py` show them in step. The Circle Line is a loop plus a Dhoby Ghaut–Stadium
  shuttle (`railSequences` in `js/nav-core/network.js`), and the change onto the shuttle is picked by
  crowd (`js/nav-core/crowd.js`, `shuttleChange` in `nav_core.dart`). Checks:
  `scripts/crowd-test.mjs`, `.cjs`, `bot-crowd-test.py`, the app's `test/crowd_test.dart`.
- **Lifts out of service:** `api/lifts.js` (and `lifts` in `api/service-alerts.js`) read LTA's
  FacilitiesMaintenance (`api/_lifts/lta.js`). `js/lifts.js`, `flutter/lib/data/lifts.dart` and
  `telegram-bot/src/lifts.py` show them in step: Explorer, Navigate (warning only) and Service
  Alerts. Service Alerts can notify of them too: every lift, or those at your favourite navs'
  stations (codes only sent; `api/_push/alerts.js`, `diffLifts`, in step with the bot's
  `service_alerts.py`). Checks: `scripts/lifts-test.mjs`, `lift-alerts-test.mjs`, `crowd-test.cjs`,
  `bot-crowd-test.py`, `bot-lift-alerts-test.py`, `test/lifts_test.dart`.
- **Skipped stops:** the stops LTA's bus messages say diverted buses skip (`docs/skipped-stops-spec.md`): `busSkips`
  in `api/_push/alerts.js`, `skips` in `api/service-alerts.js`, and the planner keeps off them
  (`api/_nav/skips.js`). `js/skips.js` and `flutter/lib/data/skips.dart` show them in step: Explorer, a stop's
  timings, Service Alerts and a trip, which suggests another way (`skipWord`). Checks:
  `scripts/skipped-stops-test.mjs`, `.cjs`, the app's `test/skipped_stops_test.dart`.
- **Station names in other languages:** a station is found by its Chinese or Tamil name, its pinyin or
  its Tamil in Latin letters, and so are the stops named after it ("Bedok Stn Exit B"); the app's
  language ranks first and shows first, with the English beside it (`StationSearch.match`, `named`,
  `stopsNamed`, `combine`, `display` in `js/station-search.js`, which `/api/places`, the command line and
  the web terminal run too). `flutter/lib/data/stations.dart` and `search.dart`, and the bot's
  `stations.py` and `bus_stops.py` (the user's Telegram language), in step. Checks:
  `scripts/search-multilingual-test.cjs` and `.mjs`, `bot-search-multilingual-test.py`, the app's
  `test/search_multilingual_test.dart`.
- **Typos in a search:** when nothing matches, what was probably meant is searched for and a line says so
  (`docs/search-typos-spec.md`): English and Malay by spelling (`js/spelling.js`), Chinese by sound (欲狼 for
  裕廊: `bySound` in `js/station-search.js`, from `say` in `rail-stations.json`, made by
  `vendor-rail-names.mjs --say`). The app's `lib/data/spelling.dart` and `stations.dart`, and the bot's
  `spelling.py` and `stations.py`, in step. Checks: `scripts/search-typos-test.mjs` and `.cjs`,
  `bot-search-typos-test.py`, the app's `test/search_typos_test.dart`.
- **Explorer's arrows** round a card, to the stops and stations next door: `js/map-hop.js` and
  `flutter/lib/features/map/map_hop.dart`, in step (stations from `rail.json`'s links, stops from the
  bus routes, shuttles from `Campus.neighbours`). Checks: `scripts/explorer-hop-test.cjs`, the app's
  `test/map_hop_test.dart`.
- **A bus's route on Explorer** (`docs/explorer-bus-route-spec.md`): its road, stops and live buses, from
  Explorer's Bus route button, a pill on a stop's card, Show on map and `#busmap/<bus>[/<dir>]` links (the
  bot's button): `js/map-route.js` and `flutter/lib/features/map/map_route.dart`, in step. LTA gives a bus's
  place only in the arrivals at a stop ahead, so it asks back along the route, at most 10 requests a round.
  LTA writes express buses with a small e (10e): look a typed one up with `BusNet.spelled`. Checks:
  `scripts/map-route-test.cjs`, `bot-route-map-test.py`, the app's `test/map_route_test.dart`.
- **Offline map:** Explorer's sheet saves Singapore's map from OpenFreeMap, or uwuMaps' Malaysia,
  Singapore and Brunei pack, the whole of it, about 540 MB, from its `offline-packs` release: the
  PMTiles basemap the map draws, then Overture's buildings and uwuMaps' routing and search data
  (each an archive in the release's `malaysia.json`). The site fetches every part through
  `api/mappack.js` (GitHub sends no CORS headers), and `sw.js` reads the basemap offline
  (`js/pmtiles-lite.js`). The apps fetch it from GitHub (`flutter/lib/features/map/map_pack.dart`):
  Android draws it with `pmtiles://file://`, and the desktop's map server reads it (`pmtiles.dart`).
  Checks: `scripts/map-pack-test.cjs`, the app's `test/map_pack_test.dart` and `pmtiles_test.dart`.
- **Preferred stops:** a place's stops (`sgbus_place_stops`, by its point; the bot's
  `saved_places.stops`) go to `api/nav.js` as `pfrom`/`pto`, and the planner adds the best way
  through one (`withPreferred` in `js/nav-core/router.js` and `nav_core.dart`), tagged Your stop.
  Synced as the `stops` arrangement; a place's buses as `buses`, Settings' Preferred buses as
  the `nav.buses` setting. Checks: `nav-preferred-stops-test.mjs`,
  `place-stops-test.cjs`, `cli-place-stops-test.mjs`, `bot-place-stops-test.py`, the app's
  `test/place_stops_test.dart` and `nav_core_test.dart`.
- **Routines' stop picker:** Add a routine's stop (and its pencil) is a search (the main search's own
  `matchStops`/`StopSearch.match`), stops near you (only if location is already allowed), recent stops
  (`sgbus_recents`, last eight) and favourites, then the stop's buses to tick, an edit keeping the buses
  that also call at the new stop: `js/reminders.js`, the app's `features/reminders/stop_picker.dart`, the
  bot's `handlers/addroutine.py` (📍 Nearby; it keeps no recents) and `routine edit --stop` in both
  command-line cores, in step. Checks: `scripts/routines-stop-picker-test.cjs`, `bot-routine-stop-test.py`,
  the app's `test/routines_stop_picker_test.dart`.
- **Sync's relay:** a guest that can't reach the other device directly tries once more through
  Cloudflare's relay, with keys from `api/turn.js` (`docs/CFTURN-p2p-spec.md`). `js/p2p.js` and
  `js/sync.js`, and the app's `lib/sync/peer.dart` and `features/sync/sync.dart`, in step. The
  page never holds a relay URL or key. Checks: `scripts/turn-test.mjs`, `sync-relay-test.cjs`.
- **Setup pages:** the first open's six steps, for someone new and once for everyone updating
  (`docs/setup-spec.md`): `js/setup.js` with `js/first-run.js`, and the app's
  `lib/features/setup/setup.dart`, in step. A browser test that isn't about them seeds
  `sgbus_setup: 'done'` beside `sgbus_first_run: 'done'`. Checks: `scripts/setup-test.cjs`, the
  app's `test/setup_test.dart`.
- **Snow and fireworks:** snow from 1 December to New Year's Day, fireworks on New Year's Day
  (local time), over everything: `js/snow.js` and `js/fireworks.js`, the app's
  `lib/widgets/snow.dart` and `fireworks.dart`, in step (`docs/snow-spec.md`,
  `docs/fireworks-spec.md`). Under automation (webdriver, `FLUTTER_TEST`) neither runs unless
  `sgbus_snow` or `sgbus_fireworks` is set to `on`. Checks: `scripts/snow-test.cjs`,
  `fireworks-test.cjs`, the app's `test/snow_test.dart` and `fireworks_test.dart`.
  Fireworks also go off on Lunar New Year (English and Chinese), National Day and Deepavali and its eve
  (English and Tamil; its date table is in `fireworks.js`, `fireworks.dart` and `SeasonIcon.java`), and
  Christmas (24 and 25 December, `docs/christmas-spec.md`: `js/snow.js`, `lib/widgets/christmas.dart`) adds a
  greeting and icon, no fireworks.
  The seasonal app icon follows them in step (`docs/season-icon-spec.md`): `js/season-icon.js`,
  `lib/widgets/season_icon.dart`, Android's `SeasonIcon.java` (launcher aliases); `scripts/season-icons.py`
  makes the PNGs. Checks: `scripts/season-icon-test.cjs`, `test/season_icon_test.dart`.
- **Mini games:** eleven short games that pay uwuCoins (25 a round at most, no daily cap), in Settings ›
  Help and extras and on the uwuCoins page (`docs/mini-games-spec.md`): `js/games.js` and a script a
  game, `js/game-<id>.js`, loaded as it opens; the app's `lib/data/mini_games.dart` and
  `lib/features/games/`, in step, game for game. Best scores sync as the kind `games`. A Settings view
  inside another is `data-settings-parent`, and a step further in is `group/inner` (`settingsView`,
  `Steps.sub`'s `deeper`). Live Wire's, Flow's and Queens' makers keep only puzzles their solver finds
  one way through. Checks: `scripts/games-test.cjs`, the app's `test/games_test.dart` and
  `test/game_<id>_test.dart`.
- **Fares:** PTC's distance fare tables are in `js/ways.js`, `flutter/lib/features/nav/ways.dart`
  and `telegram-bot/src/ways.py`. Update all three at each fare review.
- **Vendored data** is made by scripts, never edited by hand. Run them from the repo root:
  - `data/rail.json`, and `rail-stations.json`, which the bot shares (`scripts/vendor-rail.mjs`);
  - the stations' Chinese and Tamil names, with pinyin and the Tamil in Latin letters, in `data/rail-names.json`
    and put onto those three files (`scripts/vendor-rail-names.mjs`, from LTA DataMall and Wikipedia's lists;
    `vendor-rail.mjs` keeps them when it remakes the files);
  - `data/rail-tracks.json` (`scripts/vendor-rail-tracks.mjs`);
  - `data/campus/roads.json` (`scripts/shuttle-roads.mjs`; run it again when a route's stops
    change);
  - the bot's `planning_areas.json` (`scripts/vendor-planning-areas.mjs`);
  - the icons a place or list can wear, `js/place-icons.js` and the app's
    `lib/data/place_icons_data.dart`, from Lucide and Tabler (`tb-` names), with animals from IconOven, Lucide Lab and UIX (`ov-`, `lb-`, `ux-`) and Wildicons' filled pixel ones (`wi-`) (`scripts/vendor-place-icons.mjs`). The app draws
    their path data itself (`lib/widgets/place_icon.dart`), so both look the same.
- **Database:** Supabase, reached only from the API. `migrations/` holds numbered SQL files that
  the owner runs by hand in Supabase's SQL editor. Never edit one once written: add the next number.
- **Settings:** the API's environment variables are set in Vercel by the owner. Keys that are only
  for the server never go into the page.
- **Privacy policy:** `privacy.html`, at `/privacy` (Google Play links to it). When what an app
  keeps or sends changes, or the Android app asks for a new permission, change it, its date and the
  guide's `help/privacy.md` together (`scripts/privacy-tray-test.mjs` fails on an unexplained
  permission). Then, from `flutter/`, `dart run tool/sync_i18n.dart`: the app draws its own copy
  (`privacy_screen.dart`), as Android hands the site's links back to it.

## Apps (`flutter/`)

- **Flutter 3.50.0**, as CI pins it. Older Flutters can't get the desktop packages.
- Import `package:material_ui/material_ui.dart`, never `package:flutter/material.dart` (Flutter 3.50
  moved Material out; Cupertino is `cupertino_ui`).
- One `lib/main.dart` serves phone and desktop. Desktop-only code lives in `lib/desktop/`. Shared
  screens never import it: they ask `Native.has('desktop')`. A new screen goes in
  `lib/features/` and is registered in `lib/features/registry.dart`.
- **Commands,** from `flutter/`: `flutter pub get`, `flutter analyze --no-fatal-infos`, `flutter
  run` (add `-d windows`, `-d macos` or `-d linux` for the desktop app).
- **Tests:** leave out `test/shots/` unless you mean to retake the guide's screenshots. In bash:
  `flutter test test/desktop test/*_test.dart`. The shots redraw the committed PNGs in
  `docs-site/public/screenshots/android/` and `desktop/`. If they ran by accident, restore those
  two folders with `git checkout --` and delete any new PNGs there. Take the desktop set on
  Windows, as the committed one was (`docs-site/README.md`).
- **The app's own words** are in `assets/i18n_app/<language>.json`. Every key goes into all four
  languages. `test/i18n_test.dart` checks that, and that every `tr('key'` exists and the app has the
  site's words. A failing `flutter test` stops the release workflow building any desktop installer.
- **APK:** `powershell -ExecutionPolicy Bypass -File flutter\build-apk.ps1` (the `-Aab` switch makes
  the Play bundles: the phone's, and the watch's `-watch.aab`, both in the same release on the same
  track, `flutter/PLAY-WEAR.md`). The watch's versionCode is the phone's plus 100000. It needs the signing key, which isn't in git. The `.aab` and the
  `-mapping.txt` files (the phone's, and the watch's `-watch-mapping.txt`) never go on a GitHub release.
- **Check anything native on a release build:** R8 only shrinks release builds, so a debug build
  hides what it breaks. Anything found by reflection outside the plugins needs a rule in
  `android/app/proguard-rules.pro` (the watch's in `android/wear/proguard-rules.pro`), and one of
  the app's resources looked up by name a line in `res/raw/keep.xml`.
- **Android's bars:** every screen runs under them. A new native one calls `EdgeToEdge.java`, never
  androidx's, whose calls Google Play warns of, and keeps clear of the bars by the window's insets.
- **Desktop installers:** never change their names, ids, registry keys, the `.msi` UpgradeCode or
  the settings folders (such as `%APPDATA%\SG Bus Timings`). They're the old Electron app's, and
  changing them stops old copies updating or loses people's settings
  (`flutter/installers/README.md`). Every release needs its `latest*.yml` files, or no desktop copy
  can see the new version.
- Flutter can't cross-build: each system builds its own installers, which is why CI does them.

## Telegram bot (`telegram-bot/`)

- **Run it:** from `telegram-bot/`, a virtual environment, `pip install -r requirements.txt`, then
  `python -m src.main`. The live bot runs on a server in `tmux` and is updated by hand
  (`SETUP.md`).
- The database's tables are made in `src/db.py`; new columns are added there with an
  `ALTER TABLE` check. There's no migration tool.
- A leftover `data/bot.session` makes Telethon ignore a new bot token (`MIGRATION.md`).
- Cards are HTML widgets sent through the Bot API, to private chats only.

## Command line (`cli/`)

- `node cli/build.mjs` builds `sgbus`, the `.deb` and the Windows zip in `cli/dist/`, and copies
  them into `release/<version>/`, where they're committed. It works on Windows too.
- `node cli/build-exe.mjs` then builds `sgbus.exe` (Node's single executable, downloading
  `node.exe`) and winget's manifests (`UwuApps.SGBus`). `sgbus.exe` is release-only, never
  committed. Each release's manifests go to microsoft/winget-pkgs (`cli/windows/WINGET.md`).
- Don't run either for a version that's already released: they rewrite its committed files.
- Its commands are the website's (`main-site/js/sgbus-core.js` and the scripts it loads), so a
  change there changes the command line and the web terminal too. The app's terminal is a Dart
  port of it (`flutter/lib/features/terminal/core.dart`): keep the two in step, command for
  command.
- Every list a command prints is numbered and handed to `offer()` with what each number runs,
  in both cores: that's what the command line's selector, a bare number, `pick N` and the web and
  app terminals' tappable lines use. A new list needs both.

## Guide (`docs-site/`)

- From `docs-site/`: `npm run dev` (port 4321) or `npm run build`. Every page must be listed in
  `content/SUMMARY.md`, and a broken link or heading anchor fails the build.
- Screenshots: `docs-site/README.md`, "Screenshots". Each has a lossless JPEG XL beside it, served
  first in a `<picture>`: after new or changed screenshots, `node jxl.mjs` from `docs-site/` (needs
  libjxl's `cjxl`), and commit the `.jxl` files with `screenshots/jxl.json`.

## Tests and CI

- No one command runs everything:
  - Website: the checks listed in `main-site/README.md`, "Checks", run from the repo root as
    `node scripts/<name>`. The `.cjs` ones need Playwright with Chrome, installed outside the repo.
  - Apps: as above.
  - Bot: `python3 scripts/bot-<name>-test.py` from the repo root. They fake Telegram and the site,
    and some need Node. Each makes its own throwaway database but `bot-saved-navs-test.py`:
    set `DB_PATH` (and the dummy values in its header) yourself, or it writes into the real
    `data/bot.db`.
- **CI doesn't check `main` or pull requests.** `build-desktop.yml` runs `flutter test`, then builds
  the desktop installers, the CLI and the apt repository. It runs when a release is published, or by
  hand: with a `release_tag` the files go onto that release; left empty, they stay on the run for
  30 days. `desktop-check.yml` only watches the old `desktop-flutter-rewrite` branch. So run the
  tests for what you changed before you push.

## Releases

Follow `release/README.md` step by step: its notes format, title and checks matter, because the
Android app's update page reads the notes. In short:

1. Raise the version in the three places.
2. Write the notes in `announcement/release-notes-<version>.md`, and add them to
   `main-site/PATCHNOTES.md`. Beside them, the announcement post (`announcement-<version>.md`)
   and, when Android gets the version, the Play Console notes in all four languages
   (`play-release-notes-<version>.md`). Copy the shape of the last of each.
3. Commit and push, and let the website deploy before sharing the release.
4. Publish a GitHub release tagged `android-v<version>`, targeting `main`. The Android app's
   updater finds releases by that prefix.
5. Attach the APKs before you publish.
6. Within the hour, check that the Actions run is green and the assets are complete.

The `.aab` and `-mapping.txt` are committed in `release/<version>/` (no file over GitHub's 100 MB
limit). The APKs from 2.4.1 and the desktop installers only go on the release (`.gitignore`).

## Git

- **`main` deploys:** the website and the guide go live on Vercel from it, and every pushed branch
  gets a preview. Ask before pushing to `main`.
- Commit subjects are plain English in sentence case, often with the area first: "Desktop: …",
  "Android: …", "Guide: …", "Docs: …", "CI: …", "Navigate: …". Releases are "Release X.Y.Z: <headline>".
  Add a bullet list in the body when there's more to say.

## Writing

- Docs, notes and the apps' words are in plain English with British spelling (colour,
  favourites), in short sentences.
- When a README and the code disagree, the code is right. Fix the README in the same change.
