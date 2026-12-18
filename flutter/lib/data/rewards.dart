// Rides really taken, feats, Easter eggs and uwuCoins (the site's js/rides.js, js/eggs.js and
// js/coins.js), with the same storage keys, so the WebView app's come over as they were.
//
// RideCheck: each bus or train ride on a trip counts once it's shown to be real, by the phone's
// location and the time it took: seen near where it starts and then near where it ends, taking
// at least half the time it's planned to and never faster than a bus or train goes, and on a bus
// with stops between, seen near some of them on the way. Kept by line and by bus (sgbus_rides).
//
// Feats: nine, each done once and worth 100 uwuCoins: every MRT and LRT line ridden; buses 12,
// 34, 56, 78, 90; buses 9, 87, 65, 43, 21; a trip back to where it started by way of a stop well
// away; a trip of over three hours; between two of the old KTM railway's places; on or off a bus
// at 01012 and 99189; 100 rides; off a train at the island's four ends. sgbus_feats.
//
// Eggs: the uwuCoins wheel's prizes, one for each feat (sgbus_eggs). The first egg found
// unlocks Your colours (sgbus_colours_unlocked); each egg but `lines` adds a preset to it. Prestige,
// once all nine are found: the eggs go back on the wheel (sgbus_eggs emptied, every egg ever found
// kept in sgbus_eggs_ever), the level is sgbus_prestige, and a feat not done is done (docs/prestige-spec.md,
// in step with the site's js/eggs.js and js/coins.js).
//
// Coins: a trip taken with the Get Off Alert to the end, with a real ride on it, earns 5, and 1
// for every 2 km ridden (up to 30), 3 a change, 4 for each bus operator and train operator, 2 for
// each line. The wheel: 75 a spin, eight slots alike, one an egg not found yet (80 coins once
// every egg's found, unless an event's colours are still the wheel's to give, which come before any
// more eggs: GTA VI's, then the IKEA shuttle's, data/gta6.dart). sgbus_coins: { balance, log, spins }.
import 'dart:math' as math;

import 'package:flutter/foundation.dart';

import '../i18n/i18n.dart';
import 'geo.dart';
import 'mrt.dart';
import 'stops.dart';
import 'gta6.dart';
import 'network.dart';
import 'store.dart';
import 'when.dart';
import 'eggs_data.dart';

/// What an egg found brought: secrets unlocked, a preset, or `again` (found in an earlier round).
typedef EggGot = ({List<String> secrets, EggPreset? preset, bool again});

/// What the screens hear: a feat done, coins in, a secret unlocked.
class Rewards extends ChangeNotifier {
  Rewards._();
  static final Rewards I = Rewards._();

  /// Says a feat done: the feat window, or for every line ridden, the celebration.
  void Function(String id, {String? team})? onFeat;

  /// A chip floating up: coins in.
  void Function(int n)? onCoins;

  /// Secrets unlocked by eggs found in a browser before the app.
  void Function(List<String> secrets)? onCatchUp;

  void changed() => notifyListeners();
}

// ---------- rides ----------

class RideCheck {
  RideCheck._();
  static const key = 'sgbus_rides';
  static const _startM = 300.0, _endM = 300.0, _alongM = 250.0, _fixM = 150.0;
  // At the stop you get off at, for a trip's end to fire on its last ride (atEnd), plus the fix's own
  // wobble (at most _wobbleM). Looser, a bus still coming up to the stop would end the trip, and the
  // ride, while you're on it.
  static const _atEndM = 100.0, _wobbleM = 40.0;
  // A trip that never gets a fix at the end stops waiting after the ride's planned time times this,
  // plus _holdSlackMs.
  static const _holdShare = 1.5, _holdSlackMs = 5 * 60 * 1000;
  static const _minShare = 0.5, _alongShare = 0.25;
  static const _maxKmh = {'bus': 70.0, 'train': 100.0};
  static const _maxTrips = 50;
  static const lines = ['NS', 'EW', 'NE', 'CC', 'DT', 'TE', 'BP', 'SK', 'PG'];
  static const sameLine = {'CG': 'EW', 'CE': 'CC', 'SE': 'SK', 'SW': 'SK', 'PE': 'PG', 'PW': 'PG'};
  static const sbsLines = ['NE', 'DT', 'SK', 'PG'];

  static bool isRide(Map leg) => (leg['kind'] == 'bus' || leg['kind'] == 'train') && leg['points'] is List && (leg['points'] as List).length >= 2;
  static List<List<double>> _pts(Map leg) => [for (final p in leg['points'] as List) [(p[0] as num).toDouble(), (p[1] as num).toDouble()]];

  static String lineOf(Map leg) {
    final code = RegExp(r'^[A-Z]{2}').firstMatch('${leg['route'] ?? leg['label'] ?? ''}'.toUpperCase())?.group(0) ?? '';
    return sameLine[code] ?? code;
  }

  static String busOf(Map leg) =>
      leg['shuttle'] != null ? '' : '${leg['service'] ?? leg['route'] ?? '${leg['label'] ?? ''}'.replaceFirst(RegExp(r'^\D+'), '')}'.toUpperCase();

  /// A fix on ride `i`: what's seen of it, on `seen` (the trip's, kept with it).
  static void see(Map leg, Map<String, dynamic> seen, List<double> here, double accuracy) {
    if (!isRide(leg) || accuracy > _fixM || seen['judged'] == true) return;
    final t = When.nowMs();
    final pts = _pts(leg);
    final last = pts.length - 1;
    seen['fixes'] = ((seen['fixes'] as num?) ?? 0) + 1;
    if (seen['endAt'] == null && metresAB(here, pts.first) <= _startM) seen['startAt'] = t;
    if (seen['startAt'] != null && seen['endAt'] == null && metresAB(here, pts[last]) <= _endM && t > (seen['startAt'] as num)) seen['endAt'] = t;
    // At its stop, not only near it: what the trip waits for before ending on this ride (holdEnd).
    if (seen['startAt'] != null && metresAB(here, pts[last]) <= _atEndM + math.min(accuracy, _wobbleM)) seen['atEnd'] = true;
    if (seen['startAt'] != null && seen['endAt'] == null) {
      final along = (seen['along'] as List? ?? []).cast<Object>().toList();
      for (var k = 1; k < last; k++) {
        if (along.contains(k) || metresAB(here, pts[k]) > _alongM) continue;
        // When the furthest yet was reached, for soFar's speed.
        final far = along.whereType<num>().fold<num>(0, math.max);
        if (along.isEmpty || k > far) seen['farAt'] = t;
        along.add(k);
      }
      seen['along'] = along;
    }
  }

  /// How far along ride `leg` you'd got, by what was `seen` of it before it ended: the furthest
  /// stop the location saw you near once seen at its start, or 0 for none, or if getting there was
  /// faster than a bus or a train goes (along the route, by farAt). For a trip ended part-way
  /// (Coins.forPart). In step with the site's RideCheck.soFar (js/rides.js) and the bot's so_far.
  static int soFar(Map leg, Map? seen) {
    final along = (seen?['along'] as List? ?? const []).whereType<num>().map((k) => k.toInt()).toList();
    if (!isRide(leg) || seen?['startAt'] == null || along.isEmpty) return 0;
    final pts = _pts(leg);
    final k = math.min(pts.length - 1, along.reduce(math.max));
    var m = 0.0;
    for (var i = 1; i <= k; i++) {
      m += metresAB(pts[i - 1], pts[i]);
    }
    final ms = ((seen!['farAt'] as num?) ?? When.nowMs()) - (seen['startAt'] as num);
    return ms > 0 && m / 1000 / (ms / 3600000) <= _maxKmh[leg['kind']]! ? k : 0;
  }

  /// Whether the trip should wait before ending on ride `leg`, the last before the trip's end (or
  /// before a walk to it): the location saw you board, and hasn't yet seen you at its last stop
  /// (atEnd), nor has it been `since` (ms) so long past the ride's planned time that no fix is
  /// coming. The clock or a fix a stop short would otherwise end the trip while you're still on the
  /// bus, and the ride with it. In step with the site's RideCheck.holdEnd (js/rides.js) and the bot's
  /// hold_end.
  static bool holdEnd(Map leg, Map? seen, num since) {
    if (!isRide(leg) || seen?['startAt'] == null || seen?['atEnd'] == true || seen?['judged'] == true) return false;
    final planned = (((leg['wait'] as num?) ?? 0) + ((leg['minutes'] as num?) ?? 1)) * 60000;
    return since < planned * _holdShare + _holdSlackMs;
  }

  static ({bool ok, String why}) verdict(Map leg, Map? seen) {
    if (!isRide(leg)) return (ok: false, why: 'not a ride');
    if (seen == null || seen['startAt'] == null) return (ok: false, why: 'never seen at the start');
    if (seen['endAt'] == null) return (ok: false, why: 'never seen at the end');
    final ms = (seen['endAt'] as num) - (seen['startAt'] as num);
    final planned = math.max(1, (leg['minutes'] as num?) ?? 1) * 60000;
    if (ms < planned * _minShare) return (ok: false, why: 'too quick for the ride');
    final pts = _pts(leg);
    final km = metresAB(pts.first, pts.last) / 1000;
    if (km / (ms / 3600000) > _maxKmh[leg['kind']]!) return (ok: false, why: 'faster than it goes');
    final between = pts.length - 2;
    if (leg['kind'] == 'bus' && between >= 2) {
      final need = math.max(1, (between * _alongShare).ceil());
      if (((seen['along'] as List?) ?? const []).length < need) return (ok: false, why: 'not seen along the way');
    }
    return (ok: true, why: '');
  }

  static Map<String, dynamic> record() {
    final v = Store.I.map(key);
    return {
      'lines': Map<String, dynamic>.from(v['lines'] as Map? ?? {}),
      'buses': Map<String, dynamic>.from(v['buses'] as Map? ?? {}),
      'trips': List<Object?>.from(v['trips'] as List? ?? const []),
    };
  }

  static void _keep(Map<String, dynamic> rec) => Store.I.putJson(key, rec);

  static bool _unlock(Map rec) => lines.every((l) => (((rec['lines'] as Map)[l] as Map?)?['n'] as num? ?? 0) >= 1);

  static void _checkUnlock(Map<String, dynamic> rec) {
    Feats.rides(rec);
    if (!Feats.done().contains('lines') && _unlock(rec)) Feats.feat('lines');
  }

  /// Ride `i` of the trip is over: judged once, and kept if it was real.
  ///
  /// `arrived`: the trip ended on it (the last stop of the last part). The location had you aboard and
  /// along it, so an end that came a little early is no reason to call the ride false: the time it
  /// ended is its end, for the checks on how long it took. As the site's done (js/rides.js).
  static bool? done(Map leg, Map<String, dynamic> seen, String tripId, {bool arrived = false}) {
    if (!isRide(leg)) return null;
    if (seen['judged'] == true) return seen['ok'] == true;
    if (arrived && seen['startAt'] != null && seen['endAt'] == null && ((seen['along'] as List?) ?? const []).isNotEmpty) seen['endAt'] = When.nowMs();
    final v = verdict(leg, seen);
    seen['judged'] = true;
    seen['ok'] = v.ok;
    seen['why'] = v.why;
    if (!v.ok) return false;
    final rec = record();
    final now = When.nowMs();
    void bump(Map<String, dynamic> map, String k) {
      final was = map[k] as Map?;
      map[k] = {'n': ((was?['n'] as num?) ?? 0) + 1, 'first': was?['first'] ?? now, 'last': now};
    }

    final trips = rec['trips'] as List<Object?>;
    var entry = trips.whereType<Map>().where((t) => t['id'] == tripId).firstOrNull;
    if (entry == null) {
      entry = {'id': tripId, 'at': now, 'lines': <String>[], 'buses': <String>[]};
      trips.insert(0, entry);
      rec['trips'] = trips.take(_maxTrips).toList();
    }
    final mode = leg['kind'] == 'train' ? 'train' : 'bus';
    final line = mode == 'train' ? lineOf(leg) : '';
    final bus = mode == 'bus' ? busOf(leg) : '';
    if (line.isNotEmpty) {
      bump(rec['lines'] as Map<String, dynamic>, line);
      final l = (entry['lines'] as List).cast<Object>();
      if (!l.contains(line)) entry['lines'] = [...l, line];
    }
    if (bus.isNotEmpty) {
      bump(rec['buses'] as Map<String, dynamic>, bus);
      final b = (entry['buses'] as List).cast<Object>();
      if (!b.contains(bus)) entry['buses'] = [...b, bus];
    }
    _keep(rec);
    Feats.rideDone(leg);
    if (line.isNotEmpty || bus.isNotEmpty) Team.ride?.call({'mode': mode, 'line': line, 'bus': bus, ...Feats.rideMarks(leg)});
    _checkUnlock(rec);
    return true;
  }

  /// Trips from before the checks, as Your trips keeps them: each ride they got through kept.
  static int addPast(List<Map> trips) {
    final rec = record();
    final have = {for (final t in (rec['trips'] as List).whereType<Map>()) t['id']};
    var added = 0;
    void bump(Map<String, dynamic> map, String k, int at) {
      final was = map[k] as Map?;
      map[k] = {
        'n': ((was?['n'] as num?) ?? 0) + 1,
        'first': math.min(((was?['first'] as num?) ?? at).toInt(), at),
        'last': math.max(((was?['last'] as num?) ?? at).toInt(), at),
      };
    }

    for (final trip in trips) {
      if (trip['id'] == null || have.contains(trip['id'])) continue;
      final at = (trip['startedAt'] as num?)?.toInt() ?? When.nowMs();
      final entry = {'id': trip['id'], 'at': at, 'lines': <String>[], 'buses': <String>[], 'past': true};
      for (final leg in (trip['legs'] as List? ?? const []).whereType<Map>()) {
        if (leg['done'] != true) continue;
        if (leg['kind'] == 'train') {
          final line = lineOf(leg);
          if (!lines.contains(line)) continue;
          bump(rec['lines'] as Map<String, dynamic>, line, at);
          if (!(entry['lines'] as List).contains(line)) (entry['lines'] as List).add(line);
          added++;
        } else if (leg['kind'] == 'bus') {
          final bus = '${leg['route'] ?? ''}'.trim().toUpperCase();
          if (!RegExp(r'^\d{1,3}[A-Z]{0,2}$').hasMatch(bus)) continue;
          bump(rec['buses'] as Map<String, dynamic>, bus, at);
          if (!(entry['buses'] as List).contains(bus)) (entry['buses'] as List).add(bus);
          added++;
        }
      }
      if ((entry['lines'] as List).isNotEmpty || (entry['buses'] as List).isNotEmpty) {
        (rec['trips'] as List).add(entry);
        have.add(trip['id']);
      }
    }
    if (added == 0) return 0;
    final sorted = (rec['trips'] as List).whereType<Map>().toList()..sort((a, b) => ((b['at'] as num?) ?? 0).compareTo((a['at'] as num?) ?? 0));
    rec['trips'] = sorted.take(_maxTrips).toList();
    _keep(rec);
    _checkUnlock(rec);
    return added;
  }

  static ({List<String> done, List<String> left}) progress() {
    final rec = record();
    bool ridden(String l) => ((((rec['lines'] as Map)[l] as Map?)?['n'] as num?) ?? 0) >= 1;
    return (done: lines.where(ridden).toList(), left: lines.where((l) => !ridden(l)).toList());
  }
}

/// A team run, if you're in one (features/team/): its rides and trips, from this phone.
class Team {
  Team._();
  static void Function(Map<String, Object?> ride)? ride;
  static void Function(Map<String, Object?> trip)? tripDone;
}

// ---------- feats, eggs and secrets ----------

class Feats {
  Feats._();
  static const toldKey = 'sgbus_eggs_told';
  static const teamFeatsKey = 'sgbus_team_feats';
  static const marksKey = 'sgbus_feat_marks';
  static const phoneKey = 'sgbus_phone_colours_unlocked';
  static const materialKey = 'sgbus_material_unlocked';
  static const firstLast = ['01012', '99189'];
  static const hundred = 100;
  static const endsM = 400.0;
  static const ends = {
    'EW33': [1.340429, 103.636961], // Tuas Link
    'TE1': [1.448646, 103.785519], // Woodlands North
    'NE18': [1.415018, 103.910329], // Punggol Coast
    'CG2': [1.357338, 103.988565], // Changi Airport
  };
  static const featCoins = 100;
  static const loopM = 300.0;
  static const loopAwayM = 1000.0;
  static const longMs = 3 * 3600 * 1000;
  static const ktmM = 400.0;
  static const ktm = {
    'woodlands': [1.442783, 103.769356],
    'cantonment': [1.273115, 103.837028],
    'kingAlbertPark': [1.33566, 103.78416],
  };

  static List<String> get ids => [for (final e in EggsData.all) e.id];
  static Map<String, dynamic> _read(String key) {
    final v = Store.I.map(key);
    if (v.isEmpty && Store.I.get(EggsData.eggsKey) == null && Store.I.get(EggsData.featsKey) == null && Store.I.get(EggsData.unlockedKey) != null) {
      return {'lines': int.tryParse(Store.I.get(EggsData.unlockedKey)!) ?? When.nowMs()};
    }
    return v;
  }

  static List<String> done() => EggsData.feats();
  static List<String> eggs() => EggsData.found();

  /// The day a feat was done, Singapore's, as "2026-11-01", or null.
  static String? doneOn(String id) {
    final at = (_read(EggsData.featsKey)[id] as num?)?.toInt();
    return at == null || at <= 0 ? null : When.sgClock(at).ymd;
  }

  static List<String> told() => [for (final v in Store.I.list(toldKey)) '$v'];
  static void tell(String what) => Store.I.putJson(toldKey, {...told(), what}.toList());

  static bool get coloursUnlocked => Store.I.get(EggsData.unlockedKey) != null;

  static int get prestigeLevel => EggsData.prestige();

  /// Prestige is offered once all nine eggs are found this round.
  static bool get canPrestige => eggs().length >= ids.length;

  static void _keepEver() {
    final ever = Store.I.map(EggsData.everKey);
    final now = _read(EggsData.eggsKey);
    var more = false;
    for (final e in now.entries) {
      if (ever[e.key] == null) {
        ever[e.key] = e.value;
        more = true;
      }
    }
    if (more || Store.I.get(EggsData.everKey) == null) Store.I.putJson(EggsData.everKey, ever);
  }

  /// Prestige: this round's eggs into sgbus_eggs_ever and sgbus_eggs emptied, the level up one, and
  /// a feat not done yet (at random) done as a feat is, or 100 uwuCoins (reason `prestige`) if
  /// every feat is done. Null unless all nine eggs are found. In step with the site's Eggs.prestige.
  static ({int level, String? feat, int coins})? prestige() {
    if (!canPrestige) return null;
    _keepEver();
    Store.I.putJson(EggsData.eggsKey, <String, dynamic>{});
    final level = prestigeLevel + 1;
    Store.I.put(EggsData.prestigeKey, '$level');
    final left = ids.where((id) => !done().contains(id)).toList();
    String? feat;
    var coins = 0;
    if (left.isNotEmpty) {
      feat = left[Coins._rnd.nextInt(left.length)];
      Rewards.I.changed();
      // Told already: the page says it, so no feat window over it (as the site's Eggs.prestige).
      Feats.feat(feat, quiet: true);
    } else {
      coins = featCoins;
      Coins.add(coins, info: {'why': 'prestige', 'level': level});
    }
    Rewards.I.changed();
    return (level: level, feat: feat, coins: coins);
  }

  /// As many secrets unlocked as there are eggs found; the ones unlocked now.
  static List<String> settle() {
    Store.I.put(phoneKey, null);
    Store.I.put(materialKey, null);
    if (Store.I.get(EggsData.everKey) == null && eggs().isNotEmpty) _keepEver();
    if (!coloursUnlocked && EggsData.everFound().isNotEmpty) {
      Store.I.put(EggsData.unlockedKey, '${When.nowMs()}');
      Rewards.I.changed();
      return ['colours'];
    }
    return const [];
  }

  // ---------- sync (kind eggs) ----------

  /// This device's eggs, feats and Prestige, as the one item Sync offers: nothing if it has none.
  static List<Map<String, Object?>> syncList() {
    final item = {
      'level': prestigeLevel,
      'eggs': _read(EggsData.eggsKey),
      'ever': {for (final id in EggsData.everFound()) id: _read(EggsData.eggsKey)[id] ?? Store.I.map(EggsData.everKey)[id]},
      'feats': _read(EggsData.featsKey),
    };
    final any = prestigeLevel > 0 || (item['ever'] as Map).isNotEmpty || (item['feats'] as Map).isNotEmpty;
    return any ? [item] : [];
  }

  /// An item from the other device, checked: known ids with whole-number dates, the level 0 to 999.
  static Map<String, Object?>? syncClean(Map raw) {
    Map<String, int> dates(Object? v) => {
          if (v is Map)
            for (final id in ids)
              if (v[id] is num && (v[id] as num).isFinite && (v[id] as num) > 0) id: (v[id] as num).toInt(),
        };
    final level = raw['level'];
    if (level is! num || !level.isFinite || level < 0 || level > 999) return null;
    final c = {'level': level.toInt(), 'eggs': dates(raw['eggs']), 'ever': dates(raw['ever']), 'feats': dates(raw['feats'])};
    // Every egg found this round is one ever found.
    for (final e in (c['eggs'] as Map<String, int>).entries) {
      (c['ever'] as Map<String, int>).putIfAbsent(e.key, () => e.value);
    }
    return c;
  }

  /// What identifies an item: the same eggs, feats and level are the same item, whatever the dates.
  static String syncKey(Map item) {
    String of(Object? m) => (((m as Map?)?.keys.map((k) => '$k').toList() ?? <String>[])..sort()).join(',');
    return 'eggs:${item['level']}|${of(item['eggs'])}|${of(item['ever'])}|${of(item['feats'])}';
  }

  /// Taking the other device's item: merges, never takes away. `ever` and `feats` together (each
  /// keeping the earlier date; a feat new here is marked done with no 100 uwuCoins, as coins sync
  /// as each device's balance, and isn't said), the level the higher, this round's eggs the higher
  /// level's, or both together on the same level; then what the eggs unlock settles from `ever`.
  /// True if anything changed. In step with the site's js/sync.js, kind eggs.
  static bool mergeSync(Map theirs) {
    final mine = syncList().firstOrNull ?? {'level': 0, 'eggs': <String, dynamic>{}, 'ever': <String, dynamic>{}, 'feats': <String, dynamic>{}};
    Map<String, dynamic> union(Map a, Map b) {
      final out = <String, dynamic>{...a};
      b.forEach((k, v) {
        final was = out[k] as num?;
        out['$k'] = was == null ? v : math.min(was, v as num);
      });
      return out;
    }

    final before = syncKey(mine);
    final myLevel = mine['level'] as int, theirLevel = (theirs['level'] as num).toInt();
    final eggs = theirLevel > myLevel
        ? Map<String, dynamic>.from(theirs['eggs'] as Map)
        : theirLevel == myLevel
            ? union(mine['eggs'] as Map, theirs['eggs'] as Map)
            : Map<String, dynamic>.from(mine['eggs'] as Map);
    final ever = union(union(mine['ever'] as Map, theirs['ever'] as Map), eggs);
    final myFeats = mine['feats'] as Map;
    final feats = union(myFeats, theirs['feats'] as Map);
    final level = math.max(myLevel, theirLevel);
    Store.I.putJson(EggsData.eggsKey, eggs);
    Store.I.putJson(EggsData.everKey, ever);
    Store.I.putJson(EggsData.featsKey, feats);
    if (level > 0) Store.I.put(EggsData.prestigeKey, '$level');
    for (final id in feats.keys) {
      if (!myFeats.containsKey(id)) tell('feat:$id');
    }
    settle().forEach(tell);
    Rewards.I.changed();
    return syncKey({'level': level, 'eggs': eggs, 'ever': ever, 'feats': feats}) != before;
  }

  /// An egg found, by the wheel: what it brought, or null if it was found already this round. One
  /// found in an earlier round (sgbus_eggs_ever) brings nothing new but [Coins.eggGoneCoins]
  /// uwuCoins (reason `eggAgain`), and is `again`.
  static EggGot? found(String id) {
    final def = EggsData.byId(id);
    if (def == null || _read(EggsData.eggsKey)[id] != null) return null;
    _keepEver();
    final again = Store.I.map(EggsData.everKey)[id] != null;
    final now = When.nowMs();
    final all = _read(EggsData.eggsKey)..[id] = now;
    Store.I.putJson(EggsData.eggsKey, all);
    if (again) {
      Coins.add(Coins.eggGoneCoins, info: {'why': 'eggAgain', 'egg': id}, quiet: true);
      Rewards.I.changed();
      return (secrets: const <String>[], preset: null, again: true);
    }
    Store.I.putJson(EggsData.everKey, {...Store.I.map(EggsData.everKey), id: now});
    final secrets = settle();
    secrets.forEach(tell);
    Rewards.I.changed();
    return (secrets: secrets, preset: def.preset, again: false);
  }

  static Map<String, dynamic> teamFeats() => Store.I.map(teamFeatsKey);

  /// When a feat was done, in ms, or 0 (the site's Eggs.featAt).
  static int featAt(String id) => (_read(EggsData.featsKey)[id] as num?)?.toInt() ?? 0;

  static List<String>? _gathered;

  /// A feat done: its coins, and said once.
  static bool feat(String id, {bool quiet = false, String? team}) {
    if (EggsData.byId(id) == null || _read(EggsData.featsKey)[id] != null) return false;
    final all = _read(EggsData.featsKey)..[id] = When.nowMs();
    Store.I.putJson(EggsData.featsKey, all);
    if (team != null) Store.I.putJson(teamFeatsKey, {...teamFeats(), id: {'team': team, 'at': all[id]}});
    if (_gathered != null) {
      _gathered!.add(id);
      tell('feat:$id');
      Coins.add(featCoins, info: {'why': 'feat', 'feat': id, 'past': true}, quiet: true);
      Rewards.I.changed();
      return true;
    }
    if (quiet) tell('feat:$id');
    Coins.add(featCoins, info: {'why': 'feat', 'feat': id, 'team': ?team});
    Rewards.I.changed();
    if (!told().contains('feat:$id')) {
      tell('feat:$id');
      Rewards.I.onFeat?.call(id, team: team);
    }
    return true;
  }

  /// The feats `fn` does, without a window or a coin each, for past trips to say together.
  static List<String> gather(void Function() fn) {
    final got = <String>[];
    _gathered = got;
    try {
      fn();
    } finally {
      _gathered = null;
    }
    return got;
  }

  static int rideCount(Map rec) => [...((rec['lines'] as Map?) ?? {}).values, ...((rec['buses'] as Map?) ?? {}).values]
      .fold<int>(0, (sum, x) => sum + (((x as Map?)?['n'] as num?)?.toInt() ?? 0));

  static void rides(Map rec) {
    for (final id in ['up', 'down']) {
      if (EggsData.byId(id)!.buses!.every((b) => ((((rec['buses'] as Map?)?[b] as Map?)?['n'] as num?) ?? 0) >= 1)) feat(id);
    }
    if (rideCount(rec) >= hundred) feat('hundred');
  }

  static ({Map<String, dynamic> first, Map<String, dynamic> ends}) marks() {
    final v = Store.I.map(marksKey);
    return (first: Map<String, dynamic>.from(v['first'] as Map? ?? {}), ends: Map<String, dynamic>.from(v['ends'] as Map? ?? {}));
  }

  /// What a ride is towards First to last and Ends of the island.
  static Map<String, Object?> rideMarks(Map leg) {
    final first = <String>[];
    String? end;
    if (leg['points'] is List && (leg['points'] as List).length >= 2) {
      if (leg['kind'] == 'bus') {
        final codes = [leg['board'], leg['alight'], (leg['codes'] as List?)?.firstOrNull, (leg['codes'] as List?)?.lastOrNull].whereType<Object>().map((c) => '$c').toList();
        first.addAll(firstLast.where(codes.contains));
      } else if (leg['kind'] == 'train') {
        final p = (leg['points'] as List).last as List;
        final at = [(p[0] as num).toDouble(), (p[1] as num).toDouble()];
        end = ends.entries.where((e) => metresAB(at, e.value) <= endsM).firstOrNull?.key;
      }
    }
    return {'first': first, 'end': end};
  }

  static void rideDone(Map leg) {
    final m = marks();
    final now = When.nowMs();
    var changed = false;
    final got = rideMarks(leg);
    for (final code in (got['first'] as List).cast<String>()) {
      if (m.first[code] == null) {
        m.first[code] = now;
        changed = true;
      }
    }
    final end = got['end'] as String?;
    if (end != null && m.ends[end] == null) {
      m.ends[end] = now;
      changed = true;
    }
    if (changed) Store.I.putJson(marksKey, {'first': m.first, 'ends': m.ends});
    if (firstLast.every((c) => m.first[c] != null)) feat('first');
    if (ends.keys.every((c) => m.ends[c] != null)) feat('ends');
  }

  /// A trip arrived at: the trip feats.
  static void tripDone({required List<double> start, required List<double> end, required int startedAt, List<double>? via, required bool realRide}) {
    if (!realRide) return;
    tripFeats(start, end, When.nowMs() - startedAt, via != null && metresAB(start, via) >= loopAwayM);
    Team.tripDone?.call({'start': start, 'end': end, 'via': via, 'startedAt': startedAt, 'endedAt': When.nowMs()});
  }

  static void tripFeats(List<double> start, List<double> end, int ms, bool away) {
    if (ms >= longMs) feat('long');
    if (away && metresAB(start, end) <= loopM) feat('loop');
    String? near(List<double> p) => ktm.entries.where((e) => metresAB(p, e.value) <= ktmM).firstOrNull?.key;
    final a = near(start), b = near(end);
    if (a != null && b != null && a != b) feat('ktm');
  }

  /// A trip from before uwuCoins, as Your trips keeps it.
  static void pastTrip(Map trip) {
    List<double>? at(Object? p) => p is Map && p['lat'] is num ? [(p['lat'] as num).toDouble(), (p['lng'] as num).toDouble()] : null;
    final start = at(trip['from']), end = at(trip['to']);
    final rides = (trip['legs'] as List? ?? const []).whereType<Map>().where((l) => l['done'] == true && (l['kind'] == 'bus' || l['kind'] == 'train')).toList();
    if (trip['arrived'] != true || rides.isEmpty || start == null || end == null) return;
    final ms = ((trip['endedAt'] as num?) ?? 0).toInt() - ((trip['startedAt'] as num?) ?? 0).toInt();
    tripFeats(start, end, ms, rides.length >= 2);
  }

  static const _partLines = {'NS': 'NSL', 'EW': 'EWL', 'NE': 'NEL', 'CC': 'CCL', 'DT': 'DTL', 'TE': 'TEL', 'BP': 'BPL', 'SK': 'STL', 'PG': 'PTL'};

  /// What a feat is made of, each part ticked or not, for Achievements to open (bug report 864K):
  /// null for a feat that's a single thing (loop, long, ktm), or 100 rides, which has a count
  /// instead. A feat done has every part done, whichever way it was done (the wheel's Prestige does
  /// one for you). In step with the site's partsOf (js/eggs.js).
  static List<({String label, bool done})>? partsOf(String id, bool isDone, Map rec) {
    ({String label, bool done}) part(String label, bool got) => (label: label, done: isDone || got);
    bool ridden(String kind, String k) => ((((rec[kind] as Map?)?[k] as Map?)?['n'] as num?) ?? 0) >= 1;
    if (id == 'lines') return [for (final l in RideCheck.lines) part(Mrt.lineLabel(_partLines[l] ?? '${l}L'), ridden('lines', l))];
    final buses = EggsData.byId(id)?.buses;
    if (buses != null) return [for (final b in buses) part(tr('achievements.bus', 'Bus {n}', {'n': b}), ridden('buses', b))];
    final m = marks();
    if (id == 'first') {
      return [
        for (final c in firstLast)
          part(Stops.nameOf(c).isEmpty ? tr('achievements.stop', 'Stop {code}', {'code': c}) : tr('achievements.stopNamed', '{name} ({code})', {'name': Stops.nameOf(c), 'code': c}), m.first[c] != null)
      ];
    }
    if (id == 'ends') return [for (final c in ends.keys) part(Mrt.stationName(c) ?? c, m.ends[c] != null)];
    return null;
  }

  /// How far along each feat is.
  static List<({String id, String name, String how, bool done, int have, int need, bool egg, String? team, List<({String label, bool done})>? parts})> progress() {
    final rec = RideCheck.record();
    final doneMap = _read(EggsData.featsKey);
    final everMap = EggsData.everFound();
    final m = marks();
    return [
      for (final e in EggsData.all)
        () {
          final isDone = doneMap[e.id] != null;
          var have = isDone ? 1 : 0;
          var need = 1;
          if (e.id == 'lines') {
            need = RideCheck.lines.length;
            have = isDone ? need : RideCheck.progress().done.length;
          } else if (e.buses != null) {
            need = e.buses!.length;
            have = isDone ? need : e.buses!.where((b) => ((((rec['buses'] as Map)[b] as Map?)?['n'] as num?) ?? 0) >= 1).length;
          } else if (e.id == 'hundred') {
            need = hundred;
            have = isDone ? need : math.min(need, rideCount(rec));
          } else if (e.id == 'first') {
            need = firstLast.length;
            have = isDone ? need : firstLast.where((c) => m.first[c] != null).length;
          } else if (e.id == 'ends') {
            need = ends.length;
            have = isDone ? need : ends.keys.where((c) => m.ends[c] != null).length;
          }
          return (
            id: e.id,
            name: e.name(),
            how: isDone ? e.how() : e.goal(),
            done: isDone,
            have: have,
            need: need,
            egg: everMap.contains(e.id),
            team: isDone ? ((teamFeats()[e.id] as Map?)?['team'] as String?) : null,
            parts: partsOf(e.id, isDone, rec),
          );
        }(),
    ];
  }
}

// ---------- uwuCoins ----------

class Coins {
  Coins._();
  static const key = 'sgbus_coins';
  static const shownKey = 'sgbus_coins_shown';
  static const popsKey = 'sgbus_coins_pops';
  // Enough for History (features/coins/coins.dart) to be every coin in and out.
  static const _logMax = 2000;
  static const _finish = 5, _kmPerCoin = 2, _kmCoinsMax = 30, _perChange = 3, _perOperator = 4, _perLine = 2;
  static const spinCost = 75;
  static const eggGoneCoins = 80;
  /// Round the wheel, clockwise from the top: null for the egg.
  static const slots = <int?>[null, 20, 50, 30, 70, 40, 150, 60];
  static const _pastKmh = {'bus': 19.0, 'train': 40.0};

  static Map<String, dynamic> _read() {
    final v = Store.I.map(key);
    return {
      'balance': math.max(0, (v['balance'] as num?)?.toInt() ?? 0),
      'log': List<Object?>.from(v['log'] as List? ?? const []),
      'spins': (v['spins'] as num?)?.toInt() ?? 0,
    };
  }

  static void _write(Map<String, dynamic> v) {
    v['log'] = (v['log'] as List).take(_logMax).toList();
    Store.I.putJson(key, v);
    Rewards.I.changed();
  }

  static int get balance => _read()['balance'] as int;
  static int get spins => _read()['spins'] as int;
  static List<Map> get log => (_read()['log'] as List).whereType<Map>().toList();

  static bool get shown => Store.I.get(shownKey) != 'off';
  static bool get pops => Store.I.get(popsKey) != 'off';
  static set shown(bool on) {
    Store.I.put(shownKey, on ? null : 'off');
    Rewards.I.changed();
  }

  static set pops(bool on) {
    Store.I.put(popsKey, on ? null : 'off');
    Rewards.I.changed();
  }

  static void add(int n, {Map<String, Object?> info = const {}, bool quiet = false}) {
    if (n <= 0) return;
    final v = _read();
    v['balance'] = (v['balance'] as int) + n;
    (v['log'] as List).insert(0, {'at': When.nowMs(), 'n': n, ...info});
    _write(v);
    if (!quiet && shown && pops) Rewards.I.onCoins?.call(n);
  }

  static String _lineOf(Map leg) => RideCheck.lineOf(leg);
  static String _busOp(String? no) => no == null || !BusNet.ready ? '' : (BusNet.serviceInfo(no)?.op ?? '');

  static ({int n, Map<String, int> parts})? _sum(List<Map> rides, double km, Set<String> busOps) {
    final lines = {for (final l in rides.where((l) => l['kind'] == 'train')) _lineOf(l)}..remove('');
    final trainOps = {for (final l in lines) RideCheck.sbsLines.contains(l) ? 'SBS' : 'SMRT'};
    final parts = {
      'finish': _finish,
      'km': math.min(_kmCoinsMax, (km / _kmPerCoin).floor()),
      'changes': _perChange * (rides.length - 1),
      'busOps': _perOperator * busOps.length,
      'trainOps': _perOperator * trainOps.length,
      'lines': _perLine * lines.length,
    };
    return (n: parts.values.fold(0, (a, b) => a + b), parts: parts);
  }

  /// A trip's coins, or null for one without a real ride.
  static ({int n, Map<String, int> parts})? forTrip(List<Map> legs, List<Map?> seen) {
    final rides = legs.where(RideCheck.isRide).toList();
    if (rides.isEmpty || !seen.any((s) => s?['ok'] == true)) return null;
    var m = 0.0;
    for (final leg in rides) {
      final pts = RideCheck._pts(leg);
      for (var i = 1; i < pts.length; i++) {
        m += metresAB(pts[i - 1], pts[i]);
      }
    }
    final busOps = {for (final l in rides.where((l) => l['kind'] == 'bus')) _busOp('${l['service'] ?? l['route']}')}..remove('');
    return _sum(rides, m / 1000, busOps);
  }

  /// A trip ended before getting there (Augy, 5 December 2026): the rides so far, with no finish,
  /// or null for none. Each ride judged real counts in full; the ride you're on (`leg`), if it
  /// isn't, by its distance alone, to the furthest stop the location saw you near on it once you
  /// were seen at its start, unless you got there faster than it goes (RideCheck.soFar). In step with the site's forPart (js/coins.js) and the
  /// bot's for_part (coins.py).
  static ({int n, Map<String, int> parts})? forPart(List<Map> legs, List<Map?> seen, int leg) {
    Map? seenOf(int i) => i >= 0 && i < seen.length ? seen[i] : null;
    double upTo(Map l, int k) {
      final pts = RideCheck._pts(l);
      var m = 0.0;
      for (var i = 1; i <= k && i < pts.length; i++) {
        m += metresAB(pts[i - 1], pts[i]);
      }
      return m;
    }

    final rides = [for (var i = 0; i < legs.length; i++) if (RideCheck.isRide(legs[i]) && seenOf(i)?['ok'] == true) legs[i]];
    var m = rides.fold<double>(0, (sum, l) => sum + upTo(l, RideCheck._pts(l).length - 1));
    final s = seenOf(leg);
    if (leg >= 0 && leg < legs.length && RideCheck.isRide(legs[leg]) && s?['ok'] != true) m += upTo(legs[leg], RideCheck.soFar(legs[leg], s));
    final lines = {for (final l in rides.where((l) => l['kind'] == 'train')) _lineOf(l)}..remove('');
    final trainOps = {for (final l in lines) RideCheck.sbsLines.contains(l) ? 'SBS' : 'SMRT'};
    final busOps = {for (final l in rides.where((l) => l['kind'] == 'bus')) _busOp('${l['service'] ?? l['route']}')}..remove('');
    final parts = <String, int>{
      'km': math.min<int>(_kmCoinsMax, (m / 1000 / _kmPerCoin).floor()),
      'changes': _perChange * math.max<int>(0, rides.length - 1),
      'busOps': _perOperator * busOps.length,
      'trainOps': _perOperator * trainOps.length,
      'lines': _perLine * lines.length,
    };
    final n = parts.values.fold(0, (a, b) => a + b);
    return n > 0 ? (n: n, parts: parts) : null;
  }

  /// A trip from before uwuCoins, as Your trips keeps it.
  static ({int n, Map<String, int> parts})? forPast(Map trip) {
    final rides = (trip['legs'] as List? ?? const []).whereType<Map>().where((l) => l['done'] == true && (l['kind'] == 'bus' || l['kind'] == 'train')).toList();
    if (trip['arrived'] != true || rides.isEmpty) return null;
    final km = rides.fold<double>(0, (sum, l) => sum + (((l['rideMin'] as num?) ?? 0) / 60) * _pastKmh[l['kind']]!);
    final known = rides.where((l) => l['kind'] != 'train' || RideCheck.lines.contains(_lineOf(l))).toList();
    final busOps = {for (final l in rides.where((l) => l['kind'] == 'bus')) (l['op'] as String?) ?? _busOp('${l['route']}')}..remove('');
    return _sum(known, km, busOps);
  }

  static Set<String> tripsPaid() => {for (final e in log) if (e['trip'] is String) e['trip'] as String};

  static void tripDone(String tripId, List<Map> legs, List<Map?> seen, {String? name}) {
    if (tripsPaid().contains(tripId)) return;
    final got = forTrip(legs, seen);
    if (got != null) add(got.n, info: {'why': 'trip', 'trip': tripId, if (name != null && name.isNotEmpty) 'name': name, 'parts': got.parts});
  }

  /// A trip ended before getting there: its rides so far (forPart), once, kept as `early`.
  static void tripPart(String tripId, List<Map> legs, List<Map?> seen, int leg, {String? name}) {
    if (tripsPaid().contains(tripId)) return;
    final got = forPart(legs, seen, leg);
    if (got != null) add(got.n, info: {'why': 'trip', 'trip': tripId, if (name != null && name.isNotEmpty) 'name': name, 'parts': got.parts, 'early': true});
  }

  /// A prize that isn't coins, for History: nothing in or out, but it's what the spin bought.
  static void _prize(Map<String, Object?> info) {
    final v = _read();
    (v['log'] as List).insert(0, {'at': When.nowMs(), 'n': 0, ...info});
    _write(v);
  }

  // ---------- the wheel ----------

  static List<String> eggsLeft() => Feats.ids.where((id) => !Feats.eggs().contains(id)).toList();

  /// A slot as it is now: the egg's coins once every egg's found.
  static int? slotNow(int i) => slots[i] == null && eggsLeft().isEmpty && EventColours.due == null ? eggGoneCoins : slots[i];

  static final _rnd = math.Random();

  /// A spin: the coins taken, a slot picked, and what it won given (`event`: the id of the event
  /// whose colours it won); null without enough coins.
  static ({int index, int? coins, String? egg, EggGot? got, String? event})? spin() {
    final v = _read();
    if ((v['balance'] as int) < spinCost) return null;
    v['balance'] = (v['balance'] as int) - spinCost;
    v['spins'] = (v['spins'] as int) + 1;
    (v['log'] as List).insert(0, {'at': When.nowMs(), 'n': -spinCost, 'why': 'spin'});
    _write(v);
    final index = _rnd.nextInt(slots.length);
    final coins = slotNow(index);
    final ev = coins == null ? EventColours.due : null;
    if (ev != null) {
      ev.claim('wheel');
      _prize({'why': ev.id});
      return (index: index, coins: null, egg: null, got: null, event: ev.id);
    }
    if (coins == null) {
      final left = eggsLeft();
      final egg = left[_rnd.nextInt(left.length)];
      final got = Feats.found(egg);
      if (got?.again == true) return (index: index, coins: eggGoneCoins, egg: egg, got: got, event: null);
      _prize({'why': 'egg', 'egg': egg});
      return (index: index, coins: null, egg: egg, got: got, event: null);
    }
    final w = _read();
    w['balance'] = (w['balance'] as int) + coins;
    (w['log'] as List).insert(0, {'at': When.nowMs(), 'n': coins, 'why': 'wheel'});
    _write(w);
    return (index: index, coins: coins, egg: null, got: null, event: null);
  }

  // ---------- sync, and the Telegram bot's Easter egg links ----------

  static const idKey = 'sgbus_coins_id';

  /// This phone's own id for sync (features/sync/sync.dart, kind coins), as js/coins.js's syncId.
  static String get syncId {
    var id = Store.I.get(idKey);
    if (id == null || id.isEmpty) {
      id = 'a-${_rnd.nextInt(1 << 30).toRadixString(36)}${When.nowMs().toRadixString(36)}';
      Store.I.put(idKey, id);
    }
    return id;
  }

  /// This phone's balance for sync: taking it adds it to the other side's.
  static List<Map<String, Object>> syncList() => balance > 0 ? [{'id': syncId, 'balance': balance}] : [];

  /// An Easter egg link opened here, once it's used up on the server (features/share/shared.dart):
  /// the wheel's egg slot's prize, as js/coins.js's redeemEgg: an event's colours while they're
  /// due, else an egg not found yet, else [eggGoneCoins].
  static ({int? coins, String? egg, EggGot? got, String? event}) eggLinkPrize() {
    final ev = EventColours.due;
    if (ev != null) {
      ev.claim('egglink');
      _prize({'why': ev.id});
      return (coins: null, egg: null, got: null, event: ev.id);
    }
    final left = eggsLeft();
    if (left.isNotEmpty) {
      final egg = left[_rnd.nextInt(left.length)];
      final got = Feats.found(egg);
      if (got?.again == true) return (coins: eggGoneCoins, egg: egg, got: got, event: null);
      _prize({'why': 'egg', 'egg': egg});
      return (coins: null, egg: egg, got: got, event: null);
    }
    add(eggGoneCoins, info: {'why': 'egglink'}, quiet: true);
    return (coins: eggGoneCoins, egg: null, got: null, event: null);
  }

  @visibleForTesting
  static void setBalance(int n) {
    final v = _read()..['balance'] = n;
    _write(v);
  }
}

// ---------- past trips ----------

/// Past trips, for uwuCoins and feats (the site's js/retrofit.js): trips taken before uwuCoins
/// get what they'd have earned, once on this phone (sgbus_retrofit). The WebView app's done mark
/// comes over with the rest, so a phone that had it done there isn't given it twice.
class Retrofit {
  Retrofit._();
  static const doneKey = 'sgbus_retrofit';
  static final ridesSince = DateTime.parse('2026-10-27T00:53:11+08:00').millisecondsSinceEpoch;
  static final coinsSince = DateTime.parse('2026-11-02T00:46:08+08:00').millisecondsSinceEpoch;

  static bool _isRide(Map l) => l['kind'] == 'bus' || l['kind'] == 'train';
  static List<Map> _past() => [
        for (final t in Store.I.list('sgbus_trips').whereType<Map>())
          if (((t['startedAt'] as num?) ?? coinsSince) < coinsSince) t,
      ];
  static bool _boarded(Map t) => (t['legs'] as List? ?? const []).whereType<Map>().any(
      (l) => _isRide(l) && l['done'] == true && (l['waitMeasured'] == true || (l['kind'] == 'bus' && l['rideMeasured'] == true)));
  static List<Map> _unjudged() => _past().where((t) => ((t['startedAt'] as num?) ?? 0) < ridesSince && _boarded(t)).toList();

  static List<({Map trip, int coins})> _owed() {
    final paid = Coins.tripsPaid();
    final judged = {for (final t in (RideCheck.record()['trips'] as List).whereType<Map>()) t['id']};
    return [
      for (final t in _past())
        if (t['arrived'] == true &&
            !paid.contains(t['id']) &&
            (t['legs'] as List? ?? const []).whereType<Map>().any((l) => _isRide(l) && l['done'] == true) &&
            (((t['startedAt'] as num?) ?? 0) < ridesSince ? _boarded(t) : judged.contains(t['id'])))
          (trip: t, coins: Coins.forPast(t)?.n ?? 0),
    ].where((x) => x.coins > 0).toList();
  }

  /// Gives what past trips are owed, once: { trips, coins, feats }, or null if it's been done.
  static ({int trips, int coins, List<String> feats})? run() {
    if (Store.I.get(doneKey) != null) return null;
    final due = _owed();
    final coins = due.fold<int>(0, (s, x) => s + x.coins);
    Store.I.putJson(doneKey, {'at': When.nowMs(), 'trips': due.length, 'coins': coins, 'feats': <String>[]});
    final feats = Feats.gather(() {
      RideCheck.addPast(_unjudged());
      for (final d in due) {
        Feats.pastTrip(d.trip);
      }
    });
    if (coins > 0) Coins.add(coins, info: {'why': 'past', 'trips': due.length}, quiet: true);
    Store.I.putJson(doneKey, {'at': When.nowMs(), 'trips': due.length, 'coins': coins, 'feats': feats});
    return (trips: due.length, coins: coins, feats: feats);
  }
}
