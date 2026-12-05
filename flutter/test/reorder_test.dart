// Moving your own places (features/places/places_page.dart) and Favourites' lists
// (widgets/reorder_handle.dart). On a phone: the handle held before it's dragged (the hold a
// tooltip used to take, so nothing moved), the row itself held and dragged, and Move up and Move
// down in the menu; no tooltip to promise arrow keys. On the desktop: the arrow keys on the handle.
import 'package:flutter/gestures.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:sgbus_timings/app/nav.dart';
import 'package:sgbus_timings/data/favs.dart';
import 'package:sgbus_timings/data/places.dart';
import 'package:sgbus_timings/features/favs/favs_page.dart';
import 'package:sgbus_timings/features/places/places_page.dart';
import 'package:sgbus_timings/native/native_bridge.dart';
import 'package:sgbus_timings/theme/theme.dart';

import 'shots/harness.dart';

const _places = '[{"id":"gym","name":"Gym","label":"Gym Road","lat":1.2995,"lng":103.7712},'
    '{"id":"mum","name":"Mum","label":"Blk 2","lat":1.3101,"lng":103.8101,"icon":"heart"},'
    '{"id":"cafe","name":"Cafe","label":"Cafe Lane","lat":1.3202,"lng":103.8202,"stop":"84009"}]';

List<Object?> names() => [for (final p in Places.custom()) p['name']];

void main() {
  tearDown(() => Native.fake(const [], null));

  Future<void> open(WidgetTester t, {required bool desktop}) async {
    await t.runAsync(() => stillData(state: {'sgbus_tour': 'done', 'sgbus_first_run': 'done', 'sgbus_first_run_again': '1', 'sgbus_home': '{"label":"Home St","lat":1.3,"lng":103.77}', Places.key: _places}));
    Native.fake(desktop ? const ['desktop'] : const ['nearstops'], (plugin, method, options) async => <String, dynamic>{});
    t.view.physicalSize = const Size(412, 1000);
    t.view.devicePixelRatio = 1;
    addTearDown(t.view.reset);
    await t.pumpWidget(MaterialApp(navigatorKey: AppNav.navigatorKey, theme: AppLook.I.theme(Brightness.light), home: const Scaffold(body: PlacesPage())));
    await settle(t);
  }

  // A finger down, held for [hold], then dragged down [by] in small steps, and lifted.
  Future<void> drag(WidgetTester t, Finder at, {Duration hold = Duration.zero, double by = 200}) async {
    final g = await t.startGesture(t.getCenter(at), kind: PointerDeviceKind.touch);
    if (hold > Duration.zero) await t.pump(hold);
    for (var i = 0; i < by ~/ 10; i++) {
      await g.moveBy(const Offset(0, 10));
      await t.pump(const Duration(milliseconds: 16));
    }
    await g.up();
    await settle(t);
  }

  testWidgets('phone: the handle dragged at once, or held first', (t) async {
    await open(t, desktop: false);
    expect(find.byType(Tooltip).evaluate().where((e) => (e.widget as Tooltip).message?.contains('arrow keys') ?? false), isEmpty, reason: 'no keys on a phone');
    await drag(t, find.byKey(const ValueKey('handle:p:gym')));
    expect(names(), ['Mum', 'Cafe', 'Gym']);
    await drag(t, find.byKey(const ValueKey('handle:p:mum')), hold: const Duration(milliseconds: 800));
    expect(names(), ['Cafe', 'Gym', 'Mum'], reason: 'held, then dragged');
  });

  testWidgets('phone: the place held anywhere and dragged; dragged without the hold, it scrolls', (t) async {
    await open(t, desktop: false);
    await drag(t, find.text('Gym Road'), hold: const Duration(milliseconds: 800));
    expect(names(), ['Mum', 'Cafe', 'Gym']);
    // Dragged without the hold: the page scrolls, nothing moves.
    await drag(t, find.text('Blk 2'), by: 150);
    expect(names(), ['Mum', 'Cafe', 'Gym']);
  });

  testWidgets('Move up and Move down in a place\'s menu, only where it can go', (t) async {
    await open(t, desktop: false);
    Future<List<String>> menu(String name) async {
      await t.tap(find.byTooltip('More for $name'));
      await settle(t);
      final items = [for (final e in find.byType(PopupMenuItem<String>).evaluate()) (e.widget as PopupMenuItem<String>).value!];
      return items;
    }

    expect(await menu('Gym'), isNot(contains('up')));
    await t.tap(find.text('Move down'));
    await settle(t);
    expect(names(), ['Mum', 'Gym', 'Cafe']);
    expect(await menu('Cafe'), allOf(contains('up'), isNot(contains('down'))));
    await t.tap(find.text('Move up'));
    await settle(t);
    expect(names(), ['Mum', 'Cafe', 'Gym']);
    // Home isn't one of yours to move.
    expect(await menu('Home'), isNot(anyOf(contains('up'), contains('down'))));
  });

  testWidgets('desktop: the arrow keys move the place whose handle has the focus', (t) async {
    await open(t, desktop: true);
    expect(find.byTooltip('Move Gym. Drag, or use the up and down arrow keys.'), findsOneWidget);
    final focus = Focus.of(t.element(find.byKey(const ValueKey('handle:p:gym'))));
    focus.requestFocus();
    await t.pump();
    await t.sendKeyEvent(LogicalKeyboardKey.arrowDown);
    await settle(t);
    expect(names(), ['Mum', 'Gym', 'Cafe']);
    // It keeps the focus where it went: down again, then up.
    Focus.of(t.element(find.byKey(const ValueKey('handle:p:gym')))).requestFocus();
    await t.pump();
    await t.sendKeyEvent(LogicalKeyboardKey.arrowDown);
    await settle(t);
    expect(names(), ['Mum', 'Cafe', 'Gym']);
    await t.sendKeyEvent(LogicalKeyboardKey.arrowUp);
    await settle(t);
    expect(names(), ['Mum', 'Gym', 'Cafe']);
  });

  testWidgets('Favourites\' Reorder lists: its arrows, and a held row dragged', (t) async {
    await t.runAsync(() => stillData(state: {
          'sgbus_tour': 'done',
          'sgbus_first_run': 'done', 'sgbus_first_run_again': '1',
          'sgbus_favs_v2': '[{"code":"84009","name":"Bedok Int"}]',
          Favs.listsKey: '[{"id":"a","name":"A","items":[]},{"id":"b","name":"B","items":[]},{"id":"c","name":"C","items":[]}]',
        }));
    Native.fake(const ['nearstops'], (plugin, method, options) async => <String, dynamic>{});
    Favs.I.setListOn('b');
    t.view.physicalSize = const Size(412, 1000);
    t.view.devicePixelRatio = 1;
    addTearDown(t.view.reset);
    await t.pumpWidget(MaterialApp(navigatorKey: AppNav.navigatorKey, theme: AppLook.I.theme(Brightness.light), home: const Scaffold(body: FavsPage())));
    await settle(t);
    await t.tap(find.byKey(const ValueKey('favs.reorder')));
    await settle(t);
    List<String> ids() => [for (final l in Favs.I.lists()) l.id];
    expect(t.widget<IconButton>(find.byKey(const ValueKey('up:a'))).onPressed, isNull, reason: 'the first can\'t go up');
    await t.tap(find.byKey(const ValueKey('down:a')));
    await settle(t);
    expect(ids(), ['b', 'a', 'c']);
    await t.tap(find.byKey(const ValueKey('up:c')));
    await settle(t);
    expect(ids(), ['b', 'c', 'a']);
    // Held by its name, then dragged up to the top.
    final g = await t.startGesture(t.getCenter(find.descendant(of: find.byKey(const ValueKey('order:a')), matching: find.text('A'))), kind: PointerDeviceKind.touch);
    await t.pump(const Duration(milliseconds: 800));
    for (var i = 0; i < 20; i++) {
      await g.moveBy(const Offset(0, -10));
      await t.pump(const Duration(milliseconds: 16));
    }
    await g.up();
    await settle(t);
    expect(ids(), ['a', 'b', 'c']);
  });
}
