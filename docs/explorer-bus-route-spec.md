# A bus's route on Explorer

Pick a bus in Explorer and its whole route is drawn on the map: its road, its stops, and its buses
where they are now (help desk 20261223-335G; Augy's picks, 23 December 2026). The website
(`js/map-route.js`, with `js/map.js` and `js/map-card.js`) and the app
(`lib/features/map/map_route.dart`, with `live_map.dart` and `map_card.dart`), in step.

## Picking a bus

- **Bus route**, a round button on Explorer beside Layers, opens a sheet with one box: type a bus
  number, and the buses that start with it list under it, each with where it runs, as the main
  search lists them (`BusNet.matchServices`, `terminals`). Enter takes the first. LTA writes some with a small letter (10e): typed either way, in
  the box or a link, it's found (`BusNet.spelled`).
- **A stop's card**: a tap on a bus's pill draws that bus's route, the way that calls at this stop,
  and marks the pill as picked. The card stays open, folded (below). Under the pills, a row for the bus
  picked: where it's going, and **Bus {no} timings here**, which opens its timings at the stop (what the
  pill did before). A second tap on the pill puts the route away. With the way that doesn't call at this
  stop up, the pill isn't picked, and a tap draws the way that does.
- **Folded**: each time a route's drawn, a stop's card that's open folds down to its name and that row, so
  the route isn't behind it (help desk 20261229-DSVK: closing the card first wasn't intuitive). **All
  buses**, in the row, opens it out and folds it again (`aria-expanded`). Folded it's 300 px wide at most,
  44 px off the sides, as far as its tail still reaches its stop, so its arrows are beside it and not
  over its words. It stays folded, or whole, as it hops next door. One tapped on the map with a route up
  opens folded, and the card is whole again once the route's put away. The focus on a pill that folds
  away goes to **All buses**. A station's card and a shuttle stop's fold the same way, to their name, with
  **Details** for the button (Augy's picks, 29 December 2026).
- **Show on map**, in the bus's Route window: opens Explorer on the route, the way that's showing.
- **A link**: `/#busmap/<bus>` or `/#busmap/<bus>/<direction>`. The Telegram bot's route view has a
  button for it. The app opens it too, as it does the site's other links.

## What's drawn

- The road, from `/api/road` through the stops in order, at most 100 points a request (a longer run is
  asked for in pieces that share an end), kept for the page view. Straight from stop to stop until it's
  in, or without it (offline, or no road found).
- The route's stops as larger dots in the route's colour, over the line, each opening its card as
  ever. The other bus stops are put away while a route is up. Stations stay,
  without their crowd rings, which look like the route's buses and hide its road zoomed out. A
  station's card still says how crowded it is.
- The map fits the whole route once, at the start and when the way is switched, and stops following you.
- A bar at the bottom: `Bus 14`, where it runs from and to, a switch for the two ways (none for a
  bus with one way; a loop that runs both ways round, 358 or 382, names each way by its first stop,
  "Via Opp Blk 272C"), the live line (below), and a button that puts the route away. The back
  button or gesture closes Explorer as before.

## Its buses now

- LTA only gives a bus's position in the arrivals at a stop ahead of it, three buses a stop. So: ask
  for the last stop's arrivals; the buses it gives are the nearest behind it. Then ask for the last stop
  that the furthest-back of them has already passed, and so on back to the start: every bus on the way,
  in as few requests as there are buses over three. At most 10 requests a round, one round every 30
  seconds, never two rounds at once.
- The furthest back is the furthest with a live position. When none of the three has one, it's guessed
  from the ETA at a crawl (150 m a minute), so no bus between is skipped.
- A stop that doesn't answer is asked once more. If it still doesn't, or the 10 requests run out, the
  buses further back stay where they were last seen, for up to 90 seconds, and the live line says
  `At least {n} on the way, as of {time}`.
- Only buses with a live position (`Monitored`, and a latitude and longitude that aren't 0) are drawn.
  A bus within 60 m of one already found is the same one. One further than 500 m from the route isn't on it.
  A stop both ways share (an interchange) gives both ways' buses: only those bound for this way's end
  are kept. A loop that runs both ways round has the same end both ways, so its interchange's
  buses are left out: the stop before it is asked.
- Each is a round marker with a bus in it, edged by how full it is, in the timings' own colours:
  32 px across, or 22 below zoom 13.5, so a whole route's road shows between them. Its
  label says the next stop, the minutes to it, and how full.
- The live line: `{n} buses on the way, as of {time}`, `No buses on the way now`, or, offline or when LTA
  doesn't answer, that live buses need a connection.
- Nothing's asked for while the page or app isn't on screen, or once the route is put away or Explorer
  closed.

## For everyone

- WCAG AA in light, dark and High contrast. The way switch and the picked pill say so to a screen
  reader (`aria-pressed`); the live line is a polite live region, spoken only when the count changes.
  The first count of a route says the bus and where it's going too: "Bus 14. To Clementi Int. 8 buses on
  the way".
- Esc puts away the number box's list, then the sheet, then Explorer.
- The focus on a bus off the screen brings the map to it.
- On a phone on its side (480 px high or less) Explorer's buttons go down the side of the bar, not over
  it, in two columns where one won't fit, and never up over the top bar.
- With big text on a phone on its side, the route's bar stops under the top bar, shorter still while a
  stop's card is open, and scrolls. The number box's sheet scrolls too.
- A stop's card is kept between the bars only while a route is up. Otherwise it goes off with its stop.
- Reduced motion: the map jumps and markers don't glide.
