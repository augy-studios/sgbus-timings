// "Get off here" on a bus's route (features/timings/bus_screen.dart; Trip.getOffStop in
// features/trips/trip.dart), as on the site (scripts/route-get-off-test.cjs): on a trip, Route
// from here picks out the stop the trip gets off a bus at, for the ride you're on or the next one
// ahead, on both tabs, and scrolls to it. Only if the bus shown stops there after the stop it was
// opened from; never with no trip. Its green on its tint meets WCAG AA in every look.
import 'package:material_ui/material_ui.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sgbus_timings/data/gta6.dart';
import 'package:sgbus_timings/data/location.dart';
import 'package:sgbus_timings/data/network.dart';
import 'package:sgbus_timings/data/stops.dart';
import 'package:sgbus_timings/data/store.dart';
import 'package:sgbus_timings/data/when.dart';
import 'package:sgbus_timings/features/timings/bus_screen.dart';
import 'package:sgbus_timings/features/trips/trip.dart';
import 'package:sgbus_timings/native/native_bridge.dart';
import 'package:sgbus_timings/theme/colours.dart';
import 'package:sgbus_timings/theme/theme.dart';

// Bus 99: 40 stops, 90001 to 90040, there and back. Bus 98 runs 90001 to 90010 only.
String _code(int i) => '${90001 + i}';
final _along = [for (var i = 0; i < 40; i++) _code(i)];
List<double> _at(int i) => [1.30 + i * 0.002, 103.80];
List<String> _times(int n) => List.filled(n, '0600-2300'.padRight(24));

void _network() {
  BusNet.index({
    'services': {
      '99': {'op': 'SBST', 'cat': 'TRUNK', 'dirs': {'1': [_along.first, _along.last], '2': [_along.last, _along.first]}},
      '98': {'op': 'SBST', 'cat': 'TRUNK', 'dirs': {'1': [_along.first, _along[9]]}},
    },
    'runs': {
      '99': {'1': {'stops': _along, 'times': _times(40)}, '2': {'stops': _along.reversed.toList(), 'times': _times(40)}},
      '98': {'1': {'stops': _along.sublist(0, 10), 'times': _times(10)}},
    },
  });
  Stops.useRows([for (var i = 0; i < 40; i++) {'c': _code(i), 'n': 'Stop ${i + 1}', 'r': 'Road', 'la': _at(i)[0], 'lo': _at(i)[1]}]);
}

// A walk to stop `board`, then bus 99 from `board` to `alight`.
List<TripLeg> _legs(int board, int alight) {
  final ride = [for (var k = board; k <= alight; k++) k];
  return [
    TripLeg(kind: 'walk', label: 'Walk', to: _code(board), points: [[1.299, 103.80], _at(board)], names: ['Start', _code(board)], minutes: 2),
    TripLeg(kind: 'bus', label: 'Bus 99', to: _code(alight), points: [for (final k in ride) _at(k)], names: [for (final k in ride) _code(k)], codes: [for (final k in ride) _code(k)], minutes: ride.length.toDouble(), service: '99', board: _code(board), alight: _code(alight)),
  ];
}

Future<void> _startTrip() async {
  Native.available = false;
  Locate.fake = Fix(1.299, 103.80);
  await Trip.I.start(title: 'To Home', legs: _legs(2, 30), to: {'label': 'Home', 'lat': _at(30)[0], 'lng': _at(30)[1]});
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  setUp(() {
    Store.memory({Gta6.key: '{"at":1,"how":"set"}'});
    When.now = () => DateTime.utc(2026, 12, 6, 1);
    _network();
  });
  tearDown(() async {
    await Trip.I.stop();
    When.now = DateTime.now;
  });

  group('Trip.getOffStop', () {
    test('null with no trip', () => expect(Trip.I.getOffStop, isNull));

    test('the bus ride ahead\'s stop, and its bus', () async {
      await _startTrip();
      expect(Trip.I.getOffStop?.code, _code(30));
      expect(Trip.I.getOffStop?.service, '99');
      await Trip.I.stop();
      expect(Trip.I.getOffStop, isNull, reason: 'once the trip ends');
    });
  });

  group('the route', () {
    Future<void> open(WidgetTester t, String no, String from) async {
      t.view.physicalSize = const Size(412, 892) * 3;
      t.view.devicePixelRatio = 3;
      addTearDown(t.view.reset);
      await t.pumpWidget(MaterialApp(theme: AppLook.I.theme(Brightness.light), home: BusScreen(no: no, fromStop: from, onward: true, dir: 1)));
      await t.pumpAndSettle();
    }

    bool inView(WidgetTester t, Finder f) {
      final r = t.getRect(f);
      return r.top >= 0 && r.bottom <= 892;
    }

    testWidgets('with no trip, nothing is picked out', (t) async {
      await open(t, '99', _code(2));
      expect(find.text('Get off here'), findsNothing);
    });

    testWidgets('on a trip: From here picks the stop out, and scrolls to it', (t) async {
      await t.runAsync(_startTrip);
      await open(t, '99', _code(2));
      expect(find.text('Get off here'), findsOneWidget);
      final stop = find.text('Stop 31');
      expect(stop, findsOneWidget);
      expect(inView(t, stop), isTrue, reason: 'scrolled into view');
      expect(find.ancestor(of: find.text('Get off here'), matching: find.byType(Row)).evaluate().any((e) => find.descendant(of: find.byWidget(e.widget), matching: find.text('90031')).evaluate().isNotEmpty), isTrue, reason: 'on the stop where the trip gets off');
    });

    testWidgets('the whole route too, and not the way back', (t) async {
      await t.runAsync(_startTrip);
      await open(t, '99', _code(2));
      // Scrolled down to the stop: back up to the tabs.
      await t.ensureVisible(find.text('Whole route'));
      await t.pumpAndSettle();
      await t.tap(find.text('Whole route'));
      await t.pumpAndSettle();
      expect(find.textContaining('Stop 40 →'), findsOneWidget, reason: 'on the whole route, with its directions');
      expect(find.text('Get off here'), findsOneWidget);
      expect(inView(t, find.text('Get off here')), isTrue);
      // The way back, where the stop comes before here.
      await t.ensureVisible(find.textContaining('Stop 40 →'));
      await t.pumpAndSettle();
      await t.tap(find.textContaining('Stop 40 →'));
      await t.pumpAndSettle();
      expect(find.text('Get off here'), findsNothing);
    });

    testWidgets('opened past the stop, or on a bus that doesn\'t go there: nothing', (t) async {
      await t.runAsync(_startTrip);
      await open(t, '99', _code(35));
      expect(find.text('Get off here'), findsNothing);
      await open(t, '98', _code(2));
      expect(find.text('Get off here'), findsNothing);
    });
  });

  // The green words on their tint, on a card's colour: 4.5:1 in every look.
  final looks = <(String, void Function())>[
    ('Material You', () => Store.memory({Gta6.key: '{"at":1,"how":"set"}'})),
    for (final s in AppLook.swatches)
      ('the UwU Apps theme in ${s.id}', () => Store.memory({AppLook.lookKey: 'usual', AppLook.colorKey: s.id, Gta6.key: '{"at":1,"how":"set"}'})),
    for (final d in DeskStyle.values)
      ('the desktop\'s ${d.name}', () {
        Store.memory({Gta6.key: '{"at":1,"how":"set"}'});
        AppLook.I.deskStyle = d;
        AppLook.I.deskLook = true;
      }),
  ];
  for (final (name, set) in looks) {
    for (final b in Brightness.values) {
      for (final contrast in [false, true]) {
        test('Get off here\'s green: $name, ${b.name}${contrast ? ', high contrast' : ''}', () {
          set();
          final t = AppLook.I.theme(b, contrast: contrast);
          final sg = t.extension<SgColors>()!;
          final on = Color.alphaBlend(sg.ok.withValues(alpha: 0.08), sg.bg);
          expect(Colours.contrast(hexOf(sg.ok), hexOf(on)), greaterThanOrEqualTo(Colours.aa), reason: '${hexOf(sg.ok)} on ${hexOf(on)}');
          AppLook.I.deskStyle = null;
          AppLook.I.deskLook = false;
        });
      }
    }
  }
}
