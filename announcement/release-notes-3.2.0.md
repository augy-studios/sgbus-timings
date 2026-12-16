Snow falls over the app all December, with fireworks on New Year's Day, Lunar New Year and National Day, and the app's icon dresses up to match. Service alerts has a Buses tab for LTA's diversions and skipped stops, and each kind of alert now comes as its own notification.

## Download

| Device | File |
|---|---|
| Android 7.0 or newer | `sg-bus-timings-3.2.0.apk` |
| Wear OS 3 or newer watch | `sg-bus-timings-3.2.0-watch.apk` |
| Windows 10 or 11 | `sg-bus-timings-3.2.0-setup.exe` (or the `.msi`) |
| Mac with Apple silicon, or Intel | `sg-bus-timings-3.2.0-mac-arm64.dmg`, or `-mac-x64.dmg` |
| Debian, Ubuntu, Mint; Fedora, openSUSE, RHEL | the `.deb`; the `.rpm` |
| Any other Linux (with GTK 3 and WebKitGTK 4.1) | the `.AppImage` |
| Linux command line | `sg-bus-timings-cli-3.2.0-all.deb`, or `sgbus` |
| Windows command line | `sgbus.exe`, or `sgbus-3.2.0-windows.zip` with Node.js |

The Android app is also on Google Play, which keeps it up to date for you and installs over this copy.

The Linux files need Ubuntu 22.04, Debian 12 or newer.

The desktop and command-line files join the release a few minutes after it's out. Windows SmartScreen: More info > Run anyway. macOS, the first time: System Settings > Privacy & Security > Open Anyway.

## Updating

**Android**: tap **Update** on the bar at the top of the app, or the download-arrow button in the Edge Tray. In the app from Google Play, **Update now** on the update page does it through Google Play. If you'd muted **Service alerts** in Android's own settings, mute the new categories you don't want too.

**Windows (`.exe`), Mac and AppImage**: the app updates itself. **Windows (`.msi`), `.deb` and `.rpm`**: a notification says 3.2.0 is out; install the new one over the old one.

**Wear OS**: nothing has changed on the watch, so there's no hurry to install 3.2.0 on it.

Your favourites and settings stay when you update.

## What's new

### Website, Android and desktop apps
- **Snow**: Snowflakes drift down over the app from 1 December to New Year's Day. Taps and scrolls go straight through them. Settings > You > **Snow** turns them off.
- **Fireworks**: On New Year's Day, the first two days of Lunar New Year (in English and Chinese) and National Day, fireworks burst over the top of the app for a few seconds each time you open it, with a greeting to match. Tap or scroll and they fade away. Each has its own switch in Settings > You.
- **Seasonal app icon**: The icon by the greeting wears snow while it snows, and fireworks on a fireworks day. So does the website's tab. Settings > You > **Seasonal app icon** turns it off.
- **Buses in Service alerts**: A tab of its own for LTA's bus messages, such as diversions and skipped stops, with the traffic incidents that can stop or reroute a bus. They no longer sit among the train alerts.
- **Bus alerts**: Get notified of every new bus diversion or skipped stop, apart from your train alerts. It starts on if your train alerts were.
- **A notification for each kind**: Trains, buses, roads, station lifts and the newsfeed each come as their own notification, so one doesn't replace another.
- **Close the search list**: Past searches and suggestions have an X at their top right.
- **The right platform**: Tap a station on your trip and its card opens on the platform going your way.

### Android app
- **The icon on your home screen**: It follows the season too, changing only while the app is closed. The first time, some phones move it or put it back in the app list.
- **Alert categories**: Android's settings list Trains, Buses, Roads, Station lifts and Newsfeed apart, so you can mute or change the sound of each.

### Android and desktop apps
- **Scrolling past searches**: A tap that stops the list scrolling no longer closes it.
- **The Edge Tray's counts**: The number on a button's corner is no longer cut off.

### Telegram bot
- **🚌 Bus alerts**: `/sub` has a row for buses, All or Off, and `/alerts` has a Buses section.

### Command line
- **Buses in `sgbus alerts`**: Bus diversions and skipped stops, apart from the trains.
