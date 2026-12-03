// The reminder to share your trip stats (ShareTip, features/misc/extras.dart; the site's
// js/share-tip.js, checked by scripts/share-tip-test.cjs): once, with a trip in Your trips, that
// page on and a way to share; a window with Close then Bring me there; and Bring me there's guide
// (Tours.guide): the Your trips button lit, then Your trips with Share my stats lit, whose button
// shares the picture.
import 'package:material_ui/material_ui.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sgbus_timings/app/nav.dart';
import 'package:sgbus_timings/app/pages.dart';
import 'package:sgbus_timings/data/store.dart';
import 'package:sgbus_timings/features/misc/extras.dart';
import 'package:sgbus_timings/features/tour/tour.dart';
import 'package:sgbus_timings/features/trips/trip.dart';
import 'package:sgbus_timings/features/trips/trips_page.dart';
import 'package:sgbus_timings/native/native_bridge.dart';
import 'package:sgbus_timings/theme/theme.dart';

final _now = DateTime.now().millisecondsSinceEpoch;
final _trips = [
  {
    'id': 'trip-aaaaaaaa', 'startedAt': _now - 86400000, 'endedAt': _now - 86400000 + 40 * 60000, 'title': 'Trip',
    'from': {'label': 'A', 'lat': 1.30, 'lng': 103.77}, 'to': {'label': 'B', 'lat': 1.31, 'lng': 103.78}, 'arrived': true, 'walkMin': 8,
    'legs': [
      {'kind': 'bus', 'route': '151', 'op': 'SBST', 'from': 'x', 'to': 'y', 'waitMin': 5, 'rideMin': 12, 'waitMeasured': true, 'rideMeasured': true, 'done': true},
    ],
  },
];

/// What the app asked the phone to share.
final _shared = <String>[];

void _phone() {
  _shared.clear();
  Native.fake(const ['shareimage'], (plugin, method, options) async {
    if (method == 'shareImage') _shared.add('${options?['name'] ?? 'image'}');
    return <String, dynamic>{};
  });
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  tearDown(() {
    Native.fake(const [], null);
    AppNav.page.value = 'glance';
  });

  group('when', () {
    test('with a trip, Your trips on and a way to share: due, until offered', () {
      _phone();
      Store.memory({Trip.tripsKey: '[]'});
      expect(ShareTip.due, isFalse, reason: 'no trips');
      Store.I.putJson(Trip.tripsKey, _trips);
      expect(ShareTip.due, isTrue);
      Pages.setOn('trips', false);
      expect(ShareTip.due, isFalse, reason: 'Your trips switched off');
      Pages.setOn('trips', true);
      Store.I.put(ShareTip.key, '1');
      expect(ShareTip.due, isFalse, reason: 'already offered');
    });

    test('nowhere to share it: not due', () {
      Native.fake(const [], null);
      Store.memory({});
      Store.I.putJson(Trip.tripsKey, _trips);
      expect(ShareTip.due, isFalse);
    });
  });

  // The app with its Your trips button beside the page: the Edge Tray's (tray.page.trips), or a wide
  // desktop window's rail's (rail.page.trips).
  Future<void> pumpApp(WidgetTester t, String button) async {
    t.view.physicalSize = const Size(420, 900);
    t.view.devicePixelRatio = 1;
    addTearDown(t.view.reset);
    await t.pumpWidget(MaterialApp(
      navigatorKey: AppNav.navigatorKey,
      theme: AppLook.I.theme(Brightness.light),
      home: Scaffold(
        body: ValueListenableBuilder<String>(
          valueListenable: AppNav.page,
          builder: (_, page, _) => Row(children: [
            Expanded(child: page == 'trips' ? const TripsPage() : const Center(child: Text('Glance'))),
            Column(children: [
              TourTarget(id: button, child: IconButton(icon: const Icon(Icons.bar_chart), onPressed: () => AppNav.showPage('trips'))),
            ]),
          ]),
        ),
      ),
    ));
  }

  testWidgets('a wide desktop window: the rail\'s Your trips button, then Share my stats', (t) async {
    _phone();
    Store.memory({});
    Store.I.putJson(Trip.tripsKey, _trips);
    await pumpApp(t, 'rail.page.trips');
    ShareTip.bringMeThere();
    await t.pump(const Duration(milliseconds: 100));
    await t.pumpAndSettle();
    expect(find.text('Your trips are here, on the left.'), findsOneWidget);
    expect(find.text('Your trips are here, in the Edge Tray.'), findsNothing);
    expect(find.text('1 / 2'), findsOneWidget, reason: 'the Edge Tray\'s step left out of the count');
    await t.tap(find.text('Next'));
    for (var i = 0; i < 8; i++) {
      await t.pump(const Duration(milliseconds: 300));
    }
    await t.pumpAndSettle();
    expect(find.textContaining('Share my stats makes a picture'), findsOneWidget);
    expect(find.text('2 / 2'), findsOneWidget);
    // Put away, so the next test can start its own.
    AppNav.nav!.pop();
    await t.pumpAndSettle();
    expect(Tours.running, isFalse);
  });

  testWidgets('the window, then Bring me there to Share my stats, which shares it', (t) async {
    _phone();
    Store.memory({});
    Store.I.putJson(Trip.tripsKey, _trips);
    await pumpApp(t, 'tray.page.trips');

    expect(ShareTip.show(), isTrue);
    await t.pumpAndSettle();
    expect(Store.I.get(ShareTip.key), isNotNull, reason: 'kept as offered');
    expect(find.text('Share your trip stats'), findsOneWidget);
    final close = t.getTopLeft(find.byKey(const ValueKey('shareTip.close')));
    final go = t.getTopLeft(find.byKey(const ValueKey('shareTip.go')));
    // Side by side, or stacked where the test font's too wide for that.
    expect(close.dy < go.dy || (close.dy == go.dy && close.dx < go.dx), isTrue, reason: 'Close, then Bring me there');
    expect(find.text('Bring me there'), findsOneWidget);

    await t.tap(find.byKey(const ValueKey('shareTip.go')));
    await t.pump(const Duration(milliseconds: 400));
    await t.pumpAndSettle();
    expect(find.text('Your trips are here, in the Edge Tray.'), findsOneWidget);
    expect(find.text('1 / 2'), findsOneWidget);
    expect(AppNav.page.value, 'glance');

    await t.tap(find.text('Next'));
    for (var i = 0; i < 8; i++) {
      await t.pump(const Duration(milliseconds: 300));
    }
    await t.pumpAndSettle();
    expect(AppNav.page.value, 'trips', reason: 'Your trips opened');
    expect(find.textContaining('Share my stats makes a picture'), findsOneWidget, reason: 'the overlay stayed up as the page changed');
    expect(find.text('2 / 2'), findsOneWidget);
    // Lit: the share button's in view.
    final button = t.getRect(find.byKey(const ValueKey('trips.shareStats')));
    expect(button.top, greaterThanOrEqualTo(0));
    expect(button.bottom, lessThanOrEqualTo(900));
    // The card's own button says Share my stats, and shares the picture.
    final share = find.widgetWithText(FilledButton, 'Share my stats').last;
    await t.runAsync(() async {
      await t.tap(share);
      for (var i = 0; i < 40 && _shared.isEmpty; i++) {
        await Future<void>.delayed(const Duration(milliseconds: 100));
        await t.pump();
      }
    });
    await t.pumpAndSettle();
    expect(_shared, isNotEmpty, reason: 'the picture shared');
    expect(find.textContaining('Share my stats makes a picture'), findsNothing, reason: 'the guide ended');
    expect(Tours.running, isFalse);
  });

  testWidgets('Close: no guide', (t) async {
    _phone();
    Store.memory({});
    Store.I.putJson(Trip.tripsKey, _trips);
    await t.pumpWidget(MaterialApp(navigatorKey: AppNav.navigatorKey, theme: AppLook.I.theme(Brightness.light), home: const Scaffold()));
    expect(ShareTip.show(), isTrue);
    await t.pumpAndSettle();
    await t.tap(find.byKey(const ValueKey('shareTip.close')));
    await t.pump(const Duration(milliseconds: 400));
    await t.pumpAndSettle();
    expect(find.text('Share your trip stats'), findsNothing);
    expect(Tours.running, isFalse);
    expect(ShareTip.due, isFalse);
  });
}
