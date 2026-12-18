# SG Bus Timings for Wear OS

A small native watch app (Java, no Compose), built alongside the phone's by
`flutter/build-apk.ps1` into `release/<version>/sg-bus-timings-<version>-watch.apk`. How
people install it is in the guide: `docs-site/content/android/wear-os.md`.

| Part | What it does |
|---|---|
| `TimingsTile` | The **Bus timings** tile: the nearest favourite stop's next buses, the minutes counting down on the watch (ProtoLayout's dynamic time, `DynamicInstant.durationUntil`) between fetches. Fresh for a minute (`setFreshnessIntervalMillis`); a tap opens `MainActivity` |
| `NextBusComplication` | The **Next bus** complication for watch faces: the soonest bus at the tile's stop, short ("12", "3m") or long ("12 in 3 min" and the stop's name). The minutes count down on the face (`TimeDifferenceComplicationText`); fetched every five minutes at most, and when the favourites change |
| `MainActivity` | The watch's screen: the nearest favourite's buses, and every other favourite to pick. Tap a bus to be buzzed when it's near (`BusWatchService`). Asks for coarse location, then notifications, once each |
| `BusWatchService` | **Buzz when it's near**: one bus at one stop, checked about every 30 seconds, its countdown on the watch face as an Ongoing Activity. Three long buzzes at 2 minutes or less, then it stops; also after an hour, or if the bus or the connection is lost. A foreground service of the `specialUse` type, which Play asks to have declared (`flutter/PLAY-WEAR.md`) |
| `TripListener` | **Your trip**, from the phone's `WearSync.trip` (`/trip`, kept while the trip lasts): an ongoing notification with an Ongoing Activity and the trip's bar. The Get Off Alert (`/trip/alert`, a message) buzzes a long pattern. The watch's capability `sgbus_trip` (`res/values/wear.xml`) tells the phone to keep its own alert off the watch, so it buzzes once |
| `OpenOnPhone` | Tapping the trip: SG Bus Timings opened on the phone (`RemoteActivityHelper`), or the watch's screen if the phone's away |
| `FavouritesListener` | The favourite stops, from the phone's `WearSync.java` over the Wearable Data Layer (`/favourites`, `{ stops: "[{ code, name, lat, lng }]" }`), then asks the tile and complication to redraw |
| `Store` | The favourites kept, the watch's location, and the timings from the site's `/api/bus-arrivals` |

The phone's side and the watch's must stay in step: the Data Layer paths and keys in `WearSync.java`
and `TripListener.java`, and the capability in `wear.xml`.

## Why it's built the way it is

- **Same application id and signing key as the phone's** (`org.uwuapps.sgbus`, the phone's
  keystore): the Data Layer only connects an app to its own copy on the other device. The
  build script checks both APKs carry the usual key.
- **Same version as the phone's**, read from `pubspec.yaml` by `wear/build.gradle`, so a
  version is only ever raised there. Its versionCode is the phone's plus 100000 (74 becomes
  100074), as Google Play takes each version code only once across a listing's phones and
  watches. The GitHub APK has the same, so a watch can move between the two.
- **Standalone** (`com.google.android.wearable.standalone`): it fetches the timings itself,
  through the phone or its own connection; only the favourites come from the phone, and the
  last ones stay if the phone's away.
- **minSdk 30**, Wear OS 3, the first to take other apps' tiles.
- **R8 on release builds** (from 3.4.0): it shrinks the code and its resources, and
  the mapping goes inside the Play bundle. Its rules are in `proguard-rules.pro`; a debug build
  hides what R8 breaks, so try a release build on a watch after changing the code.
- **Google Play:** `build-apk.ps1 -Aab` also builds `sg-bus-timings-<version>-watch.aab`, for
  Google Play, uploaded in the same release as the phone's bundle, on the same track
  (`flutter/PLAY-WEAR.md`). The phone's self-updater (`UpdateActivity`,
  `api/app-release.js`) never offers the watch's APK: it picks `sg-bus-timings-<version>.apk`
  by name, and skips any `-watch` one.
- **Four languages:** every word on the screen and the tile is in `res/values*/strings.xml`, in
  English, Chinese, Malay and Tamil, the site's words where it says the same thing.
- **Countdowns use the watch's clock since start-up** (`SystemClock.elapsedRealtime`) for an
  Ongoing Activity's `TimerPart`, as Google's docs say, not the time of day: `BusWatchService`
  moves each arrival onto it.
- **One bus watch at a time, safely:** a new bus replaces the old one, and a count of starts
  (`generation`) stops a check still on its way from the old bus from carrying on. Every start
  shows the foreground notice first, as Android requires within seconds, even one it then turns
  away for missing details.
- **Notifications** (Wear OS 4 and later ask for them): the trip and the bus watch's countdown need
  them. Without them, the buzzes still come.
- **Crown scrolling:** the list takes focus when the screen opens, as the crown scrolls only
  the view with focus.
