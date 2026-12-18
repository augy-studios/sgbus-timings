---
title: Sync between devices
description: Copy your favourites, places, routines, calendar, settings, trips and past searches from one device to another, or with the Telegram bot, with a 6-letter code.
---

Your favourites, places, trips and the rest are kept on each device separately.
Sync copies them from one device to another, say from your phone to your laptop,
without an account. The two devices talk to each other directly, and what you
copy is never kept on a server. When they cannot reach each other directly, the
second device tries [a relay](#different-networks) instead. You can sync with the
[Telegram bot](#with-the-telegram-bot) too.

> [!NOTE]
> Two devices on the same wifi connect fastest. Different networks usually work
> too, through [a relay](#different-networks). If they will not connect, join the
> same wifi, or turn on a hotspot on one and join it from the other.

## On the first device: show a code

<figure>
<img src="/screenshots/web/sync-show-code.png" alt="Settings showing a 6-letter sync code in large type, a QR code and the link under it, the status Waiting for the other device, and New code and Stop buttons." width="420" height="411" loading="lazy">
<figcaption>The code, its QR code and its link, waiting for the other device.</figcaption>
</figure>

1. Open **Settings**, from the gear in the Edge Tray or by tapping the app's title.
2. Under **Sync with another device or Telegram**, tap
   **Show a code on this device**.
3. A 6-character code appears in large type, with a QR code and a link under
   it. Tap the code to copy the link.

The status reads "Waiting for the other device" until the second device joins.

## On the second device: enter it

<figure>
<img src="/screenshots/web/sync-enter-code.png" alt="Settings on the second device, with the code typed into the box and a Connect button beside it." width="420" height="197" loading="lazy">
<figcaption>Type the code from the first device and tap Connect.</figcaption>
</figure>

Do one of these:

- Scan the QR code with the second device's camera, and open the link.
- Open the link, if you sent it to yourself.
- Open **Settings**, type the code into
  **Or enter the other device's code**, and tap **Connect**.

Codes ignore capitals, spaces and dashes, so `bcd-fgh` works as well as
`BCDFGH`. The code never contains a vowel, a `0`, an `O`, a `1` or an `I`, so it
cannot be misread.

## Different networks

The second device tries the direct way first, for up to 15 seconds. If it cannot
reach the first device, the status says **Trying another route…** and it tries
once more, through a relay run by Cloudflare, for up to 20 seconds. Nothing for
you to do: it happens by itself.

<figure>
<img src="/screenshots/web/sync-another-route.png" alt="Settings on the second device while connecting, with the status Trying another route… and a Cancel button." width="414" height="93" loading="lazy">
<figcaption>The direct way did not work, so the second device is trying the relay.</figcaption>
</figure>

When it works, the status reads **Connected to the other device, through a
relay.** Import and Export work as usual.

<figure>
<img src="/screenshots/web/sync-relay.png" alt="Settings with the status Connected to the other device, through a relay, the Import and Export tabs, and the other device's bus stops, buses and a place ticked to import." width="414" height="607" loading="lazy">
<figcaption>Connected through the relay. Everything else is the same.</figcaption>
</figure>

- The relay only passes on the encrypted connection. It cannot read what you
  copy. See [Privacy](#privacy) for what Cloudflare can see.
- A code that needed the relay is remembered for that tab, so connecting again
  goes straight to the relay.
- The relay can be unavailable. Then the second device says it could not reach
  the other, as in the table below.

## Pick what to copy

<figure>
<img src="/screenshots/web/sync-pick.png" alt="Connected to the other device: Import and Export tabs, Select all ticked, and the other device's favourites listed with ticks, one marked Already here." width="420" height="639" loading="lazy">
<figcaption>Tick what to copy. Favourites this device already has are marked.</figcaption>
</figure>

Once connected, both devices show two tabs:

- **Import** lists the other device's favourites that this one does not have.
- **Export** lists this device's favourites that the other one does not have.
- **Order and icons**, where they differ, is your places' order and icons, and
  your lists'. Taking it puts this device's in the other's order, with the
  other's icons. A place or list that's new here brings its icon with it.
- **Your places' preferred stops** and **Your places' buses**, where they differ:
  taking one gives each place here the [stops](places.md#stops-you-like-to-use-there)
  or [buses](places.md#buses-you-like-to-take-there) the other device has for it.
  **Preferred buses** from [Settings](settings.md#settings) is under **Settings**,
  and replaces this device's list.

Above the list, a button for each kind of thing, such as **Bus stops**,
**Places** or **Routines**, with how many of it are on offer, shows just that
kind; **All** shows everything again. Tick the ones you want, or **Select all**
for the kind on show, then tap the button underneath to copy them. Ticks in
other kinds stay ticked, and their button is highlighted, so one tap copies
everything you ticked. The other device saves them straight away and says how
many were new.

Copying only ever adds, except where there's only one of a thing: your name, your
birthday, your calendar's link and each setting (see below). Nothing else is
removed or replaced on either device.

Besides favourite stops, buses, routes and navs, the lists hold:

- **You**: your name and birthday from Settings. Each is listed when the two
  devices have different ones, and copying it replaces the one on the device it's
  copied to.
- **Places**: Home, Work and your other [places](places.md). A device that
  already has a Home or Work keeps its own; a place already saved at the same
  spot isn't copied again.
- **Trips**: trips from [Your trips](trips.md) that the other device doesn't
  have, and its stats count them from then on.
- **Past searches**: the searches the other device doesn't have, each in its
  place by when it was searched, keeping the newest 50.
- **Routines** and **Last bus reminders**, between two phones with the
  [Android app](../android/reminders.md). Each phone runs its own, so a routine
  copied to both notifies on both.
- **uwuCoins**: this device's balance. Taking another device's, or the
  [Telegram bot's](../bot/coins.md#with-sync), adds it to yours; taken again
  later, it's added again.
- **Easter eggs and feats**: your [Easter eggs, feats and Prestige
  level](uwucoins.md#prestige), as one. Taking another device's keeps the higher
  level, with that device's eggs for the round, and every egg and feat from
  both. A feat you get this way isn't paid for twice. The bot keeps no eggs, so
  it isn't offered there.
- **Mini games' best scores**: your best in each of the [mini
  games](mini-games.md). Taking another device's keeps the higher best of each
  game, and takes nothing away. Coins won playing stay with the device's own
  uwuCoins. The bot has no games, so it isn't offered there.
- **Calendar**: your [calendar](calendar.md)'s link, replacing the calendar on
  the device it's copied to. A calendar imported from a file, or the phone's own
  calendar in the Android app, stays on its device.
- **Settings**: the ones you've changed from how they start, such as dark mode,
  the colour, where favourites pin, the Edge Tray's side and buttons, the Get Off
  Alert, Shake to refresh, Shake to report a bug, birthday confetti, snow, Christmas and the fireworks. Copying one changes that setting
  on the other device.

Only what the other device can keep is listed: a browser without the Android app
isn't offered routines.

<figure>
<img src="/screenshots/web/sync-eggs.png" alt="Settings connected to the other device, the Import tab listing two bus stops, two buses, a place and Easter eggs and feats: ★ Prestige 2, 4 of 9 Easter eggs, 3 of 9 feats, all ticked." width="414" height="684" loading="lazy">
<figcaption>The other device's Easter eggs and feats, with the rest.</figcaption>
</figure>

## Finish

<figure>
<img src="/screenshots/web/sync-finish.png" alt="Settings while connected, with New code and Stop buttons." width="420" height="355" loading="lazy">
<figcaption>Stop ends the sync; New code retires the code on screen.</figcaption>
</figure>

Tap **Stop** to end the sync, or just close Settings. Closing Settings ends it
too. **New code** retires the code on screen and shows a fresh one, so the old
code stops working.

## If it will not connect

<figure>
<img src="/screenshots/web/sync-wont-connect.png" alt="Settings after a failed connection, with a red dot and the message Nobody is showing that code. Check it and try again." width="420" height="224" loading="lazy">
<figcaption>What the app says when no device is showing the code you entered.</figcaption>
</figure>

| The app says | What to do |
|---|---|
| Could not reach the other device. Try joining the same wifi, or turn on a hotspot on one and join it from the other. Check the code is still the one on screen. | Neither the direct way nor the relay worked. Put both devices on the same wifi, or turn on a hotspot on one and join it from the other. Work, school, hotel and guest wifi can still block both routes; a hotspot gets round that. Check the code is still the one on screen. |
| Nobody is showing that code. Check it and try again. | The code was mistyped, or the first device has stopped or shown a new code. |
| Cannot reach the pairing service. Everything else still works. | The service that introduces the two devices is down or blocked. Try again later. |
| Could not load syncing. Check your connection. | This device is offline, or something is blocking the sync script. |
| This browser cannot make peer-to-peer connections. | Use an up-to-date Chrome, Edge, Firefox or Safari. |
| Lost the connection to the other device. Tap Connect to try again. | The connection was working and dropped, often because a screen locked. Tap **Connect**. |

> [!NOTE]
> Switching one device to mobile data is not a fix. It is no more reliable than
> the same wifi or a hotspot.

## With the Telegram bot

You can sync with the [Telegram bot](../bot/start.md) the same way, from any
network:

1. In **Settings**, under **Sync with another device or Telegram**, tap
   **Sync with the Telegram bot**. A code appears, with **Open the bot** and the
   command to send it, such as `/sync BX7K2P`.
2. Tap **Open the bot**, which opens the bot with the code filled in, then
   **Start**. Or send the bot the command yourself. On a computer, scan the QR
   code with your phone to open the bot there.
3. Once the bot says it's connected, **Import** lists what the bot has, and
   **Export** what this device has that the bot keeps. Tick and copy as between
   two devices; the bot says in the chat what it saved.

The bot keeps your name and birthday, favourite stops, buses, routes and navs,
places, routines, your calendar's link, and where favourites pin. It has no
trips, past searches or last bus reminders, and no other settings, so those
aren't offered.

The sync ends when you tap **Stop** or close Settings, when you send the bot
`/sync stop`, or after 10 minutes.

## Privacy

Syncing with the Telegram bot goes through this site's server, as the bot can't
connect to your device directly. What's copied is held there for 10 minutes at
most and deleted as soon as either side ends the sync. Only your device and the
bot can read it.

Between two devices, a free public service, run by PeerJS, introduces the two to each other.
It sees the code and both devices' IP addresses, and each device learns the
other's IP address. Your favourites go straight from one device to the other,
encrypted, and never through that service.

When the relay is used, the encrypted connection goes through Cloudflare's relay
instead. Cloudflare sees both devices' IP addresses and how much passes, never
what you copy. The other device then sees Cloudflare's address, not yours. Direct
connections still show each device the other's IP address.

Anyone with the code can connect while it is on screen, so do not share it beyond
your own devices. See [Privacy and your data](../help/privacy.md#sync).
