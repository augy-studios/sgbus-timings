// Mini game: Stack (Augy, 18 December 2026; docs/mini-games-spec.md), a flat, side-on version of
// uwuStack (stack-game). A slab slides to and fro over the tower. Tap, click or press Space to drop it.
// Whatever hangs over the edge is cut off and falls. The view scrolls up as the tower grows.
// In step with the site's js/game-stack.js: the rules, the points and the speed are the same.
//
// Rules (one difficulty, as the full game's Medium without its water, limits or modes):
//   - The tower starts on one slab, 400 wide in a field 1000 wide. The new slab slides at 380 a
//     second, 6 faster for every slab, up to 900.
//   - A drop within 20 of the slab below is perfect: it snaps into line and keeps the whole slab.
//     From the third perfect in a row, each perfect also grows the slab back towards 400, by 12,
//     then 24, then 36 at most. Any other drop keeps only the overlap. A slab that overlaps by
//     under 8 misses, and the round is over.
// Points, as the full game: a drop's points are (10 + the slab's number) x how well it landed x
// how soon it came.
//   - How well: a perfect 200% plus 10% for every perfect in the run (the run counted to 10), else
//     the share that stayed on, never under 25%.
//   - How soon: 125% on the slab's first pass over the tower, 110% on its second, then 100%.
// The look is flat 2D with a soft shadow: each slab is a plain rounded rectangle as tall as the step
// between slabs (no gaps), with a faint light line along its top and a small offset shadow under it.
// No blur. As in the full game, the colour steps round the hue wheel as the tower climbs: a random
// start hue, 6 degrees less for every slab, saturation 52%, lightness 64% (the full game's pastel),
// the lightness moved only as far as a slab needs to stand 3:1 from the field's background in the
// light, dark and High contrast looks. A slab keeps its colour once placed, the moving slab has the
// next one, and a cut-off piece keeps its slab's.
// perCoin 40: about 200 points for an ordinary round, 600 for a very good one.
import 'dart:math' as math;
import 'dart:ui' as ui;

import 'package:flutter/scheduler.dart';
import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';

import '../../i18n/i18n.dart';
import 'games.dart';

const double stackW = 1000;
const double stackSlabH = 56;
const double stackStart = 400;
const double stackSwingPad = 150;
const double stackPerfect = 20;
const double stackSpeed0 = 380, stackSpeedStep = 6, stackSpeedMax = 900;
const int stackComboFrom = 3;
const double stackGrow = 12, stackGrowMax = 36;
const double stackMinKeep = 8;
const int stackFirstPass = 125, stackSecondPass = 110;
const double stackGround = 70;
const double stackRingS = 0.65; // a perfect's ring, seconds

/// A slab's colour: [hue] degrees, saturation 52%, lightness 64% moved until it stands 3:1 from [bg].
Color stackSlabColour(double hue, Color bg) {
  double ratio(Color a, Color b) {
    final x = a.computeLuminance(), y = b.computeLuminance();
    return (math.max(x, y) + 0.05) / (math.min(x, y) + 0.05);
  }

  final h = ((hue % 360) + 360) % 360;
  final dir = bg.computeLuminance() > 0.4 ? -0.02 : 0.02;
  var l = 0.64;
  var c = HSLColor.fromAHSL(1, h, 0.52, l).toColor();
  for (var k = 0; k < 40 && ratio(c, bg) < 3; k++) {
    l = math.min(0.95, math.max(0.05, l + dir));
    c = HSLColor.fromAHSL(1, h, 0.52, l).toColor();
  }
  return c;
}

class StackSlab {
  const StackSlab(this.c, this.w);
  final double c, w;
}

/// What a drop did: 'perfect', 'cut' or 'miss', and the bits that fell (centre, width).
class StackDrop {
  const StackDrop(this.kind, this.points, this.pieces);
  final String kind;
  final int points;
  final List<(double, double)> pieces;
}

/// The rules, with no drawing. Times are in milliseconds since the swinging slab appeared.
class StackRules {
  final List<StackSlab> slabs = [const StackSlab(stackW / 2, stackStart)];
  int n = 1;
  int combo = 0;
  int points = 0;
  double t = 0;
  bool over = false;

  StackSlab get top => slabs.last;

  /// Slabs placed on the base.
  int get height => slabs.length - 1;

  static double speedFor(int n) =>
      math.min(stackSpeedMax, stackSpeed0 + stackSpeedStep * (n - 1));

  (double, double) get bounds =>
      (top.w / 2 - stackSwingPad, stackW - top.w / 2 + stackSwingPad);

  /// Where the centre of the slab centre is `ms` after it appeared, swinging from lo to hi and back.
  static double swingAt(double speed, double ms, double lo, double hi) {
    final range = hi - lo;
    final phase = (speed * ms / 1000) % (2 * range);
    return lo + (phase < range ? phase : 2 * range - phase);
  }

  double get x {
    final (lo, hi) = bounds;
    return swingAt(speedFor(n), t, lo, hi);
  }

  static int accuracyPercent(
    bool perfect,
    int combo,
    double kept,
    double size,
  ) => perfect
      ? 200 + 10 * math.min(combo, 10)
      : math.max(25, (kept * 100 / size).floor());

  static int speedPercent(double ms, double range, double speed) {
    final pass = range * 1000 / speed;
    return ms <= pass
        ? stackFirstPass
        : (ms <= 2 * pass ? stackSecondPass : 100);
  }

  static int dropPoints(int n, int accuracy, int speed) =>
      ((10 + n) * accuracy * speed / 10000).floor();

  StackDrop drop() {
    final below = top;
    final w = below.w;
    final px = x;
    final (lo, hi) = bounds;
    final sp = speedFor(n);
    final d = px - below.c;
    var gained = 0;
    var kind = 'perfect';
    final pieces = <(double, double)>[];
    if (d.abs() <= stackPerfect) {
      combo++;
      var nw = w;
      if (combo >= stackComboFrom) {
        nw = math.min(
          stackStart,
          w + math.min(stackGrow * (combo - stackComboFrom + 1), stackGrowMax),
        );
      }
      gained = dropPoints(
        n,
        accuracyPercent(true, combo, w, w),
        speedPercent(t, hi - lo, sp),
      );
      slabs.add(StackSlab(below.c, nw));
    } else {
      combo = 0;
      final left = math.max(px - w / 2, below.c - below.w / 2);
      final right = math.min(px + w / 2, below.c + below.w / 2);
      final kept = right - left;
      if (kept < stackMinKeep) {
        over = true;
        return StackDrop('miss', 0, [(px, w)]);
      }
      kind = 'cut';
      gained = dropPoints(
        n,
        accuracyPercent(false, 0, kept, w),
        speedPercent(t, hi - lo, sp),
      );
      slabs.add(StackSlab((left + right) / 2, kept));
      final l0 = px - w / 2, r0 = px + w / 2;
      if (l0 < left) pieces.add(((l0 + left) / 2, left - l0));
      if (r0 > right) pieces.add(((right + r0) / 2, r0 - right));
    }
    points += gained;
    n++;
    t = 0;
    return StackDrop(kind, gained, pieces);
  }
}

class _Piece {
  _Piece(this.x, this.y, this.w, this.vx, this.vr, this.n);
  double x, y, w, vx, vr, vy = 0, rot = 0, age = 0;
  final int n;
}

class _Pulse {
  _Pulse(this.c, this.w, this.y, this.n, this.big);
  final int n;
  final bool big;
  final double c, w, y;
  double age = 0;
}

Widget buildStackGame(MiniGameHost host) => _StackGame(host);

class _StackGame extends StatefulWidget {
  const _StackGame(this.host);
  final MiniGameHost host;

  @override
  State<_StackGame> createState() => _StackGameState();
}

class _StackGameState extends State<_StackGame>
    with SingleTickerProviderStateMixin {
  final StackRules _s = StackRules();
  late final Ticker _ticker = createTicker(_onTick);
  final _focus = FocusNode();
  final _repaint = ValueNotifier<int>(0);
  final List<_Piece> _pieces = [];
  final List<_Pulse> _pulses = [];
  Duration _last = Duration.zero;
  double _cam = 0;
  double _h = 1333; // the field's height in units
  double _endAge = -1; // seconds since the miss; -1 while playing
  bool _tapped = false;
  bool _finished = false;
  bool _reduced = false;
  late final double _hue0 = widget.host.random.nextDouble() * 360;
  bool _light = true, _plain = false;
  Color _brand = const Color(0xFFCCFFCC);
  List<Color>? _sky; // top, horizon, bottom, eased towards the top slab's hue

  List<Color> _skyTargets() {
    final h = (((_hue0 - 6 * _s.height) % 360) + 360) % 360;
    Color c(double x, double sat, double l) =>
        HSLColor.fromAHSL(1, (h + x + 360) % 360, sat, l).toColor();
    return _light
        ? [
            c(55, 0.55, 0.72),
            Color.lerp(c(20, 0.7, 0.86), _brand, 0.2)!,
            c(0, 0.55, 0.8),
          ]
        : [
            c(50, 0.5, 0.08),
            Color.lerp(c(15, 0.38, 0.2), _brand, 0.08)!,
            c(0, 0.32, 0.13),
          ];
  }

  void _easeSky(double k) {
    final want = _skyTargets();
    final cur = _sky;
    _sky = cur == null
        ? want
        : [for (var i = 0; i < 3; i++) Color.lerp(cur[i], want[i], k)!];
  }

  MiniGameHost get _host => widget.host;

  @override
  void initState() {
    super.initState();
    _host.paused.addListener(_syncPause);
    _host.score(0);
    _stat();
    _syncPause();
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _reduced = MediaQuery.maybeDisableAnimationsOf(context) ?? false;
    final theme = Theme.of(context);
    final light = theme.brightness == Brightness.light;
    _plain = MediaQuery.maybeHighContrastOf(context) ?? false;
    _brand = theme.colorScheme.primary;
    if (light != _light) _sky = null;
    _light = light;
    _easeSky(1);
  }

  @override
  void dispose() {
    _host.paused.removeListener(_syncPause);
    _ticker.dispose();
    _focus.dispose();
    _repaint.dispose();
    super.dispose();
  }

  void _stat() {
    final h = tr('games.stack.height', '{n} high', {'n': _s.height});
    _host.stat(
      _s.combo >= 2
          ? '$h · ${tr('games.stack.run', 'Perfect ×{n}', {'n': _s.combo})}'
          : h,
    );
  }

  void _syncPause() {
    if (_finished) return;
    if (_host.paused.value) {
      if (_ticker.isActive) _ticker.stop();
    } else if (!_ticker.isActive) {
      _last = Duration.zero;
      _ticker.start();
    }
  }

  void _onTick(Duration now) {
    final dt = math
        .min(0.05, math.max(0, (now - _last).inMicroseconds / 1e6))
        .toDouble();
    _last = now;
    if (_endAge < 0) _s.t += dt * 1000;
    final target = math.max(0.0, _s.slabs.length * stackSlabH - _h * 0.45);
    _cam += (target - _cam) * (_reduced ? 1.0 : 1 - math.exp(-dt * 4));
    _easeSky(_reduced ? 1.0 : 1 - math.exp(-dt * 3));
    for (final p in _pieces) {
      p.age += dt;
      p.vy += 3920 * dt;
      p.y -= p.vy * dt;
      p.x += p.vx * dt;
      p.rot += p.vr * dt;
    }
    _pieces.removeWhere((p) => p.y < _cam - _h * 0.5 - 400);
    for (final p in _pulses) {
      p.age += dt;
    }
    _pulses.removeWhere((p) => p.age > stackRingS);
    if (_endAge >= 0) {
      _endAge += dt;
      if (_endAge >= (_reduced ? 0.3 : 0.9)) _finish();
    }
    _repaint.value++;
  }

  void _drop() {
    if (_finished || _endAge >= 0 || _host.paused.value) return;
    _tapped = true;
    final yTop = _s.slabs.length * stackSlabH;
    final nOld = _s.n;
    final r = _s.drop();
    for (final p in r.pieces) {
      final side = p.$1 < _s.top.c ? -1.0 : 1.0;
      _pieces.add(_Piece(p.$1, yTop, p.$2, side * 104, side * 2.4, nOld));
    }
    if (r.kind == 'miss') {
      _endAge = 0;
      _host.haptic('hit');
    } else {
      if (r.kind == 'perfect') {
        _pulses.add(
          _Pulse(
            _s.top.c,
            _s.top.w,
            yTop,
            nOld,
            _s.top.w > _s.slabs[_s.slabs.length - 2].w,
          ),
        );
      }
      _host.haptic('tap');
      _host.score(_s.points);
    }
    _stat();
    _repaint.value++;
  }

  void _finish() {
    if (_finished) return;
    _finished = true;
    _ticker.stop();
    _host.score(_s.points);
    _host.over();
    _repaint.value++;
  }

  KeyEventResult _onKey(FocusNode _, KeyEvent e) {
    if (e is! KeyDownEvent || _finished || _host.paused.value) {
      return KeyEventResult.ignored;
    }
    if (e.logicalKey == LogicalKeyboardKey.space ||
        e.logicalKey == LogicalKeyboardKey.enter ||
        e.logicalKey == LogicalKeyboardKey.arrowDown) {
      _drop();
      return KeyEventResult.handled;
    }
    return KeyEventResult.ignored;
  }

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    // What a slab must stand out from: the pale or dark sky, or the plain surface in High contrast.
    final light = scheme.brightness == Brightness.light;
    final plain = MediaQuery.maybeHighContrastOf(context) ?? false;
    final bg = light
        ? (plain ? const Color(0xFFFFFFFF) : const Color(0xFFE1E1E1))
        : (plain ? const Color(0xFF000000) : const Color(0xFF282828));
    return Focus(
      focusNode: _focus,
      autofocus: true,
      onKeyEvent: _onKey,
      child: Semantics(
        label: tr(
          'games.stack.label',
          'Stack field. Tap or press Space to drop the slab.',
        ),
        child: Listener(
          behavior: HitTestBehavior.opaque,
          onPointerDown: (_) {
            _focus.requestFocus();
            _drop();
          },
          child: LayoutBuilder(
            builder: (context, box) {
              _h = box.maxHeight / (box.maxWidth / stackW);
              return CustomPaint(
                size: Size.infinite,
                painter: _StackPainter(
                  st: this,
                  repaint: _repaint,
                  ink: scheme.onSurface,
                  bg: bg,
                  hue0: _hue0,
                  hint: tr('games.stack.tap', 'Tap to drop'),
                ),
              );
            },
          ),
        ),
      ),
    );
  }
}

class _StackPainter extends CustomPainter {
  _StackPainter({
    required this.st,
    required this.ink,
    required this.bg,
    required this.hue0,
    required this.hint,
    required Listenable repaint,
  }) : super(repaint: repaint);
  final _StackGameState st;
  final Color ink, bg;
  final double hue0;
  final Map<int, Color> _cache = {};
  final String hint;

  static const double _fh =
      stackSlabH; // as tall as the step, so there is no gap

  List<Color> _faces(int i) => [
    _cache[i] ??= stackSlabColour(hue0 - 6 * i, bg),
  ];

  // One slab: its top-left corner (x, y) and width.
  void _box(
    Canvas canvas,
    double x,
    double y,
    double w,
    List<Color> f,
    double alpha,
    bool line,
  ) {
    RRect r(double dx, double dy) => RRect.fromRectAndRadius(
      Rect.fromLTWH(x + dx, y + dy, w, _fh),
      const Radius.circular(3),
    );
    canvas.drawRRect(
      r(3, 3),
      Paint()..color = const Color(0xFF000000).withValues(alpha: 0.25 * alpha),
    );
    canvas.drawRRect(r(0, 0), Paint()..color = f[0].withValues(alpha: alpha));
    canvas.drawRect(
      Rect.fromLTWH(x + 2, y, math.max(0.0, w - 4), 2),
      Paint()..color = const Color(0xFFFFFFFF).withValues(alpha: 0.25 * alpha),
    );
    if (line) {
      canvas.drawRRect(
        r(0, 0),
        Paint()
          ..style = PaintingStyle.stroke
          ..strokeWidth = 3
          ..color = ink,
      );
    }
  }

  @override
  void paint(Canvas canvas, Size size) {
    final scale = size.width / stackW;
    final h = size.height / scale;
    canvas.scale(scale);
    final s = st._s;
    final cam = st._cam;
    double sy(double v) => h - stackGround - (v - cam);

    final sky = st._plain ? null : st._sky;
    if (sky != null) {
      canvas.drawRect(
        Rect.fromLTWH(0, 0, stackW, h),
        Paint()
          ..shader = ui.Gradient.linear(Offset.zero, Offset(0, h), sky, const [
            0.0,
            0.7,
            1.0,
          ]),
      );
    }
    canvas.drawRect(
      Rect.fromLTWH(-20, sy(0) + 2, stackW + 40, 200),
      Paint()..color = ink.withValues(alpha: 0.35),
    );
    for (var i = 0; i < s.slabs.length; i++) {
      final sl = s.slabs[i];
      final y = sy((i + 1) * stackSlabH);
      if (y > h + stackSlabH || y < -stackSlabH) continue;
      _box(
        canvas,
        sl.c - sl.w / 2,
        y + stackSlabH - _fh,
        sl.w,
        _faces(i),
        1,
        false,
      );
    }
    // A perfect: a white frame and a tinted plate that spread and fade (scene.js's rings).
    for (final p in st._pulses) {
      final k = p.age / stackRingS;
      final grow = st._reduced ? 1.08 : 1.08 + k * (p.big ? 0.55 : 0.35);
      final y = sy(p.y + stackSlabH);
      final padX = p.w * (grow - 1) / 2, padY = _fh * (grow - 1) / 2;
      canvas.drawRect(
        Rect.fromLTWH(
          p.c - p.w / 2 - padX - 6,
          y - padY - 6,
          p.w + padX * 2 + 12,
          _fh + padY * 2 + 12,
        ),
        Paint()..color = _faces(p.n)[0].withValues(alpha: 0.32 * (1 - k)),
      );
      canvas.drawRect(
        Rect.fromLTWH(
          p.c - p.w / 2 - padX,
          y - padY,
          p.w + padX * 2,
          _fh + padY * 2,
        ),
        Paint()
          ..style = PaintingStyle.stroke
          ..strokeWidth = 5
          ..color = const Color(0xFFFFFFFF).withValues(alpha: 0.95 * (1 - k)),
      );
    }
    for (final p in st._pieces) {
      canvas.save();
      canvas.translate(p.x, sy(p.y + stackSlabH) + _fh / 2);
      canvas.rotate(p.rot);
      _box(
        canvas,
        -p.w / 2,
        -_fh / 2,
        p.w,
        _faces(p.n),
        ((1.4 - p.age) / 0.8).clamp(0.0, 1.0),
        false,
      );
      canvas.restore();
    }
    if (st._endAge < 0 && !st._finished) {
      final w = s.top.w;
      final x = s.x;
      final y = sy((s.slabs.length + 1) * stackSlabH);
      _box(
        canvas,
        x - w / 2,
        y + stackSlabH - _fh,
        w,
        _faces(s.slabs.length),
        1,
        true,
      );
    }
    if (!st._tapped && st._endAge < 0) {
      final tp = TextPainter(
        text: TextSpan(
          text: hint,
          style: gameText(
            TextStyle(color: ink, fontSize: 44, fontWeight: FontWeight.w700),
          ),
        ),
        textDirection: TextDirection.ltr,
      )..layout();
      tp.paint(canvas, Offset((stackW - tp.width) / 2, h * 0.22 - tp.height));
    }
  }

  @override
  bool shouldRepaint(covariant _StackPainter old) =>
      old.ink != ink || old.bg != bg || old.hue0 != hue0 || old.hint != hint;
}
