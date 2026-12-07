Pick the bus stops you like to use at each of your places: their next buses show under the place and on Glance, and Navigate finds a way through one and tags it Your stop. Sync now copies your places' stops and buses, your preferred buses, your fare type and how Navigate sorts its ways, the Telegram bot included.

## Download

| Device | File |
|---|---|
| Android 7.0 or newer | `sg-bus-timings-2.11.0.apk` |
| Wear OS 3 or newer watch | `sg-bus-timings-2.11.0-watch.apk` |
| Windows 10 or 11 | `sg-bus-timings-2.11.0-setup.exe` (or the `.msi`) |
| Mac with Apple silicon, or Intel | `sg-bus-timings-2.11.0-mac-arm64.dmg`, or `-mac-x64.dmg` |
| Debian, Ubuntu, Mint; Fedora, openSUSE, RHEL | the `.deb`; the `.rpm` |
| Any other Linux (with GTK 3 and WebKitGTK 4.1) | the `.AppImage` |
| Linux command line | `sg-bus-timings-cli-2.11.0-all.deb`, or `sgbus` |
| Windows command line | `sgbus.exe`, or `sgbus-2.11.0-windows.zip` with Node.js |

The Linux files need Ubuntu 22.04, Debian 12 or newer.

The desktop and command-line files join the release a few minutes after it's out. Windows SmartScreen: More info > Run anyway. macOS, the first time: System Settings > Privacy & Security > Open Anyway.

## Updating

**Android**: tap **Update** on the bar at the top of the app, or the download-arrow button in the Edge Tray.

**Windows (`.exe`), Mac and AppImage**: the app updates itself. **Windows (`.msi`), `.deb` and `.rpm`**: a notification says 2.11.0 is out; install the new one over the old one.

**Wear OS**: nothing has changed on the watch, so there's no hurry to install 2.11.0 on it.

**Command line**: update for `sgbus place stops`.

Your favourites and settings stay when you update.

## What's new

### Website, Android and desktop apps
- **Stops you like to use**: once a place has a point, its form lists the bus stops within 400 m of it, nearest first, with each one's code and distance. Tick the ones you'd rather use there, up to 10. Moving the place clears them.
- **Their next buses**: each ticked stop shows its next few buses under the place, soonest first, kept fresh while Places is open. Tap one for its timings. Glance shows them too.
- **Your stop in Navigate**: going from or to within 400 m of the place, a way that gets on or off at one of its stops is tagged Your stop and comes next in Best, after Your bus. If none of the ways found uses one, Navigate adds the best way that does, as long as it isn't much slower.
- **Sync copies more**: your places' preferred stops and buses, Preferred buses, Fare type and how Navigate sorts its ways, between your devices and the Telegram bot.
- **Clearer timings button**: on a way's bus, the button names the buses it shows, such as "65, 61, 154 timings at Opp Mattar Stn Exit B".

### Telegram bot
- **🚏 Stops to use here**: on a place in /places, tick the stops within 400 m you'd rather use. The place's card lists their next buses, and /nav tags a way through one ★ Your stop.
- **/sync copies more**: your places' stops and buses, preferred buses, fare type and /nav's sort now go both ways with the web app and the Android app.

### Command line
- **`sgbus place stops`**: `sgbus place stops home` lists the stops within 400 m to pick from, and `sgbus place stops home 84031` sets them. `sgbus nav` tags a way through one ★ Your stop.

### Service alerts
- **Notices for new buses and stops**: an LTA notice for a bus or stop that's new is now matched to it once LTA lists it, so it shows on that bus and stop.
