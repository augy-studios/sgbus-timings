// Every feature's way in: the Edge Tray's pages, and what each of the app's links and buttons
// opens (app/nav.dart's AppNav.open), so a link from anywhere lands the same way.
import 'dart:async';
import 'dart:math' as math;

import 'package:material_ui/material_ui.dart';

import '../data/geo.dart';
import '../data/when.dart';
import '../app/nav.dart';
import '../app/shell.dart';
import 'alerts/alerts.dart';
import '../i18n/i18n.dart';
import 'favs/favs_page.dart';
import 'glance/glance_page.dart';
import 'calendar/calendar.dart';
import 'coins/coins.dart';
import 'team/team.dart';
import 'reminders/reminders.dart';
import 'share/offline_share.dart';
import 'card/card.dart';
import 'share/shared.dart';
import 'misc/extras.dart';
import 'misc/misc.dart';
import 'sync/sync.dart';
import 'terminal/terminal.dart';
import 'tour/tour.dart';
import '../widgets/common.dart';
import 'map/live_map.dart';
import 'nav/doors.dart';
import 'nav/nav_page.dart';
import 'places/places_page.dart';
import 'planner/planner.dart';
import 'trips/trip.dart';
import 'trips/trip_change.dart';
import 'trips/trip_watch.dart';
import 'trips/trips_page.dart';
import '../data/stops.dart';
import 'settings/privacy_screen.dart';
import 'setup/setup.dart';
import 'settings/settings_screen.dart';
import 'settings/theme_screen.dart';
import 'timings/board_screen.dart';
import 'timings/campus_ui.dart';
import 'timings/trains_screen.dart';
import '../data/stations.dart';
import 'timings/bus_screen.dart';
import 'timings/flag_screen.dart';
import 'timings/make_it.dart';
import 'weather/weather.dart';
import 'timings/stop_screen.dart';
import 'timings/timings_page.dart';

/// The Edge Tray's pages, by id (app/pages.dart).
Map<String, Widget Function()> pages() => {
      'glance': () => const GlancePage(),
      'timings': () => const TimingsPage(),
      'favs': () => const TourTarget(id: 'favs.list', child: FavsPage()),
      'nav': () => const NavPage(),
      'alerts': () => const AlertsPage(),
      'trips': () => const TourTarget(id: 'trips.list', child: TripsPage()),
      'places': () => const TourTarget(id: 'places.list', child: PlacesPage()),
    };

/// The nearest bus stop to a place within [_nearStopM], or null.
const _nearStopM = 150.0;
String? stopNearPlace(NavEnd? place) {
  if (place == null || place.here) return null;
  String? best;
  var bestM = _nearStopM;
  for (final s in Stops.all) {
    if (s.lat == null || s.lng == null) continue;
    final m = metresBetween(place.lat, place.lng, s.lat!, s.lng!);
    if (m < bestM) {
      best = s.code;
      bestM = m;
    }
  }
  return best;
}

/// Navigate's tab changed: your two ends go with you where they can, as does the time. A stop stays
/// that stop, and a place becomes the bus stop at it or the nearest within 150 m. An end that can't
/// come leaves what that tab had.
void switchNavMode(String mode) {
  final n = NavState.I;
  final p = PlannerState.I;
  if (mode == 'bus') {
    final a = stopNearPlace(n.from), b = stopNearPlace(n.to);
    if (a == null && b == null && n.when == null) return;
    if (a != null) p.start = a;
    if (b != null) p.end = b;
    p.when = n.when;
    p.journey = null;
    unawaited(p.search());
  } else {
    NavEnd? placeOf(String? code) {
      final s = code == null ? null : Stops.of(code);
      return s?.lat == null ? null : NavEnd(Stops.nameOf(code!).isEmpty ? code : Stops.nameOf(code), s!.lat!, s.lng!);
    }

    final a = placeOf(p.start), b = placeOf(p.end);
    if (a == null && b == null && p.when == null) return;
    if (a != null) n.from = a;
    if (b != null) n.to = b;
    n.when = p.when;
    n.via = null;
    unawaited(n.run());
  }
}

void registerFeatures() {
  NavPage.switched = switchNavMode;
  NavPage.setPlace = (c, p) => editPlace(c, p);
  NavSwitch.setPlace = (c, p) => editPlace(c, p);
  LiveMap.register();
  AppNav.register('calendarSettings', (_) => CalendarSettings.open());
  hookDoors();
  registerCoins();
  TeamRun.register();
  Reminders.register();
  registerOfflineShare();
  registerCard();
  registerShared();
  Setup.register();
  registerMisc();
  registerExtras();
  SyncScreen.register();
  PrivacyScreen.register();
  TerminalScreen.register();
  registerCampus();
  AppNav.register('tours', (_) => AppNav.push(Builder(builder: (c) => SgScaffold(
        title: tr('settings.show_me_around', 'Show me around'),
        body: ListView(padding: const EdgeInsets.fromLTRB(16, 0, 16, 32), children: tourButtons(c)),
      )), name: 'tours'));
  WidgetsBinding.instance.addPostFrameCallback((_) => Tours.begin());
  NavPage.busOnly = () => const PlannerTab();
  AppNav.register('planner', (a) => openPlanner(start: a['start'] as String?, end: a['end'] as String?, when: a['when'] as dynamic));
  Shell.top
    ..clear()
    ..add(DisruptionBar.top)
    ..add(TripBar.top);
  Trip.I.resume();
  TripWatch.I.start();
  TripChange.register();
  // A trip still going: Start trip asks before ending it (Trip.okToStart). Opened by the trip's
  // Change destination, it's Go this way, and the trip goes there from here (Trip.changeTo).
  AppNav.register('startTrip', (a) async {
    final n = NavState.I;
    final changing = n.changingTrip;
    if (!changing && !await Trip.I.okToStart()) return;
    final t = tripFromNav(a['option'] as Map<String, dynamic>, n.plannedFrom ?? n.from, n.plannedTo ?? n.to);
    if (t == null) {
      AppNav.say(tr('nav.cantFollow', "This way can't be followed as a trip. Try another way."));
    } else if (changing) {
      Trip.I.changeTo(title: t.title, legs: t.legs, to: n.to?.here == false ? n.to!.toJson() : null, origin: navOrigin(a['option'] as Map<String, dynamic>), option: a['option'] as Map<String, dynamic>);
      n.forTrip = false;
      n.changed();
      unawaited(AppNav.push(const TripScreen(), name: 'trip'));
    } else {
      Trip.I.start(title: t.title, legs: t.legs, from: n.from?.here == false ? n.from!.toJson() : null, to: n.to?.here == false ? n.to!.toJson() : null, via: n.via?.toJson(), origin: navOrigin(a['option'] as Map<String, dynamic>));
    }
  });
  AppNav.register('startTripLegs', (a) async {
    if (!await Trip.I.okToStart()) return;
    final end = a['end'] as String;
    Trip.I.start(title: tr('trip.to', 'To {to}', {'to': Stops.nameOf(end)}), legs: tripFromLegs((a['legs'] as List).cast()), origin: plannerOrigin((a['legs'] as List).cast()));
  });
  AppNav.register('celebrationAgain', (_) => Celebration.open(tr('eggs.lines.text', 'You’ve ridden every MRT and LRT line.')));
  // Change destination, from the trip: Navigate from where you are, a recent fix or else where
  // the trip has you, To empty for the new place.
  AppNav.register('changeDest', (_) {
    final t = Trip.I;
    final l = t.current;
    if (l == null) return;
    if (t.here != null && When.nowMs() - t.lastFixAt < 120000) {
      openNavForTrip(NavEnd.parse('here')!);
      return;
    }
    final i = math.min(l.points.length - 1, t.pos.floor()), j = math.min(l.points.length - 1, i + 1);
    final f = t.pos - i;
    openNavForTrip(NavEnd(tr('trip.whereYouAre', 'Where you are'), l.points[i][0] + (l.points[j][0] - l.points[i][0]) * f, l.points[i][1] + (l.points[j][1] - l.points[i][1]) * f));
  });
  // Back to Navigate: the screen a trip was started from.
  AppNav.register('tripOrigin', (a) {
    final o = a['origin'] as Map;
    o['kind'] == 'route' ? reopenPlanner(o) : reopenNav(o);
  });
  Alerts.listen();
  Alerts.startBar();
  hookAlertsIntoStops();
  Alerts.resync();
  AppNav.register('alerts', (_) => AppNav.showPage('alerts'));
  GlancePage.weather = (_) => const WeatherButton();
  AppNav.register('home', (_) => AppNav.showPage('glance'));
  AppNav.register('settings', (a) => SettingsScreen.open(a['group'] as String?));
  AppNav.register('theme', (_) => ThemeScreen.open());
  MakeIt.hook();
  AppNav.register('board', (a) => BoardScreen.open(a['code'] as String));
  // A station's train times, by any of its codes ("EW2" or "EW2,DT32").
  AppNav.register('trains', (a) {
    final codes = '${a['codes'] ?? a['code'] ?? ''}'.split(',').where((c) => c.isNotEmpty).toList();
    final station = (Stations.all ?? const <Station>[]).where((s) => s.codes.any(codes.contains)).firstOrNull;
    if (station != null) TrainsScreen.open(station);
  });
  AppNav.register('flag', (a) => FlagScreen.open(a['no'] as String));
  AppNav.register('nav', (_) => AppNav.showPage('nav'));
  AppNav.register('navHash', (a) => openNav(
        from: NavEnd.parse(a['from'] as String?),
        to: NavEnd.parse(a['to'] as String?),
        via: NavEnd.parse(a['via'] as String?),
        when: a['when'] as dynamic,
      ));
  AppNav.register('navAt', (a) => openNav(
        from: a['from'] == 'here' ? NavEnd.parse('here') : NavEnd.from(a['from']),
        to: a['to'] == 'here' ? NavEnd.parse('here') : NavEnd.from(a['to']),
      ));
  AppNav.register('navSaved', (a) {
    final n = a['nav'] as Map;
    openNav(from: NavEnd.from(n['from']), to: NavEnd.from(n['to']), via: NavEnd.from(n['via']));
  });
  AppNav.register('stop', (a) => StopScreen.open(a['code'] as String, service: a['service'] as String?));
  AppNav.register('bus', (a) => BusScreen.open(a['no'] as String, fromStop: a['fromStop'] as String?, onward: a['onward'] == true, dir: a['dir'] as int?));
}

/// A note shown once the first screen is up.
void startupNote(String text) => AppNav.say(text);
