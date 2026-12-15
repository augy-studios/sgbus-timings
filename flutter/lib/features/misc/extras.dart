// The app's smaller habits, as the site has them:
//
// Picture-in-picture (js/pip.js): while a trip runs or the live map is open, leaving the app
// shrinks it into a small window over other apps instead of hiding it, tall for the map and
// wide for the trip's line of text, and while it's small only that shows. The app does the
// shrinking (MainActivity, SgBusPlugin.pip); this says when it's wanted, checked every
// checkMs and as the trip changes, and sent only when the answer changes. Settings'
// Picture-in-picture turns it off (sgbus_pip).
//
// On a trip by bus or train of more than one part, the small window has previous and next buttons,
// as a video's does, for the part before and the next, the trip bar's Back and Next (Android draws
// them, over the window, when it's tapped). Greyed at the first part and the last: Next on the last
// would end the trip.
//
// Shaking the phone (js/shake.js), two kinds, each off in Settings: Shake to refresh, a firm shake
// refreshing the stop's timings on screen, for a hand that's holding on to a pole (four sharp
// swings back and forth within a second: the push of a bus pulling away or braking is one way at a
// time, and its bumps are far softer; sgbus_shake); and Shake to report a bug, a violent shake
// anywhere (six much harder swings within a second and a half) asking "Report a bug?" first
// (sgbus_shake_bug). A shake is judged once the phone's still, so a violent one on a stop's
// timings asks rather than refreshing them first.
//
// A screenshot (Android 14 and later) offers to share the page or report a bug: screenshot_ask.dart.
//
// Asking for a coffee (js/donate.js), once every six months: a small window with the Edge
// Tray's Buy Augy a Coffee link and Not now. Never in the first weeks (open on minDays
// different days, the first minAgeDays ago), and never on top of anything: not on a trip,
// offline, during the first open's choice, with a screen open over the pages, or with Buy
// Augy a Coffee turned off in the Edge Tray's buttons (that's an answer already). Shown a
// little after the app's opened, on Glance or Bus timings. Kept as { first, days, last }.
import 'dart:async';

import 'package:material_ui/material_ui.dart';
import 'package:flutter/services.dart';
import 'package:sensors_plus/sensors_plus.dart';

import '../../api/net.dart';
import '../../app/edge_tray.dart';
import '../../app/nav.dart';
import '../../app/pages.dart';
import '../../data/gta6.dart';
import '../../data/store.dart';
import '../../data/when.dart';
import '../../i18n/i18n.dart';
import '../../native/native_bridge.dart';
import '../../theme/theme.dart';
import '../map/live_map.dart';
import '../tour/tour.dart';
import '../trips/stats_card.dart';
import '../trips/recap.dart';
import '../trips/trip.dart';
import '../trips/trips_page.dart';
import 'misc.dart' show BugReport;
import 'screenshot_ask.dart';

void registerExtras() {
  Pip.start();
  EventOffer.startAll();
  ShareTip.start();
  RecapNudge.start(() => EventOffer.quiet() && !EventOffer._offeredNow && !ShareTip._offeredNow);
  Shake.start();
  ScreenshotAsk.start();
  Donate.start();
}

// ---------- picture-in-picture ----------

class Pip {
  Pip._();
  static const checkMs = 1500;
  static const offKey = 'sgbus_pip';
  static String? _sent;

  static bool get enabled => Store.I.get(offKey) != 'off';

  static void start() {
    if (!Native.has('pip')) return;
    Native.on('SgBus', 'pip', (d) => AppNav.pip.value = d['active'] == true);
    Native.on('SgBus', 'pipAction', (d) => act('${d['action']}'));
    Trip.I.addListener(check);
    AppNav.pipView = () => LiveMap.isOpen || !Trip.I.active ? null : const _TripSmall();
    Timer.periodic(const Duration(milliseconds: checkMs), (_) => check());
    check();
  }

  static Map<String, Object> wanted() {
    if (!enabled) return {'auto': false};
    final p = parts();
    if (LiveMap.isOpen) return {'auto': true, 'ratio': [3, 4], 'parts': ?p};
    if (Trip.I.active) return {'auto': true, 'ratio': [16, 9], 'parts': ?p};
    return {'auto': false};
  }

  /// The window's buttons, on a trip by bus or train of more than one part; null for none.
  static Map<String, Object>? parts() {
    final t = Trip.I;
    if (!t.active || t.legs.length < 2 || !t.legs.any((l) => l.ride)) return null;
    return {
      'prev': t.leg > 0,
      'next': t.leg < t.legs.length - 1,
      'prevLabel': tr('trip.back_to_the_part_before', 'Back to the part before'),
      'nextLabel': tr('trip.on_to_the_next_part', 'On to the next part'),
    };
  }

  /// A button in the small window.
  static void act(String action) {
    if (action == 'prev') Trip.I.step(-1);
    if (action == 'next') Trip.I.step(1);
  }

  static void check() {
    final w = wanted();
    final key = '${w['auto']}${w['ratio']}${w['parts']}';
    if (key == _sent) return;
    _sent = key;
    Native.call('SgBus', 'pip', w).catchError((_) {
      _sent = null;
      return null;
    });
  }
}

/// A trip, small: where it's going and how it's going, big enough to read in a corner.
class _TripSmall extends StatelessWidget {
  const _TripSmall();

  @override
  Widget build(BuildContext context) => ListenableBuilder(
        listenable: Trip.I,
        builder: (context, _) {
          final sg = context.sg;
          final t = Trip.I;
          return Material(
            color: sg.bar,
            child: Padding(
              padding: const EdgeInsets.all(10),
              child: Row(children: [
                Icon(t.current?.kind == 'train' ? Icons.directions_subway_filled : t.current?.kind == 'walk' ? Icons.directions_walk : Icons.directions_bus,
                    color: sg.onBar, size: 28),
                const SizedBox(width: 8),
                Expanded(
                  child: Column(mainAxisAlignment: MainAxisAlignment.center, crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text(t.title, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(color: sg.onBar, fontWeight: FontWeight.w700)),
                    Text(t.barText(), maxLines: 3, overflow: TextOverflow.ellipsis, style: TextStyle(color: sg.onBar)),
                  ]),
                ),
              ]),
            ),
          );
        },
      );
}

// ---------- shake to refresh ----------

class Shake {
  Shake._();
  static const key = 'sgbus_shake';
  static const bugKey = 'sgbus_shake_bug';
  // m/s², gravity aside: a deliberate shake goes well past [hard], a bus ride doesn't; a violent
  // one past [violent], which a firm shake to refresh doesn't reach.
  static const hard = 14.0;
  static const swings = 4;
  static const withinMs = 1000;
  static const violent = 25.0;
  static const violentSwings = 6;
  static const violentWithinMs = 1500;
  static const settleMs = 400;
  static const restMs = 4000;

  /// What a shake refreshes: the stop's timings on screen, set while one's shown.
  static VoidCallback? onShake;

  static final List<int> _swings = [];
  static final List<int> _wild = [];
  static bool _firm = false, _violent = false;
  static int _lastSign = 0;
  static int _restUntil = 0;
  static Timer? _settle;
  static StreamSubscription<UserAccelerometerEvent>? _sub;

  static bool get enabled => Store.I.get(key) != 'off';
  static bool get bugEnabled => Store.I.get(bugKey) != 'off';

  /// Starts listening to the accelerometer, on a phone. Not on the desktop: sensors_plus has no
  /// desktop build, and asking for its sampling rate there fails with an error that no try can
  /// catch (it's thrown later, inside the package).
  static void start() {
    if (!Native.available || Native.has('desktop')) return;
    try {
      _sub = userAccelerometerEventStream(samplingPeriod: SensorInterval.gameInterval)
          .listen((e) => feed(e.x, e.y, e.z), onError: (_) => _sub?.cancel(), cancelOnError: true);
    } catch (_) {
      // No accelerometer: no shake.
    }
  }

  /// One reading of how the phone's moving, gravity aside (m/s²), at [now] (ms). The shake is
  /// judged once the phone's been still for [settleMs] (settle).
  static void feed(double x, double y, double z, [int? now]) {
    final at = now ?? DateTime.now().millisecondsSinceEpoch;
    // The axis it's swinging along most.
    final axis = [x, y, z].reduce((m, v) => v.abs() > m.abs() ? v : m);
    if (axis.abs() < hard) return;
    final sign = axis.sign.toInt();
    if (sign == _lastSign) return;
    _lastSign = sign;
    if (at < _restUntil) return;
    _swings.removeWhere((t) => at - t >= withinMs);
    _swings.add(at);
    if (_swings.length >= swings) _firm = true;
    if (axis.abs() >= violent) {
      _wild.removeWhere((t) => at - t >= violentWithinMs);
      _wild.add(at);
      if (_wild.length >= violentSwings) _violent = true;
    }
    if (_firm || _violent) {
      _settle?.cancel();
      _settle = Timer(const Duration(milliseconds: settleMs), () => _shaken(settle(at + settleMs)));
    }
  }

  /// The shake just over, at [now]: 'bug' (violent, with its switch on), 'refresh' (firm), or null.
  static String? settle([int? now]) {
    final kind = _violent && bugEnabled ? 'bug' : _firm || _violent ? 'refresh' : null;
    _swings.clear();
    _wild.clear();
    _firm = _violent = false;
    _settle?.cancel();
    if (kind != null) _restUntil = (now ?? DateTime.now().millisecondsSinceEpoch) + restMs;
    return kind;
  }

  /// For tests: as a fresh start, nothing felt yet.
  @visibleForTesting
  static void reset() {
    settle();
    _restUntil = 0;
    _lastSign = 0;
  }

  static void _shaken(String? kind) {
    final shown = WidgetsBinding.instance.lifecycleState;
    if (kind == null || (shown != null && shown != AppLifecycleState.resumed)) return;
    if (kind == 'bug') {
      askBug();
      return;
    }
    if (!enabled || onShake == null) return;
    HapticFeedback.lightImpact();
    onShake!();
  }

  static bool _asking = false;

  /// "Report a bug?" (the site's #shakeBugModal), and Continue opens Report a bug. Not over a
  /// dialog or sheet already open, Report a bug itself, its screenshot, a tour or the first
  /// open's choice.
  static Future<void> askBug() async {
    final context = AppNav.context;
    if (context == null || _asking || Tours.running || Store.I.get('sgbus_first_run') == 'ask' || AppNav.shooting.value) return;
    Route<dynamic>? top;
    AppNav.nav?.popUntil((r) {
      top = r;
      return true;
    });
    if (top is PopupRoute || top?.settings.name == 'bug') return;
    _asking = true;
    HapticFeedback.mediumImpact();
    final go = await showDialog<bool>(context: context, builder: (_) => const ShakeBugWindow());
    _asking = false;
    if (go == true) AppNav.push(const BugReport(), name: 'bug');
  }
}

/// A violent shake's question: Report a bug?, with Close and Continue.
class ShakeBugWindow extends StatelessWidget {
  const ShakeBugWindow({super.key});

  @override
  Widget build(BuildContext context) => AlertDialog(
        title: Text(tr('shakeBug.title', 'Report a bug?')),
        content: Text(tr('shakeBug.text', 'Are you sure you want to report a bug?')),
        actions: [
          TextButton(key: const ValueKey('shakeBug.close'), onPressed: () => Navigator.pop(context, false), child: Text(tr('donate.close', 'Close'))),
          FilledButton(key: const ValueKey('shakeBug.go'), onPressed: () => Navigator.pop(context, true), child: Text(tr('shakeBug.continue', 'Continue'))),
        ],
      );
}

// ---------- a reminder to share your trip stats ----------

/// A reminder, once, that Your trips can make a picture of your stats to share (Augy, 2 December
/// 2026; the site's js/share-tip.js): a window with Close and Bring me there, the first time the
/// app opens with a trip in Your trips and that page on. Bring me there is a guide (Tours.guide):
/// the Your trips button in the Edge Tray, then Your trips at Share my stats, whose button makes
/// the picture. Never over anything else, as EventOffer's windows aren't, and not in the same visit
/// as one of them.
class ShareTip {
  ShareTip._();
  static const key = 'sgbus_share_tip';
  static const waitMs = 4000;
  static bool _offeredNow = false;

  static bool get due =>
      Store.I.get(key) == null && StatsCard.canShare && Pages.shows('trips') && Store.I.list(Trip.tripsKey).whereType<Map>().isNotEmpty;

  static void start() {
    if (!due) return;
    Timer(const Duration(milliseconds: waitMs), () {
      if (!due || (EventOffer.quiet() && !EventOffer._offeredNow && !RecapNudge.offeredNow && show())) return;
      Timer.periodic(const Duration(milliseconds: EventOffer.tryMs), (timer) {
        if (!due || (EventOffer.quiet() && !EventOffer._offeredNow && !RecapNudge.offeredNow && show())) timer.cancel();
      });
    });
  }

  static bool show() {
    final context = AppNav.context;
    if (context == null) return false;
    _offeredNow = true;
    Store.I.put(key, '${When.nowMs()}');
    showDialog<void>(context: context, builder: (_) => const ShareTipWindow());
    return true;
  }

  /// The guide: the Your trips button, then the page at Share my stats, whose button makes it.
  static Future<void> bringMeThere() => Tours.guide([
        // The Edge Tray's button, or on a wide desktop window the rail's: whichever's there.
        GuideStep('tray.page.trips', () => tr('shareTip.step1', 'Your trips are here, in the Edge Tray.')),
        GuideStep('rail.page.trips', () => tr('shareTip.step1Rail', 'Your trips are here, on the left.')),
        GuideStep(
          'trips.share',
          () => tr('shareTip.step2', 'At the bottom of Your trips, Share my stats makes a picture of your stats to share or save.'),
          // Not AppNav.showPage, which pops what's over the page, the guide's own overlay too.
          before: () => AppNav.page.value = 'trips',
          label: () => Native.has('shareimage') ? tr('history.shareStats', 'Share my stats') : tr('history.saveStats', 'Save as image'),
          act: () => TripsPage.shareStats?.call(),
        ),
      ]);
}

/// ShareTip's window: what Share my stats makes, with Close and Bring me there.
class ShareTipWindow extends StatelessWidget {
  const ShareTipWindow({super.key});

  @override
  Widget build(BuildContext context) => AlertDialog(
        title: Text(tr('shareTip.title', 'Share your trip stats')),
        content: Text(tr('shareTip.text',
            "Your trips can make a picture of your stats: how many trips you've taken, how long you've been on the move, and the buses and lines you ride most. Share it with friends, or save it.")),
        actions: [
          TextButton(key: const ValueKey('shareTip.close'), onPressed: () => Navigator.pop(context), child: Text(tr('donate.close', 'Close'))),
          FilledButton(
            key: const ValueKey('shareTip.go'),
            onPressed: () {
              Navigator.pop(context);
              Timer(const Duration(milliseconds: 300), ShareTip.bringMeThere);
            },
            child: Text(tr('shareTip.go', 'Bring me there')),
          ),
        ],
      );
}

// ---------- asking for a coffee ----------

/// An event's colours (data/gta6.dart), offered once, the first time the app opens with them in it
/// (the site's js/gta6.js): never over anything else (first open's choice, the welcome, a window, a
/// trip, the live map), so it's tried every tryMs until it's quiet, and only one a visit. Not once
/// they're theirs, nor after the event's `until`.
class EventOffer {
  EventOffer._(this.event, this.window);
  final EventColour event;
  final Widget Function() window;
  static const tryMs = 3000;

  static final gta6 = EventOffer._(Gta6.event, () => const Gta6Window());
  static final ikea = EventOffer._(Ikea.event, () => const IkeaWindow());
  static final all = [gta6, ikea];

  // One window a visit, if two events are both still to offer.
  static bool _offeredNow = false;

  bool get due => event.open && !event.owned && Store.I.get(event.offerKey) == null && !ShareTip._offeredNow && !RecapNudge.offeredNow;

  static bool quiet() {
    if (Store.I.get('sgbus_first_run') == 'ask' || Tours.running) return false;
    if (Trip.I.active || LiveMap.isOpen) return false;
    final shown = WidgetsBinding.instance.lifecycleState;
    if (shown != null && shown != AppLifecycleState.resumed) return false;
    return !(AppNav.nav?.canPop() ?? true);
  }

  static void startAll() {
    for (final o in all) {
      o.start();
    }
  }

  void start() {
    if (!due) return;
    Timer.periodic(const Duration(milliseconds: tryMs), (timer) {
      if (!due || _offeredNow || (quiet() && show())) timer.cancel();
    });
  }

  bool show() {
    final context = AppNav.context;
    if (context == null) return false;
    _offeredNow = true;
    Store.I.put(event.offerKey, '${When.nowMs()}');
    showDialog<void>(context: context, builder: (_) => window());
    return true;
  }

  /// In Material You (and the desktop's own look), its choice under Colours. In the UwU Apps
  /// theme, its brand colour, which Your colours stand over, so they go.
  void set() {
    final look = AppLook.I;
    if (look.materialYou || look.deskLook) {
      look.youColours = event.theme;
    } else {
      Store.I.remove(AppLook.coloursKey);
      look.swatchId = event.theme;
    }
  }
}

/// An event's window: its colours as a strip, what it's for, and how to keep them.
class _EventWindow extends StatelessWidget {
  const _EventWindow({required this.offer, required this.title, required this.text, required this.keep, required this.strip, this.stops});
  final EventOffer offer;
  final String title;
  final String text;
  final String keep;
  final List<Color> strip;
  final List<double>? stops;

  @override
  Widget build(BuildContext context) {
    final replaces = !AppLook.I.materialYou && !AppLook.I.deskLook && AppLook.I.yourColours != null;
    return AlertDialog(
      title: Text(title),
      content: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
        Container(
          height: 10,
          decoration: BoxDecoration(borderRadius: BorderRadius.circular(999), gradient: LinearGradient(colors: strip, stops: stops)),
        ),
        const SizedBox(height: 12),
        Text(text),
        const SizedBox(height: 8),
        Text(keep),
        if (replaces) Padding(padding: const EdgeInsets.only(top: 8), child: Text(tr('gta6.replace', 'This replaces Your colours. You can pick them again any time.'))),
      ]),
      actions: [
        TextButton(onPressed: () => Navigator.of(context).pop(), child: Text(tr('gta6.later', 'Not now'))),
        FilledButton(
          onPressed: () {
            Navigator.of(context).pop();
            offer.set();
          },
          child: Text(tr('gta6.set', 'Set it')),
        ),
      ],
    );
  }
}

class Gta6Window extends StatelessWidget {
  const Gta6Window({super.key});

  @override
  Widget build(BuildContext context) => _EventWindow(
        offer: EventOffer.gta6,
        title: tr('gta6.title', 'GTA VI’s colours'),
        text: tr('gta6.text', 'To celebrate the game’s release on 19 November, there’s a new theme in its logo’s pink, blue, orange, yellow and violet.'),
        keep: tr('gta6.keep', 'Set it by 14 December and it’s yours to keep, even if you change colours later. After that, you’ll have to win it on the uwuCoins wheel.'),
        strip: const [Color(0xFF2B60DA), Color(0xFFFF2B90), Color(0xFFE6953E)],
      );
}

class IkeaWindow extends StatelessWidget {
  const IkeaWindow({super.key});

  @override
  Widget build(BuildContext context) => _EventWindow(
        offer: EventOffer.ikea,
        title: tr('ikea.title', 'The IKEA shuttle’s colours'),
        text: tr('ikea.text', 'The free shuttle bus to IKEA Tampines runs for the last time on 31 December. To see it off, there’s a new theme in IKEA’s blue and yellow.'),
        keep: tr('ikea.keep', 'Set it by 31 December and it’s yours to keep, even if you change colours later. After that, you’ll have to win it on the uwuCoins wheel.'),
        // Half blue, half yellow, as the site's .ikeaStrip.
        strip: const [Color(0xFF0058A3), Color(0xFF0058A3), Color(0xFFFFDB00), Color(0xFFFFDB00)],
        stops: const [0, .5, .5, 1],
      );
}

class Donate {
  Donate._();
  static const key = 'sgbus_donate';
  static const dayMs = 24 * 60 * 60 * 1000;
  static const everyDays = 182;
  static const minDays = 5;
  static const minAgeDays = 14;
  static const waitMs = 20 * 1000;
  static const link = 'https://donate.stripe.com/28o2akeAr3hv0DK6oo';

  static String _today() {
    final sg = DateTime.now().toUtc().add(const Duration(hours: 8));
    return '${sg.year}-${'${sg.month}'.padLeft(2, '0')}-${'${sg.day}'.padLeft(2, '0')}';
  }

  static Map<String, dynamic>? _read() {
    final v = Store.I.json<Object?>(key, null);
    return v is Map && v['first'] is num && v['days'] is List ? Map<String, dynamic>.from(v) : null;
  }

  static bool due(Map<String, dynamic> v) {
    final now = DateTime.now().millisecondsSinceEpoch;
    if ((v['days'] as List).length < minDays || now - (v['first'] as num) < minAgeDays * dayMs) return false;
    return now - ((v['last'] as num?) ?? 0) >= everyDays * dayMs;
  }

  /// Today counted as a day the app was open.
  static Map<String, dynamic> count() {
    final v = _read() ?? {'first': DateTime.now().millisecondsSinceEpoch, 'days': <String>[], 'last': 0};
    final days = [for (final d in v['days'] as List) '$d'];
    final d = _today();
    if (days.length < minDays && !days.contains(d)) days.add(d);
    v['days'] = days;
    Store.I.putJson(key, v);
    return v;
  }

  static bool _quiet() {
    if (Store.I.get('sgbus_first_run') == 'ask') return false;
    if (Net.off.value || Trip.I.active || LiveMap.isOpen) return false;
    if (EdgeTray.hidden().contains('coffee')) return false;
    final shown = WidgetsBinding.instance.lifecycleState;
    if (shown != null && shown != AppLifecycleState.resumed) return false;
    // Nothing open over the pages.
    if (AppNav.nav?.canPop() ?? true) return false;
    final on = AppNav.page.value;
    return on == 'glance' || on == 'timings';
  }

  static void start() {
    final v = count();
    if (!due(v)) return;
    Timer(const Duration(milliseconds: waitMs), show);
  }

  static void show() {
    final v = _read();
    final context = AppNav.context;
    if (v == null || !due(v) || !_quiet() || context == null) return;
    v['last'] = DateTime.now().millisecondsSinceEpoch;
    Store.I.putJson(key, v);
    showDialog<void>(
      context: context,
      builder: (context) => AlertDialog(
        icon: const Icon(Icons.coffee_outlined),
        title: Text(tr('donate.love_sg_bus_timings', 'Love SG Bus Timings?')),
        content: Text(tr('donate.consider_donating_it_helps_us', 'Consider donating! It helps us keep it up and running 24/7.')),
        actions: [
          TextButton(onPressed: () => Navigator.of(context).pop(), child: Text(tr('donate.not_now', 'Not now'))),
          FilledButton(
            onPressed: () {
              Navigator.of(context).pop();
              Native.call('SgBus', 'openLink', {'url': link}).catchError((_) => null);
            },
            child: Text(tr('donate.donate', 'Donate')),
          ),
        ],
      ),
    );
  }

}
