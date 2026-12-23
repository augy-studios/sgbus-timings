// A bus's whole route on Explorer (live_map.dart; docs/explorer-bus-route-spec.md): its road, its
// stops, and its buses where they are now. Picked by number (Explorer's Bus route button,
// BusRoutePicker), by a bus's pill on a stop's card (map_card.dart), by Show on map in the bus's
// route (timings/bus_screen.dart), or by a link, #busmap/14 or #busmap/14/2 (app/links.dart).
// The site's js/map-route.js; keep in step.
//
//   MapRoute          the route up, one way of it, for as long as Explorer's open: show and clear,
//                     its road, and its rounds of buses. It draws on Explorer's MapInk
//   MapRouteBar       the bar at the foot: the bus, its ends, its two ways, the live line
//   MapRouteBuses     over the map's own markers: what each bus says, for a tap, the keyboard and a
//                     screen reader
//   BusRoutePicker    the sheet to type a bus number in
//
// The road is /api/road's through the stops in order, partPoints at most a request, kept for as long
// as the app's open; straight from stop to stop until it's in, or without it. The other bus stops
// are put away meanwhile (MapInk.shows).
//
// Its buses: LTA only gives where a bus is in the arrivals at a stop ahead of it, three buses a
// stop. So the last stop is asked for, which gives the buses nearest behind it; then the last stop
// the furthest back of those has passed, and so on to the start (findBuses). maxAsks requests a
// round at most (a stop that doesn't answer is asked once more), a round every everyMs, never two
// at once, and none while the app or Explorer isn't on the screen, or once the route's put away.
import 'dart:async';
import 'dart:math' as math;

import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';

import '../../api/api.dart';
import '../../api/net.dart';
import '../../data/arrivals.dart';
import '../../data/geo.dart';
import '../../data/network.dart';
import '../../data/stops.dart';
import '../../data/when.dart';
import '../../desktop/adaptive.dart';
import '../../i18n/i18n.dart';
import '../../theme/theme.dart';
import '../../widgets/common.dart';
import 'live_map.dart' show LiveMap, MapInk, MapLine, MapPick;
import 'map_marks.dart';

/// One way of a bus's route: its [codes], a stop it passes twice in it twice; [cum], the metres to
/// each; [ends], where its buses say they're going; and [shared], the stops the other way calls at
/// too. [unsure] is those of them where the two ways come in from different stops but say they're
/// going to the same place, so nothing tells their buses apart: the interchange of a loop that runs
/// both ways round (382).
class RouteWay {
  RouteWay({required this.codes, required this.points, required this.cum, required this.ends, required this.shared, this.unsure = const {}, this.road});
  final List<String> codes;
  final List<List<double>> points;
  final List<double> cum;
  final Set<String> ends;
  final Set<String> shared;
  final Set<String> unsure;
  List<List<double>>? road;
}

/// A bus on its way: the last stop it has [passed] and the [next], how far [along] the way it is,
/// the minutes to the next stop, and how full it is.
class RouteBus {
  RouteBus({required this.at, required this.passed, required this.next, required this.along, required this.min, this.load, this.seen = 0});
  final List<double> at;
  final int passed;
  final int next;
  final double along;
  final int min;
  final String? load;
  int seen; // when, for one a later round doesn't get back as far as
}

typedef Placed = ({int passed, int next, double along, double left, double leftNext});
typedef Found = ({List<RouteBus> buses, int asks, bool failed, int? from});

class _Mark {
  _Mark(this.mark, this.bus);
  final MapMark mark;
  RouteBus bus;
  List<double>? from; // gliding from here to bus.at
}

class MapRoute extends ChangeNotifier with WidgetsBindingObserver {
  MapRoute({required this.ink, required this.fit, required this.unfollow, required this.artOf, required this.still, required this.moved}) {
    WidgetsBinding.instance.addObserver(this);
    Net.off.addListener(_netChanged);
  }

  final MapInk ink;
  final void Function(List<List<double>> points) fit;
  final VoidCallback unfollow;

  /// A bus's marker by how full it is, in the look on show.
  final MarkArt Function(String? load) artOf;

  /// Whether the phone asks for less motion.
  final bool Function() still;

  /// Only the buses' markers have moved.
  final VoidCallback moved;

  static const partPoints = 100;
  static const maxAsks = 10;
  static const everyMs = 30 * 1000;
  // A bus this near one already found is the same one, from another stop's arrivals.
  static const sameM = 60.0;
  // A bus further than this from the route isn't on it. Without the road, a long stretch between
  // two stops has room to bend away from the straight line (as in data/network.dart).
  static const onRouteM = 500.0;
  static const _bendShare = 0.3;
  // Stretches this near to equally near (the two sides of one road): the one that fits the bus's
  // ETA is it, at the planner's speed (data/network.dart, metresAlong).
  static const _tieM = 60.0;
  static const _busMPerMin = 250.0;
  // A bus without a position is guessed at by its ETA, at a crawl: too near the stop asked only costs
  // a request, too far back would skip the buses between.
  static const _crawlMPerMin = 150.0;
  // A bus found again this near where it was is drawn gliding there, rather than afresh.
  static const glideWithinM = 1500.0;
  static const _glideSteps = 28;
  static const _glideTick = Duration(milliseconds: 33);
  // A bus further back than a round got to stays where it was last seen, for this long.
  static const keepMs = 3 * everyMs;
  // Navy, as the map's own marks are (map_marks.dart): no train line's colour, so it isn't taken
  // for one.
  static const colour = Color(0xFF14213D);
  static const matches = 20;

  // ---------- the route and its buses, worked out ----------

  static RouteWay wayOf(String service, int dir) {
    final all = BusNet.rideStops(service, dir);
    final codes = [for (final c in all) if (BusNet.coordOf(c) != null) c];
    final points = [for (final c in codes) BusNet.coordOf(c)!];
    final cum = <double>[0];
    for (var i = 1; i < points.length; i++) {
      cum.add(cum[i - 1] + metresAB(points[i - 1], points[i]));
    }
    final otherWays = [for (final d in BusNet.directions(service)) if (d != dir) d];
    final others = {for (final d in otherWays) ...BusNet.runStops(service, d)};
    final sameEnd = otherWays.any((d) => endOf(service, d) == endOf(service, dir));
    final shared = {for (final c in all) if (others.contains(c)) c};
    return RouteWay(
      codes: codes,
      points: points,
      cum: cum,
      shared: shared,
      ends: {if (all.isNotEmpty) all.last, ?endOf(service, dir)},
      unsure: {
        if (sameEnd)
          for (var i = 1; i < all.length; i++)
            if (shared.contains(all[i]) && !shared.contains(all[i - 1])) all[i],
      },
    );
  }

  /// A run's points in pieces of at most [max], each starting where the last ended.
  static List<List<List<double>>> roadParts(List<List<double>> points, [int max = partPoints]) =>
      [for (var i = 0; i < points.length - 1; i += max - 1) points.sublist(i, math.min(points.length, i + max))];

  /// How far a point is from each stretch of a line: t along stretch s ([raw] before it's held to
  /// the stretch) and [off] it in metres.
  static List<({int s, double t, double raw, double off})> _stretches(List<List<double>> points, List<double> at, [int? upTo]) {
    final kx = 111320 * math.cos(at[0] * math.pi / 180);
    const ky = 110540.0;
    final out = <({int s, double t, double raw, double off})>[];
    for (var s = 0; s < (upTo ?? points.length - 1); s++) {
      final ax = (points[s][1] - at[1]) * kx, ay = (points[s][0] - at[0]) * ky;
      final dx = (points[s + 1][1] - points[s][1]) * kx, dy = (points[s + 1][0] - points[s][0]) * ky;
      final len2 = dx * dx + dy * dy;
      final raw = len2 > 0 ? -(ax * dx + ay * dy) / len2 : 0.0;
      final t = raw.clamp(0.0, 1.0);
      final ox = ax + t * dx, oy = ay + t * dy;
      out.add((s: s, t: t, raw: raw, off: math.sqrt(ox * ox + oy * oy)));
    }
    return out;
  }

  /// Where a bus still to come to the way's [target]-th stop is on it: the last stop it's passed (-1
  /// before the first) and the next, how far along it's got, and the metres to the target and to the
  /// next stop. Null off the route.
  static Placed? placeOn(RouteWay way, int target, List<double> at, [num? etaMs]) {
    final near = _stretches(way.points, at, target);
    if (near.isEmpty) return null;
    final road = way.road;
    final onIt = road != null
        ? _stretches(road, at).any((f) => f.off <= onRouteM)
        : near.any((f) => f.off <= math.max(onRouteM, _bendShare * (way.cum[f.s + 1] - way.cum[f.s])));
    if (!onIt) return null;
    final nearest = near.map((f) => f.off).reduce(math.min);
    final expect = etaMs == null ? null : math.max(0, etaMs) / 60000 * _busMPerMin;
    ({int s, double raw, double off, double along, double left})? best;
    for (final f in near) {
      final along = way.cum[f.s] + f.t * (way.cum[f.s + 1] - way.cum[f.s]);
      final fit = (s: f.s, raw: f.raw, off: f.off, along: along, left: way.cum[target] - along);
      final better = expect == null
          ? best == null || f.off < best.off
          : f.off <= nearest + _tieM && (best == null || (fit.left - expect).abs() < (best.left - expect).abs());
      if (better) best = fit;
    }
    final passed = best!.s == 0 && best.raw < 0 ? -1 : best.s;
    return (passed: passed, next: passed + 1, along: best.along, left: best.left, leftNext: way.cum[passed + 1] - best.along);
  }

  /// Which of the way's stops a bus in the arrivals at its [asked]-th is coming to, or null when it
  /// isn't this way's. At a stop both ways share, only a bus bound for this way's end is; at one
  /// passed twice, its visit says which time; at the start again, one waiting to leave isn't yet.
  static int? targetOf(RouteWay way, int asked, Bus bus) {
    final code = way.codes[asked];
    if (way.shared.contains(code) && (!way.ends.contains(bus.dest) || way.unsure.contains(code))) return null;
    final times = [for (var i = 0; i < way.codes.length; i++) if (way.codes[i] == code) i];
    final target = times.length < 2 ? asked : bus.visit == 2 ? times[1] : bus.visit == 1 ? times[0] : asked;
    return target > 0 ? target : null;
  }

  static bool _hasPlace(Bus b) => !b.rough && (b.lat ?? 0) != 0 && (b.lng ?? 0) != 0;

  /// Every bus on the way, furthest back last. [ask] gives the buses of this number in a stop's
  /// arrivals, or throws; [alive] false stops it. A stop that doesn't answer is asked once more.
  /// `failed` when that leaves no buses at all; otherwise `from` is the stop it got no further back
  /// than, there or at [max] requests, null when it got to the start.
  static Future<Found> findBuses(RouteWay way, Future<List<Bus?>> Function(String code) ask, {int max = maxAsks, bool Function()? alive}) async {
    bool live() => alive?.call() ?? true;
    final buses = <RouteBus>[];
    final last = way.codes.length - 1;
    var asks = 0;
    var i = last;
    int? from;
    var again = false;
    while (i > 0 && live()) {
      if (asks >= max) {
        from = i;
        break;
      }
      final List<Bus?> entries;
      asks++;
      try {
        entries = await ask(way.codes[i]);
      } catch (_) {
        if (!again && asks < max && live()) {
          again = true;
          continue;
        }
        if (buses.isEmpty) return (buses: buses, asks: asks, failed: true, from: i);
        from = i;
        break;
      }
      again = false;
      var ours = 0;
      var others = 0;
      int? back; // the last stop passed by the furthest back with a live position
      int? guess; // and by the furthest back without one, asked from only when there's none with
      for (final bus in entries) {
        final eta = bus?.etaMs;
        if (bus == null || eta == null) continue;
        final target = targetOf(way, i, bus);
        if (target == null) {
          others++;
          continue;
        }
        ours++;
        if (_hasPlace(bus)) {
          final at = [bus.lat!, bus.lng!];
          final on = placeOn(way, target, at, eta);
          if (on == null) continue;
          back = math.min(back ?? i - 1, on.passed);
          if (!buses.any((b) => metresAB(b.at, at) <= sameM)) {
            buses.add(RouteBus(
              at: at,
              passed: on.passed,
              next: on.next,
              along: on.along,
              min: (eta / 60000 * (on.left > 0 ? math.min(1, on.leftNext / on.left) : 1)).round(),
              load: bus.load,
            ));
          }
        } else {
          // No position, so not drawn; but one that's likely on its way may have more behind it.
          final along = way.cum[target] - eta / 60000 * _crawlMPerMin;
          if (along <= 0) continue;
          guess = math.min(guess ?? i - 1, way.cum.where((m) => m <= along).length - 1);
        }
      }
      back ??= guess;
      // None of this way's: at the end (LTA often lists only the buses leaving it) or a stop the
      // other way crowds out, the stop before it is asked instead.
      if (ours == 0 && (i == last || others > 0)) {
        i--;
        continue;
      }
      // Fewer than three and nothing else in their place: there are no more behind.
      if (back == null || (ours < 3 && others == 0)) break;
      i = back;
    }
    buses.sort((a, b) => b.along.compareTo(a.along));
    return (buses: buses, asks: asks, failed: false, from: from);
  }

  /// The buses found now matched to those on the map, each to the nearest not yet taken: the ids to
  /// keep, null for a new one.
  static List<int?> matchBuses(Map<int, List<double>> before, List<RouteBus> found) {
    final free = {...before.keys};
    return [
      for (final b in found)
        () {
          int? best;
          var bestM = glideWithinM;
          for (final id in free) {
            final m = metresAB(before[id]!, b.at);
            if (m < bestM) (best, bestM) = (id, m);
          }
          free.remove(best);
          return best;
        }(),
    ];
  }

  // ---------- its words ----------

  static String? endOf(String service, int dir) {
    final ends = BusNet.serviceInfo(service)?.dirs[dir];
    return ends != null && ends.length > 1 ? ends[1] : BusNet.rideStops(service, dir).lastOrNull;
  }

  static bool isLoop(String service) {
    final t = BusNet.terminals(service);
    return t.loop.isNotEmpty || (t.origin != null && t.origin == t.dest);
  }

  static String busName(String service) => tr('favs.bus', 'Bus {no}', {'no': service});

  // A loop that runs both ways round (358, 382) starts and ends at the one place either way, so each
  // way goes by its first stop out.
  static String _viaText(String service, int dir) => tr('mapRoute.via', 'Via {stop}', {'stop': BusNet.stopName(BusNet.runStops(service, dir)[1])});
  static String _loopText(String service, int dir) => [BusNet.endsText(service), if (BusNet.directions(service).length > 1) _viaText(service, dir)].where((s) => s.isNotEmpty).join(' · ');

  /// Where it's going, for the stop card's row and the first spoken count.
  static String headingText(String service, int dir) =>
      isLoop(service) ? _loopText(service, dir) : tr('mapRoute.to', 'To {stop}', {'stop': BusNet.stopName(endOf(service, dir) ?? '')});

  /// One way of it, for the way switch.
  static String wayText(String service, int dir) => isLoop(service) ? _viaText(service, dir) : headingText(service, dir);

  /// Where it runs from and to, for the bar.
  static String endsText(String service, int dir) {
    if (isLoop(service)) return _loopText(service, dir);
    final from = BusNet.serviceInfo(service)?.dirs[dir]?.firstOrNull ?? BusNet.runStops(service, dir).firstOrNull ?? '';
    return '${BusNet.stopName(from)} → ${BusNet.stopName(endOf(service, dir) ?? '')}';
  }

  // `short` when the round didn't get back to the start, so there may be more.
  static String countText(int n, bool short) => short
      ? tr('mapRoute.countAtLeast', 'At least {n} on the way', {'n': n})
      : n == 0
          ? tr('mapRoute.noBuses', 'No buses on the way now')
          : n == 1
              ? tr('mapRoute.countOne', '1 bus on the way')
              : tr('mapRoute.count', '{n} buses on the way', {'n': n});

  static String liveText(int n, int at, bool short) {
    final time = When.clock(at);
    if (short) return tr('mapRoute.liveAtLeast', 'At least {n} on the way, as of {time}', {'n': n, 'time': time});
    return n == 0
        ? countText(0, false)
        : n == 1
            ? tr('mapRoute.liveOne', '1 bus on the way, as of {time}', {'time': time})
            : tr('mapRoute.live', '{n} buses on the way, as of {time}', {'n': n, 'time': time});
  }

  /// What a bus's marker says: the next stop, the minutes to it, and how full it is.
  String busText(RouteBus b) {
    final stop = BusNet.stopName(way!.codes[b.next]);
    final at = b.min < 1
        ? tr('mapRoute.nextNow', 'Next stop {stop}, arriving', {'stop': stop})
        : tr('mapRoute.next', 'Next stop {stop}, about {m} min', {'stop': stop, 'm': b.min});
    return [at, Eta.loadWords(b.load)].where((s) => s.isNotEmpty).join(' · ');
  }

  // ---------- on the map ----------

  /// "14:1" to its road, or null where a piece has none, while the app's open.
  static final Map<String, List<List<double>>?> _roads = {};
  @visibleForTesting
  static void forgetRoads() => _roads.clear();

  String? service;
  int dir = 1;
  RouteWay? way;
  MapLine? _line, _casing;
  int _token = 0;
  bool _gone = false;

  final Map<int, _Mark> _marks = {};
  int _nextId = 1;

  /// The buses on the map, by their ids.
  Map<int, RouteBus> get buses => {for (final e in _marks.entries) e.key: e.value.bus};

  /// Where a bus's marker is drawn now, which a glide moves.
  List<double>? markAt(int id) => _marks[id]?.mark.at;

  /// The bus whose words are showing.
  int? openId;

  /// The live line, and what a screen reader's told.
  String live = '';
  String said = '';
  String? _count;

  bool get isUp => way != null;

  /// Whether the way up calls at this stop.
  bool callsAt(String code) => isUp && BusNet.runStops(service!, dir).contains(code);

  /// The route up, one way of it, or its first. False when there's no such bus, or no route list to
  /// find it in.
  Future<bool> show(String typed, [int? want]) async {
    final mine = ++_token;
    try {
      await Stops.load();
      await BusNet.load();
    } catch (_) {
      return false;
    }
    if (mine != _token) return true;
    final no = BusNet.spelled(typed);
    if (no == null) return false;
    final dirs = BusNet.directions(no);
    final d = dirs.contains(want) ? want! : dirs.first;
    final w = wayOf(no, d);
    if (w.points.length < 2) return false;
    _takeDown();
    final key = '$no:$d';
    w.road = _roads[key];
    service = no;
    dir = d;
    way = w;
    final path = w.road ?? w.points;
    ink.routeUp = true;
    _casing = ink.line('lines', path, color: Colors.white, width: 10, opacity: 0.95);
    _line = ink.line('lines', path, color: colour, width: 6, z: 1);
    final drawn = <String>{};
    for (var i = 0; i < w.codes.length; i++) {
      final code = w.codes[i];
      if (drawn.add(code)) {
        ink.dot('stops', w.points[i], radius: 6, far: 2.5, stroke: colour, weight: 3, fill: Colors.white, label: BusNet.stopName(code), pick: MapPick.stop(code), z: 2);
      }
    }
    unfollow();
    _startRounds();
    fit(path);
    if (!_roads.containsKey(key)) unawaited(_findRoad(key, w, mine));
    return true;
  }

  /// The road, piece by piece: a piece without one stays straight. Kept only once every piece has
  /// answered, so one that didn't is asked for again the next time.
  Future<void> _findRoad(String key, RouteWay w, int mine) async {
    final parts = roadParts(w.points);
    var all = true;
    final got = await Future.wait([
      for (final pts in parts)
        () async {
          try {
            final r = await Api.map('road', query: {'points': pts.map((p) => '${p[0].toStringAsFixed(5)},${p[1].toStringAsFixed(5)}').join(';')});
            return LiveMap.pathOf(r['path']);
          } catch (_) {
            all = false;
            return const <List<double>>[];
          }
        }(),
    ]);
    final road = got.any((p) => p.length >= 2) ? [for (final (i, p) in got.indexed) ...(p.length >= 2 ? p : parts[i])] : null;
    if (all) _roads[key] = road;
    if (road == null || mine != _token || way != w) return;
    w.road = road;
    _casing!.points = road;
    _line!.points = road;
    ink.changed();
  }

  void _takeDown() {
    _stopRounds();
    _glide?.cancel();
    _glide = null;
    if (!isUp) return;
    way = null;
    service = null;
    openId = null;
    _marks.clear();
    ink.routeUp = false;
    for (final group in ['lines', 'stops', 'buses']) {
      ink.clear(group);
    }
  }

  /// Put away, and nothing more asked for.
  void clear() {
    _token++;
    if (!isUp) return;
    _takeDown();
    notifyListeners();
  }

  @override
  void dispose() {
    _gone = true;
    _token++;
    _stopRounds();
    _glide?.cancel();
    Net.off.removeListener(_netChanged);
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  // ---------- rounds ----------

  Timer? _timer;
  Object? _calling; // the round under way
  int _askedAt = 0;
  bool _awake = _isAwake(WidgetsBinding.instance.lifecycleState); // the app's on the screen
  bool _inFront = true; // and Explorer is, with no other screen over it

  bool get _onScreen => _awake && _inFront;

  // A window without the focus is still seen, as the desktop's behind another is.
  static bool _isAwake(AppLifecycleState? s) => s == null || s == AppLifecycleState.resumed || s == AppLifecycleState.inactive;

  void _say(String text, String? count) {
    live = text;
    if (count != null && count != _count) {
      // The bus, where it's going and its count as a route goes up; then only the count, only when
      // it changes.
      said = _count == null ? '${busName(service!)}. ${headingText(service!, dir)}. $count' : count;
      _count = count;
    }
    notifyListeners();
  }

  void _sayOffline() {
    final text = tr('mapRoute.offline', 'Live buses need a connection.');
    _drawBuses(const []);
    _say(text, text);
  }

  void _startRounds() {
    _stopRounds();
    _askedAt = 0;
    _count = null;
    said = '';
    _say(tr('mapRoute.finding', 'Finding its buses…'), null);
    unawaited(_round());
  }

  void _stopRounds() {
    _timer?.cancel();
    _timer = null;
    _calling = null;
  }

  /// The next round, everyMs after the last began.
  void _wait() {
    _timer?.cancel();
    _timer = Timer(Duration(milliseconds: (_askedAt + everyMs - When.nowMs()).clamp(0, everyMs)), _round);
  }

  Future<void> _round() async {
    final w = way;
    if (w == null || _calling != null || !_onScreen) return;
    _askedAt = When.nowMs();
    if (Net.off.value) {
      _sayOffline();
      return _wait();
    }
    final no = service!;
    final mine = _calling = Object();
    bool alive() => !_gone && _calling == mine;
    Future<List<Bus?>> ask(String code) async => [
          for (final s in (await Arrivals.fetch(code, no)).services)
            if (s.serviceNo.toUpperCase() == no.toUpperCase()) ...s.buses,
        ];
    final got = await findBuses(w, ask, alive: alive);
    if (!alive()) return;
    _calling = null;
    if (got.failed) {
      _sayOffline();
    } else {
      final found = got.buses;
      for (final b in found) {
        b.seen = _askedAt;
      }
      final from = got.from;
      if (from != null) found.addAll(_keptBuses(found, w.cum[from]));
      _drawBuses(found);
      _say(liveText(found.length, _askedAt, from != null), countText(found.length, from != null));
    }
    _wait();
  }

  void _seen(bool was) {
    if (!isUp || was == _onScreen) return;
    if (_onScreen) {
      _wait();
    } else {
      // One cut short is asked for again as soon as it's back.
      if (_calling != null) _askedAt = 0;
      _stopRounds();
    }
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    final was = _onScreen;
    _awake = _isAwake(state);
    _seen(was);
  }

  /// Whether Explorer itself is on the screen, or under another.
  set inFront(bool v) {
    final was = _onScreen;
    _inFront = v;
    _seen(was);
  }

  void _netChanged() {
    if (!isUp) return;
    _stopRounds();
    unawaited(_round());
  }

  // ---------- the buses ----------

  Map<int, List<double>> get _places => {for (final e in _marks.entries) e.key: e.value.bus.at};

  /// The buses on the map a round didn't get back as far as, those before [along] metres of the way,
  /// to stay as they were.
  List<RouteBus> _keptBuses(List<RouteBus> found, double along) {
    final seen = matchBuses(_places, found);
    return [
      for (final e in _marks.entries)
        if (!seen.contains(e.key) && e.value.bus.along < along && _askedAt - e.value.bus.seen <= keepMs) e.value.bus,
    ];
  }

  // Kept and moved where it's the same bus as last round, so one with its words open, or the focus
  // on it, stays so.
  void _drawBuses(List<RouteBus> found) {
    final ids = matchBuses(_places, found);
    _marks.removeWhere((id, m) {
      if (ids.contains(id)) return false;
      ink.marks['buses']?.remove(m.mark);
      if (openId == id) openId = null;
      return true;
    });
    for (final (i, b) in found.indexed) {
      final m = _marks[ids[i]];
      if (m == null) {
        final id = _nextId++;
        _marks[id] = _Mark(ink.mark('buses', b.at, artOf(b.load), z: 9, bus: id), b);
        continue;
      }
      m.bus = b;
      m.mark.art = artOf(b.load);
      m.from = still() ? null : m.mark.at;
      if (m.from == null) m.mark.at = b.at;
    }
    _startGlide();
    moved();
  }

  Timer? _glide;

  /// Whether its buses are moving to where a round found them.
  bool get gliding => _glide?.isActive ?? false;
  void _startGlide() {
    _glide?.cancel();
    _glide = null;
    if (!_marks.values.any((m) => m.from != null)) return;
    var step = 0;
    _glide = Timer.periodic(_glideTick, (t) {
      final f = math.min(1.0, ++step / _glideSteps);
      final e = f * (2 - f);
      for (final m in _marks.values) {
        final a = m.from;
        if (a == null) continue;
        final b = m.bus.at;
        m.mark.at = [a[0] + (b[0] - a[0]) * e, a[1] + (b[1] - a[1]) * e];
        if (f == 1) m.from = null;
      }
      if (f == 1) t.cancel();
      moved();
    });
  }

  /// The markers in the look on show now: light or dark, High contrast.
  void restyle() {
    for (final m in _marks.values) {
      m.mark.art = artOf(m.bus.load);
    }
  }

  /// A bus's words over it, or put away if they're showing; null for none.
  void openBus(int? id) {
    final next = id == openId ? null : id;
    if (next == openId) return;
    openId = next;
    notifyListeners();
  }
}

// ---------- the bar at the foot ----------

class MapRouteBar extends StatelessWidget {
  const MapRouteBar({super.key, required this.route, required this.shape, required this.elevation});
  final MapRoute route;
  final ShapeBorder shape;
  final double elevation;

  @override
  Widget build(BuildContext context) {
    final sg = context.sg;
    final service = route.service;
    if (service == null) return const SizedBox.shrink();
    final dirs = BusNet.directions(service);
    final name = MapRoute.busName(service);
    final ends = MapRoute.endsText(service, route.dir);
    return Semantics(
      container: true,
      explicitChildNodes: true,
      child: Material(
        color: sg.surfaceStrong,
        elevation: elevation,
        shape: shape,
        // Scrolled where there isn't room for all of it: big text on a phone on its side.
        child: SingleChildScrollView(
          padding: const EdgeInsets.fromLTRB(12, 8, 8, 10),
          child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
            Row(children: [
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                decoration: BoxDecoration(color: MapRoute.colour, borderRadius: BorderRadius.circular(10), border: Border.all(color: Colors.white, width: 1.5)),
                child: Text(name, style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w700, fontSize: 15)),
              ),
              const SizedBox(width: 10),
              Expanded(child: Text(ends, maxLines: 2, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 13, height: 1.3))),
              IconButton(tooltip: tr('mapRoute.close', 'Put the route away'), onPressed: route.clear, icon: const Icon(Icons.close, size: 20)),
            ]),
            if (dirs.length > 1)
              Padding(
                padding: const EdgeInsets.only(top: 4, right: 4),
                child: Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                  for (final (i, d) in dirs.indexed) ...[if (i > 0) const SizedBox(width: 8), Expanded(child: _way(context, service, d))],
                ]).intrinsic(),
              ),
            Padding(
              padding: const EdgeInsets.only(top: 8, right: 4),
              child: Row(children: [
                Expanded(child: Text(route.live, style: TextStyle(fontSize: 13, color: sg.muted))),
                // Said only when the count changes, not with each round's time.
                Semantics(container: true, liveRegion: true, label: route.said, child: const SizedBox(width: 1, height: 1)),
              ]),
            ),
          ]),
        ),
      ),
    );
  }

  Widget _way(BuildContext context, String service, int d) {
    final sg = context.sg;
    final on = d == route.dir;
    return Semantics(
      button: true,
      toggled: on,
      child: Material(
        color: on ? sg.pick : sg.surface,
        shape: AppLook.I.pillShape(BorderSide(color: on ? sg.pick : sg.muted)),
        child: InkWell(
          key: ValueKey('mapRoute.way:$d'),
          customBorder: AppLook.I.pillShape(),
          onTap: () => on ? null : route.show(service, d),
          child: ConstrainedBox(
            constraints: const BoxConstraints(minHeight: 44),
            child: Center(
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 7),
                child: Text(MapRoute.wayText(service, d), textAlign: TextAlign.center, style: TextStyle(fontSize: 13, height: 1.25, color: on ? sg.onPick : sg.ink, fontWeight: FontWeight.w600)),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

extension on Row {
  /// Its children as tall as the tallest, for words that wrap onto more lines one way.
  Widget intrinsic() => IntrinsicHeight(child: this);
}

// ---------- the buses, over the map's own markers ----------

/// Each bus's words, for the keyboard and a screen reader, over the marker the map draws; and the
/// open one's in a bubble. A tap goes through to the map, which knows its markers (live_map.dart).
class MapRouteBuses extends StatelessWidget {
  const MapRouteBuses({super.key, required this.route, required this.at, required this.room, required this.onReach});
  final MapRoute route;

  /// Where each is on the screen.
  final Map<int, Offset> at;

  /// The map clear of the bars.
  final Rect room;

  /// The focus is on a bus that's off the screen.
  final void Function(int id) onReach;

  @override
  Widget build(BuildContext context) {
    final sg = context.sg;
    final buses = route.buses;
    final open = route.openId;
    final openAt = open == null ? null : at[open];
    final openBus = buses[open];
    final seen = room.inflate(16);
    // Tab goes through them along the way, not by where they are on the screen, which changes as the
    // focus brings the map to each.
    return FocusTraversalGroup(
      policy: OrderedTraversalPolicy(),
      child: Stack(fit: StackFit.expand, children: [
        for (final MapEntry(key: id, value: b) in buses.entries)
          if (at[id] case final Offset p)
            Positioned(
              key: ValueKey('mapRoute.bus:$id'),
              // One off the screen waits at its edge, so the focus can still come to it.
              left: p.dx.clamp(room.left + 24, math.max(room.left + 24, room.right - 24)) - 24,
              top: p.dy.clamp(room.top + 24, math.max(room.top + 24, room.bottom - 24)) - 24,
              child: FocusTraversalOrder(
                order: NumericFocusOrder(-b.along),
                child: _BusSpot(
                  label: '${MapRoute.busName(route.service!)}. ${route.busText(b)}',
                  open: id == open,
                  onTap: () => route.openBus(id),
                  onFocus: () {
                    if (!room.deflate(16).contains(p)) onReach(id);
                  },
                ),
              ),
            ),
        if (openAt != null && openBus != null && seen.contains(openAt))
          IgnorePointer(
            child: ExcludeSemantics(
              child: CustomSingleChildLayout(
                delegate: _TipLayout(openAt, room),
                child: Container(
                  key: const ValueKey('mapRoute.tip'),
                  constraints: const BoxConstraints(maxWidth: 230),
                  padding: const EdgeInsets.symmetric(horizontal: 11, vertical: 7),
                  decoration: BoxDecoration(color: sg.ink, borderRadius: BorderRadius.circular(10)),
                  child: Text(route.busText(openBus), style: TextStyle(color: sg.bg, fontWeight: FontWeight.w600, fontSize: 13, height: 1.35)),
                ),
              ),
            ),
          ),
      ]),
    );
  }
}

class _BusSpot extends StatefulWidget {
  const _BusSpot({required this.label, required this.open, required this.onTap, required this.onFocus});
  final String label;
  final bool open;
  final VoidCallback onTap;
  final VoidCallback onFocus;

  @override
  State<_BusSpot> createState() => _BusSpotState();
}

class _BusSpotState extends State<_BusSpot> {
  bool _on = false;

  @override
  Widget build(BuildContext context) => Semantics(
        button: true,
        label: widget.label,
        expanded: widget.open,
        onTap: widget.onTap,
        onDidGainAccessibilityFocus: widget.onFocus,
        child: Focus(
          onFocusChange: (on) {
            setState(() => _on = on);
            if (on) widget.onFocus();
          },
          onKeyEvent: (_, e) {
            if (e is! KeyDownEvent || (e.logicalKey != LogicalKeyboardKey.enter && e.logicalKey != LogicalKeyboardKey.space)) return KeyEventResult.ignored;
            widget.onTap();
            return KeyEventResult.handled;
          },
          child: IgnorePointer(
            child: Container(
              width: 48,
              height: 48,
              decoration: _on ? BoxDecoration(shape: BoxShape.circle, border: Border.all(color: context.sg.brandInk, width: 3)) : null,
            ),
          ),
        ),
      );
}

/// A bus's words over it, moved along to stay on the screen, or under it with no room over it.
class _TipLayout extends SingleChildLayoutDelegate {
  _TipLayout(this.at, this.room);
  final Offset at;
  final Rect room;

  @override
  BoxConstraints getConstraintsForChild(BoxConstraints constraints) => constraints.loosen();

  @override
  Offset getPositionForChild(Size size, Size child) {
    const gap = 27.0;
    final over = at.dy - gap - child.height;
    return Offset(
      (at.dx - child.width / 2).clamp(room.left + 8, math.max(room.left + 8, room.right - child.width - 8)),
      over >= room.top ? over : at.dy + gap,
    );
  }

  @override
  bool shouldRelayout(_TipLayout old) => old.at != at || old.room != room;
}

// ---------- picking one by its number ----------

/// The sheet to type a bus number in: the buses that start with it, each with where it runs. Enter
/// takes the first.
class BusRoutePicker extends StatefulWidget {
  const BusRoutePicker({super.key, this.typed = ''});
  final String typed;

  /// The bus picked, or null.
  static Future<String?> open(BuildContext context, [String typed = '']) =>
      AppSheet.show<String>(context: context, isScrollControlled: true, builder: (_) => BusRoutePicker(typed: typed));

  @override
  State<BusRoutePicker> createState() => _BusRoutePickerState();
}

class _BusRoutePickerState extends State<BusRoutePicker> {
  late final _q = TextEditingController(text: widget.typed);
  final _focus = FocusNode();
  bool _failed = false; // the route list never came

  @override
  void initState() {
    super.initState();
    if (!BusNet.ready || !Stops.ready) {
      () async {
        try {
          await Stops.load();
          await BusNet.load();
        } catch (_) {
          _failed = true;
        }
        if (mounted) setState(() {});
      }();
    }
  }

  @override
  void dispose() {
    _q.dispose();
    _focus.dispose();
    super.dispose();
  }

  List<String> get _found => BusNet.matchServices(_q.text, MapRoute.matches);

  @override
  Widget build(BuildContext context) {
    final sg = context.sg;
    final q = _q.text.trim();
    final found = _found;
    final note = q.isEmpty || found.isNotEmpty
        ? ''
        : BusNet.ready
            ? tr('mapRoute.none', 'No bus starts with {q}.', {'q': q})
            : _failed
                ? tr('route.loadFailed', 'Could not load route information.')
                : tr('mapRoute.loading', 'Loading bus routes…');
    return SafeArea(
      child: Padding(
        padding: EdgeInsets.only(bottom: MediaQuery.viewInsetsOf(context).bottom),
        // All of it scrolls: over the keyboard, a phone on its side or big text has no room for a list
        // under the box that scrolls by itself.
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxHeight: 560),
          child: SingleChildScrollView(
            padding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
            child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              Row(children: [
                Expanded(child: Text(tr('mapRoute.button', 'Bus route'), style: Theme.of(context).textTheme.titleLarge)),
                // The desktop's dialog has its own.
                if (!AppSheet.onDesktop) IconButton(tooltip: tr('common.close', 'Close'), onPressed: () => Navigator.of(context).pop(), icon: const Icon(Icons.close)),
              ]),
              Text(tr('mapRoute.text', 'Type a bus number for its route on the map, and where its buses are now.'), style: TextStyle(color: sg.muted)),
              const SizedBox(height: 10),
              TextField(
                key: const ValueKey('mapRoute.input'),
                controller: _q,
                focusNode: _focus,
                autofocus: true,
                autocorrect: false,
                enableSuggestions: false,
                textCapitalization: TextCapitalization.characters,
                textInputAction: TextInputAction.go,
                inputFormatters: [LengthLimitingTextInputFormatter(4)],
                decoration: InputDecoration(labelText: tr('mapRoute.placeholder', 'Bus number')),
                onChanged: (_) => setState(() {}),
                // Enter with nothing found keeps the box as it is.
                onEditingComplete: () {},
                onSubmitted: (_) {
                  if (_found.isNotEmpty) {
                    Navigator.of(context).pop(_found.first);
                  } else {
                    _focus.requestFocus();
                  }
                },
              ),
              Semantics(
                container: true,
                liveRegion: true,
                child: note.isEmpty ? const SizedBox(height: 8) : Padding(padding: const EdgeInsets.only(top: 10), child: Text(note, style: TextStyle(color: sg.muted))),
              ),
              if (found.isNotEmpty)
                Material(
                  type: MaterialType.transparency,
                  child: Column(children: [
                    for (final no in found)
                      ListTile(
                        contentPadding: EdgeInsets.zero,
                        leading: BusBadge(no, size: 18),
                        title: Text(MapRoute.busName(no)),
                        subtitle: Text(BusNet.endsText(no)),
                        onTap: () => Navigator.of(context).pop(no),
                      ),
                  ]),
                ),
            ]),
          ),
        ),
      ),
    );
  }
}
