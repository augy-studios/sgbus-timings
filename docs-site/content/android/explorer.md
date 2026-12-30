---
title: Explorer
description: Every bus stop and MRT and LRT station on the Android app's map, with a stop's buses or a station's doors a tap away, and any bus's whole route.
---

**Explorer** is the [live map](live-map.md) with nothing to follow: every bus stop and every MRT and LRT
station round you, each a dot you can tap. Open it with the compass button in the
[Edge Tray](main-screen.md#the-edge-tray). On approximate location, a note at the foot says
where you are may be a few km off, with **Use precise location**: see
[Approximate location](search.md#approximate-location).

<figure>
<img src="/screenshots/android/explorer.png" alt="Explorer round Bedok: the button with four arrows beside the side buttons, stops as white dots ringed in green, and Bedok station's card open, towards Pasir Ris, with doors 7 and 18 for the escalator to the exit, door 12 for the lift, and where the door number is on the platform door." width="412" height="892" loading="lazy">
<figcaption>Bedok station's card: which doors are nearest the way out.</figcaption>
</figure>

Stops are white dots ringed in green. Stations are dots in their line's colour; an interchange is in one
line's colour, edged in another's. The stations show from further out, the stops once you're close in.
A ring round a station says how crowded its busiest line is now: green for low, amber for moderate, red for
high. A small dark badge at its top right says a lift there is out of service.

It opens on you and follows you as you move. [Move, tilt and turn it](live-map.md#move-the-map) as on the
live map. The first time it opens, a short tour shows you round.

## A bus stop

<figure>
<img src="/screenshots/android/explorer-stop.png" alt="Explorer with a stop's card open on its dot: its code, name and road, a pill for every bus there, most green and some grey, a key saying Running, Last 3 buses and Not running now, then Show bus timings and Directions buttons." width="412" height="892" loading="lazy">
<figcaption>Every bus that stops here, by whether it's running now.</figcaption>
</figure>

Tap a stop, or within a finger's width of it, and its card opens from the dot: its number, its name and road,
and a pill for every bus that stops there:

| Pill | Means |
|---|---|
| Green | Running now. |
| Red | Running, but down to its last three buses of the day here. |
| Grey | Not running now: before its first bus or after its last today, or not on today at all. |

Tap a bus's pill to draw [its route](#a-buss-route) on the map, the way it goes from this stop. The card folds
down so you can see the route: it keeps the stop's name and where the bus is going. **Bus 14 timings here** (with
your bus) opens the bus's [timings](timings.md) at the stop. **All buses** opens the card out again, with the pill
picked. Tap the pill again to put the route away.

<figure>
<img src="/screenshots/android/explorer-route-card.png" alt="The card of the stop at Blk 254, Simei, folded down over the map: its number, name and road, To Bedok Int, All buses and Bus 38 timings here, with the bus's route round it and the bar at the bottom." width="412" height="892" loading="lazy">
<figcaption>Bus 38 picked on a stop's card.</figcaption>
</figure>

**Show bus timings** closes the map and opens the
stop's timings; offline it isn't there, as timings need a connection.

The cross closes the card, and so does tapping the map elsewhere.

### A stop being skipped

When LTA says diverted buses are skipping a stop, the map has a red no-entry sign on it, seen from further out
than the stops are. Its card says which buses, such as **Now: 98, 187 skip this stop**, and strikes their pills
through. Board at another stop: the ones without a sign are being served.

<figure>
<img src="/screenshots/android/explorer-skipped-card.png" alt="Opp Blk 515's card in Explorer, stop 28389: Now: 98, 187 skip this stop. Diverted, says LTA. Board at another stop. Then its buses, 49, 98, 98B, 98M, 187 and 335, with 98 and 187 greyed and struck through, and Show bus timings and Directions. Two more stops up the road have a red no-entry sign." width="412" height="892" loading="lazy">
<figcaption>A skipped stop's card says which buses won't call there.</figcaption>
</figure>

[Service alerts](service-alerts.md) opens the map on every stop a message names, and a stop's
[timings](timings.md) carry the same note. It needs a connection.

<figure>
<img src="/screenshots/android/explorer-skipped.png" alt="Explorer around Jurong West: six bus stops along Jurong West Avenue 1 and Jurong West Street 51 have a red no-entry sign, among the other stops' small green rings, with Lakeside station on the East-West Line below them." width="412" height="892" loading="lazy">
<figcaption>Every stop a message says is being skipped, from Service alerts.</figcaption>
</figure>

## A bus's route

<figure>
<img src="/screenshots/android/explorer-route.png" alt="Explorer with bus 14's whole route drawn from Bedok to Clementi, its buses along it as round markers edged in green, amber or grey, and a bar at the bottom with a button for each way and 14 buses on the way, as of 08:30." width="412" height="892" loading="lazy">
<figcaption>Bus 14 from end to end, with its buses where they are now.</figcaption>
</figure>

Pick a bus and Explorer draws its whole route: the road it takes, its stops, and its buses where they are now.
There are four ways to pick one:

- **Bus route**, the bus button beside **Layers**. Type a bus number and tap the bus in the list.
- A bus's pill on [a stop's card](#a-bus-stop).
- **Show on map**, on the bus's [route](bus-routes.md#show-it-on-the-map).
- A [link](../web/links.md), such as `sgbus.uwuapps.org/#busmap/14`.

The map moves to fit the whole route and stops following you. The route's stops are larger dots on its line, and a
tap opens a stop's card, folded down: **All buses** opens it out. A station's card folds down too, with **Details**. The other bus stops are put away meanwhile; the stations stay. With no connection,
or where no road is found, the line runs straight from stop to stop.

A bar at the bottom has the bus's number and where it runs. A bus that runs both ways has a button for each way,
and a loop that runs both ways round, such as 358, names each by its first stop. The cross puts the route away, and
Explorer is as it was. The back button or gesture closes Explorer, as before.

### Its buses now

Each bus on the way is a round marker, edged by how full it is, in the same colours as the
[timings](timings.md). Tap one for its next stop, about how many minutes to it, and how full it is.

The bar says how many there are and when that was, such as "8 buses on the way, as of 08:26". It's looked up again
every 30 seconds while the map is on your screen. On a long, busy route, or when LTA doesn't answer, it may not get
all the way back to the start: then it says "At least" that many.

Only buses LTA is tracking are drawn, so one that hasn't left yet, or isn't sending its position, isn't there. Live
buses need a connection.

## A station

Tap a station for its card: its name and its codes, each in its line's colour, then one platform at a time.
Each says which way its trains go and the next stop, then its next trains by LTA's timetable, green, or red once
only the day's last three are left, and when its last train leaves today, as on
[the web app](../web/explorer.md#a-station). Then the doors to stand at for the escalators, lifts and
stairs, and where each leads: the exit, another line, or a mall or terminal. The door number is the one on the
platform door, and the card shows where on the door to find it.

Tap the arrows at the sides, or swipe across, for the station's other platforms.

Above the platforms, **How crowded** says how busy each line is now, **Low**, **Moderate** or **High**,
from LTA's crowd levels, read every 10 minutes, and today's forecast as a bar for each half hour, as on
[the web app](../web/explorer.md#how-crowded). Every MRT and LRT line has them. Under that, any of its lifts
out of service, each by the part it serves, as on [the web app](../web/explorer.md#lifts-out-of-service).

A station with no door details yet says so, under each platform's trains. Its name, codes and **Directions**
are still there. If stops and
stations are close together, a tap goes to the station first.

<figure>
<img src="/screenshots/android/explorer-sungei-bedok.png" alt="Explorer with Sungei Bedok's card open: its codes DT37 in blue and TE31 in brown, How crowded, Low, with today's forecast as a strip of bars, then the Downtown Line towards Bukit Panjang from platform A and the Thomson-East Coast Line from platform D, each with its next three trains and when its last leaves, and arrows to the next station on each line." width="412" height="892" loading="lazy">
<figcaption>Sungei Bedok, where the Downtown and Thomson-East Coast lines meet. A new station has its trains and crowds, but no door details yet.</figcaption>
</figure>

## Shuttle buses

Shuttle buses are on Explorer too, NUS's and NTU's and the island's others
([the list](timings.md#shuttle-buses)): each route a thin line in its colour, along its roads, and each stop of
their own a white dot edged in the operator's colour. Tap one for its card: every shuttle route there, with what
its timetable says now, and the next bus live where the operator shows it. Paid ones show with **Shuttle buses**
on **Free and paid** in [Settings](settings.md#navigate). The operators' credits show for a few seconds once their
routes come into view, beside the map's own **i** in the bottom left corner, then fade away.

A shuttle can end. IKEA's shuttles stop running after 31 Dec 2026. Once a shuttle has ended, its card still lists
it but says **Discontinued** in place of its times, with no live times, and its routes and own stops move to
**Discontinued shuttles** in [Layers](#layers). A bus stop that public buses use stays a normal bus stop.

## Next door

Round a stop's or station's card, an arrow for each stop or station next to it, pointing the way it lies
on the map, in its line's or bus's colour. Tap one to hop there; press and hold it to see where it goes.
A station has one for every line's both ways, a bus stop one for each stop a bus goes to next or came
from, and **Arrows follow** narrows those to one bus, as on [the web app](../web/explorer.md#next-door).
On the desktop app, the arrow keys hop too.

<figure>
<img src="/screenshots/android/explorer-outram.png" alt="Explorer at Outram Park, its card open: EW16, NE3 and TE17, How crowded, Moderate, with today's forecast, 1 lift out of service, Exit H street level – concourse (lift H1L02), and its next trains, with six arrows round the card in its lines' colours." width="412" height="892" loading="lazy">
<figcaption>Outram Park's card: how crowded, a lift out, and an arrow to each station next door.</figcaption>
</figure>

## Directions

Every card ends with **Directions**. It closes the map and opens [Navigate](nav.md) on **Bus and train**, from
where you are to that stop or station.

## Back where you left it

Leave Explorer by a card's **Show bus timings** or **Directions**, and the next time you open it, it's back on
that stop or station with its card open, so you can carry on where you were. Close Explorer yourself, with its
back arrow, and it forgets: next time it opens on you.

## On a trip or a walk

The stops and stations drawn on [your trip](live-map.md#your-trip-on-a-map), and the stop a walk goes to, open the
same cards when you tap them. There, a bus's pill opens its [timings](timings.md) at the stop, as only Explorer
draws a bus's route.

## Layers

<figure>
<img src="/screenshots/android/map-layers.png" alt="Explorer with the Layers sheet slid up: a switch each for Bus stops, MRT and LRT stations, MRT and LRT lines, Shuttle bus routes and Shuttle bus stops." width="412" height="892" loading="lazy">
<figcaption>Layers: a switch for each.</figcaption>
</figure>

**Layers**, the stacked-sheets button, picks what Explorer shows. The map changes as you tap, and your choice is
kept for next time.

**Discontinued shuttles** holds the routes and stops of shuttles that have ended, with the routes drawn dashed. Its
switch only shows once a shuttle has ended, and it's off until you turn it on.

## Save the map for offline

<figure>
<img src="/screenshots/android/map-save.png" alt="Explorer with a sheet slid up: The map, offline. Just Singapore: keep Singapore's map on this phone, so the live map shows the streets with no connection, on a trip or a walk; 616 tiles from OpenFreeMap, about 15 MB, best on Wi-Fi, and Download the Singapore map. Then Malaysia, Singapore and Brunei: the whole of the three in one file, from uwuMaps' map, rebuilt each month, about 230 MB, and Download Malaysia, Singapore and Brunei." width="412" height="892" loading="lazy">
<figcaption>Save the map: how big it is, and the download button.</figcaption>
</figure>

Tap the download button under **Layers** for **The map, offline**. It offers two maps, so pick one:

- **Just Singapore**: OpenFreeMap's map of Singapore. It says how many map tiles that is and roughly how big; tap
  **Download the Singapore map**, best on Wi-Fi.
- **Malaysia, Singapore and Brunei**: the whole of all three, from
  [uwuMaps](https://github.com/augy-studios/uwuMaps), rebuilt each month. It's much bigger (about 540 MB), so
  download it on Wi-Fi with **Download Malaysia, Singapore and Brunei**. Tap **Stop** and what came is kept:
  downloading again carries on from there. It keeps going with the sheet shut.

Once one is saved, Explorer and the
[live map](live-map.md) show Singapore's streets with no connection, on a trip or a walk, right down to street
level with the buildings in 3D, and Explorer stays in the Edge Tray offline.

The same sheet then says it's saved, with **Remove** to delete it. When OpenFreeMap has a newer map out, or uwuMaps
has rebuilt theirs, **Update map** fetches it, and the one saved keeps working offline meanwhile.

Online, the map is OpenFreeMap's weekly one either way. The bigger map is only used with no connection. While it's
saved, the map goes further too: scroll and zoom out over all of Malaysia and Brunei, not just Singapore and Johor
Bahru. The desktop app has the same sheet, and keeps the maps on the computer.

## Turn it off

Don't use Explorer? Turn it off in [Settings](settings.md#pages-and-edge-tray), under **Edge Tray buttons**, and its
button leaves the Edge Tray.
