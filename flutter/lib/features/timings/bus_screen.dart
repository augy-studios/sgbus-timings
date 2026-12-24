// A bus's route (the site's bus service window, script.js's openService): where it runs and
// via which landmarks, its operator and category, each direction as a tab, and every stop in
// order, your favourite stops first in a section of their own. Opened from a stop on its route,
// From <stop> shows the stops still ahead, "Here", "+1", "+2"..., and the stop it came from is
// picked out in the full list. On a trip, the stop it gets off a bus at is picked out with "Get
// off here", on both tabs, and scrolled to. Get Off Alert, then a stop tapped, starts a trip on
// this bus to it, which alerts you two stops before you get off. Show on map opens Explorer with
// the way that's showing on it (features/map/map_route.dart).
import 'package:material_ui/material_ui.dart';

import '../../api/net.dart';
import '../../app/links.dart';
import '../../app/nav.dart';
import '../../data/favs.dart';
import '../../data/geo.dart';
import '../../data/network.dart';
import '../../data/stops.dart';
import '../../desktop/adaptive.dart';
import '../../i18n/i18n.dart';
import '../../theme/theme.dart';
import '../../widgets/common.dart';
import '../../widgets/share.dart';
import '../map/live_map.dart';
import '../map/map_save.dart';
import '../trips/trip.dart';
import 'stop_screen.dart';

class BusScreen extends StatefulWidget {
  const BusScreen({super.key, required this.no, this.fromStop, this.onward = false, this.dir});
  final String no;
  final String? fromStop;
  final bool onward;
  final int? dir;

  static Future<void> open(String no, {String? fromStop, bool onward = false, int? dir}) async {
    try {
      await Stops.load();
      await BusNet.load();
    } catch (_) {
      AppNav.say(tr('route.loadFailed', 'Could not load route information.'));
      return;
    }
    final spelled = BusNet.spelled(no);
    if (spelled == null) {
      AppNav.say(tr('route.noBus', 'No route found for bus {no}.', {'no': no}));
      return;
    }
    no = spelled;
    AppNav.push(BusScreen(no: no, fromStop: fromStop, onward: onward, dir: dir), name: 'bus', address: '#bus/$no');
  }

  @override
  State<BusScreen> createState() => _BusScreenState();
}

class _BusScreenState extends State<BusScreen> {
  late String? _from;
  late bool _onward;
  late int _dir;

  String get no => widget.no;

  /// Get Off Alert's on: a stop tapped is where you're getting off.
  bool _picking = false;

  /// On a trip, the row of the stop it gets off at ("Get off here"), to scroll to.
  final _offKey = GlobalKey();

  /// Where in `codes`, the stops on show, the trip gets off a bus: the first time its stop comes
  /// after the stop the route was opened from, or -1. Only with a trip on and a stop to go from.
  /// In step with getOffIndex in the site's script.js.
  int _offIndex(List<String> codes) {
    final off = Trip.I.getOffStop;
    if (off == null || _from == null) return -1;
    final from = _onward ? 0 : codes.indexOf(_from!);
    if (from < 0) return -1;
    return codes.indexOf(off.code, from + 1);
  }

  /// Scrolls the "Get off here" stop into the middle of the screen, once it's drawn.
  void _scrollToOff() {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      final ctx = _offKey.currentContext;
      if (ctx != null && ctx.mounted) Scrollable.ensureVisible(ctx, alignment: 0.5, duration: const Duration(milliseconds: 250));
    });
  }

  /// A tab or direction changed: redraw, then scroll to the stop again.
  void _show(VoidCallback change) {
    setState(change);
    _scrollToOff();
  }

  /// A trip on this bus to `to`, from the stop it was opened from if that comes before it, or else
  /// from the start of its route. A ride time from distance, at the planner's ~15 km/h.
  Future<void> _startTrip(String to) async {
    final stops = BusNet.runStops(no, _dir);
    final end = stops.indexOf(to);
    if (end < 1) return;
    final from = _from == null ? -1 : stops.indexOf(_from!);
    final start = from != -1 && from < end ? from : 0;
    final known = stops.sublist(start, end + 1).where((c) => Stops.of(c)?.lat != null).toList();
    final points = [for (final c in known) [Stops.of(c)!.lat!, Stops.of(c)!.lng!]];
    if (points.length < 2) return;
    var metres = 0.0;
    for (var i = 1; i < points.length; i++) {
      metres += metresAB(points[i - 1], points[i]);
    }
    // A trip still going: ask before this one ends it (Trip.okToStart).
    if (!await Trip.I.okToStart() || !mounted) return;
    setState(() => _picking = false);
    Trip.I.start(
      title: tr('trip.busTo', 'Bus {no} to {stop}', {'no': no, 'stop': _name(to)}),
      legs: [
        TripLeg(kind: 'bus', label: tr('favs.bus', 'Bus {no}', {'no': no}), to: _name(to), points: points, names: [for (final c in known) _name(c)], codes: known, minutes: metres / 250, service: no, board: known.first, alight: to),
      ],
    );
    AppNav.push(const TripScreen(), name: 'trip');
  }

  @override
  void initState() {
    super.initState();
    final dirs = BusNet.directions(no);
    final onRoute = widget.fromStop != null && dirs.any((d) => BusNet.runStops(no, d).contains(widget.fromStop));
    final fits = widget.dir != null && dirs.contains(widget.dir) && (!onRoute || BusNet.runStops(no, widget.dir!).contains(widget.fromStop));
    _from = onRoute ? widget.fromStop : null;
    _onward = widget.onward && onRoute;
    _dir = fits ? widget.dir! : (onRoute ? BusNet.directionAt(no, widget.fromStop!)! : (dirs.isEmpty ? 1 : dirs.first));
    Favs.I.addListener(_redraw);
    _scrollToOff();
  }

  @override
  void dispose() {
    Favs.I.removeListener(_redraw);
    super.dispose();
  }

  void _redraw() => setState(() {});

  String _name(String c) => Stops.nameOf(c).isEmpty ? c : Stops.nameOf(c);
  String _label(String? c) => c == null ? '-' : '${_name(c)} ($c)';

  String _dirLabel(int d) {
    final stops = BusNet.runStops(no, d);
    final ends = BusNet.serviceInfo(no)?.dirs[d] ?? const [];
    final o = ends.isNotEmpty ? ends[0] : (stops.isEmpty ? '' : stops.first);
    final e = ends.length > 1 ? ends[1] : (stops.isEmpty ? '' : stops.last);
    return '${_name(o)} → ${_name(e)}';
  }

  /// The route: its summary and landmarks, its directions as tabs, and its stops in order, each a
  /// row that opens its timings for this bus (on the desktop, right-click it for its menu).
  @override
  Widget build(BuildContext context) {
    final sg = context.sg;
    final dirs = BusNet.directions(no);
    final info = BusNet.serviceInfo(no);
    final t = BusNet.terminals(no);
    final isLoop = t.loop.isNotEmpty || (t.origin != null && t.origin == t.dest);
    List<String> codes;
    if (_onward) {
      final found = BusNet.onwardFrom(no, _from!, _dir);
      _dir = found.dir ?? _dir;
      codes = found.stops;
    } else {
      codes = BusNet.runStops(no, _dir);
    }
    final summary = isLoop
        ? (t.loop.isNotEmpty
            ? tr('route.loopAt', 'Loop service, starting and ending at {stop} (loops at {loop})', {'stop': _label(t.origin), 'loop': t.loop})
            : tr('route.loop', 'Loop service, starting and ending at {stop}', {'stop': _label(t.origin)}))
        : '${_label(t.origin)} → ${_label(t.dest)}${t.directions > 1 ? tr('route.andBack', ' (and back)') : ''}';
    final via = BusNet.landmarks(codes);
    final favs = Favs.I.stops().map((f) => f.code).toSet();
    final saved = Favs.I.isBus(no);

    // On a trip, the stop it gets off at, if this bus stops there after the stop the route was
    // opened from: picked out with "Get off here", on both tabs.
    final offAt = _offIndex(codes);

    // One stop on the route: its place in order, name and code, picked out if it's where the
    // route was opened from, or where the trip gets off (`off`, with the key to scroll to).
    Widget row(String code, String seq, {bool off = false, Key? key}) {
      final me = code == _from && !_onward;
      final border = BusNet.crossBorder(code);
      final tile = Material(
        key: key,
        color: me ? sg.brand.withValues(alpha: 0.55) : (off ? sg.ok.withValues(alpha: 0.08) : Colors.transparent),
        shape: off ? RoundedRectangleBorder(borderRadius: BorderRadius.circular(14), side: BorderSide(color: sg.ok, width: 2)) : null,
        borderRadius: off ? null : BorderRadius.circular(14),
        child: InkWell(
          borderRadius: BorderRadius.circular(14),
          onTap: () => _picking ? _startTrip(code) : StopScreen.open(code, service: no, ctx: StopContext('service', service: no, dir: _dir), dir: _dir),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 10),
            child: Row(children: [
              SizedBox(width: 44, child: Text(seq, style: TextStyle(color: sg.muted, fontWeight: FontWeight.w600))),
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Row(children: [
                    if (favs.contains(code)) Icon(Icons.star_rounded, size: 16, color: sg.warn),
                    Flexible(child: Text(_name(code), style: const TextStyle(fontSize: 16))),
                  ]),
                  if (off) Text(tr('route.getOffHere', 'Get off here'), style: TextStyle(color: sg.ok, fontSize: 12, fontWeight: FontWeight.w700)),
                  if (BusNet.restricted(code) != null)
                    Text(tr('stop.restrictedShort', 'Authorised personnel only'), style: TextStyle(color: sg.muted, fontSize: 12)),
                  if (border != null)
                    Text(border.short(), style: TextStyle(color: sg.muted, fontSize: 12)),
                ]),
              ),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                decoration: BoxDecoration(color: sg.surfaceStrong, borderRadius: BorderRadius.circular(10), border: Border.all(color: sg.border)),
                child: Text(code, style: TextStyle(fontSize: 12, color: sg.muted)),
              ),
            ]),
          ),
        ),
      );
      return DeskContextMenu(target: DeskTarget.stop(code, buses: no), child: tile);
    }

    final rows = <Widget>[];
    if (_onward) {
      for (var i = 0; i < codes.length; i++) {
        rows.add(row(codes[i], i == 0 ? tr('route.here', 'Here') : '+$i', off: i == offAt, key: i == offAt ? _offKey : null));
      }
    } else {
      final all = [for (var i = 0; i < codes.length; i++) row(codes[i], '${i + 1}', off: i == offAt, key: i == offAt ? _offKey : null)];
      final favCodes = codes.where(favs.contains).toList();
      if (favCodes.isNotEmpty) {
        final favPart = [
          SectionLabel(tr('route.favsOn', 'Your favourite stops on {no}', {'no': no})),
          for (final c in favCodes) row(c, '${codes.indexOf(c) + 1}', off: offAt >= 0 && codes[offAt] == c),
        ];
        final allPart = [SectionLabel(tr('route.allStops', 'All stops')), ...all];
        rows.addAll(Favs.I.pin('stop') == 'bottom' ? [...allPart, ...favPart] : [...favPart, ...allPart]);
      } else {
        rows.addAll(all);
      }
    }

    final toGo = codes.length - 1;
    return Scaffold(
      appBar: AppBar(
        title: Text(tr('favs.bus', 'Bus {no}', {'no': no})),
        actions: [
          IconButton(
            tooltip: tr('nav.share', 'Share'),
            icon: const Icon(Icons.share_outlined),
            onPressed: () => shareLink(context, Links.bus(no), tr('favs.bus', 'Bus {no}', {'no': no})),
          ),
        ],
      ),
      // Built whole, not lazily as a ListView would, so the "Get off here" stop has a row to
      // scroll to however far down it is. A route is under a hundred stops.
      body: SingleChildScrollView(
        padding: EdgeInsets.fromLTRB(16, 0, 16, 32 + MediaQuery.paddingOf(context).bottom),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          SgCard(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Row(children: [
                Expanded(child: BusBadge(no, size: 34)),
                FilledButton.tonalIcon(
                  onPressed: () => Favs.I.toggleBus(no),
                  icon: Icon(saved ? Icons.star_rounded : Icons.star_outline_rounded),
                  label: Text(saved ? tr('stop.saved', 'Saved') : tr('route.save_bus', 'Save bus')),
                ),
              ]),
              const SizedBox(height: 10),
              _Meta(tr('route.meta.route', 'Route:'), summary),
              if (via.isNotEmpty) _Meta(tr('route.meta.via', 'Via:'), via.join(' → ')),
              _Meta(tr('route.meta.operator', 'Operator:'), (info?.op ?? '').isEmpty ? '-' : info!.op),
              if ((info?.cat ?? '').isNotEmpty) _Meta(tr('route.meta.category', 'Category:'), info!.cat),
              // Offline only with a map saved, as Explorer itself.
              ListenableBuilder(
                listenable: Net.off,
                builder: (context, _) => Net.off.value && !MapSave.anySaved
                    ? const SizedBox.shrink()
                    : Padding(
                        padding: const EdgeInsets.only(top: 10),
                        child: Tooltip(
                          message: tr('mapRoute.onMapTitle', 'This bus’s route on Explorer’s map, and its buses now'),
                          excludeFromSemantics: true,
                          child: OutlinedButton.icon(
                            onPressed: () => LiveMap.bus(no, _dir),
                            icon: const Icon(Icons.map_outlined),
                            label: Text(tr('mapRoute.onMap', 'Show on map')),
                          ),
                        ),
                      ),
              ),
            ]),
          ),
          const SizedBox(height: 12),
          Tooltip(
            message: tr('route.alert_me_two_stops_before', 'Alert me two stops before I get off'),
            child: FilledButton.tonalIcon(
              style: _picking ? FilledButton.styleFrom(backgroundColor: sg.pick, foregroundColor: sg.onPick) : null,
              onPressed: () => setState(() => _picking = !_picking),
              icon: const Icon(Icons.notifications_active_outlined),
              label: Text(tr('route.get_off_alert', 'Get Off Alert')),
            ),
          ),
          if (_picking)
            Padding(
              padding: const EdgeInsets.only(top: 6),
              child: Semantics(liveRegion: true, child: Text(tr('route.tap_stop_app', "Tap the stop you're getting off at. The app alerts you two stops before it, even with the screen off."), style: TextStyle(color: sg.muted))),
            ),
          const SizedBox(height: 12),
          if (_from != null)
            SegmentedButton<bool>(
              segments: [
                ButtonSegment(value: false, label: Text(tr('route.whole_route', 'Whole route'))),
                ButtonSegment(value: true, label: Text(tr('route.from', 'From {stop}', {'stop': _name(_from!)}), overflow: TextOverflow.ellipsis)),
              ],
              selected: {_onward},
              onSelectionChanged: (s) => _show(() => _onward = s.first),
            ),
          if (!_onward && dirs.length > 1) ...[
            const SizedBox(height: 8),
            for (final d in dirs)
              Padding(
                padding: const EdgeInsets.only(bottom: 6),
                child: Pill(label: _dirLabel(d), wrap: true, on: d == _dir, onTap: () => _show(() => _dir = d)),
              ),
          ],
          if (_onward)
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 8),
              child: Text(
                toGo > 0
                    ? (toGo == 1
                        ? tr('route.oneToGo', '1 stop to go, ending at {stop}', {'stop': _label(codes.last)})
                        : tr('route.manyToGo', '{n} stops to go, ending at {stop}', {'n': toGo, 'stop': _label(codes.last)}))
                    : tr('route.lastStop', "This is the last stop on bus {no}'s route; there's nothing further to go.", {'no': no}),
                style: TextStyle(color: sg.muted),
              ),
            ),
          const SizedBox(height: 8),
          if (rows.isEmpty) EmptyNote(tr('route.noData', 'No route data.')) else ...rows,
        ]),
      ),
    );
  }
}

class _Meta extends StatelessWidget {
  const _Meta(this.label, this.text);
  final String label;
  final String text;

  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.only(top: 3),
        child: Text.rich(TextSpan(children: [
          TextSpan(text: '$label ', style: const TextStyle(fontWeight: FontWeight.w700)),
          TextSpan(text: text),
        ])),
      );
}
