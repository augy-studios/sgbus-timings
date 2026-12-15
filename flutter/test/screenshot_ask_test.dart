// A screenshot of the app (Android 14 and later): the window with Share the current page and
// Report a bug, what each does, the page's link, when it isn't asked, and its switch in Settings'
// Trips and alerts.
import 'dart:convert';
import 'dart:typed_data';

import 'package:flutter_test/flutter_test.dart';
import 'package:image/image.dart' as img;
import 'package:material_ui/material_ui.dart';
import 'package:sgbus_timings/app/nav.dart';
import 'package:sgbus_timings/data/store.dart';
import 'package:sgbus_timings/features/misc/misc.dart';
import 'package:sgbus_timings/features/misc/screenshot_ask.dart';
import 'package:sgbus_timings/features/settings/settings_screen.dart';
import 'package:sgbus_timings/native/native_bridge.dart';
import 'package:sgbus_timings/theme/theme.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  final calls = <(String, Map<String, dynamic>?)>[];
  final png = Uint8List.fromList(img.encodePng(img.Image(width: 40, height: 80)..clear(img.ColorRgb8(30, 120, 200))));

  void fake([List<String> features = const ['screenshot', 'shareimage']]) => Native.fake(features, (plugin, method, options) async {
        calls.add(('$plugin.$method', options));
        return <String, dynamic>{};
      });

  setUp(() {
    Store.memory({});
    calls.clear();
    AppNav.page.value = 'timings';
    BugReport.clearPictures();
    ScreenshotAsk.reset();
    fake();
  });
  tearDown(() => Native.fake(const [], null));

  Future<void> app(WidgetTester t) async {
    await t.pumpWidget(MaterialApp(navigatorKey: AppNav.navigatorKey, theme: AppLook.I.theme(Brightness.light), home: const Scaffold(body: Text('page'))));
    await t.pumpAndSettle();
  }

  group('the sheet', () {
    testWidgets('from the bottom: Took a screenshot?, then Share the current page and Report a bug', (t) async {
      await app(t);
      ScreenshotAsk.ask(png, 'timings', 'https://sgbus.uwuapps.org');
      await t.pumpAndSettle();
      expect(find.byType(BottomSheet), findsOneWidget);
      expect(find.text('Took a screenshot?'), findsOneWidget);
      expect(find.text('You might want to…'), findsOneWidget);
      expect(find.byKey(const ValueKey('shot.share')), findsOneWidget);
      expect(find.text('Share the current page'), findsOneWidget);
      expect(find.text('Send a picture of this page, with its link, to family and friends.'), findsOneWidget);
      expect(find.byKey(const ValueKey('shot.bug')), findsOneWidget);
      expect(find.text('Report a bug'), findsOneWidget);
      expect(find.text('Something wrong here? Tell Augy, with a picture of this page.'), findsOneWidget);
      final title = t.getTopLeft(find.text('Took a screenshot?')).dy;
      final share = t.getTopLeft(find.byKey(const ValueKey('shot.share'))).dy;
      expect(title, lessThan(share));
      expect(share, lessThan(t.getTopLeft(find.byKey(const ValueKey('shot.bug'))).dy));
      expect(t.getBottomLeft(find.byType(BottomSheet)).dy, t.view.physicalSize.height / t.view.devicePixelRatio, reason: 'along the bottom');
    });

    testWidgets('Share the current page: the picture and the link through the share sheet', (t) async {
      await app(t);
      ScreenshotAsk.ask(png, 'glance, stop 84009', 'https://sgbus.uwuapps.org/#84009');
      await t.pumpAndSettle();
      await t.tap(find.byKey(const ValueKey('shot.share')));
      await t.pumpAndSettle();
      expect(find.text('Took a screenshot?'), findsNothing);
      final shared = calls.where((c) => c.$1 == 'SgBus.shareImage').toList();
      expect(shared, hasLength(1));
      expect(shared.single.$2?['text'], 'https://sgbus.uwuapps.org/#84009');
      expect(base64Decode(shared.single.$2?['data'] as String), png);
    });

    testWidgets('Share the current page with no picture: the link alone', (t) async {
      await app(t);
      ScreenshotAsk.ask(null, 'timings', 'https://sgbus.uwuapps.org/#nav');
      await t.pumpAndSettle();
      await t.tap(find.byKey(const ValueKey('shot.share')));
      await t.pumpAndSettle();
      expect(calls.map((c) => c.$1), isNot(contains('SgBus.shareImage')));
      final shared = calls.where((c) => c.$1 == 'SgBus.share').single;
      expect(shared.$2?['url'], 'https://sgbus.uwuapps.org/#nav');
    });

    testWidgets('Report a bug: the form, with the picture among its pictures', (t) async {
      await app(t);
      ScreenshotAsk.ask(png, 'glance, bus 22', 'https://sgbus.uwuapps.org/#bus/22');
      await t.pumpAndSettle();
      await t.tap(find.byKey(const ValueKey('shot.bug')));
      // The picture's made a JPEG in another isolate: real time for it.
      for (var i = 0; i < 40 && find.byType(BugReport).evaluate().isEmpty; i++) {
        await t.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 100)));
        await t.pump();
      }
      await t.pumpAndSettle();
      expect(find.byType(BugReport), findsOneWidget);
      expect(BugReport.picturePages, ['glance, bus 22']);
      expect(calls.map((c) => c.$1), isNot(contains('SgBus.shareImage')));
    });

    testWidgets('tapped outside: nothing', (t) async {
      await app(t);
      ScreenshotAsk.ask(png, 'timings', 'https://sgbus.uwuapps.org');
      await t.pumpAndSettle();
      await t.tapAt(const Offset(4, 4));
      await t.pumpAndSettle();
      expect(find.text('Took a screenshot?'), findsNothing);
      expect(find.byType(BugReport), findsNothing);
      expect(calls.where((c) => c.$1.startsWith('SgBus.share')), isEmpty);
    });
  });

  testWidgets('the picture: the screen as it is, drawn by the app', (t) async {
    t.view.physicalSize = const Size(400, 800);
    t.view.devicePixelRatio = 1;
    addTearDown(t.view.reset);
    await t.pumpWidget(MaterialApp(home: RepaintBoundary(key: AppNav.shotKey, child: const Scaffold(body: Text('page')))));
    await t.pumpAndSettle();
    final drawn = await t.runAsync(ScreenshotAsk.picture);
    expect(drawn, isNotNull);
    final read = img.decodePng(drawn!)!;
    expect((read.width, read.height), (800, 1600), reason: 'at twice the size');
  });

  group('when it asks', () {
    testWidgets('a screenshot asks', (t) async {
      await app(t);
      ScreenshotAsk.taken();
      await t.pumpAndSettle();
      expect(find.text('Took a screenshot?'), findsOneWidget);
    });

    testWidgets('not with it turned off', (t) async {
      Store.I.put(ScreenshotAsk.key, 'off');
      await app(t);
      ScreenshotAsk.taken();
      await t.pumpAndSettle();
      expect(find.text('Took a screenshot?'), findsNothing);
    });

    testWidgets('not over a window already open, nor twice at once', (t) async {
      await app(t);
      ScreenshotAsk.taken();
      await t.pumpAndSettle();
      ScreenshotAsk.taken();
      await t.pumpAndSettle();
      expect(find.text('Took a screenshot?'), findsOneWidget);
    });

    testWidgets('not over Report a bug', (t) async {
      await app(t);
      AppNav.push(const BugReport(), name: 'bug');
      await t.pumpAndSettle();
      ScreenshotAsk.taken();
      await t.pumpAndSettle();
      expect(find.text('Took a screenshot?'), findsNothing);
    });
  });

  group("the page's link", () {
    testWidgets("a page: the site's, with the page's address where it has one", (t) async {
      await app(t);
      expect(ScreenshotAsk.pageLink(), 'https://sgbus.uwuapps.org');
      AppNav.page.value = 'nav';
      expect(ScreenshotAsk.pageLink(), 'https://sgbus.uwuapps.org/#nav');
      AppNav.page.value = 'alerts';
      expect(ScreenshotAsk.pageLink(), 'https://sgbus.uwuapps.org/#alerts');
    });

    testWidgets("a screen over it: the screen's address", (t) async {
      await app(t);
      AppNav.push(const Scaffold(body: Text('stop')), name: 'stop', address: '#84009');
      await t.pumpAndSettle();
      expect(ScreenshotAsk.pageLink(), 'https://sgbus.uwuapps.org/#84009');
      AppNav.push(const Scaffold(body: Text('privacy')), name: 'privacy', address: '/privacy');
      await t.pumpAndSettle();
      expect(ScreenshotAsk.pageLink(), 'https://sgbus.uwuapps.org/privacy');
    });

    testWidgets("never Sync's, which holds its pairing code; a screen with none: the site's", (t) async {
      await app(t);
      AppNav.push(const Scaffold(body: Text('sync')), name: 'sync', address: '#sync/ABC123');
      await t.pumpAndSettle();
      expect(ScreenshotAsk.pageLink(), 'https://sgbus.uwuapps.org');
      AppNav.push(const Scaffold(body: Text('settings')), name: 'settings');
      await t.pumpAndSettle();
      expect(ScreenshotAsk.pageLink(), 'https://sgbus.uwuapps.org');
    });
  });

  group('the setting', () {
    Future<void> open(WidgetTester t) async {
      t.view.physicalSize = const Size(800, 6000);
      t.view.devicePixelRatio = 1;
      addTearDown(t.view.reset);
      await t.pumpWidget(MaterialApp(theme: AppLook.I.theme(Brightness.light), home: const Scaffold(body: SettingsGroup(group: 'trips'))));
      await t.pumpAndSettle();
    }

    Finder row(String label) => find.descendant(of: find.ancestor(of: find.text('When you take a screenshot'), matching: find.byType(Column)).first, matching: find.text(label));

    testWidgets('in Trips and alerts, on to start with, and turned off and on', (t) async {
      await open(t);
      expect(find.text('When you take a screenshot'), findsOneWidget);
      expect(ScreenshotAsk.enabled, isTrue);
      await t.tap(row('Off').first);
      await t.pumpAndSettle();
      expect(Store.I.get(ScreenshotAsk.key), 'off');
      expect(ScreenshotAsk.enabled, isFalse);
      await t.tap(row('On').first);
      await t.pumpAndSettle();
      expect(Store.I.get(ScreenshotAsk.key), isNull);
      expect(ScreenshotAsk.enabled, isTrue);
    });

    testWidgets('not before Android 14, which never says', (t) async {
      fake(const ['shareimage']);
      await open(t);
      expect(find.text('When you take a screenshot'), findsNothing);
      expect(find.text('Shake to report a bug'), findsOneWidget);
    });
  });
}
