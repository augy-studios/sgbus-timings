// Spoken stops (Settings; trip.dart's speakProgress, Trip.speak; StopSpeaker.java): on a ride once
// you're on board, the next stop said as you pass each one, then the Get Off Alert and the last
// call said in place of it, and nothing at all with the setting off. As the site's js/trip.js and
// js/speak.js.
import 'package:flutter_test/flutter_test.dart';
import 'package:sgbus_timings/data/location.dart';
import 'package:sgbus_timings/data/store.dart';
import 'package:sgbus_timings/data/when.dart';
import 'package:sgbus_timings/features/trips/trip.dart';
import 'package:sgbus_timings/native/native_bridge.dart';

// Stops about 400 m apart along a straight road north.
final _pts = [for (var i = 0; i < 8; i++) [1.30 + i * 0.0036, 103.80]];
final _names = [for (var i = 0; i < 8; i++) 'S$i'];

var _now = DateTime.utc(2026, 12, 3, 1);
final _said = <String>[];

Future<void> _start({required bool speaking, String kind = 'bus'}) async {
  Store.memory({if (speaking) Trip.speakKey: 'true'});
  _said.clear();
  Native.fake(const ['trip'], (plugin, method, options) async {
    if (plugin == 'Trip' && method == 'speak') {
      _said.add('${options?['text']}');
      expect(options?['lang'], 'en');
      return {'said': true};
    }
    return <String, dynamic>{};
  });
  Locate.fake = Fix(_pts[0][0], _pts[0][1]);
  _now = DateTime.utc(2026, 12, 3, 1);
  When.now = () => _now;
  Trip.I.paceState = null;
  await Trip.I.start(title: 'A trip', legs: [TripLeg(kind: kind, label: kind == 'bus' ? 'Bus 65' : 'DT Line', to: 'S7', points: _pts, names: _names, minutes: 14)]);
}

void _at(int stop) {
  _now = _now.add(const Duration(seconds: 60));
  Trip.I.onFix(Fix(_pts[stop][0], _pts[stop][1], accuracy: 10));
}

Future<void> _settle() => Future<void>.delayed(Duration.zero);

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  tearDown(() {
    Trip.I.stop();
    Native.fake(const [], null);
    When.now = DateTime.now;
  });

  test('a bus: each next stop as you pass, then the Get Off Alert in place of it', () async {
    await _start(speaking: true);
    for (final s in [0, 1, 2, 3, 4, 5]) {
      _at(s);
    }
    await _settle();
    expect(_said.where((t) => t.startsWith('Next stop:')).toList(), ['Next stop: S2.', 'Next stop: S3.', 'Next stop: S4.', 'Next stop: S5.'],
        reason: 'once on board (a stop on), each one after, up to where the alert takes over');
    expect(_said.last, 'Get off in 2 stops, at S7.');
    expect(_said.toSet().length, _said.length, reason: 'nothing said twice');
  });

  test('a train says "Next station"', () async {
    await _start(speaking: true, kind: 'train');
    // Underground, by the clock: two minutes a stop.
    for (var i = 0; i < 10; i++) {
      _now = _now.add(const Duration(minutes: 1));
      Trip.I.debugTick();
    }
    await _settle();
    expect(_said, contains('Next station: S3.'));
  });

  test('off: nothing said, the alert as ever', () async {
    await _start(speaking: false);
    for (final s in [0, 1, 2, 3, 4, 5]) {
      _at(s);
    }
    await _settle();
    expect(_said, isEmpty);
    expect(Trip.speaking, isFalse);
  });
}
