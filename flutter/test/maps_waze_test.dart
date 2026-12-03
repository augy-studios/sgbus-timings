// Directions and driving (the site's script.js MAP_APPS and js/waze.js, checked by
// scripts/maps-waze-test.cjs): Google Maps beside Citymapper, walking to the point itself; and
// driving asks "Drive with Waze?" first, Open Waze opening it there, Stay here carrying on, closed
// doing nothing. And Settings' Help and extras has the privacy policy.
import 'package:material_ui/material_ui.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sgbus_timings/app/links.dart';
import 'package:sgbus_timings/app/nav.dart';
import 'package:sgbus_timings/data/store.dart';
import 'package:sgbus_timings/features/settings/settings_screen.dart';
import 'package:sgbus_timings/native/native_bridge.dart';
import 'package:sgbus_timings/theme/theme.dart';
import 'package:sgbus_timings/widgets/waze.dart';

/// The links the app asked the phone to open.
final _opened = <String>[];

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  setUp(() {
    Store.memory({});
    _opened.clear();
    Native.fake(const [], (plugin, method, options) async {
      if (method == 'openLink') _opened.add('${options?['url']}');
      return <String, dynamic>{};
    });
  });
  tearDown(() => Native.fake(const [], null));

  test('Google Maps: walking, to the point, from where you are or a given start', () {
    expect(Links.googleMaps(1.3247, 103.9297), 'https://www.google.com/maps/dir/?api=1&destination=1.3247%2C103.9297&travelmode=walking');
    expect(Links.googleMaps(1.3247, 103.9297, from: (lat: 1.3, lng: 103.9)), endsWith('&origin=1.3%2C103.9'));
  });

  test('Waze: driving directions to the point', () {
    expect(Links.waze(1.3521, 103.9445), 'https://waze.com/ul?ll=1.3521%2C103.9445&navigate=yes');
  });

  Future<String?> ask(WidgetTester t, String? tap) async {
    await t.pumpWidget(MaterialApp(navigatorKey: AppNav.navigatorKey, theme: AppLook.I.theme(Brightness.light), home: const Scaffold(body: Text('page'))));
    String? got = 'unanswered';
    askWaze(AppNav.context!, lat: 1.3521, lng: 103.9445, place: 'Tampines Mall').then((v) => got = v);
    await t.pumpAndSettle();
    expect(find.text('Drive with Waze?'), findsOneWidget);
    expect(find.textContaining('Tampines Mall'), findsOneWidget);
    if (tap == null) {
      Navigator.of(AppNav.context!).pop();
    } else {
      await t.tap(find.byKey(ValueKey(tap)));
    }
    await t.pumpAndSettle();
    return got;
  }

  testWidgets('Open Waze: opens Waze there', (t) async {
    expect(await ask(t, 'waze.open'), 'waze');
    expect(_opened, [Links.waze(1.3521, 103.9445)]);
  });

  testWidgets('Stay here: nothing opened', (t) async {
    expect(await ask(t, 'waze.stay'), 'stay');
    expect(_opened, isEmpty);
  });

  testWidgets('closed: neither', (t) async {
    expect(await ask(t, null), isNull);
    expect(_opened, isEmpty);
  });

  testWidgets('Settings, Help and extras: the privacy policy, opening its page', (t) async {
    t.view.physicalSize = const Size(412, 2400);
    t.view.devicePixelRatio = 1;
    addTearDown(t.view.reset);
    await t.pumpWidget(MaterialApp(navigatorKey: AppNav.navigatorKey, theme: AppLook.I.theme(Brightness.light), home: const SettingsGroup(group: 'help')));
    await t.pumpAndSettle();
    expect(find.text('Privacy policy'), findsOneWidget);
    await t.tap(find.byKey(const ValueKey('settings.privacy')));
    await t.pumpAndSettle();
    expect(_opened, [privacyUrl]);
    expect(privacyUrl, 'https://sgbus.uwuapps.org/privacy');
  });
}
