// The stops a search matches, as the site's matchStops (script.js): a station ("Bedok MRT")
// gives the stops at it, nearest an exit first; otherwise a word LTA shortens matches all its
// forms, and several words match in any order across name and road, after the matches in one
// piece. A postal code (six digits) is its own search, and bus numbers come from BusNet.
// A station's name in Chinese or Tamil, in pinyin or Tamil in Latin letters, finds it (`stations`)
// and the stops named after it ("Bedok Stn Exit B", `via` on each), the app's language first
// (Stations.match). In step with the site's matchStops.
import '../i18n/i18n.dart';
import 'contractions.dart';
import 'stations.dart';
import 'stops.dart';

class StopHit {
  StopHit(this.stop, {this.distance, this.via});
  final Stop stop;
  final double? distance;
  /// The station it was found through, by a name in another language.
  final Station? via;
}

class StopSearch {
  StopSearch._();

  static bool isPostal(String v) => RegExp(r'^\d{6}$').hasMatch(v.trim());

  /// What was said, as it'd be typed: "8 4 0 0 9" and "84 009" as 84009, "bus 22" as 22. For the
  /// mic and a #find/ link (Google Assistant or Gemini); in step with the site's js/voice.js.
  static String asTyped(String text) {
    var t = text.trim().replaceAll(RegExp(r'[.,!?]+$'), '');
    t = t.replaceAll(RegExp(r'\b(?:bus|buses|service|stop|code|number|no\.?)\b', caseSensitive: false), ' ');
    t = t.replaceAllMapped(RegExp(r'\b(\d[\d\s-]{3,}\d)\b'), (m) {
      final joined = m[0]!.replaceAll(RegExp(r'[\s-]'), '');
      return RegExp(r'^\d{5,6}$').hasMatch(joined) ? joined : m[0]!;
    });
    return t.replaceAll(RegExp(r'\s+'), ' ').trim();
  }

  static ({List<StopHit> stops, String note, List<StationHit> stations}) match(String query, {int limit = 20}) {
    final base = _byName(query, limit);
    final q = query.trim();
    if (base.station || Stations.all == null || RegExp(r'^\d+$').hasMatch(q)) return (stops: base.stops, note: base.note, stations: const <StationHit>[]);
    final lang = I18n.I.lang;
    final hits = Stations.named(Stations.match(q, lang), lang, base.stops.length).take(3).toList();
    if (hits.isEmpty) return (stops: base.stops, note: base.note, stations: const <StationHit>[]);
    // Directly and through a station, merged: the app's language first, then the order they came
    // (StationSearch.combine on the site).
    final directRank = Stations.inLang(const ['en'], lang) ? 0 : 1;
    final seen = <String, ({StopHit hit, int rank})>{};
    final items = <String>[];
    void add(Stop stop, int rank, {Station? via, double? distance}) {
      final have = seen[stop.code];
      if (have == null) {
        seen[stop.code] = (hit: StopHit(stop, distance: distance, via: via), rank: rank);
        items.add(stop.code);
        return;
      }
      final hit = have.hit.via == null && via != null ? StopHit(have.hit.stop, distance: have.hit.distance, via: via) : have.hit;
      seen[stop.code] = (hit: hit, rank: rank < have.rank ? rank : have.rank);
    }

    for (final h in base.stops) {
      add(h.stop, directRank, distance: h.distance);
    }
    for (final h in hits) {
      for (final code in Stations.stopsNamed(h.station, Stops.all)) {
        final stop = Stops.of(code);
        if (stop != null) add(stop, Stations.inLang(h.via, lang) ? 0 : 1, via: h.station);
      }
    }
    final order = [for (var i = 0; i < items.length; i++) (seen[items[i]]!.rank, i)]..sort((a, b) => a.$1 != b.$1 ? a.$1.compareTo(b.$1) : a.$2.compareTo(b.$2));
    final stops = [for (final o in order.take(limit)) seen[items[o.$2]]!.hit];
    return (
      stops: stops,
      note: base.note.isNotEmpty ? base.note : (stops.isNotEmpty && (hits.length == 1 || hits.first.exact) ? tr('search.stopsAt', 'Bus stops at {station}', {'station': _named(hits.first.station, lang)}) : ''),
      stations: hits,
    );
  }

  /// "勿洛地铁站 / Bedok" in Chinese, "பிடோக் / Bedok MRT station" in Tamil, "Bedok MRT station" otherwise.
  static String _named(Station s, String lang) => Stations.shownText(s, lang);

  static ({List<StopHit> stops, String note, bool station}) _byName(String query, int limit) {
    final q = query.trim().toLowerCase();
    if (q.isEmpty) return (stops: const <StopHit>[], note: '', station: false);

    final station = Stations.find(q);
    if (station != null) {
      final at = Stations.stopsAt(station).take(limit).toList();
      if (at.isNotEmpty) {
        return (
          stops: [
            for (final s in at)
              if (Stops.of(s.code) != null) StopHit(Stops.of(s.code)!, distance: s.distance)
          ],
          note: tr('search.stopsAt', 'Bus stops at {station}', {'station': Stations.shownText(station, I18n.I.lang)}),
          station: true,
        );
      }
    }

    final isCode = RegExp(r'^\d+$').hasMatch(q);
    final swaps = isCode ? null : Contractions.matcher(q);
    final out = <StopHit>[];
    final loose = <StopHit>[];
    final swappedOnly = <String>[];
    for (final it in Stops.all) {
      final find = it.find;
      final plain = isCode ? it.code.startsWith(q) : find.contains(q);
      if (plain || (swaps?.test(find) ?? false)) {
        out.add(StopHit(it));
        if (!plain) swappedOnly.add(find);
        if (out.length >= limit) break;
      } else if (loose.length < limit && (swaps?.words(find) ?? false)) {
        loose.add(StopHit(it));
      }
    }
    final extra = loose.take(limit - out.length).toList();
    swappedOnly.addAll(extra.map((h) => h.stop.find));
    return (stops: [...out, ...extra], note: swappedOnly.isNotEmpty && swaps != null ? swaps.note(swappedOnly) : '', station: false);
  }
}
