// Bus timings' search dropdown (timings_page.dart): its past searches and its suggestions each
// have an X at the top right that closes them, and a tap outside still does, but a touch that
// only stops the page scrolling, or a drag of the page, doesn't. A fling ignores touches, so a
// tap on the list to stop it used to read as a tap outside, and close the list. As the site's
// (scripts/search-close-test.cjs).
import 'package:flutter/foundation.dart';
import 'package:flutter/gestures.dart';
import 'package:material_ui/material_ui.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sgbus_timings/app/nav.dart';
import 'package:sgbus_timings/app/shell.dart';
import 'package:sgbus_timings/features/timings/stop_screen.dart';
import 'package:sgbus_timings/features/timings/timings_page.dart';
import 'package:sgbus_timings/theme/theme.dart';
import 'package:sgbus_timings/widgets/recents_panel.dart';

import 'shots/harness.dart';

// Enough past searches for the page to scroll.
final _recents = '[${[
  for (var i = 0; i < 14; i++) '{"kind":"stop","label":"Stop $i","sub":"8400$i","code":"8400${i % 10}","at":${1793320000000 - i * 3600000}}',
].join(',')}]';

final _state = {'sgbus_tour': 'done', 'sgbus_first_run': 'done', 'sgbus_first_run_again': '1', 'sgbus_setup': 'done', 'sgbus_start': 'timings', 'sgbus_recents': _recents};

Future<void> _phone(WidgetTester t) async {
  await t.runAsync(() => stillData(state: _state));
  t.view.physicalSize = const Size(412, 892);
  t.view.devicePixelRatio = 1;
  addTearDown(t.view.reset);
  await t.pumpWidget(MaterialApp(
    navigatorKey: AppNav.navigatorKey,
    theme: AppLook.I.theme(Brightness.light),
    home: onPage('timings', const TimingsPage()),
  ));
  await settle(t);
}

// Tapped into, then the keyboard put away, as scrolling the list does.
Future<void> _openPanel(WidgetTester t) async {
  await t.tap(find.byType(TextField).first);
  await settle(t);
  FocusManager.instance.primaryFocus?.unfocus();
  await settle(t);
  expect(find.byType(RecentsPanel), findsOneWidget);
}

final _page = find.byType(ListView).first;
ScrollPosition _position(WidgetTester t) => t.state<ScrollableState>(find.descendant(of: _page, matching: find.byType(Scrollable)).first).position;

void main() {
  testWidgets('past searches: the X closes them', (t) async {
    await _phone(t);
    await _openPanel(t);
    expect(find.byKey(const ValueKey('recents:close')), findsOneWidget);
    await t.tap(find.byKey(const ValueKey('recents:close')));
    await settle(t);
    expect(find.byType(RecentsPanel), findsNothing);
    // And the box opens them again.
    await _openPanel(t);
  });

  testWidgets('a tap that stops a fling leaves the list open', (t) async {
    await _phone(t);
    await _openPanel(t);
    await t.fling(_page, const Offset(0, -300), 2500);
    await t.pump(const Duration(milliseconds: 16));
    await t.pump(const Duration(milliseconds: 16));
    final position = _position(t);
    expect(position.isScrollingNotifier.value, isTrue, reason: 'still flinging');
    // On the list, and above it on the page: both stop the fling, and neither closes it.
    await t.tapAt(t.getCenter(find.byType(RecentsPanel)));
    await t.pump(const Duration(milliseconds: 16));
    expect(position.isScrollingNotifier.value, isFalse, reason: 'the tap stopped it');
    expect(find.byType(RecentsPanel), findsOneWidget);
    await t.drag(_page, const Offset(0, 600));
    await settle(t);
    await t.fling(_page, const Offset(0, -150), 2500);
    await t.pump(const Duration(milliseconds: 16));
    await t.tapAt(const Offset(60, 40));
    await settle(t);
    expect(find.byType(RecentsPanel), findsOneWidget);
  });

  testWidgets('a drag of the page leaves it open; a tap outside closes it', (t) async {
    await _phone(t);
    await _openPanel(t);
    // From above the list: the greeting.
    await t.dragFrom(const Offset(200, 40), const Offset(0, -120));
    await settle(t);
    expect(find.byType(RecentsPanel), findsOneWidget);
    await t.drag(_page, const Offset(0, 600));
    await settle(t);
    await t.tapAt(const Offset(200, 40));
    await settle(t);
    expect(find.byType(RecentsPanel), findsNothing);
  });

  testWidgets('suggestions: the X closes them, and opens nothing', (t) async {
    await _phone(t);
    await t.enterText(find.byType(TextField).first, 'bedok');
    await settle(t);
    expect(find.byKey(const ValueKey('search:close')), findsOneWidget);
    await t.tap(find.byKey(const ValueKey('search:close')));
    await settle(t);
    expect(find.byKey(const ValueKey('search:close')), findsNothing);
    expect(find.byType(StopScreen), findsNothing);
    expect(FocusManager.instance.primaryFocus is! EditableTextState, isTrue);
  });

  testWidgets('the desktop: a click on the X closes the list', (t) async {
    debugDefaultTargetPlatformOverride = TargetPlatform.windows;
    addTearDown(() => debugDefaultTargetPlatformOverride = null);
    await t.runAsync(() => stillData(state: _state));
    t.view.physicalSize = const Size(1200, 800);
    t.view.devicePixelRatio = 1;
    addTearDown(t.view.reset);
    await t.pumpWidget(MaterialApp(
      navigatorKey: AppNav.navigatorKey,
      theme: AppLook.I.theme(Brightness.light),
      home: DeskLayoutScope(layout: DeskLayout.split, child: Shell(pages: {'timings': () => const TimingsPage()})),
    ));
    await settle(t);
    await t.tap(find.byType(TextField).first, kind: PointerDeviceKind.mouse);
    await settle(t);
    expect(find.byType(RecentsPanel), findsOneWidget);
    await t.tap(find.byKey(const ValueKey('recents:close')), kind: PointerDeviceKind.mouse);
    await settle(t);
    expect(find.byType(RecentsPanel), findsNothing);
  });
}
