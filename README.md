# SG Bus Timings

Live Singapore bus timings, and a way to get anywhere by bus and train, from
[LTA DataMall](https://datamall.lta.gov.sg/)'s own data. One app in many places:
the website, Android phones and watches, Windows, macOS and Linux, a command line for
Linux and Windows, and a Telegram bot.

**[Open the web app](https://sgbus.uwuapps.org)** ·
**[Get it on Google Play](https://play.google.com/store/apps/details?id=org.uwuapps.sgbus)** ·
**[Read the guide](https://guide.sgbus.uwuapps.org)** ·
**[Download the apps](https://github.com/augy-studios/sgbus-timings/releases/latest)** ·
**[Chat to the bot](https://t.me/sgbus_app)** ·
**[What's new](main-site/PATCHNOTES.md)**

## What it does

- **Bus timings**: the next three buses at any stop, with how full each is, whether
  it's wheelchair accessible, single, double or bendy, how far away it is, and the
  day's first and last bus. Narrow a stop to one bus with **Pick a bus**, or see a
  bus's whole route.
- **Navigate**: ways by bus and train between any two places, leaving now, at a time
  or arriving by one, timed by the traffic right now and never on a bus that has
  finished for the day. Sorted by Best (less walking), Fastest, Least walking or Fewest
  changes, with your preferred buses first, each way's fare, and the buses you'd catch,
  live, with how full each is. With a stop on the way, walking, cycling or driving
  instead, and a **Bus only** route planner between two stops. Each train ride says how
  crowded its station is and warns of lifts out, and a way on one of the day's last
  buses or trains says so.
- **Train times**: every line at a station, each way, with its next trains from LTA's
  timetable (live during a disruption), its last train today and the last three
  marked, offline too.
- **Crowds and lifts**: how crowded each MRT and LRT line is now, from LTA's platform
  crowd levels, with today's forecast, and every station lift out of service.
- **Trips**: follow a way with the **Get Off Alert**, which says when your stop is
  next, reroutes when a last bus is missed or a faster way turns up, and shares your
  progress live. A stop before yours, **Ring the bell NOW**. The trip bar shows the part
  you're on stop by stop, and the map pins where to board, change and get off. On
  Android 16, a Live Update. Your trips are kept, with stats you can share as a picture.
- **Favourites**: stops, buses, buses at one stop, routes and ways, in lists of your
  own, each with an icon if you like, synced between your devices straight from one to
  the other.
- **Places**: Home, Work and your own, in your order, each with one of nearly 300 icons
  (food from rice and noodles to bubble tea and satay, shops, health, sport, picnics and
  camping, dates, places of worship, travel). They show wherever the place does, from the search boxes to
  Glance and Explorer. Past searches, and ways to your calendar's events.
- **Explorer and the live map**: buses moving along their routes, trains on their
  lines, traffic on the roads, each station's crowd, and arrows to hop to the stops
  and stations next door.
- **Service alerts**, by tab (trains, station lifts, roads, the newsfeed), as
  notifications too, and the **weather** and air quality for the day.
- **Shuttle buses** at NUS and NTU and around the island, and **Causeway Link**'s buses
  to Johor Bahru.
- **The sgbus terminal**: every feature as a typed command, in the web app, the apps,
  and on Linux and Windows as `sgbus`.
- **uwuCoins**, feats, team runs and Easter eggs, for the fun of it.
- **Your look**: the UwU Apps theme in eight brand colours or your own, Material You
  on Android, your computer's own look on the desktop (Fluent 2, macOS Tahoe, or
  Deepin and COSMIC's frosted glass), light, dark or by the clock, and High contrast.
- **Four languages**: English, Chinese, Malay and Tamil.

## The apps

| App | Get it | Made with | More |
| --- | --- | --- | --- |
| **Website** (a PWA, installable and offline) | [sgbus.uwuapps.org](https://sgbus.uwuapps.org) | HTML, CSS and JavaScript with no framework, on Vercel Functions | [main-site/](main-site/README.md) |
| **Android**, with a **Wear OS** watch app | [Google Play](https://play.google.com/store/apps/details?id=org.uwuapps.sgbus), or the [APK on GitHub](https://github.com/augy-studios/sgbus-timings/releases/latest) (with the watch app) | Flutter, with Java for the native parts | [flutter/](flutter/README.md), [publishing to Play](GOOGLE-PLAY.md) |
| **Windows, macOS and Linux**: `.exe`, `.msi`, `.dmg`, `.deb`, `.rpm` and `.AppImage`, on Intel, AMD and Arm | [Releases](https://github.com/augy-studios/sgbus-timings/releases/latest) | The same Flutter app, with a desktop layer: title bar and command bar, tray, desktop widgets, notifications | [flutter/](flutter/README.md#the-desktop-app), [installers](flutter/installers/README.md) |
| **Command line** for Linux and Windows (`sgbus`) | Windows: `winget install UwuApps.SGBus`, or `sgbus.exe` on [Releases](https://github.com/augy-studios/sgbus-timings/releases/latest). Linux: the `.deb`, the apt repository, or one file | Node.js 18, running the website's own planner and search; `sgbus.exe` has Node inside | [cli/](cli/README.md), [winget](cli/windows/WINGET.md) |
| **Telegram bot** and Mini App | [@sgbus_app](https://t.me/sgbus_app) | Python and Telethon, with SQLite | [telegram-bot/](telegram-bot/README.md) |
| **Guide** | [guide.sgbus.uwuapps.org](https://guide.sgbus.uwuapps.org) | A static site built from Markdown | [docs-site/](docs-site/README.md) |

Every app shares one version number. The apps keep up with the website feature for
feature, and add what only an app can do: trips with the screen off, home-screen
and desktop widgets, NFC card value, picture-in-picture, the tray and more.

## In this repository

| Folder | What's in it |
| --- | --- |
| [`main-site/`](main-site/) | The website, and its API under `api/` (timings, routes, Navigate's router, service alerts, push, sharing, sync) |
| [`flutter/`](flutter/) | The Android, Wear OS, Windows, macOS and Linux apps: shared screens in `lib/`, the desktop layer in `lib/desktop/`, the desktop's native plugin in `packages/sgbus_desktop/`, and the installers in `installers/` |
| [`cli/`](cli/) | The command line for Linux and Windows, and winget's manifests (`cli/windows/`) |
| [`telegram-bot/`](telegram-bot/) | The Telegram bot |
| [`docs-site/`](docs-site/) | The guide, and the tools that take its screenshots |
| [`docs/`](docs/) | Specs for the apps' parts, written to be reused in other apps, with [the website's liquid glass](docs/liquid-glass-spec.md) and [what it would take in the Flutter apps](docs/liquid-glass-flutter.md) |
| [`migrations/`](migrations/) | The database's SQL, one numbered file per change, never edited once written |
| [`scripts/`](scripts/) | Checks and tests for the website, the API and the bot, and the scripts that make the vendored data (the rail network, shuttle roads, place icons) |
| [`release/`](release/) | Each version's Android builds and notes, and [how to publish one](release/README.md) |
| [`announcement/`](announcement/) | Release notes and announcements for each version |

## Where the data comes from

- **[LTA DataMall](https://datamall.lta.gov.sg/)**: bus arrivals, stops, routes,
  first and last buses, train service alerts, the trains' timetable, platform crowd
  levels, lift maintenance and traffic.
- **[OneMap](https://www.onemap.gov.sg/)**: places and postal codes, and a second
  opinion on Navigate's ways from its timetables.
- **[Open-Meteo](https://open-meteo.com/)** and NEA via **[data.gov.sg](https://data.gov.sg/)**:
  the weather, PSI and PM2.5.
- **[OpenFreeMap](https://openfreemap.org/)** with **[MapLibre](https://maplibre.org/)**:
  the maps. **[sgraildata](https://github.com/cheeaun/sgraildata)**: the MRT and LRT
  network.
- The shuttle buses' operators, and Causeway Link's timetables.
- **[Lucide](https://lucide.dev/)** (ISC licence) and **[Tabler Icons](https://tabler.io/icons)**
  (MIT): the icons a place or list can wear. The animals also come from
  **[IconOven](https://iconoven.com/icons)** (MIT), **[Lucide Lab](https://github.com/lucide-icons/lucide-lab)**
  (ISC) and **[UIX Icons](https://github.com/mdrakibshekh/uix-icons)** (MIT), and the
  Pixel animals from **[Wildicons](https://wildicons.fun/)** by Alejandro (MIT).

Behind the website: [Vercel](https://vercel.com/) for hosting and its functions,
[Upstash Redis](https://upstash.com/) for service alerts and rate limits,
[Supabase](https://supabase.com/) for short share links, and Firebase Cloud
Messaging for the Android app's notifications.

## Working on it

Each part's README has the full steps. In short:

- **Website**: from `main-site/`, `npm install`, then `vercel dev`, with your
  [LTA DataMall key](https://datamall.lta.gov.sg/content/datamall/en/request-for-api.html)
  as `LTA_ACCOUNT_KEY` in `.env.local`.
- **Apps**: Flutter 3.50.0. From `flutter/`, `flutter pub get`, then `flutter run`
  (`-d windows`, `-d macos` or `-d linux` for the desktop app). The APK:
  `powershell -ExecutionPolicy Bypass -File flutter\build-apk.ps1`. GitHub Actions
  builds the desktop installers for each release.
- **Command line**: Node.js 18 or later; `node cli/build.mjs` builds it for Linux and the
  Windows zip, and `node cli/build-exe.mjs` builds `sgbus.exe` and winget's manifests.
- **Telegram bot**: Python 3 with `pip install -r requirements.txt`; see
  [telegram-bot/SETUP.md](telegram-bot/SETUP.md).
- **Guide**: from `docs-site/`, `npm run dev`.

Tests: `flutter test` in `flutter/` (leave out `test/shots/` unless you mean to take
the guide's screenshots again), and the checks in `scripts/` listed in
[main-site/README.md](main-site/README.md#checks).

## License

[MIT](LICENSE). Please follow the [code of conduct](CODE_OF_CONDUCT.md).
