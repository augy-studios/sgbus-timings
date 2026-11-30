// Lifts out of service at MRT and LRT stations, from the site's /api/lifts (LTA's
// FacilitiesMaintenance, main-site/api/_lifts/lta.js): each lift's station codes, its ID and the
// part of the station it serves. Explorer's station cards and dots, Navigate's train rides and the
// Service Alerts screen (which has them in /api/service-alerts) show them. It only warns: ways are
// planned as ever. Offline, nothing: an old list could mislead.
//
// Ported from main-site/js/lifts.js; keep in step with it and telegram-bot/src/lifts.py.
import 'package:flutter/foundation.dart';

import '../api/api.dart';
import '../i18n/i18n.dart';
import 'when.dart';

class Lift {
  const Lift(this.codes, this.station, this.id, this.desc);
  final List<String> codes;
  final String station;
  final String id;
  final String desc;

  static Lift from(Map m) => Lift(
        [for (final c in (m['codes'] as List? ?? const [])) '$c'.toUpperCase()],
        '${m['station'] ?? ''}',
        '${m['id'] ?? ''}',
        '${m['desc'] ?? ''}',
      );

  /// "Exit A street level – concourse (lift B2L01)".
  String get text {
    final what = desc.isNotEmpty ? desc : tr('lifts.aLift', 'A lift');
    return id.isNotEmpty ? tr('lifts.withId', '{what} (lift {id})', {'what': what, 'id': id}) : what;
  }
}

class Lifts {
  Lifts._();

  static const freshMs = 2 * 60 * 1000;
  static const keepMs = 30 * 60 * 1000;

  /// Told whenever a new list comes in.
  static final changes = ValueNotifier<int>(0);
  static int _fetchedAt = 0;
  static List<Lift>? _lifts;
  static Future<void>? _asking;

  /// The list now, asked again once it's [freshMs] old.
  static Future<void> load({bool force = false}) {
    if (!force && _lifts != null && When.nowMs() - _fetchedAt < freshMs) return Future.value();
    return _asking ??= () async {
      try {
        final m = await Api.map('lifts');
        take(m['lifts']);
      } catch (_) {
        // Offline or LTA down: what's kept stands until it's too old.
      } finally {
        _asking = null;
      }
    }();
  }

  /// A list from elsewhere (the Service Alerts screen's /api/service-alerts).
  static void take(Object? lifts) {
    if (lifts is! List) return;
    _lifts = [for (final l in lifts) if (l is Map) Lift.from(l)];
    _fetchedAt = When.nowMs();
    changes.value++;
  }

  /// Every lift out now, or null with no recent list.
  static List<Lift>? get all => _lifts != null && When.nowMs() - _fetchedAt < keepMs ? _lifts : null;

  /// The lifts out at a station, by its codes ("NS24/NE6/CC1").
  static List<Lift> at(String codes) {
    final want = {for (final c in codes.split('/')) if (c.trim().isNotEmpty) c.trim().toUpperCase()};
    return [for (final l in all ?? const <Lift>[]) if (l.codes.any(want.contains)) l];
  }

  static String countText(int n) => n == 1 ? tr('lifts.oneOut', '1 lift out of service') : tr('lifts.manyOut', '{n} lifts out of service', {'n': n});
}
