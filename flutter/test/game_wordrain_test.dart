// Word Rain (lib/features/games/game_wordrain.dart): the rules, and a round played in a widget.
import 'dart:math' as math;

import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:sgbus_timings/data/store.dart';
import 'package:sgbus_timings/features/games/game_wordrain.dart';
import 'package:sgbus_timings/features/games/games.dart';
import 'package:sgbus_timings/theme/theme.dart';

void main() {
  setUp(() => Store.memory());

  test('the words are 3 to 6 letters, lower case, with no repeats', () {
    expect(wordrainWords.length, greaterThan(200));
    expect(wordrainWords.every((w) => w.length >= 3 && w.length <= 6 && RegExp(r'^[a-z]+$').hasMatch(w)), isTrue);
    expect(wordrainWords.toSet().length, wordrainWords.length);
  });

  test('speed, spawns, levels and points', () {
    expect(wordrainLevelAt(0), 1);
    expect(wordrainLevelAt(19.9), 1);
    expect(wordrainLevelAt(20), 2);
    expect(wordrainFallSeconds(0, 1), 13);
    expect(wordrainFallSeconds(60, 4), lessThan(wordrainFallSeconds(0, 1)));
    expect(wordrainSpawnMs(0, 1), closeTo(2960, 1));
    expect(wordrainSpawnMs(500, 25), 1100);
    expect(wordrainLongestAt(0), 4);
    expect(wordrainLongestAt(20), 5);
    expect(wordrainLongestAt(50), 6);
    expect(wordrainWordScore(4, false, 1), 4);
    expect(wordrainWordScore(4, true, 1), 8);
    expect(wordrainWordScore(5, false, 3), 7);
    expect(wordrainWaterAfter(0, false, false), closeTo(0.1, 1e-9));
    expect(wordrainWaterAfter(0, true, false), 0);
    expect(wordrainWaterAfter(0.5, true, true), closeTo(0.45, 1e-9));
    expect(wordrainWaterAfter(0.95, false, true), 1);
  });

  test('typing goes to the lowest matching word, and pops it', () {
    final r = WordrainRules(math.Random(1));
    r.drops
      ..add(WordrainDrop('stop', false, 100, 50, 0))
      ..add(WordrainDrop('seat', false, 250, 120, 0));
    expect(r.press('s'), '');
    expect(r.typed, 's');
    expect(r.lowest('s')!.word, 'seat');
    expect(r.press('t'), '');
    expect(r.typed, 'st');
    expect(r.press('x'), 'miss');
    expect(r.typed, 'st');
    expect(r.press('o'), '');
    expect(r.press('p'), 'pop');
    expect(r.typed, '');
    expect(r.score, 4);
    expect(r.drops.map((d) => d.word), ['seat']);
    // A letter that is no start of a word is ignored; one that starts a word begins again.
    expect(r.press('z'), 'miss');
    r.press('s');
    expect(r.press('x'), 'miss');
    r.press('<');
    expect(r.typed, '');
    r.press('s');
    r.press('!');
    expect(r.typed, '');
  });

  test('a word that lands raises the water, and the round ends when it is full', () {
    final r = WordrainRules(math.Random(2));
    var t = 0.0;
    while (!r.over && t < 400) {
      r.step(0.05);
      t += 0.05;
    }
    expect(r.over, isTrue);
    expect(r.landed, greaterThanOrEqualTo(10));
    expect(r.score, 0);
    expect(t, greaterThan(20));
    expect(t, lessThan(120));
  });

  test('typing every word keeps the water down', () {
    final r = WordrainRules(math.Random(3));
    for (var i = 0; i < 20 * 120; i++) {
      r.step(0.05);
      final d = r.lowest('');
      if (d != null && i % 6 == 0) {
        for (final ch in d.word.split('')) {
          r.press(ch);
        }
      }
    }
    expect(r.over, isFalse);
    expect(r.score, greaterThan(100));
    expect(r.landed, 0);
  });

  testWidgets('a round in a widget: the keys type and the water ends it', (t) async {
    var score = 0, over = 0;
    final paused = ValueNotifier<bool>(false);
    final host = MiniGameHost(onScore: (n) => score = n, onStat: (_) {}, onOver: () => over++, paused: paused, random: math.Random(5));
    await t.pumpWidget(MaterialApp(theme: AppLook.I.theme(Brightness.light), home: Scaffold(body: SizedBox(width: 360, height: 480, child: buildWordrainGame(host)))));
    await t.pump(const Duration(milliseconds: 100));
    await t.pump(const Duration(milliseconds: 1500));
    // A key press puts the letter in the box, or is ignored when nothing falling starts with it.
    expect(find.byKey(const ValueKey('wordrain.key.a')), findsOneWidget);
    await t.sendKeyEvent(LogicalKeyboardKey.keyE);
    await t.tap(find.byKey(const ValueKey('wordrain.key.<')));
    await t.pump();
    // Paused: the rain stops and nothing ends.
    paused.value = true;
    await t.pump();
    await t.pump(const Duration(seconds: 100));
    expect(over, 0);
    paused.value = false;
    await t.pump();
    for (var i = 0; i < 2400 && over == 0; i++) {
      await t.pump(const Duration(milliseconds: 50));
    }
    expect(over, 1);
    expect(score, 0);
    await t.pumpWidget(const SizedBox());
  });
}
