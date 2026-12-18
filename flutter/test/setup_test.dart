// Setup's pages (lib/features/setup/setup.dart; docs/setup-spec.md, in step with the site's
// scripts/setup-test.cjs): the steps, what each takes effect as it's picked, Skip and Get started,
// Keep my setup for an updater, the Dynamic Colour row only where the phone has it, and the
// desktop's column and Start when I sign in.
import 'package:material_ui/material_ui.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sgbus_timings/app/edge_tray.dart';
import 'package:sgbus_timings/data/store.dart';
import 'package:sgbus_timings/data/when.dart';
import 'package:sgbus_timings/features/setup/setup.dart';
import 'package:sgbus_timings/features/tour/tour.dart';
import 'package:sgbus_timings/i18n/i18n.dart';
import 'package:sgbus_timings/native/native_bridge.dart';
import 'package:sgbus_timings/theme/theme.dart';

import 'shots/harness.dart';

void main() {
  var ended = 0;

  Future<void> open(WidgetTester t, {Map<String, String> state = const {}, bool used = false, int step = 0, List<String> features = const []}) async {
    await t.runAsync(() => stillData(state: state));
    Native.fake(features, (p, m, o) async => p == 'PushNotifications' ? {'receive': 'prompt'} : null);
    addTearDown(() {
      Native.fake(const [], null);
      Setup.desktop = null;
      Setup.locationAllowed = Setup.askLocation = null;
    });
    ended = 0;
    t.view.physicalSize = const Size(412, 892) * 3;
    t.view.devicePixelRatio = 3;
    addTearDown(t.view.reset);
    await t.pumpWidget(MaterialApp(
      theme: AppLook.I.theme(Brightness.light),
      home: SetupScreen(step: step, hasUsed: used, onEnd: () => ended++),
    ));
    await settle(t);
  }

  Future<void> next(WidgetTester t) async {
    await t.tap(find.byKey(const ValueKey('setup.next')));
    await settle(t);
  }

  testWidgets('someone new starts at step 1, of 6, with the languages', (t) async {
    await open(t);
    expect(find.text('1 / 6'), findsOneWidget);
    expect(find.text('App language'), findsOneWidget);
    for (final l in ['System default', '中文', 'Bahasa Melayu', 'தமிழ்']) {
      expect(find.text(l), findsOneWidget, reason: l);
    }
    // English, and System default's note saying the device's language is it.
    expect(find.text('English'), findsNWidgets(2));
    expect(find.byKey(const ValueKey('setup.back')), findsNothing);
  });

  testWidgets('a language takes effect at once', (t) async {
    await open(t);
    await t.tap(find.text('Bahasa Melayu'));
    // The words are read from the assets, which takes real time.
    await t.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 100)));
    await settle(t);
    expect(Store.I.get('sgbus_lang'), 'ms');
    expect(I18n.I.lang, 'ms');
    await t.tap(find.byWidgetPredicate((w) => w is RadioListTile<String> && w.value == 'system'));
    await settle(t);
    expect(Store.I.get('sgbus_lang'), isNull);
    await I18n.I.use('en', remember: false);
  });

  testWidgets('theme: the mode takes effect, and Dynamic Colour is only where the phone has it', (t) async {
    await open(t, step: 1);
    // After GTA VI's window (14 December): its colour is locked, so not in the list.
    final was = When.now;
    When.now = () => DateTime.utc(2026, 12, 20);
    addTearDown(() => When.now = was);
    expect(find.text('Dynamic Colour'), findsNothing);
    await t.tap(find.text('Dark'));
    await settle(t);
    expect(AppLook.I.modePreference, 'dark');
    // Without it, the brand colours show, and picking one sets it.
    AppLook.I.materialYou = false;
    await settle(t);
    expect(find.text('Brand colour'), findsOneWidget);
    // On a phone, cards in a row to swipe.
    expect(find.byWidgetPredicate((w) => w is Scrollable && w.axis == Axis.horizontal), findsOneWidget);
    await t.ensureVisible(find.byKey(const ValueKey('setup.brand.not-green-2')));
    await t.tap(find.byKey(const ValueKey('setup.brand.not-green-2')));
    await settle(t);
    expect(AppLook.I.swatchId, 'not-green-2');
    // Locked colours aren't shown.
    expect(find.byKey(const ValueKey('setup.brand.gta-6')), findsNothing);
  });

  testWidgets('theme: on desktop the brand colours are a list down the page, not a row to scroll sideways', (t) async {
    await open(t, step: 1, features: ['desktop']);
    final was = When.now;
    When.now = () => DateTime.utc(2026, 12, 20);
    addTearDown(() => When.now = was);
    AppLook.I.materialYou = false;
    await settle(t);
    expect(find.byWidgetPredicate((w) => w is Scrollable && w.axis == Axis.horizontal), findsNothing);
    final a = t.getTopLeft(find.byKey(const ValueKey('setup.brand.classic')));
    final b = t.getTopLeft(find.byKey(const ValueKey('setup.brand.not-green-1')));
    expect(b.dy, greaterThan(a.dy));
    expect(b.dx, a.dx);
    await t.ensureVisible(find.byKey(const ValueKey('setup.brand.not-green-2')));
    await t.tap(find.byKey(const ValueKey('setup.brand.not-green-2')));
    await settle(t);
    expect(AppLook.I.swatchId, 'not-green-2');
    expect(find.byKey(const ValueKey('setup.brand.gta-6')), findsNothing);
  });

  testWidgets('theme: Dynamic Colour on is Material You with the wallpaper’s colours, off the UwU Apps theme', (t) async {
    await open(t, step: 1, features: ['phonecolours']);
    AppLook.I.materialYou = false;
    await settle(t);
    expect(find.text('Dynamic Colour'), findsOneWidget);
    await t.tap(find.byKey(const ValueKey('setup.dynamic')));
    await settle(t);
    expect(AppLook.I.materialYou, isTrue);
    expect(AppLook.I.youColours, 'phone');
    expect(find.text('Brand colour'), findsNothing);
    await t.tap(find.byKey(const ValueKey('setup.dynamic')));
    await settle(t);
    expect(AppLook.I.materialYou, isFalse);
    expect(find.text('Brand colour'), findsOneWidget);
  });

  testWidgets('someone new has Normal picked, and Next through to Get started sets it all', (t) async {
    await open(t);
    Store.I.put('sgbus_first_run', 'ask');
    await next(t);
    await next(t);
    expect(find.text('3 / 6'), findsOneWidget);
    expect(find.text('Keep my setup'), findsNothing);
    await next(t); // Normal applied as it moves on
    expect(EdgeTray.hidden(), containsAll(['coins', 'coffee', 'receive', 'telegram', 'card']));
    expect(find.text('4 / 6'), findsOneWidget);
    expect(find.text('Optional'), findsOneWidget);
    await next(t);
    expect(find.text('Home and Work'), findsOneWidget);
    await next(t);
    expect(find.text('About you'), findsOneWidget);
    expect(find.text('Get started'), findsOneWidget);
    await next(t);
    expect(ended, 1);
    expect(Store.I.get(Setup.key), 'done');
    expect(Store.I.get('sgbus_first_run'), 'done');
    expect(Store.I.get('sgbus_first_run_again'), '1');
    expect(Store.I.get(Setup.stepKey), isNull);
  });

  testWidgets('Simple (Lite) turns the rest off, and a pick changed on Back is not added to the one before', (t) async {
    await open(t, step: 2);
    await t.tap(find.text('Simple (Lite)'));
    await next(t);
    expect(EdgeTray.hidden(), contains('coins'));
    await t.tap(find.byKey(const ValueKey('setup.back')));
    await settle(t);
    await t.tap(find.text('Advanced Super App'));
    await next(t);
    expect(EdgeTray.hidden(), isEmpty);
  });

  testWidgets('Skip ends it at once, keeping what’s picked', (t) async {
    await open(t);
    await t.tap(find.byWidgetPredicate((w) => w is RadioListTile<String> && w.value == 'en'));
    await t.tap(find.text('Skip'));
    await settle(t);
    expect(ended, 1);
    expect(Store.I.get(Setup.key), 'done');
    expect(Store.I.get('sgbus_first_run'), 'done');
    expect(Store.I.get('sgbus_lang'), 'en');
  });

  testWidgets('Back goes to the step before, and the step is kept', (t) async {
    await open(t);
    await next(t);
    expect(Store.I.get(Setup.stepKey), '2');
    await t.tap(find.byKey(const ValueKey('setup.back')));
    await settle(t);
    expect(find.text('1 / 6'), findsOneWidget);
    expect(Store.I.get(Setup.stepKey), '1');
  });

  testWidgets('an updater has Keep my setup picked first, and Next to the end changes nothing', (t) async {
    final before = {
      'sgbus_tour': 'done',
      'sgbus_tray_hide': 'coins',
      'sgbus_pages_off': 'trips',
      AppLook.modeKey: 'dark',
      'sgbus_name': 'Sam',
      'sgbus_home': '{"label":"Bedok Mall","lat":1.3,"lng":103.9}',
    };
    await open(t, state: before, used: true);
    await next(t);
    await next(t);
    expect(find.text('Keep my setup'), findsOneWidget);
    expect(t.widget<RadioGroup<String>>(find.byType(RadioGroup<String>)).groupValue, 'keep');
    expect(find.text('Your pages and Edge Tray buttons as they are now.'), findsOneWidget);
    while (find.text('Get started').evaluate().isEmpty) {
      await next(t);
    }
    expect(find.text('Sam'), findsOneWidget);
    await next(t);
    expect(ended, 1);
    for (final e in before.entries) {
      expect(Store.I.get(e.key), e.value, reason: e.key);
    }
    expect(Store.I.get('sgbus_lang'), isNull);
  });

  testWidgets('permissions: Allow asks, then it’s Allowed; refused, it says so', (t) async {
    var asked = 0;
    Setup.locationAllowed = () async => false;
    Setup.askLocation = () async => ++asked > 1;
    await open(t, step: 3);
    expect(find.text('4 / 6'), findsOneWidget);
    expect(find.text('Location'), findsOneWidget);
    expect(find.text('Notifications'), findsNothing);
    await t.tap(find.text('Allow'));
    await settle(t);
    expect(find.textContaining('Not allowed'), findsOneWidget);
    await t.tap(find.text('Allow'));
    await settle(t);
    expect(find.text('Allowed'), findsOneWidget);
    expect(find.text('Allow'), findsNothing);
  });

  testWidgets('permissions: Notifications where the device has them', (t) async {
    Setup.locationAllowed = () async => true;
    await open(t, step: 3, features: ['notify']);
    expect(find.text('Notifications'), findsOneWidget);
    expect(find.text('Allowed'), findsOneWidget);
    expect(find.text('Allow'), findsOneWidget);
  });

  testWidgets('Home and Work say Not set, and the last step saves the name', (t) async {
    await open(t, step: 4, state: {'sgbus_home': '{"label":"Bedok Mall","lat":1.3,"lng":103.9}'});
    expect(find.text('Bedok Mall'), findsOneWidget);
    expect(find.text('Not set'), findsOneWidget);
    expect(find.text('Change'), findsOneWidget);
    expect(find.text('Set'), findsOneWidget);
    await next(t);
    await t.enterText(find.byKey(const ValueKey('setup.name')), ' Alex ');
    expect(Store.I.get('sgbus_name'), 'Alex');
    expect(find.text('Choose your birthday'), findsOneWidget);
  });

  testWidgets('the desktop: a column about 560 wide, accent colour, and Start when I sign in', (t) async {
    final accent = ValueNotifier(false);
    var login = true;
    Setup.desktop = SetupDesktop(
      systemAccent: accent,
      setSystemAccent: (on) async => accent.value = on,
      startsAtLogin: () async => true,
      setStartAtLogin: (on) async => login = on,
    );
    await open(t, step: 1, features: ['desktop']);
    t.view.physicalSize = const Size(1200, 800);
    t.view.devicePixelRatio = 1;
    await t.pumpWidget(MaterialApp(theme: AppLook.I.theme(Brightness.light), home: SetupScreen(step: 1, hasUsed: false, onEnd: () {})));
    await settle(t);
    expect(t.getTopRight(find.text('Skip')).dx - t.getTopLeft(find.text('2 / 6')).dx, lessThanOrEqualTo(560));
    expect(find.text('Dynamic Colour'), findsNothing);
    await t.tap(find.byKey(const ValueKey('setup.accent')));
    await settle(t);
    expect(accent.value, isTrue);
    expect(find.text('Brand colour'), findsNothing);
    await next(t);
    await next(t);
    expect(find.text('Start when I sign in'), findsOneWidget);
    expect(t.widget<SwitchListTile>(find.byKey(const ValueKey('setup.login'))).value, isTrue);
    await t.tap(find.byKey(const ValueKey('setup.login')));
    await settle(t);
    expect(login, isFalse);
  });

  group('Tours.decide', () {
    test('someone new: setup asked, and not an updater', () {
      Store.memory({});
      Tours.decide();
      expect(Store.I.get('sgbus_first_run'), 'ask');
      expect(Store.I.get(Setup.usedKey), '0');
      expect(Setup.hasUsed, isFalse);
    });

    test('an updater is asked too, once, and has used the app', () {
      Store.memory({'sgbus_first_run': 'done', 'sgbus_tour': 'done', 'sgbus_first_run_again': '1'});
      Tours.decide();
      expect(Store.I.get('sgbus_first_run'), 'ask');
      expect(Setup.hasUsed, isTrue);
      Setup.finish();
      Tours.decide();
      expect(Store.I.get('sgbus_first_run'), 'done');
      expect(Store.I.get(Setup.key), 'done');
    });

    test('someone new who has finished sees Keep my setup on Set up again', () {
      Store.memory({});
      Tours.decide();
      Setup.finish();
      expect(Setup.hasUsed, isTrue);
    });
  });
}
