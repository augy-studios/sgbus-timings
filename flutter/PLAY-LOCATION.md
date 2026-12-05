# Google Play: the location declarations and their video

For the app from Google Play, which asks for precise location while in use (from 2.10.5) and
follows a trip with a foreground service of type location (`android/app/src/play/AndroidManifest.xml`).

There are two declarations in Play Console:

- **Precise location:** Google's new declaration for apps that ask for precise location
  (ACCESS_FINE_LOCATION), in **App content** > **Location permissions**. Its deadline is 27 January
  2027. It asks no video: just the features ticked and the reason (below). Found so on 5 December
  2026, for 2.10.5.
- **Foreground service permissions:** for the trip's location service (TripService, type
  `location`), which runs while a trip is followed. If Play asks for a video here, record one as
  below; if it doesn't, skip the recording.

## Before you record (only if Play asks for a video)

- Install 2.10.5 from Play's internal testing track.
- In Android's settings for the app, reset location to "Ask every time", so the permission prompt
  appears in the video.
- Use a made-up name in Settings and no real Home address, because the greeting and Places show
  on screen.

## Record it

Use Android's Screen record (Quick Settings, with "Show touches" on). Aim for 60 to 120 seconds,
ideally on a real bus ride.

1. Open the app and tap **Stops near me**. When Android asks, show **Precise** on, then tap
   **While using the app**.
2. Show the nearby stops with their distances, then the live map with your dot.
3. In Navigate, plan to a place a few stops away and start the trip. The "On a trip"
   notification appears.
4. Lock the screen. Show the notification moving on stop by stop, then the Get Off Alert before
   your stop.
5. Unlock and show the trip's timeline, with your dot between stops. End the trip and show the
   notification going away.

Upload it to YouTube as **Unlisted** and paste the link into the declaration that asks for it.

## The Location permissions form

In Play Console: **App content** > **Location permissions**.

### User-facing features

"Which user-facing features in your app require ACCESS_FINE_LOCATION?" Tick these six, and leave
the rest unticked:

| Box | Tick? | What in the app it is |
|---|---|---|
| **Search nearby** | Yes | Stops near me on Bus timings, Nearby on Glance, and Explorer's stops and stations round you |
| **One-time location sharing** | Yes | Sharing a link to where you are |
| **Location tagging by user** | Yes | Saving where you are as a place, in Places |
| **Live tracking** | Yes | A trip and its Get Off Alert, following you stop by stop; Share my ETA; the live map following your dot |
| **Automated location tagging** | No | Nothing is tagged with your location by itself |
| **Personalisation** | No | Nothing is tailored to where you are beyond the features above |
| **Navigation** | Yes | Navigate from where you are, and the live map's walk to the stop |
| **Geofencing (area-specific actions)** | No | Timings near a stop is the only one, and it's in the GitHub app only, not on Play |
| **Nearby devices** | Yes | Offline Sharing to phones nearby: on Android 10 and 11, Android needs precise location for its Bluetooth scan |
| **Browser location access** | No | No web page in the app is given your location |
| **Network diagnostics** | No | |
| **Other** | No | Everything is covered above |

Check before you submit: `_notOnPlay` in `lib/native/native_bridge.dart` still lists only
`nearstops` and `onabus` (Timings near a stop and "On a bus?"), so Offline Sharing's nearby send
(`sharenearby`) and Share my ETA are on Play. If either is ever taken out of the Play build,
untick its box (Nearby devices, or Live tracking if Share my ETA was its only reason).

### Precise location reason

"Explain why ACCESS_COARSE_LOCATION is not sufficient and you still need ACCESS_FINE_LOCATION."
Paste this (about 1,500 characters of the 4,000 allowed):

```text
SG Bus Timings is a Singapore bus and train app. Its main features depend on knowing which bus stop the user is at, and Singapore's bus stops are often only 200–400 m apart.

Approximate location is only accurate to about 1–3 km. With it, "Stops near me" lists stops in the wrong neighbourhood, often in another town altogether, so the user can't find the stop they're standing at. The same goes for Nearby on the home screen and the map of stops round you.

A trip the user starts follows them stop by stop and alerts them just before the stop where they get off (the Get Off Alert). With approximate location the app can't tell one stop from the next, so the alert would come at the wrong stop or too late. Navigate's plans from where you are, and the walk to the first stop, need the user's real position for the same reason, and so does saving where you are as a place.

On Android 10 and 11, Offline Sharing finds phones nearby over Bluetooth, which Android only allows with precise location.

Location is used only while the app is open or while a trip the user started is running, with an ongoing notification the whole time. The app never asks for background location on Google Play. If the user chooses approximate location, the app still works: where it lists stops near the user it says the location is approximate, with a button to change to precise.

The app targets API 36, so the location button doesn't apply yet. It also couldn't replace precise location here: it gives one location, but a trip needs location for its whole length.
```

Check before you paste: the app's `targetSdkVersion` in `android/variables.gradle` is still 36. If
it's 37 or higher, the last paragraph has to say why the location button isn't enough, not that
it doesn't apply: "The location button gives a single location, but a trip needs a continuous
position for its whole length, and Stops near me refreshes as the user walks."

## Other text you can paste

**Foreground service (location):**
The user starts a trip, and it runs until they reach their stop or end it. The service shows an
ongoing notification for its whole length.

## Sources

- [Google: foreground location access and the location button](https://support.google.com/googleplay/android-developer/answer/17033915?hl=en)
- [TechBriefly: Google to require apps to justify precise location](https://techbriefly.com/2026/11/18/google-to-require-android-apps-to-justify-precise-location/)
- [Ivryn: Google Play location permission policy, 27 January 2027](https://ivryn.com/guides/google-play-location-permission-policy/)
