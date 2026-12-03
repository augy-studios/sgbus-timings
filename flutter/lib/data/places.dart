// Places (the site's js/places.js): Home and Work under their own keys (sgbus_home, sgbus_work,
// { label, lat, lng, stop? }), and the rest one list, sgbus_places, in the order you put them in,
// [{ id, name, label, lat, lng, stop?, icon? }], `name` empty for none, `icon` one of the icons
// a place can wear (place_icons_data.dart), none for the pin. Home and Work keep theirs and stay
// at the top. Their order and icons sync as one item (arrangeValue), as on the web.
import 'dart:convert';
import 'dart:math' as math;

import 'package:material_ui/material_ui.dart';

import '../i18n/i18n.dart';
import '../native/native_bridge.dart';
import 'geo.dart';
import 'place_icons_data.dart';
import 'store.dart';

class Place {
  Place({required this.key, required this.name, required this.label, required this.lat, required this.lng, this.stop, this.id, this.icon = Icons.place_outlined, this.picked, this.unset = false});
  final String key; // home, work, p:<id>
  final String name;
  final String label;
  final double lat;
  final double lng;
  final String? stop;
  final String? id;
  final IconData icon;
  /// The icon picked for one of your own, if any (PlaceIcon.of draws it, or [icon] without).
  final String? picked;
  final bool unset;

  Map<String, Object?> point() => {'label': label, 'lat': lat, 'lng': lng, if (stop != null) 'stop': stop};
}

class Places {
  Places._();
  static const key = 'sgbus_places';
  static const maxPlaces = 100;

  static bool _isPoint(Map p) => p['lat'] is num && p['lng'] is num;

  static Map<String, dynamic>? fixed(String kind) {
    final v = Store.I.json<Map>(kind == 'work' ? 'sgbus_work' : 'sgbus_home', const {});
    return v['label'] is String && _isPoint(v) ? Map<String, dynamic>.from(v) : null;
  }

  static void setFixed(String kind, Map<String, Object?>? place) {
    Store.I.putJson(kind == 'work' ? 'sgbus_work' : 'sgbus_home', place);
    sendPlaces();
  }

  static List<Map<String, dynamic>> custom() => [
        for (final p in Store.I.list(key))
          if (p is Map && p['id'] is String && p['label'] is String && _isPoint(p)) Map<String, dynamic>.from(p)
      ];

  static void setCustom(List<Map<String, dynamic>> list) => Store.I.putJson(key, list.take(maxPlaces).toList());

  /// One of the icons a place or list can wear, or null.
  static String? cleanIcon(Object? v) => v is String && placeIconPaths.containsKey(v) ? v : null;

  /// One of your own places moved from [from] to [to], counting only your own.
  static void move(int from, int to) {
    final list = custom();
    if (from < 0 || from >= list.length || to < 0 || to >= list.length || from == to) return;
    list.insert(to, list.removeAt(from));
    setCustom(list);
  }

  /// One of your own places' icon: [icon] null or '' for the pin.
  static void setIcon(String key, String? icon) {
    final list = custom();
    final i = list.indexWhere((p) => 'p:${p['id']}' == key);
    if (i < 0) return;
    final clean = cleanIcon(icon);
    if (clean == null) {
      list[i].remove('icon');
    } else {
      list[i]['icon'] = clean;
    }
    setCustom(list);
  }

  // Where a place is, as an arrangement keys it (js/places.js pointKey).
  static String pointKey(Object? p) {
    final m = p as Map;
    return '${(m['lat'] as num).toStringAsFixed(5)},${(m['lng'] as num).toStringAsFixed(5)}';
  }

  /// Your own places' order and icons, for sync's "arrange" item: JSON of [where, icon] in
  /// order, '' while there are none. In step with js/places.js arrangeValue.
  static String arrangeValue() {
    final list = custom();
    return list.isEmpty ? '' : jsonEncode([for (final p in list) [pointKey(p), cleanIcon(p['icon']) ?? '']]);
  }

  /// The other device's, checked, or null.
  static List<(String, String)>? cleanArrange(Object? value) {
    if (value is! String || value.length > 20000) return null;
    Object? v;
    try {
      v = jsonDecode(value);
    } catch (_) {
      return null;
    }
    if (v is! List || v.isEmpty || v.length > maxPlaces) return null;
    final key = RegExp(r'^-?\d{1,3}\.\d{5},-?\d{1,3}\.\d{5}$');
    final out = [
      for (final e in v)
        if (e is List && e.isNotEmpty && e[0] is String && key.hasMatch(e[0] as String)) (e[0] as String, cleanIcon(e.length > 1 ? e[1] : null) ?? ''),
    ];
    return out.isEmpty ? null : out;
  }

  /// Takes it: your own places in the other's order, those it hasn't got after them, each one it
  /// has wearing its icon. Says whether anything changed.
  static bool applyArrange(Object? value) {
    final want = cleanArrange(value);
    if (want == null) return false;
    final list = custom();
    final rank = {for (final (i, e) in want.indexed) e.$1: i};
    final icons = {for (final e in want) e.$1: e.$2};
    final ordered = [for (final (i, p) in list.indexed) (p, rank[pointKey(p)] ?? want.length + i)]..sort((a, b) => a.$2.compareTo(b.$2));
    final next = [
      for (final (p, _) in ordered)
        if (!icons.containsKey(pointKey(p))) p else {...Map<String, dynamic>.from(p)..remove('icon'), if (icons[pointKey(p)]!.isNotEmpty) 'icon': icons[pointKey(p)]},
    ];
    if (jsonEncode(next) == jsonEncode(list)) return false;
    setCustom(next);
    return true;
  }

  /// The saved place at a bus stop or a station, for Explorer's card: one saved as that stop,
  /// or within [within] metres. Nearest first; null for none. As js/places.js `at`.
  static Place? at({double? lat, double? lng, String? stop, double within = 60}) {
    final places = all();
    if (stop != null) {
      for (final p in places) {
        if (p.stop == stop) return p;
      }
    }
    if (lat == null || lng == null) return null;
    Place? best;
    var bestM = within;
    for (final p in places) {
      final m = metresAB([lat, lng], [p.lat, p.lng]);
      if (m <= bestM) {
        best = p;
        bestM = m;
      }
    }
    return best;
  }

  static String newId() => '${DateTime.now().millisecondsSinceEpoch.toRadixString(36)}${math.Random().nextInt(1 << 24).toRadixString(36)}';

  /// The name of the saved place within [within] metres of a point, nearest first, or null.
  static String? nameNear(Object? point, {double within = 150}) {
    if (point is! Map || !_isPoint(point)) return null;
    final at = [(point['lat'] as num).toDouble(), (point['lng'] as num).toDouble()];
    String? best;
    var bestM = within;
    for (final p in all()) {
      final m = metresAB(at, [p.lat, p.lng]);
      if (m <= bestM) {
        best = p.name;
        bestM = m;
      }
    }
    return best;
  }

  /// Home, Work and the rest, in that order; with `unset`, Home and Work even while they aren't set.
  static List<Place> all({bool unset = false}) {
    final out = <Place>[];
    for (final (kind, name, icon) in [('home', tr('places.home', 'Home'), Icons.home_outlined), ('work', tr('places.work', 'Work'), Icons.work_outline)]) {
      final p = fixed(kind);
      if (p != null) {
        out.add(Place(key: kind, name: name, label: p['label'] as String, lat: (p['lat'] as num).toDouble(), lng: (p['lng'] as num).toDouble(), stop: p['stop'] as String?, icon: icon));
      } else if (unset) {
        out.add(Place(key: kind, name: name, label: '', lat: 0, lng: 0, icon: icon, unset: true));
      }
    }
    for (final p in custom()) {
      final n = '${p['name'] ?? ''}';
      out.add(Place(
        key: 'p:${p['id']}',
        name: n.isNotEmpty ? n : p['label'] as String,
        label: p['label'] as String,
        lat: (p['lat'] as num).toDouble(),
        lng: (p['lng'] as num).toDouble(),
        stop: p['stop'] as String?,
        id: p['id'] as String,
        picked: cleanIcon(p['icon']),
      ));
    }
    return out;
  }

  /// Bus home and Bus to work: the launcher shortcuts and Quick Settings tiles (SgBusPlugin.setPlaces).
  static void sendPlaces() {
    if (!Native.available) return;
    Map<String, Object?>? of(String kind) {
      final p = fixed(kind);
      if (p == null) return null;
      return {...p, 'url': 'https://sgbus.uwuapps.org/#nav/here/${(p['lat'] as num).toStringAsFixed(5)},${(p['lng'] as num).toStringAsFixed(5)}~${Uri.encodeComponent(p['label'] as String)}'};
    }

    Native.call('SgBus', 'setPlaces', {'home': of('home'), 'work': of('work')}).catchError((_) => null);
  }
}
