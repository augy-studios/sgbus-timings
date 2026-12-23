# SG Bus Timings in the terminal

`sgbus`, the command-line edition for Linux and Windows: everything the site and the Telegram
bot do that needs no screen. A stop's timings, search, a bus's route, the route planner, Navigate,
favourites, places, routines, service alerts, the weather and your calendar. It shares the
apps' version number, and goes on the same GitHub release.

It needs only Node.js 18 or newer, so it runs anywhere Node does: a server over SSH, a
Raspberry Pi, any distribution, Windows. On Windows, `sgbus.exe` has Node inside it, so it
needs nothing at all. No key, no account: the data is the site's own public `/api/*`.

The web app's terminal (Settings, or Ctrl+\`) and the Android and desktop app's have the same
commands, from the same file on the web (`main-site/js/sgbus-core.js`) and its Dart port in the
app (`flutter/lib/features/terminal/core.dart`). Only what a browser or a phone can't do is left
out there: `update`, `routine run` and `shell`.

## Install on Windows

**With winget** (Windows 10 and 11), which needs nothing else and keeps it up to date:

```powershell
winget install UwuApps.SGBus
winget upgrade UwuApps.SGBus     # a newer version, later
```

**Or by hand**: download `sgbus.exe` from the
[latest release](https://github.com/augy-studios/sgbus-timings/releases/latest), put it in a
folder on your PATH (such as `%LOCALAPPDATA%\Programs\sgbus`), and type `sgbus 84009` in
Command Prompt, PowerShell or Windows Terminal. `sgbus update` replaces it with a newer one.

**With Node.js already installed**: `sgbus-<version>-windows.zip` from the release is the
script and a `sgbus.cmd` to run it (its `README.txt` says how to put it on your PATH), about
80 KB rather than 80 MB. `sgbus update` replaces the script.

Ctrl+C on `sgbus.cmd` asks "Terminate batch job (Y/N)?", as cmd does for any batch file; Y. The
`.exe` doesn't. What you save is kept in `%APPDATA%\sgbus\config.json`, the stop list and the
prompt's history in `%LOCALAPPDATA%\sgbus\Cache\`.

**Routines** arrive as Windows notifications once Task Scheduler runs them every minute;
`sgbus routine add` prints the line that sets that up, once:

```powershell
schtasks /create /tn "SG Bus Timings routines" /sc minute /tr "conhost.exe --headless \"C:\path\to\sgbus.exe\" routine run --notify"
```

`conhost --headless` runs it without a window flashing up each minute. The notifications come
from PowerShell, the one app any script on Windows may send them as.

How winget gets each new version (a pull request to Microsoft's winget-pkgs each release):
[windows/WINGET.md](windows/WINGET.md).

## Install on Linux

**Debian, Ubuntu, Mint, Raspberry Pi OS** (any architecture):

```bash
curl -LO https://github.com/augy-studios/sgbus-timings/releases/latest/download/sg-bus-timings-cli-2.4.8-all.deb
sudo apt install ./sg-bus-timings-cli-2.4.8-all.deb
```

Debian 12 and later and Ubuntu 24.04 and later have a new enough Node.js. On Ubuntu 22.04,
install Node.js 20 from [NodeSource](https://github.com/nodesource/distributions) first.

Or from the apt repository, once it's set up, so `apt upgrade` brings each new version:
add it as in `flutter/installers/linux/LINUX-BUILD.md` ("An apt repository"), then
`sudo apt install sgbus-timings-cli`.

**Anything else** (Fedora, Arch, a home folder without sudo): one file.

```bash
mkdir -p ~/.local/bin
curl -Lo ~/.local/bin/sgbus https://github.com/augy-studios/sgbus-timings/releases/latest/download/sgbus
chmod +x ~/.local/bin/sgbus
```

`sgbus update` gets a newer version: the single file replaces itself, and the `.deb` says
which to download.

## Use

`sgbus` on its own opens a prompt of its own, `sgbus>`, where each command goes without
`sgbus` in front (`84009`, `nav home work`, `favs`), with history kept between sessions in
`~/.cache/sgbus/history`, Tab to finish a command or a place, and `exit` or Ctrl+D to leave.
Ctrl+C there stops a `-w` and goes back to the prompt. `sgbus shell` opens it too, and reads
commands piped into it, a line each.

Or one command at a time:

```text
sgbus 84009                      Bedok Int's timings
sgbus 84009 174,175              just those buses; sgbus 84009 '22*' every bus starting 22
sgbus 84009 -w                   on screen, refreshed every 30 seconds (-w 15 for 15)
sgbus bedok int                  find a stop by name or road; sgbus 'Bedok MRT' a station's
sgbus 519599                     the stops nearest a postal code
sgbus trains tampines            a station's next trains, every line; sgbus trains EW2 by code
sgbus 22                         bus 22's route; sgbus bus 9 --from 84031 from a stop on
sgbus route 84009 66009          the route planner, bus only; --show 1 for a journey's steps
sgbus nav "Bedok Mall" home      Navigate, bus and train; --way 2 for another way's steps, --via gym for a stop on the way, --sort walk
sgbus nav home work --arrive 9am --day tomorrow
sgbus favs                       every favourite stop's timings
sgbus alerts                     train disruptions, bus diversions, station lifts out and traffic incidents
sgbus weather                    today's weather, PSI and PM2.5
sgbus help                       the rest
```

Saving: `sgbus fav add 84009`, `sgbus fav bus add 14`, `sgbus place set home 519599`, and
`--save` on a route or a nav (`sgbus routes`, `sgbus navs` list them; `sgbus routes 1` plans
the first).

**Routines**, your stop's buses at a time on the days you pick, as desktop notifications:

```bash
sgbus routine add 84009 07:45 --days weekdays --buses 14,60
systemctl --user enable --now sgbus-routines.timer     # once, from the .deb
```

Without systemd, or from the single file, run `sgbus routine run --notify` from cron every
minute. Notifications need `notify-send` (`libnotify-bin`); without it they're printed.

**Your calendar**: `sgbus calendar set <private iCal link>`, then `sgbus calendar` lists your
events with a location, and `sgbus calendar nav 1` plans the way to the first, arriving by
its start. The link goes to the site's `/api/calendar` to be read, as on the web, and isn't
kept there.

Journeys across the Causeway count time to clear immigration at both checkpoints, by the
time of day (15 minutes quiet, up to an hour at the rush), or your own:
`sgbus settings customs 30`. A routine's `--buses` can be a wildcard, `22*`.

`sgbus nav` sorts and prices its ways as the web app's Navigate does, with the site's own
`js/ways.js`: by `best` (each minute walked counts 1.5, your buses first), `fastest`, `walk`
(least walking) or `changes` (fewest), kept with `sgbus settings sort walk` or picked for one
go with `--sort`; each way tagged with what it's best at and its card fare by distance, for
`sgbus settings fare student` (adult, student, senior, workfare). Your buses are
`sgbus settings buses 228 69`, going anywhere, and a place's own,
`sgbus place buses home 228`, going there: a way on one is tagged ★ Your bus.

`--json` gives the data instead of the text, for scripts. `NO_COLOR=1` turns off colour.

What you save is kept in `~/.config/sgbus/config.json` (or `$XDG_CONFIG_HOME/sgbus/`), and the
stop and route lists in `~/.cache/sgbus/` for 12 hours. It doesn't sync with the apps or the
bot yet.

## Pick from a list

Every list is numbered: stops found by name, the stops near a place, a bus's route, the route
planner's journeys, Navigate's ways, your favourites, places, routines and calendar events.
Under one, in a terminal, a line lets you pick without typing anything from it:

```text
› 3. Blk 122 (72061)  ↑↓ then Enter, or its number · Esc
```

Up and Down move through the options, Enter picks, typing its number goes straight to it (two
digits quickly for 12), and Esc leaves the list. At the `sgbus>` prompt, typing a letter leaves
it too and starts your next command. A stop picked shows its timings; a stop on a bus's route,
that bus's timings there; a journey or a way, it step by step; a place, the stops near it; an
event, the way there.

Right after a list, its number on its own picks from it at the prompt (`3`), so `bus 2` is how
to ask for bus 2 then. `sgbus pick 3` picks from the last list shown, even from a one-off
command after `sgbus bedok`; without a terminal (a pipe, a script), a list just says so.

## How it's made

The commands themselves are `main-site/js/sgbus-core.js`, the same file the web app's
[sgbus terminal](../docs-site/content/web/terminal.md) runs, so the two say the same thing.
`sgbus.js` is what only a terminal has around them: the config file and the cache on disk,
colours, the `sgbus>` prompt and its history, `update`, and routines as notifications. It
runs the site's own code for the route planner, stop search with LTA's short forms,
stations, train line names and reading iCal (`main-site/js/when.js`, `network.js`,
`journeys.js`, `contractions.js`, `spelling.js`, `station-search.js`, `mrt-stations.js`, `calendar.js`) in
a sandbox standing in for a browser, so it finds what the web app finds. In this repository
it reads them from `main-site/js`, so `node cli/sgbus.js 84009` works as it is.

Text from the data (a stop's name, an alert, a calendar event's title) has its control
characters taken out before it's printed, so nothing but sgbus's own colours reaches your
terminal.

`node build.mjs` (from `cli/`) puts those scripts and the core inside one file and builds the Debian
package, an `ar` archive, and the Windows zip, both written in plain Node, so it builds on any
computer with Node:

| File | What |
|---|---|
| `release/<version>/sgbus` | The single file, for any Linux with Node.js 18 |
| `release/<version>/sg-bus-timings-cli-<version>-all.deb` | `/usr/bin/sgbus`, the routines' systemd user timer (`linux/`), bash completion, and the `md5sums`, `changelog.Debian.gz` and `copyright` Debian's policy asks for |
| `release/<version>/sgbus-<version>-windows.zip` | The single file as `sgbus.js`, with `sgbus.cmd` and a `README.txt` (`windows/`), for Windows with Node |

`node build-exe.mjs`, after it, builds `sgbus.exe`: Node's own `node.exe` for Windows x64, for the
version of Node running the build, downloaded from nodejs.org and checked against its
`SHASUMS256.txt`, with the single file put inside it as a
[single executable application](https://nodejs.org/api/single-executable-applications.html)
(with `postject`). It builds on Linux too, and needs the network. `node.exe`'s signature is taken
off first, since putting sgbus inside breaks it. It also writes winget's three manifests for the
version, with `sgbus.exe`'s SHA-256, into `release/<version>/winget/`. `sgbus.exe`, about 80 MB,
goes only on the release (`.gitignore`). The release workflow builds both and runs them on
Windows before attaching them (`.github/workflows/build-desktop.yml`, `cli-windows`).

Raise `version` in `package.json` with the apps' (the build refuses to run if it differs from
`flutter/pubspec.yaml`'s), build, and attach both files to the release (`release/README.md`).
`SGBUS_SITE=http://127.0.0.1:8766` points it at another copy of the site, such as
`docs-site/screenshots/serve.cjs`.
