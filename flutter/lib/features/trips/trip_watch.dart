// What the Get Off Alert keeps an eye on while a trip runs (the site's js/trip.js), each on the
// trip's tick, saying so on the bar and the trip's screen:
//
//   Get ready to board  while you wait for a bus leg's bus, its live timing at your stop, every
//                       30 s (15 s once it's within 3 min); about a minute away, you're told once,
//                       a notification and a buzz.
//   Last bus soon       each bus leg still to board, once a minute: down to its last three buses,
//                       due before you'd get there, or gone. One you'll miss has the trip find
//                       another way to where it ends without that bus, from where the last ride
//                       before it ends if there's one, and switch to it by itself, with Undo. With
//                       none, it says so, with Navigate from here or See all ways.
//   Last train soon     each train ride still to board, with it, by its station's train times
//                       (data/trains.dart): the one you'd catch among the day's last three to where
//                       you get off, the last one leaving before you'd be on the platform, or gone.
//                       A lost one finds another way, as a lost last bus does.
//   A stop skipped      with the last buses, each bus leg ahead against the stops LTA says diverted
//                       buses are skipping (data/skips.dart): where you'd get on or off, it says so
//                       and finds another way, on the bus already from the last stop before yours it
//                       still serves; only suggested, as a diversion can end before you're there.
//                       Only stops you'd ride past: it may take longer.
//   Traffic             every 5 minutes, each bus leg still ahead, by LTA's live speeds: one
//                       slowed by 2 min or more, or with an incident, says so; tapped, the live
//                       map shows its road.
//   A faster way        every 3 minutes, planned again from where you are, or from the next stop on
//                       a ride, with its first bus by its live timing; one that gets you in at least
//                       5 min and 15% sooner is suggested, walking or cycling the rest too, and says
//                       why: Reroute takes it, Keep my way puts it away for a while.
//   The server          the trip sent to /api/push/trips/<device>, at the start, at each change
//                       and as the app goes into the background, so it follows the bus from LTA's
//                       live positions and pushes the alert itself; its answer says how far it's
//                       got. A push that arrives here (tripPush) is taken as an alert given.
//   MyICA               a trip to Tuas or Woodlands Checkpoint has its button, for ICA's app
//                       (on a phone: the desktop app keeps the note, without the button).
import 'dart:async';
import 'dart:convert';
import 'dart:math' as math;

import 'package:material_ui/material_ui.dart';
import 'package:flutter/services.dart';
import 'package:http/http.dart' as http;

import '../../api/api.dart';
import '../../app/nav.dart';
import '../../data/arrivals.dart';
import '../../data/network.dart';
import '../../data/skips.dart';
import '../../data/stops.dart';
import '../../data/store.dart';
import '../../data/trains.dart';
import '../../data/when.dart';
import '../../i18n/i18n.dart';
import '../../native/native_bridge.dart';
import '../alerts/alerts.dart';
import '../map/live_map.dart';
import '../nav/nav_page.dart';
import '../timings/stop_screen.dart' show StopScreen;
import 'trip.dart';
import 'trip_timeline.dart' show busesAt;

class TripNote {
  const TripNote(this.text, {this.tone = 'info', this.action, this.onAction, this.second, this.onSecond, this.onTap});
  final String text;
  final String tone; // info, warn, error
  final String? action;
  final VoidCallback? onAction;
  final String? second;
  final VoidCallback? onSecond;
  final VoidCallback? onTap;
}

/// What's said of a ride ahead: `gone`, `miss` or `soon` of its last bus or train, `skip` of a stop
/// you'd get on (`board`) or off (`alight`) at being skipped, or `detour` of ones on the way.
typedef TripWord = ({String kind, String text, String? at});

class TripWatch extends ChangeNotifier with WidgetsBindingObserver {
  TripWatch._();
  static final TripWatch I = TripWatch._();

  static const _boardEvery = 30000, _boardNearEvery = 15000, _boardNear = 3 * 60000, _boardMs = 75000, _boardGone = -30000;
  static const _lastEvery = 60000, _lastMin = 30;
  static const _trafficEvery = 5 * 60000, _trafficSay = 2;
  static const _fasterEvery = 3 * 60000, _fasterMin = 5, _fasterShare = 0.15, _keepFor = 15 * 60000;
  static const _liveSync = 60000;

  Timer? _tick;
  String? _tripId;
  int _boardAt = 0, _lastAt = 0, _trafficAt = 0, _fasterAt = 0, _syncedAt = 0;
  int? _boardEta;
  // Your bus's next three times at the stop as last heard, for mineText: when, and for which part.
  List<int> _boardEtas = const [];
  // The other buses you could take from that stop, as last heard: those that also go straight
  // there, and while Change here's ways are open, each way's first bus from it. Each one's next.
  Map<String, int> _alsoEtas = const {};
  int _boardHeardAt = 0, _boardHeardLeg = -1;
  final Map<int, TripWord> _lastHeard = {};
  // What each part's been told of, by its index: "0" for its last bus, "0:skip" and "0:detour" for a
  // stop being skipped.
  final Set<String> _lastWarned = {};
  final Map<int, Map> _traffic = {};
  final Set<int> readied = {};
  String? boardText;
  Map<String, Object?>? _push;

  void start() {
    WidgetsBinding.instance.addObserver(this);
    Trip.I.addListener(_changed);
    AppNav.register('tripPush', (a) => _pushed('${a['type']}', '${a['tripId']}', (a['leg'] as num?)?.toInt(), '${a['text'] ?? ''}'));
    _changed();
  }

  int _lastLeg = -1;
  // When "On the 228?" was last buzzed for (Trip.boardAskAt).
  int _askBuzzed = 0;
  void _changed() {
    final t = Trip.I;
    // "On the 228?": a buzz as it's asked; the trip's notification says it, with Not this one.
    if (t.asking && _askBuzzed != t.boardAskAt) {
      _askBuzzed = t.boardAskAt;
      if (Native.has('trip')) {
        Native.call('Trip', 'buzz', {'what': 'board'}).catchError((_) => null);
      } else {
        HapticFeedback.heavyImpact();
      }
    }
    if (!t.active) {
      if (_tripId != null) _unsync();
      _tick?.cancel();
      _tick = null;
      _tripId = null;
      _reset();
      notifyListeners();
      return;
    }
    if (_tripId != t.id) {
      _tripId = t.id;
      _reset();
      _tick?.cancel();
      _tick = Timer.periodic(const Duration(seconds: 15), (_) => _onTick());
      _lastLeg = t.leg;
      _sync();
      _onTick();
    } else if (_lastLeg != t.leg) {
      _lastLeg = t.leg;
      boardText = null;
      _boardEta = null;
      _boardEtas = const [];
      _alsoEtas = const {};
      _sync();
    }
    notifyListeners();
  }

  void _reset() {
    _boardAt = _lastAt = _trafficAt = _fasterAt = _syncedAt = 0;
    _boardEta = null;
    _boardEtas = const [];
    _alsoEtas = const {};
    _boardHeardLeg = -1;
    _lastHeard.clear();
    _lastWarned.clear();
    _traffic.clear();
    _faster = null;
    _fasterKept = null;
    _fasterSaid = null;
    _another = null;
    _keptWay = null;
    _switchKey = null;
    readied.clear();
    boardText = null;
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (Trip.I.active && (state == AppLifecycleState.paused || state == AppLifecycleState.resumed)) _sync();
  }

  @visibleForTesting
  Future<void> tick() => _onTick();

  Future<void> _onTick() async {
    final t = Trip.I;
    if (!t.active) return;
    await Future.wait([_watchBoard(), _watchLastBus(), _watchTraffic(), _watchFaster()]);
    if (t.lastFixAt > 0 && When.nowMs() - t.lastFixAt < 60000 && When.nowMs() - _syncedAt >= _liveSync) _sync();
    notifyListeners();
  }

  // ---------- get ready to board ----------

  bool get _waiting {
    final t = Trip.I;
    final l = t.current;
    return l != null && l.kind == 'bus' && l.service != null && l.board != null && !t.boarded && !readied.contains(t.leg);
  }

  Future<void> _watchBoard() async {
    if (!_waiting) return;
    final every = _boardEta != null && _boardEta! <= _boardNear ? _boardNearEvery : _boardEvery;
    if (When.nowMs() - _boardAt < every - 7500) return;
    _boardAt = When.nowMs();
    final t = Trip.I;
    final leg = t.current!;
    final at = t.leg;
    try {
      final also = alsoAt(t, leg);
      final a = await Arrivals.fetch(leg.board!, also.isEmpty ? leg.service : null);
      final svc = a.services.where((s) => s.serviceNo.toUpperCase() == leg.service!.toUpperCase()).firstOrNull;
      final eta = svc?.next?.etaMs;
      _boardEta = eta;
      if (Trip.I.leg == at) {
        _boardEtas = [for (final b in svc?.buses ?? const <Bus?>[]) ?b?.etaMs];
        _alsoEtas = {
          for (final s in a.services)
            if (also.contains(s.serviceNo.toUpperCase()) && s.next?.etaMs != null) s.serviceNo: s.next!.etaMs!,
        };
        _boardHeardAt = When.nowMs();
        _boardHeardLeg = at;
      }
      if (Trip.I.leg != at || eta == null || !_waiting) return;
      if (eta <= _boardMs && eta > _boardGone) {
        final where = leg.names.isNotEmpty ? leg.names.first : Stops.nameOf(leg.board!);
        boardText = eta <= 20000
            ? tr('trip.boardArriving', '{ride} is arriving at {stop}. Get ready to board.', {'ride': leg.label, 'stop': where})
            : tr('trip.boardOneMin', '{ride} is 1 min away from {stop}. Get ready to board.', {'ride': leg.label, 'stop': where});
        readied.add(at);
        _notify(tr('trip.getReady', 'Get ready to board'), boardText!, 'board');
        _sync();
      }
    } catch (_) {}
  }

  /// The other buses you could take from bus leg [leg]'s first stop: those that also go straight to
  /// where it ends, and while Change here's ways are open, each way's first bus from the same stop
  /// and theirs. Upper case, without the leg's own.
  static Set<String> alsoAt(Trip t, TripLeg leg) {
    final own = (leg.service ?? '').toUpperCase();
    final out = {for (final no in Trip.directBuses(leg)) no.toUpperCase()};
    final ws = t.ways;
    if (ws != null && t.waysOpen) {
      for (final w in ws) {
        final r = Trip.firstRideOf(w);
        if (r == null || r.kind != 'bus' || r.service == null || r.board != leg.board) continue;
        out.add(r.service!.toUpperCase());
        for (final no in Trip.directBuses(r)) {
          out.add(no.toUpperCase());
        }
      }
    }
    return out..remove(own);
  }

  /// Your bus's next three times at the stop, while you wait for it and the last check is fresh
  /// (help desk 20261202-SYF3): "255 at Sing Huat Hardware: 1 min, 13 min, 20 min". In step with
  /// the site's mineText (js/trip.js).
  String? mineText() {
    final t = Trip.I;
    final leg = t.current;
    if (leg == null || leg.kind != 'bus' || leg.board == null || t.boarded || _boardHeardLeg != t.leg) return null;
    final age = When.nowMs() - _boardHeardAt;
    if (age >= 2 * _boardEvery) return null;
    final times = [
      for (final eta in _boardEtas)
        if (eta - age > _boardGone) eta - age <= 60000 ? tr('trip.arriving', 'arriving') : tr('trip.inMin', '{min} min', {'min': ((eta - age) / 60000).round()}),
    ];
    if (times.isEmpty) return null;
    final where = leg.names.isNotEmpty ? leg.names.first : Stops.nameOf(leg.board!);
    final mine = tr('trip.yourBusTimes', '{ride} at {stop}: {times}', {'ride': leg.label, 'stop': where, 'times': times.join(', ')});
    // The others you could take from there, soonest first: "Also 229 in 4 min, 25 arriving".
    String when(int eta) => eta <= 60000 ? tr('trip.arriving', 'arriving') : tr('trip.inMin', '{min} min', {'min': (eta / 60000).round()});
    final also = [
      for (final e in (_alsoEtas.entries.map((e) => MapEntry(e.key, e.value - age)).where((e) => e.value > _boardGone).toList()..sort((a, b) => a.value.compareTo(b.value))))
        tr('trip.busWhen', '{bus} {when}', {'bus': e.key, 'when': when(e.value)}),
    ];
    return also.isEmpty ? mine : '$mine. ${tr('trip.alsoTimes', 'Also {buses}', {'buses': also.join(', ')})}';
  }

  void _notify(String title, String body, String channel) {
    if (Native.has('trip')) {
      Native.call('Trip', 'buzz', {'what': channel}).catchError((_) => null);
    } else {
      HapticFeedback.heavyImpact();
    }
    if (Native.has('notify')) {
      Native.call('SgBus', 'notify', {'channel': channel, 'title': title, 'body': body}).catchError((_) => null);
    } else {
      AppNav.say(body);
    }
  }

  // ---------- last bus soon ----------

  /// A bus's last bus at a stop on today's service day: minutes from now and "00:18".
  static ({double left, String text})? lastBusAt(String service, String code) {
    final times = BusNet.lastBuses(service, code);
    if (times == null) return null;
    final sgNow = When.nowMs() + 8 * 3600000;
    const day = 86400000;
    final dayStart = ((sgNow - 3 * 3600000) ~/ day) * day;
    final weekday = DateTime.fromMillisecondsSinceEpoch(dayStart, isUtc: true).weekday % 7;
    final t = weekday == 6 ? times['sat'] : weekday == 0 ? times['sun'] : times['wd'];
    if (t == null || !RegExp(r'^\d{4}$').hasMatch(t)) return null;
    var m = int.parse(t.substring(0, 2)) * 60 + int.parse(t.substring(2));
    if (m < 3 * 60) m += 24 * 60;
    return (left: (dayStart + m * 60000 - sgNow) / 60000, text: '${(int.parse(t.substring(0, 2)) % 24).toString().padLeft(2, '0')}:${t.substring(2)}');
  }

  double _minutesTo(int i) {
    final t = Trip.I;
    var m = 0.0;
    for (var k = t.leg; k < i && k < t.legs.length; k++) {
      final l = t.legs[k];
      m += k == t.leg && l.points.length > 1 ? l.minutes * (1 - (t.pos / (l.points.length - 1)).clamp(0.0, 1.0)) : l.minutes + l.wait;
    }
    return m;
  }

  /// What the bar says of a train ride, as of a bus: its last train to where you get off gone,
  /// leaving before you'd be on the platform `reach` minutes from now, or the one you'd catch
  /// among the day's last three. As the site's lastTrainWord (main-site/js/trip.js); keep in step.
  static Future<TripWord?> lastTrainWord(TripLeg leg, double reach) async {
    final data = await Trains.load(Trains.codesOf(leg.trainFrom!));
    if (data == null) return null;
    final words = {'line': leg.label, 'stop': leg.to.isNotEmpty ? leg.to : leg.trainTo!, 'from': leg.names.isNotEmpty ? leg.names.first : leg.trainFrom!};
    final now = Trains.forLeg(data, leg.trainTo!, When.nowMs());
    // None left today that reach there: the last has gone. The station's answer lists only the
    // trains still to come, so there's no time to give for it.
    if (now == null) return (kind: 'gone', at: null, text: tr('trip.lastTrainGone', 'No more {line} trains to {stop} from {from} today: the last has gone.', words));
    final next = Trains.forLeg(data, leg.trainTo!, When.nowMs() + (reach * 60000).round());
    final time = When.clock(now.lastMs);
    if (next == null) return (kind: 'miss', at: null, text: tr('trip.lastTrainMiss', "The last {line} train to {stop} from {from} is at {time}, before you'll get there.", {...words, 'time': time}));
    final rank = next.rank;
    if (rank == null) return null;
    return (
      kind: 'soon',
      at: null,
      text: rank == 1
          ? tr('trip.lastTrainSoonText', 'Last train soon: the next {line} train to {stop} from {from} is the last, at {time}.', {...words, 'time': time})
          : tr('trip.lastTrainsSoonText', 'Last train soon: only {n} more {line} trains to {stop} from {from} today, the last at {time}.', {...words, 'time': time, 'n': '$rank'}),
    );
  }

  // ---------- a stop being skipped ----------

  /// What's said of a bus skipping stops now (LTA's bus messages, data/skips.dart): `skip`, where you'd
  /// get on or, on it or not, where you'd get off, which finds another way as a lost last bus does; or
  /// `detour`, only stops you'd ride past. Null with none. In step with the site's skipWord (js/trip.js).
  static TripWord? _skipWord(int i) {
    final t = Trip.I;
    final leg = t.legs[i];
    if (i < t.leg || leg.kind != 'bus' || leg.service == null || (Skips.all ?? const []).isEmpty) return null;
    final last = leg.points.length - 1;
    final codes = leg.codes?.length == leg.points.length ? leg.codes : null;
    final on = i == t.leg && t.boarded;
    final pos = i == t.leg ? t.pos : 0.0;
    if (!on && Skips.hit(leg.service, [leg.board ?? codes?.first])) {
      final where = leg.names.isNotEmpty ? leg.names.first : Stops.nameOf(leg.board ?? '');
      return (kind: 'skip', at: 'board', text: tr('trip.skipBoard', "{bus} is diverted and skipping {stop}, where you'd get on.", {'bus': leg.label, 'stop': where}));
    }
    if (pos < last && Skips.hit(leg.service, [leg.alight ?? codes?.last])) {
      return (kind: 'skip', at: 'alight', text: tr('trip.skipAlight', "{bus} is diverted and skipping {stop}, where you'd get off.", {'bus': leg.label, 'stop': leg.names.length > last ? leg.names[last] : leg.to}));
    }
    var n = 0;
    for (var k = 1; k < last; k++) {
      if (codes != null && k > pos && Skips.hit(leg.service, [codes[k]])) n++;
    }
    if (n == 0) return null;
    return (
      kind: 'detour',
      at: null,
      text: n == 1
          ? tr('trip.skipPassOne', '{bus} is diverted, skipping 1 stop on your way. It may take longer.', {'bus': leg.label})
          : tr('trip.skipPass', '{bus} is diverted, skipping {n} stops on your way. It may take longer.', {'bus': leg.label, 'n': n}),
    );
  }

  /// Whether a word means its ride can't be taken as planned, rather than only a warning.
  static bool _isLost(TripWord w) => w.kind != 'soon' && w.kind != 'detour';

  /// Whether what's said of part [i] still stands: a ride ahead, and where you'd get on only till you
  /// have.
  static bool _stillSaid(int i, TripWord w) {
    final t = Trip.I;
    return i >= t.leg && !(i == t.leg && t.boarded && w.at == 'board');
  }

  Future<void> _watchLastBus() async {
    final t = Trip.I;
    if (!BusNet.ready || When.nowMs() - _lastAt < _lastEvery - 7500) return;
    _lastAt = When.nowMs();
    final id = t.id;
    final heard = <int, TripWord>{};
    await Skips.load();
    if (!t.active || t.id != id) return;
    await Future.wait([
      for (final (i, leg) in t.legs.indexed)
        if (i >= t.leg && leg.kind == 'train' && leg.trainFrom != null && leg.trainTo != null && !(i == t.leg && t.boarded))
          () async {
            try {
              final word = await lastTrainWord(leg, _minutesTo(i));
              if (word != null) heard[i] = word;
            } catch (_) {}
          }(),
      for (final (i, leg) in t.legs.indexed)
        if (i >= t.leg && leg.kind == 'bus' && leg.service != null)
          () async {
            final skipped = _skipWord(i);
            if (skipped != null) heard[i] = skipped;
            if (skipped?.kind == 'skip' || leg.board == null || (i == t.leg && t.boarded)) return;
            final last = lastBusAt(leg.service!, leg.board!);
            final reach = _minutesTo(i);
            if (last == null || last.left > reach + 120) return;
            try {
              final a = await Arrivals.fetch(leg.board!, leg.service);
              final svc = a.services.where((s) => s.serviceNo.toUpperCase() == leg.service!.toUpperCase()).firstOrNull;
              final etas = [for (final b in svc?.buses ?? const <Bus?>[]) if (b?.etaMs != null && b!.etaMs! > _boardGone) b.etaMs! / 60000];
              final where = leg.names.isNotEmpty ? leg.names.first : Stops.nameOf(leg.board!);
              final bus = leg.label;
              if (etas.isEmpty && last.left < 0) {
                heard[i] = (kind: 'gone', at: null, text: tr('trip.lastGone', "{bus}'s last bus from {stop} has gone ({time}).", {'bus': bus, 'stop': where, 'time': last.text}));
              } else if (last.left < reach && !etas.any((e) => e >= reach)) {
                heard[i] = (kind: 'miss', at: null, text: tr('trip.lastMiss', "{bus}'s last bus from {stop} is at {time}, before you'll get there.", {'bus': bus, 'stop': where, 'time': last.text}));
              } else if (etas.length >= 3 ? last.left <= etas[2] + 1 : last.left <= _lastMin) {
                heard[i] = (kind: 'soon', at: null, text: tr('trip.lastSoonText', "Last bus soon: {bus}'s last from {stop} is at {time}.", {'bus': bus, 'stop': where, 'time': last.text}));
              }
            } catch (_) {}
          }(),
    ]);
    if (Trip.I.id != id) return;
    _lastHeard
      ..clear()
      ..addAll(heard);
    final lost = heard.entries.where((e) => _isLost(e.value)).toList();
    if (lost.isNotEmpty) {
      await _findAnother([for (final e in lost) e.key]);
      if (Trip.I.id != id) return;
      final found = _another;
      // Undoing a switch made by itself: not switched again for the same lost bus. A stop being
      // skipped only suggests it, as a diversion can end before you're there.
      if (lost.any((e) => e.value.kind != 'skip') && found?.way != null && t.switchedNote == null && _keptWay != found!.key) {
        _autoSwitch(found, lost.map((e) => e.value.text).join(' '));
        return;
      }
    } else {
      _another = null;
    }
    for (final e in heard.entries) {
      // Told once for its last bus, and once for each kind of skipped stop.
      final skipped = e.value.kind == 'skip' || e.value.kind == 'detour';
      if (!_lastWarned.add(skipped ? '${e.key}:${e.value.kind}' : '${e.key}')) continue;
      final instead = _isLost(e.value) && _another != null ? ' ${_anotherText()}' : '';
      final train = t.legs[e.key].kind == 'train';
      _notify(
          skipped
              ? (e.value.kind == 'skip' ? tr('trip.skipTitle', 'Your stop is being skipped') : tr('trip.detourTitle', 'Your bus is diverted'))
              : train
              ? (e.value.kind == 'soon' ? tr('trip.lastTrainSoon', 'Last train soon') : tr('trip.lastTrain', 'Last train'))
              : (e.value.kind == 'soon' ? tr('trip.lastSoon', 'Last bus soon') : tr('settings.short.last_bus', 'Last bus')),
          '${e.value.text}$instead',
          'board');
    }
  }

  // ---------- planning again ----------

  /// Where you are: a recent fix, or where the trip has you (the next stop, on a ride).
  NavEnd _whereNow() {
    final t = Trip.I;
    final label = tr('trip.whereYouAre', 'Where you are');
    if (t.here != null && When.nowMs() - t.lastFixAt < 120000) return NavEnd(label, t.here!.lat, t.here!.lng);
    final leg = t.current!;
    final i = math.min(leg.points.length - 1, t.pos.ceil());
    return NavEnd(label, leg.points[i][0], leg.points[i][1]);
  }

  /// Where the trip ends.
  NavEnd _tripEnd() {
    final t = Trip.I;
    final to = t.to;
    if (to != null && to['lat'] is num) return NavEnd('${to['label'] ?? ''}', (to['lat'] as num).toDouble(), (to['lng'] as num).toDouble());
    final last = t.legs.last;
    return NavEnd(last.to, last.points.last[0], last.points.last[1]);
  }

  /// Where another way goes: the trip's stop on the way while it's still ahead, or else where the
  /// trip ends. `upTo` is the part the trip goes on with from there.
  ({NavEnd to, int upTo, bool via}) _goal() {
    final t = Trip.I;
    for (var i = t.leg + 1; i < t.legs.length; i++) {
      final v = t.legs[i].afterVia;
      if (v != null) return (to: NavEnd('${v['label'] ?? ''}', (v['lat'] as num).toDouble(), (v['lng'] as num).toDouble()), upTo: i, via: true);
    }
    return (to: _tripEnd(), upTo: t.legs.length, via: false);
  }

  List<TripLeg> _withRest(List<TripLeg> legs, int upTo) => [...legs, ...Trip.I.legs.skip(upTo)];

  /// A way's rides, "Bus 12 → NE Line".
  static String _ridesText(Map o) => (o['legs'] as List).cast<Map>().where((l) => l['mode'] != 'walk').map((l) {
        final route = '${l['route']}';
        return l['mode'] == 'bus' ? tr('trip.bus', 'Bus {no}', {'no': route}) : l['lrt'] == true ? tr('trip.lrt', '{line} LRT', {'line': route}) : tr('trip.line', '{line} Line', {'line': route});
      }).join(' → ');

  /// When you'd get in, setting off `after` minutes from now.
  static String _byClock(num minutes, [num after = 0]) => tr('trip.thereBy', ', there by {time}', {'time': When.clock(When.nowMs() + ((after + minutes) * 60000).round())});

  /// What to do first on a way, in words: "Walk 3 min to Opp Blk 5, take Bus 12 there".
  static String _firstStep(Map o) {
    final legs = (o['legs'] as List).cast<Map>();
    final ride = legs.where((l) => l['mode'] != 'walk').firstOrNull;
    if (ride == null) return tr('trip.walkRest', 'Walk the rest of the way');
    final route = '${ride['route']}';
    final what = ride['mode'] == 'bus'
        ? tr('trip.bus', 'Bus {no}', {'no': route})
        : ride['lrt'] == true
            ? tr('trip.theLrt', 'the {line} LRT', {'line': route})
            : tr('trip.theLine', 'the {line} Line', {'line': route});
    final first = legs.first;
    final walked = first['mode'] == 'walk' && ((first['metres'] as num?) ?? 100) >= 60;
    return walked
        ? tr('trip.walkThenTake', 'Walk {m} min to {stop}, take {ride} there', {'m': math.max(1, ((first['minutes'] as num?) ?? 1).round()), 'stop': placeName(ride['from']), 'ride': what})
        : tr('trip.takeFrom', 'Take {ride} from {stop}', {'ride': what, 'stop': placeName(ride['from'])});
  }

  // ---------- another way, when a last bus is lost ----------

  static const _anotherEvery = 5 * 60000;

  /// The quickest way found to where the trip's going without the lost buses (`way` null if there's
  /// none): from the end of the last ride before them (`via` it, and `reach` the minutes till you're
  /// there), or from where you are (`k` null).
  ({NavEnd from, NavEnd to, int j, int? k, String? via, double reach, int upTo, Map<String, dynamic>? way, int at, String key, bool failed})? _another;
  String? _keptWay;
  String? _switchKey;

  static String _rideKey(String route, String? code, [String mode = 'bus']) => '$mode:${route.toUpperCase()}@${code ?? ''}';

  Future<void> _findAnother(List<int> lostAt) async {
    final t = Trip.I;
    final id = t.id;
    final firstLost = lostAt.reduce(math.min);
    // Already on a bus that's skipping where you'd get off: the last stop before it that it isn't.
    final on = firstLost == t.leg && t.boarded && _lastHeard[firstLost]?.at == 'alight';
    ({NavEnd from, int j, int? k, String? via, double reach})? off;
    if (on) {
      final leg = t.legs[firstLost];
      final last = leg.points.length - 1;
      var k = leg.codes?.length == leg.points.length ? last - 1 : -1;
      while (k > t.pos && Skips.hit(leg.service, [leg.codes![k]])) {
        k--;
      }
      if (k > t.pos) {
        off = (from: NavEnd(k < leg.names.length ? leg.names[k] : leg.to, leg.points[k][0], leg.points[k][1]), j: firstLost, k: k, via: leg.label, reach: math.max(0, leg.minutes * (k - t.pos) / math.max(1, last)));
      }
    }
    // A lost bus by its service and stop, a lost train by its line and station. A bus skipping only
    // where you'd get off can still be taken, to another stop: its own mark, "/off", with that stop's
    // place on it once you're on board, so what was found before isn't kept.
    String mark(int i) => _lastHeard[i]?.at == 'alight' ? '/off${i == firstLost && on ? off?.k ?? '-' : ''}' : '';
    final key = lostAt
        .map((i) => t.legs[i].kind == 'train' ? _rideKey(t.legs[i].route ?? '', t.legs[i].trainFrom, 'train') : '${_rideKey(t.legs[i].service ?? '', t.legs[i].board)}${mark(i)}')
        .join('>');
    if (_another?.key == key && When.nowMs() - _another!.at < _anotherEvery) return;
    final g = _goal();
    final skip = key.split('>').toSet();
    Map<String, dynamic>? pick(Map<String, dynamic> data) {
      final options = (data['options'] as List? ?? const []).whereType<Map>().map((o) => Map<String, dynamic>.from(o)).toList();
      bool barred(Map l) {
        final from = (l['from'] as Map?)?['code'] as String?;
        return ((l['mode'] == 'bus' || l['mode'] == 'train') && skip.contains(_rideKey('${l['route']}', from, '${l['mode']}'))) ||
            (l['mode'] == 'bus' && Skips.hit('${l['route']}', [from, (l['to'] as Map?)?['code'] as String?]));
      }

      return options.where((o) => o['walkOnly'] != true && !(o['legs'] as List).cast<Map>().any(barred)).firstOrNull ??
          options.where((o) => o['walkOnly'] == true).firstOrNull;
    }

    // The waypoint: where the last ride before the first lost bus ends, if there's one from here on.
    final tries = <({NavEnd from, int j, int? k, String? via, double reach})>[];
    if (off != null) tries.add(off);
    for (var r = firstLost - 1; r >= t.leg; r--) {
      final leg = t.legs[r];
      if (!leg.ride) continue;
      final last = leg.points.length - 1;
      tries.add((from: NavEnd(leg.names.length > last ? leg.names[last] : leg.to, leg.points[last][0], leg.points[last][1]), j: r, k: last, via: leg.label, reach: _minutesTo(r + 1)));
      break;
    }
    tries.add((from: _whereNow(), j: t.leg, k: null, via: null, reach: 0));
    var failed = 0;
    for (final x in tries) {
      // For when you'd be there, as the buses running then aren't the ones running now.
      final when = x.reach >= 1 ? WhenPick('leave', When.msToAt(When.nowMs() + (x.reach * 60000).round())) : null;
      try {
        final data = await fetchWays(x.from, g.to, when: when);
        if (Trip.I.id != id) return;
        final way = pick(data);
        if (way != null || identical(x, tries.last)) {
          _another = (from: x.from, to: g.to, j: x.j, k: x.k, via: x.via, reach: x.reach, upTo: g.upTo, way: way, at: When.nowMs(), key: key, failed: false);
          return;
        }
      } catch (_) {
        failed++;
      }
    }
    if (Trip.I.id != id) return;
    // Not asked again for a minute, rather than on every check.
    if (failed > 0) {
      final x = tries.first;
      _another = (from: x.from, to: g.to, j: x.j, k: x.k, via: x.via, reach: x.reach, upTo: g.upTo, way: null, at: When.nowMs() - _anotherEvery + 60000, key: key, failed: true);
    }
  }

  /// The way found, in a line: "Instead: walk 3 min to Opp Blk 5, take Bus 12 there. Bus 12 → NE
  /// Line, ~35 min, there by 01:20." `lead` false leaves off "Instead: ", for after "Now: ".
  String _anotherText({bool lead = true}) {
    final a = _another;
    final o = a?.way;
    if (a == null || o == null) {
      return a?.failed == true ? tr('trip.anotherFailed', "Couldn't look for another way just now. It'll try again in a minute.") : tr('trip.anotherNone', 'No other way by bus or train is running now.');
    }
    final by = _byClock(o['minutes'] as num, a.reach);
    final way = o['walkOnly'] == true
        ? tr('trip.walkRestAbout', 'Walk the rest of the way, ~{m} min{by}.', {'m': o['minutes'], 'by': by})
        : tr('trip.stepThenRides', '{step}. {rides}, ~{m} min{by}.', {'step': _firstStep(o), 'rides': _ridesText(o), 'm': o['minutes'], 'by': by});
    if (a.via != null) return tr('trip.afterVia', 'After {via} to {stop}: {way}', {'via': a.via, 'stop': a.from.label, 'way': way});
    return lead ? tr('trip.instead', 'Instead: {way}', {'way': way}) : way;
  }

  void _switchToAnother(String note) {
    final a = _another;
    final made = a?.way == null ? null : tripFromNav(a!.way!, a.from, a.to);
    if (a == null || made == null || made.legs.isEmpty) return;
    final origin = Trip.I.wayOrigin(a.from, option: a.way, upTo: a.upTo, stop: a.to);
    Trip.I.replanAt(a.j, a.k, _withRest(made.legs, a.upTo), note: note, origin: origin);
    _another = null;
    _faster = null;
    // What was found for the old parts goes; the new ones are looked at afresh.
    _lastHeard.clear();
    _lastWarned.removeWhere((w) => int.parse(w.split(':').first) >= a.j + (a.k == null ? 0 : 1));
    _lastAt = 0;
    notifyListeners();
  }

  void _autoSwitch(({NavEnd from, NavEnd to, int j, int? k, String? via, double reach, int upTo, Map<String, dynamic>? way, int at, String key, bool failed}) found, String reason) {
    final now = _anotherText(lead: false);
    _switchKey = found.key;
    _switchToAnother('${tr('trip.switched', 'Switched to another way.')} $reason ${tr('trip.now', 'Now: {now}', {'now': now})}');
    _notify(tr('trip.switchedTitle', 'Switched to another way'), '$reason ${tr('trip.now', 'Now: {now}', {'now': now})}', 'board');
  }

  void _undoSwitch() {
    if (_switchKey != null) _keptWay = _switchKey;
    _switchKey = null;
    Trip.I.undo();
    _lastAt = 0;
    notifyListeners();
  }

  // ---------- traffic ----------

  Future<void> _watchTraffic() async {
    final t = Trip.I;
    if (When.nowMs() - _trafficAt < _trafficEvery - 7500) return;
    _trafficAt = When.nowMs();
    final id = t.id;
    final heard = <int, Map>{};
    await Future.wait([
      for (final (i, leg) in t.legs.indexed)
        if (i >= t.leg && leg.kind == 'bus' && leg.points.length >= 2 && leg.points.length <= 120)
          () async {
            try {
              final r = await Api.map('traffic', query: {'points': leg.points.map((p) => '${p[0].toStringAsFixed(5)},${p[1].toStringAsFixed(5)}').join(';')});
              if (r['at'] != null) heard[i] = r;
            } catch (_) {}
          }(),
    ]);
    if (Trip.I.id != id) return;
    _traffic
      ..clear()
      ..addAll(heard);
  }

  ({int i, int extra, String text})? _trafficNote() {
    final t = Trip.I;
    for (var i = t.leg; i < t.legs.length; i++) {
      final tr0 = _traffic[i];
      final leg = t.legs[i];
      if (tr0 == null || leg.kind != 'bus') continue;
      final last = math.max(1, leg.points.length - 1);
      final pos = i == t.leg ? t.pos : 0.0;
      if (pos >= last) continue;
      final factors = [for (final f in (tr0['factors'] as List? ?? const [])) (f as num).toDouble()];
      final from = pos.floor().clamp(0, math.max(0, factors.length - 1)).toInt();
      final ahead = factors.length > from ? factors.sublist(from) : const <double>[];
      final avg = ahead.isEmpty ? 1.0 : ahead.reduce((a, b) => a + b) / ahead.length;
      final extra = (leg.minutes * (1 - pos / last) * (avg - 1)).round();
      final incidents = [
        for (final inc in (tr0['incidents'] as List? ?? const []).whereType<Map>())
          () {
            final m = '${inc['message'] ?? ''}'.replaceFirst(RegExp(r'^\(\d+/\d+\)\d+:\d+\s*'), '');
            final type = '${inc['type'] ?? ''}';
            return m.toLowerCase().startsWith(type.toLowerCase()) ? m : '$type: $m';
          }(),
      ];
      if (extra < _trafficSay && incidents.isEmpty) continue;
      final roads = [for (final r in (tr0['roads'] as List? ?? const [])) '$r'].join(tr('trip.and', ' and '));
      final slow = extra >= _trafficSay
          ? (roads.isNotEmpty
              ? tr('trip.slowerRoads', '{ride} ~{m} min slower than usual: heavy traffic on {roads}.', {'ride': leg.label, 'm': extra, 'roads': roads})
              : tr('trip.slower', '{ride} ~{m} min slower than usual.', {'ride': leg.label, 'm': extra}))
          : '${leg.label}:';
      return (i: i, extra: extra, text: [slow, ...incidents].join(' '));
    }
    return null;
  }

  // ---------- a faster way ----------

  static const _fasterFromMin = 10;

  /// Getting a bike out and parking it again.
  static const bikeExtraMin = 2;

  ({NavEnd from, NavEnd to, int j, int? k, double reach, String kind, Map<String, dynamic>? way, int minutes, int saves, String why, int upTo, bool via})? _faster;
  ({int at, int saves})? _fasterKept;
  String? _fasterSaid;

  static String _rideKeyOf(String mode, String? route) => '$mode:${(route ?? '').toUpperCase()}';

  /// A way's minutes with its first bus by its live timing at the stop, catchable after the walk
  /// there; null if none comes in time.
  Future<double?> _liveMinutes(Map<String, dynamic> o) async {
    final legs = (o['legs'] as List).cast<Map>();
    final k = legs.indexWhere((l) => l['mode'] != 'walk');
    final minutes = (o['minutes'] as num).toDouble();
    if (k == -1) return minutes;
    final ride = legs[k];
    final code = (ride['from'] as Map?)?['code'];
    if (ride['mode'] != 'bus' || code == null) return minutes;
    final walk = legs.take(k).fold<double>(0, (a, l) => a + ((l['minutes'] as num?) ?? 0));
    try {
      final a = await Arrivals.fetch('$code', '${ride['route']}');
      final svc = a.services.where((s) => s.serviceNo.toUpperCase() == '${ride['route']}'.toUpperCase()).firstOrNull;
      if (svc == null) return minutes;
      final due = [for (final b in svc.buses) if (b?.etaMs != null) b!.etaMs! / 60000].where((m) => m >= walk).firstOrNull;
      return due == null ? null : minutes - ((ride['wait'] as num?) ?? 0) + (due - walk);
    } catch (_) {
      return minutes;
    }
  }

  /// Why another way's quicker, as far as the trip can tell: traffic, or a long wait.
  String _whyFaster() {
    final t = Trip.I;
    final note = _trafficNote();
    if (note != null && note.extra >= _trafficSay) {
      final leg = t.legs[note.i];
      final roads = [for (final r in (_traffic[note.i]?['roads'] as List? ?? const [])) '$r'].join(tr('trip.and', ' and '));
      return roads.isNotEmpty ? tr('trip.slowedOn', '{ride} is slowed by traffic on {roads}', {'ride': leg.label, 'roads': roads}) : tr('trip.slowed', '{ride} is slowed by traffic', {'ride': leg.label});
    }
    final leg = t.current;
    if (leg != null && leg.kind == 'bus' && !t.boarded && _boardEta != null) {
      final wait = (_boardEta! / 60000).round();
      if (wait >= 8) return tr('trip.notDueFor', "{ride} isn't due for {m} min", {'ride': leg.label, 'm': wait});
    }
    return '';
  }

  String _fasterText() {
    final f = _faster!;
    final why = f.why.isEmpty ? '' : tr('trip.fasterWhy', ', as {why}', {'why': f.why});
    final by = _byClock(f.minutes);
    final v = {'stop': f.from.label, 'm': f.minutes, 'by': by, 'saves': f.saves, 'why': why};
    final String words;
    if (f.kind == 'walk') {
      words = f.k != null ? tr('trip.fasterWalkFrom', 'Faster to walk from {stop}: ~{m} min{by}. Saves {saves} min{why}.', v) : tr('trip.fasterWalk', 'Faster to walk: ~{m} min{by}. Saves {saves} min{why}.', v);
    } else if (f.kind == 'cycle') {
      words = f.k != null ? tr('trip.fasterBikeFrom', 'Faster by bike from {stop}: ~{m} min{by}. Saves {saves} min{why}.', v) : tr('trip.fasterBike', 'Faster by bike: ~{m} min{by}. Saves {saves} min{why}.', v);
    } else {
      final head = tr('trip.fasterWay', 'Faster: {rides}, ~{m} min{by}. Saves {saves} min{why}.', {...v, 'rides': _ridesText(f.way!)});
      final step = _firstStep(f.way!);
      words = '$head ${f.k != null ? tr('trip.getOffThen', 'Get off at {stop}, then: {step}.', {'stop': f.from.label, 'step': step}) : '$step.'}';
    }
    // To the trip's stop on the way, not its end: said so, as the rest of the trip stands.
    return f.via ? '$words ${tr('trip.fasterThenStop', "That's to {place}, then on as planned.", {'place': f.to.label})}' : words;
  }

  Future<void> _watchFaster() async {
    if (When.nowMs() - _fasterAt < _fasterEvery - 7500) return;
    // A lost last bus comes first, and a switch just made stands.
    final t = Trip.I;
    if (_lastHeard.values.any(_isLost) || t.switchedNote != null) return;
    final g = _goal();
    final left = _minutesTo(g.upTo);
    if (left < _fasterFromMin) return;
    _fasterAt = When.nowMs();
    final id = t.id;
    final legs = t.legs;
    final leg = t.current;
    if (leg == null) return;
    final last = leg.points.length - 1;
    // On a ride: from its next stop, getting off there. Otherwise from where you are.
    final NavEnd from;
    int? k;
    var reach = 0.0;
    if (leg.ride && t.boarded) {
      final next = math.min(last, t.pos.floor() + 1);
      if (next >= last) return;
      k = next;
      from = NavEnd(next < leg.names.length ? leg.names[next] : leg.to, leg.points[next][0], leg.points[next][1]);
      reach = math.max(0, leg.minutes * (next - t.pos) / math.max(1, last));
    } else {
      from = _whereNow();
    }
    final Map<String, dynamic> data;
    try {
      final when = reach >= 1 ? WhenPick('leave', When.msToAt(When.nowMs() + (reach * 60000).round())) : null;
      data = await fetchWays(from, g.to, when: when);
    } catch (_) {
      return;
    }
    if (Trip.I.id != id || !identical(Trip.I.legs, legs)) return;
    // Your own way from there, which isn't another.
    final mine = legs
        .sublist(k == null ? t.leg : t.leg + 1, g.upTo)
        .where((l) => l.ride)
        .map((l) => _rideKeyOf(l.kind, l.kind == 'bus' ? l.service : (l.route ?? l.label.split(' ').first)))
        .join('>');
    final picks = <({String kind, Map<String, dynamic>? way, double minutes})>[];
    final options = (data['options'] as List? ?? const []).whereType<Map>().map((o) => Map<String, dynamic>.from(o));
    final others = options
        .where((o) => o['walkOnly'] != true && (o['legs'] as List).cast<Map>().where((l) => l['mode'] != 'walk').map((l) => _rideKeyOf('${l['mode']}', '${l['route']}')).join('>') != mine)
        .take(2);
    for (final o in others) {
      final m = await _liveMinutes(o);
      if (m != null) picks.add((kind: 'way', way: o, minutes: reach + m));
    }
    final byFoot = data['others'] as Map?;
    final walk = ((byFoot?['walk'] as Map?)?['minutes'] as num?)?.toDouble();
    final cycle = ((byFoot?['cycle'] as Map?)?['minutes'] as num?)?.toDouble();
    if (walk != null) picks.add((kind: 'walk', way: null, minutes: reach + walk));
    if (cycle != null && Store.I.get('sgbus_bike') == 'on') picks.add((kind: 'cycle', way: null, minutes: reach + cycle + bikeExtraMin));
    if (Trip.I.id != id || !identical(Trip.I.legs, legs)) return;
    picks.sort((a, b) => a.minutes.compareTo(b.minutes));
    final best = picks.firstOrNull;
    final saves = best == null ? 0 : (left - best.minutes).round();
    final kept = _fasterKept != null && When.nowMs() - _fasterKept!.at < _keepFor && saves < _fasterKept!.saves + _fasterMin;
    if (best != null && saves >= math.max(_fasterMin, left * _fasterShare) && !kept) {
      _faster = (from: from, to: g.to, j: t.leg, k: k, reach: reach, kind: best.kind, way: best.way, minutes: best.minutes.round(), saves: saves, why: _whyFaster(), upTo: g.upTo, via: g.via);
      final said = '${best.kind}:${best.way == null ? '' : (best.way!['legs'] as List).cast<Map>().map((l) => l['route'] ?? l['mode']).join('>')}';
      if (said != _fasterSaid) {
        _fasterSaid = said;
        _notify(tr('trip.fasterTitle', 'A faster way: saves {m} min', {'m': saves}), _fasterText(), 'board');
      }
    } else {
      _faster = null;
    }
    notifyListeners();
  }

  void _takeFaster() {
    final f = _faster;
    if (f == null) return;
    final m = f.minutes - f.reach.round();
    final List<TripLeg> legs;
    if (f.kind == 'way') {
      legs = tripFromNav(f.way!, f.from, f.to)?.legs ?? const [];
    } else {
      legs = [
        TripLeg(
          kind: 'walk',
          label: f.kind == 'cycle' ? tr('trip.foot.cycle', 'Cycle') : tr('trip.walk', 'Walk'),
          to: f.to.label,
          points: [[f.from.lat, f.from.lng], [f.to.lat, f.to.lng]],
          names: [f.from.label, f.to.label],
          minutes: math.max(1, m).toDouble(),
          foot: f.kind,
        ),
      ];
    }
    if (legs.isEmpty) return;
    final now = f.kind == 'way'
        ? '${_firstStep(f.way!)}.'
        : f.via
            ? (f.kind == 'cycle' ? tr('trip.cycleToStop', 'Cycle to {place}, ~{m} min.', {'place': f.to.label, 'm': m}) : tr('trip.walkToStop', 'Walk to {place}, ~{m} min.', {'place': f.to.label, 'm': m}))
            : (f.kind == 'cycle' ? tr('trip.cycleRest', 'Cycle the rest of the way, ~{m} min.', {'m': m}) : tr('trip.walkRestMin', 'Walk the rest of the way, ~{m} min.', {'m': m}));
    final title = f.k != null ? tr('trip.changedFaster', 'Changed at {stop} for a faster way.', {'stop': f.from.label}) : tr('trip.reroutedFaster', 'Rerouted to a faster way.');
    _faster = null;
    _switchKey = null;
    // Back to Navigate on it: a way, or walking all the way (Navigate's own walk); cycling has none.
    final origin = f.kind == 'way'
        ? Trip.I.wayOrigin(f.from, option: f.way, upTo: f.upTo, stop: f.to)
        : f.kind == 'walk'
            ? Trip.I.wayOrigin(f.from, key: 'walk', upTo: f.upTo, stop: f.to)
            : null;
    Trip.I.replanAt(f.j, f.k, _withRest(legs, f.upTo), note: '$title ${tr('trip.now', 'Now: {now}', {'now': now})}', origin: origin);
    notifyListeners();
  }

  // ---------- the server ----------

  Map<String, String> _words() => {
        'lang': I18n.I.lang,
        'alertTitle': tr('route.get_off_alert', 'Get Off Alert'),
        'boardTitle': tr('trip.getReady', 'Get ready to board'),
        'getOffNow': tr('trip.getOffNow', 'Get off now at {stop}.'),
        'getOffOne': tr('trip.getOffOne', 'Get off in 1 stop, at {stop}.'),
        'getOffOneChange': tr('trip.getOffOneChange', 'Get off in 1 stop, at {stop}, to change.'),
        'getOffMany': tr('trip.getOffMany', 'Get off in {n} stops, at {stop}.'),
        'getOffManyChange': tr('trip.getOffManyChange', 'Get off in {n} stops, at {stop}, to change.'),
        'boardArriving': tr('trip.boardArriving', '{ride} is arriving at {stop}. Get ready to board.'),
        'boardOneMin': tr('trip.boardOneMin', '{ride} is 1 min away from {stop}. Get ready to board.'),
        'ringNow': tr('trip.ringNow', 'Ring the bell NOW'),
        'getOffNext': tr('trip.getOffNext', 'Get off at the next station'),
        'nextStop': tr('trip.nextStop', 'Next stop: {stop}.'),
        'nextStation': tr('trip.nextStation', 'Next station: {stop}.'),
        'endTitle': tr('trip.endTitle', 'Trip ended'),
        'arrivedAt': tr('trip.arrivedAt', "You've arrived at {to}."),
        // The trip's fare and distance, for the server's end of the trip; the coins are kept here.
        if (Trip.I.active) 'endSummary': Trip.I.summaryText(null),
      };

  Future<void> _sync() async {
    final t = Trip.I;
    if (!t.active || !Trip.enabled) return;
    try {
      _push ??= await Alerts.pushTarget();
    } catch (_) {}
    final push = _push;
    if (push == null || !t.active) return;
    _syncedAt = When.nowMs();
    final body = jsonEncode({
      'tripId': t.id,
      'subscription': push['subscription'],
      'legs': [
        for (final l in t.legs)
          {
            'kind': l.kind, 'to': l.to, 'points': l.points, 'minutes': l.minutes, 'wait': l.wait, 'service': l.service, 'alight': l.alight, 'label': l.label,
            'walkAfter': 0, 'board': l.board, if (l.kind == 'bus') 'boardName': l.names.isNotEmpty ? l.names.first : '',
          },
      ],
      'share': null,
      'leg': t.leg,
      'at': t.pos,
      'pos': t.pos,
      'legStartedAt': t.legStartedAt,
      'seenAt': t.lastFixAt > 0 ? t.lastFixAt : t.legStartedAt,
      'anchor': null,
      'realignedAt': t.realignedAt,
      'movedAt': t.movedAt,
      'clockRuns': t.current?.kind != 'bus' || t.boarded,
      'fixAt': t.lastFixAt,
      'alerted': [for (var i = 0; i < t.legs.length; i++) t.alerted.contains(i)],
      // The last call: the server sends it, and the trip's end, only to an app that sends this.
      'nowAlerted': [for (var i = 0; i < t.legs.length; i++) t.nowAlerted.contains(i)],
      'readied': [for (var i = 0; i < t.legs.length; i++) readied.contains(i)],
      'quiet': const ['true', 'on'].contains(Store.I.get('sgbus_getoff_earphones')),
      'words': _words(),
    });
    try {
      final r = await http.put(Api.uri('push/trips/${push['deviceId']}'), headers: {'Content-Type': 'application/json'}, body: body).timeout(const Duration(seconds: 15));
      if (r.statusCode != 200) return;
      _adopt(jsonDecode(r.body) as Map);
    } catch (_) {}
  }

  void _adopt(Map state) {
    final t = Trip.I;
    if (!t.active || state['tripId'] != t.id) return;
    final following = t.lastFixAt > 0 && When.nowMs() - t.lastFixAt <= 60000;
    final leg = (state['leg'] as num?)?.toInt() ?? t.leg;
    final ahead = leg > t.leg && following;
    for (final (i, a) in (state['alerted'] as List? ?? const []).indexed) {
      if (a == true && !(ahead && i >= t.leg)) t.alerted.add(i);
    }
    for (final (i, r) in (state['readied'] as List? ?? const []).indexed) {
      if (r == true) readied.add(i);
    }
    for (final (i, a) in (state['nowAlerted'] as List? ?? const []).indexed) {
      if (a == true && !(ahead && i >= t.leg)) t.nowAlerted.add(i);
    }
    if (!ahead && leg > t.leg && leg < t.legs.length) t.moveTo(leg, (state['legStartedAt'] as num?)?.toInt());
  }

  void _unsync() {
    final push = _push;
    if (push != null) http.delete(Api.uri('push/trips/${push['deviceId']}')).catchError((_) => http.Response('', 0));
  }

  /// A push from the server, the app open: an alert it gave for this trip.
  void _pushed(String type, String tripId, int? leg, String text) {
    final t = Trip.I;
    if (!t.active || tripId != t.id || leg == null) return;
    if (type == 'board') {
      readied.add(leg);
      if (leg == t.leg) boardText = text;
    } else if (type == 'trip-end') {
      // The server's had you arrive: said once, here or there.
      t.endAlerted = true;
    } else if (type == 'get-off-now') {
      if (!t.nowAlerted.contains(leg)) {
        t.nowAlerted.add(leg);
        t.alerted.add(leg);
        final l = leg < t.legs.length ? t.legs[leg] : null;
        if (leg == t.leg && l != null) {
          final (:title, :body) = Trip.lastCallText(l, math.min(Trip.nowStops, t.stopsLeft()));
          t.soundAlert(body, title: title, kind: 'now');
        }
      }
    } else if (!t.alerted.contains(leg)) {
      // Android shows nothing for a push with the app in front: sounded here, as if found here.
      t.alerted.add(leg);
      if (leg == t.leg) t.soundAlert(text);
    }
    notifyListeners();
  }

  // ---------- what's said ----------

  bool get _toCheckpoint {
    final t = Trip.I;
    if (t.legs.isEmpty) return false;
    final last = t.legs.last;
    return (last.alight != null && BusNet.isCheckpoint(last.alight!)) || BusNet.nearCheckpoint(last.points.last);
  }

  /// The notes the trip shows now: your bus's next times, going by the clock, other direct buses, a switch to undo, where
  /// to board, alerts about its buses, a lost last bus, a faster way, and for a checkpoint, MyICA
  /// (its button only on a phone, as the site has it).
  List<TripNote> notes() {
    final t = Trip.I;
    if (!t.active) return const [];
    final out = <TripNote>[];
    // "On the 228?", first of all, as it needs an answer: no answer is yes.
    if (t.asking) {
      out.add(TripNote(t.askText(), tone: 'warn', action: tr('trip.yesOnIt', "Yes, I'm on it"), onAction: t.onBoardYes, second: tr('trip.notThisOne', 'Not this one'), onSecond: t.notThisOne));
    }
    // A stop you need being skipped, before your bus's times: they're no use there, and the bar has
    // room for one note.
    bool skipped(MapEntry<int, TripWord> e) => e.value.kind == 'skip' && _stillSaid(e.key, e.value);
    for (final e in _lastHeard.entries.where(skipped)) {
      out.add(TripNote(e.value.text, tone: 'error'));
    }
    // Your bus's next times while you wait for it, first, so the bar's one note says it; its
    // stop's timings on a tap or Timings.
    final mine = mineText();
    if (mine != null) {
      final leg = t.current!;
      void open() => StopScreen.open(leg.board!, service: busesAt(leg, leg.board!));
      out.add(TripNote(mine, tone: 'info', action: tr('trip.timings', 'Timings'), onAction: open, onTap: open));
    }
    // Without a good fix, going by the clock: said, so that a dot standing still makes sense.
    final current = t.current;
    if (current != null && current.ride) {
      final age = When.nowMs() - t.lastFixAt;
      if (t.followingBus) {
        // No good fix, but your bus is on LTA's arrivals (Trip._followBus).
        out.add(TripNote(tr('trip.followingBus', 'Following your bus by its live position.'), tone: 'info'));
      } else if (t.roughOnly) {
        // Approximate location (precise turned off for the app): too rough to follow a ride by.
        out.add(TripNote(tr('trip.roughLocation', "Location approximate: going by the clock. Tap I'm here by the stop you're at."), tone: 'info'));
      } else if (t.lastFixAt == 0 || age > 120000) {
        out.add(TripNote(tr('trip.noLocation', 'No location: going by the clock.'), tone: 'info'));
      } else if (age > 60000 || (t.here?.accuracy ?? 0) > 500) {
        out.add(TripNote(tr('trip.weakLocation', 'Location weak: going by the clock.'), tone: 'info'));
      }
      // The other buses that go straight there, while you wait for yours.
      if (!t.boarded) {
        final also = Trip.directBuses(current);
        if (also.isNotEmpty) out.add(TripNote('${tr('nav.alternate_buses', 'Also direct:')} ${also.join(', ')}', tone: 'info'));
      }
    }
    if (t.switchedNote != null) {
      out.add(TripNote(t.switchedNote!, tone: 'warn', action: tr('trip.undo', 'Undo'), onAction: _undoSwitch));
    }
    if (boardText != null && !t.boarded) out.add(TripNote(boardText!, tone: 'info'));
    for (final e in _lastHeard.entries.where((e) => !skipped(e))) {
      // Once it's been switched for that, the note above says so.
      if (_stillSaid(e.key, e.value) && t.switchedNote != e.value.text) out.add(TripNote(e.value.text, tone: _isLost(e.value) ? 'error' : 'warn'));
    }
    // A last bus lost, or a stop skipped: the way found, to take; or none, with Navigate to look for
    // yourself.
    if (_lastHeard.entries.any((e) => _stillSaid(e.key, e.value) && _isLost(e.value) && (t.switchedNote == null || e.value.kind == 'skip'))) {
      final a = _another;
      final located = t.here != null && When.nowMs() - t.lastFixAt < 120000;
      if (a == null) {
        out.add(TripNote(tr('trip.findingAnother', 'Finding another way…'), tone: 'info'));
      } else {
        out.add(TripNote(
          _anotherText(),
          tone: 'info',
          action: a.way == null ? null : tr('trip.reroute', 'Reroute'),
          onAction: a.way == null ? null : () => _switchToAnother('${tr('trip.rerouted', 'Rerouted.')} ${tr('trip.now', 'Now: {now}', {'now': _anotherText(lead: false)})}'),
          second: located ? tr('trip.navFromHere', 'Navigate from here') : tr('trip.seeAllWays', 'See all ways'),
          onSecond: () => located ? openNav(from: NavEnd(tr('nav.yourLocation', 'Your location'), 0, 0, here: true), to: a.to) : openNav(from: a.from, to: a.to),
        ));
      }
    }
    final tn = _trafficNote();
    if (tn != null) {
      final leg = t.legs[tn.i];
      out.add(TripNote(
        '${tn.text} ${tr('trip.seeOnMap', 'See it on the map')}',
        tone: 'warn',
        onTap: () => LiveMap.traffic(leg.points, names: leg.names, title: tr('trip.busTo', 'Bus {no} to {stop}', {'no': leg.service ?? leg.label, 'stop': leg.to})),
      ));
    }
    final f = _faster;
    if (f != null) {
      out.add(TripNote(
        _fasterText(),
        tone: 'info',
        action: tr('trip.reroute', 'Reroute'),
        onAction: _takeFaster,
        second: tr('trip.keepMyWay', 'Keep my way'),
        onSecond: () {
          _fasterKept = (at: When.nowMs(), saves: f.saves);
          _faster = null;
          notifyListeners();
        },
      ));
    }
    if (_toCheckpoint) {
      out.add(TripNote(
        tr('app.myicaNote', 'Have your MyICA QR code ready for immigration.'),
        // ICA's app is a phone's: the desktop app has no button to open it.
        action: Native.has('desktop') ? null : tr('trip.myica', 'MyICA'),
        onAction: Native.has('desktop') ? null : () => Native.call('SgBus', 'openApp', {'name': 'myica'}).catchError((_) => null),
      ));
    }
    return out;
  }
}

/// The notes, as a column of rows for the trip's screen and bar.
class TripNotes extends StatelessWidget {
  const TripNotes({super.key, this.compact = false, this.onMore});

  /// Under the trip bar (bug report 20261113-7K2S): the first note only, in two lines at most
  /// and with small buttons, so the bar and its note don't fill a phone's screen. The whole of
  /// it is on the trip screen, which [onMore] opens where the note does nothing else on a tap.
  final bool compact;
  final VoidCallback? onMore;

  @override
  Widget build(BuildContext context) => ListenableBuilder(
        listenable: TripWatch.I,
        builder: (context, _) {
          final notes = TripWatch.I.notes();
          if (notes.isEmpty) return const SizedBox.shrink();
          final scheme = Theme.of(context).colorScheme;
          return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            for (final n in compact ? notes.take(1) : notes)
              Material(
                color: switch (n.tone) {
                  'error' => scheme.errorContainer,
                  'warn' => const Color(0xFFFFE0B2),
                  _ => scheme.secondaryContainer,
                },
                child: InkWell(
                  onTap: n.onTap ?? (compact ? onMore : null),
                  child: Padding(
                    padding: compact ? const EdgeInsets.fromLTRB(12, 4, 4, 4) : const EdgeInsets.fromLTRB(12, 6, 6, 6),
                    child: TripNoteRow(n, compact: compact),
                  ),
                ),
              ),
          ]);
        },
      );
}

/// A note's words and its buttons. Its buttons never shrink, so two of them beside the words could
/// leave the words a column a letter wide on a phone (bug report 20261117-5YJ4): on the trip
/// screen two go on a row of their own under the words, and under the trip bar ([compact]) only
/// the main one shows, beside them, so the bar stays short; the other's on the trip screen.
class TripNoteRow extends StatelessWidget {
  const TripNoteRow(this.note, {super.key, this.compact = false});
  final TripNote note;
  final bool compact;

  // From the theme's own button words, so the look's font stays (a bare TextStyle has none).
  static ButtonStyle _smallOf(BuildContext context) => ButtonStyle(
        visualDensity: VisualDensity.compact,
        tapTargetSize: MaterialTapTargetSize.shrinkWrap,
        padding: const WidgetStatePropertyAll(EdgeInsets.symmetric(horizontal: 12)),
        textStyle: WidgetStatePropertyAll((Theme.of(context).textTheme.labelLarge ?? const TextStyle()).copyWith(fontSize: 13, fontWeight: FontWeight.w600)),
      );

  /// The words, with the buttons beside or under them.
  @override
  Widget build(BuildContext context) {
    final n = note;
    final scheme = Theme.of(context).colorScheme;
    final words = Text(n.text,
        maxLines: compact ? 2 : null,
        overflow: compact ? TextOverflow.ellipsis : null,
        style: TextStyle(color: n.tone == 'error' ? scheme.onErrorContainer : n.tone == 'warn' ? const Color(0xFF4E2A00) : scheme.onSecondaryContainer, fontSize: 13));
    final small = compact ? _smallOf(context) : null;
    final second = n.second == null ? null : TextButton(style: small, onPressed: n.onSecond, child: Text(n.second!));
    final action = n.action == null ? null : FilledButton.tonal(style: small, onPressed: n.onAction, child: Text(n.action!));
    if (second != null && action != null && !compact) {
      return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Padding(padding: const EdgeInsets.only(right: 6, top: 2), child: words),
        OverflowBar(alignment: MainAxisAlignment.end, overflowAlignment: OverflowBarAlignment.end, spacing: 4, children: [second, action]),
      ]);
    }
    final button = action ?? second;
    return Row(children: [
      Expanded(child: words),
      ?button,
    ]);
  }
}
