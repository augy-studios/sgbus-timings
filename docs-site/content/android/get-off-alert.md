---
title: Get Off Alert
description: Trips in the Android app: followed with the screen off, the trip bar and timeline, buzzing OFF in Morse two stops before you get off and NOW one stop before, last buses, traffic and faster ways.
---

Dozing on the bus, or deep in your phone on the train? Start a trip and the app follows your location
along it, from the walk to your first stop to the walk at the end, then alerts you **two stops before**
each change and your stop. Every trip is kept in [Your trips](trips.md).

## Start a trip

- **Navigate**: open a way, then tap **Start trip**. See [Navigate](nav.md#open-a-way).
- **Bus only**: open a journey, then tap **Start trip**. See
  [Navigate by bus only](route-planner.md#open-a-journey).
- **A bus's route**: tap **Get Off Alert**, then the stop you're getting off at. See
  [Bus routes](bus-routes.md#alert-me-to-get-off).

One trip runs at a time. With a trip still going, **Start trip** asks first: **End it and start** ends the old
one, as **End trip** would, so it earns [uwuCoins](uwucoins.md) for the rides so far. **Cancel** carries on with
the trip you're on.

The first time, Android asks for your location and for notifications; allow both. The app from GitHub
also asks, once, to leave the app out of battery optimisation. Some phones (Xiaomi, Samsung, Oppo and others)
otherwise stop a trip in the background to save battery. The trip starts whichever you choose. The app from
Google Play doesn't ask: if your phone stops trips, turn battery optimisation off for the app in Android's settings.

## The trip bar

<figure>
<img src="/screenshots/android/trip-bar.png" alt="A green bar across the top of the app: To One Raffles Place, Bus 7A, 12 stops to Opp Grandlink Sq, part 1 of 3, with buttons for the stops ahead, the part before, the next part and ending the trip. Under them, 12 stops, 18 min, 4.3 km, an icon for each part, and a line of stops from Bedok Interchange to Opp Grandlink Sq, a ring at the start. Under the bar, Also direct: 7, then Glance." width="412" height="892" loading="lazy">
<figcaption>The trip bar, along the top of every page.</figcaption>
</figure>

A bar along the top of the app says where you are: the bus or line, how many stops are left, which part of
the journey you're on (each ride and each walk is a part), and the minutes left to the end of the whole trip.

While you wait at the stop, the line under the bar says your bus's next three times there, checked every 30
seconds: **255 at Sing Huat Hardware: 1 min, 13 min, 20 min**. Tap it, or **Timings**, for that stop's
timings. If the stop can't be asked for a minute, the line goes rather than show old times.

<figure>
<img src="/screenshots/android/trip-waiting.png" alt="The trip bar over Glance at Bedok Int: To Our Tampines Hub, Bus 38: 28 stops to Tampines Int, about 35 min left, the strip of stops, and under it a line saying Bus 38 at Bedok Int: 6 min, 17 min, 29 min, with Timings." width="412" height="892" loading="lazy">
<figcaption>Waiting at the stop: your bus's next times, and Timings.</figcaption>
</figure>

Under the words, a strip shows the part you're on from where it starts to where you get off: a dot for each
stop or station, filled in as you pass it, a ring where you are and a dark dot where you get off. Over it, the
stops left, the minutes and the distance to there, and an icon for each part of the trip, the one you're on
picked out.

<figure>
<img src="/screenshots/android/trip-bar-riding.png" alt="The trip bar on the next ride, three stops along: Bus 70, the strip filled up to a ring at the fourth stop, with the stops, minutes and distance left over it." width="412" height="892" loading="lazy">
<figcaption>Partway along a ride: the stops passed filled in.</figcaption>
</figure>

Its buttons:

| Button | What it does |
|---|---|
| Tap the bar | Opens the [trip's screen](#the-timeline). |
| **Back to the part before** | Takes it back to where you'd got to on that part, or its start if you'd finished it, with its alert ready to go off again. Your location then puts you where you really are. |
| **On to the next part** | Moves it on by hand. It's grey on the last part, where **End the trip** finishes it. |
| **End the trip**, the cross | Stops it. |

## The timeline

<figure>
<img src="/screenshots/android/trip.png" alt="A trip's timeline: EW Line to Raffles Place, a blue dot at Bedok on a line down the stations, Alert beside Bugis and Get off beside Raffles Place, with Change my way above and the bar saying 9 stops to go, about 25 minutes left." width="412" height="892" loading="lazy">
<figcaption>A trip's timeline, with your dot on the line.</figcaption>
</figure>

Tap the trip bar for the trip's own screen, with every stop on the way, a blue dot gliding along the line as
you move, and the stops you've passed greyed out. It marks **Alert** where the alert goes off, and **Get off**
or **Change**. Tap a bus stop for its timings, with the trip still running: your bus and every other bus that
goes straight from there to where you get off.

Each bus ride has a **Timings** button beside it, for its bus at the stop you get on at. It's there for a bus
after a change too, so you can see when it's coming before you get there.

<figure>
<img src="/screenshots/android/trip-timings.png" alt="The trip screen, To Our Tampines Hub: Change my way, a note saying Bus 38 at Bedok Int: 6 min, 17 min, 29 min with Timings, a note that bus 38 is about 8 min slower than usual for traffic, then Bus 38 to Tampines Int with a Timings button, and its stops from Bedok Int, where a blue dot is, through Panasonic and on." width="412" height="892" loading="lazy">
<figcaption>The trip screen: the note, and the bus ride's own Timings.</figcaption>
</figure>

At the top, the **map** button shows the trip on the [live map](live-map.md#your-trip-on-a-map), the **share**
button sends your [live progress](sharing.md#share-my-eta), and the **stop** button ends the trip.

Tap a station on a train ride, any of them, the first and last too, and its card opens over the trip: how
crowded it is, any lift out of service, the next trains for each platform, and the doors to use. It
opens on the platform going your way. Drag it down to close it. **Show on the map** at its foot opens [Explorer](live-map.md) on that station, its card open. A
bus stop on the timeline still opens its timings.

<figure>
<img src="/screenshots/android/trip-station-sheet.png" alt="A sheet over the trip To Tiong Bahru, opened from Outram Park on the timeline: its name, the codes EW16, NE3 and TE17, How crowded with a Moderate pill and today's forecast strip, 1 lift out of service, the next trains towards Tuas Link, the platform the ride takes, at 1, 3 and 6 min, and the doors for the escalators, lift and stairs." width="412" height="892" loading="lazy">
<figcaption>A station on the timeline, opened over the trip.</figcaption>
</figure>

While you wait at the stop for a bus, it also lists the other buses that go straight to the same stop: **Also
direct:**.

A ride on the Circle Line says which way round the loop it goes: **CW** or **ACW** on the timeline, and
**(clockwise)** or **(anticlockwise)** on the bar.

A trip to Tuas or Woodlands Checkpoint, or across the Causeway, has a **MyICA** button, which opens MyICA Mobile
for its immigration QR code, or its Play Store page if it isn't installed.

## The alert

Two stops before you get off, the phone:

- **buzzes "OFF" in Morse code** (– – –  · · – ·  · · – ·), rather than one long vibration;
- **beeps** three times;
- shows a **notification**, "Get off in 2 stops, at Bedok Int";
- and the trip bar says the same.

<figure>
<img src="/screenshots/android/trip-last-call.png" alt="The trip bar over Glance: To Our Tampines Hub, Ring the bell NOW. Next stop: Tampines Int, about 1 min left, with 1 stop to go on its strip from Bedok Int." width="412" height="892" loading="lazy">
<figcaption>The last call on the trip bar, a stop before you get off a bus.</figcaption>
</figure>

A stop before you get off, the **last call**: the phone buzzes **"NOW" in Morse code** (– ·  – – –  · – –)
and the notification says **Ring the bell NOW** on a bus, with the stop it's for, or **Get off at the next
station** on a train. It comes only once the trip is sure you've left the stop before yours, never as you come
up to it or wait there. On a bus, that's your location showing you well past it, so without location there's no
last call. On a train underground, it's the timetable, a third of the way on from the station before yours. It
takes the Get Off Alert's place, so a ride of a stop or two buzzes once, not twice.

When you arrive at the end of the trip, the phone buzzes **"END" in Morse code** (·  – ·  – · ·) and says
**Trip ended**, without a sound. Under where you arrived, it sums the trip up: about what its rides cost by
card, as [Navigate](nav.md) works out fares, how far you went, and the [uwuCoins](uwucoins.md) it earned, such as
"About S$1.68 in fares · 6.2 km travelled · 23 uwuCoins earned". There's no fare for a trip across the
Causeway, and no coins while they're hidden.

The sound can be **Earphones only** in [Settings](settings.md#trips-and-alerts): with earphones in, the beeps play
just in them; with none, the phone only buzzes. Never out loud on a quiet bus.

To turn the alert off, set **Get Off Alert on a trip** to **Off**. Trips still show how many stops are left.

### Spoken stops

<figure>
<img src="/screenshots/android/settings-spoken.png" alt="Settings' Trips and alerts: Get Off Alert on a trip, then Spoken stops, On: on a trip, each stop is said as it comes, and the alerts too, in the phone's voice, in earphones or hearing aids only, never out loud. Then Shake to refresh, Shake to report a bug and Picture-in-picture." width="412" height="892" loading="lazy">
<figcaption>Spoken stops, in Settings' Trips and alerts.</figcaption>
</figure>

Turn on **Spoken stops** in [Settings](settings.md#trips-and-alerts) and the phone says each stop as you pass it,
such as "Next stop: Orchard Station" (on a train, "Next station"). The Get Off Alert and the last call are said too,
and "You've arrived" at the end. Any music dips while it speaks.

It's said in earphones or hearing aids only, never out loud: with none in, nothing's said. A one-ear earpiece that
only takes calls doesn't count. It uses the phone's own voice, in the app's language; with no voice for Chinese, Malay
or Tamil, nothing's said. As you turn it on, it says a sample, so you can hear how loud it is.

## Live Updates

<figure>
<img src="/screenshots/android/live-updates.png" alt="A window over the app: Turn on Live Updates. Your trip can stay at the top of your notifications and on the lock screen, with the stops left and a chip in the status bar. Android keeps this off until you turn it on: App info, then Notifications, then Live Updates. Then Not now and Open settings." width="412" height="892" loading="lazy">
<figcaption>On your first trip, if Live Updates is off.</figcaption>
</figure>

On Android 16 and later, the trip's notification can be a **Live Update**: it stays at the top of your
notifications and on the lock screen, with a bar of the trip and a chip in the status bar with the stops or
minutes left. Most phones keep this off for an app until you turn it on, so on your first trip the app says
where: **App info**, then **Notifications**, then **Live Updates**. **Open settings** goes straight there.
It asks once; **Live Updates** in [Settings](settings.md#trips-and-alerts), Trips and alerts, says whether it's
on, with the same button.

## With the screen off

A trip carries on with the phone locked or the app in the background. The screen doesn't have to stay on. While it
runs, an **On a trip** notification shows where you are on it, with **End trip** to stop it, and the alert sounds
over the lock screen. The notification's icon shows what you're on: a bus, a train in its line's colour, or walking,
with the bus or line beside the app's name.

Swiping away a **Get off** notification, or clearing them all, leaves the **On a trip** one: if it goes, it comes
straight back while the trip runs. **End trip** is how it goes for good.

It also has a bar of your whole trip: a segment for each part, in its colour, with a marker for each alert still to
come. On Android 16 and later that's a Live Update, near the top of your notifications and lock screen, with what
you're on moving along the bar, and the stops or minutes left in a chip in the status bar. You can turn Live Updates
off for the app in Android's settings.

Leave the app and the trip shrinks to a small window: see [Picture-in-picture](picture-in-picture.md).

Swiping the app away from your recent apps ends that, and the server's alert takes over if you've allowed
notifications: it follows your bus from LTA's live positions, a little less exactly. Opening the app again picks the
trip back up, as long as it was still going in the last 3 hours.

## How it follows you

- **Walking or riding**: up to about 10 km/h is walking; a bus or train's speed, about 40 km/h on average, is riding.
  So walking to your stop never counts as boarding, and once you're riding, 150 m down your bus's route is enough.
- **Waiting at the stop**: the trip stays there until your location shows you moving along the bus's route, so a long
  wait inside an interchange never counts as riding. With no GPS while you wait, it checks the bus's live timing and holds
  until that bus is due.
- **Along the bus's road**: it follows the road the bus takes, not a straight line from stop to stop, so a long stretch
  with no stops, like an expressway, still counts the stops you pass.
- **Underground**, where GPS gives out, it goes by how long each ride should take, and no further than your last good
  location allows.
- **A stray location**: no location moves you further than a bus or train could have gone by then.
- **Never got on after all?** If it took you as on the bus and then sees you standing at your first stop, it goes back to
  waiting for the bus.
- **Already on your next ride?** If your location shows you on the next bus or train, down its route and past its first
  stop, the trip moves on to it by itself, even if it never saw you reach the end of the part before. It doesn't while you're
  walking or still on the ride you were on, and it waits until you've gone down the next route, so a train beside a bus's road
  doesn't count.
- **In the wrong place?** If the trip has you somewhere you aren't, it notices from your location and moves back. An
  alert that went off too early goes off again at the right stop.
- **Approximate location only**, if you turned precise location off for the app, or none: it's too rough to tell one stop from the next,
  so on a bus the trip follows your bus itself, by where LTA has it, and says **Following your bus by its live
  position.** Waiting at the stop, the bus that leaves it next took you; then it's that bus, wherever it goes. Where LTA
  isn't tracking it, and on a train, the trip says **Location approximate: going by the clock.** and goes by how long
  each ride should take.
- **On the 228?** When the trip takes you as on a bus without your location to see it, it buzzes and asks, on the trip
  and its notification. Tap **Not this one** if you let that bus go, and it waits for the next. No answer means yes.
- **I'm here**: with approximate location or none, or after a minute with no good location, each stop of a bus or
  train ride has **I'm here** beside it.
  Tap it by the stop you're at, and the trip puts you there: on board past a ride's first stop, or waiting at it. The
  clock goes on from there. It's how to start a trip once you're already on the bus, too.

A ride across the Causeway is followed in three parts: to Woodlands Checkpoint, across to the Johor Bahru checkpoint, and
on, or the other way round. The alert tells you to get off at each for immigration, and the time to clear counts as the wait
before you get on again: see [Immigration time](settings.md#navigate).

## Change here

To change to another bus or train partway, open the trip, tap **Change my way** at the top of its timeline, then
**Change here** by the stop you'll get off at. It lists the ways on from there, quickest first: tap the one you mean to
take. That stop becomes a stop on your trip, and every way on from it is kept, so the trip follows whichever you end up
taking: by your location, or on approximate location, by the bus that leaves the stop with you. Until you're on one,
they're listed on the timeline where they begin, and a tap on another shows it instead. While you wait, the trip gives
the next bus of each, and of the buses that also go straight there.

## Waiting for the bus

### Get ready to board

While you wait for a bus on your trip, when it's **1 minute away** the phone buzzes twice and shows a notification, "Bus
174 is 1 min away from Tampines Int. Get ready to board." It comes once for each bus, and only while you're still
waiting.

### Your last bus or train

The trip keeps an eye on the last bus of the day for every bus on it you've still to get on, and the last train for every
train, by LTA's timetable. A warning across the top says when one is down to its last three, as **Last bus soon** or
**Last train soon**, buzzing twice and with a notification the first time. If you're going to miss one,
it looks for another way from where your last ride ends and says what to do first. It switches by itself, with **Undo**,
or offers:

| Button | What it does |
|---|---|
| **Reroute** | Makes it your trip after that point, alerts and all. What comes before stays as it was. |
| **Navigate from here** | With your location on: Navigate, from where you are to where you're going. |
| **See all ways** | With your location off, in its place: Navigate from where the way starts. |

### Your stop is being skipped

The trip also checks LTA's bus messages, for every bus on it still ahead. When a diverted bus is skipping the stop
where you'd get on or off, a warning and a notification say so, with another way under it. If you're already on
the bus, that way starts from the last stop before yours it still serves. It doesn't switch by itself, as a
diversion can end before you get there: tap **Reroute** to take it. If the bus only skips stops you'd ride past,
it says the ride may take longer.

<figure>
<img src="/screenshots/android/trip-skipped.png" alt="A trip to Opp Blk 364 with a red warning at the top: Bus 98 is diverted and skipping Opp Blk 515, where you'd get on. Under it, the 98's next times, then Instead: Take Bus 49 from Opp Blk 515, there by 08:46, with Navigate from here and Reroute, and the trip's stops below." width="412" height="892" loading="lazy">
<figcaption>The 98 is skipping your stop, and the 49 still goes there. The trip bar says so too: tap it for this.</figcaption>
</figure>

This needs the app open or its trip running, and a connection.

## Change your way

### Change here

To get off somewhere else, open the trip's screen and tap **Change my way**. **Change here** then shows by every stop still
ahead, so a stray tap changes nothing. Tap one by the stop you want, and a sheet lists the ways on from there, quickest
first. Tap one and the trip changes from there, with **Undo** to put it back.

After the ways by bus or train, the sheet offers **Drive all the way**: ride to that stop, get off, then drive from
there to where the trip goes. It's there even when no way by bus or train was found. With a bike set in
[Settings](settings.md), **Cycle all the way** is there too. Each shows its minutes and when you'd be there, worked out
the same way as the others, so you can compare them. Driving asks whether to use Waze first; closing that
question changes nothing. **Undo** puts the trip back.

<figure>
<img src="/screenshots/android/trip-change-drive.png" alt="Change at Outram Park: ways by the EW Line and by bus, then Drive all the way, about 8 min, and Cycle all the way, about 10 min." width="412" height="892" loading="lazy">
<figcaption>Change here: Drive all the way and Cycle all the way, after the ways by bus or train.</figcaption>
</figure>

### Back to Navigate

A trip started from Navigate has **Back to Navigate** beside **Change my way**. It opens the way you picked, part by part, as it
was when you started, on Bus and train or Bus only, with its live timings brought up to date. **All ways** goes on to the rest. The
trip carries on. A time you picked that has passed is left out, so it plans for now.

Once the trip has taken another way (switched by itself, **Reroute**, a faster way, or **Change here**), Back to Navigate opens
that way instead: from where it changed, to where the trip goes. **Undo** on the bar puts the first way back. Switching to
cycling or driving leaves it as it was.

### Change destination

Going somewhere else now? Open the trip's screen and tap **Change destination**. Navigate opens from where you are,
with **To** left for the new place. Set it, open a way, and tap **Go this way** where **Start trip** usually is. The
trip goes there from where you are.

It's still the one trip: its name and end change in [Your trips](trips.md) and on a shared link, and getting to the
new place counts as arriving, with its [uwuCoins](uwucoins.md) in full. On a bus or train, the ride ends at the stop
you're at or have just passed, and counts as ridden that far. **Undo** on the trip's note puts it back as it was.

### Cycling or driving instead

If a walk on your trip goes faster than anyone walks, the app asks **Are you walking?**, once a trip. With the screen off, it
asks when you next open the app.

- **I'm cycling** or **I'm driving**: it reminds you to **cycle safely** or **drive safely**, then asks whether to change where
  you're going next. Pick a bus or train still ahead, such as **Cycle to Blk 1, then Bus 99**, and the trip becomes the way
  there, then the trip as it was from that ride on. Or **Cycle all the way there** or **Drive all the way there** switches the
  rest of the trip. Driving first asks **Drive with Waze?**: **Open Waze** opens Waze's directions to where you're driving, and
  the trip still switches to driving, for the ride after and its alerts; **Stay here** just switches it.
- **Close** keeps walking.

Either choice opens the live map on the way there, and the bar says what changed, with **Undo**.

## Traffic and faster ways

### Traffic on the way

Every five minutes, each bus still ahead is checked against LTA's live traffic, and the minutes left go by it. When the traffic
makes a bus 2 minutes or more slower, or an incident is on its way, the app says by how much and why, naming the roads. Tap it for
that bus's road on the [live map](live-map.md#traffic-on-a-buss-way).

### A faster way

Every few minutes, the trip plans again from where you are. If another way would get you there at least 5 minutes sooner, the app
suggests it, with why. Walking the rest counts too, and, with **Cycling** set to **I have a bike** in
[Settings](settings.md#navigate), cycling it.

**Reroute** makes it your trip from there, with **Undo**. **Keep my way** puts the suggestion away for 15 minutes. A notification
says it once too.

The app also says when your location is weak, or no other way is running.

## Share your trip

The share button on the trip's screen gives a link to your live progress: see [Share my ETA](sharing.md#share-my-eta).
