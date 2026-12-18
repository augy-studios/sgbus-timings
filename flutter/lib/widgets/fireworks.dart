// Fireworks that burst over the whole app on New Year's Day (and, in English or Chinese, on the
// first two days of Lunar New Year, on National Day, 9 August, and, in English or Tamil, on Deepavali and its eve), by the device's own clock and time zone, each time the app
// opens. On unless turned off in Settings (`sgbus_fireworks`). In step with
// main-site/js/fireworks.js and docs/fireworks-spec.md: the day, the look, the counts and the
// motion are the same. Built like the snow (lib/widgets/snow.dart).
//
// It's built to cost almost nothing: one Ticker marks only the painter for repaint (through a
// Listenable), so no widget is rebuilt per frame. The sparks are a pool of typed lists made once
// (at most 500 alive), so a show allocates nothing as it plays, and they're drawn colour by
// colour. The ticker runs only during a show: a show ends by itself after about 9 seconds, at
// once on any touch, click, scroll, wheel or key press (the layer lets all of those through), and
// while the app is in the background.
import 'dart:async';
import 'dart:io' show Platform;
import 'dart:math' as math;

import 'package:flutter/foundation.dart';
import 'package:flutter/gestures.dart';
import 'package:flutter/scheduler.dart';
import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';

import '../data/store.dart';
import '../data/when.dart';
import '../i18n/i18n.dart';

bool _anyLang() => true;
bool _enOrZh() => I18n.I.lang == 'en' || I18n.I.lang == 'zh-SG';
bool _newYearDay(DateTime l) => l.month == 1 && l.day == 1;
bool _enOrTa() => I18n.I.lang == 'en' || I18n.I.lang == 'ta';
bool _nationalDay(DateTime l) => l.month == 8 && l.day == 9;

/// Deepavali itself, 2026 to 2040 (local dates), in step with main-site/js/fireworks.js and
/// SeasonIcon.java. The show is on that day and the day before. 2026 and 2027 are MOM's; the later
/// years are calendar-based (Singapore follows the Tamil observance, sometimes a day before North
/// India's Lakshmi Puja): check them against MOM's list as it's published. Add the years after
/// 2040 before 2040 ends.
const _diwali = [
  (2026, 11, 8), (2027, 10, 28), (2028, 10, 17), (2029, 11, 5), (2030, 10, 26),
  (2031, 11, 14), (2032, 11, 2), (2033, 10, 22), (2034, 11, 11), (2035, 10, 31),
  (2036, 10, 19), (2037, 11, 7), (2038, 10, 27), (2039, 10, 17), (2040, 11, 4),
];

/// Deepavali or its eve (a local date).
bool _diwaliDay(DateTime l) {
  for (final (y, m, d) in _diwali) {
    final a = DateTime(y, m, d), eve = DateTime(y, m, d - 1);
    if ((l.year == a.year && l.month == a.month && l.day == a.day) || (l.year == eve.year && l.month == eve.month && l.day == eve.day)) return true;
  }
  return false;
}

/// The first day of Lunar New Year, as Singapore's holiday, 2026 to 2040 (local dates), in step
/// with main-site/js/fireworks.js. Add the years after 2040 before 2040 ends.
const _lnyFirst = [
  (2026, 2, 17), (2027, 2, 6), (2028, 1, 26), (2029, 2, 13), (2030, 2, 3),
  (2031, 1, 23), (2032, 2, 11), (2033, 1, 31), (2034, 2, 19), (2035, 2, 8),
  (2036, 1, 28), (2037, 2, 15), (2038, 2, 4), (2039, 1, 24), (2040, 2, 12),
];

/// The first and second day of Lunar New Year (a local date).
bool _lunarDay(DateTime l) {
  for (final (y, m, d) in _lnyFirst) {
    if (l.year != y) continue;
    final a = DateTime(y, m, d), b = DateTime(y, m, d + 1);
    if ((l.month == a.month && l.day == a.day) || (l.month == b.month && l.day == b.day)) return true;
  }
  return false;
}

/// The occasions with fireworks, one engine for all: the day, who gets it, its own switch, its
/// colours and its greeting. New Year's Day comes first, so it wins if two fall together.
enum FireworksKind {
  newYear('sgbus_fireworks', _newYearDay, _anyLang, [0xFFD166, 0xFF5D8F, 0x4CC9F0, 0x06D6A0, 0x9B5DE5, 0xFFFFFF], -1, 0, [5, 0], 'greet.newYear', 'Happy New Year'),
  // Red, bright red, gold, amber, and pink in one burst in eight; the inner ring is gold.
  lunar('sgbus_fireworks_lny', _lunarDay, _enOrZh, [0xE63946, 0xFF4D4D, 0xFFD166, 0xFFB703, 0xFF5D8F], 4, 1 / 8, [2], 'greet.lunarNewYear', 'Happy Lunar New Year'),
  // The flag's red and white: white in half the bursts; the inner ring is white.
  national('sgbus_fireworks_ndp', _nationalDay, _anyLang, [0xEF3340, 0xFF4D4D, 0xFFFFFF], 2, 0.5, [2], 'greet.nationalDay', 'Happy National Day'),
  // Saffron, gold and marigold, and magenta in one burst in eight; the inner ring is gold. English
  // or Tamil only. The greeting has a diya after it.
  diwali('sgbus_fireworks_diwali', _diwaliDay, _enOrTa, [0xFF9933, 0xFFD166, 0xFFB703, 0xE0218A], 3, 1 / 8, [1], 'greet.diwali', 'Happy Diwali', '\u{1FA94}');

  const FireworksKind(this.key, this.day, this.lang, this.colours, this.special, this.specialP, this.inner, this.greetKey, this.greetEn, [this.emoji = '']);
  final String key; // the setting: missing is on, `off` is off
  final bool Function(DateTime local) day;
  final bool Function() lang; // whether the app's language gets it
  final List<int> colours;
  final int special; // a colour picked with its own chance, or -1
  final double specialP;
  final List<int> inner; // the inner ring's colour, one of these
  final String greetKey, greetEn;
  final String emoji; // added after the greeting, or ''

  /// Whether [now] (on the device's own clock) is the day, and the language gets it.
  bool isToday(DateTime now) => lang() && day(now.toLocal());

  /// Under automation it only plays with its setting `on` itself.
  bool get allowed {
    final v = Store.I.get(key);
    return Fireworks._testing ? v == 'on' : v != 'off';
  }

  /// The greeting for the day, fireworks on or off, or null on any other.
  static String? greetingFor(DateTime now) {
    for (final k in values) {
      if (k.isToday(now)) return tr(k.greetKey, k.greetEn);
    }
    return null;
  }

  /// What goes after the day's greeting ("\u{1FA94}" for Deepavali), or '' on any other day.
  static String emojiFor(DateTime now) {
    for (final k in values) {
      if (k.isToday(now)) return k.emoji;
    }
    return '';
  }

  /// Which show is wanted now, if any.
  static FireworksKind? wanted(DateTime now) {
    for (final k in values) {
      if (k.isToday(now) && k.allowed) return k;
    }
    return null;
  }
}

class Fireworks extends StatefulWidget {
  const Fireworks({super.key});

  static const settingKey = 'sgbus_fireworks';

  /// Whether [now] is New Year's Day (1 January) on the device's own clock, not Singapore's.
  static bool isDay(DateTime now) => FireworksKind.newYear.isToday(now);

  /// Whether the app's language gets the Lunar New Year fireworks and greeting: English or Chinese.
  static bool langOk() => FireworksKind.lunar.lang();

  /// Whether the app's language gets the Diwali fireworks and greeting: English or Tamil.
  static bool diwaliLangOk() => FireworksKind.diwali.lang();

  /// Under automation it only plays when the setting is `on` itself, so a widget test's settle
  /// never waits on a show.
  static final bool _testing = !kIsWeb && Platform.environment.containsKey('FLUTTER_TEST');

  /// Whether New Year's own setting lets it play.
  static bool allowed() => FireworksKind.newYear.allowed;

  /// How long a show launches for, how long it can last at most, and how long a dismissed one
  /// fades (seconds).
  static const launchSeconds = 7.0;
  static const maxSeconds = 9.5;
  static const dismissSeconds = 0.3;

  /// A show comes back after this long in the background.
  static const awayMinutes = 10;

  @override
  State<Fireworks> createState() => _FireworksState();
}


const _pool = 500;
const _rocketSlots = 6;
const _drag = 1.5; // a second's worth: velocity *= e^(-drag * dt)
const _gravity = 60.0; // px/s²

/// The sparks, the rockets and how they move: everything the painter reads.
class _Show extends ChangeNotifier {
  final _rnd = math.Random();

  // The spark pool, made once.
  final _x = Float32List(_pool), _y = Float32List(_pool), _vx = Float32List(_pool), _vy = Float32List(_pool);
  final _age = Float32List(_pool), _life = Float32List(_pool), _phase = Float32List(_pool), _r = Float32List(_pool);
  final _col = Uint8List(_pool);
  final _alive = Uint8List(_pool);
  int live = 0;

  // The rockets, made once.
  final _rx = Float32List(_rocketSlots), _ry0 = Float32List(_rocketSlots), _rty = Float32List(_rocketSlots);
  final _rt = Float32List(_rocketSlots), _rd = Float32List(_rocketSlots);
  final _rc = Uint8List(_rocketSlots);
  final _ralive = Uint8List(_rocketSlots);
  int rocketsLive = 0;

  Size size = Size.zero;
  var kind = FireworksKind.newYear;
  List<int> get palette => kind.colours;
  bool reduced = false;
  bool halved = false;
  double time = 0;
  double fade = 1; // 1, or falling to 0 once dismissed
  bool dismissed = false;
  int bursts = 0, launches = 0;
  double _next = 0.2;
  int _lastColour = -1;
  double _decay = 1;

  bool get finished => time >= Fireworks.maxSeconds || (_idle && (reduced ? bursts >= 4 : time >= Fireworks.launchSeconds)) || (dismissed && fade <= 0);
  bool get _idle => live == 0 && rocketsLive == 0;

  void dismiss() {
    if (dismissed) return;
    dismissed = true;
    fade = 1; // counted down by step()
  }

  int _colour() {
    final n = kind.colours.length;
    if (kind.special >= 0 && _rnd.nextDouble() < kind.specialP) return _lastColour = kind.special;
    var c = _rnd.nextInt(n);
    // Not the one just used, and for a special colour, only by its own chance.
    while (c == _lastColour || (c == kind.special && kind.special >= 0)) {
      c = _rnd.nextInt(n);
    }
    return _lastColour = c;
  }

  double _between(double a, double b) => a + _rnd.nextDouble() * (b - a);

  void _launch() {
    for (var i = 0; i < _rocketSlots; i++) {
      if (_ralive[i] != 0) continue;
      _ralive[i] = 1;
      _rx[i] = size.width * _between(0.1, 0.9);
      _ry0[i] = size.height;
      _rty[i] = size.height * _between(0.06, 0.24);
      _rt[i] = 0;
      _rd[i] = _between(0.7, 1.1).toDouble();
      _rc[i] = _colour();
      rocketsLive++;
      launches++;
      return;
    }
  }

  /// A rocket's height at progress [p] (0 to 1): fast at first, slowing as it climbs.
  double rocketY(int i, double p) {
    final e = 1 - (1 - p) * (1 - p);
    return _ry0[i] + (_rty[i] - _ry0[i]) * e;
  }

  void _burst(double cx, double cy, int col) {
    bursts++;
    final w = size.width;
    final maxR = math.min(w * 0.17, 260.0); // a ring is never wider than 40% of the screen
    final r = _between(maxR * 0.6, maxR);
    var n = reduced ? 24 : 40 + _rnd.nextInt(31);
    if (halved && !reduced) n = n ~/ 2;
    final meanLife = reduced ? 2.2 : 1.35;
    var v0 = r * _drag / (1 - math.exp(-_drag * meanLife));
    if (reduced) v0 /= 3;
    _ring(cx, cy, col, n, v0);
    if (!reduced && _rnd.nextDouble() < 0.35) _ring(cx, cy, kind.inner[_rnd.nextInt(kind.inner.length)], math.max(8, n * 2 ~/ 5), v0 * 0.5);
  }

  void _ring(double cx, double cy, int col, int n, double v0) {
    final turn = _rnd.nextDouble() * math.pi * 2;
    var made = 0;
    for (var i = 0; i < _pool && made < n; i++) {
      if (_alive[i] != 0) continue;
      final a = turn + made * math.pi * 2 / n + (_rnd.nextDouble() - 0.5) * 0.1;
      final v = v0 * (0.92 + _rnd.nextDouble() * 0.16);
      _alive[i] = 1;
      _x[i] = cx;
      _y[i] = cy;
      _vx[i] = math.cos(a) * v;
      _vy[i] = math.sin(a) * v;
      _age[i] = 0;
      _life[i] = reduced ? 2.2 : _between(1.1, 1.6).toDouble();
      _phase[i] = _rnd.nextDouble() * math.pi * 2;
      _r[i] = _between(1.0, 1.5).toDouble(); // 2 to 3 px across
      _col[i] = col;
      live++;
      made++;
    }
  }

  /// Moves everything on by [dt] seconds. The caller caps it, so a dropped frame doesn't jump.
  void step(double dt) {
    time += dt;
    if (dismissed) fade -= dt / Fireworks.dismissSeconds;
    if (size.isEmpty) return;
    // Launches, until 7 seconds, and none once dismissed.
    if (!dismissed) {
      if (reduced) {
        while (bursts < 4 && time >= 0.3 + bursts * 1.6) {
          _burst(size.width * _between(0.2, 0.8), size.height * _between(0.06, 0.24), _colour());
        }
      } else if (time < Fireworks.launchSeconds && time >= _next) {
        _launch();
        _next = time + _between(0.35, 0.8);
      }
    }
    // Rockets.
    for (var i = 0; i < _rocketSlots; i++) {
      if (_ralive[i] == 0) continue;
      _rt[i] += dt;
      if (_rt[i] >= _rd[i]) {
        _ralive[i] = 0;
        rocketsLive--;
        if (!dismissed) _burst(_rx[i], _rty[i], _rc[i]);
      }
    }
    // Sparks.
    final g = reduced ? 0.0 : _gravity;
    _decay = math.exp(-_drag * dt);
    for (var i = 0; i < _pool; i++) {
      if (_alive[i] == 0) continue;
      _age[i] += dt;
      if (_age[i] >= _life[i]) {
        _alive[i] = 0;
        live--;
        continue;
      }
      _vx[i] *= _decay;
      _vy[i] = _vy[i] * _decay + g * dt;
      _x[i] += _vx[i] * dt;
      _y[i] += _vy[i] * dt;
    }
  }

  void repaint() => notifyListeners();
}

class FireworksPainter extends CustomPainter {
  FireworksPainter._(this._s) : super(repaint: _s);
  final _Show _s;

  /// What's showing (for tests).
  @visibleForTesting
  int get sparks => _s.live;
  @visibleForTesting
  int get bursts => _s.bursts;
  @visibleForTesting
  int get launches => _s.launches;

  @override
  void paint(Canvas canvas, Size size) {
    final s = _s;
    final fade = s.dismissed ? s.fade.clamp(0.0, 1.0) : 1.0;
    if (fade <= 0) return;
    final glow = Paint()..style = PaintingStyle.fill;
    final core = Paint()..style = PaintingStyle.fill;
    final line = Paint()
      ..style = PaintingStyle.stroke
      ..strokeCap = StrokeCap.round
      ..strokeWidth = 1.8;
    // Rockets: a bright point with a short fading trail.
    for (var i = 0; i < _rocketSlots; i++) {
      if (s._ralive[i] == 0) continue;
      final p = s._rt[i] / s._rd[i];
      final head = Offset(s._rx[i], s.rocketY(i, p));
      final rgb = s.palette[s._rc[i]];
      if (!s.reduced) {
        final mid = Offset(s._rx[i], s.rocketY(i, math.max(0, p - 0.03)));
        final tail = Offset(s._rx[i], s.rocketY(i, math.max(0, p - 0.07)));
        canvas.drawLine(tail, mid, line..color = _argb(0.25 * fade, rgb));
        canvas.drawLine(mid, head, line..color = _argb(0.6 * fade, rgb));
      }
      canvas.drawCircle(head, 2.2, core..color = _argb(0.9 * fade, rgb));
    }
    // Sparks, one colour at a time.
    for (var c = 0; c < s.palette.length; c++) {
      final rgb = s.palette[c];
      for (var i = 0; i < _pool; i++) {
        if (s._alive[i] == 0 || s._col[i] != c) continue;
        final p = s._age[i] / s._life[i];
        // Bright for most of its life, then fading fast.
        var a = 0.9 * (1 - p * p);
        if (!s.reduced && p > 2 / 3) a *= 0.7 + 0.3 * math.sin(s._age[i] * 38 + s._phase[i]);
        a *= fade;
        if (a <= 0.01) continue;
        final at = Offset(s._x[i], s._y[i]);
        // A short streak behind it, where it was a moment ago, fainter and smaller.
        if (!s.reduced) {
          canvas.drawCircle(Offset(s._x[i] - s._vx[i] * 0.045, s._y[i] - s._vy[i] * 0.045), s._r[i] * 1.2, core..color = _argb(a * 0.45, rgb));
        }
        // The core at 1.6 times the spark's radius and its glow round it, as large as the site's.
        canvas.drawCircle(at, s._r[i] * 3.4, glow..color = _argb(a * 0.28, rgb));
        canvas.drawCircle(at, s._r[i] * 1.6, core..color = _argb(a, rgb));
      }
    }
  }

  static Color _argb(double a, int rgb) => Color(((a.clamp(0.0, 0.9) * 255).round() << 24) | rgb);

  @override
  bool shouldRepaint(FireworksPainter old) => old._s != _s;
}

class _FireworksState extends State<Fireworks> with SingleTickerProviderStateMixin, WidgetsBindingObserver {
  final _show = _Show();
  late final Ticker _ticker = createTicker(_onTick);
  StreamSubscription<String>? _sub;
  Timer? _clock;
  bool _running = false;
  bool _front = true;
  FireworksKind? _prev;
  DateTime? _away;
  bool _judged = false;
  double _frames = 0, _spent = 0;
  Duration _last = Duration.zero;
  double _acc = 0;
  bool _listening = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    final s = WidgetsBinding.instance.lifecycleState;
    _front = s == null || s == AppLifecycleState.resumed || s == AppLifecycleState.inactive;
    _prev = FireworksKind.wanted(When.now());
    _sub = Store.I.changes.where((k) => FireworksKind.values.any((o) => o.key == k)).listen((_) => _check());
    // Under automation without `on`, nothing ever starts, so there's no timer to wait on either.
    if (!Fireworks._testing || FireworksKind.values.any((o) => o.allowed)) _clock = Timer.periodic(const Duration(minutes: 1), (_) => _check());
    // The app opens on the day: a show.
    if (_front && _prev != null) _start(_prev!);
  }

  /// A show can play now: a day, its setting and the app in front.
  FireworksKind? get _can => _front ? FireworksKind.wanted(When.now()) : null;

  /// On a setting change and once a minute: a show starts when a day begins (midnight while the
  /// app's open) or its switch is turned on that day, and goes when the day ends or it's off.
  void _check() {
    if (!mounted) return;
    final now = FireworksKind.wanted(When.now());
    if (now == null) {
      _end();
    } else if (_prev == null && !_running && _front) {
      _start(now);
    }
    _prev = now;
  }

  void _start(FireworksKind kind) {
    if (_running || !mounted) return;
    _running = true;
    _show
      ..kind = kind
      ..time = 0
      ..fade = 1
      ..dismissed = false
      ..bursts = 0
      ..launches = 0
      .._next = 0.2
      ..halved = false;
    _judged = false;
    _frames = 0;
    _spent = 0;
    _acc = 0;
    _last = Duration.zero;
    _listen(true);
    _ticker.start();
    if (WidgetsBinding.instance.schedulerPhase == SchedulerPhase.idle || WidgetsBinding.instance.schedulerPhase == SchedulerPhase.postFrameCallbacks) {
      setState(() {});
    }
  }

  /// Takes the show away at once: the ticker stops and the layer goes.
  void _end() {
    if (!_running) return;
    _running = false;
    _ticker.stop();
    _listen(false);
    _clear();
    if (mounted) setState(() {});
  }

  void _clear() {
    final s = _show;
    for (var i = 0; i < _pool; i++) {
      s._alive[i] = 0;
    }
    for (var i = 0; i < _rocketSlots; i++) {
      s._ralive[i] = 0;
    }
    s
      ..live = 0
      ..rocketsLive = 0;
  }

  // Any touch, click, scroll, wheel or key press ends the show, and goes on to do what it does:
  // these only watch, and the layer is never hit.
  void _listen(bool on) {
    if (on == _listening) return;
    _listening = on;
    if (on) {
      GestureBinding.instance.pointerRouter.addGlobalRoute(_onPointer);
      HardwareKeyboard.instance.addHandler(_onKey);
    } else {
      GestureBinding.instance.pointerRouter.removeGlobalRoute(_onPointer);
      HardwareKeyboard.instance.removeHandler(_onKey);
    }
  }

  void _onPointer(PointerEvent e) {
    if (e is PointerDownEvent || e is PointerScrollEvent || e is PointerPanZoomStartEvent) _show.dismiss();
  }

  bool _onKey(KeyEvent e) {
    if (e is KeyDownEvent) _show.dismiss();
    return false;
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    final front = state == AppLifecycleState.resumed || state == AppLifecycleState.inactive;
    if (!front) {
      if (_front) _away = DateTime.now();
      _front = false;
      _end(); // stops while the app's in the background
      return;
    }
    final was = _front;
    _front = true;
    if (was) return;
    final gone = _away == null ? Duration.zero : DateTime.now().difference(_away!);
    _away = null;
    final k = _can;
    if (gone.inMinutes >= Fireworks.awayMinutes && k != null && !_running) _start(k);
  }

  void _onTick(Duration e) {
    final since = (e - _last).inMicroseconds / 1e6;
    _last = e;
    if (since <= 0) return;
    final s = _show;
    if (s.reduced) {
      // Drawn about 20 times a second: the ticks between add up and don't repaint.
      _acc += since;
      if (_acc < 0.048) return;
      s.step(math.min(_acc, 0.05));
      _acc = 0;
    } else {
      // The first second's frame times: on a slow device, later bursts have half the sparks.
      if (!_judged) {
        if (e.inMilliseconds < 1000) {
          _frames++;
          _spent += since;
        } else {
          _judged = true;
          if (_frames > 0 && _spent / _frames > 0.028) s.halved = true;
        }
      }
      s.step(math.min(since, 0.05));
    }
    if (s.finished) {
      _end();
      return;
    }
    s.repaint();
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _show.reduced = MediaQuery.disableAnimationsOf(context);
    _acc = 0;
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _listen(false);
    _sub?.cancel();
    _clock?.cancel();
    _ticker.dispose();
    _show.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    if (!_running) return const SizedBox.shrink();
    return IgnorePointer(
      child: ExcludeSemantics(
        child: ExcludeFocus(
          child: RepaintBoundary(
            child: LayoutBuilder(builder: (context, box) {
              _show.size = box.biggest.isFinite ? box.biggest : Size.zero;
              return CustomPaint(size: Size.infinite, painter: FireworksPainter._(_show));
            }),
          ),
        ),
      ),
    );
  }
}
