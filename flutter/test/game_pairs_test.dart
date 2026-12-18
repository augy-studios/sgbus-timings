// Pairs (lib/features/games/game_pairs.dart): the rules, and a round played in a host.
import 'dart:math' as math;

import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:sgbus_timings/features/games/game_pairs.dart';
import 'package:sgbus_timings/features/games/games.dart';

(int, int) _pair(PairsRules s, int kind) {
  final at = [for (var i = 0; i < s.cards.length; i++) if (s.cards[i] == kind) i];
  return (at[0], at[1]);
}

void main() {
  test('eight pairs, shuffled', () {
    final s = PairsRules(math.Random(1));
    expect(s.cards.length, 16);
    for (var k = 0; k < 8; k++) {
      expect(s.cards.where((c) => c == k).length, 2);
    }
  });

  test('match points: streak and speed', () {
    expect(PairsRules.pointsFor(1, 10000), 20);
    expect(PairsRules.pointsFor(1, 1500), 30);
    expect(PairsRules.pointsFor(2, 10000), 24);
    expect(PairsRules.pointsFor(6, 10000), 40);
    expect(PairsRules.pointsFor(9, 1000), 60);
  });

  test('a slip costs 5, a first look costs nothing, and the board ends when all pairs are found', () {
    final s = PairsRules(math.Random(2));
    final (a0, a1) = _pair(s, 0);
    final (b0, b1) = _pair(s, 1);
    expect(s.flip(a0, 1000)!.first, isTrue);
    expect(s.flip(b0, 2000)!.match, isFalse); // a new card: no slip
    expect(s.raw, 0);
    s.hide();
    expect(s.status.every((x) => x == 0), isTrue);
    expect(s.flip(a1, 3000)!.first, isTrue); // partner of the seen a0
    final r = s.flip(b1, 4000)!; // a miss, a0 was seen: slip, but raw stays at 0
    expect(r.slip, isTrue);
    expect(s.raw, 0);
    s.hide();
    // Now a match, then the rest.
    expect(s.flip(a0, 5000)!.first, isTrue);
    expect(s.flip(a1, 5500)!.match, isTrue);
    expect(s.streak, 1);
    expect(s.flip(a0, 6000), isNull); // matched
    var t = 6000;
    for (var k = 1; k < 8; k++) {
      final (x, y) = _pair(s, k);
      s.flip(x, t += 500);
      s.flip(y, t += 500);
    }
    expect(s.done, isTrue);
    expect(s.matched, 8);
    expect(s.raw, greaterThan(100));
    expect(s.flip(b0, t + 1), isNull);
  });

  test('a perfect round of 8 turns scores the full completion and time bonus', () {
    final s = PairsRules(math.Random(3));
    var t = 0;
    for (var k = 0; k < 8; k++) {
      final (x, y) = _pair(s, k);
      s.flip(x, t += 800);
      s.flip(y, t += 800);
    }
    expect(s.turns, 8);
    expect(s.done, isTrue);
    expect(s.bonus, greaterThan(40));
    expect(s.raw, greaterThan(400));
  });

  testWidgets('a round in a host: score, stat, and over when all pairs are found', (t) async {
    var score = 0;
    var stat = '';
    var over = 0;
    final host = MiniGameHost(onScore: (n) => score = n, onStat: (s) => stat = s, onOver: () => over++, random: math.Random(4));
    await t.pumpWidget(MaterialApp(home: Scaffold(body: SizedBox(width: 360, height: 360, child: buildPairsGame(host)))));
    await t.pump();
    final s = PairsRules(math.Random(4)); // the same shuffle
    for (var k = 0; k < 8; k++) {
      final (x, y) = _pair(s, k);
      await t.tap(find.byKey(ValueKey('pairs.$x')));
      await t.pump(const Duration(milliseconds: 300));
      await t.tap(find.byKey(ValueKey('pairs.$y')));
      await t.pump(const Duration(milliseconds: 300));
      if (k == 0) {
        expect(stat, '1 of 8 pairs');
        expect(score, greaterThan(0));
      }
    }
    expect(stat, '8 of 8 pairs');
    expect(over, 0);
    await t.pump(const Duration(seconds: 1));
    expect(over, 1);
    expect(score, greaterThan(100));
  });
}
