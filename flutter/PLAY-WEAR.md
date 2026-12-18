# Google Play: adding the Wear OS watch app

How to put the watch app (`android/wear/`) on Google Play, in the same listing as the phone's
app. Written on 17 December 2026 from Google's help pages, not from Play Console itself. Button
names marked *(check)* weren't confirmed, so look for the nearest match.

The watch app shares the phone's release tracks (as Play Console sets it up, and Augy's choice, 18 December 2026): each release,
on each track, carries both bundles, `sg-bus-timings-<version>.aab` and
`sg-bus-timings-<version>-watch.aab`, uploaded together on the same page, with one set of release
notes. Play gives each device the bundle made for it: a watch gets the one that asks for a watch
(`android.hardware.type.watch`), a phone the other. Google reviews the watch app separately for
Wear OS: if it's turned down, watches don't get it *(check whether the phone's release waits for
it)*.

**Until Wear OS is approved, production takes the phone's bundle only.** A production release
with the watch's bundle in it is refused (seen 18 December 2026, for 3.3.0's `100075`): "This APK
or bundle requires the Wear OS system feature android.hardware.type.watch. To publish this
release on the current track, remove this artifact." So until then, remove the `-watch.aab` from
the production release and roll out the phone's alone, and give the watch's bundle to the closed
test (step 2). 3.3.0's watch bundle also warns that it has no deobfuscation file: R8 was off for
the watch then. It's on for the versions after (`wear/build.gradle`), and the mapping goes inside
the bundle, so Play reads it without an upload, as it does the phone's.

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

4. **Screenshots.** At least one, of this version running on a watch (`docs/watch-assets/` has
   eight):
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
3. Wear OS then has no **Manage** button, only **Remove**, and so no choice of track: the watch's
   bundle goes on the phone's own tracks, beside the phone's (seen 18 December 2026). Under it is a
   checklist of three steps, done in this order:
   - **Upload Wear OS screenshots for all store listings** (step 5 below; `docs/watch-assets/`).
   - **Release a Wear OS app bundle or APK to a testing track** (step 2 below).
   - **Opt in to Wear OS and agree to the review policy**, locked until the other two are done
     (step 4 below).

## 2. Put the watch app on a closed test

Google wants a closed test release with the watch's bundle in it before you can opt in to Wear OS.

1. Open **Test and release** > **Testing** > **Closed testing**, and pick or create a closed
   testing track. There's no track picker to change: it's the phone's track.
2. **Create new release**. In **App bundles**, upload both bundles from `release\<version>\`,
   together (a bundle production already has, such as the phone's, comes from **Add from
   library** instead): `sg-bus-timings-<version>.aab` and `sg-bus-timings-<version>-watch.aab`. Play should
   list two, with version codes such as `75` and `100075`. It refuses the second if both have the
   same code, which `build-apk.ps1 -Aab` never makes.
3. **Release name**: the version, such as `3.3.0`. **Release notes**: one set for both, in all four
   languages, from the version's `play-release-notes-<version>.md`.
4. Add testers (an email list or Google Group), then **Next**, **Save**, and send it for review.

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

1. **Test and release** > **Production**.
2. Promote the closed test's release, or create one with both bundles, then **Start rollout to
   Production**. One release, one rollout, for phones and watches alike.

## Every release after this

Upload both bundles from `release\<version>\`, the `.aab` and the `-watch.aab`, into the same
release's **App bundles**, on whichever track it's going to, with the one set of release notes.
The watch's version code follows the phone's by itself.

A release with only the phone's bundle leaves watches on the last watch bundle Play had *(check:
Play may say the release drops the watch's bundle, and ask to keep it)*. So always add both,
even when the watch hasn't changed.

## If it's turned down

The email says which rules it broke. Fix them, build a new version, put both bundles on the
closed test again, and opt in again (step 4).

## Once it's live

- Change the guide's `docs-site/content/android/wear-os.md`: it says the watch app isn't on Google
  Play and walks through installing it with `adb`. Keep the `adb` steps for GitHub's APK.
- Remove "not on Google Play" anywhere else it's said (search the repo for it).

## Sources

- [Manage different form factor releases](https://support.google.com/googleplay/android-developer/answer/13295490)
- [Distribute to Wear OS](https://developer.android.com/distribute/googleplay/wear)
- [Wear OS app quality](https://developer.android.com/docs/quality-guidelines/wear-app-quality)
- [Add preview assets (screenshots)](https://support.google.com/googleplay/android-developer/answer/9866151)
- [Data safety](https://support.google.com/googleplay/android-developer/answer/10787469)
