// Explorer's shuttle credit (bug report 20261203-2UCT): with NUS's routes in view, "NUS shuttles:
// NUS University Campus Infrastructure" shows for a while, then fades away, rather than staying on
// the screen, as the website's compact credits fold away. Back for a while when it's out of view
// and in again.
import 'dart:convert';
import 'dart:io';

import 'package:material_ui/material_ui.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sgbus_timings/data/campus.dart';
import 'package:sgbus_timings/data/location.dart';
import 'package:sgbus_timings/features/map/live_map.dart';
import 'package:sgbus_timings/theme/theme.dart';

import 'shots/harness.dart';

Object _site(String name) => jsonDecode(File('../main-site/data/$name.json').readAsStringSync());
Map _files() => {for (final f in ['nus', 'ntu', 'config', 'shuttles']) f: _site('campus/$f')};

const _credit = 'NUS shuttles: NUS University Campus Infrastructure';

double _shown(WidgetTester t) => t.widget<AnimatedOpacity>(find.byKey(const ValueKey('map.credit'))).opacity;

void main() {
  testWidgets('NUS\'s credit shows for a while, then fades; back when it comes into view again', (t) async {
    await t.runAsync(() => stillData(state: {'sgbus_tour': 'done', 'sgbus_tours': '["explorer"]'}));
    // In the middle of NUS, by Kent Ridge.
    Locate.fake = const Fix(1.2966, 103.7764, accuracy: 8);
    await t.runAsync(() async => Campus.use(_files()));
    await t.pumpWidget(MaterialApp(theme: AppLook.I.theme(Brightness.light), home: const LiveMap(MapMode.explore)));
    for (var i = 0; i < 6 || i < 60 && find.text(_credit).evaluate().isEmpty; i++) {
      await t.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 50)));
      await t.pump(const Duration(milliseconds: 100));
    }
    expect(find.text(_credit), findsOneWidget, reason: 'NUS\'s routes in view');
    await t.pump(const Duration(milliseconds: 500));
    expect(_shown(t), 1, reason: 'shown at first');

    await t.pump(const Duration(milliseconds: 3000));
    expect(_shown(t), 1, reason: 'still shown after 3 seconds');
    await t.pump(const Duration(milliseconds: 3500));
    await t.pump(const Duration(milliseconds: 500));
    expect(_shown(t), 0, reason: 'faded after 6 seconds');
    expect(t.widget<IgnorePointer>(find.ancestor(of: find.byKey(const ValueKey('map.credit')), matching: find.byType(IgnorePointer)).first).ignoring, isTrue,
        reason: 'and no longer in the way of a tap');

    // Away from the campuses, then back: shown again for a while.
    final map = t.state(find.byType(LiveMap)) as dynamic;
    map.jumpForTest(1.3521, 103.9445, 16.0); // Tampines
    await t.pump(const Duration(milliseconds: 200));
    await t.pump(const Duration(milliseconds: 200));
    expect(find.text(_credit), findsNothing, reason: 'no NUS route in view');
    map.jumpForTest(1.2966, 103.7764, 16.0);
    await t.pump(const Duration(milliseconds: 200));
    await t.pump(const Duration(milliseconds: 500));
    expect(_shown(t), 1, reason: 'back in view: shown again');
    await t.pump(const Duration(milliseconds: 7000));
    expect(_shown(t), 0);
    Locate.fake = null;
  });
}
