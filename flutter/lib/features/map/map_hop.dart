// Explorer's arrows round a stop's or station's card (map_card.dart): one for each stop or station
// next to it, placed round the card at the way it really lies on the map, in its line's or bus's
// colour, to hop the card there. The site's js/map-hop.js; keep in step.
//
//   A station   every station next to it on every line through it, from rail.json's links: at an
//               interchange every line's both ways, at a branch all three, on a loop round it.
//   A bus stop  every different stop a bus goes to next from here, or came from, its buses named;
//               or, once a bus is followed (the card's Arrows follow), only that bus's. Shuttle
//               routes through it too.
//   A shuttle   the stops next to it on each shuttle route through it.
//   stop
//
// Where one arrow leads somewhere on more than one line or route (City Hall to Raffles Place, Promenade
// to Bayfront, a stop next on two shuttle routes), `colours` has each, in the order the map's
// interchange pills have them, and the card splits the arrow's circle on the pills' slant.
import 'dart:math' as math;

import 'package:material_ui/material_ui.dart';

import '../../data/campus.dart';
import '../../data/network.dart';
import '../../data/stations.dart';
import '../../data/stops.dart';
import '../nav/doors.dart' show lineColour;
import 'live_map.dart' show MapPick;

class HopTarget {
  HopTarget(this.pick, this.lat, this.lng, this.name, Color colour, this.label, this.way) : colours = [colour];
  final MapPick pick;
  final double lat;
  final double lng;
  final String name;
  /// Each line's or route's colour it leads on, in the interchange pills' order; usually one.
  List<Color> colours;
  Color get colour => colours.first;
  String label;
  String way; // next, prev, both
}

class MapHop {
  MapHop._();

  static const busColour = Color(0xFF1F9D55);

  /// The pills' order (live_map.dart, _colourOrder): green, red, purple, orange, blue, brown, then the
  /// rest.
  static const _order = [0xFF009645, 0xFFD42E12, 0xFF9900AA, 0xFFFA9E0D, 0xFF005EC4, 0xFF9D5B25, 0xFF748477];
  static int _rank(Color c) {
    final i = _order.indexOf(c.toARGB32());
    return i == -1 ? _order.length : i;
  }

  static void _addColour(HopTarget n, Color c) {
    if (n.colours.contains(c)) return;
    n.colours = [...n.colours, c]..sort((a, b) => _rank(a).compareTo(_rank(b)));
  }
  static Map? _rail;

  static String _lineCode(String c) => RegExp(r'^[A-Z]+').firstMatch(c.toUpperCase())?.group(0) ?? '';

  /// For tests: rail.json as it'd be loaded.
  @visibleForTesting
  static set rail(Map? r) => _rail = r;

  static Future<Map?> _loadRail() async {
    if (_rail != null) return _rail;
    final got = await Stations.siteData('rail.json', 'app.rail_json').catchError((_) => null);
    if (got is Map) _rail = got;
    return _rail;
  }

  static List<HopTarget> _stations(List<String> codes) {
    final rail = _rail;
    if (rail == null) return const [];
    final stations = (rail['stations'] as List).cast<Map>();
    final want = codes.toSet();
    final i = stations.indexWhere((s) => (s['codes'] as List).any((c) => want.contains('$c')));
    if (i == -1) return const [];
    final by = <int, HopTarget>{};
    for (final line in (rail['lines'] as List).cast<Map>()) {
      final stops = [for (final x in line['stops'] as List) (x as num).toInt()];
      final lineCodes = [for (final c in line['codes'] as List) '$c'];
      final at = stops.indexOf(i);
      if (at == -1) continue;
      for (final link in (line['links'] as List).cast<List>()) {
        final a = (link[0] as num).toInt(), b = (link[1] as num).toInt();
        if (a != at && b != at) continue;
        final j = a == at ? b : a;
        final other = stops[j];
        final s = stations[other];
        final code = _lineCode(lineCodes[j]);
        final had = by[other];
        if (had != null) {
          // Its lines named in the order its colours are drawn: "EW · NS", green then red.
          final names = {...had.label.split(' · '), code}.toList()..sort((x, y) => _rank(lineColour(x)).compareTo(_rank(lineColour(y))));
          had.label = names.join(' · ');
          _addColour(had, lineColour(lineCodes[j]));
          continue;
        }
        final name = '${s['name']}'.trim();
        final lat = (s['lat'] as num).toDouble(), lng = (s['lng'] as num).toDouble();
        by[other] = HopTarget(MapPick.station(name, [for (final c in s['codes'] as List) '$c'], lat, lng), lat, lng, name, lineColour(lineCodes[j]), code, 'both');
      }
    }
    return by.values.toList();
  }

  static int _byNumber(String a, String b) {
    final x = int.tryParse(RegExp(r'^\d+').firstMatch(a)?.group(0) ?? ''), y = int.tryParse(RegExp(r'^\d+').firstMatch(b)?.group(0) ?? '');
    if (x != null && y != null && x != y) return x.compareTo(y);
    return a.compareTo(b);
  }

  static List<HopTarget> _stops(String code, String? follow) {
    if (!BusNet.ready) return const [];
    final out = <String, ({Set<String> buses, Set<String> ways})>{};
    void add(String? n, String bus, String way) {
      if (n == null || n == code) return;
      final e = out.putIfAbsent(n, () => (buses: <String>{}, ways: <String>{}));
      e.buses.add(bus);
      e.ways.add(way);
    }

    for (final svc in follow != null ? [follow] : BusNet.servicesAtStop(code)) {
      for (final dir in BusNet.directions(svc)) {
        final stops = BusNet.runStops(svc, dir);
        for (var i = 0; i < stops.length; i++) {
          if (stops[i] != code) continue;
          add(i > 0 ? stops[i - 1] : null, svc, 'prev');
          add(i < stops.length - 1 ? stops[i + 1] : null, svc, 'next');
        }
      }
    }
    final list = <HopTarget>[];
    out.forEach((n, e) {
      final s = Stops.of(n);
      if (s?.lat == null) return;
      final buses = e.buses.toList()..sort(_byNumber);
      list.add(HopTarget(MapPick.stop(n), s!.lat!, s.lng!, s.name.isNotEmpty ? s.name : n, busColour,
          buses.length > 4 ? '${buses.take(4).join(', ')} +${buses.length - 4}' : buses.join(', '), e.ways.length > 1 ? 'both' : e.ways.first));
    });
    return list;
  }

  static Color _hex(String c) => Color(int.tryParse('FF${c.replaceFirst('#', '')}', radix: 16) ?? 0xFF7A4FD6);

  static List<HopTarget> _shuttles(String key, String? only) {
    final here = Campus.at(key);
    if (here == null) return const [];
    final out = <HopTarget>[];
    for (final (:route, i: _) in here.routes) {
      if (only != null && route.key != only) continue;
      final keys = route.keys;
      for (var i = 0; i < keys.length; i++) {
        if (keys[i] != here.key) continue;
        final prev = i > 0 ? keys[i - 1] : route.loop && keys.length > 1 ? keys[keys.length - 2] : null;
        final next = i < keys.length - 1 ? keys[i + 1] : route.loop && keys.length > 1 ? keys[1] : null;
        for (final (nk, way) in [(prev, 'prev'), (next, 'next')]) {
          final s = nk != null && nk != here.key ? Campus.at(nk) : null;
          if (s == null) continue;
          out.add(HopTarget(s.lta ? MapPick.stop(s.key) : MapPick.campus(s.key), s.lat, s.lng, s.name, _hex(route.colour), route.code, way));
        }
      }
    }
    return out;
  }

  /// Every neighbour of a pick, one arrow each: two that lead to the same place become one. `follow`,
  /// a bus ("12") or a shuttle route ("campus:nus:A1").
  static Future<List<HopTarget>> neighbours(MapPick pick, {String? follow}) async {
    var list = <HopTarget>[];
    final shuttleOnly = follow?.startsWith('campus:') == true;
    final route = shuttleOnly ? follow!.substring(7) : null;
    if (pick.kind == 'station') {
      await _loadRail();
      list = _stations(pick.codes);
    } else if (pick.kind == 'stop') {
      if (!BusNet.ready) await BusNet.load().catchError((_) {});
      list = [if (!shuttleOnly) ..._stops(pick.code!, follow), if (follow == null || shuttleOnly) ..._shuttles(pick.code!, route)];
    } else if (pick.kind == 'campus') {
      list = _shuttles(pick.code!, route);
    }
    final seen = <String, HopTarget>{};
    for (final n in list) {
      final k = n.pick.key;
      final had = seen[k];
      if (had != null) {
        if (!had.label.split(', ').contains(n.label)) had.label = '${had.label}, ${n.label}';
        // A stop next on a bus and a shuttle stays the bus's green; two shuttle routes, both colours.
        if (!had.colours.contains(busColour)) {
          for (final c in n.colours) {
            if (c != busColour) _addColour(had, c);
          }
        }
        if (had.way != n.way) had.way = 'both';
        continue;
      }
      seen[k] = n;
    }
    return seen.values.toList();
  }

  /// The screen angle (degrees, 0 right, 90 down) from `from` to `to` on a map turned `bearing`
  /// degrees, north up at 0.
  static double angle(double lat0, double lng0, double lat, double lng, double bearing) {
    final dx = (lng - lng0) * math.cos(lat0 * math.pi / 180);
    final dy = -(lat - lat0);
    return math.atan2(dy, dx) * 180 / math.pi - bearing;
  }

  /// Spreads angles closer than `gap` degrees, so no arrow sits on another (the site's spread).
  static List<double> spread(List<double> degs, {double gap = 26}) {
    final order = [for (var i = 0; i < degs.length; i++) [((degs[i] % 360) + 360) % 360, i.toDouble()]]..sort((a, b) => a[0].compareTo(b[0]));
    if (order.length > 1) {
      for (var pass = 0; pass < 4; pass++) {
        for (var k = 0; k < order.length; k++) {
          final a = order[k], b = order[(k + 1) % order.length];
          final diff = ((b[0] - a[0]) + 360) % 360;
          if (diff < gap) {
            final push = (gap - diff) / 2;
            a[0] = (a[0] - push + 360) % 360;
            b[0] = (b[0] + push) % 360;
          }
        }
      }
    }
    final out = List<double>.filled(degs.length, 0);
    for (final o in order) {
      out[o[1].toInt()] = o[0];
    }
    return out;
  }

  /// The arrow nearest the way an arrow key points (degrees), within 80, or null.
  static int? nearestTo(List<double> degs, double keyDeg) {
    int? best;
    var bestDiff = 80.0;
    for (var i = 0; i < degs.length; i++) {
      final d = (((degs[i] - keyDeg + 540) % 360) - 180).abs();
      if (d < bestDiff) {
        best = i;
        bestDiff = d;
      }
    }
    return best;
  }
}
