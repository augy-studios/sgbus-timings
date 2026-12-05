// Your places' and lists' icons and order (data/places.dart, data/favs.dart, widgets/place_icon.dart,
// widgets/icon_pick.dart), synced as the site does (features/sync/sync.dart, kind "arrange"); Bus
// timings' search staying open while it's scrolled (timings_page.dart); Service alerts' tabs
// (alerts.dart); and the stats as a picture (trips/stats_card.dart).
import 'dart:convert';
import 'dart:ui' as ui;

import 'package:material_ui/material_ui.dart';
import 'package:flutter/rendering.dart' show RenderRepaintBoundary;
import 'package:flutter_test/flutter_test.dart';
import 'package:sgbus_timings/app/nav.dart';
import 'package:sgbus_timings/data/favs.dart';
import 'package:sgbus_timings/data/place_icons_data.dart';
import 'package:sgbus_timings/data/places.dart';
import 'package:sgbus_timings/data/store.dart';
import 'package:sgbus_timings/features/alerts/alerts.dart';
import 'package:sgbus_timings/features/sync/sync.dart';
import 'package:sgbus_timings/features/timings/timings_page.dart';
import 'package:sgbus_timings/features/trips/stats_card.dart';
import 'package:sgbus_timings/native/native_bridge.dart';
import 'package:sgbus_timings/theme/theme.dart';
import 'package:sgbus_timings/widgets/icon_pick.dart';
import 'package:sgbus_timings/widgets/place_icon.dart';

import 'shots/harness.dart';

const _places = '[{"id":"gym","name":"Gym","label":"Gym Road","lat":1.2995,"lng":103.7712},'
    '{"id":"mum","name":"Mum","label":"Blk 2","lat":1.3101,"lng":103.8101,"icon":"heart"},'
    '{"id":"cafe","name":"Cafe","label":"Cafe Lane","lat":1.3202,"lng":103.8202,"stop":"84009"}]';

void main() {
  setUp(() => Native.available = false);

  test('every icon reads into a drawing inside the 24 grid, in the site\'s categories', () {
    expect(placeIconPaths.length, greaterThan(100));
    expect(SvgPath.allInGrid(), isTrue);
    expect(placeIconCategories.map((c) => c.$1), containsAll(['food', 'shopping', 'health', 'travel', 'pets', 'wild', 'birds', 'sea', 'bugs']));
    // Animals, in five tabs, each animal in one of them: the pets stay in Outdoors too.
    List<String> cat(String id) => placeIconCategories.firstWhere((c) => c.$1 == id).$2;
    expect(cat('pets'), containsAll(['dog', 'cat', 'rabbit', 'tb-dog-bowl', 'ov-hamster', 'tb-horse', 'ov-cow', 'ov-chicken']));
    expect(cat('wild'), containsAll(['ov-lion', 'ov-elephant', 'panda', 'ov-monkey', 'tb-deer']));
    expect(cat('birds'), containsAll(['bird', 'ov-owl', 'ov-penguin', 'ov-flamingo']));
    expect(cat('sea'), containsAll(['fish', 'ov-octopus', 'ov-whale', 'ov-crab']));
    expect(cat('bugs'), containsAll(['bug', 'ov-bee', 'turtle', 'ov-frog', 'ux-t-rex']));
    final animals = [for (final id in ['pets', 'wild', 'birds', 'sea', 'bugs']) ...cat(id)];
    expect(animals.length, greaterThan(150));
    expect(animals.toSet().length, animals.length);
    // The Pixel animals: Wildicons', filled, in a tab of their own.
    expect(cat('pixel').length, greaterThan(200));
    expect(cat('pixel'), containsAll(['wi-rooster', 'wi-scorpion', 'wi-puffer-fish', 'wi-orca', 'wi-phoenix']));
    expect(cat('pixel'), containsAll(['wi-coral', 'wi-sponge']), reason: 'run off the grid, drawn clipped');
    // And their plants, in the next tab.
    expect(cat('pixplants'), containsAll(['wi-big-tree', 'wi-cactus', 'wi-venus-flytrap', 'wi-mushroom', 'wi-rocks']));
    expect(placeIconFilled, {...cat('pixel'), ...cat('pixplants')});
    expect(placeIconCategories.firstWhere((c) => c.$1 == 'outdoors').$2, containsAll(['dog', 'cat', 'paw-print']));
    for (final (_, names) in placeIconCategories) {
      for (final n in names) {
        expect(placeIconPaths.containsKey(n), isTrue, reason: n);
      }
    }
  });

  test('arcs with their flags run together read as two flags', () {
    final b = SvgPath.parse('M2 12a10 10 0 1020 0').getBounds();
    expect(b.width, closeTo(20, 0.01));
    expect(b.height, closeTo(10, 0.01));
    // With the number after them too, as Lucide's soup has it.
    final c = SvgPath.parse('M4 12a1 1 0 00-.99 1.133A9 9 0 0012 21').getBounds();
    expect(c.right, closeTo(12, 0.2));
    expect(c.bottom, closeTo(21, 0.2));
  });

  test('places: Home first, your own in their order, each with its icon', () {
    Store.memory({'sgbus_home': '{"label":"Home St","lat":1.3,"lng":103.77}', Places.key: _places});
    expect(Places.all().first.key, 'home');
    expect(Places.all().map((p) => p.picked).toList(), [null, null, 'heart', null]);
    Places.move(2, 0);
    expect([for (final p in Places.custom()) p['name']], ['Cafe', 'Gym', 'Mum']);
    Places.setIcon('p:gym', 'dumbbell');
    Places.setIcon('p:mum', '');
    Places.setIcon('p:cafe', '<b>');
    expect([for (final p in Places.custom()) p['icon']], [null, 'dumbbell', null]);
    expect(Places.at(stop: '84009')?.name, 'Cafe');
    expect(Places.at(lat: 1.29951, lng: 103.77121)?.name, 'Gym');
    expect(Places.at(lat: 1.35, lng: 103.9), isNull);
  });

  test('a list\'s icon is worn by what\'s in it, and kept when it changes', () {
    Store.memory({
      Favs.listsKey: '[{"id":"u","name":"Uni","items":["stop:16009"],"icon":"graduation-cap"},{"id":"w","name":"Weekends","items":["stop:16189"]}]',
      Places.key: _places,
    });
    expect(Favs.I.iconFor('stop:16009'), 'graduation-cap');
    expect(Favs.I.iconFor('stop:16189'), isNull);
    expect(Favs.I.customIconAt('16009'), 'graduation-cap');
    Places.setIcon('p:cafe', 'coffee');
    expect(Favs.I.customIconAt('84009'), 'coffee', reason: 'the place saved as the stop');
    Favs.I.setLists([for (final l in Favs.I.lists()) l.copyWith(name: '${l.name}!')]);
    expect(Favs.I.lists().first.icon, 'graduation-cap', reason: 'renaming keeps the icon');
    Favs.I.moveList(1, 0);
    expect(Favs.I.lists().map((l) => l.id), ['w', 'u']);
    Favs.I.setListIcon('w', 'tent');
    Favs.I.setListIcon('u', null);
    expect(Favs.I.lists().map((l) => l.icon), ['tent', null]);
  });

  test('sync: icons come with places and lists, and the order and icons replace this phone\'s', () {
    Store.memory({
      Places.key: _places,
      Favs.listsKey: '[{"id":"u","name":"Uni","items":[],"icon":"graduation-cap"}]',
    });
    final sent = jsonDecode(jsonEncode(ownFavs())) as Map;
    expect((sent['places'] as List).firstWhere((p) => p['name'] == 'Mum')['icon'], 'heart');
    expect((sent['favLists'] as List).first['icon'], 'graduation-cap');
    final arrange = {for (final a in sent['arrange'] as List) a['field']: a['value']};
    expect(jsonDecode(arrange['places']), [['1.29950,103.77120', ''], ['1.31010,103.81010', 'heart'], ['1.32020,103.82020', '']],
        reason: 'as the site makes it (js/places.js arrangeValue)');

    // A phone with none: the places and the list arrive with their icons.
    Store.memory({});
    expect(mergeFavs(cleanFavs(sent)!), greaterThan(3));
    expect(Places.all().map((p) => p.picked), [null, 'heart', null]);
    expect(Favs.I.lists().single.icon, 'graduation-cap');

    // The other way round, Gym with a cup: taken, it replaces the order and every icon.
    final other = cleanFavs({
      'arrange': [
        {'field': 'places', 'value': jsonEncode([['1.32020,103.82020', 'coffee'], ['1.29950,103.77120', ''], ['1.31010,103.81010', '']])},
        {'field': 'lists', 'value': jsonEncode([['Uni', '']])},
        {'field': 'places', 'value': 'not json'},
        {'field': 'nope', 'value': '[]'},
      ],
    })!;
    expect(other['arrange']!.length, 2, reason: 'junk left out');
    expect(mergeFavs(other), 2);
    expect(Places.all().map((p) => '${p.name}:${p.picked ?? ''}'), ['Cafe:coffee', 'Gym:', 'Mum:']);
    expect(Favs.I.lists().single.icon, isNull);
    expect(mergeFavs(other), 0, reason: 'nothing twice');
  });

  test('search: by name, by tag and by tab, the best matches first', () {
    expect(iconSearch(''), isEmpty);
    expect(iconSearch('rooster'), ['wi-rooster']);
    final fish = iconSearch('fish');
    expect(fish.first, 'fish');
    expect(fish.indexOf('ux-goldfish'), greaterThan(fish.indexOf('ov-fish-school')), reason: 'inside a name after a word of it');
    expect(iconSearch('pet').take(3), containsAll(['paw-print', 'dog']), reason: 'Lucide tags them pet');
    expect(iconSearch('dino'), containsAll(['ux-t-rex', 'wi-velociraptor']));
    expect(iconSearch('hawker'), containsAll(['rice', 'noodles', 'satay']));
    expect(iconSearch('pixel owl'), ['wi-owl'], reason: 'every word, one of them by its tab');
    expect(iconSearch('flytrap'), ['wi-venus-flytrap']);
    expect(iconSearch('pixel plants'), containsAll(['wi-palm', 'wi-rocks']), reason: 'by its tab');
    expect(iconSearch('zzzz'), isEmpty);
  });

  testWidgets('a pixel animal is filled, an outline icon stroked', (t) async {
    Future<int> inked(String name) async {
      final key = GlobalKey();
      await t.pumpWidget(Center(child: RepaintBoundary(key: key, child: LucideIcon(name, size: 32, color: const Color(0xFF000000)))));
      final boundary = key.currentContext!.findRenderObject() as RenderRepaintBoundary;
      final bytes = await t.runAsync(() async {
        final image = await boundary.toImage();
        return (await image.toByteData(format: ui.ImageByteFormat.rawRgba))!;
      });
      var n = 0;
      for (var i = 3; i < bytes!.lengthInBytes; i += 4) {
        if (bytes.getUint8(i) > 128) n++;
      }
      return n;
    }

    final rooster = await inked('wi-rooster');
    final dog = await inked('dog');
    expect(rooster, greaterThan(250), reason: 'a solid body');
    expect(rooster, greaterThan(dog), reason: 'outlines ink less');
  });

  testWidgets('the icon picker: a category, an icon picked, and Default', (t) async {
    Store.memory({});
    late BuildContext ctx;
    await t.pumpWidget(MaterialApp(theme: AppLook.I.theme(Brightness.light), home: Builder(builder: (c) {
      ctx = c;
      return const Scaffold();
    })));
    String? got = 'unset';
    pickIcon(ctx, current: 'heart').then((v) => got = v);
    await t.pumpAndSettle();
    expect(find.byKey(const ValueKey('cat:food')), findsOneWidget);
    await t.tap(find.byKey(const ValueKey('cat:food')));
    await t.pumpAndSettle();
    expect(find.byKey(const ValueKey('icon:heart')), findsNothing, reason: 'only food now');
    await t.tap(find.byKey(const ValueKey('icon:utensils')));
    await t.pumpAndSettle();
    expect(got, 'utensils');
    // Searching hides the tabs and shows what it finds; nothing found says so.
    pickIcon(ctx).then((v) => got = v);
    await t.pumpAndSettle();
    await t.enterText(find.byKey(const ValueKey('icon:search')), 'rooster');
    await t.pumpAndSettle();
    expect(find.byKey(const ValueKey('cat:food')), findsNothing);
    expect(find.text('Results'), findsOneWidget);
    await t.tap(find.byKey(const ValueKey('icon:wi-rooster')));
    await t.pumpAndSettle();
    expect(got, 'wi-rooster');
    pickIcon(ctx).then((v) => got = v);
    await t.pumpAndSettle();
    await t.enterText(find.byKey(const ValueKey('icon:search')), 'zzzz');
    await t.pumpAndSettle();
    expect(find.textContaining('No icon matches'), findsOneWidget);
    await t.enterText(find.byKey(const ValueKey('icon:search')), '');
    await t.pumpAndSettle();
    expect(find.byKey(const ValueKey('cat:food')), findsOneWidget, reason: 'cleared, the tabs are back');
    await t.tapAt(const Offset(5, 5));
    await t.pumpAndSettle();
    pickIcon(ctx).then((v) => got = v);
    await t.pumpAndSettle();
    await t.tap(find.byKey(const ValueKey('icon:default')));
    await t.pumpAndSettle();
    expect(got, '');
  });

  testWidgets('Bus timings: the dropdown stays open while it\'s scrolled, and has your places', (t) async {
    await t.runAsync(() => stillData(state: {
          'sgbus_tour': 'done',
          'sgbus_first_run': 'done', 'sgbus_first_run_again': '1',
          'sgbus_start': 'timings',
          Places.key: _places,
          'sgbus_favs_v2': '[{"code":"84009","name":"Bedok Int"},{"code":"84031","name":""},{"code":"84039","name":""},{"code":"84011","name":""},{"code":"84019","name":""}]',
          Favs.listsKey: '[{"id":"u","name":"Home","items":["stop:84009"],"icon":"house-heart"}]',
        }));
    t.view.physicalSize = const Size(412, 560);
    t.view.devicePixelRatio = 1;
    addTearDown(t.view.reset);
    await t.pumpWidget(MaterialApp(navigatorKey: AppNav.navigatorKey, theme: AppLook.I.theme(Brightness.light), home: onPage('timings', const TimingsPage())));
    await settle(t);
    await t.tap(find.byType(TextField).first);
    await settle(t);
    expect(find.byKey(const ValueKey('tab:favs')), findsOneWidget);
    expect(find.byKey(const ValueKey('tab:places')), findsOneWidget);
    await t.tap(find.byKey(const ValueKey('tab:favs')));
    await settle(t);
    expect(find.descendant(of: find.byKey(const ValueKey('fav:84009')), matching: find.byType(LucideIcon)), findsOneWidget,
        reason: 'a stop in a list with an icon wears it');

    // Dragging the list puts the keyboard away (the box loses its focus): the dropdown stays.
    await t.drag(find.byKey(const ValueKey('fav:84031')), const Offset(0, -200));
    await settle(t);
    expect(t.widget<EditableText>(find.byType(EditableText).first).focusNode.hasFocus, isFalse, reason: 'the keyboard went');
    expect(find.byKey(const ValueKey('tab:favs')), findsOneWidget, reason: 'still open after scrolling');

    // Your places, with their icons; a place picked shows the stops near it.
    await t.tap(find.byKey(const ValueKey('tab:places')));
    await settle(t);
    expect(find.descendant(of: find.byKey(const ValueKey('saved:p:mum')), matching: find.byType(LucideIcon)), findsOneWidget);
    await t.tap(find.byKey(const ValueKey('saved:p:gym')));
    await settle(t);
    expect(find.text('Stops near Gym'), findsOneWidget);
  });

  testWidgets('Bus timings: a tap outside, once the keyboard\'s away, closes the dropdown', (t) async {
    await t.runAsync(() => stillData(state: {'sgbus_tour': 'done', 'sgbus_first_run': 'done', 'sgbus_first_run_again': '1', 'sgbus_start': 'timings', Places.key: _places}));
    t.view.physicalSize = const Size(412, 892);
    t.view.devicePixelRatio = 1;
    addTearDown(t.view.reset);
    await t.pumpWidget(MaterialApp(navigatorKey: AppNav.navigatorKey, theme: AppLook.I.theme(Brightness.light), home: onPage('timings', const TimingsPage())));
    await settle(t);
    await t.tap(find.byType(TextField).first);
    await settle(t);
    FocusManager.instance.primaryFocus?.unfocus();
    await settle(t);
    expect(find.byKey(const ValueKey('tab:places')), findsOneWidget, reason: 'the keyboard going leaves it');
    await t.tapAt(const Offset(200, 860));
    await settle(t);
    expect(find.byKey(const ValueKey('tab:places')), findsNothing);
  });

  testWidgets('Service alerts: each tab shows only its part', (t) async {
    await t.runAsync(() => stillData(state: {'sgbus_tour': 'done', 'sgbus_first_run': 'done', 'sgbus_first_run_again': '1'}));
    t.view.physicalSize = const Size(412, 1600);
    t.view.devicePixelRatio = 1;
    addTearDown(t.view.reset);
    await t.pumpWidget(MaterialApp(navigatorKey: AppNav.navigatorKey, theme: AppLook.I.theme(Brightness.light), home: onPage('alerts', const AlertsPage())));
    await t.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 200)));
    await settle(t);
    final notify = find.text('Notify me, even with the app closed:');
    expect(notify, findsNothing, reason: 'All: the alerts, not the choices');
    expect(find.text('Trains'), findsWidgets);
    await t.ensureVisible(find.byKey(const ValueKey('alertsTab:notifications')));
    await settle(t);
    await t.tap(find.byKey(const ValueKey('alertsTab:notifications')));
    await settle(t);
    expect(notify, findsOneWidget);
    expect(Store.I.get('sgbus.alertsTab'), 'notifications');
    await t.ensureVisible(find.byKey(const ValueKey('alertsTab:roads')));
    await settle(t);
    await t.tap(find.byKey(const ValueKey('alertsTab:roads')));
    await settle(t);
    expect(notify, findsNothing);
  });

  testWidgets('the stats picture is 1080 by 1350', (t) async {
    final sg = AppLook.I.theme(Brightness.light).extension<SgColors>()!;
    final png = (await t.runAsync(() => StatsCard.png(
          const StatsNumbers(trips: 2, rides: 3, walk: 16, wait: 15, ride: 36, since: 'Sat 29 Nov', modes: [MapEntry('SBS Transit', 2), MapEntry('MRT', 1)]),
          sg,
          (m) => '${m.round()} min',
          (n) => '$n rides',
          font: 'Jua',
        )))!;
    final codec = (await t.runAsync(() => ui.instantiateImageCodec(png)))!;
    final frame = (await t.runAsync(codec.getNextFrame))!;
    expect([frame.image.width, frame.image.height], [1080, 1350]);
  });
}
