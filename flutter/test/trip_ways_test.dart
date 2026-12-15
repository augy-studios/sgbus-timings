// Change here as a stop on the way: every way on from it is kept, and until you're on one the trip
// follows whichever you take, by location or, on approximate location, by the bus that leaves your
// stop with you (Trip.ways). The site's js/trip.js does the same.
import 'package:flutter_test/flutter_test.dart';
import 'package:sgbus_timings/data/location.dart';
import 'package:sgbus_timings/data/store.dart';
import 'package:sgbus_timings/data/when.dart';
import 'package:sgbus_timings/features/nav/nav_page.dart';
import 'package:sgbus_timings/features/trips/trip.dart';
import 'package:sgbus_timings/native/native_bridge.dart';

// The first bus, north, stops about 400 m apart; you change at its fourth stop, S3, onto a bus east
// or a bus west.
final _north = [for (var i = 0; i < 8; i++) [1.30 + i * 0.0036, 103.80]];
final _at = _north[3];
final _east = [for (var i = 0; i < 6; i++) [_at[0], 103.80 + i * 0.0036]];
final _west = [for (var i = 0; i < 6; i++) [_at[0], 103.80 - i * 0.0036]];

TripLeg _bus(String no, List<List<double>> pts) => TripLeg(
      kind: 'bus', label: 'Bus $no', to: 'End $no', points: pts, names: [for (var i = 0; i < pts.length; i++) '$no-$i'], minutes: 10,
      service: no, board: 'S3', alight: 'E$no', codes: ['S3', for (var i = 1; i < pts.length; i++) '$no$i'],
    );

var _now = DateTime.utc(2026, 10, 30, 1);
void _later(int seconds) => _now = _now.add(Duration(seconds: seconds));

Future<void> _start() async {
  Store.memory();
  Native.available = false;
  Locate.fake = Fix(_north[0][0], _north[0][1]);
  _now = DateTime.utc(2026, 10, 30, 1);
  When.now = () => _now;
  Trip.I.paceState = null;
  await Trip.I.start(title: 'A trip', legs: [TripLeg(kind: 'bus', label: 'Bus 1', to: 'End 1', points: _north, names: [for (var i = 0; i < 8; i++) 'N$i'], minutes: 14, service: '1')]);
}

// Change here at S3, way [pick] picked of the bus east (0) and the bus west (1).
void _change({int pick = 0}) {
  final ways = [[_bus('E', _east)], [_bus('W', _west)]];
  Trip.I.replanAt(0, 3, ways[pick], ways: ways, pick: pick);
}

void _good(List<double> p) => Trip.I.onFix(Fix(p[0], p[1], accuracy: 10));
void _rough(List<double> p) => Trip.I.onFix(Fix(p[0], p[1], accuracy: 2000));

// On the first bus a stop short of S3, by good fixes: Change here is for a stop still ahead.
void _rideToChange() {
  _good(_north[0]);
  for (var i = 1; i <= 2; i++) {
    _later(60);
    _good(_north[i]);
  }
}

List<double> _along(List<List<double>> pts, double at) {
  final i = at.floor().clamp(0, pts.length - 2);
  final f = at - i;
  return [pts[i][0] + (pts[i + 1][0] - pts[i][0]) * f, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * f];
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  tearDown(() => Trip.I.stop());

  test('every way on is kept, the one picked shown', () async {
    await _start();
    _change(pick: 1);
    expect(Trip.I.ways, hasLength(2));
    expect(Trip.I.waysFrom, 1);
    expect(Trip.I.way, 1);
    expect(Trip.I.legs[1].service, 'W');
    expect(Trip.I.legs[0].points, hasLength(4), reason: 'the first bus cut short at S3');
  });

  test('on the bus west though the trip shows east: it takes that way, with Undo', () async {
    await _start();
    _rideToChange();
    _change();
    _later(60);
    _good(_at);
    expect(Trip.I.leg, 1, reason: 'at S3, waiting');
    expect(Trip.I.waysOpen, isTrue);
    for (var i = 1; i <= 6; i++) {
      _later(15);
      _good(_along(_west, i * 0.25));
    }
    expect(Trip.I.way, 1);
    expect(Trip.I.current!.service, 'W');
    expect(Trip.I.boarded, isTrue);
    expect(Trip.I.switchedNote, contains('Bus W'));
    expect(Trip.I.waysOpen, isFalse, reason: 'on one now');
    Trip.I.undo();
    expect(Trip.I.way, 0);
    expect(Trip.I.current!.service, 'E');
  });

  test('on the bus the trip shows: it stays', () async {
    await _start();
    _rideToChange();
    _change();
    _later(60);
    _good(_at);
    for (var i = 1; i <= 6; i++) {
      _later(15);
      _good(_along(_east, i * 0.25));
    }
    expect(Trip.I.way, 0);
    expect(Trip.I.boarded, isTrue);
  });

  test('picked by hand on the timeline', () async {
    await _start();
    _rideToChange();
    _change();
    _later(60);
    _good(_at);
    Trip.I.takeWay(1);
    expect(Trip.I.way, 1);
    expect(Trip.I.leg, 1);
    expect(Trip.I.current!.service, 'W');
    expect(Trip.I.boarded, isFalse);
  });

  test('approximate location: the bus of another way leaving your stop takes that way, and asks about it', () async {
    await _start();
    _change();
    _rough(_at);
    // At S3 by the clock: the trip moves onto the ways' first part.
    Trip.I.step(1);
    expect(Trip.I.waysOpen, isTrue);
    _later(60);
    Trip.I.onBuses([_along(_west, 0.4)], service: 'W', way: 1);
    expect(Trip.I.way, 1);
    expect(Trip.I.boarded, isTrue);
    expect(Trip.I.asking, isTrue);
    expect(Trip.I.askText(), contains('Bus W'));
  });

  test('approximate location: a bus that also goes straight there is named in the question', () async {
    await _start();
    _change();
    _rough(_at);
    Trip.I.step(1);
    _later(60);
    Trip.I.onBuses([_along(_east, 0.4)], service: 'E2');
    expect(Trip.I.way, 0);
    expect(Trip.I.askText(), contains('Bus E2'));
  });

  test('approximate location: off a bus onto the next goes by the clock, with no fix to wait for', () async {
    await _start();
    _change();
    _rough(_north[1]);
    Trip.I.imHere(0, 2);
    // 2 min a stop on the first bus: S3, its end, by the clock.
    _later(150);
    Trip.I.debugTick();
    expect(Trip.I.leg, 1);
  });

  test('a later change of way, or another Change here, leaves the old ways', () async {
    await _start();
    _change();
    Trip.I.replan([_bus('X', _east)]);
    expect(Trip.I.ways, isNull);
  });

  // Back to Navigate once the trip's taken another way (Trip.wayOrigin): that way, from where it
  // changed, to where the trip goes; Undo puts the old back.
  group('Back to Navigate', () {
    const home = {'label': 'Home', 'lat': 1.33, 'lng': 103.81};
    final first = {'kind': 'nav', 'from': {'label': 'Start', 'lat': 1.30, 'lng': 103.80}, 'to': home, 'via': null, 'when': null, 'way': 'bus:1@N0'};
    final s3 = NavEnd('S3', _at[0], _at[1]);
    void changeWithOrigins() {
      final ways = [[_bus('E', _east)], [_bus('W', _west)]];
      final origins = [Trip.I.wayOrigin(s3, key: 'bus:E@S3'), Trip.I.wayOrigin(s3, key: 'bus:W@S3')];
      Trip.I.replanAt(0, 3, ways[0], ways: ways, pick: 0, origin: origins[0], origins: origins);
    }

    test('follows the way taken, from where it changed, and Undo puts it back', () async {
      await _start();
      Trip.I.origin = first;
      _rideToChange();
      changeWithOrigins();
      expect(Trip.I.origin?['way'], 'bus:E@S3');
      expect((Trip.I.origin?['from'] as Map)['label'], 'S3');
      expect(Trip.I.origin?['to'], home, reason: 'still where the trip goes');
      _later(60);
      _good(_at);
      Trip.I.takeWay(1);
      expect(Trip.I.origin?['way'], 'bus:W@S3', reason: 'the other way, taken');
      Trip.I.undo();
      expect(Trip.I.origin?['way'], 'bus:E@S3');
    });

    test('Undo of the change: the way it was started on', () async {
      await _start();
      Trip.I.origin = first;
      _rideToChange();
      changeWithOrigins();
      Trip.I.undo();
      expect(Trip.I.origin?['way'], 'bus:1@N0');
    });

    test('a way only to the stop on the way has it as Navigate\'s, and opens on the list', () async {
      await _start();
      Trip.I.origin = first;
      final o = Trip.I.wayOrigin(s3, key: 'bus:E@S3', upTo: 0, stop: const NavEnd('The stop', 1.31, 103.82));
      expect(o['way'], isNull);
      expect((o['via'] as Map)['label'], 'The stop');
      expect(o['to'], home);
    });

    test('with no Navigate to go back to, it goes to where the trip ends', () async {
      await _start();
      final o = Trip.I.wayOrigin(s3, key: 'bus:E@S3');
      expect((o['to'] as Map)['label'], 'End 1');
      expect(o['way'], 'bus:E@S3');
    });

    test('kept with the trip', () async {
      await _start();
      changeWithOrigins();
      final kept = Store.I.map(Trip.savedKey);
      expect((kept['wayOrigins'] as List).length, 2);
      expect((kept['origin'] as Map)['way'], 'bus:E@S3');
    });
  });

  test('kept with the trip', () async {
    await _start();
    _change(pick: 1);
    final kept = Store.I.map(Trip.savedKey);
    expect((kept['ways'] as List).length, 2);
    expect(kept['way'], 1);
    expect(kept['waysFrom'], 1);
  });
}
