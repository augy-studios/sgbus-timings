The app now sets itself up with you, one step at a time: language, theme, how much of the app, permissions, Home and Work. Navigate reaches Johor Bahru, a station on your trip opens its card, Change here can drive or cycle you the rest of the way, and Sync works between devices on different networks. On Android 14 and later, a screenshot offers to share the page or report a bug.

## Download

| Device | File |
|---|---|
| Android 7.0 or newer | `sg-bus-timings-3.1.0.apk` |
| Wear OS 3 or newer watch | `sg-bus-timings-3.1.0-watch.apk` |
| Windows 10 or 11 | `sg-bus-timings-3.1.0-setup.exe` (or the `.msi`) |
| Mac with Apple silicon, or Intel | `sg-bus-timings-3.1.0-mac-arm64.dmg`, or `-mac-x64.dmg` |
| Debian, Ubuntu, Mint; Fedora, openSUSE, RHEL | the `.deb`; the `.rpm` |
| Any other Linux (with GTK 3 and WebKitGTK 4.1) | the `.AppImage` |
| Linux command line | `sg-bus-timings-cli-3.1.0-all.deb`, or `sgbus` |
| Windows command line | `sgbus.exe`, or `sgbus-3.1.0-windows.zip` with Node.js |

The Android app is also on Google Play, which keeps it up to date for you and installs over this copy.

The Linux files need Ubuntu 22.04, Debian 12 or newer.

The desktop and command-line files join the release a few minutes after it's out. Windows SmartScreen: More info > Run anyway. macOS, the first time: System Settings > Privacy & Security > Open Anyway.

## Updating

**Android**: tap **Update** on the bar at the top of the app, or the download-arrow button in the Edge Tray. In the app from Google Play, **Update now** on the update page does it through Google Play.

**Windows (`.exe`), Mac and AppImage**: the app updates itself. **Windows (`.msi`), `.deb` and `.rpm`**: a notification says 3.1.0 is out; install the new one over the old one.

**Wear OS**: nothing has changed on the watch, so there's no hurry to install 3.1.0 on it.

**Command line**: nothing has changed of its own; it's numbered 3.1.0 to stay in step.

Your favourites and settings stay when you update.

## What's new

### Website, Android and desktop apps
- **Setup, step by step**: The first time the app opens, six pages set it up: language, theme, how much of the app, permissions, Home and Work, and your name and birthday. Choices show as you pick them, the last three steps are optional, and **Skip** ends it at once. Already here? You'll see them once too, with what you have picked already, so **Next** all the way through changes nothing. Settings > Help and extras > **Set up the app again** brings them back.
- **Navigate to Johor Bahru**: Both ends of a way can now be in Singapore or Johor Bahru, Malaysia. Buses reach the Johor Bahru checkpoint, JB Sentral and Larkin Terminal, with crossing the checkpoint as a step of its own.
- **A station on your trip**: Tap any station on a train ride's timeline and its card opens over the trip: how crowded it is, any lift out of service, the next trains and the doors to use. **Show on the map** opens Explorer there.
- **Drive or cycle all the way**: **Change here** now offers **Drive all the way** after the ways by bus or train, and **Cycle all the way** if you've set a bike: ride to that stop, then drive or cycle to where the trip goes.
- **Back to Navigate**: Once a trip has changed to another way, Back to Navigate opens that way, not the one you started with.
- **Sync on different networks**: When two devices can't reach each other directly, Sync tries once more by itself through a relay run by Cloudflare. The relay only passes on the encrypted connection: it can't read what you copy.
- **Prestige**: Found all nine Easter eggs? **Prestige** puts them back on the wheel to win again. You keep their colours, a feat you haven't done is done for you, and your level goes up by one.
- **The egg slice**: With every egg found, the wheel's egg slice gives 80 uwuCoins instead.
- **Sync copies Easter eggs and feats**: And your Prestige level with them. Taking another device's keeps every egg and feat from both.

### Android app
- **Took a screenshot?**: On Android 14 and later, after a screenshot of the app, a sheet offers to share the page with its link, or to report a bug with the picture added. The app draws its own picture: Android never shows it your screenshot. Settings > Trips and alerts > **When you take a screenshot** turns it off.
- **Under the phone's bars**: On Android 10 to 14, the app's pages now run under the navigation bar at the bottom, as they do on Android 15 and later. A bus timings widget's setup keeps clear of the bars and the keyboard. The navigation bar's buttons are dark on a light page, so you can see them.
- **The privacy policy, in the app**: Settings > Help and extras > **Privacy policy** shows it without leaving the app.

### Android and desktop apps
- **New versions of the app**: The switch for its notifications is in Settings > Trips and alerts too, as well as in Service alerts.

### Desktop apps
- **Make it yours**: Setting up is now in the app's own window, a page at a time, in place of the old separate window. **Make it yours…** in the menus opens it again.

### Telegram bot
- **🚉 Stations**: Under a trip's card, when it has a train ride. Pick a station for how crowded it is, the next trains, the doors to stand at and any lift out of service. Anyone following the trip has it too.
- **🚗 Drive the rest**: Under your own trip's card. The bot says about how long the drive takes, then **Switch to driving** changes the rest of the trip to one drive, or **Open in Waze** takes you there.
- **Doors to stand at**: A station's card now says which doors are nearest each way out, platform by platform.
