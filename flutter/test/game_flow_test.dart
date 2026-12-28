// Flow (features/games/game_flow.dart; docs/mini-games-spec.md): the maker, the solver, and a round
// played by strokes and keys.
import 'dart:math' as math;

import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:sgbus_timings/features/games/game_flow.dart';
import 'package:sgbus_timings/features/games/games.dart';

class _Round {
  _Round(this.t, this.seed);
  final WidgetTester t;
  final int seed;
  int score = 0, overs = 0;
  final paused = ValueNotifier<bool>(false);
  late final host = MiniGameHost(onScore: (n) => score = n, onStat: (_) {}, onOver: () => overs++, paused: paused, random: math.Random(seed));

  FlowGameState get g => t.state<FlowGameState>(find.byType(FlowGame));
  FlowPuzzle get p => g.board.p;
  List<int> get path => g.board.path;
  List<int> get way => p.way;
  String get note => t.widget<Text>(find.byKey(const ValueKey('flow.note'))).data!;

  Future<void> open({double scale = 1, Size size = const Size(360, 450)}) async {
    await t.pumpWidget(
      MaterialApp(
        home: MediaQuery(
          data: MediaQueryData(textScaler: TextScaler.linear(scale)),
          child: Scaffold(body: Center(child: SizedBox(width: size.width, height: size.height, child: buildFlowGame(host)))),
        ),
      ),
    );
    await t.pump();
  }

  Future<void> close() => t.pumpWidget(const SizedBox());

  Future<void> stroke(List<int> squares) async {
    final f = await t.startGesture(g.spotOf(squares.first));
    for (final c in squares.skip(1)) {
      await f.moveTo(g.spotOf(c));
    }
    await f.up();
    await t.pump();
  }

  Future<void> tapText(String s) async {
    await t.tap(find.text(s));
    await t.pump();
  }

  Future<void> undo() async {
    await t.tap(find.byTooltip('Undo'));
    await t.pump();
  }

  Future<void> next() async {
    await t.pump(const Duration(milliseconds: flowDoneMs + 50));
    await t.pump();
  }
}

double _contrast(Color a, Color b) {
  final x = a.computeLuminance() + 0.05, y = b.computeLuminance() + 0.05;
  return math.max(x, y) / math.min(x, y);
}

void main() {
  for (final level in flowLevels) {
    test('${level.n} by ${level.n}: every puzzle has one solution, over every square, its numbers in order', () {
      for (var seed = 0; seed < 40; seed++) {
        final why = 'seed $seed', p = FlowMaker(level, math.Random(seed)).finish();
        expect(flowSolve(p, 5), [p.way], reason: why);
        expect(p.way.toSet().length, level.n * level.n, reason: why);
        for (var i = 1; i < p.way.length; i++) {
          expect(p.adj[p.way[i - 1]], contains(p.way[i]), reason: why);
        }
        expect(p.stops.length, inInclusiveRange(level.few, level.many), reason: why);
        expect([p.stops.first, p.stops.last], [p.way.first, p.way.last], reason: why);
        final at = [for (final c in p.stops) p.way.indexOf(c)];
        for (var i = 1; i < at.length; i++) {
          expect(at[i] - at[i - 1], greaterThanOrEqualTo(flowApart), reason: why);
        }
        for (final (a, b) in p.walls) {
          expect([p.adj[a].contains(b), p.adj[b].contains(a)], [false, false], reason: why);
        }
      }
    });
  }

  test('the original\'s board of 29 December 2026 has its one answer', () {
    final p = FlowPuzzle(n: 5, adj: flowSquares(5), stops: [18, 17, 13, 11, 16])
      ..wall(16, 17)
      ..wall(17, 18)
      ..wall(22, 23);
    expect(flowSolve(p, 9), [
      [18, 23, 24, 19, 14, 9, 4, 3, 2, 1, 0, 5, 10, 15, 20, 21, 22, 17, 12, 13, 8, 7, 6, 11, 16],
    ]);
  });

  test('points: up to 900 a round, less for time and hints', () {
    expect(flowLevels.fold(0, (n, l) => n + flowPoints(l, 1, 0)), 900);
    expect(flowPoints(flowLevels[0], 80, 0), 60);
    expect(flowPoints(flowLevels[0], 1, 1), 113);
    expect(flowPoints(flowLevels[0], 1, 9), 38);
  });

  test('its numbers read: 3:1 or more, large and bold, on the line and the board', () {
    for (final c in flowLine) {
      expect(_contrast(const Color(0xFFFFFFFF), c), greaterThanOrEqualTo(3));
      expect(_contrast(c, flowCell), greaterThanOrEqualTo(3));
    }
    expect(_contrast(flowMark, flowCell), greaterThanOrEqualTo(4.5));
  });

  test('the line: walls, numbers out of turn, itself and past the last number are all shut', () {
    for (var seed = 0; seed < 20; seed++) {
      final p = FlowMaker(flowLevels[2], math.Random(seed)).finish(), b = FlowBoard(p);
      for (final (i, c) in p.way.indexed.skip(1)) {
        for (final (a, w) in p.walls) {
          if (a == b.end || w == b.end) expect(b.can(a == b.end ? w : a), isFalse);
        }
        for (final m in p.adj[b.end]) {
          final k = p.stops.indexOf(m);
          expect(b.can(m), !p.way.sublist(0, i).contains(m) && (k < 0 || k == b.next));
        }
        expect(b.reach(c), isTrue);
      }
      expect(b.solved, isTrue);
    }
    // At the last number early: stuck, but for going back.
    final p = FlowPuzzle(n: 3, adj: flowSquares(3), stops: [0, 2]), b = FlowBoard(p);
    expect([b.reach(1), b.reach(2), b.stuck, b.reach(5)], [true, true, true, false]);
    expect([b.reach(1), b.reach(4)], [true, true]);
  });

  testWidgets('a round: three puzzles drawn, over once, with their points', (t) async {
    final r = _Round(t, 3);
    await r.open();
    expect(r.note, 'Go from 1 in order, and fill every square.');
    for (final (i, level) in flowLevels.indexed) {
      expect([r.g.level, r.p.n], [i, level.n]);
      expect(r.path, [r.p.stops.first]);
      await r.stroke(r.way);
      expect(r.g.solved, isTrue);
      expect(r.note, 'Every square filled! +${level.base * 3}');
      expect(r.overs, 0);
      await r.next();
    }
    expect([r.score, r.overs], [900, 1]);
    await r.close();
  });

  testWidgets('strokes: back undoes, a touch goes back or straight on, and Undo takes a stroke back', (t) async {
    final r = _Round(t, 5);
    await r.open();
    final way = r.way;
    await r.stroke([...way.take(6), way[4], way[3]]);
    expect(r.path, way.sublist(0, 4));
    await r.stroke(way.sublist(3, 9));
    expect(r.path, way.sublist(0, 9));
    await r.stroke([way[2]]);
    expect(r.path, way.sublist(0, 3));
    await r.undo();
    expect(r.path, way.sublist(0, 9));
    await r.undo();
    expect(r.path, way.sublist(0, 4));
    await r.undo();
    expect(r.path, [way.first]);
    // A touch in line with the end: straight there.
    final n = r.p.n;
    final far = [for (var c = 0; c < n * n; c++) c].firstWhere((c) => (r.g.board.straight(c)?.length ?? 0) > 1);
    final went = r.g.board.straight(far)!;
    await r.stroke([far]);
    expect(r.path, [way.first, ...went]);
    await r.close();
  });

  testWidgets('a hint shows the way, or cuts a wrong turn back; each costs', (t) async {
    final r = _Round(t, 5);
    await r.open();
    await r.tapText('Hint');
    expect(r.note, 'Go this way next.');
    expect(r.g.tip, r.way.sublist(0, 4));
    final way = r.way;
    final (k, m) = [
      for (var k = 0; k < way.length - 1; k++)
        for (final m in r.p.adj[way[k]])
          if (m != way[k + 1] && !way.sublist(0, k).contains(m) && !r.p.stops.contains(m)) (k, m),
    ].first;
    await r.stroke([...way.take(k + 1), m]);
    expect(r.path, [...way.take(k + 1), m]);
    await r.tapText('Hint');
    expect(r.path, way.sublist(0, k + 1));
    expect(r.note, contains('Cut back'));
    expect(r.g.hints, 2);
    await r.close();
  });

  testWidgets('keys: the arrows draw and undo, Backspace takes one back, H hints', (t) async {
    final r = _Round(t, 7);
    await r.open();
    final n = r.p.n, way = r.way;
    LogicalKeyboardKey arrow(int a, int b) =>
        {1: LogicalKeyboardKey.arrowRight, -1: LogicalKeyboardKey.arrowLeft, n: LogicalKeyboardKey.arrowDown, -n: LogicalKeyboardKey.arrowUp}[b - a]!;
    for (var i = 1; i < 5; i++) {
      await t.sendKeyEvent(arrow(way[i - 1], way[i]));
    }
    expect(r.path, way.sublist(0, 5));
    await t.sendKeyEvent(arrow(way[4], way[3]));
    expect(r.path, way.sublist(0, 4));
    await t.sendKeyEvent(LogicalKeyboardKey.backspace);
    expect(r.path, way.sublist(0, 5));
    await t.sendKeyEvent(LogicalKeyboardKey.keyH);
    expect(r.g.hints, 1);
    await r.close();
  });

  testWidgets('Pause stops the clock and lets the line go; Quit ends the round once', (t) async {
    final r = _Round(t, 9);
    await r.open();
    await r.stroke(r.way);
    await r.next();
    expect(r.g.level, 1);
    final f = await t.startGesture(r.g.spotOf(r.way[0]));
    await f.moveTo(r.g.spotOf(r.way[1]));
    r.paused.value = true;
    await t.pump();
    final clock = r.g.clock;
    await f.moveTo(r.g.spotOf(r.way[2]));
    await t.pump(const Duration(seconds: 2));
    expect([r.g.clock, r.path.length], [clock, 2]);
    await f.up();
    r.host.onQuit!();
    r.host.onQuit?.call();
    expect([r.overs, r.score], [1, 150]);
    await r.close();
  });

  testWidgets('it fits a small phone and big text, and the board stays put as the note changes', (t) async {
    for (final scale in [1.0, 2.0]) {
      final r = _Round(t, 3);
      await r.open(scale: scale, size: const Size(220, 275));
      expect(t.takeException(), isNull);
      expect(t.getRect(find.byType(FlowGame)).right - t.getRect(find.byType(OutlinedButton).last).right, closeTo(10, 0.5));
      final at = r.g.spotOf(0);
      await r.tapText('Hint');
      expect(r.g.spotOf(0), at);
      final row = t.getRect(find.byKey(const ValueKey('flow.noteRow'))).inflate(0.01), text = t.getRect(find.byKey(const ValueKey('flow.note')));
      expect(row.contains(text.topLeft) && row.contains(text.bottomRight), isTrue);
      await r.stroke(r.way);
      expect(r.g.solved, isTrue);
      expect(r.g.spotOf(0), at);
      await r.close();
    }
  });
}
