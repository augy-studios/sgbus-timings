// Stack (lib/features/games/game_stack.dart): its rules and points, and a round on the host.
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:sgbus_timings/data/store.dart';
import 'package:sgbus_timings/features/games/game_stack.dart';
import 'package:sgbus_timings/features/games/games.dart';
import 'package:sgbus_timings/theme/theme.dart';

/// Waits until the swinging slab is `d` from the one below, by trying times.
void aim(StackRules s, double d) {
  for (var ms = 0.0; ms < 20000; ms += 1) {
    s.t = ms;
    if ((s.x - s.top.c - d).abs() < 1) return;
  }
  fail('no such time');
}

void main() {
  setUp(() => Store.memory());

  test('the slab swings between its ends and back, and speeds up', () {
    expect(StackRules.swingAt(400, 0, 100, 500), 100);
    expect(StackRules.swingAt(400, 500, 100, 500), 300);
    expect(StackRules.swingAt(400, 1000, 100, 500), 500);
    expect(StackRules.swingAt(400, 1500, 100, 500), 300);
    expect(StackRules.speedFor(1), 380);
    expect(StackRules.speedFor(11), 440);
    expect(StackRules.speedFor(500), 900);
  });

  test(
    'a perfect drop keeps the slab and scores double, and a run grows it back',
    () {
      final s = StackRules();
      aim(s, 10);
      var r = s.drop();
      expect(r.kind, 'perfect');
      expect(s.top.c, 500);
      expect(s.top.w, 400);
      expect(s.height, 1);
      // layer 1: 11 x 210% x 125% (first pass), floored.
      expect(r.points, (11 * 210 * 125 / 10000).floor());
      aim(s, -5);
      s.drop();
      aim(s, 0);
      r = s.drop(); // third perfect: grows by 12, but never past 400
      expect(s.combo, 3);
      expect(s.top.w, 400);
    },
  );

  test('a cut keeps the overlap, drops the rest and breaks the run; a growing slab regrows', () {
    final s = StackRules();
    aim(s, 100);
    final r = s.drop();
    expect(r.kind, 'cut');
    expect(s.top.w, closeTo(300, 1.01));
    expect(s.top.c, closeTo(550, 1.01));
    expect(r.pieces.length, 1);
    expect(r.pieces.first.$2, closeTo(100, 1.01));
    expect(s.combo, 0);
    for (var i = 0; i < 2; i++) {
      aim(s, 0);
      s.drop();
    }
    expect(s.combo, 2);
    final w = s.top.w;
    aim(s, 0);
    s.drop();
    expect(s.top.w, w + 12);
    aim(s, 0);
    s.drop();
    expect(s.top.w, w + 12 + 24);
  });

  test('a drop with no overlap misses and ends the round', () {
    final s = StackRules();
    s.t = 0; // far left: centre 50 against 300 to 700
    final r = s.drop();
    expect(r.kind, 'miss');
    expect(s.over, isTrue);
    expect(s.points, 0);
  });

  test('points: accuracy and pass percents', () {
    expect(StackRules.accuracyPercent(true, 1, 400, 400), 210);
    expect(StackRules.accuracyPercent(true, 30, 400, 400), 300);
    expect(StackRules.accuracyPercent(false, 0, 300, 400), 75);
    expect(StackRules.accuracyPercent(false, 0, 10, 400), 25);
    expect(StackRules.speedPercent(1000, 900, 400), 125);
    expect(StackRules.speedPercent(3000, 900, 400), 110);
    expect(StackRules.speedPercent(6000, 900, 400), 100);
    expect(StackRules.dropPoints(5, 100, 100), 15);
  });

  test(
    'slab colours step round the hue wheel and stand 3:1 from the field',
    () {
      double ratio(Color a, Color b) {
        final x = a.computeLuminance(), y = b.computeLuminance();
        return (x > y ? x + 0.05 : y + 0.05) / (x > y ? y + 0.05 : x + 0.05);
      }

      for (final bg in [
        const Color(0xFFFBEEF2),
        const Color(0xFF1E1E1E),
        const Color(0xFFFFFFFF),
        const Color(0xFF000000),
      ]) {
        for (var i = 0; i < 60; i++) {
          expect(
            ratio(stackSlabColour(200.0 - 6 * i, bg), bg),
            greaterThanOrEqualTo(3),
            reason: '$bg $i',
          );
        }
      }
      final a = HSLColor.fromColor(
        stackSlabColour(200.0, const Color(0xFF1E1E1E)),
      );
      final b = HSLColor.fromColor(
        stackSlabColour(194.0, const Color(0xFF1E1E1E)),
      );
      expect((a.hue - b.hue).abs(), closeTo(6, 1));
    },
  );

  testWidgets('a round: taps drop slabs, a miss ends it', (t) async {
    var score = 0, overs = 0;
    String stat = '';
    final host = MiniGameHost(
      onScore: (n) => score = n,
      onStat: (s) => stat = s,
      onOver: () => overs++,
    );
    await t.pumpWidget(
      MaterialApp(
        theme: AppLook.I.theme(Brightness.light),
        home: Scaffold(
          body: SizedBox(width: 300, height: 400, child: buildStackGame(host)),
        ),
      ),
    );
    await t.pump();
    expect(stat, '0 high');
    // At the start the slab is at the far left: a tap right away misses.
    await t.tapAt(const Offset(150, 200));
    for (var i = 0; i < 40; i++) {
      await t.pump(const Duration(milliseconds: 50));
    }
    expect(overs, 1);
    expect(score, 0);
  });

  testWidgets('paused, the slab stays put and a tap does nothing', (t) async {
    final paused = ValueNotifier<bool>(true);
    var overs = 0;
    final host = MiniGameHost(
      onScore: (_) {},
      onStat: (_) {},
      onOver: () => overs++,
      paused: paused,
    );
    await t.pumpWidget(
      MaterialApp(
        theme: AppLook.I.theme(Brightness.light),
        home: Scaffold(
          body: SizedBox(width: 300, height: 400, child: buildStackGame(host)),
        ),
      ),
    );
    await t.pump(const Duration(seconds: 1));
    await t.tapAt(const Offset(150, 200));
    await t.pump(const Duration(seconds: 3));
    expect(overs, 0);
    paused.value = false;
    await t.pump();
    await t.pump(const Duration(seconds: 1));
    await t.pumpWidget(const SizedBox());
  });
}
