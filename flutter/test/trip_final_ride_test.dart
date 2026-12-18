// A trip's last ride isn't ended early, nor judged false for it (bug report 2VEY: "Early trigger of
// destination reached causes final leg to be marked as false ride"), as the site's
// scripts/trip-final-ride-test.cjs has it. The trip is made up: a bus (56) with six stops 400 m apart,
// the trip's last (and only) part, taking ten minutes.
//
//   - the clock alone, with the fixes stopped a stop short, doesn't end the trip at the last stop; a
//     fix at the stop does, and the ride counts;
//   - a fix 180 m short of the last stop doesn't end it either;
//   - with no fix ever coming back, the clock ends it well after the ride's time, and the ride, which
//     the location saw you board and go along, still counts;
//   - a ride never seen at its start isn't held, and doesn't count; with no location the clock ends it.
import 'package:flutter_test/flutter_test.dart';
import 'package:sgbus_timings/data/location.dart';
import 'package:sgbus_timings/data/rewards.dart';
import 'package:sgbus_timings/data/store.dart';
import 'package:sgbus_timings/data/when.dart';
import 'package:sgbus_timings/features/trips/trip.dart';
import 'package:sgbus_timings/native/native_bridge.dart';

final _pts = [for (var i = 0; i < 6; i++) [1.30 + i * 0.0036, 103.80]];
final _names = [for (var i = 0; i < 6; i++) 'S$i'];

TripLeg _bus() => TripLeg(kind: 'bus', label: 'Bus 56', service: '56', to: 'S5', points: _pts, names: _names, minutes: 10);

var _now = DateTime.utc(2026, 12, 18, 1);
void _later(int seconds) => _now = _now.add(Duration(seconds: seconds));

Future<void> _start() async {
  Store.memory();
  Native.fake(const ['trip'], (plugin, method, options) async => <String, dynamic>{});
  Locate.fake = Fix(_pts[0][0], _pts[0][1]);
  _now = DateTime.utc(2026, 12, 18, 1);
  When.now = () => _now;
  Trip.I.paceState = null;
  await Trip.I.start(title: 'A trip', legs: [_bus()]);
}

void _at(int stop) => Trip.I.onFix(Fix(_pts[stop][0], _pts[stop][1], accuracy: 10));

int _rides() => (((RideCheck.record()['buses'] as Map)['56'] as Map?)?['n'] as num?)?.toInt() ?? 0;

/// Rides for real to stop 4: at the start, then a stop a minute.
void _rideToFour() {
  _at(0);
  _later(60);
  _at(0);
  for (final s in [1, 2, 3, 4]) {
    _later(60);
    _at(s);
  }
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  tearDown(() {
    Trip.I.stop();
    Native.fake(const [], null);
    When.now = DateTime.now;
  });

  test('the clock alone, with the fixes stopped a stop short, does not end it; a fix at the stop does', () async {
    await _start();
    _rideToFour();
    _later(4 * 60);
    Trip.I.debugTick();
    expect(Trip.I.arrived, isFalse, reason: 'the location never saw you at the last stop');
    expect(_rides(), 0);
    _at(5);
    expect(Trip.I.arrived, isTrue);
    expect(_rides(), 1);
  });

  test('a fix 180 m short of the last stop does not end it', () async {
    await _start();
    _rideToFour();
    _later(3 * 60);
    Trip.I.onFix(Fix(_pts[5][0] - 0.0016, _pts[5][1], accuracy: 10));
    expect(Trip.I.arrived, isFalse);
    _later(20);
    _at(5);
    expect(Trip.I.arrived, isTrue);
    expect(_rides(), 1);
  });

  test('no fix ever again: the clock ends it well after its time, and the ride still counts', () async {
    await _start();
    _rideToFour();
    for (var i = 0; i < 80; i++) {
      _later(30);
      Trip.I.debugTick();
    }
    expect(Trip.I.arrived, isTrue);
    expect(_rides(), 1, reason: 'seen aboard and along the way, ended a little early by the clock');
  });

  test('never seen at its start: not held, and not counted', () async {
    await _start();
    Trip.I.onFix(Fix(1.40, 103.90, accuracy: 10));
    for (var i = 0; i < 80; i++) {
      _later(30);
      Trip.I.debugTick();
    }
    expect(_rides(), 0);
  });

  test('holdEnd, as a unit', () {
    final leg = _bus().toJson();
    expect(RideCheck.holdEnd(leg, {'startAt': 1, 'atEnd': false}, 10 * 60000), isTrue);
    expect(RideCheck.holdEnd(leg, {'startAt': 1, 'atEnd': true}, 10 * 60000), isFalse);
    expect(RideCheck.holdEnd(leg, {'startAt': null}, 10 * 60000), isFalse);
    expect(RideCheck.holdEnd(leg, {'startAt': 1}, 60 * 60000), isFalse, reason: 'long overdue');
  });
}
