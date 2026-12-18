// Line order, the mini game (lib/features/games/game_lines.dart): the questions, their wrong answers
// and points, and a round played in a MiniGameHost.
import 'dart:convert';
import 'dart:io';
import 'dart:math' as math;

import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:sgbus_timings/data/store.dart';
import 'package:sgbus_timings/features/games/game_lines.dart';
import 'package:sgbus_timings/features/games/games.dart';
import 'package:sgbus_timings/theme/theme.dart';

void main() {
  setUp(() => Store.memory());
  final rail = jsonDecode(File('../main-site/data/rail.json').readAsStringSync()) as Map;
  final m = LinesRules.model(rail);

  test('six MRT lines, in order, with their colours', () {
    expect(m.lines.map((l) => l.code), LinesRules.lineCodes);
    final ns = m.lines.first;
    expect(ns.chain.length, 27);
    expect(m.names[ns.chain.first], 'Jurong East');
    expect(m.names[ns.chain.last], 'Marina South Pier');
    expect(ns.colour, const Color(0xFFD42E12));
    expect(m.lines.firstWhere((l) => l.code == 'EW').chain.length, 33); // Changi Airport's branch isn't in
  });

  test('every round has eight questions of four different answers, one right, points 100 to 300', () {
    for (var seed = 0; seed < 60; seed++) {
      final qs = LinesRules.round(m, math.Random(seed));
      expect(qs.length, 8);
      expect(qs.map((q) => q.points), LinesRules.points);
      expect(qs.fold<int>(0, (a, q) => a + q.points), 1500);
      for (var k = 0; k < 8; k++) {
        final q = qs[k];
        expect(q.options.length, 4);
        expect(q.options.toSet().length, 4);
        expect(q.answer, inInclusiveRange(0, 3));
        if (k > 0) expect(q.template == qs[k - 1].template, isFalse);
      }
    }
  });

  test('the right answer is right', () {
    for (var seed = 0; seed < 80; seed++) {
      for (final q in LinesRules.round(m, math.Random(seed))) {
        int id(String n) => m.names.indexOf(n);
        LinesLine line() => m.lines.firstWhere((l) => l.code == q.line);
        switch (q.template) {
          case 'next' || 'before':
            final c = line().chain;
            final i = c.indexOf(id(q.args['here']!));
            final toLast = id(q.args['end']!) == c.last;
            final j = (q.template == 'next') == toLast ? i + 1 : i - 1;
            expect(m.names[c[j]], q.right);
            // The wrong ones aren't the right one.
            expect(q.options.where((o) => o == q.right).length, 1);
          case 'between':
            final c = line().chain;
            final i = c.indexOf(id(q.right));
            expect(m.names[c[i - 1]], q.args['a']);
            expect(m.names[c[i + 1]], q.args['c']);
          case 'noton':
            expect(m.on[id(q.right)]!.contains(q.line), isFalse);
            for (final o in q.options) {
              if (o != q.right) expect(m.on[id(o)]!.contains(q.line), isTrue, reason: '$o is on ${q.line}');
            }
          case 'which':
            final s = id(q.args['name']!);
            expect(m.lines.firstWhere((l) => l.name == q.right).code, m.on[s]!.single);
        }
      }
    }
  });

  test('the same seed makes the same round', () {
    String sig(int seed) => LinesRules.round(m, math.Random(seed)).map((q) => '${q.template}${q.options}${q.answer}').join('|');
    expect(sig(3), sig(3));
    expect(sig(3), isNot(sig(4)));
  });

  testWidgets('plays a round: points for right answers, the round over after eight', (t) async {
    LinesRules.rail = rail;
    addTearDown(() => LinesRules.rail = null);
    var score = 0, over = 0;
    final stats = <String>[];
    final host = MiniGameHost(onScore: (n) => score = n, onStat: stats.add, onOver: () => over++, random: math.Random(5));
    final expected = LinesRules.round(m, math.Random(5));
    await t.pumpWidget(MaterialApp(theme: AppLook.I.theme(Brightness.light), home: Scaffold(body: SizedBox(width: 360, height: 300, child: buildLinesGame(host)))));
    await t.pump();
    expect(find.byKey(const ValueKey('lines.opt.0')), findsOneWidget);
    expect(stats.last, '1 of 8');
    var want = 0;
    for (var k = 0; k < 8; k++) {
      final q = expected[k];
      // Right on even questions, wrong on odd.
      final pick = k.isEven ? q.answer : (q.answer + 1) % 4;
      await t.tap(find.byKey(ValueKey('lines.opt.$pick')));
      await t.pump();
      expect(find.byKey(const ValueKey('lines.say')), findsOneWidget);
      if (k.isEven) want += q.points;
      expect(score, want);
      // A second tap during the result does nothing.
      await t.tap(find.byKey(ValueKey('lines.opt.${(pick + 1) % 4}')));
      await t.pump();
      expect(score, want);
      await t.pump(const Duration(milliseconds: 1400));
    }
    expect(over, 1);
    expect(score, 100 + 100 + 200 + 300); // questions 1, 3, 5 and 7
    await t.pumpWidget(const SizedBox());
  });
}
