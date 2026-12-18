// Snake (lib/features/games/game_snake.dart): the rules, and a round played in a host.
import 'dart:math' as math;

import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:sgbus_timings/data/store.dart';
import 'package:sgbus_timings/features/games/game_snake.dart';
import 'package:sgbus_timings/features/games/games.dart';

void main() {
  setUp(() => Store.memory());

  test('starts three long, heading right, with a fruit on a free cell', () {
    final s = SnakeRules(math.Random(1));
    expect(s.snake.length, 3);
    expect(s.dir, (1, 0));
    expect(s.snake.contains(s.food), isFalse);
    expect(s.tickMs, 150);
  });

  test('a fruit pays 10 to 20, grows the snake, and the level adds a tenth', () {
    final s = SnakeRules(math.Random(1));
    final h = s.snake.first;
    s.food = (h.$1 + 1, h.$2);
    s.par = 1;
    s.moves = 0;
    expect(s.step(), 'eat');
    expect(s.score, 20);
    expect(s.snake.length, 4);
    // a slow fruit pays the base only
    s.moves = 100;
    expect(s.fruitPoints(), 10);
    s.eaten = 10; // level 2
    s.moves = 100;
    expect(s.fruitPoints(), 12);
  });

  test('the edges wrap round', () {
    final s = SnakeRules(math.Random(1));
    s.food = (0, 0);
    for (var i = 0; i < 8; i++) {
      s.step();
    }
    expect(s.snake.first.$1, 0);
    expect(s.alive, isTrue);
  });

  test('a turn is sideways only, and two queue at most', () {
    final s = SnakeRules(math.Random(1));
    expect(s.turn((-1, 0)), isFalse);
    expect(s.turn((1, 0)), isFalse);
    expect(s.turn((0, 1)), isTrue);
    expect(s.turn((-1, 0)), isTrue);
    expect(s.turn((0, -1)), isFalse);
  });

  test('biting itself ends the round, the tail cell is safe', () {
    final s = SnakeRules(math.Random(1));
    s.snake
      ..clear()
      ..addAll([(5, 5), (6, 5), (6, 6), (5, 6), (4, 6), (4, 5), (4, 4)]);
    s.dir = (-1, 0);
    s.food = (0, 0);
    s.turn((0, 1));
    expect(s.step(), 'dead');
    expect(s.alive, isFalse);
    final t = SnakeRules(math.Random(1));
    t.snake
      ..clear()
      ..addAll([(5, 5), (5, 6), (6, 6), (6, 5)]);
    t.dir = (0, -1);
    t.food = (0, 0);
    t.queue.add((1, 0));
    expect(t.step(), 'move'); // into where the tail just left
  });

  test('it gets quicker by level, to a floor', () {
    final s = SnakeRules(math.Random(1));
    s.eaten = 50;
    expect(s.tickMs, 105);
    s.eaten = 500;
    expect(s.tickMs, 85);
  });

  testWidgets('plays in a host: steers, then finishes by biting', (tester) async {
    var score = -1;
    var over = 0;
    final paused = ValueNotifier<bool>(false);
    final host = MiniGameHost(onScore: (n) => score = n, onStat: (_) {}, onOver: () => over++, paused: paused, random: math.Random(3));
    await tester.pumpWidget(MaterialApp(home: Scaffold(body: SizedBox(width: 300, height: 300, child: buildSnakeGame(host)))));
    await tester.pump(const Duration(milliseconds: 100));
    await tester.sendKeyEvent(LogicalKeyboardKey.arrowDown);
    for (var i = 0; i < 30; i++) {
      await tester.pump(const Duration(milliseconds: 100));
    }
    // paused: nothing moves
    paused.value = true;
    await tester.pump();
    await tester.pump(const Duration(seconds: 2));
    expect(over, 0);
    paused.value = false;
    // wander in a tight square until it bites itself, or the time is up
    final keys = [LogicalKeyboardKey.arrowLeft, LogicalKeyboardKey.arrowUp, LogicalKeyboardKey.arrowRight, LogicalKeyboardKey.arrowDown];
    for (var i = 0; i < 60 && over == 0; i++) {
      await tester.sendKeyEvent(keys[i % 4]);
      await tester.pump(const Duration(milliseconds: 160));
    }
    expect(score, greaterThanOrEqualTo(0));
    await tester.pumpWidget(const SizedBox());
  });

  testWidgets('draws mid-step, mid-turn, with reduced motion and when over without errors', (tester) async {
    var over = 0;
    final host = MiniGameHost(onScore: (_) {}, onStat: (_) {}, onOver: () => over++, random: math.Random(3));
    await tester.pumpWidget(MaterialApp(home: MediaQuery(data: const MediaQueryData(disableAnimations: true), child: Scaffold(body: SizedBox(width: 300, height: 300, child: buildSnakeGame(host))))));
    await tester.pump(const Duration(milliseconds: 900));
    await tester.sendKeyEvent(LogicalKeyboardKey.arrowDown);
    await tester.pump(const Duration(milliseconds: 40));
    await tester.pump(const Duration(milliseconds: 100));
    await tester.pumpWidget(MaterialApp(home: Scaffold(body: SizedBox(width: 300, height: 300, child: buildSnakeGame(host)))));
    for (var i = 0; i < 40; i++) {
      await tester.sendKeyEvent([LogicalKeyboardKey.arrowDown, LogicalKeyboardKey.arrowLeft, LogicalKeyboardKey.arrowUp, LogicalKeyboardKey.arrowRight][i % 4]);
      await tester.pump(const Duration(milliseconds: 70));
    }
    expect(tester.takeException(), isNull);
    await tester.pumpWidget(const SizedBox());
  });
}
