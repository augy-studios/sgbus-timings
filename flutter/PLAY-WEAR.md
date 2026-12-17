# Google Play: adding the Wear OS watch app

How to put the watch app (`android/wear/`) on Google Play, in the same listing as the phone's
app. Written on 17 December 2026 from Google's help pages, not from Play Console itself. Button
names marked *(check)* weren't confirmed, so look for the nearest match.

The watch app goes on Play's **Wear OS only** tracks, as its own bundle,
`sg-bus-timings-<version>-watch.aab`. The phone's bundle stays on the usual tracks. Google
reviews the watch app separately: if it's turned down, the phone's app carries on as before.

## Before you start

1. **Build both bundles.** In PowerShell, from the project root:

   ```powershell
   powershell -ExecutionPolicy Bypass -File flutter\build-apk.ps1 -Aab
   ```

   It writes `sg-bus-timings-<version>.aab` and `sg-bus-timings-<version>-watch.aab` into
   `release\<version>\`, and stops if the watch's isn't signed with the app's key.

2. **Version codes.** Play takes each version code only once across phones and watches. The
   watch's is the phone's plus 100000 (`android/wear/build.gradle`): for 3.2.0+74, the phone is
   74 and the watch is 100074. Nothing to do: just don't be surprised by it in Play Console.

3. **Signing.** Play re-signs both bundles with the listing's app signing key, so a watch app and
   a phone app both from Play always pair. The app on GitHub is signed with `android.keystore`.
   In Play Console, open **Protected with Play** > **Manage Play app signing** *(check: it may be
   under **Test and release** > **App integrity**)*, and compare the **App signing key**'s SHA-256
   with the app's key, which starts `4E:D5:3F:F1`. If you brought your own key to Play
   (`GOOGLE-PLAY.md`, section 4, Option 2), they're the same.
   - **The same:** any mix of Play and GitHub installs pairs.
   - **Different:** a phone app from GitHub and a watch app from Play can't talk, so the watch
     gets no favourites. The guide's Wear OS page must then say to install both from the same
     place.

4. **Screenshots.** At least one, of this version running on a watch:
   - square (1:1), at least 384 × 384 pixels;
   - only the app's screen: no watch frame, text, transparency or round mask;
   - one of the **Bus timings** tile as well (Google recommends it for apps with tiles), and one
     of a watch face with the **Next bus** complication.

   The easiest way: Android Studio's emulator, with a **Wear OS Small Round** device. Install the
   watch APK on it (`adb install`), star a few stops, then use the emulator's **Take screenshot**
   and pick **Play Store Compatible**. Use made-up favourites if anything personal would show.

## 1. Turn on Wear OS for the listing

1. In Play Console, open SG Bus Timings, then **Test and release** > **Advanced settings**.
2. Open the **Form factors** tab and click **+ Add form factor**, then **Wear OS**.
3. In the **Wear OS** section, click **Manage** *(check)*, then under **Releases** choose **Use a
   dedicated release track for Wear OS**. This makes the **Wear OS only** tracks.
4. Upload the Wear OS screenshots when it asks, or later in the store listing (step 4).

## 2. Put the watch app on a closed test

Google wants a closed test release before you can opt in to Wear OS.

1. Open **Test and release** > **Testing** > **Closed testing**.
2. Switch the track picker at the top from **Phone** *(check)* to **Wear OS only**, and pick or
   create a closed testing track there.
3. **Create new release**. Upload `release\<version>\sg-bus-timings-<version>-watch.aab`. Play
   should show version code `100074` (or that version's).
4. **Release name**: the version, such as `3.2.0`. **Release notes**: short ones in all four
   languages, copied from the version's `play-release-notes-<version>.md`, or for the first one:

   ```text
   <en-GB>
   SG Bus Timings is now on your Wear OS watch: a tile with the next buses at your nearest favourite stop.
   </en-GB>
   ```

5. Add testers (an email list or Google Group), then **Next**, **Save**, and send it for review.

## 3. Declare the bus watch's foreground service

**Buzz when it's near** (`BusWatchService`) runs as a foreground service of the special use type,
which Play asks every app to explain. Do it before the watch's first review:

1. Open **Monitor and improve** > **Policy and programmes** > **App content** *(check: the menu
   is sometimes just **App content** under **Policy**)*, then **Foreground service permissions**.
2. Tick **Special use** and describe it, for example:

   > Watches one bus's arrival time at one stop, chosen by tapping it on the watch, and buzzes
   > when it's 2 minutes away, then stops. It shows its countdown as an ongoing notification on
   > the watch face, checks the timings about every 30 seconds, and stops after an hour at most.
   > A user starts it, and it can't be done later or in parts: the bus's time changes as it
   > comes, so it must keep checking until the buzz.

3. If it asks for a video: on the watch, open SG Bus Timings, tap a bus, show the countdown on
   the watch face and the notification's **Stop** button. 30 seconds is enough.

The phone's own declaration (the trip's location service, `PLAY-LOCATION.md`) stays as it is.

## 4. Opt in to Wear OS

1. Back in **Test and release** > **Advanced settings** > **Form factors**, find **Wear OS**.
2. Opt in, and agree to Wear OS's review policy *(check the exact button and tick box)*.
3. That starts Google's review against its Wear OS quality rules. The result shows on
   **Pricing and distribution** *(check where it is now)*, in the Wear OS section: **Pending**,
   **Approved** or **Not approved**. An email says the same.

What the review checks most, and how the watch app stands (as of 17 December 2026):

| Rule | The watch app |
| --- | --- |
| Targets API 34 or newer | 36, the phone's |
| 64-bit, from 15 September 2026 | No native code, so nothing to do |
| Same package name and signing key as the phone's | Yes (`org.uwuapps.sgbus`) |
| Asks for a watch in its manifest | Yes (`android.hardware.type.watch`) |
| Fits round screens, nothing cut off | Padded for round screens. Check the small round emulator |
| Text follows the font size, at least 12sp | Yes, in `sp` |
| Black background | Yes |
| Swipe to go back | The watch's own theme gives it |
| A scroll bar on long lists | Check it shows while scrolling |
| A tile preview | Yes (the app icon) |
| No password typed on the watch | Nothing to sign in to |
| Crown scrolling | No longer required, but it works |
| Complications have a preview and work with no data | Yes (`NextBusComplication`) |
| Asks for notifications only when needed | Once, after location, and when you first tap a bus |

## 5. The store listing

1. Open **Grow users** > **Store presence** > **Main store listing**.
2. Under **Graphics**, find the Wear OS screenshots and upload them (step 4 of *Before you
   start*).
3. Add a line to the full description, in all four languages, saying there's a watch app and a
   tile. Google says to describe the tile and complication. Saying "Wear OS" isn't required any
   more, but it does no harm. For example: *"On Wear OS: a Bus timings tile and a Next bus
   complication for your watch face, with the next buses at your nearest favourite stop. Tap a bus
   to be buzzed when it's near, and see your trip, with the Get Off Alert, on your wrist."*
4. Save. The listing's changes go out with the next approved release.

## 6. Data safety

There's one Data safety form for the whole listing, watch included: **App content** >
**Data safety**. The watch adds nothing new:

- Its location (approximate) stays on the watch, to pick the nearest favourite. It's never sent.
- It sends only a stop's code to `sgbus.uwuapps.org/api/bus-arrivals`, as the phone does.
- Its favourites come from the phone over Wear OS's own link, not through the site, and so does
  a trip you follow on the phone (its words, such as "3 stops to Bedok Int", and its bar). They
  go from your phone to your own watch only.

If the form already says what the phone's app does with location and stop codes, leave it as
it is. The privacy policy already names the Wear OS app.

## 7. Try it on a watch

1. On your phone (not the watch), open the closed test's opt-in link and join.
2. Install it from the Play Store on the watch, or from Play on the phone or the web, choosing
   the watch as the device.
3. Check: the tile shows your favourites, the minutes count down, and starring a stop on the phone
   reaches the watch. Add the **Next bus** complication, tap a bus to be buzzed, and follow a short
   trip on the phone to see it on the watch.
4. If you had the GitHub watch APK installed, Play's should install over it, since it's a higher
   version code, as long as the keys match (step 3 of *Before you start*).

Some people report the opt-in link saying "not compatible" when opened on the watch: open it on
the phone instead.

## 8. Release it

Once Wear OS shows **Approved**:

1. **Test and release** > **Production**, with the track picker on **Wear OS only**.
2. Promote the closed test's release, or create one with the same `-watch.aab`, then **Start
   rollout to Production**.

## Every release after this

Upload both bundles from `release\<version>\`: the phone's `.aab` to the phone tracks as before,
and the `-watch.aab` to the same track under **Wear OS only**. Each needs its own release notes.
The watch's version code follows the phone's by itself.

## If it's turned down

The email says which rules it broke. Fix them, build a new version, put it on the closed
test again, and opt in again (step 4). The phone's app isn't held up by it.

## Once it's live

- Change the guide's `docs-site/content/android/wear-os.md`: it says the watch app isn't on Google
  Play and walks through installing it with `adb`. Keep the `adb` steps for GitHub's APK.
- Remove "not on Google Play" anywhere else it's said (search the repo for it).

## Sources

- [Manage different form factor releases on dedicated tracks](https://support.google.com/googleplay/android-developer/answer/13295490)
- [Distribute to Wear OS](https://developer.android.com/distribute/googleplay/wear)
- [Wear OS app quality](https://developer.android.com/docs/quality-guidelines/wear-app-quality)
- [Add preview assets (screenshots)](https://support.google.com/googleplay/android-developer/answer/9866151)
- [Data safety](https://support.google.com/googleplay/android-developer/answer/10787469)
