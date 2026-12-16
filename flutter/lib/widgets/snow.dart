// Snowflakes that fall over the whole app from 1 December to New Year's Day, Singapore time, and
// give way to the fireworks (lib/widgets/fireworks.dart) on the user's own 1 January.
// On unless turned off in Settings (`sgbus_snow`). In step with main-site/js/snow.js and
// docs/snow-spec.md: the season, the look, the counts and the motion are the same.
//
// It's built to cost almost nothing: one Ticker marks only the painter for repaint (through a
// Listenable), so no widget is rebuilt per frame; dots are drawCircle and the six-armed flakes are
// a Path built once per size. The ticker stops while the app isn't in front, and out of season.
import 'dart:async';
import 'dart:io' show Platform;
import 'dart:math' as math;

import 'package:flutter/foundation.dart';
import 'package:flutter/scheduler.dart';
import 'package:material_ui/material_ui.dart';

import '../data/store.dart';
import '../data/when.dart';
import 'fireworks.dart';

class Snow extends StatefulWidget {
  const Snow({super.key});

  static const settingKey = 'sgbus_snow';

  /// Whether [now] is in season: 1 December to 1 January, on Singapore's calendar.
  static bool inSeason(DateTime now) {
    final c = When.sgClock(now.millisecondsSinceEpoch);
    return c.month == 11 || (c.month == 0 && c.day == 1);
  }

  /// Under automation it only snows when the setting is `on` itself, so a widget test's settle
  /// never waits on snow.
  static final bool _testing = !kIsWeb && Platform.environment.containsKey('FLUTTER_TEST');

  /// Whether the setting lets it snow.
  static bool allowed() {
    final v = Store.I.get(settingKey);
    return _testing ? v == 'on' : v != 'off';
  }

  /// How many flakes a window of [size] (logical px) gets: one for each 9,000 px², 12 to 80, and
  /// a third as many with reduce motion.
  @visibleForTesting
  static int countFor(Size size, {bool reduced = false, bool halved = false}) {
    var n = (size.width * size.height / 9000).round().clamp(12, 80);
    if (halved) n = n ~/ 2;
    if (reduced) n = math.max(4, (n / 3).round());
    return n;
  }

  @override
  State<Snow> createState() => _SnowState();
}

class _Flake {
  _Flake(this.star, this.size, this.speed, this.opacity, this.amp, this.period, this.phase, this.spin);
  final bool star;
  final double size; // across, in px
  final double speed; // px a second
  final double opacity;
  final double amp; // sway's width
  final double period; // sway's seconds
  final double phase;
  final double spin; // radians a second
  double x = 0, y = 0, rot = 0;
}

/// The flakes and how they move: everything the painter reads.
class _Field extends ChangeNotifier {
  static const _dotSizes = [3.0, 4.0, 5.0, 6.0, 7.0];
  static const _starSizes = [9.0, 10.0, 12.0, 14.0, 16.0];
  final _rnd = math.Random();
  final flakes = <_Flake>[];
  Size size = Size.zero;
  bool reduced = false;
  double time = 0;

  _Flake _make({required bool anywhere}) {
    final star = _rnd.nextDouble() >= 0.75;
    final s = (star ? _starSizes : _dotSizes)[_rnd.nextInt(5)];
    final near = star ? 0.5 + 0.5 * ((s - 9) / 7) : (s - 3) / 4; // 0 far .. 1 near
    final f = _Flake(
      star,
      s,
      18 + near * 37,
      0.55 + near * 0.15 + _rnd.nextDouble() * 0.2,
      6 + _rnd.nextDouble() * 12,
      3 + _rnd.nextDouble() * 4,
      _rnd.nextDouble() * math.pi * 2,
      star ? (_rnd.nextDouble() * 2 - 1) * 20 * math.pi / 180 : 0,
    );
    f.x = _rnd.nextDouble() * size.width;
    f.y = anywhere ? _rnd.nextDouble() * size.height : -s - _rnd.nextDouble() * 20;
    f.rot = _rnd.nextDouble() * math.pi * 2;
    return f;
  }

  /// Grows or trims to [n], keeping the ones already falling.
  void fit(int n) {
    if (flakes.length > n) flakes.removeRange(n, flakes.length);
    while (flakes.length < n) {
      flakes.add(_make(anywhere: true));
    }
    for (final f in flakes) {
      if (f.x > size.width) f.x = _rnd.nextDouble() * size.width;
      if (f.y > size.height) f.y = _rnd.nextDouble() * size.height;
    }
  }

  /// Moves everything on by [dt] seconds. The caller caps it, so a dropped frame doesn't jump.
  void step(double dt) {
    time += dt;
    final speed = reduced ? 0.4 : 1.0;
    for (var i = 0; i < flakes.length; i++) {
      final f = flakes[i];
      f.y += f.speed * speed * dt;
      if (!reduced) f.rot += f.spin * dt;
      if (f.y - f.size > size.height) {
        final n = _make(anywhere: false);
        flakes[i] = n..x = _rnd.nextDouble() * size.width;
      }
    }
  }

  void repaint() => notifyListeners();
}

class SnowPainter extends CustomPainter {
  SnowPainter._(this._field, this.color) : super(repaint: _field);
  final _Field _field;
  final Color color;

  /// How many flakes it draws (for tests).
  @visibleForTesting
  int get count => _field.flakes.length;

  // One path per size, whole pixels, made once and shared.
  static final _paths = <int, Path>{};

  static Path _star(int d) => _paths.putIfAbsent(d, () {
        final r = d / 2;
        final p = Path();
        for (var i = 0; i < 6; i++) {
          final a = i * math.pi / 3;
          final dx = math.cos(a), dy = math.sin(a);
          p.moveTo(0, 0);
          p.lineTo(dx * r, dy * r);
          // A short branch near the tip: from 0.62 of the arm out to 0.3 either side at 0.88.
          final bx = dx * r * 0.62, by = dy * r * 0.62;
          final px = -dy, py = dx; // across the arm
          for (final k in const [-1, 1]) {
            p.moveTo(bx, by);
            p.lineTo(dx * r * 0.88 + px * k * r * 0.3, dy * r * 0.88 + py * k * r * 0.3);
          }
        }
        return p;
      });

  @override
  void paint(Canvas canvas, Size size) {
    final dot = Paint()..style = PaintingStyle.fill;
    final line = Paint()
      ..style = PaintingStyle.stroke
      ..strokeCap = StrokeCap.round;
    final t = _field.time;
    for (final f in _field.flakes) {
      final x = f.x + (_field.reduced ? 0 : f.amp * math.sin(math.pi * 2 * t / f.period + f.phase));
      final c = color.withValues(alpha: f.opacity);
      if (!f.star) {
        canvas.drawCircle(Offset(x, f.y), f.size / 2, dot..color = c);
      } else {
        canvas.save();
        canvas.translate(x, f.y);
        canvas.rotate(f.rot);
        canvas.drawPath(_star(f.size.round()), line
          ..color = c
          ..strokeWidth = math.max(0.8, f.size / 8));
        canvas.restore();
      }
    }
  }

  @override
  bool shouldRepaint(SnowPainter old) => old.color != color || old._field != _field;
}

class _SnowState extends State<Snow> with SingleTickerProviderStateMixin, WidgetsBindingObserver {
  final _field = _Field();
  late final Ticker _ticker = createTicker(_onTick);
  StreamSubscription<String>? _sub;
  Timer? _clock;
  bool _wanted = false;
  bool _front = true;
  bool _halved = false;
  bool _judged = false;
  double _frames = 0, _spent = 0;
  Duration _last = Duration.zero;
  double _acc = 0;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    final s = WidgetsBinding.instance.lifecycleState;
    _front = s == null || s == AppLifecycleState.resumed || s == AppLifecycleState.inactive;
    // The fireworks' setting too: with them off, the snow carries on through New Year's Day.
    _sub = Store.I.changes.where((k) => k == Snow.settingKey || k == Fireworks.settingKey).listen((_) => _sync());
    // Under automation without `on`, nothing ever starts, so there's no timer to wait on either.
    if (!Snow._testing || Snow.allowed()) _clock = Timer.periodic(const Duration(minutes: 1), (_) => _sync());
    _wanted = _want();
    _run();
  }

  /// The snow gives way on the fireworks' day (the user's own 1 January) when fireworks are allowed.
  bool _want() {
    final now = When.now();
    return _front && Snow.allowed() && Snow.inSeason(now) && !(Fireworks.isDay(now) && Fireworks.allowed());
  }

  /// Starts or stops the snow to match the setting, the date and whether the app's in front.
  void _sync() {
    if (!mounted) return;
    final w = _want();
    if (w == _wanted) return;
    setState(() => _wanted = w);
    _run();
  }

  void _run() {
    if (_wanted && !_ticker.isActive) {
      _last = Duration.zero;
      _acc = 0;
      _ticker.start();
    } else if (!_wanted && _ticker.isActive) {
      _ticker.stop();
    }
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    _front = state == AppLifecycleState.resumed || state == AppLifecycleState.inactive;
    _sync();
  }

  void _onTick(Duration e) {
    final since = (e - _last).inMicroseconds / 1e6;
    _last = e;
    if (since <= 0) return;
    if (_field.reduced) {
      // Drawn about 20 times a second: the ticks between add up and don't repaint.
      _acc += since;
      if (_acc < 0.048) return;
      _field.step(math.min(_acc, 0.05));
      _acc = 0;
      _field.repaint();
      return;
    }
    // For the first 3 seconds, watch the frame times: on a slow device, halve the snow once.
    if (!_judged) {
      if (e.inMilliseconds < 3000) {
        _frames++;
        _spent += since;
      } else {
        _judged = true;
        if (_frames > 0 && _spent / _frames > 0.028) {
          _halved = true;
          _fit();
        }
      }
    }
    _field.step(math.min(since, 0.05));
    _field.repaint();
  }

  void _fit() => _field.fit(Snow.countFor(_field.size, reduced: _field.reduced, halved: _halved));

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final r = MediaQuery.disableAnimationsOf(context);
    if (r != _field.reduced) {
      _field.reduced = r;
      _acc = 0;
      if (_field.size != Size.zero) _fit();
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _sub?.cancel();
    _clock?.cancel();
    _ticker.dispose();
    _field.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    if (!_wanted) return const SizedBox.shrink();
    final color = Theme.of(context).brightness == Brightness.dark ? const Color(0xFFFFFFFF) : const Color(0xFF9FD8F5);
    return IgnorePointer(
      child: ExcludeSemantics(
        child: ExcludeFocus(
          child: RepaintBoundary(
            child: LayoutBuilder(builder: (context, box) {
              final size = box.biggest.isFinite ? box.biggest : Size.zero;
              if (size != _field.size) {
                _field.size = size;
                _fit();
              }
              return CustomPaint(size: Size.infinite, painter: SnowPainter._(_field, color));
            }),
          ),
        ),
      ),
    );
  }
}
