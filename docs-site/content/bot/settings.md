---
title: Settings
description: Set the name the bot calls you, your birthday, your home and work, whether routines are sent, and your fare type and preferred buses for /nav.
---

Send `/settings` to see everything the bot keeps for you, with buttons to
change it:

- **Name**: what the bot calls you, or "not set".
- **Birthday**: the date it has saved, or "not set".
- **Home** and **Work**: the places saved for them, or "not set".
- **Routine notifications**: Enabled or Disabled.
- **Bus times**: minutes and seconds, or clock time.
- **Fare type**: the fare `/nav` shows for each way.
- **Preferred buses**: the buses you'd rather take, or "none".
- **Service Alerts**: your choice for trains, buses and traffic, or Off. Change it with
  `/sub` and `/unsub`; see [Service Alerts](service-alerts.md).
- **Favourite buses** and **Favourite bus stops**: what you have saved, and
  whether each is pinned to the top or bottom.

## Your name

Tap **Set name** and reply with the name you would like, up to 64 characters.
Until you set one, the bot uses your Telegram first name.

`/setname` does the same in one go:

| Send | What happens |
|---|---|
| `/setname` | Tells you what the bot calls you now |
| `/setname Sam` | The bot calls you Sam |
| `/setname clear` | Back to your Telegram first name |

The name is used in [routine](routines.md) greetings and birthday wishes.

## Your birthday

Tap **Set birthday** and reply with the date, in nearly any common format:
`1998-04-23`, `23/04/1998`, `23 Apr 1998` or `Apr 23rd 1998`. If the bot cannot
read it, it asks again.

On your birthday, at 9 AM Singapore time, the bot sends you a happy birthday
message, every year. **Clear birthday** removes it.

## Home and Work

Tap **Set home** or **Set work**, or send `/sethome` or `/setwork`, then reply
with the place: an address, a building, a postal code, an MRT station, a bus
stop, a Google Maps link, GPS coordinates or a plus code, picked from the
suggestions if there are several. Or
tap **Send my location** to save where you are now, named Home or Work.

The `/nav` and `/route` panels ([Navigate](nav.md#home-work-and-your-places),
[Routes](routes.md#home-and-work)) then have **🏠 From home**, **💼 From work**, **🏠 To home** and **💼 To work**
buttons. **Clear home** and **Clear work** remove them.

Other places you go often, named as you like, are saved with `/addplace` and
listed with Home and Work in `/places`. See [Places with /places](places.md).

## Cycling

**🚲 I have a bike** says you have one with you: [/nav](nav.md) then also says
how long cycling there takes. **🚲 I don't have a bike** turns it off again. It
syncs with the web app's **Cycling** setting.

## Bus times

Bus timings show how long till each bus comes, such as `3m 20s`. **🕒 Show
clock times** shows the time each bus comes instead, such as `14:32`, and
**⏱ Show minutes and seconds** goes back. A stop's timings, the next buses in
[/nav](nav.md) and the buses on a route's journeys all follow it. It syncs with
the web app's **Bus times** setting.

## Routine notifications

On by default. **Disable notifications** pauses every routine without deleting
any of them; **Enable notifications** starts them again.

## Favourites

To change where favourites pin, use `/favouritepref`. See
[Favourites](favourites.md#top-or-bottom).

Tapping **Set name**, **Set birthday**, **Set home** or **Set work** waits for your reply. Send `/cancel` to
stop without changing anything.

## Fare type

**💳 Fare type** moves through **Adult** (the default), **Student**, **Senior citizen
or PwD** and **Workfare**, one a tap: the card fare [/nav](nav.md#live-buses-and-the-fare)
shows for each way, by its distance. It syncs with the web app's and the Android
app's **Fare type**.

## Preferred buses

Tap **🚌 Set preferred buses** and reply with their numbers, such as `228, 69`. A
way on one is tagged **⭐ Your bus** in [/nav](nav.md#sort-the-ways) and comes first
when sorting by **Best**, going anywhere. **🗑 Clear preferred buses** removes them.
For buses you'd rather take only to one place, such as home, add them to that place
in [/places](places.md#buses-to-take-there). They sync with the web app's and the
Android app's **Preferred buses**.
