Icons for your places and favourite lists, in an order of your own; your trip stats as a picture, and your 2026 in an 18-second video; spoken stops; Google Maps and Waze beside Citymapper; and Malaysia, Singapore and Brunei's map offline. The command line comes to Windows, and a privacy policy joins every platform.

## Download

| Device | File |
|---|---|
| Android 7.0 or newer | `sg-bus-timings-2.10.0.apk` |
| Wear OS 3 or newer watch | `sg-bus-timings-2.10.0-watch.apk` |
| Windows 10 or 11 | `sg-bus-timings-2.10.0-setup.exe` (or the `.msi`) |
| Mac with Apple silicon, or Intel | `sg-bus-timings-2.10.0-mac-arm64.dmg`, or `-mac-x64.dmg` |
| Debian, Ubuntu, Mint; Fedora, openSUSE, RHEL | the `.deb`; the `.rpm` |
| Any other Linux (with GTK 3 and WebKitGTK 4.1) | the `.AppImage` |
| Linux command line | `sg-bus-timings-cli-2.10.0-all.deb`, or `sgbus` |
| Windows command line | `sgbus.exe`, or `sgbus-2.10.0-windows.zip` with Node.js |

The Linux files need Ubuntu 22.04, Debian 12 or newer.

The desktop and command-line files join the release a few minutes after it's out. Windows SmartScreen: More info > Run anyway. macOS, the first time: System Settings > Privacy & Security > Open Anyway.

## Updating

**Android**: tap **Update** on the bar at the top of the app, or the download-arrow button in the Edge Tray.

**Windows (`.exe`), Mac and AppImage**: the app updates itself. **Windows (`.msi`), `.deb` and `.rpm`**: a notification says 2.10.0 is out; install the new one over the old one.

**Wear OS**: the watch gets a Privacy policy link and nothing else, so there's no hurry to install 2.10.0 on it.

**Windows command line**: put `sgbus.exe` in a folder on your PATH. `winget install UwuApps.SGBus` will work once winget has it listed, within a few days.

Your favourites and settings stay when you update.

## What's new

### Places and favourites
- **Icons for your places**: tap a place's menu and **Change icon**, and pick from nearly 300, from bubble tea and satay to swimming, karaoke and places of worship. Home and Work keep their own.
- **Everywhere it shows**: in Places, under Navigate's ends, in the search boxes, on Glance and on Explorer's card for its stop.
- **In your own order**: drag a place by the dots at the start of its row. Home and Work stay first.
- **Icons for your lists**: **Change icon** on a list's tab, and its stops wear it in place of the star. **Reorder lists** drags the tabs.
- **In the search boxes**: your places have a tab of their own, and your favourite stops the star tab, each with its icon.
- **Sync**: your places' and lists' order and icons go across with the rest.

### Your trips
- **Share my stats**: one picture of your trips, rides, time on the move, Trip Mix and Trip Modes, in your colours, to share or save.
- **Your 2026 in a video**: 18 seconds, upright for stories, to Dazzling by Kei Morimoto: your trips, your mix and modes, your most-ridden bus and line, and the year on one page to share. On the website and the Android app.
- **Made on your device**: nothing about your trips is sent anywhere unless you share it.

### On a trip
- **Your bus's next times**: while you wait, a line over the bar has your bus's next three times there, checked every 30 seconds.
- **Timings on the timeline**: each bus ride has a **Timings** button, for its bus at the stop you get on at.
- **Spoken stops**: turn them on in Settings and each stop is said as it comes, with the Get Off Alert, the last call and "You've arrived". In the Android app, only ever in earphones or hearing aids.

### Directions
- **Google Maps**: beside Citymapper, for walking to a stop and for Navigate's walks.
- **Waze**: driving asks **Drive with Waze?** first. **Open Waze** opens its directions there, and a trip still carries on.
- **Walks in your language**: the live map's turns are said in the language you've set.

### Explorer
- **Malaysia, Singapore and Brunei, offline**: one download of about 230 MB, from uwuMaps, beside Just Singapore. **Stop** keeps what came, and downloading again carries on.
- **Further on the map**: with it saved, scroll and zoom out over all of Malaysia and Brunei.

### Service Alerts
- **Tabs**: All, Trains, Station lifts, Roads, Newsfeed and Notifications. It opens on the one you were on.

### Theme
- **Hue and intensity**: in Your colours, a **Hue** slider turns the colour round the wheel, and **Soft**, **Natural**, **Bright** and **Bold** set how strong.
- **Rising** is coral pink now.

### Help
- **Shake to report a bug**: on an Android phone, a hard shake asks **Report a bug?**. Turn it off in Trips and alerts.
- **Privacy policy**: at sgbus.uwuapps.org/privacy, and linked from Settings, the bot, the command line and the watch.

### Android app
- **Ask by voice**: "Open Navigate in SG Bus", "Show Bedok Int on SG Bus" or "Get me to Orchard on SG Bus", to Google Assistant or Gemini.
- **Favourite stops as shortcuts**: up to six, after the usual ones when you hold the app's icon.
- **The trip stays**: swiping away its notification puts it back while the trip runs. **End trip** ends it.
- **Explorer's map**: the operators' credits fade away after a few seconds, and the compass sits in line under the side buttons.

### Desktop app
- **Offline maps**: the same two maps, kept on the computer.
- **Save as image**: copies your stats' picture and saves it in Downloads.

### Telegram bot
- **Google Maps**: in a stop's Directions, beside Citymapper.
- **/privacy**: the privacy policy, and a button for it in /settings.
- **Your places' order and icons**: kept through /sync, so they come back the same.

### Command line
- **On Windows**: `sgbus.exe` has everything inside it. Routines arrive as Windows notifications once Task Scheduler runs them: `sgbus routine add` prints the one line to set that up.
- **Pick from a list**: every list is numbered. Up and Down, then Enter, or type its number. `sgbus pick 3` picks from the last one.
- **In the web and app terminals**: tap a numbered line to pick it.
- **`sgbus privacy`**: the privacy policy's link.

### Wear OS
- **Privacy policy**: at the foot of the watch app, opened on your phone.
