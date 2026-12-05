A story for every year you took trips in, from Your trips' stats; your colours from a hex code; the app's icon beside the greeting in the apps; and precise location again in the app from Google Play, with approximate location working again.

## Download

| Device | File |
|---|---|
| Android 7.0 or newer | `sg-bus-timings-2.10.5.apk` |
| Wear OS 3 or newer watch | `sg-bus-timings-2.10.5-watch.apk` |
| Windows 10 or 11 | `sg-bus-timings-2.10.5-setup.exe` (or the `.msi`) |
| Mac with Apple silicon, or Intel | `sg-bus-timings-2.10.5-mac-arm64.dmg`, or `-mac-x64.dmg` |
| Debian, Ubuntu, Mint; Fedora, openSUSE, RHEL | the `.deb`; the `.rpm` |
| Any other Linux (with GTK 3 and WebKitGTK 4.1) | the `.AppImage` |
| Linux command line | `sg-bus-timings-cli-2.10.5-all.deb`, or `sgbus` |
| Windows command line | `sgbus.exe`, or `sgbus-2.10.5-windows.zip` with Node.js |

The Linux files need Ubuntu 22.04, Debian 12 or newer.

The desktop and command-line files join the release a few minutes after it's out. Windows SmartScreen: More info > Run anyway. macOS, the first time: System Settings > Privacy & Security > Open Anyway.

## Updating

**Android**: tap **Update** on the bar at the top of the app, or the download-arrow button in the Edge Tray.

**Windows (`.exe`), Mac and AppImage**: the app updates itself. **Windows (`.msi`), `.deb` and `.rpm`**: a notification says 2.10.5 is out; install the new one over the old one.

**Wear OS**: nothing has changed on the watch, so there's no hurry to install 2.10.5 on it.

**Command line**: nothing has changed of its own; it's numbered 2.10.5 to stay in step.

Your favourites and settings stay when you update.

## What's new

### Your year's story
- **A story for every year**: Your trips' stats has a button for each year you took trips in. Every year before this one has its story, the whole year to 31 December, and this year's comes from December. On the website and both apps.
- **Every December**: the window offering the year's story once now comes in December, not November, once you've taken three trips that year.

### Your colours
- **Hex code**: under the Hue slider in Theme, once an Easter egg has unlocked Your colours. Type the exact colour, like #2f5fd0 or the short #25d, with or without the #. It's used as soon as the code is whole.

### Website, Android and desktop apps
- **Simple (Lite) keeps more**: on the first open, Simple (Lite) now keeps Service alerts and Explorer on, as well as Bus timings, Favourites, Navigate and Places. Glance, Your trips and the other extra Edge Tray buttons stay off. This only changes the first open, not a set-up you already have.

### Android and desktop apps
- **The app's icon**: beside the greeting at the top of Glance and Bus timings, as the website has it.

### Android app
- **Precise location from Google Play**: the app from Google Play can use precise location again, while you use the app. Stops near me and the live map are exact, and a trip follows you stop by stop, as the app from GitHub does. Location "All the time" is still only in the app from GitHub.
- **On approximate location**: if you turn precise off, a trip still follows your bus by where LTA has it, with **I'm here**.
- **Approximate location works again**: Stops near me, Glance's Nearby, Explorer and Navigate's "here" find you on approximate location, rather than saying they couldn't get your location.
- **Use precise location**: approximate location is a few km off on purpose, so Stops near me, Glance's Nearby and Explorer say so, with a button to change to precise.
