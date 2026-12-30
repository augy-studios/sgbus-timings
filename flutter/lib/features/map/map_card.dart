// The live map's card for a stop or station tapped on it (the site's js/map-card.js): Explorer's
// dots, and the stops and stations drawn on a trip or a walk. It opens out of the dot like a chat
// bubble, its tail on the dot, and stays there as the map moves.
//
//   A bus stop   its number and name, and every bus that calls there as a pill to tap, for that
//                bus's route on Explorer (onBus, map_route.dart) with a row under the pills for
//                where it's going and its timings at the stop. The card folds down to that row as
//                the route's drawn, out of its way, and All buses opens it out again. On a
//                trip or a walk a pill goes straight to those timings: green while it's running, grey while it isn't
//                (outside today's first and last bus), red once its last three buses of the day
//                are all that's left.
//   A station    its name, its codes in their lines' colours, and a page for each platform, a
//                direction each, with arrows at the sides (or a swipe): its next trains, the
//                last three of the day red and its last train today (data/trains.dart), then
//                the doors nearest the escalators, lifts and stairs, and where each leads
//                (data/doors.dart). Platforms the doors don't know are listed under the pages.
//                Above them, how crowded each line is now and today's forecast (widgets/crowd.dart).
//
// Round each card, an arrow for each stop or station next to it, at the way it lies on the map
// (map_hop.dart): a tap, or the arrow key nearest its way, hops the card there. A stop's card can have
// them follow one bus (Arrows follow), kept as it hops along it. The site's js/map-card.js.
//
// Both end with Directions: Navigate's Bus and train, from where you are. A stop's has Show bus
// timings above it.
import 'dart:async';
import 'dart:math' as math;

import 'package:flutter/foundation.dart' show listEquals;
import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';

import '../../api/net.dart';
import '../../data/campus.dart';
import '../../data/arrivals.dart';
import '../../data/doors.dart';
import '../../data/favs.dart';
import '../../data/places.dart';
import '../../data/network.dart';
import '../../data/skips.dart';
import '../../data/mrt.dart';
import '../../data/stops.dart';
import '../../data/trains.dart';
import '../../i18n/i18n.dart';
import '../../theme/theme.dart';
import '../../widgets/crowd.dart';
import '../../widgets/place_icon.dart';
import '../nav/doors.dart';
import '../timings/campus_ui.dart';
import '../timings/trains_screen.dart';
import 'live_map.dart';
import 'map_hop.dart';

class MapCardBubble extends StatefulWidget {
  const MapCardBubble({
    super.key,
    required this.pick,
    required this.at,
    required this.area,
    required this.topLimit,
    required this.onClose,
    required this.onTimings,
    required this.onDirections,
    this.bearing = 0,
    this.follow,
    this.onFollow,
    this.onHop,
    this.onBus,
    this.picked,
    this.pickedTo = '',
    this.folded = false,
    this.onFold,
    this.footLimit,
  });
  final MapPick pick;
  /// The map's turn, degrees: the arrows point the way each neighbour lies on the screen.
  final double bearing;
  /// A bus ("12") or shuttle route ("campus:nus:A1") the arrows follow, or null for every one.
  final String? follow;
  final ValueChanged<String?>? onFollow;
  final ValueChanged<MapPick>? onHop;

  /// A stop's bus tapped, for its route on the map; null where there's none to draw, on a trip or a
  /// walk.
  final ValueChanged<String>? onBus;

  /// The bus whose route is up, that way of it calling here, and where it's going.
  final String? picked;
  final String pickedTo;

  /// Folded down to its name, and a stop's to the bus picked too, out of the way of the route, and
  /// what folds it or opens it out: null with no route up.
  final bool folded;
  final VoidCallback? onFold;

  /// How far down there's room: to a bus route's bar, if there's one up.
  final double? footLimit;
  final Offset at; // the dot, on the screen
  final Size area;
  final double topLimit;
  final VoidCallback onClose;
  final void Function(String code, String? service) onTimings;
  final void Function(String label, double lat, double lng) onDirections;

  @override
  State<MapCardBubble> createState() => _MapCardBubbleState();
}

class _MapCardBubbleState extends State<MapCardBubble> {
  static const _lastMin = 30;
  final _key = GlobalKey();
  Size _size = const Size(300, 200);
  Map<String, List<double>>? _etas;
// ---------- the arrows to the stops and stations next door (map_hop.dart) ----------
  List<HopTarget> _hops = const [];
  List<double> _hopDegs = const [];

  void _skipsChanged() {
    if (mounted) setState(() {});
  }

  Future<void> _loadHops() async {
    final got = await MapHop.neighbours(widget.pick, follow: widget.follow).catchError((_) => <HopTarget>[]);
    if (mounted) setState(() => _hops = got);
  }

  @override
  void didUpdateWidget(MapCardBubble old) {
    super.didUpdateWidget(old);
    if (old.follow != widget.follow) _loadHops();
  }

  // The arrow keys hop too, to the arrow nearest the key's way, while nothing's being typed.
  bool _onKey(KeyEvent e) {
    if (e is! KeyDownEvent || _hops.isEmpty || widget.onHop == null) return false;
    if (FocusManager.instance.primaryFocus?.context?.widget is EditableText) return false;
    final keyDeg = switch (e.logicalKey) {
      LogicalKeyboardKey.arrowRight => 0.0,
      LogicalKeyboardKey.arrowDown => 90.0,
      LogicalKeyboardKey.arrowLeft => 180.0,
      LogicalKeyboardKey.arrowUp => -90.0,
      _ => null,
    };
    if (keyDeg == null) return false;
    final i = MapHop.nearestTo(_hopDegs, keyDeg);
    if (i == null) return false;
    widget.onHop!(_hops[i].pick);
    return true;
  }

  (double, double)? _hereLatLng() {
    final p = widget.pick;
    if (p.kind == 'station') return (p.lat!, p.lng!);
    if (p.kind == 'campus') {
      final c = Campus.at(p.code!);
      return c == null ? null : (c.lat, c.lng);
    }
    final s = Stops.of(p.code ?? '');
    return s?.lat == null ? null : (s!.lat!, s.lng!);
  }

  /// The arrows, each round the card at its way from the dot, spread so none sits on another.
  List<Widget> _arrows(double x, double y, double w, double h) {
    final here = _hereLatLng();
    if (here == null || _hops.isEmpty) return const [];
    _hopDegs = MapHop.spread([for (final n in _hops) MapHop.angle(here.$1, here.$2, n.lat, n.lng, widget.bearing)]);
    const out = 26.0, half = 18.0;
    final cx = x + w / 2, cy = y + h / 2;
    final arrows = <Widget>[];
    for (var i = 0; i < _hops.length; i++) {
      final n = _hops[i];
      final r = _hopDegs[i] * math.pi / 180;
      final c = math.cos(r), s = math.sin(r);
      final t = math.min(c.abs() > 1e-6 ? (w / 2 + out) / c.abs() : double.infinity, s.abs() > 1e-6 ? (h / 2 + out) / s.abs() : double.infinity);
      final ax = (cx + t * c).clamp(half + 4, widget.area.width - half - 4);
      final ay = (cy + t * s).clamp(half + 4, math.max(half + 4, (widget.footLimit ?? widget.area.height) - half - 4));
      final name = switch (n.way) {
        'next' => tr('mapCard.hopNext', 'Next: {stop}', {'stop': n.name}),
        'prev' => tr('mapCard.hopPrev', 'Before: {stop}', {'stop': n.name}),
        _ => n.name,
      };
      final what = n.label.isNotEmpty ? '$name · ${n.label}' : name;
      arrows.add(Positioned(
        left: ax - half,
        top: ay - half,
        child: Tooltip(
          message: what,
          child: Semantics(
            button: true,
            label: tr('mapCard.hopTo', 'Go to {what}', {'what': what}),
            excludeSemantics: true,
            // One colour, or split on the interchange pills' slant where it leads on more than one
            // line, its arrow then white with a dark outline.
            child: Material(
              color: n.colour,
              shape: const CircleBorder(side: BorderSide(color: Colors.white, width: 2)),
              clipBehavior: Clip.antiAlias,
              elevation: LiveMap.preview ? 0 : 4,
              child: CustomPaint(
                key: ValueKey('hopFill:${n.pick.key}'),
                painter: n.colours.length > 1 ? HopSplit(n.colours) : null,
                child: InkWell(
                  key: ValueKey('hop:${n.pick.key}'),
                  customBorder: const CircleBorder(),
                  onTap: widget.onHop == null ? null : () => widget.onHop!(n.pick),
                  child: SizedBox(
                    width: half * 2,
                    height: half * 2,
                    child: Transform.rotate(
                      angle: r,
                      child: n.colours.length > 1
                          ? const Icon(Icons.arrow_forward, size: 18, color: Colors.white, shadows: [Shadow(blurRadius: 1.5), Shadow(blurRadius: 1.5)])
                          : Icon(Icons.arrow_forward, size: 18, color: inkOn(n.colour)),
                    ),
                  ),
                ),
              ),
            ),
          ),
        ),
      ));
    }
    return arrows;
  }

  /// A stop card's Arrows follow: every bus, or one bus or shuttle route through it.
  Widget _followRow(String code, List<String> buses) {
    final routes = [for (final r in Campus.at(code)?.routes ?? const <({CampusRoute route, int i})>[]) r.route];
    if (buses.length + routes.length < 2 || widget.onFollow == null) return const SizedBox.shrink();
    final sg = context.sg;
    return Padding(
      padding: const EdgeInsets.only(top: 6),
      child: Row(children: [
        Icon(Icons.route_outlined, size: 18, color: sg.muted),
        const SizedBox(width: 6),
        // Big text wraps, and leaves the box some room.
        ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 140),
          child: Text(tr('mapCard.followLabel', 'Arrows follow'), style: TextStyle(color: sg.muted, fontSize: 13)),
        ),
        const SizedBox(width: 8),
        Expanded(
          child: DropdownButton<String>(
            key: const ValueKey('mapCard.follow'),
            isExpanded: true,
            isDense: true,
            value: widget.follow ?? '',
            items: [
              DropdownMenuItem(value: '', child: Text(tr('mapCard.followAll', 'Every bus'))),
              for (final no in buses) DropdownMenuItem(value: no, child: Text(tr('mapCard.followBus', 'Bus {no}', {'no': no}))),
              for (final r in routes) DropdownMenuItem(value: 'campus:${r.key}', child: Text('${Campus.uniName(r.uni)} ${r.code}')),
            ],
            onChanged: (v) => widget.onFollow!(v == null || v.isEmpty ? null : v),
          ),
        ),
      ]),
    );
  }

  @override
  void dispose() {
    Skips.changes.removeListener(_skipsChanged);
    HardwareKeyboard.instance.removeHandler(_onKey);
    super.dispose();
  }

  @override
  void initState() {
    super.initState();
    if (widget.pick.kind == 'stop') {
      Skips.changes.addListener(_skipsChanged);
      Skips.load();
      if (!BusNet.ready) BusNet.load().then((_) => mounted ? setState(() {}) : null).catchError((_) {});
      Arrivals.fetch(widget.pick.code!).then((a) {
        final etas = <String, List<double>>{};
        for (final s in a.services) {
          for (final b in s.buses) {
            if (b?.etaMs != null) (etas[s.serviceNo] ??= []).add(b!.etaMs! / 60000);
          }
        }
        for (final l in etas.values) {
          l.sort();
        }
        if (mounted) setState(() => _etas = etas);
      }).catchError((_) {});
    } else if (widget.pick.kind == 'campus') {
      // Nothing to fetch: the shuttles' times come from the timetable.
    }
    WidgetsBinding.instance.addPostFrameCallback((_) => _measure());
    _loadHops();
    HardwareKeyboard.instance.addHandler(_onKey);
  }

  void _measure() {
    final s = _key.currentContext?.size;
    if (s != null && s != _size && mounted) setState(() => _size = s);
  }

  static int? _toMin(String s) => RegExp(r'^\d\d:\d\d$').hasMatch(s) ? int.parse(s.substring(0, 2)) * 60 + int.parse(s.substring(3)) : null;

  /// 'on', 'last' or 'off' for a bus at a stop.
  String _state(String no, String code, List<double>? etas) {
    final fl = BusNet.ready ? BusNet.firstLast(no, code) : null;
    final first = fl == null ? null : _toMin(fl.first);
    final last = fl == null ? null : _toMin(fl.last);
    final sg = DateTime.now().toUtc().add(const Duration(hours: 8));
    final now = sg.hour * 60 + sg.minute;
    var running = false;
    int? left;
    if (first != null && last != null) {
      if (last >= first) {
        running = now >= first && now <= last;
        left = last - now;
      } else {
        running = now >= first || now <= last;
        left = (now >= first ? last + 1440 : last) - now;
      }
    }
    if (etas != null && etas.isNotEmpty) running = true;
    if (!running) return 'off';
    if (left != null && left >= 0 && ((etas?.length ?? 0) >= 3 ? left <= etas![2] + 1 : left <= _lastMin)) return 'last';
    return 'on';
  }

  @override
  Widget build(BuildContext context) {
    WidgetsBinding.instance.addPostFrameCallback((_) => _measure());
    final sg = context.sg;
    // Folded, it leaves the sides to its arrows, as far as its tail still reaches the dot.
    final folded = widget.folded && widget.onFold != null;
    final w = folded ? (widget.area.width - 88).clamp(200.0, 300.0) : (widget.area.width - 32).clamp(240.0, 380.0);
    const gap = 16.0;
    final below = widget.at.dy - gap - _size.height < widget.topLimit;
    final side = folded ? 44.0 : 8.0;
    final mid = (widget.at.dx - w / 2).clamp(side, math.max(side, widget.area.width - w - side));
    final x = math.max(widget.at.dx + 20 - w, math.min(widget.at.dx - 20, mid)).clamp(8.0, widget.area.width - w - 8).toDouble();
    // With a bus route's bar up it's kept between the bars, off the lower by enough for an arrow at
    // the card's foot; otherwise it goes off the top or bottom with its dot.
    final foot = widget.footLimit == null ? widget.area.height - 8 : widget.footLimit! - 26;
    final free = below ? math.min(foot - _size.height, widget.at.dy + gap) : widget.at.dy - gap - _size.height;
    final y = widget.footLimit == null ? (below ? math.max(0.0, free) : free) : math.max(widget.topLimit, math.min(foot - _size.height, free));
    final tail = (widget.at.dx - x).clamp(20.0, w - 20);
    final off = widget.at.dx < -20 || widget.at.dy < -20 || widget.at.dx > widget.area.width + 20 || widget.at.dy > widget.area.height + 20;
    // The card, and round it its arrows (none while it's off the screen). Empty space lets taps
    // through to the map.
    return Positioned.fill(
      child: Stack(clipBehavior: Clip.none, children: [
        Positioned(left: x, top: y, width: w, child: _card(off, below, tail, sg)),
        if (!off) ..._arrows(x, y, w, _size.height),
      ]),
    );
  }

  Widget _card(bool off, bool below, double tail, SgColors sg) {
    return Visibility(
        visible: !off,
        maintainState: true,
        maintainSize: true,
        maintainAnimation: true,
        child: CustomPaint(
          painter: _Tail(tail, below, sg.surfaceStrong),
          child: Material(
            key: _key,
            color: sg.surfaceStrong,
            elevation: LiveMap.preview ? 0 : 6,
            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20), side: LiveMap.preview ? BorderSide(color: sg.border) : BorderSide.none),
            child: Semantics(
              scopesRoute: true,
              explicitChildNodes: true,
              child: Padding(
                padding: const EdgeInsets.fromLTRB(14, 8, 8, 12),
                child: ConstrainedBox(
                  // The padding round it is 20.
                  constraints: BoxConstraints(maxHeight: math.min(widget.area.height * 0.55, math.max(80, (widget.footLimit ?? double.infinity) - 26 - widget.topLimit - 20))),
                  child: SingleChildScrollView(child: switch (widget.pick.kind) { 'stop' => _stop(), 'campus' => _campus(), _ => _station() }),
                ),
              ),
            ),
          ),
        ),
      );
  }

  Widget _head(List<Widget> children) => Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
        ...children,
        IconButton(visualDensity: VisualDensity.compact, tooltip: tr('common.close', 'Close'), onPressed: widget.onClose, icon: const Icon(Icons.close, size: 20)),
      ]);

  Widget _button(IconData icon, String label, VoidCallback onTap) => Padding(
        padding: const EdgeInsets.only(top: 8, right: 6),
        child: SizedBox(width: double.infinity, child: FilledButton.tonalIcon(onPressed: onTap, icon: Icon(icon, size: 18), label: Text(label))),
      );

  Widget _station() {
    final p = widget.pick;
    final name = tr('mapCard.station', '{name} station', {'name': p.name});
    return StationCardBody(
      pick: p,
      onClose: widget.onClose,
      fold: widget.onFold == null ? null : _foldRow('', details: true),
      folded: widget.folded && widget.onFold != null,
      foot: [_button(Icons.directions, tr('stop.tool.directions', 'Directions'), () => widget.onDirections(name, p.lat!, p.lng!))],
    );
  }

  /// With a route up: where its bus is going, if it calls here, and the button that folds the card
  /// and opens it out: All buses, or a station's or shuttle stop's Details.
  Widget _foldRow(String to, {bool details = false}) => Row(children: [
        Expanded(child: Text(to, style: const TextStyle(fontSize: 13))),
        const SizedBox(width: 8),
        Flexible(
          flex: 2,
          child: Align(
            alignment: Alignment.centerRight,
            heightFactor: 1,
            child: Semantics(
              expanded: !widget.folded,
              child: TextButton.icon(
                key: const ValueKey('mapCard.fold'),
                onPressed: widget.onFold,
                iconAlignment: IconAlignment.end,
                icon: Icon(widget.folded ? Icons.expand_more : Icons.expand_less, size: 18),
                label: Text(details ? tr('alerts.details', 'Details') : tr('mapCard.allBuses', 'All buses')),
              ),
            ),
          ),
        ),
      ]);

  Widget _stop() {
    final sg = context.sg;
    final code = widget.pick.code!;
    final s = Stops.of(code);
    final buses = BusNet.ready ? BusNet.servicesAtStop(code) : const <String>[];
    final foldable = widget.onBus != null && widget.onFold != null && buses.isNotEmpty;
    final small = foldable && widget.folded;
    // The buses skipping it now (data/skips.dart), their pills struck through.
    final skips = Skips.at(code);
    final skipping = {for (final no in skips) no.toUpperCase()};
    // The site's (.svcPill): a darker green than before, 5:1 under white for WCAG.
    const colours = {'on': Color(0xFF15803D), 'last': Color(0xFFD1242F), 'off': Color(0xFF8A9590)};
    Widget key(String st, String label) => Row(mainAxisSize: MainAxisSize.min, children: [
          Container(width: 10, height: 10, decoration: BoxDecoration(color: colours[st], shape: BoxShape.circle)),
          const SizedBox(width: 4),
          Flexible(child: Text(label, style: TextStyle(fontSize: 12, color: sg.muted))),
          const SizedBox(width: 10),
        ]);
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      _head([
        Container(
          margin: const EdgeInsets.only(top: 8, right: 10),
          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
          decoration: BoxDecoration(color: sg.badge, borderRadius: BorderRadius.circular(8)),
          child: Text(code, style: TextStyle(color: sg.onBadge, fontWeight: FontWeight.w700)),
        ),
        Expanded(
          child: Padding(
            padding: const EdgeInsets.only(top: 6),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(s?.name.isNotEmpty == true ? s!.name : tr('favs.stopNoName', 'Bus stop'), style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 16)),
              if (s?.road.isNotEmpty == true) Text(s!.road, style: TextStyle(color: sg.muted, fontSize: 13)),
              mapCardMine(context, code: code, lat: s?.lat, lng: s?.lng),
            ]),
          ),
        ),
      ]),
      const SizedBox(height: 6),
      if (skips.isNotEmpty && !small)
        Padding(
          padding: const EdgeInsets.only(bottom: 8),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Icon(Icons.warning_amber_rounded, size: 18, color: sg.warn),
              const SizedBox(width: 6),
              Flexible(
                child: Text.rich(
                  TextSpan(children: [
                    TextSpan(text: '${tr('skips.now', 'Now:')} ', style: const TextStyle(fontWeight: FontWeight.w700)),
                    TextSpan(text: '${Skips.sentence(skips)}.'),
                  ]),
                  style: TextStyle(color: sg.warn),
                ),
              ),
            ]),
            const SizedBox(height: 2),
            Text(tr('skips.note', 'Diverted, says LTA. Board at another stop.'), style: TextStyle(color: sg.muted, fontSize: 13)),
          ]),
        ),
      if (small)
        const SizedBox.shrink()
      else if (buses.isEmpty)
        Text(tr('mapCard.noBuses', 'No buses call here.'), style: TextStyle(color: sg.muted))
      else
        // Room for the picked one's ring, at the card's edge.
        Padding(
          padding: EdgeInsets.only(left: widget.onBus == null ? 0 : 5, bottom: widget.onBus == null ? 0 : 5),
          child: Wrap(spacing: 8, runSpacing: 8, children: [
          for (final no in buses)
            () {
              final skipped = skipping.contains(no.toUpperCase());
              final st = skipped ? 'off' : _state(no, code, _etas == null ? null : (_etas![no] ?? const []));
              final what = skipped ? tr('skips.pill', 'skipping this stop now') : switch (st) {
                'on' => tr('mapCard.running', 'running'),
                'last' => tr('mapCard.lastThree', 'last 3 buses of the day'),
                _ => tr('mapCard.notRunning', 'not running now'),
              };
              final route = widget.onBus;
              final picked = route != null && widget.picked == no;
              return Tooltip(
                message: route != null
                    ? tr('mapCard.pillRoute', 'Bus {no}: {what}. Its route on the map', {'no': no, 'what': what})
                    : tr('mapCard.pillTitle', 'Bus {no}: {what}. Its timings here', {'no': no, 'what': what}),
                child: Semantics(
                  button: true,
                  toggled: route != null ? picked : null,
                  child: Container(
                    // Picked: ringed, clear of the pill.
                    foregroundDecoration: picked ? ShapeDecoration(shape: _Ring(BorderSide(color: sg.ink, width: 3))) : null,
                    child: Material(
                      color: colours[st],
                      shape: const StadiumBorder(),
                      child: InkWell(
                        key: ValueKey('mapCard.pill:$no'),
                        customBorder: const StadiumBorder(),
                        onTap: () => route != null ? route(no) : widget.onTimings(code, no),
                        child: Padding(
                          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
                          child: Text(no,
                              style: TextStyle(
                                color: inkOn(colours[st]!),
                                fontWeight: FontWeight.w700,
                                decoration: skipped ? TextDecoration.lineThrough : null,
                                decorationColor: inkOn(colours[st]!),
                                decorationThickness: 2,
                              )),
                        ),
                      ),
                    ),
                  ),
                ),
              );
            }(),
        ]),
        ),
      // The bus picked: where it's going, and its timings here.
      if (widget.onBus != null && widget.picked != null && buses.contains(widget.picked))
        Padding(
          padding: EdgeInsets.only(top: small ? 0 : 6, right: 6),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            if (foldable) _foldRow(widget.pickedTo) else Text(widget.pickedTo, style: const TextStyle(fontSize: 13)),
            // Offline, Bus timings is away.
            if (!Net.off.value)
              SizedBox(
                width: double.infinity,
                child: OutlinedButton.icon(
                  onPressed: () => widget.onTimings(code, widget.picked),
                  icon: const Icon(Icons.schedule, size: 18),
                  label: Text(tr('mapCard.busTimings', 'Bus {no} timings here', {'no': widget.picked})),
                ),
              ),
          ]),
        )
      else if (foldable)
        Padding(padding: const EdgeInsets.only(right: 6), child: _foldRow('')),
      if (!small) ...[
      // Arrows follow: every bus, or one (map_hop.dart).
      _followRow(code, buses),
      if (buses.isNotEmpty)
        Padding(
          padding: const EdgeInsets.only(top: 8),
          child: Wrap(runSpacing: 4, children: [
            key('on', tr('mapCard.keyRunning', 'Running')),
            key('last', tr('mapCard.keyLast', 'Last 3 buses')),
            key('off', tr('mapCard.keyOff', 'Not running now')),
          ]),
        ),
      // Shuttle buses here too, live where they're seen.
      CampusList(stopKey: code, card: false),
      // Offline, Bus timings is away.
      if (!Net.off.value) _button(Icons.schedule, tr('mapCard.showTimings', 'Show bus timings'), () => widget.onTimings(code, null)),
      if (s?.lat != null) _button(Icons.directions, tr('stop.tool.directions', 'Directions'), () => widget.onDirections(s!.name, s.lat!, s.lng!)),
      ],
    ]);
  }

  // A shuttle bus stop LTA hasn't got: its university, name and road, its shuttles' times.
  Widget _campus() {
    final sg = context.sg;
    final s = Campus.at(widget.pick.code!);
    if (s == null) return _head([const Expanded(child: SizedBox())]);
    final uni = Campus.uniName(s.uni);
    final colour = Campus.uniColour(s.uni);
    // A code worth showing: the postcode a campus stop goes by, not a made-up id.
    final code = RegExp(r'^\d+$').hasMatch(s.id) ? ' ${s.id}' : '';
    return Semantics(
      label: tr('campus.card', '{uni} shuttle stop {name}', {'uni': uni, 'name': s.name}),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        // Whose shuttle on a line of its own over the stop's name, wrapping as it must: a hotel's or a
        // mall's name can be long ("Novotel and Mercure on Stevens"), and beside the stop's it left the
        // stop's no room (the site's .mcUni).
        _head([
          Expanded(
            child: Padding(
              padding: const EdgeInsets.only(top: 8),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Container(
                  key: const ValueKey('mapCard.uni'),
                  margin: const EdgeInsets.only(bottom: 4),
                  padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                  decoration: BoxDecoration(color: colour, borderRadius: BorderRadius.circular(8)),
                  child: Text(uni, softWrap: true, style: TextStyle(color: colour.computeLuminance() > 0.45 ? Colors.black : Colors.white, fontWeight: FontWeight.w700)),
                ),
                Text(s.name, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 16)),
                if (s.road.isNotEmpty || code.isNotEmpty) Text('${s.road}$code', style: TextStyle(color: sg.muted, fontSize: 13)),
              ]),
            ),
          ),
        ]),
        if (widget.onFold != null) _foldRow('', details: true),
        if (!widget.folded || widget.onFold == null) ...[
        CampusList(stopKey: s.key, card: false),
        Padding(
          padding: const EdgeInsets.only(top: 6),
          child: Text(tr('campus.timetableNote', 'Shuttle times are from the timetable, and live where the operator shares them.'), style: TextStyle(color: sg.muted, fontSize: 12)),
        ),
        _button(Icons.directions, tr('stop.tool.directions', 'Directions'), () => widget.onDirections(s.name, s.lat, s.lng)),
        ],
      ]),
    );
  }

}

/// A ring round a pill, a little off it.
class _Ring extends StadiumBorder {
  const _Ring(BorderSide side) : super(side: side);

  @override
  void paint(Canvas canvas, Rect rect, {TextDirection? textDirection}) => super.paint(canvas, rect.inflate(4), textDirection: textDirection);
}

/// The bubble's tail, on the dot: under the card, or over it when the card's below the dot.
class _Tail extends CustomPainter {
  _Tail(this.x, this.below, this.colour);
  final double x;
  final bool below;
  final Color colour;

  @override
  void paint(Canvas canvas, Size size) {
    final p = Path();
    if (below) {
      p
        ..moveTo(x - 10, 1)
        ..lineTo(x, -12)
        ..lineTo(x + 10, 1);
    } else {
      p
        ..moveTo(x - 10, size.height - 1)
        ..lineTo(x, size.height + 12)
        ..lineTo(x + 10, size.height - 1);
    }
    canvas.drawPath(p, Paint()..color = colour);
  }

  @override
  bool shouldRepaint(_Tail old) => old.x != x || old.below != below || old.colour != colour;
}

/// An arrow's circle in several colours, split as the map's interchange pills are (the site's
/// pillCanvas and hopSplit): equal shares, each boundary leaning right by 0.4 of the height over its
/// height.
class HopSplit extends CustomPainter {
  HopSplit(this.colours);
  final List<Color> colours;

  @override
  void paint(Canvas canvas, Size size) {
    final w = size.width, h = size.height;
    final seg = w / colours.length;
    final lean = h * 0.2;
    for (var i = 0; i < colours.length; i++) {
      final x0 = i == 0 ? -h : i * seg;
      final x1 = i == colours.length - 1 ? w + h : (i + 1) * seg + 0.5;
      canvas.drawPath(
        Path()
          ..moveTo(x0 + lean, 0)
          ..lineTo(x1 + lean, 0)
          ..lineTo(x1 - lean, h)
          ..lineTo(x0 - lean, h)
          ..close(),
        Paint()..color = colours[i],
      );
    }
  }

  @override
  bool shouldRepaint(HopSplit old) => !listEquals(old.colours, colours);
}

// Yours, under a card's name (the site's mineHtml, js/map-card.js): the place you saved here,
// with its icon, or else a list this stop is in that wears an icon.
Widget mapCardMine(BuildContext context, {String? code, double? lat, double? lng}) {
  final sg = context.sg;
  Widget line(Widget icon, String name) => Padding(
        padding: const EdgeInsets.only(top: 3),
        child: Row(mainAxisSize: MainAxisSize.min, children: [
          icon,
          const SizedBox(width: 6),
          Flexible(child: Text(name, style: TextStyle(color: sg.brandInk, fontWeight: FontWeight.w600, fontSize: 13))),
        ]),
      );
  final place = Places.at(lat: lat, lng: lng, stop: code, within: code != null ? 40 : 150);
  if (place != null) return line(PlaceIcon.of(place.picked, place.icon, size: 16, color: sg.brandInk), place.name);
  if (code == null) return const SizedBox.shrink();
  for (final l in Favs.I.lists()) {
    if (l.icon != null && l.items.any((k) => k == 'stop:$code' || k.startsWith('stopbus:$code/'))) return line(LucideIcon(l.icon!, size: 16, color: sg.brandInk), l.name);
  }
  return const SizedBox.shrink();
}

/// A line's code in its colour, as a small tag.
Widget lineCodeChip(String c) => Container(
      padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
      decoration: BoxDecoration(color: lineColour(c), borderRadius: BorderRadius.circular(6)),
      child: Text(c, style: TextStyle(color: inkOn(lineColour(c)), fontWeight: FontWeight.w700, fontSize: 12)),
    );

/// Which way a trip's train ride goes through a station: its line ("NS") and the stations either
/// side of it on the ride, by name. The station's card opens on that platform's page. In step with
/// the site's js/map-card.js (pageFor) and js/trip.js (wayAt).
class RideWay {
  const RideWay({required this.line, this.next, this.prev});
  final String line;
  final String? next;
  final String? prev;

  static String _norm(String? s) => (s ?? '').toLowerCase().replaceAll(RegExp(r'[^a-z0-9]'), '');
  static Set<String> _lines(List<String> codes) => {for (final c in codes) RegExp(r'^[A-Za-z]+').firstMatch(c)?.group(0)?.toUpperCase() ?? ''}..remove('');

  /// The way from station [here], between [prev] and [next] on the ride (either may be null, not
  /// both), or null if they share no line.
  static RideWay? between(MapPick here, MapPick? prev, MapPick? next) {
    final by = next ?? prev;
    if (by == null) return null;
    final line = _lines(here.codes).intersection(_lines(by.codes)).firstOrNull;
    return line == null ? null : RideWay(line: line, next: next?.name, prev: prev?.name);
  }

  /// The page among [slides] for this way: on its line, the platform whose next station is the
  /// ride's; at the ride's end, the one it came in on (whose next isn't the one before). Null if
  /// none fits.
  int? pageIn(List<Platform> slides) {
    final idx = [for (var i = 0; i < slides.length; i++) i];
    final on = idx.where((i) => slides[i].line.toUpperCase() == line).toList();
    if (next != null) {
      final to = _norm(next);
      for (final pool in [on, idx]) {
        final hit = pool.where((i) => _norm(slides[i].next) == to).firstOrNull;
        if (hit != null) return hit;
      }
    }
    if (prev != null && on.length > 1) {
      final from = _norm(prev);
      final away = on.where((i) => _norm(slides[i].next) != from).toList();
      if (away.isNotEmpty && away.length < on.length) return away.first;
    }
    return on.firstOrNull;
  }
}

/// A station's card content: its name and line codes, how crowded each line is with today's
/// forecast, its lifts out of service, then a page for each platform (trains, then doors), ending
/// in [foot]. Explorer's bubble and a trip's station sheet (features/trips/trip_station_sheet.dart)
/// both draw it; the site's js/map-card.js stationHtml. It asks for its trains again every 15
/// seconds while it's up.
class StationCardBody extends StatefulWidget {
  const StationCardBody({super.key, required this.pick, required this.onClose, this.foot = const [], this.way, this.fold, this.folded = false});
  final MapPick pick; // a station's: name, codes, lat, lng
  final VoidCallback onClose;
  final List<Widget> foot;

  /// The way a trip's ride goes through it: the card opens on that platform's page.
  final RideWay? way;

  /// Under its name, what folds the card and opens it out, on Explorer with a bus's route up; [folded]
  /// leaves the rest out.
  final Widget? fold;
  final bool folded;

  @override
  State<StationCardBody> createState() => _StationCardBodyState();
}

class _StationCardBodyState extends State<StationCardBody> {
  int _page = 0;
  // Whether the page has been turned to the ride's way yet: once, when the doors are in.
  bool _aimed = false;
  TrainsData? _trains;
  Timer? _trainsTick;

  Future<void> _loadTrains() async {
    final got = await Trains.load(widget.pick.codes).catchError((_) => null);
    if (mounted && got != null) setState(() => _trains = got);
  }

  @override
  void initState() {
    super.initState();
    if (!MrtDoors.ready) MrtDoors.load().then((_) => mounted ? setState(() {}) : null).catchError((_) {});
    _loadTrains();
    _trainsTick = Timer.periodic(const Duration(seconds: 15), (_) => _loadTrains());
  }

  @override
  void didUpdateWidget(StationCardBody old) {
    super.didUpdateWidget(old);
    if (!listEquals(old.pick.codes, widget.pick.codes)) {
      _page = 0;
      _aimed = false;
      _trains = null;
      _loadTrains();
    }
  }

  @override
  void dispose() {
    _trainsTick?.cancel();
    super.dispose();
  }

  Widget _head(List<Widget> children) => Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
        ...children,
        IconButton(visualDensity: VisualDensity.compact, tooltip: tr('common.close', 'Close'), onPressed: widget.onClose, icon: const Icon(Icons.close, size: 20)),
      ]);

  /// The train platforms going the way a doors page does: its line's code, and its next station
  /// the first a train calls at, or its end where a train goes.
  List<TrainPlatform> _trainsOf(Platform s) {
    final data = _trains;
    if (data == null || s.last) return const [];
    return [
      for (final t in data.platforms)
        if (t.code == s.code && (t.ways.any((w) => w.isNotEmpty && Mrt.stationName(w.first) == s.next) || (s.next == null && t.heads.contains(s.towards)))) t,
    ];
  }

  /// A platform no doors page has: its line and way, then its trains.
  Widget _platformTrains(TrainPlatform t) => Padding(
        padding: const EdgeInsets.only(top: 8),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(children: [
            _code(t.code),
            const SizedBox(width: 8),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(tr('mapCard.towards', 'Towards {to}', {'to': t.heads.join(' · ')}), style: const TextStyle(fontWeight: FontWeight.w700)),
                if (t.platform.isNotEmpty) Text(tr('trains.platform', 'Platform {p}', {'p': t.platform}), style: TextStyle(color: context.sg.muted, fontSize: 13)),
              ]),
            ),
          ]),
          TrainsCompact(data: _trains!, platform: t, on: Color.alphaBlend(context.sg.surfaceStrong, context.sg.bg)),
        ]),
      );

  Widget _trainsNote() {
    final data = _trains;
    if (data == null) return const SizedBox.shrink();
    final text = data.usual
        ? tr('trains.usualNote', 'Offline: LTA’s usual timetable for today. Works or a disruption may change it.')
        : data.live
            ? tr('trains.liveNote', 'Live: LTA reports a disruption here. Changed and cancelled trains are marked.')
            : tr('mapCard.trainsTimetable', 'Train times are LTA’s timetable.');
    return Padding(padding: const EdgeInsets.only(bottom: 4), child: Text(text, style: TextStyle(color: context.sg.muted, fontSize: 13)));
  }

  String _lead(String x) {
    if (x == 'Exit') return tr('mapCard.theExit', 'the exit');
    final toward = RegExp(r'^(.*\b(?:Line|LRT)) towards (.+)$').firstMatch(x);
    if (toward != null) return tr('mapCard.lineTowards', 'the {line} towards {to}', {'line': toward[1], 'to': toward[2]});
    return RegExp(r'\b(Line|LRT)$').hasMatch(x) ? tr('mapCard.theLine', 'the {line}', {'line': x}) : x;
  }

  String _and(List<String> xs) => xs.length < 2 ? xs.join() : '${xs.sublist(0, xs.length - 1).join(', ')}${tr('trip.and', ' and ')}${xs.last}';

  @override
  Widget build(BuildContext context) {
    final sg = context.sg;
    final p = widget.pick;
    final name = tr('mapCard.station', '{name} station', {'name': p.name});
    final slides = MrtDoors.ready ? MrtDoors.station(p.codes) : const <Platform>[];
    // Train platforms no doors page goes the way of: listed under the pages.
    final matched = {for (final s in slides) ..._trainsOf(s)};
    final others = [for (final t in _trains?.platforms ?? const <TrainPlatform>[]) if (!matched.contains(t)) t];
    Widget body;
    if (!MrtDoors.ready) {
      body = Text(tr('mapCard.findingDoors', 'Finding the doors…'), style: TextStyle(color: sg.muted));
    } else if (slides.isEmpty) {
      body = Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        if (others.isNotEmpty) ...[_trainsNote(), for (final t in others) _platformTrains(t), const SizedBox(height: 8)],
        Text(tr('mapCard.noDoorsStation', 'No door details for this station yet.'), style: TextStyle(color: sg.muted)),
      ]);
    } else {
      if (!_aimed) {
        _aimed = true;
        _page = widget.way?.pageIn(slides) ?? _page;
      }
      final i = _page % slides.length;
      final s = slides[i];
      final line = lineColour(s.code);
      final page = Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [
          _code(s.code),
          const SizedBox(width: 8),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(s.last ? tr('mapCard.endHere', 'Trains end here') : tr('mapCard.towards', 'Towards {to}', {'to': s.towards}), style: const TextStyle(fontWeight: FontWeight.w700)),
              if (s.next != null) Text(tr('mapCard.next', 'Next: {stn}', {'stn': s.next}), style: TextStyle(color: sg.muted, fontSize: 13)),
            ]),
          ),
        ]),
        for (final t in _trainsOf(s)) TrainsCompact(data: _trains!, platform: t, on: Color.alphaBlend(context.sg.surfaceStrong, context.sg.bg)),
        const SizedBox(height: 8),
        if (s.rows.isEmpty)
          Text(tr('mapCard.noDoorsPlatform', 'No door details for this platform yet.'), style: TextStyle(color: sg.muted))
        else ...[
          for (final r in s.rows)
            Padding(
              padding: const EdgeInsets.only(bottom: 8),
              child: DoorRowView(
                icon: doorIcon(r.type),
                doors: r.doors,
                where: tr('mapCard.typeTo', '{type} to {places}', {'type': doorType(r.type), 'places': _and(r.places.map(_lead).toList())}),
                line: line,
              ),
            ),
          DoorFoot(s.numberAt, line: line),
        ],
        if (s.cross.isNotEmpty)
          Padding(
            padding: const EdgeInsets.only(top: 6),
            child: Row(children: [
              Icon(Icons.swap_horiz, size: 18, color: sg.muted),
              const SizedBox(width: 4),
              Expanded(child: Text(tr('mapCard.across', 'Across the platform: {lines}', {'lines': _and(s.cross)}), style: TextStyle(color: sg.muted, fontSize: 13))),
            ]),
          ),
      ]);
      body = Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        _trainsNote(),
        GestureDetector(
          onHorizontalDragEnd: (d) {
            final v = d.primaryVelocity ?? 0;
            if (v.abs() > 200 && slides.length > 1) setState(() => _page += v < 0 ? 1 : -1 + slides.length);
          },
          child: Row(crossAxisAlignment: CrossAxisAlignment.center, children: [
            if (slides.length > 1)
              IconButton(
                  visualDensity: VisualDensity.compact,
                  tooltip: 'Previous direction',
                  onPressed: () => setState(() => _page = (_page - 1 + slides.length) % slides.length),
                  icon: const Icon(Icons.chevron_left)),
            Expanded(
              child: AnimatedSwitcher(
                duration: const Duration(milliseconds: 220),
                child: KeyedSubtree(key: ValueKey(i), child: Semantics(liveRegion: true, child: page)),
              ),
            ),
            if (slides.length > 1)
              IconButton(
                  visualDensity: VisualDensity.compact,
                  tooltip: 'Next direction',
                  onPressed: () => setState(() => _page = (_page + 1) % slides.length),
                  icon: const Icon(Icons.chevron_right)),
          ]),
        ),
        if (slides.length > 1) Center(child: Text('${i + 1} of ${slides.length}', style: TextStyle(color: sg.muted, fontSize: 12))),
        for (final t in others) _platformTrains(t),
      ]);
    }
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      _head([
        Expanded(
          child: Padding(
            padding: const EdgeInsets.only(top: 8),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(p.name!, semanticsLabel: name, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 16)),
              const SizedBox(height: 4),
              Wrap(spacing: 4, runSpacing: 4, children: [for (final c in p.codes) _code(c)]),
              mapCardMine(context, lat: p.lat, lng: p.lng),
            ]),
          ),
        ),
      ]),
      ?widget.fold,
      if (!widget.folded) ...[
      const SizedBox(height: 8),
      // How crowded each line is now, and today's forecast (data/crowd.dart).
      CrowdBox(codes: p.codes.join('/'), code: _code),
      // Its lifts out of service (data/lifts.dart).
      LiftsBox(codes: p.codes.join('/')),
      body,
      ...widget.foot,
      ],
    ]);
  }

  Widget _code(String c) => lineCodeChip(c);
}
