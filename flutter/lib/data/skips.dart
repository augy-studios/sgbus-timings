// Bus stops being skipped now: LTA's bus messages say which buses are diverted and which stops they
// miss. The site reads them (busSkips, main-site/api/_push/alerts.js) and its /api/service-alerts
// gives them as `skips`. Explorer's dots and stop cards, a stop's timings, the Service Alerts screen
// and a trip (trip_watch.dart, skipWord) show them; Navigate has none of its own, as the site's planner
// leaves the skipped stops out. Offline, nothing: an old list could mislead. See
// docs/skipped-stops-spec.md.
//
// Ported from main-site/js/skips.js; keep in step with it.
import 'package:flutter/foundation.dart';

import '../api/api.dart';
import '../i18n/i18n.dart';
import 'network.dart';
import 'when.dart';

/// One of LTA's messages: its words, the buses diverted and the stops they skip.
typedef Skip = ({String text, List<String> services, List<String> stops});

class Skips {
  Skips._();

  static const freshMs = 2 * 60 * 1000;
  static const keepMs = 30 * 60 * 1000;

  /// Told whenever the list changes.
  static final changes = ValueNotifier<int>(0);
  static int _fetchedAt = 0;
  static List<Skip>? _skips;
  static Future<void>? _asking;

  /// The list now, asked again once it's [freshMs] old.
  static Future<void> load({bool force = false}) {
    if (!force && _skips != null && When.nowMs() - _fetchedAt < freshMs) return Future.value();
    return _asking ??= () async {
      try {
        take((await Api.map('service-alerts'))['skips']);
      } catch (_) {
        // Offline or LTA down: what's kept stands until it's too old.
      } finally {
        _asking = null;
      }
    }();
  }

  /// A list from elsewhere (the Service Alerts screen asks /api/service-alerts too). Anything else
  /// (LTA down, a site from before this) leaves what's here.
  static void take(Object? skips) {
    if (skips is! List) return;
    List<String> words(Object? v) => [for (final x in (v as List? ?? const [])) '$x'];
    String key(List<Skip>? l) => l == null ? '' : l.map((s) => '${s.text}|${s.services.join(',')}|${s.stops.join(',')}').join('\n');
    final was = key(all);
    _skips = [
      for (final s in skips)
        if (s is Map) (text: '${s['text'] ?? ''}', services: words(s['services']), stops: words(s['stops'])),
    ];
    _fetchedAt = When.nowMs();
    if (key(_skips) != was) changes.value++;
  }

  /// Every message with stops skipped now, or null with no recent list.
  static List<Skip>? get all => _skips != null && When.nowMs() - _fetchedAt < keepMs ? _skips : null;

  /// Whether some bus is skipping this stop now.
  static bool stop(String code) => (all ?? const <Skip>[]).any((s) => s.stops.contains(code));

  /// The buses skipping a stop now, in order: those that call there, as a message lists its buses and
  /// its stops together. All of the message's if none is known to.
  static List<String> at(String code) {
    final said = {for (final s in all ?? const <Skip>[]) if (s.stops.contains(code)) ...s.services}.toList();
    if (said.isEmpty || !BusNet.ready) return said;
    final here = {for (final no in BusNet.servicesAtStop(code)) no.toUpperCase()};
    final some = [for (final no in said) if (here.contains(no.toUpperCase())) no];
    return some.isEmpty ? said : some;
  }

  /// Whether [service] is skipping any of these stops now.
  static bool hit(String? service, Iterable<String?> codes) =>
      service != null && (all ?? const <Skip>[]).any((s) => s.services.any((x) => x.toUpperCase() == service.toUpperCase()) && codes.any(s.stops.contains));

  static String sentence(List<String> services) => services.length == 1
      ? tr('alerts.skipsOne', '{list} skips this stop', {'list': services.first})
      : tr('alerts.skipsMany', '{list} skip this stop', {'list': services.join(', ')});

  /// A stop's note for its timings, (bold, text) as the newsfeed's (AppNotes): which buses, then LTA's
  /// message without the time it starts with, "30/12/2026 18:45-".
  static List<(String, String)> stopNotes(String code) {
    final services = at(code);
    if (services.isEmpty) return const [];
    final why = [
      for (final s in all!)
        if (s.stops.contains(code)) s.text.replaceFirst(RegExp(r'^\s*\d{1,2}/\d{1,2}/\d{4}\s+\d{1,2}:\d{2}\s*[-–]?\s*'), ''),
    ];
    return [(tr('skips.now', 'Now:'), '${sentence(services)}. ${why.join(' ')}')];
  }
}
