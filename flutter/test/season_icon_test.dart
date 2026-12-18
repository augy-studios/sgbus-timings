// The seasonal app icon (lib/widgets/season_icon.dart, docs/season-icon-spec.md): which icon on
// each day, the switch, the language gate, and the icon beside the greeting.
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:sgbus_timings/data/store.dart';
import 'package:sgbus_timings/data/when.dart';
import 'package:sgbus_timings/features/timings/greeting.dart';
import 'package:sgbus_timings/i18n/i18n.dart';
import 'package:sgbus_timings/theme/theme.dart';
import 'package:sgbus_timings/widgets/season_icon.dart';

// Under automation the snow and the fireworks count as off unless set to `on`.
const _on = {
  'sgbus_snow': 'on',
  'sgbus_fireworks': 'on',
  'sgbus_fireworks_lny': 'on',
  'sgbus_fireworks_ndp': 'on',
  'sgbus_fireworks_diwali': 'on',
  'sgbus_christmas': 'on',
};

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  final realNow = When.now;
  tearDown(() async {
    When.now = realNow;
    await I18n.I.use('en', remember: false);
  });

  // Midday, the same day in Singapore and on the test machine.
  SeasonIconKind? kind(int y, int m, int d, [Map<String, String> s = _on]) {
    Store.memory(s);
    return SeasonIcon.kindFor(DateTime(y, m, d, 12));
  }

  test('snow from 1 December to New Year\'s Day', () {
    expect(kind(2026, 12, 15), SeasonIconKind.snow);
    expect(kind(2026, 12, 1), SeasonIconKind.snow);
    expect(kind(2026, 11, 30), isNull);
  });

  test('New Year\'s Day wears the fireworks, or the snow with them off', () {
    expect(kind(2027, 1, 1), SeasonIconKind.newyear);
    expect(kind(2027, 1, 1, {..._on, 'sgbus_fireworks': 'off'}), SeasonIconKind.snow);
    expect(kind(2027, 1, 2), isNull);
  });

  test('Lunar New Year only in English or Chinese', () async {
    expect(kind(2027, 2, 6), SeasonIconKind.lunar);
    expect(kind(2027, 2, 7), SeasonIconKind.lunar);
    expect(kind(2027, 2, 8), isNull);
    await I18n.I.use('zh-SG', remember: false);
    expect(kind(2027, 2, 6), SeasonIconKind.lunar);
    await I18n.I.use('ms', remember: false);
    expect(kind(2027, 2, 6), isNull);
    expect(kind(2027, 2, 6, {..._on, 'sgbus_fireworks_lny': 'off'}), isNull);
  });

  test('National Day, and a usual day', () {
    expect(kind(2027, 8, 9), SeasonIconKind.national);
    expect(kind(2027, 8, 9, {..._on, 'sgbus_fireworks_ndp': 'off'}), isNull);
    expect(kind(2027, 5, 20), isNull);
  });

  test('Deepavali and its eve only in English or Tamil', () async {
    expect(kind(2026, 11, 7), SeasonIconKind.diwali);
    expect(kind(2026, 11, 8), SeasonIconKind.diwali);
    expect(kind(2026, 11, 9), isNull);
    expect(kind(2026, 11, 6), isNull);
    expect(kind(2026, 11, 8, {..._on, 'sgbus_fireworks_diwali': 'off'}), isNull);
    await I18n.I.use('ta', remember: false);
    expect(kind(2026, 11, 8), SeasonIconKind.diwali);
    await I18n.I.use('zh-SG', remember: false);
    expect(kind(2026, 11, 8), isNull);
    await I18n.I.use('ms', remember: false);
    expect(kind(2026, 11, 8), isNull);
  });

  test('Christmas Eve and Day, then the snow', () async {
    expect(kind(2026, 12, 23), SeasonIconKind.snow);
    expect(kind(2026, 12, 24), SeasonIconKind.christmas);
    expect(kind(2026, 12, 25), SeasonIconKind.christmas);
    expect(kind(2026, 12, 26), SeasonIconKind.snow);
    // The switch off: snow's icon while it snows, else the usual one.
    expect(kind(2026, 12, 25, {..._on, 'sgbus_christmas': 'off'}), SeasonIconKind.snow);
    expect(kind(2026, 12, 25, {..._on, 'sgbus_christmas': 'off', 'sgbus_snow': 'off'}), isNull);
    // Christmas has no language gate.
    for (final l in ['zh-SG', 'ms', 'ta']) {
      await I18n.I.use(l, remember: false);
      expect(kind(2026, 12, 24), SeasonIconKind.christmas, reason: l);
    }
    // Under automation without `on` it's off.
    expect(kind(2026, 12, 25, {'sgbus_snow': 'on'}), SeasonIconKind.snow);
    expect(kind(2026, 12, 25, {..._on, 'sgbus_season_icon': 'off'}), isNull);
  });

  test('the switch off, snow off, and under automation without `on`', () {
    expect(kind(2026, 12, 15, {..._on, 'sgbus_season_icon': 'off'}), isNull);
    expect(kind(2027, 8, 9, {..._on, 'sgbus_season_icon': 'off'}), isNull);
    expect(kind(2026, 12, 15, {..._on, 'sgbus_snow': 'off'}), isNull);
    expect(kind(2026, 12, 15, const {}), isNull);
  });

  test('the asset', () {
    Store.memory(_on);
    expect(SeasonIcon.asset(DateTime(2026, 12, 15, 12)), 'assets/season/snow.png');
    expect(SeasonIcon.asset(DateTime(2027, 8, 9, 12)), 'assets/season/national.png');
    expect(SeasonIcon.asset(DateTime(2026, 11, 8, 12)), 'assets/season/diwali.png');
    expect(SeasonIcon.asset(DateTime(2026, 12, 25, 12)), 'assets/season/christmas.png');
    expect(SeasonIcon.asset(DateTime(2027, 5, 20, 12)), 'assets/desktop/icon.png');
  });

  Future<String> greetingAsset(WidgetTester t) async {
    await t.pumpWidget(MaterialApp(theme: AppLook.I.theme(Brightness.light), home: const Scaffold(body: Greeting())));
    final img = t.widget<Image>(find.byKey(const Key('greeting.icon')));
    return (img.image as AssetImage).assetName;
  }

  testWidgets('the greeting\'s icon follows the season and the switch', (t) async {
    Store.memory(_on);
    When.now = () => DateTime(2026, 12, 15, 12);
    expect(await greetingAsset(t), 'assets/season/snow.png');
    Store.I.put('sgbus_season_icon', 'off');
    await t.pump();
    expect((t.widget<Image>(find.byKey(const Key('greeting.icon'))).image as AssetImage).assetName, 'assets/desktop/icon.png');
  });

  testWidgets('the greeting\'s icon is the usual one on a usual day', (t) async {
    Store.memory(_on);
    When.now = () => DateTime(2027, 5, 20, 12);
    expect(await greetingAsset(t), 'assets/desktop/icon.png');
  });
}
