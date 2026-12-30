# Bus stops being skipped now

LTA's train alerts feed carries bus messages too (`docs/alerts-buses-spec.md`), and some name the stops a
diverted bus is missing: *"Bus services 98 and 187 have been diverted due to an accident on Jurong East
Avenue 1. 6 bus stops skipped: BS 28389, BS 28399 …"*. Those are read, shown wherever the stop is, and
acted on by a trip (help desk 20261230-XAX8, 30 December 2026).

In step: the site's `js/skips.js` and the app's `flutter/lib/data/skips.dart`; a trip's half is `skipWord` in
`js/trip.js` and `_skipWord` in `flutter/lib/features/trips/trip_watch.dart`.

## Reading the message

- `busSkips(value)` in `main-site/api/_push/alerts.js` gives `[{ text, services, stops }]`, one for each
  message with both buses and stops in it. The stops may come before or after "skipped", split by commas,
  "&" or "and", each with its own BS or not.
- A message saying the buses have resumed, or no longer skip, is left out.
- `/api/service-alerts` answers it as `skips`, or null when LTA couldn't be reached.
- A message lists its buses and its stops together, not which bus misses which stop. So at a stop, only the
  message's buses that call there are named, or all of them if none is known to.

## Where it shows

- The list is asked for again after 2 minutes, and not gone by after 30: an old one could mislead. Offline,
  nothing is said.
- **Explorer:** a no-entry sign over the stop's dot, from zoom 12 (the app's 11), further out than the stops
  themselves. Its card says which buses skip it now, and their pills are grey and struck through.
- **A stop's timings:** the first note under its buttons, "Now:", with LTA's message.
- **Service Alerts:** **Show in Explorer** under a message with stops, for all of them at once.
- **Navigate:** the planner (`api/_nav/skips.js`) boards and leaves no bus at a stop it's skipping, on plans
  for now; OneMap's ways that would are dropped. The bot's `/nav` and the app use the same planner. The
  phone's own offline planner doesn't know.

## On a trip

Looked at with the last buses, once a minute, for each bus ride ahead:

| The bus is skipping | It says | Another way |
|---|---|---|
| Where you'd get on (not on it yet) | Your stop is being skipped | Found from where you are |
| Where you'd get off | Your stop is being skipped | Found; on the bus, from the last stop before yours it still serves |
| Only stops you'd ride past | Your bus is diverted | None: it may only take longer |

- The other way is only suggested, with **Reroute**. A lost last bus switches by itself, but a diversion can end
  before you get there, so this one is yours to pick.
- It's never one with a bus skipping where you'd get on or off it.
- Each is notified once.
- The bot doesn't watch trips live, so it says nothing of this on one.

Checks: `scripts/skipped-stops-test.mjs` and `.cjs`, the app's `test/skipped_stops_test.dart`.
