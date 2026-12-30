// The live map (the site's js/map.js and js/map-engine.js): full screen, following where you are,
// drawn by MapLibre over OpenFreeMap's vector tiles (Liberty in light mode, Dark in dark mode),
// the buildings standing up in 3D when it's tilted by its handle. It takes the place of
// sending you off to Google Maps, in five ways:
//
//   LiveMap.walkTo(place)  walking directions to a stop or place, turn by turn, from where you
//                          are (a stop's Directions, a walk in Navigate, #map/ links), by bike
//                          (cycle) or car (drive) for Navigate's Cycle it and Drive it. The route
//                          is /api/walk's, asked for again if you stray from it.
//   LiveMap.trip()         the trip being followed (features/trips/trip.dart): every ride and
//                          walk on it, the stops, where you get off, and you. A bus ride along its
//                          road (/api/road), a train along its track (data/rail_tracks.dart), a
//                          walk along its streets.
//   LiveMap.follow(data)   someone's shared trip: where they are, the way they're going and
//                          where to, updated as their link is.
//   LiveMap.explore()      Explorer, from its Edge Tray button: every bus stop and MRT and LRT
//                          station as a dot over the lines in their colours, and you. A tap on a
//                          dot opens its card (map_card.dart). Layers turns each off or on
//                          (sgbus_explorer_layers, the ones turned off); Save the map keeps
//                          Singapore's for offline (map_save.dart). A shuttle route that has ended
//                          (data/campus.dart), and its own stops, leave Shuttle bus routes and
//                          Shuttle bus stops for Discontinued shuttles, drawn faint and dashed,
//                          off until it's turned on (sgbus_explorer_layers_on) and in Layers only
//                          once a route has ended. Bus route draws a bus's whole route and its
//                          buses now (map_route.dart), as a bus's pill on a stop's card does.
//   LiveMap.bus(no, dir)   Explorer on a bus's route, one way of it: Show on map in the bus's
//                          route and #busmap/ links.
//   LiveMap.traffic(...)   the traffic on a bus's way: its road, orange where it's slow and red
//                          where it's jammed, by LTA's live speeds (/api/traffic), its incidents.
//
// It opens at street level on you and keeps following, MapLibre's own tracking holding your dot
// in the middle of the screen; a drag stops that, Recentre goes back to it, Overview shows the
// whole way. Your dot is MapLibre's own, its arrow turning with the
// phone's compass; Turn the map with the way you face turns the map with it. Two fingers only
// pan and pinch and twist it: MapLibre's own two-finger tilt starts on any small drift up or down
// and stops the pan until they lift, so it's off, and a handle tilts and turns it instead
// (orbit_handle.dart).
//
// When the fixes stop, in a tunnel or anywhere else, your dot carries on along your route on a walk,
// a ride, a drive or a bus, from your last speed (dead_reckon.dart), and says it's an estimate,
// until a good fix puts it right. It's the map's and its directions' only: a trip's alert and its
// coins go by real fixes. Off the route, a walk, a ride or a drive is planned again from where you
// are; a drive goes by which way you're heading, as a road above a tunnel is no use to one in it.
//
// Where the platform's map can't be drawn (tests and the guide's screenshots), MapPreview draws
// the same lines and dots on a plain ground, so every panel round it can still be seen.
//
// On the desktop (Windows, macOS, Linux) the map is MapLibre GL JS in a WebView instead
// (web/web_map_view.dart), behind the same SgMap widget and SgMapController calls (sg_map.dart),
// so everything here is shared. It has no location dot of its own, so yours is drawn here, as
// MapPreview's is, and kept in view by the camera; and as a computer has no compass, there's no
// Turn the map with the way you face.
import 'dart:async';
import 'dart:math' as math;

import 'package:material_ui/material_ui.dart';
import 'package:maplibre_gl/maplibre_gl.dart';
import 'package:sensors_plus/sensors_plus.dart';

import '../../api/api.dart';
import '../../api/net.dart';
import '../../app/nav.dart';
import '../../data/campus.dart';
import '../../data/crowd.dart';
import '../../data/geo.dart';
import '../../data/lifts.dart';
import '../../data/skips.dart';
import '../../data/network.dart';
import '../../data/location.dart';
import '../../data/rail_tracks.dart';
import '../../data/stations.dart';
import '../../data/stops.dart';
import '../../data/store.dart';
import '../../data/when.dart';
import '../../i18n/i18n.dart';
import '../../native/native_bridge.dart';
import '../../theme/theme.dart';
import '../../widgets/approximate_note.dart';
import '../nav/doors.dart' show lineColour;
import '../nav/nav_page.dart';
import '../timings/stop_screen.dart';
import '../trips/trip.dart';
import 'dead_reckon.dart';
import 'map_card.dart';
import 'map_marks.dart';
import '../tour/tour.dart';
import 'map_pack.dart';
import 'map_route.dart';
import 'map_save.dart';
import 'orbit_handle.dart';
import 'sg_map.dart';
import 'two_finger_drag.dart';

// ---------- what's drawn ----------

class MapLine {
  MapLine(this.points, {required this.color, this.width = 5, this.opacity = 1, this.dash = false, this.z = 0});
  List<List<double>> points;
  final Color color;
  final double width;
  final double opacity;
  final bool dash;
  final int z;
}

class MapDot {
  MapDot(this.at, {required this.fill, this.stroke = Colors.white, this.radius = 7, this.weight = 3, this.fillOpacity = 1, this.label, this.pick, this.z = 0, this.far});
  List<double> at;
  final Color fill;
  final Color stroke;
  final double radius;

  /// Its radius zoomed out, for a route's many stops, growing to [radius] closer in.
  final double? far;
  final double weight;
  final double fillOpacity;
  final String? label;
  final MapPick? pick;
  final int z;

  /// Its radius and its edge at [zoom].
  (double, double) sizeAt(double zoom) {
    final f = far;
    if (f == null) return (radius, weight);
    final t = ((zoom - farZoom) / (nearZoom - farZoom)).clamp(0.0, 1.0);
    return (f + (radius - f) * t, weight * (1 + t) / 2);
  }

  static const farZoom = 11.0;
  static const nearZoom = 14.0;
}

/// A disc of so many metres round a point, as a fill: an accuracy ring.
class MapDisc {
  MapDisc(this.at, this.metres, {required this.fill, this.opacity = 0.15});
  List<double> at;
  double metres;
  final Color fill;
  final double opacity;
}

/// A stop or station on the map, for Explorer: a dot from its zoom on.
class MapPoi {
  const MapPoi(this.kind, this.lat, this.lng, {required this.pick, this.color, this.colors = const []});
  final String kind; // stop, station, campus, discontinued (an ended shuttle's own stop)
  final double lat;
  final double lng;
  final MapPick pick;
  final Color? color;
  final List<Color> colors; // an interchange's lines
}

/// What a tap at [lat], [lng] opens, of the dots within a finger's width of it: a dot that says
/// what it is, then a station, then the stop nearest the tap, an LTA one or a campus one, as a
/// campus stop can be across the road from an LTA one. Null for none of those.
MapPick? tappedPick(Iterable<MapDot> dots, Iterable<MapPoi> pois, double lat, double lng) {
  for (final d in dots) {
    if (d.pick != null) return d.pick;
  }
  for (final p in pois) {
    if (p.kind == 'station') return p.pick;
  }
  MapPick? nearest;
  var best = double.infinity;
  for (final p in pois) {
    final m = metresBetween(lat, lng, p.lat, p.lng);
    if (m < best) {
      best = m;
      nearest = p.pick;
    }
  }
  return nearest;
}

/// What a dot is, for its card.
class MapPick {
  const MapPick.stop(this.code)
      : kind = 'stop',
        name = null,
        codes = const [],
        lat = null,
        lng = null;
  const MapPick.station(String this.name, this.codes, double this.lat, double this.lng)
      : kind = 'station',
        code = null;
  /// A shuttle bus stop LTA hasn't got, by its key (data/campus.dart).
  const MapPick.campus(String this.code)
      : kind = 'campus',
        name = null,
        codes = const [],
        lat = null,
        lng = null;
  final String kind;
  final String? code;
  final String? name;
  final List<String> codes;
  final double? lat;
  final double? lng;

  String get key => kind == 'station' ? 'station:${codes.join('/')}' : '$kind:$code';
}

/// Everything over the map, in groups, as js/map-engine.js keeps it.
class MapInk extends ChangeNotifier {
  final Map<String, List<MapLine>> lines = {};
  final Map<String, List<MapDot>> dots = {};
  final Map<String, List<MapDisc>> discs = {};
  final Map<String, List<MapMark>> marks = {};
  List<({Color color, List<List<double>> points})> rails = [];
  List<({String key, String uni, Color color, List<List<double>> points})> shuttles = [];
  /// The shuttles' routes that have ended, for Discontinued shuttles.
  List<({String key, String uni, Color color, List<List<double>> points})> gone = [];
  List<MapPoi> pois = [];
  Set<String> off = {}; // layers turned off: stops, stations, rails, shuttles, campus, discontinued

  /// A bus's route is up (map_route.dart): its own stops only, and the stations.
  bool routeUp = false;

  /// Whether Explorer's dots of this kind are on the map.
  bool shows(String kind) =>
      !off.contains(switch (kind) { 'stop' => 'stops', 'campus' => 'campus', 'discontinued' => 'discontinued', _ => 'stations' }) && !(routeUp && kind != 'station');

  /// How crowded a station's busiest line is now, for the ring round its dot; none while a route's
  /// up, as the rings look like its buses and hide its road zoomed out.
  String? crowdOf(MapPoi p) => p.kind == 'station' && !routeUp ? Crowd.busiest(p.pick.codes.join('/')) : null;

  MapLine line(String group, List<List<double>> pts, {required Color color, double width = 5, double opacity = 1, bool dash = false, int z = 0}) {
    final l = MapLine(pts, color: color, width: width, opacity: opacity, dash: dash, z: z);
    (lines[group] ??= []).add(l);
    notifyListeners();
    return l;
  }

  MapDot dot(String group, List<double> at, {required Color fill, Color stroke = Colors.white, double radius = 7, double weight = 3, double fillOpacity = 1, String? label, MapPick? pick, int z = 0, double? far}) {
    final d = MapDot(at, fill: fill, stroke: stroke, radius: radius, weight: weight, fillOpacity: fillOpacity, label: label, pick: pick, z: z, far: far);
    (dots[group] ??= []).add(d);
    notifyListeners();
    return d;
  }

  MapDisc disc(String group, List<double> at, double metres, {required Color fill, double opacity = 0.15}) {
    final d = MapDisc(at, metres, fill: fill, opacity: opacity);
    (discs[group] ??= []).add(d);
    notifyListeners();
    return d;
  }

  /// An icon at a point (map_marks.dart): a pin, a speech bubble, you on what you're riding.
  /// A route's [bus] doesn't notify: MapRoute.moved sends the buses by themselves, not everything.
  MapMark mark(String group, List<double> at, MarkArt art, {int z = 0, int? bus}) {
    final m = MapMark(at, art, z: z, bus: bus);
    (marks[group] ??= []).add(m);
    if (bus == null) notifyListeners();
    return m;
  }

  void clear(String group) {
    lines.remove(group);
    dots.remove(group);
    discs.remove(group);
    marks.remove(group);
    notifyListeners();
  }

  void clearAll() {
    lines.clear();
    dots.clear();
    discs.clear();
    marks.clear();
    rails = [];
    pois = [];
    notifyListeners();
  }

  void changed() => notifyListeners();

  Iterable<MapLine> get allLines => lines.values.expand((l) => l);
  Iterable<MapDot> get allDots => dots.values.expand((l) => l);
  Iterable<MapDisc> get allDiscs => discs.values.expand((l) => l);
  Iterable<MapMark> get allMarks => marks.values.expand((l) => l);
}

/// A fix's speed in km/h, from metres a second, if it has one.
int? speedKmh(double? metresPerSecond) => metresPerSecond == null || metresPerSecond.isNaN || metresPerSecond < 0 ? null : (metresPerSecond * 3.6).round();

String _hex(Color c) => '#${(c.toARGB32() & 0xFFFFFF).toRadixString(16).padLeft(6, '0')}';

List<double> _lngLat(List<double> p) => [p[1], p[0]];

/// A disc as a polygon of 32 points, for MapLibre's fill.
List<List<double>> discRing(List<double> at, double metres) {
  final out = <List<double>>[];
  final dLat = metres / 110540;
  final dLng = metres / (111320 * math.cos(at[0] * math.pi / 180));
  for (var k = 0; k <= 32; k++) {
    final a = k / 32 * 2 * math.pi;
    out.add([at[1] + dLng * math.cos(a), at[0] + dLat * math.sin(a)]);
  }
  return out;
}

// ---------- the live map ----------

enum MapMode { walk, trip, follow, explore, traffic }

class LiveMap extends StatefulWidget {
  const LiveMap(this.mode, {super.key, this.place, this.from, this.cycle = false, this.drive = false, this.followData, this.trafficPts, this.trafficTitle, this.trafficNames, this.title, this.startAt, this.showStops = const [], this.route});
  final MapMode mode;
  final ({double lat, double lng, String label, String? code})? place;
  final ({double lat, double lng})? from;
  final bool cycle;
  final bool drive;
  final Map<String, dynamic>? followData;
  final List<List<double>>? trafficPts;
  final String? trafficTitle;
  final List<String>? trafficNames;
  final String? title;

  /// Explorer's first card, and where it opens (exploreAt).
  final MapPick? startAt;

  /// The stops Explorer opens on, all in view (exploreStops).
  final List<String> showStops;

  /// The bus's route Explorer opens on, one way of it (bus).
  final ({String no, int? dir})? route;

  static const layersKey = 'sgbus_explorer_layers';

  // The buttons down the map's side: from this far under the screen's top inset, each
  // [roundPitch] tall with its gap (48 and 10).
  static const sideTop = 96.0;
  static const roundPitch = 58.0;

  /// Where the map's own compass goes, from the top right (logical pixels): under the side
  /// buttons, lined up with them, rather than behind one of them (bug report 20261203-6BMN),
  /// whichever are showing and whatever the status bar's height.
  static math.Point<double> compassUnder(int buttons, double topInset) => math.Point(12, topInset + sideTop + buttons * roundPitch + 4);

  /// How many of the side buttons fit in a column with this much room, the rest going in another
  /// to its left: never fewer than one.
  static int perColumn(double room) => math.max(1, ((room + roundPitch - 48) / roundPitch).floor());

  /// The layers that are off until they're turned on, and those turned on, kept apart from
  /// [layersKey], which lists the ones turned off.
  static const offByDefault = {'discontinued'};
  static const layersOnKey = 'sgbus_explorer_layers_on';
  static const streetZoom = 18.0;
  static const exploreZoom = 15.0;
  static const stationZoom = 10.0;
  static const stopZoom = 14.0;
  static const skipZoom = 11.0;
  static const campusZoom = 13.0;
  static const speedStale = Duration(seconds: 6);
  /// How far the map goes: Singapore and a little round it, or with the bigger offline map saved
  /// (map_pack.dart), all of Malaysia, Singapore and Brunei, the pack's bounds. In step with the
  /// site's edges() (js/map-engine.js), whose zooms are one more.
  static ({LatLngBounds bounds, double minZoom}) get edges => MapPack.saved
      ? (bounds: LatLngBounds(southwest: const LatLng(0.7, 99), northeast: const LatLng(7.6, 119.5)), minZoom: 4)
      : (bounds: LatLngBounds(southwest: const LatLng(0.9, 103.2), northeast: const LatLng(1.8, 104.5)), minZoom: 9);

  static const styleLight = 'https://tiles.openfreemap.org/styles/liberty';
  static const styleDark = 'https://tiles.openfreemap.org/styles/dark';

  static const walkColour = Color(0xFF2F7DFF);
  static const cycleColour = Color(0xFF0B8F8A);
  static const driveColour = Color(0xFF5C6B7A);
  static const busColour = Color(0xFF1F9D55);
  static const trainColour = Color(0xFF7A4FD6);
  static const meColour = Color(0xFF2F7DFF);
  static const themColour = Color(0xFFE8590C);
  static const doneColour = Color(0xFF9AA7A0);
  static const flagColour = Color(0xFFD6336C);
  static const jammed = Color(0xFFD1242F);
  static const slow = Color(0xFFF08C00);
  static const clear = Color(0xFF1F9D55);

  /// For tests and screenshots: draw MapPreview in place of the platform's map.
  static bool preview = false;

  /// The live map's screen open now, if any (one at a time).
  static _LiveMapState? _open;
  static bool get isOpen => _open != null;

  /// [_open], unless it's on its way out: still there while the closing animation runs, when a pop
  /// would take the screen under it.
  static _LiveMapState? get _here {
    final open = _open;
    return open == null || ModalRoute.of(open.context)?.isActive == false ? null : open;
  }

  /// The stop or station Explorer was left from by its card's Show bus timings or Directions: it
  /// opens on that one again, card and all. Closing the map any other way forgets it.
  static MapPick? _leftFrom;

  static Future<void> _push(LiveMap m) async {
    if (_here case final open?) Navigator.of(open.context).pop();
    await AppNav.push(m, name: 'map');
  }

  static Future<void> walkTo({required double lat, required double lng, String? label, String? code, ({double lat, double lng})? from, bool cycle = false, bool drive = false, String? title}) =>
      _push(LiveMap(MapMode.walk,
          place: (lat: lat, lng: lng, label: label ?? tr('map.destination', 'Your destination'), code: code), from: from, cycle: cycle && !drive, drive: drive, title: title));

  static Future<void> trip() => Trip.I.active ? _push(const LiveMap(MapMode.trip)) : Future.value();
  static Future<void> follow(Map<String, dynamic> data, {String? title}) => _push(LiveMap(MapMode.follow, followData: data, title: title));
  static void updateFollow(Map<String, dynamic> data) => _open?._updateFollow(data);
  static Future<void> explore() => _push(const LiveMap(MapMode.explore));

  /// Explorer on [pick], its card open and the map centred there (a stop's timings' Show in Explorer,
  /// a trip's station sheet's Show on the map; the site's exploreAt, js/map.js).
  static Future<void> exploreAt(MapPick pick) => _push(LiveMap(MapMode.explore, startAt: pick));

  /// Explorer on these stops, all of them in view with no card, or on the one (Service Alerts' skipped
  /// stops; the site's exploreAt with { kind: 'stops' }).
  static Future<void> exploreStops(List<String> codes) =>
      codes.length == 1 ? exploreAt(MapPick.stop(codes.first)) : _push(LiveMap(MapMode.explore, showStops: codes));

  /// A bus's route on Explorer (map_route.dart), one way of it, or its first without [dir]: on the
  /// Explorer that's open, any window over it closed, or opening it. A bus there's none of opens the
  /// sheet to pick one by, saying so.
  static Future<void> bus(String no, [int? dir]) async {
    final open = _here;
    if (open == null || open.mode != MapMode.explore) return _push(LiveMap(MapMode.explore, route: (no: no, dir: dir)));
    final route = ModalRoute.of(open.context);
    if (route != null) Navigator.of(open.context).popUntil((r) => r == route);
    await open._routeUp(no, dir);
  }

  /// The station nearest [pt] ([lat, lng]) within 300 m, as a pick for its card, or null.
  static MapPick? stationNear(List<double> pt) {
    Station? best;
    var bestM = 300.0;
    for (final s in Stations.all ?? const <Station>[]) {
      final m = metresAB(pt, [s.lat, s.lng]);
      if (m < bestM) {
        best = s;
        bestM = m;
      }
    }
    return best == null ? null : MapPick.station(best.name, best.codes, best.lat, best.lng);
  }
  static Future<void> traffic(List<List<double>> points, {String? title, List<String>? names}) =>
      points.length < 2 ? Future.value() : _push(LiveMap(MapMode.traffic, trafficPts: points, trafficTitle: title, trafficNames: names));

  static List<List<double>> pathOf(Object? p) => _LiveMapState.pathOf(p);

  /// The app's links and buttons that open it (features/registry.dart).
  static void register() {
    AppNav.register('explorer', (_) => explore());
    AppNav.register('busMap', (a) => bus('${a['no']}', a['dir'] as int?));
    AppNav.register('walkTo', (a) {
      final s = Stops.of('${a['code']}');
      if (s?.lat != null) walkTo(lat: s!.lat!, lng: s.lng!, label: s.name, code: s.code);
    });
    AppNav.register('mapStop', (a) {
      final s = Stops.of('${a['code']}');
      if (s?.lat != null) {
        walkTo(lat: s!.lat!, lng: s.lng!, label: s.name, code: s.code);
      } else {
        Stops.load().then((_) {
          final t = Stops.of('${a['code']}');
          if (t?.lat != null) walkTo(lat: t!.lat!, lng: t.lng!, label: t.name, code: t.code);
        });
      }
    });
    AppNav.register('mapPlace', (a) {
      // 1.3245,103.9295~Bedok Mall
      final parts = '${a['place']}'.split('~');
      final ll = parts.first.split(',').map(double.tryParse).toList();
      if (ll.length != 2 || ll.contains(null)) return;
      walkTo(lat: ll[0]!, lng: ll[1]!, label: parts.length > 1 ? Uri.decodeComponent(parts.sublist(1).join('~')) : null);
    });
    AppNav.register('traffic', (a) {
      // 1.3245,103.9295;1.3262,103.9301;...~Bus 21 to Blk 390
      final parts = '${a['points']}'.split('~');
      final pts = [
        for (final p in parts.first.split(';'))
          if (p.split(',').map(double.tryParse).toList() case [final double la, final double lo]) [la, lo],
      ];
      traffic(pts, title: parts.length > 1 ? Uri.decodeComponent(parts.sublist(1).join('~')) : null);
    });
    AppNav.register('mapGo', (a) {
      final to = a['to'] as NavEnd?;
      final from = a['from'] as NavEnd?;
      if (to == null) return;
      final kind = '${a['kind']}';
      walkTo(
        lat: to.lat,
        lng: to.lng,
        label: to.label,
        from: from == null || from.here ? null : (lat: from.lat, lng: from.lng),
        cycle: kind == 'cycle',
        drive: kind == 'drive',
      );
    });
    AppNav.register('tripMap', (_) => trip());
  }

  @override
  State<LiveMap> createState() => _LiveMapState();
}

class _LiveMapState extends State<LiveMap> {
  final ink = MapInk();
  SgMapController? _map;
  bool _styled = false;
  Timer? _flush;

  // The camera, as last known (MapPreview draws by it).
  LatLng _centre = const LatLng(1.3521, 103.8198);
  double _zoom = 11;

  Fix? here;
  StreamSubscription<Fix>? _watch;
  bool following = true;
  bool turning = false;
  bool _located = false; // location allowed, so MapLibre draws your dot (on Android)
  bool _approximate = false; // approximate location only (ApproximateNote), in Explorer
  int _steering = 0; // camera moves of the app's own under way (_steer, _orbitStart)
  final _fingers = TwoFingerDrag();
  CameraPosition? _orbitGoal;
  bool _orbitHeld = false;
  bool _orbitSending = false;
  bool _orbitSteering = false;
  int? _kmh; // how fast you're going, on a ride or a drive
  Timer? _speedStale;

  // With no fixes: how far you've gone, where along the route that puts you.
  final _reckon = DeadReckon();
  StreamSubscription<UserAccelerometerEvent>? _motion;
  Timer? _reckonTimer;
  Fix? _goodFix;
  List<double>? _estAt;
  List<List<double>>? _estPath;
  double _estBase = 0;
  MapDot? _estDot;

  String title = '';
  String sub = '';
  String step = '';
  String note = '';

  MapPick? card;
  Offset? _cardAt;

  // A walk.
  Map<String, dynamic>? walk; // /api/walk's, and `total`
  int _walkAsked = 0;
  int _offRoute = 0;
  ({double lat, double lng})? _walkFrom;

  // A trip.
  Timer? _tripTimer;
  // Explorer's crowd levels, asked again every 3 minutes while it's open (data/crowd.dart).
  Timer? _crowdTimer;
  // The shuttle operators' credit (bug report 20261203-2UCT): shown for creditMs when it comes
  // into view or changes, then faded away, as the website's compact credits fold away.
  static const creditMs = 6000;
  String _creditSeen = '';
  bool _creditOn = false;
  Timer? _creditTimer;
  int _builtLeg = -1;
  List<TripLeg>? _builtLegs;
  ({List<List<double>> path, List<int> stops})? _tripTrack;
  MapLine? _tripLine; // the part you're on, as it's drawn
  Map<String, dynamic>? _footRoute; // on a walk, ride or drive part: /api/walk's, and `total`

  // Someone's shared trip.
  MapLine? _themPath;
  MapDot? _themDot;
  MapDisc? _themRing;
  MapDot? _destMark;

  // A bus's route on Explorer.
  late final _busRoute = MapRoute(
    ink: ink,
    fit: _fitRoute,
    unfollow: () => _setFollowing(false),
    artOf: (load) => BusArt(edge: context.sg.load(load), fill: context.sg.bg, ink: context.sg.ink),
    still: () => MediaQuery.disableAnimationsOf(context),
    moved: _busesMoved,
  );
  bool _dotsIn = false; // Explorer's dots in, so a route can go up
  ({String no, int? dir})? _routeDue; // to go up once they are
  final _barKey = GlobalKey();
  double _barH = 120;
  // Where each bus is on the screen: apart from the rest, which isn't built again as they move.
  final _busAt = ValueNotifier<Map<int, Offset>>(const {});

  static const _drawMs = 1000;
  static const _offRouteM = 35.0;
  static const _offRouteFixes = 3;
  static const _rerouteMs = 20000;
  static const _arriveM = 25.0;
  static const _roughM = 200.0;
  // How near the route your last fix has to be for the estimate to follow it, and how far short
  // of the end it stops: only a real fix says you've arrived.
  static const _estNearM = 80.0;
  static const _estShortM = 60.0;
  // Moving at this, m/s, a fix's heading is the way you're going.
  static const _headingMs = 3.0;
  int _drawnAt = 0;

  MapMode get mode => widget.mode;

  @override
  void initState() {
    super.initState();
    LiveMap._open = this;
    ink.off = _layersOff();
    ink.addListener(_inkChanged);
    AppNav.pip.addListener(_redrawPip);
    if (mode == MapMode.explore) {
      _routeDue = widget.route;
      _busRoute.addListener(_routeChanged);
    }
    Net.off.addListener(_netChanged);
    MapPack.changed.addListener(_netChanged);
    // The bigger offline map, if it's saved: drawn from with no connection (map_pack.dart).
    MapPack.load().then((_) => _netChanged());
    WidgetsBinding.instance.addPostFrameCallback((_) => _start());
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (mode != MapMode.explore) return;
    // Under another screen, Explorer's buses aren't asked for.
    _busRoute.inFront = TickerMode.valuesOf(context).enabled;
    // The buses' markers in the look on show.
    _busRoute.restyle();
    WidgetsBinding.instance.addPostFrameCallback((_) => mounted ? _busesMoved() : null);
  }

  // Online or off: on Android, the style swaps to the bigger offline map's and back. The pack saved
  // or removed: the map's edges widen or narrow.
  void _netChanged() {
    if (mounted) setState(() {});
  }

  @override
  void dispose() {
    if (LiveMap._open == this) LiveMap._open = null;
    _busRoute.dispose();
    _busAt.dispose();
    Net.off.removeListener(_netChanged);
    MapPack.changed.removeListener(_netChanged);
    _motion?.cancel();
    _reckonTimer?.cancel();
    LiveMap._leftFrom = _leavingFrom;
    _watch?.cancel();
    _tripTimer?.cancel();
    _crowdTimer?.cancel();
    _creditTimer?.cancel();
    Crowd.changes.removeListener(_crowdChanged);
    Lifts.changes.removeListener(_crowdChanged);
    Skips.changes.removeListener(_crowdChanged);
    _flush?.cancel();
    _speedStale?.cancel();
    ink.removeListener(_inkChanged);
    AppNav.pip.removeListener(_redrawPip);
    super.dispose();
  }

  Future<void> _start() async {
    switch (mode) {
      case MapMode.walk:
        final p = widget.place!;
        final where = p.label;
        title = widget.title ??
            (widget.drive
                ? tr('map.driveTo', 'Drive to {place}', {'place': where})
                : widget.cycle
                    ? tr('map.cycleTo', 'Cycle to {place}', {'place': where})
                    : tr('map.walkTo', 'Walk to {place}', {'place': where}));
        _destMark = _flag([p.lat, p.lng], p.label, pick: p.code != null ? MapPick.stop(p.code!) : null);
        _jump(LatLng(p.lat, p.lng), LiveMap.streetZoom - 2);
        step = tr('map.finding', 'Finding where you are…');
        _walkFrom = widget.from;
        _watchMe();
        _startReckoning();
        if (_walkFrom != null) _route(_walkFrom!);
      case MapMode.trip:
        title = Trip.I.title.isEmpty ? tr('map.yourTrip', 'Your trip') : Trip.I.title;
        await Stations.load().catchError((_) {});
        _watchMe();
        _startReckoning();
        _drawTrip(true);
        _tripTimer = Timer.periodic(const Duration(seconds: 5), (_) => _drawTrip(false));
        Trip.I.addListener(_tripChanged);
      case MapMode.follow:
        title = widget.title ??
            (widget.followData?['name'] is String
                ? tr('map.theirTrip', "{name}'s trip", {'name': widget.followData!['name']})
                : tr('map.sharedTrip', 'Shared trip'));
        _updateFollow(widget.followData!, fit: true);
      case MapMode.explore:
        title = tr('tour.explorer', 'Explorer');
        sub = tr('map.tapStop', 'Tap a bus stop or a station');
        _jump(const LatLng(1.3521, 103.8198), 11);
        _watchMe();
        _explore();
        Tours.first('explorer');
      case MapMode.traffic:
        _traffic();
    }
    if (mounted) setState(() {});
  }

  void _tripChanged() {
    if (!Trip.I.active && mounted) _drawTrip(false);
  }

  // ---------- the map ----------

  bool get _dark => Theme.of(context).brightness == Brightness.dark;

  void _jump(LatLng at, double zoom, {bool animate = false}) {
    _centre = at;
    _zoom = zoom;
    _steer(CameraUpdate.newLatLngZoom(at, zoom), animate: animate);
    if (mounted) setState(() {});
  }

  // A fit asked for before the map was made (the traffic map's, a frame after it opens, often
  // is): kept, and done once it's made, or the map stays on all of Singapore.
  (List<List<double>>, double, EdgeInsets?)? _pendingFit;

  void _mapMade(SgMapController c) {
    _map = c;
    final p = _pendingFit;
    _pendingFit = null;
    if (p != null) _fit(p.$1, pad: p.$2, room: p.$3);
  }

  /// The map on all of [pts], [pad] in from the bars above and below, or [room] in from each side.
  void _fit(List<List<double>> pts, {double pad = 60, EdgeInsets? room}) {
    if (pts.isEmpty) return;
    if (_map == null && !LiveMap.preview) _pendingFit = (pts, pad, room);
    final inset = room ?? EdgeInsets.fromLTRB(pad, pad + 60, pad + 20, pad + 140);
    var s = pts.first[0], n = s, w = pts.first[1], e = w;
    for (final p in pts) {
      s = math.min(s, p[0]);
      n = math.max(n, p[0]);
      w = math.min(w, p[1]);
      e = math.max(e, p[1]);
    }
    // At least a street's worth (about 200 m) across: one incident alone isn't zoomed to the
    // closest the map goes (the site's fit stops at a street's zoom).
    const least = 0.0018;
    if (n - s < least) (s, n) = ((s + n - least) / 2, (s + n + least) / 2);
    if (e - w < least) (w, e) = ((w + e - least) / 2, (w + e + least) / 2);
    _centre = LatLng((s + n) / 2, (w + e) / 2);
    // About the zoom that fits it, for MapPreview: metres per point at zoom z are
    // 40075016 cos(lat) / (512 * 2^z), the bounds padded for the bars above and below.
    final size = MediaQuery.sizeOf(context);
    final ewM = math.max(metresBetween(s, w, s, e), 30.0);
    final nsM = math.max(metresBetween(s, w, n, w), 30.0);
    final world = 40075016 * math.cos(_centre.latitude * math.pi / 180) / 512;
    double zoomFor(double metres, double points) => math.log(world * points / metres) / math.ln2;
    _zoom = math.min(zoomFor(ewM, math.max(40, size.width - inset.horizontal)), zoomFor(nsM, math.max(40, size.height - inset.vertical))).clamp(room == null ? 10.0 : LiveMap.edges.minZoom, LiveMap.streetZoom);
    if (LiveMap.preview && room != null) {
      // In the middle of its room, as the map itself puts it.
      final deg = 360 / (512 * math.pow(2, _zoom));
      _centre = LatLng(_centre.latitude + (inset.top - inset.bottom) / 2 * deg * math.cos(_centre.latitude * math.pi / 180), _centre.longitude - (inset.left - inset.right) / 2 * deg);
    }
    final to = CameraUpdate.newLatLngBounds(LatLngBounds(southwest: LatLng(s, w), northeast: LatLng(n, e)), left: inset.left, right: inset.right, top: inset.top, bottom: inset.bottom);
    // Less motion asked for: straight there.
    MediaQuery.disableAnimationsOf(context) ? _map?.moveCamera(to) : _map?.animateCamera(to);
    if (mounted) setState(() {});
  }

  void _redrawPip() {
    if (mounted) setState(() {});
  }

  /// A new drag on the handle, from wherever the camera is now. Turning the view by hand wins over
  /// the compass, and the map stays on you: tracking waits for the drag, as it would fight it, and
  /// starts again after (_orbitSettled).
  void _orbitStart() {
    _orbitGoal = null;
    _orbitHeld = true;
    if (!_orbitSteering) {
      _orbitSteering = true;
      _steering++;
    }
    if (turning) setState(() => turning = false);
    _map?.updateMyLocationTrackingMode(MyLocationTrackingMode.none);
  }

  /// Tilts and turns by a drag on the handle. A drag comes faster than the map answers, so only the
  /// latest goal is sent.
  void _orbitBy(Offset drag) {
    final c = _map?.cameraPosition;
    if (c == null) return;
    final goal = _orbitGoal;
    _orbitGoal = orbited(goal == null ? c : CameraPosition(target: c.target, zoom: c.zoom, tilt: goal.tilt, bearing: goal.bearing), drag);
    _sendOrbit();
  }

  Future<void> _sendOrbit() async {
    if (_orbitSending) return;
    _orbitSending = true;
    try {
      CameraPosition? sent;
      while (_orbitGoal != null && _orbitGoal != sent) {
        sent = _orbitGoal;
        await _map?.moveCamera(CameraUpdate.newCameraPosition(sent!));
      }
    } catch (_) {
      // The map's gone: nothing to do but carry on.
    }
    _orbitSending = false;
    _orbitSettled();
  }

  void _orbitEnd() {
    _orbitHeld = false;
    _orbitSettled();
  }

  /// With the finger up and the last move sent, tracking starts again.
  void _orbitSettled() {
    if (_orbitHeld || _orbitSending || !_orbitSteering) return;
    _orbitSteering = false;
    _steering--;
    if (mounted) _track();
  }

  void _inkChanged() {
    if (LiveMap.preview || _map == null) {
      if (mounted) setState(() {});
      return;
    }
    _flush ??= Timer(const Duration(milliseconds: 16), () {
      _flush = null;
      _push();
    });
  }

  Future<void> _onStyle() async {
    final m = _map;
    if (m == null) return;
    _styled = true;
    const empty = {'type': 'FeatureCollection', 'features': <Object>[]};
    _images.clear();
    // The desktop's page loaded again answers none of the calls it was sent before.
    _busesRun++;
    _busesGoing = _busesAgain = _placing = _placeAgain = _placeAll = false;
    for (final s in ['sg-rail', 'sg-gone', 'sg-shuttle', 'sg-poi', 'sg-fill', 'sg-line', 'sg-dot', 'sg-mark', 'sg-bus']) {
      await m.addGeoJsonSource(s, empty);
    }
    final edgeOpacity = _dark ? 0.35 : 0.9;
    List<Object> railWidth(double more) => ['interpolate', ['linear'], ['zoom'], 9, 1.5 + more, 12, 2.5 + more, 15, 4 + more, 18, 7 + more];
    await m.addLineLayer('sg-rail', 'sg-rail-edge', LineLayerProperties(lineColor: '#ffffff', lineWidth: railWidth(2), lineOpacity: edgeOpacity, lineCap: 'round', lineJoin: 'round'),
        enableInteraction: false);
    await m.addLineLayer('sg-rail', 'sg-rail', LineLayerProperties(lineColor: ['get', 'color'], lineWidth: railWidth(0), lineCap: 'round', lineJoin: 'round'), enableInteraction: false);
    // Shuttle buses' routes over the trains' lines, thinner at every zoom; the ones that have
    // ended (Discontinued shuttles) under them, faint and dashed.
    List<Object> shuttleWidth(double more) => ['interpolate', ['linear'], ['zoom'], 10, 1 + more, 12, 1.5 + more, 14, 2.5 + more, 18, 4.5 + more];
    await m.addLineLayer('sg-gone', 'sg-gone',
        LineLayerProperties(lineColor: ['get', 'color'], lineWidth: shuttleWidth(0), lineOpacity: 0.45, lineDasharray: [1.5, 1.5], lineJoin: 'round'),
        enableInteraction: false);
    await m.addLineLayer('sg-shuttle', 'sg-shuttle-edge', LineLayerProperties(lineColor: '#ffffff', lineWidth: shuttleWidth(2), lineOpacity: edgeOpacity, lineCap: 'round', lineJoin: 'round'),
        enableInteraction: false);
    await m.addLineLayer('sg-shuttle', 'sg-shuttle', LineLayerProperties(lineColor: ['get', 'color'], lineWidth: shuttleWidth(0), lineCap: 'round', lineJoin: 'round'), enableInteraction: false);
    List<Object> grow(double z0, double small, double big) => ['interpolate', ['linear'], ['zoom'], z0, small, 18, big];
    // Not interactive, though they're what's tapped: the plugin sends a tap on an interactive
    // layer's feature to onFeatureTapped instead of onMapClick, and _onTap is onMapClick's.
    await m.addCircleLayer(
      'sg-poi',
      'sg-poi-stop',
      CircleLayerProperties(circleRadius: grow(LiveMap.stopZoom, 3.5, 7), circleColor: '#ffffff', circleStrokeColor: '#1f9d55', circleStrokeWidth: grow(LiveMap.stopZoom, 2, 3)),
      minzoom: LiveMap.stopZoom,
      filter: ['==', ['get', 'kind'], 'stop'],
      enableInteraction: false,
    );
    await m.addCircleLayer(
      'sg-poi',
      'sg-poi-campus',
      CircleLayerProperties(
        circleRadius: grow(LiveMap.campusZoom, 3, 7),
        circleColor: '#ffffff',
        circleStrokeColor: ['get', 'color'],
        circleStrokeWidth: grow(LiveMap.campusZoom, 2, 3.5),
      ),
      minzoom: LiveMap.campusZoom,
      filter: ['==', ['get', 'kind'], 'campus'],
      enableInteraction: false,
    );
    await m.addCircleLayer(
      'sg-poi',
      'sg-poi-gone',
      CircleLayerProperties(
        circleRadius: grow(LiveMap.campusZoom, 3, 7),
        circleColor: '#ffffff',
        circleOpacity: 0.6,
        circleStrokeColor: ['get', 'color'],
        circleStrokeOpacity: 0.45,
        circleStrokeWidth: grow(LiveMap.campusZoom, 2, 3.5),
      ),
      minzoom: LiveMap.campusZoom,
      filter: ['==', ['get', 'kind'], 'discontinued'],
      enableInteraction: false,
    );
    // How crowded each station is now: a ring round its dot, in its busiest line's level's colour.
    await m.addCircleLayer(
      'sg-poi',
      'sg-poi-crowd',
      CircleLayerProperties(
        circleRadius: ['interpolate', ['linear'], ['zoom'], LiveMap.stationZoom, 6.5, 14, 10, 18, 14],
        circleColor: 'rgba(0,0,0,0)',
        circleStrokeColor: ['match', ['get', 'crowd'], 'h', _hex(Color(Crowd.ring['h']!)), 'm', _hex(Color(Crowd.ring['m']!)), _hex(Color(Crowd.ring['l']!))],
        circleStrokeWidth: ['interpolate', ['linear'], ['zoom'], LiveMap.stationZoom, 2, 18, 3.5],
      ),
      minzoom: LiveMap.stationZoom,
      filter: ['all', ['==', ['get', 'kind'], 'station'], ['has', 'crowd']],
      enableInteraction: false,
    );
    await m.addCircleLayer(
      'sg-poi',
      'sg-poi-station',
      CircleLayerProperties(
        circleRadius: ['interpolate', ['linear'], ['zoom'], LiveMap.stationZoom, 3.5, 14, 6.5, 18, 10],
        circleColor: ['get', 'color'],
        circleStrokeColor: ['get', 'edge'],
        circleStrokeWidth: ['interpolate', ['linear'], ['zoom'], LiveMap.stationZoom, 2, 18, 4],
      ),
      minzoom: LiveMap.stationZoom,
      filter: ['==', ['get', 'kind'], 'station'],
      enableInteraction: false,
    );
    // A station with a lift out of service: a dark badge at the top right of its dot, edged white.
    await m.addCircleLayer(
      'sg-poi',
      'sg-poi-lift',
      CircleLayerProperties(
        circleRadius: ['interpolate', ['linear'], ['zoom'], LiveMap.stationZoom + 1, 3, 18, 5],
        circleColor: '#1f2937',
        circleStrokeColor: '#ffffff',
        circleStrokeWidth: 1.5,
        circleTranslate: [6, -6],
      ),
      minzoom: LiveMap.stationZoom + 1,
      filter: ['all', ['==', ['get', 'kind'], 'station'], ['has', 'liftOff']],
      enableInteraction: false,
    );
    // A stop some bus is skipping now (data/skips.dart): a no-entry sign over its dot, seen from
    // further out than the stops are.
    try {
      await m.addImage(const SkipArt().key, await const SkipArt().png(_markRatio), pixelRatio: _markRatio);
    } catch (_) {
      // No sign: its card still says so.
    }
    await m.addSymbolLayer(
      'sg-poi',
      'sg-poi-skip',
      SymbolLayerProperties(
        iconImage: const SkipArt().key,
        iconSize: ['interpolate', ['linear'], ['zoom'], LiveMap.skipZoom, 13 / 24, 14, 18 / 24, 18, 1],
        iconAllowOverlap: true,
        iconIgnorePlacement: true,
      ),
      minzoom: LiveMap.skipZoom,
      filter: ['all', ['==', ['get', 'kind'], 'stop'], ['has', 'skipped']],
      enableInteraction: false,
    );
    await m.addFillLayer('sg-fill', 'sg-fill', const FillLayerProperties(fillColor: ['get', 'fill'], fillOpacity: ['get', 'opacity']), enableInteraction: false);
    for (final dash in [false, true]) {
      await m.addLineLayer(
        'sg-line',
        dash ? 'sg-line-dash' : 'sg-line',
        LineLayerProperties(
          lineColor: ['get', 'color'],
          lineWidth: ['get', 'width'],
          lineOpacity: ['get', 'opacity'],
          lineCap: 'round',
          lineJoin: 'round',
          lineSortKey: ['get', 'z'],
          lineDasharray: dash ? [0.4, 2.2] : null,
        ),
        filter: ['==', ['get', 'dash'], dash],
        enableInteraction: false,
      );
    }
    await m.addCircleLayer(
      'sg-dot',
      'sg-dot',
      const CircleLayerProperties(
        circleRadius: ['interpolate', ['linear'], ['zoom'], MapDot.farZoom, ['get', 'far'], MapDot.nearZoom, ['get', 'radius']],
        circleColor: ['get', 'fill'],
        circleOpacity: ['get', 'fillOpacity'],
        circleStrokeColor: ['get', 'stroke'],
        circleStrokeWidth: ['interpolate', ['linear'], ['zoom'], MapDot.farZoom, ['get', 'farWeight'], MapDot.nearZoom, ['get', 'weight']],
        circleSortKey: ['get', 'z'],
      ),
      enableInteraction: false,
    );
    // Pins, speech bubbles and you on what you're riding (map_marks.dart), over everything else,
    // each image drawn at the screen's density; and a route's buses, a layer of their own as they
    // take a tap and move by themselves.
    for (final marks in ['sg-mark', 'sg-bus']) {
      await m.addSymbolLayer(
        marks,
        marks,
        SymbolLayerProperties(
          iconImage: const ['get', 'icon'],
          iconSize: marks == 'sg-bus' ? const ['step', ['zoom'], MapMark.busFar, MapMark.busFarZoom, 1.0] : null,
          iconAnchor: const ['get', 'anchor'],
          iconAllowOverlap: true,
          iconIgnorePlacement: true,
          symbolSortKey: const ['get', 'z'],
          symbolZOrder: 'source',
          iconPitchAlignment: 'viewport',
          iconRotationAlignment: 'viewport',
        ),
        enableInteraction: false,
      );
    }
    // On the desktop, a hand over what a click opens, as on the website.
    await m.setPointerLayers(const ['sg-bus', ..._tappable]);
    await _push();
    _track();
    // Explorer back on its card before the map was ready to go there.
    if (card != null) {
      _jump(_centre, _zoom);
      _placeCard();
    }
  }

  static Map<String, Object?> feature(Map<String, Object?> geometry, Map<String, Object?> props) => {'type': 'Feature', 'geometry': geometry, 'properties': props};
  static Map<String, Object?> collection(Iterable<Object> fs) => {'type': 'FeatureCollection', 'features': fs.toList()};

  Future<void> _push() async {
    final m = _map;
    if (m == null || !_styled) return;
    final rails = ink.off.contains('rails') ? const <({Color color, List<List<double>> points})>[] : ink.rails;
    await m.setGeoJsonSource('sg-rail', collection([
      for (final r in rails) feature({'type': 'LineString', 'coordinates': r.points.map(_lngLat).toList()}, {'color': _hex(r.color)}),
    ]));
    await m.setGeoJsonSource('sg-gone', collection([
      if (!ink.off.contains('discontinued'))
        for (final r in ink.gone) feature({'type': 'LineString', 'coordinates': r.points.map(_lngLat).toList()}, {'color': _hex(r.color)}),
    ]));
    await m.setGeoJsonSource('sg-shuttle', collection([
      if (!ink.off.contains('shuttles'))
        for (final r in ink.shuttles) feature({'type': 'LineString', 'coordinates': r.points.map(_lngLat).toList()}, {'color': _hex(r.color)}),
    ]));
    await m.setGeoJsonSource('sg-poi', collection([
      for (final (i, p) in ink.pois.indexed)
        if (ink.shows(p.kind))
          feature({'type': 'Point', 'coordinates': [p.lng, p.lat]}, {
            'kind': p.kind,
            'i': i,
            'color': _hex(p.color ?? Colors.white),
            // An interchange: its first line's colour, edged in its second's.
            'edge': _hex(p.colors.length > 1 ? p.colors[1] : Colors.white),
            // How crowded its busiest line is now: a ring round it (data/crowd.dart).
            'crowd': ?ink.crowdOf(p),
            // Some bus is skipping it now: a no-entry sign over it.
            'skipped': ?(p.kind == 'stop' && Skips.stop(p.pick.code!) ? true : null),
            // A lift out of service there: a badge at its top right.
            'liftOff': ?(p.kind == 'station' && Lifts.at(p.pick.codes.join('/')).isNotEmpty ? true : null),
          }),
    ]));
    await m.setGeoJsonSource('sg-fill', collection([
      for (final d in ink.allDiscs)
        feature({'type': 'Polygon', 'coordinates': [discRing(d.at, d.metres)]}, {'fill': _hex(d.fill), 'opacity': d.opacity}),
    ]));
    await m.setGeoJsonSource('sg-line', collection([
      for (final l in ink.allLines)
        if (l.points.length >= 2)
          feature({'type': 'LineString', 'coordinates': l.points.map(_lngLat).toList()},
              {'color': _hex(l.color), 'width': l.width, 'opacity': l.opacity, 'dash': l.dash, 'z': l.z}),
    ]));
    final dots = ink.allDots.toList();
    await m.setGeoJsonSource('sg-dot', collection([
      for (final (i, d) in dots.indexed)
        feature({'type': 'Point', 'coordinates': _lngLat(d.at)}, {
          'i': i,
          'fill': _hex(d.fill),
          'stroke': _hex(d.stroke),
          'radius': d.radius,
          'weight': d.weight,
          'far': d.far ?? d.radius,
          'farWeight': d.far == null ? d.weight : d.weight / 2,
          'fillOpacity': d.fillOpacity,
          'z': d.z,
        }),
    ]));
    _dotsPushed = dots;
    await _pushMarks(m, 'sg-mark', [for (final k in ink.allMarks) if (k.bus == null) k]);
    await _pushMarks(m, 'sg-bus', [for (final k in ink.allMarks) if (k.bus != null) k]);
  }

  Future<void> _pushMarks(SgMapController m, String source, List<MapMark> marks) async {
    marks.sort((a, b) => a.z - b.z);
    for (final k in marks) {
      if (_images.add(k.art.key)) {
        try {
          await m.addImage(k.art.key, await k.art.png(_markRatio), pixelRatio: _markRatio);
        } catch (_) {
          _images.remove(k.art.key);
        }
      }
    }
    await m.setGeoJsonSource(source, collection([
      for (final k in marks) feature({'type': 'Point', 'coordinates': _lngLat(k.at)}, {'icon': k.art.key, 'anchor': k.art.anchor, 'z': k.z, 'bus': ?k.bus}),
    ]));
  }

  /// The marks' images the map has, by name; drawn again for a new style.
  final Set<String> _images = {};
  double get _markRatio => MediaQuery.maybeDevicePixelRatioOf(context)?.clamp(1.0, 4.0) ?? 2.0;

  List<MapDot> _dotsPushed = [];
  MapPick? _leavingFrom;

  /// The layers whose dots a click opens: a dot that says what it is, a station, a stop, a shuttle
  /// stop, a discontinued one. The desktop's pointer is a hand over them (setPointerLayers).
  static const _tappable = ['sg-dot', 'sg-poi-station', 'sg-poi-stop', 'sg-poi-skip', 'sg-poi-campus', 'sg-poi-gone'];

  Future<void> _onTap(math.Point<double> point, LatLng at) async {
    final m = _map;
    if (m == null) return;
    // A finger's width round the tap, as the dots are small.
    const pad = 10.0;
    final finger = Rect.fromLTRB(point.x - pad, point.y - pad, point.x + pad, point.y + pad);
    // A bus on its route first, over everything: its words, not the stop under it.
    if (_busRoute.isUp) {
      final on = await m.queryRenderedFeaturesInRect(finger, const ['sg-bus'], null);
      if (!mounted) return;
      final id = [for (final h in on) (((h as Map)['properties'] as Map?)?['bus'] as num?)?.toInt()].nonNulls.firstOrNull;
      _busRoute.openBus(id);
      if (id != null) return;
    }
    final hits = await m.queryRenderedFeaturesInRect(finger, _tappable, null);
    if (!mounted) return;
    final dots = <MapDot>[];
    final pois = <MapPoi>[];
    for (final h in hits) {
      final props = ((h as Map)['properties'] as Map?) ?? const {};
      final i = (props['i'] as num?)?.toInt();
      if (i == null) continue;
      if (props.containsKey('kind')) {
        if (i < ink.pois.length) pois.add(ink.pois[i]);
      } else if (i < _dotsPushed.length) {
        dots.add(_dotsPushed[i]);
      }
    }
    final pick = tappedPick(dots, pois, at.latitude, at.longitude);
    if (pick != null) return _openCard(pick);
    final label = dots.where((d) => d.label != null).firstOrNull?.label;
    if (label != null) {
      AppNav.say(label);
      return;
    }
    _closeCard();
  }

  /// Leaving by a card's Show bus timings or Directions: the map goes first, so whatever [then]
  /// opens comes after it, and Explorer keeps its stop or station for next time (dispose). Not
  /// maybePop: it waits a moment, and gives up if [then] has opened a screen by then.
  void _leaveBy(VoidCallback then) {
    _leavingFrom = mode == MapMode.explore ? card : null;
    Navigator.of(context).pop();
    then();
  }

  /// The card folded, out of the way of the bus's route up: each time one's drawn ([_foldedFor]), and
  /// opened from its dot with one up. Kept as the card hops next door.
  bool _cardFolded = false;
  RouteWay? _foldedFor;

  void _openCard(MapPick pick, {bool hopped = false}) {
    setState(() {
      card = pick;
      if (!hopped) _cardFolded = _busRoute.isUp;
    });
    _placeCard();
  }

  /// The bus or shuttle route a stop card's arrows follow (map_hop.dart), kept as the card hops
  /// along it, while it calls where the card is.
  String? _follow;

  /// A card's arrow: the map glides to the stop or station next door, no longer following you, and
  /// its card opens. The site's hopTo (js/map.js).
  void _hopTo(MapPick pick) {
    final f = _follow;
    if (f != null) {
      final keep = f.startsWith('campus:')
          ? (Campus.at(pick.code ?? '')?.routes.any((r) => 'campus:${r.route.key}' == f) ?? false)
          : pick.kind == 'stop' && BusNet.servicesAtStop(pick.code!).contains(f);
      if (!keep) _follow = null;
    }
    final at = _cardLatLng(pick);
    if (at != null) {
      _setFollowing(false);
      _centre = LatLng(at[0], at[1]);
      _map?.animateCamera(CameraUpdate.newLatLng(_centre), duration: const Duration(milliseconds: 350));
    }
    _openCard(pick, hopped: true);
  }

  void _closeCard() {
    if (card != null) setState(() => card = null);
    _follow = null;
  }

  Future<void> _placeCard() async {
    final c = card;
    if (c == null) return;
    final at = _cardLatLng(c);
    if (at == null) return;
    Offset? p;
    if (_map != null && !LiveMap.preview) {
      final s = await _map!.toScreenLocation(LatLng(at[0], at[1]));
      if (!mounted) return;
      p = Offset(s.x.toDouble(), s.y.toDouble());
    } else {
      p = MapPreview.toScreen(at, _centre, _zoom, MediaQuery.sizeOf(context));
    }
    if (mounted) setState(() => _cardAt = p);
  }

  List<double>? _cardLatLng(MapPick p) {
    if (p.kind == 'station') return [p.lat!, p.lng!];
    if (p.kind == 'campus') {
      final c = Campus.at(p.code!);
      return c == null ? null : [c.lat, c.lng];
    }
    final s = Stops.of(p.code!);
    return s?.lat == null ? null : [s!.lat!, s.lng!];
  }

  // ---------- you ----------

  Future<void> _watchMe() async {
    try {
      if (!await Locate.allowed()) {
        await Locate.here(toDo: () => tr('map.locate', 'show where you are on the map'));
      }
    } catch (_) {
      // No location: the map without you.
    }
    if (!mounted) return;
    _located = await Locate.allowed().catchError((_) => false);
    setState(() {});
    _track();
    _watch = Locate.watch().listen(_onFix, onError: (_) {});
    // Approximate location: said at the foot in Explorer, with Use precise location.
    final rough = await ApproximateNote.applies();
    if (mounted && rough != _approximate) setState(() => _approximate = rough);
  }

  // Precise allowed from the note: fixes from where you really are, a good one replacing the rough.
  void _nowPrecise() {
    setState(() => _approximate = false);
    _watch?.cancel();
    _watch = Locate.watch().listen(_onFix, onError: (_) {});
  }

  void _onFix(Fix f) {
    _reckon.fix(speed: f.speed, accuracy: f.accuracy, at: When.nowMs());
    if ((f.accuracy ?? 0) <= DeadReckon.goodFixM) {
      _goodFix = f;
      if (_estAt != null) _endEstimate();
    }
    // A rough fix never replaces a good one, but does a rough one: on approximate location, every
    // fix is rough, and the dot follows them.
    if ((f.accuracy ?? 0) > _roughM && here != null && (here!.accuracy ?? 0) <= _roughM) return;
    final first = here == null;
    here = f;
    _noteSpeed(f);
    final now = When.nowMs();
    if (!first && now - _drawnAt < _drawMs) return;
    _drawnAt = now;
    _drawMe();
    if (first && following && mode != MapMode.traffic && mode != MapMode.follow) {
      _jump(LatLng(f.lat, f.lng), mode == MapMode.explore ? LiveMap.exploreZoom : LiveMap.streetZoom);
    } else if (following && _estAt == null && mode != MapMode.traffic && _tracking == MyLocationTrackingMode.none) {
      _keepInView(LatLng(f.lat, f.lng));
    }
    if (mode == MapMode.walk) _onWalkFix();
    if (mode == MapMode.trip) {
      _checkFootRoute(f);
      _drawTrip(false);
    }
  }

  /// What you're riding, for your icon (map_marks.dart, RideArt): on a trip, a bus or a train once
  /// you're on it, a car or a bike on a part you drive or cycle; with directions, a car or a bike
  /// to drive or cycle there. Null on foot, where MapLibre's arrow turning with the compass is you.
  String? get _rideKind {
    if (mode == MapMode.trip) {
      final t = Trip.I;
      final l = t.current;
      if (!t.active || l == null) return null;
      if (l.ride && t.boarded) return l.kind == 'train' ? 'train' : 'bus';
      if (l.kind == 'walk' && l.foot == 'drive') return 'car';
      if (l.kind == 'walk' && l.foot == 'cycle') return 'bike';
      return null;
    }
    if (mode == MapMode.walk) return widget.drive ? 'car' : widget.cycle ? 'bike' : null;
    return null;
  }

  Color _rideColour(String kind) {
    if (kind == 'car') return LiveMap.driveColour;
    if (kind == 'bike') return LiveMap.cycleColour;
    final l = Trip.I.current;
    return l != null && kind == 'train' ? _legColour(l, false) : LiveMap.busColour;
  }

  /// The ride your icon shows, as it's drawn: a change of it shows or hides MapLibre's own dot.
  String? _shownRide;
  void _rideChanged() {
    if (_rideKind == _shownRide) return;
    _shownRide = _rideKind;
    _hideMe();
    _track();
    if (mounted) setState(() {});
    _drawMe();
  }

  // Your own dot where MapLibre can't draw its puck: in MapPreview, before location's allowed,
  // and on the desktop, whose map has no puck (SgMap.drawsLocation). On a ride, your icon instead.
  MapDot? _meDot;
  MapDisc? _meRing;
  MapMark? _meMark;
  void _drawMe() {
    final f = here;
    if (f == null) return;
    final ride = _rideKind;
    if (ride != null) {
      final at = [f.lat, f.lng];
      final art = RideArt(ride, _rideColour(ride));
      if (_meMark == null || _meMark!.art.key != art.key) {
        ink.clear('me');
        _meDot = null;
        _meRing = null;
        _meMark = ink.mark('me', at, art, z: 10);
      } else {
        _meMark!.at = at;
        ink.changed();
      }
      return;
    }
    if (!LiveMap.preview && _located && SgMap.drawsLocation) return; // MapLibre's own, with its compass arrow
    // On the desktop, the estimate's dot stands in for yours while it's shown, as MapLibre's
    // puck is hidden then on Android.
    if (_estAt != null && !SgMap.drawsLocation) return;
    final at = [f.lat, f.lng];
    final ring = math.min(f.accuracy ?? 30, 500).toDouble();
    if (_meDot == null) {
      _meRing = ink.disc('me', at, ring, fill: LiveMap.meColour);
      _meDot = ink.dot('me', at, fill: LiveMap.meColour, radius: 8, z: 9);
    } else {
      _meDot!.at = at;
      _meRing!
        ..at = at
        ..metres = ring;
      ink.changed();
    }
  }

  /// Takes your own dot off the map (the desktop's, while the estimate stands in for it); the next
  /// fix draws it again.
  void _hideMe() {
    if (_meDot == null && _meMark == null) return;
    ink.clear('me');
    _meDot = null;
    _meRing = null;
    _meMark = null;
  }

  /// Who's followed in the middle of the screen, where MapLibre isn't tracking them: someone's
  /// shared trip, MapPreview, and you on the desktop.
  void _keepInView(LatLng at) {
    _centre = at;
    _map?.animateCamera(CameraUpdate.newLatLng(at), duration: const Duration(milliseconds: 500));
  }

  void _setFollowing(bool on) {
    following = on;
    if (!on && turning) _setTurning(false);
    final me = _me;
    if (on && me != null) {
      _jump(LatLng(me.lat, me.lng), mode == MapMode.explore ? LiveMap.exploreZoom + 1 : LiveMap.streetZoom, animate: true);
    } else {
      _track();
    }
    setState(() {});
  }

  void _setTurning(bool on) {
    turning = on;
    if (on) following = true;
    if (on) {
      _track();
    } else {
      _steer(CameraUpdate.bearingTo(0));
    }
    setState(() {});
  }

  MyLocationTrackingMode get _tracking {
    // The desktop's map has no puck to track: yours is kept in view as someone's shared trip is.
    // On a ride your icon is drawn here and kept in view, as on the desktop.
    if (!_located || _estAt != null || LiveMap.preview || mode == MapMode.follow || !SgMap.drawsLocation || _rideKind != null) return MyLocationTrackingMode.none;
    if (turning) return MyLocationTrackingMode.trackingCompass;
    return following && mode != MapMode.traffic ? MyLocationTrackingMode.tracking : MyLocationTrackingMode.none;
  }

  /// Tells MapLibre how to track you. Called, not a widget option: it ends tracking by itself, on
  /// a drag or a camera move, and an option left the same wouldn't be sent to start it again.
  void _track() {
    if (_steering == 0) _map?.updateMyLocationTrackingMode(_tracking);
  }

  /// A camera move of the app's own. Any ends MapLibre's tracking and reports it dismissed, as a
  /// drag does: that's not taken for a drag while this is under way, and tracking starts again after.
  Future<void> _steer(CameraUpdate u, {bool animate = true}) async {
    final m = _map;
    if (m == null) return;
    _steering++;
    try {
      animate && !MediaQuery.disableAnimationsOf(context) ? await m.animateCamera(u, duration: const Duration(milliseconds: 600)) : await m.moveCamera(u);
    } catch (_) {
      // The map's gone, or the move was cut short: nothing to do but carry on.
    }
    _steering--;
    if (mounted) _track();
  }

  void _trackingDismissed() {
    if (_steering == 0 && (following || turning)) _setFollowing(false);
  }

  // ---------- with no fixes ----------

  /// Where you are: the estimate while there is one, or the last fix.
  Fix? get _me => _estAt != null ? Fix(_estAt![0], _estAt![1], accuracy: 20) : here;

  void _startReckoning() {
    if (LiveMap.preview) return;
    try {
      // The desktop has no accelerometer to ask: the estimate goes by your last speed there.
      if (SgMap.hasMotionSensors) {
        _motion = userAccelerometerEventStream(samplingPeriod: SensorInterval.uiInterval).listen(
          (e) => _reckon.motion(e.x, e.y, e.z, When.nowMs()),
          onError: (_) {},
        );
      }
    } catch (_) {
      // No accelerometer: the estimate carries on at your last speed.
    }
    _reckonTimer = Timer.periodic(const Duration(seconds: 1), (_) => _reckonTick());
  }

  /// The route you're on, if the estimate has one to follow: not a train, which the trip's own
  /// track and clock follow, nor a straight line that isn't a route at all.
  List<List<double>>? _followPath() {
    if (mode == MapMode.walk) {
      final w = walk;
      return w == null || w['source'] == 'line' ? null : w['path'] as List<List<double>>;
    }
    if (mode != MapMode.trip) return null;
    final t = Trip.I;
    final leg = t.current;
    if (!t.active || leg == null) return null;
    final foot = _footRoute;
    if (foot != null) return foot['source'] == 'line' ? null : foot['path'] as List<List<double>>;
    if (leg.kind == 'bus' && t.boarded) {
      final road = _tripLine?.points;
      // Its stops alone aren't its road: only once /api/road has drawn it.
      return road != null && road.length > leg.points.length ? road : null;
    }
    return null;
  }

  void _reckonTick() {
    if (!mounted) return;
    _reckon.advance(When.nowMs());
    final fix = _goodFix;
    final path = _reckon.lost ? _followPath() : null;
    if (path == null || fix == null) {
      if (_estAt != null) _endEstimate();
      return;
    }
    if (!identical(path, _estPath)) {
      final near = nearestOn(path, _estAt ?? [fix.lat, fix.lng]);
      if (near.m > _estNearM) {
        if (_estAt != null) _endEstimate();
        return;
      }
      _estBase = near.along - (_estAt == null ? 0 : _reckon.travelled);
      _estPath = path;
    }
    final along = math.min(_estBase + _reckon.travelled, math.max(0.0, lengthOf(path) - _estShortM));
    _showEstimate(pointAlong(path, along, metresAB));
  }

  void _showEstimate(List<double> at) {
    if (_estAt == null) {
      // MapLibre's dot stays at the last fix, so this one stands in for it. Taking its tracking
      // off isn't a drag: _steering says so until the fixes are back.
      _steering++;
      _map?.updateMyLocationTrackingMode(MyLocationTrackingMode.none);
      if (!SgMap.drawsLocation) _hideMe();
      _estDot = ink.dot('est', at, radius: 8, fill: LiveMap.meColour, fillOpacity: 0.6, label: tr('map.estimated', 'No GPS here, so this is an estimate.'), z: 9);
    } else {
      _estDot!.at = at;
      ink.changed();
    }
    _estAt = at;
    if (following) _keepInView(LatLng(at[0], at[1]));
    if (_showsSpeed) _kmh = (_reckon.speed * 3.6).round();
    if (mode == MapMode.walk) _onWalkFix();
    if (mode == MapMode.trip) _drawTrip(false);
    setState(() {});
  }

  void _endEstimate() {
    _estAt = null;
    _estPath = null;
    _estDot = null;
    ink.clear('est');
    _steering--;
    if (!mounted) return;
    setState(() {});
    // Once MapLibre's dot is back, for it to track.
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) _track();
    });
  }

  /// The way you're heading, on a drive, for planning from where you are: to the nearest 15
  /// degrees, so that routes from much the same place share the server's cache.
  int? _driveHeading(Fix? f) {
    final h = f?.heading;
    if (f == null || h == null || h.isNaN || h < 0 || (f.speed ?? 0) < _headingMs || (f.accuracy ?? 999) > DeadReckon.goodFixM) return null;
    return ((h / 15).round() * 15) % 360;
  }

  // ---------- how fast ----------

  bool get _showsSpeed => mode == MapMode.walk && (widget.cycle || widget.drive);

  /// Fixes come only as you move, so one that's gone quiet means you've stopped.
  void _noteSpeed(Fix f) {
    final k = speedKmh(f.speed);
    if (!_showsSpeed || k == null) return;
    if (k != _kmh) setState(() => _kmh = k);
    _speedStale?.cancel();
    _speedStale = Timer(LiveMap.speedStale, () {
      if (mounted) setState(() => _kmh = 0);
    });
  }

  // ---------- a walk ----------

  static final Map<String, Map<String, dynamic>> _routes = {};

  static String _key(double lat, double lng) => '${lat.toStringAsFixed(5)},${lng.toStringAsFixed(5)}';

  static Future<Map<String, dynamic>> fetchWalk(({double lat, double lng}) from, ({double lat, double lng}) to, {bool cycle = false, bool drive = false, int? heading}) async {
    final by = drive ? 'drive' : cycle ? 'cycle' : '';
    final k = '${_key(from.lat, from.lng)}>${_key(to.lat, to.lng)}>$by>${heading ?? ''}';
    if (_routes.containsKey(k)) return _routes[k]!;
    final r = await Api.map('walk', query: {'from': _key(from.lat, from.lng), 'to': _key(to.lat, to.lng), if (by.isNotEmpty) 'mode': by, if (heading != null && drive) 'heading': heading});
    return _routes[k] = r;
  }

  static List<List<double>> pathOf(Object? p) => [
        for (final pt in (p as List? ?? const []))
          if (pt is List && pt.length >= 2) [(pt[0] as num).toDouble(), (pt[1] as num).toDouble()],
      ];

  static double lengthOf(List<List<double>> path) {
    var m = 0.0;
    for (var k = 1; k < path.length; k++) {
      m += metresAB(path[k - 1], path[k]);
    }
    return m;
  }

  /// The nearest point on a path: how far along it, and how far off.
  static ({double along, double m}) nearestOn(List<List<double>> path, List<double> p) {
    final kx = 111320 * math.cos(p[0] * math.pi / 180);
    const ky = 110540.0;
    var best = (along: 0.0, m: double.infinity);
    var cum = 0.0;
    for (var k = 0; k < path.length - 1; k++) {
      final ax = path[k][1] * kx, ay = path[k][0] * ky;
      final dx = path[k + 1][1] * kx - ax, dy = path[k + 1][0] * ky - ay;
      final px = p[1] * kx - ax, py = p[0] * ky - ay;
      final len2 = dx * dx + dy * dy;
      final t = len2 > 0 ? ((px * dx + py * dy) / len2).clamp(0.0, 1.0) : 0.0;
      final m = math.sqrt(math.pow(px - t * dx, 2) + math.pow(py - t * dy, 2));
      final seg = math.sqrt(len2);
      if (m < best.m) best = (along: cum + t * seg, m: m);
      cum += seg;
    }
    return best;
  }

  static String distText(double m) => m < 950 ? '${math.max(10, (m / 10).round() * 10)} m' : '${(m / 1000).toStringAsFixed(1)} km';

  Future<void> _route(({double lat, double lng}) from) async {
    _walkAsked = When.nowMs();
    final p = widget.place!;
    try {
      final got = await fetchWalk(from, (lat: p.lat, lng: p.lng), cycle: widget.cycle, drive: widget.drive, heading: widget.drive ? _driveHeading(here) : null);
      if (!mounted) return;
      final path = pathOf(got['path']);
      walk = {...got, 'path': path, 'total': lengthOf(path)};
      _drawWalk();
      _onWalkFix();
    } on ApiError catch (e) {
      if (mounted) setState(() => note = e.message.isEmpty ? tr('map.noWalk', "Couldn't find a way to walk there.") : e.message);
    } catch (_) {
      if (mounted) setState(() => note = tr('map.noWalk', "Couldn't find a way to walk there."));
    }
  }

  void _drawWalk() {
    ink.clear('lines');
    final w = walk;
    if (w == null) return;
    final path = w['path'] as List<List<double>>;
    final line = w['source'] == 'line';
    ink.line('lines', path, color: Colors.white, width: 9, opacity: 0.9);
    ink.line('lines', path, color: widget.drive ? LiveMap.driveColour : widget.cycle ? LiveMap.cycleColour : LiveMap.walkColour, width: 5, dash: line, z: 1);
    final roadside = (w['roadside'] as num?) ?? 0;
    note = line
        ? (widget.drive
            ? tr('map.lineDrive', "Couldn't find the roads for this drive, so this is the straight line there.")
            : widget.cycle
                ? tr('map.lineRide', "Couldn't find the streets for this ride, so this is the straight line there.")
                : tr('map.lineWalk', "Couldn't find the streets for this walk, so this is the straight line there."))
        : w['expressway'] == true
            ? tr('map.expressway', 'It ends on an expressway, where no one may walk, so the walk stops at the nearest footpath.')
            : roadside >= 20
                ? tr('map.roadside', 'About {m} m of this walk is along the road, with no footpath. Keep to the side and watch for traffic.', {'m': (roadside / 10).round() * 10})
                : w['shortcut'] == true
                    ? tr('map.shortcut', 'This way crosses a road where there may be no marked crossing. Look both ways and take care.')
                    : '';
    setState(() {});
  }

  void _onWalkFix() {
    final f = _me;
    if (f == null) return;
    final me = [f.lat, f.lng];
    final w = walk;
    final p = widget.place!;
    if (w == null) {
      if (_walkFrom == null && When.nowMs() - _walkAsked > 5000) _route((lat: f.lat, lng: f.lng));
      return;
    }
    final path = w['path'] as List<List<double>>;
    final acc = f.accuracy ?? 20;
    final left = metresAB(me, [p.lat, p.lng]);
    if (left <= _arriveM + math.min(acc, 30)) {
      setState(() {
        step = tr('map.arrivedAt', "You've arrived at {place}.", {'place': p.label});
        sub = '';
      });
      return;
    }
    final near = nearestOn(path, me);
    if (near.m > _offRouteM + math.min(acc, 50)) {
      if (++_offRoute >= _offRouteFixes && When.nowMs() - _walkAsked > _rerouteMs && acc < 60) {
        _offRoute = 0;
        _walkFrom = null;
        _route((lat: f.lat, lng: f.lng));
      }
    } else {
      _offRoute = 0;
    }
    final total = (w['total'] as double);
    final remaining = math.max(0.0, total - near.along);
    final mins = math.max(1, (remaining / math.max(1, total) * ((w['minutes'] as num?) ?? 1)).round());
    sub = '${distText(remaining)} · $mins min · ${tr('map.arrive', 'arrive {time}', {'time': When.clock(When.nowMs() + mins * 60000)})}';
    step = _nextTurn(w, near.along) ?? tr('map.ahead', '{place} is {d} ahead', {'place': p.label, 'd': distText(left)});
    setState(() {});
  }

  /// The next turn on a route, from this far along it.
  String? _nextTurn(Map<String, dynamic> route, double along) {
    final path = route['path'] as List<List<double>>;
    for (final s in (route['steps'] as List? ?? const [])) {
      if (s is! Map || s['at'] is! List) continue;
      final at = nearestOn(path, [(s['at'][0] as num).toDouble(), (s['at'][1] as num).toDouble()]);
      if (at.along > along + 5) return tr('map.inDist', 'In {d}: {step}', {'d': distText(at.along - along), 'step': walkStepText(s)});
    }
    return null;
  }

  // ---------- a trip ----------

  MapDot _flag(List<double> at, String label, {Color colour = LiveMap.flagColour, MapPick? pick, double radius = 9}) =>
      ink.dot('marks', at, radius: radius, fill: colour, label: label, pick: pick, z: 5);

  MapPick? _pickAt(TripLeg leg, int k) {
    if (leg.kind == 'bus' && leg.codes != null && leg.codes!.length == leg.points.length) return MapPick.stop(leg.codes![k]);
    if (leg.kind != 'train') return null;
    return LiveMap.stationNear(leg.points[k]);
  }

  Color _legColour(TripLeg leg, bool done) {
    if (done) return LiveMap.doneColour;
    if (leg.kind == 'walk') return leg.foot == 'drive' ? LiveMap.driveColour : leg.foot == 'cycle' ? LiveMap.cycleColour : LiveMap.walkColour;
    if (leg.color != null) return hexColor(leg.color!);
    if (leg.kind == 'train') return lineColour(leg.route ?? leg.label.split(' ').first);
    return LiveMap.busColour;
  }

  /// Where the trip has you, along the leg you're on, without a fix of your own.
  List<double> _tripAt() {
    final t = Trip.I;
    final leg = t.current!;
    final pts = _tripTrack != null ? [for (final i in _tripTrack!.stops) _tripTrack!.path[i]] : leg.points;
    final i = t.pos.floor().clamp(0, pts.length - 1);
    final j = math.min(i + 1, pts.length - 1);
    final f = t.pos - i;
    return [pts[i][0] + (pts[j][0] - pts[i][0]) * f, pts[i][1] + (pts[j][1] - pts[i][1]) * f];
  }

  /// How far along the part you're on, by its route, if that's known: the estimate, or your fix.
  double? _routeShare() {
    final me = _me;
    final path = _estPath ?? _footRoute?['path'] as List<List<double>>?;
    if (me == null || path == null) return null;
    final total = lengthOf(path);
    return total <= 0 ? null : (nearestOn(path, [me.lat, me.lng]).along / total).clamp(0.0, 1.0);
  }

  double _minutesLeft() {
    final t = Trip.I;
    final share = _routeShare();
    var left = 0.0;
    for (var i = t.leg; i < t.legs.length; i++) {
      final l = t.legs[i];
      if (i == t.leg && share != null) {
        left += ((_footRoute?['minutes'] as num?)?.toDouble() ?? l.minutes) * (1 - share);
      } else if (i == t.leg && l.points.length > 1) {
        left += l.minutes * (1 - (t.pos / (l.points.length - 1)).clamp(0.0, 1.0));
      } else {
        left += l.minutes + l.wait;
      }
    }
    return left;
  }

  void _drawTrip(bool fit) {
    final t = Trip.I;
    if (!t.active || t.current == null) {
      _tripTimer?.cancel();
      setState(() {
        step = tr('map.tripEnded', 'The trip has ended.');
        sub = '';
      });
      return;
    }
    if (_builtLeg != t.leg || !identical(_builtLegs, t.legs)) {
      _builtLeg = t.leg;
      _builtLegs = t.legs;
      _tripTrack = null;
      _tripLine = null;
      _footRoute = null;
      _offRoute = 0;
      ink
        ..clear('lines')
        ..clear('stops')
        ..clear('marks');
      final built = t.leg;
      for (final (i, leg) in t.legs.indexed) {
        final done = i < t.leg;
        final colour = _legColour(leg, done);
        final onFoot = leg.kind == 'walk' && leg.foot == 'walk';
        final line = ink.line('lines', leg.points, color: colour, width: onFoot ? 4 : 6, opacity: done ? 0.6 : 0.95, dash: onFoot, z: done ? 0 : 1);
        if (i == t.leg) _tripLine = line;
        if (leg.kind == 'train') {
          RailTracks.path(leg.route ?? leg.label.split(' ').first, leg.points).then((track) {
            if (track == null || !mounted || _builtLeg != built) return;
            line.points = track.path;
            if (i == built) _tripTrack = track;
            ink.changed();
          });
        }
        if (leg.kind == 'bus') {
          Api.map('road', query: {'points': leg.points.map((p) => '${p[0].toStringAsFixed(5)},${p[1].toStringAsFixed(5)}').join(';')}).then((r) {
            final path = pathOf(r['path']);
            if (path.length < 2 || !mounted || _builtLeg != built) return;
            line.points = path;
            ink.changed();
          }).catchError((_) {});
        }
        if (leg.kind == 'walk') {
          final from = i == t.leg && here != null ? (lat: here!.lat, lng: here!.lng) : (lat: leg.points.first[0], lng: leg.points.first[1]);
          _fetchFoot(i, leg, line, from);
        }
        if (leg.kind != 'walk' && !done) {
          for (var k = 1; k < leg.points.length - 1; k++) {
            ink.dot('stops', leg.points[k],
                radius: 3.5,
                stroke: colour,
                weight: 2,
                fill: Colors.white,
                label: k < leg.names.length ? leg.names[k] : tr('trip.stopN', 'Stop {n}', {'n': k + 1}),
                pick: _pickAt(leg, k),
                z: 2);
          }
        }
        if (!done) {
          final last = i == t.legs.length - 1;
          _flag(
            leg.points.last,
            last ? leg.to : (leg.kind != 'walk' ? tr('map.getOffAt', 'Get off at {place}', {'place': leg.to}) : tr('map.walkTo', 'Walk to {place}', {'place': leg.to})),
            colour: last ? LiveMap.flagColour : colour,
            pick: _pickAt(leg, leg.points.length - 1),
            // The end's pin stands on it.
            radius: last ? 3 : 9,
          );
        }
      }
      // Where the trip starts and ends, as pins (map_marks.dart).
      ink.mark('marks', t.legs.first.points.first, const PinArt.start(), z: 6);
      ink.mark('marks', t.legs.last.points.last, const PinArt.end(), z: 7);
      _bubblesFor = null;
      if (fit && here == null) _jump(LatLng(_tripAt()[0], _tripAt()[1]), LiveMap.streetZoom - 1);
    }
    _drawBubbles(t);
    _rideChanged();
    step = t.barText();
    // On a walk, ride or drive, the next turn says more than how long is left, which is above it.
    final foot = _footRoute;
    final me = _me;
    if (foot != null && me != null) {
      final near = nearestOn(foot['path'] as List<List<double>>, [me.lat, me.lng]);
      if (near.m <= _estNearM) step = _nextTurn(foot, near.along) ?? step;
    }
    final mins = math.max(0, _minutesLeft().round());
    sub = t.arrived ? tr('share.view.arrived', 'Arrived') : tr('map.minsLeft', '{m} min left · arrive {time}', {'m': mins, 'time': When.clock(When.nowMs() + mins * 60000)});
    if (here == null) {
      ink.clear('me');
      ink.dot('me', _tripAt(), fill: LiveMap.meColour, fillOpacity: 0.7, z: 9);
    }
    if (mounted) setState(() {});
  }

  /// What the bubbles were drawn for: the part you're on and whether you'd boarded it.
  String? _bubblesFor;

  /// A speech bubble over each stop still ahead where you get on or off (map_marks.dart): Board 67
  /// in the ride's colour, Get off in navy, and Change to 960 where one ride ends where the next
  /// begins. Not Get off at the very end, where the end's pin is; not Board on a ride you're on.
  void _drawBubbles(Trip t) {
    final key = '${t.leg}:${t.boarded}:${t.legs.length}';
    if (_bubblesFor == key) return;
    _bubblesFor = key;
    ink.clear('bubbles');
    String rideName(TripLeg l) => l.kind == 'bus' ? (l.service ?? l.label) : (l.route ?? l.label.split(' ').first);
    IconData icon(TripLeg l) => l.kind == 'train' ? Icons.directions_subway_filled : Icons.directions_bus_filled;
    for (var i = t.leg; i < t.legs.length; i++) {
      final l = t.legs[i];
      if (!l.ride) continue;
      final colour = _legColour(l, false);
      final before = i > 0 ? t.legs[i - 1] : null;
      final changing = before != null && before.ride && metresAB(before.points.last, l.points.first) < 80;
      if ((i > t.leg || !t.boarded) && !changing) {
        ink.mark('bubbles', l.points.first, BubbleArt(tr('map.board', 'Board {ride}', {'ride': rideName(l)}), fill: colour, icon: icon(l)), z: 8);
      }
      final next = i + 1 < t.legs.length ? t.legs[i + 1] : null;
      if (next != null && next.ride && metresAB(l.points.last, next.points.first) < 80) {
        ink.mark('bubbles', l.points.last, BubbleArt(tr('map.changeTo', 'Change to {ride}', {'ride': rideName(next)}), fill: _legColour(next, false), icon: icon(next)), z: 9);
      } else if (i < t.legs.length - 1) {
        ink.mark('bubbles', l.points.last, BubbleArt(tr('map.getOff', 'Get off')), z: 9);
      }
    }
  }

  /// The route of a trip's walk, ride or drive, on its line, and kept if it's the part you're on.
  void _fetchFoot(int i, TripLeg leg, MapLine line, ({double lat, double lng}) from, {int? heading}) {
    final built = _builtLeg;
    final legs = _builtLegs;
    final end = leg.points.last;
    if (i == built) _walkAsked = When.nowMs();
    fetchWalk(from, (lat: end[0], lng: end[1]), cycle: leg.foot == 'cycle', drive: leg.foot == 'drive', heading: heading).then((r) {
      final path = pathOf(r['path']);
      if (path.length < 2 || !mounted || _builtLeg != built || !identical(_builtLegs, legs)) return;
      line.points = path;
      if (i == built) {
        _footRoute = {...r, 'path': path, 'total': lengthOf(path)};
        _drawTrip(false);
      }
      ink.changed();
    }).catchError((_) {});
  }

  /// Off the route of the walk, ride or drive you're on: planned again from where you are.
  void _checkFootRoute(Fix f) {
    final t = Trip.I;
    final leg = t.current;
    final line = _tripLine;
    if (!t.active || leg == null || leg.ride || line == null) return;
    final acc = f.accuracy ?? 20;
    final path = _footRoute?['path'] as List<List<double>>?;
    // Nothing yet, and the leg's first ask has had its time: from here, this time.
    if (path == null) {
      if (When.nowMs() - _walkAsked > _rerouteMs) _fetchFoot(t.leg, leg, line, (lat: f.lat, lng: f.lng), heading: leg.foot == 'drive' ? _driveHeading(f) : null);
      return;
    }
    if (nearestOn(path, [f.lat, f.lng]).m <= _offRouteM + math.min(acc, 50)) {
      _offRoute = 0;
      return;
    }
    if (++_offRoute >= _offRouteFixes && When.nowMs() - _walkAsked > _rerouteMs && acc < 60) {
      _offRoute = 0;
      _fetchFoot(t.leg, leg, line, (lat: f.lat, lng: f.lng), heading: leg.foot == 'drive' ? _driveHeading(f) : null);
    }
  }

  // ---------- someone's shared trip ----------

  List<double>? _latLng(Object? p) =>
      p is Map && p['lat'] is num ? [(p['lat'] as num).toDouble(), (p['lng'] as num).toDouble()] : (p is List && p.length >= 2 ? [(p[0] as num).toDouble(), (p[1] as num).toDouble()] : null);

  void _updateFollow(Map<String, dynamic> data, {bool fit = false}) {
    if (mode != MapMode.follow) return;
    final at = _latLng(data['me']) ?? _latLng(data['at']);
    final ring = math.min(((data['me'] as Map?)?['accuracy'] as num?)?.toDouble() ?? 30, 500).toDouble();
    final path = pathOf(data['path']);
    if (path.length >= 2) {
      if (_themPath == null) {
        _themPath = ink.line('lines', path, color: LiveMap.themColour, width: 5, opacity: 0.85);
      } else {
        _themPath!.points = path;
        ink.changed();
      }
    }
    final to = data['to'];
    if (_destMark == null && to is Map && to['lat'] is num) _destMark = _flag([(to['lat'] as num).toDouble(), (to['lng'] as num).toDouble()], '${to['label'] ?? ''}');
    if (at != null) {
      if (_themDot == null) {
        _themRing = ink.disc('them', at, ring, fill: LiveMap.themColour);
        _themDot = ink.dot('them', at, radius: 8, fill: LiveMap.themColour, label: '${data['name'] ?? tr('map.them', 'Them')}', z: 9);
      } else {
        _themDot!.at = at;
        _themRing!
          ..at = at
          ..metres = ring;
        ink.changed();
      }
      if (fit) {
        _jump(LatLng(at[0], at[1]), LiveMap.streetZoom);
      } else if (following) {
        _keepInView(LatLng(at[0], at[1]));
      }
    }
    final leg = data['leg'] as Map?;
    final live = data['ended'] != true && data['stopped'] != true;
    final label = leg?['label'];
    final left = (leg?['stopsLeft'] as num?)?.toInt();
    step = !live
        ? (data['ended'] == true ? tr('share.view.arrived', 'Arrived') : tr('share.view.stopped', 'Sharing stopped'))
        : label == null
            ? ''
            : left == 0
                ? tr('trip.atStop', '{ride}: at {to}', {'ride': label, 'to': leg?['to']})
                : left == 1
                    ? tr('trip.oneStop', '{ride}: 1 stop to {to}', {'ride': label, 'to': leg?['to']})
                    : tr('trip.stops', '{ride}: {n} stops to {to}', {'ride': label, 'n': left, 'to': leg?['to']});
    final arriveAt = (data['arriveAt'] as num?)?.toInt() ?? When.nowMs();
    final mins = math.max(0, ((arriveAt - When.nowMs()) / 60000).round());
    sub = live
        ? (mins > 0 ? tr('map.arrivingIn', 'Arriving in {m} min, around {time}', {'m': mins, 'time': When.clock(arriveAt)}) : tr('map.arrivingNow', 'Arriving now'))
        : tr('share.at', 'at {place}', {'place': (to as Map?)?['label'] ?? ''});
    if (mounted) setState(() {});
  }

  // ---------- Explorer ----------

  /// The layers off: those turned off, and those off by default that aren't turned on.
  Set<String> _layersOff() {
    final on = {for (final v in Store.I.list(LiveMap.layersOnKey)) '$v'};
    return {
      for (final v in Store.I.list(LiveMap.layersKey)) '$v',
      ...LiveMap.offByDefault.difference(on),
    };
  }

  void _setLayer(String name, bool on) {
    if (LiveMap.offByDefault.contains(name)) {
      final turnedOn = {for (final v in Store.I.list(LiveMap.layersOnKey)) '$v'};
      on ? turnedOn.add(name) : turnedOn.remove(name);
      Store.I.putJson(LiveMap.layersOnKey, turnedOn.isEmpty ? null : turnedOn.toList());
    } else {
      final off = {for (final v in Store.I.list(LiveMap.layersKey)) '$v'};
      on ? off.remove(name) : off.add(name);
      Store.I.putJson(LiveMap.layersKey, off.toList());
    }
    ink.off = _layersOff();
    ink.changed();
    setState(() {});
  }

  static const _colourOrder = [0xFF009645, 0xFFD42E12, 0xFF9900AA, 0xFFFA9E0D, 0xFF005EC4, 0xFF9D5B25, 0xFF748477];

  // New crowd levels: Explorer's station rings drawn again.
  void _crowdChanged() => ink.changed();

  Future<void> _explore() async {
    // How crowded each station is now, and which have a lift out of service (data/lifts.dart); and the
    // stops some bus is skipping (data/skips.dart).
    for (final n in [Crowd.changes, Lifts.changes, Skips.changes]) {
      n.removeListener(_crowdChanged);
      n.addListener(_crowdChanged);
    }
    Crowd.load();
    Lifts.load();
    Skips.load();
    _crowdTimer?.cancel();
    _crowdTimer = Timer.periodic(const Duration(minutes: 3), (_) {
      Crowd.load();
      Lifts.load();
      Skips.load();
    });
    RailTracks.lines().then((lines) {
      if (!mounted) return;
      ink.rails = [for (final l in lines) (color: lineColour(l.line), points: l.points)];
      ink.changed();
    }).catchError((_) {});
    await Future.wait<void>([Stops.load().then((_) {}).catchError((_) {}), Stations.load().catchError((_) {})]);
    if (!mounted) return;
    final pois = <MapPoi>[
      for (final s in Stops.all)
        if (s.lat != null && s.lng != null) MapPoi('stop', s.lat!, s.lng!, pick: MapPick.stop(s.code)),
    ];
    for (final s in Stations.all ?? const <Station>[]) {
      final colours = {for (final c in s.codes) lineColour(c)}.toList()
        ..sort((a, b) => _colourOrder.indexOf(a.toARGB32()).compareTo(_colourOrder.indexOf(b.toARGB32())));
      pois.add(MapPoi('station', s.lat, s.lng,
          color: colours.isEmpty ? lineColour(s.codes.firstOrNull ?? '') : colours.first, colors: colours, pick: MapPick.station(s.name, s.codes, s.lat, s.lng)));
    }
    ink.pois = pois;
    ink.changed();
    _shuttles();
    _dotsIn = true;
    final due = _routeDue;
    if (due != null) {
      _routeDue = null;
      LiveMap._leftFrom = null;
      return _routeUp(due.no, due.dir);
    }
    // Several stops asked for (exploreStops): all of them in view, no card.
    final several = [for (final c in widget.showStops) ?_cardLatLng(MapPick.stop(c))];
    if (several.isNotEmpty) {
      _setFollowing(false);
      _fit(several);
      return;
    }
    // One asked for, or back from Bus timings or Navigate: on it, or the one it was left from, card open.
    final back = widget.startAt ?? LiveMap._leftFrom;
    final at = back == null ? null : _cardLatLng(back);
    if (back != null && at != null) {
      _setFollowing(false);
      _jump(LatLng(at[0], at[1]), LiveMap.exploreZoom + 1);
      _openCard(back);
    }
  }

  // ---------- a bus's route on Explorer (map_route.dart) ----------

  Future<void> _routeUp(String no, int? dir) async {
    if (!_dotsIn) {
      _routeDue = (no: no, dir: dir);
      return;
    }
    final shown = await _busRoute.show(no, dir);
    if (!shown && mounted) await _pickRoute(no);
  }

  /// The sheet to type a bus number in, its bus's route then up.
  Future<void> _pickRoute([String typed = '']) async {
    final no = await BusRoutePicker.open(context, typed);
    if (no != null && mounted) await _routeUp(no, null);
  }

  /// A stop card's bus: its route, the way that calls there, or put away if that's the one up.
  void _routeAt(String no, String code) {
    if (_busRoute.service == no && _busRoute.callsAt(code)) return _busRoute.clear();
    _routeUp(no, BusNet.directionAt(no, code));
  }

  void _routeChanged() {
    if (!mounted) return;
    setState(() {
      if (_busRoute.way == _foldedFor) return;
      _foldedFor = _busRoute.way;
      _cardFolded = _busRoute.isUp;
    });
    _placeBuses();
  }

  /// The bar as tall as its words make it: after every build, as a turned phone or bigger text wraps
  /// them otherwise.
  void _measureBar() {
    final h = _barKey.currentContext?.size?.height;
    if (mounted && h != null && h != _barH) setState(() => _barH = h);
  }

  /// All of the route on the map, once its bar's there to keep clear of. The map's put straight at
  /// once first, as the site's is: MapLibre fits it at the angle it's at, and the fit cuts short the
  /// turn back to north that not following starts.
  void _fitRoute(List<List<double>> path) => WidgetsBinding.instance.addPostFrameCallback((_) async {
        if (!mounted || !_busRoute.isUp) return;
        final way = _busRoute.way;
        final c = _map?.cameraPosition;
        if (c != null && (c.bearing != 0 || c.tilt != 0)) {
          await _steer(CameraUpdate.newCameraPosition(CameraPosition(target: c.target, zoom: c.zoom)), animate: false);
          if (!mounted || _busRoute.way != way) return;
        }
        _measureBar();
        final room = _routeRoom(MediaQuery.sizeOf(context));
        final size = MediaQuery.sizeOf(context);
        _fit(path, room: EdgeInsets.fromLTRB(room.left + 30, room.top + 20, size.width - room.right + 70, size.height - room.bottom + 30));
        // MapPreview has no camera to say it's still.
        if (LiveMap.preview) {
          _placeBuses();
          _placeCard();
        }
      });

  /// A phone on its side: the bar goes beside the buttons, not under them.
  static bool _onItsSide(Size size) => size.height <= 480;

  double _barFoot(BuildContext context) => MediaQuery.paddingOf(context).bottom + 10;

  /// The map clear of the bar at the top and the route's at the foot.
  Rect _routeRoom(Size size) => Rect.fromLTRB(0, MediaQuery.paddingOf(context).top + 76, size.width, size.height - _barFoot(context) - _barH);

  /// The most the bar may take: under the tilt handle, or with a stop's card open, that less the
  /// least a card needs. Longer words scroll.
  double _barMost(BuildContext context) =>
      math.max(110, MediaQuery.sizeOf(context).height - _barFoot(context) - MediaQuery.paddingOf(context).top - (card == null ? LiveMap.sideTop + 54 : 90 + 126));

  bool _busesGoing = false;
  bool _busesAgain = false;
  int _busesRun = 0; // the style they're sent to

  /// The buses have moved: only they're sent to the map, which has thousands of other things. They
  /// glide faster than it may answer, so only the latest places are sent.
  Future<void> _busesMoved() async {
    if (!mounted) return;
    // The spots over them once they've stopped; until then only the open one's words go along.
    _placeBuses(only: _busRoute.gliding);
    final m = _map;
    if (LiveMap.preview || m == null) return ink.changed();
    if (!_styled) return;
    if (_busesGoing) {
      _busesAgain = true;
      return;
    }
    _busesGoing = true;
    final run = _busesRun;
    try {
      do {
        _busesAgain = false;
        await _pushMarks(m, 'sg-bus', [for (final k in ink.allMarks) if (k.bus != null) k]);
      } while (_busesAgain && mounted && run == _busesRun);
    } catch (_) {
      // The map's gone, or between styles, which draws them again.
    }
    if (run == _busesRun) _busesGoing = false;
  }

  bool _placing = false;
  bool _placeAgain = false;
  bool _placeAll = false; // and every one, not only the open one

  /// Where the buses are on the screen, for their words: every one, or [only] the one whose words
  /// are showing, as the map or they move. Each is a question to the map, so one lot at a time.
  Future<void> _placeBuses({bool only = false}) async {
    if (_placing) {
      _placeAgain = true;
      _placeAll |= !only;
      return;
    }
    _placing = true;
    final run = _busesRun;
    var open = only;
    do {
      _placeAgain = _placeAll = false;
      await _placeOnce(only: open);
      open = !_placeAll;
    } while (_placeAgain && mounted && run == _busesRun);
    if (run == _busesRun) _placing = false;
  }

  Future<void> _placeOnce({required bool only}) async {
    final ids = only ? [?_busRoute.openId] : _busRoute.buses.keys.toList();
    if (ids.isEmpty) {
      if (!only) _busAt.value = const {};
      return;
    }
    final m = _map;
    final size = MediaQuery.sizeOf(context);
    final got = <int, Offset>{};
    for (final id in ids) {
      final at = _busRoute.markAt(id);
      if (at == null) continue;
      if (LiveMap.preview || m == null) {
        got[id] = MapPreview.toScreen(at, _centre, _zoom, size);
        continue;
      }
      try {
        final s = await m.toScreenLocation(LatLng(at[0], at[1]));
        got[id] = Offset(s.x.toDouble(), s.y.toDouble());
      } catch (_) {
        return;
      }
      if (!mounted) return;
    }
    _busAt.value = only ? {..._busAt.value, ...got} : got;
  }

  /// The focus is on a bus off the screen: the map goes to it.
  void _reachBus(int id) {
    final at = _busRoute.markAt(id);
    if (at == null) return;
    setState(() => _centre = LatLng(at[0], at[1]));
    _steer(CameraUpdate.newLatLng(_centre)).then((_) => mounted ? _placeBuses() : null);
  }

  // The shuttle buses' routes, each along its road from roads.json, else straight from stop to
  // stop and then along its road once /api/road has it; and the campus stops LTA hasn't got. A
  // route that has ended goes to Discontinued shuttles, and so does a stop of its own, one whose
  // every route has ended.
  Future<void> _shuttles() async {
    try {
      await Campus.load();
      await Campus.loadRoads();
    } catch (_) {
      return;
    }
    if (!mounted) return;
    final now = When.nowMs();
    final list = Campus.lines(Campus.keep, now);
    final roads = <String, List<List<double>>>{};
    void draw() {
      // Each in its layer: Shuttle bus routes, or Discontinued shuttles once it has ended.
      List<({String key, String uni, Color color, List<List<double>> points})> drawn(bool ended) => [
            for (final l in list)
              if (l.ended == ended) (key: l.key, uni: l.uni, color: l.color, points: roads[l.key] ?? Campus.road(l.key, l.points) ?? l.points),
          ];
      ink.shuttles = drawn(false);
      ink.gone = drawn(true);
      ink.changed();
      if (mounted) setState(() {});
    }

    ink.pois = [
      ...ink.pois.where((p) => p.kind != 'campus' && p.kind != 'discontinued'),
      for (final c in Campus.dots(Campus.keep))
        MapPoi(Campus.stopEnded(c, Campus.keep, now) ? 'discontinued' : 'campus', c.lat, c.lng, color: Campus.uniColour(c.uni), pick: MapPick.campus(c.key)),
    ];
    draw();
    if (LiveMap.preview) return;
    for (final l in list) {
      if (Campus.road(l.key, l.points) != null) continue;
      Api.map('road', query: {'points': l.points.map((p) => '${p[0].toStringAsFixed(5)},${p[1].toStringAsFixed(5)}').join(';')}).then((r) {
        final path = r['path'];
        if (path is! List || path.length < 2 || !mounted) return;
        roads[l.key] = [for (final q in path) if (q is List && q.length >= 2) [(q[0] as num).toDouble(), (q[1] as num).toDouble()]];
        draw();
      }).catchError((_) {});
    }
  }

  /// The credit [text] now in view: shown for a while when it's new (into view, or another
  /// university's), then faded. Called as the map's drawn, so the change waits for the frame.
  void _creditNow(String text) {
    if (text == _creditSeen) return;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted || text == _creditSeen) return;
      _creditSeen = text;
      _creditTimer?.cancel();
      setState(() => _creditOn = text.isNotEmpty);
      if (text.isEmpty) return;
      _creditTimer = Timer(const Duration(milliseconds: creditMs), () {
        if (mounted) setState(() => _creditOn = false);
      });
    });
  }

  /// The universities' credits while one of their routes is in view.
  List<({String uni, String text, String url})> _shuttleCredits(Size size) {
    final shown = [
      if (!ink.off.contains('shuttles')) ...ink.shuttles,
      if (!ink.off.contains('discontinued')) ...ink.gone,
    ];
    if (shown.isEmpty) return const [];
    final perPx = 360 / (512 * math.pow(2, _zoom));
    final dLng = size.width / 2 * perPx, dLat = size.height / 2 * perPx * math.cos(_centre.latitude * math.pi / 180);
    return Campus.credits([
      [_centre.latitude - dLat, _centre.longitude - dLng],
      [_centre.latitude + dLat, _centre.longitude + dLng],
    ], [for (final l in shown) (uni: l.uni, points: l.points)]);
  }

  void _openLayers() {
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      builder: (context) => StatefulBuilder(
        builder: (context, set) {
          final off = _layersOff();
          Widget row(String id, String label) => SwitchListTile(
                value: !off.contains(id),
                title: Text(label),
                onChanged: (v) {
                  _setLayer(id, v);
                  set(() {});
                },
              );
          return SafeArea(
            child: SingleChildScrollView(
              padding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
              child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(tr('layers.title', 'Layers'), style: Theme.of(context).textTheme.titleLarge),
                const SizedBox(height: 4),
                Text(tr('layers.text', 'What Explorer shows on its map. Tap one to turn it off or on.'), style: TextStyle(color: context.sg.muted)),
                row('stops', tr('layers.stops', 'Bus stops')),
                row('stations', tr('layers.stations', 'MRT and LRT stations')),
                row('rails', tr('layers.rails', 'MRT and LRT lines')),
                row('shuttles', tr('layers.shuttles', 'Shuttle bus routes')),
                row('campus', tr('layers.campus', 'Shuttle bus stops')),
                // Only once a shuttle route has ended; off until it's turned on.
                if (ink.gone.isNotEmpty || ink.pois.any((p) => p.kind == 'discontinued')) row('discontinued', tr('layers.discontinued', 'Discontinued shuttles')),
              ]),
            ),
          );
        },
      ),
    );
  }

  // ---------- traffic ----------

  Future<void> _traffic() async {
    final points = widget.trafficPts!;
    title = tr('map.trafficOf', 'Traffic: {title}', {'title': widget.trafficTitle ?? tr('map.traffic', 'Traffic')});
    following = false;
    for (final (i, pt) in points.indexed) {
      ink.dot('stops', pt,
          radius: 3.5,
          stroke: LiveMap.clear,
          weight: 2,
          fill: Colors.white,
          label: widget.trafficNames != null && i < widget.trafficNames!.length ? widget.trafficNames![i] : tr('trip.stopN', 'Stop {n}', {'n': i + 1}),
          z: 2);
    }
    WidgetsBinding.instance.addPostFrameCallback((_) => _fit(points));
    step = tr('map.findingRoad', 'Finding the road and how its traffic is…');
    setState(() {});
    _watchMe();
    String param(List<List<double>> pts) => pts.map((p) => '${p[0].toStringAsFixed(5)},${p[1].toStringAsFixed(5)}').join(';');
    var road = points;
    try {
      final got = pathOf((await Api.map('road', query: {'points': param(points)}))['path']);
      if (got.length >= 2) road = got;
    } catch (_) {}
    final way = thin(road, 120);
    Map<String, dynamic>? t;
    try {
      t = await Api.map('traffic', query: {'points': param(way)});
    } catch (_) {}
    if (!mounted) return;
    ink.clear('lines');
    ink.line('lines', way, color: Colors.white, width: 10, opacity: 0.9);
    if (t?['at'] == null) {
      ink.line('lines', way, color: LiveMap.doneColour, width: 6, z: 1);
      setState(() => step = tr('map.noTraffic', "There's no live traffic from LTA just now, so this is the road without it."));
      return;
    }
    final flows = [for (final f in (t!['flows'] as List? ?? const [])) (f as num).toDouble()];
    String cls(double f) => f < 0.4 ? 'jammed' : f < 0.7 ? 'slow' : 'clear';
    const colours = {'jammed': LiveMap.jammed, 'slow': LiveMap.slow, 'clear': LiveMap.clear};
    var from = 0;
    for (var i = 1; i <= flows.length; i++) {
      if (i < flows.length && cls(flows[i]) == cls(flows[from])) continue;
      ink.line('lines', way.sublist(from, math.min(i + 1, way.length)), color: colours[cls(flows[from])]!, width: 6, z: 1);
      from = i;
    }
    String said(Map inc) {
      final m = '${inc['message'] ?? ''}'.replaceFirst(RegExp(r'^\(\d+/\d+\)\d+:\d+\s*'), '');
      final type = '${inc['type'] ?? ''}';
      return m.toLowerCase().startsWith(type.toLowerCase()) ? m : '$type: $m';
    }

    final incidents = [for (final inc in (t['incidents'] as List? ?? const [])) if (inc is Map) inc];
    // Where the traffic is: the jammed and slow stretches and the incidents, which the map then
    // closes in on. All clear, it stays on the whole way.
    final hot = <List<double>>[
      for (var i = 0; i < flows.length && i < way.length; i++)
        if (cls(flows[i]) != 'clear') ...[way[i], way[math.min(i + 1, way.length - 1)]],
    ];
    for (final inc in incidents) {
      if (inc['lat'] is! num || inc['lng'] is! num) continue;
      final at = [(inc['lat'] as num).toDouble(), (inc['lng'] as num).toDouble()];
      _flag(at, said(inc), colour: LiveMap.jammed);
      hot.add(at);
    }
    if (hot.isNotEmpty) _fit(hot, pad: 80);
    final ago = math.max(0, ((When.nowMs() - (t['at'] as num)) / 60000).round());
    sub = ago < 1 ? tr('map.trafficNow', "LTA's live traffic, just now") : tr('map.trafficAgo', "LTA's live traffic, {m} min ago", {'m': ago});
    final jammed = flows.where((f) => f < 0.4).length;
    final slow = flows.where((f) => f < 0.7).length;
    final roadsList = [for (final r in (t['roads'] as List? ?? const [])) '$r'];
    final roads = roadsList.join(tr('trip.and', ' and '));
    final what = jammed > 0
        ? (roads.isNotEmpty ? tr('map.jammedOn', 'Jammed in places on {roads}', {'roads': roads}) : tr('map.jammed', 'Jammed in places'))
        : slow > 0
            ? (roads.isNotEmpty ? tr('map.slowOn', 'Slow in places on {roads}', {'roads': roads}) : tr('map.slow', 'Slow in places'))
            : tr('map.clear', 'The roads are clear');
    final words = incidents.map(said).join(' ');
    step = '${tr('map.legend', '{what}. Red is jammed, orange slow, green clear.', {'what': what})}${words.isNotEmpty ? ' $words' : ''}';
    setState(() {});
  }

  static List<List<double>> thin(List<List<double>> path, int n) {
    if (path.length <= n) return path;
    return [for (var i = 0; i < n; i++) path[((path.length - 1) * i / (n - 1)).round()]];
  }

  // ---------- overview ----------

  void _overview() {
    final pts = <List<double>>[
      ...ink.allLines.expand((l) => l.points),
      ...ink.allDots.map((d) => d.at),
      if (here != null) [here!.lat, here!.lng],
    ];
    _setFollowing(false);
    _fit(pts);
  }

  // ---------- drawing ----------

  @override
  Widget build(BuildContext context) {
    final sg = context.sg;
    final size = MediaQuery.sizeOf(context);
    final side = _sideButtons();
    final top = MediaQuery.paddingOf(context).top;
    final routeUp = _busRoute.isUp;
    final onItsSide = _onItsSide(size);
    final barFoot = _barFoot(context);
    if (routeUp) WidgetsBinding.instance.addPostFrameCallback((_) => _measureBar());
    // The buttons go down to the route's bar, or on a phone on its side to the foot, beside it; those
    // there's no room for, in another column.
    final perColumn = LiveMap.perColumn((routeUp && !onItsSide ? size.height - barFoot - _barH : size.height - MediaQuery.paddingOf(context).bottom) - 12 - top - LiveMap.sideTop);
    final columns = (side.length / perColumn).ceil().clamp(1, 9);
    final lastColumn = side.length - (columns - 1) * perColumn;
    final map = LiveMap.preview
        ? MapPreview(ink: ink, centre: _centre, zoom: _zoom, here: here)
        : SgMap(
            // With no connection on Android, the bigger offline map's copy of the style, if it's
            // saved (the desktop's server falls back to it by itself).
            styleString: (SgMap.inWebView ? null : MapPack.styleFor(_dark, offline: Net.off.value)) ?? (_dark ? LiveMap.styleDark : LiveMap.styleLight),
            initialCameraPosition: CameraPosition(target: _centre, zoom: _zoom),
            minMaxZoomPreference: MinMaxZoomPreference(LiveMap.edges.minZoom, 19),
            cameraTargetBounds: CameraTargetBounds(LiveMap.edges.bounds),
            trackCameraPosition: true,
            tiltGesturesEnabled: false,
            compassEnabled: true,
            compassViewPosition: CompassViewPosition.topRight,
            // Under the last column, the one with room.
            compassViewMargins: LiveMap.compassUnder(lastColumn, top) + math.Point(LiveMap.roundPitch * (columns - 1), 0),
            myLocationEnabled: _located && _estAt == null && _rideKind == null,
            myLocationRenderMode: _located ? MyLocationRenderMode.compass : MyLocationRenderMode.normal,
            onCameraTrackingDismissed: _trackingDismissed,
            // In the corner, clear of the navigation bar: with no margins, MapLibre leaves room for
            // a logo the map doesn't show, a third of the way across (bug report 20261203-2UCT).
            attributionButtonPosition: AttributionButtonPosition.bottomLeft,
            attributionButtonMargins: math.Point(12, routeUp && !onItsSide ? barFoot + _barH + 6 : MediaQuery.paddingOf(context).bottom + 8),
            onMapCreated: _mapMade,
            onStyleLoadedCallback: _onStyle,
            onMapClick: _onTap,
            onCameraMove: (p) {
              _centre = p.target;
              _zoom = p.zoom;
              if (card != null) _placeCard();
              if (_busRoute.openId != null) _placeBuses(only: true);
            },
            onCameraIdle: () {
              if (card != null) _placeCard();
              if (routeUp) _placeBuses();
            },
          );
    // The shuttle operators' credit in view, shown for a while when it's new (_creditNow).
    final credit = mode == MapMode.explore ? _shuttleCredits(size).map((c) => c.text).join(' · ') : '';
    _creditNow(credit);
    // Shrunk into picture-in-picture: the map alone.
    if (AppNav.pip.value) return Scaffold(body: map);
    return Scaffold(
      // Nothing's typed on the map itself, so the keyboard for a sheet over it doesn't squeeze it.
      resizeToAvoidBottomInset: false,
      body: Stack(children: [
        // A drag stops following you. Two fingers count only when they go the same way, so that a
        // pinch or a twist keeps it.
        Positioned.fill(
          child: Listener(
            onPointerDown: (e) => _fingers.down(e.pointer, e.localPosition),
            onPointerMove: (e) {
              final dragged = _fingers.move(e.pointer, e.localPosition) || (_fingers.count == 1 && e.delta.distance > 2);
              if (dragged && following && mode != MapMode.traffic) _setFollowing(false);
            },
            onPointerUp: (e) => _fingers.up(e.pointer),
            onPointerCancel: (e) => _fingers.up(e.pointer),
            child: GestureDetector(
              behavior: HitTestBehavior.translucent,
              onTapUp: LiveMap.preview ? (d) => _previewTap(d.localPosition, size) : null,
              child: TourTarget(id: 'map.ground', child: map),
            ),
          ),
        ),
        // The top bar: back, the title and how it's going.
        Positioned(
          top: top + 8,
          left: 12,
          right: 12,
          child: Material(
            color: sg.surfaceStrong,
            elevation: _lift,
            shape: _panel(20),
            child: Padding(
              padding: const EdgeInsets.fromLTRB(4, 6, 12, 8),
              child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                TourTarget(id: 'map.close', child: IconButton(
                  tooltip: tr('html.close_the_map', 'Close the map'),
                  onPressed: () => Navigator.of(context).maybePop(),
                  icon: const Icon(Icons.arrow_back),
                )),
                Expanded(
                  child: Padding(
                    padding: const EdgeInsets.only(top: 6),
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text(title, style: Theme.of(context).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w700), maxLines: 2, overflow: TextOverflow.ellipsis),
                      if (sub.isNotEmpty) Text(sub, style: TextStyle(color: sg.muted)),
                    ]),
                  ),
                ),
              ]),
            ),
          ),
        ),
        // The shuttle operators' credits, for a while once their routes come into view (_creditNow),
        // beside the map's own (i) in the corner.
        if (credit.isNotEmpty)
          Positioned(
            left: 48,
            right: 72,
            bottom: routeUp && !onItsSide ? barFoot + _barH + 8 : MediaQuery.paddingOf(context).bottom + 10,
            child: IgnorePointer(
              ignoring: !_creditOn,
              child: AnimatedOpacity(
                key: const ValueKey('map.credit'),
                opacity: _creditOn ? 1 : 0,
                duration: const Duration(milliseconds: 400),
                child: Align(
                  alignment: Alignment.bottomLeft,
                  child: Container(
                    padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                    decoration: BoxDecoration(color: Theme.of(context).colorScheme.surface.withValues(alpha: 0.85), borderRadius: BorderRadius.circular(6)),
                    child: Text(credit, style: TextStyle(fontSize: 11, color: context.sg.muted)),
                  ),
                ),
              ),
            ),
          ),
        // How fast you're going, on a ride or a drive.
        if (_showsSpeed && _kmh != null)
          Positioned(
            left: 12,
            top: top + 96,
            child: Material(
              color: sg.surfaceStrong,
              elevation: _lift,
              shape: _panel(16),
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
                child: Text(tr('map.kmh', '{n} km/h', {'n': _kmh}), style: Theme.of(context).textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w700)),
              ),
            ),
          ),
        // The buttons down the side.
        Positioned(
          right: 12,
          top: top + LiveMap.sideTop,
          child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            for (var c = columns - 1; c >= 0; c--)
              Padding(
                padding: EdgeInsets.only(left: c == columns - 1 ? 0 : 10),
                child: Column(children: side.sublist(c * perColumn, math.min(side.length, (c + 1) * perColumn))),
              ),
          ]),
        ),
        // The handle, beside the buttons rather than among them: a drag starting within about 30 points
        // of the screen's edge is Android's back gesture, and dragging left from there leaves the app.
        Positioned(
            right: 68 + LiveMap.roundPitch * (columns - 1),
            top: top + 96,
            child: OrbitHandle(
              label: tr('map.orbit', 'Drag to tilt and turn the map'),
              builder: (held) => _face(Icons.open_with, tr('map.orbit', 'Drag to tilt and turn the map'), on: held),
              onStart: _orbitStart,
              onDrag: _orbitBy,
              onEnd: _orbitEnd,
              onTap: () => AppNav.say(tr('map.orbit', 'Drag to tilt and turn the map')),
            ),
          ),
        // A route's buses, for a tap, the keyboard and a screen reader, over the map's own markers.
        if (routeUp) Positioned.fill(
            child: ValueListenableBuilder(valueListenable: _busAt, builder: (_, at, _) => MapRouteBuses(route: _busRoute, at: at, room: _routeRoom(size), onReach: _reachBus)),
          ),
        // A stop's or station's card, on its dot.
        if (card != null && _cardAt != null)
          MapCardBubble(
            key: ValueKey(card!.key),
            pick: card!,
            at: _cardAt!,
            area: size,
            topLimit: top + 90,
            onClose: _closeCard,
            onTimings: (code, service) {
              // Offline, Bus timings is away, so a tap stays on the map.
              if (Net.blocked()) return;
              _leaveBy(() => StopScreen.open(code, service: service));
            },
            onDirections: (label, lat, lng) => _leaveBy(() => openNav(from: NavEnd.parse('here'), to: NavEnd(label, lat, lng))),
            // The arrows to the stops and stations next door (map_hop.dart).
            bearing: LiveMap.preview ? 0 : (_map?.cameraPosition?.bearing ?? 0),
            follow: _follow,
            onFollow: (v) => setState(() => _follow = v),
            onHop: _hopTo,
            // A stop's buses: their routes, and the one that's up, if that way of it calls here.
            onBus: mode == MapMode.explore ? (no) => _routeAt(no, card!.code!) : null,
            picked: card!.kind == 'stop' && _busRoute.callsAt(card!.code!) ? _busRoute.service : null,
            pickedTo: routeUp ? MapRoute.headingText(_busRoute.service!, _busRoute.dir) : '',
            folded: _cardFolded,
            onFold: routeUp ? () => setState(() => _cardFolded = !_cardFolded) : null,
            footLimit: routeUp ? size.height - barFoot - _barH : null,
          ),
        // A bus's route: its bar, along the foot.
        if (routeUp)
          Positioned(
            // The desktop's map keeps its credit in the corner, where Android's goes up over the bar.
            left: SgMap.inWebView ? 48 : 10,
            right: onItsSide ? 14 + LiveMap.roundPitch * columns : 10,
            bottom: barFoot,
            child: Center(
              heightFactor: 1,
              child: ConstrainedBox(
                constraints: BoxConstraints(maxWidth: 520, maxHeight: _barMost(context)),
                child: MapRouteBar(key: _barKey, route: _busRoute, shape: _panel(18), elevation: _lift),
              ),
            ),
          ),
        // How it's going, at the foot: the next turn, the trip's status, the traffic.
        if (step.isNotEmpty || note.isNotEmpty || _estAt != null || (_approximate && mode == MapMode.explore && !routeUp))
          Positioned(
            left: 12,
            right: 12,
            bottom: MediaQuery.paddingOf(context).bottom + 28,
            child: Material(
              color: sg.surfaceStrong,
              elevation: _lift,
              shape: _panel(20),
              child: Padding(
                padding: const EdgeInsets.fromLTRB(16, 12, 16, 12),
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  if (step.isNotEmpty) Text(step, style: Theme.of(context).textTheme.titleMedium),
                  if (_estAt != null) Padding(padding: const EdgeInsets.only(top: 4), child: Text(tr('map.estimated', 'No GPS here, so this is an estimate.'), style: TextStyle(color: sg.muted))),
                  if (note.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 4), child: Text(note, style: TextStyle(color: sg.warn))),
                  if (_approximate && mode == MapMode.explore) ApproximateNote(padding: EdgeInsets.zero, onPrecise: _nowPrecise),
                ]),
              ),
            ),
          ),
      ]),
    );
  }

  void _previewTap(Offset at, Size size) {
    double best = 24;
    MapPick? hit;
    if (_busRoute.isUp) {
      final on = [for (final k in ink.allMarks) if (k.bus != null && (MapPreview.toScreen(k.at, _centre, _zoom, size) - at).distance < best) k.bus].firstOrNull;
      _busRoute.openBus(on);
      if (on != null) return;
      for (final d in ink.allDots) {
        final m = (MapPreview.toScreen(d.at, _centre, _zoom, size) - at).distance;
        if (d.pick != null && m < best) (best, hit) = (m, d.pick);
      }
      if (hit != null) return _openCard(hit);
    }
    for (final p in ink.pois) {
      if (p.kind == 'stop' && _zoom < LiveMap.stopZoom) continue;
      // Not one in a layer that's off, as Discontinued shuttles is until it's turned on.
      if (!ink.shows(p.kind)) continue;
      final s = MapPreview.toScreen([p.lat, p.lng], _centre, _zoom, size);
      final d = (s - at).distance;
      if (d < best) {
        best = d;
        hit = p.pick;
      }
    }
    hit == null ? _closeCard() : _openCard(hit);
  }

  /// For screenshots: a card open, as a tap would.
  void openCardFor(MapPick pick) => _openCard(pick);

  /// For tests: the map moved to [lat], [lng] at [zoom], as a drag there would.
  @visibleForTesting
  void jumpForTest(double lat, double lng, double zoom) {
    _jump(LatLng(lat, lng), zoom);
    _placeBuses();
  }

  /// For tests: the bus's route on Explorer.
  @visibleForTesting
  MapRoute get routeForTest => _busRoute;

  // Lifted off the map by a shadow; in MapPreview, which can't draw one, edged instead.
  double get _lift => LiveMap.preview ? 0 : 3;
  ShapeBorder _panel(double r) =>
      RoundedRectangleBorder(borderRadius: BorderRadius.circular(r), side: LiveMap.preview ? BorderSide(color: context.sg.border) : BorderSide.none);

  /// The buttons down the side, as they are now.
  List<Widget> _sideButtons() => [
        if (mode != MapMode.explore && mode != MapMode.traffic)
          _round(Icons.zoom_out_map, tr('html.show_the_whole_route', 'Show the whole route'), _overview),
        if (!following && mode != MapMode.traffic && (here != null || mode == MapMode.follow))
          _round(Icons.my_location, tr('html.back_to_street_level_following', 'Back to street level, following'), () => _setFollowing(true)),
        if (_located && mode != MapMode.follow && !LiveMap.preview && SgMap.hasCompass)
          TourTarget(id: 'map.compass', child: _round(turning ? Icons.explore : Icons.explore_outlined, tr('html.turn_the_map_with_the', 'Turn the map with the way you face'), () => _setTurning(!turning), on: turning)),
        if (mode == MapMode.explore) ...[
          TourTarget(id: 'map.layers', child: _round(Icons.layers_outlined, tr('tray.layers', 'Layers'), _openLayers)),
          _round(Icons.directions_bus_filled_outlined, tr('mapRoute.button', 'Bus route'), _pickRoute, tip: tr('mapRoute.buttonTitle', 'Bus route: a bus’s road, its stops and where its buses are now')),
          _round(Icons.download_for_offline_outlined, tr('html.save_the_map_for_offline', 'Save the map for offline'), () => MapSave.open(context)),
        ],
      ];

  Widget _round(IconData icon, String label, VoidCallback onTap, {bool on = false, String? tip}) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 10),
      child: Tooltip(message: tip ?? label, child: _face(icon, label, on: on, onTap: onTap)),
    );
  }

  Widget _face(IconData icon, String label, {bool on = false, VoidCallback? onTap}) {
    final sg = context.sg;
    final face = SizedBox(width: 48, height: 48, child: Icon(icon, color: on ? sg.onTray : sg.ink, semanticLabel: label));
    return Material(
      color: on ? sg.tray : sg.surfaceStrong,
      elevation: _lift,
      shape: LiveMap.preview ? CircleBorder(side: BorderSide(color: sg.border)) : const CircleBorder(),
      child: onTap == null ? face : InkWell(customBorder: const CircleBorder(), onTap: onTap, child: face),
    );
  }
}

/// For screenshots: the open map's state.
void openMapCard(MapPick pick) => LiveMap._open?.openCardFor(pick);

/// The live map's lines and dots on a plain ground, in Web Mercator about the camera: where the
/// platform's map can't be drawn (tests and the guide's screenshots).
class MapPreview extends StatelessWidget {
  const MapPreview({super.key, required this.ink, required this.centre, required this.zoom, this.here});
  final MapInk ink;
  final LatLng centre;
  final double zoom;
  final Fix? here;

  static Offset _world(double lat, double lng, double zoom) {
    final scale = 512 * math.pow(2, zoom);
    final x = (lng + 180) / 360 * scale;
    final s = math.sin(lat * math.pi / 180);
    final y = (0.5 - math.log((1 + s) / (1 - s)) / (4 * math.pi)) * scale;
    return Offset(x, y.toDouble());
  }

  static Offset toScreen(List<double> p, LatLng centre, double zoom, Size size) =>
      _world(p[0], p[1], zoom) - _world(centre.latitude, centre.longitude, zoom) + Offset(size.width / 2, size.height / 2);

  @override
  Widget build(BuildContext context) => CustomPaint(
        size: Size.infinite,
        painter: _PreviewPainter(ink, centre, zoom, context.sg, Theme.of(context).brightness == Brightness.dark),
      );
}

class _PreviewPainter extends CustomPainter {
  _PreviewPainter(this.ink, this.centre, this.zoom, this.sg, this.dark) : super(repaint: ink);
  final MapInk ink;
  final LatLng centre;
  final double zoom;
  final SgColors sg;
  final bool dark;

  @override
  void paint(Canvas canvas, Size size) {
    canvas.drawRect(Offset.zero & size, Paint()..color = dark ? const Color(0xFF1E2326) : const Color(0xFFF2EFE9));
    // A faint street grid, so it reads as a map.
    final grid = Paint()
      ..color = dark ? const Color(0xFF2A3034) : const Color(0xFFFFFFFF)
      ..strokeWidth = 3;
    final step = 512 * math.pow(2, zoom) / math.pow(2, zoom.floor() + 1) * 2;
    final o = MapPreview._world(centre.latitude, centre.longitude, zoom);
    for (var x = -(o.dx % step); x < size.width; x += step) {
      canvas.drawLine(Offset(x, 0), Offset(x, size.height), grid);
    }
    for (var y = -(o.dy % step); y < size.height; y += step) {
      canvas.drawLine(Offset(0, y), Offset(size.width, y), grid);
    }
    Offset at(List<double> p) => MapPreview.toScreen(p, centre, zoom, size);
    void path(List<List<double>> pts, Paint paint, {bool dash = false}) {
      if (pts.length < 2) return;
      if (!dash) {
        final p = Path()..moveTo(at(pts.first).dx, at(pts.first).dy);
        for (final q in pts.skip(1)) {
          p.lineTo(at(q).dx, at(q).dy);
        }
        canvas.drawPath(p, paint);
        return;
      }
      for (var k = 1; k < pts.length; k++) {
        final a = at(pts[k - 1]), b = at(pts[k]);
        final len = (b - a).distance;
        final gap = paint.strokeWidth * 2.6;
        for (var d = 0.0; d < len; d += gap) {
          final t = d / len;
          canvas.drawCircle(Offset.lerp(a, b, t)!, paint.strokeWidth / 2, Paint()..color = paint.color);
        }
      }
    }

    Paint stroke(Color c, double w, [double o = 1]) => Paint()
      ..color = c.withValues(alpha: o)
      ..style = PaintingStyle.stroke
      ..strokeWidth = w
      ..strokeCap = StrokeCap.round
      ..strokeJoin = StrokeJoin.round;
    if (!ink.off.contains('rails')) {
      final w = (zoom - 9).clamp(1.5, 7.0);
      for (final r in ink.rails) {
        path(r.points, stroke(Colors.white, w + 2, dark ? 0.35 : 0.9));
      }
      for (final r in ink.rails) {
        path(r.points, stroke(r.color, w));
      }
    }
    if (!ink.off.contains('discontinued')) {
      final w = (zoom - 10).clamp(1.0, 4.5);
      for (final r in ink.gone) {
        path(r.points, stroke(r.color, w, 0.45), dash: true);
      }
    }
    if (!ink.off.contains('shuttles')) {
      final w = (zoom - 10).clamp(1.0, 4.5);
      for (final r in ink.shuttles) {
        path(r.points, stroke(Colors.white, w + 2, dark ? 0.35 : 0.9));
      }
      for (final r in ink.shuttles) {
        path(r.points, stroke(r.color, w));
      }
    }
    for (final p in ink.pois) {
      if (p.kind == 'campus' || p.kind == 'discontinued') {
        if (zoom < LiveMap.campusZoom || !ink.shows(p.kind)) continue;
        final faint = p.kind == 'discontinued';
        final s = at([p.lat, p.lng]);
        final r = 3 + (zoom - LiveMap.campusZoom) / 5 * 4;
        canvas.drawCircle(s, r, Paint()..color = Colors.white.withValues(alpha: faint ? 0.6 : 1));
        canvas.drawCircle(s, r, stroke(p.color ?? Colors.purple, 2 + (zoom - LiveMap.campusZoom) / 5 * 1.5, faint ? 0.45 : 1));
        continue;
      }
      final skipped = p.kind == 'stop' && Skips.stop(p.pick.code!);
      if (p.kind == 'stop' && (zoom < (skipped ? LiveMap.skipZoom : LiveMap.stopZoom) || !ink.shows('stop'))) continue;
      if (p.kind == 'station' && (zoom < LiveMap.stationZoom || ink.off.contains('stations'))) continue;
      final s = at([p.lat, p.lng]);
      if (s.dx < -20 || s.dy < -20 || s.dx > size.width + 20 || s.dy > size.height + 20) continue;
      if (skipped) {
        const art = SkipArt();
        canvas.save();
        canvas.translate(s.dx, s.dy);
        canvas.scale(zoom < 14 ? (13 + (zoom - LiveMap.skipZoom) / 3 * 5) / 24 : (18 + (zoom - 14) / 4 * 6) / 24);
        canvas.translate(-art.anchorOffset.dx, -art.anchorOffset.dy);
        art.paint(canvas);
        canvas.restore();
      } else if (p.kind == 'stop') {
        final r = 3.5 + (zoom - LiveMap.stopZoom) / 4 * 3.5;
        canvas.drawCircle(s, r, Paint()..color = Colors.white);
        canvas.drawCircle(s, r, stroke(LiveMap.busColour, 2 + (zoom - LiveMap.stopZoom) / 4));
      } else {
        final r = zoom < 14 ? 3.5 + (zoom - 10) / 4 * 3 : 6.5 + (zoom - 14) / 4 * 3.5;
        if (Crowd.ring[ink.crowdOf(p)] case final c?) canvas.drawCircle(s, r + 3.5, stroke(Color(c), 2.5));
        canvas.drawCircle(s, r, Paint()..color = p.color ?? Colors.white);
        canvas.drawCircle(s, r, stroke(p.colors.length > 1 ? p.colors[1] : Colors.white, 2.5));
        if (zoom >= LiveMap.stationZoom + 1 && Lifts.at(p.pick.codes.join('/')).isNotEmpty) {
          final b = s + Offset(r * 0.8 + 2, -r * 0.8 - 2);
          canvas.drawCircle(b, 4, Paint()..color = const Color(0xFF1F2937));
          canvas.drawCircle(b, 4, stroke(Colors.white, 1.5));
        }
      }
    }
    for (final d in ink.allDiscs) {
      final c = at(d.at);
      final edge = at([d.at[0] + d.metres / 110540, d.at[1]]);
      canvas.drawCircle(c, (c - edge).distance, Paint()..color = d.fill.withValues(alpha: d.opacity));
    }
    final lines = ink.allLines.toList()..sort((a, b) => a.z - b.z);
    for (final l in lines) {
      path(l.points, stroke(l.color, l.width, l.opacity), dash: l.dash);
    }
    final dots = ink.allDots.toList()..sort((a, b) => a.z - b.z);
    for (final d in dots) {
      final c = at(d.at);
      final (radius, weight) = d.sizeAt(zoom);
      canvas.drawCircle(c, radius, Paint()..color = d.fill.withValues(alpha: d.fillOpacity));
      canvas.drawCircle(c, radius, stroke(d.stroke, weight));
    }
    final marks = ink.allMarks.toList()..sort((a, b) => a.z - b.z);
    for (final k in marks) {
      canvas.save();
      canvas.translate(at(k.at).dx, at(k.at).dy);
      canvas.scale(k.sizeAt(zoom));
      canvas.translate(-k.art.anchorOffset.dx, -k.art.anchorOffset.dy);
      k.art.paint(canvas);
      canvas.restore();
    }
  }

  @override
  bool shouldRepaint(_PreviewPainter old) => old.centre != centre || old.zoom != zoom || old.dark != dark || old.sg != sg;
}

/// Whether the platform can draw the map: not in tests.
bool get platformMap => Native.available;

/// A walk's turn in your language (bug report 20261202-4E5C), from its `turn`, `road` and `exit`
/// (main-site/api/_lib/foot.js), or, from a route without them (an older answer still cached),
/// from its English `text` where it's one of the usual forms; else that text as it is. In step
/// with the site's stepText (js/map.js).
String walkStepText(Map s) {
  final text = '${s['text'] ?? ''}'.trim();
  final turn = s['turn'];
  if (turn is String) return _stepWords(turn, s['road'] is String ? s['road'] as String : null, (s['exit'] as num?)?.toInt()) ?? text;
  if (RegExp(r"^you'?ve arrived\.?$", caseSensitive: false).hasMatch(text)) return _stepWords('arrive', null, null)!;
  final round = RegExp(r'^at the roundabout, take exit (\d+)(?:\s+onto\s+(.+))?$', caseSensitive: false).firstMatch(text);
  if (round != null) return _stepWords('roundabout', round[2], int.parse(round[1]!))!;
  final m = _stepRe.firstMatch(text);
  if (m == null) return text;
  final bear = RegExp(r'^(bear|keep)\s', caseSensitive: false).hasMatch(text);
  final String t;
  if (m[1] != null) {
    t = 'depart';
  } else if (m[5] != null) {
    t = 'uturn';
  } else if (m[4] != null || m[3]!.toLowerCase() == 'straight') {
    t = 'straight';
  } else {
    t = '${m[2] != null ? '${m[2]!.trim().toLowerCase()}-' : bear ? 'slight-' : ''}${m[3]!.toLowerCase()}';
  }
  return _stepWords(t, m[6], null) ?? text;
}

final _stepRe = RegExp(
    r'^(?:(head)(?:\s+(?:north|south|east|west|north-?east|north-?west|south-?east|south-?west))?|(?:turn\s+|bear\s+|keep\s+|go\s+)?(sharp\s+|slight\s+)?(left|right|straight)|(continue)|(turn\s+around|u-?turn))(?:\s+(?:on|onto|along|into)\s+(.+?))?\.?$',
    caseSensitive: false);

String? _stepWords(String turn, String? road, int? exit) {
  final v = {'road': road ?? '', 'n': exit ?? 1};
  final r = road != null && road.isNotEmpty;
  return switch (turn) {
    'depart' => r ? tr('map.step.departRoad', 'Head along {road}', v) : tr('map.step.depart', 'Head off'),
    'left' => r ? tr('map.step.leftRoad', 'Turn left onto {road}', v) : tr('map.step.left', 'Turn left'),
    'right' => r ? tr('map.step.rightRoad', 'Turn right onto {road}', v) : tr('map.step.right', 'Turn right'),
    'slight-left' => r ? tr('map.step.slightLeftRoad', 'Bear left onto {road}', v) : tr('map.step.slightLeft', 'Bear left'),
    'slight-right' => r ? tr('map.step.slightRightRoad', 'Bear right onto {road}', v) : tr('map.step.slightRight', 'Bear right'),
    'sharp-left' => r ? tr('map.step.sharpLeftRoad', 'Turn sharp left onto {road}', v) : tr('map.step.sharpLeft', 'Turn sharp left'),
    'sharp-right' => r ? tr('map.step.sharpRightRoad', 'Turn sharp right onto {road}', v) : tr('map.step.sharpRight', 'Turn sharp right'),
    'straight' => r ? tr('map.step.straightRoad', 'Go straight along {road}', v) : tr('map.step.straight', 'Go straight'),
    'uturn' => tr('map.step.uturn', 'Turn around'),
    'roundabout' => r ? tr('map.step.roundaboutRoad', 'At the roundabout, take exit {n} onto {road}', v) : tr('map.step.roundabout', 'At the roundabout, take exit {n}', v),
    'arrive' => tr('map.step.arrive', "You've arrived"),
    _ => null,
  };
}
