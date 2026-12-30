// Bus stops being skipped now (lib/data/skips.dart, docs/skipped-stops-spec.md), and a stop's Show in
// Explorer, as the site has them (scripts/skipped-stops-test.cjs checks the same there): a stop's
// timings and Explorer card, Service Alerts' way to the map, and a trip whose bus skips where you'd
// get on or off, with another way suggested, never taken by itself.
import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:sgbus_timings/api/api.dart';
import 'package:sgbus_timings/app/nav.dart';
import 'package:sgbus_timings/data/campus.dart';
import 'package:sgbus_timings/data/location.dart';
import 'package:sgbus_timings/data/network.dart';
import 'package:sgbus_timings/data/skips.dart';
import 'package:sgbus_timings/data/stations.dart';
import 'package:sgbus_timings/data/stops.dart';
import 'package:sgbus_timings/data/when.dart';
import 'package:sgbus_timings/features/alerts/alerts.dart';
import 'package:sgbus_timings/features/map/live_map.dart';
import 'package:sgbus_timings/features/map/map_card.dart';
import 'package:sgbus_timings/features/timings/stop_screen.dart';
import 'package:sgbus_timings/features/trips/trip.dart';
import 'package:sgbus_timings/features/trips/trip_watch.dart';
import 'package:sgbus_timings/theme/theme.dart';

import 'shots/harness.dart';

const _message =
    '30/12/2026 18:45-Bus services 98, 99, 157, 185, 187, 198, 334, 502 and 657 have been diverted due to an accident on Jurong East Avenue 1. 6 bus stops skipped: BS 28389, BS 28399, BS 28491, BS 28501, BS 28511 & BS 28521.';
const _skips = [
  {
    'text': _message,
    'services': ['98', '99', '157', '185', '187', '198', '334', '502', '657'],
    'stops': ['28389', '28399', '28491', '28501', '28511', '28521'],
  },
];
final _alerts = {
  'train': {
    'Status': 1,
    'AffectedSegments': [],
    'Message': [
      {'Content': _message},
      {'Content': '30/12/2026 08:40-Bus service 36 has been diverted from Orchard Road.'},
    ],
  },
  'traffic': [],
  'lifts': [],
  'skips': _skips,
};

Map<String, dynamic> _place(String c) => {'kind': 'stop', 'code': c, 'name': Stops.nameOf(c), 'lat': Stops.of(c)!.lat, 'lng': Stops.of(c)!.lng};
Map<String, dynamic> _way(String route, String a, String b) => {
      'minutes': 14,
      'legs': [
        {
          'mode': 'bus', 'route': route, 'minutes': 8, 'wait': 3, 'stops': 1, 'from': _place(a), 'to': _place(b),
          'path': [for (final c in [a, b]) [Stops.of(c)!.lat, Stops.of(c)!.lng]],
          'names': [Stops.nameOf(a), Stops.nameOf(b)], 'codes': [a, b],
        },
      ],
    };

/// Bus 98 from one stop to another, along its own route.
TripLeg _leg98(String from, String to) {
  final run = BusNet.runStops('98', 1);
  final codes = run.sublist(run.indexOf(from), run.indexOf(to) + 1);
  return TripLeg(
    kind: 'bus', label: '98', service: '98', board: from, alight: to, to: Stops.nameOf(to), codes: codes,
    points: [for (final c in codes) BusNet.coordOf(c)!], names: [for (final c in codes) Stops.nameOf(c)], minutes: codes.length * 2.0, wait: 6,
  );
}

List<Map<String, dynamic>> _ways = [];
var _now = DateTime.utc(2026, 12, 30, 11);

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  setUpAll(() async {
    TripWatch.I.start();
    // Loaded here, not by the first test: a load kept from one test's own clock never answers another.
    await stillData();
    Api.fake = (path) async => jsonDecode(File('../main-site/$path').readAsStringSync());
    await Stations.load();
    await Campus.load();
  });
  setUp(() async {
    await stillData(state: {'sgbus_tour': 'done', 'sgbus_tours': '["explorer","timings","alerts"]'});
    _now = DateTime.utc(2026, 12, 30, 11);
    When.now = () => _now;
    _ways = [];
    final was = Api.fake;
    Api.fake = (path) async {
      if (path.startsWith('service-alerts')) return _alerts;
      if (path.startsWith('nav')) {
        return {'options': _ways, 'others': {}};
      }
      return was?.call(path);
    };
    Skips.take(_skips);
  });
  tearDown(() async {
    await Trip.I.stop(record: false);
    Skips.take(const []);
    Api.fake = null;
    Locate.fake = null;
    When.now = DateTime.now;
  });

  Future<void> pump(WidgetTester t, Widget home) async {
    t.view.physicalSize = const Size(412, 1800);
    t.view.devicePixelRatio = 1;
    addTearDown(t.view.reset);
    await t.pumpWidget(MaterialApp(navigatorKey: AppNav.navigatorKey, scaffoldMessengerKey: AppNav.messengerKey, theme: AppLook.I.theme(Brightness.light), home: home));
    await settle(t);
  }

  Future<void> waitFor(WidgetTester t, bool Function() ready) async {
    for (var i = 0; i < 40 && !ready(); i++) {
      await t.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 50)));
      await t.pump(const Duration(milliseconds: 100));
    }
  }

  test('the list: which buses skip a stop, only those that call there; too old, none', () async {
    expect(Skips.at('28389'), ['98', '187']);
    expect(Skips.at('28091'), isEmpty);
    expect(Skips.hit('98', ['28501']), isTrue);
    expect(Skips.hit('335', ['28389']), isFalse);
    expect(Skips.stopNotes('28389').single.$1, 'Now:');
    expect(Skips.stopNotes('28389').single.$2, startsWith('98, 187 skip this stop. Bus services 98, 99, 157'));
    // LTA down, or a site from before this: what's here stays.
    Skips.take(null);
    expect(Skips.at('28389'), isNotEmpty);
    _now = _now.add(const Duration(minutes: 31));
    expect(Skips.at('28389'), isEmpty);
    await Skips.load();
    expect(Skips.at('28389'), ['98', '187'], reason: 'asked again');
  });

  testWidgets("a stop's timings say so, and Show in Explorer opens it there with its card", (t) async {
    await pump(t, const Scaffold(body: StopScreen(code: '28389')));
    expect(find.textContaining('98, 187 skip this stop.', findRichText: true), findsOneWidget);
    await t.tap(find.text('Show in Explorer'));
    await waitFor(t, () => find.byType(MapCardBubble).evaluate().isNotEmpty);
    final card = find.byType(MapCardBubble);
    expect(t.widget<MapCardBubble>(card).pick.code, '28389');
    expect(find.descendant(of: card, matching: find.textContaining('98, 187 skip this stop.', findRichText: true)), findsOneWidget);
    expect(find.descendant(of: card, matching: find.text('Diverted, says LTA. Board at another stop.')), findsOneWidget);
    TextDecoration? struck(String no) => t.widget<Text>(find.descendant(of: find.byKey(ValueKey('mapCard.pill:$no')), matching: find.text(no))).style?.decoration;
    expect(struck('98'), TextDecoration.lineThrough);
    expect(struck('335'), isNull);
    // No longer: gone from the card at once.
    Skips.take(const []);
    await t.pump();
    expect(struck('98'), isNull);
    expect(find.descendant(of: card, matching: find.textContaining('skip this stop', findRichText: true)), findsNothing);
    AppNav.nav?.popUntil((r) => r.isFirst);
    await t.pumpAndSettle();
    expect(t.takeException(), isNull);
  });

  testWidgets('Service Alerts: Show in Explorer under the message with stops, for all of them', (t) async {
    await pump(t, const Scaffold(body: AlertsPage()));
    expect(find.textContaining('6 bus stops skipped'), findsOneWidget);
    expect(find.text('Show in Explorer'), findsOneWidget);
    await t.tap(find.text('Show in Explorer'));
    final stops = _skips.first['stops'] as List<String>;
    await waitFor(t, () => find.byType(LiveMap).evaluate().isNotEmpty);
    expect(t.widget<LiveMap>(find.byType(LiveMap)).showStops, stops);
    // Every one of them on the screen, clear of the bar at the top.
    final box = t.getRect(find.byType(MapPreview));
    bool inView() {
      final map = t.widget<MapPreview>(find.byType(MapPreview));
      return stops.every((c) {
        final at = MapPreview.toScreen([Stops.of(c)!.lat!, Stops.of(c)!.lng!], map.centre, map.zoom, box.size);
        return at.dx > 0 && at.dx < box.width && at.dy > 90 && at.dy < box.height;
      });
    }
    await waitFor(t, inView);
    expect(inView(), isTrue);
    expect(t.widget<MapPreview>(find.byType(MapPreview)).zoom, greaterThan(LiveMap.skipZoom), reason: 'near enough for the signs');
    expect(find.byType(MapCardBubble), findsNothing);
    AppNav.nav?.popUntil((r) => r.isFirst);
    await t.pumpAndSettle();
    expect(t.takeException(), isNull);
  });

  Future<void> start(List<TripLeg> legs) async {
    Locate.fake = Fix(legs.first.points.first[0], legs.first.points.first[1]);
    await Trip.I.start(title: 'A trip', legs: legs);
    await TripWatch.I.tick();
    for (var i = 0; i < 20; i++) {
      await Future<void>.delayed(Duration.zero);
    }
  }

  List<String> said() => [for (final n in TripWatch.I.notes()) n.text];

  test('a trip whose bus skips where you get on: another way suggested, not one skipping its stop too', () async {
    _ways = [_way('187', '28501', '28091'), _way('335', '28389', '28091')];
    await start([_leg98('28501', '28091')]);
    expect(said(), contains("98 is diverted and skipping ${Stops.nameOf('28501')}, where you'd get on."));
    // First, before the bus's times: the trip bar has room for one note.
    expect(TripWatch.I.notes().first.text, contains("where you'd get on"));
    final way = TripWatch.I.notes().firstWhere((n) => n.action == 'Reroute');
    expect(way.text, allOf(contains('335'), isNot(contains('187'))));
    expect(Trip.I.legs.single.service, '98', reason: 'only suggested');
    expect(Trip.I.switchedNote, isNull);
    way.onAction!();
    expect(Trip.I.legs.where((l) => l.ride).single.service, '335');
    expect(said().where((s) => s.contains("where you'd get on")), isEmpty);
    expect(TripWatch.I.notes().where((n) => n.action == 'Undo'), hasLength(1));
  });

  test("on the bus, where you'd get off skipped: off at the last stop before it that isn't", () async {
    _ways = [_way('335', '28461', '28511')];
    await start([_leg98('28321', '28511')]);
    expect(said(), contains("98 is diverted and skipping ${Stops.nameOf('28511')}, where you'd get off."));
    final t = Trip.I;
    t.boarded = true;
    t.pos = 1;
    _now = _now.add(const Duration(seconds: 61));
    await TripWatch.I.tick();
    final way = TripWatch.I.notes().firstWhere((n) => n.action == 'Reroute');
    expect(way.text, startsWith('After 98 to ${Stops.nameOf('28461')}: '));
    way.onAction!();
    expect(t.legs.first.service, '98');
    expect(t.legs.first.points.last, BusNet.coordOf('28461'));
    expect(t.legs.last.service, '335');
  });

  test('only stops on the way skipped: a warning, and no other way', () async {
    await start([_leg98('28461', '28091')]);
    expect(said(), contains('98 is diverted, skipping 6 stops on your way. It may take longer.'));
    expect(TripWatch.I.notes().where((n) => n.action == 'Reroute'), isEmpty);
  });
}
