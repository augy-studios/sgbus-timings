// Routines' stop picker (lib/features/reminders/stop_picker.dart), as the site's
// scripts/routines-stop-picker-test.cjs: Add a routine, and the pencil that edits one, offer a
// search (the main search's own, by name or by code), stops near you (only if location is already
// allowed, and never asked for), recent stops (newest first, once each, eight at most), and
// favourites; picking a stop offers its buses, and an edited routine keeps the ones that also call
// there.
import 'dart:convert';

import 'package:material_ui/material_ui.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sgbus_timings/app/nav.dart';
import 'package:sgbus_timings/data/location.dart';
import 'package:sgbus_timings/data/network.dart';
import 'package:sgbus_timings/data/stops.dart';
import 'package:sgbus_timings/data/store.dart';
import 'package:sgbus_timings/features/reminders/reminders.dart';
import 'package:sgbus_timings/features/reminders/stop_picker.dart';
import 'package:sgbus_timings/native/native_bridge.dart';
import 'package:sgbus_timings/theme/theme.dart';

// Two stops by Clementi (where the phone is), one on Kent Ridge, and twelve far away in Bedok.
final _rows = <Map<String, Object?>>[
  {'c': '17179', 'n': 'Clementi Stn Exit B', 'r': 'Commonwealth Ave West', 'la': 1.31509, 'lo': 103.76516},
  {'c': '17009', 'n': 'Clementi Int', 'r': 'Clementi Ave 3', 'la': 1.31560, 'lo': 103.76460},
  {'c': '16009', 'n': 'Kent Ridge Ter', 'r': 'Kent Ridge Cres', 'la': 1.29452, 'lo': 103.76918},
  for (var i = 0; i < 12; i++) {'c': '840${i.toString().padLeft(2, '0')}', 'n': 'Bedok Stop $i', 'r': 'Bedok Rd', 'la': 1.3236 + i * 0.0003, 'lo': 103.93},
];

// 96 and 183 at Clementi Stn, 183 and 33 at Kent Ridge, 33 at Bedok 0.
const _routes = {
  'services': {'96': {}, '183': {}, '33': {}},
  'runs': {
    '96': {'1': {'stops': ['17179', '17009'], 'times': []}},
    '183': {'1': {'stops': ['17179', '16009'], 'times': []}},
    '33': {'1': {'stops': ['16009', '84000'], 'times': []}},
  },
};

final _routine = {'id': 'r1', 'code': '17179', 'name': 'Clementi Stn Exit B', 'buses': ['96', '183'], 'time': '0745', 'days': [1, 2, 3, 4, 5]};

Map<String, Object?> _recent(String code, int minutesAgo) => {
      'kind': 'stop',
      'label': 'Bedok Stop ${int.parse(code.substring(3))}',
      'sub': 'Bus stop $code',
      'code': code,
      'at': DateTime.now().millisecondsSinceEpoch - minutesAgo * 60000,
    };

void _data({List<Object?> recents = const [], List<Object?> favs = const [], List<Object?> routines = const [], bool allowed = false}) {
  Store.memory({
    if (recents.isNotEmpty) 'sgbus_recents': jsonEncode(recents),
    if (favs.isNotEmpty) 'sgbus_favs_v2': jsonEncode(favs),
    if (routines.isNotEmpty) 'sgbus_routines': jsonEncode(routines),
  });
  Stops.useRows(_rows);
  BusNet.index(Map<String, dynamic>.from(jsonDecode(jsonEncode(_routes)) as Map));
  Locate.fake = allowed ? const Fix(1.31509, 103.76516) : null;
  RoutineStops.locationAllowed = () async => allowed;
}

Future<void> _screen(WidgetTester t) async {
  Native.fake(const ['routines', 'lastbus'], (plugin, method, options) async => <String, dynamic>{});
  t.view.physicalSize = const Size(412, 1800);
  t.view.devicePixelRatio = 1;
  addTearDown(t.view.reset);
  await t.pumpWidget(MaterialApp(navigatorKey: AppNav.navigatorKey, theme: AppLook.I.theme(Brightness.light), home: const RoutinesScreen()));
  await t.pumpAndSettle();
}

String _chosen(WidgetTester t) => t.widgetList<Text>(find.textContaining('Stop: ')).first.data ?? '';
TextField _busesField(WidgetTester t) => t.widget<TextField>(find.byType(TextField).last);

void main() {
  tearDown(() {
    Locate.fake = null;
    RoutineStops.locationAllowed = Locate.allowed;
    Native.fake(const [], null);
  });

  group('what the picker offers', () {
    test('search by name and by code, as the main search', () {
      _data();
      expect(RoutineStops.search('kent ridge').map((s) => s.code), contains('16009'));
      expect(RoutineStops.search('84009').first.code, '84009');
      expect(RoutineStops.search('zzzz nothing'), isEmpty);
    });

    test('recent: the stops searched, newest first, once each, eight at most, stops only', () {
      _data(recents: [
        _recent('84003', 1),
        _recent('84001', 2),
        {'kind': 'bus', 'label': 'Bus 96', 'sub': '', 'code': '96', 'at': DateTime.now().millisecondsSinceEpoch - 3 * 60000},
        _recent('84005', 4),
        _recent('84003', 5),
        _recent('84007', 6),
        _recent('84009', 7),
        _recent('84002', 8),
        _recent('84004', 9),
        _recent('84006', 10),
        _recent('84008', 11),
        _recent('84010', 12),
      ]);
      expect(RoutineStops.recent().map((s) => s.code).join(','), '84003,84001,84005,84007,84009,84002,84004,84006');
    });

    test('favourites, in the order kept', () {
      _data(favs: [
        {'code': '16009', 'name': 'Kent Ridge Ter'},
        {'code': '84002', 'name': ''},
      ]);
      expect(RoutineStops.favourites().map((s) => '${s.code}:${s.name}'), ['16009:Kent Ridge Ter', '84002:Bedok Stop 2']);
    });

    test('near you: nearest first, with distance, when location is allowed', () async {
      _data(allowed: true);
      final near = await RoutineStops.near();
      expect(near.take(3).map((s) => s.code), ['17179', '17009', '16009']);
      expect(near.every((s) => s.metres != null), isTrue);
      expect(near[1].spoken, contains('Clementi Int'));
      expect(near[1].spoken, contains('17009'));
      expect(near[1].spoken, contains(' m'));
    });

    test('near you: nothing, and location never looked up, when it is not allowed', () async {
      _data();
      var asked = 0;
      Locate.fake = null;
      RoutineStops.locationAllowed = () async {
        asked++;
        return false;
      };
      expect(await RoutineStops.near(), isEmpty);
      expect(asked, 1);
    });

    test('buses kept at a new stop: a number it has, or a wildcard that covers one', () {
      _data();
      expect(RoutineStops.keepBuses(['96', '183', '33'], '16009'), ['183', '33']);
      expect(RoutineStops.keepBuses(['96', '18*', '9*'], '16009'), ['18*']);
      expect(RoutineStops.keepBuses(['96'], '84005'), ['96'], reason: 'a stop with no buses listed keeps what was typed');
    });
  });

  group('Add a routine', () {
    testWidgets('no recents, favourites or location: only the search; Pick a stop', (t) async {
      _data();
      await _screen(t);
      expect(find.text('Pick a stop.'), findsOneWidget);
      expect(find.text('Near you'), findsNothing);
      expect(find.text('Recent'), findsNothing);
      expect(find.text('Favourites'), findsNothing);
      expect(find.widgetWithText(TextField, 'Stop'), findsOneWidget, reason: 'the search has a label');
    });

    testWidgets('search by name, then pick the stop and its buses', (t) async {
      _data();
      await _screen(t);
      await t.enterText(find.widgetWithText(TextField, 'Stop'), 'kent ridge');
      await t.pumpAndSettle();
      expect(find.text('Results'), findsOneWidget);
      await t.tap(find.byKey(const ValueKey('routine-stop:16009')));
      await t.pumpAndSettle();
      expect(_chosen(t), 'Stop: Kent Ridge Ter (16009)');
      expect(find.widgetWithText(FilterChip, '183'), findsOneWidget);
      expect(find.widgetWithText(FilterChip, '33'), findsOneWidget);
      expect(find.widgetWithText(FilterChip, '96'), findsNothing);
      await t.tap(find.widgetWithText(FilterChip, '183'));
      await t.pumpAndSettle();
      expect(_busesField(t).controller!.text, '183');
      await t.tap(find.text('Add'));
      await t.pumpAndSettle();
      final saved = Store.I.list(Reminders.routineKey).single as Map;
      expect(saved['code'], '16009');
      expect(saved['buses'], ['183']);
    });

    testWidgets('search by code; Enter picks the first match', (t) async {
      _data();
      await _screen(t);
      await t.enterText(find.widgetWithText(TextField, 'Stop'), '84009');
      await t.testTextInput.receiveAction(TextInputAction.search);
      await t.pumpAndSettle();
      expect(_chosen(t), 'Stop: Bedok Stop 9 (84009)');
    });

    testWidgets('recent, favourites and near you are offered, with distance and spoken names', (t) async {
      _data(recents: [_recent('84003', 1), _recent('84001', 2)], favs: [
        {'code': '16009', 'name': 'Kent Ridge Ter'},
      ], allowed: true);
      await _screen(t);
      expect(find.text('Near you'), findsOneWidget);
      expect(find.text('Recent'), findsOneWidget);
      expect(find.text('Favourites'), findsOneWidget);
      expect(find.byKey(const ValueKey('routine-stop:84003')), findsOneWidget);
      expect(find.bySemanticsLabel(RegExp(r'Clementi Int, Bus stop 17009, \d+ m')), findsOneWidget);
    });
  });

  group('Editing a routine', () {
    testWidgets('a new stop keeps the buses that also call there, and drops the rest', (t) async {
      _data(routines: [_routine]);
      await _screen(t);
      await t.tap(find.byTooltip('Edit routine'));
      await t.pumpAndSettle();
      expect(_chosen(t), 'Stop: Clementi Stn Exit B (17179)');
      expect(_busesField(t).controller!.text, '96, 183');
      await t.enterText(find.widgetWithText(TextField, 'Stop'), '16009');
      await t.pumpAndSettle();
      await t.tap(find.byKey(const ValueKey('routine-stop:16009')));
      await t.pumpAndSettle();
      expect(_busesField(t).controller!.text, '183');
      await t.tap(find.text('Save'));
      await t.pumpAndSettle();
      final saved = Store.I.list(Reminders.routineKey).single as Map;
      expect(saved['id'], 'r1');
      expect(saved['code'], '16009');
      expect(saved['buses'], ['183']);
    });
  });
}
