# SG Bus Timings Telegram Bot

A Telegram bot for live Singapore bus arrival timings, built on the same
LTA DataMall data as the [sgbus-timings web app](https://sgbus.uwuapps.org/).
Written in Python with [Telethon](https://docs.telethon.dev/), using a local
SQLite database for favourites, scheduling, and persistent inline buttons.
Timings are sent as real Telegram rich messages (Bot API 10.1+) - proper
headings and tables, not a Markdown approximation.

## What it does

- Look up live bus arrival timings for any bus stop, by number or by name.
- Send a bus number to browse every stop along its route, with your
  favourited stops given pages of their own up front.
- Narrow any stop's timings down to a single bus, picked from a grid of every
  service that calls there.
- Follow a service on from where you are - every stop it still calls at,
  through to the terminus.
- Build a route between two bus stops and see every bus that links them without
  a change, then save the routes you take often.
- Find the bus stops nearest to your current location, by sending your location
  or with `/nearme`, or nearest an address, by sending its 6-digit postal code.
- Save bus stops as favourites for quick access, from any chat.
- Save bus numbers as favourites too - they're pinned and starred wherever
  they show up in a stop's timings, and you can browse straight to the stops
  they serve.
- Choose whether favourites (buses or stops) pin to the top or bottom of the
  list.
- Set up routines to have a bus stop's timings sent to you automatically at a
  time and frequency you choose, with a personalised greeting.
- Set a custom name for the bot to call you by, save your birthday, and
  toggle routine notifications on or off, all from one `/settings` command.
- Works inline: type `@your_bot_username` in any chat to search or pull up
  your favourites without switching to the bot's chat.

Data comes directly from [LTA DataMall](https://datamall.lta.gov.sg/) - bus
stop locations, arrival ETAs, load, wheelchair accessibility, and deck type.

## Using the bot

### Commands

| Command | What it does |
|---|---|
| `/start` | Shows what the bot does, all commands, and buttons for the web app and donations. In a chat with the bot, **Open web app** opens it inside Telegram as a Mini App |
| `/nearme` | Asks for your location, then lists the nearest bus stops as buttons - sending a location does the same thing without the command |
| `/favstops` | Lists your favourite bus stops as buttons |
| `/unfavstop` | Lists your favourite bus stops as paginated buttons to remove |
| `/addfavbus` | Starts a flow to add bus numbers to your favourites - send numbers as text, `/done` to finish |
| `/favbuses` | Lists your favourite bus numbers as paginated buttons; tap one to browse the stops it serves |
| `/unfavbus` | Lists your favourite bus numbers as paginated buttons to remove |
| `/route` | Starts a flow to build a route between two bus stops, listing every bus that runs the whole way |
| `/myroutes` | Lists your favourite routes as paginated buttons; tap one to reopen it |
| `/nav` | Starts a flow to get from any place to any other by bus and train, listing every worthwhile mix of the two |
| `/mynavs` | Lists your favourite navs as paginated buttons; tap one to plan it again |
| `/trip` | Shows the trip you're on again, as its live widget |
| `/coins` | Your uwuCoins, as a wheel widget with **Spin for 75** under it |
| `/achievements` | The nine feats, done or how far along |
| `/team` | `/team <name>` starts a team run, `/team <code>` joins one; alone, shows yours |
| `/favouritepref` | Choose whether favourite buses/stops pin to the top or bottom of the list |
| `/addroutine` | Starts a flow to set up a routine (time, frequency, bus stop, buses) that sends you timings on a schedule |
| `/routines` | Lists your routines as numbered buttons; tap one to view, edit, or delete it |
| `/alerts` | Shows train service alerts and traffic incidents right now, with a refresh button |
| `/sub` | Subscribes to Service Alerts, with a row of buttons each for train service alerts, bus messages (**All** or **Off**) and traffic alerts: **All**, **Disruptions** or **Off** |
| `/unsub` | Stops Service Alerts |
| `/setname` | Sets (or clears) the name the bot calls you by |
| `/sethome`, `/setwork` | Asks for your home or work place, for the Home and Work buttons on the `/nav` and `/route` panels |
| `/places` | Lists Home, Work and your own places; tap one to get there (`/nav`), share it as a link, rename, move or delete it, set the buses you'd rather take there, or tick the stops you'd rather use there, whose next buses its card then shows (`saved_places.stops`, cleared when it moves; `scripts/bot-place-stops-test.py`) |
| `/addplace` | Asks for a new place (searched like a `/nav` end, or your location), then a name for it, or `/done` to keep it as it's called |
| `/calendar` | Lists your calendar's events with a location for the next two weeks, each a button that plans the way there to arrive by its start; asks for the calendar's private iCal link the first time |
| `/settings` | Lists your settings (name, birthday, home, work, routine notifications, cycling, bus times, fare type, preferred buses) with buttons to change them |
| `/sync <code>` | Syncs with the web app or the Android app, by the code its Settings shows under Sync with the Telegram bot (also `/start sync_<code>`, from its Open the bot link): sends what the chat has, and saves what the device sends, for up to 10 minutes, through the site's `/api/sync` relay. `/sync stop` ends it. The apps' icons for your own places, and their order, are kept (`saved_places.icon` and `position`) and sent back, though the bot shows neither (`scripts/bot-place-order-test.py`); your places' preferred stops and buses go both ways as the `stops` and `buses` arrangements, and `/settings`' preferred buses, `/nav`'s sort and the fare type as the `nav.buses`, `nav.sort` and `nav.fare` settings |
| `/done` | Finishes whatever multi-step flow the chat is in the middle of |
| `/cancel` | Stops whatever multi-step flow the chat is in the middle of |

### Paginated lists

Any list too long for one screen (bus stops along a route, favourite buses,
routines, and so on) is split into pages with a **◀ Prev · 2/5 · Next ▶** row
underneath. The row wraps around, so there's never a dead end: on the first
page the left button jumps to the last page (**◀ Last**), and on the last page
the right button jumps back to the first (**First ▶**).

### Multi-step flows

Some commands ask a question and wait for the reply - `/addfavbus` collecting
bus numbers, `/addroutine` walking through time, frequency, stop and buses, `/route`
asking for each end of a route, `/settings` asking for a name, a birthday or preferred buses, `/places`
asking for a place's buses.
While one of those is in progress the chat is
"in a flow", and `/done` and `/cancel` apply to whichever one it happens to be:

- `/cancel` always works. It stops the flow and clears anything it had half
  built (a part-finished routine draft, say), replying with what it stopped -
  "Cancelled setting up a routine."
- `/done` works on flows there's something to finish. `/addfavbus` saves buses
  as you send them, so `/done` reads back the resulting list. The wizards need
  every answer before they can save anything, so there's nothing to finish
  early - `/done` says as much and points at `/cancel`.
- With nothing in progress, both say so and do nothing.

Neither command knows anything about any individual flow. A flow declares
itself to `src/flows.py` next to its own handler:

```python
FLOW = register_flow(Flow(
    name="add_fav_bus",
    description="adding favourite buses",   # completes "Cancelled ..."
    finish=_finish,                         # what /done replies; omit if it can't finish early
    cleanup=clear_draft,                    # other state to drop, whichever way it ends
))
```

so any command added later gets both commands' behaviour by registering, with
nothing to change in `/done` or `/cancel` themselves. A flow name may carry a
per-step suffix after a colon (`settings_edit:birthday`) when one flow covers
several fields; the registry looks past it. A flow left in the database by an
older version of the bot resolves to nothing registered, and both commands just
clear it rather than leaving the chat stuck mid-flow.

### Searching for a bus stop or a bus

You don't need a command to search. Just type into the chat:

- A bus stop number, e.g. `84009`, to jump straight to it.
- A bus stop number and some buses, e.g. `84009 174, 175` or `84009 22*` (every bus
  starting 22), for that stop narrowed to them, the same as the web app and the Linux
  CLI (`routines.bus_filter`). Inline mode takes it too.
- A bus number, e.g. `22`, `971E` or `NR7`, to browse the stops that service
  visits (see [Bus routes](#bus-routes) below).
- Part of a bus stop's name or road, e.g. `bedok` or `changi`, to see a list
  of matching stops as buttons. LTA writes "Stn" in stop names, so "station",
  "MRT" and "LRT" in a search are matched as "Stn" too: `bedok mrt exit b`
  finds Bedok Stn Exit B.
- An MRT or LRT station, e.g. `bedok mrt`, `senja lrt` or `botanic gardens
  station`, to list the bus stops within 250 m of its exits, nearest first,
  whatever they're named. Station exits come from sgraildata, copied from the web
  app's `main-site/api/_nav/rail.json` into `src/rail_stations.json` by
  `scripts/vendor-rail.mjs`. A **🚆 Train times** button above them sends the
  station's next trains, every line each way, from the site's `/api/trains` (LTA's
  timetable, with a disruption's changes when LTA has any), with **🔄 Refresh**
  (`src/trains.py`, `scripts/bot-trains-test.py`).
- A station's name in Chinese or Tamil (`勿洛`, `பிடோக்`), or in Latin letters (`wuluo`, `wu luo`, `pitok`),
  finds the station and the stops named after it ("Bedok Stn Exit B", "Bedok Int"), the user's Telegram
  language first, titled with its name in that language and the English beside it
  (`src/stations.py`, `src/bus_stops.py`, `scripts/bot-search-multilingual-test.py`).

When nothing matches, the bot tries what was probably meant and says so above the list, `Nothing for
"bedko". Showing "Bedok".`: English and Malay by their spelling (`src/spelling.py`), Chinese by its sound
(`欲狼` for 裕廊, `by_sound` in `src/stations.py`), as the web app does (`docs/search-typos-spec.md`). A guess
is always listed to pick from, even one stop, and is never set for you in `/route`, `/addroutine`, `/nav`,
`/sethome`, `/setwork` or `/addplace` (where it's the site's `/api/places` that guesses, with `fixed`).
Inline mode says it on the button above the results. A message that's only small talk or a command's name
("good morning", "stop") is searched as typed and never guessed at (`is_chat` in `src/handlers/search.py`).
`scripts/bot-search-typos-test.py` checks it all.

Bus stop numbers and bus numbers never collide: a bus stop number is always
exactly 5 digits, while a bus number is shorter and may contain letters, so
the bot can tell which one you meant without asking. Bus numbers are matched
against LTA's live service list, and anything that isn't a real service falls
through to the name search.

If there's exactly one match, the bot shows its live timings immediately. If
there's more than one, tap the bus stop you meant from the list. Stops that
share a name say where they are, so the five called Blk 111 read
`Blk 111 (84229) · Bedok`, `Blk 111 (65029) · Sengkang` and so on: the URA
planning area the stop is in, or its road where two of the same name are in one
area. Every list of stops does this, including `/route`'s and `/addroutine`'s.

Picking one off that list isn't a one-way door: the timings that open carry a
**🔙 Back** button as the very last row, which puts the same list of matches
back on screen to pick from again. The list is rebuilt against the current
cache each time, so names and favourite stars are up to date, and the way back
survives refreshing, favouriting, or narrowing the view down to a single bus.

### Bus routes

Sending a bus number - or tapping a bus in `/favbuses` - shows the stops that
service visits, as a paginated list of buttons. Tapping a stop opens a timings
view filtered to just that service, with a **💯 All services** button to widen
it back out to the whole stop, and a **🔙 Back to bus stop selection** button
returning to the stop list - on the same page, and in the same direction, that
the stop was tapped from.

Widening the view doesn't throw the first button away: it stays put and turns
into **🔼 Collapse view**, dropping back to just the one service, so the two
readings of the stop are a tap apart either way. Refreshing or favouriting keeps
whichever of the two you're looking at, along with the way back to the stop
list.

While the view is down to the one service, it also offers **🛣 View route from
here** - the rest of that service's run onward from the stop you're at (see
[Following the route on from here](#following-the-route-on-from-here)). Where
the stop list covers the route end to end, that one covers only what's still
ahead of you.

Above the buttons, the message names where the service starts and ends: either
`🚏 Origin → Destination` (with `(and back)` appended if it runs the reverse
direction too), or, for a loop service, `🔁 Loop service, starting and ending
at ...` along with the point it loops at. Terminals come from LTA's bus service list, falling back to the ends
of the cached route if LTA doesn't report them.

Under that is a `🗺` line tracing the route through its landmarks, so you
can see where the bus actually goes at a glance:

```
🗺 Pasir Ris Int → Tampines Stn → Kallang Stn → Farrer Pk Stn → ...
```

Landmarks are the interchanges, bus terminals, MRT/LRT stations and hospitals
along the direction being shown, in travel order - stops that only look the part
are left out, whether they're a `Stn` that isn't a rail station (`Airport Police
Stn`, `Central Fire Stn`, pumping stations and the like), a petrol kiosk named
after its brand (`Caltex Stn`, `Opp Shell Stn`, `Bef Esso Stn`), or a road named
after a landmark (`Aft Hosp Dr` is Hospital Drive, not a hospital). Each one is named as the
landmark rather than as the stop
that serves it, so the side of the road and the exit are trimmed off
(`Opp Tampines Stn/Int` and `Tampines Stn Exit B` both read as `Tampines Stn`).
Consecutive stops for the same landmark are collapsed into one, and long routes
are thinned down to at most ten evenly-spread landmarks, always keeping both
ends.

Your favourited stops along that route get pages of their own, before the rest
of the list (or after it, if `/favouritepref` is set to "bottom"), so the ones
you actually use are a tap away on a long route. The pages that follow list the
entire route in the order the bus travels, with those favourited stops still in
their proper positions along it, starred (⭐).

A service that runs both ways gets an **↔️ Swap Directions** button under the
pager, which turns the route around: the stop buttons list the return direction
first, and the `🚏` and `🗺` lines above them describe that direction instead.
Swapping starts again at page 1, since the two directions don't line up page for
page. Loop services don't get the button - they only ever run one way.

Last, **🗺 14's route on the map** (with the bus's own number) opens the web
app's Explorer with the bus's route drawn on it, in the direction showing, and
its buses where they are now: a link to `/#busmap/<bus>/<direction>`
(`docs/explorer-bus-route-spec.md`, `scripts/bot-route-map-test.py`).

### Viewing timings

Every timings message has these buttons:

- **Add favourite / Remove favourite** - toggle the bus stop in your
  favourites list.
- **Refresh** - re-fetch live timings for that stop.
- **🧭 Directions** - on the last row, beside a lone back button if there is
  one. Tapping it unfolds into **Live map** and **Citymapper** links with
  directions to the stop; a refresh folds it back into the single button.
  **Live map** opens the web app's live map at `#map/<stop code>`, walking there
  turn by turn from where you are, in SG Bus Timings' Android app where it's
  installed and the browser otherwise. With `MINI_APP_LINKS` on, it opens inside
  Telegram as the bot's Mini App instead (see [Mini App](#mini-app)).

These buttons keep working even after the bot restarts, since the button
actions are stored in SQLite rather than only in memory.

Any bus service in the table that's in your favourite buses is starred (⭐)
and pinned to the top or bottom of the list, per your `/favouritepref`
setting.

Underneath those two sit whichever of the buttons below apply to the view you're
looking at, with any **🔙 Back** always last, so the way out of a screen is
always in the same place.

#### Picking a single bus at the stop

Unless you arrived from a bus number - in which case the view is already down to
one service, and **🔙 Back to bus stop selection** is the button on offer - the
message carries a **🚌 Select Bus Number** button, in the expanded view as well
as the collapsed one. Tapping it swaps the keyboard for a grid of every service
that calls at the stop, four across and five rows deep, so even an interchange
is a page or two rather than a long scroll through them. Favourite buses are
starred and pinned to the top or bottom per `/favouritepref`, the same way they
are in the timings themselves.

Tap one and the message comes back showing only that service's timings, with
**Select Bus Number** still there to pick a different one; **🔙 Back to
timings** leaves the stop as it was. The grid is built from the cached route
data rather than from live arrivals, so a service that isn't running right now
is still there to pick.

#### Following the route on from here

Any timings view narrowed to a single bus carries a **🛣 View route from here**
button - however you got there, whether from a bus number, from **Select Bus
Number**, or from another route list. It lists, as paginated buttons, every stop
that service still calls at: the one you're standing at first, then the rest of
the run through to the terminus, under a heading counting what's left
(`🏁 27 stops to go, ending at Changi Village Ter (99009)`).

Above the buttons sit the same `🚏` terminals and `🗺` landmarks lines a bus
number search shows (see [Bus routes](#bus-routes)) - except the landmarks are
traced over the stops still ahead rather than the whole route, so the line reads
as the journey you have left to make. As anywhere else, it's dropped when there
aren't two landmarks left to trace between.

It follows whichever direction you're already looking at, falling back to the
other one for a stop that direction doesn't serve. Favourited stops are starred,
tapping any stop down the line opens its timings for the same service - so you
can walk the route ahead a stop at a time - and **🔙 Back to timings** returns
to where you started. At a terminus there's nothing ahead, and the button says
so rather than opening an empty list.

### Routes

`/route` answers "which bus gets me from here to there". It posts a panel with
both ends of the route blank and a **🅰 Set start** / **🅱 Set end** pair of
buttons, and starts out waiting for the start - so you can reply straight away
with a bus stop number or part of a name, exactly as you would search for one.
A name matching several stops brings up the same **Did you mean:** buttons a
search does. You can also **send your location** instead of typing, which lists
the bus stops nearest to it with their distances - tapping one sets that end of
the route rather than opening its timings, the way `/nearme` would. A 6-digit
postal code does the same for the stops nearest that address. When the other
end is already set, the stops offered with a bus straight to it (or, picking
the end, straight from the start), heading the right way, are ticked (✅), name
those buses, and go first, keeping their own order among themselves; the
message says how many there are, or that none has one and the route will need a
change. That holds for the stops near a location or postal code, and for the
**Did you mean:** list a name brings up, where up to 100 matches are checked
before the list is cut to 10, so a direct stop further down still makes it. Answer once
and the panel comes back asking for the end; answer again and the route is
complete. The two buttons stay put afterwards, so either end can be changed
later, and `/cancel` stops the flow at any point.

Each answer arrives as a **new** panel, and the one it replaces has its buttons
taken away, so there's never a question about which panel is the live one.

A completed route lists every bus that runs from the start to the end without a
change, as a grid four across, favourites starred and pinned per `/favouritepref`
like every other bus grid. Only a bus heading the right way counts: one that
calls at the end after the start on one run of its route. A loop service counts
round to its interchange, but not past it.

A pair of stops with no single bus between them gets the quickest five
**journeys** instead, each listed in the panel (buses, where to change, time on
the move) and as a **🧭** button. A journey takes up to three changes of bus, and
may walk up to 200 m - to a stop across the road at either end, or between two
buses. Like the direct-bus list, every bus in a journey has to be heading the
right way, boarding before alighting on one run of its route, or a journey could
ride out to a terminus and back. Journeys are ranked by time riding and walking,
plus 6 minutes a change, and only the quickest one per sequence of buses is kept.

Tapping a journey opens it part by part with the live timings of each bus at the
stop it's boarded at. From the second bus on, it estimates when you'd reach that
stop, strikes through the buses due before then and bolds the one you'd catch,
then gives an arrival time for the whole journey. LTA publishes no journey times,
so rides are estimated from the straight-line distance between consecutive stops
at 15 km/h, and walks at 60 m a minute - fine for comparing journeys, rough as a
clock. A **🚏** button per bus opens that stop's timings narrowed to the bus, with
**🔙 Back to journey** to return. Pairs no journey links, even with three changes,
still say so.

Whenever a bus is opened off a route or a journey, its timings view says how
many stops it has left to go: to the route's end, or to where that part gets off,
with the stops left in the whole journey.

#### The wrong side of the road

The two sides of a road are two different bus stops, and a bus only calls at the
one on its side, so it's easy to pick the stop your bus doesn't go your way from:
Aft Waterfront Waves when the buses to Changi Airport leave from Opp Waterfront
Waves, across the road. The direct-bus list won't pretend a bus serving the other
side gets you there, so a route like that gets journeys, which may walk across
the road at either end. When the quickest journey boards or gets off at the stop
**across the road** from an end - the other stop on the same road, within 100 m -
and staying put at that end is at least 5 minutes slower or can't be done at all,
the panel says so:

> 💡 Wrong side of the road? The quickest buses for this trip leave from Opp
> Waterfront Waves (84631), across the road from your start, ~27 m away.

with a **🔄 Use Opp Waterfront Waves instead** button (or **🔄 Use the stops across
the road**, when both ends are wrong) that swaps the stop in, so the route you
star is the right one. A minute or two either way is just a choice of buses, so
that doesn't count as the wrong side.

Heading the right way is also why Bedok Int to Bedok Resvr Stn Exit B lists only
228: 69 and 168 call at Exit B on their way back to the interchange, and on the
way out they stop at Exit A, across the road.

Tapping a bus opens the **start** stop's timings narrowed to that service, with
all the buttons a single-bus timings view normally carries (see
[Viewing timings](#viewing-timings)) plus a **🔙 Back to route** button returning
to the panel to pick a different bus. That button survives drilling further in -
through **Select Bus Number** or **View route from here** - the same way the
back button on a stop list does.

**⭐ Add favourite** stars the route, and `/myroutes` lists what you've starred
as paginated buttons labelled `Start → End`; tapping one reopens its panel, with
a **🔙 Back to favourite routes** button returning to the list. Start and end are
still stored in the order you set them - they decide which stop a bus button
opens - so a route and its reverse are two separate favourites. Favourite routes
have no pin preference of their own - `/favouritepref` covers buses and stops
only.

### Favourite buses

Send `/addfavbus`, then type bus numbers (space or comma separated, across
as many messages as you like) - each one is validated against LTA's live
service list and confirmed as saved. Send `/done` when finished, or `/cancel`
to abort.

`/favbuses` shows your favourite buses as paginated buttons; tapping one opens
that service's stops, exactly as sending its bus number does (see
[Bus routes](#bus-routes)). `/unfavbus` shows the same paginated buttons but
tapping one removes it instead.

`/unfavstop` does the paginated-removal equivalent for favourite bus stops
(the star toggle on a stop's timings view still works too).

### Nearest stops

`/nearme` asks Telegram for your location (via the native "share location"
button, so your coordinates never go through free text). The bot then shows
up to 8 nearby bus stops as buttons, each labelled with the stop name,
number, and distance in metres, sorted by distance within your `/favouritepref`
pin position (favourites first by default, or last if you've set it to
"bottom"). As with a name search, the timings a stop opens carry a **🔙 Back**
button returning to the list.

The command is only ever a shortcut to that share button - any location sent to
the bot is answered with the stops near it, whether `/nearme` asked for it or
not - so `/nearme` says as much when you use it.

A 6-digit postal code sent as a message lists the stops nearest that address the
same way. Its whereabouts come from OneMap's address search. With `ONEMAP_EMAIL`
and `ONEMAP_PASSWORD` set in `.env`, the bot trades them for an API token and
reuses it until it runs out, every 3 days; without them it searches tokenless,
which OneMap still answers.

### Routines

`/addroutine` walks you through four questions, one at a time: what time (24-
or 12-hour, e.g. `9 AM`, `10 PM`, `0830`, `20:00`, always interpreted as
GMT+8), how often (`daily`, `weekdays`, `weekends`, or a comma-separated list
of days like `Mon, Wed, Fri`), which bus stop - pick one of your
favourites from the buttons shown, tap **📍 Nearby** and share a location (or just
send one: the five nearest stops come back with their distance, as buttons), or
type any bus stop code or part of its name (`scripts/bot-routine-stop-test.py`;
the bot keeps no recent stops, so there is no Recent list as in the apps) - and which buses at that stop. The buses come as a grid of buttons that
tick on and off, favourites starred and pinned as usual; tap **Done** when
you're happy. Leaving them all unticked sends every bus. You can type the
numbers instead (`15, 25`), a wildcard (`96*` for every bus there starting 96,
kept as typed so a new one is taken in too), or `all`. Send `/cancel` at any
point to abort.

`/routines` lists your saved routines as a numbered list of buttons; tapping
one shows its details with **Edit** and **Delete** buttons. Edit opens a
sub-menu to change just the time, frequency, bus stop, or buses - editing the
time lets a routine fire again later the same day even if it already ran
once. A new bus stop goes on to the bus grid, with any buses you'd picked
that also call at the new stop still ticked.

When a routine's scheduled time and day arrive, the bot sends that stop's
live timings automatically, narrowed to the buses you picked (with an **All
services** button to widen it out), prefixed with a greeting based on the time of day
("Good morning/afternoon/evening") and your name - either your Telegram first
name, or a custom one set via `/setname`.

### Service Alerts

The same notification feature as sgmrt-alerts' `/sub`, for the two things that
throw a bus journey off: train disruptions, which put people onto buses and
bring in free bridging buses, and traffic incidents on the roads the buses use.

Train service alerts, bus messages (diversions and skipped stops, which LTA's train alerts also carry; the `buses` column) and traffic alerts are chosen separately. `/sub` subscribes
the chat to all of both and replies with two rows of buttons, **🚆** for trains and
**🚧** for traffic, each **All**, **Disruptions** or **Off**, the choice in force
ticked. Turning both off unsubscribes. Sending `/sub` again shows the buttons
without changing anything, and tapping one under an old reply after `/unsub`
subscribes again. `/unsub` stops both. A subscriber from before the split keeps
their one mode for each.

Every `SERVICE_ALERT_POLL_SECONDS` (60 by default) the bot polls LTA's
`TrainServiceAlerts` and `TrafficIncidents`, and sends each subscriber one
message covering what changed, by their choice for each kind:

| | All | Disruptions |
|---|---|---|
| Train service | Every change: a disruption starting, changing or clearing, or a new service notice | Only while a disruption is active either side of the change, so including the update when it clears |
| Traffic incidents | Every new incident anywhere in Singapore, of any type | Only new incidents that can stop or reroute a bus: accident, vehicle breakdown, road block, diversion, obstacle, fire, plant failure |

The train part is sgmrt-alerts' rule as it stands. Train messages name stations
rather than codes (`Buona Vista (EW21)`), using the station list copied from
sgmrt-alerts into `src/mrt_stations.py`, and list any free buses and shuttles
LTA reports. An update lists at most 15 new incidents and says how many more.
An incident LTA drops and lists again within six hours isn't announced twice.
The first poll after a fresh install only records what the feeds look like, so
a restart never re-announces the current status. A chat that has blocked the
bot is unsubscribed the first time a send to it fails.

`/alerts` shows the current state on demand: the train summary, the incidents
that can block a bus, and a count of the rest by type. **🔄 Refresh** updates it
in place.

Service Alerts are separate from routine notifications: turning routines off in
`/settings` doesn't stop them, and `/settings` shows which mode, if any, is on.
The web app offers the same two modes as notifications, sent by a Vercel cron
function in [`../main-site/api/push`](../main-site/SERVICE-ALERTS-SETUP.md).

### Navigate

`/nav` gets you from any place to any other by bus and train: an address, a
building, a postal code, an MRT station, a bus stop, a Google Maps link (full or
`maps.app.goo.gl`, read by the site's `/api/places`), or a shared location, at
either end. It asks for the start and the end like `/route`, with **Did you
mean** buttons when a name matches several places, and **🅰 Set start** /
**🅱 Set end** to change either later.

The journeys come from the site's `/api/nav` (`main-site/api/_nav/`), so the bot
and the web app's Navigate always agree. That router keeps the best journey for
every mix of buses and trains, up to four vehicles, so a train then two buses, or
two trains then a bus, is listed beside the quickest, rather than one answer.
Each kind (trains only, buses only, a mix) keeps its best option; a mix that's
clearly slower than another of its kind and no better in changes or walking is
left out as a detour. Times are estimates (no timetables are published for
trains), and where OneMap's timetable-based router rides the same way, its time
is shown too. A line LTA reports a disruption on is marked ⚠️.

The ways are sorted by the chat's pick, kept in `user_settings.nav_sort`: **Best**
(each minute walked counts 1.5, the chat's buses first), **Fastest**, **Least
walking** or **Fewest changes**, with buttons under them. Each way is tagged with
what it's best at, and **⭐ Your bus** where it rides one of the chat's preferred
buses (`/settings`, `user_settings.pref_buses`) or one of a place's near the end
(`/places`, `saved_places.buses`, within 400 m), and **★ Your stop** where it gets on or off
at one of a place's preferred stops near that end (`saved_places.stops`, sent to the site's planner
as `pfrom` and `pto`, which adds the best way through one when none of the ways uses one), next in
Best after Your bus. Each says what it should cost by
card for the chat's fare type (`user_settings.fare_type`), from PTC's distance
fares, with $1 more for adults on an express bus (`bus_services.category`); and
a way starting on a bus, setting off soon, lists every bus straight from its stop
to where it's left, live, with 🟢 🟡 🔴 for how full each is. All in
`src/ways.py`, in step with the web app's `js/ways.js` (`scripts/bot-ways-test.py`
checks the two against each other).

Tap a way to see it part by part, with its fare and the live timings at the stop
each bus is boarded, every bus straight to where it's left, and a **🚏** button
opening that stop's timings for the bus.
**⭐ Add favourite** stars the nav, and `/mynavs` lists starred navs.

### Live trips

**▶️ Start trip**, under a way that sets off now or soon, starts a live trip of
it, shown as a Telegram widget (Bot API 10.4) that updates by itself: a map of the
way with where you are: each part along the road (the site's `/api/road`), the
track (`data/rail-tracks.json`, cut as `js/rail-tracks.js` does) or the footpaths
(`/api/walk`), worked out once by `src/route_shapes.py`, in its colour (buses blue,
trains their line's), drawn on a dot grid as a widget can't load map tiles, with
`trip_widget.py` packing the simplified way into the widget's state, when you'll
arrive, a bar of the trip's parts with the one you're on lit, and how many stops
are left, and on a train which door numbers to stand at, drawn as the web's door
chips (`src/mrt_doors.py`, the
web app's `js/mrt-doors.js` in Python, from the site's `/api/mrt-doors`). Tap the
time to switch between minutes and a clock, or a part of the bar to see that part. The bot sends a **🔔 Get Off Alert** two stops before you get off.
**📤 Share this trip** sends a `t.me/<bot>?start=eta_<id>` link, with the web
app's `/eta/<id>` link for anyone not on Telegram. Whoever opens it gets the same
widget in their own chat with the bot, updated for everyone at once, and a note
when you've arrived. **📍 Change destination** opens `/nav` from where you are for a
new place, and **📍 Go this way** on the way picked sends the same trip there
(`change_trip`). **🏁 End trip** ends it, and `/trip` shows it again.

A trip shared live from the web app opens here too, from **Follow in Telegram**
on its `/eta` page.

On Start trip, the bot asks for your location: Telegram's live location for the
whole trip, or a **📍 Send my location** button to put it right once (offered again
on Refresh when there's been no location for a few minutes). Each location is
placed on the trip's parts as the site places a bus (`alongLeg`), sent to the site
as a hand-moved place with a fresh fix (`movedAt`, `fixAt`), and written to the
ETA link at once with the real position (`me`), for followers' live map. While
fixes keep coming the site leaves the trip to them; after, its cron carries on
from the last one. A location off the trip only moves the dot.

How it works: each trip is the site's live ETA link (`api/_lib/share-links.js`).
For a trip started here, the bot gives the site the trip to follow
(`api/push/trips/<id>`, with no push subscription, which only `BOT_API_TOKEN`
allows), and the site's cron moves it on each minute, by the clock and where LTA
says the bus is, as it does for the web app in the background
(`api/push/trip-poll.js`). The bot reads the link every 30 s and edits the one
shared widget (`src/bot_trips.py`, `src/trip_widget.html`). Telethon has no
widget types yet, so widgets go through the HTTP Bot API (`src/bot_api.py`) with
the same `BOT_TOKEN`, and their buttons come back to Telethon as ordinary
callbacks. Widgets go only to private chats, as Telegram allows in production.
Needs `BOT_API_TOKEN`, as `/nav` does.

### uwuCoins, feats and team runs

The web app's uwuCoins, feats and team runs, by the same rules and numbers
(`main-site/js/coins.js`, `js/eggs.js`, `js/rides.js`, `js/team.js`), each chat's
own as each phone's are:

- **Rides** (`src/rides.py`): each location on a live trip goes towards judging
  its rides as the web app does (seen at the start, at the end, in a believable
  time, and for a bus along the way); each is judged as the trip moves on from it.
- **uwuCoins** (`src/coins.py`): a trip got to the end of with a real ride earns
  the web app's amounts, counted up on its card (the widget's chat state `c`); each
  feat 100. `/coins` sends a static wheel widget (`src/coins_widget.html`): **Spin**, 75
  uwuCoins a go, is an inline button, the bot picks the slot and sets the widget's chat state, and
  the wheel turns onto it while the balance counts up. The egg slot makes an Easter
  egg link (the site's share links, kind `egg`, `/egg/<id>`), opened once on the
  website or in the Android app for the web wheel's egg prize.
- **Feats** (`src/feats.py`): the nine, from the chat's real rides and trips.
- **Team runs** (`src/teams.py`, `src/team_view.py`): the same team server as the
  web app (`api/team.js`), so phones and chats share a team. Rides and trips go
  through an outbox; every `teams.REFRESH_S` the bot folds each team's events as
  `js/team.js` does, gives each chat in it the feats it's done, and edits the team's
  shared widget (`src/team_widget.html`).
- **Sync**: `/sync` offers the balance (kind `coins`); taking another's adds it.

Egg links need `migrations/0004_share_links_egg.sql` run on the site's Supabase.

**Cards after an update.** Telegram fixes a widget's code once it's sent, so each card
keeps which code it was sent with (`trip_widget.code_version`). When the bot starts,
every live trip, team run and uwuCoins wheel whose card has older code gets a fresh one,
sent silently, and the old message is deleted, or left without its buttons past
Telegram's 48 hours (`src/upgrade.py`). `/trip` does the same for one trip.

### Settings

`/settings` shows every custom setting the bot keeps for you, and whether
each one is set:

- **Name** - what the bot calls you (also settable directly via `/setname`).
- **Birthday** - tap **Set birthday** and reply with a date in pretty much any
  common format (e.g. `1998-04-23`, `23/04/1998`, `23 Apr 1998`, or
  `Apr 23rd 1998`), or **Clear birthday** to unset it. If set, the bot sends a
  "Happy birthday" message at 9 AM GMT+8 on that date every year.
- **Home / Work** - tap **Set home** or **Set work** (or send `/sethome` /
  `/setwork`) and reply with a place, searched like a `/nav` end, or send your
  location. The `/nav` and `/route` panels then carry **🏠 From home**,
  **💼 From work**, **🏠 To home** and **💼 To work**: `/nav` sets that end, and
  `/route` lists the stops near the place (or uses it directly when it's a bus
  stop). **Clear home** / **Clear work** unset them. `/places` lists them with
  any other places saved (`/addplace`, named as you like), which the panels
  carry too, as **📍 From Gym**, **📍 To Gym** and so on.
- **Fare type** - Adult, Student, Senior citizen or PwD, or Workfare, a tap each:
  the fare `/nav` shows for each way.
- **Preferred buses** - tap **Set preferred buses** and reply with their numbers;
  `/nav` tags a way on one ⭐ Your bus and puts it first in Best. A place's own
  buses are set on it in `/places`.
- **Routine notifications** - on by default; toggling it off pauses all
  `/addroutine` deliveries without deleting the routines themselves, and
  toggling it back on resumes them.
- **Favourite buses / bus stops** - lists every service number (added via
  `/addfavbus`) and bus stop (added by tapping "Add favourite" on a stop's
  timings) you've favourited, along with whether each list is currently
  pinned to the **top** or **bottom** of arrival views (set via
  `/favouritepref`).

Tapping **Set name**, **Set birthday**, **Set home** or **Set work** starts a one-message flow, same as
`/addfavbus` or `/addroutine` - reply with the value, or `/cancel` to abort.

### Inline mode

In any chat (not just with the bot), type:

```
@your_bot_username 84009
@your_bot_username bedok
@your_bot_username
```

An empty query after the bot's username shows your favourites; anything else
is treated as a search, same as typing directly into the bot's chat. Picking
a result posts a live timings message with just the refresh and navigate
buttons - no favourite toggle, since the message can be posted into any chat.

### Mini App

The web app opens inside Telegram as the bot's Mini App, with nothing of its own
to install:

- **The menu button** beside the message box, **Open app**, opens it for everyone
  who chats with the bot. The bot sets it on every start (`MINI_APP_MENU_TEXT`),
  so the label or a switch back to Telegram's command list is a change to `.env`.
- **Open web app** on `/start` opens it too, in a chat with the bot. In a group,
  where Telegram allows no Mini App button on a message, it's a plain link.
- **Live map** on a stop's Directions opens it at `#map/<stop code>` through a
  `t.me/<bot>?startapp=map-<stop code>` link, which works in any chat and in inline
  messages, once `MINI_APP_LINKS` is on and the bot's Main Mini App is set up in
  BotFather ([SETUP.md](SETUP.md#mini-app)).

The site notices it's inside Telegram by itself (`main-site/js/telegram.js`), so
it's the same address as in a browser: Telegram's bar takes the theme's colour,
Telegram's **Back** closes the live map, links out open in the browser, and a
`startapp` link's page opens, with `-` for `/` and `_` for `,` (`map-84009` is
`#map/84009`, `84009_174` is `#84009,174`, `bus-22` is `#bus/22`).

## Data source

All bus stop and arrival data comes from LTA DataMall's `BusStops`,
`BusServices`, `BusRoutes`, and `v3/BusArrival` endpoints, and Service Alerts
from its `TrainServiceAlerts` and `TrafficIncidents`. The bus stop,
service, and route lists are cached locally in SQLite and refreshed
automatically on a schedule (see `BUS_STOPS_REFRESH_HOURS` in `.env`, which
governs all three caches); arrival timings are always fetched live.

The planning areas that set same-named stops apart are URA's Master Plan 2019
boundaries, from [data.gov.sg](https://data.gov.sg/), vendored in
`src/planning_areas.json`. To update them, run
`node scripts/vendor-planning-areas.mjs` from the repository root.

## Running it

Registering the bot with BotFather gives you `BOT_TOKEN`. Because this bot
talks to Telegram over MTProto (via Telethon) rather than only the plain Bot
API, it also needs an `API_ID`/`API_HASH` pair - get one at
[my.telegram.org/apps](https://my.telegram.org/apps) (any account can create
one; it's not tied to the bot account itself). Quick start:

```bash
git clone <this-repo-url>
cd sgbus-timings/telegram-bot
python -m venv .venv
source .venv/bin/activate   # .venv\Scripts\activate on Windows
pip install -r requirements.txt
cp .env.example .env
# fill in BOT_TOKEN, API_ID, API_HASH, and LTA_ACCOUNT_KEY in .env
python -m src.main
```

The first `python -m src.main` run creates a Telethon session file
(`data/bot.session`) alongside the SQLite database - keep both around between
restarts so the bot doesn't have to re-authenticate.

To refresh the cached bus stop list without starting the bot:

```bash
python -m src.refresh_stops
```

For running on a VPS, run `python -m src.main` under `tmux`, `screen`, or a
systemd unit, same as any long-running Python process.

## Project layout

```
telegram-bot/
  src/
    main.py               entrypoint: wires up handlers, scheduler, starts the client
    config.py              reads and validates .env
    db.py                  SQLite connection and schema
    lta.py                 LTA DataMall API client (async, httpx)
    bus_stops.py           bus stop cache, search, nearest-stop lookup
    postal.py              postal code to address and coordinates, via OneMap
    bus_services.py        bus service cache: number validation, terminals, loop info
    bus_routes.py          bus service <-> stop cache (which stops a service visits)
    favourites.py          per-user favourite bus stops (SQLite)
    favourite_buses.py     per-user favourite bus numbers (SQLite)
    favourite_routes.py    per-user favourite stop-to-stop routes (SQLite)
    favourite_prefs.py     per-user pin position (top/bottom) per favourite kind
    flows.py               per-user multi-step flow state (SQLite) + the flow registry /done and /cancel work off
    routines.py             per-user scheduled routines (SQLite)
    routine_drafts.py       per-user in-progress routine wizard state (SQLite)
    route_drafts.py         per-user in-progress route state: which end is being asked for, and the panel asking (SQLite)
    frequency.py            parses/formats routine frequency (daily/weekdays/weekends/day list)
    time_of_day.py          parses time-of-day input; time-of-day greeting text
    user_settings.py        per-user custom display name, birthday (+ wish tracking), notification preference (SQLite)
    pagination.py          generic paginated inline-keyboard helper (flat or sectioned)
    buttons.py             persistent inline-button registry (SQLite)
    scheduler.py           SQLite-backed periodic job runner (asyncio)
    format.py              rich-message Markdown formatting (headings + tables)
    reply.py               rich-message send/edit helpers with plain-text fallback
    mini_app.py            the web app as a Mini App: the menu button, Open web app, startapp links
    sync_bot.py            /sync: the chat's favourites, places, routines and more to and from the web app, through the site's relay
    stop_view.py           builds a stop's timings message + keyboard
    list_view.py           builds a list-of-stops keyboard (with favourite pinning), and the context a stop view goes back by
    stop_buses_view.py     builds the grid of every bus number serving a stop
    bus_route_view.py      builds a service's paginated stop keyboards: the whole route, or the rest of the run from one stop
    route_view.py          builds the route panel: both ends, and the buses running between them
    journeys.py            finds direct buses, journeys with a walk or up to three changes, and ends picked on the wrong side of the road, over an in-memory copy of every route
    journey_view.py        builds one journey's part-by-part view with live timings, and the stops-left line
    nav_api.py             calls the site's /api/nav and /api/places for /nav's journeys and places
    navs.py                /nav's draft (the ends being set) and favourite navs (SQLite)
    nav_view.py            builds the /nav panel, one way part by part, and the /mynavs list
    bot_trips.py           live trips: Start trip, following a trip's link, its widget kept up to date, the Get Off Alert
    trip_widget.py         the trip widget's state from a live ETA link, and its HTML (trip_widget.html)
    bot_api.py             the HTTP Bot API, for widgets, which Telethon can't send yet
    route_shapes.py        the way a trip really goes, for its map: roads, rails and footpaths
    rides.py               rides judged real from a trip's locations, as js/rides.js
    coins.py               uwuCoins: a trip's, the wheel, egg links
    feats.py               the nine feats, as js/eggs.js
    teams.py               team runs: the team server, the outbox, the fold (js/team.js)
    coins_view.py          /coins's wheel widget (coins_widget.html), /achievements
    team_view.py           a team's shared widget (team_widget.html), kept up to date
    service_alerts.py      Service Alerts subscriptions (SQLite), and what changed in LTA's train alerts and traffic incidents since the last poll
    service_alerts_view.py builds /alerts, the /sub reply and its mode buttons, and the updates sent to subscribers
    mrt_stations.py        MRT/LRT station names and line labels, copied from sgmrt-alerts
    planning_areas.py      which planning area a stop is in, to tell same-named stops apart
    planning_areas.json    URA planning area outlines, vendored by scripts/vendor-planning-areas.mjs
    stations.py            MRT/LRT station lookup for searches like "Bedok MRT", by name in four languages, and Chinese by its sound
    spelling.py            what a search with a typo probably meant, as js/spelling.js
    rail_stations.json     MRT/LRT stations and exits, from sgraildata via scripts/vendor-rail.mjs, with their Chinese and Tamil names and the characters each syllable can be (scripts/vendor-rail-names.mjs)
    refresh_stops.py       one-off script: refresh the bus stop cache
    handlers/
      start.py, nearme.py, favstops.py, unfavstop.py, addfavbus.py,
      favbuses.py, unfavbus.py, favouritepref.py, flow_control.py,
      addroutine.py, routines.py, newroute.py, favroutes.py,
      setname.py, settings.py, search.py, callbacks.py, inline.py,
      servicealerts.py (/alerts, /sub, /unsub, and the poll that sends updates),
      nav.py (/nav, /mynavs), trips.py (Start trip, /trip, trip links),
      coins.py (/coins, /achievements, /team and their buttons)
  data/                   SQLite database + Telethon session file (gitignored)
```

## License

Same license as the parent [sgbus-timings](../LICENSE) repository.
