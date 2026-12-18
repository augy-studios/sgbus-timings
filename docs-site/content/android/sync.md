---
title: Sync between devices
description: Copy favourites, places, trips, routines and settings between the Android app and another device or the Telegram bot.
---

What you've saved is kept on each device separately. **Sync** copies it from one to another, without an account: the two devices talk directly, and
what you copy is never kept on a server. When they cannot reach each other directly, the app tries [a relay](#different-networks). Open it from [Settings](settings.md#sync).

<figure>
<img src="/screenshots/android/sync.png" alt="Sync: what it copies and how, Show a code on this device, a box to enter the other device's code with Connect, and Sync with the Telegram bot." width="412" height="892" loading="lazy">
<figcaption>Show a code on one device, and enter it on the other.</figcaption>
</figure>

> [!NOTE]
> Two devices on the same wifi connect fastest. Different networks usually work too, through [a relay](#different-networks). If they will not connect, join
> the same wifi, or turn on a hotspot on one and join it from the other.

## Connect the two

1. On one device, tap **Show a code on this device**. A code appears, with a QR code and a link. Tap the link to copy it.
2. On the other, scan the QR code with its camera, open the link, or type the code into **Or enter the other device's code** and tap **Connect**.

The other device can be another phone with the app, or the [website](../web/sync.md) in a browser. Closing Settings ends the sync.

## Different networks

The device that joins tries the direct way first, for up to 15 seconds. If it cannot reach the other device, the status says **Trying another route…** and it
tries once more, through a relay run by Cloudflare, for up to 20 seconds. Nothing for you to do: it happens by itself.

<figure>
<img src="/screenshots/android/sync-another-route.png" alt="Sync while connecting, with the status Trying another route… and a Cancel button." width="412" height="892" loading="lazy">
<figcaption>The direct way did not work, so the app is trying the relay.</figcaption>
</figure>

When it works, the status reads **Connected to the other device, through a relay.** Import and Export work as usual.

<figure>
<img src="/screenshots/android/sync-relay.png" alt="Sync with the status Connected to the other device, through a relay, a Disconnect button, and the Import tab listing the other device's bus stops and buses." width="412" height="892" loading="lazy">
<figcaption>Connected through the relay. Everything else is the same.</figcaption>
</figure>

- The relay only passes on the encrypted connection. It cannot read what you copy. Cloudflare sees both devices' IP addresses and how much passes, and the
  other device sees Cloudflare's address, not yours. Direct connections still show each device the other's IP address.
- A code that needed the relay is remembered until the app is closed, so connecting again goes straight to the relay.
- The app and the [website](../web/sync.md) use the same relay, so it works between a phone and a browser too.

## Pick what to copy

Once connected, both show two tabs:

- **Import** lists the other device's things.
- **Export** lists this device's.

Tick the ones you want, or **Select all**, then tap the button underneath. The other device saves them straight away and says how many were new.

Copying only ever adds, except where there's only one of a thing: your name, your birthday, your calendar's link and each setting, where taking the
other's replaces this one's. Nothing else is removed.

| Kind | What it copies |
|---|---|
| **You** | Your name and birthday |
| **Bus stops**, **Buses**, **Routes**, **Buses at stops**, **Lists**, **Navs** | Your [favourites](favourites.md) |
| **Places** | Home, Work and your other [places](places.md), and their [preferred stops](places.md#stops-you-like-to-use-there) and [buses](places.md#buses-you-like-to-take-there) |
| **Trips** | [Your trips](trips.md) the other device doesn't have |
| **Past searches** | [The searches](past-searches.md) the other device doesn't have |
| **Routines**, **Last bus reminders** | Your [reminders](reminders.md), between two phones with the app |
| **Calendar** | Your [calendar](calendar.md)'s link. The phone's own calendar stays on its phone |
| **Settings** | Each setting, such as your Edge Tray buttons and **Bus times** |
| **Easter eggs and feats** | Your [Easter eggs, feats and Prestige level](uwucoins.md#prestige). Taking them keeps the higher level and every egg and feat from both. A feat isn't paid for twice |
| **Mini games' best scores** | Your best in each of the [mini games](mini-games.md). Taking them keeps the higher best of each game |

Only what the other device can keep is listed: a browser has no routines, for example.

<figure>
<img src="/screenshots/android/sync-eggs.png" alt="Sync connected to the other device, its Import tab listing a bus stop and Easter eggs and feats: ★ Prestige 2, 4 of 9 Easter eggs, 3 of 9 feats." width="412" height="892" loading="lazy">
<figcaption>The other phone's Easter eggs and feats, to take.</figcaption>
</figure>

## With the Telegram bot

Tap **Sync with the Telegram bot**, then **Open the bot**, or send it the command shown. See [Sync with the web app](../bot/sync.md). With the bot, what you
sync passes through the site's server, kept for 10 minutes at most.

## If it won't connect

"Could not reach the other device" means neither the direct way nor the relay worked. Join the same wifi, or turn on a hotspot on one and join it from the
other. Work, school, hotel and guest wifi can still block both. Switching to mobile data is not a fix. Check the code is still the one on screen. See also
[If it will not connect](../web/sync.md#if-it-will-not-connect).

## Privacy

A free public service, run by PeerJS, introduces the two devices. It sees the code and both devices' IP addresses. What you copy goes straight from one to the
other, encrypted. When the relay is used, it goes through Cloudflare instead: Cloudflare sees both IP addresses and how much passes, never what you copy. See
[Privacy and your data](../help/privacy.md#sync).
