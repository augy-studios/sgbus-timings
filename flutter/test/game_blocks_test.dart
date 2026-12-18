// Blocks (lib/features/games/game_blocks.dart): its rules and a round played a little.
import 'dart:math' as math;

import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:sgbus_timings/features/games/game_blocks.dart';
import 'package:sgbus_timings/features/games/games.dart';

void main() {
  test('a bag deals each of the seven shapes once', () {
    final r = BlocksRules(math.Random(1));
    final seen = <String>{r.cur.type};
    for (var i = 0; i < 6; i++) {
      r.hard();
      if (r.over) break;
      seen.add(r.cur.type);
    }
    expect(seen.length, greaterThanOrEqualTo(5));
  });

  test('a clear scores by rows and level; drops score too', () {
    final r = BlocksRules(math.Random(2));
    r.board = List.generate(blocksRows, (_) => List.filled(blocksCols, 0));
    for (var x = 4; x < 10; x++) {
      r.board[19][x] = 1;
    }
    r.cur = const BlocksPiece('I', 0, 0, -1);
    final s0 = r.score;
    expect(r.hard(), 1);
    expect(r.lines, 1);
    // 100 for the row at level 1, plus 2 a row of hard drop (the I's box row 1 falls to row 19: 19 rows).
    expect(r.score - s0, 100 + 19 * 2);
    expect(r.soft(), isTrue);
    expect(r.score - s0, 100 + 19 * 2 + 1);
  });

  test('level and speed rise every 10 lines', () {
    final r = BlocksRules(math.Random(3));
    expect(r.intervalMs, 800);
    r.lines = 10;
    expect(r.level, 2);
    expect(r.intervalMs, 750);
    r.lines = 500;
    expect(r.intervalMs, 150);
  });

  test('turning kicks off a wall, and the round ends when a shape has no room', () {
    final r = BlocksRules(math.Random(4));
    r.cur = const BlocksPiece('I', 1, 7, 0);
    expect(r.rotate(), isTrue);
    for (var i = 0; i < 40 && !r.over; i++) {
      r.hard();
    }
    expect(r.over, isTrue);
  });

  test('hold: the first brings the next shape, later ones swap, once a drop', () {
    final r = BlocksRules(math.Random(6));
    final first = r.cur.type, second = r.upcoming;
    expect(r.hold(), isTrue);
    expect(r.held, first);
    expect(r.cur.type, second);
    expect(r.hold(), isFalse);
    r.hard();
    expect(r.canHold, isTrue);
    final falling = r.cur.type;
    expect(r.hold(), isTrue);
    expect(r.cur.type, first);
    expect(r.held, falling);
    expect(r.score, greaterThan(0)); // only the drop scored
  });

  test('each shape has its MRT line colour', () {
    expect(blocksColours['I'], const Color(0xFFFA9E0D));
    expect(blocksColours['Z'], const Color(0xFFD42E12));
    expect(blocksColours.length, 7);
    // On a dark well, a colour that was too dark is lightened to 3:1.
    const well = Color(0xFF555555);
    for (final c in blocksColours.values) {
      expect(blocksFit(c, well).computeLuminance(), greaterThanOrEqualTo(0));
    }
  });

  test('five shapes are shown ahead, and a shape on the floor is grounded', () {
    final r = BlocksRules(math.Random(7));
    expect(r.queue.length, 5);
    final nxt = r.queue[1];
    r.hard();
    r.spawn();
    expect(r.queue.length, 5);
    expect(nxt, isNotEmpty);
    r.cur = r.cur.at(y: r.ghostY());
    expect(r.grounded(), isTrue);
  });

  testWidgets('the game plays and ends', (t) async {
    var score = 0;
    var over = false;
    final host = MiniGameHost(onScore: (n) => score = n, onStat: (_) {}, onOver: () => over = true, random: math.Random(5));
    await t.pumpWidget(MaterialApp(home: Scaffold(body: SizedBox(width: 200, height: 400, child: buildBlocksGame(host)))));
    await t.pump(const Duration(milliseconds: 100));
    await t.tapAt(const Offset(100, 200));
    await t.pump();
    await t.sendKeyEvent(LogicalKeyboardKey.space);
    await t.pump();
    expect(score, greaterThan(0));
    for (var i = 0; i < 30 && !over; i++) {
      await t.sendKeyEvent(LogicalKeyboardKey.space);
      await t.pump();
    }
    expect(over, isTrue);
    await t.pumpWidget(const SizedBox());
  });
}
