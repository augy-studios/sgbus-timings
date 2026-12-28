// The guide's Android section's screenshots beyond shots_test.dart's: the sheets and the screens
// that need the phone's own parts (NFC, the camera, reminders), with Native.fake standing in for
// them, so each shows what a phone with them shows.
import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sgbus_timings/data/lifts.dart';
import 'package:sgbus_timings/data/places.dart';
import 'package:sgbus_timings/data/rewards.dart';
import 'package:sgbus_timings/features/trips/live_updates.dart';
import 'package:sgbus_timings/features/nav/ways.dart';
import 'package:sgbus_timings/api/api.dart';
import 'package:sgbus_timings/api/net.dart';
import 'package:sgbus_timings/app/nav.dart';
import 'package:sgbus_timings/app/shell.dart';
import 'package:sgbus_timings/data/doors.dart';
import 'package:sgbus_timings/data/location.dart';
import 'package:sgbus_timings/data/network.dart';
import 'package:sgbus_timings/data/stops.dart';
import 'package:sgbus_timings/data/favs.dart';
import 'package:sgbus_timings/i18n/i18n.dart';
import 'package:sgbus_timings/data/store.dart';
import 'package:sgbus_timings/data/when.dart';
import 'package:sgbus_timings/features/alerts/alerts.dart';
import 'package:sgbus_timings/features/calendar/calendar.dart';
import 'package:sgbus_timings/features/card/card.dart';
import 'package:sgbus_timings/features/coins/coins.dart';
import 'package:sgbus_timings/features/games/games.dart';
import 'package:sgbus_timings/features/games/game_flow.dart';
import 'package:sgbus_timings/features/games/game_lines.dart';
import 'package:sgbus_timings/features/games/game_livewire.dart';
import 'package:sgbus_timings/features/games/game_queens.dart';
import 'package:sgbus_timings/features/favs/favs_page.dart';
import 'package:sgbus_timings/features/glance/glance_page.dart';
import 'package:sgbus_timings/features/map/live_map.dart';
import 'package:sgbus_timings/features/misc/magic_cup.dart';
import 'package:sgbus_timings/features/misc/extras.dart';
import 'package:sgbus_timings/features/misc/misc.dart';
import 'package:sgbus_timings/features/misc/screenshot_ask.dart';
import 'package:sgbus_timings/features/nav/nav_page.dart';
import 'package:sgbus_timings/features/places/places_page.dart';
import 'package:sgbus_timings/features/planner/planner.dart';
import 'package:sgbus_timings/features/reminders/exact_alarms.dart';
import 'package:sgbus_timings/features/reminders/reminders.dart';
import 'package:sgbus_timings/features/settings/privacy_screen.dart';
import 'package:sgbus_timings/features/settings/settings_screen.dart';
import 'package:sgbus_timings/features/settings/theme_screen.dart';
import 'package:sgbus_timings/features/setup/setup.dart';
import 'package:sgbus_timings/features/share/offline_share.dart';
import 'package:sgbus_timings/features/share/share_card.dart';
import 'package:sgbus_timings/features/sync/sync.dart';
import 'package:sgbus_timings/features/team/team.dart';
import 'package:sgbus_timings/features/terminal/terminal.dart';
import 'package:sgbus_timings/features/timings/board_screen.dart';
import 'package:sgbus_timings/features/timings/flag_screen.dart';
import 'package:sgbus_timings/features/timings/make_it.dart';
import 'package:sgbus_timings/features/timings/stop_screen.dart';
import 'package:sgbus_timings/features/timings/timings_page.dart';
import 'package:sgbus_timings/features/tour/tour.dart';
import 'package:sgbus_timings/features/trips/recap.dart';
import 'package:sgbus_timings/features/trips/trip.dart';
import 'package:sgbus_timings/features/trips/trip_change.dart';
import 'package:sgbus_timings/features/trips/trip_watch.dart';
import 'package:sgbus_timings/features/trips/trips_page.dart';
import 'package:sgbus_timings/features/weather/weather.dart';
import 'package:sgbus_timings/native/native_bridge.dart';
import 'package:sgbus_timings/theme/theme.dart';
import 'package:sgbus_timings/widgets/icon_pick.dart';
import 'package:sgbus_timings/widgets/waze.dart';
import 'package:sgbus_timings/widgets/approximate_note.dart';

import 'harness.dart';

const _t = Timeout(Duration(minutes: 3));

const _sam = {
  'sgbus_name': 'Sam',
  'sgbus_favs_v2': '[{"code":"84009","name":"Bedok Int"},{"code":"84031","name":""},{"code":"03218","name":""}]',
  'sgbus_fav_buses': '["14","196"]',
  'sgbus_fav_stop_buses': '[{"code":"84031","service":"60"}]',
  'sgbus_home': '{"label":"Bedok Mall","lat":1.324736,"lng":103.929256}',
  'sgbus_work': '{"label":"One Raffles Place","lat":1.28435,"lng":103.851073}',
  'sgbus_places': '[{"id":"p1","name":"Gym","label":"Our Tampines Hub","lat":1.3532,"lng":103.9401}]',
  'sgbus_fav_lists': '[{"id":"lwork","name":"Work","items":["stop:03218","bus:196"]}]',
  'sgbus_makeit': 'on',
  'sgbus_nearstops': '["84009"]',
  'sgbus_lastbus': '[{"code":"84009","service":"14","name":"Bedok Int"},{"code":"75009","service":"10","name":"Tampines Int"}]',
  'sgbus_routines': '[{"id":"r1","code":"84009","name":"Bedok Int","buses":["14","60"],"time":"0745","days":[1,2,3,4,5]},{"id":"r2","code":"75009","name":"Tampines Int","buses":[],"time":"1830","days":[6,0]}]',
  // The tours seen, so none opens over a shot.
  'sgbus_tour': 'done',
  'sgbus_tours': '["timings","favs","nav","alerts","trips","places","terminal","explorer"]',
  'sgbus_first_run': 'done', 'sgbus_first_run_again': '1',
  'sgbus_recents': '[{"kind":"stop","label":"Bedok Int","sub":"84009","code":"84009","at":1793320000000},{"kind":"bus","label":"Bus 196","code":"196","at":1793310000000},{"kind":"stop","label":"Tampines Int","sub":"75009","code":"75009","at":1793100000000}]',
};

/// What a phone with everything has.
const _features = ['listen', 'scan', 'sticker', 'lastbus', 'routines', 'nearstops', 'leavetime', 'onabus', 'card', 'sharetap', 'sharenearby', 'checkupdate', 'flag', 'update', 'pip', 'rate'];

final _soon = DateTime.parse('2026-10-30T08:30:00+08:00').millisecondsSinceEpoch;
final _card = <String, dynamic>{
  'balance': 2345,
  'can': '8009123412341234',
  'expiry': DateTime.parse('2029-06-30T00:00:00+08:00').millisecondsSinceEpoch,
  'autoload': 0,
  'autoloadOn': false,
  'history': [
    {'type': 'bus', 'what': '14', 'amount': -119, 'time': _soon - 3600000 * 26},
    {'type': 'train', 'what': '', 'amount': -146, 'time': _soon - 3600000 * 30},
    {'type': 'topup', 'what': '', 'amount': 2000, 'time': _soon - 3600000 * 50},
  ],
};

/// The phone's answers. The card's read waits until it's asked for (`_cardNow`).
var _cardNow = false;
Future<Map<String, dynamic>?> _answer(String plugin, String method, Map<String, dynamic>? options) async {
  switch ('$plugin.$method') {
    case 'SgBus.flag':
      return {'torch': true};
    case 'Card.status':
      return {'nfc': 'on'};
    case 'Card.read':
      if (_cardNow) return _card;
      return Completer<Map<String, dynamic>?>().future;
    case 'OfflineShare.status':
      return {'tap': true, 'nfc': 'on', 'nearby': true, 'allowed': true, 'sticker': true};
    case 'OfflineShare.writeTag':
    case 'OfflineShare.write':
      return Completer<Map<String, dynamic>?>().future;
    case 'Reminders.status':
      return {'notifications': true, 'leaveTime': true, 'onABus': false, 'nearStops': const ['84009'], 'background': true};
  }
  return null;
}

Future<void> _ready(WidgetTester t, [Map<String, String> extra = const {}]) async {
  await t.runAsync(() => stillData(state: {..._sam, ...extra}));
  await t.runAsync(MrtDoors.load);
  Native.fake(_features, _answer);
  addTearDown(() => Native.fake(const [], null));
  MakeIt.hook();
  Reminders.register();
  BugReportEntry.build = (context) => ListTile(
        contentPadding: EdgeInsets.zero,
        leading: const Icon(Icons.bug_report_outlined),
        title: const Text('Report a bug'),
        subtitle: const Text('Something not working? Tell Augy what happened, and it reaches him on Telegram.'),
      );
  GlancePage.weather = (_) => const WeatherButton();
  NavPage.busOnly = () => const PlannerTab();
  final fakeApi = Api.fake!;
  Api.fake = (path) => path.startsWith('share') ? Future.value({'id': 'a1b2', 'path': '/go/a1b2'}) : fakeApi(path);
}

/// A sheet over a page: [open] with the app's context, once the page is up.
// The icon picker for Mum, with [current] picked, on its [tab]. The harness draws the sheet where
// finders count it offstage: the tabs' row is scrolled along until the chip is built, and it's
// chosen as a tap would.
Future<void> Function(WidgetTester) _iconTab(String current, String tab) => (t) async {
      await _sheet((c) => pickIcon(c, title: 'Mum', current: current))(t);
      final chip = find.byKey(ValueKey('cat:$tab'), skipOffstage: false);
      final row = t.state<ScrollableState>(find.ancestor(of: find.byKey(const ValueKey('cat:all'), skipOffstage: false), matching: find.byType(Scrollable, skipOffstage: false)).first);
      while (chip.evaluate().isEmpty && row.position.pixels < row.position.maxScrollExtent) {
        row.position.jumpTo(row.position.pixels + 100);
        await t.pump();
      }
      t.widget<ChoiceChip>(chip).onSelected!(true);
      await settle(t);
      await Scrollable.ensureVisible(t.element(chip), alignment: 0.5);
      await settle(t);
    };

Future<void> Function(WidgetTester) _sheet(void Function(BuildContext c) open) => (t) async {
      open(AppNav.context!);
      await settle(t);
    };

void main() {
  setUpAll(loadFonts);

  testWidgets('guide: first open', timeout: _t, (t) async {
    await _ready(t);
    await shot(t, 'tour', () => onPage('glance', const GlancePage()), withNav: true, then: (t) async {
      Store.I.put('sgbus_tour', null);
      unawaited(Tours.start('glance'));
      await settle(t);
    });
    await shot(t, 'tray-open', () => onPage('glance', const GlancePage()));
    await shot(t, 'glance-pick', () => onPage('glance', const GlancePage()), withNav: true, then: (t) async {
      await t.tap(find.byType(ActionChip).first);
      await settle(t);
    });
    Net.off.value = true;
    await shot(t, 'offline-bar', () => Scaffold(body: Column(children: [const OfflineBar(), Expanded(child: onPage('favs', const FavsPage()))])));
    Net.off.value = false;
    Alerts.bar.value = 'Train disruption on the Circle Line, Bishan to Serangoon';
    await shot(t, 'disruption-bar', () => Scaffold(body: Column(children: [const DisruptionBar(), Expanded(child: onPage('glance', const GlancePage()))])));
    Alerts.bar.value = null;
    AppUpdate.latest.value = {'version': '9.9.9', 'tag': 'android-v9.9.9'};
    await shot(t, 'update-bar', () => Scaffold(body: Column(children: [const AppUpdateBar(), Expanded(child: onPage('glance', const GlancePage()))])));
    AppUpdate.latest.value = null;
  });

  // The setup pages (features/setup/setup.dart): each step, as someone new sees it, on a phone
  // with Dynamic Colour; the theme step again with it off, for the brand colours.
  testWidgets('guide: setup', timeout: _t, (t) async {
    await _ready(t, {'sgbus_work': ''});
    Store.I.put('sgbus_work', null);
    Store.I.put('sgbus_birthday', '1998-03-14');
    Native.fake([..._features, 'phonecolours', 'notify', 'applang'], (plugin, method, options) async {
      if (plugin == 'PushNotifications') return {'receive': 'granted'};
      return _answer(plugin, method, options);
    });
    Setup.locationAllowed = () async => false;
    addTearDown(() => Setup.locationAllowed = null);
    Widget page(int step) => SetupScreen(step: step, hasUsed: false, onEnd: () {});
    await shot(t, 'setup-language', () => page(0));
    await shot(t, 'setup-theme', () => page(1));
    await shot(t, 'setup-theme-brand', () => page(1), material: false, then: (t) async {
      await t.drag(find.byType(ListView).first, const Offset(0, -400));
      await settle(t);
    });
    await shot(t, 'setup-amount', () => page(2));
    await shot(t, 'setup-permissions', () => page(3));
    await shot(t, 'setup-places', () => page(4));
    await shot(t, 'setup-you', () => page(5));
  });

  testWidgets('guide: timings', timeout: _t, (t) async {
    await _ready(t);
    await shot(t, 'search', () => onPage('timings', const TimingsPage()), withNav: true, then: (t) async {
      await t.enterText(find.byType(TextField).first, 'orchard');
      await settle(t);
    });
    await shot(t, 'search-recents', () => onPage('timings', const TimingsPage()), withNav: true, then: (t) async {
      await t.tap(find.byType(TextField).first);
      await settle(t);
    });
    // A typo, and what was probably meant.
    await shot(t, 'search-typos', () => onPage('timings', const TimingsPage()), withNav: true, then: (t) async {
      await t.enterText(find.byType(TextField).first, 'jurnog east');
      await settle(t);
    });
    // A station by its Chinese name or its pinyin, and with the app in Chinese its name with the English beside it.
    await shot(t, 'search-multilingual', () => onPage('timings', const TimingsPage()), withNav: true, scripts: true, then: (t) async {
      await t.enterText(find.byType(TextField).first, '勿洛');
      await settle(t);
    });
    await shot(t, 'search-pinyin', () => onPage('timings', const TimingsPage()), withNav: true, scripts: true, then: (t) async {
      await t.enterText(find.byType(TextField).first, 'wuluo');
      await settle(t);
    });
    if (want('search-chinese')) {
      await t.runAsync(() => I18n.I.use('zh-SG', remember: false));
      await shot(t, 'search-chinese', () => onPage('timings', const TimingsPage()), withNav: true, scripts: true, then: (t) async {
        await t.enterText(find.byType(TextField).first, '勿洛');
        await settle(t);
      });
      await t.runAsync(() => I18n.I.use('en', remember: false));
    }
    await shot(t, 'stop-tools', () => const StopScreen(code: '84031'));
    await shot(t, 'stop-narrowed', () => const StopScreen(code: '84009', service: '14'));
    await shot(t, 'stop-pick', () => const StopScreen(code: '84009'), then: (t) async {
      await t.tap(find.text('Pick a bus'));
      await settle(t);
    });
    await shot(t, 'flag', () => const FlagScreen(no: '14'));
    await shot(t, 'board', () => const BoardScreen(code: '84009'));
    await shot(t, 'favs-list', () => onPage('favs', const FavsPage()), then: (t) async {
      await t.tap(find.text('Work').first);
      await settle(t);
    });
    await shot(t, 'places', () => onPage('places', const PlacesPage()));
    // Home's buses, 228 to the door, in its form.
    NavWays.setPlaceBuses(Places.all().first.lat, Places.all().first.lng, ['228']);
    await shot(t, 'place-buses', () => onPage('places', const PlacesPage()), withNav: true, then: _sheet((c) => editPlace(c, Places.all().first)));
    NavWays.setPlaceBuses(Places.all().first.lat, Places.all().first.lng, const []);
  });

  testWidgets('guide: navigate and map', timeout: _t, (t) async {
    await _ready(t);
    final n = NavState.I;
    n.from = const NavEnd('Bedok Mall', 1.324736, 103.929256);
    n.to = const NavEnd('One Raffles Place', 1.28435, 103.851073);
    n.when = null;
    await t.runAsync(n.run);
    await shot(t, 'nav-share', () => onPage('nav', const NavPage()), withNav: true, then: (t) async {
      await t.tap(find.byTooltip('Share'));
      await settle(t);
    });
    // From where you are: the star saves it as "Near <stop>", pinned to the spot the ways were planned from.
    if (want('nav-save-here')) {
      n.from = NavEnd.parse('here');
      n.plannedFrom = const NavEnd('Your location', 1.32475, 103.92930, here: true);
      n.plannedTo = n.to;
      Favs.I.setNavs([]);
      await shot(t, 'nav-save-here', () => onPage('nav', const NavPage()), withNav: true, then: (t) async {
        await t.tap(find.byTooltip('Save'));
        await settle(t);
      });
      Favs.I.setNavs([]);
      n.from = const NavEnd('Bedok Mall', 1.324736, 103.929256);
      n.plannedFrom = null;
      n.plannedTo = null;
    }
    // Across the Causeway: Bedok Mall to JB City Square in Johor Bahru, and its quickest way,
    // with the Woodlands crossing as a step of its own.
    if (want('nav-johor') || want('nav-johor-way')) {
      // No lifts out here: the fixture's are made up, and Marsiling's would read as a real one.
      Lifts.take(const []);
      n.to = const NavEnd('JB City Square', 1.46154, 103.76371);
      await t.runAsync(n.run);
      await shot(t, 'nav-johor', () => onPage('nav', const NavPage()));
      await t.runAsync(() => n.open(n.options[0]));
      await shot(t, 'nav-johor-way', () => onPage('nav', const NavPage()), size: const Size(412, 1100), then: (t) async {
        // Down to the 950 across the Causeway, the Woodlands crossing and the walk at the end.
        final cross = find.textContaining('clear Singapore');
        await t.scrollUntilVisible(cross, 200, scrollable: find.byType(Scrollable).first);
        Scrollable.ensureVisible(t.element(cross), alignment: 0.45);
        await settle(t);
      });
      n.option = null;
      await t.runAsync(() => Lifts.load(force: true));
    }
    n.from = null;
    n.to = null;
    await shot(t, 'nav-empty', () => onPage('nav', const NavPage()));
    await shot(t, 'nav-end', () => onPage('nav', const NavPage()), withNav: true, then: (t) async {
      await t.tap(find.text('From').first);
      await settle(t);
    });
    await shot(t, 'map-layers', () => const LiveMap(MapMode.explore), withNav: true, then: (t) async {
      await t.tap(find.byTooltip('Layers'));
      await settle(t);
    });
    await shot(t, 'map-save', () => const LiveMap(MapMode.explore), withNav: true, then: (t) async {
      await t.tap(find.byTooltip('Save the map for offline'));
      await settle(t);
    });
  });

  testWidgets('guide: settings and reminders', timeout: _t, (t) async {
    await _ready(t);
    // On Android 14 and later, with New versions of the app on.
    Native.fake([..._features, 'screenshot', 'releases'], (plugin, method, options) async =>
        method == 'releases' ? {'on': true} : _answer(plugin, method, options));
    await shot(t, 'settings-trips', () => const SettingsGroup(group: 'trips'));
    Native.fake(_features, _answer);
    // The first trip on Android 16, with Live Updates off.
    await shot(t, 'live-updates', () => onPage('glance', const GlancePage()), withNav: true,
        then: _sheet((c) => showDialog<bool>(context: c, builder: (_) => const LiveUpdatesDialog())));
    await shot(t, 'settings-nav', () => const SettingsGroup(group: 'navigate'));
    await shot(t, 'settings-help', () => const SettingsGroup(group: 'help'));
    await shot(t, 'near-stops', () => const NearStopsScreen());
    await shot(t, 'routines', () => const RoutinesScreen());
    await shot(t, 'calendar', () => const CalendarSettings());
  });

  // 25 November 2026: a stop's timings from Navigate for every bus straight to where you get off,
  // the trip's last call a stop before, and asking for Alarms & reminders.
  testWidgets('guide: last call and direct buses', timeout: _t, (t) async {
    await _ready(t);
    // A real ride from the route list: Bedok Int (84009) to Tampines Int (75009).
    ({String no, List<String> codes})? ride;
    for (final no in BusNet.servicesAtStop('84009')) {
      for (final dir in BusNet.directions(no)) {
        final stops = BusNet.runStops(no, dir);
        final i = stops.indexOf('84009');
        final j = i == -1 ? -1 : stops.indexOf('75009', i + 1);
        if (j != -1 && j - i <= 30) ride ??= (no: no, codes: stops.sublist(i, j + 1));
      }
    }
    final r = ride!;
    // The report's own (help desk, 25 November 2026): 65 from Opp Mattar Stn Exit B (70231) to Bef
    // Siemens Ctr (60219), which 61 and 154 also go straight to.
    final direct = directAlong({'route': '65', 'from': {'code': '70231'}, 'to': {'code': '60219'}});
    await shot(t, 'stop-direct', () => StopScreen(code: '70231', service: direct.join(','), ctx: const StopContext('nav')));

    // The ride as a trip's bus part.
    final pts = [for (final c in r.codes) [Stops.of(c)!.lat!, Stops.of(c)!.lng!]];
    final leg = TripLeg(kind: 'bus', label: 'Bus ${r.no}', to: Stops.nameOf('75009'), points: pts, names: [for (final c in r.codes) Stops.nameOf(c)],
        minutes: r.codes.length * 1.2, service: r.no, board: '84009', alight: '75009', codes: r.codes);

    // 3 December 2026: at Bedok Int, waiting for the bus. The trip's watch asks the stop's timings
    // (made up, stillArrivals), and the bar's note gives the bus's next times with Timings; the
    // trip screen's stops ahead give the bus part its own Timings.
    if (want('trip-waiting') || want('trip-timings')) {
      TripWatch.I.start();
      await t.runAsync(() => Trip.I.start(title: 'To Our Tampines Hub', legs: [leg], to: const {'label': 'Our Tampines Hub', 'lat': 1.353134, 'lng': 103.940408}));
      Locate.fake = Fix(pts[0][0], pts[0][1], accuracy: 8);
      Trip.I.onFix(Fix(pts[0][0], pts[0][1], accuracy: 8));
      for (var i = 0; i < 10 && TripWatch.I.mineText() == null; i++) {
        await t.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 20)));
        await t.pump(const Duration(milliseconds: 1));
      }
      expect(TripWatch.I.mineText(), isNotNull, reason: "the bus's times heard");
      Shell.top
        ..clear()
        ..add(TripBar.top);
      AppNav.page.value = 'glance';
      await shot(t, 'trip-waiting', () => Shell(pages: {'glance': () => const GlancePage()}));
      await shot(t, 'trip-timings', () => const TripScreen());
      await t.runAsync(() => Trip.I.stop(record: false));
      Shell.top.clear();
    }

    // A train ride's station opened over the trip's timeline: Outram Park's card, with how crowded
    // it is, a lift out, its trains and doors, and Show on the map at the foot.
    if (want('trip-station-sheet')) {
      const rail = [
        ['Tanjong Pagar', 1.276574, 103.845884],
        ['Outram Park', 1.280685, 103.840241],
        ['Tiong Bahru', 1.286095, 103.827642],
      ];
      final train = TripLeg(
          kind: 'train', label: 'East West Line', to: 'Tiong Bahru', points: [for (final s in rail) [s[1] as double, s[2] as double]],
          names: [for (final s in rail) s[0] as String], minutes: 6);
      await t.runAsync(() => Trip.I.start(title: 'To Tiong Bahru', legs: [train], to: const {'label': 'Tiong Bahru', 'lat': 1.286095, 'lng': 103.827642}));
      Locate.fake = const Fix(1.276574, 103.845884, accuracy: 8);
      Trip.I.onFix(const Fix(1.276574, 103.845884, accuracy: 8));
      await shot(t, 'trip-station-sheet', () => const TripScreen(), withNav: true, then: (t) async {
        await t.tap(find.text('Outram Park').first);
        await settle(t);
      });
      await t.runAsync(() => Trip.I.stop(record: false));
    }

    // Change here at Outram Park, with a bike set: Drive all the way and Cycle all the way after the
    // ways by bus or train.
    if (want('trip-change-drive')) {
      const rail = [
        ['Tanjong Pagar', 1.276574, 103.845884],
        ['Outram Park', 1.280685, 103.840241],
        ['Tiong Bahru', 1.286095, 103.827642],
      ];
      final train = TripLeg(
          kind: 'train', label: 'East West Line', to: 'Tiong Bahru', points: [for (final s in rail) [s[1] as double, s[2] as double]],
          names: [for (final s in rail) s[0] as String], minutes: 6);
      Store.I.put('sgbus_bike', 'on');
      await t.runAsync(() => Trip.I.start(title: 'To Tiong Bahru', legs: [train], to: const {'label': 'Tiong Bahru', 'lat': 1.286095, 'lng': 103.827642}));
      Locate.fake = const Fix(1.276574, 103.845884, accuracy: 8);
      Trip.I.onFix(const Fix(1.276574, 103.845884, accuracy: 8));
      await shot(t, 'trip-change-drive', () => const TripScreen(), withNav: true, then: (t) async {
        TripChange.changeAt(AppNav.context!, 0, 1);
        await settle(t);
      });
      Store.I.put('sgbus_bike', null);
      await t.runAsync(() => Trip.I.stop(record: false));
    }

    // On the bus, a stop before Tampines Int: the last call on the trip bar.
    await t.runAsync(() => Trip.I.start(title: 'To Our Tampines Hub', legs: [leg], to: const {'label': 'Our Tampines Hub', 'lat': 1.353134, 'lng': 103.940408}));
    Trip.I.boarded = true;
    Trip.I.pos = pts.length - 2.0;
    Locate.fake = Fix(pts[pts.length - 2][0], pts[pts.length - 2][1], accuracy: 8);
    // The trip's own tick, as it goes with no fix just then: the last call.
    Trip.I.debugTick();
    Shell.top
      ..clear()
      ..add(TripBar.top);
    AppNav.page.value = 'glance';
    await shot(t, 'trip-last-call', () => Shell(pages: {'glance': () => const GlancePage()}));
    await t.runAsync(() => Trip.I.stop(record: false));
    Shell.top.clear();

    // A last bus reminder turned on, on a Google Play build with Alarms & reminders off.
    await shot(t, 'exact-alarms', () => onPage('glance', const GlancePage()), withNav: true,
        then: _sheet((c) => showDialog<bool>(context: c, builder: (_) => const ExactAlarmsDialog())));
  });

  testWidgets('guide: phone extras', timeout: _t, (t) async {
    await _ready(t);
    _cardNow = false;
    await shot(t, 'card-wait', () => onPage('glance', const GlancePage()), withNav: true, then: _sheet((c) => CardSheet.open()));
    _cardNow = true;
    await shot(t, 'card', () => onPage('glance', const GlancePage()), withNav: true, then: _sheet((c) => CardSheet.open()));
    await shot(t, 'share-card', () => onPage('places', const PlacesPage()), withNav: true,
        then: _sheet((c) => ShareCard.place(c, label: 'One Raffles Place', lat: 1.28435, lng: 103.851073)));
    await shot(t, 'offline-share', () => onPage('places', const PlacesPage()), withNav: true, then: (t) async {
      unawaited(OfflineShare.open('send', url: 'https://sgbus.uwuapps.org/go/a1b2', title: 'One Raffles Place'));
      await settle(t);
      Native.fakeEvent('OfflineShare', 'found', {'id': 'p1', 'name': 'Alex'});
      await settle(t);
    });
    await shot(t, 'offline-receive', () => onPage('places', const PlacesPage()), withNav: true, then: _sheet((c) => OfflineShare.open('receive')));
    await shot(t, 'sticker', () => onPage('places', const PlacesPage()), withNav: true,
        then: _sheet((c) => OfflineShare.open('sticker', url: 'https://sgbus.uwuapps.org/#stop/84009', title: 'Bedok Int')));
  });

  testWidgets('guide: more', timeout: _t, (t) async {
    await _ready(t, {'sgbus_coins': '{"balance":250,"log":[],"spins":0}'});
    await shot(t, 'coins', () => const CoinsScreen());
    // GTA VI's colours, not set in time: the wheel's to give.
    When.now = () => DateTime.utc(2026, 12, 14, 16);
    await shot(t, 'coins-gta6', () => const CoinsScreen());
    // The IKEA shuttle's colours, not set by 31 December, with GTA VI's already theirs.
    When.now = () => DateTime.utc(2027, 1, 2, 4);
    Store.I.putJson('sgbus_gta6', {'at': 1, 'how': 'set'});
    await shot(t, 'coins-ikea', () => const CoinsScreen());
    Store.I.remove('sgbus_gta6');
    When.now = () => stillAt;
    // Every Easter egg found: the wheel's egg slice gives coins, and the note under it says why.
    if (want('coins-no-egg')) {
      final before = {for (final k in Store.I.keys.toList()) k: Store.I.get(k)};
      for (final id in Feats.ids) {
        Feats.found(id);
      }
      await shot(t, 'coins-no-egg', () => const CoinsScreen(), size: const Size(412, 960));
      for (final k in Store.I.keys.toList()) {
        if (!before.containsKey(k)) Store.I.remove(k);
      }
      before.forEach((k, v) => v == null ? Store.I.remove(k) : Store.I.put(k, v));
    }
    // After a Prestige: ★ Prestige 1, a feat done for you, and the egg slot back on the wheel.
    if (want('coins-prestige')) {
      final before = {for (final k in Store.I.keys.toList()) k: Store.I.get(k)};
      for (final id in Feats.ids) {
        Feats.found(id);
      }
      // Prestige's question first, over the page.
      await shot(t, 'coins-prestige-ask', () => const CoinsScreen(), size: const Size(412, 960), then: (t) async {
        await t.tap(find.byKey(const ValueKey('prestige')));
        await settle(t);
      });
      Feats.prestige();
      await shot(t, 'coins-prestige', () => const CoinsScreen(), size: const Size(412, 960));
      // Achievements after it: ★ Prestige 1 at the top.
      await shot(t, 'achievements-prestige', () => const AchievementsScreen());
      for (final k in Store.I.keys.toList()) {
        if (!before.containsKey(k)) Store.I.remove(k);
      }
      before.forEach((k, v) => v == null ? Store.I.remove(k) : Store.I.put(k, v));
    }
    final ms = stillAt.millisecondsSinceEpoch;
    const hour = 3600000;
    Store.I.putJson('sgbus_coins', {
      'balance': 250,
      'spins': 2,
      'log': [
        {'at': ms - hour, 'n': 50, 'why': 'wheel'},
        {'at': ms - hour - 5000, 'n': -75, 'why': 'spin'},
        {'at': ms - 3 * hour, 'n': 28, 'why': 'trip', 'trip': 't2', 'name': 'To One Raffles Place', 'parts': {'finish': 5, 'km': 9, 'changes': 3, 'busOps': 4, 'trainOps': 4, 'lines': 3}},
        {'at': ms - 26 * hour, 'n': 0, 'why': 'egg', 'egg': 'ktm'},
        {'at': ms - 26 * hour - 5000, 'n': -75, 'why': 'spin'},
        {'at': ms - 27 * hour, 'n': 100, 'why': 'feat', 'feat': 'ktm'},
        {'at': ms - 50 * hour, 'n': 22, 'why': 'trip', 'trip': 't1', 'name': 'To Bedok Mall', 'parts': {'finish': 5, 'km': 11, 'busOps': 4, 'lines': 2}},
        {'at': ms - 200 * hour, 'n': 250, 'why': 'past', 'trips': 13},
      ],
    });
    await shot(t, 'coins-history', () => const CoinsHistory());
    await t.runAsync(() => MagicCup.warm());
    await shot(t, 'magic-cup', () => const Scaffold(body: Center(child: MagicCupView(value: 0.31, name: 'Bahasa Melayu'))), brightness: Brightness.dark);
    await shot(t, 'achievements', () => const AchievementsScreen());
    // A feat opened: each line, bus, station or stop ticked or left.
    if (want('achievements-parts')) {
      Store.I.putJson('sgbus_rides', {
        'lines': {for (final l in ['NS', 'EW', 'NE', 'CC', 'DT']) l: {'n': 2}},
        'buses': {for (final b in ['12', '34', '78']) b: {'n': 1}},
        'trips': const [],
      });
      await shot(t, 'achievements-parts', () => const AchievementsScreen(), size: const Size(412, 1150), then: (t) async {
        for (final name in ['Every line ridden', '12, 34, 56, 78, 90']) {
          final k = find.text(name, skipOffstage: false);
          await t.tap(k, warnIfMissed: false);
          await settle(t);
        }
      });
      Store.I.remove('sgbus_rides');
    }
    await shot(t, 'team', () => const TeamScreen());
    // The privacy policy, drawn in the app from the site's page (read from the app's assets).
    await shot(t, 'privacy', () => const PrivacyScreen(), then: (t) async {
      for (var i = 0; i < 100 && find.text('In short').evaluate().isEmpty; i++) {
        await t.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 50)));
        await t.pump();
      }
    });
    await shot(t, 'sync', () => const SyncScreen());
    // The guest's second try, through the relay, and once it's through (a made-up other device).
    await shot(t, 'sync-another-route', () => const SyncScreen(code: 'BCDFGH', preview: 'another-route'));
    await shot(t, 'sync-relay', () => const SyncScreen(code: 'BCDFGH', preview: 'relay'));
    // The other device's Easter eggs and feats, to take (Prestige, 15 December 2026).
    await shot(t, 'sync-eggs', () => const SyncScreen(code: 'BCDFGH', preview: 'eggs'));
    await shot(t, 'terminal', () => const TerminalScreen(), then: (t) async {
      await t.enterText(find.byType(TextField).first, '84009');
      await t.testTextInput.receiveAction(TextInputAction.done);
      await settle(t);
    });
    When.now = () => stillAt;
  });

  // Mini games (docs/mini-games-spec.md): the picker with a few bests, light and dark, and each game
  // open, a moment into its round.
  testWidgets('guide: mini games', timeout: const Timeout(Duration(minutes: 10)), (t) async {
    await _ready(t);
    final before = {for (final k in Store.I.keys.toList()) k: Store.I.get(k)};
    Store.I.putJson('sgbus_games', {
      'best': {'2048': 3120, 'snake': 42, 'pairs': 610, 'lines': 520},
      'played': {'2048': 6, 'snake': 9, 'pairs': 3, 'lines': 2},
    });
    await shot(t, 'games', () => const MiniGamesScreen(), size: const Size(412, 1420));
    await shot(t, 'games-dark', () => const MiniGamesScreen(), size: const Size(412, 1420), brightness: Brightness.dark);
    // Line order's stations, as the site serves them.
    LinesRules.rail = jsonDecode(File('../main-site/data/rail.json').readAsStringSync()) as Map;
    for (final id in ['2048', 'snake', 'stack', 'blocks', 'pairs', 'station', 'lines', 'wordrain']) {
      await shot(t, 'games-$id', () => MiniGamesScreen(start: id), size: const Size(412, 860), then: (t) => _playGame(t, id));
    }
    LinesRules.rail = null;
    // Live Wire's third puzzle, of each kind, half joined.
    for (final (name, diagonal, twist) in [('livewire', false, 'portals'), ('livewire-mix', false, 'mix'), ('livewire-diagonal', true, 'portals'), ('livewire-parts', false, 'parts')]) {
      liveWireWant = (diagonal: diagonal, twist: twist);
      await shot(t, 'games-$name', () => const MiniGamesScreen(start: 'livewire'), size: const Size(412, 860), then: _playLiveWire);
    }
    liveWireWant = null;
    await shot(t, 'games-flow', () => const MiniGamesScreen(start: 'flow'), size: const Size(412, 860), then: _playFlow);
    await shot(t, 'games-queens', () => const MiniGamesScreen(start: 'queens'), size: const Size(412, 860), then: _playQueens);
    for (final k in Store.I.keys.toList()) {
      if (!before.containsKey(k)) Store.I.remove(k);
    }
    before.forEach((k, v) => v == null ? Store.I.remove(k) : Store.I.put(k, v));
  });

  // Bus timings' search and Navigate's From, each on its Places tab (the places' own icons), and
  // Navigate's Favourites tab (a list's icon on its stop), as the site's `search-tabs`.
  testWidgets('guide: search tabs', timeout: _t, (t) async {
    await _ready(t, {
      'sgbus_places': '[{"id":"gym","name":"Gym","label":"Our Tampines Hub","lat":1.353134,"lng":103.940408,"icon":"dumbbell"},'
          '{"id":"mum","name":"Mum\'s","label":"Blk 101 Simei Street 1","lat":1.34085,"lng":103.951434,"icon":"heart"},'
          '{"id":"uni","name":"Uni","label":"NUS Raffles Hall","lat":1.3008,"lng":103.7728,"icon":"graduation-cap","stop":"16009"}]',
      'sgbus_fav_lists': '[{"id":"wkd","name":"Weekends","icon":"tent","items":["stop:84031"]}]',
    });
    await shot(t, 'search-places', () => onPage('timings', const TimingsPage()), withNav: true, then: (t) async {
      await t.tap(find.byType(TextField).first);
      await settle(t);
      await t.tap(find.byKey(const ValueKey('tab:places')));
      await settle(t);
    });
    NavState.I
      ..from = null
      ..to = null;
    for (final tab in ['places', 'favs']) {
      await shot(t, 'nav-from-$tab', () => onPage('nav', const NavPage()), withNav: true, then: (t) async {
        await t.tap(find.text('From').first);
        await settle(t);
        await t.tap(find.byKey(ValueKey('tab:$tab')));
        await settle(t);
      });
    }
    // The terminal's numbered list: each line one to tap, or its number to type.
    await shot(t, 'terminal-picks', () => const TerminalScreen(), then: (t) async {
      await t.enterText(find.byType(TextField).first, 'search bedok stn');
      await t.testTextInput.receiveAction(TextInputAction.done);
      await settle(t);
    });
  });

  // December 2026's new parts: the share reminder, Report a bug? on a hard shake, Drive with Waze?,
  // a place's icon picker, Spoken stops in Settings, and the year in a video: its window on the
  // last page with the song playing on (its pill), and that page as shared.
  testWidgets('guide: december', timeout: const Timeout(Duration(minutes: 10)), (t) async {
    int oct(int d, int h) => DateTime.parse('2026-10-${'$d'.padLeft(2, '0')}T${'$h'.padLeft(2, '0')}:05:00+08:00').millisecondsSinceEpoch;
    Map ride(String kind, String route, String from, String to, double min) => {
          'kind': kind, 'route': route, if (kind == 'bus') 'op': 'SBST' else ...{'color': '', 'lrt': false},
          'from': from, 'to': to, 'waitMin': 4, 'rideMin': min, 'done': true,
        };
    Map trip(String id, int at, String to, double lat, double lng, List<Map> legs) => {
          'id': 'y-$id', 'startedAt': at, 'endedAt': at + 3600000, 'title': '', 'arrived': true, 'walkMin': 6, 'legs': legs,
          'from': {'label': 'Bedok Mall', 'lat': 1.324736, 'lng': 103.929256}, 'to': {'label': to, 'lat': lat, 'lng': lng},
        };
    final trips = [
      for (final d in [12, 13, 14, 15, 16, 19, 20, 21, 22, 23]) trip('work-$d', oct(d, 8), 'One Raffles Place', 1.28435, 103.851073, [ride('train', 'EW', 'Bedok', 'Raffles Place', 24)]),
      for (final d in [5, 18, 26]) trip('gym-$d', oct(d, 10), 'Our Tampines Hub', 1.353134, 103.940408, [ride('bus', '69', 'Bedok Int', 'Our Tampines Hub', 25)]),
      trip('long', oct(25, 9), 'Changi Airport', 1.357338, 103.988565, [ride('bus', '9', 'Bedok Int', 'Changi Airport', 48), ride('train', 'CG', 'Expo', 'Changi Airport', 8)]),
    ];
    await _ready(t, {Trip.tripsKey: jsonEncode(trips), Trip.speakKey: 'true'});
    final dir = Directory.systemTemp.createTempSync('recap_shots');
    addTearDown(() => dir.deleteSync(recursive: true));
    RecapMaker.folder = () async => dir;
    var played = Completer<void>();
    List<int>? shared;
    Native.fake([..._features, 'trip', 'recapvideo', 'shareimage'], (plugin, method, options) async {
      if (method == 'recapPlay' && !played.isCompleted) played.complete();
      if (method == 'shareImage') shared = base64Decode('${options?['data'] ?? ''}');
      if (method.startsWith('recap') || method == 'shareImage') return <String, dynamic>{};
      return _answer(plugin, method, options);
    });
    await shot(t, 'share-tip', () => onPage('trips', const TripsPage()), withNav: true, then: _sheet((c) => showDialog<void>(context: c, builder: (_) => const ShareTipWindow())));
    await shot(t, 'bug-shake', () => onPage('glance', const GlancePage()), withNav: true, then: _sheet((c) => showDialog<void>(context: c, builder: (_) => const ShakeBugWindow())));
    // After a screenshot: the sheet from the bottom.
    await shot(t, 'screenshot-ask', () => onPage('glance', const GlancePage()), withNav: true,
        then: _sheet((c) => showModalBottomSheet<void>(context: c, showDragHandle: true, builder: (_) => const ScreenshotSheet())));
    await shot(t, 'waze', () => onPage('nav', const NavPage()), withNav: true, then: _sheet((c) => askWaze(c, lat: 1.357338, lng: 103.988565, place: 'Changi Airport')));
    await shot(t, 'icon-pick', () => onPage('places', const PlacesPage()), withNav: true, then: _sheet((c) => pickIcon(c, title: 'Gym', current: 'dumbbell')));
    // The same picker on its Pets and farm tab, the first of the animals', its Pixel animals and
    // its Pixel plants, and a search for "fish".
    await shot(t, 'icon-pick-animals', () => onPage('places', const PlacesPage()), withNav: true, then: _iconTab('cat', 'pets'));
    await shot(t, 'icon-pick-pixel', () => onPage('places', const PlacesPage()), withNav: true, then: _iconTab('wi-rooster', 'pixel'));
    await shot(t, 'icon-pick-plants', () => onPage('places', const PlacesPage()), withNav: true, then: _iconTab('wi-big-tree', 'pixplants'));
    await shot(t, 'icon-pick-search', () => onPage('places', const PlacesPage()), withNav: true, then: (t) async {
      await _sheet((c) => pickIcon(c, title: 'Mum', current: 'cat'))(t);
      await t.enterText(find.byKey(const ValueKey('icon:search'), skipOffstage: false), 'fish');
      await settle(t);
      FocusManager.instance.primaryFocus?.unfocus();
      await settle(t);
    });
    // Moving a place: held and dragged, or its menu's Move up and Move down.
    Store.I.put(Places.key, '[{"id":"gym","name":"Gym","label":"Our Tampines Hub","lat":1.353134,"lng":103.940408,"icon":"dumbbell"},'
        '{"id":"mum","name":"Mum","label":"Blk 512 Bedok North","lat":1.3331,"lng":103.9302,"icon":"cat"},'
        '{"id":"cafe","name":"Cafe","label":"Bedok Point","lat":1.3245,"lng":103.9305,"icon":"coffee"}]');
    await shot(t, 'places-move', () => onPage('places', const PlacesPage()), withNav: true, then: (t) async {
      await t.tap(find.byTooltip('More for Mum'));
      await settle(t);
    });
    await shot(t, 'settings-spoken', () => const SettingsGroup(group: 'trips'));
    // Your colours in Theme, scrolled to its hue slider, hex code and four intensities.
    Store.I.put('sgbus_colours_unlocked', '1');
    await shot(t, 'theme-hue', () => const ThemeScreen(), then: (t) async {
      await t.scrollUntilVisible(find.text('Intensity'), 300, scrollable: find.byType(Scrollable).first);
      await t.drag(find.byType(Scrollable).first, const Offset(0, -260));
      await settle(t);
    });
    // Stops near me on approximate location: a few km off, with Use precise location.
    if (want('near-approximate')) {
      ApproximateNote.fake = true;
      await shot(t, 'near-approximate', () => onPage('timings', const TimingsPage()), withNav: true, then: (t) async {
        await t.scrollUntilVisible(find.byKey(const Key('location.usePrecise')), 300, scrollable: find.byType(Scrollable).first);
        await t.drag(find.byType(Scrollable).first, const Offset(0, -120));
        await settle(t);
      });
      ApproximateNote.fake = null;
    }
    // A story for each year (RecapData.yearsFor): last year's, and in December this one's, each its
    // own button, on 5 December 2026 with three trips in November 2025.
    if (want('trips-stories')) {
      final was = When.now;
      When.now = () => DateTime.parse('2026-12-05T09:00:00+08:00');
      int nov25(int d) => DateTime.parse('2025-11-${'$d'.padLeft(2, '0')}T08:05:00+08:00').millisecondsSinceEpoch;
      Store.I.put(Trip.tripsKey, jsonEncode([
        ...trips,
        for (final d in [10, 17, 24]) trip('y25-$d', nov25(d), 'One Raffles Place', 1.28435, 103.851073, [ride('train', 'EW', 'Bedok', 'Raffles Place', 24)]),
      ]));
      await shot(t, 'trips-stories', () => onPage('trips', const TripsPage()), withNav: true, then: (t) async {
        await t.scrollUntilVisible(find.byKey(const ValueKey('trips.recap.2026')), 300, scrollable: find.byType(Scrollable).first);
        await t.drag(find.byType(Scrollable).first, const Offset(0, -160));
        await settle(t);
      });
      Store.I.put(Trip.tripsKey, jsonEncode(trips));
      When.now = was;
    }
    if (want('recap')) {
      played = Completer<void>();
      await shot(t, 'recap', () => onPage('trips', const TripsPage()), withNav: true, then: (t) async {
        unawaited(RecapWindow.open(2026));
        await t.pump();
        // The story, playing as it opens with the song: on to its last page, the pill's bars moving.
        final until = DateTime.now().add(const Duration(seconds: 30));
        while (!played.isCompleted && DateTime.now().isBefore(until)) {
          await t.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 5)));
          await t.pump(const Duration(milliseconds: 1));
        }
        expect(played.isCompleted, isTrue, reason: 'the story playing');
        await t.pump(Duration(milliseconds: Recap.storyStarts.last.round() + 3000));
        await t.pump(const Duration(milliseconds: 16));
      });
    }
    // The picture Share my stats sends: Your trips' button pressed, and what reaches the share sheet.
    if (want('trips-stats-image')) {
      await shot(t, 'trips-stats-image', () => onPage('trips', const TripsPage()), withNav: true, then: (t) async {
        shared = null;
        await t.runAsync(() => TripsPage.shareStats!());
        expect(shared, isNotNull, reason: 'the picture shared');
      });
      outDir.createSync(recursive: true);
      File('${outDir.path}/trips-stats-image.png').writeAsBytesSync(shared!);
    }
    if (want('recap-page')) {
      RecapLook? look;
      AppLook.I.materialYou = true;
      await t.pumpWidget(MaterialApp(theme: AppLook.I.theme(Brightness.light), home: Builder(builder: (c) {
        look = RecapLook.of(c);
        return const SizedBox();
      })));
      await t.runAsync(() async {
        final png = await RecapMaker.page(RecapData.of(trips, 2026), look!);
        outDir.createSync(recursive: true);
        File('${outDir.path}/recap-page.png').writeAsBytesSync(png);
      });
    }
  });
}

/// Live Wire: the first two puzzles solved, then half of the third drawn, by its own answer: the wires
/// through portals, or a mix's three, before the others.
Future<void> _playLiveWire(WidgetTester t) async {
  final g = t.state<LiveWireGameState>(find.byType(LiveWireGame));
  Future<void> draw(List<int> way) async {
    TestGesture? f;
    for (final (i, c) in way.indexed) {
      if (i > 0 && g.board.jump[way[i - 1]] == c) {
        await f!.up();
        f = null;
      }
      f == null ? f = await t.startGesture(g.spotOf(c)) : await f.moveTo(g.spotOf(c));
      await t.pump(const Duration(milliseconds: 40));
    }
    await f!.up();
    await t.pump();
  }

  for (var i = 0; i < 2; i++) {
    for (final way in [...g.board.p.wires]) {
      await draw(way);
    }
    await t.pump(const Duration(milliseconds: liveWireDoneMs + 50));
    await t.pump();
  }
  // The maker puts those first.
  final p = g.board.p;
  for (final way in p.wires.take(p.wires.length ~/ 2)) {
    await draw(way);
  }
}

/// Flow: the first two puzzles solved, then a bit under half of the third drawn.
Future<void> _playFlow(WidgetTester t) async {
  final g = t.state<FlowGameState>(find.byType(FlowGame));
  for (var i = 0; i < 3; i++) {
    final way = g.board.p.way.take(i < 2 ? 99 : 22).toList();
    final f = await t.startGesture(g.spotOf(way.first));
    for (final c in way.skip(1)) {
      await f.moveTo(g.spotOf(c));
      await t.pump(const Duration(milliseconds: 40));
    }
    await f.up();
    await t.pump();
    if (i < 2) await t.pump(const Duration(milliseconds: flowDoneMs + 50));
    await t.pump();
  }
}

/// Queens: the first two puzzles solved, then three of the third's crowns.
Future<void> _playQueens(WidgetTester t) async {
  final g = t.state<QueensGameState>(find.byType(QueensGame));
  for (var i = 0; i < 3; i++) {
    final p = g.board.p;
    for (final r in i < 2 ? [for (var r = 0; r < p.n; r++) r] : [1, 3, 6]) {
      while (!g.solved && g.board.shows(p.crownIn(r)) != QueensMark.crown) {
        await t.tapAt(g.spotOf(p.crownIn(r)));
        await t.pump(const Duration(milliseconds: 40));
      }
    }
    if (i < 2) await t.pump(const Duration(milliseconds: queensDoneMs + 50));
    await t.pump();
  }
}

/// A few moves of a mini game, so its shot shows a round under way (as the site's shots.cjs).
/// A game's ticker takes at most 50 ms a frame, so time goes by in frames.
Future<void> _playGame(WidgetTester t, String id) async {
  Future<void> run(int ms) async {
    for (var i = 0; i < ms; i += 16) {
      await t.pump(const Duration(milliseconds: 16));
    }
  }

  Future<void> keys(List<LogicalKeyboardKey> list, [int gap = 300]) async {
    for (final k in list) {
      await t.sendKeyEvent(k);
      await run(gap);
    }
  }

  const left = LogicalKeyboardKey.arrowLeft, right = LogicalKeyboardKey.arrowRight;
  const up = LogicalKeyboardKey.arrowUp, down = LogicalKeyboardKey.arrowDown;
  switch (id) {
    case '2048':
      await keys([for (var i = 0; i < 12; i++) ...[left, down, right, up]]);
    case 'snake':
      await run(500);
      await keys([down], 700);
      await keys([left], 500);
    case 'stack':
      // Timed by the rules (game_stack.dart): a slab starts at the left of its swing (centre
      // w / 2 - 150) and slides at 380 a second, 6 faster each slab. Two a little off.
      await t.tap(find.byTooltip('Restart'));
      await t.pump();
      await t.pump();
      var c = 500.0, w = 400.0;
      final offs = [0, 0, 120, 0, -110, 0];
      for (var i = 0; i < offs.length; i++) {
        final speed = 380 + 6 * i;
        final x = c + offs[i] * speed / 1000;
        await run(((x - (w / 2 - 150)) / speed * 1000).round());
        await t.tapAt(const Offset(206, 480));
        final d = x - c;
        if (d.abs() > 20) {
          w -= d.abs();
          c += d / 2;
        }
      }
      await run(300);
    case 'blocks':
      for (final d in [
        [left, left, left, left], [right, right, right, right], <LogicalKeyboardKey>[], [up, left, left],
        [right, right], [up, right, right, right, right], [left, left, left, left, left],
      ]) {
        await keys(d, 60);
        await keys([LogicalKeyboardKey.space], 250);
      }
    case 'pairs':
      // Three pairs found, by their names as a screen reader hears them.
      final h = t.ensureSemantics();
      String name(int n) => t.getSemantics(find.bySemanticsLabel(RegExp('^Card $n[:,]')).first).label;
      Future<String> turn(int n) async {
        await t.tap(find.bySemanticsLabel(RegExp('^Card $n[:,]')).first);
        await run(400);
        return name(n).split(': ').last;
      }
      final seen = <int, String>{};
      final found = <int>{};
      var next = 1;
      while (found.length < 6 && next <= 16) {
        final a = next++;
        final pa = await turn(a);
        final b = seen.entries.where((e) => e.value == pa && !found.contains(e.key)).map((e) => e.key).firstOrNull;
        if (b != null) {
          await turn(b);
          found.addAll([a, b]);
        } else {
          seen[a] = pa;
          final c = next++;
          final pc = await turn(c);
          if (pc == pa) {
            found.addAll([a, c]);
          } else {
            seen[c] = pc;
          }
        }
        await run(1200);
      }
      h.dispose();
    case 'station':
      await run(9000);
    case 'lines':
      await run(600);
    case 'wordrain':
      await run(7000);
  }
}
