// The 2048 mini game (lib/features/games/game_2048.dart): its rules, and a round played.
import 'dart:math' as math;

import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:sgbus_timings/features/games/game_2048.dart';
import 'package:sgbus_timings/features/games/games.dart';

List<List<int>> g(List<List<int>> rows) => rows;

void main() {
  test('a line slides and joins once a pair, from the far end', () {
    final r = Board2048.slide(g([
      [2, 2, 2, 2],
      [4, 0, 4, 8],
      [2, 4, 8, 16],
      [0, 0, 0, 2],
    ]), 0);
    expect(r.grid, [
      [4, 4, 0, 0],
      [8, 8, 0, 0],
      [2, 4, 8, 16],
      [2, 0, 0, 0],
    ]);
    expect(r.gained, 4 + 4 + 8);
    expect(r.moved, isTrue);
    expect(r.made, 8);
  });

  test('right, up and down are the same rules', () {
    final b = g([
      [2, 0, 0, 0],
      [2, 0, 0, 0],
      [4, 0, 0, 0],
      [4, 0, 0, 0],
    ]);
    expect(Board2048.slide(b, 3).grid.map((r) => r[0]), [0, 0, 4, 8]);
    expect(Board2048.slide(b, 2).grid.map((r) => r[0]), [4, 8, 0, 0]);
    expect(Board2048.slide(b, 1).grid.map((r) => r[3]), [2, 2, 4, 4]);
  });

  test('a move that shifts nothing is not a move', () {
    final r = Board2048.slide(g([
      [2, 4, 0, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
    ]), 0);
    expect(r.moved, isFalse);
    expect(r.gained, 0);
  });

  test('canMove: a full board with no pairs is stuck', () {
    expect(Board2048.canMoveOn(g([
      [2, 4, 2, 4],
      [4, 2, 4, 2],
      [2, 4, 2, 4],
      [4, 2, 4, 2],
    ])), isFalse);
    expect(Board2048.canMoveOn(g([
      [2, 4, 2, 4],
      [4, 2, 4, 2],
      [2, 4, 2, 4],
      [4, 2, 4, 4],
    ])), isTrue);
  });

  test('a board starts with two tiles; a move adds one and scores the joins; a 512 wins', () {
    final b = Board2048(math.Random(3));
    expect(b.grid.expand((r) => r).where((v) => v > 0).length, 2);
    b.grid = g([
      [256, 256, 0, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
    ]);
    final r = b.move(0)!;
    expect(b.score, 512);
    expect(b.won, isTrue);
    expect(r.spawned, isNotNull);
    expect(b.move(1), isNull); // the round is won: nothing more moves
  });

  test('tile numbers are readable on every fill', () {
    for (var v = 2; v <= 4096; v *= 2) {
      final l1 = tileFill(v).computeLuminance(), l2 = tileText(v).computeLuminance();
      final c = (math.max(l1, l2) + 0.05) / (math.min(l1, l2) + 0.05);
      expect(c, greaterThanOrEqualTo(4.5), reason: '$v');
    }
  });

  testWidgets('a round: keys and swipes move the tiles and score; no moves ends it', (t) async {
    var score = 0, overs = 0;
    String stat = '';
    final host = MiniGameHost(
      onScore: (n) => score = n,
      onStat: (s) => stat = s,
      onOver: () => overs++,
      random: math.Random(5),
    );
    await t.pumpWidget(MaterialApp(home: Scaffold(body: SizedBox(width: 320, height: 320, child: build2048Game(host)))));
    await t.pump();
    expect(stat, anyOf('2', '4'));
    for (var i = 0; i < 40 && overs == 0; i++) {
      await t.sendKeyEvent([LogicalKeyboardKey.arrowLeft, LogicalKeyboardKey.arrowDown, LogicalKeyboardKey.arrowRight, LogicalKeyboardKey.arrowUp][i % 4]);
      await t.pump(const Duration(milliseconds: 300));
      await t.drag(find.byType(CustomPaint).last, Offset(i.isEven ? -80 : 80, 0));
      await t.pump(const Duration(milliseconds: 300));
    }
    expect(score, greaterThan(0));
    expect(int.parse(stat), greaterThanOrEqualTo(4));
    // Play on until it's over (the board fills up when played so), then the round ends once.
    for (var i = 0; i < 3000 && overs == 0; i++) {
      await t.sendKeyEvent([LogicalKeyboardKey.arrowLeft, LogicalKeyboardKey.arrowDown, LogicalKeyboardKey.arrowRight, LogicalKeyboardKey.arrowUp][i % 4]);
      await t.pump(const Duration(milliseconds: 600));
    }
    expect(overs, 1);
    await t.pump(const Duration(seconds: 2));
    expect(overs, 1);
  });
}
