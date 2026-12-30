import 'package:material_ui/material_ui.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sgbus_timings/features/alerts/alerts.dart';
import 'package:sgbus_timings/features/favs/favs_page.dart';
import 'package:sgbus_timings/features/weather/weather.dart';
import 'package:sgbus_timings/features/glance/glance_page.dart';
import 'package:sgbus_timings/features/map/live_map.dart';
import 'package:sgbus_timings/features/map/map_hop.dart';
import 'package:sgbus_timings/features/misc/misc.dart';
import 'package:sgbus_timings/data/doors.dart';
import 'dart:convert';
import 'dart:io';
import 'package:sgbus_timings/features/nav/nav_page.dart';
import 'package:sgbus_timings/features/planner/planner.dart';
import 'package:sgbus_timings/features/trips/trip.dart';
import 'package:sgbus_timings/features/trips/trip_watch.dart';
import 'package:sgbus_timings/features/trips/trips_page.dart';
import 'package:sgbus_timings/app/nav.dart';
import 'package:sgbus_timings/app/shell.dart';
import 'package:sgbus_timings/data/network.dart';
import 'package:sgbus_timings/data/skips.dart';
import 'package:sgbus_timings/data/stops.dart';
import 'package:sgbus_timings/data/location.dart';
import 'package:sgbus_timings/data/store.dart';
import 'package:sgbus_timings/data/when.dart';
import 'package:sgbus_timings/features/settings/settings_screen.dart';
import 'package:sgbus_timings/features/misc/extras.dart';
import 'package:sgbus_timings/features/settings/theme_screen.dart';
import 'package:sgbus_timings/features/timings/bus_screen.dart';
import 'package:sgbus_timings/features/timings/stop_screen.dart';
import 'package:sgbus_timings/theme/theme.dart';
import 'package:sgbus_timings/features/timings/timings_page.dart';
import 'package:sgbus_timings/features/timings/trains_screen.dart';

import 'package:sgbus_timings/api/api.dart';
import 'package:sgbus_timings/widgets/fireworks.dart';
import 'package:sgbus_timings/widgets/snow.dart';

import 'harness.dart';

const _t = Timeout(Duration(minutes: 3));

/// Sam's phone, as the site's shots have it: a few saved stops and buses, Home and Work.
const sam = {
  'sgbus_name': 'Sam',
  'sgbus_favs_v2': '[{"code":"84009","name":"Bedok Int"},{"code":"84031","name":""},{"code":"03218","name":""}]',
  'sgbus_fav_buses': '["14","196"]',
  'sgbus_fav_stop_buses': '[{"code":"84031","service":"60"}]',
  'sgbus_home': '{"label":"Bedok Mall","lat":1.324736,"lng":103.929256}',
  'sgbus_work': '{"label":"One Raffles Place","lat":1.28435,"lng":103.851073}',
  'sgbus_fav_lists': '[{"id":"lwork","name":"Work","items":["stop:03218","bus:196"]}]',
};

void main() {
  setUpAll(loadFonts);

  testWidgets('stop', timeout: _t, (t) async {
    await t.runAsync(() => stillData(state: sam));
    await shot(t, 'stop', () => const StopScreen(code: '84009'));
    await shot(t, 'stop-usual', () => const StopScreen(code: '84009'), material: false);
    await shot(t, 'stop-dark', () => const StopScreen(code: '84009'), brightness: Brightness.dark);
  });

  testWidgets('pages', timeout: _t, (t) async {
    await t.runAsync(() => stillData(state: sam));
    GlancePage.weather = (_) => const WeatherButton();
    await shot(t, 'glance', () => onPage('glance', const GlancePage()));
    await shot(t, 'glance-usual', () => onPage('glance', const GlancePage()), material: false);
    await shot(t, 'timings', () => onPage('timings', const TimingsPage()));
    await shot(t, 'favs', () => onPage('favs', const FavsPage()));
    await shot(t, 'bus', () => const BusScreen(no: '14', fromStop: '84009'));
    await shot(t, 'alerts', () => onPage('alerts', const AlertsPage()));
    await shot(t, 'weather', () => const Scaffold(body: WeatherSheet()));
  });

  // Snow (widgets/snow.dart) over Glance on a December morning: the app mounts it over every
  // screen (app/app.dart); here it's over the page, as there.
  testWidgets('snow', timeout: _t, (t) async {
    await t.runAsync(() => stillData(state: {...sam, 'sgbus_snow': 'on'}));
    final december = DateTime.parse('2026-12-16T08:30:00+08:00');
    When.now = () => december;
    GlancePage.weather = (_) => const WeatherButton();
    await shot(t, 'snow', () => Stack(children: [onPage('glance', const GlancePage()), const Positioned.fill(child: Snow())]), then: (t) async {
      for (var i = 0; i < 40; i++) {
        await t.pump(const Duration(milliseconds: 100));
      }
    });
    await t.pumpWidget(const SizedBox.shrink());
  });

  // New Year fireworks (widgets/fireworks.dart) over Glance on New Year's Day morning, a show
  // caught as its first bursts open; mounted over the page, as the app does over every screen.
  testWidgets('fireworks', timeout: _t, (t) async {
    await t.runAsync(() => stillData(state: {...sam, 'sgbus_fireworks': 'on'}));
    final newYear = DateTime.parse('2027-01-01T09:30:00+08:00');
    When.now = () => newYear;
    GlancePage.weather = (_) => const WeatherButton();
    await shot(t, 'fireworks', () => Stack(children: [onPage('glance', const GlancePage()), const Positioned.fill(child: Fireworks())]), then: (t) async {
      for (var i = 0; i < 14; i++) {
        await t.pump(const Duration(milliseconds: 100));
      }
    });
    await t.pumpWidget(const SizedBox.shrink());
    for (var i = 0; i < 120; i++) {
      await t.pump(const Duration(milliseconds: 100));
    }
  });

  // Lunar New Year's fireworks (red and gold) over Glance on the first day, 6 February 2027.
  testWidgets('fireworks lny', timeout: _t, (t) async {
    await t.runAsync(() => stillData(state: {...sam, 'sgbus_fireworks_lny': 'on'}));
    When.now = () => DateTime.parse('2027-02-06T09:30:00+08:00');
    GlancePage.weather = (_) => const WeatherButton();
    await shot(t, 'fireworks-lny', () => Stack(children: [onPage('glance', const GlancePage()), const Positioned.fill(child: Fireworks())]), brightness: Brightness.dark, then: (t) async {
      for (var i = 0; i < 22; i++) {
        await t.pump(const Duration(milliseconds: 100));
      }
    });
    await t.pumpWidget(const SizedBox.shrink());
    for (var i = 0; i < 120; i++) {
      await t.pump(const Duration(milliseconds: 100));
    }
  });

  // National Day's fireworks (red and white) over Glance on 9 August 2027.
  // Christmas Day (widgets/christmas.dart): the greeting with its tree and the Santa-hat icon, the snow falling.
  testWidgets('christmas', timeout: _t, (t) async {
    await t.runAsync(() => stillData(state: {...sam, 'sgbus_christmas': 'on', 'sgbus_snow': 'on'}));
    When.now = () => DateTime.parse('2026-12-25T09:30:00+08:00');
    GlancePage.weather = (_) => const WeatherButton();
    await shot(t, 'christmas', () => Stack(children: [onPage('glance', const GlancePage()), const Positioned.fill(child: Snow())]), then: (t) async {
      for (var i = 0; i < 40; i++) {
        await t.pump(const Duration(milliseconds: 100));
      }
    });
    await t.pumpWidget(const SizedBox.shrink());
  });

  // Deepavali's fireworks (gold and saffron) over Glance on 8 November 2026, the diya icon by the greeting.
  testWidgets('diwali', timeout: _t, (t) async {
    await t.runAsync(() => stillData(state: {...sam, 'sgbus_fireworks_diwali': 'on'}));
    When.now = () => DateTime.parse('2026-11-08T09:30:00+08:00');
    GlancePage.weather = (_) => const WeatherButton();
    await shot(t, 'diwali', () => Stack(children: [onPage('glance', const GlancePage()), const Positioned.fill(child: Fireworks())]), brightness: Brightness.dark, then: (t) async {
      for (var i = 0; i < 22; i++) {
        await t.pump(const Duration(milliseconds: 100));
      }
    });
    await t.pumpWidget(const SizedBox.shrink());
    for (var i = 0; i < 120; i++) {
      await t.pump(const Duration(milliseconds: 100));
    }
  });

  testWidgets('fireworks ndp', timeout: _t, (t) async {
    await t.runAsync(() => stillData(state: {...sam, 'sgbus_fireworks_ndp': 'on'}));
    When.now = () => DateTime.parse('2027-08-09T09:30:00+08:00');
    GlancePage.weather = (_) => const WeatherButton();
    await shot(t, 'fireworks-ndp', () => Stack(children: [onPage('glance', const GlancePage()), const Positioned.fill(child: Fireworks())]), brightness: Brightness.dark, then: (t) async {
      for (var i = 0; i < 22; i++) {
        await t.pump(const Duration(milliseconds: 100));
      }
    });
    await t.pumpWidget(const SizedBox.shrink());
    for (var i = 0; i < 120; i++) {
      await t.pump(const Duration(milliseconds: 100));
    }
  });

  // Service alerts' Buses tab: a bus message from LTA's train feed, made up, naming the stops being
  // skipped (docs/skipped-stops-spec.md), and the incidents that can stop or reroute a bus. Then the
  // same stops on Explorer, one's card and its timings, and a trip whose bus skips where you'd get on.
  testWidgets('skipped stops', timeout: _t, (t) async {
    await t.runAsync(() => stillData(state: sam));
    const codes = ['28389', '28399', '28491', '28501', '28511', '28521'];
    const services = ['98', '99', '157', '185', '187', '198', '334', '502', '657'];
    const message = '30/10/2026 08:12-Bus services 98, 99, 157, 185, 187, 198, 334, 502 and 657 have been diverted due to an accident on Jurong East Avenue 1. '
        '6 bus stops skipped: BS 28389, BS 28399, BS 28491, BS 28501, BS 28511 & BS 28521.';
    final from = Stops.of('28389')!;
    Map<String, Object?> place(String c) => {'kind': 'stop', 'code': c, 'name': Stops.nameOf(c), 'lat': Stops.of(c)!.lat, 'lng': Stops.of(c)!.lng};
    List<String> run(String no, String a, String b) => [for (final d in BusNet.directions(no)) BusNet.runStops(no, d)]
        .where((r) => r.contains(a) && r.indexOf(b) > r.indexOf(a))
        .map((r) => r.sublist(r.indexOf(a), r.indexOf(b) + 1))
        .first;
    final other = run('49', '28389', '21609'), old = run('98', '28389', '21609');
    final plain = Api.fake!;
    Api.fake = (path) async {
      if (path.startsWith('service-alerts')) {
        return {
          ...await plain(path) as Map,
          'train': {'Status': 1, 'AffectedSegments': [], 'Message': [{'Content': message, 'CreatedDate': '2026-10-30 08:12:00'}]},
          'skips': [{'text': message, 'services': services, 'stops': codes}],
        };
      }
      // The harness's jam is in Bedok, nowhere near.
      if (path.startsWith('traffic')) throw Exception('none here');
      // The 49 still calls there, and goes the same way.
      if (path.startsWith('nav?')) {
        return {
          'options': [
            {'minutes': 4 + other.length * 2, 'mix': 'B', 'routes': ['49'], 'legs': [
              {'mode': 'bus', 'route': '49', 'minutes': other.length * 2, 'wait': 4, 'stops': other.length - 1, 'from': place(other.first), 'to': place(other.last),
                'path': [for (final c in other) BusNet.coordOf(c)], 'names': [for (final c in other) Stops.nameOf(c)], 'codes': other},
            ]},
          ],
          'others': {},
        };
      }
      return plain(path);
    };
    addTearDown(() {
      Api.fake = plain;
      Skips.take(const []);
    });
    await t.runAsync(() => Skips.load(force: true));
    await shot(t, 'alerts-buses', () => onPage('alerts', const AlertsPage()), then: (t) async {
      await t.tap(find.widgetWithText(ChoiceChip, 'Buses'));
    });
    Future<void> loaded(WidgetTester t) async {
      for (var i = 0; i < 10; i++) {
        await t.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 60)));
        await t.pump(const Duration(milliseconds: 120));
      }
    }

    Locate.fake = Fix(Stops.of('28091')!.lat!, Stops.of('28091')!.lng!, accuracy: 8);
    await shot(t, 'explorer-skipped', () => const LiveMap(MapMode.explore, showStops: codes), then: loaded);
    await shot(t, 'explorer-skipped-card', () => const LiveMap(MapMode.explore, startAt: MapPick.stop('28389')), then: loaded);
    Locate.fake = Fix(from.lat!, from.lng!, accuracy: 8);
    await shot(t, 'stop-skipped', () => const StopScreen(code: '28389'));
    // Waiting for the 98 there.
    if (want('trip-skipped')) {
      TripWatch.I.start();
      final leg = TripLeg(
          kind: 'bus', label: 'Bus 98', to: Stops.nameOf('21609'), points: [for (final c in old) BusNet.coordOf(c)!], names: [for (final c in old) Stops.nameOf(c)],
          minutes: old.length * 2, service: '98', board: '28389', alight: '21609', codes: old);
      await t.runAsync(() => Trip.I.start(title: 'To ${leg.to}', legs: [leg]));
      Trip.I.onFix(Fix(from.lat!, from.lng!, accuracy: 8));
      for (var i = 0; i < 20 && !TripWatch.I.notes().any((n) => n.action == 'Reroute'); i++) {
        await t.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 20)));
        await t.pump(const Duration(milliseconds: 1));
      }
      expect(TripWatch.I.notes().any((n) => n.action == 'Reroute'), isTrue, reason: 'another way found');
      await shot(t, 'trip-skipped', () => const TripScreen());
      await t.runAsync(() => Trip.I.stop(record: false));
    }
    Locate.fake = const Fix(1.324736, 103.929256, accuracy: 8);
  });

  // A station's train times (trains_screen.dart), from a station search: Tampines at STILL_AT.
  testWidgets('trains', timeout: _t, (t) async {
    await t.runAsync(() => stillData(state: sam));
    await shot(t, 'trains', () => const TrainsScreen(name: 'Tampines', codes: ['EW2', 'DT32']));
  });

  testWidgets('settings', timeout: _t, (t) async {
    await t.runAsync(() => stillData(state: {...sam, 'sgbus_colours_unlocked': '1', 'sgbus_eggs': '{"loop":1,"ktm":2}'}));
    await shot(t, 'theme', () => const ThemeScreen());
    await shot(t, 'theme-usual', () => const ThemeScreen(), material: false);
    await shot(t, 'theme-dark', () => const ThemeScreen(), brightness: Brightness.dark);
    AppLook.I.youColours = AppLook.gta6;
    await shot(t, 'theme-gta6', () => const ThemeScreen(), brightness: Brightness.dark);
    AppLook.I.youColours = AppLook.ikea;
    await shot(t, 'theme-ikea', () => const ThemeScreen(), brightness: Brightness.dark);
    AppLook.I.youColours = 'phone';
    AppLook.I.swatchId = AppLook.gta6;
    await shot(t, 'stop-gta6-usual', () => const StopScreen(code: '84009'), material: false, brightness: Brightness.dark);
    AppLook.I.swatchId = AppLook.ikea;
    await shot(t, 'stop-ikea-usual', () => const StopScreen(code: '84009'), material: false);
    await shot(t, 'stop-ikea-usual-dark', () => const StopScreen(code: '84009'), material: false, brightness: Brightness.dark);
    AppLook.I.swatchId = 'classic';
    await shot(t, 'gta6-offer', () => const Scaffold(body: Gta6Window()));
    await shot(t, 'ikea-offer', () => const Scaffold(body: IkeaWindow()));
    await shot(t, 'settings', () => const SettingsScreen());
    await shot(t, 'settings-pages', () => const SettingsGroup(group: 'pages'));
    await shot(t, 'settings-you', () => const SettingsGroup(group: 'you'));
    await shot(t, 'settings-seasons', () => const SettingsGroup(group: 'you'), size: const Size(412, 1300), then: (t) async {
      await t.scrollUntilVisible(find.text('Seasonal app icon'), 300, scrollable: find.byType(Scrollable).first);
      await settle(t);
    });
    await shot(t, 'settings-find', () => const SettingsScreen(), then: (t) async {
      await t.enterText(find.byType(TextField).first, 'alert');
      await settle(t);
    });
    await shot(t, 'bug', () => const BugReport());
    await shot(t, 'tray-wide', () => onPage('glance', const GlancePage()), size: const Size(900, 1200));
  });

  testWidgets('navigate', timeout: _t, (t) async {
    await t.runAsync(() => stillData(state: sam));
    final n = NavState.I;
    n.from = const NavEnd('Bedok Mall', 1.324736, 103.929256);
    n.to = const NavEnd('One Raffles Place', 1.28435, 103.851073);
    n.when = const WhenPick('leave', '2026-10-30T08:35');
    // Bus 9 a preferred bus (Settings), so the way on it is tagged Your bus and comes first.
    Store.I.put('sgbus_pref_buses', '["9"]');
    await t.runAsync(n.run);
    await t.runAsync(n.loadListLive);
    await shot(t, 'nav', () => onPage('nav', const NavPage()));
    Store.I.put('sgbus_pref_buses', null);
    await t.runAsync(() => n.open(n.options[1]));
    await shot(t, 'nav-way', () => onPage('nav', const NavPage()));
    NavPage.busOnly = () => const PlannerTab();
    Store.I.put('sgbus_nav_mode', 'bus');
    final p = PlannerState.I
      ..start = '84009'
      ..end = '53009';
    await t.runAsync(p.search);
    await shot(t, 'planner', () => onPage('nav', const NavPage()));
    Store.I.put('sgbus_nav_mode', null);
  });

  testWidgets('trip', timeout: _t, (t) async {
    await t.runAsync(() => stillData(state: sam));
    final n = NavState.I;
    n.from = const NavEnd('Bedok Mall', 1.324736, 103.929256);
    n.to = const NavEnd('One Raffles Place', 1.28435, 103.851073);
    n.when = null;
    await t.runAsync(n.run);
    // A way whose first ride is a bus of a few stops, with a ride after it: its bubbles apart.
    bool longBus(Map o) {
      final rides = (o['legs'] as List).cast<Map>().where((l) => l['mode'] != 'walk').toList();
      return rides.length > 1 && rides.first['mode'] == 'bus' && ((rides.first['stops'] as num?) ?? 0) >= 4;
    }
    final way = tripFromNav(n.options.firstWhere(longBus, orElse: () => n.options.firstWhere((o) => o['mix'] == 'BT')), n.from, n.to)!;
    await t.runAsync(() => Trip.I.start(title: way.title, legs: way.legs, from: n.from!.toJson(), to: n.to!.toJson()));
    // At the first stop of the way's first ride, waiting for it.
    while (!Trip.I.current!.ride) {
      Trip.I.step(1);
    }
    Trip.I.onFix(Fix(Trip.I.current!.points.first[0], Trip.I.current!.points.first[1], accuracy: 8));
    Shell.top
      ..clear()
      ..add(TripBar.top);
    // The main screen as the app has it, the bar above Glance (only the bar keeps clear of the
    // status bar).
    AppNav.page.value = 'glance';
    await shot(t, 'trip-bar', () => Shell(pages: {'glance': () => const GlancePage()}));
    await shot(t, 'trip', () => const TripScreen());
    // On the bus, four stops along: on the trip's map, you as a bus, the trip's pins, and the
    // bubble where you change to the next ride.
    Trip.I.boarded = true;
    Trip.I.pos = 4;
    final ride = Trip.I.current!.points;
    Locate.fake = Fix(ride[4][0], ride[4][1], accuracy: 8);
    await shot(t, 'map-trip', () => const LiveMap(MapMode.trip), then: (t) async {
      for (var i = 0; i < 6; i++) {
        await t.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 50)));
        await t.pump(const Duration(milliseconds: 100));
      }
      await t.tap(find.byTooltip('Show the whole route'));
    });
    // On the next ride, three stops along: the strip partway.
    Trip.I.step(1);
    Trip.I.boarded = true;
    Trip.I.pos = 3.4;
    await shot(t, 'trip-bar-riding', () => Shell(pages: {'glance': () => const GlancePage()}));
    Locate.fake = const Fix(1.324736, 103.929256, accuracy: 8);
    await t.runAsync(() => Trip.I.stop());
    await shot(t, 'trips', () => onPage('trips', const TripsPage()));
  });

  testWidgets('map', timeout: _t, (t) async {
    await t.runAsync(() async {
      await stillData(state: sam);
      await MrtDoors.load();
    });
    // Explorer round Bedok, the station's card open on its doors.
    await shot(t, 'explorer', () => const LiveMap(MapMode.explore), then: (t) async {
      for (var i = 0; i < 6; i++) {
        await t.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 50)));
        await t.pump(const Duration(milliseconds: 100));
      }
      openMapCard(const MapPick.station('Bedok', ['EW5'], 1.323935, 103.929995));
    });
    await shot(t, 'explorer-stop', () => const LiveMap(MapMode.explore), then: (t) async {
      for (var i = 0; i < 6; i++) {
        await t.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 50)));
        await t.pump(const Duration(milliseconds: 100));
      }
      openMapCard(const MapPick.stop('84031'));
    });
    // A bus's whole route, its buses on it, then a stop's card with that bus picked.
    Future<void> onItsWay(WidgetTester t) async {
      for (var i = 0; i < 20; i++) {
        await t.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 60)));
        await t.pump(const Duration(milliseconds: 120));
      }
    }

    // A bus every six stops or so, as they'd be spaced out, each coming to the stops ahead of it.
    final made = Api.fake!;
    Api.fake = (path) async {
      final u = Uri.parse('/$path');
      final all = await made(path);
      final no = u.queryParameters['service'];
      if (u.path != '/bus-arrivals' || no == null) return all;
      final code = u.queryParameters['stop']!;
      final run = BusNet.runStops(no, BusNet.directionAt(no, code) ?? 1);
      final at = run.indexOf(code);
      const loads = ['SEA', 'SDA', 'SEA', 'SEA', 'LSD', 'SEA', 'SDA'];
      final buses = [
        for (var i = 2, n = 0; i <= at; i += 5 + n % 3, n++) (i: i, load: loads[n % loads.length]),
      ].reversed.take(3).toList();
      Map<String, dynamic>? bus(int n) => n >= buses.length
          ? null
          : {
              'eta_ms': 30000 + (at - buses[n].i) * 110000, 'load': buses[n].load, 'wheelchair': true, 'deck': 'Double', 'rough': false,
              'lat': Stops.of(run[buses[n].i])!.lat, 'lng': Stops.of(run[buses[n].i])!.lng, 'origin': run.first, 'dest': run.last, 'visit': 1,
            };
      return {
        'busStopCode': code,
        'services': [
          {'serviceNo': no, 'operator': 'SBST', 'next': bus(0), 'next2': bus(1), 'next3': bus(2)},
        ],
      };
    };
    await shot(t, 'explorer-route', () => const LiveMap(MapMode.explore, route: (no: '14', dir: 1)), then: onItsWay);
    Locate.fake = Fix(Stops.of('96159')!.lat!, Stops.of('96159')!.lng!, accuracy: 8);
    await shot(t, 'explorer-route-card', () => const LiveMap(MapMode.explore), then: (t) async {
      await onItsWay(t);
      openMapCard(const MapPick.stop('96159'));
      await onItsWay(t);
      await t.tap(find.byKey(const ValueKey('mapCard.pill:38')));
      await onItsWay(t);
    });
    Api.fake = made;
    Locate.fake = const Fix(1.324736, 103.929256, accuracy: 8);
    // Walking to a stop, turn by turn.
    await shot(t, 'map-walk', () => const LiveMap(MapMode.walk, place: (lat: 1.32432719820227, lng: 103.93471220144858, label: 'Blk 27', code: '84049')),
        then: (t) async {
      for (var i = 0; i < 6; i++) {
        await t.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 50)));
        await t.pump(const Duration(milliseconds: 100));
      }
      // The whole walk at once, as Overview shows it.
      await t.tap(find.byTooltip('Show the whole route'));
    });
    // The traffic on bus 14's way out of Bedok.
    final way = jsonDecode(File('test/fixtures/traffic-way.json').readAsStringSync()) as Map;
    await shot(
      t,
      'map-traffic',
      () => LiveMap(MapMode.traffic,
          trafficPts: [for (final p in way['points'] as List) [(p[0] as num).toDouble(), (p[1] as num).toDouble()]],
          trafficNames: [for (final n in way['names'] as List) '$n'],
          trafficTitle: 'Bus 14 to Clementi Int'),
      then: (t) async {
        for (var i = 0; i < 6; i++) {
          await t.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 50)));
          await t.pump(const Duration(milliseconds: 100));
        }
      },
    );
    // 2.9.0: Explorer at Outram Park, its card with how crowded it is, a lift out and the arrows
    // round it to the stations next door (made up in the harness: /crowd, /crowd-forecast, /lifts).
    Locate.fake = const Fix(1.280685, 103.840241, accuracy: 8);
    MapHop.rail = jsonDecode(File('../main-site/data/rail.json').readAsStringSync()) as Map;
    await shot(t, 'explorer-outram', () => const LiveMap(MapMode.explore), then: (t) async {
      for (var i = 0; i < 6; i++) {
        await t.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 50)));
        await t.pump(const Duration(milliseconds: 100));
      }
      openMapCard(const MapPick.station('Outram Park', ['EW16', 'NE3', 'TE17'], 1.280685, 103.840241));
      for (var i = 0; i < 8; i++) {
        await t.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 80)));
        await t.pump(const Duration(milliseconds: 100));
      }
    });
    // Sungei Bedok, one of the three stations opened on 26 December 2026.
    Locate.fake = const Fix(1.320239, 103.956874, accuracy: 8);
    await shot(t, 'explorer-sungei-bedok', () => const LiveMap(MapMode.explore), then: (t) async {
      for (var i = 0; i < 6; i++) {
        await t.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 50)));
        await t.pump(const Duration(milliseconds: 100));
      }
      openMapCard(const MapPick.station('Sungei Bedok', ['DT37', 'TE31'], 1.320239, 103.956874));
      for (var i = 0; i < 8; i++) {
        await t.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 80)));
        await t.pump(const Duration(milliseconds: 100));
      }
    });
    Locate.fake = const Fix(1.324736, 103.929256, accuracy: 8);
  });
}
