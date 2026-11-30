How crowded each MRT and LRT station is now, and today's forecast, from LTA's crowd levels; lifts out of service at stations, with notifications for them; and arrows round Explorer's cards to hop to the stops and stations next door. Navigate changes to the Circle Line's Dhoby Ghaut shuttle at the least crowded station, and the last call waits until you've really left the stop before yours. On every platform.

## Download

| Device | File |
|---|---|
| Android 7.0 or newer | `sg-bus-timings-2.9.0.apk` |
| Wear OS 3 or newer watch | `sg-bus-timings-2.9.0-watch.apk` |
| Windows 10 or 11 | `sg-bus-timings-2.9.0-setup.exe` (or the `.msi`) |
| Mac with Apple silicon, or Intel | `sg-bus-timings-2.9.0-mac-arm64.dmg`, or `-mac-x64.dmg` |
| Debian, Ubuntu, Mint; Fedora, openSUSE, RHEL | the `.deb`; the `.rpm` |
| Any other Linux (with GTK 3 and WebKitGTK 4.1) | the `.AppImage` |
| Linux command line | `sg-bus-timings-cli-2.9.0-all.deb`, or `sgbus` |

The Linux files need Ubuntu 22.04, Debian 12 or newer.

The desktop files join the release a few minutes after it's out. Windows SmartScreen: More info > Run anyway. macOS, the first time: System Settings > Privacy & Security > Open Anyway.

## Updating

**Android**: tap **Update** on the bar at the top of the app, or the download-arrow button in the Edge Tray.

**Windows (`.exe`), Mac and AppImage**: the app updates itself. **Windows (`.msi`), `.deb` and `.rpm`**: a notification says 2.9.0 is out; install the new one over the old one.

**Wear OS**: nothing has changed on the watch, so there's no hurry to install 2.9.0 on it.

Your favourites and settings stay when you update.

## What's new

### Crowd levels
- **How crowded, on a station's card**: in Explorer, each line's crowd now, Low, Moderate or High, from LTA's platform crowd levels, read every 10 minutes. Every MRT and LRT line has them.
- **Today's forecast**: a bar for each half hour from 05:00 to 01:00, in green, amber or red, with now outlined.
- **Rings on the map**: each station's dot has a ring in the colour of its busiest line now.
- **On Navigate's train rides**: setting off now, each ride says how crowded the station you board at is.

### The Circle Line's Dhoby Ghaut shuttle
- **Changed at the least crowded station**: a way round the Circle Line to Dhoby Ghaut, Bras Basah or Esplanade changes to the shuttle at the least crowded of Stadium, Nicoll Highway and Promenade, and says why.

### Lifts out of service
- **In Service Alerts**: Station lifts lists every lift out of service, by station, the part it serves and its lift ID, with a filter past five.
- **In Explorer and Navigate**: a station's card lists its lifts out, its dot gets a small dark badge, and a train ride warns where it's boarded or left.
- **Notifications**: Station lifts under Notify me, for every lift, or only those at your favourite navs' stations. Only those stations' codes go to the server.

### Explorer
- **Next door**: arrows round a stop's or station's card, one for each stop or station next to it, pointing the way it lies. Tap one to hop there.
- **Every way**: a station has one for every line's both ways; a bus stop one for each stop a bus goes to next or came from, and **Arrows follow** narrows them to one bus.
- **Arrow keys**: on a computer, they hop too.

### Get Off Alert
- **A surer last call**: "Ring the bell NOW" and "Get off at the next station" come only once the trip is sure you've left the stop before yours, never as you come up to it or wait there.

### Telegram bot
- **How crowded**: a station's Train times starts with each line's crowd now and when today's forecast has it busiest, then its lifts out.
- **/nav**: each train ride says the crowd where it's boarded, the Dhoby Ghaut shuttle change is at the least crowded station, and lifts out are warned of.
- **Station lifts**: in /alerts, and a fourth row in /sub: Every lift, My navs or Off.

### Linux command line
- **`sgbus trains`**: how crowded each line is now, today's busiest times and the lifts out.
- **`sgbus alerts`**: Station lifts, between Trains and Traffic.
