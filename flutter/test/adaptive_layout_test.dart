// Tablets, unfolded foldables and Chromebook windows (Google Play's "Adaptive ready" tier): the
// Android app keeps the phone's layout on a phone, either way up, and from 600 dp wide (and 480 dp
// tall) shows the navigation rail, with the list and the detail pane side by side above 840 dp.
// Resizing, folding and unfolding keep what's open, and nothing overflows.
import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sgbus_timings/app/adaptive_frame.dart';
import 'package:sgbus_timings/app/edge_tray.dart';
import 'package:sgbus_timings/app/nav.dart';
import 'package:sgbus_timings/app/shell.dart';
import 'package:sgbus_timings/data/store.dart';
import 'package:sgbus_timings/theme/theme.dart';
import 'package:sgbus_timings/widgets/width_cap.dart';

void main() {
  group('the layout for a window', () {
    test('compact: under 600 dp wide is the phone', () {
      expect(DeskPanes.layoutForWindow(360, 800), DeskLayout.phone);
      expect(DeskPanes.layoutForWindow(599.9, 1000), DeskLayout.phone);
    });
    test('a phone held sideways is short, so it stays the phone', () {
      expect(DeskPanes.layoutForWindow(915, 412), DeskLayout.phone);
      expect(DeskPanes.layoutForWindow(1000, 479), DeskLayout.phone);
    });
    test('medium: 600 to 840 dp is the rail and one pane', () {
      expect(DeskPanes.layoutForWindow(600, 900), DeskLayout.rail);
      expect(DeskPanes.layoutForWindow(800, 1280), DeskLayout.rail);
      expect(DeskPanes.layoutForWindow(840, 700), DeskLayout.rail);
    });
    test('expanded: above 840 dp is split', () {
      expect(DeskPanes.layoutForWindow(841, 800), DeskLayout.split);
      expect(DeskPanes.layoutForWindow(1280, 800), DeskLayout.split);
      expect(DeskPanes.layoutForWindow(1600, 900), DeskLayout.split);
    });
  });

  group('the app in a window', () {
    setUp(() {
      Store.memory({
        'sgbus_tour': 'done',
        'sgbus_first_run': 'done',
        'sgbus_first_run_again': '1',
        'sgbus_start': 'timings',
      });
      AppNav.fromPane = false;
      AppNav.page.value = 'timings';
    });

    /// The shell in the app's frame, as app/app.dart builds it, in a window [w] by [h] dp.
    Future<void> app(WidgetTester t, double w, double h) async {
      t.view.physicalSize = Size(w, h);
      t.view.devicePixelRatio = 1;
      addTearDown(t.view.reset);
      await t.pumpWidget(
        MaterialApp(
          navigatorKey: AppNav.navigatorKey,
          scrollBehavior: const PointerScrollBehavior(),
          theme: AppLook.I.theme(Brightness.light),
          builder: (context, child) => AdaptiveFrame(child: child!),
          home: Shell(
            pages: {
              'timings': () => const _Counter(),
              'favs': () => const Center(child: Text('the favourites')),
            },
          ),
        ),
      );
      await t.pumpAndSettle();
    }

    /// Resizes the window, as a fold, a turn or a drag does.
    Future<void> resize(WidgetTester t, double w, double h) async {
      t.view.physicalSize = Size(w, h);
      await t.pumpAndSettle();
    }

    Future<void> open(
      WidgetTester t,
      String text, {
      String name = 'stop',
      String? address,
    }) async {
      AppNav.push(
        Scaffold(body: Center(child: Text(text))),
        name: name,
        address: address,
      );
      await t.pumpAndSettle();
    }

    testWidgets('phone: the Edge Tray, no rail, as ever', (t) async {
      await app(t, 411, 914);
      expect(find.byType(NavigationRail), findsNothing);
      expect(find.byType(EdgeTray), findsOneWidget);
      expect(
        find.text('Pick a stop or a bus to see its timings here.'),
        findsNothing,
      );
      expect(t.takeException(), isNull);
    });

    testWidgets('phone turned sideways: still the phone', (t) async {
      await app(t, 915, 412);
      expect(find.byType(NavigationRail), findsNothing);
      expect(find.byType(EdgeTray), findsOneWidget);
      expect(t.takeException(), isNull);
    });

    testWidgets(
      'a 7 inch tablet (600x960): the rail, and the page fills the rest',
      (t) async {
        await app(t, 600, 960);
        expect(find.byType(NavigationRail), findsOneWidget);
        expect(find.byType(EdgeTray), findsNothing);
        final rail = t.getRect(find.byType(NavigationRail));
        expect(rail.left, 0);
        final page = t.getRect(find.byType(_Counter));
        expect(
          page.left,
          closeTo(rail.right, 2),
          reason: 'the page starts where the rail ends',
        );
        expect(page.right, 600, reason: 'and fills the window, no letterbox');
        expect(t.takeException(), isNull);
      },
    );

    testWidgets(
      'a 10 inch tablet (1280x800): the rail, the list and the detail pane',
      (t) async {
        await app(t, 1280, 800);
        expect(find.byType(NavigationRail), findsOneWidget);
        expect(
          find.text('Pick a stop or a bus to see its timings here.'),
          findsOneWidget,
        );
        expect(
          find.textContaining('Ctrl+K'),
          findsNothing,
          reason: 'a tablet has no command bar',
        );
        await open(t, 'stop 84009', address: '#84009');
        expect(
          t.getRect(find.byType(_Counter)).center.dx,
          lessThan(500),
          reason: 'the list keeps its pane',
        );
        expect(
          t.getRect(find.text('stop 84009')).center.dx,
          greaterThan(500),
          reason: 'the stop beside it',
        );
        expect(AppNav.nav!.canPop(), isFalse);
        expect(t.takeException(), isNull);
      },
    );

    testWidgets(
      'a foldable opened out (841x700) and a Chromebook window (1600x900) fit',
      (t) async {
        await app(t, 841, 700);
        expect(find.byType(NavigationRail), findsOneWidget);
        expect(t.takeException(), isNull);
        await resize(t, 1600, 900);
        expect(find.byType(NavigationRail), findsOneWidget);
        expect(t.takeException(), isNull);
      },
    );

    testWidgets(
      'the rail picks a page, and Back leaves the detail pane first',
      (t) async {
        await app(t, 1280, 800);
        await t.tap(find.text('Favourites').first);
        await t.pumpAndSettle();
        expect(find.text('the favourites'), findsOneWidget);
        await open(t, 'stop 84009', address: '#84009');
        expect(AppNav.paneShowsScreen, isTrue);
        await t.binding.handlePopRoute();
        await t.pumpAndSettle();
        expect(
          AppNav.paneShowsScreen,
          isFalse,
          reason: 'Back closed the stop, not the app',
        );
        expect(find.text('the favourites'), findsOneWidget);
      },
    );

    testWidgets('Esc closes the screen in the detail pane', (t) async {
      await app(t, 1280, 800);
      await open(t, 'stop 84009', address: '#84009');
      await t.sendKeyEvent(LogicalKeyboardKey.escape);
      await t.pumpAndSettle();
      expect(AppNav.paneShowsScreen, isFalse);
    });

    testWidgets(
      'folding and unfolding keep the page, and the screen moves with the window',
      (t) async {
        await app(t, 1280, 800);
        await t.tap(find.byKey(const Key('count')));
        await t.tap(find.byKey(const Key('count')));
        await t.pumpAndSettle();
        expect(find.text('count 2'), findsOneWidget);
        await open(t, 'stop 84009', address: '#84009');

        await resize(t, 411, 914); // folded
        expect(find.byType(NavigationRail), findsNothing);
        expect(
          find.text('count 2', skipOffstage: false),
          findsOneWidget,
          reason: 'the page kept what was on it',
        );
        expect(
          find.text('stop 84009'),
          findsOneWidget,
          reason: 'the stop moved over the whole window',
        );
        expect(t.takeException(), isNull);

        AppNav.nav!.pop();
        await t.pumpAndSettle();
        await resize(t, 1280, 800); // unfolded
        expect(find.byType(NavigationRail), findsOneWidget);
        expect(find.text('count 2'), findsOneWidget);
        expect(t.takeException(), isNull);
      },
    );

    testWidgets('turning a tablet keeps the page', (t) async {
      await app(t, 800, 1280);
      await t.tap(find.byKey(const Key('count')));
      await resize(t, 1280, 800);
      expect(find.text('count 1'), findsOneWidget);
      await resize(t, 800, 1280);
      expect(find.text('count 1'), findsOneWidget);
      expect(t.takeException(), isNull);
    });

    testWidgets(
      'a text screen is held to 840 dp on a wide window, and the board is not',
      (t) async {
        await app(t, 1600, 900);
        await open(t, 'settings', name: 'settings');
        expect(
          t.getRect(find.byType(Scaffold).last).width,
          lessThanOrEqualTo(screenMaxWidth),
        );
        AppNav.nav!.pop();
        await t.pumpAndSettle();
        await open(t, 'the board', name: 'board', address: '#board/84009');
        expect(
          t.getRect(find.byType(Scaffold).last).width,
          greaterThan(screenMaxWidth),
        );
      },
    );
  });
}

/// A page with something to keep: a counter.
class _Counter extends StatefulWidget {
  const _Counter();
  @override
  State<_Counter> createState() => _CounterState();
}

class _CounterState extends State<_Counter> {
  int _n = 0;
  @override
  Widget build(BuildContext context) => Center(
    child: TextButton(
      key: const Key('count'),
      onPressed: () => setState(() => _n++),
      child: Text('count $_n'),
    ),
  );
}
