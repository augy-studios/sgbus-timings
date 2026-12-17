// The privacy policy in the app (features/settings/privacy_screen.dart): the bundled copy is the
// site's page as it is (tool/sync_i18n.dart copies it), every part of it is drawn, Settings'
// Privacy policy opens it in the app rather than handing the site's link to the phone (which
// handed it straight back), and the site's /privacy link opens it too.
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:sgbus_timings/app/links.dart';
import 'package:sgbus_timings/app/nav.dart';
import 'package:sgbus_timings/data/store.dart';
import 'package:sgbus_timings/features/settings/privacy_screen.dart';
import 'package:sgbus_timings/features/settings/settings_screen.dart';
import 'package:sgbus_timings/native/native_bridge.dart';
import 'package:sgbus_timings/theme/theme.dart';

final _opened = <String>[];

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  final site = File('../main-site/privacy.html').readAsStringSync();

  setUp(() {
    Store.memory({});
    _opened.clear();
    Native.fake(const [], (plugin, method, options) async {
      if (method == 'openLink') _opened.add('${options?['url']}');
      return <String, dynamic>{};
    });
    PrivacyScreen.register();
  });
  tearDown(() => Native.fake(const [], null));

  test('the bundled page is the site\'s, as it is (dart run tool/sync_i18n.dart)', () {
    expect(File(privacyAsset).readAsStringSync(), site, reason: 'assets/privacy.html differs from main-site/privacy.html: run `dart run tool/sync_i18n.dart` from flutter/');
    final pubspec = File('pubspec.yaml').readAsStringSync();
    expect(pubspec, contains('- $privacyAsset'));
  });

  test('read: its title, date, sections, lists and tables, and nothing of its <head>', () {
    final page = parsePrivacyHtml(site);
    expect(page.find('h1')!.plain.trim(), 'SG Bus Timings privacy policy');
    expect(page.find('main')!.find('p')!.plain, contains('Last updated:'));
    final ids = [for (final h in page.all('h2')) h.attrs['id']];
    expect(ids, containsAll(['summary', 'device', 'location', 'permissions', 'server', 'others', 'bot', 'keeping', 'security', 'children', 'changes', 'contact']));
    // Every link to a heading on the page has a heading to go to.
    final anchors = [for (final a in page.all('a')) a.attrs['href'] ?? ''].where((h) => h.startsWith('#'));
    expect(anchors, isNotEmpty);
    for (final a in anchors) {
      expect(ids, contains(a.substring(1)), reason: '$a has no heading');
    }
    final tables = page.all('table').toList();
    expect(tables, hasLength(3)); // the Android app, Wear OS, and how long it is kept
    expect(tables[0].all('tr').length, greaterThan(10));
    expect(page.plain, isNot(contains('box-sizing'))); // the <style> left out
    expect(page.plain, isNot(contains('&amp;')));
    expect(page.find('main')!.plain, contains('Cloudflare'));
  });

  test('read: entities, line breaks and void elements', () {
    final page = parsePrivacyHtml('<html><head><title>x</title><style>p{}</style></head><body><main><p>A &amp; B&rsquo;s<br>C <strong>D</strong> <a href="#x">E</a></p><img src="a.png" alt=""><h2 id="x">F</h2></main></body></html>');
    final main = page.find('main')!;
    expect(main.children.where((c) => !c.isText).map((c) => c.tag), ['p', 'img', 'h2']);
    expect(main.find('p')!.plain, 'A & B’s C D E');
    expect(main.find('a')!.attrs['href'], '#x');
  });

  test('the site\'s /privacy opens it in the app, and the command bar knows it\'s the app\'s', () {
    final opened = <String>[];
    AppNav.register('privacy', (_) => opened.add('privacy'));
    expect(Links.open('https://sgbus.uwuapps.org/privacy'), isTrue);
    expect(Links.open('https://sgbus.uwuapps.org/privacy.html'), isTrue);
    expect(opened, ['privacy', 'privacy']);
    expect(Links.appHas(Uri.parse('https://sgbus.uwuapps.org/privacy')), isTrue);
    expect(Links.appHas(Uri.parse('https://sgbus.uwuapps.org/privacy-not')), isFalse);
  });

  Future<void> loaded(WidgetTester t) async {
    for (var i = 0; i < 100 && find.text('SG Bus Timings privacy policy').evaluate().isEmpty; i++) {
      await t.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 50)));
      await t.pump();
    }
    await t.pumpAndSettle();
  }

  testWidgets('Settings, Help and extras: Privacy policy opens the page in the app', (t) async {
    t.view.physicalSize = const Size(412, 2400);
    t.view.devicePixelRatio = 1;
    addTearDown(t.view.reset);
    await t.pumpWidget(MaterialApp(navigatorKey: AppNav.navigatorKey, theme: AppLook.I.theme(Brightness.light), home: const SettingsGroup(group: 'help')));
    await t.pumpAndSettle();
    expect(find.text('Privacy policy'), findsOneWidget);
    await t.tap(find.byKey(const ValueKey('settings.privacy')));
    await t.pumpAndSettle();
    expect(find.byType(PrivacyScreen), findsOneWidget);
    await loaded(t);
    expect(find.text('SG Bus Timings privacy policy'), findsOneWidget);
    expect(find.text('In short'), findsOneWidget);
    expect(find.text('11. Contact'), findsOneWidget);
    expect(_opened, isEmpty, reason: 'nothing handed to the phone');
  });

  testWidgets('a link in the contents scrolls to its section; an email opens outside the app', (t) async {
    t.view.physicalSize = const Size(412, 892);
    t.view.devicePixelRatio = 1;
    addTearDown(t.view.reset);
    await t.pumpWidget(MaterialApp(theme: AppLook.I.theme(Brightness.light), home: const PrivacyScreen()));
    await loaded(t);
    final heading = find.text('4. What reaches our server');
    double top() => t.getTopLeft(heading).dy;
    expect(top(), greaterThan(892));
    // The contents' last entry, scrolled into view and tapped.
    final entry = find.text('What reaches our server');
    await t.ensureVisible(entry);
    await t.pumpAndSettle();
    await t.tapOnText(find.textRange.ofSubstring('What reaches our server', descendentOf: entry).first);
    await t.pumpAndSettle();
    expect(top(), inInclusiveRange(56, 200)); // just under the bar

    await t.drag(find.byKey(const ValueKey('privacy.list')), const Offset(0, -20000));
    await t.pumpAndSettle();
    await t.tapOnText(find.textRange.ofSubstring('augy@augystudios.com').last);
    await t.pumpAndSettle();
    expect(_opened, ['mailto:augy@augystudios.com']);
  });

  testWidgets('dark: drawn without errors', (t) async {
    await t.pumpWidget(MaterialApp(theme: AppLook.I.theme(Brightness.dark), home: const PrivacyScreen()));
    await loaded(t);
    expect(t.takeException(), isNull);
    expect(find.text('7. How long it\'s kept, and deleting it'), findsOneWidget);
  });
}
