// Flow, a mini game (Augy, 28 December 2026; docs/mini-games-spec.md): one line from 1 through every
// number in order and over every square on the way. After Netflix Puzzled's Currents, with our own
// puzzles, made as you play.
//
// Rules:
//   - Drag from 1, square to square, up, down or sideways. The numbers come in order, the last one last,
//     and every square is called at once. A line can't go through a wall, or over itself.
//   - Drag back to undo, or touch the line anywhere to carry on from there. A touch on an empty square in
//     line with the end goes straight to it. Undo takes the last stroke back.
//   - Every square filled, and the puzzle's done.
//   - Hint: a line that has gone wrong is cut back to where it was right; otherwise it shows the way on.
//
// A round is three puzzles: 5 by 5, 6 by 6 and 7 by 7, with more numbers on the bigger ones.
//
// How a puzzle is made: a random path through every square is numbered, both its ends and a few squares
// between. Then a solver looks for any other way, and a wall is put across it, until there's none. Of a
// few tries, the one with the fewest walls. So every one can be solved, in one way only.
//
// Points, as Live Wire's: a puzzle pays 50, 100 or 150, and up to twice that again for speed (all of it
// within par, then par / seconds of it); each hint takes a quarter off, down to a quarter. So a round is
// up to 900. perCoin 36 (data/mini_games.dart). The clock is why it has Pause; Quit is for a puzzle that
// won't come.
//
// Look: a dark board in every theme, as the original, the line a chain of drops from violet to blue. The
// next number wears a thick ring. High contrast: black and white, the line one colour. Keys: arrows move
// the line's end (back over itself to undo), Backspace undoes a stroke, H hints.
// In step with the site's js/game-flow.js.
import 'dart:async';
import 'dart:math' as math;
import 'dart:ui' as ui;

import 'package:flutter/foundation.dart';
import 'package:flutter/gestures.dart';
import 'package:flutter/scheduler.dart';
import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';

import '../../i18n/i18n.dart';
import 'games.dart';

Widget buildFlowGame(MiniGameHost host) => FlowGame(host);

// ---------- the rules, without the drawing (the site's, the same) ----------

/// Each of a round's three puzzles: squares a side, the fewest and most numbers, what it pays, and the
/// time (seconds) within which it pays its whole speed bonus.
typedef FlowLevel = ({int n, int few, int many, int base, int par});
const flowLevels = <FlowLevel>[
  (n: 5, few: 5, many: 6, base: 50, par: 8),
  (n: 6, few: 6, many: 8, base: 100, par: 14),
  (n: 7, few: 8, many: 10, base: 150, par: 22),
];
const int flowTries = 8; // puzzles made for each one played
const int flowApart = 2; // squares from a number to the next, at least
const int flowSolveCap = 6000; // steps before the solver gives a puzzle up (the maker deals another)

/// A puzzle. Its squares are numbered row by row.
class FlowPuzzle {
  FlowPuzzle({required this.n, required this.adj, required this.stops, this.way = const []});

  /// Squares a side.
  final int n;

  /// Each square's neighbours with no wall between.
  final List<List<int>> adj;

  /// The numbers' squares, in order.
  final List<int> stops;

  /// Its one solution.
  final List<int> way;

  /// Pairs of squares with a wall between.
  final List<(int, int)> walls = [];

  void wall(int a, int b) {
    adj[a].remove(b);
    adj[b].remove(a);
    walls.add((a, b));
  }
}

/// Each square's neighbours on a board with no walls.
List<List<int>> flowSquares(int n) => [
  for (var c = 0; c < n * n; c++) [if (c >= n) c - n, if (c % n < n - 1) c + 1, if (c + n < n * n) c + n, if (c % n > 0) c - 1],
];

/// Every way from the first number through the rest in order and over every square, up to [limit]; null
/// past [flowSolveCap].
List<List<int>>? flowSolve(FlowPuzzle p, int limit) {
  final adj = p.adj, n = adj.length, end = p.stops.last;
  final number = Int32List(n)..fillRange(0, n, -1);
  for (final (i, c) in p.stops.indexed) {
    number[c] = i;
  }
  final used = Uint8List(n), seen = Int32List(n), stack = Int32List(n);
  final path = [p.stops.first], found = <List<int>>[];
  var steps = 0, stamp = 0;
  used[p.stops.first] = 1;

  // Whether the squares left are all in reach, and none but the last is a dead end.
  bool open(int tip) {
    var top = 0, left = n - path.length;
    stamp++;
    stack[top++] = tip;
    while (top > 0) {
      for (final m in adj[stack[--top]]) {
        if (used[m] != 0 || seen[m] == stamp) continue;
        seen[m] = stamp;
        stack[top++] = m;
        left--;
      }
    }
    if (left > 0) return false;
    for (var c = 0; c < n; c++) {
      if (used[c] != 0 || c == end) continue;
      var ways = 0;
      for (final m in adj[c]) {
        if (used[m] == 0 || m == tip) ways++;
      }
      if (ways < 2) return false;
    }
    return true;
  }

  void go(int next) {
    if (found.length >= limit || steps > flowSolveCap) return;
    steps++;
    if (path.length == n) {
      found.add(path.toList());
      return;
    }
    final tip = path.last;
    if (tip == end || !open(tip)) return;
    for (final m in adj[tip]) {
      if (used[m] != 0 || (number[m] >= 0 && number[m] != next)) continue;
      used[m] = 1;
      path.add(m);
      go(number[m] >= 0 ? next + 1 : next);
      used[m] = 0;
      path.removeLast();
    }
  }

  go(1);
  return steps > flowSolveCap ? null : found;
}

// A random path through every square: a to and fro one, shuffled by "backbites" (an end reaches to a
// neighbour, and the path from there turns round).
List<int> _wander(List<List<int>> near, int n, math.Random random) {
  final path = [
    for (var y = 0; y < n; y++)
      for (var x = 0; x < n; x++) y * n + (y.isOdd ? n - 1 - x : x),
  ];
  final at = Int32List(path.length), last = path.length - 1;
  for (final (i, c) in path.indexed) {
    at[c] = i;
  }
  void flip(int i, int j) {
    for (; i < j; i++, j--) {
      final t = path[i];
      path[i] = path[j];
      path[j] = t;
      at[path[i]] = i;
      at[path[j]] = j;
    }
  }

  for (var i = 0; i < path.length * 12; i++) {
    final head = random.nextDouble() < 0.5, opts = near[head ? path[0] : path[last]];
    final j = at[opts[random.nextInt(opts.length)]];
    if (head) {
      if (j > 1) flip(0, j - 1);
    } else if (j < last - 1) {
      flip(j + 1, last);
    }
  }
  return path;
}

int _edgeKey(int a, int b) => a < b ? a * 1000 + b : b * 1000 + a;

/// Makes a puzzle, a try at a time, so a slow phone never stops for long: [step] until it says it's
/// done, then [puzzle].
class FlowMaker {
  FlowMaker(this.level, this.random) : _near = flowSquares(level.n);
  final FlowLevel level;
  final math.Random random;
  final List<List<int>> _near;
  FlowPuzzle? puzzle;
  int tries = 0;

  bool get done => tries >= flowTries && puzzle != null;

  /// One try. True once there's a puzzle to play.
  bool step() {
    if (done) return true;
    tries++;
    final best = puzzle;
    final way = _wander(_near, level.n, random), count = level.few + random.nextInt(level.many - level.few + 1);
    // The numbers along it: at least flowApart from each to the next.
    final gaps = List.filled(count - 1, flowApart);
    for (var spare = way.length - 1 - flowApart * (count - 1); spare > 0; spare--) {
      gaps[random.nextInt(gaps.length)]++;
    }
    var at = 0;
    final p = FlowPuzzle(n: level.n, adj: [for (final ms in _near) ms.toList()], stops: [way[0], for (final g in gaps) way[at += g]], way: way);
    final mine = {for (var i = 1; i < way.length; i++) _edgeKey(way[i - 1], way[i])};
    for (;;) {
      final ways = flowSolve(p, 8);
      if (ways == null) return done;
      if (ways.length == 1) break;
      if (best != null && p.walls.length + 1 >= best.walls.length) return done;
      // A wall where most of the other ways go, and this one doesn't.
      final tally = <int, int>{};
      for (final x in ways) {
        for (var i = 1; i < x.length; i++) {
          final e = _edgeKey(x[i - 1], x[i]);
          if (!mine.contains(e)) tally[e] = (tally[e] ?? 0) + 1;
        }
      }
      final e = tally.entries.reduce((a, b) => b.value > a.value ? b : a).key;
      p.wall(e ~/ 1000, e % 1000);
    }
    puzzle = p;
    return done;
  }

  FlowPuzzle finish() {
    while (!step()) {}
    return puzzle!;
  }
}

/// What a puzzle pays: its base, and up to twice that again for speed. Each hint takes a quarter off.
int flowPoints(FlowLevel level, double seconds, int hints) =>
    (level.base * (1 + 2 * math.min(1, level.par / math.max(1, seconds))) * math.max(0.25, 1 - 0.25 * hints)).round();

/// The line drawn so far on a puzzle, from its first number.
class FlowBoard {
  FlowBoard(this.p) : path = [p.stops.first], number = {for (final (i, c) in p.stops.indexed) c: i};
  final FlowPuzzle p;
  List<int> path;

  /// A number's square, to its place in the order.
  final Map<int, int> number;

  int get end => path.last;
  bool get solved => path.length == p.adj.length;

  /// Whether it's at the last number with squares still empty.
  bool get stuck => end == p.stops.last && !solved;

  /// The next number the line is to call at: its place in the order.
  int get next => path.where(number.containsKey).length;

  /// Whether the line can go on to this square from its end.
  bool can(int c) {
    if (!p.adj[end].contains(c) || path.contains(c) || end == p.stops.last) return false;
    return !number.containsKey(c) || number[c] == next;
  }

  /// On to the next square, or back to one the line's been over. True if it went.
  bool reach(int c) {
    final i = path.indexOf(c);
    if (i >= 0) {
      if (i == path.length - 1) return false;
      path.length = i + 1;
      return true;
    }
    if (!can(c)) return false;
    path.add(c);
    return true;
  }

  /// The squares from the end straight to this one, or null if there's something in the way.
  List<int>? straight(int c) {
    final n = p.n, d = c - end, row = c ~/ n == end ~/ n;
    if (d == 0 || path.contains(c) || (!row && d % n != 0)) return null;
    final step = row ? d.sign : d.sign * n, was = path.toList();
    var ok = true;
    while (ok && end != c) {
      ok = !path.contains(end + step) && reach(end + step);
    }
    final went = path.sublist(was.length);
    path = was;
    return ok ? went : null;
  }

  /// How many of the line's squares are right.
  int get right {
    var i = 0;
    while (i < path.length && path[i] == p.way[i]) {
      i++;
    }
    return i;
  }
}

// ---------- the look ----------

const flowField = Color(0xFF10151D);
const flowCell = Color(0xFF171820);
const _ink = Color(0xFFEEF0FF);
const _white = Color(0xFFFFFFFF);
const _black = Color(0xFF000000);

/// The line, from the board's left to its right.
const flowLine = <Color>[Color(0xFF6A5CFF), Color(0xFF2F7FE0), Color(0xFF0A8CA8)];

/// Numbers still to come, and walls.
const flowMark = Color(0xFFAEB6FF);
const _bump = Color(0xFFFF4D5E); // a square the line can't leave that way
const _drop = 0.4, _neck = 0.19; // a square's drop, and the line between two at its thinnest, in squares
const int flowDoneMs = 1100; // a solved puzzle on show before the next
const int flowTipMs = 3500; // a hint on show
const int _bumpMs = 350;

// ---------- the round ----------

// A finger on the board: the line before it, the square it's on, and where it was last.
class _Drag {
  _Drag(this.pointer, this.was, this.at, this.pos);
  final int pointer;
  final List<int> was;
  int at;
  Offset pos;
}

class FlowGame extends StatefulWidget {
  const FlowGame(this.host, {super.key});
  final MiniGameHost host;

  @override
  State<FlowGame> createState() => FlowGameState();
}

class FlowGameState extends State<FlowGame> with SingleTickerProviderStateMixin {
  late final Ticker _ticker = createTicker(_tick);
  final _focus = FocusNode();
  final _boardKey = GlobalKey();
  final _repaint = ValueNotifier<int>(0);
  final _no = ValueNotifier<String>('');
  final _time = ValueNotifier<int>(0);
  final _note = ValueNotifier<String>('');
  final _canUndo = ValueNotifier<bool>(false);

  int _level = 0, _score = 0, _hints = 0;
  late FlowBoard _b;
  final _before = <List<int>>[];
  FlowMaker? _maker;
  Timer? _making;

  // Milliseconds: the puzzle's clock; and the game's own time, which stands still while paused, so a
  // solved puzzle's wait and a hint on show are held and carry on after.
  double _clock = 0, _now = 0;
  Duration? _last;
  double _drawnAt = 0;
  double? _doneAt;
  bool _dead = false, _dirty = true, _reduced = false, _plain = false;

  _Drag? _drag;
  ({List<int> dots, double until})? _tip;
  ({int c, double until})? _bumped;
  Size _size = Size.zero;

  MiniGameHost get _host => widget.host;
  FlowPuzzle get _p => _b.p;

  @visibleForTesting
  FlowBoard get board => _b;
  @visibleForTesting
  int get level => _level;
  @visibleForTesting
  int get hints => _hints;
  @visibleForTesting
  bool get solved => _doneAt != null;
  @visibleForTesting
  double get clock => _clock;
  @visibleForTesting
  List<int>? get tip => _tip?.dots;

  /// Where a square's middle is on the screen.
  @visibleForTesting
  Offset spotOf(int c) => (_boardKey.currentContext!.findRenderObject()! as RenderBox).localToGlobal(_spot(c));

  @override
  void initState() {
    super.initState();
    _maker = FlowMaker(flowLevels[0], _host.random);
    _host.score(0);
    _deal();
    _host.onQuit = _end;
    _host.paused.addListener(_syncPause);
    _syncPause();
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _reduced = MediaQuery.maybeDisableAnimationsOf(context) ?? false;
    _plain = MediaQuery.maybeHighContrastOf(context) ?? false;
    _dirty = true;
  }

  @override
  void dispose() {
    _host.paused.removeListener(_syncPause);
    _host.onQuit = null;
    _making?.cancel();
    _ticker.dispose();
    _focus.dispose();
    for (final n in <ChangeNotifier>[_repaint, _no, _time, _note, _canUndo]) {
      n.dispose();
    }
    super.dispose();
  }

  void _syncPause() {
    if (_dead) return;
    if (_host.paused.value) {
      _ticker.stop();
      _letGo();
    } else if (!_ticker.isActive) {
      _dirty = true;
      _last = null;
      _ticker.start();
    }
  }

  void _deal() {
    _b = FlowBoard(_maker!.finish());
    _before.clear();
    _canUndo.value = false;
    _hints = 0;
    _clock = 0;
    _time.value = 0;
    _doneAt = null;
    _drag = null;
    _tip = null;
    _bumped = null;
    _note.value = _level == 0 ? tr('games.flow.start', 'Go from 1 in order, and fill every square.') : '';
    _no.value = tr('games.flow.stat', '{n} of {total}', {'n': _level + 1, 'total': flowLevels.length});
    // The next one is made while this one is played, a try at a time.
    _making?.cancel();
    final maker = _maker = _level + 1 < flowLevels.length ? FlowMaker(flowLevels[_level + 1], _host.random) : null;
    if (maker != null) {
      void more() {
        if (!_dead && !maker.step()) _making = Timer(const Duration(milliseconds: 60), more);
      }

      _making = Timer(const Duration(milliseconds: 400), more);
    }
    _dirty = true;
  }

  void _tick(Duration t) {
    if (_dead) return;
    final dt = (t - (_last ?? t)).inMicroseconds / 1000;
    _last = t;
    _now += dt;
    final done = _doneAt;
    if (done == null) {
      _clock += math.min(1000, dt);
    } else if (_now - done >= flowDoneMs) {
      if (_level + 1 >= flowLevels.length) return _end();
      _level++;
      _deal();
    }
    _time.value = _clock ~/ 1000;
    if (_tip != null && _now > _tip!.until) {
      _tip = null;
      _dirty = true;
    }
    if (_bumped != null && _now > _bumped!.until) {
      _bumped = null;
      _dirty = true;
    }
    // Still but for the end's pulse, that at 30 a second.
    if (_dirty || (_doneAt != null && !_reduced && _now - _drawnAt > 32)) {
      _dirty = false;
      _drawnAt = _now;
      _repaint.value++;
    }
  }

  // Something moved: the buzz, and whether the puzzle's done.
  void _moved() {
    _dirty = true;
    _tip = null;
    _bumped = null;
    _note.value = _b.stuck ? tr('games.flow.early', 'Some squares are still empty. {n} comes last.', {'n': _p.stops.length}) : '';
    if (_b.solved) return _solved();
    _host.haptic(_b.number.containsKey(_b.end) && _b.path.length > 1 ? 'hit' : 'tap');
  }

  // A stroke's over: undo goes back to the line before it.
  void _keep(List<int> was) {
    if (listEquals(was, _b.path)) return;
    _before.add(was);
    _canUndo.value = _doneAt == null;
  }

  void _letGo() {
    final d = _drag;
    if (d == null) return;
    _drag = null;
    _dirty = true;
    _keep(d.was);
  }

  void _undo() {
    if (!_live || _drag != null || _before.isEmpty) return;
    _b.path = _before.removeLast();
    _canUndo.value = _before.isNotEmpty;
    _moved();
  }

  void _solved() {
    final got = flowPoints(flowLevels[_level], _clock / 1000, _hints);
    _score += got;
    _doneAt = _now;
    _drag = null;
    _canUndo.value = false;
    _host.score(_score);
    _host.haptic('win');
    _note.value = tr('games.flow.solved', 'Every square filled! +{n}', {'n': got});
  }

  void _end() {
    if (_dead) return;
    _dead = true;
    _making?.cancel();
    _ticker.stop();
    _drag = null;
    _repaint.value++;
    _host.over();
  }

  bool get _live => !_dead && !_host.paused.value && _doneAt == null;

  void _hint() {
    if (!_live) return;
    _hints++;
    _letGo();
    final i = _b.right;
    if (i < _b.path.length) {
      final was = _b.path.toList();
      _b.path.length = i;
      _keep(was);
      _tip = null;
      _note.value = tr('games.flow.wrong', 'That way won’t work. Cut back to where it was right.');
    } else {
      _tip = (dots: _p.way.sublist(i - 1, math.min(_p.way.length, i + 3)), until: _now + flowTipMs);
      _note.value = tr('games.flow.next', 'Go this way next.');
    }
    _host.haptic('tap');
    _dirty = true;
  }

  // ---------- touch, mouse and keys ----------

  double get _unit => [(_size.width - 20) / _p.n, (_size.height - 12) / _p.n, 96.0].reduce(math.min);
  Offset get _corner => _size.center(Offset.zero) - Offset(_unit * _p.n / 2, _unit * _p.n / 2);
  Offset _spot(int c) => _corner + Offset(c % _p.n + 0.5, c ~/ _p.n + 0.5) * _unit;

  // The square a point is in, if it's far enough in to mean it.
  int _squareAt(Offset at, double within) {
    final q = (at - _corner) / _unit, i = q.dx.floor(), j = q.dy.floor();
    if (i < 0 || j < 0 || i >= _p.n || j >= _p.n || math.max((q.dx - i - 0.5).abs(), (q.dy - j - 0.5).abs()) > within) return -1;
    return j * _p.n + i;
  }

  void _down(PointerDownEvent e) {
    _focus.requestFocus();
    if (_drag != null || e.buttons & kPrimaryButton == 0 || !_live) return;
    final c = _squareAt(e.localPosition, 0.5);
    if (c < 0) return;
    final was = _b.path.toList(), on = was.contains(c), way = on ? null : _b.straight(c);
    if (!on && way == null) return;
    _drag = _Drag(e.pointer, was, c, e.localPosition);
    if (way != null) {
      _b.path.addAll(way);
    } else if (!_b.reach(c)) {
      return;
    }
    _moved();
    if (_doneAt != null) _keep(was);
  }

  void _toward(_Drag d, int c, Offset at) {
    if (c < 0 || c == d.at) return;
    d.at = c;
    final i = _b.path.indexOf(c);
    // Back over the line's last steps undoes them; over an older part of it does nothing.
    if (i >= 0) {
      if (i >= _b.path.length - 3 && _b.reach(c)) _moved();
      return;
    }
    if (_b.reach(c)) return _moved();
    final n = _p.n, from = _b.end, dx = c % n - from % n, dy = c ~/ n - from ~/ n;
    if (dx.abs() == 1 && dy.abs() == 1) {
      // A corner cut by the finger: round by the square it passed nearer.
      final by = [from + dx, from + dy * n]..sort((a, b) => (_spot(a) - at).distance.compareTo((_spot(b) - at).distance));
      for (final m in by) {
        if (!_b.can(m)) continue;
        _b.path.add(m);
        if (_b.reach(c)) return _moved();
        _b.path.removeLast();
      }
    } else if (dx.abs() + dy.abs() == 1) {
      _bumpAt(from);
    }
  }

  void _bumpAt(int c) {
    _bumped = (c: c, until: _now + _bumpMs);
    _dirty = true;
  }

  void _move(PointerMoveEvent e) {
    final d = _drag;
    if (d == null || e.pointer != d.pointer || !_live) return;
    // A quick finger skips squares: go along the line it took.
    final from = d.pos, to = e.localPosition;
    final n = math.max(1, ((to - from).distance / (_unit * 0.25)).ceil());
    for (var i = 1; i <= n && _drag != null; i++) {
      final at = Offset.lerp(from, to, i / n)!;
      _toward(d, _squareAt(at, 0.42), at);
    }
    d.pos = to;
  }

  void _up(PointerEvent e) {
    if (e.pointer == _drag?.pointer) _letGo();
  }

  KeyEventResult _key(FocusNode node, KeyEvent e) {
    final keys = HardwareKeyboard.instance;
    if (e is KeyUpEvent || !_live || keys.isControlPressed || keys.isMetaPressed || keys.isAltPressed) return KeyEventResult.ignored;
    final key = e.logicalKey, n = _p.n;
    final by = switch (key) {
      LogicalKeyboardKey.arrowLeft => -1,
      LogicalKeyboardKey.arrowRight => 1,
      LogicalKeyboardKey.arrowUp => -n,
      LogicalKeyboardKey.arrowDown => n,
      _ => 0,
    };
    if (by == 0 && key != LogicalKeyboardKey.backspace && key != LogicalKeyboardKey.keyH) return KeyEventResult.ignored;
    // Nothing while a finger has the line.
    if (_drag != null) return KeyEventResult.handled;
    if (by != 0) {
      final from = _b.end, c = from + by, path = _b.path;
      if (c < 0 || c >= n * n || (by.abs() == 1 && c ~/ n != from ~/ n)) return KeyEventResult.handled;
      final was = path.toList();
      // Back over itself is only ever one step: the arrows can't jump along the line.
      final back = path.contains(c);
      if ((!back || path[path.length - 2] == c) && _b.reach(c)) {
        _keep(was);
        _moved();
      } else {
        _bumpAt(from);
      }
    } else if (key == LogicalKeyboardKey.backspace) {
      _undo();
    } else if (e is KeyDownEvent) {
      _hint();
    }
    return KeyEventResult.handled;
  }

  @override
  Widget build(BuildContext context) {
    const small = TextStyle(color: _ink, fontSize: 13.6, height: 1.25);
    // A row of its own over the board, always as tall, so the board never moves as it changes. Words too
    // long for it (a big text size, a small phone) are drawn smaller, not cut.
    final note = MediaQuery.withClampedTextScaling(
      maxScaleFactor: 1.6,
      child: Builder(
        builder: (context) => Container(
          key: const ValueKey('flow.noteRow'),
          height: MediaQuery.textScalerOf(context).scale(13.6) * 2.5,
          margin: const EdgeInsets.fromLTRB(12, 6, 12, 0),
          alignment: Alignment.center,
          child: Semantics(
            container: true,
            liveRegion: true,
            child: LayoutBuilder(
              builder: (_, box) => FittedBox(
                fit: BoxFit.scaleDown,
                child: ConstrainedBox(
                  constraints: BoxConstraints(maxWidth: box.maxWidth),
                  child: ValueListenableBuilder(
                    valueListenable: _note,
                    builder: (_, s, _) => Text(s, key: const ValueKey('flow.note'), textAlign: TextAlign.center, style: small.copyWith(height: 1.2)),
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
    Widget button(Widget child, VoidCallback? tap, [double wide = 0, double pad = 16]) => OutlinedButton(
      onPressed: tap,
      style: OutlinedButton.styleFrom(
        foregroundColor: _ink,
        disabledForegroundColor: _ink.withValues(alpha: 0.45),
        backgroundColor: const Color(0x1FFFFFFF),
        side: BorderSide(color: _ink.withValues(alpha: tap == null ? 0.25 : 0.55)),
        shape: const StadiumBorder(),
        minimumSize: Size(wide, 40),
        padding: EdgeInsets.symmetric(horizontal: pad),
      ),
      child: child,
    );
    final foot = MediaQuery.withClampedTextScaling(
      maxScaleFactor: 1.6,
      child: Padding(
        padding: const EdgeInsets.fromLTRB(14, 0, 10, 6),
        child: Row(
          children: [
            Expanded(
              child: Align(
                alignment: Alignment.centerLeft,
                child: FittedBox(
                  fit: BoxFit.scaleDown,
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      ValueListenableBuilder(
                        valueListenable: _no,
                        builder: (_, s, _) => Text(s, style: small),
                      ),
                      ValueListenableBuilder(
                        valueListenable: _time,
                        builder: (_, s, _) => Text(
                          '${s ~/ 60}:${'${s % 60}'.padLeft(2, '0')}',
                          key: const ValueKey('flow.time'),
                          style: small.copyWith(fontWeight: FontWeight.w700, fontFeatures: const [ui.FontFeature.tabularFigures()]),
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ),
            const SizedBox(width: 8),
            Flexible(
              flex: 2,
              child: Container(
                alignment: Alignment.centerRight,
                child: FittedBox(
                  fit: BoxFit.scaleDown,
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      ValueListenableBuilder(
                        valueListenable: _canUndo,
                        builder: (_, can, _) => Tooltip(
                          message: tr('games.flow.undo', 'Undo'),
                          child: button(Icon(Icons.undo, size: 20, semanticLabel: tr('games.flow.undo', 'Undo')), can ? _undo : null, 44, 0),
                        ),
                      ),
                      const SizedBox(width: 8),
                      button(Text(tr('games.flow.help', 'Hint'), style: const TextStyle(fontSize: 14.4, fontWeight: FontWeight.w700)), _hint),
                    ],
                  ),
                ),
              ),
            ),
          ],
        ),
      ),
    );
    return Focus(
      focusNode: _focus,
      autofocus: true,
      onKeyEvent: _key,
      child: ColoredBox(
        color: _plain ? _black : flowField,
        child: Column(
          children: [
            note,
            Expanded(
              child: Semantics(
                container: true,
                image: true,
                label: tr(
                  'games.flow.label',
                  'Flow board. Drag from 1 through the numbers in order and over every square, or use the arrow keys. Backspace undoes.',
                ),
                // Raw pointers, not a GestureDetector, as its slop would lose the first square.
                child: Listener(
                  behavior: HitTestBehavior.opaque,
                  onPointerDown: _down,
                  onPointerMove: _move,
                  onPointerUp: _up,
                  onPointerCancel: _up,
                  child: LayoutBuilder(
                    builder: (context, box) {
                      _size = box.biggest;
                      return RepaintBoundary(
                        child: CustomPaint(key: _boardKey, size: Size.infinite, painter: _BoardPainter(this, _repaint)),
                      );
                    },
                  ),
                ),
              ),
            ),
            foot,
          ],
        ),
      ),
    );
  }
}

class _BoardPainter extends CustomPainter {
  _BoardPainter(this.s, Listenable repaint) : super(repaint: repaint);
  final FlowGameState s;

  // The line between two drops: from one to the other, thinnest in the middle.
  static Path _neckOf(Offset a, Offset b, double unit) {
    final d = (b - a) / unit;
    const turn = 0.87;
    final cos = math.cos(turn), sin = math.sin(turn), ax = _drop * cos, ay = _drop * sin, bx = ax + (ay - _neck) / cos * sin;
    Offset to(double u, double v) => a + Offset(d.dx * u - d.dy * v, d.dy * u + d.dx * v) * unit;
    final path = Path();
    void curve(Offset by, Offset end) => path.quadraticBezierTo(by.dx, by.dy, end.dx, end.dy);
    final one = to(ax, ay), two = to(1 - ax, -ay);
    path.moveTo(one.dx, one.dy);
    curve(to(bx, _neck), to(0.5, _neck));
    curve(to(1 - bx, _neck), to(1 - ax, ay));
    path.lineTo(two.dx, two.dy);
    curve(to(1 - bx, -_neck), to(0.5, -_neck));
    curve(to(bx, -_neck), to(ax, -ay));
    return path..close();
  }

  @override
  void paint(Canvas canvas, Size size) {
    if (size.isEmpty) return;
    final b = s._b, p = b.p, n = p.n, plain = s._plain, unit = s._unit, tip = s._tip, bump = s._bumped, done = s._doneAt;
    final board = s._corner & Size(unit * n, unit * n), on = b.path.toSet(), to = b.next;
    final mark = plain ? _white : flowMark, cell = plain ? _black : flowCell;
    final lit = done == null || s._reduced ? 0.0 : 0.5 - 0.5 * math.cos((s._now - done) / flowDoneMs * math.pi * 4);
    Paint line(Color c, double w) => Paint()
      ..style = PaintingStyle.stroke
      ..strokeCap = StrokeCap.round
      ..strokeJoin = StrokeJoin.round
      ..strokeWidth = w
      ..color = c;
    Paint fill(Color c) => Paint()..color = c;

    // The board and its squares; gone once it's done, to leave the line.
    if (done == null) {
      final round = RRect.fromRectAndRadius(board, Radius.circular(unit * 0.14));
      canvas.drawRRect(round, fill(cell));
      if (bump != null) {
        canvas
          ..save()
          ..clipRRect(round)
          ..drawRect(Rect.fromCenter(center: s._spot(bump.c), width: unit, height: unit), fill(_bump.withValues(alpha: plain ? 0.6 : 0.3)))
          ..restore();
      }
      final grid = Path()..addRRect(round);
      for (var i = 1; i < n; i++) {
        final d = i * unit;
        grid
          ..moveTo(board.left + d, board.top)
          ..lineTo(board.left + d, board.bottom)
          ..moveTo(board.left, board.top + d)
          ..lineTo(board.right, board.top + d);
      }
      canvas.drawPath(grid, line(plain ? const Color(0xFF8A8A8A) : _white.withValues(alpha: 0.28), 1));
      final empty = line(plain ? const Color(0xFFC8C8C8) : _white.withValues(alpha: 0.5), math.max(1, unit * 0.02));
      for (var c = 0; c < p.adj.length; c++) {
        if (!on.contains(c) && !b.number.containsKey(c)) canvas.drawCircle(s._spot(c), unit * 0.15, empty);
      }
    }

    // The line.
    final paint = fill(flowLine[1]);
    if (!plain) paint.shader = ui.Gradient.linear(board.topLeft, board.topRight, flowLine, const [0, 0.5, 1]);
    for (var i = 1; i < b.path.length; i++) {
      canvas.drawPath(_neckOf(s._spot(b.path[i - 1]), s._spot(b.path[i]), unit), paint);
    }
    for (final c in b.path) {
      canvas.drawCircle(s._spot(c), unit * (_drop + (b.number.containsKey(c) ? 0.03 : 0) + 0.02 * lit), paint);
    }

    // A hint: the way on, dashed.
    if (tip != null) {
      final way = Path()..addPolygon([for (final c in tip.dots) s._spot(c)], false);
      final dashes = Path();
      for (final m in way.computeMetrics()) {
        for (var d = 0.0; d < m.length; d += unit * 0.3) {
          dashes.addPath(m.extractPath(d, math.min(m.length, d + unit * 0.12)), Offset.zero);
        }
      }
      canvas.drawPath(dashes, line(_ink, math.max(3, unit * 0.07)));
    }

    // The walls.
    if (done == null) {
      final walls = Path();
      for (final (c, d) in p.walls) {
        final x = s._spot(c), y = s._spot(d), mid = (x + y) / 2, h = (d - c).abs() == 1 ? Offset(0, unit / 2) : Offset(unit / 2, 0);
        walls
          ..moveTo((mid - h).dx, (mid - h).dy)
          ..lineTo((mid + h).dx, (mid + h).dy);
      }
      canvas.drawPath(walls, line(mark, math.max(4, unit * 0.075)));
    }

    // The numbers: the next one in a thick ring.
    for (final (i, c) in p.stops.indexed) {
      final at = s._spot(c), here = on.contains(c), now = i == to;
      if (!here) {
        canvas.drawCircle(at, unit * 0.28, fill(cell));
        if (now) canvas.drawCircle(at, unit * 0.28, fill(mark.withValues(alpha: 0.28)));
        canvas.drawCircle(at, unit * 0.28, line(mark, math.max(1.25, unit * (now ? 0.05 : 0.018))));
      }
      final text = TextPainter(
        text: TextSpan(
          text: '${i + 1}',
          style: gameText(TextStyle(color: here || now ? _white : mark, fontSize: unit * 0.32, fontWeight: FontWeight.w800, height: 1)),
        ),
        textDirection: TextDirection.ltr,
      )..layout();
      text.paint(canvas, at - text.size.center(Offset.zero));
      text.dispose();
    }
  }

  @override
  bool shouldRepaint(_BoardPainter old) => true;
}
