// The stop picker in Add a routine, and in the pencil that edits one (the site's js/reminders.js,
// "the stop picker", in step). It offers, in order:
//
//   a search     the main search's own StopSearch.match, so it finds stops as that does: by name or
//                by code, and in every language it learns
//   near you     the stops around the phone, nearest first with their distance, only if location
//                is already allowed: nothing here ever asks for it, and says nothing if it can't
//   recent       the stops searched for lately: the main search's own list (data/recents.dart,
//                `sgbus_recents`, which Sync copies to the other devices), the last [recentMax]
//                stops, newest first, one each
//   favourites   your favourite stops
//
// Each is a button that says its name, code and distance. A stop picked goes to [onPick]; the
// screen then offers that stop's buses (see [RoutineStops.keepBuses]).
import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';

import '../../data/favs.dart';
import '../../data/geo.dart';
import '../../data/location.dart';
import '../../data/network.dart';
import '../../data/recents.dart';
import '../../data/search.dart';
import '../../data/stops.dart';
import '../../i18n/i18n.dart';
import '../../theme/theme.dart';

/// A stop to pick, with its road and, for those near you, its distance.
class StopChoice {
  const StopChoice(this.code, this.name, {this.road = '', this.metres});
  final String code;
  final String name;
  final String road;
  final double? metres;

  /// What a screen reader says: "Clementi Stn Exit B, stop 17179, 84 m".
  String get spoken => [name, tr('favs.stop', 'Bus stop {code}', {'code': code}), if (metres != null) formatDistance(metres)].join(', ');
}

class RoutineStops {
  RoutineStops._();
  static const recentMax = 8;
  static const nearMax = 5;

  /// Whether location is already allowed. A test sets its own.
  static Future<bool> Function() locationAllowed = Locate.allowed;

  static StopChoice _of(String code, [String? name]) {
    final s = Stops.of(code);
    return StopChoice(code, name != null && name.isNotEmpty ? name : (s?.name.isNotEmpty == true ? s!.name : code), road: s?.road ?? '');
  }

  static List<StopChoice> search(String q) => [
        for (final h in StopSearch.match(q).stops)
          StopChoice(h.stop.code, h.stop.name.isNotEmpty ? h.stop.name : h.stop.code, road: h.stop.road, metres: h.distance),
      ];

  /// The stops searched for lately, newest first, once each, the last [recentMax].
  static List<StopChoice> recent() {
    final seen = <String>{};
    final out = <StopChoice>[];
    for (final r in Recents.all()) {
      final code = r.code;
      if (r.kind != 'stop' || code == null || !RegExp(r'^\d{5}$').hasMatch(code) || !seen.add(code)) continue;
      out.add(_of(code, Stops.nameOf(code).isNotEmpty ? Stops.nameOf(code) : r.label));
      if (out.length >= recentMax) break;
    }
    return out;
  }

  static List<StopChoice> favourites() => [for (final f in Favs.I.stops()) _of(f.code, f.name)];

  /// The stops near the phone, if location is already allowed; otherwise, or if it can't say where it
  /// is, none. Never asks.
  static Future<List<StopChoice>> near() async {
    try {
      if (!await locationAllowed()) return const [];
      final here = await Locate.here(ask: false);
      return [for (final n in Stops.near(here.lat, here.lng, limit: nearMax)) StopChoice(n.stop.code, n.stop.name.isNotEmpty ? n.stop.name : n.stop.code, road: n.stop.road, metres: n.metres)];
    } catch (_) {
      return const [];
    }
  }

  /// The buses ticked that also call at [code]: a number it has, or a wildcard (22*) that covers
  /// one it has. Without the bus list yet, all of them stay.
  static List<String> keepBuses(Iterable<String> buses, String code) {
    if (!BusNet.ready) return buses.toList();
    final at = BusNet.servicesAtStop(code).map((s) => s.toUpperCase()).toList();
    if (at.isEmpty) return buses.toList();
    return [
      for (final b in buses.map((b) => b.toUpperCase()).toSet())
        if (b.endsWith('*') ? at.any((s) => s.startsWith(b.substring(0, b.length - 1))) : at.contains(b)) b,
    ];
  }
}

class RoutineStopPicker extends StatefulWidget {
  const RoutineStopPicker({super.key, required this.selected, required this.onPick});
  final String? selected;
  final ValueChanged<String> onPick;

  @override
  State<RoutineStopPicker> createState() => _RoutineStopPickerState();
}

class _RoutineStopPickerState extends State<RoutineStopPicker> {
  final _query = TextEditingController();
  final _field = FocusNode();
  List<StopChoice> _near = const [];

  @override
  void initState() {
    super.initState();
    Stops.load().then((_) => mounted ? setState(() {}) : null);
    RoutineStops.near().then((n) => mounted ? setState(() => _near = n) : null);
  }

  @override
  void dispose() {
    _query.dispose();
    _field.dispose();
    super.dispose();
  }

  Widget _section(BuildContext context, String title, List<StopChoice> stops, {String note = '', bool say = false}) {
    final sg = context.sg;
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Padding(
        padding: const EdgeInsets.only(top: 10, bottom: 2),
        child: Semantics(header: true, child: Text(title, style: TextStyle(color: sg.muted, fontWeight: FontWeight.w700, fontSize: 12))),
      ),
      if (note.isNotEmpty) Padding(padding: const EdgeInsets.only(bottom: 4), child: Semantics(container: true, liveRegion: say, child: Text(note, style: TextStyle(color: sg.muted, fontSize: 13)))),
      for (final s in stops) _row(context, s),
    ]);
  }

  Widget _row(BuildContext context, StopChoice s) {
    final sg = context.sg;
    final on = s.code == widget.selected;
    final sub = [if (s.road.isNotEmpty) s.road, s.code, if (s.metres != null) formatDistance(s.metres)].join(' · ');
    return Semantics(
      button: true,
      selected: on,
      label: s.spoken,
      excludeSemantics: true,
      onTap: () => widget.onPick(s.code),
      child: ListTile(
        key: ValueKey('routine-stop:${s.code}'),
        dense: true,
        contentPadding: const EdgeInsets.symmetric(horizontal: 10),
        selected: on,
        selectedTileColor: sg.surfaceStrong,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
        title: Text(s.name),
        subtitle: Text(sub),
        trailing: on ? const Icon(Icons.check) : null,
        onTap: () => widget.onPick(s.code),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final sg = context.sg;
    final q = _query.text.trim();
    final code = widget.selected;
    final children = <Widget>[];
    if (q.isNotEmpty) {
      final match = StopSearch.match(q);
      final found = RoutineStops.search(q);
      children.add(found.isEmpty
          ? Padding(padding: const EdgeInsets.only(top: 8), child: Text(tr('search.noMatch', 'No bus stops matched that. Try a bus stop number or part of its name.'), style: TextStyle(color: sg.muted)))
          : _section(context, tr('routine.stop.results', 'Results'), found, note: match.note, say: match.fixed.isNotEmpty));
    } else {
      if (_near.isNotEmpty) children.add(_section(context, tr('routine.stop.near', 'Near you'), _near));
      final recent = RoutineStops.recent();
      if (recent.isNotEmpty) children.add(_section(context, tr('routine.stop.recent', 'Recent'), recent));
      final favs = RoutineStops.favourites();
      if (favs.isNotEmpty) children.add(_section(context, tr('routine.stop.favs', 'Favourites'), favs));
    }
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Semantics(
        liveRegion: true,
        child: Text(
          code == null || code.isEmpty ? tr('routine.pickStop', 'Pick a stop.') : tr('routine.stop.chosen', 'Stop: {name} ({code})', {'name': Stops.nameOf(code).isNotEmpty ? Stops.nameOf(code) : code, 'code': code}),
          style: const TextStyle(fontWeight: FontWeight.w600),
        ),
      ),
      const SizedBox(height: 8),
      // Down from the search goes into the list; Enter picks the first match.
      Focus(
        onKeyEvent: (_, e) {
          if (e is KeyDownEvent && e.logicalKey == LogicalKeyboardKey.arrowDown) {
            FocusScope.of(context).nextFocus();
            return KeyEventResult.handled;
          }
          return KeyEventResult.ignored;
        },
        child: TextField(
          controller: _query,
          focusNode: _field,
          textInputAction: TextInputAction.search,
          decoration: InputDecoration(
            labelText: tr('settings.stop', 'Stop'),
            hintText: tr('routine.stop.search', 'Search by name or code (e.g. Bedok Interchange or 84009)'),
            prefixIcon: const Icon(Icons.search),
            suffixIcon: q.isEmpty ? null : IconButton(tooltip: tr('places.clear', 'Clear'), icon: const Icon(Icons.close), onPressed: () => setState(_query.clear)),
          ),
          onChanged: (_) => setState(() {}),
          onSubmitted: (v) {
            final first = RoutineStops.search(v.trim()).firstOrNull;
            if (first != null) widget.onPick(first.code);
          },
        ),
      ),
      ...children,
    ]);
  }
}
