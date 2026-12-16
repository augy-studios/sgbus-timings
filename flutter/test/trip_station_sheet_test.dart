// A station on a trip's timeline: tapping it, on a train ride, opens Explorer's station card in a
// sheet over the trip, with Show on the map at its foot (the site's js/trip.js does the same). A
// bus stop still opens its timings.
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:sgbus_timings/app/nav.dart';
import 'package:sgbus_timings/data/location.dart';
import 'package:sgbus_timings/data/network.dart';
import 'package:sgbus_timings/data/stops.dart';
import 'package:sgbus_timings/features/map/live_map.dart';
import 'package:sgbus_timings/features/map/map_card.dart';
import 'package:sgbus_timings/features/nav/doors.dart' show DoorRowView;
import 'package:sgbus_timings/features/timings/trains_screen.dart' show TrainsCompact;
import 'package:sgbus_timings/features/timings/stop_screen.dart';
import 'package:sgbus_timings/features/trips/trip.dart';
import 'package:sgbus_timings/features/trips/trip_timeline.dart';
import 'package:sgbus_timings/theme/theme.dart';

import 'package:sgbus_timings/data/doors.dart';

import 'shots/harness.dart';

// Tanjong Pagar, Outram Park and Tiong Bahru, as rail-stations.json has them.
const _rail = [
  ['Tanjong Pagar', 1.276574, 103.845884],
  ['Outram Park', 1.280685, 103.840241],
  ['Tiong Bahru', 1.286095, 103.827642],
];

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  setUp(() async {
    await stillData();
    Locate.fake = const Fix(1.2766, 103.8459, accuracy: 8);
  });
  tearDown(() async {
    await Trip.I.stop(record: false);
    LiveMap.preview = false;
  });

  Future<void> start(WidgetTester t) async {
    // A bus ride from the route list, then the train from Tanjong Pagar to Tiong Bahru.
    final no = BusNet.servicesAtStop('84009').first;
    final dir = BusNet.directions(no).first;
    final codes = BusNet.runStops(no, dir).skip(BusNet.runStops(no, dir).indexOf('84009')).take(4).toList();
    final bus = TripLeg(
        kind: 'bus', label: 'Bus $no', to: Stops.nameOf(codes.last), points: [for (final c in codes) [Stops.of(c)!.lat!, Stops.of(c)!.lng!]],
        names: [for (final c in codes) Stops.nameOf(c)], minutes: 6, service: no, board: codes.first, alight: codes.last, codes: codes);
    final train = TripLeg(
        kind: 'train', label: 'East West Line', to: 'Tiong Bahru', points: [for (final s in _rail) [s[1] as double, s[2] as double]],
        names: [for (final s in _rail) s[0] as String], minutes: 6);
    await t.runAsync(() => Trip.I.start(title: 'A trip', legs: [bus, train]));
    t.view.physicalSize = const Size(412, 2400);
    t.view.devicePixelRatio = 1;
    addTearDown(t.view.reset);
    await t.pumpWidget(MaterialApp(
      navigatorKey: AppNav.navigatorKey,
      theme: AppLook.I.theme(Brightness.light),
      home: const Scaffold(body: SingleChildScrollView(child: TripTimeline(changing: false, onChangeAt: _none))),
    ));
    await settle(t);
  }

  testWidgets('a station opens its card: name, codes, trains, doors, and Show on the map opens Explorer there', (t) async {
    await start(t);
    await t.tap(find.text('Outram Park'));
    await settle(t);
    expect(find.byType(StationCardBody), findsOneWidget);
    expect(find.text('Outram Park'), findsNWidgets(2), reason: 'the timeline row, and the sheet');
    for (final c in ['EW16', 'NE3', 'TE17']) {
      expect(find.text(c), findsWidgets);
    }
    expect(find.text('How crowded'), findsOneWidget);
    // A platform's trains and its doors.
    expect(find.textContaining('Towards'), findsWidgets);
    expect(find.byType(TrainsCompact), findsWidgets);
    expect(find.byType(DoorRowView), findsWidgets);
    // It opens on the platform the ride goes on from: the East West Line's, on to Tiong Bahru.
    final slides = MrtDoors.station(['EW16', 'NE3', 'TE17']);
    final want = slides.indexWhere((p) => p.line == 'EW' && p.next == 'Tiong Bahru');
    expect(want, greaterThan(0), reason: 'not the first page, or this would prove nothing');
    expect(find.textContaining('${want + 1} of ${slides.length}'), findsOneWidget);
    // The page arrows.
    expect(find.byIcon(Icons.chevron_right), findsOneWidget);
    await t.tap(find.byIcon(Icons.chevron_right));
    await settle(t);
    expect(find.textContaining('${(want + 1) % slides.length + 1} of'), findsOneWidget);

    await t.ensureVisible(find.text('Show on the map'));
    await t.tap(find.text('Show on the map'));
    await settle(t);
    expect(find.byType(BottomSheet), findsNothing, reason: 'the sheet closed');
    final map = find.byType(LiveMap);
    expect(map, findsOneWidget);
    expect(t.widget<LiveMap>(map).mode, MapMode.explore);
    expect(t.widget<LiveMap>(map).startAt!.codes, ['EW16', 'NE3', 'TE17']);
    expect(find.byType(MapCardBubble), findsOneWidget, reason: 'its card open');
    AppNav.navigatorKey.currentState!.pop();
    await settle(t);
  });

  testWidgets('the first and the last station open it too', (t) async {
    await start(t);
    for (final name in ['Tanjong Pagar', 'Tiong Bahru']) {
      await t.tap(find.text(name));
      await settle(t);
      expect(find.byType(StationCardBody), findsOneWidget, reason: name);
      await t.tap(find.byTooltip('Close'));
      await settle(t);
      expect(find.byType(StationCardBody), findsNothing);
    }
  });

  testWidgets('a bus stop still opens its timings', (t) async {
    await start(t);
    final first = Trip.I.legs.first;
    await t.tap(find.text(first.names[1]).first);
    await settle(t);
    expect(find.byType(StationCardBody), findsNothing);
    expect(find.byType(StopScreen), findsOneWidget);
  });
}

void _none(int a, int b) {}
