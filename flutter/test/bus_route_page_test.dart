// A bus's route page (lib/features/timings/bus_screen.dart): each way's button fits a narrow phone,
// long names going onto a second line, and a bus that isn't there is said in the app's language.
import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:sgbus_timings/app/nav.dart';
import 'package:sgbus_timings/features/timings/bus_screen.dart';
import 'package:sgbus_timings/theme/theme.dart';

import 'shots/harness.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  setUpAll(loadFonts);

  for (final no in ['652', '671', '458', '45', '107M']) {
    testWidgets('bus $no\'s ways fit a 360-wide phone', (t) async {
      t.view.devicePixelRatio = 1;
      t.view.physicalSize = const Size(360, 892);
      addTearDown(t.view.reset);
      await t.runAsync(() => stillData());
      await t.pumpWidget(MaterialApp(theme: AppLook.I.theme(Brightness.light), home: BusScreen(no: no)));
      await t.pump();
      expect(t.takeException(), isNull);
    });
  }

  testWidgets('no such bus, said in Malay', (t) async {
    await t.runAsync(() => stillData(lang: 'ms'));
    await t.pumpWidget(MaterialApp(navigatorKey: AppNav.navigatorKey, scaffoldMessengerKey: AppNav.messengerKey, home: const Scaffold()));
    await t.runAsync(() => BusScreen.open('999Z'));
    await t.pump();
    final words = jsonDecode(File('assets/i18n/ms.json').readAsStringSync()) as Map;
    expect(find.text('${words['route.noBus']}'.replaceAll('{no}', '999Z')), findsOneWidget);
  });
}
