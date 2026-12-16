---
title: Service Alerts
description: Use /sub to be sent train disruptions, bus diversions, traffic incidents and the newsfeed of bus and train notices, and /alerts to see them now.
---

Service Alerts keep you up to date on what throws a bus journey off: train
disruptions, which send crowds onto buses and bring in free bridging buses,
traffic incidents on the roads, and the newsfeed of changes LTA and the operators
announce ahead of time.

## Subscribe

1. Send `/sub`.
2. The bot confirms you're subscribed, with five rows of buttons under its
   reply: train service alerts, traffic alerts and the newsfeed, each **All**,
   **Disruptions** (**Changes** for the newsfeed) or **Off**, 🚌 bus alerts, **All** or
   **Off**, and 🛗 station
   lifts, **Every lift**, **My navs** or **Off**. The choice in force has a tick.
3. Tap what you want for each. You can change any of them at any time.

<figure>
<img src="/screenshots/bot/alerts-sub.png" alt="The bot's reply to /sub: Subscribed to Service Alerts, with what you'll get, then the choice for trains, buses, traffic, the newsfeed and station lifts. Under it, five rows of buttons: trains All, Disruptions and Off; buses All and Off; traffic All, Disruptions and Off; newsfeed All, Changes and Off; station lifts Every lift, My navs and Off. The choice in force has a tick." width="400" height="581" loading="lazy">
<figcaption>/sub: one row of buttons for each kind, Buses included.</figcaption>
</figure>

| | All | Disruptions |
|---|---|---|
| **Train service alerts** (MRT and LRT) | Every change to train services, including new service notices. | A train disruption starting, changing or clearing. |
| **Bus alerts** | Every new bus diversion or skipped stop LTA announces. | No such choice: All or Off. |
| **Traffic alerts** (roads) | Every new traffic incident anywhere in Singapore. | New incidents that can block or reroute a bus: accidents, vehicle breakdowns, road blocks, diversions, obstacles, fires and plant failures. |
| **Newsfeed** (LTA and the operators) | Every new notice from LTA and every new piece of news from SBS Transit, SMRT, Tower Transit and Go-Ahead Singapore. | New notices that change a bus or train service: diversions, closures, new and changed services, not fares or awards. |

**Station lifts**: **Every lift** tells you of every station lift going out of
service or working again; **My navs** only those at the stations your
[favourite navs](nav.md) use, noted each time you open one. Off unless you pick
it.

You start on **All** for trains, buses and traffic, with the newsfeed off. Sending
`/sub` again shows the buttons without changing anything, and turning them all
off unsubscribes you.

> [!WARNING]
> Traffic **All** is busy. Singapore's roads report new incidents all day, so
> expect many messages. **Disruptions** is the quieter choice for most people.

## What arrives

The bot checks LTA once a minute. When something changes, you get one message
with whatever applies to you:

- **Train service update**: every line with a problem, whether it's disrupted
  or delayed, the direction, the stations affected, and where free buses and
  shuttles run. When a disruption clears, the update says all services are
  running normally.
- **Bus diversion** (or **3 bus updates**, and so on): new bus diversions, skipped stops and service changes from LTA, up to three, with a count of the rest. They come on their own, not in the train update.
- **New traffic incidents**: each one as LTA describes it, starting with when
  it was reported, such as "(2/10)18:01 Accident on PIE (towards Tuas) after
  Jalan Eunos Exit." A long list is cut at 15, with a count of the rest.

- **Newsfeed**: the new notices, each with who it's from, its dates and a link,
  checked every quarter of an hour.

## See what's happening now

Send `/alerts` at any time. It shows the train summary, 🚌 a Buses section with LTA's bus messages, 🛗 the lifts out of
service at stations (each with its station and the part it serves), the incidents that can
block or reroute a bus, a count of the others by type, and the newsfeed: LTA's
notices for today and the next two weeks, with their buses, and the operators'
latest news. **Refresh** brings it up to date. You don't need to be subscribed.

<figure>
<img src="/screenshots/bot/alerts-now.png" alt="The bot's reply to /alerts: Service Alerts, with Trains saying all train services are operating normally; Buses listing one message, that services 25 and 38 will skip the bus stop at Bedok North Ave 3 this weekend for road works and to board at the stop before or after it; Station lifts, every lift working; Roads, with one accident on the PIE towards Tuas; and the Newsfeed. A Refresh button is under it." width="400" height="563" loading="lazy">
<figcaption>/alerts: Buses has its own section, apart from Trains.</figcaption>
</figure>

A stop's timings say when its buses skip it today or tomorrow, as on the
[web](../web/service-alerts.md#the-newsfeed): "⚠️ Today: 97, 106, 133 skip this
stop, First Bus to 8.30am."

## Unsubscribe

Send `/unsub`. Nothing more is sent until you send `/sub` again. Tapping one of
the buttons under an old `/sub` reply also subscribes you again, with that choice.

Service Alerts are separate from [routines](routines.md): turning **Routine
notifications** off in `/settings` doesn't stop them. `/settings` shows which
choice you're on for trains, buses and traffic, or Off.

## Also on the web

The [web app](../web/service-alerts.md) has the same choices as
notifications on your phone or computer, and the same card showing what's
happening now.
