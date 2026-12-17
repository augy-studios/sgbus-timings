// The guide's screenshots of the Android app on a tablet, a foldable opened out and a Chromebook
// window (docs-site/public/screenshots/android/tablet*.png, foldable.png), drawn as the app draws
// them: the shell in app/adaptive_frame.dart's frame, with the rail and, above 840 dp, the list and
// the detail pane side by side. Same still data, look and 3x as shots_test.dart.
//
//   flutter test test/shots/tablet_shots_test.dart
//   SHOTS=tablet flutter test test/shots/tablet_shots_test.dart
import 'dart:async';
import 'dart:io';
import 'dart:ui' as ui;

import 'package:material_ui/material_ui.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sgbus_timings/app/adaptive_frame.dart';
import 'package:sgbus_timings/app/nav.dart';
import 'package:sgbus_timings/app/pages.dart';
import 'package:sgbus_timings/app/shell.dart';
import 'package:sgbus_timings/features/glance/glance_page.dart';
import 'package:sgbus_timings/features/registry.dart';
import 'package:sgbus_timings/features/timings/bus_screen.dart';
import 'package:sgbus_timings/features/timings/stop_screen.dart';
import 'package:sgbus_timings/features/weather/weather.dart';
import 'package:sgbus_timings/theme/theme.dart';

import 'harness.dart';
import 'shots_test.dart' show sam;

const _t = Timeout(Duration(minutes: 3));

/// The app on a window [size] dp big, as app/app.dart builds it on Android: the frame around the
/// shell, the app's navigator with its watcher. [then] opens what the shot shows.
Future<void> _tablet(WidgetTester t, String name, Size size,
    {bool material = true, Brightness brightness = Brightness.light, String page = 'glance', Future<void> Function(WidgetTester t)? then}) async {
  if (!want(name)) return;
  AppLook.I.materialYou = material;
  AppLook.I.phoneLight = ColorScheme.fromSeed(seedColor: const Color(0xFF3F7D4B));
  AppLook.I.phoneDark = ColorScheme.fromSeed(seedColor: const Color(0xFF3F7D4B), brightness: Brightness.dark);
  t.view.physicalSize = size * shotRatio;
  t.view.devicePixelRatio = shotRatio;
  addTearDown(t.view.reset);
  final watcher = RouteWatcher();
  AppNav.rootWatcher = watcher;
  addTearDown(() => AppNav.rootWatcher = null);
  final key = GlobalKey();
  await t.pumpWidget(const SizedBox.shrink());
  AppNav.fromPane = false;
  // The home page, as the shell picks it while it's built, so the rail hears no change then.
  AppNav.page.value = Pages.home();
  await t.pumpWidget(RepaintBoundary(
    key: key,
    child: MediaQuery(
      // A tablet's status bar and gesture bar.
      data: MediaQueryData(size: size, devicePixelRatio: shotRatio, padding: const EdgeInsets.only(top: 24, bottom: 16)),
      child: MaterialApp(
        debugShowCheckedModeBanner: false,
        navigatorKey: AppNav.navigatorKey,
        navigatorObservers: [watcher],
        scaffoldMessengerKey: AppNav.messengerKey,
        scrollBehavior: const PointerScrollBehavior(),
        theme: AppLook.I.theme(Brightness.light),
        darkTheme: AppLook.I.theme(Brightness.dark),
        themeMode: brightness == Brightness.dark ? ThemeMode.dark : ThemeMode.light,
        builder: (context, child) => AdaptiveFrame(child: child!),
        home: Shell(pages: pages()),
      ),
    ),
  ));
  await settle(t);
  AppNav.showPage(page);
  await settle(t);
  if (then != null) await then(t);
  await settle(t);
  await t.runAsync(() async {
    for (final e in find.byType(Image).evaluate()) {
      await precacheImage((e.widget as Image).image, e);
    }
  });
  await settle(t);
  final boundary = key.currentContext!.findRenderObject()! as RenderRepaintBoundary;
  final bytes = await t.runAsync(() async {
    final image = await boundary.toImage(pixelRatio: shotRatio);
    final data = await image.toByteData(format: ui.ImageByteFormat.png);
    return data!.buffer.asUint8List();
  });
  outDir.createSync(recursive: true);
  File('${outDir.path}/$name.png').writeAsBytesSync(bytes!);
}

void main() {
  setUpAll(loadFonts);

  testWidgets('tablets and foldables', timeout: _t, (t) async {
    await t.runAsync(() => stillData(state: {...sam, 'sgbus_tour': 'done', 'sgbus_first_run': 'done', 'sgbus_first_run_again': '1'}));
    GlancePage.weather = (_) => const WeatherButton();

    // A 10-inch tablet on its side: the rail, Favourites, and Bedok Int open beside it.
    await _tablet(t, 'tablet', const Size(1280, 800), page: 'favs', then: (t) async {
      AppNav.fromPane = false;
      StopScreen.open('84009');
      await settle(t);
    });

    // The same tablet upright: the rail and one pane, Glance filling the rest.
    await _tablet(t, 'tablet-portrait', const Size(800, 1280), page: 'glance');

    // A foldable opened out, in dark mode: Bus timings, and bus 14 beside it.
    await _tablet(t, 'foldable', const Size(884, 1000), brightness: Brightness.dark, page: 'timings', then: (t) async {
      AppNav.fromPane = false;
      unawaited(BusScreen.open('14', fromStop: '84009'));
      await settle(t);
    });
  });
}
