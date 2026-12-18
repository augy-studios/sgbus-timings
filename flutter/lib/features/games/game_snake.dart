// Mini game: Snake (docs/mini-games-spec.md), after the full game's Classic edition: a small grid,
// edges that wrap around, a snake that grows by one at each fruit. A round ends when it bites itself
// (or fills the field). In step with the site's js/game-snake.js: the rules, the points and the
// speed are the same.
//
// Rules: a 15 by 15 grid. The snake starts three long, heading right. Every 5 fruits is a level, and
// each level makes it a little quicker (a move every 150 ms, times 0.965 each level, never under
// 85 ms). One standard speed, no choice.
// Points: 10 x (1 + 0.1 x level) x quickness, rounded. Quickness is 2 for a fruit reached in the
// fewest moves round the wrapped grid, dropping to 1 by 10 moves more than that.
// Controls: swipe on the field, arrow keys or WASD (desktop), or tap beside the head: a tap on its
// left turns it left, on its right turns it right (as it faces).
// Look and movement follow the full game's render.js and game.js (motionFor): a checkerboard field with
// rounded corners and a dashed rim, the body one stroke through pieces that run edge to edge of each cell
// (straight, or a quarter circle at a turn), a head disc with eyes looking ahead (crossed when out), and a
// fruit ringed in the page colour with a leaf. The rules run on the grid; the drawing slides the head across
// its cell to the move it will make next (a turn bends it at once) and the tail out of its cell, unless the
// snake is growing. Reduced motion: no sliding, it steps cell by cell.
import 'dart:math' as math;
import 'dart:ui' show Picture, PictureRecorder;

import 'package:flutter/scheduler.dart';
import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';

import '../../data/mini_games.dart';
import '../../i18n/i18n.dart';
import 'games.dart';

const int snakeGrid = 15;
const int snakeStartLength = 3;
const int snakeFruitsPerLevel = 5;
const int snakeBaseMs = 150;
const double snakeStep = 0.965;
const int snakeMinMs = 85;
const int snakeFirstMs = 700;
const int snakeBasePoints = 10;
const int snakeQuickSlack = 10;

typedef SnakeCell = (int, int);

/// The rules, with no drawing. `snake[0]` is the head.
class SnakeRules {
  SnakeRules(this.random) {
    const mid = snakeGrid ~/ 2;
    for (var i = 0; i < snakeStartLength; i++) {
      snake.add((mid - i, mid));
    }
    place();
  }

  final math.Random random;
  final List<SnakeCell> snake = [];
  SnakeCell dir = (1, 0);
  final List<SnakeCell> queue = [];
  SnakeCell? food;
  int eaten = 0;
  int score = 0;
  int moves = 0;
  int par = 1;
  bool alive = true;
  bool full = false;

  int get level => eaten ~/ snakeFruitsPerLevel;

  int get tickMs =>
      math.max(snakeMinMs, (snakeBaseMs * math.pow(snakeStep, level)).round());

  SnakeCell get heading => queue.isEmpty ? dir : queue.last;

  static int _wrap(int v) => ((v % snakeGrid) + snakeGrid) % snakeGrid;

  /// A turn: sideways to where it's heading (a reverse or the same way does nothing).
  bool turn(SnakeCell d) {
    final h = heading;
    if (d == h) return false;
    if (d == (-h.$1, -h.$2)) return false;
    if (queue.length >= 2) return false;
    queue.add(d);
    return true;
  }

  static int distance(SnakeCell a, SnakeCell b) {
    final dx = (a.$1 - b.$1).abs(), dy = (a.$2 - b.$2).abs();
    return math.min(dx, snakeGrid - dx) + math.min(dy, snakeGrid - dy);
  }

  void place() {
    final taken = snake.map((c) => c.$1 + snakeGrid * c.$2).toSet();
    final free = [
      for (var i = 0; i < snakeGrid * snakeGrid; i++)
        if (!taken.contains(i)) i,
    ];
    if (free.isEmpty) {
      food = null;
      full = true;
      alive = false;
      return;
    }
    final i = free[random.nextInt(free.length)];
    food = (i % snakeGrid, i ~/ snakeGrid);
    par = math.max(1, distance(snake.first, food!));
    moves = 0;
  }

  int fruitPoints() {
    final extra = math.max(0, moves - par);
    final quick = 1 + math.max(0.0, 1 - extra / (par + snakeQuickSlack));
    return (snakeBasePoints * (1 + 0.1 * level) * quick).round();
  }

  /// One move: 'move', 'eat' or 'dead'.
  String step() {
    if (!alive) return 'dead';
    if (queue.isNotEmpty) dir = queue.removeAt(0);
    final h = snake.first;
    final next = (_wrap(h.$1 + dir.$1), _wrap(h.$2 + dir.$2));
    moves++;
    final eating = food != null && next == food;
    // The tail steps away this move unless a fruit is eaten, so it is safe to move into.
    final body = eating ? snake : snake.sublist(0, snake.length - 1);
    if (body.contains(next)) {
      alive = false;
      return 'dead';
    }
    snake.insert(0, next);
    if (eating) {
      score += fruitPoints();
      eaten++;
      place();
      return 'eat';
    }
    snake.removeLast();
    return 'move';
  }
}

/// The accent, kept as it is if it stands out (3:1) from every field colour in [bgs]; else lightened on a
/// dark field and darkened on a light one, so it stays the game's colour.
Color snakeAccentOn(Color accent, List<Color> bgs) {
  double ratio(Color a, Color b) {
    final x = a.computeLuminance(), y = b.computeLuminance();
    return (math.max(x, y) + 0.05) / (math.min(x, y) + 0.05);
  }

  final dark = bgs.map((c) => c.computeLuminance()).reduce(math.min) < 0.4;
  final to = dark ? const Color(0xFFFFFFFF) : const Color(0xFF000000);
  for (var i = 0; i <= 25; i++) {
    final c = Color.lerp(accent, to, i / 25)!;
    if (bgs.every((b) => ratio(c, b) >= 3)) return c;
  }
  return to;
}

Widget buildSnakeGame(MiniGameHost host) => _SnakeGame(host);

class _SnakeGame extends StatefulWidget {
  const _SnakeGame(this.host);
  final MiniGameHost host;

  @override
  State<_SnakeGame> createState() => _SnakeGameState();
}

class _SnakeGameState extends State<_SnakeGame>
    with SingleTickerProviderStateMixin {
  late final SnakeRules _s = SnakeRules(widget.host.random);
  late final Ticker _ticker = createTicker(_onTick);
  final _focus = FocusNode();
  final _repaint = ValueNotifier<int>(0);
  Duration _last = Duration.zero;
  double _acc = -snakeFirstMs + snakeBaseMs.toDouble();
  bool _ended = false;
  // The tail's cell and the one next to it last frame, and where the tail came from (as render.js's tailEntry).
  SnakeCell? _seenTail, _seenNext, _seenFrom;
  Picture? _backdrop;
  String _backdropKey = '';
  Offset? _from;
  bool _moved = false;
  Size _size = Size.zero;

  MiniGameHost get _h => widget.host;

  @override
  void initState() {
    super.initState();
    _h.paused.addListener(_syncPause);
    _h.score(0);
    _h.stat(tr('games.snake.level', 'Level {n}', {'n': 1}));
    _syncPause();
  }

  @override
  void dispose() {
    _backdrop?.dispose();
    _h.paused.removeListener(_syncPause);
    _ticker.dispose();
    _focus.dispose();
    _repaint.dispose();
    super.dispose();
  }

  void _syncPause() {
    if (_ended) return;
    if (_h.paused.value) {
      if (_ticker.isActive) _ticker.stop();
    } else if (!_ticker.isActive) {
      _last = Duration.zero;
      _ticker.start();
    }
  }

  void _onTick(Duration t) {
    final dt = math.min(100, (t - _last).inMilliseconds).toDouble();
    _last = t;
    if (dt <= 0 && _acc < 0) return;
    _acc += dt;
    var guard = 3;
    while (_acc >= _s.tickMs && guard-- > 0 && !_ended) {
      _acc -= _s.tickMs;
      _move();
    }
    _repaint.value++;
  }

  void _move() {
    final r = _s.step();
    if (r == 'eat') {
      _h.score(_s.score);
      _h.stat(tr('games.snake.level', 'Level {n}', {'n': _s.level + 1}));
      _h.haptic('tap');
    }
    if (r == 'dead') _finish();
  }

  void _finish() {
    if (_ended) return;
    _ended = true;
    _ticker.stop();
    _h.haptic('hit');
    _h.score(_s.score);
    _h.over();
    _repaint.value++;
  }

  static final _keys = <LogicalKeyboardKey, SnakeCell>{
    LogicalKeyboardKey.arrowUp: (0, -1),
    LogicalKeyboardKey.keyW: (0, -1),
    LogicalKeyboardKey.arrowDown: (0, 1),
    LogicalKeyboardKey.keyS: (0, 1),
    LogicalKeyboardKey.arrowLeft: (-1, 0),
    LogicalKeyboardKey.keyA: (-1, 0),
    LogicalKeyboardKey.arrowRight: (1, 0),
    LogicalKeyboardKey.keyD: (1, 0),
  };

  KeyEventResult _onKey(FocusNode _, KeyEvent e) {
    if (e is KeyUpEvent || _ended || _h.paused.value) {
      return KeyEventResult.ignored;
    }
    final d = _keys[e.logicalKey];
    if (d == null) return KeyEventResult.ignored;
    _s.turn(d);
    return KeyEventResult.handled;
  }

  static const _swipe = 16.0;

  void _down(PointerDownEvent e) {
    _from = e.localPosition;
    _moved = false;
    _focus.requestFocus();
  }

  void _drag(PointerMoveEvent e) {
    final f = _from;
    if (f == null || _ended || _h.paused.value) return;
    final d = e.localPosition - f;
    if (math.max(d.dx.abs(), d.dy.abs()) < _swipe) return;
    _moved = true;
    _s.turn(
      d.dx.abs() > d.dy.abs() ? (d.dx.sign.toInt(), 0) : (0, d.dy.sign.toInt()),
    );
    _from = e.localPosition;
  }

  void _up(PointerUpEvent e) {
    final f = _from;
    _from = null;
    if (f == null || _moved || _ended || _h.paused.value) return;
    final cell = _size.shortestSide / snakeGrid;
    final head = _s.snake.first;
    final v =
        e.localPosition -
        Offset((head.$1 + 0.5) * cell, (head.$2 + 0.5) * cell);
    final h = _s.heading;
    final cross = h.$1 * v.dy - h.$2 * v.dx;
    if (cross.abs() < cell * 0.3) return;
    _s.turn(cross > 0 ? (-h.$2, h.$1) : (h.$2, -h.$1));
  }

  /// Which way the tail came into its cell (render.js's tailEntry), or null when unknown.
  SnakeCell? tailEntry() {
    final b = _s.snake, n = b.length, tail = b[n - 1], next = b[n - 2];
    SnakeCell? from;
    if (_seenTail == tail) {
      from = _seenFrom;
    } else if (_seenNext == tail) {
      from = _seenTail;
    }
    _seenTail = tail;
    _seenNext = next;
    _seenFrom = from;
    if (from == null) return null;
    int step(int a, int c) {
      final d = (((c - a) % snakeGrid) + snakeGrid) % snakeGrid;
      return d == 1 ? 1 : (d == snakeGrid - 1 ? -1 : 0);
    }

    final dir = (step(from.$1, tail.$1), step(from.$2, tail.$2));
    final out = (step(tail.$1, next.$1), step(tail.$2, next.$2));
    if (dir.$1.abs() + dir.$2.abs() != 1 || (dir.$1 == -out.$1 && dir.$2 == -out.$2)) return null;
    return dir;
  }

  /// The board under everything, drawn once into a picture and again only when the size or colours change.
  Picture backdrop(double side, _SnakePalette pal) {
    final key = '$side|${pal.board}|${pal.alt}|${pal.ink}';
    if (_backdrop != null && _backdropKey == key) return _backdrop!;
    _backdrop?.dispose();
    final rec = PictureRecorder();
    final c = Canvas(rec);
    final cell = side / snakeGrid, radius = Radius.circular(math.min(14, cell * 1.5));
    final rr = RRect.fromRectAndRadius(Rect.fromLTWH(0, 0, side, side), radius);
    c.drawRRect(rr, Paint()..color = pal.board);
    c.save();
    c.clipRRect(rr);
    final alt = Paint()..color = pal.alt;
    for (var y = 0; y < snakeGrid; y++) {
      for (var x = y & 1; x < snakeGrid; x += 2) {
        c.drawRect(Rect.fromLTWH(x * cell, y * cell, cell, cell), alt);
      }
    }
    c.restore();
    // The dashed rim says the edges wrap round.
    final rim = Path()..addRRect(RRect.fromRectAndRadius(Rect.fromLTWH(1, 1, side - 2, side - 2), radius));
    final paint = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = 2
      ..color = pal.ink.withValues(alpha: 0.28);
    final dash = cell * 0.6;
    for (final m in rim.computeMetrics()) {
      for (var d = 0.0; d < m.length; d += dash * 2) {
        c.drawPath(m.extractPath(d, math.min(d + dash, m.length)), paint);
      }
    }
    _backdropKey = key;
    return _backdrop = rec.endRecording();
  }

  /// Time through the step, 0 to 1: still before the first move, over, or with reduced motion.
  double stepT(bool reduced) => !_s.alive || _ended ? 1.0 : (reduced || _acc < 0 ? 0.0 : (_acc / _s.tickMs).clamp(0.0, 1.0));

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final accent = MiniGames.byId('snake')?.colour ?? const Color(0xFF26A69A);
    final ink = scheme.onSurface;
    final strong = Color.alphaBlend(scheme.surfaceContainerHighest, scheme.surface);
    final board = Color.lerp(strong, ink, 0.04)!, alt = Color.lerp(strong, ink, 0.07)!;
    final reduced = MediaQuery.of(context).disableAnimations;
    final pal = _SnakePalette(
      page: scheme.surface,
      ink: ink,
      board: board,
      alt: alt,
      snake: snakeAccentOn(accent, [board, alt]),
      dark: ink.computeLuminance() > 0.5,
    );
    return Center(
      child: AspectRatio(
        aspectRatio: 1,
        child: LayoutBuilder(
          builder: (context, box) {
            _size = box.biggest;
            return Focus(
              focusNode: _focus,
              autofocus: true,
              onKeyEvent: _onKey,
              child: Semantics(
                label: tr(
                  'games.snake.label',
                  'Snake field. Swipe or use the arrow keys to steer.',
                ),
                child: Listener(
                  behavior: HitTestBehavior.opaque,
                  onPointerDown: _down,
                  onPointerMove: _drag,
                  onPointerUp: _up,
                  onPointerCancel: (_) => _from = null,
                  child: CustomPaint(
                    size: Size.infinite,
                    painter: _SnakePainter(state: this, pal: pal, reduced: reduced, repaint: _repaint),
                  ),
                ),
              ),
            );
          },
        ),
      ),
    );
  }
}

class _SnakePalette {
  const _SnakePalette({required this.page, required this.ink, required this.board, required this.alt, required this.snake, required this.dark});
  final Color page, ink, board, alt, snake;
  final bool dark;

  /// The full game's fruit and leaf (its style.css --fruit, --fruit-leaf), lighter on a dark theme.
  Color get fruit => dark ? const Color(0xFFFF6B63) : const Color(0xFFD83A34);
  Color get leaf => dark ? const Color(0xFF5FD27A) : const Color(0xFF2F8A3A);
}

bool _same(SnakeCell a, SnakeCell b) => a == b;
SnakeCell _towards(SnakeCell from, SnakeCell to) => ((to.$1 - from.$1).sign, (to.$2 - from.$2).sign);

/// A cell's piece (render.js's piece): through centre [c], in by [din], out by [dout].
class _Piece {
  _Piece(Offset c, SnakeCell din, SnakeCell dout) {
    from = Offset(c.dx - din.$1 / 2, c.dy - din.$2 / 2);
    to = Offset(c.dx + dout.$1 / 2, c.dy + dout.$2 / 2);
    dir = dout;
    if (!_same(din, dout)) {
      corner = Offset(c.dx + (dout.$1 - din.$1) / 2, c.dy + (dout.$2 - din.$2) / 2);
      a0 = math.atan2(from.dy - corner!.dy, from.dx - corner!.dx);
      var t = math.atan2(to.dy - corner!.dy, to.dx - corner!.dx) - a0;
      if (t > math.pi) t -= math.pi * 2;
      if (t < -math.pi) t += math.pi * 2;
      turn = t;
    }
  }
  late final Offset from, to;
  late final SnakeCell dir;
  Offset? corner;
  double a0 = 0, turn = 0;

  /// Where along the piece fraction [f] is, and which way it heads there.
  ({Offset at, double dx, double dy}) along(double f) {
    final c = corner;
    if (c == null) return (at: Offset.lerp(from, to, f)!, dx: dir.$1.toDouble(), dy: dir.$2.toDouble());
    final a = a0 + turn * f, k = turn.sign;
    return (at: Offset(c.dx + math.cos(a) / 2, c.dy + math.sin(a) / 2), dx: -math.sin(a) * k, dy: math.cos(a) * k);
  }

  /// Adds the piece from [f0] to [f1] to [path], shifted by [o], at [cell] pixels a unit.
  void trace(Path path, double f0, double f1, Offset o, double cell) {
    if (f1 <= f0) return;
    final c = corner;
    if (c == null) {
      final b = along(f1).at;
      path.lineTo((b.dx + o.dx) * cell, (b.dy + o.dy) * cell);
      return;
    }
    path.arcTo(Rect.fromCircle(center: Offset((c.dx + o.dx) * cell, (c.dy + o.dy) * cell), radius: cell / 2), a0 + turn * f0, turn * (f1 - f0), false);
  }
}

/// Draws the board and snake as the full game's render.js does. In step with js/game-snake.js.
class _SnakePainter extends CustomPainter {
  _SnakePainter({required this.state, required this.pal, required this.reduced, required Listenable repaint}) : super(repaint: repaint);
  final _SnakeGameState state;
  final _SnakePalette pal;
  final bool reduced;

  @override
  void paint(Canvas canvas, Size size) {
    final s = state._s;
    final side = size.shortestSide;
    final cell = side / snakeGrid;
    canvas.drawPicture(state.backdrop(side, pal));
    // The fruit: a disc ringed in the page colour, with a leaf. Before the clip, so a corner one is not cut.
    final f = s.food;
    if (f != null) {
      final u = math.max(cell, 11.0);
      double keep(double v) => math.min(math.max(v, u / 2), side - u / 2);
      final cx = keep((f.$1 + 0.5) * cell), cy = keep((f.$2 + 0.5) * cell), r = u * 0.4;
      final centre = Offset(cx, cy + u * 0.04);
      // Ringed, then filled, as render.js: the ring shows only outside the disc.
      canvas.drawCircle(
        centre,
        r,
        Paint()
          ..style = PaintingStyle.stroke
          ..strokeWidth = math.max(1.5, u * 0.12)
          ..color = pal.page.withValues(alpha: 0.9),
      );
      canvas.drawCircle(centre, r, Paint()..color = pal.fruit);
      canvas.save();
      canvas.translate(cx + u * 0.12, cy - r * 0.95);
      canvas.rotate(-0.6);
      canvas.drawOval(Rect.fromCenter(center: Offset.zero, width: u * 0.28, height: u * 0.14), Paint()..color = pal.leaf);
      canvas.restore();
    }
    canvas.save();
    canvas.clipRRect(RRect.fromRectAndRadius(Rect.fromLTWH(0, 0, side, side), Radius.circular(math.min(14, cell * 1.5))));
    final alive = s.alive && !state._ended;
    final t = state.stepT(reduced);
    // The next move: the first queued turn, else on as it goes; and whether the snake grows into it.
    final out = s.queue.isNotEmpty ? s.queue.first : s.dir;
    final h0 = s.snake.first;
    final into = ((h0.$1 + out.$1) % snakeGrid, (h0.$2 + out.$2) % snakeGrid);
    final grows = f != null && into == f;
    // The centres, with the wrap undone.
    final pts = <Offset>[];
    for (var i = 0; i < s.snake.length; i++) {
      var ux = s.snake[i].$1 + 0.5, uy = s.snake[i].$2 + 0.5;
      if (i > 0) {
        ux += ((pts.last.dx - ux) / snakeGrid).round() * snakeGrid;
        uy += ((pts.last.dy - uy) / snakeGrid).round() * snakeGrid;
      }
      pts.add(Offset(ux, uy));
    }
    final n = pts.length;
    SnakeCell dirOf(Offset from, Offset to) => _towards((from.dx.floor(), from.dy.floor()), (to.dx.floor(), to.dy.floor()));
    final din = List<SnakeCell>.generate(n, (i) => i < n - 1 ? dirOf(pts[i + 1], pts[i]) : (0, 0));
    var headOut = out;
    if (headOut == (-din[0].$1, -din[0].$2)) headOut = din[0];
    din[n - 1] = state.tailEntry() ?? dirOf(pts[n - 1], pts[n - 2]);
    final pieces = [for (var i = 0; i < n; i++) _Piece(pts[i], din[i], i > 0 ? dirOf(pts[i], pts[i - 1]) : headOut)];
    final tailFrom = grows && alive ? 0.0 : t, headTo = t;
    final head = pieces[0].along(headTo);
    final width = cell * 0.78;
    final colour = alive ? pal.snake : Color.lerp(pal.snake, pal.board, 0.5)!;
    final line = Paint()
      ..style = PaintingStyle.stroke
      ..strokeCap = StrokeCap.round
      ..strokeJoin = StrokeJoin.round
      ..strokeWidth = width
      ..color = colour;
    final disc = Paint()..color = colour;
    List<double> shifts(double lo, double hi) => [for (var k = ((lo - 1) / snakeGrid).floor(); k <= ((hi + 1) / snakeGrid).floor(); k++) -k * snakeGrid.toDouble()];
    final xs = pts.map((q) => q.dx), ys = pts.map((q) => q.dy);
    for (final ox in shifts(xs.reduce(math.min), xs.reduce(math.max))) {
      for (final oy in shifts(ys.reduce(math.min), ys.reduce(math.max))) {
        final o = Offset(ox, oy);
        final start = pieces[n - 1].along(tailFrom).at;
        final path = Path()..moveTo((start.dx + ox) * cell, (start.dy + oy) * cell);
        pieces[n - 1].trace(path, tailFrom, 1, o, cell);
        for (var i = n - 2; i >= 1; i--) {
          pieces[i].trace(path, 0, 1, o, cell);
        }
        pieces[0].trace(path, 0, headTo, o, cell);
        canvas.drawPath(path, line);
        final hc = Offset((head.at.dx + ox) * cell, (head.at.dy + oy) * cell);
        canvas.drawCircle(hc, width / 2, disc);
        _eyes(canvas, hc, head.dx, head.dy, cell, alive);
      }
    }
    canvas.restore();
  }

  // Eyes on the head, looking the way it goes; crossed once it is out.
  void _eyes(Canvas canvas, Offset h, double dx, double dy, double cell, bool alive) {
    final cx = h.dx + dx * cell * 0.1, cy = h.dy + dy * cell * 0.1, side = cell * 0.19;
    for (final k in [-1, 1]) {
      final e = Offset(cx - dy * side * k, cy + dx * side * k);
      canvas.drawCircle(e, cell * 0.13, Paint()..color = pal.page);
      if (alive) {
        canvas.drawCircle(e + Offset(dx * cell * 0.04, dy * cell * 0.04), cell * 0.065, Paint()..color = pal.ink);
      } else {
        final d = cell * 0.06;
        final x = Paint()
          ..style = PaintingStyle.stroke
          ..strokeWidth = math.max(1, cell * 0.05)
          ..color = pal.ink.withValues(alpha: 0.8);
        canvas.drawLine(e + Offset(-d, -d), e + Offset(d, d), x);
        canvas.drawLine(e + Offset(d, -d), e + Offset(-d, d), x);
      }
    }
  }

  @override
  bool shouldRepaint(_SnakePainter old) => old.pal.board != pal.board || old.pal.ink != pal.ink || old.pal.snake != pal.snake || old.reduced != reduced;
}
