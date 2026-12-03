# Setup Guide

This covers registering the bot with BotFather, getting an LTA DataMall key,
and running the bot on a Debian VPS under `tmux`.

## 1. Create the bot with BotFather

1. Open a chat with [@BotFather](https://t.me/BotFather) on Telegram.
2. Send `/newbot` and follow the prompts:
   - Pick a display name (this is what users see, e.g. "SG Bus Timings").
   - Pick a username ending in `bot` (e.g. `sgbustimingsbot`). This is the
     `@username` used for inline mode.
3. BotFather replies with an API token that looks like
   `123456789:AAExampleTokenAbCdEfGhIjKlMnOpQrStUvW`. Save it, this goes in
   `BOT_TOKEN` in your `.env` file. Treat it like a password.

### About text and description

These show on the bot's profile page.

1. Send `/setabouttext` to BotFather, pick your bot, then send something
   short, e.g.:
   > Live Singapore bus arrival timings. Search a bus stop, find stops near
   > you, and save favourites.
2. Send `/setdescription` to BotFather, pick your bot, then send a longer
   blurb shown before a user first starts a chat, e.g.:
   > Get live bus arrival timings for any bus stop in Singapore. Type a bus
   > stop number or name to search, share your location to find nearby
   > stops, build a route between two stops to see which buses run it,
   > navigate anywhere by bus and train, get train and traffic alerts, or
   > save your regulars as favourites. Also works inline in any chat, just
   > type @yourbotusername followed by a bus stop.

### Bot profile picture (optional)

Send `/setuserpic` to BotFather, pick your bot, then upload an image.

### Commands list

Send `/setcommands` to BotFather, pick your bot, then paste:

```
start - about the bot and how to use it
nearme - find bus stops near your current location
favstops - view your favourite bus stops
unfavstop - remove favourite bus stops
addfavbus - add bus numbers to your favourites
favbuses - view your favourite buses
unfavbus - remove favourite buses
favouritepref - choose top or bottom pin position for favourites
route - build a route between two bus stops and see the buses that run it
myroutes - view your favourite routes
nav - get from any place to any other by bus and train
mynavs - view your favourite navs
trip - your trip right now, live
coins - your uwuCoins and the wheel
achievements - the feats, and how far along you are
team - start or join a team run, or see yours
alerts - train service alerts and traffic incidents right now
sub - get train service and traffic alerts, all or disruptions only
unsub - stop train service and traffic alerts
addroutine - set up a routine that sends bus stop timings on a schedule
routines - view, edit, or delete your routines
setname - set the name the bot calls you by
sethome - set your home, for the Home buttons in nav and route
setwork - set your work, for the Work buttons in nav and route
places - your home, work and other places: get there, share or change them
addplace - save a new place, with a name of your own
calendar - your calendar's events with a location, to plan the way there
settings - view and change your settings
privacy - the privacy policy: what's kept about you, and how to delete it
sync - sync with the web app or the Android app, by the code its Settings shows
done - finish whatever you're in the middle of
cancel - cancel the current operation
```

Note none of these mention the bot's own name, as requested. Users interact
with the bot by name only through Telegram's UI (chat title, `@username` in
inline mode), never through the command text itself.

### Enable inline mode

The bot supports inline queries (typing `@yourbotusername ...` in any chat),
which must be turned on explicitly:

1. Send `/setinline` to BotFather, pick your bot.
2. Send a short placeholder text shown in the input box before the user
   types anything, e.g.:
   ```
   Search a bus stop or leave blank for favourites
   ```

Inline results are marked `is_personal`, so each user only ever sees their
own favourites, never another user's.

### Privacy mode (group chats)

By default, Telegram's "privacy mode" stops a bot from seeing plain-text
messages in group chats that aren't a reply or a command. This bot's text
search relies on reading plain messages (a bus stop number or name typed
with no `/` prefix). This works out of the box in private one-on-one chats
with the bot.

If you want the same plain-text search to work when the bot is added to a
group, disable privacy mode:

1. Send `/setprivacy` to BotFather, pick your bot, choose **Disable**.

Only do this for groups you control the membership of, since a bot with
privacy mode disabled receives every message sent in the group, not just
ones addressed to it.

### Mini App

The web app opens inside Telegram as the bot's Mini App, from the menu button
beside the message box and from **Open web app** on `/start`. Neither needs
anything from BotFather.

**Menu button.** The bot sets it for everyone itself, every time it starts, to
**Open app** opening `MINI_APP_URL` (which defaults to `WEBAPP_URL`). So:

- to rename it, set `MINI_APP_MENU_TEXT` in `.env` and restart the bot;
- to put Telegram's command list back on the button, leave it set but blank
  (`MINI_APP_MENU_TEXT=`) and restart.

BotFather's own menu button setting (`/mybots`, pick your bot, **Bot Settings**,
**Menu Button**) works too, but the bot's next start puts it back to what `.env`
says.

**Main Mini App (optional).** This adds an **Open App** button to the bot's
profile and lets `t.me/yourbotusername?startapp=...` links open the Mini App at a
page from any chat. The bot only sends such links, for the **Live map** button on
stop timings, with `MINI_APP_LINKS=1`, so set this up before turning that on:

1. Send `/mybots` to BotFather, pick your bot, then **Bot Settings** and
   **Configure Mini App**.
2. Choose **Enable Mini App** and send the web app's address, the same as
   `MINI_APP_URL`, e.g. `https://sgbus.uwuapps.org/`. It must be `https`.
3. Open `https://t.me/yourbotusername?startapp=map-84009` on a phone: the Mini
   App should open on the live map, walking to stop 84009.
4. Set `MINI_APP_LINKS=1` in `.env` and restart the bot.

A `startapp` link's page is the web app's own `#...` address with `-` for `/` and
`_` for `,`, since that's all Telegram lets the link hold: `84009` opens a stop,
`84009_174` one bus at it, `bus-22` a bus's route, `map-84009` the live map,
`route-84009-75009` the route planner, and `alerts`, `near` and `nav` those pages.

## 2. Get Telegram API credentials (API_ID / API_HASH)

The bot talks to Telegram over MTProto (via the [Telethon](https://docs.telethon.dev/)
library) rather than only the plain Bot API, so it needs its own `api_id`/`api_hash`
pair in addition to the bot token above - this is a Telegram-wide requirement for
any MTProto client, not something specific to this bot.

1. Go to <https://my.telegram.org/apps> and log in with any Telegram account
   (it doesn't need to be related to the bot account).
2. Create an application (any name/platform is fine, e.g. "sgbus-timings-bot" / "Server").
3. Save the `api_id` and `api_hash` shown, these go in `API_ID` and `API_HASH`
   in your `.env` file. Treat `api_hash` like a password.

## 3. Get an LTA DataMall API key

1. Go to <https://datamall.lta.gov.sg/content/datamall/en/request-for-api.html>.
2. Register with an email address and request API access. The key is free
   and arrives by email, usually within a few minutes.
3. Save the key, this goes in `LTA_ACCOUNT_KEY` in your `.env` file.

## 4. Configure the bot

```bash
cd telegram-bot
cp .env.example .env
```

Edit `.env`:

```dotenv
BOT_TOKEN=123456789:AAExampleTokenAbCdEfGhIjKlMnOpQrStUvW
API_ID=12345678
API_HASH=your-api-hash-from-my.telegram.org
LTA_ACCOUNT_KEY=your-lta-account-key
DB_PATH=./data/bot.db
WEBAPP_URL=https://sgbus.uwuapps.org/
MINI_APP_URL=
MINI_APP_MENU_TEXT=Open app
MINI_APP_LINKS=0
DONATE_URL=https://donate.stripe.com/28o2akeAr3hv0DK6oo
GUIDE_URL=https://guide.sgbus.uwuapps.org/bot/start
BUS_STOPS_REFRESH_HOURS=24
SERVICE_ALERT_POLL_SECONDS=60
NAV_API_URL=
BOT_API_TOKEN=the-same-long-random-string-as-on-vercel
```

`MINI_APP_URL` is the web app as opened inside Telegram, from the menu button and
`/start`; it defaults to `WEBAPP_URL`. `MINI_APP_MENU_TEXT` is the menu button's
label, and `MINI_APP_LINKS=1` has the Live map buttons open the Mini App rather
than the browser, once the Main Mini App is set up ([Mini App](#mini-app) above).

`/nav` plans its journeys with the site's `/api/nav`, so the bot and the web app
always agree. `NAV_API_URL` defaults to `WEBAPP_URL`. `BOT_API_TOKEN` is a long
random string (e.g. from `openssl rand -hex 32`), set to the same value here and in
the site's Vercel project: without it, every chat's `/nav` shares the site's per-IP
limit of 30 a minute, since they all come from this one server. `/sync` needs it
too: the site's sync relay (`/api/sync`) only lets the bot in with it, and uses
the same Upstash Redis as Service Alerts, so that has to be set up on the site.

## 5. Install and run on a Debian 13 VPS

Python 3.10+ is required.

```bash
# System packages
sudo apt update
sudo apt install -y python3 python3-venv micro

# Get the code
git clone <this-repo-url> sgbus-timings
cd sgbus-timings/telegram-bot
cp .env.example .env
micro .env   # fill in BOT_TOKEN, API_ID, API_HASH, LTA_ACCOUNT_KEY and BOT_API_TOKEN; Ctrl+S saves, Ctrl+Q quits

# Install dependencies and start
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
python -m src.main
```

On first run, the bot downloads the full LTA bus stop list into
`data/bot.db` before it starts polling Telegram, which normally takes under
a minute. After that, it refreshes automatically every
`BUS_STOPS_REFRESH_HOURS` hours (tracked in SQLite, so a restart doesn't
force an unnecessary re-download). The first run also creates a Telethon
session file at `data/bot.session` - keep it alongside the database between
restarts.

## 6. Running under tmux

Since you're running this on a VPS without a process manager, `tmux` keeps
the bot running after you disconnect:

```bash
tmux new -s sgbus-bot
cd ~/sgbus-timings/telegram-bot
source .venv/bin/activate
python -m src.main
```

Detach with `Ctrl+b` then `d`. The bot keeps running in the background.

To check on it later:

```bash
tmux attach -t sgbus-bot
```

To stop it, attach to the session and press `Ctrl+c`, or kill the whole
session with:

```bash
tmux kill-session -t sgbus-bot
```

### Updating

```bash
tmux attach -t sgbus-bot
# Ctrl+c to stop the running bot
git pull
source .venv/bin/activate
pip install -r requirements.txt
python -m src.main
# Ctrl+b then d to detach again
```

New database columns are added by the bot itself as it starts (`src/db.py`); there's
nothing to run by hand. When a change adds a column to the bus service list, as the
update that brought `/nav`'s fares did, the bot empties the list and downloads it again
from LTA on that start, so the first minute or so after it may be slower.

## 7. Verifying it works

1. Open a chat with your bot on Telegram and send `/start`. You should see
   the about message with "Open web app" and "Donate" buttons. Tap "Open web
   app" and confirm the web app opens inside Telegram, and that the button
   beside the message box now reads **Open app** and opens it too (on a phone,
   restart Telegram if it still shows the command list; it can take a moment).
2. Type a bus stop number you know, e.g. `84009`, and confirm live timings
   come back.
3. Send `/nearme`, share your location, and confirm nearby stops appear as
   buttons.
4. Tap a stop's timings, then tap "Add favourite", then send `/favstops` and
   confirm it shows up. Confirm `/unfavstop` lists it as a removable button.
5. In any chat, type `@yourbotusername` followed by a bus stop number or
   name and confirm inline results appear.
6. Send `/addfavbus`, then a bus number you know serves a stop you tested
   above (e.g. `22`), then `/done`. Confirm `/favbuses` shows it, tapping it
   lists stops it serves, and that stop's timings are starred and pinned
   when you look it up directly. Confirm `/unfavbus` can remove it again.
7. Send `/favouritepref`, switch a pin position, and confirm it's reflected
   next time you view a stop or bus list. Confirm `/cancel` aborts an
   in-progress `/addfavbus` flow without treating further text as flow input.
8. Send `/setname Bob`, confirm `/setname` (no args) reports it back, then
   `/setname clear` to reset it.
9. Send `/settings` and confirm it lists your name, birthday, and
   notification status. Tap **Set name**, reply with a name, and confirm the
   view updates. Tap **Set birthday**, reply with a date like `1998-04-23`
   (also try alternate formats like `23/04/1998` or `Apr 23rd 1998`),
   confirm it's saved, then tap **Clear birthday** and confirm it's removed.
   Tap the notifications toggle and confirm it flips between
   enabled/disabled. Tap **💳 Fare type** and confirm it moves on from Adult to
   Student, Senior citizen or PwD and Workfare. Tap **🚌 Set preferred buses**,
   reply with `228, 69`, and confirm the view lists them; **🗑 Clear preferred
   buses** removes them.
10. Send `/addroutine`, answer the time/frequency/stop questions (try picking
   a favourite stop button as well as typing a search), tick a couple of buses
   on the grid and tap **Done**, and confirm the confirmation message matches.
   Try another with the buses typed as text, and one left on every bus. Send `/routines`, tap the routine, tap
   **Edit**, change one field, and confirm only that field changed. Tap
   **Delete** and confirm it's removed. Set a routine a minute or two in the
   future and confirm it fires once, with a time-of-day greeting using your
   `/setname` name (or Telegram first name if unset), showing only the buses
   it was set up with, and that **Refresh** keeps it narrowed to them.
11. Send `/route` and reply with a bus stop you know, then with a second one
   a bus reaches from the first. Confirm each answer arrives as a **new** panel
   and that the panel it replaced has lost its buttons. Confirm the finished
   panel lists the buses linking the two stops, four to a row, and that setting
   the same pair the other way round lists exactly the same buses. Tap a bus and
   confirm it opens the **start** stop's timings for just that service, with a
   **🔙 Back to route** button returning to the panel - check it's still there
   after tapping **Select Bus Number** and picking a different bus. Tap a setter
   button, reply with a different stop, and confirm only that end changed.
12. On a finished route, tap **⭐ Add favourite**, then send `/myroutes` and
   confirm it's listed as `Start → End`. Tap it, confirm the panel reopens with
   a **🔙 Back to favourite routes** button that returns to the list, and that
   **⭐ Remove favourite** takes it off again.
13. Send `/alerts` and confirm it shows train service status and a count of
   traffic incidents, with a **🔄 Refresh** button that updates it in place.
14. Send `/sub` and confirm the reply lists both kinds with two rows of buttons,
   **🚆** for trains and **🚧** for traffic. Tap **🚧 Off** and confirm the reply
   says traffic is off while trains stay on, then tap **🚆 Off** and confirm it
   says you're unsubscribed. `/settings` should show the choice. Send `/unsub`
   and confirm both stop.
15. Send `/nav`, reply with a place (e.g. `bugis`), tap one of the **Did you
   mean** buttons if they appear, then share your location or send a postal code
   for the end. Confirm the panel lists several ways, mixing buses and trains,
   each with a fare (`~S$1.86`) and what it's best at (⚡ Fastest, 🚶 Least
   walking, 🔁 Fewest changes), and that a way starting on a bus lists **🟢 Live**
   with the buses straight from its stop and 🟢 🟡 🔴 for how full each is. Tap
   **Fastest** under the ways and confirm they're sorted again with it ticked, and
   that the next `/nav` keeps it. In `/places`, open Home, tap **🚌 Buses to take
   here** and reply with a bus that serves it; then `/nav` to Home should tag the
   way on that bus **⭐ Your bus** and list it first under **Best**. Tapping a way
   opens it part by part with its fare and live timings for every bus straight to
   where each ride ends. Tap **⭐ Add favourite**, send `/mynavs`, and confirm it's
   listed and reopens. If `/nav` says it couldn't plan, check `NAV_API_URL` and
   that `https://sgbus.uwuapps.org/api/nav` answers.
16. In the Mini App, confirm Telegram's bar takes the web app's colour, and
   changes with it when you pick another theme or dark mode in Settings. Open a
   stop's **Directions** then **Live map**, and confirm Telegram's **Back** closes
   the map, and that swiping down moves the map rather than closing the app.
   Tap the donate button and confirm it opens in your browser rather than inside
   the Mini App. With `MINI_APP_LINKS=1`, tap **🧭 Directions** then
   **🧭 Live map** on any stop's timings, in a group or an inline message too,
   and confirm it opens the Mini App on the live map.
