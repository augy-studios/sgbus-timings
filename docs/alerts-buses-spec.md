# Service alerts: Buses, and a notification category for each kind

Decided by Augy, 16 December 2026. Every part (the website, the API, the apps, the bot) follows
this, in step.

## 1. Bus messages

LTA's train service alerts (`TrainServiceAlerts`, `value.Message[]`) also carry bus messages,
such as "16/12/2026 10:06-Bus services 170 and 170X have been diverted from Woodlands Road …
4 bus stops skipped: BS 46021, BS 46031 …". A message is a **bus message** when its `Content`
matches `BUS_RE` and doesn't match `RAIL_RE` (both case-insensitive):

```
BUS_RE  = \b(bus(es)?\s+services?|bus\s+svcs?|svcs?\s+\d|bus\s+stops?|BS\s?\d{5})\b
RAIL_RE = \b(MRT|LRT|trains?|lines?|stations?|platforms?|shuttles?)\b
```

So "Free regular bus services are available between Bedok and Tanah Merah MRT stations" stays a
train message. Every other message stays with the trains. Each part keeps its own copy of the
two patterns, marked "in step with" the others:

| Part | Where |
| --- | --- |
| API | `main-site/api/_push/alerts.js`: `isBusMessage(text)`, `busMessages(value)`, `railValue(value)` (the value with bus messages taken out of `Message`) |
| Website | `main-site/js/alerts.js` |
| App | `flutter/lib/features/alerts/alerts.dart`: `Alerts.isBusMessage` |
| Bot | `telegram-bot/src/service_alerts.py`: `is_bus_message` |

## 2. The Buses filter

Service alerts' filters, in order: **All, Trains, Buses, Station lifts, Roads, Newsfeed,
Notifications**. The tab id is `buses` (kept in `sgbus.alertsTab` as the others are).

- **Trains** no longer lists bus messages.
- **Buses** (bus icon) lists the bus messages as bullets, or "No bus diversions or skipped stops
  reported." with the green dot when there are none. One naming the stops being skipped has **Show in
  Explorer** under it (`docs/skipped-stops-spec.md`). In the Buses tab only, a second part follows:
  the heading "Incidents that can stop or reroute a bus", then the traffic incidents whose type
  is one of the blocking types (accident, vehicle breakdown, road block, diversion, obstacle,
  fire, plant failure), drawn as Roads draws them, or "No incidents that can stop or reroute a
  bus." when there are none.
- **All** shows Trains, Buses (its messages only, so no incident is listed twice), Station lifts,
  Roads, Newsfeed.

In the app, a filter chip with an icon shows no tick when picked (`showCheckmark: false`): its
highlight is enough. **All**, which has no icon, keeps its tick.

## 3. The Buses notification setting

A fifth kind beside `train`, `traffic`, `newsfeed` and `lifts`: **`buses`**, one of
`BUS_MODES = ['all', 'off']`.

- `all`: every new bus message (one whose content wasn't in the feed at the last look).
- Train alerts (`train`) no longer include bus messages: the train state and its diff are taken
  over `railValue(value)`.
- A stored device or chat with no `buses` (from before it) counts as `all` if its train mode
  isn't `off`, else `off`, so nobody stops hearing what they heard before.
- A page or app that sends no `buses` gets that same default. `anyOn` counts `buses` too.
- The Notifications tab's rows, in order: **Train alerts** (Off, All updates, Disruptions only),
  **Bus alerts** (Off, All updates), **Traffic alerts** (Off, All updates, Disruptions only; it was
  "Traffic alerts (roads and buses)"), **Newsfeed**, **Station lifts**, then New versions where
  there is one.
- The bot's `/sub` gets a Buses row (Off, All) between trains and traffic, and its table a
  `buses` column (added in `src/db.py` with the `ALTER TABLE` check, defaulting as above).

Notification text for buses: title "Bus diversion" for one message, "{n} bus updates" for more;
the body the messages, up to three, then "And {n} more bus update(s)."

## 4. One notification per kind

Kinds: `trains`, `buses`, `roads`, `lifts`, `newsfeed`.

- A device that sends `split: true` in its `PUT /api/push/devices/<id>` (the new app and the new
  page) is sent **one push per kind** that changed, each with `kind` in its payload:
  `{ type: 'service-alert', kind, title, body, url: '/#alerts' }`. Its title is that kind's own
  (the train one's, the traffic one's, the lifts one's, the newsfeed one's, as today when only
  one kind changed).
- A device without `split` (older apps and pages) is sent the one combined push it gets today,
  with no `kind`, bus messages included in it when its `buses` mode is `all`.
- FCM: `channel_id` is `alerts_<kind>` when there's a kind, else `alerts`; `tag` is
  `service-alert-<kind>`, else `service-alert`.
- The service worker (`sw.js`) shows a push with a kind under the tag `service-alert-<kind>`,
  so one kind doesn't replace another.

## 5. Android's categories

`Notifications.java` makes five channels, in a channel group **Service alerts**
(`alerts_group`):

| Id | Name | About |
| --- | --- | --- |
| `alerts_trains` | Trains | Train disruptions and service changes, as you chose in Service Alerts |
| `alerts_buses` | Buses | Bus diversions and skipped stops |
| `alerts_roads` | Roads | Traffic incidents |
| `alerts_lifts` | Station lifts | Station lifts going out of service and working again |
| `alerts_newsfeed` | Newsfeed | News and notices from LTA and the bus and train operators |

All at the old channel's importance (default). The old `alerts` channel is deleted once these
exist. The app resyncs with the server at once after the update (its sync key includes
`split`), so the server stops naming `alerts` for it. A push that comes while the app is in
front is shown on `alerts_<kind>` (or `alerts_trains` for one with no kind), with the same tag
rule. The names and descriptions are in all four languages' `strings.xml`.

The desktop app and the site's desktop watch have no categories: they show one notification per
kind, the same split.

## 6. Words (site keys, `main-site/i18n/*.json`, in all four languages)

| Key | English |
| --- | --- |
| `alerts.buses` | Buses |
| `alerts.busesOk` | No bus diversions or skipped stops reported. |
| `alerts.busesBlocking` | Incidents that can stop or reroute a bus |
| `alerts.busesBlockingNone` | No incidents that can stop or reroute a bus. |
| `alerts.busAlerts` | Bus alerts |
| `alerts.trafficAlerts` | Traffic alerts |
| `alerts.note.busesAll` | every bus diversion and skipped stop LTA announces |
