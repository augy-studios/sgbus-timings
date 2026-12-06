// End trip once you've got off at the last stop (features/trips/trip.dart, offLastRide): the trip
// counts as got there, earning its uwuCoins (data/rewards.dart) and kept as arrived in Your trips,
// as on the site (scripts/trip-end-by-hand-test.cjs). Ended sooner, it earns for the rides so far
// (Coins.forPart): the ride you're on by the stops your location saw you pass. With the ride
// skipped through with Next, nothing. A new trip started part-way along one ends it the same
// way, once Start trip has asked (Trip.okToStart).
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:sgbus_timings/app/nav.dart';
import 'package:sgbus_timings/data/location.dart';
import 'package:sgbus_timings/data/rewards.dart';
import 'package:sgbus_timings/data/store.dart';
import 'package:sgbus_timings/data/when.dart';
import 'package:sgbus_timings/features/trips/trip.dart';
import 'package:sgbus_timings/native/native_bridge.dart';

// The East-West Line from Bedok to Tanah Merah, 4 minutes, then a walk of about 600 m north.
final _bedok = [1.323935, 103.929995];
final _tanahMerah = [1.327262, 103.946513];
final _home = [1.332762, 103.946513];
TripLeg _train() => TripLeg(kind: 'train', label: 'EW Line', route: 'EW', to: 'Tanah Merah', points: [_bedok, _tanahMerah], names: const ['Bedok', 'Tanah Merah'], minutes: 4);
TripLeg _walk() => TripLeg(kind: 'walk', label: 'Walk', to: 'Home', points: [_tanahMerah, _home], names: const ['Tanah Merah', 'Home'], minutes: 8);

var _now = DateTime.utc(2026, 12, 5, 1);
void _later(int seconds) => _now = _now.add(Duration(seconds: seconds));
void _at(List<double> p) => Trip.I.onFix(Fix(p[0], p[1], accuracy: 10));

Future<void> _start() async {
  Store.memory();
  Native.available = false;
  Locate.fake = Fix(_bedok[0], _bedok[1]);
  _now = DateTime.utc(2026, 12, 5, 1);
  When.now = () => _now;
  await Trip.I.start(title: 'Home', legs: [_train(), _walk()]);
}

Map? _kept() {
  final kept = Store.I.list(Trip.tripsKey);
  return kept.isEmpty ? null : kept.last as Map;
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  tearDown(() async {
    await Trip.I.stop();
    When.now = DateTime.now;
  });

  test('off at the last station, on the walk: End trip earns the coins and counts as arrived', () async {
    await _start();
    _at(_bedok);
    _later(60);
    _at(_bedok);
    _later(4 * 60);
    _at(_tanahMerah);
    expect(Trip.I.leg, 1, reason: 'off the train and on the walk');
    _later(60);
    _at([_tanahMerah[0] + 0.001, _tanahMerah[1]]);
    expect(Trip.I.offLastRide, isTrue);
    await Trip.I.stop();
    expect(Trip.I.active, isFalse);
    expect(Coins.balance, greaterThan(0));
    expect(_kept()?['arrived'], isTrue);
  });

  test('ended part-way along a bus ride: the distance so far, kept as early', () async {
    // Eight stops about 1 km apart, north.
    final pts = [for (var i = 0; i < 8; i++) [1.30 + i * 0.009, 103.80]];
    Store.memory();
    Native.available = false;
    Locate.fake = Fix(pts[0][0], pts[0][1]);
    _now = DateTime.utc(2026, 12, 5, 1);
    When.now = () => _now;
    await Trip.I.start(title: 'North', legs: [TripLeg(kind: 'bus', label: 'Bus 14', to: 'S7', points: pts, names: [for (var i = 0; i < 8; i++) 'S$i'], minutes: 21)]);
    _at(pts[0]);
    for (var k = 1; k <= 5; k++) {
      _later(3 * 60);
      _at(pts[k]);
    }
    await Trip.I.stop();
    final e = Coins.log.firstWhere((e) => e['why'] == 'trip');
    expect(e['early'], isTrue);
    expect((e['parts'] as Map)['km'], 2, reason: 'about 5 km so far');
    expect((e['parts'] as Map).containsKey('finish'), isFalse);
    expect(Coins.balance, 2);
    expect(_kept()?['arrived'], isFalse);
  });

  test('ended before the last station of a ride with no stops between: nothing, and kept as ended early', () async {
    await _start();
    _at(_bedok);
    _later(60);
    _at(_bedok);
    _later(2 * 60);
    _at([(_bedok[0] + _tanahMerah[0]) / 2, (_bedok[1] + _tanahMerah[1]) / 2]);
    expect(Trip.I.offLastRide, isFalse);
    await Trip.I.stop();
    expect(Coins.balance, 0);
    expect(_kept()?['arrived'], isFalse);
  });

  test('a new trip started part-way along a bus ride: the old one earns the distance so far', () async {
    final pts = [for (var i = 0; i < 8; i++) [1.30 + i * 0.009, 103.80]];
    Store.memory();
    Native.available = false;
    Locate.fake = Fix(pts[0][0], pts[0][1]);
    _now = DateTime.utc(2026, 12, 5, 1);
    When.now = () => _now;
    await Trip.I.start(title: 'North', legs: [TripLeg(kind: 'bus', label: 'Bus 14', to: 'S7', points: pts, names: [for (var i = 0; i < 8; i++) 'S$i'], minutes: 21)]);
    final old = Trip.I.id;
    _at(pts[0]);
    for (var k = 1; k <= 5; k++) {
      _later(3 * 60);
      _at(pts[k]);
    }
    await Trip.I.start(title: 'Home', legs: [_train(), _walk()]);
    expect(Trip.I.active, isTrue);
    expect(Trip.I.id, isNot(old));
    final e = Coins.log.firstWhere((e) => e['why'] == 'trip');
    expect(e['trip'], old);
    expect(e['early'], isTrue);
    expect(Coins.balance, 2);
    expect(_kept()?['arrived'], isFalse);
  });

  testWidgets('Start trip asks first with a trip going: Cancel keeps it, End it and start goes on', (tester) async {
    await tester.pumpWidget(MaterialApp(navigatorKey: AppNav.navigatorKey, home: const SizedBox()));
    Store.memory();
    Native.available = false;
    expect(await Trip.I.okToStart(), isTrue, reason: 'no trip going: no question');
    await tester.runAsync(_start);
    var asked = Trip.I.okToStart();
    await tester.pumpAndSettle();
    expect(find.textContaining("You're on a trip: Home."), findsOneWidget);
    await tester.tap(find.text('Cancel'));
    await tester.pumpAndSettle();
    expect(await asked, isFalse);
    expect(Trip.I.active, isTrue);
    expect(Coins.log.where((e) => e['why'] == 'trip'), isEmpty);
    asked = Trip.I.okToStart();
    await tester.pumpAndSettle();
    await tester.tap(find.text('End it and start'));
    await tester.pumpAndSettle();
    expect(await asked, isTrue);
    Trip.I.arrived = true;
    expect(await Trip.I.okToStart(), isTrue, reason: 'one got there already: no question');
    Trip.I.arrived = false;
    await tester.runAsync(() => Trip.I.stop());
  });

  test('the ride skipped through with Next: nothing', () async {
    await _start();
    _at(_bedok);
    _later(60);
    Trip.I.step(1);
    expect(Trip.I.leg, 1);
    expect(Trip.I.offLastRide, isFalse);
    await Trip.I.stop();
    expect(Coins.balance, 0);
  });
}
