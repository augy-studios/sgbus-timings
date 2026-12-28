// Live Wire (lib/features/games/game_livewire.dart): its puzzles, points and colours, and rounds
// played with real strokes.
import 'dart:math' as math;

import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:sgbus_timings/features/games/game_livewire.dart';
import 'package:sgbus_timings/features/games/games.dart';

double _contrast(Color a, Color b) {
  final x = a.computeLuminance(), y = b.computeLuminance();
  return (math.max(x, y) + 0.05) / (math.min(x, y) + 0.05);
}

/// A wire from its lower symbol, so the two ways round compare the same.
List<List<int>> _same(List<List<int>> wires) => [for (final x in wires) x.first < x.last ? x : x.reversed.toList()];

/// A round on screen, and the strokes to play it.
const _mixRule = 'Join red and blue at the two-coloured shape to unlock purple.';

class _Round {
  _Round(this.t, this.seed);
  final WidgetTester t;
  final int seed;
  int score = 0, overs = 0;
  final paused = ValueNotifier<bool>(false);
  late final host = MiniGameHost(onScore: (n) => score = n, onStat: (_) {}, onOver: () => overs++, paused: paused, random: math.Random(seed));

  LiveWireGameState get g => t.state<LiveWireGameState>(find.byType(LiveWireGame));
  LiveWirePuzzle get p => g.board.p;
  List<List<int>> get wires => g.board.wires;
  String get note => t.widget<Text>(find.byKey(const ValueKey('livewire.note'))).data!;
  String get time => t.widget<Text>(find.byKey(const ValueKey('livewire.time'))).data!;

  /// To the third puzzle, of this kind, the first two solved.
  Future<void> third({required bool diagonal, required String twist, bool reduced = false}) async {
    liveWireWant = (diagonal: diagonal, twist: twist);
    await open(reduced: reduced);
    for (var i = 0; i < 2; i++) {
      await solve();
      await next();
    }
    expect(g.level, 2);
  }

  Future<void> open({bool reduced = false}) async {
    await t.pumpWidget(
      MaterialApp(
        home: MediaQuery(
          data: MediaQueryData(disableAnimations: reduced),
          child: Scaffold(body: Center(child: SizedBox(width: 360, height: 500, child: buildLivewireGame(host)))),
        ),
      ),
    );
    await t.pump();
  }

  Future<void> close() => t.pumpWidget(const SizedBox());

  /// One stroke along dots, straight from each to the next ([jump]: from the first to the last at once).
  Future<void> stroke(List<int> dots, {bool jump = false}) async {
    final f = await t.startGesture(g.spotOf(dots.first));
    for (final (i, c) in dots.indexed.skip(1)) {
      if (jump && i < dots.length - 1) continue;
      final at = g.spotOf(c);
      if (!jump) await f.moveTo((g.spotOf(dots[i - 1]) + at) / 2);
      await f.moveTo(at);
    }
    await f.up();
    await t.pump();
  }

  /// A wire drawn along its dots, lifting at a portal and carrying on from the other.
  Future<void> draw(List<int> way) async {
    var from = 0;
    for (var i = 1; i < way.length; i++) {
      if (g.board.jump[way[i - 1]] != way[i]) continue;
      await stroke(way.sublist(from, i));
      from = i;
    }
    await stroke(way.sublist(from));
  }

  Future<void> solve() async {
    for (final way in [...p.wires]) {
      await draw(way);
    }
  }

  Future<void> next() async {
    await t.pump(const Duration(milliseconds: liveWireDoneMs + 50));
    await t.pump();
  }
}

void main() {
  final specs = {
    'first': liveWireFirst,
    for (final (name, tables) in [('square', liveWireSquare), ('diagonal', liveWireDiagonal)])
      for (final i in [1, 2])
        for (final e in tables[i].entries) '$name ${i + 1} ${e.key}': e.value,
  };
  tearDown(() => liveWireWant = null);

  for (final MapEntry(key: name, value: spec) in specs.entries) {
    test('$name: every puzzle has one solution, through every dot, and the solver finds it', () {
      for (var seed = 0; seed < 25; seed++) {
        final why = '$name, seed $seed';
        final p = LiveWireMaker(spec, math.Random(seed)).finish();
        final ways = liveWireSolve(p, 5)!;
        expect(ways.length, 1, reason: why);
        expect(_same(ways.single), _same(p.wires), reason: why);
        // Every dot in play once, but the one where a mix's three wires meet.
        final dots = [for (var c = 0; c < p.adj.length; c++) if (p.adj[c].isNotEmpty) c];
        final drawn = p.wires.expand((x) => x).toList()..sort();
        expect(drawn.toSet().toList(), dots, reason: why);
        expect(drawn.length, dots.length + (spec.mix ? 2 : 0), reason: why);
        expect(dots.length, greaterThanOrEqualTo(p.xy.length - spec.gaps), reason: why);
        expect(p.pairs.length, spec.wires, reason: why);
        expect(p.portals.length, spec.sets, reason: why);
        expect(p.diagonal, spec.diagonal, reason: why);
        final jump = {for (final (a, b) in p.portals) a: b};
        for (final (k, x) in p.wires.indexed) {
          expect(x.length, greaterThanOrEqualTo(spec.least), reason: why);
          expect(p.pairs[k], (x.first, x.last), reason: why);
          expect((p.xy[x.first] - p.xy[x.last]).distance, greaterThan(1.1), reason: why);
          for (var j = 1; j < x.length; j++) {
            expect(p.adj[x[j - 1]].contains(x[j]) || jump[x[j - 1]] == x[j], isTrue, reason: why);
          }
        }
        for (final (c, ms) in p.adj.indexed) {
          for (final m in ms) {
            expect((p.xy[c] - p.xy[m]).distance, closeTo(1, 1e-9), reason: why);
            expect(p.adj[m], contains(c), reason: why);
          }
        }
        for (final (a, b) in p.portals) {
          final d = p.xy[a] - p.xy[b];
          expect(spec.diagonal || spec.h.length > 1 ? d.distance > 1.1 : d.dx.abs() + d.dy.abs() >= liveWirePortalsApart, isTrue, reason: why);
        }
        // In two parts, only portals go between.
        if (spec.h.length > 1) {
          for (final (a, b) in p.portals) {
            expect((p.xy[a].dy < 4) != (p.xy[b].dy < 4), isTrue, reason: why);
          }
        }
        expect(p.mix != null, spec.mix, reason: why);
        if (p.mix case final m?) {
          expect(p.pairs[m.red].$2, p.pairs[m.blue].$2, reason: why);
          expect(p.pairs[m.red].$2, p.pairs[m.purple].$1, reason: why);
          expect([p.feeds(m.red), p.feeds(m.blue), p.feeds(m.purple)], [true, true, false], reason: why);
        }
      }
    });
  }

  test('the first puzzle is plain; the others are a diagonal board 3 times in 10, with every twist', () {
    final random = math.Random(1), count = <LiveWireSpec, int>{};
    for (var n = 0; n < 4000; n++) {
      expect(liveWireSpecFor(0, random), liveWireFirst);
      for (final i in [1, 2]) {
        count.update(liveWireSpecFor(i, random), (v) => v + 1, ifAbsent: () => 1);
      }
    }
    expect(count.keys.toSet(), specs.values.skip(1).toSet());
    final diagonal = count.entries.where((e) => e.key.diagonal).fold(0, (n, e) => n + e.value);
    expect(diagonal / 8000, closeTo(0.3, 0.03));
    liveWireWant = (diagonal: true, twist: 'two');
    expect(liveWireSpecFor(2, random), liveWireDiagonal[2]['two']);
  });

  test('the solver sees more than one way, and none', () {
    // 3 by 3, a pair in two far corners: many ways. Then a corner cut off: none.
    List<List<int>> grid() => [
      for (var c = 0; c < 9; c++) [if (c > 2) c - 3, if (c % 3 < 2) c + 1, if (c < 6) c + 3, if (c % 3 > 0) c - 1],
    ];
    LiveWirePuzzle of(List<List<int>> adj) => LiveWirePuzzle(xy: [for (var c = 0; c < 9; c++) Offset(c % 3, (c ~/ 3).toDouble())], adj: adj, pairs: const [(0, 8)], portals: const [], wires: const [[]]);
    expect(liveWireSolve(of(grid()), 5)!.length, 5);
    expect(liveWireSolve(of(grid()), 100)!.length, 12);
    expect(liveWireSolve(of(grid()..[5] = [2, 4]..[7] = [4, 6]..[8] = []), 5), isEmpty);
  });

  test('points: the base, up to twice again for speed, and a quarter off a hint', () {
    final [a, b, c] = liveWireLevels;
    expect(liveWirePoints(a, 0, 0) + liveWirePoints(b, 12, 0) + liveWirePoints(c, 20, 0), 900);
    expect(liveWirePoints(a, 12, 0), 100);
    expect(liveWirePoints(b, 48, 0), 150);
    expect(liveWirePoints(c, 1e9, 0), 150);
    expect(liveWirePoints(c, 20, 1), 338);
    expect(liveWirePoints(c, 20, 3), 113);
    expect(liveWirePoints(c, 20, 9), 113);
  });

  test('each pair has its own shape and colour, 3:1 or more on the field', () {
    expect(liveWireKinds.map((k) => k.$1).toSet().length, 8);
    expect(liveWireKinds.map((k) => k.$2).toSet().length, 8);
    for (final (shape, colour) in liveWireKinds) {
      expect(_contrast(colour, liveWireField.first), greaterThanOrEqualTo(3), reason: shape);
    }
    expect(liveWirePortals.map((c) => _contrast(c, liveWireField.first)), everyElement(greaterThanOrEqualTo(3)));
    expect(_contrast(liveWireLock, liveWireField.first), greaterThanOrEqualTo(3));
  });

  testWidgets('a round: three puzzles drawn, over once, with their points', (t) async {
    final r = _Round(t, 7);
    await r.open();
    var want = 0;
    for (final (i, level) in liveWireLevels.indexed) {
      expect(r.g.level, i);
      expect(find.text('${i + 1} of 3'), findsOneWidget);
      r.g.clock = level.par * 2000; // half the speed bonus
      await r.solve();
      expect(r.g.solved, isTrue, reason: 'puzzle ${i + 1}');
      want += level.base * 2;
      expect(r.score, want);
      expect(r.note, 'Lit up! +${level.base * 2}');
      expect(r.overs, 0);
      await r.next();
    }
    expect(r.overs, 1);
    expect(r.score, 600);
    await t.pump(const Duration(seconds: 3));
    expect(r.overs, 1);
    await r.close();
  });

  testWidgets('strokes: a tap takes a wire off, back undoes, one part way along, and a crossing cuts', (t) async {
    final r = _Round(t, 3);
    await r.open(reduced: true);
    final way = r.p.wires[0];
    // Drawn from either symbol; a tap on either takes it off.
    await r.stroke(way.reversed.toList());
    expect(r.wires[0], way.reversed);
    await t.tapAt(r.g.spotOf(way.first));
    await t.pump();
    expect(r.wires[0], isEmpty);
    // Out, and back along itself.
    await r.stroke([way[0], way[1], way[2], way[1]]);
    expect(r.wires[0], [way[0], way[1]]);
    // Taken up from where it was left; a tap along a wire does nothing.
    await r.stroke(way.sublist(1));
    expect(r.wires[0], way);
    await t.tapAt(r.g.spotOf(way[1]));
    await t.pump();
    expect(r.wires[0], way);
    // Back to its symbol: nothing's left.
    await r.stroke([way[2], way[1], way[0]]);
    expect(r.wires[0], isEmpty);
    // A touch by a second finger is left alone.
    final one = await t.startGesture(r.g.spotOf(way[0]), pointer: 11);
    final two = await t.startGesture(r.g.spotOf(way.last), pointer: 12);
    await two.moveTo(r.g.spotOf(way[way.length - 2]));
    expect(r.wires[0], isEmpty);
    await two.up();
    await one.moveTo(r.g.spotOf(way[1]));
    await one.up();
    expect(r.wires[0], [way[0], way[1]]);
    await r.close();
  });

  testWidgets('a wire drawn over another cuts it, a quick finger skips nothing, and a cut corner goes round', (t) async {
    // Seeds whose puzzle has what each needs.
    var crossed = 0, quick = 0, corners = 0;
    for (var seed = 0; seed < 12; seed++) {
      final r = _Round(t, seed);
      await r.open(reduced: true);
      final p = r.p, b = r.g.board;
      // From the end of wire k's first symbol, straight onto another wire's middle.
      for (final (k, x) in p.wires.indexed) {
        for (final m in p.adj[x.first]) {
          final j = p.wires.indexWhere((y) => y.contains(m));
          if (j == k || b.sym.containsKey(m)) continue;
          await r.draw(p.wires[j]);
          final i = p.wires[j].indexOf(m);
          await r.stroke([x.first, m]);
          expect(r.wires[k], [x.first, m]);
          expect(r.wires[j], i < 2 ? isEmpty : p.wires[j].sublist(0, i));
          await r.stroke([m, x.first]);
          await t.tapAt(r.g.spotOf(p.wires[j].first));
          await t.pump();
          expect(r.wires.every((w) => w.isEmpty), isTrue);
          crossed++;
        }
        // Three in a line, in one move.
        if (x[1] - x[0] == x[2] - x[1]) {
          await r.stroke(x.sublist(0, 3), jump: true);
          expect(r.wires[k], x.sublist(0, 3));
          await r.stroke([x[2], x[1], x[0]]);
          quick++;
        } else {
          // A turn: past the corner on its own side, near enough to neither dot's middle.
          final a = r.g.spotOf(x[0]), c = r.g.spotOf(x[2]), corner = r.g.spotOf(x[1]);
          final f = await t.startGesture(a);
          await f.moveTo(Offset.lerp((a + c) / 2, corner, 0.05)!);
          await f.moveTo(c);
          await f.up();
          await t.pump();
          expect(r.wires[k], x.sublist(0, 3), reason: 'seed $seed');
          await r.stroke([x[2], x[1], x[0]]);
          corners++;
        }
        expect(r.wires[k], isEmpty);
      }
      await r.close();
    }
    expect(crossed, greaterThan(3));
    expect(quick, greaterThan(3));
    expect(corners, greaterThan(3));
  });

  testWidgets('portals: one end in, the other out, and never left half way', (t) async {
    final r = _Round(t, 5);
    await r.third(diagonal: false, twist: 'portals');
    expect(r.note, 'Into one portal, out of the other.');
    final (from, to) = r.p.portals.single;
    final k = r.p.wires.indexWhere((x) => x.contains(from)), way = r.p.wires[k], i = way.indexOf(from);
    await r.stroke(way.sublist(0, i + 1));
    expect(r.wires[k], way.sublist(0, i + 2));
    expect(r.wires[k].last, to);
    // Back out by the way it came in.
    await r.stroke([from, way[i - 1]]);
    expect(r.wires[k], way.sublist(0, i));
    await r.draw(way.sublist(i - 1));
    expect(r.wires[k], way);
    r.g.board.free(to, -1);
    expect(r.wires[k], way.sublist(0, i));
    await r.close();
  });

  testWidgets('every kind of third puzzle is played to the end by strokes', (t) async {
    final flips = <bool>{};
    for (final (diagonal, twist) in [(false, 'mix'), (false, 'two'), (false, 'parts'), (true, 'portals'), (true, 'two'), (true, 'mix')]) {
      for (var seed = 0; seed < 4; seed++) {
        final why = '${diagonal ? 'diagonal' : 'square'} $twist, seed $seed';
        final r = _Round(t, seed);
        await r.third(diagonal: diagonal, twist: twist);
        expect(r.p.diagonal, diagonal, reason: why);
        expect(r.p.portals.length, twist == 'mix' ? 0 : (twist == 'portals' ? 1 : 2), reason: why);
        if (diagonal) flips.add(r.p.flip);
        expect(r.note, twist == 'mix' ? _mixRule : 'Into one portal, out of the other.', reason: why);
        await r.solve();
        expect(r.g.solved, isTrue, reason: why);
        await r.next();
        expect(r.overs, 1, reason: why);
        await r.close();
      }
    }
    expect(flips, {false, true}, reason: 'in rows and in columns');
  });

  testWidgets('a mix: purple is locked until red and blue meet, and again when one goes', (t) async {
    for (final diagonal in [false, true]) {
      final r = _Round(t, 2);
      await r.third(diagonal: diagonal, twist: 'mix', reduced: true);
      final m = r.p.mix!, b = r.g.board, hub = r.p.pairs[m.purple].$1;
      expect([r.g.kinds[m.red].$1, r.g.kinds[m.blue].$1, r.g.kinds[m.purple].$1], ['circle', 'square', 'triangle']);
      expect(r.g.kinds.toSet().length, r.p.pairs.length);
      expect(b.sym[hub], m.purple);
      // One lone circle and one lone square; a twin for every other.
      for (var k = 0; k < r.p.pairs.length; k++) {
        expect(b.sym.values.where((j) => j == k).length, k == m.red || k == m.blue ? 1 : 2);
      }
      Future<void> tapHub() async {
        await t.tapAt(r.g.spotOf(hub));
        await t.pump();
      }

      // Locked, purple can't be drawn from either end. Its rule stays up until red and blue are both there.
      Future<void> shut() async {
        expect(b.locked(m.purple), isTrue);
        expect(r.note, _mixRule);
        await r.draw(r.p.wires[m.purple]);
        await r.draw(r.p.wires[m.purple].reversed.toList());
        expect(r.wires[m.purple], isEmpty);
      }

      await shut();
      await r.draw(r.p.wires[m.red]);
      await shut();
      await r.draw(r.p.wires[m.blue]);
      expect([b.joined(m.red), b.joined(m.blue), b.joined(m.purple)], [true, true, false]);
      expect(b.locked(m.purple), isFalse);
      expect(r.note, '');
      // From its twin too, and it can't cut red or blue.
      await r.draw(r.p.wires[m.purple].reversed.toList());
      expect(b.joined(m.purple), isTrue);
      final purple = r.wires[m.purple]..removeRange(1, r.wires[m.purple].length);
      final beside = r.p.adj[purple.single].where((c) => !b.sym.containsKey(c) && (r.wires[m.red] + r.wires[m.blue]).contains(c));
      expect([for (final c in beside) b.reach(m.purple, c)], everyElement(isFalse));
      // Blue taken off locks it again, and its wire goes.
      await r.draw(r.p.wires[m.purple]);
      expect(b.joined(m.purple), isTrue);
      await t.tapAt(r.g.spotOf(r.p.pairs[m.blue].$1));
      await t.pump();
      expect([r.wires[m.blue], r.wires[m.purple]], [isEmpty, isEmpty]);
      expect(b.joined(m.red), isTrue);
      await shut();
      await r.draw(r.p.wires[m.blue]);
      await r.draw(r.p.wires[m.purple]);
      expect([b.joined(m.red), b.joined(m.blue), b.joined(m.purple)], [true, true, true]);
      // The first tap takes purple's own off, the next the two that end there, and then there's none.
      await tapHub();
      expect(r.wires[m.purple], isEmpty);
      expect([b.joined(m.red), b.joined(m.blue)], [true, true]);
      await tapHub();
      expect(r.wires.every((x) => x.isEmpty), isTrue);
      await tapHub();
      expect(r.wires.every((x) => x.isEmpty), isTrue);
      await r.close();
    }
  });

  testWidgets('the board stays where it is as the note over it changes, at any text size', (t) async {
    for (final scale in [1.0, 2.0]) {
      final r = _Round(t, 3);
      await t.pumpWidget(
        MaterialApp(
          home: MediaQuery(
            data: MediaQueryData(textScaler: TextScaler.linear(scale)),
            child: Scaffold(body: Center(child: SizedBox(width: 220, height: 324, child: buildLivewireGame(r.host)))),
          ),
        ),
      );
      await t.pump();
      final at = r.g.spotOf(0), row = find.byKey(const ValueKey('livewire.noteRow'));
      final notes = {r.note};
      void still() {
        expect(r.g.spotOf(0), at);
        final box = t.getRect(row), text = t.getRect(find.byKey(const ValueKey('livewire.note')));
        if (r.note.isNotEmpty) expect(box.inflate(0.01).contains(text.topLeft) && box.inflate(0.01).contains(text.bottomRight), isTrue, reason: 'none of "${r.note}" is cut off');
        notes.add(r.note);
      }

      still();
      final k = r.p.wires.indexWhere((x) => r.p.adj[x.first].any((m) => m != x[1] && !r.g.board.sym.containsKey(m)));
      final x = r.p.wires[k];
      await r.stroke([x.first, r.p.adj[x.first].firstWhere((m) => m != x[1] && !r.g.board.sym.containsKey(m))]);
      still();
      for (var i = 0; i < 2; i++) {
        await t.tap(find.text('Hint'));
        await t.pump();
        still();
      }
      await r.solve();
      still();
      expect(notes.length, 5);
      await r.close();
    }
  });

  testWidgets('a hint cuts a wrong wire back, and with none wrong shows the next', (t) async {
    // A puzzle where a wire can go wrong at its first step.
    var seed = 0;
    late int k, wrong;
    late _Round r;
    for (;; seed++) {
      r = _Round(t, seed);
      await r.open();
      k = r.p.wires.indexWhere((x) => r.p.adj[x.first].any((m) => m != x[1] && !r.g.board.sym.containsKey(m)));
      if (k >= 0) break;
      await r.close();
    }
    final way = r.p.wires[k];
    wrong = r.p.adj[way.first].firstWhere((m) => m != way[1] && !r.g.board.sym.containsKey(m));
    await r.stroke([way.first, wrong]);
    expect(r.wires[k], [way.first, wrong]);
    await t.tap(find.text('Hint'));
    await t.pump();
    expect(r.wires[k], isEmpty);
    expect(r.note, 'A wire went wrong. Cut back to where it was right.');
    expect(r.g.tip, isNull);
    // None wrong: the first wire not joined, from where it is.
    await r.stroke(r.p.wires[0].sublist(0, 2));
    await t.tap(find.text('Hint'));
    await t.pump();
    expect(r.note, 'Try this one next.');
    expect(r.g.tip, r.p.wires[0].skip(1).take(4));
    expect(r.g.hints, 2);
    for (var i = 0; i < 40; i++) {
      await t.pump(const Duration(milliseconds: 100));
    }
    expect(r.g.tip, isNull);
    r.g.clock = 0;
    await r.solve();
    expect(r.score, 75, reason: 'half of 150, for two hints');
    await r.close();
  });

  testWidgets('Pause stops the clock, a stroke and the wait for the next puzzle', (t) async {
    final r = _Round(t, 9);
    await r.open();
    for (var i = 0; i < 12; i++) {
      await t.pump(const Duration(milliseconds: 250));
    }
    await t.pump();
    expect(r.g.clock, closeTo(3000, 1));
    expect(r.time, '0:03');
    final way = r.p.wires[0];
    final f = await t.startGesture(r.g.spotOf(way[0]));
    await f.moveTo(r.g.spotOf(way[1]));
    r.paused.value = true;
    await f.moveTo(r.g.spotOf(way[2]));
    await f.up();
    await t.pump(const Duration(seconds: 20));
    await t.tap(find.text('Hint'));
    expect(r.g.hints, 0);
    expect(r.wires[0], [way[0], way[1]]);
    expect(r.g.clock, closeTo(3000, 1));
    r.paused.value = false;
    await t.pump();
    await t.pump(const Duration(milliseconds: 500));
    expect(r.g.clock, closeTo(3500, 1));
    await r.solve();
    expect(r.g.solved, isTrue);
    await t.pump(const Duration(milliseconds: 500));
    r.paused.value = true;
    await t.pump(const Duration(seconds: 5));
    expect(r.g.level, 0);
    r.paused.value = false;
    await t.pump();
    await t.pump(const Duration(milliseconds: 400));
    expect(r.g.level, 0);
    await t.pump(const Duration(milliseconds: 300));
    expect(r.g.level, 1);
    await r.close();
  });

  testWidgets('Quit part way ends the round once, with the points so far, paused or not', (t) async {
    for (final paused in [false, true]) {
      final r = _Round(t, 11);
      await r.open();
      r.g.clock = 0;
      await r.solve();
      await r.next();
      expect(r.score, 150);
      await r.draw(r.p.wires[0]);
      r.paused.value = paused;
      r.host.onQuit!();
      r.host.onQuit!();
      await t.pump(const Duration(seconds: 5));
      expect(r.overs, 1);
      expect(r.score, 150);
      await r.close();
    }
  });

  testWidgets('keys: a wire picked up, drawn, put down and taken off', (t) async {
    final r = _Round(t, 13);
    await r.open(reduced: true);
    final way = r.p.wires[0];
    Future<void> press(LogicalKeyboardKey k) async {
      await t.sendKeyEvent(k);
      await t.pump();
    }

    Future<void> go(int from, int to) => press(switch (to - from) {
      1 => LogicalKeyboardKey.arrowRight,
      -1 => LogicalKeyboardKey.arrowLeft,
      final d => d > 0 ? LogicalKeyboardKey.arrowDown : LogicalKeyboardKey.arrowUp,
    });

    // The keys start at the first pair's symbol.
    await press(LogicalKeyboardKey.space);
    await go(way[0], way[1]);
    expect(r.wires[0], way.sublist(0, 2));
    await press(LogicalKeyboardKey.enter);
    await press(LogicalKeyboardKey.backspace);
    expect(r.wires[0], isEmpty);
    await go(way[1], way[0]);
    await press(LogicalKeyboardKey.space);
    for (var i = 1; i < way.length; i++) {
      await go(way[i - 1], way[i]);
    }
    expect(r.wires[0], way);
    await press(LogicalKeyboardKey.keyH);
    expect(r.g.hints, 1);
    expect(r.g.tip, isNotNull);
    await r.close();
  });

  testWidgets('keys on a diagonal board lean right or down across its lines, and the other way with Shift', (t) async {
    final flips = <bool>{};
    for (var seed = 0; seed < 8; seed++) {
      final r = _Round(t, seed);
      await r.third(diagonal: true, twist: 'portals', reduced: true);
      final p = r.p, b = r.g.board;
      flips.add(p.flip);
      Future<void> press(LogicalKeyboardKey k, {bool shift = false}) async {
        if (shift) await t.sendKeyDownEvent(LogicalKeyboardKey.shiftLeft);
        await t.sendKeyEvent(k);
        if (shift) await t.sendKeyUpEvent(LogicalKeyboardKey.shiftLeft);
        await t.pump();
      }

      // One step along the board, by its arrow, leaning by Shift where it goes across the lines.
      Future<void> step(int from, int to) async {
        final d = p.xy[to] - p.xy[from], along = p.flip ? d.dy : d.dx, across = p.flip ? d.dx : d.dy;
        const left = LogicalKeyboardKey.arrowLeft, right = LogicalKeyboardKey.arrowRight, up = LogicalKeyboardKey.arrowUp, down = LogicalKeyboardKey.arrowDown;
        final lines = p.flip ? [up, down] : [left, right], over = p.flip ? [left, right] : [up, down];
        if (across.abs() < 0.1) return press(lines[along > 0 ? 1 : 0]);
        return press(over[across > 0 ? 1 : 0], shift: along < 0);
      }

      // Without a wire: to a dot across the lines, both ways.
      final from = r.g.keyAt;
      for (final m in [...p.adj[from]]) {
        await step(from, m);
        expect(r.g.keyAt, m, reason: 'seed $seed');
        await step(m, from);
        expect(r.g.keyAt, from, reason: 'seed $seed');
      }
      // The keys start at the first wire's symbol: all of it drawn, through its portal.
      final way = p.wires[0];
      await press(LogicalKeyboardKey.space);
      for (var i = 1; i < way.length; i++) {
        if (b.jump[way[i - 1]] == way[i]) continue;
        await step(way[i - 1], way[i]);
      }
      expect(r.wires[0], way, reason: 'seed $seed');
      expect(b.joined(0), isTrue);
      await press(LogicalKeyboardKey.backspace);
      expect(r.wires[0], isEmpty);
      // None while a finger has a wire.
      final f = await t.startGesture(r.g.spotOf(way[0]));
      await f.moveTo(r.g.spotOf(way[1]));
      final at = r.g.keyAt;
      await press(LogicalKeyboardKey.arrowUp);
      await press(LogicalKeyboardKey.backspace);
      expect(r.g.keyAt, at);
      expect(r.wires[0], [way[0], way[1]]);
      await f.up();
      // After a tap on Hint, Space is still the wires'.
      await t.tap(find.text('Hint'));
      await press(LogicalKeyboardKey.space);
      expect(r.g.hints, 1);
      await r.close();
    }
    expect(flips, {false, true});
  });

  testWidgets('the board is named, and Hint is a button', (t) async {
    final semantics = t.ensureSemantics();
    final r = _Round(t, 1);
    await r.open();
    expect(find.bySemanticsLabel(RegExp('^Live Wire board')), findsOneWidget);
    expect(find.bySemanticsLabel('Join each pair. No crossing.'), findsOneWidget);
    expect(find.widgetWithText(OutlinedButton, 'Hint'), findsOneWidget);
    semantics.dispose();
    await r.close();
  });
}
