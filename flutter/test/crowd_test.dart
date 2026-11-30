// Crowd levels at stations (lib/data/crowd.dart) as the site's js/crowd.js has them, and the offline
// planner's change to the Dhoby Ghaut shuttle by them (lib/data/nav_core.dart, shuttleChange), as the
// site's js/nav-core/crowd.js: the least crowded of Stadium, Nicoll Highway and Promenade, in the
// order they're reached, Low at the first ending the search.
import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:sgbus_timings/api/api.dart';
import 'package:sgbus_timings/data/crowd.dart';
import 'package:sgbus_timings/data/nav_core.dart';
import 'package:sgbus_timings/data/store.dart';
import 'package:sgbus_timings/data/when.dart';
import 'package:sgbus_timings/theme/colours.dart';
import 'package:sgbus_timings/theme/theme.dart';
import 'package:sgbus_timings/widgets/crowd.dart';

// 17:00 on Sunday 29 November 2026, Singapore time.
final _now = DateTime.utc(2026, 11, 29, 9);

void main() {
  setUp(() {
    Store.memory();
    When.now = () => _now;
  });
  tearDown(() {
    Api.fake = null;
    When.now = DateTime.now;
    Crowd.debugSet(null);
  });

  test('reads /api/crowd: each line by its code, a station\'s busiest for its ring', () async {
    Api.fake = (path) async => path == 'crowd' ? {'at': _now.millisecondsSinceEpoch - 5 * 60000, 'stations': {'CC10': 'l', 'DT26': 'm', 'CC6': 'h'}} : null;
    await Crowd.load(force: true);
    expect(Crowd.level('cc10'), 'l');
    expect(Crowd.busiest('CC10/DT26'), 'm');
    expect(Crowd.busiest('NS1'), isNull);
    expect(Crowd.at, _now.millisecondsSinceEpoch - 5 * 60000);
  });

  test('levels too old aren\'t now', () {
    Crowd.debugSet({'CC6': 'l'}, at: _now.millisecondsSinceEpoch);
    expect(Crowd.fresh(), isNotNull);
    When.now = () => _now.add(const Duration(minutes: 25));
    expect(Crowd.fresh(), isNull);
    expect(Crowd.level('CC6'), isNull);
  });

  test('a ride\'s station by its line\'s code, LRTs and their hubs too', () {
    expect(Crowd.codeOn('CC10/DT26', 'CC'), 'CC10');
    expect(Crowd.codeOn('NE16/STC', 'SKE'), 'STC');
    expect(Crowd.codeOn('CC10/DT26', 'NS'), isNull);
  });

  test('the forecast: kept for its day, in words for a screen reader', () async {
    var asked = 0;
    Api.fake = (path) async {
      asked++;
      return {'day': '2026-11-29', 'stations': {'CC10': '${'l' * 16}hm${'l' * 30}'}};
    };
    final f = await Crowd.forecast('CC10/DT26');
    expect(f['CC10']!.length, 48);
    await Crowd.forecast('CC10');
    expect(asked, 1, reason: 'kept for the day');
    expect(Crowd.forecastLabel(f['CC10']!), 'Today’s forecast: busiest around 08:00');
    expect(Crowd.forecastLabel('l' * 48), 'Today’s forecast: not crowded at any time');
  });

  test('the change: the first at Low, else the least crowded, the earlier on a tie', () {
    const viaPL = ['CC6', 'CC5', 'CC4'];
    expect(pickChange(viaPL, null), 'CC6');
    expect(pickChange(viaPL, {'CC6': 'm', 'CC5': 'l', 'CC4': 'l'}), 'CC5');
    expect(pickChange(viaPL, {'CC6': 'h', 'CC5': 'h', 'CC4': 'm'}), 'CC4');
    expect(pickChange(viaPL, {'CC6': 'h', 'CC4': 'm'}), 'CC5');
  });

  group('the offline planner', () {
    final rail = jsonDecode(File('../main-site/data/rail.json').readAsStringSync()) as Map;
    final graph = buildGraph(rail, const [], const {});
    NavPoint at(String name) {
      final s = (rail['stations'] as List).cast<Map>().firstWhere((s) => '${s['name']}'.trim() == name);
      return NavPoint((s['lat'] as num).toDouble(), (s['lng'] as num).toDouble());
    }

    String? changeAt(String from, String to, Map<String, String>? crowd) {
      final ways = planFor(graph, at(from), at(to), NavAt('now', _now.millisecondsSinceEpoch), null, crowd: crowd).options;
      for (final o in ways) {
        for (final l in (o['legs'] as List).cast<Map>()) {
          if (l['dhobyShuttle'] == true) return '${(l['from'] as Map)['name']}'.trim();
        }
      }
      return null;
    }

    test('via Paya Lebar: Stadium first, on as they\'re crowded', () {
      expect(changeAt('MacPherson', 'Esplanade', null), 'Stadium');
      expect(changeAt('MacPherson', 'Esplanade', {'CC6': 'm', 'CC5': 'l'}), 'Nicoll Highway');
      expect(changeAt('MacPherson', 'Esplanade', {'CC6': 'h', 'CC5': 'h', 'CC4': 'm'}), 'Promenade');
    });

    test('via Bayfront: Promenade first', () {
      expect(changeAt('Marina Bay', 'Bras Basah', null), 'Promenade');
    });

    test('the shuttle ride says it\'s the shuttle', () {
      final o = planFor(graph, at('MacPherson'), at('Esplanade'), NavAt('now', _now.millisecondsSinceEpoch), null).options.first;
      final shuttle = (o['legs'] as List).cast<Map>().firstWhere((l) => l['dhobyShuttle'] == true);
      expect(shuttle['name'], 'Circle Line (Dhoby Ghaut shuttle)');
    });
  });

  test('each pill\'s word meets WCAG AA on its fill', () {
    for (final l in const ['l', 'm', 'h']) {
      expect(Colours.contrast(hexOf(Color(Crowd.pillInk[l]!)), hexOf(Color(Crowd.pillFill[l]!))), greaterThanOrEqualTo(Colours.aa), reason: l);
    }
  });

  for (final b in Brightness.values) {
    testWidgets('Explorer\'s crowd section and Navigate\'s note draw, ${b.name}', (tester) async {
      Store.memory({'sgbus_crowd_forecast': jsonEncode({'day': '2026-11-29', 'stations': {'CC10': '${'l' * 16}hm${'l' * 30}'}})});
      Api.fake = (path) async => path == 'crowd' ? {'at': _now.millisecondsSinceEpoch, 'stations': {'CC10': 'l', 'DT26': 'm', 'CC5': 'l'}} : {'day': '2026-11-29', 'stations': {}};
      Crowd.debugSet({'CC10': 'l', 'DT26': 'm', 'CC5': 'l'}, at: _now.millisecondsSinceEpoch);
      Widget chip(String c) => Text(c);
      await tester.pumpWidget(MaterialApp(
        theme: AppLook.I.theme(b),
        home: Scaffold(
          body: SizedBox(
            width: 300,
            child: Column(children: [
              CrowdBox(codes: 'CC10/DT26', code: chip),
              const CrowdLegNote(
                leg: {'mode': 'train', 'route': 'CC', 'dhobyShuttle': true, 'from': {'code': 'CC5', 'name': 'Nicoll Highway'}},
                prev: {'mode': 'train', 'route': 'CC'},
              ),
            ]),
          ),
        ),
      ));
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
      expect(find.text('How crowded'), findsOneWidget);
      expect(find.text('Low'), findsNWidgets(2));
      expect(find.text('Moderate'), findsOneWidget);
      expect(find.bySemanticsLabel('Today’s forecast: busiest around 08:00'), findsOneWidget);
      expect(find.text('Crowd at Nicoll Highway now:'), findsOneWidget);
      expect(find.textContaining('the least crowded of Stadium, Nicoll Highway and Promenade'), findsOneWidget);
    });
  }

  testWidgets('an interchange whose lines match shows one bar and no chips; one that differs, its own row, named', (tester) async {
    const same = 'llllllllllllllllmmllllllllllllllllllllllllllllll';
    Store.memory({'sgbus_crowd_forecast': jsonEncode({'day': '2026-11-29', 'stations': {'EW16': same, 'NE3': same, 'TE17': same}})});
    Api.fake = (path) async => {'day': '2026-11-29', 'stations': {}};
    Crowd.debugSet({'EW16': 'l', 'NE3': 'l', 'TE17': 'l'}, at: _now.millisecondsSinceEpoch);
    Widget chip(String c) => Text(c);
    Future<void> pump() => tester.pumpWidget(MaterialApp(
          theme: AppLook.I.theme(Brightness.light),
          home: Scaffold(body: SizedBox(width: 360, child: CrowdBox(key: UniqueKey(), codes: 'EW16/NE3/TE17', code: chip))),
        ));
    await pump();
    await tester.pumpAndSettle();
    expect(find.byType(CrowdPill), findsOneWidget);
    expect(find.byType(CrowdStrip), findsOneWidget);
    for (final c in ['EW16', 'NE3', 'TE17']) {
      expect(find.text(c), findsNothing, reason: "the codes are at the card's top already");
    }
    Crowd.debugSet({'EW16': 'l', 'NE3': 'h', 'TE17': 'l'}, at: _now.millisecondsSinceEpoch);
    await pump();
    await tester.pumpAndSettle();
    expect(find.byType(CrowdPill), findsNWidgets(2), reason: 'NE3 differs now: a row of its own');
    expect(find.text('NE3'), findsOneWidget, reason: 'rows that differ say which line they are');
    expect(find.text('EW16'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });
}
