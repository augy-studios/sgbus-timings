# Setup: the first open's pages

Augy, 15 December 2026. A few full-screen pages that set the app up, one step at a time: for
someone new, and once for everyone on the first open of the next version. They replace the
first open's window (Simple, Normal or Advanced Super App: the site's `js/first-run.js`, the
app's `_FirstRun` in `tour.dart`) and the desktop's Make it yours window (`desktop/welcome.dart`).
The website, the Android app and the desktop app have them, in step, with the same words and
storage keys.

## When

- Shown once, where `sgbus_setup` isn't `done`: someone new, or anyone opening the first version
  with it. Finishing it or Skip sets `sgbus_setup` to `done`. It isn't synced: each device asks
  its own.
- In the first-run window's place and on its terms: before the welcome tour, not over a link that
  opened something else (a stop, a shared trip), not offline on the website, not during a trip.
  If it can't show now, it shows on the next open that it can.
- While it's showing or waiting (`sgbus_first_run` is `ask` until setup is done), nothing else
  pops up: the shake and screenshot questions, event offers, the coffee window and the update
  bar wait, as they wait for the first-run window now.
- Setup sets `sgbus_first_run` to `done` and `sgbus_first_run_again` to `1` as it ends, so the
  old window is never asked again. The welcome tour (Glance's) follows, as it follows the old
  window now.
- Someone who has used the app (an updater) gets the same steps with what they have now already
  picked, so Next through to the end changes nothing.
- Settings, Help and extras, has **Set up the app again** (`setup.again`), which opens it again,
  starting at step 1, with everything as it is now.

## The page

Full screen, in the app's theme (light, dark, Dynamic Colour or the brand colour), as in the
reference screenshots:

- **Top row:** a pill with the step, "2 / 6" (`setup.step`, `{n} / {total}`), filled with the
  brand colour; on the right, **Skip** (`tour.skip`), a text button that ends setup at once,
  keeping whatever's been picked so far.
- **Head:** the step's icon in a large tinted rounded square (about 100 by 100, corners about 28),
  the title, bold and centred, and a line under it, muted and centred. An optional step has an
  **Optional** tag (`setup.optional`) beside its title, a small rounded chip.
- **Body:** below the head, on a full-width panel a shade apart from the page, the step's
  choices, scrolling if they don't fit.
- **Bottom bar:** a round Back button with an arrow (not on step 1), the step dots in the middle
  (the current one a long pill, the rest small dots), and **Next** (`trip.next`) as a filled
  pill on the right; on the last step **Get started** (`setup.done`).
- Choices take effect as they're picked (the language, the theme, the colours), so the page
  shows them.
- Back, Android's Back and Esc go to the step before; on step 1 they do nothing (Skip ends it).
- Wide windows (the desktop, a wide browser) keep it to a centred column about 560 wide.
- The screen reader reads the step ("Step 2 of 6") and each choice's label and note.

## The steps

1. **App language** (`setup.lang.title`; line `setup.lang.sub`; icon: a globe).
   Radio rows: **System default** (`setup.lang.system`: the device's language), then English,
   中文, Bahasa Melayu and தமிழ், each in its own language, as the app's language picker has
   them. Picking one changes the app's language at once. Where that reloads the page or restarts
   the screen (the website reloads; Android may recreate the activity), setup comes back at the
   same step: keep the step under `sgbus_setup_step` while setup's open (the website's
   `sessionStorage`; the app's store) and clear it as setup ends.

2. **Theme** (`setup.theme.title`; line `setup.theme.sub`; icon: a palette).
   Radio rows, each with a note:
   - **System default** (`setup.theme.system`; note `setup.theme.systemNote`): the mode
     preference `phone`.
   - **Dark** (`theme.dark`; note `setup.theme.darkNote`).
   - **Light** (`theme.light`; no note).
   - **Time-based** (`theme.time`; note `setup.theme.timeNote`).

   Then, on Android 12 and later (the `phonecolours` feature), a switch row:
   **Dynamic Colour** (`theme.dynamicColour`; note `setup.theme.dynamicNote`). On means Material
   You with Colours set to Dynamic Colour (`AppLook.materialYou = true`, `youColours = 'phone'`);
   off means the UwU Apps theme (`materialYou = false`). On the desktop the same row is **Use
   system accent colour** (`desktop.theme.accent`, note `desktop.theme.accentNote`), as Make it
   yours had it. The website has no such row.

   With Dynamic Colour off (and always on the website), **Brand colour** (`theme.brand`), as a
   section label in the brand colour, then the brand colours as cards in a row that scrolls
   sideways: about 120 by 140, rounded, each tinted in its colour, with its name (Classic, Really
   really light green, Not green 1 to 5, and an event's colours only where they can be picked
   now); the picked one outlined in the brand colour. Locked colours aren't shown.

   In the desktop app, where a mouse wheel can't scroll a row sideways, they're a list down the
   page instead: each row a button at least 56 high, rounded, with a round dot in its colour and
   its name, and the picked one outlined in the brand colour, with a tick.

3. **How much of the app?** (`setup.amount.title`; line `setup.amount.sub`; icon: a grid of
   apps). Radio rows, as the first-run window has them, with their notes:
   **Simple (Lite)** (`html.minimal`), **Normal** (`html.standard`), **Advanced Super App**
   (`html.full_2`), which do what they do now (`js/first-run.js`'s minimal, standard, full; the
   app's `_askFirstRun`). Someone new has Normal picked. Someone who's used the app has a fourth,
   first and picked: **Keep my setup** (`setup.amount.keep`; note `setup.amount.keepNote`), which
   changes nothing. What's picked is applied as setup moves on from this step.

4. **Permissions** (`setup.perm.title`, Optional; line `setup.perm.sub`; icon: a shield with a
   tick). A row for each the device has, each with an **Allow** button (`setup.perm.allow`) that
   asks the device; once given, the button is a tick and **Allowed** (`setup.perm.allowed`);
   refused, the note says `setup.perm.denied`.
   - **Location** (`setup.perm.location`; note `setup.perm.locationNote`): the website's
     geolocation, the app's location permission (only while in use: the background permission
     stays asked on the first trip, as now).
   - **Notifications** (`alerts.tab.notifications`; note `setup.perm.notificationsNote`): the
     browser's notification permission where it has one, Android 13 and later's, the desktop's
     where it asks.
   - The desktop also has **Start when I sign in** (from Make it yours) here, as a switch.
   Rows the device doesn't have (no Notification API, nothing to ask) aren't shown; with none,
   the step is left out and the count goes down.

5. **Home and Work** (`setup.places.title`, Optional; line `setup.places.sub`; icon: a house).
   Two rows, **Home** (`places.home`) and **Work** (`places.work`), each saying the place set, or
   **Not set** (`setup.places.none`), with **Set** (`setup.places.set`) or **Change**
   (`setup.places.change`), which opens the app's own place search for that place, as Places
   does, and saves it as Places does (`sgbus_home`, `sgbus_work`).

6. **About you** (`setup.you.title`, Optional; line `setup.you.sub`; icon: a cake).
   **Your name** (`sync.yourName`), a text box saved as the greeting's name is (`sgbus_name`),
   and **Birthday** (`settings.birthday`), the birthday picker Settings, You, has
   (`sgbus_birthday`).

## Words

New words, in all four languages (site's `main-site/i18n/*.json`, which the app copies):

| Key | English |
| --- | --- |
| `setup.step` | {n} / {total} |
| `setup.stepSpoken` | Step {n} of {total} |
| `setup.optional` | Optional |
| `setup.done` | Get started |
| `setup.again` | Set up the app again |
| `setup.againNote` | Language, theme, how much of the app, permissions, Home and Work, and you, one step at a time. |
| `setup.lang.title` | App language |
| `setup.lang.sub` | Use the app in your language. You can always change this later. |
| `setup.lang.system` | System default |
| `setup.theme.title` | Theme |
| `setup.theme.sub` | You can always change this later. |
| `setup.theme.system` | System default |
| `setup.theme.systemNote` | Light or dark, as your device is set. |
| `setup.theme.darkNote` | Easier on the eyes at night, and on the battery. |
| `setup.theme.timeNote` | Light by day, dark by night. |
| `setup.theme.dynamicNote` | The app's colours from your wallpaper, as Android's own apps have them. |
| `setup.amount.title` | How much of the app? |
| `setup.amount.sub` | Everything, most of it, or just the essentials. You can change this later in Settings, Edge Tray buttons. |
| `setup.amount.keep` | Keep my setup |
| `setup.amount.keepNote` | Your pages and Edge Tray buttons as they are now. |
| `setup.perm.title` | Permissions |
| `setup.perm.sub` | Allow what you'd like the app to use. You can change these later in your device's settings. |
| `setup.perm.location` | Location |
| `setup.perm.locationNote` | Stops near you, Navigate from where you are, and following your trip for the Get Off Alert. |
| `setup.perm.notificationsNote` | The Get Off Alert, Service alerts and reminders. |
| `setup.perm.allow` | Allow |
| `setup.perm.allowed` | Allowed |
| `setup.perm.denied` | Not allowed. You can turn it on in your device's settings. |
| `setup.places.title` | Home and Work |
| `setup.places.sub` | For Bus home, Navigate and Glance. You can set them later in Places. |
| `setup.places.none` | Not set |
| `setup.places.set` | Set |
| `setup.places.change` | Change |
| `setup.you.title` | About you |
| `setup.you.sub` | For a hello by name and confetti on your birthday. Kept on this device. |

`theme.dynamicColour` (Dynamic Colour) is the app's own word (`assets/i18n_app`). Everything
else is a word the site or the app already has.

## Checks

- Website: `scripts/setup-test.cjs` (Playwright): someone new sees step 1, each step's choices
  work and take effect, the language reload comes back to step 1, Skip and Get started set
  `sgbus_setup`, someone who's used the app has Keep my setup picked and Next to the end changes
  nothing, it isn't shown over a link, and `first-run`'s checks still pass or move here.
- App: `test/setup_test.dart`: the same, and the desktop's column and Start when I sign in.
- Guide screenshots of each step: the website's and Android's (and the desktop's, as the
  desktop set is made).
