// The map's own compass (bug report 20261203-6BMN): under the side buttons, lined up with them,
// never behind one, whichever of them are showing and however tall the status bar is.
import 'dart:math' as math;

import 'package:material_ui/material_ui.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sgbus_timings/features/map/live_map.dart';
import 'package:sgbus_timings/theme/theme.dart';

import 'shots/harness.dart';

void main() {
  test('under the last of any number of side buttons, for any status bar', () {
    for (final inset in [0.0, 24.0, 48.0]) {
      for (var n = 0; n <= 5; n++) {
        final at = LiveMap.compassUnder(n, inset);
        // The last button's bottom: its top, plus the button itself (48), less nothing below it.
        final lastBottom = n == 0 ? inset + LiveMap.sideTop : inset + LiveMap.sideTop + (n - 1) * LiveMap.roundPitch + 48;
        expect(at.y, greaterThan(lastBottom), reason: '$n buttons, a $inset status bar');
        expect(at.x, 12, reason: 'lined up with the buttons, 12 in from the edge');
      }
    }
  });

  test('not where it was, behind the second button, as reported', () {
    // Explorer with four buttons and a 40-point status bar: the second ran from 194 to 242, and
    // the compass was at 200.
    const old = math.Point(16, 200);
    final now = LiveMap.compassUnder(4, 40);
    expect(now.y, greaterThan(40 + LiveMap.sideTop + 3 * LiveMap.roundPitch + 48));
    expect(now, isNot(old));
  });

  testWidgets('Explorer: the compass\'s spot is below the side buttons as drawn', (t) async {
    await t.runAsync(() => stillData(state: {'sgbus_tour': 'done', 'sgbus_tours': '["explorer"]'}));
    t.view.physicalSize = const Size(412, 892);
    t.view.devicePixelRatio = 1;
    t.view.padding = const FakeViewPadding(top: 40);
    addTearDown(t.view.reset);
    await t.pumpWidget(MaterialApp(theme: AppLook.I.theme(Brightness.light), home: const LiveMap(MapMode.explore)));
    for (var i = 0; i < 6; i++) {
      await t.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 50)));
      await t.pump(const Duration(milliseconds: 100));
    }
    final labels = ['Show the whole route', 'Back to street level, following', 'Turn the map with the way you face', 'Layers', 'Bus route: a bus’s road, its stops and where its buses are now', 'Save the map for offline'];
    final shown = [for (final l in labels) if (find.byTooltip(l).evaluate().isNotEmpty) l];
    expect(shown, contains('Save the map for offline'));
    final last = t.getRect(find.byTooltip(shown.last));
    final at = LiveMap.compassUnder(shown.length, 40);
    expect(at.y, greaterThan(last.bottom), reason: 'below ${shown.last}, the last of ${shown.join(', ')}');
    expect((412 - last.right).roundToDouble(), at.x, reason: 'the same distance in from the right as the buttons');
  });
}
