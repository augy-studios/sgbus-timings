// Shaking the phone (Shake, features/misc/extras.dart; the site's js/shake.js, checked by
// scripts/shake-bug-test.cjs): a firm shake refreshes, a violent one asks "Report a bug?" (when
// its switch is on), a bus's bumps do neither; and the question's Close does nothing, Continue
// opens Report a bug.
import 'package:material_ui/material_ui.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sgbus_timings/app/nav.dart';
import 'package:sgbus_timings/data/store.dart';
import 'package:sgbus_timings/features/misc/extras.dart';
import 'package:sgbus_timings/features/misc/misc.dart';
import 'package:sgbus_timings/theme/theme.dart';

/// Swings back and forth at [force] m/s², [count] of them, [gapMs] apart, from [from]; the last
/// one's time.
int _swing(double force, int count, {int gapMs = 120, int from = 1000000}) {
  var t = from;
  for (var i = 0; i < count; i++) {
    Shake.feed(0, i.isEven ? force : -force, 0, t);
    t += gapMs;
  }
  return t - gapMs;
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  setUp(() {
    Store.memory({});
    Shake.reset();
  });

  group('the shake', () {
    test('firm: refresh', () {
      final end = _swing(18, 5);
      expect(Shake.settle(end + Shake.settleMs), 'refresh');
    });

    test('violent: Report a bug?', () {
      final end = _swing(32, 8, gapMs: 150);
      expect(Shake.settle(end + Shake.settleMs), 'bug');
    });

    test('violent, with Shake to report a bug off: refresh, as a firm one', () {
      Store.I.put(Shake.bugKey, 'off');
      final end = _swing(32, 8, gapMs: 150);
      expect(Shake.settle(end + Shake.settleMs), 'refresh');
    });

    test('a firm shake that goes on, but never hard enough: refresh, not a bug report', () {
      final end = _swing(22, 14, gapMs: 100);
      expect(Shake.settle(end + Shake.settleMs), 'refresh');
    });

    test('hard swings too far apart: not violent', () {
      // Six hard ones, 400 ms apart: never six within a second and a half.
      final end = _swing(32, 6, gapMs: 400);
      expect(Shake.settle(end + Shake.settleMs), isNot('bug'));
    });

    test('a bus braking or a bump: nothing', () {
      Shake.feed(0, 9, 0, 1000);
      Shake.feed(0, -12, 0, 1300);
      Shake.feed(0, 30, 0, 1600); // one way, once: a jolt, not a shake
      expect(Shake.settle(2000), isNull);
    });

    test('just after one: left alone for a while', () {
      final end = _swing(32, 8, gapMs: 150);
      expect(Shake.settle(end + Shake.settleMs), 'bug');
      final again = _swing(32, 8, gapMs: 150, from: end + 1000);
      expect(Shake.settle(again + Shake.settleMs), isNull, reason: 'within the rest after the last');
      final later = _swing(32, 8, gapMs: 150, from: end + Shake.settleMs + Shake.restMs + 100);
      expect(Shake.settle(later + Shake.settleMs), 'bug');
    });
  });

  group('the question', () {
    Future<void> app(WidgetTester t) => t.pumpWidget(MaterialApp(navigatorKey: AppNav.navigatorKey, theme: AppLook.I.theme(Brightness.light), home: const Scaffold(body: Text('page'))));

    testWidgets('Close: nothing opens', (t) async {
      await app(t);
      Shake.askBug();
      await t.pumpAndSettle();
      expect(find.text('Report a bug?'), findsOneWidget);
      expect(find.text('Are you sure you want to report a bug?'), findsOneWidget);
      final close = t.getTopLeft(find.byKey(const ValueKey('shakeBug.close')));
      final go = t.getTopLeft(find.byKey(const ValueKey('shakeBug.go')));
      expect(close.dy < go.dy || (close.dy == go.dy && close.dx < go.dx), isTrue, reason: 'Close, then Continue');
      await t.tap(find.byKey(const ValueKey('shakeBug.close')));
      await t.pumpAndSettle();
      expect(find.text('Report a bug?'), findsNothing);
      expect(find.byType(BugReport), findsNothing);
    });

    testWidgets('Continue: Report a bug; not asked again over it', (t) async {
      await app(t);
      Shake.askBug();
      await t.pumpAndSettle();
      await t.tap(find.byKey(const ValueKey('shakeBug.go')));
      await t.pumpAndSettle();
      expect(find.byType(BugReport), findsOneWidget);
      Shake.askBug();
      await t.pumpAndSettle();
      expect(find.text('Report a bug?'), findsNothing, reason: 'Report a bug is open already');
    });

    testWidgets('not twice at once', (t) async {
      await app(t);
      Shake.askBug();
      await t.pumpAndSettle();
      Shake.askBug();
      await t.pumpAndSettle();
      expect(find.text('Report a bug?'), findsOneWidget);
    });
  });
}
