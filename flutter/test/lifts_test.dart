// Lifts out of service at stations (lib/data/lifts.dart) as the site's js/lifts.js has them: by a
// station's codes, with what each serves, too old to go by after a while, and drawn on Explorer's card
// and Navigate's train rides (widgets/crowd.dart), a change between two trains said once.
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:sgbus_timings/api/api.dart';
import 'package:sgbus_timings/data/favs.dart';
import 'package:sgbus_timings/data/lifts.dart';
import 'package:sgbus_timings/data/store.dart';
import 'package:sgbus_timings/data/when.dart';
import 'package:sgbus_timings/features/alerts/alerts.dart';
import 'package:sgbus_timings/theme/theme.dart';
import 'package:sgbus_timings/widgets/crowd.dart';

final _now = DateTime.utc(2026, 11, 29, 9);
const _lifts = [
  {'codes': ['DT26'], 'station': 'MacPherson', 'id': 'B2L01', 'desc': 'Exit A street level – concourse'},
  {'codes': ['CC5'], 'station': 'Nicoll Highway', 'id': '', 'desc': 'Platform – concourse'},
];

void main() {
  setUp(() {
    Store.memory();
    When.now = () => _now;
  });
  tearDown(() {
    Api.fake = null;
    When.now = DateTime.now;
    Lifts.take(const []);
  });

  test('reads /api/lifts: the lifts at a station by any of its codes, with what each serves', () async {
    Api.fake = (path) async => path == 'lifts' ? {'at': 1, 'lifts': _lifts} : null;
    await Lifts.load(force: true);
    expect(Lifts.at('CC10/DT26').map((l) => l.text), ['Exit A street level – concourse (lift B2L01)']);
    expect(Lifts.at('CC5').single.text, 'Platform – concourse');
    expect(Lifts.at('NS1'), isEmpty);
    expect(Lifts.countText(2), '2 lifts out of service');
  });

  test('a list too old isn\'t gone by', () {
    Lifts.take(_lifts);
    expect(Lifts.at('CC5'), isNotEmpty);
    When.now = () => _now.add(const Duration(minutes: 40));
    expect(Lifts.all, isNull);
    expect(Lifts.at('CC5'), isEmpty);
  });

  testWidgets('Explorer\'s card and Navigate\'s rides draw them, a change said once', (tester) async {
    Api.fake = (path) async => {'lifts': _lifts};
    Lifts.take(_lifts);
    const first = {'mode': 'train', 'route': 'CC', 'from': {'code': 'CC10/DT26', 'name': 'MacPherson'}, 'to': {'code': 'CC5', 'name': 'Nicoll Highway'}};
    const second = {'mode': 'train', 'route': 'CC', 'from': {'code': 'CC5', 'name': 'Nicoll Highway'}, 'to': {'code': 'CC3', 'name': 'Esplanade'}};
    await tester.pumpWidget(MaterialApp(
      theme: AppLook.I.theme(Brightness.light),
      home: const Scaffold(
        body: SizedBox(
          width: 320,
          child: Column(children: [
            LiftsBox(codes: 'CC10/DT26'),
            LiftsLegNote(leg: first),
            LiftsLegNote(leg: second, prev: first),
          ]),
        ),
      ),
    ));
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
    expect(find.text('1 lift out of service'), findsOneWidget);
    expect(find.text('• Exit A street level – concourse (lift B2L01)'), findsOneWidget);
    expect(find.text('Lift out of service at MacPherson: Exit A street level – concourse (lift B2L01).'), findsOneWidget);
    expect(find.text('Lift out of service at Nicoll Highway: Platform – concourse.'), findsOneWidget, reason: 'the change, on the first ride only');
  });

  testWidgets('Service Alerts: Station lifts, with a filter that says how many, clears and finds none', (tester) async {
    final seven = [
      ..._lifts,
      for (final (name, code) in const [('Boon Keng', 'NE9'), ('Hougang', 'NE14'), ('Kaki Bukit', 'DT28'), ('Marsiling', 'NS8'), ('Tuas West Road', 'EW32')])
        {'codes': [code], 'station': name, 'id': '', 'desc': 'Platform – concourse'},
    ];
    Api.fake = (path) async => path == 'service-alerts'
        ? {'train': {'Status': 1, 'AffectedSegments': [], 'Message': []}, 'traffic': [], 'lifts': seven, 'fetchedAt': _now.millisecondsSinceEpoch}
        : {'notices': [], 'news': []};
    await tester.binding.setSurfaceSize(const Size(420, 2400));
    addTearDown(() => tester.binding.setSurfaceSize(null));
    await tester.pumpWidget(MaterialApp(theme: AppLook.I.theme(Brightness.light), home: const Scaffold(body: AlertsPage())));
    await tester.pumpAndSettle();
    expect(find.text('Station lifts'), findsNWidgets(2), reason: 'the list, and its row in the choices');
    expect(find.text('7 lifts out of service'), findsOneWidget);
    expect(find.byTooltip('Clear'), findsNothing, reason: 'no clear button while empty');
    await tester.enterText(find.byType(TextField).first, 'bukit');
    await tester.pump();
    expect(find.text('Showing 1 of 7'), findsOneWidget);
    expect(find.textContaining('Kaki Bukit DT28'), findsOneWidget);
    expect(find.textContaining('Boon Keng'), findsNothing);
    await tester.enterText(find.byType(TextField).first, 'zzz');
    await tester.pump();
    expect(find.text('No station matches “zzz”.'), findsOneWidget);
    await tester.tap(find.byTooltip('Clear'));
    await tester.pump();
    expect(find.textContaining('Boon Keng'), findsOneWidget);
    expect(find.text('Showing 1 of 7'), findsNothing);
    expect(tester.takeException(), isNull);
  });

  test("Station lifts' My navs' stations: a favourite nav's best way's stations kept, its codes only, and forgotten with it", () {
    const mac = {'label': 'MacPherson', 'lat': 1.32667, 'lng': 103.89};
    const esp = {'label': 'Esplanade', 'lat': 1.29345, 'lng': 103.85546};
    final way = {
      'minutes': 27,
      'legs': [
        {'mode': 'walk'},
        {'mode': 'train', 'route': 'CC', 'from': {'code': 'CC10/DT26'}, 'to': {'code': 'CC5'}},
        {'mode': 'train', 'route': 'CC', 'from': {'code': 'CC5'}, 'to': {'code': 'CC3'}},
      ],
    };
    Alerts.noteNavStations(mac, esp, null, [way]);
    expect(Alerts.liftStations(), isEmpty, reason: 'not a favourite');
    Favs.I.setNavs([{'from': mac, 'to': esp}]);
    Alerts.noteNavStations(mac, esp, null, [{'walkOnly': true, 'legs': []}, way]);
    expect(Alerts.liftStations(), unorderedEquals(['CC10', 'DT26', 'CC5', 'CC3']));
    Favs.I.setNavs([]);
    Alerts.noteNavStations(mac, esp, null, const []);
    expect(Alerts.liftStations(), isEmpty);
    expect(Store.I.map(Alerts.navStationsKey), isEmpty);
  });

  test('Station lifts in the choice: off unless picked, and on its own counts as on', () {
    expect(Alerts.modes()['lifts'], 'off');
    Alerts.storeModes({'train': 'off', 'traffic': 'off', 'newsfeed': 'off', 'lifts': 'mine'});
    expect(Alerts.modes()['lifts'], 'mine');
    expect(Alerts.anyOn(Alerts.modes()), isTrue);
  });
}
