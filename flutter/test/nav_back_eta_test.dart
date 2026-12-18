// Back, in step with the site (main-site/js/nav.js, js/share.js; scripts/nav-back-eta-test.cjs):
//  - a way open in Navigate: Back goes to All ways (AppNav.pageBack, which Android's Back, the
//    desktop's Back and Esc ask before leaving the page), as the All ways button does;
//  - someone's live progress link (/eta/<id>) opens one screen however many times the link comes
//    (bug report ETQ3: "the results are shown twice, need to press back twice").
import 'package:material_ui/material_ui.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sgbus_timings/api/api.dart';
import 'package:sgbus_timings/app/nav.dart';
import 'package:sgbus_timings/data/when.dart';
import 'package:sgbus_timings/features/nav/nav_page.dart';
import 'package:sgbus_timings/features/share/shared.dart';
import 'package:sgbus_timings/theme/theme.dart';

import 'shots/harness.dart';

Widget app(Widget home) => MaterialApp(navigatorKey: AppNav.navigatorKey, theme: AppLook.I.theme(Brightness.light), home: home);

/// A screen's slide in or out, finished (the live view's timers never let pumpAndSettle).
Future<void> settle(WidgetTester t) async {
  for (var i = 0; i < 6; i++) {
    await t.pump(const Duration(milliseconds: 150));
  }
}

void main() {
  setUpAll(loadFonts);

  group('Navigate, a way open', () {
    setUp(() => AppNav.page.value = 'glance');

    testWidgets('Back goes to All ways, then Navigate is left as before', (t) async {
      await t.runAsync(() => stillData(state: {'sgbus_tour': 'done', 'sgbus_first_run': 'done', 'sgbus_first_run_again': '1'}));
      final n = NavState.I;
      n.from = const NavEnd('Bedok Mall', 1.324736, 103.929256);
      n.to = const NavEnd('One Raffles Place', 1.28435, 103.851073);
      n.when = null;
      await t.runAsync(n.run);
      await t.runAsync(() => n.open(n.options[0]));
      await t.pumpWidget(app(onPage('nav', const NavPage())));
      await t.pump(const Duration(milliseconds: 300));
      expect(n.option, isNotNull);
      expect(find.text('All ways'), findsOneWidget, reason: 'a way is open');

      expect(AppNav.pageBack(), isTrue, reason: 'Back steps back inside Navigate');
      await t.pump(const Duration(milliseconds: 300));
      expect(n.option, isNull);
      expect(find.text('All ways'), findsNothing, reason: 'the list of ways shows');

      expect(AppNav.pageBack(), isFalse, reason: 'with the list showing, Back leaves Navigate as before');

      // The button goes the same way.
      await t.runAsync(() => n.open(n.options[0]));
      await t.pump(const Duration(milliseconds: 300));
      await t.tap(find.text('All ways'));
      await t.pump(const Duration(milliseconds: 300));
      expect(n.option, isNull);

      // Another page on show: Navigate's way isn't Back's to close.
      await t.runAsync(() => n.open(n.options[0]));
      AppNav.page.value = 'timings';
      expect(AppNav.pageBack(), isFalse);
      n.option = null;
      await t.pumpWidget(const SizedBox());
      expect(AppNav.pageBacks.containsKey('nav'), isFalse, reason: 'the page takes its Back away with it');
    });
  });

  group('a live progress link', () {
    Future<Object?> Function(String)? real;
    var reads = 0;

    // After stillData, which sets the app's own fake answers.
    void fakeShare() {
      real = Api.fake;
      Api.fake = (path) async {
        if (path.startsWith('share?')) {
          reads++;
          return {
            'kind': 'eta',
            'updatedAt': When.nowMs(),
            'data': {
              'name': 'Sam',
              'to': {'label': 'One Raffles Place', 'lat': 1.2842, 'lng': 103.8513},
              'arriveAt': When.nowMs(),
              'ended': true,
            },
          };
        }
        return real?.call(path);
      };
    }
    tearDown(() => Api.fake = real);

    testWidgets('opens once, however many times it comes, and one Back closes it', (t) async {
      await t.runAsync(() => stillData(state: {'sgbus_tour': 'done', 'sgbus_first_run': 'done', 'sgbus_first_run_again': '1'}));
      fakeShare();
      reads = 0;
      await t.pumpWidget(app(const Scaffold(body: Text('home'))));

      // Handed over twice at once, as the app opens (Android's link and its replay).
      final first = openShared('fhqirftcie');
      final second = openShared('fhqirftcie');
      await t.runAsync(() => Future.wait([first, second]));
      await settle(t);
      expect(find.byType(EtaView), findsOneWidget);
      expect(reads, 1, reason: 'the second is the first\'s: read once');

      // Handed over again once it's open.
      await t.runAsync(() => openShared('fhqirftcie'));
      await settle(t);
      expect(find.byType(EtaView), findsOneWidget);

      // With a screen opened over it, the link brings it back to the front, not a second copy.
      AppNav.nav!.push(MaterialPageRoute<void>(builder: (_) => const Scaffold(body: Text('over'))));
      await settle(t);
      await t.runAsync(() => openShared('fhqirftcie'));
      await settle(t);
      expect(find.text('over'), findsNothing);
      expect(find.byType(EtaView), findsOneWidget);

      // One Back, and it's closed.
      await AppNav.nav!.maybePop();
      await settle(t);
      expect(find.byType(EtaView), findsNothing);
      expect(find.text('home'), findsOneWidget);

      // Closed, the link opens it again.
      await t.runAsync(() => openShared('fhqirftcie'));
      await settle(t);
      expect(find.byType(EtaView), findsOneWidget);
      await AppNav.nav!.maybePop();
      await settle(t);
    });
  });
}
