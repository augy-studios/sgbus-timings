---
title: Explorer
description: Every bus stop and MRT and LRT station on the live map, with a stop's buses or a station's doors a tap away, and any bus's whole route.
---

**Explorer** is the [live map](live-map.md) with nothing to follow: every bus
stop and every MRT and LRT station round you, each a dot you can tap. An
interchange is a pill instead, in each of its lines' colours: green, red, purple,
orange, blue, brown and the LRT's grey, always in that order. A ring round a
station says [how crowded](#how-crowded) its busiest line is now, and a small dark
badge at its top right that [a lift there is out of service](#lifts-out-of-service). Open it with the
map button in the Edge Tray.

<figure>
<img src="/screenshots/web/explorer.png" alt="Explorer on a phone around Dhoby Ghaut and Fort Canning: bus stops as small white dots ringed in green, stations as larger dots in their line's colour, a pill in red, purple and orange for Dhoby Ghaut, an interchange, blue for Fort Canning and purple for Clarke Quay, and a blue dot for you, under a bar saying Explorer, Tap a bus stop or a station." width="390" height="844" loading="lazy">
<figcaption>Stops in white and green, stations in their line's colour, interchanges in each of theirs, and you in blue.</figcaption>
</figure>

The first time it opens, a short tour shows you round; **Show me around** in
[Settings](settings.md) shows it again. It opens on you, close enough in to see
the stops round about, and follows you
as you move. Drag or zoom to look further; **Recentre** comes back to you. The
stations show from further out, the stops once you're close in. The compass
button turns the map with you, as on the [live map](live-map.md#turn-the-map-with-you).

## A bus stop

<figure>
<img src="/screenshots/web/explorer-stop.png" alt="Explorer with Bedok Int's card open under its dot: 84009, Bedok Int, Bedok Nth Dr, then a pill for every bus there, most in green and a few, like 9A, 16M and 196A, in grey, a key saying Running, Last 3 buses and Not running now, then Show bus timings and Directions buttons." width="390" height="844" loading="lazy">
<figcaption>Bedok Int: every bus that stops there, by whether it's running now.</figcaption>
</figure>

Tap a stop and its card opens from the dot: its number, its name and road, and a
pill for every bus that stops there:

| Pill | Means |
|---|---|
| Green | Running now. |
| Red | Running, but down to its last three buses of the day here. |
| Grey | Not running now: before its first bus or after its last today, or not on today at all. |

Running is by each bus's first and last bus at that stop today, with its live
timings to tell when only the last few are left.

Tap a bus's pill to draw [its route](#a-buss-route) on the map, the way it goes
from this stop. The card folds down so you can see the route: it keeps the stop's
name and where the bus is going. **Bus 14 timings here** (with your bus) opens the
bus's [timings](timings.md) at the stop. **All buses** opens the card out again,
with the pill picked. Tap the pill again to put the route away.

<figure>
<img src="/screenshots/web/explorer-route-card.png" alt="The card of the stop at Blk 254, Simei, folded down over the map: its number, name and road, To Bedok Int, All buses and Bus 38 timings here, with the bus's route round it and the bar at the bottom." width="390" height="844" loading="lazy">
<figcaption>Bus 38 picked on a stop's card.</figcaption>
</figure>

**Show bus timings**, under the key, closes the map and opens the stop's
[timings](timings.md) on Bus timings, as a search would.

### A stop being skipped

When LTA says diverted buses are skipping a stop, the map has a red no-entry sign on
it, seen from further out than the stops are. Its card says which buses, such as
**Now: 98, 187 skip this stop**, and strikes their pills through. Board at another
stop: the ones without a sign are being served.

<figure>
<img src="/screenshots/web/explorer-skipped-card.png" alt="Opp Blk 515's card in Explorer, stop 28389: Now: 98, 187 skip this stop. Diverted, says LTA. Board at another stop. Then its buses, 49, 98, 98B, 98M, 187 and 335, with 98 and 187 greyed and struck through, and Show bus timings and Directions. Two more stops up the road have a red no-entry sign." width="390" height="844" loading="lazy">
<figcaption>A skipped stop's card says which buses won't call there.</figcaption>
</figure>

[Service alerts](service-alerts.md) opens the map on every stop a message names, and
a stop's [timings](timings.md) carry the same note. It needs a connection.

<figure>
<img src="/screenshots/web/explorer-skipped.png" alt="Explorer around Jurong West: six bus stops along Jurong West Avenue 1 and Jurong West Street 51 have a red no-entry sign, among the other stops' small green rings, with Lakeside station on the East-West Line below them." width="390" height="844" loading="lazy">
<figcaption>Every stop a message says is being skipped, from Service alerts.</figcaption>
</figure>

## A bus's route

<figure>
<img src="/screenshots/web/explorer-route.png" alt="Explorer with bus 14's whole route drawn across the island from Bedok to Clementi, a small round bus wherever one is on it, and a bar at the bottom with a button for each way and 18 buses on the way." width="390" height="844" loading="lazy">
<figcaption>Bus 14 from end to end, with its buses where they are now.</figcaption>
</figure>

Pick a bus and Explorer draws its whole route: the road it takes, its stops, and
its buses where they are now. There are four ways to pick one:

- **Bus route**, the bus button beside **Layers**. Type a bus number and tap the
  bus in the list, or press Enter for the first.
- A bus's pill on [a stop's card](#a-bus-stop).
- **Show on map**, on the bus's [route](bus-routes.md#show-it-on-the-map).
- A [link](links.md), such as `sgbus.uwuapps.org/#busmap/14`.

The map moves to fit the whole route and stops following you. The route's stops
are larger dots on its line, and a tap opens a stop's card, folded down: **All
buses** opens it out. A station's card folds down too, with **Details**. The other
bus stops are put away meanwhile; the stations stay. With no connection, or
where no road is found, the line runs straight from stop to stop.

A bar at the bottom has the bus's number and where it runs. A bus that runs both
ways has a button for each way, and a loop that runs both ways round, such as
358, names each by its first stop. The cross puts the route away, and Explorer
is as it was.

### Its buses now

Each bus on the way is a round marker, edged by
[how full it is](../getting-started/reading-timings.md#how-full-it-is), in the same colours as the timings. Tap one for its
next stop, about how many minutes to it, and how full it is.

The bar says how many there are and when that was, such as "8 buses on the way,
as of 08:26". It's looked up again every 30 seconds while the map is on your
screen. On a long, busy route, or when LTA doesn't answer, it may not get all the
way back to the start: then it says "At least" that many.

Only buses LTA is tracking are drawn, so one that hasn't left yet, or isn't
sending its position, isn't there. Live buses need a connection.

## A station

<figure>
<img src="/screenshots/web/explorer-station.png" alt="Explorer with Dhoby Ghaut's card open: its codes NS24, NE6 and CC1 in red, purple and orange, a note that train times are LTA's timetable, then the North-South Line platform towards Jurong East, next stop Somerset: trains in 1, 3 and 5 min in green, last train today at 00:12, then the escalators at doors 8 and 17, the lift at door 13 and the stairs at doors 5, 11 and 14, each to the exit, the North-East Line and the Circle Line, with arrows at the sides for the other platforms." width="390" height="844" loading="lazy">
<figcaption>Dhoby Ghaut: one platform at a time, with its next trains and the doors nearest each way off it.</figcaption>
</figure>

Tap a station for its card: its name and its codes, each in its line's colour,
then one platform at a time. Each says which way its trains go and the next
stop, then its next trains by LTA's timetable, as
[a station search](search.md#train-times-at-a-station) has them: green, or red
once only the day's last three are left, each marked 3rd last, 2nd last or Last
train, and when its last train leaves today. Then the doors to stand at for the escalators, lifts and stairs, and where
each leads: the exit, another line, or a mall or terminal. The door number is
the one on the platform door, and the card shows where on the door to find it,
as [Navigate](nav.md) does.

Tap the arrows at the sides, or swipe across, for the station's other platforms,
the way each line goes.

<figure>
<img src="/screenshots/web/explorer-sungei-bedok.png" alt="Explorer with Sungei Bedok's card open: its codes DT37 in blue and TE31 in brown, How crowded, Low, with today's forecast as a strip of bars, then the Downtown Line towards Bukit Panjang from platform A and the Thomson-East Coast Line from platform D, each with its next three trains and when its last leaves, and arrows to the next station on each line. At the foot, No door details for this station yet, and Directions." width="390" height="844" loading="lazy">
<figcaption>Sungei Bedok, where the Downtown and Thomson-East Coast lines meet. A new station has its trains and crowds, but no door details yet.</figcaption>
</figure>

### How crowded

Above the platforms, **How crowded** says how busy the station is now:
**Low**, **Moderate** or **High**, from LTA's platform crowd levels, read every
10 minutes, with the time LTA read them. Under it is today's forecast from
05:00 to 01:00, a bar for each half hour in green, amber or red, with now
outlined. At an interchange, LTA's levels are the same on every line, so it
shows one; if a line ever differs, each gets a row of its own, named by its
line's chip.

On the map, each station has a ring in the colour of its busiest line now:
green for low, amber for moderate, red for high. It's asked for again every
3 minutes while Explorer's open. With no reading (offline, or LTA's down),
there's no ring, and the card shows only the forecast, or nothing.

Every MRT and LRT line has them, the LRTs too.

### Lifts out of service

When a lift at the station is out of service, the card says so under **How
crowded**: how many, and each by the part of the station it serves and its lift
ID, such as **Exit A street level – concourse (lift B2L01)**, from LTA's lift
maintenance list. Use another exit or the station's other lifts, or ask the
station staff. Its dot on the map has a small dark badge at the top right. Every
station's are in [Service Alerts](service-alerts.md).

<figure>
<img src="/screenshots/web/explorer-crowd.png" alt="Outram Park's card, EW16, NE3 and TE17: How crowded, Moderate, today's forecast as a bar for each half hour from 05:00 to 01:00 with now outlined, LTA's crowd levels at 08:26, and 1 lift out of service, Exit H street level – concourse (lift H1L02)." width="340" height="286" loading="lazy">
<figcaption>How crowded, and a lift out, on Outram Park’s card.</figcaption>
</figure>

<figure>
<img src="/screenshots/web/explorer-station-next.png" alt="Dhoby Ghaut's card on its next platform, the North-South Line towards Marina South Pier, next stop City Hall, with its next trains and last train, its own doors for the escalators, lift and stairs, and 2 of 6 under it." width="340" height="562" loading="lazy">
<figcaption>The next platform: the other way on the North-South Line.</figcaption>
</figure>

A station with no door details yet says so, under each platform's trains. A
platform the door details don't cover, such as an LRT one at an interchange, is
listed under the pages with its trains.

## Shuttle buses

<figure>
<img src="/screenshots/web/explorer-campus.png" alt="Explorer over NUS's Kent Ridge campus: the shuttle routes as thin lines in their colours, green, orange, blue, grey, purple and yellow, following the roads round the campus to University Town and Kent Ridge Terminal, the campus stops as white dots edged in orange, the public bus stops in green, and a blue dot for you." width="390" height="844" loading="lazy">
<figcaption>NUS's shuttle routes along their roads, and its campus stops edged in orange.</figcaption>
</figure>

Shuttle buses are on Explorer too, NUS's and NTU's and the island's others
([the list](timings.md#shuttle-buses)): each route a thin line in its colour,
along its roads, and each stop of their own a white dot edged in the
operator's colour, orange for NUS and red for NTU. Tap one for its card: every
shuttle route there, with what its timetable says now, such as **Every 4–6
min**, the next departures from where it starts, or when the next bus is, and
the next bus live where the operator shows it. Paid ones, such as Mandai's and
the TS1, show with **Shuttle buses** on **Free and paid** in
[Settings](settings.md).

<figure>
<img src="/screenshots/web/explorer-campus-own.png" alt="Kent Vale's card, a stop of NUS's own: NUS, Kent Vale, Clementi Rd, then Campus shuttles, scheduled times, not live: K at 08:40, 09:20 and 10:00 and R1 at 08:40, 09:00 and 09:20, both leaving here, R2 at 08:40, 09:00 and 09:20 from PGP, ending here, and P at 09:35, 10:35 and 11:35, leaving here; then NUS term timings, a note that there are no live times for campus shuttles, and Directions.\" width="390" height="844" loading="lazy">
<figcaption>Kent Vale, a stop only the shuttles use: their next departures, and Directions.</figcaption>
</figure>

A campus stop that public buses use too is the usual stop, drawn once: its
card has the buses and the shuttles both, and **Show bus timings** lists them
both too.

<figure>
<img src="/screenshots/web/explorer-campus-stop.png" alt="Ctrl Lib's card on Explorer: 16181, Ctrl Lib, Kent Ridge Cres, pills for buses 95 and 151, both running, then Campus shuttles: A1 every 4–6 min, D1 every 6–8 min, K at 09:04, 09:44 and 10:24 from PGP and R1 at 08:40, 09:00 and 09:20 from Kent Vale, with Show bus timings and Directions." width="390" height="844" loading="lazy">
<figcaption>Ctrl Lib, a public bus stop the shuttles share: its buses and the shuttles on one card.</figcaption>
</figure>

<figure>
<img src="/screenshots/web/explorer-campus-ntu.png" alt="Explorer over NTU: its shuttle routes as blue, brown and green lines looping along the campus roads past the halls, Lee Wee Nam Library, the University Health Service and the Wee Kim Wee School of Communication and Information, and out to the PIE, with its campus stops as white dots edged in red." width="390" height="844" loading="lazy">
<figcaption>NTU's campus loops, its stops edged in red.</figcaption>
</figure>

<figure>
<img src="/screenshots/web/explorer-sgh.png" alt="Explorer over the SGH campus at Outram: the Orange route as a line along the campus roads past the National Eye Centre and SGH Block 3, the Blue route along Hospital Boulevard and Hospital Drive to the National Heart Centre, the Car Park H route in green from Outram Community Hospital to the Car Park H Shuttle Bus Stop, the campus stops as white dots edged in orange, and a blue dot for you." width="390" height="844" loading="lazy">
<figcaption>SGH's Orange, Blue and Car Park H shuttles at Outram.</figcaption>
</figure>

A shuttle can end. IKEA's shuttles stop running after 31 Dec 2026. Once a
shuttle has ended, its card still lists it but says **Discontinued** in place of
its times, with no live times, and its routes and its own stops move to
**Discontinued shuttles** in [Layers](#layers). A bus stop that public buses
use stays a normal bus stop.

## Next door

Round a stop's or station's card, an arrow for each stop or station next to
it, pointing the way it really lies on the map, in its line's or bus's colour.
Tap one and the map glides there and opens its card. On a computer, the arrow
keys do the same, taking the arrow nearest their way. Point at an arrow, or on
a phone press and hold it, to see where it goes.

- **A station** has an arrow for every station next to it on every line: at an
  interchange such as Dhoby Ghaut, both ways on each line; at a branch such as
  Tanah Merah or Promenade, all three ways. Where the next station is next on two
  lines, as City Hall and Raffles Place are, and Promenade and Bayfront, its
  arrow is split in both lines' colours on a slant, as the interchange pills
  are.
- **A bus stop** has an arrow for each stop a bus goes to next or came from,
  with the buses named, marked **Next:** or **Before:**. Pick a bus under
  **Arrows follow** and the arrows show only that bus's stops, and it stays
  picked as you hop along its route. A shuttle route through the stop can be
  followed too.
- **A shuttle stop** has an arrow for the stops next to it on each route.

<figure>
<img src="/screenshots/web/explorer-hop.png" alt="Explorer at Outram Park, its card open, with six arrows round it in the East-West, North East and Thomson-East Coast Lines' colours, each pointing the way its next station lies. Outram Park's dot has an amber ring." width="390" height="844" loading="lazy">
<figcaption>Outram Park’s arrows: both ways on each of its three lines.</figcaption>
</figure>

## Directions

Every card ends with **Directions**. It closes the map and opens
[Navigate](nav.md) on **Bus and train**, from where you are to that stop or
station.

## Back where you left it

<figure>
<img src="/screenshots/web/explorer-back.png" alt="Explorer opened again on Tampines Int, though you're in Bedok: the map round Tampines Int and its card open, 75009, Tampines Int, Tampines Ctrl 1, with a pill for every bus there, mostly green, a few grey, then Show bus timings and Directions." width="390" height="844" loading="lazy">
<figcaption>Back from Tampines Int's timings: Explorer opens on it again, card and all.</figcaption>
</figure>

Leave Explorer by a card's **Show bus timings** or **Directions**, and the next
time you open it, it's back on that stop or station with its card open, though
you've moved, so you can carry on where you were. Close Explorer yourself, with
its back arrow, and it forgets: next time it opens on you.

## On a trip or a walk

The stops and stations drawn on [your trip](live-map.md#your-trip-on-a-map),
and the stop a [walk](live-map.md#walk-to-a-stop-or-place) goes to, open the
same cards when you tap them. There, a bus's pill opens its
[timings](timings.md) at the stop, as only Explorer draws a bus's route.

## Layers

Choose what Explorer shows with **Layers**, the stacked-sheets button with
Explorer's other buttons at the bottom right. Tap a layer to turn it off or back
on:

- **Bus stops**
- **MRT and LRT stations**
- **MRT and LRT lines**
- **Shuttle bus routes**, the [shuttle buses](#shuttle-buses)' routes
- **Shuttle bus stops**, the shuttles' stops that aren't LTA bus stops
- **Discontinued shuttles**, the routes and stops of shuttles that have ended,
  with the routes drawn dashed. It only shows here once a shuttle has ended,
  and it's off until you turn it on.

The map changes as you tap. Your choice is kept on this device for next time.

## Save the map for offline

<figure>
<img src="/screenshots/web/explorer-save-map.png" alt="Explorer over Orchard with The map, offline open at the bottom. Just Singapore: keep Singapore’s map on this phone, so the live map shows the streets with no connection, on a trip or a walk; 616 tiles from OpenFreeMap, about 24 MB, best on Wi-Fi, and Download the Singapore map. Then Malaysia, Singapore and Brunei: the whole of Malaysia, Singapore and Brunei in one file, from uwuMaps’ map, rebuilt each month, about 230 MB, and Download Malaysia, Singapore and Brunei." width="390" height="844" loading="lazy">
<figcaption>Save the map: the download button, and how big it is.</figcaption>
</figure>

Tap the download button at the bottom right of Explorer for **The map,
offline**. It offers two maps, so pick one:

- **Just Singapore**: OpenFreeMap's map of Singapore. It says how many map tiles
  that is and roughly how big; tap **Download the Singapore map**, best on
  Wi-Fi.
- **Malaysia, Singapore and Brunei**: the whole of all three, from
  [uwuMaps](https://github.com/augy-studios/uwuMaps), rebuilt each month. It's
  much bigger (about 540 MB), so download it on Wi-Fi with **Download Malaysia,
  Singapore and Brunei**. It comes in pieces: tap **Stop** and what came is
  kept, and downloading again carries on from there. Once it's saved, Explorer and
the [live map](live-map.md) show Singapore's streets with no connection, on a
trip or a walk, and Explorer stays in the Edge Tray offline.

<figure>
<img src="/screenshots/web/explorer-offline-3d.png" alt="Explorer offline over Orchard Road, tilted: the streets, the station's dot and the stops, labels such as Orchard Road Post Office, Opposite Orchard Station ION, Shaw House and Boulevard, and the buildings standing up in 3D, all from the saved map." width="400" height="820" loading="lazy">
<figcaption>Offline, from the saved map: right down to street level, with the buildings in 3D.</figcaption>
</figure>

The saved map goes right down to street level. Tilt it with two fingers and the
buildings stand up in 3D, with every label, just as they do online.

The same sheet then says when each was saved and how big it is, with **Remove**
to delete it. When OpenFreeMap has a newer map out, or uwuMaps has rebuilt
theirs, **Update map** fetches it, and the one saved keeps working offline
meanwhile.

Online, the map is OpenFreeMap's weekly one either way. The bigger map is only
used with no connection, wherever the usual map can't load. While it's saved, the
map goes further too: scroll and zoom out over all of Malaysia and Brunei, not
just Singapore and Johor Bahru.

## Turn it off

Don't use Explorer? Turn it off in Settings, under **Edge Tray buttons**, and
its button leaves the Edge Tray. Tap it again there to bring it back.

<figure>
<img src="/screenshots/web/explorer-settings.png" alt="Settings' Edge Tray buttons: Explorer, SimplyGo, Telegram bot, Buy Augy a Coffee and Guide, each on." width="358" height="120" loading="lazy">
<figcaption>Explorer among Settings' Edge Tray buttons.</figcaption>
</figure>
