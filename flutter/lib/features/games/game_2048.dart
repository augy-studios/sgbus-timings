// 2048, the mini game (docs/mini-games-spec.md): slide tiles on a 4 by 4 board; two of the same
// number that meet join into one of twice the number. Swipe the field, or the arrow keys (or
// W A S D on a keyboard). Each move that shifts anything adds a new tile, a 2 (nine times in ten)
// or a 4. Points are the original's: the value of every tile made by a join, added up (joining
// two 8s is 16 points). Making a 512 ends the round as a win, after a short celebration, so a
// round is two or three minutes. With no move left it ends too, and Quit (games.dart) ends it
// wherever it is, paid for its points. One difficulty. Not real time: no Pause.
// The look follows the original's (2048-game: js/boardview.js, and style.css's tile tokens): flat
// rounded tiles, the one fixed palette by value (cream 2 and 4, orange 8 to 64, yellow 128 and up,
// deep violet past 2048) with the dark ink #2b2118 on all of them (white on the violet), the
// board's empty cells the theme's ink at 8% with no backdrop, a gap of 3% of the board, corners of
// a tenth of a tile. A move slides the tiles in 150 ms ease-in-out (a tile that joins slides into
// the other, then both give way to the new one); after the slide the joined tile pops in (0 to
// 1.12 to 1, 180 ms) and a new tile grows in (0 to 1, 180 ms). Reduced motion: none of it.
// In step with the site's js/game-2048.js.
import 'dart:async';
import 'dart:math' as math;

import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';

import '../../data/mini_games.dart';
import '../../i18n/i18n.dart';
import 'games.dart';

/// One tile's travel in a move, for the animation.
class TileMove {
  const TileMove(this.v, this.fr, this.fc, this.tr, this.tc, this.join);
  final int v, fr, fc, tr, tc;
  final bool join;
}

/// What a move did.
class SlideResult {
  const SlideResult(this.grid, this.gained, this.moved, this.moves, this.made);
  final List<List<int>> grid;

  /// Points: the value of every tile a join made.
  final int gained;
  final bool moved;
  final List<TileMove> moves;

  /// The biggest tile a join made (0 for none).
  final int made;
}

/// The rules, with no widgets. dir: 0 left, 1 right, 2 up, 3 down.
class Board2048 {
  Board2048(this.random) {
    _spawn();
    _spawn();
    top = biggest;
  }
  static const n = 4;
  static const winTile = 512;
  final math.Random random;
  List<List<int>> grid = List.generate(n, (_) => List.filled(n, 0));
  int score = 0;
  int top = 0;
  bool won = false;

  int get biggest => grid.expand((r) => r).reduce(math.max);

  static (int, int) _at(int dir, int i, int k) => switch (dir) {
        0 => (i, k),
        1 => (i, n - 1 - k),
        2 => (k, i),
        _ => (n - 1 - k, i),
      };

  static SlideResult slide(List<List<int>> grid, int dir) {
    final out = List.generate(n, (_) => List.filled(n, 0));
    final moves = <TileMove>[];
    var gained = 0, made = 0, moved = false;
    for (var i = 0; i < n; i++) {
      var w = 0;
      int? lastSlot;
      var lastV = 0;
      var joined = false;
      for (var k = 0; k < n; k++) {
        final (r, c) = _at(dir, i, k);
        final v = grid[r][c];
        if (v == 0) continue;
        if (lastSlot != null && lastV == v && !joined) {
          final (tr, tc) = _at(dir, i, lastSlot);
          out[tr][tc] = v * 2;
          joined = true;
          lastV = v * 2;
          gained += v * 2;
          made = math.max(made, v * 2);
          moves.add(TileMove(v, r, c, tr, tc, true));
          moved = true;
        } else {
          final (tr, tc) = _at(dir, i, w);
          out[tr][tc] = v;
          lastSlot = w;
          lastV = v;
          joined = false;
          w++;
          if (tr != r || tc != c) moved = true;
          moves.add(TileMove(v, r, c, tr, tc, false));
        }
      }
    }
    return SlideResult(out, gained, moved, moves, made);
  }

  static bool canMoveOn(List<List<int>> g) {
    for (var r = 0; r < n; r++) {
      for (var c = 0; c < n; c++) {
        if (g[r][c] == 0) return true;
        if (c + 1 < n && g[r][c + 1] == g[r][c]) return true;
        if (r + 1 < n && g[r + 1][c] == g[r][c]) return true;
      }
    }
    return false;
  }

  bool get canMove => canMoveOn(grid);

  (int, int)? _spawn() {
    final free = <(int, int)>[
      for (var r = 0; r < n; r++)
        for (var c = 0; c < n; c++)
          if (grid[r][c] == 0) (r, c),
    ];
    if (free.isEmpty) return null;
    final (r, c) = free[random.nextInt(free.length)];
    grid[r][c] = random.nextDouble() < 0.9 ? 2 : 4;
    return (r, c);
  }

  /// Slides the board. Null if nothing moved or the round is already won; else what happened,
  /// with the new tile's place in [spawned].
  ({SlideResult res, (int, int)? spawned})? move(int dir) {
    if (won) return null;
    final res = slide(grid, dir);
    if (!res.moved) return null;
    grid = res.grid;
    score += res.gained;
    final spawned = _spawn();
    top = math.max(top, biggest);
    if (res.made >= winTile) won = true;
    return (res: res, spawned: spawned);
  }
}

const _slideMs = 150, _popMs = 180;

Widget build2048Game(MiniGameHost host) => _Game2048(host);

class _Game2048 extends StatefulWidget {
  const _Game2048(this.host);
  final MiniGameHost host;

  @override
  State<_Game2048> createState() => _Game2048State();
}

class _Game2048State extends State<_Game2048> with SingleTickerProviderStateMixin {
  late final Board2048 _board = Board2048(widget.host.random);
  late final AnimationController _anim = AnimationController(vsync: this, duration: const Duration(milliseconds: _slideMs + _popMs));
  final FocusNode _focus = FocusNode();
  List<TileMove> _moves = const [];
  (int, int)? _spawned;
  List<(int, int)> _joins = const [];
  Timer? _timer;
  bool _done = false;
  Offset _drag = Offset.zero;

  MiniGameHost get _host => widget.host;

  @override
  void initState() {
    super.initState();
    _anim.value = 1;
    _report();
    _host.onQuit = _finish;
    _host.paused.addListener(_onPause);
  }

  @override
  void dispose() {
    _host.paused.removeListener(_onPause);
    _timer?.cancel();
    _anim.dispose();
    _focus.dispose();
    super.dispose();
  }

  void _onPause() {
    if (_host.paused.value) {
      _anim.stop();
    } else if (_anim.value < 1) {
      _anim.forward();
    }
  }

  void _report() {
    _host.score(_board.score);
    _host.stat('${_board.top}');
  }

  bool get _reduced => MediaQuery.maybeDisableAnimationsOf(context) ?? false;

  void _finish() {
    if (_done) return;
    _done = true;
    _timer?.cancel();
    // A move cut short by Quit: the tiles where they land.
    _anim.value = 1;
    _host.over();
  }

  void _move(int dir) {
    if (_done || _board.won) return;
    final r = _board.move(dir);
    if (r == null) return;
    _moves = r.res.moves;
    _spawned = r.spawned;
    _joins = [for (final m in r.res.moves) if (m.join) (m.tr, m.tc)];
    _report();
    _host.haptic('tap');
    final reduced = _reduced;
    if (reduced) {
      _anim.value = 1;
    } else {
      _anim.forward(from: 0);
    }
    if (_board.won) {
      _host.haptic('win');
      _timer = Timer(Duration(milliseconds: reduced ? 700 : 1300), _finish);
      if (!reduced) _anim.repeat(); // drives the celebration
    } else if (!_board.canMove) {
      _timer = Timer(Duration(milliseconds: reduced ? 300 : 500), _finish);
    }
    setState(() {});
  }

  KeyEventResult _onKey(FocusNode node, KeyEvent e) {
    if (e is KeyUpEvent) return KeyEventResult.ignored;
    final k = e.logicalKey;
    final dir = k == LogicalKeyboardKey.arrowLeft || k == LogicalKeyboardKey.keyA
        ? 0
        : k == LogicalKeyboardKey.arrowRight || k == LogicalKeyboardKey.keyD
            ? 1
            : k == LogicalKeyboardKey.arrowUp || k == LogicalKeyboardKey.keyW
                ? 2
                : k == LogicalKeyboardKey.arrowDown || k == LogicalKeyboardKey.keyS
                    ? 3
                    : -1;
    if (dir < 0) return KeyEventResult.ignored;
    _move(dir);
    return KeyEventResult.handled;
  }

  void _swipeEnd() {
    final d = _drag;
    _drag = Offset.zero;
    if (math.max(d.dx.abs(), d.dy.abs()) < 20) return;
    _move(d.dx.abs() > d.dy.abs() ? (d.dx < 0 ? 0 : 1) : (d.dy < 0 ? 2 : 3));
  }

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final game = MiniGames.byId('2048')!.colour;
    return Semantics(
      label: tr('games.2048.label', '2048 board. Swipe or use the arrow keys to slide the tiles.'),
      child: Focus(
        focusNode: _focus,
        autofocus: true,
        onKeyEvent: _onKey,
        child: GestureDetector(
          behavior: HitTestBehavior.opaque,
          onPanStart: (_) => _drag = Offset.zero,
          onPanUpdate: (d) => _drag += d.delta,
          onPanEnd: (_) => _swipeEnd(),
          child: AnimatedBuilder(
            animation: _anim,
            builder: (context, _) => CustomPaint(
              size: Size.infinite,
              painter: _Painter(
                grid: _board.grid,
                moves: _moves,
                spawned: _spawned,
                joins: _joins,
                t: _anim.value,
                won: _board.won,
                winText: tr('games.2048.win', 'You made 512!'),
                bg: scheme.surface,
                ink: scheme.onSurface,
                game: game,
                reduced: _reduced,
              ),
            ),
          ),
        ),
      ),
    );
  }
}

Color _mix(Color a, Color b, double t) => Color.lerp(a, b, t)!;

/// The original's tokens (style.css): one palette in every theme, dark ink on the tiles.
const tileInk = Color(0xFF2B2118);
const _tiles = <int, Color>{
  2: Color(0xFFEEE4DA),
  4: Color(0xFFEDE0C8),
  8: Color(0xFFF2B179),
  16: Color(0xFFF59563),
  32: Color(0xFFF67C5F),
  64: Color(0xFFF65E3B),
  128: Color(0xFFEDCF72),
  256: Color(0xFFEDCC61),
  512: Color(0xFFEDC850),
  1024: Color(0xFFEDC53F),
  2048: Color(0xFFEDC22E),
};

/// A tile's fill by its value: the palette, or the deep violet past 2048.
Color tileFill(int v) => _tiles[v] ?? const Color(0xFF5B3CC4);

/// The number's colour on that fill.
Color tileText(int v) => _tiles.containsKey(v) ? tileInk : const Color(0xFFFFFFFF);

class _Painter extends CustomPainter {
  _Painter({
    required this.grid,
    required this.moves,
    required this.spawned,
    required this.joins,
    required this.t,
    required this.won,
    required this.winText,
    required this.bg,
    required this.ink,
    required this.game,
    required this.reduced,
  });
  final List<List<int>> grid;
  final List<TileMove> moves;
  final (int, int)? spawned;
  final List<(int, int)> joins;
  final double t;
  final bool won, reduced;
  final String winText;
  final Color bg, ink, game;

  static const n = Board2048.n;

  @override
  void paint(Canvas canvas, Size size) {
    final s = math.min(size.width, size.height);
    final gap = s * 0.03, pad = gap;
    final cell = (s - pad * 2 - gap * (n - 1)) / n;
    double px(num c) => pad + c * (cell + gap);
    RRect rr(double x, double y, double w, double h, double r) => RRect.fromRectAndRadius(Rect.fromLTWH(x, y, w, h), Radius.circular(r));
    // Empty cells: the ink at 8% over the theme's background, no board behind them.
    final empty = Paint()..color = _mix(bg, ink, 0.08);
    for (var r = 0; r < n; r++) {
      for (var c = 0; c < n; c++) {
        canvas.drawRRect(rr(px(c), px(r), cell, cell, cell * 0.1), empty);
      }
    }

    void tile(double x, double y, int v, [double scale = 1, double alpha = 1]) {
      if (alpha <= 0 || scale <= 0) return;
      final w = cell * scale;
      canvas.drawRRect(rr(x + (cell - w) / 2, y + (cell - w) / 2, w, w, cell * 0.1 * scale), Paint()..color = tileFill(v).withValues(alpha: alpha));
      final digits = '$v'.length;
      final tp = TextPainter(
        text: TextSpan(text: '$v', style: gameText(TextStyle(color: tileText(v).withValues(alpha: alpha), fontWeight: FontWeight.w600, fontSize: cell * (digits <= 2 ? 0.46 : digits == 3 ? 0.4 : digits == 4 ? 0.32 : 0.26) * scale))),
        textDirection: TextDirection.ltr,
      )..layout();
      tp.paint(canvas, Offset(x + (cell - tp.width) / 2, y + (cell - tp.height) / 2 + cell * 0.02));
    }

    // The slide is the first 150 ms of the animation, the pop and the appearing the 180 after.
    // While the celebration repeats the animation, the tiles sit still.
    const total = _slideMs + _popMs;
    final ms = t * total;
    if (!won && moves.isNotEmpty && ms < _slideMs) {
      final k = Curves.easeInOut.transform(ms / _slideMs);
      for (final m in moves) {
        tile(px(m.fc) + (px(m.tc) - px(m.fc)) * k, px(m.fr) + (px(m.tr) - px(m.fr)) * k, m.v);
      }
    } else {
      final p = won ? 1.0 : ((ms - _slideMs) / _popMs).clamp(0.0, 1.0);
      for (var r = 0; r < n; r++) {
        for (var c = 0; c < n; c++) {
          final v = grid[r][c];
          if (v == 0) continue;
          var scale = 1.0, alpha = 1.0;
          if (p < 1 && spawned == (r, c)) {
            scale = alpha = Curves.easeOut.transform(p);
          } else if (p < 1 && joins.contains((r, c))) {
            // The pop: 0 to 1.12 over the first 60%, then back to 1.
            scale = p < 0.6 ? 1.12 * Curves.easeOut.transform(p / 0.6) : 1.12 - 0.12 * Curves.easeOut.transform((p - 0.6) / 0.4);
            alpha = math.min(1.0, p / 0.6);
          }
          tile(px(c), px(r), v, scale, alpha);
        }
      }
    }

    if (won) {
      canvas.drawRRect(RRect.fromRectAndRadius(Rect.fromLTWH(0, 0, s, s), Radius.circular(s * 0.04)), Paint()..color = bg.withValues(alpha: 0.86));
      final pulse = reduced ? 1.0 : 1 + 0.06 * math.sin(t * math.pi * 2 * 6);
      void text(String str, double size, double cy, FontWeight w) {
        final tp = TextPainter(
          text: TextSpan(text: str, style: gameText(TextStyle(color: ink, fontWeight: w, fontSize: size))),
          textDirection: TextDirection.ltr,
        )..layout();
        tp.paint(canvas, Offset((s - tp.width) / 2, cy - tp.height / 2));
      }

      text('${Board2048.winTile}', s * 0.2 * pulse, s * 0.44, FontWeight.w800);
      text(winText, s * 0.065, s * 0.6, FontWeight.w600);
      if (!reduced) {
        final dot = Paint()..color = game;
        for (var i = 0; i < 14; i++) {
          final a = i / 14 * math.pi * 2, d = t * s * (0.25 + (i % 3) * 0.08);
          canvas.drawCircle(Offset(s / 2 + math.cos(a) * d, s * 0.5 + math.sin(a) * d), s * 0.012, dot);
        }
      }
    }
  }

  @override
  bool shouldRepaint(_Painter old) => true;
}
