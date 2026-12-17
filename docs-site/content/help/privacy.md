---
title: Privacy and your data
description: What the web app and the bot keep about you, where, and who else is involved.
---

SG Bus Timings needs very little about you, and keeps it as close to you as it
can. This page goes through it feature by feature. The privacy policy itself, which
Google Play links to, is at
[sgbus.uwuapps.org/privacy](https://sgbus.uwuapps.org/privacy).

## The web app

### Kept in your browser

Your favourites, your name and birthday, your [places](../web/places.md) (Home,
Work and the rest, with the buses and stops you prefer there), [Your trips](../web/trips.md), your
[past searches](../web/past-searches.md), your calendar link or file, where
favourites pin, and your theme are saved in your browser's storage on your device.
They are not sent to SG Bus Timings' server, and there is no account. Clearing your
browsing data for the site deletes them.

Your trips keep where each trip started and ended, the buses and trains it used,
and how long you waited and rode. Past searches keep what you picked in a search
box: up to the last 50. Both stay in the browser, unless you copy them to another
device with [Sync](#sync).

### Your location

**Stops near me** uses your location inside your browser to measure how far
away each stop is. Your location is not sent anywhere.

In the Linux app, where the computer can't tell where it is by itself, the app
asks [BeaconDB](https://beacondb.net) where the Wi-Fi networks around it are:
their hardware addresses and signal strengths go to BeaconDB, never their names,
your location or anything else of yours. See
[The Windows, Mac and Linux app](../desktop/overview.md#location).

### What goes to the server

To show timings, the app asks its own server for the stop you opened, and the
server asks LTA DataMall. To search a postal code, the server looks it up with
OneMap. Neither request includes anything about you beyond what any website
sees, such as your IP address.

### Analytics

The web app and this guide use Google Analytics to count visits and see which
pages are used. It's a Google service that may set cookies; Google's own privacy
policy covers what it collects. The apps don't use it. The web app's
page-not-found page loads Google AdSense's script; no other page has ads.

### Sync

Sync uses a free public service from PeerJS to introduce your two devices. It
sees the sync code and both devices' IP addresses, and each device learns the
other's IP address. What you pick to copy (favourites, your name and birthday,
places with their preferred stops and buses, trips, past searches, routines, your
calendar's link and settings, your preferred buses among them)
travels directly between the two devices, encrypted, and never through that
service.

If the two devices cannot reach each other directly, the joining one tries a
relay run by Cloudflare. The relay carries the same encrypted connection:
Cloudflare sees both devices' IP addresses and how much passes, never what you
copy. The other device then sees Cloudflare's address, not yours. A relay is only
used when the direct way fails, with short-lived keys from SG Bus Timings'
server.

Syncing with the Telegram bot is different: the bot can't connect to your
device directly, so what's copied either way passes through SG Bus Timings'
server. It's held there, in the same database as Service Alerts, for 10 minutes
at most from when you tap **Sync with the Telegram bot**, and deleted as soon as
either side ends the sync. Only your device, with a secret it makes up for that
sync, and the bot can read it. What you send to the bot is then kept in the
bot's own database, as anything you save in the bot is.

### Service alert notifications

Turning on notifications in the Service alerts card sends SG Bus Timings'
alerts server two things: your browser's push subscription, an address your
browser's push service (Google, Apple, Mozilla or Microsoft) gives the app for
delivering notifications to this device, and which updates you picked. Nothing
else: no name, no location, no favourites. The server also keeps a random ID
this device made up, so it can tell your device apart. It's stored in a database
run by Upstash for SG Bus Timings. Picking **Off** deletes all of it.

### Navigate

The places you type into **Navigate** are looked up by SG Bus Timings' server and
OneMap's search, and the two ends of a nav are sent to the server, which asks
OneMap's journey planner too. If you've picked
[stops you like to use](../web/places.md#stops-you-like-to-use-there) at a place
near either end, their codes go with the ends, so the planner can find a way
through one. Nothing about you goes with them. Saved navs stay
in your browser, like other favourites.

A Google Maps link you paste or share in is sent to the server, which opens a
short link with Google to find the full one, then reads the place from it.

### Share links

A link made with Navigate's **Share** is kept in a database run by Supabase for
SG Bus Timings, so its short address can find what it points to. A place or
directions link holds the places' names and points, the time and the way if you
picked them, and nothing about you; anyone with the link can open it. An end set
to **Your location** in a directions link isn't sent at all. Shared on its own as
**Share start** or **Share end**, it is: as the point where you were.

Sharing one of your [places](../web/places.md), such as Home, makes a place link
with its name and where it is; it doesn't expire. A trip shared from Your trips is
a directions link from where it started to where it ended, without when you took
it.

A **Share my ETA** link also holds the name from Settings, if you set one, where
you are, and when you should get there, updated every 10 seconds as you go. "Where
you are" is your location itself, from your last good GPS fix, so whoever has the
link can follow your dot on a map; it's sent only while you're sharing, and **Stop
sharing** stops it.
It's deleted three hours after its last update. The map on a link is drawn by
OneMap.

### Get Off Alert

On a trip, your live location is used in your browser to count the stops left,
and your phone's motion (its accelerometer) to tell walking from riding. Neither
leaves your device for that.
It never leaves your device, unless you share your ETA: then it's sent with it
(see [Share links](#share-links)).

If you've allowed notifications, the trip is also sent to SG Bus Timings' server
so it can send the alert while the site is in the background. That covers the
stops on the trip, the buses and trains it uses, how many stops along the trip
you've got, and the push subscription to send to, all under a random ID, and, if
you're sharing your ETA, that link and its name and destination, so the server can
keep it updated. Your location itself is never sent. The server deletes the trip when you end it, when
it's over, or a while after it should have been.

### Calendar

A [calendar](../web/calendar.md) linked by its private iCal link is read each time
the Calendar tab opens. Calendar services don't let a web page read a calendar
directly, so the link goes to SG Bus Timings' server, in the body of the request
rather than the address so request logs don't keep it, and the server fetches the
calendar and passes it straight back. It doesn't keep or log the link or the
calendar. An imported `.ics` file is read in your browser and never sent anywhere.

To place each event, its location (not its name or time) is searched for the way a
place typed into Navigate is. Which place each location matched is remembered in
your browser.

In the [Android app](../android/overview.md), **Use this phone's calendar** reads
your phone's own calendar instead, with Android's calendar permission, which it
asks for only when you choose it. The app reads the next two weeks' events with a
location each time the Calendar tab opens, and uses them there:
they aren't sent to SG Bus Timings' server or kept by the app. Locations are
looked up as above. Turn the permission off in Android's settings for the app,
or pick **Remove calendar**, to stop it.

### The live map

The [live map](../web/live-map.md) uses your location on your device to follow
you. To draw a walk, the two ends, where you are and where you're going (rounded
to about 10 m), go to SG Bus Timings' server, which asks OneMap's walking router,
or, if that's down, the one OpenStreetMap Germany runs. Nothing else about you
goes with them. The map itself comes from OpenStreetMap's or OneMap's servers,
which see your IP address and which part of the map you're looking at, like any
website's map.

The bigger offline map (Malaysia, Singapore and Brunei) is one file on GitHub, from
uwuMaps. The apps download it from GitHub, and the website through SG Bus Timings'
server. Either way, only the file is asked for, the same for everyone. Directions
open in Citymapper, Google Maps or Waze only when you pick one.

Spoken stops, if you turn them on, are said by your phone's voice. On the website,
some browsers' voices are online: they're sent the words said, such as "Next stop:
Orchard Station", and nothing else.

### The Android app

The [Android app](../android/overview.md) is an app of its own that asks the same
servers for the same things, so everything on this page applies to it the same
way. It keeps its own storage, not Chrome's. On its own it reads nothing about you.
It opens SimplyGo when you tap that button, and reads your calendar only as above.

The app from Google Play is updated by Google Play, from within the app: its update page asks
Google Play's in-app updates, which Google Play handles, so Google learns which version of the app
your phone has and sends the new one. After a few trips it may also show Google Play's own rating
card. Whether you rate, and what you rate, goes to Google under Google's privacy policy: the app
never learns it.

For Ask by voice, the app's shortcuts (Near me, Navigate, Alerts, Card value, Bus home, Bus to
work and your favourite stops, by name) are given to Google Play services on your phone, so Google
Assistant and Gemini can open them. Google keeps them in the phone's own index. When you ask, what
you say is handled by Google, as any request to the Assistant is, and the app is given only the
words it needs, such as a stop's name.

For Ask Gemini, on Android 16 and later, Gemini can ask the app for a stop's next buses, a
station's next trains, whether the trains are running, and your favourite stops (each one's code
and name). The app answers only what it's asked, and Gemini then has the answer under Google's
privacy policy. A stop or station named is searched for on our server, as one typed in the app is.

On a trip it keeps your location coming with the screen off, for the trip only: it
isn't sent anywhere the website wouldn't send it. The app from Google Play asks for
your location only while you use it, never **All the time**.

On Android 14 and later, the app is told when you take a screenshot of it, so it can offer to
share the page or report a bug. Android says only that one was taken: the app never sees the
screenshot or your photos. It draws its own picture of the page, which stays on the phone unless
you share it or send it with a [bug report](#bug-reports). **When you take a screenshot**, in
Settings' Trips and alerts, turns it off.

**Card value** reads the value, expiry and number of the card you hold to the
phone, shows them, and forgets them. Nothing is written to the card, and nothing
read is sent anywhere or kept.

**Notifications from the server** reach the app through Google's Firebase Cloud
Messaging rather than Web Push. The app gets a token from Google, and that token
is what's sent to SG Bus Timings' server in place of a browser's push
subscription, for the same purposes and kept the same way. Google carries each
notification to the phone.

### The Wear OS app

The Wear OS watch app is an app of its own, and keeps its own storage on your watch. It
reads nothing about you on its own.

**Your favourites** come from the Android app on your phone, over Wear OS's own link
between your phone and your own watch (Google's Wearable Data Layer). For each favourite
stop it gets the code, name and position, and keeps them on the watch. Nothing goes
through SG Bus Timings' server. Uninstalling the watch app deletes them.

**Your location** is asked for on the watch, as approximate location, and used there
only, to pick the favourite stop nearest you for the watch's screen, its tile and its
watch-face complication. It's never sent anywhere, not even to your phone.

**Timings** are fetched by the watch from SG Bus Timings' server with a stop's code,
exactly as the phone does. No location and no identifiers go with it, only what any
app sees, such as an IP address. The tile and the complication refresh this way about
every five minutes, and the watch's screen when you open it.

**A trip you follow on your phone** (the [Get Off Alert](#get-off-alert)) shows on the
watch too. The phone sends the words of the trip's notification (such as "On a trip: 3
stops to Bedok Int"), its line name, the line's colour and how far along the progress
bar is, with a time, to your own watch over the same link. The watch keeps them only
while the trip lasts and deletes them when it ends. The alert's title and text are sent
to the watch as a message, and aren't kept. None of this goes to SG Bus Timings' server.
When the watch app is there, the phone's own alert isn't also copied to the watch.

**Buzz when it's near** watches one bus at one stop. While it's on, the watch asks SG
Bus Timings' server for that stop's timings about every 30 seconds, for an hour at most,
and shows a countdown. It stops when the bus is near, when you stop it, or after the
hour. Nothing about you goes with the requests.

The watch asks for these permissions: approximate location, notifications (for the trip
and the countdown), vibrate, internet and network state, and a foreground service of the
special-use kind, which keeps the countdown running. Each can be turned off in the
watch's settings.

### The desktop app

The [Windows, Mac and Linux app](../desktop/overview.md) is an app of its own, like the
Android app: it asks the same servers for the same things, so everything on this page
applies to it the same way, and it keeps its own storage on your computer. For
Service alerts it asks the server for the current alerts every minute while it runs,
the same request the alerts card makes, and shows what's new itself: nothing is sent
about you, and no push subscription is made. To look for a new version it reads a
small file from the app's releases on GitHub, which sees your IP address as any
download does. Its settings, widgets and screenshots stay on your computer.

The first time it opens after an update from the old desktop app (2.4.8 and before),
it reads what the old app kept on the computer and copies it into its own storage.
Nothing of it is sent anywhere.

### Weather

The weather button asks SG Bus Timings' server for Singapore's forecast and air
quality, from Open-Meteo and NEA (data.gov.sg). Nothing about you is sent; the
forecast is the same for everyone.

### Directions

The **Directions** button on a stop's timings opens the live map (see
[The live map](#the-live-map)), Citymapper or Google Maps, with the stop as the
destination. Once you're in one of them, its own privacy policy applies. Driving
offers Waze the same way, with Waze's own policy.

### Team runs

A [team run](../web/easter-eggs.md#team-runs) you join shares, with everyone who has its code, the
name you give it, each ride you take (its line, bus and stops) and each trip you
finish with a ride on it: where it started and ended, and when. That's how every
member's phone works out the team's feats. It's kept in a database run by Supabase
for SG Bus Timings until 14 days after the team's last ride or trip. Leaving the
team stops adding more; to have what's there deleted sooner, email Augy with the
team's code.

### Bug reports

[Report a bug](../web/settings.md#report-a-bug) sends only what you type, and
the line it shows you before you send it: the app and its version, your device
and browser as they describe themselves, the window's size, the page you were on
and your language. It goes through SG Bus Timings' server to Augy on Telegram,
as a message, in the chats he's set it to go to. The server keeps no copy, only a count of how many come from one
connection an hour, to stop floods. Nothing is sent until you tap **Send**.

## The Telegram bot

### What the bot keeps

To work, the bot saves, against your Telegram chat:

- your favourite stops, buses and routes, and where they pin;
- your routines, and any routine, route or nav you are part way through setting up;
- your favourite navs, with the places at each end;
- the name you set, your birthday, your Home and Work places and any other
  places you've saved, with the buses and stops you prefer at each, and whether
  routine notifications are on;
- your calendar's private iCal link, if you've linked one with `/calendar`, and
  which of its events you've hidden. The bot reads the calendar with it each time
  you use `/calendar`, and keeps the events themselves nowhere. Which place each
  event's location matched is kept, without whose calendar it came from;
- whether you've subscribed to Service Alerts, and in which mode;
- what each button it has sent you does, so buttons keep working after a
  restart.

Telegram tells the bot your first name; it uses that to greet you unless you
set a different name.

### Your location and postal codes

A location you send is used to find the nearest stops and is not saved. The
buttons in the reply remember which stops they listed, so they keep working. A
postal code you send is looked up with OneMap to find the address.

### Removing your data

Remove favourites with `/unfavstop`, `/unfavbus` and the favourite buttons,
routines with `/routines`, Service Alerts with `/unsub`, favourite navs with
the star on their panel, your name with `/setname clear`, your birthday,
Home and Work with **Clear birthday**, **Clear home** and **Clear work** in
`/settings`, your other places with **Delete** in `/places`, and your calendar
link with **Remove calendar** in `/calendar`. To have everything about you deleted,
email Augy, who runs the bot, at
[augy@augystudios.com](mailto:augy@augystudios.com), with your Telegram username.

## Where the bus data comes from

All bus stops, routes and arrival times, train service alerts and traffic
incidents come from [LTA DataMall](https://datamall.lta.gov.sg/), the Land
Transport Authority's open data service. Postal code lookups use [OneMap](https://www.onemap.gov.sg/),
from the Singapore Land Authority.
