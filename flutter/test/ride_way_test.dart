// A station on a trip's train ride opens its card on the platform going the ride's way, not on its
// first page (Marsiling, NS8, opened towards Jurong East on a ride to Woodlands).
import 'package:flutter_test/flutter_test.dart';
import 'package:sgbus_timings/data/doors.dart';
import 'package:sgbus_timings/features/map/live_map.dart';
import 'package:sgbus_timings/features/map/map_card.dart';

Platform _p(String code, String line, String towards, String? next) =>
    Platform(code: code, line: line, lineName: '$line Line', towards: towards, next: next, last: next == null, rows: const [], cross: const []);

void main() {
  final marsiling = [_p('NS8', 'NS', 'Jurong East', 'Kranji'), _p('NS8', 'NS', 'Marina South Pier', 'Woodlands')];
  // An interchange: two lines, both ways on each.
  final jurong = [
    _p('NS1', 'NS', 'Marina South Pier', 'Bukit Batok'),
    _p('NS1', 'NS', 'Jurong East', null),
    _p('EW24', 'EW', 'Tuas Link', 'Chinese Garden'),
    _p('EW24', 'EW', 'Pasir Ris', 'Clementi'),
  ];
  const here = MapPick.station('Marsiling', ['NS8'], 1.43, 103.77);
  const woodlands = MapPick.station('Woodlands', ['NS9', 'TE2'], 1.44, 103.78);
  const kranji = MapPick.station('Kranji', ['NS7'], 1.42, 103.76);

  test('the line is the one the station and its neighbour share', () {
    final w = RideWay.between(here, kranji, woodlands)!;
    expect(w.line, 'NS');
    expect(w.next, 'Woodlands');
    expect(w.prev, 'Kranji');
    expect(RideWay.between(here, null, null), isNull);
    expect(RideWay.between(here, null, const MapPick.station('Bayfront', ['CE1', 'DT16'], 1.28, 103.86)), isNull);
  });

  test('a station on the way opens on the platform to the ride\'s next station', () {
    expect(const RideWay(line: 'NS', next: 'Woodlands', prev: 'Kranji').pageIn(marsiling), 1);
    expect(const RideWay(line: 'NS', next: 'Kranji', prev: 'Woodlands').pageIn(marsiling), 0);
  });

  test('where the ride starts, its next station picks the page', () {
    expect(const RideWay(line: 'EW', next: 'Clementi').pageIn(jurong), 3);
    expect(const RideWay(line: 'NS', next: 'Bukit Batok').pageIn(jurong), 0);
  });

  test('where the ride ends, it opens on the platform it came in on', () {
    expect(const RideWay(line: 'NS', prev: 'Bukit Batok').pageIn(jurong), 1, reason: 'trains end here');
    expect(const RideWay(line: 'NS', prev: 'Woodlands').pageIn(marsiling), 0);
    expect(const RideWay(line: 'EW', prev: 'Clementi').pageIn(jurong), 2);
  });

  test('names match whatever their case and spacing', () {
    expect(const RideWay(line: 'NS', next: 'woodlands ').pageIn(marsiling), 1);
  });

  test('nothing fits: no page is picked', () {
    expect(const RideWay(line: 'CC', next: 'Nowhere').pageIn(marsiling), isNull);
    expect(const RideWay(line: 'NS', next: 'Nowhere').pageIn(marsiling), 0, reason: 'its line\'s first');
  });
}
