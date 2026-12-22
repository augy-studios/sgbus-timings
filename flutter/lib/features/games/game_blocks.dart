// Blocks, a mini game (docs/mini-games-spec.md): the uwuapps falling-blocks game, shortened. A
// well 10 wide and 20 tall; the seven usual shapes fall one at a time, dealt from a shuffled bag
// of seven so none runs dry. Move them, turn them, drop them, and a full row clears. The round
// ends when a new shape has no room to come in. One standard speed: a shape falls a row each
// 800 ms, a little quicker every 10 lines (50 ms less, down to 150 ms). A ghost shows where the
// shape will land. Beside the well, a Next box shows the next five shapes and a Hold box the shape put
// away: hold swaps the falling shape with it (the first hold brings the next shape instead), once
// a drop, until that shape locks.
//
// Points as the full game's: a clear scores 100, 300, 500 or 800 for 1, 2, 3 or 4 rows, times the
// level (1 + lines / 10); each row of soft drop is 1, each row of hard drop 2. Holding scores nothing.
// perCoin 150 (js/games.js): about 800 points, a few clears, pays 5 coins.
//
// Keys: left and right move, up turns, down drops softly, space drops hard, C or Shift holds.
// Touch, the original's strokes: tap to turn, drag sideways to move, drag down slowly to drop softly,
// flick down to drop hard, flick up to hold (or tap the Hold box). One direction a stroke.
// Look and feel follow the original's (tetris-game: script.js's paintCell, paintGhost, drawMini and
// lock delay, and style.css's board tokens): rounded squares with a pale band across their top
// third, touching; the ghost a faint fill and a hairline outline; the well a pale (dark: shaded)
// panel with a faint grid; Hold and Next cards of 4 by 2 cell shapes (five Next, Hold dimmed once
// used); a clear is instant; a shape resting on something waits 500 ms before it locks, restarted by
// a move up to 15 times. Each shape wears a Singapore MRT line's colour (the map's, data/rail.json): I Circle, O
// Thomson-East Coast, T North East, S East-West, Z North-South, J Downtown, L the LRT grey. The ghost
// is an outline in the shape's colour. A colour under 3:1 against the well is lightened (dark) or
// darkened (light) until it holds. The field is 14 cells wide (the well and a 4 cell side panel)
// by 20 tall: aspect 0.7. Drawn in 2D, cheap on old phones.
// In step with the site's js/game-blocks.js.
import 'dart:math' as math;

import 'package:flutter/gestures.dart';
import 'package:flutter/scheduler.dart';
import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';

import '../../data/mini_games.dart';
import '../../i18n/i18n.dart';
import 'games.dart';

Widget buildBlocksGame(MiniGameHost host) => _BlocksGame(host);

const int blocksCols = 10;
const int blocksRows = 20;
const List<int> blocksLineScores = [0, 100, 300, 500, 800];
const int blocksPanel = 4;
const int blocksNextCount = 5;
const int blocksLockDelayMs = 500;
const int blocksMaxLockResets = 15;

/// The strokes, as the original's: the travel before a touch counts as a drag, the longest tap, and
/// a flick's speed (px per ms) over the stroke's last [blocksFlickWindowMs]; a slow drag is about 0.2.
const double blocksSlop = 10;
const int blocksTapMs = 250;
const double blocksFlickSpeed = 0.6;
const int blocksFlickWindowMs = 100;

/// MRT line colours, as the site's data/rail.json.
const Map<String, Color> blocksColours = {
  'I': Color(0xFFFA9E0D),
  'O': Color(0xFF9D5B25),
  'T': Color(0xFF9900AA),
  'S': Color(0xFF009645),
  'Z': Color(0xFFD42E12),
  'J': Color(0xFF005EC4),
  'L': Color(0xFF748477),
};
const List<String> blocksTypes = ['I', 'O', 'T', 'S', 'Z', 'J', 'L'];

const Map<String, (int, List<(int, int)>)> _shapes = {
  'I': (4, [(0, 1), (1, 1), (2, 1), (3, 1)]),
  'O': (2, [(0, 0), (1, 0), (0, 1), (1, 1)]),
  'T': (3, [(1, 0), (0, 1), (1, 1), (2, 1)]),
  'S': (3, [(1, 0), (2, 0), (0, 1), (1, 1)]),
  'Z': (3, [(0, 0), (1, 0), (1, 1), (2, 1)]),
  'J': (3, [(0, 0), (0, 1), (1, 1), (2, 1)]),
  'L': (3, [(2, 0), (0, 1), (1, 1), (2, 1)]),
};

/// A shape on the field: its kind, turns (0 to 3) and the top left of its box.
class BlocksPiece {
  const BlocksPiece(this.type, this.r, this.x, this.y);
  final String type;
  final int r;
  final int x;
  final int y;
  BlocksPiece at({int? r, int? x, int? y}) => BlocksPiece(type, r ?? this.r, x ?? this.x, y ?? this.y);
}

/// The rules, without the drawing (the site's Rules, the same).
class BlocksRules {
  BlocksRules(this.random) {
    queue = [for (var i = 0; i < blocksNextCount; i++) _next()];
    spawn();
  }

  final math.Random random;
  List<List<int>> board = List.generate(blocksRows, (_) => List.filled(blocksCols, 0));
  final List<String> _bag = [];
  int score = 0;
  int lines = 0;
  bool over = false;
  late BlocksPiece cur;
  List<int> fullRows = [];
  String? held;
  bool canHold = true;
  late final List<String> queue;
  String get upcoming => queue.first;
  /// Resting on something: gravity can't take it down.
  bool grounded() => !fits(cur.at(y: cur.y + 1));

  int get level => 1 + lines ~/ 10;
  int get intervalMs => math.max(150, 800 - (level - 1) * 50);

  String _next() {
    if (_bag.isEmpty) {
      final b = [...blocksTypes];
      for (var i = b.length - 1; i > 0; i--) {
        final j = random.nextInt(i + 1);
        final t = b[i];
        b[i] = b[j];
        b[j] = t;
      }
      _bag.addAll(b);
    }
    return _bag.removeLast();
  }

  static List<(int, int)> cells(BlocksPiece p) {
    final (n, base) = _shapes[p.type]!;
    return [
      for (final (cx, cy) in base)
        () {
          var px = cx, py = cy;
          for (var i = 0; i < p.r % 4; i++) {
            final t = px;
            px = n - 1 - py;
            py = t;
          }
          return (p.x + px, p.y + py);
        }()
    ];
  }

  bool fits(BlocksPiece p) => cells(p).every((c) => c.$1 >= 0 && c.$1 < blocksCols && c.$2 < blocksRows && (c.$2 < 0 || board[c.$2][c.$1] == 0));

  void spawn([String? forced]) {
    var type = forced;
    if (type == null) {
      type = queue.removeAt(0);
      queue.add(_next());
    }
    cur = BlocksPiece(type, 0, (blocksCols - _shapes[type]!.$1) ~/ 2, type == 'I' ? -1 : 0);
    if (!fits(cur)) over = true;
  }

  /// Put the falling shape away, taking the held one (or the next). Once a drop.
  bool hold() {
    if (over || !canHold) return false;
    final t = cur.type, had = held;
    held = t;
    canHold = false;
    spawn(had);
    return true;
  }

  bool move(int dx) {
    if (over) return false;
    final p = cur.at(x: cur.x + dx);
    if (!fits(p)) return false;
    cur = p;
    return true;
  }

  bool rotate() {
    if (over || cur.type == 'O') return false;
    for (final k in const [0, -1, 1, -2, 2]) {
      final p = cur.at(r: (cur.r + 1) % 4, x: cur.x + k);
      if (fits(p)) {
        cur = p;
        return true;
      }
    }
    return false;
  }

  /// One row down by the player's hand: a point. False when it can't.
  bool soft() {
    if (over) return false;
    final p = cur.at(y: cur.y + 1);
    if (!fits(p)) return false;
    cur = p;
    score += 1;
    return true;
  }

  /// One row down by gravity; the shape locks when it can't go. The rows cleared, or -1 when it only fell.
  int fall() {
    if (over) return -1;
    final p = cur.at(y: cur.y + 1);
    if (fits(p)) {
      cur = p;
      return -1;
    }
    return lock();
  }

  int hard() {
    if (over) return -1;
    var d = 0;
    while (fits(cur.at(y: cur.y + 1))) {
      cur = cur.at(y: cur.y + 1);
      d++;
    }
    score += d * 2;
    return lock();
  }

  int ghostY() {
    var y = cur.y;
    while (fits(cur.at(y: y + 1))) {
      y++;
    }
    return y;
  }

  int lock() {
    final idx = blocksTypes.indexOf(cur.type) + 1;
    var above = false;
    for (final (x, y) in cells(cur)) {
      if (y < 0) {
        above = true;
      } else {
        board[y][x] = idx;
      }
    }
    fullRows = [for (var y = 0; y < blocksRows; y++) if (board[y].every((c) => c != 0)) y];
    final keep = board.where((r) => r.any((c) => c == 0)).toList();
    final cleared = blocksRows - keep.length;
    if (cleared > 0) {
      while (keep.length < blocksRows) {
        keep.insert(0, List.filled(blocksCols, 0));
      }
      board = keep;
      score += blocksLineScores[cleared] * level;
      lines += cleared;
    }
    if (above) {
      over = true;
      return cleared;
    }
    canHold = true;
    spawn();
    return cleared;
  }
}

/// A finger's stroke on the field, from its touch.
class _Stroke {
  _Stroke(this.pointer, this.from, this.at, this.onHold) : samples = [(from.dy, at)];
  final int pointer;
  final Offset from;
  final Duration at;

  /// Whether it began on the Hold box.
  final bool onHold;
  final List<(double, Duration)> samples;
  Axis? axis;
  int movedX = 0, droppedY = 0;
}

class _BlocksGame extends StatefulWidget {
  const _BlocksGame(this.host);
  final MiniGameHost host;

  @override
  State<_BlocksGame> createState() => _BlocksGameState();
}

class _BlocksGameState extends State<_BlocksGame> with SingleTickerProviderStateMixin {
  late final BlocksRules rules = BlocksRules(widget.host.random);
  late final Ticker _ticker = createTicker(_tick);
  final _focus = FocusNode();
  Duration _last = Duration.zero;
  double _acc = 0;
  double _cell = 1;
  double _landed = 0;
  int _resets = 0;
  bool _done = false;

  // Touch: the stroke under way.
  _Stroke? _stroke;

  @override
  void initState() {
    super.initState();
    widget.host.paused.addListener(_pausedChanged);
    _report();
    if (!widget.host.paused.value) _ticker.start();
  }

  @override
  void dispose() {
    widget.host.paused.removeListener(_pausedChanged);
    _ticker.dispose();
    _focus.dispose();
    super.dispose();
  }

  void _pausedChanged() {
    if (_done) return;
    if (widget.host.paused.value) {
      _ticker.stop();
    } else {
      _last = Duration.zero;
      if (!_ticker.isActive) _ticker.start();
    }
  }

  void _report() {
    widget.host.score(rules.score);
    widget.host.stat(tr('games.blocks.level', 'Level {n}', {'n': rules.level}));
  }

  void _end() {
    if (_done) return;
    _done = true;
    _ticker.stop();
    _report();
    widget.host.haptic('hit');
    widget.host.over();
    if (mounted) setState(() {});
  }

  // A clear is instant, as the original.
  void _lockWith(int Function() fn) {
    final res = fn();
    if (res < 0) return;
    _landed = 0;
    _resets = 0;
    _report();
    if (res > 0) widget.host.haptic('tap');
    if (rules.over) _end();
  }

  void _tick(Duration t) {
    if (_done) return;
    final dt = _last == Duration.zero ? 0.0 : math.min(100.0, (t - _last).inMicroseconds / 1000);
    _last = t;
    // Gravity takes a row each interval; a shape resting on something waits the lock delay, and a
    // move restarts that wait (up to 15 times), as the original.
    if (rules.grounded()) {
      _landed += dt;
      if (_landed >= blocksLockDelayMs) {
        _lockWith(rules.lock);
        _acc = 0;
      }
    } else {
      _landed = 0;
      _acc += dt;
      while (_acc >= rules.intervalMs && !_done && !rules.grounded()) {
        _acc -= rules.intervalMs;
        rules.fall();
      }
    }
    setState(() {});
  }

  void _nudge(bool ok) {
    if (ok && _landed > 0 && _resets < blocksMaxLockResets) {
      _landed = 0;
      _resets++;
    }
  }

  bool get _playing => !_done && !widget.host.paused.value;

  void _act(String a) {
    if (!_playing) return;
    switch (a) {
      case 'left':
        _nudge(rules.move(-1));
      case 'right':
        _nudge(rules.move(1));
      case 'turn':
        _nudge(rules.rotate());
      case 'soft':
        if (rules.soft()) {
          _acc = 0;
          _report();
        }
      case 'hard':
        _lockWith(rules.hard);
        _acc = 0;
      case 'hold':
        if (rules.hold()) {
          _acc = 0;
          _landed = 0;
          _resets = 0;
          widget.host.haptic('tap');
          if (rules.over) _end();
        }
    }
    if (!_done) setState(() {});
  }

  KeyEventResult _key(FocusNode n, KeyEvent e) {
    if (e is KeyUpEvent) return KeyEventResult.ignored;
    final k = e.logicalKey;
    final a = k == LogicalKeyboardKey.arrowLeft
        ? 'left'
        : k == LogicalKeyboardKey.arrowRight
            ? 'right'
            : k == LogicalKeyboardKey.arrowUp
                ? 'turn'
                : k == LogicalKeyboardKey.arrowDown
                    ? 'soft'
                    : k == LogicalKeyboardKey.space
                        ? 'hard'
                        : (k == LogicalKeyboardKey.keyC || k == LogicalKeyboardKey.shiftLeft || k == LogicalKeyboardKey.shiftRight)
                            ? 'hold'
                            : null;
    if (a == null) return KeyEventResult.ignored;
    _act(a);
    return KeyEventResult.handled;
  }

  bool _inHold(Offset p) => _blocksHoldBox(_cell).contains(p);

  // The original's strokes (tetris-game: script.js, "Touch gestures on the board"): tap to turn, drag
  // sideways to move, one cell per cell of drag, drag down slowly to drop softly, flick down to drop
  // hard, flick up to hold. A tap on the Hold box holds too. One finger at a time.
  void _down(PointerDownEvent e) {
    if (_stroke != null || e.buttons & kPrimaryButton == 0) return;
    _stroke = _Stroke(e.pointer, e.localPosition, e.timeStamp, _inHold(e.localPosition));
  }

  void _drag(PointerMoveEvent e) {
    final g = _stroke;
    if (g == null || e.pointer != g.pointer) return;
    final d = e.localPosition - g.from;
    g.samples.add((e.localPosition.dy, e.timeStamp));
    while (g.samples.length > 2 && (e.timeStamp - g.samples[1].$2).inMilliseconds > blocksFlickWindowMs) {
      g.samples.removeAt(0);
    }
    // One axis a stroke, so a sideways drag never drops by accident.
    if (g.axis == null && math.max(d.dx.abs(), d.dy.abs()) >= blocksSlop) {
      g.axis = d.dx.abs() > d.dy.abs() ? Axis.horizontal : Axis.vertical;
    }
    if (g.axis == Axis.horizontal) {
      final target = d.dx ~/ _cell;
      while (g.movedX < target) {
        _act('right');
        g.movedX++;
      }
      while (g.movedX > target) {
        _act('left');
        g.movedX--;
      }
    } else if (g.axis == Axis.vertical && d.dy > 0) {
      final rows = d.dy ~/ _cell;
      while (g.droppedY < rows) {
        _act('soft');
        g.droppedY++;
      }
    }
  }

  void _up(PointerUpEvent e) {
    final g = _stroke;
    if (g == null || e.pointer != g.pointer) return;
    _stroke = null;
    final dy = e.localPosition.dy - g.from.dy;
    final (y0, t0) = g.samples.first;
    final speed = (e.localPosition.dy - y0) / math.max(1, (e.timeStamp - t0).inMicroseconds / 1000);
    if (g.axis == null) {
      if (g.onHold) {
        _act('hold');
      } else if ((e.timeStamp - g.at).inMilliseconds <= blocksTapMs) {
        _act('turn');
      }
    } else if (g.axis == Axis.vertical) {
      if (speed >= blocksFlickSpeed && dy >= _cell) {
        _act('hard');
      } else if (speed <= -blocksFlickSpeed && dy <= -_cell) {
        _act('hold');
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    final accent = MiniGames.byId('blocks')?.colour ?? const Color(0xFF7E57C2);
    return Focus(
      focusNode: _focus,
      autofocus: true,
      onKeyEvent: _key,
      child: LayoutBuilder(builder: (context, c) {
        _cell = math.min(c.maxWidth / (blocksCols + blocksPanel), c.maxHeight / blocksRows);
        // Raw pointers, not a GestureDetector: its longer slop and its own idea of a fling would make
        // the strokes differ from the original's.
        return Listener(
          behavior: HitTestBehavior.opaque,
          onPointerDown: _down,
          onPointerMove: _drag,
          onPointerUp: _up,
          onPointerCancel: (e) {
            if (e.pointer == _stroke?.pointer) _stroke = null;
          },
          child: CustomPaint(
            size: Size.infinite,
            painter: _BlocksPainter(rules, accent, cs.onSurface, cs.onSurfaceVariant, cs.surfaceContainerHighest, _done, tr('games.blocks.hold', 'Hold'), tr('games.blocks.next', 'Next')),
          ),
        );
      }),
    );
  }
}

/// The Hold card, from the field's left edge, for cell size [cell].
Rect _blocksHoldBox(double cell) => Rect.fromLTWH(blocksCols * cell + cell * 0.25, cell * 0.2, 3.5 * cell, 3.4 * cell);
Rect _blocksNextBox(double cell) => Rect.fromLTWH(blocksCols * cell + cell * 0.25, cell * 4.2, 3.5 * cell, 1.3 * cell + blocksNextCount * 1.9 * cell);

double _lum(Color c) => c.computeLuminance();
double _contrast(Color a, Color b) {
  final x = _lum(a), y = _lum(b);
  return (math.max(x, y) + 0.05) / (math.min(x, y) + 0.05);
}

/// A colour nudged (lighter on a dark well, darker on a light one) until it is at least 3:1 against the well.
Color blocksFit(Color base, Color well) {
  final t = _lum(well) < 0.4 ? 1.0 : -1.0;
  for (var k = 0.0; k <= 0.8001; k += 0.05) {
    final c = _mix(base, t * k);
    if (_contrast(c, well) >= 3) return c;
  }
  return _mix(base, t * 0.8);
}

Color _mix(Color c, double t) => Color.lerp(c, t < 0 ? const Color(0xFF000000) : const Color(0xFFFFFFFF), t.abs())!;

class _BlocksPainter extends CustomPainter {
  _BlocksPainter(this.rules, this.accent, this.ink, this.muted, this.bg, this.done, this.holdText, this.nextText);
  final BlocksRules rules;
  final Color accent, ink, muted, bg;
  final bool done;
  final String holdText, nextText;

  late final bool _dark = bg.computeLuminance() < 0.4;
  // The well is the original's board-bg over the field: judged as it ends up.
  late final Color _well = Color.alphaBlend(_dark ? const Color(0x47000000) : const Color(0xB3FFFFFF), bg);
  late final Map<String, Color> _pal = {for (final e in blocksColours.entries) e.key: blocksFit(e.value, _well)};

  // Cells as the original's paintCell: a rounded square in the shape's colour with a pale band across
  // its top third (the shine); touching, no gap.
  void _tile(Canvas canvas, double px, double py, double s, Color base) {
    final r = Radius.circular(math.max(1.5, s * 0.12));
    canvas.drawRRect(RRect.fromRectAndRadius(Rect.fromLTWH(px, py, s, s), r), Paint()..color = base);
    canvas.drawRRect(RRect.fromRectAndRadius(Rect.fromLTWH(px, py, s, math.max(2, s * 0.3)), r), Paint()..color = Color(_dark ? 0x29FFFFFF : 0x38FFFFFF));
  }

  // The ghost as paintGhost: a faint fill and a hairline outline (in the shape's colour).
  void _ghost(Canvas canvas, double cell, int x, int y, Color base) {
    final r = Radius.circular(math.max(1.5, cell * 0.12));
    canvas.drawRRect(RRect.fromRectAndRadius(Rect.fromLTWH(x * cell, y * cell, cell, cell), r), Paint()..color = _dark ? const Color(0x14FFFFFF) : const Color(0x14121815));
    canvas.drawRRect(
      RRect.fromRectAndRadius(Rect.fromLTWH(x * cell + 0.75, y * cell + 0.75, cell - 1.5, cell - 1.5), r),
      Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = 1.5
        ..color = base,
    );
  }

  // A shape centred in a 4 by 2 slot at (x, y) of width w, by its own bounding box.
  void _mini(Canvas canvas, String type, double x, double y, double w, double alpha) {
    final pts = BlocksRules.cells(BlocksPiece(type, 0, 0, 0));
    final k = w / 4;
    final minX = pts.map((p) => p.$1).reduce(math.min), maxX = pts.map((p) => p.$1).reduce(math.max);
    final minY = pts.map((p) => p.$2).reduce(math.min), maxY = pts.map((p) => p.$2).reduce(math.max);
    final ox = x + (w - (maxX - minX + 1) * k) / 2 - minX * k;
    final oy = y + (k * 2 - (maxY - minY + 1) * k) / 2 - minY * k;
    if (alpha < 1) canvas.saveLayer(Rect.fromLTWH(x, y, w, k * 2), Paint()..color = Color.fromRGBO(0, 0, 0, alpha));
    for (final (cx, cy) in pts) {
      _tile(canvas, ox + cx * k, oy + cy * k, k, _pal[type]!);
    }
    if (alpha < 1) canvas.restore();
  }

  void _card(Canvas canvas, double cell, Rect b, String title) {
    canvas.drawRRect(RRect.fromRectAndRadius(b, Radius.circular(cell * 0.5)), Paint()..color = _dark ? const Color(0x0FFFFFFF) : const Color(0x0F121815));
    final tp = TextPainter(
      text: TextSpan(text: title, style: gameText(TextStyle(color: muted, fontSize: cell * 0.5, fontWeight: FontWeight.w600))),
      textDirection: TextDirection.ltr,
    )..layout();
    tp.paint(canvas, Offset(b.left + (b.width - tp.width) / 2, b.top + cell * 0.65 - tp.height / 2));
  }

  @override
  void paint(Canvas canvas, Size size) {
    final cell = math.min(size.width / (blocksCols + blocksPanel), size.height / blocksRows);
    canvas.drawRect(Offset.zero & size, Paint()..color = bg);
    // The well, as the original's --board-bg and --board-grid.
    canvas.drawRect(Rect.fromLTWH(0, 0, blocksCols * cell, blocksRows * cell), Paint()..color = _dark ? const Color(0x47000000) : const Color(0xB3FFFFFF));
    final grid = Paint()..color = _dark ? const Color(0x0FFFFFFF) : const Color(0x12121815);
    for (var x = 1; x < blocksCols; x++) {
      canvas.drawRect(Rect.fromLTWH(x * cell, 0, 1, blocksRows * cell), grid);
    }
    for (var y = 1; y < blocksRows; y++) {
      canvas.drawRect(Rect.fromLTWH(0, y * cell, blocksCols * cell, 1), grid);
    }
    for (var y = 0; y < blocksRows; y++) {
      for (var x = 0; x < blocksCols; x++) {
        final v = rules.board[y][x];
        if (v != 0) _tile(canvas, x * cell, y * cell, cell, _pal[blocksTypes[v - 1]]!);
      }
    }
    if (!(rules.over && done)) {
      final base = _pal[rules.cur.type]!;
      final gy = rules.ghostY();
      if (gy != rules.cur.y) {
        for (final (x, y) in BlocksRules.cells(rules.cur.at(y: gy))) {
          if (y >= 0) _ghost(canvas, cell, x, y, base);
        }
      }
      for (final (x, y) in BlocksRules.cells(rules.cur)) {
        if (y >= 0) _tile(canvas, x * cell, y * cell, cell, base);
      }
    }
    final hb = _blocksHoldBox(cell), nb = _blocksNextBox(cell);
    _card(canvas, cell, hb, holdText);
    if (rules.held != null) _mini(canvas, rules.held!, hb.left + cell * 0.25, hb.top + cell * 1.1, hb.width - cell * 0.5, rules.canHold ? 1 : 0.4);
    _card(canvas, cell, nb, nextText);
    for (var i = 0; i < blocksNextCount; i++) {
      _mini(canvas, rules.queue[i], nb.left + cell * 0.25, nb.top + cell * 1.1 + i * cell * 1.9, nb.width - cell * 0.5, 1);
    }
  }

  @override
  bool shouldRepaint(covariant _BlocksPainter old) => true;
}
