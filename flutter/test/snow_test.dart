// The snow over the app (lib/widgets/snow.dart, docs/snow-spec.md): its season, its setting, that it
// never takes a tap, and that it stops.
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:sgbus_timings/data/store.dart';
import 'package:sgbus_timings/data/when.dart';
import 'package:sgbus_timings/widgets/snow.dart';

// A moment on Singapore's clock, as the UTC one it is (Singapore is UTC+8).
DateTime sg(int y, int m, int d, int h, int min) => DateTime.utc(y, m, d, h, min).subtract(const Duration(hours: 8));

Finder get _painter => find.byWidgetPredicate((w) => w is CustomPaint && w.painter is SnowPainter);

Widget _app({bool reduce = false, Widget? under}) => MaterialApp(
      builder: (context, child) => MediaQuery(
        data: MediaQuery.of(context).copyWith(disableAnimations: reduce),
        child: Stack(children: [Positioned.fill(child: child!), const Positioned.fill(child: Snow())]),
      ),
      home: Scaffold(body: Center(child: under ?? const SizedBox())),
    );

void main() {
  final realNow = When.now;
  tearDown(() => When.now = realNow);

  test('the season runs 1 December 00:00 to 1 January 23:59, Singapore time', () {
    expect(Snow.inSeason(sg(2026, 11, 30, 23, 59)), isFalse);
    expect(Snow.inSeason(sg(2026, 12, 1, 0, 0)), isTrue);
    expect(Snow.inSeason(sg(2026, 12, 25, 12, 0)), isTrue);
    expect(Snow.inSeason(sg(2027, 1, 1, 23, 59)), isTrue);
    expect(Snow.inSeason(sg(2027, 1, 2, 0, 0)), isFalse);
    expect(Snow.inSeason(sg(2026, 6, 15, 12, 0)), isFalse);
  });

  test('flakes are counted by area, and a third as many with reduce motion', () {
    expect(Snow.countFor(const Size(10, 10)), 12);
    expect(Snow.countFor(const Size(5000, 5000)), 80);
    final phone = Snow.countFor(const Size(400, 900));
    expect(phone, 40);
    expect(Snow.countFor(const Size(400, 900), reduced: true), closeTo(phone / 3, 1));
    expect(Snow.countFor(const Size(400, 900), halved: true), 20);
  });

  testWidgets('under automation, nothing snows without the setting on', (t) async {
    Store.memory();
    When.now = () => sg(2026, 12, 10, 12, 0);
    await t.pumpWidget(_app());
    expect(_painter, findsNothing);
    expect(t.binding.transientCallbackCount, 0);
  });

  testWidgets('with the setting on, in season, it snows; out of season, it does not', (t) async {
    Store.memory({'sgbus_snow': 'on'});
    When.now = () => sg(2026, 6, 10, 12, 0);
    await t.pumpWidget(_app());
    expect(_painter, findsNothing);
    When.now = () => sg(2026, 12, 10, 12, 0);
    await t.pumpWidget(const SizedBox());
    await t.pumpWidget(_app());
    expect(_painter, findsOneWidget);
    await t.pump(const Duration(milliseconds: 100));
    expect((t.widget<CustomPaint>(_painter).painter! as SnowPainter).count, greaterThan(0));
    expect(t.binding.transientCallbackCount, greaterThan(0));
    await t.pumpWidget(const SizedBox());
  });

  testWidgets('turning it off stops it at once, and the ticker with it', (t) async {
    final store = Store.memory({'sgbus_snow': 'on'});
    When.now = () => sg(2026, 12, 10, 12, 0);
    await t.pumpWidget(_app());
    await t.pump(const Duration(milliseconds: 100));
    expect(_painter, findsOneWidget);
    store.put('sgbus_snow', 'off');
    await t.pump(const Duration(milliseconds: 50));
    await t.pump(const Duration(milliseconds: 50));
    expect(_painter, findsNothing);
    expect(t.binding.transientCallbackCount, 0);
    store.put('sgbus_snow', 'on');
    await t.pump(const Duration(milliseconds: 50));
    await t.pump(const Duration(milliseconds: 50));
    expect(_painter, findsOneWidget);
    await t.pumpWidget(const SizedBox());
  });

  testWidgets('taps go straight through it', (t) async {
    Store.memory({'sgbus_snow': 'on'});
    When.now = () => sg(2026, 12, 10, 12, 0);
    var taps = 0;
    await t.pumpWidget(_app(under: ElevatedButton(onPressed: () => taps++, child: const Text('Tap'))));
    await t.pump(const Duration(milliseconds: 100));
    expect(_painter, findsOneWidget);
    await t.tap(find.text('Tap'));
    expect(taps, 1);
    await t.pumpWidget(const SizedBox());
  });

  testWidgets('reduce motion has about a third of the flakes', (t) async {
    Store.memory({'sgbus_snow': 'on'});
    When.now = () => sg(2026, 12, 10, 12, 0);
    t.view.physicalSize = const Size(800, 1800);
    t.view.devicePixelRatio = 2;
    addTearDown(t.view.reset);
    await t.pumpWidget(_app());
    await t.pump(const Duration(milliseconds: 50));
    final full = (t.widget<CustomPaint>(_painter).painter! as SnowPainter).count;
    await t.pumpWidget(const SizedBox());
    await t.pumpWidget(_app(reduce: true));
    await t.pump(const Duration(milliseconds: 50));
    final slow = (t.widget<CustomPaint>(_painter).painter! as SnowPainter).count;
    expect(full, 40);
    expect(slow, closeTo(full / 3, 1));
    await t.pumpWidget(const SizedBox());
  });
}
