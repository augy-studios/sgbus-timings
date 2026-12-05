// End trip once you've got off at the last stop (features/trips/trip.dart, offLastRide): the trip
// counts as got there, earning its uwuCoins (data/rewards.dart) and kept as arrived in Your trips,
// as on the site (scripts/trip-end-by-hand-test.cjs). Ended before the last stop, or with the ride
// skipped through with Next, it earns nothing.
import 'package:flutter_test/flutter_test.dart';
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

  test('ended before the last station: nothing, and kept as ended early', () async {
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
