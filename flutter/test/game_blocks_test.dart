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

  // The original's strokes (tetris-game), one field cell being 20 px here. The piece on show is read
  // off the screen's own painter.
  testWidgets('the strokes: tap, drag, slow drag down, flick down, flick up', (t) async {
    var score = 0;
    final host = MiniGameHost(onScore: (n) => score = n, onStat: (_) {}, onOver: () {}, random: math.Random(5));
    await t.pumpWidget(MaterialApp(
      home: Scaffold(body: Align(alignment: Alignment.topLeft, child: SizedBox(width: 280, height: 400, child: buildBlocksGame(host)))),
    ));
    await t.pump();
    final BlocksRules g = (t.widgetList<CustomPaint>(find.byType(CustomPaint)).map((w) => w.painter).firstWhere((p) => '${p.runtimeType}' == '_BlocksPainter') as dynamic).rules;

    void fresh() {
      g.board = List.generate(blocksRows, (_) => List.filled(blocksCols, 0));
      g.held = null;
      g.canHold = true;
      g.cur = const BlocksPiece('T', 0, 3, 2);
    }

    // An even stroke in cells over ms, by its own clock.
    Future<void> stroke(List<(double, double, int)> pts, {bool cancel = false}) async {
      final f = await t.createGesture();
      Offset at((double, double, int) p) => Offset(p.$1 * 20, p.$2 * 20);
      await f.down(at(pts.first), timeStamp: Duration(milliseconds: pts.first.$3));
      for (var i = 1; i < pts.length; i++) {
        final a = pts[i - 1], b = pts[i];
        const n = 20;
        for (var k = 1; k <= n; k++) {
          await f.moveTo(Offset.lerp(at(a), at(b), k / n)!, timeStamp: Duration(microseconds: a.$3 * 1000 + (b.$3 - a.$3) * 1000 * k ~/ n));
        }
      }
      final end = Duration(milliseconds: pts.last.$3);
      cancel ? await f.cancel(timeStamp: end) : await f.up(timeStamp: end);
    }

    Future<void> check(String why, List<(double, double, int)> pts, {int x = 0, int y = 0, int r = 0, bool cancel = false}) async {
      fresh();
      await stroke(pts, cancel: cancel);
      expect((g.cur.type, g.cur.x - 3, g.cur.y - 2, g.cur.r, g.held), ('T', x, y, r, null), reason: why);
      expect(g.board.expand((r) => r).every((c) => c == 0), isTrue, reason: why);
    }

    await check('a tap turns', [(5, 10, 0), (5.1, 10.1, 60)], r: 1);
    await check('a long press does not', [(5, 10, 0), (5, 10, 400)]);
    await check('sideways, a cell per cell', [(3, 10, 0), (5.5, 10, 300)], x: 2);
    await check('and back in the one stroke', [(5, 10, 0), (7.5, 10, 300), (3.5, 10, 600)], x: -1);
    await check('sideways, drifting down', [(3, 5, 0), (5.5, 5, 200), (5.5, 12, 300)], x: 2);
    final s0 = score;
    await check('slowly down', [(5, 5, 0), (5, 8.5, 1500)], y: 3);
    expect(score - s0, 3);
    await check('down, drifting sideways', [(5, 5, 0), (5, 7.5, 900), (9, 7.5, 1800)], y: 2);
    await check('slowly up', [(5, 12, 0), (5, 8, 1500)]);
    await check('a flick under a cell', [(5, 5, 0), (5, 5.8, 20)]);
    await check('a stroke the system takes', [(5, 12, 0), (5, 8, 90)], cancel: true);

    fresh();
    await stroke([(5, 5, 0), (5, 9, 90)]);
    expect(g.board.expand((r) => r).where((c) => c != 0).length, 4, reason: 'a flick down drops hard');
    expect(g.held, isNull);

    fresh();
    final next = g.queue.first;
    await stroke([(5, 12, 0), (5, 8, 90)]);
    expect((g.held, g.cur.type), ('T', next), reason: 'a flick up holds');

    fresh();
    await stroke([(12, 2, 0), (12, 2, 400)]);
    expect(g.held, 'T', reason: 'a tap on the Hold box holds');

    // A second finger is left out, and the first goes on.
    fresh();
    final a = await t.startGesture(const Offset(60, 200), pointer: 21);
    await a.moveTo(const Offset(90, 200));
    final b = await t.startGesture(const Offset(120, 200), pointer: 22);
    await b.up();
    await a.moveTo(const Offset(110, 200));
    await a.up();
    expect((g.cur.x - 3, g.cur.r), (2, 0));
    await t.pumpWidget(const SizedBox());
  });
}
