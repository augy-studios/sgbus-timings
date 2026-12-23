// MRT and LRT stations and their exits, so a search for "Bedok MRT" lists the bus stops at the
// station, and the rail lines for the map and Navigate. From the site's /data/rail.json and
// /data/rail-stations.json (sgraildata), kept once fetched. Ported from js/station-search.js,
// names in other languages (Chinese, Tamil, pinyin, Tamil in Latin letters) and all, and Chinese typed
// with the wrong characters of the right sound (欲狼 for 裕廊: _bySound).
import '../api/api.dart';
import 'geo.dart';
import 'stops.dart';
import 'store.dart';

import 'package:http/http.dart' as http;
import 'dart:convert';

class Station {
  Station(this.name, this.codes, this.lat, this.lng, this.exits, this.exitNames, {this.zh = '', this.ta = '', this.py = '', this.tr = '', this.ms = ''});
  final String name;
  /// Its names in other languages (scripts/vendor-rail-names.mjs): Chinese, Tamil, the Chinese in
  /// pinyin, the Tamil in Latin letters, and Malay where it isn't the English one. Empty if none.
  final String zh;
  final String ta;
  final String py;
  final String tr;
  final String ms;
  final List<String> codes;
  final double lat;
  final double lng;
  final List<List<double>> exits;
  final List<String> exitNames;

  static Station from(Map m) => Station(
        '${m['name']}',
        List<String>.from((m['codes'] as List? ?? const []).map((e) => '$e')),
        (m['lat'] as num).toDouble(),
        (m['lng'] as num).toDouble(),
        [for (final e in (m['exits'] as List? ?? const [])) [(e[0] as num).toDouble(), (e[1] as num).toDouble()]],
        List<String>.from((m['exitNames'] as List? ?? const []).map((e) => '$e')),
        zh: '${m['zh'] ?? ''}',
        ta: '${m['ta'] ?? ''}',
        py: '${m['py'] ?? ''}',
        tr: '${m['tr'] ?? ''}',
        ms: '${m['ms'] ?? ''}',
      );
}

/// A station a search found, and through which languages' names: 'en' (name or code), 'ms',
/// 'zh' (Chinese or pinyin), 'ta' (Tamil or its Latin letters).
class StationHit {
  StationHit(this.station, this.via, {this.latin = false, this.exact = false, this.fixed = ''});
  final Station station;
  final Set<String> via;
  final bool latin;
  final bool exact;
  /// Found by its sound (Stations._bySound): what its name really has there, or ''.
  final String fixed;
}

/// A station's name in the app's language: Chinese or Tamil with the English beside it.
/// [lang] is 'zh' or 'ta' when [name] is in that language (mark it so a screen reader says it
/// right), or empty for the English name alone.
class StationName {
  const StationName(this.name, this.lang, this.other);
  final String name;
  final String lang;
  final String other;
}

class Stations {
  Stations._();
  static const _radiusM = 250.0;
  static final _queryRe = RegExp(r'^(.+?)\s+(?:(?:mrt|lrt)(?:\s+(?:station|stn))?|station)\.?$', caseSensitive: false);
  static const lrtPrefixes = ['BP', 'SW', 'SE', 'STC', 'PW', 'PE', 'PTC'];
  static const _cacheKey = 'app.rail_stations';

  static List<Station>? _stations;
  static Map<String, String> _say = const {}; // each syllable in a station's name, with the characters said that way
  static Future<void>? _loading;
  static final Map<Station, List<({String code, double distance})>> _made = {};

  static List<Station>? get all => _stations;

  /// A JSON file from the site's /data/, kept for offline.
  static Future<Object?> siteData(String name, String cacheKey) async {
    if (Api.fake != null) return Api.fake!('data/$name');
    try {
      final r = await http.get(Uri.parse('${Api.site}/data/$name')).timeout(const Duration(seconds: 20));
      if (r.statusCode == 200) {
        Store.I.put(cacheKey, utf8.decode(r.bodyBytes));
        return jsonDecode(utf8.decode(r.bodyBytes));
      }
    } catch (_) {
      // Offline: the copy kept last time.
    }
    final kept = Store.I.get(cacheKey);
    return kept == null ? null : jsonDecode(kept);
  }

  static Future<void> load() => _loading ??= () async {
        final data = await siteData('rail-stations.json', _cacheKey);
        if (data is Map && data['stations'] is List) {
          use([for (final s in data['stations'] as List) Station.from(s as Map)], data['say']);
        } else {
          _loading = null;
        }
      }();

  /// [say] is the file's own, a map. A copy kept from before it had one has none.
  static void use(List<Station> stations, [Object? say]) {
    _stations = stations;
    _say = say is Map ? {for (final e in say.entries) '${e.key}': '${e.value}'} : const {};
    _said = null;
  }

  static String _nameKey(String s) => s.toLowerCase().replaceAll("'", '').split(RegExp(r'\s+')).where((w) => w.isNotEmpty).join(' ');

  static Station? find(String query) {
    final m = _stations == null ? null : _queryRe.firstMatch(query.trim());
    if (m == null) return null;
    final wanted = _nameKey(m[1]!);
    for (final s in _stations!) {
      if (_nameKey(s.name) == wanted) return s;
    }
    final starts = _stations!.where((s) => _nameKey(s.name).startsWith(wanted)).toList();
    return starts.length == 1 ? starts.first : null;
  }

  // ---- Names in other languages. In step with js/station-search.js ----

  /// Typed text and names compared alike: lower case, no spaces, hyphens, apostrophes or other
  /// punctuation, and no accents on Latin letters (ü is u).
  static String norm(String? s) {
    final b = StringBuffer();
    for (final r in (s ?? '').toLowerCase().runes) {
      final c = String.fromCharCode(r);
      if (RegExp(r"[\s\-'\u2019\u2018`.,/()\u00b7_]").hasMatch(c)) continue;
      b.write(_accents[c] ?? c);
    }
    return b.toString();
  }

  static const _accents = {
    'à': 'a', 'á': 'a', 'â': 'a', 'ã': 'a', 'ä': 'a', 'å': 'a', 'ā': 'a', 'ç': 'c', 'è': 'e', 'é': 'e', 'ê': 'e', 'ë': 'e', 'ē': 'e',
    'ì': 'i', 'í': 'i', 'î': 'i', 'ï': 'i', 'ī': 'i', 'ñ': 'n', 'ò': 'o', 'ó': 'o', 'ô': 'o', 'õ': 'o', 'ö': 'o', 'ō': 'o',
    'ù': 'u', 'ú': 'u', 'û': 'u', 'ü': 'u', 'ū': 'u', 'ý': 'y', 'ÿ': 'y', 'ṭ': 't', 'ṇ': 'n', 'ḷ': 'l', 'ṟ': 'r', 'ṉ': 'n', 'ś': 's', 'ṣ': 's',
  };

  /// The Tamil in Latin letters is written more than one way, so both sides are folded to one:
  /// g/k, d/t, b/p, c/s/ch/sh/j, zh as l, th as t, w as v, a doubled letter as one.
  static String fold(String n) => n
      .replaceAll('zh', 'l')
      .replaceAll(RegExp('ch|sh'), 'c')
      .replaceAll(RegExp('th|dh'), 't')
      .replaceAll(RegExp('kh|gh'), 'k')
      .replaceAll(RegExp('ph|bh'), 'p')
      .replaceAll(RegExp('[szj]'), 'c')
      .replaceAll('g', 'k')
      .replaceAll('d', 't')
      .replaceAll('b', 'p')
      .replaceAll('w', 'v')
      .replaceAllMapped(RegExp(r'(.)\1+'), (m) => m[1]!);

  static final _cjk = RegExp('[\u3400-\u9fff]');
  static final _tamil = RegExp('[\u0b80-\u0bff]');
  static final _latin = RegExp(r'^[a-z0-9]+$');
  static const _minLatin = 3;

  static final Expando<List<String>> _keys = Expando();
  // en, ms, zh, py, ta, tr (folded)
  static List<String> _k(Station s) => _keys[s] ??= [norm(s.name), norm(s.ms), norm(s.zh), norm(s.py), norm(s.ta), fold(norm(s.tr))];

  // ---- Chinese by its sound (docs/search-typos-spec.md) ----

  // The word for a station after its name, left off: 裕廊地铁站, 裕廊站.
  static final _stationWord = RegExp(r'(?:地铁|地鐵|轻轨|輕軌)?(?:站|车站|車站)$|(?:地铁|地鐵|轻轨|輕軌)$');
  static final _hAfter = RegExp('^([zcs])h');
  // Sounds many people don't tell apart, as one: zh, ch and sh with z, c and s, n with l at the
  // start, ng with n at the end.
  static String _alike(String s) =>
      s.replaceFirstMapped(_hAfter, (m) => m[1]!).replaceFirst(RegExp('^n'), 'l').replaceFirst(RegExp(r'ng$'), 'n');

  static List<String> _chars(String s) => [for (final r in s.runes) String.fromCharCode(r)];

  static Map<String, List<String>>? _said; // character -> its syllables, from _say
  static Map<String, List<String>> _sounds() => _said ??= () {
        final out = <String, List<String>>{};
        _say.forEach((s, chars) {
          for (final c in _chars(chars)) {
            (out[c] ??= []).add(s);
          }
        });
        return out;
      }();

  /// The stations whose names have a run said as the characters typed, each with `fixed`, its own
  /// characters there ("裕廊"), or '' if they're the ones typed (裕廊站). None for one character,
  /// which too many names have. By exact syllables, or if none, with the sounds alike.
  static List<StationHit> _bySound(String q) {
    final typed = _chars(q.replaceFirst(_stationWord, ''));
    if (typed.length < 2 || !typed.every(_cjk.hasMatch)) return const [];
    final said = _sounds();
    for (final same in <String Function(String)>[(s) => s, _alike]) {
      final ways = [for (final c in typed) {...(said[c] ?? const <String>[]).map(same)}];
      final out = <StationHit>[];
      for (final station in _stations!) {
        final zh = _chars(station.zh);
        final py = station.py.split(' ');
        if (zh.length != py.length) continue;
        for (var at = 0; at + typed.length <= zh.length; at++) {
          if (!typed.indexed.every((x) => x.$2 == zh[at + x.$1] || ways[x.$1].contains(same(py[at + x.$1])))) continue;
          final own = zh.sublist(at, at + typed.length).join();
          out.add(StationHit(station, {'zh'}, exact: typed.length == zh.length, fixed: own == typed.join() ? '' : own));
          break;
        }
      }
      if (out.isNotEmpty) return out;
    }
    return const [];
  }

  /// What the stations found by sound are really called, for "Showing 裕廊": '' if none were.
  static String fixedName(Iterable<StationHit> hits) => {for (final h in hits) if (h.fixed.isNotEmpty) h.fixed}.join(' / ');

  /// Which languages' names a search is in: those of the app's language. A match through one of
  /// these ranks above a match through another language's.
  static bool inLang(Iterable<String> via, String lang) {
    final l = lang.toLowerCase();
    final device = l == 'zh-sg' || l == 'zh' ? const ['zh'] : l == 'ta' ? const ['ta'] : l == 'ms' ? const ['en', 'ms'] : const ['en'];
    return via.any(device.contains);
  }

  /// The stations a search names, and through which languages' names: the app's language first,
  /// and a whole name before part of one. Chinese that's in no station's name is matched by its sound,
  /// with `fixed` on each.
  static List<StationHit> match(String query, [String? lang]) {
    if (_stations == null) return const [];
    final q = norm(query);
    if (q.isEmpty) return const [];
    final latin = _latin.hasMatch(q);
    final out = <StationHit>[];
    for (final s in _stations!) {
      final k = _k(s);
      final via = <String>{};
      final codes = s.codes.map((c) => c.toLowerCase());
      if (k[0].contains(q) || codes.contains(q)) via.add('en');
      if (k[1].isNotEmpty && k[1].contains(q)) via.add('ms');
      if ((_cjk.hasMatch(q) && k[2].contains(q)) || (latin && q.length >= _minLatin && k[3].contains(q))) via.add('zh');
      if ((_tamil.hasMatch(q) && k[4].contains(q)) || (latin && q.length >= _minLatin && k[5].contains(fold(q)))) via.add('ta');
      if (via.isEmpty) continue;
      final exact = q == k[0] || q == k[1] || q == k[2] || q == k[3] || q == k[4] || fold(q) == k[5] || codes.contains(q);
      out.add(StationHit(s, via, latin: latin, exact: exact));
    }
    if (_cjk.hasMatch(q) && out.isEmpty) out.addAll(_bySound(q));
    int rank(StationHit h) => (lang != null && !inLang(h.via, lang) ? 2 : 0) + (h.exact ? 0 : 1);
    final order = [for (var i = 0; i < out.length; i++) (rank(out[i]), i)]..sort((a, b) => a.$1 != b.$1 ? a.$1.compareTo(b.$1) : a.$2.compareTo(b.$2));
    return [for (final o in order) out[o.$2]];
  }

  /// Of [match]'s stations, those found by a name in another language. Pinyin and Tamil in Latin
  /// letters are short and common, so for any language but their own they only count when the
  /// stop search found nothing by itself ([directCount] stops).
  static List<StationHit> named(List<StationHit> hits, String lang, int directCount) => [
        for (final h in hits)
          if (h.via.any((v) => v != 'en') && (!h.latin || h.via.contains('ms') || inLang(h.via, lang) || directCount == 0)) h
      ];

  static final Expando<({List<Stop> list, List<String> codes})> _named = Expando();

  /// The stops named after the station: its English name at a word boundary, then Stn, Station,
  /// Int, Interchange, Ter, Terminal, MRT or LRT ("Bedok Stn Exit B", "Bedok Int").
  static List<String> stopsNamed(Station station, List<Stop> list) {
    final done = _named[station];
    if (done != null && identical(done.list, list)) return done.codes;
    final words = station.name.trim().split(RegExp(r'\s+')).map(RegExp.escape).join(r'\s+');
    final re = RegExp('(?:^|[^a-z0-9])$words\\s+(?:stn|station|int|interchange|ter|terminal|mrt|lrt)(?![a-z0-9])', caseSensitive: false);
    final codes = [for (final s in list) if (re.hasMatch(s.name)) s.code];
    _named[station] = (list: list, codes: codes);
    return codes;
  }

  /// A station's name in this language: Chinese or Tamil with the English beside it, or the
  /// English one.
  static StationName display(Station s, String lang) {
    final l = lang.toLowerCase();
    if ((l == 'zh-sg' || l == 'zh') && s.zh.isNotEmpty) return StationName(s.zh, 'zh', s.name);
    if (l == 'ta' && s.ta.isNotEmpty) return StationName(s.ta, 'ta', s.name);
    return StationName(s.name, '', '');
  }

  static ({bool lrt, bool mrt}) _kinds(Station s) {
    bool isLrt(String c) => lrtPrefixes.any((p) => c.startsWith(p));
    return (lrt: s.codes.any(isLrt), mrt: s.codes.any((c) => !isLrt(c)));
  }

  static String label(Station s) {
    final k = _kinds(s);
    return '${s.name} ${k.lrt && k.mrt ? 'MRT/LRT' : k.lrt ? 'LRT' : 'MRT'} station';
  }

  /// A station in a sentence or a list in this language: in Chinese its Chinese name and kind as
  /// Singapore says them, with the English name after ("勿洛地铁站" and "Bedok"; the MRT is 地铁,
  /// the LRT 轻轨); in Tamil its Tamil name with the English label after; otherwise the English
  /// label alone. [local] is marked with [lang]. In step with js/station-search.js's shown().
  static ({String local, String lang, String rest}) shown(Station s, String lang) {
    final d = display(s, lang);
    if (d.lang == 'zh') {
      final k = _kinds(s);
      return (local: '${d.name}${k.lrt && k.mrt ? '地铁/轻轨' : k.lrt ? '轻轨' : '地铁'}站', lang: 'zh', rest: s.name);
    }
    return d.lang.isEmpty ? (local: '', lang: '', rest: label(s)) : (local: d.name, lang: d.lang, rest: label(s));
  }

  /// The plain text of [shown]: "勿洛地铁站 / Bedok", "பிடோக் / Bedok MRT station", "Bedok MRT station".
  static String shownText(Station s, String lang) {
    final x = shown(s, lang);
    return x.local.isEmpty ? x.rest : '${x.local} / ${x.rest}';
  }

  static List<({String code, double distance})> stopsAt(Station station) => _made[station] ??= () {
        final points = station.exits.isNotEmpty ? station.exits : [[station.lat, station.lng]];
        final out = <({String code, double distance})>[];
        Stops.index.forEach((code, s) {
          if (s.lat == null || s.lng == null) return;
          var d = double.infinity;
          for (final p in points) {
            final m = metresBetween(p[0], p[1], s.lat!, s.lng!);
            if (m < d) d = m;
          }
          if (d <= _radiusM) out.add((code: code, distance: d));
        });
        out.sort((a, b) => a.distance.compareTo(b.distance));
        return out;
      }();
}
