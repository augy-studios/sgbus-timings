// How crowded MRT and LRT stations are: LTA's platform crowd density now, read every 10 minutes,
// and today's forecast by the half hour, from the site's /api/crowd and /api/crowd-forecast
// (main-site/api/_crowd/lta.js), each line's platforms at a station by that line's code ("CC6").
//
// Used by Explorer's station cards and dots, Navigate's train rides, and the offline planner's
// change to the Dhoby Ghaut shuttle (nav_core.dart, shuttleChange). Crowds change, so nothing older
// than [keepMs] counts as now; the forecast is kept for its day.
//
// Ported from main-site/js/crowd.js; keep in step with it and telegram-bot/src/crowd.py.
import 'dart:async';

import 'package:flutter/foundation.dart';

import '../api/api.dart';
import '../i18n/i18n.dart';
import 'store.dart';
import 'when.dart';

class Crowd {
  Crowd._();

  static const freshMs = 2 * 60 * 1000;
  static const keepMs = 20 * 60 * 1000;
  static const forecastKey = 'sgbus_crowd_forecast';
  static const _sgMs = 8 * 3600 * 1000;
  static const _rank = {'l': 0, 'm': 1, 'h': 2};

  /// Pill fills and their words' colours (WCAG AA), and the map's ring colours: the site's
  /// style.css (.crowdPill) and js/map-engine.js (CROWD_RING).
  static const pillFill = {'l': 0xFF166534, 'm': 0xFFFBBF24, 'h': 0xFFB91C1C};
  static const pillInk = {'l': 0xFFFFFFFF, 'm': 0xFF3D2A00, 'h': 0xFFFFFFFF};
  static const ring = {'l': 0xFF1E9E4A, 'm': 0xFFE0A100, 'h': 0xFFD93025};
  static const cell = {'l': 0xFF22A35A, 'm': 0xFFF0B429, 'h': 0xFFD93025};

  // LTA's lines, and the codes of a ride's route (nav_core.dart) on each.
  static const _lineOf = {
    'CC': 'CCL', 'CE': 'CCL', 'CG': 'CGL', 'DT': 'DTL', 'EW': 'EWL', 'NE': 'NEL', 'NS': 'NSL', 'BP': 'BPL',
    'SE': 'SLRT', 'SW': 'SLRT', 'STC': 'SLRT', 'SK': 'SLRT', 'SKE': 'SLRT', 'SKW': 'SLRT',
    'PE': 'PLRT', 'PW': 'PLRT', 'PTC': 'PLRT', 'PG': 'PLRT', 'PGE': 'PLRT', 'PGW': 'PLRT', 'TE': 'TEL',
  };
  static String? lineOf(String code) => _lineOf[code.toUpperCase().replaceFirst(RegExp(r'\d+[A-Z]?$'), '')];
  static List<String> codesOf(String codes) => [for (final c in codes.split('/')) if (c.trim().isNotEmpty) c.trim().toUpperCase()];

  /// Told whenever new levels come in.
  static final changes = ValueNotifier<int>(0);

  static int _fetchedAt = 0;
  static int? _at;
  static Map<String, String>? _stations;
  static Future<void>? _asking;

  /// For tests: levels as if just read.
  @visibleForTesting
  static void debugSet(Map<String, String>? stations, {int? at}) {
    _stations = stations;
    _at = at ?? When.nowMs();
    _fetchedAt = When.nowMs();
    changes.value++;
  }

  /// The levels now, asked again once they're [freshMs] old.
  static Future<void> load({bool force = false}) {
    if (!force && _stations != null && When.nowMs() - _fetchedAt < freshMs) return Future.value();
    return _asking ??= () async {
      try {
        final m = await Api.map('crowd');
        final s = m['stations'];
        if (s is Map) {
          _stations = {for (final e in s.entries) '${e.key}'.toUpperCase(): '${e.value}'};
          _at = (m['at'] as num?)?.toInt();
          _fetchedAt = When.nowMs();
          changes.value++;
        }
      } catch (_) {
        // Offline or LTA down: what's kept stands until it's too old (fresh).
      } finally {
        _asking = null;
      }
    }();
  }

  /// The levels now, {'CC6': 'l', ...}, if recent enough to go by; null if not.
  static Map<String, String>? fresh() {
    final s = _stations;
    if (s == null) return null;
    final at = _at ?? _fetchedAt;
    final seen = at > _fetchedAt - freshMs ? at : _fetchedAt - freshMs;
    return When.nowMs() - seen < keepMs ? s : null;
  }

  /// The time LTA read them, or null.
  static int? get at => fresh() == null ? null : _at;

  static String? level(String code) => fresh()?[code.toUpperCase()];

  /// A station's busiest line now, by its codes ("CC10/DT26"): for its dot's ring.
  static String? busiest(String codes) {
    String? best;
    for (final c in codesOf(codes)) {
      final l = level(c);
      if (l != null && (best == null || _rank[l]! > _rank[best]!)) best = l;
    }
    return best;
  }

  static String levelText(String? l) => switch (l) {
        'l' => tr('crowd.low', 'Low'),
        'm' => tr('crowd.moderate', 'Moderate'),
        'h' => tr('crowd.high', 'High'),
        _ => tr('crowd.none', 'No reading'),
      };

  /// A station on a ride, its code on the ride's line: "CC10/DT26" on the CC Line is CC10.
  static String? codeOn(String stationCodes, String route) {
    final line = lineOf(route);
    for (final c in codesOf(stationCodes)) {
      if (lineOf(c) == line) return c;
    }
    return null;
  }

  static String _today() => DateTime.fromMillisecondsSinceEpoch(When.nowMs() + _sgMs, isUtc: true).toIso8601String().substring(0, 10);

  /// Today's forecast for these codes, {'CC6': 'lllm…'}: 48 half hours from midnight.
  static Future<Map<String, String>> forecast(String codes) async {
    final want = codesOf(codes).where((c) => lineOf(c) != null).toList();
    final day = _today();
    final kept = Store.I.map(forecastKey);
    final stations = kept['day'] == day ? Map<String, dynamic>.from(kept['stations'] as Map? ?? const {}) : <String, dynamic>{};
    final missing = want.where((c) => stations[c] == null).toList();
    if (missing.isNotEmpty) {
      try {
        final got = await Api.map('crowd-forecast', query: {'codes': missing.join(',')});
        if (got['day'] == day && got['stations'] is Map) {
          stations.addAll(Map<String, dynamic>.from(got['stations'] as Map));
          Store.I.putJson(forecastKey, {'day': day, 'stations': stations});
        }
      } catch (_) {
        // Offline: none.
      }
    }
    return {for (final c in want) if (stations[c] is String) c: stations[c] as String};
  }

  /// The half hour it is now (0 to 47), for the forecast strip.
  static int nowSlot() {
    final d = DateTime.fromMillisecondsSinceEpoch(When.nowMs() + _sgMs, isUtc: true);
    return d.hour * 2 + (d.minute >= 30 ? 1 : 0);
  }

  /// The strip's words for a screen reader: when it's busiest, or that it isn't crowded.
  static String forecastLabel(String slots) {
    final i = slots.indexOf('h');
    if (i < 0) return tr('crowd.forecastQuiet', 'Today’s forecast: not crowded at any time');
    final time = '${(i ~/ 2).toString().padLeft(2, '0')}:${i.isOdd ? '30' : '00'}';
    return tr('crowd.forecastBusy', 'Today’s forecast: busiest around {time}', {'time': time});
  }
}
