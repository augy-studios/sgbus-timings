// Queens (features/games/game_queens.dart; docs/mini-games-spec.md): the maker, the solvers, and a
// round played by taps, drags and keys.
import 'dart:math' as math;

import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:sgbus_timings/features/games/game_queens.dart';
import 'package:sgbus_timings/features/games/games.dart';

class _Round {
  _Round(this.t, this.seed);
  final WidgetTester t;
  final int seed;
  int score = 0, overs = 0;
  final paused = ValueNotifier<bool>(false);
  late final host = MiniGameHost(onScore: (n) => score = n, onStat: (_) {}, onOver: () => overs++, paused: paused, random: math.Random(seed));

  QueensGameState get g => t.state<QueensGameState>(find.byType(QueensGame));
  QueensPuzzle get p => g.board.p;
  List<int> get answer => [for (var r = 0; r < p.n; r++) p.crownIn(r)];
  QueensMark shows(int c) => g.board.shows(c);
  String get note => t.widget<Text>(find.byKey(const ValueKey('queens.note'))).data!;

  Future<void> open({double scale = 1, Size size = const Size(360, 450)}) async {
    await t.pumpWidget(
      MaterialApp(
        home: MediaQuery(
          data: MediaQueryData(textScaler: TextScaler.linear(scale)),
          child: Scaffold(body: Center(child: SizedBox(width: size.width, height: size.height, child: buildQueensGame(host)))),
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

  /// A tap; quick ones follow the last within a moment, slow ones don't.
  Future<void> tap(int c, {int times = 1, bool slow = false}) async {
    for (var i = 0; i < times; i++) {
      _at += Duration(milliseconds: slow ? 1000 : 100);
      final f = await t.createGesture();
      await f.down(g.spotOf(c), timeStamp: _at);
      await f.up(timeStamp: _at);
      await t.pump();
    }
  }

  Duration _at = Duration.zero;

  Future<void> solve() async {
    for (final c in answer) {
      if (g.solved) return;
      _at += const Duration(seconds: 1);
      if (shows(c) != QueensMark.crown) await tap(c, times: 2);
    }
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
    await t.pump(const Duration(milliseconds: queensDoneMs + 50));
    await t.pump();
  }
}

double _contrast(Color a, Color b) {
  final x = a.computeLuminance() + 0.05, y = b.computeLuminance() + 0.05;
  return math.max(x, y) / math.min(x, y);
}

void main() {
  for (final level in queensLevels) {
    test('${level.n} by ${level.n}: every puzzle has one answer, reached by reasoning, its colours whole', () {
      for (var seed = 0; seed < 40; seed++) {
        final why = 'seed $seed', p = QueensMaker(level, math.Random(seed)).finish(), n = level.n;
        expect(queensSolve(p, 5), [p.crowns], reason: why);
        expect(queensLogic(p), isTrue, reason: why);
        expect(p.colour.toSet(), {for (var k = 0; k < n; k++) k}, reason: why);
        expect({for (var r = 0; r < n; r++) p.colour[p.crownIn(r)]}.length, n, reason: why);
        for (var k = 0; k < n; k++) {
          final mine = {for (final (c, x) in p.colour.indexed) if (x == k) c}, seen = {mine.first}, todo = [mine.first];
          while (todo.isNotEmpty) {
            final c = todo.removeLast();
            for (final m in [c - n, c + n, if (c % n > 0) c - 1, if (c % n < n - 1) c + 1]) {
              if (mine.contains(m) && seen.add(m)) todo.add(m);
            }
          }
          expect(seen, mine, reason: '$why, colour $k');
        }
      }
    });
  }

  test('the original\'s board of 29 December 2026 has its one answer', () {
    const board = 'PPPBBGG' 'PPOOOGG' 'PPOYOGG' 'RPOOOLL' 'RRRROLL' 'RROOOLL' 'RRRRRRR';
    final p = QueensPuzzle(n: 7, colour: [for (final c in board.split('')) 'PBGOYRL'.indexOf(c)]);
    expect(queensSolve(p, 9), [
      [4, 6, 3, 1, 5, 2, 0],
    ]);
    expect(queensLogic(p), isTrue);
    // One crown's X's, as on the original's second screen: the yellow one's.
    final b = QueensBoard(p)..marks[17] = QueensMark.crown;
    expect([for (var c = 0; c < 49; c++) if (b.shows(c) == QueensMark.x) c], [3, 9, 10, 11, 14, 15, 16, 18, 19, 20, 23, 24, 25, 31, 38, 45]);
  });

  test('points: up to 900 a round, less for time and hints', () {
    expect(queensLevels.fold(0, (n, l) => n + queensPoints(l, 1, 0)), 900);
    expect(queensPoints(queensLevels[0], 120, 0), 60);
    expect(queensPoints(queensLevels[0], 1, 9), 38);
  });

  test('white marks read on every colour, 3:1 or more', () {
    for (final c in [...queensColours, queensBad]) {
      expect(_contrast(const Color(0xFFFFFFFF), c), greaterThanOrEqualTo(3), reason: '$c');
    }
  });

  testWidgets('a round: three puzzles by double taps, over once, with their points', (t) async {
    final r = _Round(t, 3);
    await r.open();
    expect(r.note, startsWith('One crown in each row'));
    for (final (i, level) in queensLevels.indexed) {
      expect([r.g.level, r.p.n], [i, level.n]);
      await r.solve();
      expect(r.g.solved, isTrue);
      expect(r.note, 'Every crown in its place! +${level.base * 3}');
      expect(r.overs, 0);
      await r.next();
    }
    expect([r.score, r.overs], [900, 1]);
    await r.close();
  });

  testWidgets('taps: an X, a crown with its own X\'s, then clear; a double tap on an X leaves a crown', (t) async {
    final r = _Round(t, 5);
    await r.open();
    final c = r.answer[2], shut = r.g.board.shut[c];
    await r.tap(c, slow: true);
    expect(r.shows(c), QueensMark.x);
    await r.tap(c, slow: true);
    expect(r.shows(c), QueensMark.crown);
    expect({for (var m = 0; m < 36; m++) if (r.shows(m) == QueensMark.x) m}, shut);
    await r.tap(c, slow: true);
    expect({for (var m = 0; m < 36; m++) r.shows(m)}, {QueensMark.none});
    // Quick: crown, and a third clears it.
    await r.tap(c, slow: true);
    await r.tap(c);
    expect(r.shows(c), QueensMark.crown);
    await r.tap(c);
    expect(r.shows(c), QueensMark.none);
    // On an X from before.
    await r.tap(c, slow: true);
    await r.tap(c, slow: true, times: 3);
    expect(r.shows(c), QueensMark.x);
    await r.tap(c, slow: true);
    await r.tap(c);
    expect(r.shows(c), QueensMark.crown);
    await r.undo();
    expect(r.shows(c), QueensMark.x);
    await r.close();
  });

  testWidgets('a clash is said, and doesn\'t solve; a hint mends it, then rings a crown; each costs', (t) async {
    final r = _Round(t, 5);
    await r.open();
    final right = r.answer.first, wrong = r.g.board.shut[right].firstWhere((c) => !r.answer.contains(c));
    await r.tap(right, times: 2);
    await r.tap(wrong, slow: true);
    expect(r.shows(wrong), QueensMark.crown);
    expect(r.note, startsWith('The red crowns clash'));
    await r.tapText('Hint');
    expect([r.shows(right), r.shows(wrong)], [QueensMark.crown, QueensMark.x]);
    expect(r.note, contains('taken off'));
    // An X over a crown goes too.
    await r.tap(r.answer[3], slow: true);
    await r.tapText('Hint');
    expect(r.g.board.marks[r.answer[3]], QueensMark.none);
    await r.tapText('Hint');
    expect(r.answer.skip(1), contains(r.g.tip));
    expect(r.g.hints, 3);
    await r.close();
  });

  testWidgets('a drag draws X\'s, or rubs them out, and Undo takes it back whole', (t) async {
    final r = _Round(t, 7);
    await r.open();
    await r.stroke([0, 1, 2, 3]);
    expect([for (var c = 0; c < 36; c++) if (r.shows(c) == QueensMark.x) c], [0, 1, 2, 3]);
    await r.stroke([1, 2]);
    expect([for (var c = 0; c < 36; c++) if (r.shows(c) == QueensMark.x) c], [0, 3]);
    await r.undo();
    expect([for (var c = 0; c < 36; c++) if (r.shows(c) == QueensMark.x) c], [0, 1, 2, 3]);
    await r.undo();
    expect({for (var c = 0; c < 36; c++) r.shows(c)}, {QueensMark.none});
    await r.close();
  });

  testWidgets('keys: the arrows move a ring, Space taps, Backspace undoes, H hints', (t) async {
    final r = _Round(t, 7);
    await r.open();
    expect(r.g.keyAt, isNull);
    for (final k in [LogicalKeyboardKey.arrowRight, LogicalKeyboardKey.arrowRight, LogicalKeyboardKey.arrowDown, LogicalKeyboardKey.arrowUp, LogicalKeyboardKey.arrowUp]) {
      await t.sendKeyEvent(k);
    }
    expect(r.g.keyAt, 1);
    await t.sendKeyEvent(LogicalKeyboardKey.space);
    await t.sendKeyEvent(LogicalKeyboardKey.space);
    expect(r.shows(1), QueensMark.crown);
    await t.sendKeyEvent(LogicalKeyboardKey.backspace);
    expect(r.shows(1), QueensMark.x);
    await t.sendKeyEvent(LogicalKeyboardKey.keyH);
    expect(r.g.hints, 1);
    await r.close();
  });

  testWidgets('Pause stops the clock; Quit ends the round once', (t) async {
    final r = _Round(t, 9);
    await r.open();
    await r.solve();
    await r.next();
    expect(r.g.level, 1);
    r.paused.value = true;
    await t.pump();
    final clock = r.g.clock;
    await r.tap(0, times: 2);
    await t.pump(const Duration(seconds: 2));
    expect([r.g.clock, r.shows(0)], [clock, QueensMark.none]);
    r.host.onQuit!();
    r.host.onQuit?.call();
    expect([r.overs, r.score], [1, 150]);
    await r.close();
  });

  testWidgets('it fits a small phone and big text, and the board stays put as the note changes', (t) async {
    for (final scale in [1.0, 2.0]) {
      final r = _Round(t, 3);
      await r.open(scale: scale, size: const Size(220, 298));
      expect(t.takeException(), isNull);
      final at = r.g.spotOf(0);
      final row = t.getRect(find.byKey(const ValueKey('queens.noteRow'))).inflate(0.01), text = t.getRect(find.byKey(const ValueKey('queens.note')));
      expect(row.contains(text.topLeft) && row.contains(text.bottomRight), isTrue);
      await r.tapText('Hint');
      expect(r.g.spotOf(0), at);
      await r.solve();
      expect(r.g.solved, isTrue);
      expect(r.g.spotOf(0), at);
      await r.close();
    }
  });
}
