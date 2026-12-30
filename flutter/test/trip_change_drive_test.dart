// Change here's Drive all the way and Cycle all the way (features/trips/trip_change.dart; the site's
// js/trip.js changeAt, renderChange does the same): after the bus and train ways, always for the
// drive, for the bike only with one set in Settings; timed by the route (/api/walk). Drive asks
// about Waze first and switches only on an answer; the trip is then the ride to the stop, and a drive
// leg from there to where it ends. Undo puts it back.
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:sgbus_timings/api/api.dart';
import 'package:sgbus_timings/app/nav.dart';
import 'package:sgbus_timings/data/location.dart';
import 'package:sgbus_timings/data/store.dart';
import 'package:sgbus_timings/data/when.dart';
import 'package:sgbus_timings/features/trips/trip.dart';
import 'package:sgbus_timings/features/trips/trip_change.dart';
import 'package:sgbus_timings/features/trips/trip_watch.dart';
import 'package:sgbus_timings/native/native_bridge.dart';
import 'package:sgbus_timings/theme/theme.dart';

import 'shots/harness.dart';

final _north = [for (var i = 0; i < 8; i++) [1.30 + i * 0.0036, 103.80]];
const _endAt = [1.35, 103.86];

Future<void> _start(WidgetTester t, {bool bike = false, bool nav = true}) async {
  Store.memory();
  if (bike) Store.I.put('sgbus_bike', 'on');
  Native.available = false;
  Locate.fake = Fix(_north[0][0], _north[0][1]);
  When.now = () => DateTime.utc(2026, 12, 15, 1);
  Trip.I.paceState = null;
  Api.fake = (path) async {
    if (path.startsWith('walk')) return {'minutes': 12.4};
    if (path.startsWith('nav')) return nav ? {'options': []} : throw Exception('down');
    return null;
  };
  await t.runAsync(() => Trip.I.start(
      title: 'To the end',
      legs: [TripLeg(kind: 'bus', label: 'Bus 1', to: 'End 1', points: _north, names: [for (var i = 0; i < 8; i++) 'N$i'], minutes: 14, service: '1')],
      to: {'label': 'The end', 'lat': _endAt[0], 'lng': _endAt[1]}));
  t.view.physicalSize = const Size(412, 2400);
  t.view.devicePixelRatio = 1;
  addTearDown(t.view.reset);
  await t.pumpWidget(MaterialApp(
    navigatorKey: AppNav.navigatorKey,
    theme: AppLook.I.theme(Brightness.light),
    home: Scaffold(body: Builder(builder: (c) => TextButton(onPressed: () => TripChange.changeAt(c, 0, 3), child: const Text('open')))),
  ));
  await t.tap(find.text('open'));
  await settle(t);
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  tearDown(() async {
    Api.fake = null;
    await Trip.I.stop(record: false);
    When.now = DateTime.now;
  });

  testWidgets('Drive is offered with no way on found; cycle only with a bike; minutes from the route', (t) async {
    await _start(t);
    expect(find.text('Drive all the way'), findsOneWidget);
    expect(find.text('Cycle all the way'), findsNothing);
    expect(find.textContaining('~12 min, there by'), findsOneWidget);
    expect(find.textContaining('Drive from N3'), findsOneWidget);
  });

  testWidgets('and when the lookup failed', (t) async {
    await _start(t, nav: false);
    expect(find.text('Drive all the way'), findsOneWidget);
  });

  testWidgets('with a bike set, Cycle all the way too, with the bike\'s extra minutes', (t) async {
    await _start(t, bike: true);
    expect(find.text('Cycle all the way'), findsOneWidget);
    expect(find.textContaining('~14 min, there by'), findsOneWidget);
  });

  testWidgets('Drive asks Waze: closed unanswered changes nothing; Stay here drives; Undo puts it back', (t) async {
    await _start(t);
    final legs = Trip.I.legs;
    await t.tap(find.text('Drive all the way'));
    await settle(t);
    expect(find.text('Drive with Waze?'), findsOneWidget);
    await t.tapAt(const Offset(2, 2));
    await settle(t);
    expect(identical(Trip.I.legs, legs), isTrue, reason: 'dismissed: nothing changed');

    await t.tap(find.text('open'));
    await settle(t);
    await t.tap(find.text('Drive all the way'));
    await settle(t);
    await t.tap(find.byKey(const ValueKey('waze.stay')));
    await settle(t);
    expect(Trip.I.legs.length, 2);
    expect(Trip.I.legs.first.points.length, 4, reason: 'the ride, to the stop');
    final d = Trip.I.legs.last;
    expect(d.foot, 'drive');
    expect(d.points.first, _north[3]);
    expect(d.points.last, _endAt);
    expect(Trip.I.ways, isNull);
    expect(Trip.I.switchedNote, 'Changed at N3. Drive the rest of the way, ~12 min.');
    Trip.I.undo();
    expect(Trip.I.legs.length, 1);
    expect(Trip.I.legs.first.points.length, 8);
  });

  testWidgets('Cycle switches straight away', (t) async {
    await _start(t, bike: true);
    await t.tap(find.text('Cycle all the way'));
    await settle(t);
    expect(find.text('Drive with Waze?'), findsNothing);
    expect(Trip.I.legs.last.foot, 'cycle');
    expect(Trip.I.switchedNote, startsWith('Changed at N3. Cycle the rest of the way, ~14 min.'));
  });

  testWidgets('a new trip says nothing of a change to the last one, and has no Undo back to it (bug report 20261230-NVUU)', (t) async {
    await _start(t, bike: true);
    await t.tap(find.text('Cycle all the way'));
    await settle(t);
    expect(Trip.I.switchedNote, isNotNull);
    expect(Trip.I.legs.last.foot, 'cycle');
    for (final stopped in [true, false]) {
      if (stopped) await t.runAsync(() => Trip.I.stop(record: false));
      final next = [TripLeg(kind: 'bus', label: 'Bus 2', to: 'End 2', points: _north, names: [for (var i = 0; i < 8; i++) 'S$i'], minutes: 14, service: '2')];
      await t.runAsync(() => Trip.I.start(title: 'Another', legs: next));
      expect(Trip.I.switchedNote, isNull);
      expect(TripWatch.I.notes().where((n) => n.action == 'Undo'), isEmpty);
      Trip.I.undo();
      expect(Trip.I.legs.single.service, '2', reason: 'nothing to undo');
      // And over a trip still going, changed too.
      Trip.I.replan(next, note: 'Changed.');
      expect(Trip.I.switchedNote, 'Changed.');
    }
  });
}
