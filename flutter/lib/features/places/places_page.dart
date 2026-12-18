// Places (the site's js/places.js): Home, Work and any other place saved, each with a name of
// your own if you like ("Gym", "Mum's"). Tapping a place plans the way there from where you are
// (Navigate); its menu edits it, changes its icon, shares it as a "How to get to" link, or
// deletes it (clears Home or Work). Your own places go in the order you drag them into by their
// handles (or hold them and drag, or Move up and Move down in their menus), under Home and Work,
// which stay at the top. Every place is also a button under
// Navigate's ends, and a chip on Glance, wearing its icon. Its preferred buses and stops are kept by
// its point (ways.dart); the stops are ticked in its form from those within [stopsNearM], and their
// next buses show under its row while Places is open. A saved place keeps its stops and buses as they
// change ('_keep'); its form ends in Done. A new place has its one Save.
import 'dart:async';

import 'package:material_ui/material_ui.dart';

import '../../app/nav.dart';
import '../../data/arrivals.dart';
import '../../data/places.dart';
import '../../data/stops.dart';
import '../../data/store.dart';
import '../../desktop/adaptive.dart';
import '../../i18n/i18n.dart';
import '../../theme/theme.dart';
import '../../widgets/common.dart';
import '../../widgets/icon_pick.dart';
import '../../widgets/place_icon.dart';
import '../tour/tour.dart';
import '../../widgets/place_search.dart';
import '../../widgets/reorder_handle.dart';
import '../share/share_card.dart';
import '../nav/ways.dart';
import '../timings/stop_screen.dart';

/// The stops a place's form offers to tick: those within this of it, the nearest [stopsOffered].
const stopsNearM = 400.0;
const stopsOffered = 12;

class PlacesPage extends StatefulWidget {
  const PlacesPage({super.key});

  @override
  State<PlacesPage> createState() => _PlacesPageState();
}

class _PlacesPageState extends State<PlacesPage> {
  @override
  void initState() {
    super.initState();
    Store.I.changes.listen((k) {
      if (mounted && (k == Places.key || k == 'sgbus_home' || k == 'sgbus_work' || k == NavWays.placeStopsKey)) setState(() {});
    });
  }

  Future<void> _edit([Place? p]) async {
    await editPlace(context, p);
    if (mounted) setState(() {});
  }

  Future<void> _delete(Place p) async {
    final fixed = p.key == 'home' || p.key == 'work';
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        content: Text(fixed
            ? tr('places.clearConfirm', 'Clear your {place}?', {'place': p.name.toLowerCase()})
            : tr('places.deleteConfirm', 'Delete {place} from your places?', {'place': p.name})),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: Text(tr('places.cancel', 'Cancel'))),
          FilledButton(onPressed: () => Navigator.pop(ctx, true), child: Text(fixed ? tr('places.clear', 'Clear') : tr('history.delete', 'Delete'))),
        ],
      ),
    );
    if (ok != true) return;
    NavWays.setPlaceBuses(p.lat, p.lng, const []);
    NavWays.setPlaceStops(p.lat, p.lng, const []);
    if (fixed) {
      Places.setFixed(p.key, null);
    } else {
      Places.setCustom(Places.custom().where((x) => 'p:${x['id']}' != p.key).toList());
    }
    setState(() {});
  }

  // One of your own places up (-1) or down (1) a row: its menu, or the arrow keys on its handle.
  void _move(int i, int by) {
    Places.move(i, i + by);
    setState(() {});
  }

  Future<void> _pickIcon(Place p) async {
    final picked = await pickIcon(context, title: tr('places.iconFor', 'Icon for {place}', {'place': p.name}), current: p.picked);
    if (picked != null) Places.setIcon(p.key, picked);
  }

  @override
  Widget build(BuildContext context) {
    final sg = context.sg;
    final all = Places.all(unset: true);
    final own = all.where((p) => p.key.startsWith('p:')).toList();
    final canMove = own.length > 1;
    Widget card(Place p, {int? index}) {
      final stops = p.unset ? const <String>[] : NavWays.placeStops(p.lat, p.lng);
      final row = Padding(
          padding: const EdgeInsets.only(bottom: 8),
          child: SgCard(
              padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
              child: Column(mainAxisSize: MainAxisSize.min, children: [ListTile(
                leading: Row(mainAxisSize: MainAxisSize.min, children: [
                  if (index != null) ReorderHandle(index: index, name: p.name, onMove: (by) => _move(index, by), iconKey: ValueKey('handle:${p.key}')),
                  PlaceIcon.of(p.picked, p.icon, color: sg.brandInk),
                ]),
                title: Text(p.name, style: const TextStyle(fontWeight: FontWeight.w700)),
                subtitle: p.unset
                    ? Text(tr('places.notSet', 'Not set yet. Tap to set your {place}.', {'place': p.name.toLowerCase()}))
                    : (p.name != p.label ? Text(p.label) : null),
                onTap: p.unset ? () => _edit(p) : () => AppNav.open('navAt', {'from': 'here', 'to': {'label': p.name, 'lat': p.lat, 'lng': p.lng}}),
                trailing: p.unset
                    ? null
                    : TourTarget(id: p.key == all.firstWhere((x) => !x.unset).key ? 'places.more' : 'places.more.${p.key}', child: PopupMenuButton<String>(
                        tooltip: tr('cal.moreFor', 'More for {title}', {'title': p.name}),
                        onSelected: (v) {
                          if (v == 'edit') _edit(p);
                          if (v == 'icon') _pickIcon(p);
                          if (v == 'share') ShareCard.place(context, label: p.key == 'home' || p.key == 'work' ? p.label : p.name, lat: p.lat, lng: p.lng, note: tr('places.shareNote', "Anyone with this link can see where this place is. Place links don't expire."));
                          if (v == 'delete') _delete(p);
                          if (index != null && (v == 'up' || v == 'down')) _move(index, v == 'up' ? -1 : 1);
                        },
                        itemBuilder: (_) {
                          final fixed = p.key == 'home' || p.key == 'work';
                          return [
                            PopupMenuItem(value: 'edit', child: Text(fixed ? tr('places.editName', 'Edit {place}', {'place': p.name}) : tr('places.edit', 'Edit'))),
                            if (!fixed) PopupMenuItem(value: 'icon', child: Text(tr('places.changeIcon', 'Change icon'))),
                            PopupMenuItem(value: 'share', child: Text(fixed ? tr('places.shareName', 'Share {place}', {'place': p.name}) : tr('history.share', 'Share'))),
                            if (index != null) ...moveItems(up: index > 0, down: index < own.length - 1),
                            PopupMenuItem(value: 'delete', child: Text(fixed ? tr('places.clear', 'Clear') : tr('history.delete', 'Delete'))),
                          ];
                        },
                      )),
              ),
              // Its preferred stops' next buses.
              if (stops.isNotEmpty) PlaceLiveStops(key: ValueKey('live:${p.key}:${stops.join()}'), codes: stops),
            ]),
            ),
          );
      // Held anywhere, the row drags too (on a phone, where the handle is small).
      return index == null || ReorderHandle.keys
          ? KeyedSubtree(key: ValueKey('place:${p.key}'), child: row)
          : ReorderableDelayedDragStartListener(key: ValueKey('place:${p.key}'), index: index, child: row);
    }

    return SafeArea(
      child: ListView(padding: const EdgeInsets.fromLTRB(16, 12, 16, 32), children: [
        Text(tr('panel.places', 'Places'), style: Theme.of(context).textTheme.headlineMedium),
        const SizedBox(height: 6),
        Text(tr('places.tap_a_place_for_the', "Tap a place for the way there from where you are. Each one is also a button under Navigate's From and To."),
            style: TextStyle(color: sg.muted)),
        const SizedBox(height: 12),
        for (final p in all.where((p) => !p.key.startsWith('p:'))) card(p),
        // Your own places, in the order you drag them into.
        ReorderableListView(
          shrinkWrap: true,
          physics: const NeverScrollableScrollPhysics(),
          buildDefaultDragHandles: false,
          onReorderItem: (from, to) {
            Places.move(from, to);
            setState(() {});
          },
          children: [for (final (i, p) in own.indexed) card(p, index: canMove ? i : null)],
        ),
        const SizedBox(height: 4),
        Align(
          alignment: Alignment.centerLeft,
          child: TourTarget(id: 'places.add', child: FilledButton.icon(onPressed: () => _edit(), icon: const Icon(Icons.add), label: Text(tr('places.save_a_new_place', 'Save a new place')))),
        ),
        const SizedBox(height: 12),
        Text(tr('places.places_are_kept_on_this', 'Places are kept on this device. Sync with another device, in Settings, copies them to another.'),
            style: TextStyle(color: sg.muted, fontSize: 13)),
      ]),
    );
  }
}

/// Places' form, for a place or a new one, from Places or from Home or Work tapped elsewhere: in a
/// sheet, or a dialog on the desktop.
Future<void> editPlace(BuildContext context, [Place? p]) async {
    final fixed = p != null && (p.key == 'home' || p.key == 'work');
    final result = await AppSheet.show<({PlacePick place, String name, String buses, String? icon, List<String> stops})>(
      context: context,
      isScrollControlled: true,
      builder: (_) => _PlaceForm(place: p, fixed: fixed),
    );
    if (result == null) return;
    // Its buses and stops go with its point: moved, they're taken off the old one.
    if (p != null && !p.unset) {
      NavWays.setPlaceBuses(p.lat, p.lng, const []);
      NavWays.setPlaceStops(p.lat, p.lng, const []);
    }
    NavWays.setPlaceBuses(result.place.lat, result.place.lng, NavWays.parseBuses(result.buses));
    NavWays.setPlaceStops(result.place.lat, result.place.lng, result.stops);
    final clean = result.place.toJson();
    if (fixed) {
      Places.setFixed(p.key, clean);
    } else {
      final list = Places.custom();
      final id = p?.id;
      final i = list.indexWhere((x) => x['id'] == id);
      final item = {
        'id': id ?? Places.newId(),
        'name': result.name.trim().length > 40 ? result.name.trim().substring(0, 40) : result.name.trim(),
        ...clean,
        'icon': ?Places.cleanIcon(result.icon),
      };
      if (i >= 0) {
        list[i] = item;
      } else {
        list.add(item);
      }
      Places.setCustom(list);
    }
  }

class _PlaceForm extends StatefulWidget {
  const _PlaceForm({this.place, required this.fixed});
  final Place? place;
  final bool fixed;

  @override
  State<_PlaceForm> createState() => _PlaceFormState();
}

class _PlaceFormState extends State<_PlaceForm> {
  PlacePick? _pick;
  late final _name = TextEditingController(text: widget.place != null && !widget.fixed && widget.place!.name != widget.place!.label ? widget.place!.name : '');
  late final _buses = TextEditingController(text: widget.place != null && !widget.place!.unset ? NavWays.placeBuses(widget.place!.lat, widget.place!.lng).join(', ') : '');
  late String? _icon = widget.place?.picked;
  // The stops ticked, in the order the list shows them.
  late List<String> _stops = widget.place != null && !widget.place!.unset ? NavWays.placeStops(widget.place!.lat, widget.place!.lng) : [];
  final _stopsReady = Stops.load();
  // Bumped each time stops or buses are kept, so a screen reader reads "Saved" again.
  int _kept = 0;

  /// A place already saved keeps its stops and buses as they're changed (Done saves its name, pin
  /// and icon), at the place's own point: not while its pin has been moved in the form, when they
  /// go with the pin, and never for a new place, which doesn't exist until its one Save.
  bool get _savedPlace => widget.place != null && !widget.place!.unset;

  bool get _liveSave {
    final p = widget.place;
    final pick = _pick;
    return p != null && !p.unset && pick != null && pick.lat == p.lat && pick.lng == p.lng;
  }

  void _keep({List<String>? stops, String? buses}) {
    if (!_liveSave) return;
    final p = widget.place!;
    if (stops != null) NavWays.setPlaceStops(p.lat, p.lng, stops);
    if (buses != null) NavWays.setPlaceBuses(p.lat, p.lng, NavWays.parseBuses(buses));
    setState(() => _kept++);
  }

  @override
  void dispose() {
    _name.dispose();
    _buses.dispose();
    super.dispose();
  }

  @override
  void initState() {
    super.initState();
    final p = widget.place;
    if (p != null && !p.unset) _pick = PlacePick(label: p.label, lat: p.lat, lng: p.lng, code: p.stop, kind: p.stop != null ? 'stop' : 'place');
  }

  @override
  Widget build(BuildContext context) {
    final sg = context.sg;
    final p = widget.place;
    final title = p != null
        ? tr('places.editName', 'Edit {place}', {'place': p.name})
        : tr('places.saveNew', 'Save a new place');
    // It scrolls: with a dozen stops to tick it can be taller than the screen.
    return SingleChildScrollView(
      padding: EdgeInsets.fromLTRB(20, 0, 20, 20 + MediaQuery.viewInsetsOf(context).bottom),
      child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Text(title, style: Theme.of(context).textTheme.titleLarge),
        const SizedBox(height: 12),
        Text(tr('places.where', 'Where'), style: Theme.of(context).textTheme.titleSmall),
        OutlinedButton.icon(
          onPressed: () async {
            final got = await pickPlace(context);
            // Somewhere else: the stops ticked were near the old point.
            if (got != null) {
              setState(() {
                _pick = got;
                _stops = [];
              });
            }
          },
          icon: const Icon(Icons.search),
          label: Text(_pick?.label ?? tr('places.searchOrHere', 'Search for the place, or use where you are.')),
        ),
        if (_pick != null) Text(tr('places.saving', 'Saving: {place}', {'place': _pick!.label}), style: TextStyle(color: sg.muted)),
        if (!widget.fixed) ...[
          const SizedBox(height: 12),
          TextField(
            controller: _name,
            maxLength: 40,
            decoration: InputDecoration(
              labelText: tr('places.name_optional', 'Name (optional)'),
              hintText: _pick != null ? tr('places.eg', 'e.g. {place}', {'place': _pick!.label}) : tr('places.egDefault', "e.g. Gym, Mum's place"),
            ),
          ),
          // Its icon (icon_pick.dart): your own places only, Home and Work keep theirs.
          Text(tr('places.icon', 'Icon'), style: Theme.of(context).textTheme.titleSmall),
          const SizedBox(height: 4),
          Align(
            alignment: Alignment.centerLeft,
            child: OutlinedButton.icon(
              key: const ValueKey('place.icon'),
              onPressed: () async {
                final picked = await pickIcon(context, title: tr('places.pickIcon', 'Pick an icon'), current: _icon);
                if (picked != null) setState(() => _icon = Places.cleanIcon(picked));
              },
              icon: PlaceIcon.of(_icon, Icons.place_outlined, color: sg.brandInk),
              label: Text(_icon != null ? tr('places.changeIcon', 'Change icon') : tr('places.pickIcon', 'Pick an icon')),
            ),
          ),
        ],
        // Buses you'd rather take to this place (ways.dart): Your bus, and first in Best, going here.
        const SizedBox(height: 12),
        TextField(
          controller: _buses,
          textCapitalization: TextCapitalization.characters,
          onChanged: (v) => _keep(buses: v),
          decoration: InputDecoration(labelText: tr('places.buses', 'Buses you like to take here (optional)'), hintText: '228'),
        ),
        Padding(
          padding: const EdgeInsets.only(top: 4),
          child: Text(tr('places.busesNote', 'Going here, Navigate marks a way on one of these as Your bus and puts it first in Best.'), style: TextStyle(color: sg.muted, fontSize: 13)),
        ),
        // Stops you'd rather use here (ways.dart): ticked from those nearby.
        if (_pick != null) _stopsPick(sg),
        const SizedBox(height: 12),
        if (_kept > 0) Semantics(key: ValueKey('place.kept.$_kept'), liveRegion: true, label: tr('places.kept', 'Saved'), child: const SizedBox.shrink()),
        // A saved place keeps its stops and buses as they change: one Done. A new one has its Save.
        Row(mainAxisAlignment: MainAxisAlignment.end, children: [
          if (!_savedPlace) ...[
            TextButton(onPressed: () => Navigator.pop(context), child: Text(tr('places.cancel', 'Cancel'))),
            const SizedBox(width: 8),
          ],
          FilledButton(
            onPressed: _pick == null ? null : () => Navigator.pop(context, (place: _pick!, name: _name.text, buses: _buses.text, icon: _icon, stops: _stops)),
            child: Text(_savedPlace ? tr('common.done', 'Done') : tr('places.save', 'Save')),
          ),
        ]),
      ]),
    );
  }

  /// The stops within [stopsNearM] of the place, nearest first, each with its name, code and walk,
  /// to tick; any ticked further off (kept from before) after them.
  Widget _stopsPick(SgColors sg) => FutureBuilder(
        future: _stopsReady,
        builder: (context, _) {
          final pick = _pick!;
          final near = Stops.near(pick.lat, pick.lng, limit: stopsOffered).where((n) => n.metres <= stopsNearM).toList();
          final shown = [
            for (final n in near) (code: n.stop.code, metres: n.metres as double?),
            for (final c in _stops)
              if (!near.any((n) => n.stop.code == c)) (code: c, metres: null),
          ];
          if (shown.isEmpty) return const SizedBox.shrink();
          return Column(crossAxisAlignment: CrossAxisAlignment.stretch, mainAxisSize: MainAxisSize.min, children: [
            const SizedBox(height: 12),
            Text(tr('places.stops', 'Stops you like to use here (optional)'), style: Theme.of(context).textTheme.titleSmall),
            for (final s in shown)
              CheckboxListTile(
                key: ValueKey('place.stop.${s.code}'),
                dense: true,
                contentPadding: EdgeInsets.zero,
                controlAffinity: ListTileControlAffinity.leading,
                value: _stops.contains(s.code),
                onChanged: !_stops.contains(s.code) && _stops.length >= NavWays.maxStops
                    ? null
                    : (on) {
                        setState(() {
                          final ticked = {..._stops};
                          on == true ? ticked.add(s.code) : ticked.remove(s.code);
                          _stops = [for (final x in shown) if (ticked.contains(x.code)) x.code];
                        });
                        _keep(stops: _stops);
                      },
                title: Text(Stops.nameOf(s.code).isNotEmpty ? Stops.nameOf(s.code) : tr('favs.stopNoName', 'Bus stop')),
                subtitle: Text(s.metres != null ? tr('places.stopAway', '{code} · {m} m away', {'code': s.code, 'm': s.metres!.round()}) : s.code),
              ),
            Text(tr('places.stopsNote', 'Going from or to here, Navigate offers a way through one of these, marks it Your stop and puts it near the top in Best. Their next buses show under the place, and on Glance.'),
                style: TextStyle(color: sg.muted, fontSize: 13)),
          ]);
        },
      );
}

/// A place's preferred stops under its row, each with its next few buses soonest first, "151 3 min",
/// fetched again every 30 seconds while it's on show. Tapping one opens its timings.
class PlaceLiveStops extends StatefulWidget {
  const PlaceLiveStops({super.key, required this.codes});
  final List<String> codes;

  @override
  State<PlaceLiveStops> createState() => _PlaceLiveStopsState();
}

class _PlaceLiveStopsState extends State<PlaceLiveStops> {
  static const _every = Duration(seconds: 30);
  final _live = <String, Arrivals?>{}; // null: couldn't get them
  Timer? _timer;

  @override
  void initState() {
    super.initState();
    _fetch();
    _timer = Timer.periodic(_every, (_) => _fetch());
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  Future<void> _fetch() async {
    await Stops.load();
    final got = await Future.wait([for (final c in widget.codes) Arrivals.fetch(c).then<Arrivals?>((a) => a, onError: (_) => null)]);
    if (!mounted) return;
    setState(() {
      for (final (i, c) in widget.codes.indexed) {
        _live[c] = got[i];
      }
    });
  }

  String _times(String code) {
    if (!_live.containsKey(code)) return tr('places.liveLoading', 'Getting its next buses…');
    final a = _live[code];
    if (a == null) return tr('places.liveFailed', "Couldn't get its next buses.");
    final buses = [
      for (final s in a.services)
        if (s.buses.map((b) => b?.etaNow).whereType<int>().firstOrNull case final ms?) (no: s.serviceNo, ms: ms),
    ]..sort((x, y) => x.ms.compareTo(y.ms));
    if (buses.isEmpty) return tr('places.liveNone', 'No buses coming');
    String when(int ms) => Eta.clockTimes ? Eta.clock(ms) : ms < 60000 ? tr('glance.arr', 'Arr') : '${ms ~/ 60000} ${tr('glance.min', 'min')}';
    return [for (final b in buses.take(3)) '${b.no} ${when(b.ms)}'].join(' · ');
  }

  @override
  Widget build(BuildContext context) {
    final sg = context.sg;
    return Padding(
      padding: const EdgeInsets.fromLTRB(8, 0, 8, 8),
      child: Column(mainAxisSize: MainAxisSize.min, children: [
        for (final code in widget.codes)
          InkWell(
            key: ValueKey('place.live.$code'),
            borderRadius: BorderRadius.circular(10),
            onTap: () => StopScreen.open(code),
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 6),
              child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Padding(padding: const EdgeInsets.only(top: 2), child: Icon(Icons.directions_bus_outlined, size: 16, color: sg.brandInk)),
                const SizedBox(width: 8),
                Expanded(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text.rich(TextSpan(children: [
                      TextSpan(text: Stops.nameOf(code).isNotEmpty ? Stops.nameOf(code) : tr('favs.stopNoName', 'Bus stop'), style: const TextStyle(fontWeight: FontWeight.w700)),
                      TextSpan(text: '  $code', style: TextStyle(color: sg.muted)),
                    ]), style: const TextStyle(fontSize: 13)),
                    Text(_times(code), style: TextStyle(color: sg.muted, fontSize: 13)),
                  ]),
                ),
              ]),
            ),
          ),
      ]),
    );
  }
}
