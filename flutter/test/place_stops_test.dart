// A saved place's preferred stops (features/nav/ways.dart, features/places/places_page.dart,
// features/sync/sync.dart), as the site's (scripts/place-stops-test.cjs): kept by the place's
// point, ticked in its form from the stops within 400 m, their next buses under its row, a way
// getting on or off at one tagged Your stop and put next in Best after Your bus, and synced as the
// "stops" arrangement in the site's shape.
import 'dart:convert';

import 'package:material_ui/material_ui.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sgbus_timings/api/api.dart';
import 'package:sgbus_timings/data/places.dart';
import 'package:sgbus_timings/data/stops.dart';
import 'package:sgbus_timings/data/store.dart';
import 'package:sgbus_timings/features/nav/ways.dart';
import 'package:sgbus_timings/features/places/places_page.dart';
import 'package:sgbus_timings/features/sync/sync.dart';
import 'package:sgbus_timings/native/native_bridge.dart';
import 'package:sgbus_timings/theme/theme.dart';

double _north(double m) => m / 111195;
// Around Home (1.3, 103.77): 100 m, 250 m and 380 m off, then 600 m (too far to offer).
final _stops = [
  {'c': '11111', 'n': 'Near Home', 'r': 'Home St', 'la': 1.3 + _north(100), 'lo': 103.77},
  {'c': '22222', 'n': 'Mid Home', 'r': 'Home St', 'la': 1.3 - _north(250), 'lo': 103.77},
  {'c': '33333', 'n': 'Edge Home', 'r': 'Home St', 'la': 1.3 + _north(380), 'lo': 103.77},
  {'c': '44444', 'n': 'Far Home', 'r': 'Home St', 'la': 1.3 - _north(600), 'lo': 103.77},
  {'c': '55555', 'n': 'Gym Stop', 'r': 'Gym Rd', 'la': 1.34, 'lo': 103.8},
];
const _home = '{"label":"Blk 1 Home St","lat":1.3,"lng":103.77}';
const _places = '[{"id":"gym","name":"Gym","label":"Gym Road","lat":1.3401,"lng":103.8001}]';

Map<String, dynamic> _leg(String route, String from, String to) =>
    {'mode': 'bus', 'route': route, 'from': {'kind': 'stop', 'code': from}, 'to': {'kind': 'stop', 'code': to}, 'minutes': 15};
Map<String, dynamic> _walk(int m) => {'mode': 'walk', 'metres': m, 'minutes': m / 60};
Map<String, dynamic> _way(int minutes, String route, String from) =>
    {'minutes': minutes, 'mix': 'B', 'routes': [route], 'legs': [_walk(100), _leg(route, from, '55555'), _walk(50)]};

void main() {
  setUp(() {
    Native.available = false;
    Store.memory({'sgbus_home': _home, Places.key: _places});
    Stops.useRows(_stops);
  });

  test('kept by the place\'s point, checked, and forgotten when emptied', () {
    NavWays.setPlaceStops(1.3, 103.77, ['22222', '22222', 'nope', '33333']);
    expect(NavWays.placeStops(1.3, 103.77), ['22222', '33333']);
    expect(jsonDecode(Store.I.get(NavWays.placeStopsKey)!), {'1.30000,103.77000': ['22222', '33333']}, reason: 'the site\'s key and shape');
    expect(NavWays.cleanStops(List.generate(15, (i) => '${10000 + i}')).length, NavWays.maxStops);
    NavWays.setPlaceStops(1.3, 103.77, const []);
    expect(Store.I.get(NavWays.placeStopsKey), isNull);
  });

  test('the stops at each end: those of every saved place near it', () {
    NavWays.setPlaceStops(1.3, 103.77, ['22222']);
    NavWays.setPlaceStops(1.3401, 103.8001, ['55555']);
    final p = NavWays.preferredStopsFor((lat: 1.3005, lng: 103.7701), (lat: 1.3402, lng: 103.8002));
    expect(p.from, ['22222']);
    expect(p.to, ['55555']);
    expect(NavWays.preferredStopsFor((lat: 1.35, lng: 103.9), null).from, isEmpty, reason: 'nowhere near a place');
  });

  test('Your stop: tagged, and next in Best after Your bus', () {
    final a = _way(25, '10', '11111'), b = _way(30, '20', '22222');
    final stops = (from: ['22222'], to: <String>[]);
    expect(NavWays.order([a, b], by: 'best', stops: stops).first, b);
    expect(NavWays.order([a, b], by: 'best', buses: {'10'}, stops: stops).first, a, reason: 'Your bus first');
    expect(NavWays.order([a, b], by: 'fastest', stops: stops).first, a, reason: 'only Best moves it');
    final tags = NavWays.tags([a, b], stops: stops);
    expect(tags[b], contains('stop'));
    expect(tags[a], isNot(contains('stop')));
    expect(NavWays.endStops(a), (on: '11111', off: '55555'));
    expect(NavWays.usesPreferredStop(a, (from: <String>[], to: ['55555'])), isTrue, reason: 'off at one at the end');
  });

  test('sync: sent in the site\'s shape, checked, and taken onto each place', () {
    NavWays.setPlaceStops(1.3, 103.77, ['22222', '33333']);
    final sent = jsonDecode(jsonEncode(ownFavs())) as Map;
    final arrange = {for (final a in sent['arrange'] as List) a['field']: a['value']};
    expect(arrange['stops'], '[["1.30000,103.77000",["22222","33333"]]]', reason: 'as js/places.js stopsValue makes it');
    final other = cleanFavs({
      'arrange': [
        {'field': 'stops', 'value': jsonEncode([['1.30000,103.77000', ['11111', 'nope']], ['1.34010,103.80010', ['55555']], ['bad', ['1']]])},
        {'field': 'stops', 'value': 'not json'},
      ],
    })!;
    expect(other['arrange']!.length, 1, reason: 'junk left out');
    expect(mergeFavs(other), 1);
    expect(NavWays.placeStops(1.3, 103.77), ['11111']);
    expect(NavWays.placeStops(1.3401, 103.8001), ['55555']);
    expect(mergeFavs(other), 0, reason: 'nothing twice');
  });

  test('sync: a place\'s buses and Settings\' preferred buses go too', () {
    NavWays.setPlaceBuses(1.3, 103.77, ['228', '69']);
    NavWays.preferred = ['14'];
    final sent = jsonDecode(jsonEncode(ownFavs())) as Map;
    final arrange = {for (final a in sent['arrange'] as List) a['field']: a['value']};
    final settings = {for (final s in sent['settings'] as List) s['field']: s['value']};
    expect(arrange['buses'], '[["1.30000,103.77000",["228","69"]]]', reason: 'as js/places.js busesValue makes it');
    expect(settings['nav.buses'], '14');
    final other = cleanFavs({
      'arrange': [
        {'field': 'buses', 'value': jsonEncode([['1.30000,103.77000', ['5', '5', 'not a bus!']], ['1.34010,103.80010', ['21']]])},
      ],
      'settings': [
        {'field': 'nav.buses', 'value': '222 225G'},
        {'field': 'nav.buses', 'value': 'way too long!'},
      ],
    })!;
    expect(other['arrange']!.length, 1);
    expect(other['settings']!.length, 1, reason: 'the bad one left out');
    expect(mergeFavs(other), 2);
    expect(NavWays.placeBuses(1.3, 103.77), ['5'], reason: 'checked one by one');
    expect(NavWays.placeBuses(1.3401, 103.8001), ['21']);
    expect(NavWays.preferred, ['222', '225G'], reason: 'replaced, as a setting is');
    expect(mergeFavs(other), 0, reason: 'nothing twice');
  });

  test('sync: Navigate\'s sort and the fare type go too', () {
    NavWays.sort = 'walk';
    NavWays.fareType = 'student';
    final sent = jsonDecode(jsonEncode(ownFavs())) as Map;
    final settings = {for (final s in sent['settings'] as List) s['field']: s['value']};
    expect(settings['nav.sort'], 'walk');
    expect(settings['nav.fare'], 'student');
    final other = cleanFavs({
      'settings': [
        {'field': 'nav.sort', 'value': 'sideways'},
        {'field': 'nav.sort', 'value': 'changes'},
        {'field': 'nav.fare', 'value': 'senior'},
      ],
    })!;
    expect(other['settings']!.length, 2, reason: 'the bad one left out');
    expect(mergeFavs(other), 2);
    expect(NavWays.sort, 'changes');
    expect(NavWays.fareType, 'senior');
  });

  testWidgets('the form: the stops within 400 m to tick, nearest first, kept as they are ticked', (t) async {
    late BuildContext ctx;
    await t.pumpWidget(MaterialApp(theme: AppLook.I.theme(Brightness.light), home: Builder(builder: (c) {
      ctx = c;
      return const Scaffold();
    })));
    final home = Places.all().firstWhere((p) => p.key == 'home');
    final done = editPlace(ctx, home);
    await t.pumpAndSettle();
    for (final code in ['11111', '22222', '33333']) {
      expect(find.byKey(ValueKey('place.stop.$code')), findsOneWidget, reason: code);
    }
    expect(find.byKey(const ValueKey('place.stop.44444')), findsNothing, reason: '600 m off');
    expect(find.text('11111 · 100 m away'), findsOneWidget);
    expect(t.getTopLeft(find.byKey(const ValueKey('place.stop.11111'))).dy, lessThan(t.getTopLeft(find.byKey(const ValueKey('place.stop.22222'))).dy));
    expect(find.text('Cancel'), findsNothing, reason: 'a saved place ends in one Done');
    expect(find.text('Save'), findsNothing);
    await t.ensureVisible(find.byKey(const ValueKey('place.stop.33333')));
    await t.tap(find.byKey(const ValueKey('place.stop.33333')));
    await t.pump();
    expect(NavWays.placeStops(1.3, 103.77), ['33333'], reason: 'kept at once, nothing pressed');
    await t.tap(find.byKey(const ValueKey('place.stop.22222')));
    await t.pump();
    expect(NavWays.placeStops(1.3, 103.77), ['22222', '33333'], reason: 'in the order the list shows them');
    await t.tap(find.byKey(const ValueKey('place.stop.33333')));
    await t.pump();
    expect(NavWays.placeStops(1.3, 103.77), ['22222'], reason: 'an unticked stop is removed at once');
    await t.tap(find.byKey(const ValueKey('place.stop.33333')));
    await t.pump();
    // A preferred bus added and removed as it's typed.
    await t.enterText(find.byType(TextField), '228 69');
    expect(NavWays.placeBuses(1.3, 103.77), ['228', '69']);
    await t.enterText(find.byType(TextField), '228');
    expect(NavWays.placeBuses(1.3, 103.77), ['228']);
    expect(find.bySemanticsLabel('Saved'), findsOneWidget, reason: 'said to a screen reader');
    await t.ensureVisible(find.text('Done'));
    await t.tap(find.text('Done'));
    await t.pumpAndSettle();
    await done;
    expect(NavWays.placeStops(1.3, 103.77), ['22222', '33333']);
    expect(NavWays.placeBuses(1.3, 103.77), ['228']);
  });

  testWidgets('the form: closed without Done (back), nothing kept is lost', (t) async {
    late BuildContext ctx;
    await t.pumpWidget(MaterialApp(theme: AppLook.I.theme(Brightness.light), home: Builder(builder: (c) {
      ctx = c;
      return const Scaffold();
    })));
    final home = Places.all().firstWhere((p) => p.key == 'home');
    final done = editPlace(ctx, home);
    await t.pumpAndSettle();
    await t.ensureVisible(find.byKey(const ValueKey('place.stop.11111')));
    await t.tap(find.byKey(const ValueKey('place.stop.11111')));
    await t.enterText(find.byType(TextField), '10');
    await t.pump();
    Navigator.of(ctx).pop();
    await t.pumpAndSettle();
    await done;
    expect(NavWays.placeStops(1.3, 103.77), ['11111']);
    expect(NavWays.placeBuses(1.3, 103.77), ['10']);
  });

  testWidgets('a new place still has its Save and Cancel, and stores nothing until Save', (t) async {
    late BuildContext ctx;
    await t.pumpWidget(MaterialApp(theme: AppLook.I.theme(Brightness.light), home: Builder(builder: (c) {
      ctx = c;
      return const Scaffold();
    })));
    final done = editPlace(ctx);
    await t.pumpAndSettle();
    expect(find.text('Save'), findsOneWidget);
    expect(find.text('Cancel'), findsOneWidget);
    expect(find.text('Done'), findsNothing);
    await t.enterText(find.byType(TextField).last, '10');
    expect(NavWays.placeBuses(1.3, 103.77), isEmpty);
    expect(Store.I.get(NavWays.placeBusesKey), isNull, reason: 'a new place has no point yet, so nothing is stored');
    await t.tap(find.text('Cancel'));
    await t.pumpAndSettle();
    await done;
  });

  testWidgets('under a place: each stop\'s next buses, soonest first', (t) async {
    final real = Api.fake;
    Api.fake = (path) async {
      if (!path.startsWith('bus-arrivals')) return null;
      final code = Uri.parse('x?${path.split('?').last}').queryParameters['stop'];
      if (code == '22222') return {'busStopCode': code, 'services': []};
      return {
        'busStopCode': code,
        'services': [
          {'serviceNo': '151', 'next': {'eta_ms': 185000}, 'next2': {'eta_ms': 605000}},
          {'serviceNo': '96', 'next': {'eta_ms': 30000}},
        ],
      };
    };
    addTearDown(() => Api.fake = real);
    await t.pumpWidget(MaterialApp(theme: AppLook.I.theme(Brightness.light), home: const Scaffold(body: PlaceLiveStops(codes: ['22222', '33333']))));
    await t.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 50)));
    await t.pump();
    expect(find.text('Mid Home  22222', findRichText: true), findsOneWidget);
    expect(find.text('No buses coming'), findsOneWidget);
    expect(find.text('96 Arr · 151 3 min'), findsOneWidget);
    await t.pumpWidget(const SizedBox());
  });
}
