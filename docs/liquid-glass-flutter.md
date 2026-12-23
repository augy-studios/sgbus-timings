# Liquid glass in the Flutter apps: feasibility

The Flutter apps are unchanged for now. The website has liquid glass
([liquid-glass-spec.md](liquid-glass-spec.md)). The apps could have it too.

## How

- `ImageFilter.shader`, used in a `BackdropFilter`, lets a fragment shader bend what is behind a widget.
- It works on Impeller alone. Check `ui.ImageFilter.isShaderFilterSupported`, and keep today's blur
  where it is false.
- The y axis is flipped on OpenGL ES, so the shader has to allow for that.

## What the app has now

The one `BackdropFilter` in `flutter/lib` is in `SgCard` (`widgets/common.dart`), a blur of 14, drawn
when the look has `glass` on. By the website's rule only bars, menus, dropdowns, sheets and dialogs
change. Cards become plain.

`SgCard` as a dropdown panel:

- the search suggestions, `features/timings/timings_page.dart`
- the recent searches, `widgets/recents_panel.dart`

`SgCard` as a content card (all under `features/`): alerts, calendar, coins, the glance page, nav,
places, planner, reminders, theme settings, sync, team, the trip screen, trips, and the timings
screens (stop, bus, trains, campus, stops near you).

No bar or dialog uses `SgCard`. `TripBar` (`features/trips/trip.dart`) is a solid `Material`, and
sheets go through `AppSheet` (`desktop/adaptive.dart`). Glass on those would be new work.

## Before building it

- Cost and testing on a mid-range Android phone come first.
- Platform views, such as native maps, may not be visible to a `BackdropFilter`. This needs testing.
