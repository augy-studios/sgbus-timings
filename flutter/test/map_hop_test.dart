// Explorer's arrows round a card (lib/features/map/map_hop.dart, map_card.dart), as the site's
// js/map-hop.js: every station next to a station on every line (an interchange, a branch), each
// pointing the way it lies; a bus stop's next and previous stops, narrowed to one bus once it's
// followed; and on the card, a tap or an arrow key hops.
import 'dart:convert';
import 'dart:io';

import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:sgbus_timings/data/network.dart';
import 'package:sgbus_timings/features/map/live_map.dart';
import 'package:sgbus_timings/features/map/map_card.dart';
import 'package:sgbus_timings/features/map/map_hop.dart';
import 'package:sgbus_timings/features/nav/doors.dart' show lineColour;
import 'package:sgbus_timings/theme/theme.dart';

import 'shots/harness.dart';

final _rail = jsonDecode(File('../main-site/data/rail.json').readAsStringSync()) as Map;
MapPick _station(String name) {
  final s = (_rail['stations'] as List).cast<Map>().firstWhere((s) => '${s['name']}'.trim() == name);
  return MapPick.station(name, [for (final c in s['codes'] as List) '$c'], (s['lat'] as num).toDouble(), (s['lng'] as num).toDouble());
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  setUp(() async {
    await stillData();
    MapHop.rail = _rail;
  });

  test('a station: both ways on every line through it', () async {
    final names = [for (final n in await MapHop.neighbours(_station('MacPherson'))) '${n.name} · ${n.label}']..sort();
    expect(names, ['Mattar · DT', 'Paya Lebar · CC', 'Tai Seng · CC', 'Ubi · DT']);
  });

  test('two stations next to each other on two lines: one arrow, both colours in the pills\' order', () async {
    final hall = (await MapHop.neighbours(_station('City Hall'))).firstWhere((n) => n.name == 'Raffles Place');
    expect(hall.colours, const [Color(0xFF009645), Color(0xFFD42E12)], reason: 'green then red');
    expect(hall.label, 'EW · NS', reason: 'named in the order of its colours');
    final prom = (await MapHop.neighbours(_station('Promenade'))).firstWhere((n) => n.name == 'Bayfront');
    expect(prom.colours, const [Color(0xFFFA9E0D), Color(0xFF005EC4)], reason: 'orange then blue');
    expect((await MapHop.neighbours(_station('City Hall'))).where((n) => n.name != 'Raffles Place').every((n) => n.colours.length == 1), isTrue);
  });

  test('every pair of stations linked on more than one line, now or later, has each line\'s colour', () async {
    final stations = (_rail['stations'] as List).cast<Map>();
    final lines = <String, Set<String>>{};
    for (final l in (_rail['lines'] as List).cast<Map>()) {
      final stops = [for (final x in l['stops'] as List) (x as num).toInt()];
      for (final link in (l['links'] as List).cast<List>()) {
        final pair = [stops[(link[0] as num).toInt()], stops[(link[1] as num).toInt()]]..sort();
        (lines['${pair[0]}-${pair[1]}'] ??= {}).add('${l['code']}');
      }
    }
    var pairs = 0;
    for (final e in lines.entries.where((e) => e.value.length > 1)) {
      pairs++;
      final ends = e.key.split('-').map(int.parse).toList();
      final from = '${stations[ends[0]]['name']}'.trim(), to = '${stations[ends[1]]['name']}'.trim();
      final arrow = (await MapHop.neighbours(_station(from))).firstWhere((n) => n.name == to);
      expect(arrow.colours.length, e.value.map(lineColour).toSet().length, reason: '$from to $to on ${e.value}');
    }
    expect(pairs, greaterThanOrEqualTo(2), reason: 'City Hall and Raffles Place, Promenade and Bayfront at least');
  });

  test('an interchange and a branch: every way', () async {
    expect((await MapHop.neighbours(_station('Dhoby Ghaut'))).map((n) => n.name).toSet(), {'Somerset', 'City Hall', 'Little India', 'Clarke Quay', 'Bras Basah'});
    expect((await MapHop.neighbours(_station('Tanah Merah'))).map((n) => n.name).toSet(), {'Bedok', 'Simei', 'Expo'});
  });

  test('each pointing the way it lies, a turned map turning it', () {
    final mac = _station('MacPherson'), paya = _station('Paya Lebar');
    final north = MapHop.angle(mac.lat!, mac.lng!, paya.lat!, paya.lng!, 0);
    expect(north, inInclusiveRange(60, 100), reason: 'Paya Lebar is south and a little east: down, a little right');
    expect(MapHop.angle(mac.lat!, mac.lng!, paya.lat!, paya.lng!, 90), closeTo(north - 90, 1e-9));
  });

  test('a bus stop: each stop a bus goes to next or came from; following one bus, only its', () async {
    final code = BusNet.servicesAtStop('84009').isNotEmpty ? '84009' : '10009';
    final all = await MapHop.neighbours(MapPick.stop(code));
    expect(all.length, greaterThanOrEqualTo(2));
    expect(all.every((n) => RegExp(r'\d').hasMatch(n.label)), isTrue);
    final bus = BusNet.servicesAtStop(code).first;
    final one = await MapHop.neighbours(MapPick.stop(code), follow: bus);
    expect(one, isNotEmpty);
    expect(one.length, lessThanOrEqualTo(2));
    expect(one.every((n) => n.label == bus && (n.way == 'next' || n.way == 'prev')), isTrue);
  });

  test('arrows close together are spread; an arrow key finds the nearest', () {
    final spread = MapHop.spread([10, 12, 200]);
    expect(((spread[1] - spread[0]) + 360) % 360, greaterThanOrEqualTo(25.9));
    expect(MapHop.nearestTo([0, 90, 180, 270], -90), 3);
    expect(MapHop.nearestTo([0], 180), isNull, reason: 'none within 80 degrees');
  });

  testWidgets('the card: its arrows, a tap and an arrow key hop', (tester) async {
    MapPick? hopped;
    await tester.binding.setSurfaceSize(const Size(900, 900));
    addTearDown(() => tester.binding.setSurfaceSize(null));
    await tester.pumpWidget(MaterialApp(
      theme: AppLook.I.theme(Brightness.light),
      home: Scaffold(
        body: Stack(children: [
          MapCardBubble(
            pick: _station('MacPherson'),
            at: const Offset(450, 500),
            area: const Size(900, 900),
            topLimit: 100,
            onClose: () {},
            onTimings: (_, _) {},
            onDirections: (_, _, _) {},
            onHop: (p) => hopped = p,
          ),
        ]),
      ),
    ));
    await tester.pumpAndSettle();
    expect(find.bySemanticsLabel(RegExp(r'^Go to ')), findsNWidgets(4));
    expect(find.bySemanticsLabel('Go to Paya Lebar · CC'), findsOneWidget);
    await tester.tap(find.byKey(ValueKey('hop:${_station('Ubi').key}')));
    expect(hopped?.name, 'Ubi');
    hopped = null;
    await tester.sendKeyEvent(LogicalKeyboardKey.arrowDown);
    expect(hopped?.name, 'Paya Lebar', reason: 'down is south, the way Paya Lebar lies');
    expect(tester.takeException(), isNull);
  });

  testWidgets("the card: an arrow on two lines is drawn split; one on one line isn't", (tester) async {
    await tester.binding.setSurfaceSize(const Size(900, 900));
    addTearDown(() => tester.binding.setSurfaceSize(null));
    await tester.pumpWidget(MaterialApp(
      theme: AppLook.I.theme(Brightness.light),
      home: Scaffold(
        body: Stack(children: [
          MapCardBubble(
            pick: _station('City Hall'),
            at: const Offset(450, 400),
            area: const Size(900, 900),
            topLimit: 100,
            onClose: () {},
            onTimings: (_, _) {},
            onDirections: (_, _, _) {},
            onHop: (_) {},
          ),
        ]),
      ),
    ));
    await tester.pumpAndSettle();
    final split = tester.widget<CustomPaint>(find.byKey(ValueKey('hopFill:${_station('Raffles Place').key}'))).painter;
    expect(split, isA<HopSplit>());
    expect((split as HopSplit).colours, const [Color(0xFF009645), Color(0xFFD42E12)]);
    expect(tester.widget<CustomPaint>(find.byKey(ValueKey('hopFill:${_station('Bugis').key}'))).painter, isNull);
    expect(find.bySemanticsLabel('Go to Raffles Place · EW · NS'), findsOneWidget);
  });
}
