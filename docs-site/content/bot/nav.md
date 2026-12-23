---
title: Navigate with /nav
description: Get from any place to any other by bus and train, every worthwhile mix sorted as you like, with fares and the buses you'd catch, live.
---

`/route` links two bus stops. `/nav` goes further: from any place to any other, by
bus, train or both, including the walk at each end.

## Plan a nav

1. Send `/nav`. The bot asks where you're starting.
2. Reply with an address, a building, a postal code, an MRT or LRT station, a
   bus stop, GPS coordinates or a plus code. If several places match, tap the
   one you meant under **Did you mean**. Or **send your location** instead, or a
   **Google Maps link**: paste one, or share a place from Google Maps to the
   bot. Short links (`maps.app.goo.gl`) work too.
3. It asks where you're going. Answer the same way.

**Set start** and **Set end** stay on the panel, so either end can be
changed later. Send `/cancel` to stop at any point.

### Did you mean

Each place under **Did you mean** carries what tells it apart: a bus stop's
number and road (**🚌 Blk 109 · 84221 · Bedok Nth Rd**), a station's line codes, a
building's address.

A bus stop is found however you'd [search](search.md) for it: the words in any
order, across the stop's name and its road, and the long forms of LTA's short
ones, **Block** for Blk, **Jalan** for Jln. So `block 29 bahagia` finds Blk 29 on
Jln Bahagia.

When nothing matches, the bot offers what you [probably meant](search.md#typos),
under a line such as **Nothing for "bedko". Showing "Bedok".** Tap the place if
it's right: a guess is never set for you.

### Coordinates and plus codes

Either end can be a point on the map, set as soon as it's sent:

- **GPS coordinates**, latitude then longitude: `1.35, 103.85`, or
  `1.35N 103.85E`.
- **A plus code**, the code Google Maps shows for a place without an address,
  whole (`6PH57RQ8+X2`) or short (`7RQ8+X2`, or `7RQ8+X2 Singapore` as Google
  Maps copies it).

A point outside Singapore and the stops across the Causeway gets a message
saying so.

### Home, Work and your places

Under them, **🏠 From home**, **💼 From work**, **🏠 To home** and **💼 To work**
set that end to your home or work, saved with `/sethome` and `/setwork`, in
`/settings` (see [Settings](settings.md#home-and-work)) or in `/places`. One that
isn't saved yet asks for it; once it's saved, tap the button again.

Every other place saved in [/places](places.md) follows as a button too, such as
**📍 From Gym** and **📍 To Gym**.

## Pick a time

The panel starts at **🕒 Leave now**. Tap it, then **Leave at…** or **Arrive
by…**, and send the time: `8:30`, `8.30pm` or `2030`, or with a day, `tmr 8am` or
`sat 9:15`, up to a week ahead. A time with no day that has already passed today
means tomorrow. Or tap a quick one, from **In 5 min** to **In 3 h**, or
**📅 Pick a day and time**: tap the day (today to a week ahead), then the hour, then
the minutes, in fives. Only times still to come are offered. **Leave now** on the
same menu goes back.

With a time picked, each way shows when you'd set off and get in, as **08:30 →
09:05**; for Arrive by, a way you'd have had to leave on already says **too
late**.

Only buses and trains running at that time are used, for Leave now as well: a bus
counts as running between its first and last bus at that stop, for that day of
the week, with public holidays counted as Sundays, and trains between about
5:30am (6am on Sundays and public holidays) and midnight.

A new `/nav`, and a nav opened from `/mynavs`, starts at Leave now again.

## The ways there

The panel lists the ways to get there, each as a line and a button, with what each
is best at, its fare, and for a way that starts on a bus, the buses you'd catch:

> 1. ~41 min · 🚆 EW → 🚌 228 · 1 change, 211 m walk · ~S$1.86\
> &nbsp;&nbsp;&nbsp;🚶 Least walking ⭐ Your bus
> 2. ~45 min · 🚌 21 · no change, 270 m walk · ~S$1.82\
> &nbsp;&nbsp;&nbsp;🔁 Fewest changes\
> &nbsp;&nbsp;&nbsp;🟢 Live from Aft Lor 1 Geylang:\
> &nbsp;&nbsp;&nbsp;🚌 21 · 7 min 🟢 · 19 min 🟡 · 25 min 🔴\
> &nbsp;&nbsp;&nbsp;🚌 51 · 3 min 🟢

It doesn't stop at the fastest: it keeps the best journey for every mix of bus and
train, up to four vehicles, so a train then two buses, or two trains then a bus, is
there to compare, and the best ending on each bus or line, so a bus to your door
stays beside a quicker one that leaves you a long walk. A mix that's clearly slower than another of the same kind, and
no better in changes or walking, is left out as a detour.

A way that rides a shuttle that's ending says **⚠️ IKEA's shuttle bus service ends on 31 Dec 2026.** under it in the
list, and again at the top of the way's own page. After that date the bot stops offering ways on it.

### Sort the ways

The buttons under the ways sort them, and the one you pick is kept for your next
`/nav`:

| Sort | Puts first |
|---|---|
| **Best**, the default | Ways on your buses, then the quickest, with each minute of walking counted as a minute and a half, so a long walk sinks down the list. |
| **Fastest** | The quickest, door to door. |
| **Least walking** | The shortest walks. |
| **Fewest changes** | The fewest changes of bus or train. |

Each way is tagged with what it's best at: **⚡ Fastest**, **🚶 Least walking** or
**🔁 Fewest changes**, and **⭐ Your bus** where it rides one of your buses: those
in **Preferred buses** in [/settings](settings.md#preferred-buses), going anywhere,
and those of a place in [/places](places.md#buses-to-take-there), going there.
**★ Your stop** marks a way that gets on or off at one of a place's
[stops](places.md#stops-to-use-there), going from or to there.

### Live buses and the fare

Setting off soon, a way whose first ride is a bus lists **🟢 Live** and every bus
that goes straight from that stop to where you'd get off, not just the one the way
was planned on, each with its next three and how full it is: 🟢 seats, 🟡 standing
room, 🔴 limited standing.

Each way also says roughly what it costs by card, such as **~S$1.86**: the distance
fare for the whole way on buses and trains, one fare however many times you change,
for the **Fare type** in [/settings](settings.md#fare-type). It's an estimate from
the distance between the stops; an express bus adds $1 for adults, and ways across
the Causeway show none.

### Disruptions, last buses and traffic

Where OneMap's timetable-based planner rides the same way, its time is shown too,
as **OneMap ~42 min**. A warning sign marks a way on a line LTA reports a
disruption on, ⏰ a bus you'd catch near its last of the day (**⏰ last 38
23:48**), ⏰ a train you'd catch among the last three of the day to where you get
off (**⏰ 2nd last EW train, last 00:12**), and 🚦 a bus slowed by the traffic
right now (**🚦 38 +6 min in traffic**).

Open a way setting off now, and each train ride says how crowded the station you
board at is (**👥 Crowd at MacPherson now: 🟢 Low**). A way round the Circle Line
to Dhoby Ghaut, Bras Basah or Esplanade changes to the Dhoby Ghaut shuttle at the
least crowded of Stadium, Nicoll Highway and Promenade, and says so, as on
[the web app](../web/nav.md#the-circle-lines-dhoby-ghaut-shuttle). A train ride also warns of a lift out
of service where it's boarded or left (**🛗 Lift out of service at Boon Keng: Platform – concourse.**).

Setting off now, bus times allow for the traffic right now, from LTA's live
speeds on every road. Under the ways, **🚶 Walk there** says how long walking the
whole way takes, where it might compete, and **🚲 Cycle there** how long cycling
takes, once you've said you have a bike in [Settings](settings.md#cycling).

> [!NOTE]
> A train ride's minutes are estimates from the distance between stations, with
> an average wait to board. Its last trains come from LTA's timetable.

## Open a way

Tap a way to see it part by part, with its fare at the top: each walk, each train
with the line, the direction to take and where to get off, and each bus with the
**live timings** at the stop you board it, for every bus that goes straight to
where you get off, with how full each is. A button with the bus and stop opens that stop's
timings for the bus, with **Back to the way** and **All ways** to come back.
**Back to all ways** returns to the list.

A bus near its last of the day says when the last one is, and a train among the
last three of the day says how many are left and when the last one leaves. A bus slowed by
traffic says by how much and why, the roads by name and any accident or
breakdown on its way:

> 🚦 ~6 min slower than usual: heavy traffic on Tampines Avenue 7. Vehicle
> breakdown on Tampines Avenue 7 (towards Tampines Avenue 5).

Each bus has a **🗺 38's route on the map** button, slowed or not. It opens the
bus's stops and road on the web app's [live
map](../web/live-map.md#traffic-on-a-buss-way), orange where it's slow and red
where it's jammed.

With a time picked, each bus and train says roughly when you'd board it. A way
setting off more than half an hour from now shows those times instead of live
timings, which don't reach that far ahead.

A way across the Causeway to Johor Bahru, or back, has a 🛂 step after its bus:
get off at the checkpoint, clear immigration on both sides, then get on again.
Its time counts about 15 minutes when it's quiet and up to an hour at the rush,
by when you'd get there, as on the [web](../web/nav.md#across-the-causeway).

## Save it

Tap **Add favourite** on the panel. `/mynavs` lists your starred navs; tap one
to plan it again. A nav and its reverse are two separate favourites.

A nav saved on the web with a [stop on the way](../web/nav.md#save-it) comes
to the bot with it, when you [sync](sync.md): `/mynavs` lists it as
**Home → Gym → Work**, and its panel shows **Stop on the way** between **From**
and **To**, with every way going by it. Starring or unstarring it there keeps
the stop. **Remove the stop on the way** plans straight from one end to the
other instead.

A walk to or from a station says which exit, the one nearest the walk's other
end: 🚪 **Leave Serangoon station by Exit G**, then the walk from there, as on
the [web](../web/nav.md#the-nearest-exit).

## Start a trip

Open a way that sets off now or soon and tap **▶️ Start trip**: the bot follows
you there with a live card, a Get Off Alert, and a link to share. See
[Live trips](trips.md).

## Also on the web

The [web app's Navigate](../web/nav.md) uses the same planner, sorts, tags and
prices the ways the same way, and can follow you on the trip with a
[Get Off Alert](../web/get-off-alert.md).
