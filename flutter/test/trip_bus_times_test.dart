// Your bus's timings on a trip (help desk 20261202-SYF3), as the site's js/trip.js has them
// (scripts/trip-board-times-test.cjs): while you wait at the stop, the first note, under the trip
// bar and on the trip screen, says your bus's next three times, with Timings; and each bus part of
// the timeline has a Timings button, a later one after a change too.
import 'package:material_ui/material_ui.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sgbus_timings/api/api.dart';
import 'package:sgbus_timings/data/location.dart';
import 'package:sgbus_timings/data/store.dart';
import 'package:sgbus_timings/data/when.dart';
import 'package:sgbus_timings/features/trips/trip.dart';
import 'package:sgbus_timings/features/trips/trip_timeline.dart';
import 'package:sgbus_timings/features/trips/trip_watch.dart';
import 'package:sgbus_timings/native/native_bridge.dart';
import 'package:sgbus_timings/theme/theme.dart';

const _stop = [1.3712, 103.8495];
final _legs = [
  TripLeg(kind: 'bus', label: '255', service: '255', board: '54321', alight: '54329', to: 'Ang Mo Kio Int', points: const [_stop, [1.3722, 103.8485], [1.3732, 103.8475]], names: const ['Sing Huat Hardware', 'Blk 330', 'Ang Mo Kio Int'], minutes: 6, wait: 4),
  TripLeg(kind: 'walk', label: 'Walk', to: 'Opp Ang Mo Kio Int', points: const [[1.3732, 103.8475], [1.3735, 103.8478]], names: const ['Ang Mo Kio Int', 'Opp Ang Mo Kio Int'], minutes: 2),
  TripLeg(kind: 'bus', label: '190', service: '190', board: '54339', alight: '54349', to: 'Blk 120', points: const [[1.3735, 103.8478], [1.3745, 103.8468]], names: const ['Opp Ang Mo Kio Int', 'Blk 120'], minutes: 5, wait: 6),
];

var _now = DateTime.utc(2026, 12, 2, 1);

/// What bus-arrivals answers: the 255's next times from now, in ms.
var _times = <int?>[];

Future<void> _start(List<int?> times) async {
  Trip.I.stop();
  _times = times;
  _now = DateTime.utc(2026, 12, 2, 1);
  await Trip.I.start(title: 'A trip', legs: _legs);
  // The first tick's check of the stop, answered.
  for (var i = 0; i < 10; i++) {
    await Future<void>.delayed(Duration.zero);
  }
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  setUpAll(() {
    Store.memory();
    Native.fake(const ['trip'], (plugin, method, options) async => <String, dynamic>{});
    Locate.fake = Fix(_stop[0], _stop[1]);
    When.now = () => _now;
    Trip.I.paceState = null;
    Api.fake = (path) async {
      if (!path.startsWith('bus-arrivals')) return null;
      Map? bus(int i) => i < _times.length && _times[i] != null ? {'eta_ms': _times[i]} : null;
      return {
        'services': [
          {'serviceNo': '255', 'next': bus(0), 'next2': bus(1), 'next3': bus(2)},
        ],
      };
    };
    TripWatch.I.start();
  });
  tearDownAll(() {
    Trip.I.stop();
    Api.fake = null;
    Native.fake(const [], null);
    When.now = DateTime.now;
  });

  // First, before the trips started below leave anything behind.
  testWidgets('the timeline: Timings on each bus part, none on the walk', (tester) async {
    final t = Trip.I;
    t.stop();
    t.id = 'test';
    t.leg = 0;
    t.pos = 0;
    t.legs = _legs;
    addTearDown(() {
      t.id = null;
      t.legs = [];
    });
    // Tall enough for every part, so none is scrolled out of view.
    tester.view.physicalSize = const Size(800, 2000);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(MaterialApp(
      theme: AppLook.I.theme(Brightness.light, contrast: false),
      home: Scaffold(body: SingleChildScrollView(child: TripTimeline(changing: false, onChangeAt: (_, _) {}))),
    ));
    await tester.pump();
    expect(find.byKey(const ValueKey('tlTimes:0')), findsOneWidget);
    expect(find.byKey(const ValueKey('tlTimes:1')), findsNothing);
    expect(find.byKey(const ValueKey('tlTimes:2')), findsOneWidget);
    expect(find.text('Timings'), findsNWidgets(2));
  });

  test('waiting: your bus\'s next three times, first, with Timings', () async {
    await _start([70000, 13 * 60000, 20 * 60000]);
    const said = '255 at Sing Huat Hardware: 1 min, 13 min, 20 min';
    expect(TripWatch.I.mineText(), said);
    final first = TripWatch.I.notes().first;
    expect(first.text, said);
    expect(first.action, 'Timings');
    expect(first.onTap, isNotNull);
  });

  test('under a minute says arriving; one gone by is left out', () async {
    await _start([-40000, 50000, 9 * 60000]);
    expect(TripWatch.I.mineText(), '255 at Sing Huat Hardware: arriving, 9 min');
  });

  test('counts down, and goes once the last check is a minute old', () async {
    await _start([5 * 60000, 15 * 60000]);
    _now = _now.add(const Duration(seconds: 50));
    expect(TripWatch.I.mineText(), '255 at Sing Huat Hardware: 4 min, 14 min');
    _now = _now.add(const Duration(seconds: 15));
    expect(TripWatch.I.mineText(), isNull);
  });

  test('no times heard: no note', () async {
    await _start([]);
    expect(TripWatch.I.mineText(), isNull);
  });

  test('on board: no note', () async {
    await _start([3 * 60000]);
    expect(TripWatch.I.mineText(), isNotNull);
    Trip.I.boarded = true;
    expect(TripWatch.I.mineText(), isNull);
    Trip.I.boarded = false;
  });
}
