// Service alerts' Buses filter (docs/alerts-buses-spec.md): the bus messages in LTA's train alerts
// are told from the train ones, Trains no longer lists them, Buses does, with the incidents that
// can stop a bus; a picked chip with an icon shows no tick; and Bus alerts is its own setting.
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:sgbus_timings/api/api.dart';
import 'package:sgbus_timings/data/store.dart';
import 'package:sgbus_timings/features/alerts/alerts.dart';
import 'package:sgbus_timings/theme/theme.dart';

import 'shots/harness.dart';

const _bus =
    '16/12/2026 10:06-Bus services 170 and 170X have been diverted from Woodlands Road. 4 bus stops skipped: BS 46021, BS 46031.';
const _free =
    'Free regular bus services are available between Bedok and Tanah Merah MRT stations.';
const _train =
    '16/12/2026 09:00-Expect delays of about 10 minutes on the North South Line.';

void main() {
  test('a bus message is told from a train one', () {
    expect(Alerts.isBusMessage(_bus), isTrue);
    expect(Alerts.isBusMessage('Svc 36 will skip BS 12345 today.'), isTrue);
    expect(Alerts.isBusMessage('Bus stops at Orchard are closed.'), isTrue);
    expect(
      Alerts.isBusMessage(_free),
      isFalse,
      reason: 'it names MRT stations',
    );
    expect(Alerts.isBusMessage(_train), isFalse);
    expect(Alerts.isBusMessage(''), isFalse);
  });

  test('railValue takes bus messages out, and leaves the rest', () {
    final v = {
      'Status': 1,
      'Message': [
        {'Content': _bus},
        {'Content': _free},
        {'Content': _train},
      ],
    };
    expect((Alerts.railValue(v) as Map)['Message'], [
      {'Content': _free},
      {'Content': _train},
    ]);
    expect(Alerts.busMessages(v), [
      {'Content': _bus},
    ]);
    expect(Alerts.railValue(null), isNull);
  });

  test('Bus alerts default on if the trains were, and anyOn counts it', () {
    Store.memory({
      'sgbus.alertModes':
          '{"train":"all","traffic":"off","newsfeed":"off","lifts":"off"}',
    });
    expect(Alerts.modes()['buses'], 'all');
    Store.memory({
      'sgbus.alertModes':
          '{"train":"off","traffic":"all","newsfeed":"off","lifts":"off"}',
    });
    expect(Alerts.modes()['buses'], 'off');
    Store.memory({
      'sgbus.alertModes': '{"train":"off","buses":"all","traffic":"off","newsfeed":"off","lifts":"off"}',
    });
    expect(Alerts.modes()['buses'], 'all');
    expect(
      Alerts.anyOn({'train': 'off', 'buses': 'all', 'traffic': 'off'}),
      isTrue,
    );
    expect(
      Alerts.anyOn({'train': 'off', 'buses': 'off', 'traffic': 'off'}),
      isFalse,
    );
  });

  group('the page', () {
    Future<void> open(WidgetTester t) async {
      await t.runAsync(
        () => stillData(
          state: {
            'sgbus_tour': 'done',
            'sgbus_first_run': 'done',
            'sgbus_setup': 'done',
          },
        ),
      );
      Api.fake = (path) async => path == 'service-alerts'
          ? {
              'train': {
                'Status': 1,
                'AffectedSegments': [],
                'Message': [
                  {'Content': _bus},
                  {'Content': _train},
                ],
              },
              'traffic': [
                {
                  'type': 'Accident',
                  'message': '(16/12)10:00 Accident on PIE towards Tuas.',
                },
                {
                  'type': 'Roadwork',
                  'message': '(16/12)10:01 Roadworks on Clementi Road.',
                },
              ],
              'lifts': [],
              'fetchedAt': stillAt.millisecondsSinceEpoch,
            }
          : {'items': [], 'sources': {}};
      addTearDown(() => Api.fake = null);
      t.view.physicalSize = const Size(412, 1400);
      t.view.devicePixelRatio = 1;
      addTearDown(t.view.reset);
      await t.pumpWidget(
        MaterialApp(
          theme: AppLook.I.theme(Brightness.light),
          home: const Scaffold(body: AlertsPage()),
        ),
      );
      await settle(t);
    }

    Future<void> pick(WidgetTester t, String id) async {
      await t.ensureVisible(find.byKey(ValueKey('alertsTab:$id')));
      await t.pump();
      await t.tap(find.byKey(ValueKey('alertsTab:$id')));
      await settle(t);
    }

    ChoiceChip chip(WidgetTester t, String id) =>
        t.widget<ChoiceChip>(find.byKey(ValueKey('alertsTab:$id')));

    testWidgets('the tabs in order, and a tick only on All', (t) async {
      await open(t);
      final ids = [
        'all',
        'trains',
        'buses',
        'lifts',
        'roads',
        'newsfeed',
        'notifications',
      ];
      final xs = [
        for (final id in ids)
          t.getTopLeft(find.byKey(ValueKey('alertsTab:$id'))).dx,
      ];
      expect(xs, [...xs]..sort());
      expect(find.byKey(const ValueKey('alertsTab:buses')), findsOneWidget);
      expect(chip(t, 'all').selected, isTrue);
      expect(chip(t, 'all').showCheckmark, isTrue);
      await pick(t, 'buses');
      expect(chip(t, 'buses').selected, isTrue);
      expect(chip(t, 'buses').showCheckmark, isFalse);
    });

    testWidgets('Buses lists the bus message and the blocking incident only', (
      t,
    ) async {
      await open(t);
      await pick(t, 'buses');
      expect(find.textContaining('Bus services 170 and 170X'), findsOneWidget);
      expect(
        find.text('Incidents that can stop or reroute a bus'),
        findsOneWidget,
      );
      expect(find.textContaining('Accident on PIE'), findsOneWidget);
      expect(find.textContaining('Roadworks on Clementi'), findsNothing);
      expect(find.textContaining('North South Line'), findsNothing);
    });

    testWidgets('Trains leaves the bus message out', (t) async {
      await open(t);
      await pick(t, 'trains');
      expect(find.textContaining('North South Line'), findsOneWidget);
      expect(find.textContaining('Bus services 170'), findsNothing);
    });

    testWidgets(
      'All shows the bus message once, with no incident under Buses',
      (t) async {
        await open(t);
        expect(find.textContaining('Bus services 170'), findsOneWidget);
        expect(
          find.text('Incidents that can stop or reroute a bus'),
          findsNothing,
        );
      },
    );

    testWidgets('Notifications has a Bus alerts row, and Traffic alerts', (
      t,
    ) async {
      await open(t);
      await pick(t, 'notifications');
      expect(find.text('Bus alerts'), findsOneWidget);
      expect(find.text('Traffic alerts'), findsOneWidget);
      expect(find.text('Station lifts'), findsWidgets);
    });
  });
}
