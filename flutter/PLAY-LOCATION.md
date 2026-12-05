# Google Play: the location declarations and their video

For the app from Google Play, which asks for precise location while in use (from 2.10.5) and
follows a trip with a foreground service of type location (`android/app/src/play/AndroidManifest.xml`).

You may need two declarations in Play Console, and one video can cover both:

- **Precise location:** Google's new declaration for apps that ask for precise location
  (ACCESS_FINE_LOCATION). Its deadline is 27 January 2027. It isn't clear whether it asks for a
  video; Play Console will show you.
- **Foreground service permissions:** for the trip's location service (TripService, type
  `location`), which runs while a trip is followed. This one asks for a video link.

## Before you record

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

Upload it to YouTube as **Unlisted** and paste the link into each declaration.

## Text you can paste

**Features that need precise location:**
Stops near me, the live map, and the Get Off Alert, which follows a trip the user starts, stop by
stop, and alerts them before their stop.

**Why approximate location or the location button isn't enough:**
Approximate location is only accurate to 1–3 km, but bus stops are often 300–400 m apart, so the
app couldn't tell which stop the user is at or alert them in time. The location button gives one
location, but a trip needs location for its whole length. Location is used only while the app is
open or a trip the user started is running, and never in the background otherwise.

**Foreground service (location):**
The user starts a trip, and it runs until they reach their stop or end it. The service shows an
ongoing notification for its whole length.

## Sources

- [Google: foreground location access and the location button](https://support.google.com/googleplay/android-developer/answer/17033915?hl=en)
- [TechBriefly: Google to require apps to justify precise location](https://techbriefly.com/2026/11/18/google-to-require-android-apps-to-justify-precise-location/)
- [Ivryn: Google Play location permission policy, 27 January 2027](https://ivryn.com/guides/google-play-location-permission-policy/)
