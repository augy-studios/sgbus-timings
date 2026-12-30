# SG Bus Timings Guide

How to use the [web app](../main-site/), the [Android app](../flutter/), the [Windows, Mac and Linux app](../flutter/) and the
[Telegram bot](../telegram-bot/),
at [guide.sgbus.uwuapps.org](https://guide.sgbus.uwuapps.org).

Laid out like GitBook (sidebar, page, "On this page", previous and next, search
on Ctrl K or `/`) and themed per `uwuapps-theme.md`: seven brand colours, light,
dark and time-based modes, Jua, glass surfaces, no emoji, no em dashes.

## Writing pages

- Pages are Markdown in `content/`, each starting with front matter:

  ```markdown
  ---
  title: Plan a route
  description: One sentence, shown under the title and in search results.
  ---
  ```

- `content/SUMMARY.md` sets the sidebar groups and page order, the GitBook way.
  A page missing from it fails the build.
- Link between pages with relative `.md` paths, anchors included:
  `[sync](../web/sync.md#if-it-will-not-connect)`. The build turns them into
  clean URLs, and fails on a link to a missing page or heading.
- Hints use GitHub's alert syntax: `> [!NOTE]`, `> [!TIP]`, `> [!WARNING]`.
- `secret: true` in the front matter makes a page secret. Secret pages need a
  group of their own in `SUMMARY.md` (Web app: secrets), hidden until the
  **Web app: advanced** heading in the sidebar is clicked three times in a row;
  three more hide it again. Hidden, a secret page opened by its link shows the
  404's words, search skips it, and it's never in the sitemap. Secret pages are
  paged among themselves, so no other page's Next leads to one.
- A top level numbered list is drawn as steps.
- Images go in `public/images/` and are linked as `/images/name.png`.

## Screenshots

The web app's screenshots (`public/screenshots/web/`) are taken at 3x with Playwright, from
this checkout's `main-site` with live data:

```sh
node screenshots/serve.cjs &          # main-site, with /api/* passed to sgbus.uwuapps.org
node screenshots/shots.cjs nav tabs   # the groups to take, or none for all of them
python3 screenshots/sizes.py nav-home-work,nav-tabs   # their width and height in the pages
```

Take the ones with live timings (`route-live`, `nav-live`, `install-tour`) in the day, while
buses run. Behind a proxy, start `serve.cjs` with `NODE_USE_ENV_PROXY=1`. Or, with no server to
start, `ROUTED=1 node screenshots/shots.cjs ...`: each page serves `main-site` through
Playwright's own routing, and `/api/*` from the live site.

21 November 2026's groups (`ux-nov`: Navigate's sort, live buses and fares, the trip bar's strip,
the trip's map; `ux-nov-settings`: Fare type, Preferred buses and a place's buses) are always
still, Kallang to a home by Aft Waterfront Waves, planned with this checkout's own router.

25 November 2026's `last-call` (a bus leg's Route on the map, with and without traffic, its stop's
timings for every bus straight to where you get off, and the trip bar's last call) is always
still, from made-up feeds around real rides from the route list. The trip's last call comes from
the page itself: its location stood in for and its clock moved on by hand, the bus ridden from
its first stop.

22 November 2026's `trains` (a station search's Train times, the station's window and a
Navigate ride's next trains) is always still; with `LTA_ACCOUNT_KEY` set its times come from this
checkout's `api/trains.js` and LTA's timetable, otherwise from the live site. `place-form` is the
place form in its own window.

27 November 2026's `events` (the IKEA shuttle's window, the home page and Theme in its colours,
its swatch locked and the wheel to win it after 31 December, and GTA VI's wheel after 14
December) and `coins-history` (History under the wheel, from a made-up log) are always still;
the shots after an event's day move the page's clock on.

1 December 2026's `crowd-lifts` (Explorer at Outram Park with its arrows, how crowded and a lift
out; a Navigate ride's crowd and lifts and the Dhoby Ghaut shuttle change; Service Alerts' Station
lifts and its choice) is always still: the crowds, forecast and lifts are made up, and the trains
are the live site's usual weekday (`/api/trains-all`). The app's `explorer-outram` is the same, from
`flutter/test/fixtures/` (`crowd`, `crowd-forecast`, `lifts`, `trains-outram`).

23 December 2026's `bus-route` (bus 14's whole route on Explorer, and a stop's card with a pill picked) and
`search-typos` are always still.

30 December 2026's `skips` (bus stops being skipped: `explorer-skipped`, `explorer-skipped-card` and
`timings-skipped`), `skips-trip` (`trip-skipped`), `new-stations` (`explorer-sungei-bedok`, its trains the live
site's usual weekday) and `timings-buttons` are always still. LTA's message is made up (`alertsAt`), and read by
this checkout's own `busSkips`. The app's are in `shots_test.dart`'s `skipped stops` (with `alerts-buses` and
`stop-skipped`) and `explorer-sungei-bedok`.

3 December 2026's groups (`places-icons`, with its Pets and farm, Pixel animals and Pixel plants tabs and a search, `alerts-tabs`, `stop-directions`, `waze`, `spoken`,
`shake`, `share-tip`) are always still. `recap` (Your trips' stats, the year's story on
its last page, tapped on to it, and that page as shared) runs on the page's own clock, as the story
plays: about 15 seconds. `search-tabs`, `terminal-picks` and `stats-image` (the picture Save
as image downloads) are still too; `trip-wait` (waiting at the stop, the bus's next times) stands
in for the page's location, clock and the bus's times, as `last-call` does. The app's are in
`guide_test.dart`'s `guide: december` (with `near-approximate`, Stops near me's note on approximate location, `trips-stories`, last year's and this year's story buttons on 5 December, `trips-stats-image`, `icon-pick-animals`, `icon-pick-pixel`, `icon-pick-plants`, `icon-pick-search` and `places-move`), `guide: search tabs` (with
`terminal-picks`) and `guide: last call and direct buses` (`trip-waiting`, `trip-timings`).

14 December 2026's `sync-relay` (Sync's Trying another route… and Connected through a relay) is
always still: the other device and the relay are stand-ins in the page, with no WebRTC. The app's
are `sync-another-route` and `sync-relay` in `guide_test.dart`.

15 December 2026's `search-close` (`recents-search` and `search-suggest-close`: the main search's
past searches and its suggestions, each with the X at its top right) is always still. The app's
are `search`, `search-recents` and `search-places` in `guide_test.dart`, now with theirs.

15 December 2026's `coins-no-egg` (the wheel once every Easter egg is found, its egg slice 80
uwuCoins and the note under it) and `setup` (the first open's six steps; `setup-places` and
`setup-you` too) are always still. Take `setup` with `LANG=en_GB.UTF-8`, so the birthday reads
14/03/2001 as in Singapore, not 03/14/2001. The app's are `coins-no-egg`, and `nav-johor` and
`nav-johor-way` (Bedok Mall to JB City Square, crossing at Woodlands) from
`flutter/test/fixtures/nav-johor.json`, which this checkout's own router planned over the live
stops and routes at `STILL_AT`.

15 December 2026's `trip-station` (a station on a trip's timeline opened as a sheet over the trip,
with Show on the map at its foot; `trip-station-sheet.png`) is always still: its trains, crowd,
lifts and doors are made up in the page, never live.

18 December 2026's `games` (Settings' Mini games: `settings-games-button`, `settings-games` and
`-dark`, each game mid-round as `game-<id>`, and `game-over`) is always still: each round is
seeded (`MiniGames.seed(7)`) and paused before its shot. Live Wire's are its third puzzle, half
joined, one for each kind (`game-livewire`, `-mix`, `-diagonal` and `-parts`; `_test.want` picks
the kind). Flow's and Queens' are their third puzzles, half done. The app's are `games`,
`games-dark` and `games-<id>`, in `guide_test.dart`'s `guide: mini games`.

19 December 2026's `christmas` (Christmas Day: the greeting, the Santa hat and the snow), `diwali` (Deepavali's fireworks, in dark mode as the sparks hardly show on a light page; the clock is moved to 28 October 2027), `feat-parts` and `feat-rides` (Achievements' feats opened), `search-multilingual` (`search-chinese` and `search-chinese-page`: 勿洛 in the main search, in English and in Chinese) and `nav-save-here` (the star with From as your location, and Favourites' "Near …", `favourites-nav-here.png`) are always still, and `settings-you` is retaken for its Christmas and Diwali switches. The flakes and bursts are random, so look at each one before keeping it. Routines' stop picker has no web shot: routines are only in the Android app.

15 December 2026's `coins-prestige` (the uwuCoins page after a Prestige) and `sync-eggs` (Sync's
Import tab with the other device's Easter eggs and feats, a stand-in device as for `sync-relay`)
are always still. The website asks Prestige's question in the browser's own box, which a
screenshot can't show, so only the app has `coins-prestige-ask`. The app's are `coins-prestige`,
`coins-prestige-ask`, `achievements-prestige` and `sync-eggs` (`SyncScreen`'s `eggs` preview).

17 December 2026's `snow`, `fireworks`, `fireworks-lny` and `fireworks-ndp` (the seasons, the page's
clock moved to each day) and `settings-you` (`settings-seasons.png`, their switches) are always still.
National Day's is in dark mode, as white sparks hardly show on a light page. The flakes and bursts
are random, so look at each one before keeping it. The app's have the same names in
`shots_test.dart`, and the desktop's `snow` and `alerts-buses` are at 3x.

18 December 2026's `tablet`, `tablet-portrait` and `foldable` (the Android app on a 10-inch tablet
either way up and a foldable opened out, with the rail and the detail pane) are the app's own
`adaptive_frame.dart` around the shell, at 3x: from `flutter/`, `flutter test
test/shots/tablet_shots_test.dart`. The Wear OS app is native, not Flutter, so its screens can't be
drawn this way.

19 December 2026's `christmas` and `diwali` (Glance on 25 December with the Santa-hat icon and snow, and on Deepavali with gold and saffron fireworks), `achievements-parts` (two feats opened to their lines and buses), `search-multilingual`, `search-pinyin` and `search-chinese` (a station by its Chinese name and pinyin, and with the app in Chinese) and `nav-save-here` (the star with From set to Your location) are always still. `season-icons` is made from `flutter/assets/season/` with Pillow, not by the shots, and `settings-seasons` and the desktop's `setup` are retaken. The Chinese shots need a Chinese font: the harness uses Windows' DengXian.

`STILL=1` takes any group still instead: the page's clock stopped on a Friday morning
(`STILL_AT`) and every stop's timings made up from its real routes, so a shot comes out the
same whenever it's taken. The help desk #13 groups (`near-me`, `bug-report`, `explorer-back`,
`campus`, `campus-ntu`, `campus-timings`, `sgh`, `map-save`), `bus-times` and 2.3.0's (`coins`,
`colours`, `shuttles`, `nav-shuttle`, `shuttle-setting`) and the secret pages' (`eggs`,
`secrets`, `console`) are always still, and so are 3 November 2026's (`nav-exits`,
`nav-save-stop`, `bug-whole`); `nav-shuttle`, `nav-exits` and `nav-save-stop` plan
with this checkout's own router, as the live site may not have the shuttles or the exits yet; the campus ones draw
the shuttles along their roads from the live site's `/api/road`. Explorer's offline 3D shot
(`explorer-offline-3d.png`) is the light zoom 16 view from
`SCALE=3 SHOTS=<folder> node ../scripts/map-save-3d-test.cjs`, the map saved and the
connection cut for real.

The Android app's (`public/screenshots/android/`, `android/` in `content/`) are drawn by
Flutter's own test renderer from fixed data, so they come out the same whenever they're
taken: from `flutter/`, `flutter test test/shots/`, or `SHOTS=stop,board flutter test
test/shots/` for only those. `shots_test.dart` has the pages, and `guide_test.dart` the
sheets and whatever needs the phone's own parts, with `Native.fake` standing in for them. The
wheel's egg and the History's emoji need Noto Color Emoji, which the harness loads from
`/usr/share/fonts/truetype/noto/` where it's there.

The desktop app's (`public/screenshots/desktop/`, `desktop/` in `content/`) come from the same
renderer, at 2x: from `flutter/`, `flutter test test/shots/desktop_shots_test.dart` (or
`SHOTS=window,menu flutter test test/shots/desktop_shots_test.dart`). Take them on
Windows, as the current set was: the window buttons are on the right, the shortcuts say Ctrl, and
the windows without a font of their own get Segoe UI (on a Mac the title bar has an empty space for
its traffic lights instead, and ⌘ shortcuts). `setup`, `setup-dark` and `setup-permissions` are the
setup pages over the main window, as the app opens them. What the system
draws (the tray and its menu, the Mac's menu bar, the Jump List, the Dock, notifications) can't
be drawn this way.

The command line's (`cli-*.png`, `web/linux-cli.md`) are its real output drawn as a terminal,
from the built file: `node ../cli/build.mjs`, then `node screenshots/cli-shots.cjs`. Shot names
after it take only those (`cli-pick.png`, the list's picker, is driven in a real terminal through
`script`). For a version already released, build in a copy of the repo instead, so its committed
files in `release/` aren't rewritten, and point `SGBUS=` at that copy's `cli/dist/sgbus`.

The bot's messages (`bot/trip-stations.png`, `trip-station-card.png`, `trip-drive.png`,
`alerts-sub.png` and `alerts-now.png`) are its real words and buttons, from its own code for a
made-up trip and made-up alerts (`screenshots/bot-shots.py`), drawn
as plain messages, not Telegram's window: `node screenshots/bot-shots.cjs`. It needs the bot's
requirements in Python.

### JPEG XL

Each screenshot has a lossless JPEG XL beside it (`trip.jxl` by `trip.png`), about a third of its
size, for browsers that show JPEG XL: Safari now, and Firefox and Chrome once they ship it
([Mozilla's intent to ship](https://hacks.mozilla.org/2026/08/intent-to-ship-jpeg-xl)). The build
puts each in a `<picture>`, the `.jxl` first and the PNG for the rest. After taking or changing
screenshots, make theirs:

```sh
node jxl.mjs            # the missing and out-of-date ones, and drops any left without a PNG
node jxl.mjs --check    # only says which are missing or out of date
```

It needs libjxl's `cjxl` (`apt install libjxl-tools`, `brew install jpeg-xl`, or the Windows build
from [libjxl's releases](https://github.com/libjxl/libjxl/releases); or `CJXL=<path>`).
`screenshots/jxl.json` keeps the hash of each PNG its `.jxl` was made from. A screenshot changed
since is served as its PNG alone, never an out-of-date `.jxl`, and the build says how many.

## Building

```bash
npm install
npm run dev     # builds, then serves dist/ at http://localhost:4321
npm run build   # builds dist/ only
```

The build writes every page, `search-index.json`, `sitemap.xml`, a 404 page,
and `version.json`. The version is a hash of the sources: when it changes, open
pages show the "new version is ready" bar from `update-bar-spec.md`.

## Deploying

A Vercel project with **Root Directory** set to `docs-site`. `vercel.json`
holds the build command, output directory and clean URLs. Add the domain
`guide.sgbus.uwuapps.org` to the project, and a `CNAME` record for `guide.sgbus`
pointing at `cname.vercel-dns.com` with the DNS provider.

## Installing as an app

`public/manifest.json` and the service worker `build.mjs` writes to `dist/sw.js`
make the guide install as a standalone app, as the web app does. The worker is
network first with the build id in its cache name, so readers online always get
the latest deploy, pages they've read open offline, and anything else offline
shows `/offline`. It never answers `/version.json`, so the update bar works as
before. App icons are `public/images/icons/icon-{192,512}.png`, cut from
`sgbusicon1.png`.
