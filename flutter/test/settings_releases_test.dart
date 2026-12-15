// "New versions of the app" in Settings' Trips and alerts: the same switch as Service alerts' (the
// phone's updater, or the desktop's own), asked of and set through the bridge's releases and
// setReleases, and not offered where the app has no such switch.
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:sgbus_timings/data/store.dart';
import 'package:sgbus_timings/features/alerts/alerts.dart';
import 'package:sgbus_timings/features/settings/settings_screen.dart';
import 'package:sgbus_timings/native/native_bridge.dart';
import 'package:sgbus_timings/theme/theme.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  var on = true;
  final calls = <String>[];

  void fake(List<String> features, {String permission = 'granted'}) => Native.fake(features, (plugin, method, options) async {
        calls.add('$plugin.$method');
        switch ('$plugin.$method') {
          case 'SgBus.releases':
            return {'on': on};
          case 'SgBus.setReleases':
            on = options?['on'] == true;
            return {'on': on};
          case 'PushNotifications.checkPermissions':
          case 'PushNotifications.requestPermissions':
            return {'receive': permission};
        }
        return <String, dynamic>{};
      });

  setUp(() {
    Store.memory({});
    on = true;
    calls.clear();
  });
  tearDown(() => Native.fake(const [], null));

  Future<void> open(WidgetTester t) async {
    t.view.physicalSize = const Size(800, 6000);
    t.view.devicePixelRatio = 1;
    addTearDown(t.view.reset);
    await t.pumpWidget(MaterialApp(theme: AppLook.I.theme(Brightness.light), home: Scaffold(body: const SettingsGroup(group: 'trips'))));
    await t.pumpAndSettle();
  }

  Finder offButton() => find.descendant(
        of: find.ancestor(of: find.text('New versions of the app'), matching: find.byType(Column)).first,
        matching: find.text('Off'),
      );

  testWidgets('it shows in Trips and alerts, as set by the updater', (t) async {
    fake(['releases']);
    await open(t);
    expect(find.text('New versions of the app'), findsOneWidget);
    expect(find.textContaining('the moment a new version is out'), findsOneWidget);
  });

  testWidgets('turning it off and on changes the switch Service alerts reads', (t) async {
    fake(['releases']);
    await open(t);
    await t.tap(offButton().first);
    await t.pumpAndSettle();
    expect(on, isFalse);
    expect(await Alerts.releases(), isFalse);
    expect(find.textContaining('the bar at the top still says'), findsOneWidget);
    await Alerts.setReleases(true);
    expect(await Alerts.releases(), isTrue);
  });

  testWidgets('turning it on asks for notifications, and says so when refused', (t) async {
    on = false;
    fake(['releases'], permission: 'denied');
    await open(t);
    expect(find.textContaining('the bar at the top still says'), findsOneWidget);
    await t.tap(find.descendant(of: find.ancestor(of: find.text('New versions of the app'), matching: find.byType(Column)).first, matching: find.text('On')).first);
    await t.pumpAndSettle();
    expect(on, isFalse);
    expect(calls, isNot(contains('SgBus.setReleases')));
    expect(find.textContaining('Notifications are off for SG Bus Timings'), findsOneWidget);
  });

  testWidgets("it isn't offered where the app has no such switch", (t) async {
    fake(const []);
    await open(t);
    expect(find.text('New versions of the app'), findsNothing);
    expect(find.text('Get Off Alert on a trip'), findsOneWidget);
  });
}
