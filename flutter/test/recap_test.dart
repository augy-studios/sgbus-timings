// Your year in a video (features/trips/recap.dart; the site's js/recap.js, checked by
// scripts/recap-test.cjs): the year's numbers as the site works them out, the scenes, the song's
// pill and bars, every frame drawn and handed to Android's encoder at its own time with the song,
// the last page as a picture, the button in Your trips, the window, and December's window. The
// words: to you on screen, as the one sharing in what's shared. The story: kept once made, opened
// straight onto it; tapped, on a scene or back one; held, paused; Share this page, the one showing.
import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';
import 'dart:ui' as ui;

import 'package:material_ui/material_ui.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sgbus_timings/app/nav.dart';
import 'package:sgbus_timings/app/pages.dart';
import 'package:sgbus_timings/data/store.dart';
import 'package:sgbus_timings/data/when.dart';
import 'package:sgbus_timings/features/trips/recap.dart';
import 'package:sgbus_timings/features/trips/trip.dart';
import 'package:sgbus_timings/native/native_bridge.dart';
import 'package:sgbus_timings/theme/theme.dart';

int _at(String iso) => DateTime.parse('$iso+08:00').millisecondsSinceEpoch;
Map _bus(String no, double ride, [double wait = 5]) => {'kind': 'bus', 'route': no, 'op': 'SBST', 'from': 'A', 'to': 'B', 'waitMin': wait, 'rideMin': ride, 'done': true};
Map _train(String line, double ride, String colour) => {'kind': 'train', 'route': line, 'color': colour, 'lrt': false, 'from': 'C', 'to': 'D', 'waitMin': 3, 'rideMin': ride, 'done': true};
Map _trip(String id, String iso, List<Map> legs, double walk, String to) => {
      'id': id, 'startedAt': _at(iso), 'endedAt': _at(iso) + 3600000, 'title': '',
      'from': {'label': 'Home', 'lat': 1.3, 'lng': 103.8}, 'to': {'label': to, 'lat': 1.31, 'lng': 103.81}, 'arrived': true, 'walkMin': walk, 'legs': legs,
    };

// The same trips as the site's check.
final _trips = [
  _trip('a', '2026-03-02T08:00:00', [_bus('65', 20)], 6, 'Tampines'),
  _trip('b', '2026-03-09T08:00:00', [_bus('65', 22), _train('NE', 15, '#9900aa')], 4, 'Orchard'),
  _trip('c', '2026-03-20T18:00:00', [_train('NE', 30, '#9900aa')], 8, 'Punggol'),
  _trip('d', '2026-07-01T09:00:00', [_bus('65', 18), _bus('12', 40)], 10, 'Changi Airport'),
  _trip('e', '2026-11-30T23:00:00', [_bus('12', 10)], 2, 'Bedok'),
  _trip('z', '2025-12-31T10:00:00', [_bus('999', 90)], 30, 'Woodlands'),
];

const _look = RecapLook(brand: Color(0xFF2BB673), onBrand: Color(0xFF121815), bg: Colors.white, ink: Color(0xFF121815), muted: Color(0xFF5B625F), bar: Color(0xFF0F7234));

Directory? _dir;

/// What the app asked Android's encoder for.
final _calls = <String, List<Map<String, dynamic>?>>{};

void _phone() {
  _calls.clear();
  RecapMaker.folder = () async => _dir ??= Directory.systemTemp.createTempSync('recap_test');
  Native.fake(const ['recapvideo', 'shareimage'], (plugin, method, options) async {
    (_calls[method] ??= []).add(options);
    if (method == 'recapFinish') return {'name': 'sgbus-2026.mp4', 'size': 123456};
    return <String, dynamic>{};
  });
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  // Windows may still hold a file in it open; the system's temp folder is cleared anyway.
  tearDownAll(() {
    try {
      _dir?.deleteSync(recursive: true);
    } on FileSystemException {
      // Left for the system to clear.
    }
  });
  tearDown(() {
    Native.fake(const [], null);
    When.now = DateTime.now;
    AppNav.page.value = 'glance';
  });

  group('the numbers', () {
    test("only the year's, as the site works them out", () {
      Store.memory({});
      final d = RecapData.of(_trips, 2026);
      expect((d.trips, d.rides), (5, 7));
      expect((d.walk, d.wait, d.ride, d.all), (30.0, 31.0, 155.0, 216.0));
      expect(d.modes.first, isA<MapEntry<String, int>>().having((m) => m.key, 'key', 'SBS Transit').having((m) => m.value, 'value', 5));
      expect(d.modes[1].key, 'MRT');
      expect(d.bus, (no: '65', n: 3));
      expect(d.line, (name: 'NE', n: 2, colour: '#9900aa'));
      expect(d.month, (month: 2, n: 3), reason: 'March, as the site counts from 0');
      expect(d.longest, (min: 78.0, to: 'Changi Airport'));
    });

    test('the years: each one before, all of it; this one from December', () {
      final next = [..._trips, _trip('n', '2027-01-03T08:00:00', [_bus('5', 10)], 2, 'Simei')];
      expect(RecapData.yearsFor(_trips, _at('2026-11-30T12:00:00')), [2025]);
      expect(RecapData.yearsFor(_trips, _at('2026-12-01T12:00:00')), [2025, 2026]);
      expect(RecapData.yearsFor(next, _at('2027-01-05T12:00:00')), [2025, 2026], reason: 'not this year until December');
      expect(RecapData.yearsFor(next, _at('2027-12-01T12:00:00')), [2025, 2026, 2027]);
      expect(RecapData.yearsFor(next.where((t) => t['id'] == 'n').toList(), _at('2027-06-05T12:00:00')), isEmpty, reason: 'only this year, before December');
      expect(RecapData.yearsFor(next.where((t) => t['id'] == 'n').toList(), _at('2027-12-05T12:00:00')), [2027]);
      expect(RecapData.yearFor(next, _at('2027-01-05T12:00:00')), 2026);
      expect(RecapData.yearFor(const [], _at('2027-01-05T12:00:00')), isNull);
      expect(RecapData.of(next, 2026).trips, 5, reason: "the year's own trips, to 31 December");
    });
  });

  group('the scenes', () {
    test('six, in order, 18.2 seconds in steps of 650 ms', () {
      final seen = <String>[];
      for (var ms = 0.0; ms < Recap.durationMs; ms += 250) {
        final id = Recap.sceneAt(ms).id;
        if (seen.isEmpty || seen.last != id) seen.add(id);
      }
      expect(seen, ['intro', 'totals', 'mix', 'modes', 'tops', 'end']);
      expect(Recap.durationMs, 18200);
      expect(Recap.stepMs, 650);
    });

    test('every frame drawn without a fault, and they differ', () async {
      Store.memory({});
      final d = RecapData.of(_trips, 2026);
      final middles = <int>{};
      for (var ms = 0.0; ms < Recap.durationMs; ms += 250) {
        final rec = ui.PictureRecorder();
        paintRecap(Canvas(rec), ms, d, _look);
        final pic = rec.endRecording();
        if (ms % 2500 == 0) {
          final img = await pic.toImage(108, 192);
          final px = (await img.toByteData())!.getUint32(((96 * 108) + 54) * 4);
          middles.add(px);
          img.dispose();
        }
        pic.dispose();
      }
      expect(middles.length, greaterThanOrEqualTo(3));
    });
  });

  test("the song's bars: the site's file, 143.6 seconds of five bars, quiet at the start", () async {
    final bars = (await RecapBars.load())!;
    expect((bars.n, bars.fps), (5, 30));
    expect(bars.songMs, closeTo(143566, 100));
    expect(RecapBars.at(0, 0), 0);
    expect([for (var i = 0; i < 5; i++) RecapBars.at(40000, i)].any((v) => v > 0.3), isTrue);
    expect([for (var i = 0; i < 5; i++) RecapBars.at(bars.songMs + 40000, i)], [for (var i = 0; i < 5; i++) RecapBars.at(40000, i)], reason: 'from the start again as the song loops');
    expect(File('assets/recap/song-bars.txt').readAsStringSync(), File('../main-site/audio/recap-song-bars.txt').readAsStringSync(), reason: 'in step with the site');
    expect(File('assets/recap/song.m4a').readAsBytesSync().length, File('../main-site/audio/recap-song.m4a').readAsBytesSync().length);
    // The video starts in the middle of the song, at the hit that opens it, as the site's does.
    expect(Recap.songStartMs, inInclusiveRange(55000, bars.songMs - Recap.durationMs));
    expect(File('../main-site/js/recap.js').readAsStringSync(), contains('const SONG_START_MS = ${Recap.songStartMs};'), reason: 'in step with the site');
  });

  test('the pill while the song plays; the last page alone, as shared, a 1080 by 1920 PNG', () async {
    Store.memory({});
    await RecapBars.load();
    final d = RecapData.of(_trips, 2026);
    Future<int> top(bool music) async {
      final rec = ui.PictureRecorder();
      paintRecap(Canvas(rec), 40000, d, _look, music: music);
      final img = await rec.endRecording().toImage(1080, 200);
      final px = (await img.toByteData())!.getUint32((150 * 1080 + 540) * 4);
      img.dispose();
      return px;
    }
    expect(await top(true), isNot(await top(false)), reason: 'the pill');
    final png = await RecapMaker.page(d, _look);
    expect(String.fromCharCodes(png.sublist(1, 4)), 'PNG');
    final bytes = png.buffer.asByteData();
    expect((bytes.getUint32(16), bytes.getUint32(20)), (1080, 1920));
  });

  test('made: every frame to the encoder at its own time, then finished', () async {
    _phone();
    Store.memory({});
    final d = RecapData.of(_trips, 2026);
    final shown = <double>[];
    final name = await RecapMaker.make(d, _look, onFrame: shown.add);
    expect(name, 'sgbus-2026.mp4');
    final start = _calls['recapStart']!.single!;
    expect(start, containsPair('width', 720));
    expect(start, containsPair('height', 1280));
    expect(start, containsPair('fps', 30));
    expect(start, containsPair('durationMs', 18200));
    expect(start, containsPair('name', 'sgbus-2026.mp4'));
    expect(start['audio'], endsWith('recap-song.m4a'), reason: 'the song, written out for the encoder');
    expect(start, containsPair('audioStartMs', Recap.songStartMs), reason: 'from the middle of the song');
    expect(RecapMaker.songPath, start['audio']);
    final frames = _calls['recapFrame']!;
    expect(frames.length, 546);
    expect([for (final f in frames) f!['index']], List.generate(546, (i) => i));
    expect(shown.last, closeTo(545 * 1000 / 30, 0.01));
    expect(_calls['recapFinish'], hasLength(1));
    await RecapMaker.share(name!, 2026);
    expect(_calls['recapShare']!.single, containsPair('name', 'sgbus-2026.mp4'));
  }, timeout: const Timeout(Duration(minutes: 3)));

  testWidgets('the window: the story plays as it opens, with the song, no video made; closed, the song stops', (t) async {
    _phone();
    Store.memory({});
    Store.I.putJson(Trip.tripsKey, _trips);
    When.now = () => DateTime.parse('2026-12-03T10:00:00+08:00');
    t.view.physicalSize = const Size(420, 900);
    t.view.devicePixelRatio = 1;
    addTearDown(t.view.reset);
    await t.pumpWidget(MaterialApp(navigatorKey: AppNav.navigatorKey, theme: AppLook.I.theme(Brightness.light), home: const Scaffold(body: SizedBox())));
    unawaited(RecapWindow.open(2026));
    await t.pump();
    final until = DateTime.now().add(const Duration(seconds: 20));
    while (_calls['recapPlay'] == null && DateTime.now().isBefore(until)) {
      await t.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 5)));
      await t.pump(const Duration(milliseconds: 1));
    }
    expect(_calls['recapStart'], isNull, reason: 'no video made to watch it');
    expect(_calls['recapPlay']!.single!['path'], endsWith('recap-song.m4a'));
    expect(_calls['recapPlay']!.single!['startMs'], 0, reason: 'the story plays the whole song, from its start');
    expect(find.textContaining('Making your video'), findsNothing);
    await t.pump(const Duration(seconds: 2));
    expect(find.byKey(const ValueKey('recap.sharePage')), findsOneWidget);
    expect(find.byKey(const ValueKey('recap.video')), findsOneWidget, reason: 'Save as video, a thing apart');
    expect(find.text('Save as video'), findsOneWidget);
    await t.tap(find.byKey(const ValueKey('recap.close')));
    await t.pumpAndSettle();
    expect(_calls['recapStop'], isNotNull, reason: 'the song stopped with the window');
    expect(find.byKey(const ValueKey('recap.preview')), findsNothing);
  }, timeout: const Timeout(Duration(minutes: 1)));

  test('the story\'s pages: each plays, then stays to be read, the end page staying', () {
    expect(Recap.storyStarts, [0, 5100, 10850, 16600, 21700, 28100]);
    var st = Recap.storyAt(1000);
    expect((st.i, st.v), (0, 1000.0));
    st = Recap.storyAt(4000);
    expect((st.i, st.v), (0, 2599.0), reason: 'the intro played, and held');
    expect(st.share, closeTo(4000 / 5100, 1e-9));
    st = Recap.storyAt(5200);
    expect((st.i, st.v), (1, 2700.0), reason: 'the next page by itself');
    st = Recap.storyAt(60000);
    expect(st.i, 5);
    expect(st.v, 15600 + 60000 - 28100, reason: 'the end page stays, moving to the song');
    expect(st.share, 1);
  });

  test('a page read back as something else isn\'t sent: noise fails the check, the page passes', () async {
    final d = RecapData.of(_trips, 2026);
    const w = 108, h = 192;
    final noise = ByteData(w * h * 4);
    var x = 12345;
    for (var i = 0; i < noise.lengthInBytes; i++) {
      x = (x * 1103515245 + 12345) & 0x7fffffff;
      noise.setUint8(i, x >> 16 & 0xff);
    }
    expect(RecapMaker.looksDrawn(noise, w, h, _look.brand), isFalse);
    ui.Picture draw() {
      final rec = ui.PictureRecorder();
      final c = Canvas(rec);
      c.scale(w / Recap.width);
      paintRecap(c, Recap.durationMs, d, _look, still: true);
      return rec.endRecording();
    }

    final got = await RecapMaker.pixels(draw, w, h, _look.backgroundAt(Recap.durationMs), ui.ImageByteFormat.rawStraightRgba);
    expect(got.drawn, isTrue);
  });

  test('the words: to you on screen; shared, by name in the titles, else my, and I', () {
    Store.memory({});
    String say(RecapWords w) => [w.year(2026), w.took, w.tops, w.thatsYear(2026)].join(' | ');
    expect(say(const RecapWords.shown()), "Your 2026 | You took | Your tops | That's your 2026");
    expect(say(RecapWords.sharing()), "My 2026 | I took | My tops | That's my 2026");
    Store.I.put('sgbus_name', ' Augy ');
    expect(say(RecapWords.sharing()), "Augy's 2026 | I took | Augy's tops | That's my 2026");
    expect(say(const RecapWords.shown()), "Your 2026 | You took | Your tops | That's your 2026");
  });

  test('the scenes\' starts, and the moment shared of each page', () {
    expect(Recap.starts, [0, 2600, 5850, 9100, 11700, 15600]);
    expect(Recap.indexAt(0), 0);
    expect(Recap.indexAt(2600), 1);
    expect(Recap.indexAt(99999), 5);
    expect(Recap.stillAt(100), 2599);
    expect(Recap.stillAt(12000), 15599);
    expect(Recap.stillAt(16000), Recap.durationMs);
  });

  test('kept as made: the numbers and look read back as they were', () {
    final d = RecapData.of(_trips, 2026);
    final back = RecapData.fromJson(jsonDecode(jsonEncode(d.toJson())) as Map);
    expect(jsonEncode(back.toJson()), jsonEncode(d.toJson()));
    expect(back.bus?.no, '65');
    final look = RecapLook.fromJson(jsonDecode(jsonEncode(_look.toJson())) as Map);
    expect([look.brand, look.onBrand, look.bg, look.ink, look.muted, look.bar], [_look.brand, _look.onBrand, _look.bg, _look.ink, _look.muted, _look.bar]);
  });

  testWidgets('the story: tapped and held; the page showing shared; Save as video, kept or made', (t) async {
    _phone();
    Store.memory({});
    Store.I.putJson(Trip.tripsKey, _trips);
    When.now = () => DateTime.parse('2026-12-03T10:00:00+08:00');
    t.view.physicalSize = const Size(420, 900);
    t.view.devicePixelRatio = 1;
    addTearDown(t.view.reset);
    await t.runAsync(() => RecapBars.load());
    await t.pumpWidget(MaterialApp(navigatorKey: AppNav.navigatorKey, theme: AppLook.I.theme(Brightness.light), home: const Scaffold(body: SizedBox())));
    unawaited(RecapWindow.open(2026));
    await t.pump();
    Future<void> settleCalls(String method, int n) async {
      final until = DateTime.now().add(const Duration(seconds: 10));
      while ((_calls[method]?.length ?? 0) < n && DateTime.now().isBefore(until)) {
        await t.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 5)));
        await t.pump(const Duration(milliseconds: 1));
      }
    }

    await settleCalls('recapPlay', 1);
    await t.pump(const Duration(milliseconds: 16));

    // Tapped on its right: on to the next page, the song from there.
    final story = t.getRect(find.byKey(const ValueKey('recap.preview')));
    await t.tapAt(Offset(story.right - 20, story.center.dy));
    await settleCalls('recapPlay', 2);
    expect(_calls['recapPlay']![1]!['startMs'], Recap.storyStarts[1].round());
    // On its left, just begun: back to the first.
    await t.tapAt(Offset(story.left + 20, story.center.dy));
    await settleCalls('recapPlay', 3);
    expect(_calls['recapPlay']![2]!['startMs'], 0);
    // Held: paused, the song too.
    final stops = _calls['recapStop']?.length ?? 0;
    final g = await t.startGesture(story.center);
    await t.pump(const Duration(milliseconds: 700));
    expect(_calls['recapStop']?.length ?? 0, stops + 1);
    await g.up();
    await settleCalls('recapPlay', 4);

    // Share this page: the page showing (the intro), through the share sheet.
    await t.tap(find.byKey(const ValueKey('recap.sharePage')));
    await settleCalls('shareImage', 1);
    expect(_calls['shareImage']!.single!['name'], 'sgbus-2026.png');

    // Save as video, with one kept from the same numbers and look: shared as it is.
    final dir = (await t.runAsync(RecapMaker.folder))!;
    final kept = File('${dir.path}/shared/sgbus-2026.mp4')..createSync(recursive: true);
    addTearDown(() => kept.existsSync() ? kept.deleteSync() : null);
    final look = RecapLook.of(t.element(find.byKey(const ValueKey('recap.preview'))));
    RecapMaker.keep('sgbus-2026.mp4', RecapData.of(_trips, 2026), look);
    await t.tap(find.byKey(const ValueKey('recap.video')));
    await settleCalls('recapShare', 1);
    expect(_calls['recapStart'], isNull, reason: 'the one kept, not made again');
    expect(_calls['recapShare']!.single, containsPair('name', 'sgbus-2026.mp4'));
    await t.pump();
    expect(find.byKey(const ValueKey('recap.share')), findsOneWidget);
    await t.tap(find.byKey(const ValueKey('recap.close')));
    await t.pumpAndSettle();

    // Kept from other numbers: made afresh, with how far it's got, and Cancel.
    RecapMaker.keep('sgbus-2026.mp4', RecapData.of(_trips.take(1).toList(), 2026), look);
    unawaited(RecapWindow.open(2026));
    await t.pump();
    await settleCalls('recapPlay', 5);
    await t.tap(find.byKey(const ValueKey('recap.video')));
    await settleCalls('recapStart', 1);
    expect(_calls['recapStart'], hasLength(1));
    await t.pump();
    expect(find.textContaining('Making your video'), findsOneWidget);
    await t.tap(find.byKey(const ValueKey('recap.cancel')));
    await settleCalls('recapCancel', 1);
    expect(_calls['recapCancel'], isNotNull);
    await t.tap(find.byKey(const ValueKey('recap.close')));
    await t.pump();
    await t.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 300)));
    await t.pump(const Duration(milliseconds: 300));
  }, timeout: const Timeout(Duration(minutes: 2)));

  group('each December', () {
    test('once a year from December, for a year of three trips or more, with Your trips on', () {
      _phone();
      Store.memory({});
      Store.I.putJson(Trip.tripsKey, _trips);
      When.now = () => DateTime.parse('2026-11-30T10:00:00+08:00');
      expect(RecapNudge.due, isFalse, reason: 'not yet December');
      When.now = () => DateTime.parse('2026-12-01T10:00:00+08:00');
      expect(RecapNudge.due, isTrue, reason: 'from December');
      When.now = () => DateTime.parse('2026-12-03T10:00:00+08:00');
      expect(RecapNudge.year, 2026);
      expect(RecapNudge.due, isTrue);
      Pages.setOn('trips', false);
      expect(RecapNudge.due, isFalse, reason: 'Your trips switched off');
      Pages.setOn('trips', true);
      Store.I.put(RecapNudge.offerKey, '2026');
      expect(RecapNudge.due, isFalse, reason: 'offered this year');
      Store.I.put(RecapNudge.offerKey, '2025');
      expect(RecapNudge.due, isTrue, reason: "last year's offer doesn't count");
      Native.fake(const [], null);
      expect(RecapNudge.due, isFalse, reason: 'no encoder');
    });

    test('and the next year in its December, and so on', () {
      _phone();
      Store.memory({});
      final later = [
        for (final t in _trips) {...t, 'startedAt': DateTime.fromMillisecondsSinceEpoch((t['startedAt'] as num).toInt()).add(const Duration(days: 365)).millisecondsSinceEpoch},
      ];
      Store.I.putJson(Trip.tripsKey, [..._trips, ...later]);
      Store.I.put(RecapNudge.offerKey, '2026');
      When.now = () => DateTime.parse('2027-12-10T10:00:00+08:00');
      expect(RecapNudge.year, 2027);
      expect(RecapNudge.due, isTrue);
    });

    testWidgets('the window: Watch my story opens Your trips and the story', (t) async {
      _phone();
      Store.memory({});
      Store.I.putJson(Trip.tripsKey, _trips);
      When.now = () => DateTime.parse('2026-12-03T10:00:00+08:00');
      t.view.physicalSize = const Size(420, 900);
      t.view.devicePixelRatio = 1;
      addTearDown(t.view.reset);
      await t.pumpWidget(MaterialApp(navigatorKey: AppNav.navigatorKey, theme: AppLook.I.theme(Brightness.light), home: const Scaffold(body: SizedBox())));
      expect(RecapNudge.show(), isTrue);
      await t.pumpAndSettle();
      expect(find.text('Your 2026 story'), findsOneWidget);
      expect(Store.I.get(RecapNudge.offerKey), '2026');
      await t.tap(find.byKey(const ValueKey('recapNudge.go')));
      await t.pump(const Duration(milliseconds: 400));
      expect(AppNav.page.value, 'trips');
      await t.pump();
      expect(find.byKey(const ValueKey('recap.preview')), findsOneWidget);
      expect(find.textContaining('Making your video'), findsNothing, reason: 'the story, no video made');
      await t.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 300)));
      await t.pump();
      expect(_calls['recapPlay'], isNotNull);
      await t.tap(find.byKey(const ValueKey('recap.close')));
      await t.pump();
      await t.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 300)));
      await t.pump();
    });
  });
}
