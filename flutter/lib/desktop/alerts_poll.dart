// Service Alerts on the desktop (desktop-features-spec §7), as the site's js/alerts.js does them in
// the Electron app: there's no push to a computer, so while the app runs (open or in the tray) it
// checks every minute by the server's own rules (main-site/api/_push/alerts.js: diffTrain,
// diffTraffic, updateFor), and shows one notification for each kind that changed (trains, buses,
// roads, lifts, newsfeed), as a phone's categories do (docs/alerts-buses-spec.md §4):
//
// - the first look only notes how things are, so starting the app never repeats old news;
// - after that, a train update when anything about the trains changes, taken over the alerts
//   without their bus messages ("disruptions": only while one's on, and as it clears); each bus
//   message whose words weren't in the feed at the last look (Bus alerts "all"); and each traffic
//   incident not seen in the last six hours ("disruptions": only those that can block a bus);
// - the newsfeed: what's new since the last look, all of it or only LTA's and the service changes;
// - Station lifts (diffLifts): each lift gone out of service or back since the last look, every one
//   ("all") or only those at your favourite navs' stations ("mine", Alerts.liftStations).
//
// Changing the choice in the Service Alerts screen starts afresh at once, as the site's
// desktopWatch does. The disruptions bar on the main window is updated from the same check.
// test/desktop/alerts_poll_test.dart checks the rules.
import 'dart:async';
import 'dart:convert';

import '../api/api.dart';
import '../data/lifts.dart';
import '../data/store.dart';
import '../features/alerts/alerts.dart';
import '../i18n/i18n.dart';
import 'notify.dart';

/// Checks Service Alerts and the newsfeed every minute and shows what's new as notifications.
class AlertsPoll {
  AlertsPoll._();

  /// How often it looks, as the site's DESKTOP_POLL_MS.
  static const every = Duration(minutes: 1);

  /// An incident LTA drops and lists again inside this time isn't announced twice.
  static const seenFor = Duration(hours: 6);

  static Timer? _timer;
  static StreamSubscription<String>? _choiceWatch;
  static Timer? _choiceSoon;

  // How things were at the last look; null until the first.
  static ({String key, bool disrupted})? _train;
  static Set<String>? _busSeen;
  static Map<String, int>? _seen;
  static Set<String>? _news;
  static Map<String, Map>? _lifts;
  static String? _modesKey;

  /// Goes up each time the person's choice changes, so a look that started before the change
  /// drops its answer when it comes back (the site's `desktop !== d`).
  static int _round = 0;

  /// Starts looking: now, every minute after, and at once whenever the person changes what they
  /// want to hear about. Also tells the Service Alerts screen there's no push server to sign up to.
  static void start() {
    Alerts.polled = true;
    _timer ??= Timer.periodic(every, (_) => poll());
    _choiceWatch ??= Store.I.changes.where((k) => k == Alerts.modesKey || k == Alerts.modeKey).listen((_) => _choiceChanged());
    poll();
  }

  /// The choice in the Service Alerts screen changed: look again now and count the minute from
  /// here, as the site does. Saving a choice writes two keys, so the two changes become one look.
  static void _choiceChanged() {
    // A look already on its way was for the old choice: its answer is dropped.
    _round++;
    _choiceSoon?.cancel();
    _choiceSoon = Timer(Duration.zero, () {
      _timer?.cancel();
      _timer = Timer.periodic(every, (_) => poll());
      poll();
    });
  }

  /// The newsfeed's rules, as the site's CHANGES_RE and NOT_CHANGES_RE: a notice whose title
  /// says a service changes, and doesn't say it's about fares, awards, jobs and the like.
  static final changes = RegExp(r'divers|clos|skip|servic|stop|route|berth|shuttle|disrupt|extend|extension|operating hours|last (bus|train)|relocat|amend|adjust|new (bus|short|peak|service)|interchange|terminal', caseSensitive: false);
  static final notChanges = RegExp(r'fare|award|recruit|career|contract|campaign|trial|winner|appoint', caseSensitive: false);

  /// One look: fetches the service alerts (whenever any kind is on, so the disruptions bar stays
  /// current) and the newsfeed (when it's on), and shows a notification for anything new.
  static Future<void> poll() async {
    final modes = Alerts.modes();
    _startAfreshIfChanged(modes);
    if (!Alerts.anyOn(modes)) return;
    final round = _round;
    final data = await _serviceAlerts();
    if (round != _round) return;
    if (data != null) {
      final out = check(data, modes, DateTime.now().millisecondsSinceEpoch);
      for (final n in out) {
        await DeskNotify.show(title: n.title, body: n.body, url: '/#alerts');
      }
      final train = data['train'];
      if (train is Map) Alerts.bar.value = Alerts.disruptionText(train);
    }
    // The newsfeed comes from its own address, so it's looked at even if the alerts didn't load.
    final newsMode = modes['newsfeed'] ?? 'off';
    if (newsMode != 'off') await _newsfeed(newsMode, round);
  }

  /// A different choice from last time forgets everything seen, so the next look only notes how
  /// things are again.
  static void _startAfreshIfChanged(Map<String, String> modes) {
    final key = jsonEncode(modes);
    if (key == _modesKey) return;
    _modesKey = key;
    _round++;
    _train = null;
    _busSeen = null;
    _seen = null;
    _news = null;
    _lifts = null;
  }

  /// The site's /api/service-alerts answer, or null offline.
  static Future<Map<String, dynamic>?> _serviceAlerts() async {
    try {
      return await Api.map('service-alerts');
    } catch (_) {
      return null;
    }
  }

  /// What to say for this look: one notification for each kind that has news, in the order trains,
  /// buses, roads, lifts. Notes what's been seen for next time.
  static List<({String kind, String title, String body})> check(Map<String, dynamic> data, Map<String, String> modes, int now, {List<String>? liftStations}) {
    final train = data['train'];
    final traffic = data['traffic'];
    final lifts = data['lifts'];
    final trainNews = train is Map ? _trainNews(Alerts.railValue(train) as Map, modes['train']) : null;
    // A choice from before Buses has none: on if the trains were (the same default as Alerts.modes).
    final busMode = modes['buses'] ?? (modes['train'] == 'off' ? 'off' : 'all');
    final busNews = train is Map ? _busNews(Alerts.busMessages(train), busMode) : null;
    final trafficNews = traffic is List ? _trafficNews(traffic, modes['traffic'], now) : null;
    final liftNews = lifts is List ? _liftNews(lifts, modes['lifts'], liftStations ?? (modes['lifts'] == 'mine' ? Alerts.liftStations() : const [])) : null;
    return [
      if (trainNews != null) (kind: 'trains', title: trainNews.$1, body: trainNews.$2),
      if (busNews != null) (kind: 'buses', title: busNews.$1, body: busNews.$2),
      if (trafficNews != null) (kind: 'roads', title: trafficNews.$1, body: trafficNews.$2),
      if (liftNews != null) (kind: 'lifts', title: liftNews.$1, body: liftNews.$2),
    ];
  }

  /// The buses' part of a look, as the server's: (title, body) for each bus message whose words
  /// weren't in the feed at the last look, up to three told and the rest counted. Notes the
  /// messages now, for the next look.
  static (String, String)? _busNews(List<Map> messages, String? mode) {
    final now = {for (final m in messages) '${m['Content'] ?? ''}'.trim()}..remove('');
    final was = _busSeen;
    _busSeen = now;
    if (was == null || mode != 'all') return null;
    final fresh = now.where((c) => !was.contains(c)).toList();
    if (fresh.isEmpty) return null;
    final more = fresh.length - 3;
    final body = [
      ...fresh.take(3),
      if (more == 1) tr('alerts.moreBusUpdate', 'And 1 more bus update.') else if (more > 1) tr('alerts.moreBusUpdates', 'And {n} more bus updates.', {'n': more}),
    ].join('\n');
    return (fresh.length == 1 ? tr('alerts.busDiversion', 'Bus diversion') : tr('alerts.busUpdates', '{n} bus updates', {'n': fresh.length}), body);
  }

  /// The lifts' part of a look, as the server's diffLifts and notificationFor: (title, body) for each
  /// lift gone out of service or back since the last look that [mode] wants to hear, up to three told
  /// and the rest counted. Notes the lifts out now, for the next look.
  static (String, String)? _liftNews(List lifts, String? mode, List<String> stations) {
    String key(Map l) => '${(l['codes'] as List? ?? const []).join('/')}|${l['id'] ?? ''}|${l['desc'] ?? ''}';
    final now = {for (final l in lifts.whereType<Map>()) key(l): l};
    final was = _lifts;
    _lifts = now;
    if (was == null || (mode != 'all' && mode != 'mine')) return null;
    final mine = stations.toSet();
    bool wanted(Map l) => mode == 'all' || (l['codes'] as List? ?? const []).any((c) => mine.contains('$c'));
    final out = [for (final e in now.entries) if (!was.containsKey(e.key) && wanted(e.value)) Lift.from(e.value)];
    final back = [for (final e in was.entries) if (!now.containsKey(e.key) && wanted(e.value)) Lift.from(e.value)];
    if (out.isEmpty && back.isEmpty) return null;
    final lines = [
      for (final l in out) tr('alerts.liftOut', 'Lift out of service at {stn}: {lift}.', {'stn': l.station, 'lift': l.text}),
      for (final l in back) tr('alerts.liftBack', 'Lift working again at {stn}: {lift}.', {'stn': l.station, 'lift': l.text}),
    ];
    final body = [
      ...lines.take(3),
      if (lines.length > 3) tr('alerts.moreLiftChanges', 'And {n} more lift changes.', {'n': lines.length - 3}),
    ].join('\n');
    final title = back.isEmpty
        ? (out.length == 1 ? tr('alerts.liftOutTitle', 'Lift out of service') : Lifts.countText(out.length))
        : out.isEmpty
            ? (back.length == 1 ? tr('alerts.liftBackTitle', 'Lift working again') : tr('alerts.liftsBackTitle', '{n} lifts working again', {'n': back.length}))
            : tr('lifts.title', 'Station lifts');
    return (title, body);
  }

  /// The trains' part of a look: (title, body) when something about them changed and [mode]
  /// wants to hear it. Notes how they are now, for the next look.
  static (String, String)? _trainNews(Map train, String? mode) {
    // As the site's Number(Status) || 1: missing, unreadable or 0 all count as 1, running normally.
    var status = train['Status'] is num ? (train['Status'] as num).toInt() : int.tryParse('${train['Status']}') ?? 1;
    if (status == 0) status = 1;
    final segments = train['AffectedSegments'] is List ? train['AffectedSegments'] as List : const [];
    final key = jsonEncode([status, segments, train['Message'] ?? []]);
    final disrupted = status > 1 || segments.isNotEmpty;
    final was = _train;
    _train = (key: key, disrupted: disrupted);
    if (was == null || was.key == key) return null;
    // "Disruptions" hears a change while a disruption is on either side of it, so it hears when
    // one clears too.
    final wanted = mode == 'all' || (mode == 'disruptions' && (disrupted || was.disrupted));
    if (!wanted) return null;
    return (
      disrupted ? tr('alerts.trainDisruption', 'Train disruption') : tr('alerts.trainUpdate', 'Train service update'),
      Alerts.disruptionText(train) ?? tr('alerts.trainsOkAgain', 'All train services are running normally again.'),
    );
  }

  /// The traffic's part of a look: (title, body) for incidents not seen in the last [seenFor]
  /// that [mode] wants to hear, the first one in full and the rest counted. Notes every incident
  /// listed now, for the next look.
  static (String, String)? _trafficNews(List traffic, String? mode, int now) {
    final first = _seen == null;
    final seen = {
      for (final e in (_seen ?? const <String, int>{}).entries)
        if (now - e.value < seenFor.inMilliseconds) e.key: e.value,
    };
    final fresh = <Map>[];
    for (final i in traffic.whereType<Map>()) {
      final k = '${i['type']}|${i['message']}';
      if (!first && !seen.containsKey(k)) fresh.add(i);
      seen[k] = now;
    }
    _seen = seen;
    final heard = switch (mode) {
      'all' => fresh,
      'disruptions' => fresh.where((i) => Alerts.blocking.contains('${i['type']}'.trim().toLowerCase())).toList(),
      _ => const <Map>[],
    };
    if (heard.isEmpty) return null;
    final more = switch (heard.length) {
      1 => '',
      2 => '\n${tr('alerts.oneMoreIncident', 'And 1 more traffic incident.')}',
      _ => '\n${tr('alerts.moreIncidents', 'And {n} more traffic incidents.', {'n': heard.length - 1})}',
    };
    final title = heard.length == 1
        ? tr('alerts.newIncident', 'New {type}', {'type': '${heard.first['type']}'.toLowerCase()})
        : tr('alerts.newIncidents', '{n} new traffic incidents', {'n': heard.length});
    return (title, '${heard.first['message']}$more');
  }

  /// Fetches the newsfeed and shows what's new in it. [round] drops the answer if the person's
  /// choice changed while it was fetching.
  static Future<void> _newsfeed(String mode, int round) async {
    Map<String, dynamic>? data;
    try {
      data = await Alerts.loadNotices(fresh: true);
    } catch (_) {
      return;
    }
    if (data == null || round != _round) return;
    final out = news(data, mode);
    if (out != null) await DeskNotify.show(title: out.$1, body: out.$2, url: '/#alerts');
  }

  /// The newsfeed's notification for this look, if anything new is worth it: (title, body) with
  /// up to three titles. The first look only notes what's there. [mode] "all" hears every new
  /// notice; otherwise only LTA's own and those about a service changing.
  static (String, String)? news(Map<String, dynamic> data, String mode) {
    final items = ((data['items'] as List?) ?? const []).whereType<Map>().toList();
    final ids = {for (final n in items) '${n['id']}'};
    final fresh = _news == null ? const <Map>[] : items.where((n) => !_news!.contains('${n['id']}')).toList();
    _news = ids;
    final heard = mode == 'all' ? fresh : fresh.where(_aboutAChange).toList();
    if (heard.isEmpty) return null;
    final sources = (data['sources'] as Map?) ?? const {};
    String from(Map n) => n['source'] == 'lta' ? 'LTA' : '${sources[n['source']] ?? n['source']}';
    final title = heard.length == 1 ? tr('alerts.newsFrom', 'Newsfeed: {from}', {'from': from(heard.first)}) : tr('alerts.newsMany', 'Newsfeed: {n} new notices', {'n': heard.length});
    final lines = [for (final n in heard.take(3)) heard.length == 1 ? '${n['title']}' : '${from(n)}: ${n['title']}'];
    return (title, lines.join('\n'));
  }

  /// Whether a notice is worth hearing in "disruptions" mode: LTA's own, or one whose title says
  /// a service changes.
  static bool _aboutAChange(Map n) => n['source'] == 'lta' || (changes.hasMatch('${n['title']}') && !notChanges.hasMatch('${n['title']}'));

  /// For tests: stop looking, and forget what's been seen.
  static void reset() {
    _timer?.cancel();
    _timer = null;
    _choiceWatch?.cancel();
    _choiceWatch = null;
    _choiceSoon?.cancel();
    _choiceSoon = null;
    _train = null;
    _busSeen = null;
    _lifts = null;
    _seen = null;
    _news = null;
    _modesKey = null;
  }
}
