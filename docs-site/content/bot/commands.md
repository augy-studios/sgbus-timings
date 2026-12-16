---
title: Command reference
description: Every command the bot understands, and what you can send it without one.
---

## Commands

| Command | What it does | More |
|---|---|---|
| `/start` | What the bot does, every command, and links to the web app and to donate | [Start the bot](start.md) |
| `/nearme` | Asks for your location, then lists the nearest stops | [Stops near you](nearby.md) |
| `/favstops` | Your favourite bus stops, as buttons | [Favourites](favourites.md#favourite-bus-stops) |
| `/unfavstop` | Remove favourite bus stops | [Favourites](favourites.md#favourite-bus-stops) |
| `/addfavbus` | Add bus numbers to your favourites; `/done` to finish | [Favourites](favourites.md#favourite-buses) |
| `/favbuses` | Your favourite buses; tap one for its stops | [Favourites](favourites.md#favourite-buses) |
| `/unfavbus` | Remove favourite buses | [Favourites](favourites.md#favourite-buses) |
| `/route` | Find the buses, or journeys, between two stops | [Routes and journeys](routes.md) |
| `/myroutes` | Your favourite routes | [Routes and journeys](routes.md#save-a-route) |
| `/nav` | Get from any place to any other by bus and train: sorted as you like, with fares and the buses you'd catch, live | [Navigate with /nav](nav.md) |
| `/mynavs` | Your favourite navs | [Navigate with /nav](nav.md#save-it) |
| `/trip` | The trip you're on, as its live card | [Live trips](trips.md) |
| `/coins` | Your uwuCoins, and the wheel | [uwuCoins](coins.md#spin-the-wheel) |
| `/achievements` | The feats, and how far along you are | [Achievements](coins.md#achievements) |
| `/team` | Start or join a team run, or see yours | [Team runs](coins.md#team-runs) |
| `/favouritepref` | Pin favourites to the top or bottom | [Favourites](favourites.md#top-or-bottom) |
| `/addroutine` | Set up timings sent to you on a schedule | [Routines](routines.md) |
| `/routines` | See, edit or delete your routines | [Routines](routines.md#see-change-or-delete-routines) |
| `/alerts` | Train disruptions and traffic incidents right now | [Service Alerts](service-alerts.md#see-whats-happening-now) |
| `/sub` | Get train, bus and traffic alerts, and the newsfeed and lifts: all, disruptions only, or off, for each | [Service Alerts](service-alerts.md) |
| `/unsub` | Stop Service Alerts | [Service Alerts](service-alerts.md#unsubscribe) |
| `/setname` | Set or clear the name the bot calls you | [Settings](settings.md#your-name) |
| `/sethome`, `/setwork` | Set your home or work, for the Home and Work buttons in `/nav` and `/route` | [Settings](settings.md#home-and-work) |
| `/places` | Home, Work and your own places: get there, share, rename, move or delete, and the buses you'd rather take there | [Places](places.md) |
| `/addplace` | Save a new place, with a name of your own | [Places](places.md#save-a-new-place) |
| `/calendar` | Your calendar's events with a location, each a button to plan the way there | [Calendar](calendar.md) |
| `/settings` | Your name, birthday, home, work, notifications, fare type, preferred buses and favourites | [Settings](settings.md) |
| `/sync` | Sync with the web app or the Android app, by the code its Settings shows; `/sync stop` ends it | [Sync with the web app](sync.md) |
| `/privacy` | The privacy policy's link; `/settings` has a **Privacy policy** button too | [Privacy and your data](../help/privacy.md) |
| `/done` | Finish what you are in the middle of | [Flows](flows.md#done) |
| `/cancel` | Stop what you are in the middle of | [Flows](flows.md#cancel) |

## Without a command

| Send | You get |
|---|---|
| A 5-digit stop code, such as `84009` | That stop's timings |
| A bus number, such as `22` | The stops on its route |
| Part of a stop's name or road, such as `bedok` | Matching stops |
| A 6-digit postal code, such as `519599` | Stops near that address |
| Your location | Stops near you |

## In any chat

Type `@sgbus_app` and a search to post timings into any chat. See
[Inline mode](inline.md).
