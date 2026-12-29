// A bus's route on Explorer (lib/features/map/map_route.dart, live_map.dart, map_card.dart), as the
// site's js/map-route.js (scripts/map-route-test.cjs checks the same there): the way and its road,
// the buses found through a few stops' arrivals, the rounds and when they stop, and picking one by
// its number, by a pill on a stop's card, from the bus's own route and by a link.
import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:math' as math;

import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:maplibre_gl/maplibre_gl.dart' show CameraPosition, CameraUpdate, LatLng;
// ignore: depend_on_referenced_packages
import 'package:maplibre_gl_platform_interface/maplibre_gl_platform_interface.dart' show MapLibrePlatform;
import 'package:material_ui/material_ui.dart';
import 'package:sgbus_timings/api/api.dart';
import 'package:sgbus_timings/api/net.dart';
import 'package:sgbus_timings/app/links.dart';
import 'package:sgbus_timings/app/nav.dart';
import 'package:sgbus_timings/data/arrivals.dart';
import 'package:sgbus_timings/data/campus.dart';
import 'package:sgbus_timings/data/crowd.dart';
import 'package:sgbus_timings/data/geo.dart';
import 'package:sgbus_timings/data/network.dart';
import 'package:sgbus_timings/data/stations.dart';
import 'package:sgbus_timings/data/when.dart';
import 'package:sgbus_timings/features/map/live_map.dart';
import 'package:sgbus_timings/features/map/map_card.dart';
import 'package:sgbus_timings/features/map/map_marks.dart';
import 'package:sgbus_timings/features/map/map_route.dart';
import 'package:sgbus_timings/features/timings/bus_screen.dart';
import 'package:sgbus_timings/i18n/i18n.dart';
import 'package:sgbus_timings/theme/theme.dart';

import 'shots/harness.dart';

/// A made-up bus `i` stops along its way (2.5 is halfway from the third to the fourth), at 250 m a
/// minute.
class _B {
  _B(this.no, this.dir, this.i, {this.load = 'SEA', this.gps = true});
  final String no;
  final int dir;
  double i;
  final String load;
  final bool gps;
}

List<_B> _fleet = [];
List<String> _asked = [];
int _open = 0, _most = 0;
bool Function(int n)? _fail;
Completer<void>? _hold;

List<double> _placeOf(_B b) {
  final run = BusNet.runStops(b.no, b.dir);
  final a = BusNet.coordOf(run[b.i.floor()])!, c = BusNet.coordOf(run[(b.i.floor() + 1).clamp(0, run.length - 1)])!, f = b.i % 1;
  return [a[0] + (c[0] - a[0]) * f, a[1] + (c[1] - a[1]) * f];
}

double _along(String no, int dir, double i) {
  final p = [for (final c in BusNet.runStops(no, dir)) BusNet.coordOf(c)!];
  var m = 0.0;
  for (var k = 0; k < i; k++) {
    m += metresAB(p[k], p[k + 1]) * (i - k).clamp(0, 1);
  }
  return m;
}

/// As LTA answers: the next three buses at a stop, both ways' at one both share, and at the end of
/// a way only the buses leaving it.
Map<String, dynamic> _arrivals(String stop, String no) {
  final list = <Map<String, dynamic>>[];
  for (final b in _fleet.where((x) => x.no == no)) {
    final run = BusNet.runStops(no, b.dir);
    final at = run.indexOf(stop);
    if (at < 0 || at <= b.i || (at == run.length - 1 && !MapRoute.isLoop(no))) continue;
    final p = _placeOf(b);
    list.add({
      'eta_ms': ((_along(no, b.dir, at.toDouble()) - _along(no, b.dir, b.i)) / 250 * 60000).round(),
      'load': b.load,
      'lat': b.gps ? p[0] : null,
      'lng': b.gps ? p[1] : null,
      'rough': !b.gps,
      'dest': run.last,
      'visit': 1,
    });
  }
  list.sort((x, y) => (x['eta_ms'] as int).compareTo(y['eta_ms'] as int));
  Map<String, dynamic>? n(int i) => i < list.length ? list[i] : null;
  return {
    'busStopCode': stop,
    'services': [if (list.isNotEmpty) {'serviceNo': no, 'next': n(0), 'next2': n(1), 'next3': n(2)}],
  };
}

Future<List<Bus?>> _ask(String no, String code) async => [for (final s in Arrivals.from(_arrivals(code, no), code).services) ...s.buses];

/// The API as the harness answers it, with this fleet's arrivals for one bus's.
void _useFleet() {
  final still = Api.fake!;
  Api.fake = (path) async {
    final u = Uri.parse('/$path');
    final no = u.queryParameters['service'];
    if (u.path != '/bus-arrivals' || no == null) return still(path);
    _asked.add(u.queryParameters['stop']!);
    final n = _asked.length;
    _most = ++_open > _most ? _open : _most;
    await _hold?.future;
    _open--;
    if (_fail?.call(n) ?? false) throw ApiError('down', status: 502);
    return _arrivals(u.queryParameters['stop']!, no);
  };
}

List<_B> _fleet14() => [
      for (final (k, i) in [3.5, 8.5, 14.5, 20.5, 27.5, 34.5, 41.5].indexed) _B('14', 1, i, load: ['SEA', 'SDA', 'LSD'][k % 3]),
      _B('14', 1, 24.5, gps: false),
      for (final i in [10.5, 30.5]) _B('14', 2, i),
    ];

Future<void> _wait(WidgetTester t, bool Function() until) async {
  for (var i = 0; i < 4 || i < 60 && !until(); i++) {
    await t.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 20)));
    await t.pump(const Duration(milliseconds: 50));
  }
}

/// A stand-in for Android's map, that keeps what it's asked.
class _Engine extends MapLibrePlatform {
  final sent = <String>[]; // the sources given their data again, in turn
  final data = <String, List<Object?>>{}; // and what they were given last
  final camera = <String>[];
  final icons = <String, Object?>{}; // each symbol layer's iconSize
  int asked = 0, open = 0, most = 0; // toScreenLocation's
  Completer<void>? stuck; // sg-bus's next data waits for it

  void at(CameraPosition c) => onCameraMovePlatform(c);

  @override
  Future<void> initPlatform(int id) async {}

  @override
  Widget buildView(Map<String, dynamic> params, void Function(int) created, _) => _EngineView(() async {
        created(0);
        await Future<void>.delayed(Duration.zero);
        onMapStyleLoadedPlatform(null);
      });

  @override
  Future<bool?> animateCamera(CameraUpdate u, {Duration? duration}) async {
    camera.add('animate ${(u.toJson() as List).first}');
    return true;
  }

  @override
  Future<bool?> moveCamera(CameraUpdate u) async {
    final j = u.toJson() as List;
    camera.add('move ${j.first}${j.first == 'newCameraPosition' ? ' ${j[1]['bearing']} ${j[1]['tilt']}' : ''}');
    return true;
  }

  @override
  Future<math.Point> toScreenLocation(LatLng at) async {
    asked++;
    most = math.max(most, ++open);
    await Future<void>.delayed(const Duration(milliseconds: 5));
    open--;
    return const math.Point(200, 300);
  }

  @override
  Future<void> setGeoJsonSource(String id, Map<String, dynamic> geojson) async {
    sent.add(id);
    data[id] = geojson['features'] as List;
    if (id == 'sg-bus' && stuck != null) await stuck!.future;
  }

  @override
  Future<void> addSymbolLayer(String source, String layer, Map<String, dynamic> properties, {String? belowLayerId, String? sourceLayer, double? minzoom, double? maxzoom, dynamic filter, required bool enableInteraction}) async =>
      icons[layer] = properties['icon-size'];

  @override
  dynamic noSuchMethod(Invocation i) => i.isMethod ? Future<Null>.value() : null;
}

class _EngineView extends StatefulWidget {
  const _EngineView(this.made);
  final VoidCallback made;
  @override
  State<_EngineView> createState() => _EngineViewState();
}

class _EngineViewState extends State<_EngineView> {
  @override
  void initState() {
    super.initState();
    widget.made();
  }

  @override
  Widget build(BuildContext context) => const SizedBox.expand();
}

/// The live map on [_Engine] in place of MapPreview.
_Engine _useEngine() {
  final before = MapLibrePlatform.createInstance;
  final e = _Engine();
  MapLibrePlatform.createInstance = () => e;
  LiveMap.preview = false;
  addTearDown(() {
    MapLibrePlatform.createInstance = before;
    LiveMap.preview = true;
  });
  return e;
}

/// The next round, its buses moved on by [by] stops.
Future<void> _nextRound(WidgetTester t, {double by = 0.4}) async {
  for (final b in _fleet) {
    b.i += by;
  }
  final n = _asked.length;
  await t.pump(const Duration(seconds: 31));
  await _wait(t, () => _asked.length > n && !_route(t).gliding);
}

MapRoute _route(WidgetTester t) => (t.state(find.byType(LiveMap)) as dynamic).routeForTest as MapRoute;
MapInk _ink(WidgetTester t) => (t.state(find.byType(LiveMap)) as dynamic).ink as MapInk;

Future<void> _pumpApp(WidgetTester t, {Widget home = const Scaffold(body: Text('home')), Size size = const Size(412, 892), Brightness mode = Brightness.light}) async {
  t.view.physicalSize = size;
  t.view.devicePixelRatio = 1;
  addTearDown(t.view.reset);
  await t.runAsync(() => stillData(state: {'sgbus_tour': 'done', 'sgbus_tours': '["explorer"]'}));
  _useFleet();
  LiveMap.register();
  await t.pumpWidget(MaterialApp(navigatorKey: AppNav.navigatorKey, scaffoldMessengerKey: AppNav.messengerKey, theme: AppLook.I.theme(mode), home: home));
}

/// Explorer on a bus's route, its first round in.
Future<void> _routeUp(WidgetTester t, String no, [int? dir]) async {
  unawaited(LiveMap.bus(no, dir));
  await _wait(t, () => find.byType(MapRouteBar).evaluate().isNotEmpty && RegExp(r'as of|No buses|connection').hasMatch(_route(t).live));
}

Future<void> _close(WidgetTester t) async {
  AppNav.nav?.popUntil((r) => r.isFirst);
  await t.pumpAndSettle();
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  setUpAll(() async {
    // Loaded here, not by the first test: a load kept from one test's own clock never answers another.
    await stillData();
    Api.fake = (path) async => jsonDecode(File('../main-site/$path').readAsStringSync());
    await Stations.load();
    await Campus.load();
  });
  setUp(() async {
    await stillData();
    _fleet = _fleet14();
    _asked = [];
    _open = _most = 0;
    _fail = null;
    _hold = null;
    MapRoute.forgetRoads();
  });
  tearDown(() {
    Net.off.value = false;
    When.now = () => stillAt;
  });

  group('the way and its buses', () {
    test('a run in road requests of 100 at most, sharing their ends', () {
      final pts = [for (var i = 0; i < 230; i++) [1.3, 103.8 + i / 1000]];
      final parts = MapRoute.roadParts(pts);
      expect([for (final p in parts) p.length], [100, 100, 32]);
      expect(parts[1].first, parts[0].last);
      expect(parts[2].first, parts[1].last);
      expect(MapRoute.roadParts(pts.take(2).toList()).length, 1);
    });

    test('a small-letter bus is found however it\'s typed', () {
      expect(BusNet.spelled('30E'), '30e');
      expect(BusNet.spelled(' 30e '), '30e');
      expect(BusNet.spelled('nr7x'), isNull);
      expect(BusNet.matchServices('30E'), contains('30e'));
    });

    test('a bus on its way, before the start, and off it', () {
      final way = MapRoute.wayOf('14', 1);
      expect(way.codes.length, BusNet.runStops('14', 1).length);
      final on = MapRoute.placeOn(way, 20, _placeOf(_B('14', 1, 8.5)))!;
      expect((on.passed, on.next), (8, 9));
      expect(on.along, closeTo((way.cum[8] + way.cum[9]) / 2, 2));
      expect(MapRoute.placeOn(way, 20, [1.45, 103.7]), isNull, reason: 'off the route');
    });

    test('every bus this way, each once, in few requests; one with no live position isn\'t drawn', () async {
      final way = MapRoute.wayOf('14', 1);
      final got = await MapRoute.findBuses(way, (c) => _ask('14', c));
      expect(got.failed, isFalse);
      expect(got.from, isNull, reason: 'all the way back to the start');
      expect([for (final b in got.buses) b.passed], [41, 34, 27, 20, 14, 8, 3]);
      expect(got.asks, lessThanOrEqualTo(6));
      expect(got.buses.first.load, 'SEA');
    });

    test('a stop that doesn\'t answer is asked once more; then what\'s found so far', () async {
      final way = MapRoute.wayOf('14', 1);
      var n = 0;
      final once = await MapRoute.findBuses(way, (c) async => ++n == 3 ? throw ApiError('down') : _ask('14', c));
      expect(once.buses.length, 7);
      expect(once.from, isNull);
      n = 0;
      final cut = await MapRoute.findBuses(way, (c) async => ++n >= 3 ? throw ApiError('down') : _ask('14', c));
      expect(cut.failed, isFalse);
      expect(cut.buses.length, inInclusiveRange(1, 6));
      expect(cut.from, isNotNull);
      final none = await MapRoute.findBuses(way, (_) async => throw ApiError('down'));
      expect((none.failed, none.asks), (true, 2));
    });

    test('never more requests than its limit, and none once it\'s stopped', () async {
      _fleet = [for (var i = 0; i < 44; i++) _B('14', 1, i + 0.5)];
      final way = MapRoute.wayOf('14', 1);
      final got = await MapRoute.findBuses(way, (c) => _ask('14', c));
      expect(got.asks, MapRoute.maxAsks);
      expect(got.from, isNotNull);
      var n = 0;
      await MapRoute.findBuses(way, (c) {
        n++;
        return _ask('14', c);
      }, alive: () => n < 2);
      expect(n, 2);
    });

    test('at a stop both ways share, only buses for this way\'s end; a two-way loop\'s interchange, none', () {
      Bus bus(String dest, {int visit = 1}) => Bus(60000, 'SEA', false, '', 1.3, 103.8, false, null, dest, visit, fetchedAt: 0);
      final loop = MapRoute.wayOf('382', 1);
      expect(loop.codes.first, loop.codes.last, reason: 'back where it starts');
      expect(loop.unsure, contains(loop.codes.last));
      expect(MapRoute.targetOf(loop, loop.codes.length - 1, bus(loop.codes.last, visit: 2)), isNull);
      final way = MapRoute.wayOf('14', 1);
      final other = BusNet.runStops('14', 2).last;
      for (final (i, c) in way.codes.indexed) {
        if (i > 0 && way.shared.contains(c)) expect(MapRoute.targetOf(way, i, bus(other)), isNull);
      }
      expect(MapRoute.targetOf(way, 5, bus(way.codes.last)), 5);
    });

    test('the buses found again are the ones on the map; a new one is new', () {
      RouteBus at(double lat) => RouteBus(at: [lat, 103.8], passed: 0, next: 1, along: 0, min: 1);
      expect(MapRoute.matchBuses({7: [1.300, 103.8], 9: [1.320, 103.8]}, [at(1.321), at(1.302), at(1.4)]), [9, 7, null]);
    });

    test('a loop that runs both ways round names each way by its first stop', () {
      final names = [for (final d in BusNet.directions('382')) MapRoute.wayText('382', d)];
      expect(names.toSet().length, 2);
      expect(names.every((n) => n.startsWith('Via ')), isTrue);
      expect(MapRoute.headingText('14', 1), startsWith('To '));
      expect(MapRoute.endsText('14', 1), contains(' → '));
    });

    test('a link opens it, one way or its first', () {
      Map<String, Object?>? got;
      AppNav.register('busMap', (a) => got = a);
      expect(Links.open('https://sgbus.uwuapps.org/#busmap/10e/2'), isTrue);
      expect(got, {'no': '10e', 'dir': 2});
      expect(Links.open('https://sgbus.uwuapps.org/#busmap/14'), isTrue);
      expect(got, {'no': '14', 'dir': null});
      expect(Links.openHash('busmap/14/3'), isFalse);
      expect(Links.fromAppLink('uwu://sgbus/busmap/14/2'), 'https://sgbus.uwuapps.org/#busmap/14/2');
    });
  });

  testWidgets('the route up: its road, its own stops, its buses, the bar; a way switched; put away', (t) async {
    await _pumpApp(t);
    await _routeUp(t, '14');
    final route = _route(t), ink = _ink(t);
    await _wait(t, () => route.way!.road != null);
    expect(ink.lines['lines']!.length, 2);
    expect(ink.lines['lines']!.last.color, MapRoute.colour);
    expect(ink.dots['stops']!.map((d) => d.pick!.code).toSet(), BusNet.runStops('14', 1).toSet());
    expect(ink.pois.where((p) => ink.shows(p.kind)).map((p) => p.kind).toSet(), {'station'});
    expect(ink.marks['buses']!.length, 7);
    expect(_most, 1, reason: 'one request at a time');
    expect(find.text('7 buses on the way, as of ${When.clock(When.nowMs())}'), findsOneWidget);
    expect(route.said, 'Bus 14. ${MapRoute.headingText('14', 1)}. 7 buses on the way');
    expect(find.descendant(of: find.byType(MapRouteBar), matching: find.text('Bus 14')), findsOneWidget);
    // All of it on the screen, clear of the bar.
    final bar = t.getRect(find.byType(MapRouteBar));
    for (final id in route.buses.keys) {
      final spot = t.getRect(find.byKey(ValueKey('mapRoute.bus:$id')));
      expect(spot.center.dy, lessThan(bar.top));
      expect(spot.center.dy, greaterThan(90));
    }

    final semantics = t.ensureSemantics();
    await t.pump();
    expect(find.bySemanticsLabel(RegExp(r'^Bus 14\. Next stop .+ · (seats available|standing room|limited standing)$')), findsNWidgets(7));
    expect(t.getSemantics(find.byKey(const ValueKey('mapRoute.way:1'))), isSemantics(isToggled: true, isButton: true));
    expect(t.getSemantics(find.byKey(const ValueKey('mapRoute.way:2'))), isSemantics(isToggled: false, isButton: true));
    semantics.dispose();

    // A tap on a bus: its words, and not the stop under it.
    final id = route.buses.keys.elementAt(3);
    await t.tapAt(t.getCenter(find.byKey(ValueKey('mapRoute.bus:$id'))));
    await t.pump();
    expect(route.openId, isNotNull);
    expect(find.byKey(const ValueKey('mapRoute.tip')), findsOneWidget);
    expect(find.byType(MapCardBubble), findsNothing);

    await t.tap(find.byKey(const ValueKey('mapRoute.way:2')));
    await _wait(t, () => route.dir == 2 && route.live.contains('as of'));
    expect(route.buses.length, 2);
    expect(find.byKey(const ValueKey('mapRoute.tip')), findsNothing);

    await t.tap(find.byTooltip('Put the route away'));
    await t.pump();
    expect(find.byType(MapRouteBar), findsNothing);
    expect(ink.lines['lines'], isNull);
    expect(ink.marks['buses'], isNull);
    expect(ink.shows('stop'), isTrue);
    final n = _asked.length;
    await t.pump(const Duration(seconds: 65));
    expect(_asked.length, n, reason: 'nothing asked for once it\'s put away');
    await _close(t);
    expect(t.takeException(), isNull);
  });

  testWidgets('a round every 30 seconds; none in the background, under another screen or once closed', (t) async {
    await _pumpApp(t);
    await _routeUp(t, '14');
    final route = _route(t);
    final first = _asked.length;
    final ids = route.buses.keys.toSet();
    for (final b in _fleet) {
      b.i += 0.4;
    }
    await t.pump(const Duration(seconds: 25));
    expect(_asked.length, first);
    await t.pump(const Duration(seconds: 6));
    await _wait(t, () => route.buses.isNotEmpty);
    expect(_asked.length, greaterThan(first));
    await t.pump(const Duration(seconds: 2));
    expect(route.buses.keys.toSet(), ids, reason: 'the same buses, moved');
    for (final e in route.buses.entries) {
      expect(route.markAt(e.key), e.value.at, reason: 'glided all the way');
    }

    for (final s in [AppLifecycleState.inactive, AppLifecycleState.hidden, AppLifecycleState.paused]) {
      t.binding.handleAppLifecycleStateChanged(s);
    }
    var n = _asked.length;
    await t.pump(const Duration(minutes: 3));
    expect(_asked.length, n, reason: 'in the background');
    for (final s in [AppLifecycleState.hidden, AppLifecycleState.inactive, AppLifecycleState.resumed]) {
      t.binding.handleAppLifecycleStateChanged(s);
    }
    await t.pump(const Duration(seconds: 31));
    await _wait(t, () => true);
    expect(_asked.length, greaterThan(n), reason: 'back');

    AppNav.push(const Scaffold(body: Text('over')));
    await t.pumpAndSettle();
    n = _asked.length;
    await t.pump(const Duration(minutes: 2));
    expect(_asked.length, n, reason: 'another screen over it');
    AppNav.nav!.pop();
    await t.pumpAndSettle();
    await t.pump(const Duration(seconds: 31));
    await _wait(t, () => true);
    expect(_asked.length, greaterThan(n));

    await _close(t);
    n = _asked.length;
    await t.pump(const Duration(minutes: 2));
    expect(_asked.length, n, reason: 'Explorer closed');
    expect(t.takeException(), isNull);
  });

  testWidgets('closed with a request under way: nothing more', (t) async {
    await _pumpApp(t);
    _hold = Completer<void>();
    unawaited(LiveMap.bus('14'));
    await _wait(t, () => _asked.isNotEmpty);
    expect(find.text('Finding its buses…'), findsOneWidget);
    await _close(t);
    final n = _asked.length;
    _hold!.complete();
    await _wait(t, () => true);
    await t.pump(const Duration(minutes: 1));
    expect(_asked.length, n);
    expect(t.takeException(), isNull);
  });

  testWidgets('a round cut short keeps the buses further back, for 90 seconds; offline says so', (t) async {
    await _pumpApp(t);
    await _routeUp(t, '14');
    final route = _route(t);
    expect(route.buses.length, 7);
    final start = _asked.length;
    _fail = (n) => n > start + 2;
    When.now = () => stillAt.add(const Duration(seconds: 30));
    await t.pump(const Duration(seconds: 31));
    await _wait(t, () => route.live.startsWith('At least'));
    expect(route.live, 'At least 7 on the way, as of ${When.clock(When.nowMs())}');
    expect(route.said, 'At least 7 on the way', reason: 'only the count once the route\'s up');
    final again = _asked.length;
    _fail = (n) => n > again + 2;
    When.now = () => stillAt.add(const Duration(seconds: 125));
    await t.pump(const Duration(seconds: 31));
    await _wait(t, () => route.buses.length < 7);
    expect(route.buses.length, lessThan(7));

    Net.off.value = true;
    await t.pump();
    expect(find.text('Live buses need a connection.'), findsOneWidget);
    expect(route.buses, isEmpty);
    final n = _asked.length;
    await t.pump(const Duration(seconds: 61));
    expect(_asked.length, n);
    _fail = null;
    Net.off.value = false;
    await _wait(t, () => route.buses.isNotEmpty);
    expect(route.buses.length, 7);
    await _close(t);
    expect(t.takeException(), isNull);
  });

  testWidgets('by its number: the buses that start with it, one there\'s none of, Enter takes the first', (t) async {
    await _pumpApp(t);
    unawaited(LiveMap.explore());
    await _wait(t, () => find.byType(LiveMap).evaluate().isNotEmpty && _ink(t).pois.length > 5000);
    await t.tap(find.bySemanticsLabel('Bus route').first);
    await t.pumpAndSettle();
    await t.enterText(find.byKey(const ValueKey('mapRoute.input')), 'zz');
    await t.pump();
    expect(find.text('No bus starts with zz.'), findsOneWidget);
    await t.testTextInput.receiveAction(TextInputAction.go);
    await t.pump();
    expect(find.byType(BusRoutePicker), findsOneWidget);
    await t.enterText(find.byKey(const ValueKey('mapRoute.input')), '30E');
    await t.pump();
    expect(find.text('Bus 30e'), findsOneWidget);
    await t.testTextInput.receiveAction(TextInputAction.go);
    await _wait(t, () => find.byType(MapRouteBar).evaluate().isNotEmpty);
    await t.pumpAndSettle();
    expect(find.byType(BusRoutePicker), findsNothing);
    expect(_route(t).service, '30e');
    await _close(t);
    expect(t.takeException(), isNull);
  });

  testWidgets('a bus there\'s none of opens the sheet, saying so', (t) async {
    await _pumpApp(t);
    unawaited(LiveMap.bus('9999'));
    await _wait(t, () => find.byType(BusRoutePicker).evaluate().isNotEmpty);
    await t.pumpAndSettle();
    expect(find.text('No bus starts with 9999.'), findsOneWidget);
    await _close(t);
  });

  testWidgets('a pill on a stop\'s card: picked, its row, and a second tap puts it away', (t) async {
    await _pumpApp(t);
    final code = BusNet.runStops('14', 1)[6];
    unawaited(LiveMap.exploreAt(MapPick.stop(code)));
    await _wait(t, () => find.byKey(const ValueKey('mapCard.pill:14')).evaluate().isNotEmpty);
    await t.pumpAndSettle();
    final pill = find.byKey(const ValueKey('mapCard.pill:14'));
    expect(find.text('Bus 14 timings here'), findsNothing);
    await t.ensureVisible(pill);
    await t.tap(pill);
    await _wait(t, () => _route(t).live.contains('as of'));
    expect((_route(t).service, _route(t).dir), ('14', 1));
    expect(find.byType(MapCardBubble), findsOneWidget, reason: 'the card stays open');
    expect(find.text('Bus 14 timings here'), findsOneWidget);
    expect(find.descendant(of: find.byType(MapCardBubble), matching: find.text(MapRoute.headingText('14', 1))), findsOneWidget);
    // Folded, out of the route's way, until All buses opens it out.
    final fold = find.byKey(const ValueKey('mapCard.fold'));
    double tall() => t.getSize(find.descendant(of: find.byType(MapCardBubble), matching: find.byType(SingleChildScrollView)).first).height;
    await t.pumpAndSettle();
    expect(pill, findsNothing);
    expect(find.text('Show bus timings'), findsNothing);
    expect(tall(), lessThan(200));
    // Its arrows are off its words.
    for (final e in find.byWidgetPredicate((w) => w.key is ValueKey<String> && (w.key! as ValueKey<String>).value.startsWith('hop:')).evaluate()) {
      final hop = t.getRect(find.byWidget(e.widget));
      expect(hop.overlaps(t.getRect(fold)), isFalse);
      expect(hop.overlaps(t.getRect(find.text('Bus 14 timings here'))), isFalse);
    }
    // Opened out, then one tapped with a route up: folded.
    final live = t.state(find.byType(LiveMap)) as dynamic;
    await t.tap(fold);
    await t.pumpAndSettle();
    expect(pill, findsOneWidget);
    live.openCardFor(MapPick.stop(code));
    await t.pumpAndSettle();
    expect(pill, findsNothing);
    // Next door from a folded one: folded.
    t.widget<MapCardBubble>(find.byType(MapCardBubble)).onHop!(MapPick.stop(BusNet.runStops('14', 1)[7]));
    await t.pumpAndSettle();
    expect(fold, findsOneWidget);
    expect(find.byKey(const ValueKey('mapCard.pill:14')), findsNothing);
    live.openCardFor(MapPick.stop(code));
    await t.pumpAndSettle();
    await t.tap(fold);
    await t.pumpAndSettle();
    expect(tall(), greaterThan(250));
    // Between the bars, wherever its stop has gone.
    await t.pumpAndSettle();
    final card = t.getRect(find.descendant(of: find.byType(MapCardBubble), matching: find.byType(SingleChildScrollView)).first);
    expect(card.bottom, lessThanOrEqualTo(t.getRect(find.byType(MapRouteBar)).top));

    // The other way up, which doesn't call here: not picked, and a tap draws the way that does.
    if (!BusNet.runStops('14', 2).contains(code)) {
      await t.tap(find.byKey(const ValueKey('mapRoute.way:2')));
      await _wait(t, () => _route(t).dir == 2);
      await t.pumpAndSettle();
      expect(find.text('Bus 14 timings here'), findsNothing);
      expect(pill, findsNothing, reason: 'folded');
      await t.tap(fold);
      await t.pumpAndSettle();
      await t.ensureVisible(pill);
      await t.tap(pill);
      await _wait(t, () => _route(t).dir == 1);
    }
    await t.pumpAndSettle();
    if (pill.evaluate().isEmpty) {
      await t.tap(fold);
      await t.pumpAndSettle();
    }
    await t.ensureVisible(pill);
    await t.tap(pill);
    await t.pump();
    expect(find.byType(MapRouteBar), findsNothing);
    expect(find.byType(MapCardBubble), findsOneWidget);
    expect(pill, findsOneWidget, reason: 'whole again');
    expect(fold, findsNothing);
    await _close(t);
    expect(t.takeException(), isNull);
  });

  testWidgets('a station\'s and a shuttle stop\'s card: folded as a route\'s drawn, Details opens it out', (t) async {
    await _pumpApp(t);
    unawaited(LiveMap.explore());
    await _wait(t, () => find.byType(LiveMap).evaluate().isNotEmpty && _ink(t).pois.any((p) => p.kind == 'campus'));
    final live = t.state(find.byType(LiveMap)) as dynamic;
    final fold = find.byKey(const ValueKey('mapCard.fold'));
    for (final kind in ['station', 'campus']) {
      final pick = _ink(t).pois.firstWhere((p) => p.kind == kind).pick;
      live.openCardFor(pick);
      await t.pumpAndSettle();
      expect(fold, findsNothing, reason: kind);
      expect(find.text('Directions'), findsOneWidget, reason: kind);
      await _routeUp(t, '14');
      await t.pumpAndSettle();
      expect(find.descendant(of: fold, matching: find.text('Details')), findsOneWidget, reason: kind);
      expect(find.text('Directions'), findsNothing, reason: kind);
      await t.tap(fold);
      await t.pumpAndSettle();
      expect(find.text('Directions'), findsOneWidget, reason: kind);
      live.openCardFor(pick);
      await t.pumpAndSettle();
      expect(find.text('Directions'), findsNothing, reason: kind);
      _route(t).clear();
      await t.pumpAndSettle();
      expect(fold, findsNothing, reason: kind);
      expect(find.text('Directions'), findsOneWidget, reason: kind);
    }
    await _close(t);
    expect(t.takeException(), isNull);
  });

  testWidgets('on a trip or a walk, a pill still opens its timings', (t) async {
    await _pumpApp(t);
    (String, String?)? timings;
    await t.pumpWidget(MaterialApp(
      theme: AppLook.I.theme(Brightness.light),
      home: Scaffold(
        body: Stack(children: [
          MapCardBubble(
            pick: const MapPick.stop('84009'),
            at: const Offset(200, 600),
            area: const Size(412, 892),
            topLimit: 90,
            onClose: () {},
            onTimings: (code, no) => timings = (code, no),
            onDirections: (_, _, _) {},
          ),
        ]),
      ),
    ));
    await t.pumpAndSettle();
    await t.tap(find.byKey(const ValueKey('mapCard.pill:14')));
    expect(timings, ('84009', '14'));
  });

  testWidgets('an express bus\'s own route opens, however its letter is typed', (t) async {
    // Wide, as the test font's letters are.
    await _pumpApp(t, size: const Size(900, 892));
    for (final typed in ['30e', '30E']) {
      await t.runAsync(() => BusScreen.open(typed));
      await t.pumpAndSettle();
      expect(find.textContaining('No route found'), findsNothing, reason: typed);
      expect(t.widget<BusScreen>(find.byType(BusScreen)).no, '30e', reason: typed);
      expect(find.text(BusNet.stopName(BusNet.runStops('30e', 1).first)), findsWidgets, reason: typed);
      await _close(t);
    }
  });

  testWidgets('Show on map, in the bus\'s own route: Explorer on the way that\'s showing', (t) async {
    await _pumpApp(t, home: const BusScreen(no: '14', dir: 2));
    await t.tap(find.text('Show on map'));
    await _wait(t, () => find.byType(MapRouteBar).evaluate().isNotEmpty);
    expect((_route(t).service, _route(t).dir), ('14', 2));
    await _close(t);
    Net.off.value = true;
    await t.pump();
    expect(find.text('Show on map'), findsNothing, reason: 'offline with no map saved, as Explorer');
  });

  testWidgets('a bus off the screen that takes the focus is brought on to it; Enter opens its words', (t) async {
    await _pumpApp(t);
    await _routeUp(t, '14');
    final route = _route(t);
    final id = route.buses.keys.first;
    (t.state(find.byType(LiveMap)) as dynamic).jumpForTest(1.44, 103.78, 16.0);
    await t.pump();
    final spot = find.byKey(ValueKey('mapRoute.bus:$id'));
    Focus.of(t.element(find.descendant(of: spot, matching: find.byType(IgnorePointer)))).requestFocus();
    await t.pumpAndSettle(const Duration(milliseconds: 50));
    final p = MapPreview.toScreen(route.markAt(id)!, t.widget<MapPreview>(find.byType(MapPreview)).centre, 16, const Size(412, 892));
    expect((p - const Offset(206, 446)).distance, lessThan(2));
    await t.sendKeyEvent(LogicalKeyboardKey.enter);
    await t.pump();
    expect(route.openId, id);
    await _close(t);
    expect(t.takeException(), isNull);
  });

  for (final (name, size, no) in [
    ('a phone', const Size(390, 844), '14'),
    ('a small phone', const Size(320, 568), '382'),
    ('a phone on its side', const Size(740, 360), '14'),
    ('a small phone on its side', const Size(568, 320), '382'),
    ('a computer', const Size(1280, 800), '14'),
  ]) {
    testWidgets('nothing over anything else: $name', (t) async {
      await _pumpApp(t, size: size);
      await _routeUp(t, no);
      await t.pumpAndSettle();
      final bar = t.getRect(find.byType(MapRouteBar));
      expect((Offset.zero & size).contains(bar.topLeft), isTrue);
      expect(bar.bottom, lessThanOrEqualTo(size.height));
      final buttons = [
        for (final l in ['Back to street level, following', 'Layers', 'Save the map for offline', 'Drag to tilt and turn the map'])
          if (find.byIcon(switch (l) {
            'Layers' => Icons.layers_outlined,
            'Save the map for offline' => Icons.download_for_offline_outlined,
            'Drag to tilt and turn the map' => Icons.open_with,
            _ => Icons.my_location,
          }).evaluate().isNotEmpty)
            t.getRect(find.byIcon(switch (l) {
              'Layers' => Icons.layers_outlined,
              'Save the map for offline' => Icons.download_for_offline_outlined,
              'Drag to tilt and turn the map' => Icons.open_with,
              _ => Icons.my_location,
            })),
        t.getRect(find.byIcon(Icons.directions_bus_filled_outlined)),
      ];
      expect(buttons.length, greaterThanOrEqualTo(4));
      for (final (i, b) in buttons.indexed) {
        expect(b.overlaps(bar), isFalse, reason: 'button $i and the bar');
        expect((Offset.zero & size).intersect(b), b, reason: 'button $i on the screen');
        for (final o in buttons.skip(i + 1)) {
          expect(b.overlaps(o), isFalse);
        }
      }
      expect(t.takeException(), isNull);
      await _close(t);
    });
  }

  testWidgets('a link while Explorer is closing opens it again, over the screen it was over', (t) async {
    await _pumpApp(t);
    for (final open in [() => LiveMap.bus('14'), LiveMap.explore]) {
      unawaited(LiveMap.explore());
      await _wait(t, () => find.byType(LiveMap).evaluate().isNotEmpty && _ink(t).pois.length > 5000);
      await t.pumpAndSettle();
      AppNav.nav!.pop();
      await t.pump();
      await t.pump(const Duration(milliseconds: 50));
      unawaited(open());
      await _wait(t, () => false);
      await t.pumpAndSettle();
      expect(find.byType(LiveMap), findsOneWidget);
      await t.binding.handlePopRoute();
      await t.pumpAndSettle();
      expect(find.byType(LiveMap), findsNothing);
      expect(find.text('home'), findsOneWidget);
    }
    expect(t.takeException(), isNull);
  });

  testWidgets('Tab goes through every bus along the way, zoomed in too', (t) async {
    await _pumpApp(t, size: const Size(1280, 800));
    await _routeUp(t, '14');
    final route = _route(t);
    (t.state(find.byType(LiveMap)) as dynamic).jumpForTest(1.31, 103.85, 15.0);
    await t.pump();
    final went = <int>[];
    for (var i = 0; i < 40; i++) {
      await t.sendKeyEvent(LogicalKeyboardKey.tab);
      await t.pumpAndSettle(const Duration(milliseconds: 50));
      final at = FocusManager.instance.primaryFocus!.context!;
      at.visitAncestorElements((e) {
        final k = e.widget.key;
        if (k is ValueKey<String> && k.value.startsWith('mapRoute.bus:')) went.add(int.parse(k.value.split(':').last));
        return true;
      });
    }
    final order = route.buses.keys.toList()..sort((a, b) => route.buses[b]!.along.compareTo(route.buses[a]!.along));
    expect(went.take(order.length), order);
    await _close(t);
    expect(t.takeException(), isNull);
  });

  for (final (name, size, scale, keys) in [('a phone on its side', const Size(740, 360), 1.0, 200.0), ('text at 200%', const Size(390, 844), 2.0, 320.0), ('a phone', const Size(412, 892), 1.0, 320.0)]) {
    testWidgets('the number sheet over the keyboard, its list to be got to: $name', (t) async {
      await _pumpApp(t, size: size);
      t.platformDispatcher.textScaleFactorTestValue = scale;
      addTearDown(t.platformDispatcher.clearTextScaleFactorTestValue);
      String? got;
      unawaited(BusRoutePicker.open(AppNav.nav!.context).then((v) => got = v));
      await t.pumpAndSettle();
      t.view.viewInsets = FakeViewPadding(bottom: keys);
      await t.enterText(find.byKey(const ValueKey('mapRoute.input')), '1');
      await t.pumpAndSettle();
      expect(t.takeException(), isNull);
      expect(t.getRect(find.byKey(const ValueKey('mapRoute.input'))).bottom, lessThanOrEqualTo(size.height - keys));
      final row = find.widgetWithText(ListTile, 'Bus 10');
      await t.ensureVisible(row);
      await t.pumpAndSettle();
      expect(t.getRect(row).center.dy, lessThan(size.height - keys));
      await t.tap(row);
      await t.pumpAndSettle();
      expect(got, '10');
    });
  }

  for (final lang in ['en', 'ms']) {
    testWidgets('text at 200% on a small phone on its side ($lang): the bar scrolls, clear of the handle and a card', (t) async {
      for (final size in const [Size(568, 320), Size(740, 360)]) {
        await _pumpApp(t, size: size);
        t.platformDispatcher.textScaleFactorTestValue = 2;
        addTearDown(t.platformDispatcher.clearTextScaleFactorTestValue);
        await t.runAsync(() => I18n.I.use(lang, remember: false));
        addTearDown(() => I18n.I.use('en', remember: false));
        unawaited(LiveMap.bus('382', 1));
        await _wait(t, () => find.byType(MapRouteBar).evaluate().isNotEmpty && _route(t).buses.isEmpty && !_route(t).live.endsWith('…'));
        await t.pumpAndSettle();
        final bar = find.byType(MapRouteBar);
        expect(t.getRect(bar).top, greaterThanOrEqualTo(t.getRect(find.byIcon(Icons.open_with)).bottom));
        await t.ensureVisible(find.descendant(of: bar, matching: find.text(_route(t).live)));
        await t.pumpAndSettle();
        expect(t.getRect(find.descendant(of: bar, matching: find.text(_route(t).live))).bottom, lessThanOrEqualTo(size.height));
        (t.state(find.byType(LiveMap)) as dynamic).openCardFor(MapPick.stop(BusNet.runStops('382', 1)[3]));
        await _wait(t, () => false);
        await t.pumpAndSettle();
        expect(t.takeException(), isNull);
        final card = t.getRect(find.descendant(of: find.byType(MapCardBubble), matching: find.byType(SingleChildScrollView)).first);
        expect(card.bottom, lessThanOrEqualTo(t.getRect(bar).top), reason: '$size');
        t.widget<MapCardBubble>(find.byType(MapCardBubble)).onFold!();
        await t.pumpAndSettle();
        expect(t.takeException(), isNull, reason: 'folded, $size');
        await _close(t);
      }
    });
  }

  testWidgets('a window made narrower: the card keeps clear of the bar as its words wrap', (t) async {
    await _pumpApp(t, size: const Size(1280, 800));
    await _routeUp(t, '382', 1);
    (t.state(find.byType(LiveMap)) as dynamic).openCardFor(MapPick.stop(BusNet.runStops('382', 1)[3]));
    await t.pumpAndSettle();
    t.view.physicalSize = const Size(320, 640);
    await t.pumpAndSettle();
    expect(t.widget<MapCardBubble>(find.byType(MapCardBubble)).footLimit, t.getRect(find.byType(MapRouteBar)).top);
    await _close(t);
    expect(t.takeException(), isNull);
  });

  testWidgets('no crowd rings while a route\'s up, and its buses smaller zoomed out', (t) async {
    await _pumpApp(t);
    unawaited(LiveMap.explore());
    await _wait(t, () => find.byType(LiveMap).evaluate().isNotEmpty && _ink(t).pois.length > 5000 && Crowd.busiest('EW16/NE3/TE17') != null);
    final ink = _ink(t);
    int rings() => ink.pois.where((p) => ink.crowdOf(p) != null).length;
    final before = rings();
    expect(before, greaterThan(5));
    await _routeUp(t, '14');
    expect(rings(), 0);
    final bus = ink.marks['buses']!.first;
    expect((bus.sizeAt(12.4), bus.sizeAt(12.5)), (MapMark.busFar, 1.0));
    expect(MapMark([0, 0], const PinArt.start()).sizeAt(10), 1);
    _route(t).clear();
    expect(rings(), before);
    await _close(t);
    expect(t.takeException(), isNull);
  });

  group('what Android\'s map is asked', () {
    testWidgets('a turned map is put straight before the route\'s fitted', (t) async {
      await _pumpApp(t);
      final e = _useEngine();
      unawaited(LiveMap.explore());
      await _wait(t, () => find.byType(LiveMap).evaluate().isNotEmpty && _ink(t).pois.length > 5000);
      e.at(const CameraPosition(target: LatLng(1.3, 103.8), zoom: 15, bearing: 137, tilt: 40));
      e.camera.clear();
      await _routeUp(t, '14');
      expect(e.camera.where((c) => c.contains('CameraPosition') || c.contains('Bounds')), ['move newCameraPosition 0.0 0.0', 'animate newLatLngBounds']);
      expect(e.icons['sg-bus'], ['step', ['zoom'], MapMark.busFar, MapMark.busFarZoom, 1.0]);
      expect(e.icons['sg-mark'], isNull);
      expect([for (final f in e.data['sg-poi']!) if (((f as Map)['properties'] as Map).containsKey('crowd')) f], isEmpty);
      await _close(t);
      expect(t.takeException(), isNull);
    });

    testWidgets('a round sends only the buses, new ones too, and asks where they are once they\'ve stopped', (t) async {
      await _pumpApp(t);
      final e = _useEngine();
      await _routeUp(t, '14');
      await _wait(t, () => e.data['sg-bus']?.length == 7);
      await _wait(t, () => false);
      e.sent.clear();
      e.asked = e.most = 0;
      _fleet.add(_B('14', 1, 1.5));
      await _nextRound(t);
      await _wait(t, () => false);
      expect(_route(t).buses.length, 8);
      expect(e.sent.toSet(), {'sg-bus'});
      expect(e.sent.length, greaterThan(5), reason: 'they glide');
      expect(e.data['sg-bus']!.length, 8);
      expect(e.asked, inInclusiveRange(8, 24), reason: 'as the round comes in and once they\'ve stopped, not at each step');
      expect(e.most, 1);
      // The open one's words go along with it.
      _route(t).openBus(_route(t).buses.keys.first);
      e.asked = 0;
      await _nextRound(t);
      expect(e.asked, greaterThan(16));
      expect(e.most, 1);
      await _close(t);
      expect(t.takeException(), isNull);
    });

    testWidgets('a page loaded again while they were being sent: they go on moving', (t) async {
      await _pumpApp(t);
      final e = _useEngine();
      await _routeUp(t, '14');
      await _wait(t, () => e.data['sg-bus']?.length == 7);
      e.stuck = Completer<void>();
      await _nextRound(t);
      e.stuck = null; // never answered
      e.onMapStyleLoadedPlatform(null);
      await _wait(t, () => false);
      e.sent.clear();
      await _nextRound(t);
      expect(e.sent.where((s) => s == 'sg-bus').length, greaterThan(5));
      await _close(t);
      expect(t.takeException(), isNull);
    });
  });

  test('a bus\'s marker and its words are clear of what they\'re on, light, dark and High contrast', () {
    double contrast(Color a, Color b) {
      final x = a.computeLuminance(), y = b.computeLuminance();
      return (x > y ? x + 0.05 : y + 0.05) / (x > y ? y + 0.05 : x + 0.05);
    }

    for (final high in [false, true]) {
      for (final mode in Brightness.values) {
        final sg = AppLook.I.theme(mode, contrast: high).extension<SgColors>()!;
        for (final load in ['SEA', 'SDA', 'LSD', null]) {
          expect(contrast(sg.load(load), sg.bg), greaterThanOrEqualTo(3), reason: '$load, $mode, high $high');
        }
        expect(contrast(sg.ink, sg.bg), greaterThanOrEqualTo(4.5));
        expect(contrast(sg.onPick, sg.pick), greaterThanOrEqualTo(4.5));
      }
    }
  });
}
