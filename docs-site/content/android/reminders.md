---
title: Reminders
description: Timings as you walk up to a stop, time to leave for an event, the offer to start a trip, your last bus and routines, with the Android app closed.
---

The app can tell you things with itself closed. Each is off until you turn it on, and asks for what it needs then.

## Timings near a stop

<figure>
<img src="/screenshots/android/near-stops.png" alt="Timings near a stop: your favourite stops Bedok Int, ticked, Bedok Stn Exit B and Prince Edward Rd Stn Exit 2, not, and a Save button." width="412" height="892" loading="lazy">
<figcaption>Pick which favourite stops to watch.</figcaption>
</figure>

Tap **Timings near a stop**, the ringing bell in the Edge Tray, tick some of your favourite stops, then **Save**. As you walk up to one, within about 120 m, a
quiet notification shows its next buses, refreshed every minute until you leave. It needs location **All the time**, as it's watched with the app closed. If it
isn't allowed, the screen says so, with **Open settings**.

Timings near a stop is in the app from GitHub, not the one from Google Play.

## Routines

<figure>
<img src="/screenshots/android/routines.png" alt="Routines: 07:45 on weekdays at Bedok Int for 14 and 60, and 18:30 on Saturday and Sunday at Tampines Int, each with a pencil and a cross, then Add a routine: Pick a stop, with a search box, the stops near you, such as Bedok Int 33 m away and Bedok Stn Exit B, and your recent ones." width="412" height="892" loading="lazy">
<figcaption>A stop's next buses as a notification, at a time you set.</figcaption>
</figure>

Tap **Routines**, the two arrows in the Edge Tray. It lists your routines, to change with the pencil or remove with the cross. Under **Add a routine**:

1. Pick a **Stop**. Search for any bus stop by its name or its 5-digit code, as in the main search, or pick one from the lists under the search box: **Near you**, the stops around you, nearest first with their distance (only when the app already has your location: it never asks for it here); **Recent**, the last eight stops you searched for, newest first; and **Favourites**. Tap one to pick it; the stop picked is named above the search box.
2. Under **Buses**, tick the ones you want from the stop's own list, or type them, or leave them all unticked for every bus. `22*` means every bus starting with 22.
3. Pick a time and the days, such as 7:45 on weekdays, then tap **Add**.

The pencil on a routine fills the same form in with it. Pick another stop there and the buses you had ticked stay ticked where they also call at the new stop; the rest are dropped.

At that time, a notification shows the stop's next buses; tap it for their timings. Like the [Telegram bot's routines](../bot/routines.md), but on your phone.

## Last bus reminders

On a stop's [timings](timings.md#first-and-last-bus), tap the bell by a bus's last bus time. You're reminded 20 minutes before its last bus there, every day it
runs. [Settings](settings.md#trips-and-alerts), **Trips and alerts**, lists them, to remove. Public holidays run Sunday's times, which the reminder doesn't know
about.

## Time to leave

In [Settings](settings.md#trips-and-alerts), **Trips and alerts**. For events in your phone's calendar with a place, a notification when it's time to set off by bus
and train to get there on time, with the way to go. It plans from where you are, or, when the phone won't say with the app closed, from Home in
[Places](places.md). The app from Google Play never has your location with the app closed, so it plans from Home then. With no Home saved and the phone not saying where you are, there's nowhere to plan from, so no notification comes, and Settings asks you to save
Home. It needs **Calendar**.

## "On a bus?"

In [Settings](settings.md#trips-and-alerts), **Trips and alerts**. When the phone notices you're riding and no trip is running, a quiet notification offers to start
one, for the [Get Off Alert](get-off-alert.md). It can't tell a bus from a car, so it only offers, at most once every two hours. It needs **Physical activity**.
It's in the app from GitHub, not the one from Google Play.

## If they don't show

If notifications are off for the app, the screens say so: turn them on in Android's settings for the app. Either button can be turned off in
[Settings](settings.md#pages-and-edge-tray), **Edge Tray buttons**.

## If they come late

<figure>
<img src="/screenshots/android/exact-alarms.png" alt="A window over Glance: Allow Alarms & reminders. Last bus, Time to leave and routines come on time to the minute with Alarms & reminders allowed. Without it, Android can hold them back. Android keeps this off until you turn it on. Then Not now and Open settings." width="412" height="892" loading="lazy">
<figcaption>The first time you turn one on, in the app from Google Play.</figcaption>
</figure>

In the app from Google Play, routines, last bus reminders and Time to leave come on time only if you allow **Alarms & reminders** for it. Without that they still come,
but Android can hold them back, by up to an hour or more when the phone's saving battery. Android keeps it off until you turn it on, so the
first time you turn on a last bus reminder, Time to leave or a routine, the app asks, once, with **Open settings** straight to **Alarms &
reminders**: turn on **Allow setting alarms and reminders** there. After that, Routines and Settings say so while it's off, with **Allow**.
