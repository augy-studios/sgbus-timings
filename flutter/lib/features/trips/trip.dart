// The Get Off Alert (the site's js/trip.js, its core): while you're on a trip, the app follows your
// live location along each bus or train ride and alerts you about two stops before you get off,
// at a change or at the end. On by default; Settings turns it off (sgbus.getOffAlert).
//
// The trip's followed by the app's own service (TripPlugin): your location keeps coming with the
// screen off, the trip shows in a notification (its End trip ends it here too), and the alert
// sounds over the lock screen, in earphones only if Settings says so. Underground, where GPS
// gives out, it goes by the time each ride should take. Here it works out where you are: along
// a leg by the stop you're nearest past, along its road where that's known, a walk done once you're
// at its end, and on to a later ride as soon as a fix shows you already on it, though it never saw
// you get to the end of this part (_rideAhead).
//
// A bus is boarded once the fixes show you moving down its route (_noteMove), so waiting at the stop
// never counts as riding, and the clock waits with it. If the fixes then have you standing at the
// first stop after all, you're waiting again (_backAtStop). A fix that has you clearly not where the
// trip does moves it there, backwards if need be (_realign), and no fix moves you further than a bus
// or train could have gone (_reach). With no good fix on the leg for a minute the clock moves you on
// (_clockPos), no further than a fresh fix shows (_seenCap), and while you wait for a bus at the first
// stop it holds until that bus is due (_holdForBus). With no location, or only approximate location
// (precise turned off for the app), a bus ride is followed by your bus's own position on LTA's arrivals,
// as the server does (_followBus, api/_push/trip.js's whereNow), and I'm here on the timeline says
// where you are (imHere). A ride across the Causeway is followed in parts, getting off at each
// checkpoint (acrossTheCauseway).
//
// Change here (trip_change.dart) is a stop on the way: every way on from there to the trip's end is
// kept (ways), the one picked shown, and until you're on one the trip follows whichever you take:
// a fix down another way's first ride, or on approximate location the bus of one that leaves your
// stop with you (_wayAhead, _onSeen). The timeline lists them to pick by hand (takeWay).
//
// Trips come from Navigate (tripFromNav) and the route planner, and end as you arrive or with End
// trip; each is kept for Your trips under sgbus_trips, as the site keeps them.
import 'dart:async';
import 'dart:convert';
import 'dart:math' as math;

import 'package:material_ui/material_ui.dart';
import 'package:flutter/services.dart';

import '../../api/api.dart';
import '../../app/nav.dart';
import '../../app/shell.dart';
import '../../data/arrivals.dart';
import '../../data/campus.dart';
import '../../data/geo.dart';
import '../../data/journeys.dart';
import '../../data/location.dart';
import '../../data/network.dart';
import '../../data/stops.dart';
import '../../data/review_ask.dart';
import '../../data/rewards.dart';
import '../../data/store.dart';
import '../../data/when.dart';
import '../../i18n/i18n.dart';
import '../../native/native_bridge.dart';
import '../../theme/theme.dart';
import '../../widgets/common.dart';
import '../nav/nav_page.dart';
import '../nav/ways.dart';
import '../timings/campus_ui.dart' show ShuttleEndsNotice;
import 'live_updates.dart';
import 'trip_change.dart';
import 'trip_progress.dart';
import 'trip_strip.dart';
import 'trip_timeline.dart';
import 'trip_watch.dart';

class TripLeg {
  TripLeg({required this.kind, required this.label, required this.to, required this.points, required this.names, required this.minutes,
      this.wait = 0, this.service, this.board, this.alight, this.codes, this.route, this.color, this.lrt = false, this.foot = 'walk', this.afterVia,
      this.trainFrom, this.trainTo, this.shuttle});
  final String kind; // bus, train, walk
  final String label;
  final String to;
  final List<List<double>> points;
  final List<String> names;
  final double minutes;
  final double wait;
  final String? service;
  final String? board;
  final String? alight;
  final List<String>? codes;
  final String? route;
  final String? color;
  final bool lrt;
  /// A walk's way of going: walk, or cycle or drive (Are you walking?).
  final String foot;

  /// Navigate's stop on the way, on the part just after it: { label, lat, lng }.
  final Map<String, Object?>? afterVia;

  /// A train ride's stations, by their codes ("NS22", "NS24/NE6/CC1"), for Last train soon
  /// (trip_watch.dart), as the site's trip legs have them.
  final String? trainFrom;
  final String? trainTo;

  /// A shuttle ride's service, as its Navigate leg's `campus` has it: { uni, name, ends? }, for
  /// the trip's notice that it's ending (Campus.ending). Null on any other ride.
  final Map<String, Object?>? shuttle;

  bool get ride => kind != 'walk';

  /// As Navigate's leg, for Campus.ending: its mode, route, the stop it's boarded at and its
  /// shuttle.
  Map<String, Object?> get asNavLeg => {'mode': kind, 'route': service ?? route, 'from': {'code': board}, 'campus': shuttle};

  /// The ride cut short at its `k`th stop, for getting off there and going on another way.
  TripLeg cutAt(int k) {
    final n = points.length;
    if (k <= 0 || k >= n - 1) return this;
    return TripLeg(
      kind: kind,
      label: label,
      to: k < names.length && names[k].isNotEmpty ? names[k] : to,
      points: points.sublist(0, k + 1),
      names: names.length > k ? names.sublist(0, k + 1) : names,
      minutes: math.max(1, minutes * k / (n - 1)),
      wait: wait,
      service: service,
      board: board,
      alight: codes != null && k < codes!.length ? codes![k] : alight,
      codes: codes != null && codes!.length > k ? codes!.sublist(0, k + 1) : codes,
      route: route,
      color: color,
      lrt: lrt,
      afterVia: afterVia,
      trainFrom: trainFrom,
      trainTo: trainTo,
      shuttle: shuttle,
    );
  }

  Map<String, Object?> toJson() => {
        'kind': kind, 'label': label, 'to': to, 'points': points, 'names': names, 'minutes': minutes, 'wait': wait,
        'service': service, 'board': board, 'alight': alight, 'codes': codes, 'route': route, 'color': color, 'lrt': lrt,
        if (foot != 'walk') 'foot': foot,
        'afterVia': ?afterVia,
        'trainFrom': ?trainFrom,
        'trainTo': ?trainTo,
        'shuttle': ?shuttle,
      };

  static TripLeg from(Map j) => TripLeg(
        kind: '${j['kind']}',
        label: '${j['label']}',
        to: '${j['to'] ?? ''}',
        points: [for (final p in (j['points'] as List)) [(p[0] as num).toDouble(), (p[1] as num).toDouble()]],
        names: [for (final n in (j['names'] as List? ?? const [])) '$n'],
        minutes: ((j['minutes'] as num?) ?? 1).toDouble(),
        wait: ((j['wait'] as num?) ?? 0).toDouble(),
        service: j['service'] as String?,
        board: j['board'] as String?,
        alight: j['alight'] as String?,
        codes: (j['codes'] as List?)?.map((e) => '$e').toList(),
        route: j['route'] as String?,
        color: j['color'] as String?,
        lrt: j['lrt'] == true,
        foot: j['foot'] as String? ?? 'walk',
        afterVia: (j['afterVia'] as Map?)?.cast<String, Object?>(),
        trainFrom: j['trainFrom'] as String?,
        trainTo: j['trainTo'] as String?,
        shuttle: (j['shuttle'] as Map?)?.cast<String, Object?>(),
      );
}

/// A bus leg's road: its path, how far along it each stop is, and how far along it each of its points
/// is, for following you along it.
class TripRoad {
  TripRoad(this.path, this.stops, this.cum);
  final List<List<double>> path;
  final List<double> stops;
  final List<double> cum;

  static TripRoad? from(Object? path, Object? stops, int count) {
    if (path is! List || stops is! List || path.length < 2 || stops.length != count) return null;
    final pts = [for (final p in path) if (p is List && p.length >= 2) [(p[0] as num).toDouble(), (p[1] as num).toDouble()]];
    final cum = <double>[0];
    for (var k = 1; k < pts.length; k++) {
      cum.add(cum[k - 1] + metresAB(pts[k - 1], pts[k]));
    }
    // The stops as measured on the server, scaled to this measure of the path.
    final end = (stops.last as num).toDouble();
    final scale = end > 0 ? cum.last / end : 1.0;
    return TripRoad(pts, [for (final s in stops) (s as num).toDouble() * scale], cum);
  }

  /// The nearest point on it within Trip.onRoadM, from the stop before [from] on, as a stop index with
  /// a fraction by distance along the road. Null when you're off it.
  double? along(List<double> p, int from) {
    final kx = 111320 * math.cos(p[0] * math.pi / 180);
    const ky = 110540.0;
    final after = stops[math.max(0, math.min(stops.length - 1, from - 1))];
    var k0 = 0;
    while (k0 < path.length - 2 && cum[k0 + 1] <= after) {
      k0++;
    }
    double? bestD;
    var bestM = double.infinity;
    for (var k = k0; k < path.length - 1; k++) {
      final ax = path[k][1] * kx, ay = path[k][0] * ky;
      final dx = path[k + 1][1] * kx - ax, dy = path[k + 1][0] * ky - ay;
      final px = p[1] * kx - ax, py = p[0] * ky - ay;
      final len2 = dx * dx + dy * dy;
      final t = len2 == 0 ? 0.0 : ((px * dx + py * dy) / len2).clamp(0.0, 1.0);
      final m = math.sqrt(math.pow(px - t * dx, 2) + math.pow(py - t * dy, 2));
      // A later stretch has to be clearly nearer to win, where the road comes back along itself.
      if (m < bestM - (bestM <= Trip.onRoadM ? 15 : 0)) {
        bestD = cum[k] + t * (cum[k + 1] - cum[k]);
        bestM = m;
      }
    }
    if (bestD == null || bestM > Trip.onRoadM) return null;
    final last = stops.length - 1;
    var i = 0;
    while (i < last - 1 && stops[i + 1] <= bestD) {
      i++;
    }
    final span = stops[i + 1] - stops[i];
    return i + (span > 0 ? ((bestD - stops[i]) / span).clamp(0.0, 1.0) : 0.0);
  }
}

class Trip extends ChangeNotifier {
  Trip._();
  static final Trip I = Trip._();

  static const settingKey = 'sgbus.getOffAlert';
  static const savedKey = 'sgbus.trip';
  static const tripsKey = 'sgbus_trips';
  static const alertStops = 2;
  /// The last call, a stop before the end of a ride: "Ring the bell NOW" on a bus, "Get off at the
  /// next station" on a train, buzzing "NOW" in Morse code (the site's NOW_STOPS, js/trip.js).
  static const nowStops = 1;
  /// Given only once it's sure you've left the stop before the last (Augy, 29 November 2026), never
  /// as you come up to it or wait there (`past`, _surePast): on a bus by a good fix this share of the
  /// way on from that stop and further from it than the fix's accuracy plus [pastM]; on a train by
  /// such a fix, or underground by the clock [trainPastShare] of the way on. The site's PAST_SHARE,
  /// PAST_M and TRAIN_PAST_SHARE (js/trip.js); keep in step, and with api/_push/trip.js.
  static const pastShare = 0.15;
  static const pastM = 20.0;
  static const trainPastShare = 1 / 3;
  static const goodFixM = 150.0;
  static const walkArriveM = 40.0;

  // Already on a later ride (_rideAhead): this far from its first stop, and this far down it.
  static const leftStopM = 150.0;
  static const moveStops = 0.5;
  // Near enough to a stop on a leg to say you're there, and as much of the straight line between
  // two stops as the road may bend away from it.
  static const onRouteM = 250.0;
  static const bendShare = 0.3;
  // From a walk: how much further from its end than you've been, once your pace says you've
  // stopped walking, and with nothing to say so.
  static const walkLeftM = 100.0;
  static const walkLeftUnsureM = 300.0;
  // Which way along a ride: this much further on than a fix from this long ago, up to the last.
  static const moveM = 150.0;
  // Near enough to a bus's road to be on it.
  static const onRoadM = 100.0;
  static const _moveWindowMs = 10 * 60000;
  static const _moveSampleMs = 3000;
  // Rough fixes are good enough to tell you're nowhere near where the trip has you, not to move on.
  static const roughFixM = 500.0;
  static const realignM = 400.0;
  // With no good fix on the leg for this long, it goes by the clock.
  static const fixStaleMs = 60000;
  static const _holdCheckMs = 30000;
  // Following your bus on LTA's arrivals (_followBus): how often it's looked up; how far, in stops,
  // a bus may be from where yours should be and still be taken for it (MATCH_STOPS in
  // api/_push/trip.js); and, waiting at the stop, how lately a bus must have left it to have
  // taken you (no earlier than the part began, or I'm here put you there), and how far past the
  // stop it must be to have left. With an approximate fix, a bus
  // further from it than its accuracy and this isn't yours.
  static const _busEveryMs = 30000;
  static const _matchStops = 2.0;
  static const _busLeftMs = 90000;
  static const _busLeftStops = 0.2;
  static const _busRoughSlackM = 1000.0;
  // How long "On the 228?" stays asked: no answer by then is yes.
  static const _askForMs = 3 * 60000;
  // The fastest a bus or a train goes, for how far you could have got, with room for the GPS.
  static const _maxKmh = {'bus': 80.0, 'train': 100.0};
  static const _reachSlackM = 400.0;
  // A ride's parts across the Causeway are timed from their distance, metres a minute.
  static const _hopMPerMin = 250.0;
  static const _headingMinMs = 10000;
  static const _recentKeepMs = 180000;
  static const _recentSampleMs = 3000;
  // Your pace (Pace.java) goes by after this with no word from it.
  static const _paceFreshMs = 10000;
  // Going at a bus or train's speed, by the fix's own speed, km/h.
  static const _notWalkingKmh = 8.0;

  static bool get enabled => Store.I.get(settingKey) != 'off';

  /// Spoken stops (Settings): each stop said as it comes, and the alerts, in earphones only
  /// (StopSpeaker.java). Off until turned on. The site's js/speak.js keeps it under the same key.
  static const speakKey = 'sgbus_speak_stops';
  static bool get speaking => Store.I.get(speakKey) == 'true';

  /// Says [text] in the phone's voice, in earphones only. Answers whether it will be.
  static Future<bool> speak(String text) async {
    if (!Native.has('trip') || text.isEmpty) return false;
    try {
      final r = await Native.call('Trip', 'speak', {'text': text, 'lang': I18n.I.lang});
      return r?['said'] == true;
    } catch (_) {
      return false;
    }
  }

  /// Heard once as it's turned on, so you know it works; with no earphones in, a note says so.
  static Future<void> sampleSpeech(BuildContext context) async {
    final messenger = ScaffoldMessenger.maybeOf(context);
    final said = await speak(tr('speak.sample', 'Stops will be said like this. Next stop: Orchard Station.'));
    if (!said) messenger?.showSnackBar(SnackBar(content: Text(tr('speak.needEarphones', "Put earphones or hearing aids in to hear the stops. With none in, nothing's said."))));
  }

  String? id;
  String title = '';
  List<TripLeg> legs = [];
  Map<String, Object?>? from;
  Map<String, Object?>? to;
  int leg = 0;
  double pos = 0; // stops along the leg, fractional
  bool boarded = false;

  /// Still waiting to get on the ride you're on: not boarded, and not half a stop along it either
  /// (the site's tripStrip and minutesTo, in step with them).
  bool get waiting => current?.ride == true && !boarded && pos < 0.5;
  final Set<int> alerted = {};
  /// The rides whose last call was given (nowStops).
  final Set<int> nowAlerted = {};
  /// The ride it's sure you've left the stop before the last on (_surePast), or -1.
  int past = -1;
  /// Whether the trip's end was said ("END" in Morse code), here or by the server.
  bool endAlerted = false;
  int startedAt = 0;
  int legStartedAt = 0;
  /// When the trip was last moved by hand (Back or Next), for the server.
  int movedAt = 0;
  /// The Get Off Alert's words, kept on the bar until you pass another stop.
  String? _alertText;
  int _alertLeft = -1;
  /// A change the trip made to itself, said on the bar with Undo (trip_watch.dart).
  String? switchedNote;
  Map<String, Object?>? _before;
  int lastFixAt = 0;
  /// When a good fix last put you on the leg: without one for fixStaleMs, the clock moves you on.
  int onLegAt = 0;
  /// When a fix last moved the trip back to where you really are, for the server.
  int realignedAt = 0;
  /// Location refused: the clock's all there is.
  bool noLocation = false;
  /// Only fixes too rough to follow you by (over roughFixM) with no good one lately: approximate
  /// location, precise turned off for the app. The clock's all there
  /// is, as with none, till a good fix comes; I'm here on the timeline says where you are (imHere).
  bool roughOnly = false;

  /// The clock's all the trip has: location refused, or only rough fixes.
  bool get clockOnly => noLocation || roughOnly;

  /// No good fix for fixStaleMs: the trip's going by the clock, and the timeline offers I'm here.
  bool get byClock => lastFixAt == 0 || When.nowMs() - lastFixAt > fixStaleMs;

  /// The bus followed on LTA's arrivals while the location can't follow you (_followBus): where it
  /// was along the leg, and when.
  ({double pos, int t, String? service})? busTrack;

  /// A bus taken as boarded on a guess, LTA's or the clock's, with no location to see you get on:
  /// the part asked about, and when. "On the 228?" on the trip's bar and its notification, till
  /// answered or _askForMs, no answer meaning yes (onBoardYes, notThisOne).
  int? boardAsk;
  int boardAskAt = 0;

  /// Asking whether you got on the bus that's just left (boardAsk).
  bool get asking => active && boardAsk == leg && When.nowMs() - boardAskAt <= _askForMs;

  /// Change here's ways on (trip_change.dart): every way from its stop to the trip's end. From
  /// legs[waysFrom] on, legs is ways[way]. Till you're on one, the trip follows whichever you take.
  List<List<TripLeg>>? ways;
  int waysFrom = -1;
  int way = 0;

  /// A way's first bus or train ride, or null for a way that's all walking.
  static TripLeg? firstRideOf(List<TripLeg> w) => w.where((l) => l.ride).firstOrNull;

  /// Change here's ways are still yours to pick from: you're on the way to the first ride of the way
  /// the trip has, or waiting for it, not on board.
  bool get waysOpen {
    final ws = ways;
    if (!active || ws == null || ws.length < 2 || way >= ws.length || leg < waysFrom) return false;
    final first = ws[way].indexWhere((l) => l.ride);
    if (first == -1) return leg == waysFrom;
    final at = waysFrom + first;
    return leg < at || (leg == at && !boarded);
  }

  /// Another of Change here's ways, picked on the timeline: the trip from its start.
  void takeWay(int w) {
    if (!waysOpen || w == way) return;
    _takeWay(w, onBoard: false);
    _changed();
  }

  /// The trip as way [w] of Change here's from where they start: at its first ride, not yet on board
  /// with [onBoard] (the caller boards it), or from its start. The trip as it was is kept for Undo.
  void _takeWay(int w, {required bool onBoard, String? note}) {
    final ws = ways;
    if (ws == null || w < 0 || w >= ws.length || w == way) return;
    _before = _snapshot();
    // Off the ride cut short at the change, though the trip never saw you get to its end.
    if (leg < waysFrom) {
      _judge(leg);
      final t = times[leg];
      if (current?.ride == true) times[leg] = (boardAt: t?.boardAt, offAt: When.nowMs());
    }
    legs = [...legs.take(waysFrom), ...ws[w]];
    seen = [...seen.take(waysFrom), ...List<Map<String, dynamic>?>.filled(ws[w].length, null)];
    way = w;
    final o = wayOrigins;
    if (o != null && w < o.length && o[w] != null) origin = o[w];
    final first = ws[w].indexWhere((l) => l.ride);
    leg = waysFrom + (onBoard && first != -1 ? first : 0);
    pos = 0;
    boarded = false;
    _resetLeg();
    _fetchRoads();
    alerted.removeWhere((i) => i >= waysFrom);
    nowAlerted.removeWhere((i) => i >= waysFrom);
    times.removeWhere((i, _) => i >= waysFrom);
    _left.removeWhere((i, _) => i >= waysFrom);
    if (past >= waysFrom) past = -1;
    switchedNote = note;
  }

  /// Another of Change here's ways that a good fix has you on: down its first ride and past its first
  /// stop, as _rideAhead has it, and not on the first ride of the way the trip has as well (two buses
  /// along the same road). Its index and how far along, or null.
  ({int way, double along})? _wayAhead(List<double> p) {
    final ws = ways;
    final l = current;
    if (ws == null || l == null || _pace == 'walking') return null;
    // Or still on the ride cut short at the change, the fix no longer on it.
    final offTheRide = active && ws.length > 1 && leg == waysFrom - 1 && l.ride && _along(l, p, pos.floor()) == null;
    if (!waysOpen && !offTheRide) return null;
    final mine = firstRideOf(ws[way]);
    if (mine != null && (alongLeg(mine.points, p, 0) ?? -1) >= moveStops) return null;
    for (var w = 0; w < ws.length; w++) {
      if (w == way) continue;
      final r = firstRideOf(ws[w]);
      if (r == null || r.points.length < 2 || metresAB(p, r.points.first) < leftStopM) continue;
      final along = alongLeg(r.points, p, 0);
      if (along == null || along < moveStops || _headingAlong(r, p) != 1) continue;
      return (way: w, along: along);
    }
    return null;
  }

  Map<String, Object?> _snapshot() => {
        'legs': legs, 'leg': leg, 'pos': pos, 'boarded': boarded, 'alerted': alerted.toList(), 'nowAlerted': nowAlerted.toList(), 'past': past,
        'seen': List.of(seen), 'ways': ways, 'waysFrom': waysFrom, 'way': way,
        // Where it goes, for Change destination's Undo (changeTo).
        'title': title, 'to': to, 'origin': origin, 'wayOrigins': wayOrigins,
      };

  /// The bus "On the 228?" names: the one that left, which may be one that also goes straight there.
  String? boardAskBus;

  void _askBoard(TripLeg l, {String? service}) {
    if (l.kind != 'bus' || !clockOnly) return;
    boardAsk = leg;
    boardAskAt = When.nowMs();
    boardAskBus = service != null && service.toUpperCase() != (l.service ?? '').toUpperCase() ? service : null;
  }

  /// Yes to "On the 228?": on it, as the trip has you.
  void onBoardYes() {
    if (boardAsk == null) return;
    boardAsk = null;
    _changed();
  }

  /// Not this one, to "On the 228?": back to waiting at the stop, for a bus that leaves after now.
  void notThisOne() {
    if (!asking) return;
    boardAsk = null;
    imHere(leg, 0);
  }

  /// I'm here on the timeline: straight away with no location or only approximate location; with
  /// precise location, only after fixStaleMs with no good fix, and not at a trip's start before
  /// the first, so it doesn't flash up and go.
  bool get offerHere {
    if (!active) return false;
    if (clockOnly) return true;
    final now = When.nowMs();
    return lastFixAt == 0 ? now - startedAt > fixStaleMs : now - lastFixAt > fixStaleMs;
  }

  /// Following your bus on LTA's arrivals lately, for the trip's note.
  bool get followingBus => busTrack != null && When.nowMs() - busTrack!.t <= 2 * _busEveryMs + 15000;
  int _busAt = 0;
  /// Where the clock goes on from: the last place it was sure of, and when.
  ({double pos, int t})? anchor;
  /// A fresh good fix, for how far the clock can go.
  ({List<double> p, double acc, int t})? _me;
  List<({double along, double m, int t})> _moves = [];
  /// Where you'd got to on each part left, for going back to it.
  final Map<int, ({double pos, ({double pos, int t})? anchor, bool boarded, int legStartedAt})> _left = {};
  final Map<int, ({int? boardAt, int? offAt})> times = {};
  bool arrived = false;
  Fix? here;
  /// What the location's seen of each ride (data/rewards.dart, RideCheck), kept with the trip.
  List<Map<String, dynamic>?> seen = [];
  /// The Navigate screen it was started from, for Back to Navigate: { kind: "nav", from, to, via }
  /// or { kind: "route", start, end }. When the trip takes another way, Navigate from where it
  /// changed on that way instead (wayOrigin); Undo puts it back.
  Map<String, Object?>? origin;
  /// Each of Change here's [ways]' Back to Navigate, for whichever you take (_takeWay).
  List<Map<String, Object?>?>? wayOrigins;
  /// Navigate's stop on the way, for There and back again.
  Map<String, Object?>? via;
  /// Are you walking? is asked once a trip (trip_change.dart).
  bool paceAsked = false;
  /// The app's last word on your pace (Pace.java): walking, riding or still, and when.
  String? paceState;
  int paceAt = 0;
  /// Asks Are you walking? (trip_change.dart), going at `kmh` on a walk.
  static void Function(double kmh)? askPace;

  NativeListener? _loc;
  NativeListener? _end;
  NativeListener? _notOn;
  StreamSubscription<Fix>? _watch;
  Timer? _tick;

  bool get active => id != null;
  TripLeg? get current => active && leg < legs.length ? legs[leg] : null;

  /// The stop where the trip next gets off a bus, for the bus route's "Get off here"
  /// (BusScreen): the bus ride you're on, or the next one ahead. Null when there's none. In step
  /// with the site's Trip.getOff (js/trip.js) and get_off_stop in telegram-bot/src/bot_trips.py.
  ({String code, String? service})? get getOffStop {
    if (!active || arrived) return null;
    for (var i = leg; i < legs.length; i++) {
      final l = legs[i];
      if (l.kind != 'bus') continue;
      final code = l.alight ?? ((l.codes?.isNotEmpty ?? false) ? l.codes!.last : null);
      if (code != null) return (code: code, service: l.service);
    }
    return null;
  }

  // ---------- starting and stopping ----------

  /// Whether a new trip may start (Augy, 6 December 2026): with one still going, Start trip asks
  /// first, as starting another ends it the way End trip does (stop: arrived if you're off at its
  /// last ride's stop, else its rides so far earn their coins). One that's got there already
  /// doesn't ask. In step with the site's Trip.okToStart (js/trip.js) and the bot's trip_start
  /// (telegram-bot/src/handlers/trips.py).
  Future<bool> okToStart() async {
    if (!active || arrived) return true;
    final context = AppNav.context;
    if (context == null) return true;
    final yes = await showDialog<bool>(
      context: context,
      builder: (c) => AlertDialog(
        content: Text(tr('trip.replaceConfirm', "You're on a trip: {trip}. End it and start this one? It earns uwuCoins for the rides so far.", {'trip': title})),
        actions: [
          TextButton(onPressed: () => Navigator.pop(c, false), child: Text(tr('places.cancel', 'Cancel'))),
          FilledButton(onPressed: () => Navigator.pop(c, true), child: Text(tr('trip.replaceYes', 'End it and start'))),
        ],
      ),
    );
    return yes == true;
  }

  Future<void> start({required String title, required List<TripLeg> legs, Map<String, Object?>? from, Map<String, Object?>? to, Map<String, Object?>? via, Map<String, Object?>? origin}) async {
    _recent.clear();
    _nearLeg = null;
    _nearEnd = double.infinity;
    if (legs.isEmpty) return;
    if (active) await stop(record: true);
    legs = acrossTheCauseway(legs);
    this.origin = origin;
    _alertText = null;
    id = '${DateTime.now().millisecondsSinceEpoch.toRadixString(36)}${math.Random().nextInt(1 << 30).toRadixString(36)}';
    this.title = title;
    this.legs = legs;
    this.from = from ?? {'label': legs.first.names.isNotEmpty ? legs.first.names.first : '', 'lat': legs.first.points.first[0], 'lng': legs.first.points.first[1]};
    this.to = to ?? {'label': legs.last.to, 'lat': legs.last.points.last[0], 'lng': legs.last.points.last[1]};
    leg = 0;
    pos = 0;
    _spoke = null;
    boarded = false;
    _resetLeg();
    onLegAt = 0;
    realignedAt = 0;
    _me = null;
    _left.clear();
    alerted.clear();
    nowAlerted.clear();
    past = -1;
    endAlerted = false;
    times.clear();
    arrived = false;
    seen = List.filled(legs.length, null);
    this.via = via;
    paceAsked = false;
    _paceFixes.clear();
    lastFixAt = 0;
    roughOnly = false;
    busTrack = null;
    _busAt = 0;
    boardAsk = null;
    ways = null;
    wayOrigins = null;
    waysFrom = -1;
    way = 0;
    // The last trip's note of a change and its Undo, which would put that trip back (bug report
    // 20261230-NVUU).
    switchedNote = null;
    _before = null;
    startedAt = legStartedAt = When.nowMs();
    _save();
    await _follow();
    notifyListeners();
  }

  Future<void> _follow() async {
    _fetchRoads();
    noLocation = !await Locate.allowed().catchError((_) => false);
    if (!active) return;
    _tick?.cancel();
    _tick = Timer.periodic(const Duration(seconds: 15), (_) => _onTick());
    if (Native.has('trip')) {
      _loc?.cancel();
      _end?.cancel();
      _notOn?.cancel();
      _loc = Native.on('Trip', 'location', (d) {
        if (d['lat'] is num && d['lng'] is num) {
          paceState = d['pace'] as String?;
          paceAt = When.nowMs();
          onFix(Fix((d['lat'] as num).toDouble(), (d['lng'] as num).toDouble(), accuracy: (d['accuracy'] as num?)?.toDouble(), speed: (d['speed'] as num?)?.toDouble()));
        }
      });
      _end = Native.on('Trip', 'end', (_) => stop(record: true));
      // Not this one, on the notification's "On the 228?".
      _notOn = Native.on('Trip', 'notOn', (_) => notThisOne());
      try {
        final note = _note();
        _noteSaid = jsonEncode(note);
        await Native.call('Trip', 'start', note);
        // The first trip on Android 16: where to turn on Live Updates, if it's off.
        unawaited(LiveUpdates.askOnce());
      } on NativeError catch (e) {
        AppNav.say(e.message);
      }
    } else {
      _watch?.cancel();
      _watch = Locate.watch().listen(onFix, onError: (_) {});
    }
  }

  Future<void> stop({bool record = true}) async {
    if (!active) return;
    // The ride you're on is judged as the trip ends; a trip that got there earns its feats and
    // coins (data/rewards.dart).
    _judge(leg);
    if (arrived) {
      _rewards();
      // After the last ride's judged, so its coins count.
      _endAlert();
    } else if (offLastRide) {
      // Ended by hand once off at the last ride's stop: that's arriving, as if you'd walked the
      // rest. Your trips keeps it as arrived, and it earns its coins and feats, but no "END" in
      // Morse code: you ended it yourself.
      arrived = true;
      _rewards();
    } else {
      // Ended sooner: the rides so far earn their coins, with nothing for getting there.
      Coins.tripPart(id!, [for (final l in legs) l.toJson()], seen, leg, name: title);
    }
    if (record) _record();
    _tick?.cancel();
    _loc?.cancel();
    _end?.cancel();
    _notOn?.cancel();
    await _watch?.cancel();
    if (Native.has('trip')) await Native.call('Trip', 'stop').catchError((_) => null);
    id = null;
    legs = [];
    Store.I.remove(savedKey);
    notifyListeners();
  }

  /// A trip running when the app was closed: picked up where it was.
  Future<void> resume() async {
    final s = Store.I.map(savedKey);
    if (s['id'] is! String || s['legs'] is! List) return;
    if (When.nowMs() - ((s['startedAt'] as num?) ?? 0) > 6 * 3600000) {
      Store.I.remove(savedKey);
      return;
    }
    id = s['id'] as String;
    title = '${s['title'] ?? ''}';
    legs = [for (final l in s['legs'] as List) TripLeg.from(l as Map)];
    from = (s['from'] as Map?)?.cast<String, Object?>();
    to = (s['to'] as Map?)?.cast<String, Object?>();
    leg = (s['leg'] as num?)?.toInt() ?? 0;
    pos = ((s['pos'] as num?) ?? 0).toDouble();
    boarded = s['boarded'] == true;
    startedAt = (s['startedAt'] as num?)?.toInt() ?? When.nowMs();
    legStartedAt = (s['legStartedAt'] as num?)?.toInt() ?? startedAt;
    alerted.addAll(((s['alerted'] as List?) ?? const []).map((e) => (e as num).toInt()));
    nowAlerted.addAll(((s['nowAlerted'] as List?) ?? const []).map((e) => (e as num).toInt()));
    past = (s['past'] as num?)?.toInt() ?? -1;
    endAlerted = s['endAlerted'] == true;
    seen = [for (var i = 0; i < legs.length; i++) i < ((s['seen'] as List?)?.length ?? 0) ? ((s['seen'] as List)[i] as Map?)?.cast<String, dynamic>() : null];
    via = (s['via'] as Map?)?.cast<String, Object?>();
    origin = (s['origin'] as Map?)?.cast<String, Object?>();
    paceAsked = s['paceAsked'] == true;
    onLegAt = (s['onLegAt'] as num?)?.toInt() ?? 0;
    realignedAt = (s['realignedAt'] as num?)?.toInt() ?? 0;
    final ws = s['ways'];
    ways = ws is List ? [for (final w in ws) if (w is List) [for (final l in w) TripLeg.from(l as Map)]] : null;
    waysFrom = (s['waysFrom'] as num?)?.toInt() ?? -1;
    way = (s['way'] as num?)?.toInt() ?? 0;
    if (ways != null && (ways!.length < 2 || waysFrom < 0 || way >= ways!.length)) ways = null;
    final wo = s['wayOrigins'];
    wayOrigins = ways != null && wo is List && wo.length == ways!.length ? [for (final o in wo) (o as Map?)?.cast<String, Object?>()] : null;
    final a = s['anchor'];
    anchor = a is Map && a['pos'] is num && a['t'] is num ? (pos: (a['pos'] as num).toDouble(), t: (a['t'] as num).toInt()) : null;
    await _follow();
    notifyListeners();
  }

  void _save() => Store.I.putJson(savedKey, {
        'id': id, 'title': title, 'legs': [for (final l in legs) l.toJson()], 'from': from, 'to': to, 'origin': origin, 'leg': leg, 'pos': pos,
        'boarded': boarded, 'startedAt': startedAt, 'legStartedAt': legStartedAt, 'alerted': alerted.toList(),
        'nowAlerted': nowAlerted.toList(), 'past': past, 'endAlerted': endAlerted,
        'seen': seen, 'via': via, 'paceAsked': paceAsked, 'onLegAt': onLegAt, 'realignedAt': realignedAt,
        if (ways != null) 'ways': [for (final w in ways!) [for (final l in w) l.toJson()]],
        if (ways != null) 'waysFrom': waysFrom,
        if (ways != null) 'way': way,
        if (ways != null && wayOrigins != null) 'wayOrigins': wayOrigins,
        if (anchor != null) 'anchor': {'pos': anchor!.pos, 't': anchor!.t},
      });

  Map<String, dynamic> _seenOf(int i) {
    while (seen.length < legs.length) {
      seen.add(null);
    }
    return seen[i] ??= {'fixes': 0, 'startAt': null, 'endAt': null, 'along': <int>[]};
  }

  void _judge(int i, {bool arrived = false}) {
    if (i < 0 || i >= legs.length || !legs[i].ride || id == null) return;
    RideCheck.done(legs[i].toJson(), _seenOf(i), id!, arrived: arrived);
  }

  /// Whether you've got off at the last ride's stop: the trip's on that ride or past it, and the
  /// location saw you reach its end (RideCheck's endAt). A ride skipped through with Next never
  /// was. In step with the site's offLastRide (js/trip.js) and the bot's _arrived
  /// (telegram-bot/src/bot_trips.py).
  bool get offLastRide {
    final last = legs.lastIndexWhere((l) => l.ride);
    return last != -1 && leg >= last && last < seen.length && seen[last]?['endAt'] != null;
  }

  void _rewards() {
    final legsJson = [for (final l in legs) l.toJson()];
    Coins.tripDone(id!, legsJson, seen, name: title);
    final last = legs.last.points.last;
    final v = via;
    final realRide = seen.any((x) => x?['ok'] == true);
    Feats.tripDone(
      start: legs.first.points.first,
      end: last,
      startedAt: startedAt,
      via: v != null && v['lat'] is num ? [(v['lat'] as num).toDouble(), (v['lng'] as num).toDouble()] : null,
      realRide: realRide,
    );
    // Google Play's review card, at a good moment (the Play copy only).
    if (realRide) ReviewAsk.tripDone();
  }

  // ---------- where you are ----------

  /// How far along a leg's points a point is, as a fractional index, and how far off it.
  static ({double along, double off}) project(List<List<double>> pts, List<double> p) {
    var best = (along: 0.0, off: double.infinity);
    final kx = 111320 * math.cos(p[0] * math.pi / 180);
    const ky = 110540.0;
    for (var i = 0; i < pts.length - 1; i++) {
      final ax = pts[i][1] * kx, ay = pts[i][0] * ky;
      final dx = pts[i + 1][1] * kx - ax, dy = pts[i + 1][0] * ky - ay;
      final px = p[1] * kx - ax, py = p[0] * ky - ay;
      final len2 = dx * dx + dy * dy;
      final t = len2 == 0 ? 0.0 : ((px * dx + py * dy) / len2).clamp(0.0, 1.0);
      final off = math.sqrt(math.pow(px - t * dx, 2) + math.pow(py - t * dy, 2));
      if (off < best.off) best = (along: i + t, off: off);
    }
    return best;
  }

  void onFix(Fix f) {
    if (!active) return;
    final acc = f.accuracy ?? 0;
    here = f;
    if (acc > roughFixM) {
      // Nothing better lately: the clock takes over, as with no location.
      if (!roughOnly && byClock) {
        roughOnly = true;
        _changed();
      }
      return;
    }
    var cur = current;
    if (cur == null) return;
    final p = [f.lat, f.lng];
    final now = When.nowMs();
    final good = acc <= goodFixM;
    if (good) _me = (p: p, acc: acc, t: now);
    if (good) {
      // Already on a later ride: on to it, on board.
      final ahead = _rideAhead(p, cur);
      _keepFix(p);
      if (ahead != -1) {
        while (leg < ahead) {
          _next();
        }
        cur = current!;
        _boardedNow(_along(cur, p, 0) ?? 0, cur);
      } else if (_wayAhead(p) case final w?) {
        // On another of Change here's ways: the trip takes it, on board, with Undo.
        final r = firstRideOf(ways![w.way])!;
        _takeWay(w.way, onBoard: true, note: tr('trip.tookWay', 'On {ride} now: the trip follows that way.', {'ride': _rideName(r)}));
        cur = current!;
        _boardedNow(w.along, cur);
      }
    }
    final l = cur;
    if (!l.ride) return _onWalkFix(f, p, l);
    RideCheck.see(l.toJson(), _seenOf(leg), p, f.accuracy ?? 999);
    _save();
    if (_realign(p, acc, l)) return;
    if (!good) return;
    if (_backAtStop(p, acc, l, f)) return;
    lastFixAt = now;
    noLocation = roughOnly = false;
    busTrack = null;
    boardAsk = null;
    // Alerted well before the stop, by the server about another bus: it can go off again.
    if (alerted.contains(leg) && _wellShort()) {
      alerted.remove(leg);
      nowAlerted.remove(leg);
      _unpast(leg);
      _alertText = null;
      realignedAt = now;
    }

    // Not yet on the bus for sure: you stay at the first stop, and the clock waits, until the fixes
    // show you moving along its route.
    if (!_underWay(l) && !_noteMove(p, _along(l, p, 0), acc, l)) {
      anchor = (pos: 0, t: now);
      _changed();
      return;
    }

    final far = _reach(l);
    // The nearest stop on this leg at or past the last one, so a fix that wobbles behind can't send
    // you back; _realign deals with one that's really somewhere else.
    final near = _roadOf(l) != null ? onRoadM : onRouteM;
    var best = -1;
    var bestM = double.infinity;
    for (var i = math.max(0, pos.floor() - 1); i < l.points.length; i++) {
      final m = metresAB(p, l.points[i]);
      if (m < bestM) {
        best = i;
        bestM = m;
      }
    }
    final tooFar = best != -1 && bestM <= near && best > far;
    if (best != -1 && bestM <= near && !tooFar) pos = math.max(pos, best.toDouble());
    // How far between stops, for the timeline's dot.
    final along = _along(l, p, pos.floor());
    if (along != null && along <= far) {
      pos = math.max(pos, along);
      onLegAt = now;
      if (_surePast(l, p, along, acc)) past = leg;
    }
    // Ahead of anywhere you could be: no move, and the clock's anchor kept as it was.
    if (tooFar || (along != null && along > far)) {
      _changed();
      return;
    }
    // The clock goes on from here if the fixes stop.
    anchor = (pos: pos, t: now);
    // A train the fixes have half a station on: on board, as the clock has it once past the wait.
    // Only a train gets here not yet boarded (a bus boards in _noteMove above).
    if (!boarded && pos >= 0.5) _boardedNow(pos, l);

    // Off the bus: walking, by your pace, near its last stop, once you're nearly there.
    final last = (l.points.length - 1).toDouble();
    if (l.kind == 'bus' && pos.floor() >= last - 1 && _pace == 'walking' && metresAB(p, l.points.last) <= onRouteM) pos = last;

    // Off at the end of this leg and already near the next one's first stop: on to it. Off a train
    // once it's stopped: the clock can have it at the station while it's still coming in, past the
    // stops of a bus from there.
    final after = leg + 1 < legs.length ? legs[leg + 1] : null;
    if (after != null && pos.floor() >= last && metresAB(p, after.points.first) <= onRouteM && !(l.kind == 'train' && _atSpeed(f))) return _next();
    _check();
  }

  // On a walk: how far along by how much nearer its end you are than its start, and there once
  // you're near it. Never back, so a wobbling fix doesn't undo the way walked.
  void _onWalkFix(Fix f, List<double> p, TripLeg l) {
    final acc = f.accuracy ?? 0;
    if (acc > goodFixM) return;
    final now = When.nowMs();
    lastFixAt = now;
    noLocation = roughOnly = false;
    if (!identical(_nearLeg, l)) {
      _nearLeg = l;
      _nearEnd = double.infinity;
    }
    final left = metresAB(p, l.points.last);
    _nearEnd = math.min(_nearEnd, left);
    final whole = metresAB(l.points.first, l.points.last);
    pos = math.max(pos, whole <= 0 ? 1.0 : (1 - left / whole).clamp(0.0, 1.0));
    anchor = (pos: pos, t: now);
    onLegAt = now;
    _watchPace(p, f.accuracy ?? 999, l);
    if (left <= walkArriveM + math.min(acc, 40)) pos = (l.points.length - 1).toDouble();
    _check();
  }

  /// Whether this leg is under way for sure: a bus once the fixes have shown you moving along its
  /// route. A train goes by the clock from the start, as GPS gives out underground, and so does any
  /// leg with location off or only rough.
  bool _underWay(TripLeg l) => boarded || l.kind != 'bus' || clockOnly;

  bool get _stale => When.nowMs() - onLegAt > fixStaleMs;

  /// Good fixes along the leg before boarding, one every _moveSampleMs. Boarded once you're really
  /// moving down the route, not a fix wobbling about the stop you wait at: leftStopM from the stop and
  /// moveM further down than a fix in the last while; or at or past the second stop and half a stop
  /// on from such a fix; or at any stop after the first, within onRoadM of it, or onRouteM of it and
  /// leftStopM from the stop. Says whether you're now on board.
  bool _noteMove(List<double> p, double? alongNow, double acc, TripLeg l) {
    final now = When.nowMs();
    // On foot: walking to the stop, or about it, not riding.
    if (_pace == 'walking') {
      _moves = [];
      return false;
    }
    // A rough fix can be leftStopM out on its own.
    final fromStop = metresAB(p, l.points.first) - math.max(0.0, acc - 50);
    // A stop by the one you got on at (across the road, on a route that comes back) doesn't count.
    var near = -1;
    var nearM = double.infinity;
    for (var i = 1; i < l.points.length; i++) {
      final d = metresAB(p, l.points[i]);
      if (d < nearM && metresAB(l.points[i], l.points.first) >= leftStopM) {
        near = i;
        nearM = d;
      }
    }
    final atStop = near != -1 && (nearM <= onRoadM || (fromStop >= leftStopM && nearM <= onRouteM));
    final along = alongNow ?? (atStop ? near.toDouble() : null);
    if (along == null) return false;
    final m = _metresAlong(l, along);
    final span = math.max(_moveWindowMs, (l.minutes * 60000).round());
    final moves = _moves.where((x) => now - x.t <= span).toList();
    final moved = atStop ||
        (fromStop >= leftStopM && moves.any((x) => m - x.m >= moveM)) ||
        (fromStop >= leftStopM && m >= moveM && _pace == 'riding') ||
        (along >= 1 && fromStop > onRoadM && moves.any((x) => along - x.along >= moveStops));
    final lastT = moves.isEmpty ? 0 : moves.last.t;
    _moves = now - lastT >= _moveSampleMs ? [...moves.skip(math.max(0, moves.length - 240)), (along: along, m: m, t: now)] : moves;
    // Going back up the route, towards the stop you get on at: on something else coming to it (a
    // train into the station there), not on board.
    if (!moved || _headingAlong(l, p) == -1) return false;
    _boardedNow(along, l, moves: moves);
    return true;
  }

  /// A fix has you clearly not where the trip does: it moves to the stop you're at, backwards if
  /// need be, for a clock that ran on while you waited somewhere GPS can't reach, or a stray fix that
  /// sent it ahead. Wobbles of a stop or two never set it off. Rough fixes count too. Says if it moved.
  bool _realign(List<double> p, double acc, TripLeg l) {
    if (l.points.length < 2) return false;
    final last = l.points.length - 1;
    final believed = math.min(last.toDouble(), _target(l));
    final i = believed.floor();
    final j = math.min(last, i + 1);
    final f = believed - i;
    final shownAt = [l.points[i][0] + (l.points[j][0] - l.points[i][0]) * f, l.points[i][1] + (l.points[j][1] - l.points[i][1]) * f];
    if (metresAB(p, shownAt) <= acc + realignM) return false;
    var best = -1;
    var bestM = double.infinity;
    for (var k = 0; k < l.points.length; k++) {
      final m = metresAB(p, l.points[k]);
      if (m < bestM) {
        best = k;
        bestM = m;
      }
    }
    if (best == -1 || bestM > acc + onRouteM) return false;
    // Ahead only once you're on board for sure, and not past where you could be by now; before that
    // only back to the first stop.
    if (best > believed && (!_underWay(l) || best > _reach(l))) return false;
    final now = When.nowMs();
    final good = acc <= goodFixM;
    pos = (good ? _along(l, p, 0) : null) ?? best.toDouble();
    anchor = (pos: pos, t: now);
    realignedAt = now;
    if (good) lastFixAt = onLegAt = now;
    noLocation = roughOnly = false;
    // Back at the first stop: you're waiting for the bus, not on it.
    if (best == 0) {
      boarded = false;
      _moves = [];
      times.remove(leg);
    }
    // Moved back before the alert stop: the alert that went off too early can go off again.
    if (pos.floor() < last - alertStops && alerted.contains(leg)) {
      alerted.remove(leg);
      _alertText = null;
    }
    if (pos.floor() < last - nowStops) {
      nowAlerted.remove(leg);
      _unpast(leg);
    }
    _changed();
    _check();
    return true;
  }

  /// On a bus taken as boarded, a stop or more on, but a good fix has you standing at the stop you get
  /// on at: you never got on (a train running beside its route set it off), and you're waiting again.
  /// Only in the first part of the ride, so a route that comes back near where it began isn't sent
  /// back. Says whether it moved you.
  bool _backAtStop(List<double> p, double acc, TripLeg l, Fix f) {
    if (l.kind != 'bus' || !boarded || clockOnly) return false;
    final last = l.points.length - 1;
    final believed = _target(l);
    if (believed < 1 || believed > math.max(2.0, last * 0.6)) return false;
    final fromStop = metresAB(p, l.points.first);
    if (fromStop > onRoadM / 2 + math.min(acc, onRoadM / 2)) return false;
    for (var k = 1; k < l.points.length; k++) {
      if (metresAB(p, l.points[k]) < fromStop) return false;
    }
    if (_atSpeed(f)) return false;
    final now = When.nowMs();
    pos = 0;
    anchor = (pos: 0, t: now);
    boarded = false;
    _moves = [];
    realignedAt = lastFixAt = onLegAt = now;
    roughOnly = false;
    times.remove(leg);
    if (alerted.remove(leg)) _alertText = null;
    nowAlerted.remove(leg);
    _unpast(leg);
    _changed();
    return true;
  }

  /// Alerted, but well before where it goes off: an alert from the server, which follows a bus rather
  /// than you, was about the wrong one, and your place here stands.
  bool _wellShort() => current?.ride == true && lastFixAt > 0 && When.nowMs() - lastFixAt <= fixStaleMs && stopsLeft() > alertStops + 1;

  // ---------- already on a later ride ----------

  final List<({List<double> p, int t})> _recent = [];
  TripLeg? _nearLeg; // the walk _nearEnd is for
  double _nearEnd = double.infinity; // the nearest you've been to its end

  /// Your pace, while the app's word on it is fresh.
  String? get _pace => paceState != null && When.nowMs() - paceAt <= _paceFreshMs ? paceState : null;

  bool _atSpeed(Fix f) => _pace == 'riding' || (f.speed ?? 0) * 3.6 > _notWalkingKmh;

  void _keepFix(List<double> p) {
    final now = When.nowMs();
    if (_recent.isNotEmpty && now - _recent.last.t < _recentSampleMs) return;
    _recent.removeWhere((f) => now - f.t > _recentKeepMs);
    _recent.add((p: p, t: now));
  }

  /// Where a point is along a leg, as a stop index with a fraction, from the stop before [from] on:
  /// on the nearest stretch between two stops, allowing for the road to bend away from the straight
  /// line. Null when it isn't on the leg.
  static double? alongLeg(List<List<double>> pts, List<double> p, int from) {
    final kx = 111320 * math.cos(p[0] * math.pi / 180);
    const ky = 110540.0;
    double? best;
    var bestM = double.infinity;
    for (var i = math.max(0, from - 1); i < pts.length - 1; i++) {
      final ax = pts[i][1] * kx, ay = pts[i][0] * ky;
      final dx = pts[i + 1][1] * kx - ax, dy = pts[i + 1][0] * ky - ay;
      final px = p[1] * kx - ax, py = p[0] * ky - ay;
      final len2 = dx * dx + dy * dy;
      final t = len2 == 0 ? 0.0 : ((px * dx + py * dy) / len2).clamp(0.0, 1.0);
      final m = math.sqrt(math.pow(px - t * dx, 2) + math.pow(py - t * dy, 2));
      if (m <= math.max(onRouteM, bendShare * math.sqrt(len2)) && m < bestM) {
        best = i + t;
        bestM = m;
      }
    }
    return best;
  }

  // ---------- a bus's road ----------

  final Expando<TripRoad> _roads = Expando();

  TripRoad? _roadOf(TripLeg l) => _roads[l];

  /// Each bus leg's road, for following it along the road it takes rather than a straight line from
  /// stop to stop. Without one, or until it's in, the straight lines do.
  void _fetchRoads() {
    final asked = id;
    for (final l in legs) {
      if (l.kind != 'bus' || l.points.length < 2 || _roads[l] != null) continue;
      Api.map('road', query: {'points': l.points.map((p) => '${p[0].toStringAsFixed(5)},${p[1].toStringAsFixed(5)}').join(';')}).then((r) {
        if (id != asked) return;
        final road = TripRoad.from(r['path'], r['stops'], l.points.length);
        if (road != null) _roads[l] = road;
      }).catchError((_) {});
    }
  }

  /// Where a point is along a leg, on its road if it has one and the road hasn't lost you.
  double? _along(TripLeg l, List<double> p, int from) => _roadOf(l)?.along(p, from) ?? alongLeg(l.points, p, from);

  double _metresAlong(TripLeg l, double along) {
    final pts = l.points;
    final i = math.min(pts.length - 1, along.floor());
    final j = math.min(pts.length - 1, i + 1);
    final road = _roadOf(l);
    if (road != null) return road.stops[i] + (road.stops[j] - road.stops[i]) * (along - i);
    var m = 0.0;
    for (var k = 0; k < i; k++) {
      m += metresAB(pts[k], pts[k + 1]);
    }
    return m + metresAB(pts[i], pts[j]) * (along - i);
  }

  double _posAtMetres(TripLeg l, double m) {
    final last = l.points.length - 1;
    var prev = 0.0;
    for (var i = 1; i <= last; i++) {
      final at = _metresAlong(l, i.toDouble());
      if (at >= m) return i - 1 + (at > prev ? (m - prev) / (at - prev) : 1);
      prev = at;
    }
    return last.toDouble();
  }

  /// The furthest along the leg you could be by now, from the last place the trip was sure of, at the
  /// fastest a bus or train goes. A stray fix further on than that doesn't move you.
  double _reach(TripLeg l) {
    final a = anchor;
    final kmh = _maxKmh[l.kind];
    if (a == null || kmh == null) return double.infinity;
    final last = (l.points.length - 1).toDouble();
    return _posAtMetres(l, _metresAlong(l, math.min(last, a.pos)) + math.max(0, When.nowMs() - a.t) / 1000 * (kmh / 3.6) + _reachSlackM);
  }

  // ---------- the clock ----------

  /// Where the trip has you: the last fix's place along the leg, or, without a recent good one, how
  /// far the ride should have got by the clock, whichever is further.
  double _target(TripLeg l) {
    final last = (l.points.length - 1).toDouble();
    var at = pos;
    if (_stale && _underWay(l)) at = math.max(at, _clockPos(l) ?? 0);
    return math.min(last, at);
  }

  /// How far the ride should have got by the clock, from the last place it was sure of (or the leg's
  /// start, once its wait is over). Null for a leg with no time to go by.
  double? _clockPos(TripLeg l) {
    if (l.minutes <= 0) return null;
    final last = l.points.length - 1;
    final from = anchor ?? (pos: 0.0, t: legStartedAt + (l.wait * 60000).round());
    final perStop = l.minutes / math.max(1, last);
    return math.min(math.min(last.toDouble(), _seenCap(l)), from.pos + math.max(0, When.nowMs() - from.t) / 60000 / perStop);
  }

  /// With a fresh good fix, however it fits the leg, the clock goes no further than it shows: on a
  /// walk, not to the end till you're near it; on a ride, half a stop past where it is along it, or a
  /// stop past where the trip was last sure of, if it's off the leg. No limit with no fresh fix:
  /// underground, the clock's all there is.
  double _seenCap(TripLeg l) {
    final me = _me;
    if (me == null || When.nowMs() - me.t > fixStaleMs) return double.infinity;
    final last = l.points.length - 1;
    if (!l.ride) {
      final left = metresAB(me.p, l.points.last);
      if (left <= walkArriveM + math.min(me.acc, 40)) return last.toDouble();
      return math.min(0.95, math.max(pos, 1 - left / math.max(1, metresAB(l.points.first, l.points.last))) + 0.1);
    }
    final from = (anchor?.pos ?? pos).floor();
    final along = _along(l, me.p, from);
    return along != null ? along + 0.5 : math.max(pos, anchor?.pos ?? 0) + 1;
  }

  int _holdCheckedAt = 0;

  /// Waiting at the first stop with no good fix, the clock holds until your bus is due, by its live
  /// timing there. Only before the clock has you halfway to the second stop, so a ride that has begun
  /// isn't pulled back by the next bus's timing.
  Future<void> _holdForBus(TripLeg l) async {
    final service = l.service, board = l.board;
    if (l.kind != 'bus' || service == null || board == null) return;
    if (math.max(pos, _clockPos(l) ?? 0) >= 0.5) return;
    final now = When.nowMs();
    if (now - _holdCheckedAt < _holdCheckMs) return;
    _holdCheckedAt = now;
    final asked = id;
    try {
      final a = await Arrivals.fetch(board, service);
      final s = a.services.where((s) => s.serviceNo.toUpperCase() == service.toUpperCase()).firstOrNull;
      final eta = s?.next?.etaMs;
      if (id != asked || !identical(current, l) || eta == null || eta <= 60000) return;
      anchor = (pos: 0, t: When.nowMs() + eta.round());
      pos = 0;
      _changed();
    } catch (_) {
      // No timing to go by: the clock carries on.
    }
  }

  /// With no location, or only approximate location, your bus followed by its own position: LTA's
  /// arrivals at the stop you get off at say where each bus heading there is, yours and the ones
  /// that also go straight there, and while you wait for the first ride of Change here's ways, each
  /// way's first bus from your stop too (_busCandidates). Waiting at the first stop, the furthest of
  /// those that have just left it took you, on whichever way it is; on board, it's the one nearest
  /// where you should be by now; then that bus, wherever it goes, back as well as on. An approximate
  /// fix rules out a bus well outside it. Without a bus LTA tracks, the clock goes on. In step with
  /// whereNow in api/_push/trip.js.
  Future<void> _followBus(TripLeg l) async {
    if (!clockOnly || l.kind != 'bus' || l.service == null || l.alight == null || l.points.length < 2) return;
    final now = When.nowMs();
    if (now - _busAt < _busEveryMs) return;
    _busAt = now;
    final asked = id;
    final cands = _busCandidates(l);
    try {
      final at = <String, Arrivals>{};
      for (final c in cands) {
        at[c.ride.alight!] ??= await Arrivals.fetch(c.ride.alight!);
      }
      if (id != asked || !identical(current, l) || !clockOnly) return;
      _onSeen([
        for (final c in cands)
          for (final s in at[c.ride.alight!]!.services)
            if (c.services.contains(s.serviceNo.toUpperCase()))
              for (final b in s.buses)
                if (b != null && !b.rough && b.lat != null && b.lng != null) (way: c.way, service: s.serviceNo, at: [b.lat!, b.lng!]),
      ]);
    } catch (_) {
      // No arrivals: the clock carries on.
    }
  }

  /// The buses that may be yours on bus leg [l]: its own and those that also go straight there, or
  /// only the one followed; and while Change here's ways are open and you wait for the first ride,
  /// each way's first bus from the same stop, with theirs. `way` null is the way the trip has.
  List<({int? way, TripLeg ride, Set<String> services})> _busCandidates(TripLeg l) {
    Set<String> of(TripLeg r) => {r.service!.toUpperCase(), for (final no in directBusesOf(r)) no.toUpperCase()};
    final track = busTrack;
    if (track != null && track.service != null) return [(way: null, ride: l, services: {track.service!.toUpperCase()})];
    final out = <({int? way, TripLeg ride, Set<String> services})>[(way: null, ride: l, services: of(l))];
    final ws = ways;
    if (ws != null && waysOpen && !boarded) {
      for (var w = 0; w < ws.length; w++) {
        if (w == way) continue;
        final r = firstRideOf(ws[w]);
        if (r != null && r.kind == 'bus' && r.service != null && r.alight != null && r.board == l.board && r.points.length >= 2) {
          out.add((way: w, ride: r, services: of(r)));
        }
      }
    }
    return out;
  }

  /// Where LTA has buses of the ride you're on (lat, lng), for tests: [service] (the leg's own if
  /// not given) on way [way] of Change here's (null for the way the trip has).
  @visibleForTesting
  void onBuses(List<List<double>> buses, {String? service, int? way}) =>
      _onSeen([for (final b in buses) (way: way, service: service ?? current?.service ?? '', at: b)]);

  void _onSeen(List<({int? way, String service, List<double> at})> buses) {
    var l = current;
    if (l == null || l.kind != 'bus' || !clockOnly) return;
    final now = When.nowMs();
    final fix = here;
    TripLeg? rideOf(int? w) => w == null || w == way ? l : (ways != null && w < ways!.length ? firstRideOf(ways![w]) : null);
    final seen = <({int? way, String service, double p})>[];
    for (final b in buses) {
      if (fix != null && fix.accuracy != null && metresAB([fix.lat, fix.lng], b.at) > fix.accuracy! + _busRoughSlackM) continue;
      final r = rideOf(b.way);
      final p = r == null ? null : alongLeg(r.points, b.at, 0);
      if (p != null) seen.add((way: b.way == way ? null : b.way, service: b.service, p: p));
    }
    double? closest(Iterable<double> list, double expect) {
      double? best;
      for (final p in list) {
        if ((p - expect).abs() <= _matchStops && (best == null || (p - expect).abs() < (best - expect).abs())) best = p;
      }
      return best;
    }

    final last = l.points.length - 1;
    final perStop = math.max(0.3, l.minutes / math.max(1, last));
    double stopsSince(int t) => math.max(0, now - t) / 60000 / perStop;
    final mine = seen.where((x) => x.way == null);
    final track = busTrack;
    double? pick;
    var service = track?.service;
    if (track != null) {
      pick = closest(mine.where((x) => track.service == null || x.service.toUpperCase() == track.service!.toUpperCase()).map((x) => x.p).where((p) => p >= track.pos - 0.3),
          track.pos + stopsSince(track.t));
      // Gone from the arrivals once nearly at the stop: it's there.
      if (pick == null && track.pos >= last - 1.5) pick = last.toDouble();
    } else if (boarded || pos >= 0.5) {
      final from = anchor?.pos ?? pos;
      final near = mine.where((x) => x.p >= from - 0.5).toList();
      pick = closest(near.map((x) => x.p), pos);
      service = near.where((x) => x.p == pick).firstOrNull?.service;
    } else {
      final since = stopsSince(math.max(legStartedAt, now - _busLeftMs)) + _busLeftStops + 0.05;
      final left = seen.where((x) => x.p >= _busLeftStops && x.p <= since).toList();
      if (left.isNotEmpty) {
        final took = left.reduce((a, b) => b.p > a.p ? b : a);
        // On another of Change here's ways: the trip takes it, on board.
        if (took.way != null) {
          _takeWay(took.way!, onBoard: true);
          l = current!;
        }
        pick = took.p;
        service = took.service;
      }
    }
    if (pick == null) return;
    final was = pos;
    final end = (l.points.length - 1);
    pos = math.min(end.toDouble(), pick);
    if (!boarded) {
      _boardedNow(pos, l);
      _askBoard(l, service: service);
    }
    anchor = (pos: pos, t: now);
    busTrack = (pos: pos, t: now, service: service);
    // Your bus, not the clock, has left the stop before the last: the last call can go.
    if (pos >= end - nowStops + pastShare) past = leg;
    // Moved back before the alert's stop: it can go off again.
    if (pos < was) {
      if (pos.floor() < end - alertStops && alerted.remove(leg)) _alertText = null;
      if (pos.floor() < end - nowStops) {
        nowAlerted.remove(leg);
        _unpast(leg);
      }
    }
    _check();
  }

  /// Which way you've gone along a leg lately: 1 down it, -1 back up it towards its start, 0 for
  /// neither, or without a fix on it to go by.
  int _headingAlong(TripLeg l, List<double> p) {
    final at = _along(l, p, 0);
    if (at == null) return 0;
    final now = When.nowMs();
    final m = _metresAlong(l, at);
    var way = 0;
    for (final f in _recent) {
      if (now - f.t < _headingMinMs) continue;
      final was = _along(l, f.p, 0);
      if (was == null) continue;
      final d = m - _metresAlong(l, was);
      if (d >= moveM) {
        way = 1;
      } else if (d <= -moveM) {
        way = -1;
      }
    }
    return way;
  }

  /// The next ride after this part, past any walk before it, if a good fix shows you already on it:
  /// [leftStopM] from its first stop and half a stop down its route. Then this part's over, though
  /// it never saw you get to its end: a walk whose end is off from where you waited, or a ride the
  /// fixes lost. From a walk, never while your pace says you're walking, and only once you're well
  /// further from its end than you've been, so walking to your stop past a later one isn't riding.
  /// From a ride, only once the fix isn't on it any more, so a ride that carries on along the same
  /// road doesn't end early, and only once the fixes have gone down the next one: a train beside
  /// its route, or coming the other way into the station it starts at, is still the train. The
  /// index of that ride, or -1.
  int _rideAhead(List<double> p, TripLeg l) {
    if (!l.ride) {
      final pace = _pace;
      if (pace == 'walking') return -1;
      final need = pace == 'still' || pace == 'riding' ? walkLeftM : walkLeftUnsureM;
      final near = identical(_nearLeg, l) ? _nearEnd : double.infinity;
      if (!(metresAB(p, l.points.last) - near >= need)) return -1;
    } else if (_along(l, p, pos.floor()) != null) {
      return -1;
    }
    var k = -1;
    for (var i = leg + 1; i < legs.length; i++) {
      if (legs[i].ride) {
        k = i;
        break;
      }
    }
    if (k == -1) return -1;
    final ride = legs[k];
    if (ride.points.length < 2 || metresAB(p, ride.points.first) < leftStopM) return -1;
    if ((_along(ride, p, 0) ?? 0) < moveStops) return -1;
    return !l.ride || _headingAlong(ride, p) == 1 ? k : -1;
  }

  /// On board for sure, this far along the part you're on: about as long ago as riding this far
  /// takes, by its own time per stop, though not before the last fix that still had you at the stop,
  /// nor before the part began.
  void _boardedNow(double along, TripLeg l, {List<({double along, double m, int t})> moves = const []}) {
    final now = When.nowMs();
    boarded = true;
    _moves = [];
    pos = math.max(pos, along);
    anchor = (pos: pos, t: now);
    final perStopMs = l.minutes / math.max(1, l.points.length - 1) * 60000;
    var board = math.max(legStartedAt, now - (along * perStopMs).round());
    for (final x in moves) {
      if (x.along < 0.25 && x.t > board) board = x.t;
    }
    times[leg] = (boardAt: math.min(now, board), offAt: null);
  }

  /// A ride across the Causeway as parts: to the checkpoint, across to the other, and on, as everyone
  /// gets off at each for immigration, so the alert says to. The time to clear (Settings' Immigration
  /// time, or by the time of day) is the wait before getting on again, half at each. Each part's
  /// minutes are from its own distance.
  static List<TripLeg> acrossTheCauseway(List<TripLeg> legs) {
    final out = <TripLeg>[];
    for (final l in legs) {
      final codes = l.kind == 'bus' && l.codes != null && l.codes!.length == l.points.length ? l.codes! : null;
      final crossings = <(int, String)>[];
      if (codes != null) {
        for (var k = 1; k < codes.length; k++) {
          final way = BusNet.crossing(codes[k - 1], codes[k]);
          if (way != null) crossings.add((k, way));
        }
      }
      if (crossings.isEmpty) {
        out.add(l);
        continue;
      }
      final own = int.tryParse(Store.I.get('sgbus_customs') ?? '');
      int clearing(String way) => own ?? When.customsMin(way, When.nowMs());
      final cuts = [0, for (final c in crossings) ...[c.$1 - 1, c.$1], codes!.length - 1];
      for (var p = 1; p < cuts.length; p++) {
        final a = cuts[p - 1], b = cuts[p];
        if (b <= a) continue;
        final pts = l.points.sublist(a, b + 1);
        var m = 0.0;
        for (var i = 1; i < pts.length; i++) {
          m += metresAB(pts[i - 1], pts[i]);
        }
        final crossing = crossings.where((c) => c.$1 == b && a == c.$1 - 1).firstOrNull;
        final after = crossings.where((c) => c.$1 == a).firstOrNull;
        final wait = crossing != null ? (clearing(crossing.$2) / 2).ceil().toDouble() : after != null ? (clearing(after.$2) / 2).floor().toDouble() : l.wait;
        out.add(TripLeg(
          kind: l.kind,
          label: crossing != null ? tr('trip.acrossCauseway', '{ride} across the Causeway', {'ride': l.label}) : l.label,
          to: b < l.names.length && l.names[b].isNotEmpty ? l.names[b] : l.to,
          points: pts,
          names: l.names.length > b ? l.names.sublist(a, b + 1) : l.names,
          minutes: m / _hopMPerMin,
          wait: wait,
          service: l.service,
          board: codes[a],
          alight: codes[b],
          codes: codes.sublist(a, b + 1),
          route: l.route,
          color: l.color,
          lrt: l.lrt,
          afterVia: a == 0 ? l.afterVia : null,
          shuttle: l.shuttle,
        ));
      }
    }
    return out;
  }

  // ---------- are you walking? ----------

  // Walking is about 5 km/h in Singapore; over notWalkingKmh for a minute or so of good fixes,
  // past even the fastest walkers with room for the GPS, isn't, unless the app's own word on
  // your pace says walking (a run for the bus). Not along the next ride (on it already), nor
  // this near the walk's end.
  static const notWalkingKmh = 8.0;
  static const _paceFixM = 50.0;
  static const _paceSampleMs = 3000;
  static const _paceSpanMs = 45000;
  static const _paceKeepMs = 90000;
  static const _paceNearEndM = 200.0;
  static const _paceStaleMs = 10000;
  final List<({List<double> p, double acc, int t})> _paceFixes = [];
  TripLeg? _paceLeg;

  void _watchPace(List<double> here, double accuracy, TripLeg l) {
    if (!identical(_paceLeg, l)) {
      _paceLeg = l;
      _paceFixes.clear();
    }
    if (paceAsked || accuracy > _paceFixM || l.foot != 'walk') return;
    final now = When.nowMs();
    if (_paceFixes.isEmpty || now - _paceFixes.last.t >= _paceSampleMs) {
      _paceFixes.removeWhere((f) => now - f.t > _paceKeepMs);
      _paceFixes.add((p: here, acc: accuracy, t: now));
    }
    final first = _paceFixes.first;
    if (now - first.t < _paceSpanMs) return;
    final kmh = math.max(0, metresAB(first.p, here) - (first.acc + accuracy) / 2) / ((now - first.t) / 1000) * 3.6;
    if (kmh <= notWalkingKmh) return;
    if (paceState == 'walking' && now - paceAt <= _paceStaleMs) return;
    final next = legs.indexed.where((e) => e.$1 > leg && e.$2.ride).firstOrNull?.$2;
    if (next != null && project(next.points, here).off <= math.max(80.0, accuracy)) return;
    if (metresAB(here, l.points.last) <= _paceNearEndM) return;
    // Not while the app's out of sight, where it'd go unseen.
    final shown = WidgetsBinding.instance.lifecycleState;
    if (askPace == null || (shown != null && shown != AppLifecycleState.resumed)) return;
    paceAsked = true;
    _save();
    askPace!(kmh.toDouble());
  }

  // Without a good fix on the leg for a minute, the clock moves you on: underground, and when GPS is off.
  /// For tests: the trip's tick, as its timer does it.
  @visibleForTesting
  void debugTick() => _onTick();

  void _onTick() {
    final l = current;
    if (l == null || !_stale || !_underWay(l)) return;
    _followBus(l);
    _holdForBus(l);
    final guess = _clockPos(l);
    if (guess == null) return;
    pos = math.max(pos, guess);
    // Underground, the clock's all a train has: past the station before the last once it's well on
    // from it. Never a bus: the clock can't be sure where it's got to.
    if (l.kind == 'train' && guess >= l.points.length - 1 - nowStops + trainPastShare) past = leg;
    // Past the wait, on the clock: a train you can't be seen on, or with no location at all.
    if (l.ride && !boarded && guess > 0) {
      boarded = true;
      times[leg] = (boardAt: When.nowMs(), offAt: null);
      _askBoard(l);
    }
    _check();
  }

  /// The alert, and on to the next part when this one's done: at the end of a walk, off a ride with a
  /// walk next, or from one train line to the next, where underground nothing but the clock can say
  /// you've changed, or with no location or only approximate location. Otherwise a ride waits for a
  /// fix near the next one's first stop. At the last stop of the last part, the trip's done.
  void _check() {
    if (_checkAlert()) {
      _spoke = (leg: leg, at: pos.floor());
    } else {
      _speakProgress();
    }
    if (!active) return;
    final l = current;
    if (l == null) return;
    if (stopsLeft() == 0) {
      final after = leg + 1 < legs.length ? legs[leg + 1] : null;
      // Reads as at the last stop, but the location, which saw you board, hasn't seen you there: not
      // ended yet, so the ride isn't cut off while you're still on the bus (RideCheck.holdEnd).
      if (_endHeld(l, after)) {
        _changed();
        return;
      }
      // With no location, or only approximate location, no fix will come to say you've changed.
      if (after == null || !l.ride || !after.ride || (l.kind == 'train' && after.kind == 'train') || clockOnly) return _next();
    }
    _changed();
  }

  /// Whether a good fix at `along` (stops along the leg) shows you've left the stop before the last
  /// for sure ([pastShare], [pastM]). The site's surePast.
  bool _surePast(TripLeg l, List<double> p, double along, double acc) {
    final last = l.points.length - 1;
    if (last < 1 || acc > goodFixM) return false;
    final stop = last - nowStops;
    return along >= stop + pastShare && metresAB(p, l.points[math.max(0, stop)]) > acc + pastM;
  }

  /// Not past the stop before the last on ride `i` after all: moved back, or a new place.
  void _unpast(int i) {
    if (past == i) past = -1;
  }

  int stopsLeft() {
    final l = current;
    if (l == null) return 0;
    return math.max(0, (l.points.length - 1) - pos.floor());
  }

  /// Where the next stop was last said: (leg, stop).
  ({int leg, int at})? _spoke;

  /// On a ride once you're on board, the next stop said each time you pass one ("Next stop: …";
  /// on a train, "Next station: …"), from Settings' Spoken stops. Not with an alert, which is
  /// said itself, nor for the last stop, which the alerts cover. As the site's speakProgress
  /// (js/trip.js).
  void _speakProgress() {
    final l = current;
    // Under way as the site's underWay has it: a bus once boarded, a train from the start.
    if (l == null || !l.ride || (!boarded && l.kind == 'bus')) return;
    final at = pos.floor();
    final spoke = _spoke?.leg == leg ? _spoke!.at : -1;
    if (at <= spoke) return;
    _spoke = (leg: leg, at: at);
    final next = at + 1;
    if (next >= l.points.length - 1 || stopsLeft() <= alertStops || !speaking) return;
    final stop = next < l.names.length && l.names[next].isNotEmpty ? l.names[next] : tr('trip.stopN', 'Stop {n}', {'n': next + 1});
    speak(l.kind == 'train' ? tr('trip.nextStation', 'Next station: {stop}.', {'stop': stop}) : tr('trip.nextStop', 'Next stop: {stop}.', {'stop': stop}));
  }

  /// Sounds the last call or the Get Off Alert when it's due; true if it did.
  bool _checkAlert() {
    final l = current;
    if (l == null || !l.ride || !boarded || !enabled) return false;
    final left = (l.points.length - 1) - pos;
    // The last call, a stop before the end: it stands for the Get Off Alert too, if that's not
    // gone yet, so a short ride doesn't buzz twice at once.
    if (past == leg && !nowAlerted.contains(leg)) {
      nowAlerted.add(leg);
      alerted.add(leg);
      final (:title, :body) = lastCallText(l, left.round());
      soundAlert(body, title: title, kind: 'now');
      _alertText = '$title. $body';
      _alertLeft = left.round();
      return true;
    }
    if (alerted.contains(leg) || left > alertStops + 0.1) return false;
    alerted.add(leg);
    final change = leg < legs.length - 1;
    // To the nearest stop: it's said as you come up to the stop two before the end.
    final n = left.round();
    final stop = l.names.isNotEmpty ? l.names.last : l.to;
    final body = n == 0
        ? tr('trip.getOffNow', 'Get off now at {stop}.', {'stop': stop})
        : n == 1
            ? (change ? tr('trip.getOffOneChange', 'Get off in 1 stop, at {stop}, to change.', {'stop': stop}) : tr('trip.getOffOne', 'Get off in 1 stop, at {stop}.', {'stop': stop}))
            : (change ? tr('trip.getOffManyChange', 'Get off in {n} stops, at {stop}, to change.', {'n': n, 'stop': stop}) : tr('trip.getOffMany', 'Get off in {n} stops, at {stop}.', {'n': n, 'stop': stop}));
    soundAlert(body);
    // The bar keeps saying so until you pass another stop.
    _alertText = body;
    _alertLeft = n;
    return true;
  }

  /// The last call's title and text: on a bus, ring the bell for the next stop; on a train, get off
  /// at the next station. Already at the stop (left 0), get off now. As the site's lastCallText.
  static ({String title, String body}) lastCallText(TripLeg l, int left) {
    final bus = l.kind == 'bus';
    final stop = l.names.isNotEmpty ? l.names.last : l.to;
    final title = bus
        ? tr('trip.ringNow', 'Ring the bell NOW')
        : left == 0
            ? tr('route.get_off_alert', 'Get Off Alert')
            : tr('trip.getOffNext', 'Get off at the next station');
    final body = left == 0
        ? tr('trip.getOffNow', 'Get off now at {stop}.', {'stop': stop})
        : bus
            ? tr('trip.nextStop', 'Next stop: {stop}.', {'stop': stop})
            : tr('trip.nextStation', 'Next station: {stop}.', {'stop': stop});
    return (title: title, body: body);
  }

  /// The alert's buzz, sound and notification, over the lock screen, in earphones only if Settings
  /// says so (TripPlugin.alert): the Get Off Alert's "OFF" in Morse code, or with `kind` 'now' the
  /// last call's "NOW", or 'end' the trip's "END" (no sound).
  void soundAlert(String body, {String? title, String? kind}) {
    if (Native.has('trip')) {
      Native.call('Trip', 'alert', {
        'title': title ?? tr('route.get_off_alert', 'Get Off Alert'),
        'body': body,
        'quiet': kind != 'end' && const ['true', 'on'].contains(Store.I.get('sgbus_getoff_earphones')),
        'kind': ?kind,
      }).catchError((_) => null);
      if (speaking) speak(title != null && kind != 'end' ? '$title. $body' : body.split('\n').first);
    } else {
      HapticFeedback.heavyImpact();
      AppNav.say(title != null ? '$title. $body' : body);
    }
  }

  // The fare's allowance for bends (NavWays' road and track factors, the site's js/ways.js).
  static const _sumRoadFactor = 1.15;
  static const _sumTrackFactor = 1.1;

  /// The trip's sums, for its end: what its rides cost by card, roughly, as Navigate has it
  /// (NavWays.fare, by the fare type in Settings), or null with nothing to pay or no fare known
  /// (across the Causeway); and how far it went, rides along their stops and walks straight, each
  /// with the fare's allowance for bends. As the site's tripSums in js/trip.js. A bus that isn't one
  /// of LTA's, once the routes are in, is a shuttle, and free.
  ({int? cents, int metres}) tripSums() {
    final across = legs.any((l) => l.kind == 'bus' && [l.board, l.alight].any((c) => c != null && BusNet.isCheckpoint(c)));
    final way = {
      'legs': [
        for (final l in legs)
          {
            'mode': l.ride ? l.kind : 'walk',
            'path': l.points,
            'route': l.service ?? l.route,
            if (l.kind == 'bus' && BusNet.ready && l.service != null && BusNet.serviceInfo(l.service!) == null) 'campus': true,
            if (across) 'customs': const [{}],
          },
      ],
    };
    final fare = NavWays.fare(way, category: (no) => BusNet.serviceInfo(no)?.cat);
    var m = 0.0;
    for (final l in legs) {
      var along = 0.0;
      for (var i = 1; i < l.points.length; i++) {
        along += metresAB(l.points[i - 1], l.points[i]);
      }
      m += along * (l.kind == 'train' ? _sumTrackFactor : _sumRoadFactor);
    }
    return (cents: fare?.cents, metres: m.round());
  }

  /// The summary under the trip's end: "About S$1.68 in fares · 12.3 km travelled · 23 uwuCoins
  /// earned", each part left out when there's none. [coins] null leaves the coins out.
  String summaryText(int? coins) {
    final (:cents, :metres) = tripSums();
    final distance = metres >= 1000 ? '${(metres / 1000).toStringAsFixed(1)} km' : '${(metres / 10).round() * 10} m';
    return [
      if (cents != null) tr('trip.endFare', 'About {fare} in fares', {'fare': NavWays.fareText(cents)}),
      if (metres > 0) tr('trip.endDistance', '{distance} travelled', {'distance': distance}),
      if (coins != null && coins > 0) tr('trip.endCoins', '{n} uwuCoins earned', {'n': coins}),
    ].join(' · ');
  }

  /// The trip's over, as you arrive: "END" in Morse code, with its summary and the coins it earned
  /// (data/rewards.dart, while coins are shown), unless the server said so already.
  void _endAlert() {
    if (endAlerted || !enabled) return;
    endAlerted = true;
    final end = (to?['label'] as String?) ?? (legs.isNotEmpty ? legs.last.to : '');
    final arrivedAt = tr('trip.arrivedAt', "You've arrived at {to}.", {'to': end});
    final coins = Coins.shown ? (Coins.forTrip([for (final l in legs) l.toJson()], seen)?.n ?? 0) : null;
    final summary = summaryText(coins);
    soundAlert(summary.isEmpty ? arrivedAt : '$arrivedAt\n$summary', title: tr('trip.endTitle', 'Trip ended'), kind: 'end');
  }

  /// The ride on now, the last before the trip's end or a walk to it, is held: see RideCheck.holdEnd.
  /// With no location, the clock's word stands. The site's endHeld (js/trip.js).
  bool _endHeld(TripLeg l, TripLeg? after) {
    if (!l.ride || clockOnly || (after != null && after.ride)) return false;
    return RideCheck.holdEnd(l.toJson(), leg < seen.length ? seen[leg] : null, When.nowMs() - legStartedAt);
  }

  void _next() {
    _judge(leg, arrived: leg >= legs.length - 1 && stopsLeft() == 0);
    final t = times[leg];
    if (current?.ride == true) times[leg] = (boardAt: t?.boardAt, offAt: When.nowMs());
    if (leg >= legs.length - 1) {
      arrived = true;
      AppNav.say(tr('trip.arrived', "You've arrived."));
      stop(record: true);
      return;
    }
    _left[leg] = (pos: pos, anchor: anchor, boarded: boarded, legStartedAt: legStartedAt);
    leg++;
    pos = 0;
    boarded = false;
    _resetLeg();
    legStartedAt = When.nowMs();
    _changed();
  }

  /// What goes with the part you're on, at a change of part.
  void _resetLeg() {
    anchor = null;
    busTrack = null;
    _busAt = 0;
    _moves = [];
    _nearLeg = null;
    _nearEnd = double.infinity;
    _alertText = null;
    onLegAt = When.nowMs() - fixStaleMs + 1000;
  }

  /// Back and Next on the bar: the part before, or on to the next. Back has it on again where you'd
  /// got to on it, or from its start if you'd finished it (the move on was wrong, so you hadn't), and
  /// your location takes it from there. Its alert, if you're back before its stop, and every alert
  /// after it, can go off again.
  void step(int by) {
    if (!active) return;
    // Next on the last part would end the trip, and that's what End the trip is for.
    if (by > 0 && leg >= legs.length - 1) return;
    if (by < 0 && leg == 0) return;
    movedAt = When.nowMs();
    if (by > 0) return _next();
    times.remove(leg);
    leg--;
    // Back on a ride judged not taken (moved on from too soon): it can be taken yet.
    final s = leg < seen.length ? seen[leg] : null;
    if (s != null && s['ok'] != true) s['judged'] = false;
    final l = legs[leg];
    final last = l.points.length - 1;
    final was = _left[leg];
    final t = times[leg];
    if (was != null && was.pos.floor() < last) {
      pos = was.pos;
      boarded = was.boarded;
      legStartedAt = was.legStartedAt;
      _resetLeg();
      anchor = was.anchor;
      times[leg] = (boardAt: t?.boardAt, offAt: null);
    } else {
      pos = 0;
      boarded = false;
      legStartedAt = When.nowMs();
      _resetLeg();
      times.remove(leg);
    }
    _left.removeWhere((i, _) => i >= leg);
    onLegAt = 0;
    arrived = false;
    alerted.removeWhere((i) => i > leg || (i == leg && pos.floor() < last - alertStops));
    nowAlerted.removeWhere((i) => i > leg || (i == leg && pos.floor() < last - nowStops));
    if (past > leg || (past == leg && pos.floor() < last - nowStops)) past = -1;
    _changed();
  }

  /// I'm here, from the timeline: you're at ride [j]'s [k]th stop, where the location can't say so
  /// (approximate only, precise turned off for the app; weak; or a trip started on the way). The parts
  /// before it are taken as done. Past a ride's first stop you're on board, and the clock goes on
  /// from there; at its first stop you're waiting for it. A good fix later moves you as ever.
  void imHere(int j, int k) {
    if (!active || j < leg || j >= legs.length || !legs[j].ride) return;
    final last = legs[j].points.length - 1;
    if (k < 0 || k > last || (j == legs.length - 1 && k == last)) return;
    movedAt = When.nowMs();
    while (leg < j) {
      _next();
      if (!active) return;
    }
    final l = current!;
    final now = When.nowMs();
    pos = k.toDouble();
    _moves = [];
    busTrack = null;
    _busAt = 0;
    boardAsk = null;
    if (k == 0) {
      boarded = false;
      times.remove(leg);
      // Waiting at the stop: the clock goes on once your bus is due (_holdForBus).
      anchor = null;
      legStartedAt = now;
    } else {
      _boardedNow(pos, l);
    }
    // Before the alert's stop again: it can go off again.
    if (k < last - alertStops && alerted.remove(leg)) _alertText = null;
    if (k < last - nowStops) {
      nowAlerted.remove(leg);
      _unpast(leg);
    }
    realignedAt = now;
    // The clock goes on from here straight away, not after a fix's minute.
    onLegAt = now - fixStaleMs - 1;
    _spoke = (leg: leg, at: k);
    _check();
  }

  /// Another way from here on, in place of the rest of this one: the trip as it was is kept
  /// for Undo.
  void replan(List<TripLeg> next, {String? note}) {
    if (!active || next.isEmpty) return;
    _before = _snapshot();
    next = acrossTheCauseway(next);
    // Change here's ways are for the trip they were found for.
    ways = null;
    wayOrigins = null;
    waysFrom = -1;
    way = 0;
    legs = [...legs.take(leg), ...next];
    seen = [...seen.take(leg), ...List<Map<String, dynamic>?>.filled(next.length, null)];
    pos = 0;
    boarded = false;
    _resetLeg();
    _fetchRoads();
    alerted.removeWhere((i) => i >= leg);
    nowAlerted.removeWhere((i) => i >= leg);
    if (past >= leg) past = -1;
    legStartedAt = When.nowMs();
    switchedNote = note;
    _changed();
  }

  /// Another way on from leg `j`'s `k`th stop (Change here), the ride cut short there; or with
  /// `k` null, from leg `j` as it starts. The trip as it was is kept for Undo. With [ways], every
  /// way on from there, [next] being ways[`pick`]: kept, and followed whichever you take.
  /// [origin], if given, is Back to Navigate's from now on (wayOrigin), and [origins] each of
  /// [ways]' (Undo puts the old back).
  void replanAt(int j, int? k, List<TripLeg> next,
      {String? note, List<List<TripLeg>>? ways, int pick = 0, Map<String, Object?>? origin, List<Map<String, Object?>?>? origins}) {
    if (!active || next.isEmpty || j < leg || j >= legs.length) return;
    final cut = k != null && k > 0 && (j > leg || k > pos) ? legs[j].cutAt(k) : null;
    if (cut == null && j == leg) {
      replan(next, note: note);
      if (origin != null) this.origin = origin;
      _keepWays(ways, leg, pick, origins);
      return;
    }
    _before = _snapshot();
    if (origin != null) this.origin = origin;
    next = acrossTheCauseway(next);
    legs = [...legs.take(j), ?cut, ...next];
    _keepWays(ways, j + (cut != null ? 1 : 0), pick, origins);
    _fetchRoads();
    seen = [...seen.take(j), if (cut != null) j < seen.length ? seen[j] : null, ...List<Map<String, dynamic>?>.filled(next.length, null)];
    alerted.removeWhere((i) => i >= j);
    nowAlerted.removeWhere((i) => i >= j);
    if (past >= j) past = -1;
    switchedNote = note;
    _changed();
  }

  void _keepWays(List<List<TripLeg>>? all, int from, int pick, [List<Map<String, Object?>?>? origins]) {
    final ws = all == null || all.length < 2 ? null : [for (var w = 0; w < all.length; w++) w == pick ? legs.sublist(from) : acrossTheCauseway(all[w])];
    ways = ws;
    wayOrigins = ws != null && origins != null && origins.length == ws.length ? origins : null;
    waysFrom = ws == null ? -1 : from;
    way = ws == null ? 0 : pick;
    if (ws != null) _changed();
  }

  /// Back to Navigate once the trip's taken another way (Augy, 15 December 2026): Navigate from
  /// [from], where it changed, to where the trip goes, with [option] open (or [key]: "walk" for
  /// walking all the way). A way only to the trip's stop on the way ([upTo] short of the end, [stop]
  /// that stop) has the stop as Navigate's, and opens on the list, as its way is only the part to
  /// the stop. Called before the legs change. In step with the site's wayOrigin (js/trip.js).
  Map<String, Object?> wayOrigin(NavEnd from, {Map<String, dynamic>? option, String? key, int? upTo, NavEnd? stop}) {
    final o = origin;
    final last = legs.last;
    // Navigate's own end, as it had it, before the trip's.
    final end = (o?['kind'] == 'nav' && o?['to'] is Map ? (o!['to'] as Map).cast<String, Object?>() : null) ??
        to ??
        {'label': last.to, 'lat': last.points.last[0], 'lng': last.points.last[1]};
    final part = upTo != null && upTo < legs.length;
    Object? kept;
    if (!part && option != null) {
      try {
        kept = jsonDecode(jsonEncode(option));
      } catch (_) {
        // Not a way that can be kept: planned again, by its key.
      }
    }
    return {
      'kind': 'nav',
      'from': from.keepJson(),
      'to': end,
      'via': part ? stop?.toJson() : null,
      'when': null,
      'way': part ? null : (option != null ? wayKey(option) : key),
      'option': kept,
    };
  }

  void undo() {
    final b = _before;
    if (!active || b == null) return;
    ways = (b['ways'] as List?)?.cast<List<TripLeg>>();
    wayOrigins = (b['wayOrigins'] as List?)?.cast<Map<String, Object?>?>();
    waysFrom = (b['waysFrom'] as int?) ?? -1;
    way = (b['way'] as int?) ?? 0;
    legs = (b['legs'] as List).cast<TripLeg>();
    leg = b['leg'] as int;
    pos = b['pos'] as double;
    boarded = b['boarded'] as bool;
    alerted
      ..clear()
      ..addAll((b['alerted'] as List).cast<int>());
    nowAlerted
      ..clear()
      ..addAll((b['nowAlerted'] as List).cast<int>());
    past = b['past'] as int;
    seen = (b['seen'] as List).cast<Map<String, dynamic>?>();
    if (b.containsKey('title')) {
      title = b['title'] as String;
      to = b['to'] as Map<String, Object?>?;
      origin = b['origin'] as Map<String, Object?>?;
    }
    _before = null;
    switchedNote = null;
    _record();
    _changed();
  }

  /// Change destination (Augy, 6 December 2026): the trip goes on to somewhere else, by [next]
  /// from where you are (Navigate's Go this way). Still the one trip, to [to] now, so getting
  /// there counts as arriving, coins and feats and all, and Your trips and a shared link say where
  /// it goes. On a ride, it's cut short at the stop you're at or have just passed, kept as seen
  /// to there (its end then, for RideCheck), and you're off there; otherwise the leg you're on
  /// gives way to [next]. The trip as it was is kept for Undo. [option] is Navigate's way, for
  /// the note's first step. In step with the site's Trip.changeTo (js/trip.js) and the bot's
  /// change_trip (telegram-bot/src/bot_trips.py).
  void changeTo({required String title, required List<TripLeg> legs, Map<String, Object?>? to, Map<String, Object?>? origin, Map<String, dynamic>? option}) {
    if (!active || legs.isEmpty) return;
    _before = _snapshot();
    final next = acrossTheCauseway(legs);
    final l = current!;
    // On it once past its first stop: a train's never boarded by the clock alone.
    final k = l.ride && pos.floor() >= 1 ? math.min(pos.floor(), l.points.length - 1) : null;
    final j = leg;
    ways = null;
    waysFrom = -1;
    way = 0;
    if (k != null) {
      final s = j < seen.length && seen[j] != null ? <String, dynamic>{...seen[j]!} : null;
      final along = (s?['along'] as List?) ?? const [];
      if (s != null && s['startAt'] != null && s['endAt'] == null && along.any((x) => x is num && x >= k)) s['endAt'] = When.nowMs();
      this.legs = [...this.legs.take(j), l.cutAt(k), ...next];
      seen = [...seen.take(j), s, ...List<Map<String, dynamic>?>.filled(next.length, null)];
      // Off the ride cut short there.
      _judge(j);
      final t = times[j];
      times[j] = (boardAt: t?.boardAt, offAt: When.nowMs());
      leg = j + 1;
    } else {
      this.legs = [...this.legs.take(j), ...next];
      seen = [...seen.take(j), ...List<Map<String, dynamic>?>.filled(next.length, null)];
    }
    this.title = title;
    this.to = to;
    this.origin = origin;
    pos = 0;
    boarded = false;
    _resetLeg();
    _fetchRoads();
    alerted.removeWhere((i) => i >= j);
    nowAlerted.removeWhere((i) => i >= j);
    times.removeWhere((i, _) => i > j || (i == j && k == null));
    _left.removeWhere((i, _) => i >= j);
    if (past >= j) past = -1;
    endAlerted = false;
    legStartedAt = When.nowMs();
    final where = to?['label'] as String? ?? next.last.to;
    final first = option == null ? null : TripChange.firstStep(option);
    switchedNote = '${tr('trip.destChanged', 'Now going to {to}.', {'to': where})}${first == null ? '' : ' $first.'}';
    _record();
    _changed();
  }

  /// Moved on by the server while the app was away.
  void moveTo(int to, int? startedAt) {
    if (!active || to <= leg || to >= legs.length) return;
    _judge(leg);
    leg = to;
    pos = 0;
    boarded = false;
    _resetLeg();
    legStartedAt = startedAt ?? When.nowMs();
    _changed();
  }

  void _changed() {
    _save();
    if (Native.has('trip')) {
      // Only when it says something new: fixes come many times a second.
      final note = _note();
      final said = jsonEncode(note);
      if (said != _noteSaid) {
        _noteSaid = said;
        Native.call('Trip', 'update', note).catchError((_) => null);
      }
    }
    notifyListeners();
  }

  /// What the trip's notification last said.
  String? _noteSaid;

  /// The trip's notification (TripService.java): its words, what you're on, and its bar (trip_progress.dart).
  Map<String, Object?> _note() {
    final l = current;
    if (l == null) return {'title': title, 'text': _barText()};
    final ask = asking;
    return {
      'title': title,
      'text': ask ? askText() : _barText(),
      // "On the 228?": the notification's Not this one button, its label (TripService).
      'ask': ask ? tr('trip.notThisOne', 'Not this one') : '',
      'icon': l.kind,
      'color': TripProgress.colourOf(l),
      'sub': l.ride ? _rideName(l) : '',
      'chip': TripProgress.chip(leg: l, boarded: !waiting, stopsLeft: stopsLeft(), minutesLeft: minutesLeft(), last: leg == legs.length - 1),
      'progress': jsonEncode(TripProgress.progress(legs, leg, pos, alertStops: alertStops, alerts: enabled, alerted: alerted)),
    };
  }

  /// "On the 228?", while asking (boardAsk).
  String askText() {
    final l = current;
    final stop = l == null || l.names.isEmpty ? '' : l.names.first;
    final ride = boardAskBus != null ? tr('trip.bus', 'Bus {no}', {'no': boardAskBus}) : l == null ? '' : _rideName(l);
    return tr('trip.onBoardAsk', 'On {ride}? It just left {stop}. If you aren\'t on it, tap Not this one.', {'ride': ride, 'stop': stop});
  }

  String _barText() {
    final l = current;
    if (l == null) return '';
    final n = stopsLeft();
    final arriving = n == 0 && leg == legs.length - 1;
    // Not on a walk that's the whole trip, which says its minutes already.
    final togo = arriving || (legs.length == 1 && !l.ride) ? '' : ' · ${tr('trip.minLeft', '~{m} min left', {'m': math.max(1, minutesLeft().round())})}';
    if (_alertText != null && n >= _alertLeft) return '$_alertText$togo';
    final share = l.points.length < 2 ? 1.0 : pos / (l.points.length - 1);
    final m = math.max(1, (l.minutes * (1 - share)).round());
    final ride = _rideName(l);
    final where = !l.ride
        ? (n == 0
            ? (l.foot == 'drive' ? tr('trip.driveThere', 'Drive to {to}: there', {'to': l.to}) : l.foot == 'cycle' ? tr('trip.cycleThere', 'Cycle to {to}: there', {'to': l.to}) : tr('trip.walkThere', 'Walk to {to}: there', {'to': l.to}))
            : (l.foot == 'drive' ? tr('trip.driveAbout', 'Drive to {to}, about {m} min', {'to': l.to, 'm': m}) : l.foot == 'cycle' ? tr('trip.cycleAbout', 'Cycle to {to}, about {m} min', {'to': l.to, 'm': m}) : tr('trip.walkAbout', 'Walk to {to}, about {m} min', {'to': l.to, 'm': m})))
        : n == 0
            ? tr('trip.atStop', '{ride}: at {to}', {'ride': ride, 'to': l.to})
            : n == 1
                ? tr('trip.oneStop', '{ride}: 1 stop to {to}', {'ride': ride, 'to': l.to})
                : tr('trip.stops', '{ride}: {n} stops to {to}', {'ride': ride, 'n': n, 'to': l.to});
    final part = legs.length > 1 ? ' · ${tr('trip.part', 'part {n} of {of}', {'n': leg + 1, 'of': legs.length})}' : '';
    return '$where$part$togo';
  }

  /// The minutes to the end of the whole trip: what's left of this part, and the rest.
  double minutesLeft() {
    final l = current;
    if (l == null) return 0;
    final share = l.points.length < 2 ? 1.0 : pos / (l.points.length - 1);
    var m = l.minutes * (1 - share) + (waiting ? l.wait : 0);
    for (final after in legs.skip(leg + 1)) {
      m += after.minutes + after.wait;
    }
    return m;
  }

  /// A ride's name, with which way round on the Circle Line: "CC Line (clockwise)".
  static String _rideName(TripLeg l) {
    final way = loopWay(l);
    if (way == null) return l.label;
    return way == 'cw' ? tr('trip.rideCw', '{ride} (clockwise)', {'ride': l.label}) : tr('trip.rideAcw', '{ride} (anticlockwise)', {'ride': l.label});
  }

  /// Which way a Circle Line ride goes round the loop, as the map has it, north up, by how its
  /// stations turn about the loop's middle: "cw", "acw", or null for any other ride.
  static String? loopWay(TripLeg l) {
    if (l.kind != 'train' || !RegExp(r'^C[CE]', caseSensitive: false).hasMatch(l.route ?? l.label)) return null;
    const middle = [1.3047, 103.8411];
    var turn = 0.0;
    for (var i = 1; i < l.points.length; i++) {
      final y1 = l.points[i - 1][0] - middle[0], x1 = l.points[i - 1][1] - middle[1];
      final y2 = l.points[i][0] - middle[0], x2 = l.points[i][1] - middle[1];
      turn += x1 * y2 - x2 * y1;
    }
    if (turn.abs() < 1e-6) return null;
    return turn > 0 ? 'acw' : 'cw';
  }

  /// The buses that also go straight from a bus leg's first stop to its last.
  static List<String> directBuses(TripLeg l) => directBusesOf(l);

  String barText() => _barText();

  // ---------- Your trips ----------

  void _record() {
    if (!legs.any((l) => l.ride) || times.isEmpty) return;
    final rides = <Map<String, Object?>>[];
    for (var k = 0; k < legs.length; k++) {
      final l = legs[k];
      if (!l.ride) continue;
      final t = times[k];
      final rideMs = t?.boardAt != null && t?.offAt != null ? t!.offAt! - t.boardAt! : null;
      rides.add({
        'kind': l.kind,
        'route': l.kind == 'bus' ? (l.service ?? l.label) : (l.route ?? l.label),
        if (l.kind == 'train') 'color': l.color ?? '',
        if (l.kind == 'train') 'lrt': l.lrt,
        if (l.kind == 'bus') 'op': BusNet.serviceInfo(l.service ?? '')?.op ?? '',
        'from': l.names.isNotEmpty ? l.names.first : '',
        'to': l.to,
        'waitMin': l.wait,
        'rideMin': rideMs != null ? rideMs / 60000 : l.minutes,
        'waitMeasured': false,
        'rideMeasured': rideMs != null,
        'done': t?.offAt != null,
      });
    }
    final kept = Store.I.list(tripsKey).whereType<Map>().where((t) => t['id'] != id).toList();
    kept.add({
      'id': id,
      'startedAt': startedAt,
      'endedAt': When.nowMs(),
      'title': title,
      'from': from,
      'to': to,
      'legs': rides,
      'arrived': arrived,
      'walkMin': legs.where((l) => !l.ride).fold<double>(0, (a, l) => a + l.minutes),
    });
    Store.I.putJson(tripsKey, kept.length > 1000 ? kept.sublist(kept.length - 1000) : kept);
    TripDone.hook?.call(kept.last.cast<String, Object?>());
  }
}

/// Feats and rides (features/coins/) hear of each trip as it's kept.
class TripDone {
  TripDone._();
  static void Function(Map<String, Object?> trip)? hook;
}

// ---------- trips from Navigate and the planner ----------

/// A way from Navigate as a trip (the site's tripFromNav).
({String title, List<TripLeg> legs})? tripFromNav(Map<String, dynamic> o, NavEnd? from, NavEnd? to) {
  final legs = <TripLeg>[];
  final ways = (o['legs'] as List).cast<Map>();
  // The stop on the way (Navigate's Add a stop): marked on the first part after it.
  final viaAt = (o['via'] as Map?)?['leg'] as int?;
  final viaLabel = (o['via'] as Map?)?['label'];
  Map<String, Object?>? viaPoint() {
    if (viaAt == null) return null;
    for (final l in ways) {
      for (final p in [l['to'], l['from']]) {
        if (p is Map && p['via'] == true && p['lat'] is num) return {'label': viaLabel ?? NavState.I.via?.label ?? '', 'lat': p['lat'], 'lng': p['lng']};
      }
    }
    final v = NavState.I.via;
    return v == null ? null : {'label': viaLabel ?? v.label, 'lat': v.lat, 'lng': v.lng};
  }

  var viaPending = viaPoint();
  Map<String, Object?>? takeVia(int k) {
    if (viaPending == null || viaAt == null || k < viaAt) return null;
    final v = viaPending;
    viaPending = null;
    return v;
  }

  List<double>? at(Object? p) => p is Map && p['lat'] is num && p['lng'] is num ? [(p['lat'] as num).toDouble(), (p['lng'] as num).toDouble()] : null;
  // An end as a point: Your location once it's been found (Navigate's plannedFrom), as the
  // site's is. Not yet found, it's 0,0 and there's no point to walk from or to.
  List<double>? point(NavEnd? e) => e == null || (e.here && e.lat == 0 && e.lng == 0) ? null : [e.lat, e.lng];
  for (var k = 0; k < ways.length; k++) {
    final l = ways[k];
    if (l['mode'] == 'walk') {
      final last = k == ways.length - 1;
      final start = k == 0 ? point(from) : at(l['fromExit']) ?? at(l['from']) ?? at(ways[k - 1]['to']);
      final end = last ? point(to) : at(l['toExit']) ?? at(l['to']);
      if (start != null && end != null && ((l['metres'] as num?) ?? 100) >= 50) {
        legs.add(TripLeg(
          kind: 'walk',
          label: tr('trip.walk', 'Walk'),
          to: last ? (to?.label ?? '') : placeName(l['to']),
          points: [start, end],
          names: [k == 0 ? (from?.label ?? '') : placeName(l['from'] ?? ways[k - 1]['to']), last ? (to?.label ?? '') : placeName(l['to'])],
          minutes: math.max(1, ((l['minutes'] as num?) ?? 1).toDouble()),
          afterVia: takeVia(k),
        ));
      }
      continue;
    }
    final path = (l['path'] as List?) ?? const [];
    if (path.length < 2) continue;
    final route = '${l['route']}';
    legs.add(TripLeg(
      kind: '${l['mode']}',
      label: l['mode'] == 'bus'
          ? tr('trip.bus', 'Bus {no}', {'no': route})
          : l['lrt'] == true
              ? tr('trip.lrt', '{line} LRT', {'line': route})
              : tr('trip.line', '{line} Line', {'line': route}),
      to: placeName(l['to']),
      points: [for (final p in path) [(p[0] as num).toDouble(), (p[1] as num).toDouble()]],
      names: [for (final n in (l['names'] as List? ?? const [])) l['mode'] == 'train' ? stationName('$n') : '$n'],
      minutes: ((l['minutes'] as num?) ?? 1).toDouble(),
      wait: ((l['wait'] as num?) ?? 0).toDouble(),
      service: l['mode'] == 'bus' ? route : null,
      board: l['mode'] == 'bus' ? ((l['from'] as Map?)?['code'] as String?) : null,
      alight: l['mode'] == 'bus' ? ((l['to'] as Map?)?['code'] as String?) : null,
      codes: (l['codes'] as List?)?.map((e) => '$e').toList(),
      route: l['mode'] == 'train' ? route : null,
      color: l['color'] as String?,
      lrt: l['lrt'] == true,
      afterVia: takeVia(k),
      trainFrom: l['mode'] == 'train' ? ((l['from'] as Map?)?['code'] as String?) : null,
      trainTo: l['mode'] == 'train' ? ((l['to'] as Map?)?['code'] as String?) : null,
      shuttle: l['campus'] is Map
          ? {
              'uni': (l['campus'] as Map)['uni'],
              'name': (l['campus'] as Map)['name'],
              'ends': ?((l['campus'] as Map)['ends'] as String?),
            }
          : null,
    ));
  }
  if (legs.isEmpty) return null;
  return (title: to != null ? tr('trip.to', 'To {to}', {'to': to.label}) : tr('trip.toYourStop', 'To your stop'), legs: legs);
}

/// A journey from the route planner as a trip: each bus from its stop to the next change.
List<TripLeg> tripFromLegs(List<Leg> legs) => [
      for (final leg in legs)
        () {
          final stops = BusNet.runStops(leg.bus, leg.dir);
          final i = stops.indexOf(leg.from);
          final j = stops.indexOf(leg.to, i + 1);
          final codes = i == -1 || j == -1 ? [leg.from, leg.to] : stops.sublist(i, j + 1);
          return TripLeg(
            kind: 'bus',
            label: tr('trip.bus', 'Bus {no}', {'no': leg.bus}),
            to: Stops.nameOf(leg.to),
            points: [for (final c in codes) if (Stops.of(c)?.lat != null) [Stops.of(c)!.lat!, Stops.of(c)!.lng!]],
            names: [for (final c in codes) Stops.nameOf(c)],
            minutes: Journeys.legDetails(leg)?.minutes ?? 10,
            wait: When.busWaitMin.toDouble(),
            service: leg.bus,
            board: leg.from,
            alight: leg.to,
            codes: codes,
          );
        }()
    ];

// ---------- the trip bar and the timeline ----------

class TripBar extends StatelessWidget {
  const TripBar({super.key});

  /// The bar as one of the shell's top bars.
  static final top = TopBar(() => const TripBar(), listenable: Trip.I, shown: () => Trip.I.active);

  @override
  Widget build(BuildContext context) => ListenableBuilder(
        listenable: Trip.I,
        builder: (context, _) {
          final t = Trip.I;
          if (!t.active) return const SizedBox.shrink();
          final sg = context.sg;
          return Material(
            color: sg.bar,
            child: InkWell(
              onTap: () => AppNav.push(const TripScreen(), name: 'trip'),
              child: SafeArea(bottom: false, child: Padding(
                padding: const EdgeInsets.fromLTRB(16, 6, 4, 6),
                child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [Row(children: [
                  Icon(t.current == null ? Icons.directions_bus : tripLegIcon(t.current!), color: sg.onBar),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      // A line for where to and two for the part you're on, so on a phone,
                      // beside the tray, the bar doesn't take a third of the screen; the
                      // whole of it is a tap away on the trip screen.
                      Text(t.title, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(color: sg.onBar, fontWeight: FontWeight.w700)),
                      Text(t.barText(), maxLines: 2, overflow: TextOverflow.ellipsis, style: TextStyle(color: sg.onBar, fontSize: 13)),
                    ]),
                  ),
                  Tooltip(message: tr('trip.show_the_stops_ahead', 'Show the stops ahead'), child: Icon(Icons.expand_more, color: sg.onBar)),
                  if (t.legs.length > 1) ...[
                    IconButton(visualDensity: VisualDensity.compact, tooltip: tr('trip.back_to_the_part_before', 'Back to the part before'), onPressed: t.leg == 0 ? null : () => t.step(-1), icon: Icon(Icons.skip_previous, color: t.leg == 0 ? sg.onBar.withValues(alpha: .4) : sg.onBar)),
                    IconButton(visualDensity: VisualDensity.compact, tooltip: tr('trip.on_to_the_next_part', 'On to the next part'), onPressed: t.leg >= t.legs.length - 1 ? null : () => t.step(1), icon: Icon(Icons.skip_next, color: t.leg >= t.legs.length - 1 ? sg.onBar.withValues(alpha: .4) : sg.onBar)),
                  ],
                  IconButton(visualDensity: VisualDensity.compact, tooltip: tr('trip.end_the_trip', 'End the trip'), onPressed: () => t.stop(), icon: Icon(Icons.close, color: sg.onBar)),
                ]),
                // The part you're on, stop by stop, with what's left of it (trip_strip.dart).
                Padding(padding: const EdgeInsets.only(right: 12), child: TripStrip(trip: t, ink: sg.onBar)),
                ]),
              )),
            ),
          ).let((bar) => Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [bar, TripNotes(compact: true, onMore: () => AppNav.push(const TripScreen(), name: 'trip'))]));
        },
      );
}

class TripScreen extends StatefulWidget {
  const TripScreen({super.key});

  @override
  State<TripScreen> createState() => _TripScreenState();
}

class _TripScreenState extends State<TripScreen> {
  // Change my way: a Change here by every stop still ahead on a ride.
  bool changing = false;

  @override
  Widget build(BuildContext context) => ListenableBuilder(
        listenable: Trip.I,
        builder: (context, _) {
          final t = Trip.I;
          final sg = context.sg;
          if (!t.active) return SgScaffold(title: tr('trip.trip_in_progress', 'Trip in progress'), body: EmptyNote(tr('trip.arrived', "You've arrived.")));
          return SgScaffold(
            title: t.title,
            actions: [
              IconButton(tooltip: tr('trip.live_map', 'Live map'), onPressed: () => AppNav.open('tripMap'), icon: const Icon(Icons.map_outlined)),
              IconButton(tooltip: tr('share.liveProgress', 'Share live progress'), onPressed: () => AppNav.open('tripShare'), icon: const Icon(Icons.share_outlined)),
              IconButton(tooltip: tr('trip.end_trip', 'End trip'), onPressed: () {
              t.stop();
              Navigator.of(context).maybePop();
            }, icon: const Icon(Icons.stop_circle_outlined)),
            ],
            body: ListView(padding: const EdgeInsets.fromLTRB(16, 0, 16, 32), children: [
              // A shuttle on the trip that's ending (shuttles.json's `ends`), before anything else.
              ShuttleEndsNotice(Campus.ending([for (final l in t.legs) l.asNavLeg], When.nowMs(), byStop: true), padding: const EdgeInsets.only(bottom: 8)),
              SgCard(child: Text(t.barText(), style: Theme.of(context).textTheme.titleMedium)),
              Padding(
                padding: const EdgeInsets.only(top: 8),
                child: Wrap(spacing: 8, runSpacing: 6, children: [
                  if (t.legs.skip(t.leg).any((l) => l.ride))
                    Pill(icon: Icons.alt_route, label: tr('nav.change_current_route', 'Change my way'), on: changing, onTap: () => setState(() => changing = !changing)),
                  // Change destination (Trip.changeTo), on every trip.
                  Pill(icon: Icons.place_outlined, label: tr('trip.changeDest', 'Change destination'), onTap: () => AppNav.open('changeDest')),
                  if (t.origin != null)
                    Pill(icon: Icons.directions, label: tr('stop.back.nav', 'Back to Navigate'), onTap: () => AppNav.open('tripOrigin', {'origin': t.origin})),
                ]),
              ),
              const Padding(padding: EdgeInsets.only(top: 8), child: ClipRRect(borderRadius: BorderRadius.all(Radius.circular(12)), child: TripNotes())),
              if (!Trip.enabled) Padding(padding: const EdgeInsets.only(top: 8), child: Text(tr('trip.alertOff', 'Get Off Alert is off in Settings.'), style: TextStyle(color: sg.warn))),
              if (changing) Padding(padding: const EdgeInsets.only(top: 8), child: Text(tr('trip.tapChangeHere', 'Tap Change here by the stop to get off at.'), style: TextStyle(color: sg.muted))),
              TripTimeline(
                changing: changing,
                onChangeAt: (k, i) {
                  setState(() => changing = false);
                  TripChange.changeAt(context, k, i);
                },
              ),
            ]),
          );
        },
      );
}

extension _Let<T> on T {
  R let<R>(R Function(T it) fn) => fn(this);
}
