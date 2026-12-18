---
title: The command line on Linux and Windows
description: sgbus, SG Bus Timings in a terminal on Linux or Windows: timings, search, routes, Navigate, favourites, routines, service alerts and the weather, on a desktop, a server or a Raspberry Pi.
---

**sgbus** is SG Bus Timings in a terminal, for Linux and Windows: everything the web app and the
[Telegram bot](../bot/start.md) do that doesn't need a screen. It works on a desktop, over
SSH on a server, or on a Raspberry Pi, and finds the same journeys as the web app, as it runs
the same route planner and search.

## Install it on Windows

On Windows 10 or 11, install it with winget, in Command Prompt, PowerShell or Windows Terminal:

```powershell
winget install UwuApps.SGBus
```

Then type `sgbus 84009`. It's one file, `sgbus.exe`, with everything it needs inside it. Later,
`winget upgrade UwuApps.SGBus` brings the newest version.

Without winget, download `sgbus.exe` from the
[latest release](https://github.com/augy-studios/sgbus-timings/releases/latest) and put it in a
folder on your PATH; `sgbus update` replaces it with a newer one. If you already have Node.js,
`sgbus-<version>-windows.zip` from the same page is the small version: unzip it and follow its
`README.txt`.

What you save is kept in `%APPDATA%\sgbus`. Routines arrive as Windows notifications once Task
Scheduler runs them every minute: `sgbus routine add` prints the one line to set that up.

## Install it on Linux

It needs Node.js 18 or newer. Debian 12 and later and Ubuntu 24.04 and later have it; on
Ubuntu 22.04, install Node.js 20 from [NodeSource](https://github.com/nodesource/distributions)
first.

**Debian, Ubuntu, Mint, Raspberry Pi OS**: download
`sg-bus-timings-cli-2.4.8-all.deb` from the
[latest release](https://github.com/augy-studios/sgbus-timings/releases/latest), then:

```bash
sudo apt install ./sg-bus-timings-cli-2.4.8-all.deb
```

Or add the app's apt repository, so `sudo apt upgrade` brings each new version:

```bash
sudo install -d -m 0755 /etc/apt/keyrings
curl -fsSL https://augy-studios.github.io/sgbus-timings/sgbus-timings.gpg | sudo tee /etc/apt/keyrings/sgbus-timings.gpg > /dev/null
echo "deb [signed-by=/etc/apt/keyrings/sgbus-timings.gpg] https://augy-studios.github.io/sgbus-timings stable main" | sudo tee /etc/apt/sources.list.d/sgbus-timings.list
sudo apt update
sudo apt install sgbus-timings-cli
```

**Any other Linux**, or without `sudo`: it's one file.

```bash
mkdir -p ~/.local/bin
curl -Lo ~/.local/bin/sgbus https://github.com/augy-studios/sgbus-timings/releases/latest/download/sgbus
chmod +x ~/.local/bin/sgbus
```

`sgbus help` lists everything, and `sgbus update` gets a newer version. `sgbus privacy`
gives the [privacy policy](https://sgbus.uwuapps.org/privacy)'s link.

## Its own prompt

<figure>
<img src="/screenshots/web/cli-prompt.png" alt="A terminal: sgbus on its own opens a prompt, sgbus>, with a welcome; at it, 84009 14,60 shows Bedok Int's 14 and 60, and nav home 84031 lists nine ways from Home to Bedok Stn Exit B with the first step by step; then exit." width="881" height="731" loading="lazy">
<figcaption>sgbus on its own: type each command without it, like a chat with the bot.</figcaption>
</figure>

Type `sgbus` on its own and it opens a prompt of its own, `sgbus>`, where each command
goes without `sgbus` in front: `84009`, `nav home work`, `favs`. Up and down bring back
what you typed before, even from last time, and Tab finishes a command or a place's
name. Ctrl+C stops timings kept on screen with `-w` and goes back to the prompt.
`help` lists the commands, and `exit` or Ctrl+D leaves. Everything below works there as
it does on its own line.

## Pick from a list

Every list is numbered: stops found by name, stops near a place, a bus's route, journeys and
ways, your favourites, places, routines and calendar events. Under one, a line lets you pick:
press Up and Down, then Enter, or type the option's number. Esc leaves the list, and at the
`sgbus>` prompt typing a letter leaves it and starts your next command.

Right after a list, its number on its own picks from it (`3`); to ask for bus 3 then, type
`bus 3`. `sgbus pick 3` picks from the last list shown, even in a new command.

<figure>
<img src="/screenshots/web/cli-pick.png" alt="A terminal: sgbus search 'bedok stn', then Bus stops, numbered 1 to 6, from 84031 Bedok Stn Exit B to 84539 Bedok Nth Stn Exit B, each with its road. Under them, in green, the picker's line: 3. Bedok Resvr Stn Exit A (84201), then, dimmed: up and down arrows then Enter, or its number, Esc." width="643" height="244" loading="lazy">
<figcaption>Down twice: the line under the list picks the third.</figcaption>
</figure>

## A stop's timings

<figure>
<img src="/screenshots/web/cli-timings.png" alt="A terminal: sgbus 84009 '22*' lists Bedok Int's buses starting 22, 222 starred as a favourite, each with its next three buses in green; then sgbus 66271 136 73 -d lists 73 out to Lor 6 Toa Payoh and back to Ang Mo Kio Int, and 136 to Ang Mo Kio Int and to Punggol Int, each way in its own colour, with the operator, decks, and first and last bus under each." width="619" height="427" loading="lazy">
<figcaption>A stop narrowed to the 22s, and a stop where buses go both ways.</figcaption>
</figure>

Type the stop's code: `sgbus 84009`. Each bus has its next three, coloured by how full they
are: green for seats, yellow for standing, red for little room. Your favourite buses are
starred and come first.

- **Some buses**: `sgbus 84009 174,175`, or `sgbus 84009 '22*'` for every bus starting with
  22, as in [the web app](search.md#a-few-buses-at-once).
- **More detail**: `-d` adds each bus's operator, its decks, and its first and last bus.
- **Keep them on screen**: `-w` refreshes them every 30 seconds, like a departures board.
  `-w 15` for every 15. Ctrl+C stops it.

Not sure of the code? `sgbus bedok int` finds a stop by name or road, with LTA's short forms
(`bukit batok` finds Bt Batok), `sgbus 'Bedok MRT'` lists the stops at a station (so do `sgbus 勿洛`, `sgbus wuluo` and `sgbus pitok`, which find it by its Chinese or Tamil name, or those in Latin letters, and the stops named after it), and
`sgbus 519599` the stops nearest a postal code. `sgbus 22` shows bus 22's route.
`sgbus trains tampines` (or `sgbus trains EW2`) lists a station's next trains on every line,
each way, as [the web app's train times](search.md#train-times-at-a-station) do.

## Getting somewhere

<figure>
<img src="/screenshots/web/cli-nav.png" alt="A terminal: sgbus nav home 'Bedok Mall' lists eleven ways from 1 Pasir Ris Close to Bedok Mall, quickest first, such as bus 12 then the East-West Line in about 31 minutes, then way 1 step by step: a walk to Opp Downtown East, bus 12 with its next three buses, a walk to Pasir Ris MRT Station, the East-West Line to Bedok, and the walk to Bedok Mall." width="709" height="528" loading="lazy">
<figcaption>Navigate from Home, with the first way step by step and its bus's live timings.</figcaption>
</figure>

`sgbus nav <from> <to>` is [Navigate](nav.md), by bus and train from anywhere to anywhere.
Either end can be an address, a building, a postal code, a station, a stop's code, or one of
your places by name, such as `home`. The first way comes step by step, with live timings for
its buses; `--way 3` shows the third instead. `--via gym` goes by a stop on the way, and with
`--save` it's saved with the stop, as Navigate's [Save nav](nav.md#save-it) does. A walk to or
from a station says which exit, the one nearest the walk's other end. A way whose bus is near
its last of the day, or whose train is one of the last three, says so in red under it.

The ways are [sorted as Navigate sorts them](nav.md#sort-the-ways), each with its tags and
roughly what it costs by card:

```text
1. 70 → DT → 228  09:00 → 09:44 · 2 changes · 266 m walk · ~S$1.86  ★ Your bus
4. 7 → 21  09:00 → 09:41 · 1 change · 144 m walk · ~S$1.82  Fastest
```

| Send | What it does |
|---|---|
| `--sort walk` | Sorts this nav by `best` (the default: each minute walked counts a minute and a half, your buses first), `fastest`, `walk` (least walking) or `changes` (fewest changes). |
| `sgbus settings sort fastest` | Keeps a sort for every nav. |
| `sgbus settings fare student` | The fare shown: `adult`, `student`, `senior` (or PwD) or `workfare`. |
| `sgbus settings buses 228 69` | Buses you'd rather take, going anywhere: a way on one is tagged ★ Your bus and comes first in `best`. `none` clears them. |
| `sgbus place buses home 228` | Buses you'd rather take to one place, counted when you're going to within 400 m of it. |
| `sgbus place stops home 84031` | Stops you'd rather use at one place: a way getting on or off at one, going from or to within 400 m of it, is tagged ★ Your stop. On its own, `sgbus place stops home` lists the stops within 400 m to pick from; `none` clears them. |

<figure>
<img src="/screenshots/web/cli-route.png" alt="A terminal: sgbus route 98101 95099 --show 1 notes the quickest buses leave from the stop across the road, lists five journeys such as 89 on its own in about 26 minutes, each getting off at SAF Ferry Ter, then the first step by step with bus 89's next buses and when you'd arrive." width="1037" height="488" loading="lazy">
<figcaption>The route planner, bus only, with the first journey step by step.</figcaption>
</figure>

`sgbus route <start> <end>` is the [route planner](route-planner.md), bus only, stop to
stop: the buses that run straight between them, or the quickest journeys with a change.
`--show 1` takes the first step by step.

For another time, add `--leave 08:30` or `--arrive 6pm`, and `--day tomorrow`, a weekday or a
date. `--save` keeps a route or a nav: `sgbus routes` and `sgbus navs` list them, and
`sgbus routes 1` plans the first again. With **Restricted areas** on (`sgbus settings
restricted on`), both can use the stops inside Changi Airport's cargo area and at MINDEF, as
in the web app's [Settings](settings.md).

Across the Causeway, both count time to clear immigration at the checkpoints, and show it as
a step, as [Navigate does](nav.md#across-the-causeway): by the time of day, or your own with
`sgbus settings customs 30` (15, 30, 45 or 60; `auto` goes back).

## Favourites, places and routines

<figure>
<img src="/screenshots/web/cli-saved.png" alt="A terminal: sgbus routines lists one, 07:45 on weekdays at Bedok Int for 14 and 60; then sgbus weather shows today's temperatures, the weather now, the chance of rain, PSI and PM2.5 by region, and the next few hours." width="922" height="305" loading="lazy">
<figcaption>A routine, and today's weather.</figcaption>
</figure>

| Command | What it does |
|---|---|
| `sgbus fav add 84009` | Saves a stop. `sgbus fav rm` removes it, `sgbus fav bus add 14` saves a bus. |
| `sgbus favs` | Every favourite stop's timings at once. `-w` keeps them on screen. |
| `sgbus place set home 519599` | Sets Home, Work, or a place of your own (`sgbus place set Gym 'Our Tampines Hub'`). `sgbus places` lists them. |
| `sgbus routine add 84009 07:45 --buses 14,60` | A [routine](../bot/routines.md): the stop's next buses at 7:45, on weekdays unless `--days` says otherwise (`weekends`, `daily`, `mon,wed,fri`). The stop can be any stop, by its code or part of its name, with a numbered list to pick from when several match. `--buses 22*` takes every bus starting 22. `sgbus routines` lists them; `sgbus routine edit 1 --time 08:00` changes one, and `--stop` moves it to another stop, keeping the buses that also call there. |
| `sgbus alerts` | Train disruptions and traffic incidents, as in [Service alerts](service-alerts.md). |
| `sgbus weather` | Today's weather, PSI and PM2.5, as the web app's [weather button](weather.md). |
| `sgbus calendar set <link>` | Links your [calendar](calendar.md) by its private iCal link. `sgbus calendar` lists your events with a place, and `sgbus calendar nav 1` plans the way to the first, to arrive by its start. |
| `sgbus settings` | Where favourites pin, Restricted areas, Immigration time (`customs`), and Navigate's sort, fare type and preferred buses (`sort`, `fare`, `buses`). |

Routines arrive as desktop notifications once their timer is on. From the `.deb`, once:

```bash
systemctl --user enable --now sgbus-routines.timer
```

From the single file, or without systemd, run `sgbus routine run --notify` from cron every
minute. Notifications need `notify-send` (`sudo apt install libnotify-bin`); without it,
they're printed.

What you save is kept on this computer, in `~/.config/sgbus/config.json`. It doesn't
[sync](sync.md) with your other devices or the bot yet.

> [!TIP]
> Add `--json` to a command for its data instead of the text, for your own scripts:
> `sgbus 84009 14 --json`. `NO_COLOR=1` turns the colours off.

## In the web app

The same commands work in the web app, with nothing to install: open the
[sgbus terminal](terminal.md) from Settings, with **Ctrl+`**, or by typing `sgbus`
in your browser's console, and type them at its `sgbus>` prompt. What it saves is
the web app's own: `fav add 84009` there is a favourite on Bus timings too.
The [Android and desktop app](../android/terminal.md) have the same commands too. Only
`update`, `routine run` and `shell` are the command line's own.
