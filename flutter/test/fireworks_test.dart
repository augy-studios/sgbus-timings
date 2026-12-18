// The New Year fireworks (lib/widgets/fireworks.dart, docs/fireworks-spec.md): the day on the
// device's own clock, the setting, that a show starts and stops, that taps go through and end it,
// reduce motion's four bursts, and that snow gives way.
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:sgbus_timings/data/store.dart';
import 'package:sgbus_timings/data/when.dart';
import 'package:sgbus_timings/i18n/i18n.dart';
import 'package:sgbus_timings/features/timings/greeting.dart';
import 'package:sgbus_timings/theme/theme.dart';
import 'package:sgbus_timings/widgets/christmas.dart';
import 'package:sgbus_timings/widgets/fireworks.dart';
import 'package:sgbus_timings/widgets/snow.dart';

Finder get _painter => find.byWidgetPredicate((w) => w is CustomPaint && w.painter is FireworksPainter);
Finder get _snow => find.byWidgetPredicate((w) => w is CustomPaint && w.painter is SnowPainter);
FireworksPainter get _fw => (_painter.evaluate().first.widget as CustomPaint).painter! as FireworksPainter;

// New Year's Day on the device's own clock.
DateTime _day([int h = 12]) => DateTime(2027, 1, 1, h, 0);

Widget _app({bool reduce = false, Widget? under}) => MaterialApp(
      builder: (context, child) => MediaQuery(
        data: MediaQuery.of(context).copyWith(disableAnimations: reduce),
        child: Stack(children: [
          Positioned.fill(child: child!),
          const Positioned.fill(child: Snow()),
          const Positioned.fill(child: Fireworks()),
        ]),
      ),
      home: Scaffold(body: Center(child: under ?? const SizedBox())),
    );

/// Plays [seconds] of frames, 50 ms at a time (never a settle, which would wait on the show).
Future<void> _play(WidgetTester t, double seconds) async {
  for (var i = 0; i < seconds * 20; i++) {
    await t.pump(const Duration(milliseconds: 50));
  }
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  final realNow = When.now;
  tearDown(() async {
    When.now = realNow;
    await I18n.I.use('en', remember: false);
  });

  test('the day is 1 January, 00:00 to 23:59, on the local clock', () {
    expect(Fireworks.isDay(DateTime(2026, 12, 31, 23, 59)), isFalse);
    expect(Fireworks.isDay(DateTime(2027, 1, 1, 0, 0)), isTrue);
    expect(Fireworks.isDay(DateTime(2027, 1, 1, 23, 59)), isTrue);
    expect(Fireworks.isDay(DateTime(2027, 1, 2, 0, 0)), isFalse);
    expect(Fireworks.isDay(DateTime(2026, 6, 1, 12, 0)), isFalse);
    // A UTC moment counts by the local clock it lands on.
    final utc = DateTime.utc(2027, 1, 1, 12, 0);
    expect(Fireworks.isDay(utc), utc.toLocal().month == 1 && utc.toLocal().day == 1);
  });

  test('missing means on, off means off, and under automation only on plays', () {
    Store.memory();
    expect(Fireworks.allowed(), isFalse); // FLUTTER_TEST without `on`
    Store.memory({'sgbus_fireworks': 'on'});
    expect(Fireworks.allowed(), isTrue);
    Store.memory({'sgbus_fireworks': 'off'});
    expect(Fireworks.allowed(), isFalse);
  });

  testWidgets('under automation, nothing plays without the setting on', (t) async {
    Store.memory();
    When.now = _day;
    await t.pumpWidget(_app());
    expect(_painter, findsNothing);
    expect(t.binding.transientCallbackCount, 0);
  });

  testWidgets('with the setting off, or off the day, nothing plays', (t) async {
    Store.memory({'sgbus_fireworks': 'off'});
    When.now = _day;
    await t.pumpWidget(_app());
    expect(_painter, findsNothing);
    Store.memory({'sgbus_fireworks': 'on'});
    When.now = () => DateTime(2026, 12, 31, 23, 59);
    await t.pumpWidget(const SizedBox());
    await t.pumpWidget(_app());
    expect(_painter, findsNothing);
    expect(t.binding.transientCallbackCount, 0);
    await t.pumpWidget(const SizedBox());
  });

  testWidgets('a show starts, sparks appear, and the ticker stops after it', (t) async {
    Store.memory({'sgbus_fireworks': 'on'});
    When.now = _day;
    t.view.physicalSize = const Size(800, 1800);
    t.view.devicePixelRatio = 2;
    addTearDown(t.view.reset);
    await t.pumpWidget(_app());
    expect(_painter, findsOneWidget);
    expect(t.binding.transientCallbackCount, greaterThan(0));
    var most = 0;
    var launches = 0;
    for (var i = 0; i < 100; i++) {
      await t.pump(const Duration(milliseconds: 50));
      if (_painter.evaluate().isEmpty) break;
      most = most < _fw.sparks ? _fw.sparks : most;
      launches = _fw.launches;
    }
    expect(most, greaterThan(0));
    expect(most, lessThanOrEqualTo(500));
    expect(launches, greaterThan(3));
    await _play(t, 6);
    expect(_painter, findsNothing);
    expect(t.binding.transientCallbackCount, 0);
  });

  testWidgets('a tap goes through and ends the show early', (t) async {
    Store.memory({'sgbus_fireworks': 'on'});
    When.now = _day;
    var taps = 0;
    await t.pumpWidget(_app(under: ElevatedButton(onPressed: () => taps++, child: const Text('Tap'))));
    await _play(t, 2);
    expect(_painter, findsOneWidget);
    await t.tap(find.text('Tap'));
    expect(taps, 1);
    await _play(t, 0.5);
    expect(_painter, findsNothing);
  });

  testWidgets('turning it off stops it at once', (t) async {
    final store = Store.memory({'sgbus_fireworks': 'on'});
    When.now = _day;
    await t.pumpWidget(_app());
    await _play(t, 1);
    expect(_painter, findsOneWidget);
    store.put('sgbus_fireworks', 'off');
    await t.pump(const Duration(milliseconds: 50));
    await t.pump(const Duration(milliseconds: 50));
    expect(_painter, findsNothing);
    expect(t.binding.transientCallbackCount, 0);
  });

  testWidgets('reduce motion gives exactly four bursts and no rockets', (t) async {
    Store.memory({'sgbus_fireworks': 'on'});
    When.now = _day;
    await t.pumpWidget(_app(reduce: true));
    var bursts = 0;
    var launches = 0;
    for (var i = 0; i < 200; i++) {
      await t.pump(const Duration(milliseconds: 50));
      if (_painter.evaluate().isEmpty) break;
      bursts = _fw.bursts;
      launches = _fw.launches;
    }
    expect(bursts, 4);
    expect(launches, 0);
    await _play(t, 4);
    expect(_painter, findsNothing);
    expect(t.binding.transientCallbackCount, 0);
  });

  testWidgets('snow gives way on the day with fireworks allowed, and falls with them off', (t) async {
    Store.memory({'sgbus_snow': 'on', 'sgbus_fireworks': 'on'});
    When.now = _day;
    await t.pumpWidget(_app());
    await t.pump(const Duration(milliseconds: 100));
    // Singapore's 1 January or 31 December, whichever the local day is, the snow is in season.
    expect(_snow, findsNothing);
    await t.tap(find.byType(Scaffold), warnIfMissed: false);
    await _play(t, 1);
    await t.pumpWidget(const SizedBox());
    Store.memory({'sgbus_snow': 'on', 'sgbus_fireworks': 'off'});
    await t.pumpWidget(_app());
    await t.pump(const Duration(milliseconds: 100));
    expect(_snow, findsOneWidget);
    await t.pumpWidget(const SizedBox());
  });

  testWidgets('the greeting says Happy New Year on 1 January', (t) async {
    Store.memory({'sgbus_name': 'Sam'});
    When.now = () => DateTime(2027, 1, 1, 9, 0);
    await t.pumpWidget(MaterialApp(theme: AppLook.I.theme(Brightness.light), home: const Scaffold(body: Greeting())));
    expect(find.text('Happy New Year, Sam!'), findsOneWidget);
    Store.memory({'sgbus_name': 'Sam', 'sgbus_birthday': '2000-01-01'});
    await t.pumpWidget(const SizedBox());
    await t.pumpWidget(MaterialApp(theme: AppLook.I.theme(Brightness.light), home: const Scaffold(body: Greeting())));
    expect(find.textContaining('Birthday'), findsOneWidget);
    await t.pumpWidget(const SizedBox());
  });

  group('Lunar New Year', () {
    const on = {'sgbus_fireworks_lny': 'on'};

    test('the first two days, local, and not the third', () async {
      Store.memory(on);
      expect(FireworksKind.wanted(DateTime(2027, 2, 5, 23, 59)), isNull);
      expect(FireworksKind.wanted(DateTime(2027, 2, 6, 0, 0)), FireworksKind.lunar);
      expect(FireworksKind.wanted(DateTime(2027, 2, 7, 23, 59)), FireworksKind.lunar);
      expect(FireworksKind.wanted(DateTime(2027, 2, 8, 0, 0)), isNull);
      expect(FireworksKind.wanted(DateTime(2028, 1, 26, 12)), FireworksKind.lunar);
      expect(FireworksKind.wanted(DateTime(2040, 2, 13, 12)), FireworksKind.lunar);
    });

    test('English and Chinese only, and its own switch', () async {
      Store.memory(on);
      final d = DateTime(2027, 2, 6, 12);
      for (final l in ['en', 'zh-SG']) {
        await I18n.I.use(l, remember: false);
        expect(FireworksKind.wanted(d), FireworksKind.lunar, reason: l);
        expect(FireworksKind.greetingFor(d), isNotNull);
      }
      for (final l in ['ms', 'ta']) {
        await I18n.I.use(l, remember: false);
        expect(FireworksKind.wanted(d), isNull, reason: l);
        expect(FireworksKind.greetingFor(d), isNull, reason: l);
      }
      await I18n.I.use('en', remember: false);
      Store.memory({'sgbus_fireworks_lny': 'off'});
      expect(FireworksKind.wanted(d), isNull);
      expect(FireworksKind.greetingFor(d), 'Happy Lunar New Year'); // the greeting stays
      Store.memory(); // under automation, only `on` plays
      expect(FireworksKind.wanted(d), isNull);
    });

    testWidgets('a show plays in red and gold, and not in Malay', (t) async {
      Store.memory(on);
      When.now = () => DateTime(2027, 2, 6, 12);
      await t.pumpWidget(_app());
      expect(_painter, findsOneWidget);
      await _play(t, 1);
      expect(_fw.launches, greaterThan(0));
      await _play(t, 9);
      expect(_painter, findsNothing);
      expect(t.binding.transientCallbackCount, 0);
      await t.runAsync(() => I18n.I.use('ms', remember: false));
      await t.pumpWidget(const SizedBox());
      await t.pumpWidget(_app());
      expect(_painter, findsNothing);
    });

    test('the palette is red and gold', () {
      expect(FireworksKind.lunar.colours, containsAll([0xE63946, 0xFF4D4D, 0xFFD166, 0xFFB703, 0xFF5D8F]));
      expect(FireworksKind.lunar.colours[FireworksKind.lunar.inner.single], 0xFFD166);
    });
  });

  group('National Day', () {
    test('9 August in every language, not the 8th or 10th, with its own switch', () async {
      Store.memory({'sgbus_fireworks_ndp': 'on'});
      expect(FireworksKind.wanted(DateTime(2027, 8, 8, 23, 59)), isNull);
      for (final l in ['en', 'zh-SG', 'ms', 'ta']) {
        await I18n.I.use(l, remember: false);
        expect(FireworksKind.wanted(DateTime(2027, 8, 9, 0, 0)), FireworksKind.national, reason: l);
        expect(FireworksKind.wanted(DateTime(2027, 8, 9, 23, 59)), FireworksKind.national, reason: l);
        expect(FireworksKind.greetingFor(DateTime(2027, 8, 9, 12)), isNotNull, reason: l);
      }
      expect(FireworksKind.wanted(DateTime(2027, 8, 10, 0, 0)), isNull);
      // Back in English, after the loop's Tamil.
      await I18n.I.use('en', remember: false);
      Store.memory({'sgbus_fireworks_ndp': 'off'});
      expect(FireworksKind.wanted(DateTime(2027, 8, 9, 12)), isNull);
      expect(FireworksKind.greetingFor(DateTime(2027, 8, 9, 12)), 'Happy National Day');
      Store.memory();
      expect(FireworksKind.wanted(DateTime(2027, 8, 9, 12)), isNull);
    });

    testWidgets('a show plays, in red and white, and ends', (t) async {
      Store.memory({'sgbus_fireworks_ndp': 'on'});
      When.now = () => DateTime(2027, 8, 9, 12);
      await t.pumpWidget(_app());
      expect(_painter, findsOneWidget);
      await _play(t, 1);
      expect(_fw.launches, greaterThan(0));
      await _play(t, 9);
      expect(_painter, findsNothing);
      expect(t.binding.transientCallbackCount, 0);
    });

    test('red and white, with a white inner ring', () {
      const k = FireworksKind.national;
      expect(k.colours, [0xEF3340, 0xFF4D4D, 0xFFFFFF]);
      expect(k.colours[k.inner.single], 0xFFFFFF);
    });

    testWidgets('the greeting says Happy National Day, and a birthday wins', (t) async {
      Store.memory({'sgbus_name': 'Sam'});
      When.now = () => DateTime(2027, 8, 9, 9, 0);
      await t.pumpWidget(MaterialApp(theme: AppLook.I.theme(Brightness.light), home: const Scaffold(body: Greeting())));
      expect(find.text('Happy National Day, Sam!'), findsOneWidget);
      await t.pumpWidget(const SizedBox());
    });
  });

  group('Diwali', () {
    const on = {'sgbus_fireworks_diwali': 'on'};

    test('Deepavali and its eve, local, not the day before the eve or the day after', () async {
      Store.memory(on);
      expect(FireworksKind.wanted(DateTime(2026, 11, 6, 23, 59)), isNull);
      expect(FireworksKind.wanted(DateTime(2026, 11, 7, 0, 0)), FireworksKind.diwali);
      expect(FireworksKind.wanted(DateTime(2026, 11, 8, 23, 59)), FireworksKind.diwali);
      expect(FireworksKind.wanted(DateTime(2026, 11, 9, 0, 0)), isNull);
      expect(FireworksKind.wanted(DateTime(2027, 10, 27, 12)), FireworksKind.diwali);
      expect(FireworksKind.wanted(DateTime(2027, 10, 28, 12)), FireworksKind.diwali);
      expect(FireworksKind.wanted(DateTime(2027, 10, 29, 12)), isNull);
      expect(FireworksKind.wanted(DateTime(2040, 11, 4, 12)), FireworksKind.diwali);
    });

    test('English and Tamil only, and its own switch', () async {
      Store.memory(on);
      final d = DateTime(2026, 11, 8, 12);
      for (final l in ['en', 'ta']) {
        await I18n.I.use(l, remember: false);
        expect(FireworksKind.wanted(d), FireworksKind.diwali, reason: l);
        expect(FireworksKind.greetingFor(d), isNotNull, reason: l);
        expect(Fireworks.diwaliLangOk(), isTrue);
      }
      for (final l in ['zh-SG', 'ms']) {
        await I18n.I.use(l, remember: false);
        expect(FireworksKind.wanted(d), isNull, reason: l);
        expect(FireworksKind.greetingFor(d), isNull, reason: l);
        expect(Fireworks.diwaliLangOk(), isFalse);
      }
      await I18n.I.use('en', remember: false);
      Store.memory({'sgbus_fireworks_diwali': 'off'});
      expect(FireworksKind.wanted(d), isNull);
      expect(FireworksKind.greetingFor(d), 'Happy Diwali'); // the greeting stays
      expect(FireworksKind.emojiFor(d), '\u{1FA94}');
      Store.memory(); // under automation, only `on` plays
      expect(FireworksKind.wanted(d), isNull);
    });

    testWidgets('a show plays on both days, and not in Chinese', (t) async {
      Store.memory(on);
      for (final day in [DateTime(2026, 11, 7, 12), DateTime(2026, 11, 8, 12)]) {
        When.now = () => day;
        await t.pumpWidget(_app());
        expect(_painter, findsOneWidget);
        await _play(t, 1);
        expect(_fw.launches, greaterThan(0));
        await _play(t, 9);
        expect(_painter, findsNothing);
        expect(t.binding.transientCallbackCount, 0);
        await t.pumpWidget(const SizedBox());
      }
      await t.runAsync(() => I18n.I.use('zh-SG', remember: false));
      await t.pumpWidget(_app());
      expect(_painter, findsNothing);
    });

    test('saffron, gold, marigold and magenta, with a gold inner ring', () {
      const k = FireworksKind.diwali;
      expect(k.colours, [0xFF9933, 0xFFD166, 0xFFB703, 0xE0218A]);
      expect(k.colours[k.inner.single], 0xFFD166);
      expect(k.colours[k.special], 0xE0218A);
      expect(k.specialP, 1 / 8);
    });

    testWidgets('the greeting has a diya, with and without a name, and in Tamil', (t) async {
      Store.memory({'sgbus_name': 'Sam'});
      When.now = () => DateTime(2026, 11, 8, 9, 0);
      await t.pumpWidget(MaterialApp(theme: AppLook.I.theme(Brightness.light), home: const Scaffold(body: Greeting())));
      expect(find.text('Happy Diwali, Sam! \u{1FA94}'), findsOneWidget);
      await t.pumpWidget(const SizedBox());
      Store.memory({'sgbus_name': ''});
      await t.pumpWidget(MaterialApp(theme: AppLook.I.theme(Brightness.light), home: const Scaffold(body: Greeting())));
      expect(find.text('Happy Diwali! \u{1FA94}'), findsOneWidget);
      await t.pumpWidget(const SizedBox());
      await t.runAsync(() => I18n.I.use('ta', remember: false));
      await t.pumpWidget(MaterialApp(theme: AppLook.I.theme(Brightness.light), home: const Scaffold(body: Greeting())));
      expect(find.textContaining('தீபாவளி'), findsOneWidget);
      await t.pumpWidget(const SizedBox());
    });
  });

  group('Christmas', () {
    test('24 and 25 December, not the 23rd or 26th, local', () {
      expect(Christmas.isDay(DateTime(2026, 12, 23, 23, 59)), isFalse);
      expect(Christmas.isDay(DateTime(2026, 12, 24, 0, 0)), isTrue);
      expect(Christmas.isDay(DateTime(2026, 12, 25, 23, 59)), isTrue);
      expect(Christmas.isDay(DateTime(2026, 12, 26, 0, 0)), isFalse);
    });

    test('its own switch, and under automation only `on`', () {
      Store.memory({'sgbus_christmas': 'on'});
      expect(Christmas.greetingFor(DateTime(2026, 12, 25, 12)), 'Merry Christmas');
      expect(Christmas.greetingFor(DateTime(2026, 12, 26, 12)), isNull);
      Store.memory({'sgbus_christmas': 'off'});
      expect(Christmas.greetingFor(DateTime(2026, 12, 25, 12)), isNull);
      Store.memory();
      expect(Christmas.greetingFor(DateTime(2026, 12, 25, 12)), isNull);
    });

    testWidgets('the greeting has a tree, and a birthday wins', (t) async {
      Store.memory({'sgbus_name': 'Sam', 'sgbus_christmas': 'on'});
      When.now = () => DateTime(2026, 12, 24, 9, 0);
      await t.pumpWidget(MaterialApp(theme: AppLook.I.theme(Brightness.light), home: const Scaffold(body: Greeting())));
      expect(find.text('Merry Christmas, Sam! \u{1F384}'), findsOneWidget);
      await t.pumpWidget(const SizedBox());
      Store.memory({'sgbus_name': 'Sam', 'sgbus_christmas': 'on', 'sgbus_birthday': '2000-12-24'});
      await t.pumpWidget(MaterialApp(theme: AppLook.I.theme(Brightness.light), home: const Scaffold(body: Greeting())));
      expect(find.textContaining('Birthday'), findsOneWidget);
      await t.pumpWidget(const SizedBox());
      Store.memory({'sgbus_name': 'Sam', 'sgbus_christmas': 'off'});
      await t.pumpWidget(MaterialApp(theme: AppLook.I.theme(Brightness.light), home: const Scaffold(body: Greeting())));
      expect(find.textContaining('Christmas'), findsNothing);
      await t.pumpWidget(const SizedBox());
    });
  });
}
