---
title: Live map
description: Walking directions to a stop or place on a live map that follows you, your trip on a map, and following a trip someone shared with you.
---

The live map shows where you are, with the buildings in 3D, and follows you as
you go. It opens three ways, and as [Explorer](explorer.md), with every stop and
station to tap, from its own button in the Edge Tray.

## Walk to a stop or place

<figure>
<img src="/screenshots/web/live-map-walk.png" alt="The live map close in on Bedok North Street 1, drawn by OpenFreeMap with its shops and bus stops: a blue dot where you are, the walk ahead in blue, Walk to Bedok Int with 480 m, 6 min and the arrival time at the top, the next turn along the bottom, and the compass and overview buttons on the right." width="400" height="820" loading="lazy">
<figcaption>The map opens close in on you, with the next turn along the bottom.</figcaption>
</figure>

- On a stop's timings, tap **Directions**, then **Live map**.
- In [Navigate](nav.md), on a walk in the way you've opened, tap **Directions**,
  then **Live map**.
- From the [Telegram bot](../bot/more-from-a-stop.md#directions-to-the-stop): a
  stop's **Directions** > **Live map** opens it here.
- In [Navigate](nav.md#traffic-walking-and-cycling), **Walk it** under the ways,
  or **Cycle it** or **Drive it**, which show the way by bike or by car.

The map draws the walk there from where you are, along the streets, and the bar
along the bottom says the next turn ("In 80 m: Turn left onto Bedok North Road").
At the top: how far is left, how long it takes, and when you'll get there. Go
another way and it finds the way from where you are after a few steps. When you
arrive, it says so.

A walk takes footpaths, through estates, void decks and linkways, as well as
pavements. Where they stop short of the place, out on a road with no footpath
such as an industrial road or a lamp post along one, the last stretch goes along
the road, and a note says how much of it: keep to the side and watch for traffic.
Never along an expressway, where no one may walk: the walk then stops at the
nearest footpath, and says so.

The first time, the browser asks for your location: allow it. Without it, the map
still shows the stop, but can't follow you.

**Citymapper** and **Google Maps**, beside **Live map**, open the same walk in
Citymapper or Google Maps instead.

## See the whole way

<figure>
<img src="/screenshots/web/live-map-overview.png" alt="The overview of the walk: the whole route in blue from Bedok North Street 1 down Bedok North Drive to Bedok Int, ending at a pink pin by Bedok Mall, with the compass, overview and follow-me buttons on the right." width="400" height="820" loading="lazy">
<figcaption>Overview fits the whole walk on the screen.</figcaption>
</figure>

The map opens as close in as it goes, on you, and follows you as you walk. To
see the whole way at once, tap the overview button (the route, on the right). The
target button under it brings the map back in close, following you.

## Turn the map with you

The compass button, above the overview button, turns the map so the way your
phone points is up, the way a map app's compass mode does. The map stays on
you, and its needle keeps pointing north. Tap it again to put north back at the
top; the overview button does too.

- It uses the phone's compass. On an iPhone, the first tap asks to use motion
  and orientation; allow it.
- Without a compass, such as on a computer, it turns the way you're moving
  once you start walking.
- While it's on, the map can't be dragged, as it's kept on you. Pinch or
  double-tap to zoom.

It's there on your own walk or trip, not on someone else's shared trip.

## Buildings in 3D

<figure>
<img src="/screenshots/web/live-map-3d.png" alt="The live map tilted on Bedok North Street 1: the blocks along the street standing up in grey 3D, the walk ahead in blue along the road, and Walk to Bedok Int, 480 m at the top." width="400" height="820" loading="lazy">
<figcaption>Two fingers dragged up the screen tilt the map, and the buildings stand up.</figcaption>
</figure>

Drag two fingers up the screen to tilt the map, and down again to flatten it.
Close in, the buildings stand up in 3D, which helps tell which block is which.
Twist two fingers to turn the map yourself; the compass button's needle follows
north. The overview button puts it flat and north up again.

### The map itself

The map is [OpenFreeMap](https://openfreemap.org)'s, made from OpenStreetMap,
drawn on the phone. If OpenFreeMap can't be reached, the map changes to
OpenStreetMap's own tiles, flat, for the rest of that visit. On a phone or
browser that can't draw it (no WebGL), it's OpenStreetMap's flat map, without
3D or the compass button.

Everything the map loads is kept on the phone: the map itself, and every part
of Singapore you've looked at. A place you've seen before comes up at once,
even with no signal underground.

## Your trip on a map

<figure>
<img src="/screenshots/web/live-map-trip.png" alt="The live map on a trip, close in at Bedok Interchange: the walk to the bus stop in green, and a green speech bubble, Board 228, over the stop, its point on it. To Home, 10 min left at the top, and Bus 228 is 1 min away from Bedok Int, get ready to board, at the bottom." width="400" height="820" loading="lazy">
<figcaption>Close in: Board 228, over the stop to get on at.</figcaption>
</figure>

<figure>
<img src="/screenshots/web/live-map-trip-whole.png" alt="The whole of a trip home: bus 228 in green from Bedok Interchange, with a Board 228 bubble there, up Bedok North Avenue 3 to Aft Waterfront Waves, with a navy Get off bubble over the stop and the red pin of the end just beyond it." width="400" height="820" loading="lazy">
<figcaption>The whole way: Board 228 where it starts, Get off where you walk home.</figcaption>
</figure>

While a trip runs, tap the map button on the trip bar. The map shows the whole
trip: each ride in its own colour with its stops, each walk as a dotted line
along the streets to take, where you change, and where it ends, with you on it.
A bus ride follows the roads the bus takes from stop to stop, and your dot
moves along them; where those can't be found, it's a straight line from stop
to stop. A train ride follows its line's track, the way
[sgraildata](https://github.com/cheeaun/sgraildata) maps it, from the station
you board at to the one you get off at, and underground, where there's no GPS,
your dot moves along the track too.

A pin marks where the trip starts, in navy, and another where it ends, in red.
Over each stop still ahead where you get on or off, a speech bubble says what to
do there, its point on the stop: **Board 228** in the ride's colour where you
get on, **Get off** in navy where you get off to walk, and **Change to 960**
where one ride ends where the next begins.

Once you're on a bus or a train, you're shown as one: a round badge with a bus
or a train in the ride's colour, in place of your dot. On a part you drive or
cycle, it's a car or a bike. On foot you're the dot as usual.

Tap a stop or station on the trip for its card: a stop's buses, or a station's
doors for each platform, as in [Explorer](explorer.md).

## Traffic on a bus's way

<figure>
<img src="/screenshots/web/live-map-traffic.png" alt="The live map titled Traffic: Bus 38 to Tampines Int, LTA's live traffic, 2 min ago. The bus's road from Bedok to Tampines is green where it's clear, orange where it's slow and red where it's jammed, with its stops as dots and a red dot for a breakdown. Along the bottom: Jammed in places on Tampines Avenue 7 and Bedok North Road. Red is jammed, orange slow, green clear, and the breakdown in words." width="390" height="844" loading="lazy">
<figcaption>A bus's road by its traffic: green clear, orange slow, red jammed.</figcaption>
</figure>

Tap **Route on the map** on any bus in [Navigate](nav.md) for the part of its
way you ride. Wherever the site says a bus is slowed by traffic, in Navigate or
on the [trip bar](get-off-alert.md#traffic-on-the-way), tap it to see why.
Either way you get the bus's stops and road on the map, along the roads it
takes, coloured by LTA's live speeds.
Once the speeds are in, the map closes in on the slow and jammed stretches and
any accidents or breakdowns.

- **Green**: moving freely.
- **Orange**: slow.
- **Red**: jammed.

Accidents, breakdowns and roadworks on its way are red dots: tap one for what
LTA says about it. Along the bottom, the map says which roads are slowest, and
how long ago LTA's traffic was updated. The [Telegram bot](../bot/nav.md#open-a-way)'s
traffic button opens the same map.

## Follow someone's trip

<figure>
<img src="/screenshots/web/live-map-shared.png" alt="Sam's trip, as a friend sees it: an orange dot on Bedok North Street 1 with Sam's route in orange, Arriving in 31 min at the top, and Bus 69: 1 stop to Bedok Interchange at the bottom." width="400" height="820" loading="lazy">
<figcaption>A shared trip, with your friend's dot moving along it.</figcaption>
</figure>

When someone shares their ETA with you, their link opens **Live progress**. Tap
**Follow on the map** to see their dot move along their trip, or read the
timeline under the arrival time: their stops ahead, with **Here** where they
are. Both update every 10 seconds. Their train rides follow the track too, and
underground their dot moves along it.

## Moving around the map

Drag or pinch to look around. The map stops following you while you do; the
target button brings it back in close, on you. The back arrow, or your phone's Back
button, closes the map.

## Offline and data

Every bit of map you've seen is kept on your device, so a place looked at before
opens at once, even offline. Map tiles are small, but the first look at a new
area uses some data.

Somewhere with a weak signal, like underground, parts of the map that didn't load
are fetched again once the signal's back.

To have all of Singapore offline, not only what you've seen, save the map from
[Explorer](explorer.md#save-the-map-for-offline): it goes right down to street
level, buildings in 3D and all. Or save Malaysia, Singapore and Brunei together,
in one bigger download.
