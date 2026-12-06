Change destination on a trip, and it's still the one trip; Route from here picks out the stop you get off at; Start trip asks before ending the trip you're on; and on Android, the apps you open from this one get windows of their own.

## Download

| Device | File |
|---|---|
| Android 7.0 or newer | `sg-bus-timings-2.10.8.apk` |
| Wear OS 3 or newer watch | `sg-bus-timings-2.10.8-watch.apk` |
| Windows 10 or 11 | `sg-bus-timings-2.10.8-setup.exe` (or the `.msi`) |
| Mac with Apple silicon, or Intel | `sg-bus-timings-2.10.8-mac-arm64.dmg`, or `-mac-x64.dmg` |
| Debian, Ubuntu, Mint; Fedora, openSUSE, RHEL | the `.deb`; the `.rpm` |
| Any other Linux (with GTK 3 and WebKitGTK 4.1) | the `.AppImage` |
| Linux command line | `sg-bus-timings-cli-2.10.8-all.deb`, or `sgbus` |
| Windows command line | `sgbus.exe`, or `sgbus-2.10.8-windows.zip` with Node.js |

The Linux files need Ubuntu 22.04, Debian 12 or newer.

The desktop and command-line files join the release a few minutes after it's out. Windows SmartScreen: More info > Run anyway. macOS, the first time: System Settings > Privacy & Security > Open Anyway.

## Updating

**Android**: tap **Update** on the bar at the top of the app, or the download-arrow button in the Edge Tray.

**Windows (`.exe`), Mac and AppImage**: the app updates itself. **Windows (`.msi`), `.deb` and `.rpm`**: a notification says 2.10.8 is out; install the new one over the old one.

**Wear OS**: nothing has changed on the watch, so there's no hurry to install 2.10.8 on it.

**Command line**: nothing has changed of its own; it's numbered 2.10.8 to stay in step.

Your favourites and settings stay when you update.

## What's new

### Website, Android and desktop apps
- **Change destination**: going somewhere else now? On a trip, tap Change destination. Navigate opens from where you are; set the new place, open a way and tap Go this way. It's still the one trip: its name and end change in Your trips and on a shared link, and getting there earns its uwuCoins in full. A ride you're on ends at the stop you're at or have just passed, and counts as ridden that far. Undo puts the trip back.
- **Get off here**: on a trip, Route from here on a stop's timings, and both tabs of a bus's route, pick out the stop where you get off in green and scroll to it. It shows on any bus that stops there, not only the trip's own.
- **Start trip asks first**: with a trip still going, starting another asks before ending it. Ending it earns uwuCoins for the rides so far, as End trip would; Cancel carries on with the trip you're on.

### Android app
- **Other apps in their own window**: maps, the browser, Telegram, the Play Store, whatever you share to and the phone's Settings pages now open in a window of their own, with their own card in Recents, so you can switch back and forth without leaving either.

### Telegram bot
- **📍 Change destination**: under the trip's card. The bot opens /nav from where you are; send the new place, open a way and tap 📍 Go this way. The same trip goes there, as on the website.
- **🛑 Get off here**: on a trip, Route from here marks the stop where you get off, opens on its page and says how many stops on it is.
- **Asked first**: starting a trip while one's going asks before ending it: 🏁 End it and start, or Cancel.
