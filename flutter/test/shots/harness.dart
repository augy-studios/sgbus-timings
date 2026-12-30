// The guide's screenshots of the Android app (docs-site/public/screenshots/android/), rendered by
// Flutter's own test renderer at 3x with the app's real fonts, from fixed data: the clock stopped
// at STILL_AT, the stops and routes from test/fixtures/ (saved from /api/bus-stops and
// /api/bus-routes), and each stop's timings made up for the buses its routes have (stillArrivals),
// so a shot comes out the same whenever it's taken, as the site's screenshots/shots.cjs's STILL=1.
//
//   flutter test test/shots/            every shot
//   SHOTS=glance,stop flutter test test/shots/   only those
import 'dart:convert';
import 'dart:io';
import 'dart:math' as math;
import 'dart:ui' as ui;

import 'package:material_ui/material_ui.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sgbus_timings/features/map/live_map.dart';
import 'package:sgbus_timings/api/api.dart';
import 'package:sgbus_timings/app/edge_tray.dart';
import 'package:sgbus_timings/app/nav.dart';
import 'package:sgbus_timings/data/location.dart';
import 'package:sgbus_timings/data/network.dart';
import 'package:sgbus_timings/data/stations.dart';
import 'package:sgbus_timings/data/stops.dart';
import 'package:sgbus_timings/data/store.dart';
import 'package:sgbus_timings/data/when.dart';
import 'package:sgbus_timings/i18n/i18n.dart';
import 'package:sgbus_timings/native/native_bridge.dart';
import 'package:sgbus_timings/theme/theme.dart';

/// A Friday morning in an NUS term, as the site's shots.
final stillAt = DateTime.parse('2026-10-30T08:30:00+08:00');
const shotSize = Size(412, 892);
const shotRatio = 3.0;
final outDir = Directory('../docs-site/public/screenshots/android');

Object? _gz(String name) => jsonDecode(utf8.decode(gzip.decode(File('test/fixtures/$name.json.gz').readAsBytesSync())));
Object? _json(String name) => jsonDecode(File('test/fixtures/$name.json').readAsStringSync());

bool want(String name) {
  final only = Platform.environment['SHOTS'];
  return only == null || only.isEmpty || only.split(',').contains(name);
}

Future<void> _font(String family, List<String> files) async {
  final loader = FontLoader(family);
  for (final f in files) {
    loader.addFont(Future.value(ByteData.sublistView(File(f).readAsBytesSync())));
  }
  await loader.load();
}

/// The fonts as on a phone: Jua for the UwU Apps theme, Roboto (stock Android's own font) for Material You, and
/// the Material icons.
Future<void> loadFonts() async {
  final root = Platform.environment['FLUTTER_ROOT'] ?? '/opt/sdk/flutter';
  final mf = '$root/bin/cache/artifacts/material_fonts';
  await _font('Jua', ['assets/fonts/Jua-Regular.ttf']);
  final roboto = ['$mf/Roboto-Regular.ttf', '$mf/Roboto-Medium.ttf', '$mf/Roboto-Bold.ttf', '$mf/Roboto-Light.ttf'];
  await _font('Roboto', roboto);
  // The phone's own font in Material You ("sans-serif", Android's default), as stock Android's.
  await _font('sans-serif', roboto);
  // Android's own fallback (Noto) stood in for by the computer's own fonts, for "→", "·" and the
  // like: DejaVu on Linux, Arial Unicode on a Mac, Segoe UI on Windows.
  final fonts = _systemFonts();
  await _font('Noto Sans', fonts.sans);
  await _font('MaterialIcons', ['$mf/MaterialIcons-Regular.otf']);
  // What a screen with no font of its own falls back to on a phone: its default, and the terminal's
  // monospace (DejaVu Sans Mono, SF Mono or Consolas).
  await _font('FlutterTest', roboto);
  // The wheel's egg and palette, as Android's own emoji.
  if (File('/usr/share/fonts/truetype/noto/NotoColorEmoji.ttf').existsSync()) await _font('Noto Color Emoji', ['/usr/share/fonts/truetype/noto/NotoColorEmoji.ttf']);
  await _font('monospace', [fonts.mono]);
  // Windows' own colour emoji (greetings' tree and lamp), where there's no Noto's.
  if (File('C:/Windows/Fonts/seguiemj.ttf').existsSync()) await _font('Noto Color Emoji', ['C:/Windows/Fonts/seguiemj.ttf']);
  // Chinese and Tamil, for the languages' names in their own scripts (setup's first step), as a
  // phone's own fonts draw them: Noto's, where the computer has them (fonts-noto-cjk, fonts-noto-core).
  const noto = '/usr/share/fonts';
  if (File('$noto/opentype/noto/NotoSansCJK-Regular.ttc').existsSync()) {
    await _font('Noto Sans CJK SC', ['$noto/opentype/noto/NotoSansCJK-Regular.ttc', '$noto/opentype/noto/NotoSansCJK-Bold.ttc']);
  }
  // On Windows, its own Microsoft YaHei and Nirmala UI stand in for Noto's.
  // (DengXian is a plain .ttf, which Flutter's font loader takes, as it does not a .ttc.)
  if (File('C:/Windows/Fonts/Deng.ttf').existsSync()) {
    await _font('Noto Sans CJK SC', ['C:/Windows/Fonts/Deng.ttf', if (File('C:/Windows/Fonts/Dengb.ttf').existsSync()) 'C:/Windows/Fonts/Dengb.ttf']);
  }
  if (File('C:/Windows/Fonts/Nirmala.ttc').existsSync()) {
    await _font('Noto Sans Tamil', ['C:/Windows/Fonts/Nirmala.ttc', if (File('C:/Windows/Fonts/NirmalaB.ttf').existsSync()) 'C:/Windows/Fonts/NirmalaB.ttf']);
  }
  if (File('$noto/truetype/noto/NotoSansTamil-Regular.ttf').existsSync()) {
    await _font('Noto Sans Tamil', ['$noto/truetype/noto/NotoSansTamil-Regular.ttf', '$noto/truetype/noto/NotoSansTamil-Bold.ttf']);
  }
}

/// The computer's own fonts that stand in for the phone's fallback fonts: a regular and a bold
/// sans-serif, and a monospace, picked by which system's font folder is there.
({List<String> sans, String mono}) _systemFonts() {
  const dejaVu = '/usr/share/fonts/truetype/dejavu';
  if (File('$dejaVu/DejaVuSans.ttf').existsSync()) {
    return (sans: ['$dejaVu/DejaVuSans.ttf', '$dejaVu/DejaVuSans-Bold.ttf'], mono: '$dejaVu/DejaVuSansMono.ttf');
  }
  const macFonts = '/System/Library/Fonts';
  if (File('$macFonts/SFNSMono.ttf').existsSync()) {
    return (
      sans: ['$macFonts/Supplemental/Arial Unicode.ttf', '$macFonts/Supplemental/Arial Bold.ttf'],
      mono: '$macFonts/SFNSMono.ttf',
    );
  }
  return (sans: ['C:/Windows/Fonts/segoeui.ttf', 'C:/Windows/Fonts/segoeuib.ttf'], mono: 'C:/Windows/Fonts/consola.ttf');
}

/// Real Tamil letters for tests that measure them, as the phone's own font has them and the fonts
/// above don't: TAMIL_FONT names a .ttf. Without it, they're measured as blank boxes.
Future<void> loadTamil() async {
  final path = Platform.environment['TAMIL_FONT'];
  if (path != null && File(path).existsSync()) await _font('TamilTest', [path]);
}

ThemeData withTamil(ThemeData t) {
  const fallback = ['Roboto', 'Noto Sans', 'TamilTest'];
  return t.copyWith(
    textTheme: t.textTheme.apply(fontFamilyFallback: fallback),
    primaryTextTheme: t.primaryTextTheme.apply(fontFamilyFallback: fallback),
  );
}

/// No line in this text ends in the middle of a word.
void expectNoWordBroken(RenderParagraph p) {
  final text = p.text.toPlainText();
  final breaks = RegExp(r'[\s\-\u2E80-\u9FFF\uF900-\uFAFF]');
  final painter = TextPainter(text: p.text, textDirection: p.textDirection, textAlign: p.textAlign, textScaler: p.textScaler)..layout(maxWidth: p.size.width);
  var at = 0;
  while (at < text.length) {
    final end = painter.getLineBoundary(TextPosition(offset: at)).end;
    if (end >= text.length || end <= at) break;
    final clean = breaks.hasMatch(text[end - 1]) || breaks.hasMatch(text[end]);
    if (!clean) {
      painter.dispose();
      throw TestFailure('"$text" breaks mid-word: "${text.substring(at, end)}"');
    }
    at = end + (text[end].trim().isEmpty ? 1 : 0);
  }
  painter.dispose();
}

/// A seeded random, so made-up timings are the same every time.
int _seed(String s) => s.codeUnits.fold(7, (a, c) => (a * 31 + c) & 0x7fffffff);

/// Made-up timings for every bus a stop's routes have running at STILL_AT.
Map<String, dynamic> stillArrivals(String code, {String? only}) {
  final services = BusNet.servicesAtStop(code).where((no) => only == null || no == only).toList();
  final rnd = math.Random(_seed(code));
  const loads = ['SEA', 'SEA', 'SEA', 'SDA', 'SDA', 'LSD'];
  const decks = ['Double', 'Double', 'Single', 'Bendy'];
  final stop = Stops.of(code);
  Map<String, dynamic> bus(String no, int eta, int dir) {
    final run = BusNet.runStops(no, dir);
    final i = run.indexOf(code);
    final from = i > 2 ? Stops.of(run[i - 2]) : null;
    final rough = rnd.nextInt(9) == 0;
    return {
      'eta_ms': eta,
      'load': loads[rnd.nextInt(loads.length)],
      'wheelchair': rnd.nextInt(6) != 0,
      'deck': decks[rnd.nextInt(decks.length)],
      // Somewhere back along its way: a stop or two before, or out from an interchange.
      'lat': rough ? null : (from?.lat ?? (stop?.lat == null ? null : stop!.lat! + eta / 1e8)),
      'lng': rough ? null : (from?.lng ?? (stop?.lng == null ? null : stop!.lng! - eta / 1.4e8)),
      'rough': rough,
      'origin': run.isEmpty ? null : run.first,
      'dest': run.isEmpty ? null : run.last,
      'visit': 1,
    };
  }

  return {
    'busStopCode': code,
    'services': [
      for (final no in services.take(14))
        () {
          final dir = BusNet.directionAt(no, code) ?? 1;
          final first = 20 + rnd.nextInt(9 * 60);
          final gap = 6 + rnd.nextInt(9);
          return {
            'serviceNo': no,
            'operator': BusNet.serviceInfo(no)?.op ?? 'SBST',
            'next': bus(no, first * 1000, dir),
            'next2': bus(no, (first + gap * 60) * 1000, dir),
            'next3': bus(no, (first + gap * 120 + rnd.nextInt(90)) * 1000, dir),
          };
        }(),
    ],
  };
}

/// Everything the app reads, made still: the store, the clock, the stop list and routes, and
/// the API answering from the fixtures.
Future<void> stillData({Map<String, String> state = const {}, String lang = 'en'}) async {
  Store.memory({...state});
  When.now = () => stillAt;
  Native.available = false;
  LiveMap.preview = true;
  // Standing outside Bedok Mall, as the site's shots.
  Locate.fake = const Fix(1.324736, 103.929256, accuracy: 8);
  Stops.useRows(_gz('bus-stops') as List);
  BusNet.index(Map<String, dynamic>.from(_gz('bus-routes') as Map));
  final rail = File('../main-site/data/rail-stations.json');
  if (rail.existsSync()) {
    Stations.use([for (final s in (jsonDecode(rail.readAsStringSync())['stations'] as List)) Station.from(s as Map)]);
  }
  Api.fake = (path) async {
    final u = Uri.parse('/$path');
    switch (u.path) {
      case '/bus-arrivals':
        return stillArrivals(u.queryParameters['stop']!, only: u.queryParameters['service']);
      case '/service-alerts':
        return _json('service-alerts');
      case '/weather':
        return _json('weather');
      case '/notices':
        return _json('notices');
      case '/nav':
        // To JB City Square: Bedok Mall to Johor Bahru, planned with main-site's own router
        // (js/nav-core) over the live stops and routes at STILL_AT, crossing at Woodlands.
        // To Tiong Bahru (the Change here shot, from Outram Park): just the walk, about 1.3 km.
        if ((u.queryParameters['to'] ?? '').startsWith('1.286')) {
          return {
            'options': [
              {'minutes': 17, 'mix': '', 'routes': [], 'walkOnly': true, 'legs': [{'mode': 'walk', 'metres': 1320, 'minutes': 17, 'to': {'kind': 'place'}}]},
            ],
          };
        }
        return (u.queryParameters['to'] ?? '').startsWith('1.46154') ? _json('nav-johor') : _json('nav');
      case '/mrt-doors':
        return _json('mrt-doors');
      case '/trains':
        // Tampines at STILL_AT, from LTA's timetable through main-site/api/trains.js; Outram Park
        // (2.9.0's Explorer shots) and Sungei Bedok from the live site's usual weekday, /api/trains-all.
        if ((u.queryParameters['codes'] ?? '').contains('DT37')) return _json('trains-sungei-bedok');
        return (u.queryParameters['codes'] ?? '').contains('EW16') ? _json('trains-outram') : _json('trains-tampines');
      // 2.9.0's crowd levels and lifts out of service, made up: Outram Park moderate, a lift out there.
      case '/crowd':
        return _json('crowd');
      case '/crowd-forecast':
        return _json('crowd-forecast');
      case '/lifts':
        return _json('lifts');
      case '/walk':
        return _json('walk');
      case '/road':
        // The saved road where it's that bus's (its stops as many as asked for), else straight
        // between the stops asked for, so any other bus is drawn along its own stops.
        final road = _json('road') as Map;
        final asked = [
          for (final p in (u.queryParameters['points'] ?? '').split(';'))
            if (p.contains(',')) [for (final n in p.split(',')) double.parse(n)],
        ];
        return asked.isEmpty || (road['stops'] as List).length == asked.length ? road : {'path': asked, 'stops': const [], 'source': 'line'};
      case '/traffic':
        return _json('traffic');
      case final c when c.startsWith('/data/campus/'):
        return jsonDecode(File('../main-site${u.path}').readAsStringSync());
      case '/data/rail-tracks.json':
        return jsonDecode(File('../main-site/data/rail-tracks.json').readAsStringSync());
    }
    throw ApiError('No fixture for $path');
  };
  await I18n.I.use(lang, remember: false);
}

/// Lets futures and animations finish: a few frames, never waiting on one that never ends.
Future<void> settle(WidgetTester tester) async {
  for (var i = 0; i < 12; i++) {
    await tester.pump(const Duration(milliseconds: 120));
  }
}

/// Takes one shot of a widget as the app would show it, in a look and mode.
Future<void> shot(WidgetTester tester, String name, Widget Function() build,
    {bool material = true, Brightness brightness = Brightness.light, Future<void> Function(WidgetTester t)? then, Size size = shotSize, bool withNav = false, bool scripts = false}) async {
  if (!want(name)) return;
  AppLook.I.materialYou = material;
  // Material You's colours from a wallpaper of the site's green, as a phone would have them.
  AppLook.I.phoneLight = ColorScheme.fromSeed(seedColor: const Color(0xFF3F7D4B));
  AppLook.I.phoneDark = ColorScheme.fromSeed(seedColor: const Color(0xFF3F7D4B), brightness: Brightness.dark);
  tester.view.physicalSize = size * shotRatio;
  tester.view.devicePixelRatio = shotRatio;
  addTearDown(tester.view.reset);
  final key = GlobalKey();
  // Nothing kept from the shot before: the navigator's key would carry its screens over.
  await tester.pumpWidget(const SizedBox.shrink());
  await tester.pumpWidget(RepaintBoundary(
    key: key,
    child: MediaQuery(
      data: MediaQueryData(size: size, devicePixelRatio: shotRatio, padding: const EdgeInsets.only(top: 24, bottom: 16)),
      child: Theme(
        data: scripts ? _withScripts(AppLook.I.theme(brightness)) : AppLook.I.theme(brightness),
        child: MaterialApp(
          debugShowCheckedModeBanner: false,
          // Sheets and tours open through AppNav, as in the app.
          navigatorKey: withNav ? AppNav.navigatorKey : null,
          scaffoldMessengerKey: withNav ? AppNav.messengerKey : null,
          theme: scripts ? _withScripts(AppLook.I.theme(Brightness.light)) : AppLook.I.theme(Brightness.light),
          darkTheme: scripts ? _withScripts(AppLook.I.theme(Brightness.dark)) : AppLook.I.theme(Brightness.dark),
          themeMode: brightness == Brightness.dark ? ThemeMode.dark : ThemeMode.light,
          home: build(),
        ),
      ),
    ),
  ));
  await settle(tester);
  if (then != null) await then(tester);
  await settle(tester);
  // Pictures read from the app's assets, which a test's frames don't wait for.
  await tester.runAsync(() async {
    for (final e in find.byType(Image).evaluate()) {
      await precacheImage((e.widget as Image).image, e);
    }
  });
  await settle(tester);
  final boundary = key.currentContext!.findRenderObject()! as RenderRepaintBoundary;
  final bytes = await tester.runAsync(() async {
    final image = await boundary.toImage(pixelRatio: shotRatio);
    final data = await image.toByteData(format: ui.ImageByteFormat.png);
    return data!.buffer.asUint8List();
  });
  outDir.createSync(recursive: true);
  File('${outDir.path}/$name.png').writeAsBytesSync(bytes!);
}

/// A page as the main screen shows it: in the Edge Tray, its tab on.
Widget onPage(String id, Widget page) {
  AppNav.page.value = id;
  return Scaffold(body: EdgeTray(child: page));
}

/// Chinese and Tamil letters as a phone falls back to them, for a shot of text in those scripts.
ThemeData _withScripts(ThemeData t) {
  const fallback = ['Roboto', 'Noto Sans', 'Noto Sans CJK SC', 'Noto Sans Tamil'];
  return t.copyWith(
    textTheme: t.textTheme.apply(fontFamilyFallback: fallback),
    primaryTextTheme: t.primaryTextTheme.apply(fontFamilyFallback: fallback),
  );
}
