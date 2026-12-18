// Navigate's save star with From set to where you are: the spot it was planned from is pinned,
// named after the nearest stop, as a favourite can't follow you (nav_page.dart, NavState._pinned;
// in step with the site's navEnd in js/nav.js). Before, the star did nothing at all.

import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:sgbus_timings/data/favs.dart';
import 'package:sgbus_timings/data/location.dart';
import 'package:sgbus_timings/data/stops.dart';
import 'package:sgbus_timings/data/store.dart';
import 'package:sgbus_timings/features/nav/nav_page.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  setUpAll(() {
    Store.memory();
    Stops.useRows(jsonDecode(utf8.decode(gzip.decode(File('test/fixtures/bus-stops.json.gz').readAsBytesSync()))) as List);
  });

  setUp(() {
    Favs.I.setNavs([]);
    final n = NavState.I;
    n.from = NavEnd.parse('here');
    n.to = const NavEnd('Bedok Int', 1.32473, 103.92926);
    n.via = null;
    n.plannedFrom = null;
    n.plannedTo = null;
    Locate.last = null;
  });

  test('with no location found at all, nothing is saved', () {
    NavState.I.toggleFav();
    expect(Favs.I.navs(), isEmpty);
    expect(NavState.I.isFav(), isFalse);
  });

  test('once planned, the spot is pinned under the nearest stop\'s name, and the star shows saved', () {
    final n = NavState.I;
    // Planned from beside Bedok Int (84009).
    n.plannedFrom = const NavEnd('Your location', 1.32475, 103.92930, here: true);
    n.plannedTo = n.to;
    n.toggleFav();
    final saved = Favs.I.navs();
    expect(saved, hasLength(1));
    final from = saved.single['from'] as Map;
    expect(from['label'], 'Near Bedok Int');
    expect(from['here'], isNull);
    expect((from['lat'] as num).toDouble(), closeTo(1.32475, 1e-9));
    expect((saved.single['to'] as Map)['label'], 'Bedok Int');
    expect(n.isFav(), isTrue);
    // Again, it's taken off.
    n.toggleFav();
    expect(Favs.I.navs(), isEmpty);
    expect(n.isFav(), isFalse);
  });

  test('before the ways are in, the last place the phone was found is pinned', () {
    Locate.last = const Fix(1.32475, 103.92930);
    NavState.I.toggleFav();
    final from = Favs.I.navs().single['from'] as Map;
    expect(from['label'], 'Near Bedok Int');
    expect((from['lng'] as num).toDouble(), closeTo(103.92930, 1e-9));
    expect(NavState.I.isFav(), isTrue);
  });

  test('the spot the ways were planned from wins over a newer fix', () {
    final n = NavState.I;
    n.plannedFrom = const NavEnd('Your location', 1.32475, 103.92930, here: true);
    Locate.last = const Fix(1.35408, 103.94329); // walked to Tampines since
    n.toggleFav();
    expect((Favs.I.navs().single['from'] as Map)['label'], 'Near Bedok Int');
  });

  test('a nav with a stop on the way and the same nav without one are kept apart', () {
    final n = NavState.I;
    n.from = const NavEnd('Home', 1.35, 103.94);
    n.plannedFrom = n.from;
    n.plannedTo = n.to;
    n.toggleFav();
    n.via = const NavEnd('Tampines Int', 1.35408, 103.94329);
    n.toggleFav();
    expect(Favs.I.navs(), hasLength(2));
    // Taking off the one by way of Tampines leaves the other.
    n.toggleFav();
    expect(Favs.I.navs(), hasLength(1));
    expect(Favs.I.navs().single['via'], isNull);
  });
}
