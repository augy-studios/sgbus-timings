# SG Bus Timings

A Progressive Web App (PWA) for real-time Singapore bus arrival timings.

## Features

### Live Bus Arrivals
- View real-time bus arrival ETAs for any Singapore bus stop
- Up to 3 upcoming buses shown per service, with the operator
- Load status indicators: **SEA** (Seats Available), **SDA** (Standing Available), **LSD** (Limited Standing)
- Wheelchair accessibility (WAB) and bus type (single, double or bendy) badges
- Estimated distance of each incoming bus along its route to the stop (the straight line where that isn't known)
- Today's first and last bus for each service at the stop
- **Pick a bus** to narrow the timings to one service (even one not running right now), and **Show all services** to widen them back out
- **Directions** to the stop in Google Maps or Citymapper

### Bus Stop Search
- Search by stop name (e.g. `Orchard`) or 5-digit stop code (e.g. `84009`)
- Tapped while empty, it drops down your past searches, your **Favourites** (each wearing its list's icon) and your **Places**; a place picked opens its stop, or the stops near it (`js/recents.js`, `openSavedPlaceStops` in `script.js`)
- Search by bus number (e.g. `22`, `NR7`) to open that bus's route
- Autocomplete dropdown with matching buses and up to 20 stops
- Filter results to a specific service by appending the bus number (e.g. `84009 174`)
- **Stops near me**: a card on Bus timings' page lists the 8 nearest stops to your location, favourites pinned, while no stop's timings are open. It looks for you by itself only once location's allowed (Glance's `sgbus_glance_near`, or the browser's permission); until then it has a **Show stops near me** button. A stop's **Back to nearby stops** returns to the list
- A 6-digit postal code (e.g. `519599`) lists the 8 stops nearest that address, in the search box or either end of the route planner. Looked up with OneMap; set `ONEMAP_EMAIL` and `ONEMAP_PASSWORD` in Vercel for the API token, renewed every 3 days

### Favourites
- Star bus stops, buses and planned routes; each appears as a one-tap chip
- Favourite buses are starred and pinned in every stop's timings
- **Buses at stops**: the star on a bus's row in a stop's timings saves that bus at that stop only, as LTA's MyTransport does (`sgbus_fav_stop_buses`, `toggleFavStopBus` in `script.js`). Favourites lists them under **Buses at stops**, a chip per stop; tapped, the stop's timings for just those buses, **Show all services** a tap away. They're pinned in that stop's timings, and on Glance that stop's card has just them
- **Lists**: tabs at the top of Favourites. **Favourites** comes first, has every favourite and can't be deleted or renamed; **New list** makes a named group of some of them (stops, buses and buses at stops), with **Choose what's in it**, **Rename**, **Change icon**, **Reorder lists** (drag each list's handle) and **Delete list** (`sgbus_fav_lists`, `renderFavLists` in `script.js`). A chip's cross in a list takes it out of that list only; a favourite removed from Favourites leaves every list too. Navs and bus-only routes are in Favourites only
- A list's icon (one of the icons below, `icon` on the list) is on its tab, and a stop or bus in it wears it in place of the star: the search boxes' Favourites tabs, Glance's stops menu and stop cards, and Explorer's card (`favIconFor`, `customIconAt` in `script.js`)
- Each list with a stop in it is a choice of its own in Glance's stops menu (`js/glance.js`, `keepTo`): its stops, each card keeping to the list's buses there, or every bus at a stop the list has no buses for
- Choose whether favourite buses and stops pin to the top or bottom of lists
- Favourites are persisted in your browser's local storage
- Favourites open in their own window from the star at the top of the Edge Tray
- **Sync favourites with another device** (stops, buses, buses at stops, routes, navs and lists) from Settings: show a code (with a link and QR code) on one device, enter it on the other, then tick which favourites to import or export, or select all. Copying only adds, never removes, except where there's one of a thing: your name, a setting, and **Order and icons** (your places' order and icons, and your lists'), where taking the other's replaces this device's whole order and every icon (kind `arrange`, `js/sync.js`). A place or list carries its icon too
  - Peer to peer over WebRTC, as in [STUN-p2p-spec.md](../docs/STUN-p2p-spec.md), with a Cloudflare TURN relay as the fallback ([CFTURN-p2p-spec.md](../docs/CFTURN-p2p-spec.md)): the joining device tries the direct way first (15 s), then, after "Trying another route…", once more through the relay (up to 20 s) with short-lived keys from `api/turn.js`. A code that needed the relay is remembered for the tab (or app run). If both fail: "Could not reach the other device. Try joining the same wifi, or turn on a hotspot on one and join it from the other." Never suggest mobile data as a fix
  - PeerJS's public broker introduces the two devices and sees their IP addresses, and each device learns the other's; the favourites themselves never pass through a server. Through the relay, Cloudflare sees both IP addresses and how much passes, never the content, and the other device sees Cloudflare's address

### The Edge Tray
- Favourites, Navigate and Service alerts, then the Telegram bot, coffee, the guide, Settings and the theme, as a column of glass buttons fixed at the top corner of the screen (sg-psi's tray); the weather stays under the search box. There's no top bar: the greeting sits above the search box and scrolls with the page
- Its arrow tab tucks it away at the edge of the screen and remembers that; Settings puts it on the left or the right
- Navigate (both its tabs) and Service alerts open as windows over the page (`.panelModal`, `showPanel` in `js/ui.js`); a tap outside closes them, and opening a stop's timings or starting a trip from one closes it
- On a touch screen, pressing and holding any button with a `title` (or `aria-label`) shows it in a label beside it, as a mouse's hover does, and the tap that ends the hold is swallowed (`js/ui.js`). A note says so the first time the site's opened on a touch screen

### Incoming Buses Bar
- Visual summary of the next arriving bus across all services at the current stop
- Sorted by ETA (earliest first) and colour-coded by load status

### Bus Service Route
- Click **Route** on any service, or search a bus number, to view its full route
- Shows where it starts and ends (or where a loop service turns), and the interchanges, stations and hospitals it passes
- Both directions with a tab switcher, and your favourite stops on the route listed first
- **Route from here** lists only the stops still ahead of the one you're at
- Tap any stop to open its timings for that bus

### Route Planner (Navigate's Bus only tab)
- Navigate has two tabs, **Bus and train** (`#navSection`, `js/nav.js`) and **Bus only** (`#plannerSection`, `js/planner.js`), each its own panel. Switching carries the ends across (a place to the stop at it, or the nearest within 150 m; a stop to its place) and the time picked; the Edge Tray's Navigate opens the tab used last (`sgbus_nav_mode`)
- Pick a start and end stop (typed, or near your location) to see every bus that runs from one to the other without a change, heading the right way
- With one end set, the stops offered for the other (typed suggestions, stops near you, or near a postal code) list those with a bus straight there first, tinted and naming the buses
- When no single bus does, the quickest five journeys with up to three changes and short walks
- Picked the stop on the wrong side of the road? When the buses for your trip go from the stop across the road, the planner says so, with a button to swap it in
- Open a journey part by part with live timings, which bus you'd catch at each change, and a rough arrival time
- A bus opened from a route or journey says how many stops it has left to go

### Service Alerts
- **Service alerts** under the search box opens a card with train service alerts (disrupted lines, affected stations, free buses and shuttles, service notices) and traffic incidents across Singapore, the ones that can block or reroute a bus listed first. From `/api/service-alerts`, never served from the offline cache
- Its tabs: **All**, **Trains**, **Station lifts**, **Roads**, **Newsfeed**, and **Notifications** for what to be notified of (`showTab` in `js/alerts.js`, kept in `sgbus.alertsTab`)
- A bus message naming stops being skipped has **Show in Explorer** under it, for all of them on the map; the stops' timings, their Explorer cards and a trip on such a bus say so too (`js/skips.js`, [docs/skipped-stops-spec.md](../docs/skipped-stops-spec.md))
- **Notify me** turns on notifications that arrive with the app closed, chosen separately for **train service alerts** and **traffic alerts**: each **Off**, **All updates**, or **Disruptions only** (train disruptions / accidents, breakdowns, road blocks, diversions and the like). The same choices as the Telegram bot's `/sub`
- Web Push, sent by a Vercel cron function (`api/push/poll.js`, every minute) with subscriptions kept in Upstash Redis. One-off setup in [SERVICE-ALERTS-SETUP.md](SERVICE-ALERTS-SETUP.md). On iPhone and iPad, only from the app added to the Home Screen
- Tapping a notification opens the card, as does `#alerts`
- A disruptions bar along the top, under the update bar, only while a train line is disrupted or delayed; checked every two minutes while the site is on screen, with **Details** for the card and **Hide** until the disruption changes

### Navigate
- **Navigate** gets you from any place to any other by bus and train: addresses, buildings, postal codes, stations, bus stops (by LTA's short forms too, as the stop search), Google Maps links, GPS coordinates (`1.35, 103.85`), plus codes (`6PH57RQ8+X2`, or `7RQ8+X2` in Singapore) or your location, at either end
- A Google Maps link, full or short (`maps.app.goo.gl`), is read by `/api/places` (`api/_lib/gmaps.js`) for the place it points at: its pin where the link has one, otherwise its address looked up on OneMap. Things shared into the installed app (the manifest's `share_target`, `/?text=...&url=...`) go into **To**
- Lists the best journey for every mix of buses and trains and every last bus or line (up to four vehicles), not just the fastest, so a bus to your door stays beside a quicker one with a long walk, with OneMap's timetable-based time where it rides the same way and a warning on lines LTA reports disrupted
- **Sort** over the list (`js/ways.js`, kept): **Best** (each minute walked counts 1.5, and your buses first), **Fastest**, **Least walking**, **Fewest changes**; each way is tagged with what it's best at, and **Your bus** where it rides one of your preferred buses (Settings' **Preferred buses**, for going anywhere, and each place's own in **Places**, for going there)
- Each way in the list, leaving soon: **Live** and every bus that goes straight from its first stop to where you'd get off, with the next three in the colours of how full each is (`/api/bus-arrivals`, the route list for which buses go straight there); opened, the same for each bus ride
- Each way's fare, roughly: PTC's distance fare (January 2026) for the whole way's distance on buses and trains, by card, for Settings' **Fare type** (Adult, Student, Senior citizen or PwD, Workfare); $1 more for adults on an express bus; none across the Causeway. Update the tables in `js/ways.js`, `flutter/lib/features/nav/ways.dart` and the bot's `telegram-bot/src/ways.py` at each fare review
- An end more than 900m from any stop or station is reached through the nearest ones up to 3km away, with a note saying how far the nearest stop is
- Open one part by part, with live timings for every bus ride; save it to Favourites (Navs); **Share** sends its link, part filled in or not, with **Your location** sent as `here` so it's whoever opens it. The Bus only tab has the same **Share**
- The router is `api/_nav/` over the bus routes and a vendored MRT/LRT network (`scripts/vendor-rail.mjs`, from cheeaun/sgraildata via mrtroute-game); the Telegram bot's `/nav` uses the same `/api/nav`

### Get Off Alert
- On a trip (**Start trip** on a nav or a planned journey, or **Get Off Alert** on a bus's route and then the stop you're getting off at), the site follows your live location and alerts you two stops before each change and the end: "OFF" vibrated in Morse code, three beeps and a notification
- Keeps the screen awake while the trip runs, since a website only gets your location while it's open; underground it goes by the expected ride time
- In the background, with notifications allowed, the server takes over: `api/push/trip-poll.js` (Vercel Cron, every minute) follows your bus from LTA's live bus positions, or the clock for trains, and pushes the alert. Uses the Service Alerts setup (Redis, VAPID keys, `CRON_SECRET`)
- Each bus ride is followed along its road, not the straight lines between its stops: `GET /api/road?points=...` (the ride's stops) routes through them on OSRM's car router (cached a month at the edge), and a fix within 100 m of that road places you on it. Without it, the straight lines, with room for the road to bend away from them on a long stretch
- The trip bar's strip (`tripStrip` in `js/trip.js`): the part you're on as a line from where it starts to where you get off, a dot for each stop, filled as you pass, a ring where you are; over it the stops, minutes and distance left to there, and an icon for each part of the trip
- Tap the trip bar for the timeline: the stops ahead, with a blue dot where you are, redrawn 20 times a second so it glides between stops. Tapping a bus stop on it closes it and scrolls down to that stop's timings for the bus (a bus ride's `codes`, from `/api/nav` or the route)
- **Back** and **Next** on the trip bar move the trip a part (a ride or a walk) by hand. Back restores where you'd got to on the part before (or its start, if you'd finished it) and re-arms its alerts; the app sends `movedAt` with the trip, and the server's merge (`api/push/trips/[id].js`) lets a hand move stand over its own place
- Boarding is noticed without the road too: a fix off the bus's road falls back on the straight lines between its stops, and one within 250 m of a stop 150 m or more down the route counts as on board, once you're 150 m from the first stop (less a rough fix's error). A fix 150 m down the next ride (100 m further from the walk's end than you've been, 300 m without the accelerometer, or off the ride you were on) moves the trip on to it, on board
- Walking is told from riding by the accelerometer (`Motion` in `js/trip.js`, `devicemotion`): steps are peaks in the acceleration above gravity, and walking is 7 in 5 s at an even rhythm, which a bus's bumps aren't. Walking never counts as boarding; your first steps within 250 m of a ride's last stop end the ride; and on a walk with no good fix, steps (0.7 m each, against 1.3 times the straight line) move you along instead of the clock. iOS asks for it as the trip starts
- **Get ready to board**: while you wait at the stop for a bus ride's bus (not yet seen on board), its live timing there is checked, and at about a minute away a notification, two buzzes and the bar say so, once per ride. The server sends it too while the app's in the background (`api/_push/trip.js`, `boardStep`), and each side tells the other it's been said (`readied`)
- With the phone's keyboard up (typing in a search box or Navigate's ends on a trip), the bar shrinks to one line, the trip and where you're at, so the page has the room; put the keyboard away and it's all back (`data-keyboard`, `fitKeyboard` in `js/trip.js`)
- On by default; Settings turns it off

### Your trips and stats
- Every trip taken with the Get Off Alert is kept in **Your trips** (the bar chart in the Edge Tray), by week, once at least one ride was taken (`js/history.js`)
- Each ride's wait and ride time, measured from when the fixes showed you board where they could, the plan's otherwise; walking is always the plan's
- **Trip Mix** (walking, waiting, riding) and **Trip Modes** (rides by bus operator, MRT and LRT); a trip can be planned again, shared as a directions link, or deleted
- **Share my stats** and **Save as image**: Total Stats, Trip Mix and Trip Modes as one 1080 × 1350 picture, drawn on the device in the colours on show (`statsImage` in `js/history.js`), through the share sheet where the browser can send a picture, otherwise saved

### Places
- **Places** (the bookmark in the Edge Tray) keeps Home, Work and any other place, named as you like (`js/places.js`); each is a button under Navigate's ends, on both its tabs
- Your own places go in the order you drag them into by their handles (or the arrow keys on a focused handle), under Home and Work, which stay at the top (`wireReorder` in `js/ui.js`)
- Each of your own places can wear an icon, picked from its menu's **Change icon** or the form's **Icon** (`js/icon-pick.js`): over 700, Lucide's (lucide.dev, ISC), Tabler's for the place types Google Maps has and Lucide lacks (tabler.io/icons, MIT, stored as `tb-<name>`), animals from IconOven (MIT, `ov-`), Lucide Lab (ISC, `lb-`) and UIX Icons (MIT, `ux-`), Wildicons' pixel art (MIT, `wi-`, drawn filled on a 32 grid), and a few drawn in their style (rice, noodles, bubble tea, satay, dumplings, durian, a picnic basket and blanket, a dharma wheel), by category (general, food and drink, shopping, health, school and work, sport and fun, outdoors and pets, five of animals (pets and farm, wild animals, birds, sea life, bugs and reptiles), Pixel animals, Pixel plants, places of worship, love and dates, travel, home and errands), made into `js/place-icons.js` and the app's `lib/data/place_icons_data.dart` by `node scripts/vendor-place-icons.mjs`, with Lucide's and Tabler's tags for the picker's search. It shows wherever the place does: Places, Navigate's buttons and Places tab, Glance, Bus timings' search and Explorer's card
- Navigate's From and To also offer your favourite stops, on their own **Favourites** tab
- Each place can have **buses you like to take here** (`sgbus_place_buses`, by its point, `js/ways.js`): going there, Navigate tags a way on one as Your bus and puts it first in Best
- Tap one for the way there; its menu edits, shares (a `/go` link) or deletes it

### Past searches and calendar
- Tapping into a search box drops down past searches (last 24 hours, then earlier) with tabs for your Places (the Edge Tray's bookmark), your Favourites and, in Navigate, calendar events (`js/recents.js`). Past searches are kept in the browser, last 50
- **Calendar**: a private iCal link, read through `POST /api/calendar` (https only, public hosts, not stored or logged), or an imported `.ics` file read in the browser, or, in the Android app, the phone's own calendar. Events with a location for the next 14 days; tap one to Navigate there arriving by its start (`js/calendar.js`)

### The live map
- **Live map** (`js/map.js`, drawn by `js/map-engine.js`): MapLibre GL over OpenFreeMap's vector tiles, with the buildings in 3D, or Leaflet over OpenStreetMap's own (`vendor/leaflet/`) where there's no WebGL or OpenFreeMap doesn't answer; loaded the first time it opens, full screen, following your location. Replaces Google Maps: a stop's Directions, a walk in a nav, `#map/<stop>` and `#map/<lat>,<lng>~<name>` (the Telegram bot's Live map button) walk you there turn by turn, from `GET /api/walk` (OneMap's walking router, OSRM's as a fallback, a straight line without either; cached a day at the edge), asked again if you stray
- On a trip, the trip bar's map button shows every ride and walk, the stops and you; pins where the trip starts and ends, a speech bubble over each stop ahead where you board, change or get off (`js/map-marks.js`, the engine's `mark()`), and you as what you're riding once you're on it (a bus, a train, or a car or bike on a part you drive or cycle); a shared trip's viewer follows the sharer's dot on it
- Kept light: markers moved rather than redrawn, fixes drawn at most once a second, and everything the map fetches cached by `sw.js`, outside the site's versioned cache: MapLibre itself and OpenFreeMap's fonts, sprites and styles (`MAP_CACHE`), its vector tiles (`VECTOR_CACHE`, each week's at its own address), and for the Leaflet fallback, OpenStreetMap's tiles (cache-first, 2,000 tiles, refreshed after 14 days). OneMap's tiles aren't used (they lag); tiles that failed are asked for again once the signal's back
- **Shuttle buses** (help desk #13 and Augy, 2 November 2026, `js/campus.js`): NUS's and NTU's internal shuttles, and the island's others anyone can ride (`data/campus/shuttles.json`: IKEA Tampines', Changi Airport's, KKH's, SGH Campus' (Orange, Blue and Car Park H, with the Orange and Blue's shorter hours on eves of public holidays, `ph_eve`), Mandai's, Clarke Quay's, Orchid Country Club's, the TS1, and the Novotel and Mercure on Stevens' for hotel guests), each from its operator's own timetable, cited in the file. Augy's NUS and NTU data as he sent it, `data/campus/nus.json` and `ntu.json`, with `data/campus/config.json` for what's easy to change: route and university colours, NUS's term dates and each university's credit. Explorer draws each route as a thin line in its colour, along its road from `data/campus/roads.json` (made by `node scripts/shuttle-roads.mjs` from OpenStreetMap through OSRM; run it again when a route's stops change, as a road is used only while its `at` matches the route's stops), drawn at once and offline; a route the file hasn't got for its stops asks `/api/road`, straight till it answers and the stops LTA hasn't got as dots of their own, the paid ones only with Settings' **Shuttle buses** on **Free and paid**. A stop's card on the map, and Bus timings under its live buses, list the routes there: "Every 4–6 min", the next departures from its terminal, or when the next bus is, with its fare or who may ride it, and "Live: 4 min" from the operator's tracker where there is one (`/api/shuttle-live`, Leisure Frontier's: IKEA's and the Stevens hotels'). Bus timings' search finds a route by its code (A1, CL-B) for a window of its own, and a stop only shuttles use by its name (PGP). Navigate rides them (`js/nav-core/campus.js`): the timetable's mean wait to board, ~15 km/h between stops, never one that isn't running, a paid one only with **Free and paid** (`&shuttles=paid`), a hotel's or condo's only to or from it. A route or group with `ends` (its last day, a Singapore date; IKEA's, 31 December 2026, help desk #22) has a notice at the top of every way and trip on it until then; from the next day Bus timings and the map's cards say Discontinued in place of its times, with no live times, Explorer moves its lines and its own stops to a **Discontinued shuttles** layer (off until turned on, kept in `sgbus_explorer_layers_on`, in Layers only once a route has ended), and Navigate never boards it, by the trip's own date. Singapore's day, with public holidays as Sundays (`When.isHoliday`). Add each academic year's term dates to `config.json`

### In the Android app
- The site is also an Android app, `org.uwuapps.sgbus` (`../flutter/`): from 2.0.0 the site in Capacitor's WebView and from 2.4.0 its own Flutter screens, with native plugins for what a web page can't do
- `js/app-bridge.js` talks to the app: from 2.0.0 straight to its plugins through Capacitor's bridge (`AppBridge.call`, `AppBridge.on`); for 1.1.0 and 1.2.0 (Bubblewrap), over Chrome's postMessage for Trusted Web Activities. In a browser neither is there, and nothing changes
- In the app: the Get Off Alert follows the trip with the screen off (`js/trip.js`, the app's TripPlugin), Service Alerts come through Firebase Cloud Messaging (`js/alerts.js`, `api/_push/fcm.js`), the Calendar tab reads the phone's calendar (`js/calendar.js`), and a card's value is read over NFC (`js/card.js`, the tray's card button). The website keeps its own versions of each that a browser can do
- Back (from 2.2.7, the app's `backtwice`): with nothing open over the page, on any page, the first press says "Press back again to exit" and a second within two seconds leaves, to the background (`MainActivity`). Switching pages adds no step to the page's history in the app (`Steps.page` in `js/ui.js`), so Back never walks back through the pages; in a browser, and in an older app, it still does
- Links into the app name its package, with a fallback for phones without it: the SimplyGo button (`intent://open/simplygo...`, falling back to SimplyGo's Play Store page), the calendar permission prompt for 1.1.0 to 1.2.0 (`intent://calendar/permission...`) and the app's updater (`intent://update...`). From 2.0.0 the app follows them itself (`SgBusPlugin.shouldOverrideLoad`)
- `js/app-update.js` shows a bar when the app is older than its newest GitHub release, read through `GET /api/app-release` (cached 10 minutes at the edge, so GitHub's per-IP limit isn't shared by every phone). From app 1.2.0, Update has the app download and install it; on 1.1.0, Download opens the release's page
- In Android's browsers, `app-update.js` (`offerApp`) also offers the app in a "Get the Android app" bar: **Google Play** (the app's Play Store page) beside **Download** (the newest APK on GitHub) and **Not now**. The app's own update page, on Google Play's copy, is Play's in-app update (`flutter/README.md`).
- `.well-known/assetlinks.json` vouches for the app's signing key, with `handle_all_urls` (the site's links open in it) and `use_as_origin` (1.1.0 to 1.2.0's message channel)

### In the desktop app
- The site was also a Windows and Linux app in Electron (2.0.0 to 2.4.8; `desktop/` is in git history); from 2.5.0 the desktop app is the Flutter app (`../flutter/`, its desktop layer in `lib/desktop/`). In Electron, `window.sgbusDesktop` (its `preload.js`) lets the page show desktop notifications: `js/alerts.js` checks `/api/service-alerts` every minute there instead of Web Push, by the same rules as the server
- On Linux, where Chromium can't find its location, `sgbusDesktop.locate` (Electron 2.0.7 and later, the Electron app's `location.js`; the Flutter app's is `lib/desktop/location.dart`: a NetworkManager Wi-Fi scan looked up on BeaconDB) stands in for `navigator.geolocation` (`js/desktop-location.js`), and its errors' own explanation is shown (`locationMessage` in `script.js`)

### In Telegram
- The site is also the Telegram bot's Mini App, opened from the bot's menu button, `/start`'s Open web app, or a `t.me/<bot>?startapp=` link (`../telegram-bot/src/mini_app.py`)
- The head of `index.html` notices Telegram's launch data in the hash, keeps it where Telegram's script looks on a reload (sessionStorage) and takes it off the address before analytics or the router read it. A `startapp` page comes as its start parameter, with `-` for `/` and `_` for `,` (`map-84009` opens `#map/84009`)
- `js/telegram.js` then loads Telegram's script (only there) and fits the page to Telegram: its bar and background take the page's colour, its Back button steps back through what the page pushed (the live map), links out open in the browser and t.me links in Telegram, and swiping down doesn't close the app while the live map is open. The tray's Telegram button hides

### Weather
- The button at the right of the quick actions reads today's ranges across Singapore: temperature, 24-hour PSI and 1-hour PM2.5, lowest to highest region
- Tap it for today's weather: current conditions, the day's range and rain chance, the next hours, the two-hour rain nowcast, and PSI and PM2.5 by region with NEA's bands
- [Open-Meteo](https://open-meteo.com/) for the forecast; NEA's PSI and PM2.5 readings from [data.gov.sg](https://data.gov.sg/) (`DATA_GOV_KEY`)

### Report a bug
- Settings, Help and extras, **Report a bug** (`js/bug-report.js`): what went wrong (up to 2,000 characters) and an optional contact, with the app and its version, the device, the page and the language added, all shown before it's sent. `POST /api/bug-report` sends it as a Telegram rich message (Bot API `sendRichMessage`) from a bot to one or more chats: a heading, a table of what the form added, what was typed (escaped, so it's read as typed), and its pictures inside the message, uploaded with it. A chat that won't take a rich message gets it as before, plain text with the pictures replying to it, and Vercel's log says `bug-report: chat 1: rich message: …; sending it as plain text`. Set up: set `BUG_REPORT_BOT_TOKEN` and `BUG_REPORT_CHAT_ID` in Vercel (Production), then redeploy. `BUG_REPORT_CHAT_ID` takes several chats split by commas, e.g. `424242,-1001234567890,-1001234567890/17`: each gets the report at once, and it counts as sent if one took it (a chat that didn't is in Vercel's log as `bug-report: chat 2: …` with Telegram's reason). Without them, or if every chat fails, the form offers an email instead. Limited to 2 a minute per IP, and with Redis 6 an hour per IP and 60 an hour in all
- **The bot:** easiest is one just for reports: BotFather, `/newbot`, and its token is `BUG_REPORT_BOT_TOKEN`. The SG Bus bot's own token works for sending, but that bot runs on Telethon, which takes its updates, so `getUpdates` below shows nothing for it; a reports-only bot runs nowhere, so it does
- **Finding a chat's ID:** do the step for that kind of chat, then open `https://api.telegram.org/bot<token>/getUpdates` in your own browser (the token's a password: never paste it anywhere else) and find `"chat":{"id": …}` in the newest update. It lists the last day's updates
  - **You, or anyone, in a private chat:** open the bot and press **Start**. The ID is a positive number, e.g. `424242`. Each person has to start the bot first, or Telegram won't let it message them
  - **A group:** add the bot to the group, then send `/start@<botname>` in it (a bot only sees commands in groups). A small group's ID is negative, e.g. `-4012345678`; a supergroup's starts `-100`. A group that becomes a supergroup (topics, a public link, more members) gets a new `-100…` ID, and the old one fails with "group chat was upgraded to a supergroup chat": find the ID again
  - **A topic in a group with topics:** the group's `-100…` ID, a `/`, and the topic's ID: send `/start@<botname>` in the topic and read `message_thread_id`, or take it from the topic's link (Copy link: `t.me/c/1234567890/17` is `-1001234567890/17`). For the General topic, use the group's ID alone
  - **A channel:** add the bot as an admin with **Post messages**, then post something in the channel: the ID is in `channel_post`, starting `-100`. A public channel can be given as `@channelname` instead. A private channel's message link works too: `t.me/c/1234567890/5` is `-1001234567890`
- After setting them, send a test from Settings, Help and extras, Report a bug, and check each chat got it

### Languages
- English, Chinese (中文, simplified, as in Singapore), Malay (Bahasa Melayu) and Tamil (தமிழ்), picked in Settings, You, **Language**; until one's picked, the phone's own if it's one of these. Picking one opens the app again in it (`js/i18n.js`)
- **Language** opens **Choose a language** (`js/lang-pick.js`), as gftv-linktree's switcher: a row each, a small flag and the language's name in its own words (read in that language, `lang`), a tick on the one in use, and Close. The flags are flag-icons 7.5.0's (MIT) as inline SVG, not emoji, which Windows doesn't draw: the United Kingdom, China, Malaysia and India, as Augy asked
- In a language other than English, Settings' Language and Choose a language say "Think a translation looks wrong? Tell us.", the link an email to augy@augystudios.com (the contact the guide gives) with the language in its subject; the app has no feedback form of its own
- The words come from a json file per language, `i18n/<lang>.json`, a flat map of key to words. English is what the page and code already say, so it never waits on a file; `i18n/en.json` lists every key with its English. A key missing from a language stays English
- They're in before anything draws: `js/i18n.js` runs at the end of the page ahead of the other scripts and puts the page's marked words in at once, from a copy kept in storage (`sgbus_lang_words`) or, with none yet, the file fetched there and then. The file's fetched again behind the page, for the next open, and `sw.js` keeps every language's, so it can be changed offline
- In the page, `data-i18n="key"` marks an element's text, and `data-i18n-title`, `data-i18n-aria-label`, `data-i18n-placeholder`, `data-i18n-data-title` and `data-i18n-data-short` its attributes; in code, `tr('key', 'English, {name}', { name })` (script.js) or `I18n.t(...)`
- After marking new words, run `node scripts/i18n-check.mjs --write` from the repo's root to bring `en.json` up to date; without `--write` it checks, and says what each other language is missing
- Marked so far: the Edge Tray, Glance, Bus timings and a stop's timings, a bus's route, Navigate (both tabs) and its ways, Service alerts, Your trips' and Places' headings, the trip bar and its status, Settings, Favourites, Theme and the coffee ask. Still English: the live map and Explorer, the share cards, Your trips' and Places' contents, Routines and Timings near a stop, and the server's notifications. The translations were made without a native speaker, so each wants checking by one

### Accessibility
- Windows take the focus when they open and give it back when they close; Esc closes the one on top (`js/ui.js`). The pages are tab panels of the Edge Tray's tabs, not windows, so a screen reader can always reach the tray
- Live regions only for what's new: a stop's timings once loaded (`#stopSay`), the trip's part or stop changing (`#tripSay`), a search's number of suggestions. Search suggestions are a listbox, moved through with the arrow keys
- Text sizes are in rem, so they follow the browser's text size; in the Android app (2.2.7) the phone's font size too (`MainActivity.fitTextSize`). Small buttons take a tap 44px across. With reduced motion, scrolling and the map jump rather than glide
- **High contrast** (Theme): the phone's setting (`prefers-contrast: more`) unless turned on or off there, as `data-contrast="more"` (`js/colours.js`): black or white text, solid cards, clear edges. Windows' forced colours are followed too

### Themes
- 7 built-in colour themes: **Classic**, **Not Green 1–5**, **Really Really Light Green**
- Theme preference is saved automatically
- **Feats, uwuCoins and Easter eggs** (`js/eggs.js`, `js/coins.js`): trips taken with the Get Off Alert to the end, with a ride shown to be real (`js/rides.js`), earn uwuCoins (`forTrip`: for the distance, changes, operators and lines), and six feats earn 100 more once each (every MRT and LRT line ridden, two sets of buses, there and back, over three hours, the old KTM railway). The wheel in Settings' Help and extras spends 75 a spin and always wins an egg not found yet or coins; the first egg unlocks the secret, **Your colours**. Material You (Your phone's colours and the Material You look) is the Android app's own, not an egg's secret. The Edge Tray's coin shows the balance. `simulateEgg(id)` in the console does a feat (`simulateEgg(id, 'egg')` finds an egg), `simulateEgg('undo')` takes them away
- **Your colours**, a secret (`js/colours.js`): one colour, on the colour wheel (`js/wheel.js`, the Color Guess Game's) or from the presets the eggs bring, and the whole theme made from it for light and dark (`derive`), every pair held to AA's 4.5:1: the buttons lighter or darker than the colour picked until their text reads. **Your phone's colours**, in the 2.x Android app on Android 12 and later and no egg needed, reads Material You's palettes from the app (`SgBusPlugin.phoneColours`) into the same tokens. Either is kept with its tokens for both modes, which index.html's head puts in place before first paint. **Back to the usual colours** takes them away
- Only rides really taken count (`js/rides.js`): the phone seen near where the ride starts and then where it ends, taking at least half its planned time and never faster than a bus (70 km/h) or train (100 km/h), and a bus seen near some of its stops on the way (a train underground can't be). A ride skipped through with Next, ended early or taken with no location never counts. End trip tapped once off at the last ride's stop (the location saw you reach it) counts as arriving: the trip's coins and feats, and kept as arrived in Your trips (`offLastRide` in `js/trip.js` and the app's `trip.dart`). Ended sooner, or by starting another trip, it earns for the rides so far with nothing for getting there (`Coins.forPart`, in step with the app's and the bot's `for_part`): each ride judged real in full, and the ride you're on by its distance to the furthest stop the location saw you near on it, unless it got there faster than a bus or train goes (`RideCheck.soFar`, timed by `farAt`). History says "Ended before getting there" (`early`). Kept by line and by bus (`sgbus_rides`), on this phone only. Each trip's lines and buses are kept too, should another rule be wanted
- **The celebration** (`js/celebrate.js`): a three.js scene of the whole MRT and LRT network, its tracks (`/data/rail-tracks.json`) raised as tubes in the lines' colours with a bead at each station, on a dark slab, tilted and turning slowly; a gold trophy spinning over it, made from three.js's own shapes (a lathe for the cup, tori for its handles, a stem and a base, a star on the front); confetti in the lines' colours. Then **Spin the wheel** (uwuCoins, in Settings) or **Close**, and Esc. Shown once as the every-line feat is done, and again from Your colours' **Watch the celebration again**
- three.js 0.169.0 (MIT) is vendored as `vendor/three-0.169.0/three.module.min.js` and fetched only when the celebration first runs; `sw.js` keeps it as it does MapLibre, and `js/rides.js` fetches it ahead once two lines are left, so it can run offline. With reduced motion the scene stands still with no confetti; without WebGL, with Data Saver on, or without three.js, the plain window (`#unlockModal`) says it instead
- On a phone with little memory (`navigator.deviceMemory` of 2 GB or less, or, where the browser doesn't say, 2 processor cores or fewer), the flat celebration: the same card over a gold trophy drawn in SVG, with confetti in the lines' colours on a 2D canvas (`js/confetti.js`), and no three.js fetched (Augy's choice). Reduced motion still means no confetti
- **To see it without riding every line**, type `simulateAllLines()` in the browser's console (help desk #13; `js/celebrate.js`). It plays the celebration this browser would show, as a preview: no rides saved and no feat done. `simulateAllLines('3d')`, `('flat')` or `('plain')` shows that one whatever the phone is (3D still needs WebGL); `simulateAllLines({ unlock: true })` does the feat too, with no rides saved and no coins given (`{ unlock: true, as: 'flat' }` picks the one), and `simulateAllLines('undo')` takes it away again, with eggs and colours picked since, but never a real one. `simulateAllLines('help')` prints this. It's only that browser's own storage. In the Android app up to 2.3.1, the site in a WebView: a debug build and Chrome's `chrome://inspect` on the computer (a release build's WebView can't be inspected). From 2.4.0 the Android and desktop apps draw their own screens (`flutter/`), with no page console to type it in
- While Your colours is on, Theme's brand colour swatches step aside, with a note that **Back to the usual colours** brings them back
- **Past trips** (`js/retrofit.js`): once on each device, trips in Your trips from before uwuCoins (2.3.0) that got there earn what they would have (`Coins.forPast`: the same sums, the km from the time ridden at 19 km/h by bus and 40 by train), and do the trip feats (`Eggs.pastTrip`). Trips from before rides were judged (27 October 2026) need the location to have seen a boarding (a measured wait, or a bus's measured ride), and their rides are kept by line and bus (`RideCheck.addPast`), for the line and bus feats; trips from the week between need a ride judged real then. Said once in the feat window, or the celebration with every line. Kept under `sgbus_retrofit`; `simulatePastTrips()` in the console says what it gave. `node scripts/retrofit-test.cjs` tests it
- `node scripts/ride-check-test.cjs` tests it in Chrome under Playwright, with the location and clock moved along by hand: a genuine ride counts, one with no movement, gone through too fast, never seen along the way or with no location doesn't, and only the ninth line's genuine ride does the feat, worth 100 uwuCoins, opening the celebration, the flat one on a phone with little memory (with confetti, without three.js), or the plain window without WebGL; every theme Your colours makes reads, with its hue slider and four intensities; and `simulateAllLines()`'s preview, each forced celebration, its unlock and its undo


### Personalisation
- Open settings from the gear or the app title to set your name and birthday, and to reach Places and Calendar
- The greeting changes based on time of day, and on your birthday wishes you a happy one with your age from the birthday's year, on two lines so a long name isn't cut off: "Happy 25th Birthday," then "Sam!"
- Confetti (`js/confetti.js`, a canvas over the page) each time the app's opened on your birthday, and again on coming back after 10 minutes away; Settings turns it off (`sgbus_confetti`), and there's none with reduced motion
- Settings are stored in local storage
- About once every six months, a small window asks "Love SG Bus Timings? Consider donating!", with the Edge Tray's Buy Augy a Coffee link (`js/donate.js`): only once the app's been open on 5 days, the first 14 days before, and never on a trip, offline, over another window, or with the coffee button turned off in Settings

### URL-based Navigation
- Stops and services are reflected in the URL hash (e.g. `#84009` or `#84009,174`)
- `#bus/22` opens a bus's route and `#route/84009/75009` opens Navigate's Bus only tab (the route planner)
- `#sync/BCDFGH` opens Settings with another device's sync code filled in
- `#alerts` opens the Service alerts card
- `#nav/1.30050,103.85580~Bedok%20Mall/1.33320,103.92920~Name` opens Navigate between two points; an end can be `here` (the opener's location) or `-` (not set), and the name after `~` is optional. `#route/-/75009` likewise leaves a route's start empty, and `#route` opens the planner empty
- `#near` opens Bus timings with the stops near you and `#nav` opens Navigate empty (the app's shortcuts)
- `/?text=<Google Maps link>` (what sharing to the installed app opens) opens Navigate with that place in **To**
- Bookmark or share a direct link to any stop, service or route

### PWA / Offline Support
- Installable on mobile and desktop as a standalone app
- Service Worker with Workbox for offline caching
- Offline (`js/offline.js`), the pages and buttons that need a connection step aside. Explorer stays once a map is saved from it, Singapore's or the bigger Malaysia, Singapore and Brunei pack (`js/map-save.js`, `data-map-saved`), its stop cards without Show bus timings; the trip bar's **Share my ETA** goes, and the share card makes no short link, though Offline Sharing still sends a place or directions phone to phone
- Three app shortcuts (`manifest.json`): Stops near me, Navigate and Service alerts, with icons in `images/icons/`
- A **Bus timings** widget for the Windows 11 Widgets board (Edge-installed app only): pick a stop and optionally its buses, like the bot's routines. An Adaptive Card (`widgets/timings.json`) filled in by `sw.js`; small, medium and large show 2, 4 and up to 12 buses

## Liquid glass

The Edge Tray, Explorer's bars and buttons, the trip and offline bars, the dropdowns and the windows
are liquid glass, to [liquid-glass-spec.md](../docs/liquid-glass-spec.md): they bend what is behind
them in Chromium, and are frosted with lit edges elsewhere. Cards and pages are content, so they
stay plain. `liquid-glass.css`, `js/glass-page.js` and `js/glass-blobs.js` are copied from the spec unchanged, and
`js/glass.js` says what is glass here. Settings › You › Graphics set to Low brings back the plain
frosted glass, as do High contrast, reduced transparency and forced colours. The Flutter apps don't
have it ([why and how](../docs/liquid-glass-flutter.md)).

## How to Use

1. **Search for a bus stop** - type a stop name or 5-digit stop code into the search box. Select a suggestion from the dropdown or press **Enter** / tap **Get Timings**.
2. **View arrivals** - a card appears showing each bus service and the next 3 arrival times.
3. **Filter by service** - append a bus service number to your search (e.g. `84009 174`) to show only that service.
4. **See the full route** - tap **Route** next to any service, or search its number, to open a modal with the complete stop list.
5. **Save a favourite** - tap **Save** on a stop card, **Save bus** on a route, or **Save route** on Navigate's Bus only tab.
6. **Navigate** - tap **Navigate** (the arrowhead), then pick **Bus and train** for any two places or **Bus only** for two stops.
7. **Switch themes** - tap the theme button at the bottom of the Edge Tray to pick a colour scheme.
8. **Install as an app** - use your browser's "Add to Home Screen" or "Install" prompt to use the app offline, or on Android, install the APK from the [releases](https://github.com/augy-studios/sgbus-timings/releases).

## Tech Stack

- **Frontend**: Vanilla HTML, CSS, and JavaScript (no frameworks)
- **Backend**: Vercel Edge Functions proxying the [LTA DataMall API](https://datamall.lta.gov.sg/)
- **Bus stop and route data**: LTA DataMall, via `/api/bus-stops` and `/api/bus-routes` (every route in one response, edge-cached for a day)
- **Weather and air quality**: [Open-Meteo](https://open-meteo.com/) for the forecast and NEA's PSI and PM2.5 from [data.gov.sg](https://data.gov.sg/), via `/api/weather`
- **PWA**: Workbox service worker, Web App Manifest
- **Deployment**: Vercel

## Development

Clone the repository and use the [Vercel CLI](https://vercel.com/docs/cli) for local development (required to run the API routes):

```bash
npm i -g vercel
npm install
vercel dev
```

Copy `.env.example` to `.env.local` and set at least `LTA_ACCOUNT_KEY`, your [LTA DataMall API key](https://datamall.lta.gov.sg/content/datamall/en/request-for-api.html). Service Alerts notifications need a few more; see [SERVICE-ALERTS-SETUP.md](SERVICE-ALERTS-SETUP.md). `DATA_GOV_KEY`, a [data.gov.sg](https://data.gov.sg/) API key, is optional: without it the weather button's PSI and PM2.5 still load, at data.gov.sg's lower rate limit.

### Sync's relay (`api/turn.js`)

`POST /api/turn` gives a joining device short-lived Cloudflare TURN keys (`js/p2p.js`; the apps ask `https://sgbus.uwuapps.org/api/turn` with the site's `Origin`, as they send none of their own). It answers only pages on the same site, plus any origins in `TURN_ALLOWED_ORIGINS`. The page holds no relay URL or key. Full details are in [CFTURN-p2p-spec.md](../docs/CFTURN-p2p-spec.md).

- **Variables:** `CF_TURN_KEY_ID` and `CF_TURN_API_TOKEN` are required for the relay (already set in Vercel). Without them, or with `TURN_DISABLED` set to anything, the function answers 503 and sync stays direct only. `TURN_ALLOWED_ORIGINS` (comma-separated, exact, no trailing slash) is optional. Set the two Cloudflare ones as team-level shared environment variables in Vercel, so they're set once for every project.
- **Key:** in the Cloudflare dashboard, **Realtime > TURN Server**, create a key. Its token is shown once.
- **Rate limit (the owner adds this by hand):** in the Vercel project, **Firewall > Configure > New rule**: if Request Path equals `/api/turn`, Rate Limit by IP, 30 requests per 60 seconds, Deny (429). It's the cost guard.
- **Cost:** Cloudflare bills data sent to devices: the first 1,000 GB a month is free, then $0.05 per GB. A relayed guest uses about 80 MB an hour. Only devices that can't connect directly use the relay.
- **Emergency stop:** delete or regenerate the TURN key (immediate; the apps fall back to direct only), or set `TURN_DISABLED` and redeploy.

### Checks

From the repo's root, `node scripts/<name>`. The `.cjs` ones run the page in Chrome under Playwright (installed outside the repo, as the guide's screenshots need); the `.mjs` ones need no browser.

- `i18n-check.mjs`: the language files against the site's English (`--write` rewrites `en.json` and `WORDS_REV`)
- `games-test.cjs`: the mini games: the ways in, the picker, Back, the tiniest buzz on a tap, coins, best scores and sync, and a round of each game in light, dark and High contrast (`node scripts/games-test.cjs snake` for one)
- `season-icon-test.cjs`: the seasonal app icon: which picture on each day (snow, the fireworks, the language gate), the tab's icon and the greeting's logo, and Settings' switch
- `nav-exits-test.mjs`: walks to and from a station's nearest exit
- `nav-far-end-test.mjs`: Navigate reaches places far from any stop; `LIVE=1` adds a trip on the real network
- `nav-area-test.mjs`: Navigate plans in Singapore and Johor Bahru, Malaysia, and refuses Kuala Lumpur or Batam
- `nav-running-test.mjs`: OneMap's ways with a bus gone for the day are dropped
- `nav-preferred-stops-test.mjs`: a place's preferred stops in Navigate: the planner's way through one (`pfrom`, `pto`, with a stop on the way too), added when no way uses one and dropped when it's much slower; Your stop's tag and its place in Best
- `cli-place-stops-test.mjs`: the command line's `sgbus place stops` (the stops near a place to pick, set, cleared, and cleared when it moves) and ★ Your stop in `sgbus nav`, against a stand-in for the site
- `campus-test.mjs`: shuttle bus data and timetables
- `campus-roads-test.mjs`: every shuttle route's kept road, for its stops as they are and through each stop; needs the network
- `shuttle-ends-test.mjs`: a shuttle that's ending (IKEA's, 31 December 2026): Discontinued, Explorer's lines and stops, Navigate before and after its last day by the trip's date, live times and the notice
- `turn-test.mjs`: `api/turn.js` against a stand-in for Cloudflare (the same site, other websites, extra origins and their preflight, switched off, not set up, Cloudflare failing) and `js/p2p.js`'s relay fetch (STUN first, the relay's servers added, cached, none when unavailable); and that the page holds no relay URL or key
- `team-api-test.mjs`: `api/team.js` against a stand-in for Supabase
- `privacy-tray-test.mjs`: the privacy policy at `/privacy` (every Android permission explained, its links) and the Edge Tray's icons on the website and in the app
- `trip-live-test.mjs`: the Get Off Alert's server half leaves a trip to the app while the app has your location
- `walk-steps-test.mjs`: a walk's turns on the live map in your language, from the routers' `turn`, `road` and `exit`, or an older answer's English
- `walk-detour-test.mjs`: a walk OneMap sends the long way round, up a road to a crossing and back, swapped for OSM's much shorter one; an everyday walk not asked twice
- `trip-last-call-test.mjs`: the Get Off Alert's server half sends the last call ("Ring the bell NOW", "Get off at the next station") only once it's sure you've left the stop before yours, and the trip's end, only to an app that has them
- `crowd-test.mjs`: `api/_crowd/lta.js`'s crowd levels and forecast made compact (a stopped line left out), and the Circle Line's change to the Dhoby Ghaut shuttle at the least crowded of Stadium, Nicoll Highway and Promenade
- `crowd-test.cjs`: crowd levels on Explorer's station card (light and dark, WCAG AA), a station's ring, and Navigate's train rides and shuttle change; lifts out of service on the card, Navigate and Service Alerts (`SHOTS=<folder>` saves screenshots)
- `cli-crowd-lifts-test.mjs`: the command line's `sgbus trains` (how crowded, lifts out) and `sgbus alerts` (Station lifts), against a stand-in for the site
- `explorer-hop-test.cjs`: Explorer's arrows round a card: every neighbour of a station on every line (an interchange, a branch), each pointing the way it lies; a bus stop's next and previous stops, narrowed by Arrows follow and kept as it hops; tapping and the arrow keys hop; a shuttle stop's (`SHOTS=<folder>` saves screenshots)
- `map-route-test.cjs`: a bus's route on Explorer: picked by number, by a pill on a stop's card (which folds out of the route's way), by the Route window's Show on map and by link; its road (or straight lines), its stops and the way switch; its live buses found through several stops, at most 10 requests a round, a round every 30 seconds and none while hidden, closed or offline; WCAG AA in light, dark and High contrast, at phone and computer sizes (`SHOTS=<folder>` saves screenshots)
- `alerts-buses-test.mjs`: Service Alerts' bus messages told from train ones, taken out of the train alerts and told on their own by each device's buses mode, with one push per kind (and its Android channel and tag) for a device that sends `split`, and the sign-up's checks
- `skipped-stops-test.mjs`: the stops and buses read from LTA's bus messages, in either order and however they're split, with one saying they've resumed left out; and the planner boarding and leaving no bus at a stop it's skipping
- `skipped-stops-test.cjs`: skipped stops (`docs/skipped-stops-spec.md`) in a stop's timings, on Explorer's dots and card, and in Service Alerts, with Show in Explorer from the timings and the message; a trip whose bus skips where you get on or off suggesting another way, and only a warning for stops on the way; WCAG AA in every look
- `lift-alerts-test.mjs`: Service Alerts' Station lifts: a lift going out of service or back found by the poll, and told by each device's mode (every lift, its navs' stations, or off), with the sign-up's checks
- `notices-rematch-test.mjs`: the newsfeed's LTA notices matched again from their kept text when LTA lists a new bus or stop (a new short trip, new stops), a notice kept before its text was fetched once more, and at most 24 fetched a run
- `lifts-test.mjs`: `api/_lifts/lta.js` makes LTA's lift maintenance list plain: sentence case, lift IDs and exits kept, sorted by station
- `trains-a11y-test.cjs`: train times, the map's station card, a Navigate ride's trains and the place form meet WCAG AA contrast in light, dark and High contrast, and say in words what their colours mean (`SHOTS=<folder>` saves each)
- `trains-test.mjs`: `api/trains.js` and `api/trains-all.js`'s train times from a made-up timetable and disruption feed: which days run which trains, after midnight, interchanges, and a disruption's cancellations and delays
- `achievements-words-test.cjs`: Achievements' feats and notes in every language
- `achievement-parts-test.cjs`: each feat opening to what's done and what's left, in every language, and rides counted with a bus set's egg already found
- `auto-update-test.cjs`: a new version put in at a safe moment, and no words from before an update
- `sync-relay-test.cjs`: Sync's relay fallback on the joining device, with a stand-in for WebRTC: one relay attempt after an unreachable direct one, Trying another route… and never Could not reach in between, through a relay said when it is, the code remembered for the tab, no relay for a wrong code, the relay unavailable or cancelled, and `forceRelay`
- `bug-report-test.cjs`: Report a bug, and the function that sends it (stand-ins for Telegram and Redis)
- `bus-times-test.cjs`: Settings' Bus times on every timing
- `campus-map-test.cjs`: shuttle buses on Explorer and Bus timings
- `coins-modes-feats-test.cjs`: the uwuCoins switches, setup's How much (Normal, Simple, Keep my setup), 2 November 2026's feats and the Circle Line's way round
- `setup-test.cjs`: the first open's pages (`js/setup.js`): step 1 for someone new, each step's choices taking effect (language, theme and colour, how much, permissions, Home and Work, name and birthday), the language reload back at step 1, Skip and Get started setting `sgbus_setup`, Back and Esc, someone who's used the app with Keep my setup picked and nothing changed, not shown over a link, Set up the app again
- `coins-widgets-test.cjs`: the bot's wheel and team run widgets and the site's side of them
- `explore-return-test.cjs`: Explorer comes back to the stop or station you left it on
- `feat-share-test.cjs`: sharing a feat; needs `main-site`'s packages (`npm install`) for its card
- `glance-list-test.cjs`: Glance on a list of more than four stops
- `place-stops-test.cjs`: a place's preferred stops: ticked in its form from those within 400 m, their next buses under it and on Glance, Navigate's Your stop and `pfrom`/`pto`, and sync's stops (`SHOTS=<folder>` saves screenshots)
- `alerts-buses-test.cjs`: Service alerts' Buses filter and Bus alerts setting: the tabs in order, bus messages out of Trains and into Buses (with the incidents that can stop a bus, only there), All listing each once, the Bus alerts row and the `buses` and `split` the page sends, the default for a choice stored before buses
- `search-multilingual-test.cjs` (and `.mjs`, no browser): stop and station search in other languages: a station by its Chinese or Tamil name, its pinyin (joined or spaced) or its Tamil in Latin letters spelt either way, the stops named after it (Stn, Int...), the app's language ranking first in each of the four, and the name shown with its `lang` and the English beside it, in Bus timings and Navigate; the `.mjs` also checks `/api/places`. The app's is `flutter/test/search_multilingual_test.dart`, the bot's `scripts/bot-search-multilingual-test.py`, the command line's cases are in `cli-crowd-lifts-test.mjs`
- `search-typos-test.cjs` (and `.mjs`, no browser): a search that finds nothing, tried again as what was probably meant (`docs/search-typos-spec.md`): `bedko` as Bedok and 欲狼 as 裕廊, the line saying so in each of the four languages, nothing said when the search found something or for nonsense, and Navigate's boxes the same, offline too; the `.mjs` checks the rules, `/api/places` and the command line. The app's is `flutter/test/search_typos_test.dart`, the bot's `scripts/bot-search-typos-test.py`
- `search-close-test.cjs`: the X at the top right of the search boxes' lists: beside past searches' tabs and above the suggestions, closing the list without picking, in Bus timings and Navigate; Escape and picking a past search still work
- `place-icons-test.cjs`: your places dragged and moved by key into order, Home and Work fixed; icons for places and lists and where they show; the search boxes' Favourites and Places tabs; Service alerts' tabs; the stats picture; sync's order and icons (`SHOTS=<folder>` saves screenshots)
- `routines-stop-picker-test.cjs`: Routines' stop picker (js/reminders.js; the app's is `flutter/lib/features/reminders/stop_picker.dart`, tested by `test/routines_stop_picker_test.dart`, the bot's by `scripts/bot-routine-stop-test.py`): a search by name or code (the main search's own), stops near you only when location is already allowed and never asked for, recent stops (the main search's `sgbus_recents`, last eight, newest first, once each), and favourites, each a button; the stop's buses to tick, an edited routine keeping the buses that also call at its new stop; and the keyboard (Down, Up, Enter, Esc)
- `i18n-routines-test.cjs`: Routines' form and the location messages in each language
- `layers-test.cjs`: Explorer's Layers, and Discontinued shuttles once a shuttle has ended
- `layout-check-test.cjs`: the phone layout with the Edge Tray open on both sides
- `map-save-3d-test.cjs`: the map saved for offline, in 3D, with the connection cut
- `voice-actions-test.cjs`: Ask by voice: the Android app's App Actions (`res/xml/shortcuts.xml`, `values/voice.xml`), and the `#find/` link they open, searched as the mic's words are (`js/voice.js`)
- `spoken-stops-test.cjs`: Settings' Spoken stops (`js/speak.js`): each next stop said on a ride, then the Get Off Alert, in the app's language; nothing when off
- `map-pack-test.cjs`: the bigger offline map (Malaysia, Singapore and Brunei, `api/mappack.js`): stopped and carried on, every piece kept, and offline `sw.js` answering a tile from it (`js/pmtiles-lite.js`); Singapore's own pack stands in, fetched once, or `PACK=<file>`
- `nav-exits-doors-saved-test.cjs`: 3 November 2026's Navigate changes and the Android app's language
- `maps-waze-test.cjs`: Google Maps beside Citymapper on Directions, Drive it asking Drive with Waze? first, and the privacy policy in Settings and `sgbus privacy`
- `near-stops-test.cjs`: Stops near me in Bus timings
- `pace-test.cjs`: Are you walking? on a trip's walk
- `retrofit-test.cjs`: trips from before uwuCoins earn their coins and feats, once
- `ride-check-test.cjs`: only rides really taken do the every-line feat
- `shuttle-ends-test.cjs`: an ending shuttle's notice on Navigate's ways and a trip's timeline, and Discontinued in Bus timings, before and after its last day
- `shake-bug-test.cjs`: a violent shake asks Report a bug? first, a firm one on a stop's timings still refreshes them, and Shake to report a bug's switch
- `recap-test.cjs`: Your year's story (`js/recap.js`): the year's numbers, every scene, the story playing from Your trips' button with the song, page by page (on by itself, tapped, held), the page showing shared as a PNG, Save as video recorded with the song apart from it, a button for each year with a story, and the window each December (about a minute)
- `share-tip-test.cjs`: the reminder to share your trip stats, once, and Bring me there's tour to Share my stats (`SHOTS=<folder>` saves screenshots)
- `desktop-map-pointer-test.cjs`: the desktop app's map page: a hand over the stops, shuttle stops, stations and dots a click opens, as on the website's map
- `guide-jxl-test.cjs`: the guide's JPEG XL screenshots: each current, lossless, in a `<picture>` with the PNG as the fallback, and shown in Chromium with JPEG XL and without it; builds `docs-site/dist`
- `team-run-test.cjs`: team runs, on three phones
- `nav-back-eta-test.cjs`: Back with a way open in Navigate goes to All ways, and a live progress link opens once
- `greeting-wrap-test.cjs`: the home page's greeting wrapping on narrow phones, with long names, in English and Tamil
- `train-handoff-test.cjs`: trains on a trip, and the stop on the way
- `trains-test.cjs`: train times from a station search, a disruption's changes, offline at a station never opened, and the last train and last three marked on the window, the map's station card and a Navigate ride (`SHOTS=<folder>` saves screenshots)
- `trip-approximate-test.cjs`: a trip on approximate location: your bus followed by LTA, "On Bus 14?", I'm here, and Change here's ways followed whichever you take
- `trip-final-ride-test.cjs`: a trip's end held until a fix at the last stop, and a last ride seen aboard still counted when the trip ends early
- `trip-end-by-hand-test.cjs`: End trip once off at the last stop earns the trip's uwuCoins and keeps it as arrived; ended sooner, or by starting another trip, the rides so far (a real ride in full, the one on by its stops seen, unless faster than it goes), said in History; with the ride skipped with Next, or before moving, nothing
- `trip-change-dest-test.cjs`: Change destination on a trip opens Navigate for it, and Go this way sends the same trip on to the new place from where you are: its title, end and Your trips with it, the ride you were on cut short at the stop passed and still counted, arriving there paid in full, and Undo
- `route-get-off-test.cjs`: on a trip, Route from here picks out the stop the trip gets off a bus at ("Get off here"), on both tabs, and scrolls to it; only if the bus shown stops there after here, and never with no trip.
- `trip-board-times-test.cjs`: your bus's next three times on the trip bar while you wait, and Timings on each bus part of the timeline (`SHOT=<file.png>` saves the bar)
- `trip-widget-test.cjs`: the bot's live trip widget and Follow in Telegram; needs the bot's packages (`telegram-bot/requirements.txt`)

The bot's own are `scripts/bot-*-test.py` (`telegram-bot/README.md`), and the planner's against the app's, `flutter test test/nav_core_test.dart`.

## License

MIT
