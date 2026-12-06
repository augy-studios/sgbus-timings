// Change destination (features/trips/trip.dart, changeTo; nav/nav_page.dart, openNavForTrip): a way
// picked in Navigate opened for the trip sends the same trip on to the new place from where you
// are, as on the site (scripts/trip-change-dest-test.cjs). Its title and end change, the ride
// you were on is cut short at the stop passed and still counts, getting to the new place counts
// as arriving with its uwuCoins in full, and Undo puts it back.
import 'package:flutter_test/flutter_test.dart';
import 'package:sgbus_timings/data/location.dart';
import 'package:sgbus_timings/data/rewards.dart';
import 'package:sgbus_timings/data/store.dart';
import 'package:sgbus_timings/data/when.dart';
import 'package:sgbus_timings/features/nav/nav_page.dart';
import 'package:sgbus_timings/features/trips/trip.dart';
import 'package:sgbus_timings/native/native_bridge.dart';

// Eight stops about 1 km apart, north; then on from the fourth, eight more east.
final _north = [for (var i = 0; i < 8; i++) [1.30 + i * 0.009, 103.80]];
final _east = [for (var i = 0; i < 8; i++) [1.327, 103.80 + i * 0.009]];
TripLeg _bus(String no, List<List<double>> pts) =>
    TripLeg(kind: 'bus', label: 'Bus $no', to: 'S7', points: pts, names: [for (var i = 0; i < pts.length; i++) '$no-S$i'], minutes: 21, service: no);

var _now = DateTime.utc(2026, 12, 6, 1);
void _later(int seconds) => _now = _now.add(Duration(seconds: seconds));
void _at(List<double> p) => Trip.I.onFix(Fix(p[0], p[1], accuracy: 10));

Future<void> _start() async {
  Store.memory();
  Native.available = false;
  Locate.fake = Fix(_north[0][0], _north[0][1]);
  _now = DateTime.utc(2026, 12, 6, 1);
  When.now = () => _now;
  await Trip.I.start(title: 'To North', legs: [_bus('14', _north)], to: {'label': 'North', 'lat': _north.last[0], 'lng': _north.last[1]});
}

// Rides the bus from its first stop to stop `upTo`, 3 minutes a stop.
void _ride(List<List<double>> pts, int upTo) {
  _at(pts[0]);
  for (var k = 1; k <= upTo; k++) {
    _later(3 * 60);
    _at(pts[k]);
  }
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

  test('part-way along a bus: still the one trip, to the new place, the bus cut short at the stop passed', () async {
    await _start();
    final id = Trip.I.id;
    _ride(_north, 3);
    Trip.I.changeTo(title: 'To East', legs: [_bus('30', _east)], to: {'label': 'East', 'lat': _east.last[0], 'lng': _east.last[1]});
    expect(Trip.I.id, id);
    expect(Trip.I.title, 'To East');
    expect(Trip.I.to?['label'], 'East');
    expect(Trip.I.legs.length, 2);
    expect(Trip.I.legs.first.points.length, 4, reason: 'cut short at the fourth stop');
    expect(Trip.I.leg, 1, reason: 'off it there, on to the new bus');
    expect(Trip.I.switchedNote, startsWith('Now going to East.'));
    expect(_kept()?['title'], 'To East');
  });

  test('getting to the new place counts as arriving: the trip\'s coins in full, both buses', () async {
    await _start();
    _ride(_north, 3);
    Trip.I.changeTo(title: 'To East', legs: [_bus('30', _east)], to: {'label': 'East', 'lat': _east.last[0], 'lng': _east.last[1]});
    _later(60);
    _ride(_east, 7);
    _later(60);
    _at(_east.last);
    expect(Trip.I.arrived, isTrue);
    await Trip.I.stop();
    final e = Coins.log.firstWhere((e) => e['why'] == 'trip');
    expect(e['early'], isNull);
    expect((e['parts'] as Map)['finish'], greaterThan(0));
    expect((e['parts'] as Map)['changes'], greaterThan(0), reason: 'two real rides');
    expect(_kept()?['arrived'], isTrue);
    expect(_kept()?['title'], 'To East');
  });

  test('Undo puts the old way, title and end back', () async {
    await _start();
    _ride(_north, 2);
    final before = [for (final l in Trip.I.legs) l.points.length];
    Trip.I.changeTo(title: 'To East', legs: [_bus('30', _east)], to: {'label': 'East', 'lat': _east.last[0], 'lng': _east.last[1]});
    Trip.I.undo();
    expect(Trip.I.title, 'To North');
    expect(Trip.I.to?['label'], 'North');
    expect([for (final l in Trip.I.legs) l.points.length], before);
    expect(Trip.I.leg, 0);
  });

  test('waiting at the first stop, not on yet: the new way from its start', () async {
    await _start();
    _at(_north[0]);
    Trip.I.changeTo(title: 'To East', legs: [_bus('30', _east)]);
    expect(Trip.I.legs.length, 1);
    expect(Trip.I.leg, 0);
    expect(Trip.I.legs.first.service, '30');
  });

  test('Navigate opened for the trip changes it; opened any other way, it starts trips again', () async {
    await _start();
    openNavForTrip(NavEnd.parse('here')!);
    expect(NavState.I.changingTrip, isTrue);
    expect(NavState.I.to, isNull);
    openNav();
    expect(NavState.I.changingTrip, isFalse);
  });
}
