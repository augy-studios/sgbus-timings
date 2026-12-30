---
title: Get Off Alert
description: The site follows you on a trip and buzzes two stops before you get off or change.
---

Dozing on the bus, or deep in your phone on the train? Start a trip and the site
follows your live location along it, from the walk to your first stop to the walk
at the end, then alerts you **two stops before** each change and your stop.

The Get Off Alert is on by default. Every trip you take with it is kept in
[Your trips](trips.md), with your stats.

## Start a trip

<figure>
<img src="/screenshots/web/get-off-alert-timeline.png" alt="The trip bar opened into its timeline: bus 60's stops in a column with a blue line filled up to a blue dot between the second and third stops, Alert marked two stops before the end, and Get off at the last stop." width="720" height="373" loading="lazy">
<figcaption>Tap the trip bar to see the stops ahead, with a blue dot where you are.</figcaption>
</figure>

Any of these starts one:

- **Navigate**: open a way, then tap **Start trip**. See
  [Navigate by bus and train](nav.md).
- **Navigate by bus only**: open a journey, then tap **Start trip**. See
  [Navigate by bus only](route-planner.md#open-a-journey).
- **A bus's route**: open the route, tap **Get Off Alert**, then tap the stop
  you're getting off at. See [Bus routes](bus-routes.md).

One trip runs at a time. With a trip still going, **Start trip** asks first:
starting the new one ends the old one, as **End trip** would, so it earns
[uwuCoins](uwucoins.md) for the rides so far. Tap **Cancel** to carry on with
the trip you're on.

<figure>
<img src="/screenshots/web/trip-strip.png" alt="The trip bar, To Home: Bus 228 is 1 min away from Bedok Int. Get ready to board, about 11 min left, with the map, share, Back, Next and End trip buttons. Under them, 7 stops, 10 min, 2.2 km, and an icon for each part of the trip, a train, a walk, the bus picked out, and a walk. Then a line with a dot for each stop from Bedok Int to a dark dot at Aft Waterfront Waves (84639), a ring at the start." width="404" height="194" loading="lazy">
<figcaption>The trip bar's strip: the part you're on, stop by stop.</figcaption>
</figure>

A bar along the bottom of the screen shows where you are: the bus or line, how
many stops are left, and which part of the journey you're on (each ride and
each walk is a part). The first time, the
browser asks for your location and for notifications; allow both.

Tap the bar to open the timeline: every stop still ahead, with a blue dot where
you are that glides along between stops as you go, the stop the alert goes off at,
and where to get off or change. Tap it again to close it. The map button on the
bar shows the trip on the [live map](live-map.md).

On a phone, a trip to Tuas or Woodlands Checkpoint, or across the Causeway, has
a **MyICA** button on the bar, for ICA's MyICA Mobile app and its immigration QR
code. It opens the app's Play Store or App Store page, which says **Open** once
it's installed; in the [Android app](../android/widgets-and-shortcuts.md#simplygo-and-myica)
it opens MyICA itself.

A ride across the Causeway is followed in three parts: to Woodlands Checkpoint,
across to the Johor Bahru checkpoint, and on (or the other way round), so the alert
tells you to get off at each checkpoint for immigration, as everyone does. The time
to clear counts as the wait before you get on again: see
[Immigration time](settings.md).

Tap a bus stop on the timeline to see that stop's timings for your bus and the
other buses that go straight from there to where you get off: the timeline
closes and the page scrolls down to them, with the trip still running.

Tap a station on a train ride, passed or still ahead, the first and last too, and
its card opens as a sheet over the trip: the station's name and its lines' codes,
how crowded each line's platforms are now with today's forecast, the next trains
for each platform, the doors nearest the escalators, lifts and stairs, and any
lifts out of service. It's the card [Explorer](explorer.md) shows for a station.
A station with more than one platform on your line opens on the one going your
way.
The trip carries on underneath; close the sheet to go back to the timeline.
**Show on the map**, at its foot, closes the sheet and opens Explorer on that
station with its card open.

<figure>
<img src="/screenshots/web/trip-station-sheet.png" alt="A sheet over the trip, for MacPherson station: its codes CC10 and DT26, How crowded with a Moderate pill for CC10 and a Low one for DT26 over a strip of today's forecast, 1 lift out of service, the next Circle Line trains towards Serangoon in 2, 7 and 12 min, the doors for each way to the exit and the Downtown Line, the Downtown Line's trains towards Tampines, and a Show on the map button at the foot." width="420" height="1400" loading="lazy">
<figcaption>A station on the timeline: its trains, crowds, doors and lifts, and Show on the map.</figcaption>
</figure>

### Your bus's timings

While you wait at the stop, a line over the bar says your bus's next three
times there, checked every 30 seconds: **255 at Sing Huat Hardware: 1 min,
13 min, 20 min**. Tap it for that stop's timings. If the stop can't be asked for
a minute, the line goes rather than show old times.

<figure>
<img src="/screenshots/web/trip-waiting.png" alt="The trip bar at Bedok Int, waiting for the bus: a line over it says Bus 38 at Bedok Int: 4 min, 15 min, and Timings. Under it, To Our Tampines Hub, Bus 38: 28 stops to Tampines Int, part 2 of 3, about 43 min left, with the map, share, Back, Next and End trip buttons, and the strip of stops." width="366" height="236" loading="lazy">
<figcaption>Waiting at the stop: your bus's next times, and Timings.</figcaption>
</figure>

Each bus ride on the timeline has a **Timings** button beside it, for its bus at
the stop you get on at. It's there for a bus after a change too, so you can see
when it's coming before you get there.

<figure>
<img src="/screenshots/web/trip-timeline-timings.png" alt="The trip bar opened into its timeline: Change my way, then Bus 38 to Tampines Int with a Timings button beside it, and its stops from Bedok Int, where a blue dot is, through Panasonic, Fujitec S'pore Ltd and on to Bef Simei Ave. Under them, the line with the bus's next times and the bar." width="366" height="656" loading="lazy">
<figcaption>A bus ride's own Timings button, on the timeline.</figcaption>
</figure>

While you wait at the stop for a bus, the bar also lists the other buses that go
straight to the same stop, with how long each is: **Also direct: 51 in 3 min**.
Any of them gets you there without a change. The timeline lists them under each
bus ride too, and a stop tapped on it shows their timings there with your bus's,
for those that call at it. The trip still shows the stops of the bus you planned.

### Trains

Underground, where there's no location, a train ride goes by how long it should
take, and so does a change from one line to another at an interchange. Above
ground, your location keeps it in step: the trip only takes you off a train near
the next bus's stop once the train has stopped, and only counts the bus as
boarded once you're going its way, so a train running beside the bus's road, or
coming into the station the other way, never ends the train early. If the trip
thinks you've boarded but sees you standing at the stop, it goes back to waiting
for the bus.

With your location on, the trip goes by it: the clock can't take you past where
your location shows you, and no ride moves you further than a bus or train could
have gone since. The server that sends the alert while the app's in the
background leaves the trip to the app while the app has your location, so it
doesn't move you on by its own clock either. Its notifications are in the app's
language.

#### Which way round on the Circle Line

<figure>
<img src="/screenshots/web/trip-ccl.png" alt="The trip's timeline on the CC Line from Dhoby Ghaut to Paya Lebar: CC Line, an ACW chip, to Paya Lebar, the stations from Dhoby Ghaut to Paya Lebar, and the bar: CC Line (anticlockwise): 8 stops to Paya Lebar." width="396" height="497" loading="lazy">
<figcaption>Dhoby Ghaut to Paya Lebar goes anticlockwise.</figcaption>
</figure>

A ride on the Circle Line says which way round the loop it goes, as the map
shows it with north at the top: **CW** for clockwise or **ACW** for
anticlockwise on the timeline, and **(clockwise)** or **(anticlockwise)** on the
bar. Platforms are signed by where the trains go, so it's a quick check you're
on the right one.

### The strip

Under the bar's words, a strip shows the part you're on from where it starts to
where you get off: a dot for each stop or station, filled in as you pass it, a
ring where you are, and a dark dot where you get off. Over it, the stops left,
the minutes and the distance to there, and an icon for each part of the trip,
the one you're on picked out. You can see where you are at a glance, without
opening the timeline.

## Walks

A trip from [Navigate](nav.md) starts with the walk to your first stop, has the
walks between rides, and ends with the walk to where you're going. Each shows on
the timeline as **Walk to** where it ends, with about how long is left. The trip
moves on to the ride when you reach its stop, and on to the next walk when you
get off. Without your location, it goes by how long each walk should take.

### Walking or riding

The trip also uses your phone's motion sensor (its accelerometer) to
tell walking from riding, by the rhythm of your steps. It knows you're walking
within a few steps, so:

- Walking along a bus's route to your stop, past another stop on it, never counts
  as being on the bus.
- Once you've stopped walking, being 100 m down the next bus's route after a walk
  is enough to put you on that bus, even if the trip never saw you reach the stop.
- Getting off a bus near your stop, your first few steps end the ride and start
  the walk.
- On a walk with no GPS, it goes by the steps you take, not the clock, so waiting
  at a crossing doesn't walk you on.

On an iPhone, the site asks to use motion and orientation when you start a trip.
Without the sensor, or if you say no, the trip works as it did before.

### Cycling or driving instead

If a walk on your trip goes faster than anyone walks, about 8 km/h or more for
a minute, and the motion sensor feels no steps, the site asks **Are you
walking?** It doesn't ask while you're running for a bus (your steps give that
away), or once you're on the next bus or train.

- **I'm cycling** or **I'm driving**: the button that fits your speed is
  highlighted. From about 25 km/h, the cycling speed limit on park connectors,
  that's driving.
- Close it to keep walking. It asks once a trip.

Pick one and it reminds you to **cycle safely** or **drive safely**. Cycling,
keep to 10 km/h on footpaths and 25 km/h on park connectors and shared paths,
and give way to people walking. Driving, keep your eyes on the road and your
phone down. Pull over first, or have a passenger check the trip.

Then it asks whether to change where you're going next, to get on a bus or
train on your way. It lists each bus or train still ahead on your trip, such as
**Cycle to Blk 1, then Bus 99**:

- Pick one, and the trip becomes cycling or driving to that ride's stop or
  station, then the trip as it was from that ride on, alerts and all.
- **Cycle all the way there** or **Drive all the way there** switches the rest
  of the trip to cycling or driving directions to where you're going.

Driving first asks **Drive with Waze?**. **Open Waze** opens Waze's directions to
where you're driving, and the trip still switches to driving, so the ride after
and its alerts carry on; **Stay here** just switches it.

Either way, the live map opens on the way there, and the bar says what changed,
with **Undo**. Closing it instead leaves the trip as it was.

The site has to be open on screen to ask. In the [Android app](../android/overview.md)
with the screen off, it asks when you next open the app.

There's no alert on a walk. The trip ends when you reach where you're going.

## The alert

<figure>
<img src="/screenshots/web/get-off-alert-timeline-alert.png" alt="The trip bar lit up green, its timeline showing the blue dot at the stop marked Alert, and the status Get off in 2 stops, at Christ Ch." width="720" height="373" loading="lazy">
<figcaption>Two stops before you get off, the bar lights up and says so.</figcaption>
</figure>

Two stops before you get off, the phone:

- **buzzes "OFF" in Morse code** (– – –  · · – ·  · · – ·), rather than one long
  vibration;
- **beeps** three times;
- shows a **notification**, "Get off in 2 stops, at Bedok Int";
- and the trip bar lights up with the same.

<figure>
<img src="/screenshots/web/trip-last-call.png" alt="The trip bar to Our Tampines Hub saying Ring the bell NOW. Next stop: Tampines Int (75009), about 8 min left, with 1 stop to go on bus 38 from Bedok Int." width="366" height="190" loading="lazy">
<figcaption>The last call, a stop before you get off a bus.</figcaption>
</figure>

A stop before you get off, the **last call**: the phone buzzes **"NOW" in Morse
code** (– ·  – – –  · – –), and the notification and the bar say **Ring the bell
NOW** on a bus, with the stop it's for, or **Get off at the next station** on a
train. It comes only once the trip is sure you've left the stop before yours,
never as you come up to it or wait there. On a bus, that's your location showing
you well past it, so without location there's no last call. On a train
underground, it's the timetable, a third of the way on from the station before
yours. It takes the Get Off Alert's place, so a ride of a stop or two buzzes
once, not twice. With the site in the background, a bus's last call comes once
the bus LTA shows you on is past that stop. When you arrive at the end of the trip, the phone buzzes **"END"
in Morse code** (·  – ·  – · ·) and says **Trip ended**. Under where you arrived,
it sums the trip up: about what its rides cost by card, as
[Navigate](nav.md#live-buses-and-the-fare) works out fares, how far you went, and
the [uwuCoins](uwucoins.md) it earned. There's no fare for a trip across the
Causeway, and no coins while they're hidden. Both come with the site in the
background too, as the Get Off Alert does, though the trip's end from there has
no coins: they're kept in your browser.

At a change, the trip moves on to the next part by itself once you're near its
first stop, or once you're on the next bus even if it never saw you reach the
stop. **Next** moves it on by hand, and **Back** takes it back to the part
before: where you'd got to on it, or its start if you'd finished it, with its
alert ready to go off again. Your location then puts you where you really are.
**End trip** stops it. Once your location has seen you get off at the last
stop, ending it counts as arriving: Your trips keeps it as arrived, and it
earns its [uwuCoins](uwucoins.md). Ended sooner, it earns for the rides so far
([A trip ended early](uwucoins.md#a-trip-ended-early)).

### Spoken stops

<figure>
<img src="/screenshots/web/settings-spoken.png" alt="Spoken stops in Settings, On picked: on a trip, each stop is said as it comes, and the Get Off Alert too, in the phone's voice. Put earphones or hearing aids in: the site can't tell where its sound goes." width="358" height="121" loading="lazy">
<figcaption>Spoken stops, in Settings' Trips and alerts.</figcaption>
</figure>

Turn on **Spoken stops** in [Settings](settings.md) and the phone says each stop
as you pass it, such as "Next stop: Orchard Station" (on a train, "Next
station"). The Get Off Alert and the last call are said too, and "You've arrived"
at the end. It uses your phone's own voice, in the language the site is in. With
no voice for Chinese, Malay or Tamil, nothing's said.

Put earphones or hearing aids in first: the site can't tell where its sound
goes, so it may say them out loud. The [Android app](../android/get-off-alert.md#spoken-stops)
only ever says them in earphones.

## Waiting for the bus

You can start a trip while you wait at the stop.

### Get ready to board

While you wait at the stop for a bus on your trip, the site keeps an eye on its
live timing there. When it's **1 minute away**, the phone buzzes twice and shows
a notification, "Bus 174 is 1 min away from Tampines Int. Get ready to board.",
and the trip bar says the same. It comes once for each bus on the trip, and only
while you're still waiting: once your location shows you on the bus, it doesn't.
With the site in the background, the server sends it instead, as it does the
alert.
 On a bus, the trip stays at the
stop you get on at until your location shows you moving along the bus's route,
so waiting, even a long while inside an interchange, never counts as riding.
Only then does it count the stops down.

It follows the road the bus actually takes, not a straight line from stop to
stop, so a long stretch with no stops, like an expressway, still moves the dot
along and counts the stops you pass. You count as on the bus once you're
150 m down its route from your stop and not walking, or once you reach a later
stop on its route.

If the trip ever has you somewhere you aren't, say a few stops ahead while
you're still at the interchange, it notices from your location and moves back
to where you are. An alert that went off too early goes off again at the right
stop.

### Approximate location, or none

With only approximate location (precise location turned off for your browser)
or none, the site can't tell one stop from the next. On a bus, it follows your
bus itself, by where LTA has it, and says **Following your bus by its live
position.** While you wait at the stop, the bus that leaves it next took you;
then it's that bus, wherever it goes. Where LTA isn't tracking the bus, and on a
train, the bar says **Location approximate: going by the clock.** and the trip
goes by how long each ride should take.

When the trip takes you as on a bus without your location to see it, the phone
buzzes and the bar asks **On Bus 228?** Tap **Not this one** if you let that bus
go, and the trip waits for the next. **Yes, I'm on it**, or no answer within
3 minutes, means yes.

### I'm here

With approximate location or none, or after a minute with no good location,
each stop of a bus or train ride on the timeline has **I'm here** beside it. Tap
it by the stop you're at, and the trip puts you there: on the bus or train past
a ride's first stop, or waiting at it. The clock goes on from there, and a good
location later puts it right as ever. It's how to start a trip once you're
already on the bus, too.

### Last bus soon

<figure>
<img src="/screenshots/web/trip-last-bus.png" alt="The trip bar with a red warning across its top: Last bus soon: Bus 38's last from Bedok Int is at 01:48. Under it, To Our Tampines Hub, Bus 38: 28 stops to Tampines Int, part 2 of 3, about 45 min left." width="366" height="182" loading="lazy">
<figcaption>A red warning when a bus on the trip is down to its last few.</figcaption>
</figure>

The trip keeps an eye on the last bus of the day for every bus on it you've
still to get on, at the stop you get on at, by its timetable and its live
timings: late at night, or on a bus that only runs at peak hours. The trip bar
shows a red warning when:

| Warning | When |
|---|---|
| **Last bus soon: Bus 21's last from Bedok Int is at 00:18.** | It's down to its last three buses, as a red pill on [Explorer](explorer.md)'s stop cards. |
| **Bus 59's last bus from Blk 390 is at 23:54, before you'll get there.** | A bus you change to later leaves for the last time before the trip gets you to its stop. |
| **Bus 21's last bus from Bedok Int has gone (00:18).** | Its last bus has passed and none is coming. |

The first warning for each bus also buzzes twice and comes as a notification.
Once you're on that bus, its warning goes.

Trains get the same, for every train on the trip you've still to get on, by
LTA's timetable for the station you get on at:

| Warning | When |
|---|---|
| **Last train soon: only 2 more NS Line trains to Bedok station from Orchard today, the last at 00:12.** | The train you'd catch is one of the last three of the day that reach where you get off. With one left, it says the next one is the last. |
| **The last NS Line train to Bedok station from Orchard is at 00:12, before you'll get there.** | The last one leaves before the trip gets you to the platform. |
| **No more NS Line trains to Bedok station from Orchard today: the last has gone.** | Its last train has gone. |

A last train you'll miss, or have missed, has the trip find another way, as a
last bus does below.

### Another way, found for you

<figure>
<img src="/screenshots/web/trip-switched.png" alt="The trip bar with a green note at the top: Switched to another way. Bus 38's last bus from Bedok Int has gone. Now: walk 4 min to Bedok station, take the EW Line there. EW Line, about 23 min, there by 01:45. Undo and OK buttons under it, and the trip now on the EW Line, 3 stops to Tampines station." width="366" height="265" loading="lazy">
<figcaption>Switched to another way by itself, with why, what to do now, and Undo.</figcaption>
</figure>

When a last bus or train is lost, there's nothing to look up or decide: the trip finds
another way by bus and train to where you're going, leaving out that bus or train, and
switches to it straight away. The phone buzzes twice, a notification says why
and what to do first, and the trip bar says it too:

> Switched to another way. Bus 59's last bus from Blk 390 is at 23:54, before
> you'll get there. Now: after Bus 21 to Blk 390, walk 3 min to Opp Blk 5, take
> Bus 12 there.

It keeps your trip as far as it still works: up to where the ride before the
lost bus ends, planned for when you'll get there. So waiting for bus 21 with bus
59's last bus lost at Blk 390, you still take bus 21, and the way goes on from
Blk 390. With no ride before it, or nothing running from there by then, the way
starts where you are instead.

**OK** puts the note away. **Undo** puts the trip back as it was, and it isn't
switched again for that bus. The red warning stays, with the way it found under
it:

| Button | What it does |
|---|---|
| **Reroute** | Makes it your trip after that point after all, alerts and all. What comes before it stays as it was, and **Undo** is there again. |
| **Navigate from here** | With your location on: [Navigate](nav.md), from where you are to where you're going, with every way to pick from. |
| **See all ways** | With your location off, in its place: Navigate from where the way starts. |

When nothing else is running either, the warning says so, with the same
buttons. It looks again every few minutes while the warning stands, as what's
running thins out.

### Your stop is being skipped

The trip also checks LTA's bus messages, for every bus on it still ahead. When a
diverted bus is skipping a stop you need, a warning and a notification say so:

| It says | What it means |
|---|---|
| **98 is diverted and skipping Blk 501, where you'd get on.** | The bus won't come to your stop. Another way is found from where you are. |
| **98 is diverted and skipping Opp Blk 515, where you'd get off.** | It won't stop where you get off. If you're already on it, the other way starts from the last stop before yours that it still serves. |
| **98 is diverted, skipping 3 stops on your way. It may take longer.** | Your own stops are fine, so no other way is looked for. |

This one doesn't switch by itself, as a diversion can end before you get there.
Tap **Reroute** to take the way it found. It needs a connection.

<figure>
<img src="/screenshots/web/trip-skipped.png" alt="The trip bar with a red warning: Bus 98 is diverted and skipping Opp Blk 515, where you'd get on. Under it, Instead: Take Bus 49 from Opp Blk 515, there by 08:46, with Reroute and Navigate from here, then the 98's next times and the five stops to Opp Blk 364." width="366" height="387" loading="lazy">
<figcaption>The 98 is skipping your stop, and the 49 still goes there.</figcaption>
</figure>

### Change here

<figure>
<img src="/screenshots/web/trip-change-timeline.png" alt="The trip bar opened into its timeline after Change my way: Tap Change here by the stop to get off at, with Cancel, then bus 38 to Tampines Int, Bedok Int with the blue dot, and Panasonic, Fujitec S'pore Ltd, Blk 18 and more stops, each with a Change here button on the right." width="366" height="546" loading="lazy">
<figcaption>After Change my way: Change here by every stop still ahead.</figcaption>
</figure>

<figure>
<img src="/screenshots/web/trip-change-ways.png" alt="The trip bar after Change here at Tanah Merah Stn Exit 2: the EW Line, about 19 min, there by 00:40, walk 2 min to Tanah Merah station, take the EW Line there; then Drive all the way, about 14 min, there by 00:35, drive from Tanah Merah Stn Exit 2; then Cycle all the way, about 33 min, there by 00:54; then See all ways and Cancel." width="366" height="518" loading="lazy">
<figcaption>The ways on from that stop, each with what to do first, then Drive all the way and Cycle all the way.</figcaption>
</figure>

To get off somewhere else and change to another bus or train, open the timeline
and tap **Change my way** at its top. Only then does **Change here** show by
every stop still ahead, so a stray tap on the timeline changes nothing;
**Cancel** puts them away. Tap **Change here** by the stop you want, and the bar
lists the ways on from there to where you're going, quickest first, each with
what to do first. **Cancel** keeps the trip as it was.

After the buses and trains come **Drive all the way**, and **Cycle all the way**
if you've said you have a bike in Settings. You ride on to that stop as now, get
off, then drive or cycle from there to where you're going. They're always
there, even when no bus or train is running from the stop. Each says about how
long it takes and when you'd get there, so you can weigh it against the others.
Driving asks first whether to use Waze, as **I'm driving** does. Back to
Navigate stays as it was, as Navigate can't show driving.

Tap the one you mean to take and the trip changes from there: the ride you're
on ends at that stop, the Get Off Alert goes off before it, and the new rides
follow. The bar says what changed, with **Undo** to put the trip back as it
was, if it was a slip, and **OK** to put the note away.

That stop becomes a stop on your trip, and every way on from it is kept, so
you're not tied to the one you tapped. The trip follows whichever you end up
taking: by your location, or with approximate location, by the bus that leaves
the stop with you. Until you're on one, the timeline lists them where they
begin, the one it shows ticked; once you're at that stop, tap another to show
it instead. While you wait there, the bar gives the next bus of each way, and of
the buses that also go straight there.

### Back to Navigate

<figure>
<img src="/screenshots/web/trip-back-nav-timeline.png" alt="The trip bar opened into its timeline, with Change my way and Back to Navigate side by side at the top, then bus 38 to Tampines Int with the blue dot at Bedok Int and the stops ahead." width="366" height="546" loading="lazy">
<figcaption>Back to Navigate, beside Change my way.</figcaption>
</figure>

<figure>
<img src="/screenshots/web/trip-back-nav.png" alt="Navigate opened again over the page: from Bedok Mall to Our Tampines Hub, Leave now, the bus 38 way open with Start trip, its walk, bus 38's 28 stops with its next buses in 3 and 14 mins, and the trip bar still at the bottom." width="390" height="1500" loading="lazy">
<figcaption>Navigate as the trip was started from it, the trip still running below.</figcaption>
</figure>

A trip started from [Navigate](nav.md) has **Back to Navigate** beside
**Change my way**, at the top of the timeline. It opens Navigate as it was when
you started: the same start, end and stop on the way, with the way you picked
open, on Bus and train or Bus only, whichever it was. Navigate opens over the
page while the trip carries on. A time you picked that has passed is left out,
so it plans for now.

Once the trip has taken another way (switched by itself, **Reroute**, a faster
way, or **Change here**), Back to Navigate opens that way instead: from where it
changed, to where the trip goes. **Undo** on the bar puts the first way back.
Switching to cycling or driving leaves it as it was.

### Change destination

Going somewhere else now? Open the timeline and tap **Change destination**, at
its top beside **Change my way**. [Navigate](nav.md) opens over the page, from
where you are, with **To** left for the new place. Set it, open a way, and tap
**Go this way** where **Start trip** usually is. The trip goes there from where
you are.

It's still the one trip. Its name and where it ends change, in
[Your trips](trips.md) and on a link you've shared, and getting to the new place
counts as arriving, with its [uwuCoins](uwucoins.md) in full. On a bus or train,
the ride ends at the stop you're at or have just passed, and counts as ridden
that far. The bar says what changed, with **Undo** to put the trip back as it
was.

Navigate opened any other way, or a way picked once you've changed it, starts a
trip of its own again.

<figure>
<img src="/screenshots/web/trip-changed.png" alt="The trip bar after a way was picked: a green note, Changed at Tanah Merah Stn Exit 2. Now: walk 2 min to Tanah Merah station, take the EW Line there, with Undo and OK, and the trip now bus 38 for 8 stops to Tanah Merah Stn Exit 2, part 2 of 5." width="366" height="262" loading="lazy">
<figcaption>The trip changed, with Undo in case it was a slip.</figcaption>
</figure>

## Traffic and faster ways

### Traffic on the way

<figure>
<img src="/screenshots/web/trip-traffic.png" alt="The trip bar with an orange box at the top: Bus 38 about 6 min slower than usual: heavy traffic on Tampines Avenue 7 and Bedok North Road. Vehicle breakdown on Tampines Avenue 7 (towards Tampines Avenue 5). See it on the map. The trip below has about 61 min left." width="366" height="225" loading="lazy">
<figcaption>A bus slowed by traffic: by how much, and why.</figcaption>
</figure>

Every five minutes, each bus on the trip still ahead is checked against LTA's
live traffic: how fast every road on its way is moving, and any accident,
breakdown or roadworks on it. Its minutes, and so the minutes left for the whole
trip, go by it, stop by stop.

When the traffic makes a bus 2 minutes or more slower than usual, or an
incident is on its way, an orange box on the trip bar says by how much and why,
naming the roads. Tap it for that bus's road on the [live
map](live-map.md#traffic-on-a-buss-way): orange where it's slow, red where it's
jammed, and the incident marked.

### A faster way

<figure>
<img src="/screenshots/web/trip-faster.png" alt="The trip bar with the orange traffic box, then: Faster: EW Line, about 23 min, there by 01:47. Saves 38 min, as Bus 38 is slowed by traffic on Tampines Avenue 7 and Bedok North Road. Walk 4 min to Bedok station, take the EW Line there. With Reroute and Keep my way buttons." width="366" height="365" loading="lazy">
<figcaption>A faster way, with how much it saves and why.</figcaption>
</figure>

Every few minutes, the trip plans again from where you are: from where you're
standing while you wait or walk, or from the next stop while you're on a bus or
train. If another way would get you there at least 5 minutes sooner, and a
real share of the time left, the bar suggests it, with why: your bus slowed by
traffic, or a long wait for it. Its first bus counts by its live timing, so it's
one you can catch.

Walking the rest of the way counts too, and with **Cycling** set to **I have a
bike** in [Settings](settings.md), cycling it, with a couple of minutes for the
bike.

On a trip with a stop on the way, from **Add a stop** in Navigate, a faster way
goes to that stop while it's still ahead, and the trip carries on from there as
you planned it. The same goes for another way found for a last bus, **Change
here**, and cycling or driving all the way.

**Reroute** makes it your trip from there, alerts and all: on a ride, you get off
at that next stop. The bar then says what changed, with **Undo**. **Keep my way** puts the suggestion away for 15 minutes,
unless something comes along that saves more again. A notification says it once
too.

## In the Android app

In the [Android app](../android/overview.md), the trip carries on with the screen off or
the app in the background: the app keeps your location coming, shows "On a
trip" in a notification with **End trip** on it, and the alert sounds over the
lock screen. The screen doesn't need to stay on. Swiping the app away ends that,
and the server takes over as below. Opening the app again picks the trip back up
where it is, as long as it was still going in the last 3 hours.

While the trip bar is up, every page scrolls a little further, so the end of it,
such as a bus's first and last bus, comes up clear of the bar.

The trip bar and the notification both end with the minutes left to the end of
the whole trip, such as **· ~42 min left**, counted the same way as a
[shared ETA](nav.md#share-my-eta): what's left of this part, and each part after it with
its wait. While you wait at the stop for a bus, the wait is its live timing
there, so a bus 16 minutes away adds its 16 minutes to the ride.

## Keep the site open

<figure>
<img src="/screenshots/web/get-off-alert-keep-open.png" alt="The trip bar along the bottom of the screen: Bus 60 to Blk 133, 3 stops to Blk 133, with an End trip button." width="720" height="62" loading="lazy">
<figcaption>The trip bar while a trip runs.</figcaption>
</figure>

A website only gets your location while it's open on screen, and no setting
changes that. So while a trip runs in a browser, the site keeps the screen awake. See
[What the web app can't do](../help/web-app-limits.md).

If you switch to another app or lock the phone, SG Bus Timings' server takes over
as long as you've allowed notifications. It follows your bus using LTA's live bus
positions, and sends the alert as a notification. For trains it goes by the
expected ride time. It's less exact than your own location: LTA's positions are a
minute or so behind, so the alert can come a little early or late. When you come
back, the site picks up where you are again.

Underground, where there's no GPS, it goes by the clock instead: how long the ride
should take, stop by stop, counted from the last place it was sure of. The trip
bar says when it's doing that. On a bus it only does so once it has seen you
riding.

> [!TIP]
> On iPhone, add the app to your Home Screen first: notifications only work from
> there. See [Open and install the app](install.md).

## Turn it off

<figure>
<img src="/screenshots/web/get-off-alert-turn-off.png" alt="Settings showing Get Off Alert on a trip, with On and Off buttons, On chosen." width="420" height="165" loading="lazy">
<figcaption>The Get Off Alert switch in Settings.</figcaption>
</figure>

Open **Settings** and set **Get Off Alert on a trip** to **Off**. Trips still show
how many stops are left; only the alerts stop.
