// Queens, a mini game (Augy, 29 December 2026; docs/mini-games-spec.md): one crown in every row, column
// and colour, and none touching, not even at a corner. After Netflix Puzzled's Starstruck and LinkedIn's
// Queens, with our own puzzles, made as you play.
//
// Rules:
//   - Tap a square for an X (no crown here), again for a crown, and a third time to clear it. A quick double
//     tap always leaves a crown, on a square with an X too.
//   - A crown draws the X's it rules out by itself: its row, column, colour and the squares round it. They go
//     with the crown. A tap on one of those puts a crown there all the same, and crowns that clash turn red.
//   - Drag from an empty square to draw X's along the way, or from an X to rub them out.
//   - Every crown in place, and the puzzle's done. Undo takes the last tap or drag back.
//   - Hint: crowns and X's that can't be right are taken off; otherwise it rings where a crown goes.
//
// A round is three puzzles: 6 by 6, 7 by 7 and 8 by 8, with as many colours.
//
// How a puzzle is made: crowns are put down at random, then a colour grows from each until the board's full.
// While a solver finds another answer, a square of it changes colour, which rules it out. Then the puzzle has
// to be solved by reasoning alone (Logic, below), so none needs a guess, and each has one answer.
//
// Points, as Live Wire's: a puzzle pays 50, 100 or 150, and up to twice that again for speed (all of it
// within par, then par / seconds of it); each hint takes a quarter off, down to a quarter. So a round is
// up to 900. perCoin 36 (data/mini_games.dart). The clock is why it has Pause; Quit is for a puzzle that won't come.
//
// Look: a dark board in every theme, as the original, with thick lines round each colour, so it never rests
// on colour alone. High contrast: black, with white lines. Keys: arrows move a ring, Space taps, Backspace
// undoes, H hints.
// In step with the site's js/game-queens.js.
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

Widget buildQueensGame(MiniGameHost host) => QueensGame(host);

// ---------- the rules, without the drawing (the site's, the same) ----------

/// Each of a round's three puzzles: squares a side, what it pays, and the time (seconds) within which it
/// pays its whole speed bonus.
typedef QueensLevel = ({int n, int base, int par});
const queensLevels = <QueensLevel>[(n: 6, base: 50, par: 12), (n: 7, base: 100, par: 20), (n: 8, base: 150, par: 32)];
const int _mends = 60; // squares changed before a board's given up, and another dealt

/// A puzzle. Its squares are numbered row by row.
class QueensPuzzle {
  QueensPuzzle({required this.n, required this.colour, this.crowns = const []});

  /// Squares a side.
  final int n;

  /// Each square's colour.
  final List<int> colour;

  /// The one answer: each row's column.
  final List<int> crowns;

  /// The answer's square in a row.
  int crownIn(int row) => row * n + crowns[row];
}

/// Every answer to a board, up to [limit]: each row's column.
List<List<int>> queensSolve(QueensPuzzle p, int limit) {
  final n = p.n, out = <List<int>>[], at = <int>[];
  var cols = 0, used = 0;
  void row(int r) {
    if (r == n) {
      out.add(at.toList());
      return;
    }
    for (var c = 0; c < n && out.length < limit; c++) {
      final k = p.colour[r * n + c];
      if ((cols >> c) & 1 == 1 || (used >> k) & 1 == 1 || (r > 0 && (at[r - 1] - c).abs() < 2)) continue;
      cols |= 1 << c;
      used |= 1 << k;
      at.add(c);
      row(r + 1);
      at.removeLast();
      cols ^= 1 << c;
      used ^= 1 << k;
    }
  }

  row(0);
  return out;
}

/// The squares a crown at each square rules out: its row, column, colour, and all round it.
List<Set<int>> queensShuts(QueensPuzzle p) {
  final n = p.n, all = n * n;
  bool shut(int a, int b) {
    final dr = (a ~/ n - b ~/ n).abs(), dc = (a % n - b % n).abs();
    return a != b && (dr == 0 || dc == 0 || p.colour[a] == p.colour[b] || (dr == 1 && dc == 1));
  }

  return [
    for (var a = 0; a < all; a++)
      {
        for (var b = 0; b < all; b++)
          if (shut(a, b)) b,
      },
  ];
}

int _bits(int m) {
  var k = 0;
  for (; m != 0; m &= m - 1) {
    k++;
  }
  return k;
}

/// Whether reasoning alone solves it, as a player would: a square goes if a crown there leaves some row,
/// column or colour with nowhere for its own; and where two or three colours fit only in as many rows or
/// columns (or the other way round), those hold no others.
bool queensLogic(QueensPuzzle p) {
  final n = p.n, all = n * n, shut = queensShuts(p), open = List.filled(all, true);
  int of(int kind, int c) => switch (kind) {
    0 => c ~/ n,
    1 => c % n,
    _ => p.colour[c],
  };
  final units = [for (var kind = 0; kind < 3; kind++) List.generate(n, (_) => <int>[])];
  for (var kind = 0; kind < 3; kind++) {
    for (var c = 0; c < all; c++) {
      units[kind][of(kind, c)].add(c);
    }
  }
  final every = [for (final u in units) ...u];
  for (var went = true; went;) {
    went = false;
    for (var c = 0; c < all; c++) {
      if (!open[c] || !every.any((u) => !u.contains(c) && u.every((m) => !open[m] || shut[c].contains(m)))) continue;
      open[c] = false;
      went = true;
    }
    if (went) continue;
    for (final (a, b) in const [(2, 0), (2, 1), (0, 2), (1, 2)]) {
      final where = [for (final u in units[a]) u.fold(0, (m, c) => open[c] ? m | 1 << of(b, c) : m)];
      for (var set = 1; set < 1 << n; set++) {
        final size = _bits(set);
        if (size < 2 || size > 3) continue;
        var span = 0;
        for (var i = 0; i < n; i++) {
          if ((set >> i) & 1 == 1) span |= where[i];
        }
        if (_bits(span) != size) continue;
        for (var c = 0; c < all; c++) {
          if (open[c] && (span >> of(b, c)) & 1 == 1 && (set >> of(a, c)) & 1 == 0) {
            open[c] = false;
            went = true;
          }
        }
      }
    }
  }
  return open.where((o) => o).length == n && every.every((u) => u.any((c) => open[c]));
}

List<int> _beside(int n, int c) => [if (c >= n) c - n, if (c % n < n - 1) c + 1, if (c + n < n * n) c + n, if (c % n > 0) c - 1];

// Whether a colour still holds together without this square.
bool _holds(int n, List<int> colour, int c) {
  bool mine(int m) => m != c && colour[m] == colour[c];
  final rest = [
    for (var m = 0; m < n * n; m++)
      if (mine(m)) m,
  ];
  if (rest.isEmpty) return false;
  final seen = {rest.first}, todo = [rest.first];
  while (todo.isNotEmpty) {
    for (final m in _beside(n, todo.removeLast())) {
      if (mine(m) && seen.add(m)) todo.add(m);
    }
  }
  return seen.length == rest.length;
}

/// Makes a puzzle, a try at a time, so a slow phone never stops for long: [step] until it says it's
/// done, then [puzzle].
class QueensMaker {
  QueensMaker(QueensLevel level, this.random) : n = level.n;
  final int n;
  final math.Random random;
  QueensPuzzle? puzzle;

  T _pick<T>(List<T> list) => list[random.nextInt(list.length)];

  // Crowns down the rows, no two in a column or touching.
  List<int> _crowns() {
    for (;;) {
      final left = [for (var c = 0; c < n; c++) c], at = <int>[];
      while (left.isNotEmpty) {
        final fits = [
          for (final c in left)
            if (at.isEmpty || (at.last - c).abs() > 1) c,
        ];
        if (fits.isEmpty) break;
        at.add(_pick(fits));
        left.remove(at.last);
      }
      if (left.isEmpty) return at;
    }
  }

  // A colour grown from each crown, some keener than others, so they come in all sizes.
  List<int> _grow(List<int> crowns) {
    final colour = List.filled(n * n, -1), keen = [for (final _ in crowns) 0.1 + math.pow(random.nextDouble(), 2)];
    for (final (r, c) in crowns.indexed) {
      colour[r * n + c] = r;
    }
    for (var left = n * n - n; left > 0; left--) {
      final edge = List.generate(n, (_) => <int>[]);
      for (var c = 0; c < n * n; c++) {
        if (colour[c] >= 0) continue;
        for (final m in _beside(n, c)) {
          if (colour[m] >= 0) edge[colour[m]].add(c);
        }
      }
      var total = 0.0;
      for (var k = 0; k < n; k++) {
        if (edge[k].isNotEmpty) total += keen[k];
      }
      var at = random.nextDouble() * total, k = -1;
      for (var i = 0; i < n; i++) {
        if (edge[i].isEmpty || at < 0) continue;
        k = i;
        at -= keen[i];
      }
      colour[_pick(edge[k])] = k;
    }
    return colour;
  }

  /// One try. True once there's a puzzle to play.
  bool step() {
    if (puzzle != null) return true;
    final crowns = _crowns(), colour = _grow(crowns), p = QueensPuzzle(n: n, colour: colour, crowns: crowns);
    for (var i = 0; ; i++) {
      final other = queensSolve(p, 2).where((w) => !listEquals(w, crowns)).firstOrNull;
      if (other == null) break;
      // Another answer: one of its squares goes to a colour next door, which then has two of its crowns.
      final moves = <(int, int)>[];
      for (final (r, x) in other.indexed) {
        final c = r * n + x;
        if (x == crowns[r] || !_holds(n, colour, c)) continue;
        for (final m in _beside(n, c)) {
          if (colour[m] != colour[c]) moves.add((c, colour[m]));
        }
      }
      if (moves.isEmpty || i >= _mends) return false;
      final (c, k) = _pick(moves);
      colour[c] = k;
    }
    // More than two colours of one square give too much away.
    final sizes = List.filled(n, 0);
    for (final k in colour) {
      sizes[k]++;
    }
    if (sizes.where((s) => s == 1).length > 2 || !queensLogic(p)) return false;
    // The colours shuffled, as they'd say which row each crown is in.
    final shuffled = [for (var k = 0; k < n; k++) k]..shuffle(random);
    puzzle = QueensPuzzle(n: n, colour: [for (final k in colour) shuffled[k]], crowns: crowns);
    return true;
  }

  QueensPuzzle finish() {
    while (!step()) {}
    return puzzle!;
  }
}

/// What a puzzle pays: its base, and up to twice that again for speed. Each hint takes a quarter off.
int queensPoints(QueensLevel level, double seconds, int hints) =>
    (level.base * (1 + 2 * math.min(1, level.par / math.max(1, seconds))) * math.max(0.25, 1 - 0.25 * hints)).round();

/// What's on a square.
enum QueensMark { none, x, crown }

/// A puzzle and what's been put on it.
class QueensBoard {
  QueensBoard(this.p) : shut = queensShuts(p), marks = List.filled(p.n * p.n, QueensMark.none);
  final QueensPuzzle p;
  final List<Set<int>> shut;

  /// What the player's put on each square; a crown's own X's aren't here ([shows]).
  List<QueensMark> marks;

  /// Whether a crown somewhere rules this square out.
  bool ruled(int c) => shut[c].any((m) => marks[m] == QueensMark.crown);
  QueensMark shows(int c) => marks[c] == QueensMark.none && ruled(c) ? QueensMark.x : marks[c];

  Iterable<int> get _crowns sync* {
    for (final (c, m) in marks.indexed) {
      if (m == QueensMark.crown) yield c;
    }
  }

  bool get clash => _crowns.any(ruled);
  bool get solved => _crowns.length == p.n && !clash;
  bool _right(int c) => p.crowns[c ~/ p.n] == c % p.n;

  /// Takes off the crowns and X's that can't be right. True if there were any.
  bool mend() {
    final now = [for (final (c, m) in marks.indexed) m != QueensMark.none && (m == QueensMark.crown) != _right(c) ? QueensMark.none : m];
    if (listEquals(now, marks)) return false;
    marks = now;
    return true;
  }

  /// Where one of the answer's crowns is still to go: the one with the least room.
  int get next {
    final n = p.n,
        free = [
          for (var c = 0; c < n * n; c++)
            if (shows(c) == QueensMark.none) c,
        ];
    int room(int c) => [
      free.where((m) => m ~/ n == c ~/ n).length,
      free.where((m) => m % n == c % n).length,
      free.where((m) => p.colour[m] == p.colour[c]).length,
    ].reduce(math.min);
    return [for (var r = 0; r < n; r++) p.crownIn(r)].where((c) => marks[c] != QueensMark.crown).reduce((a, b) => room(b) < room(a) ? b : a);
  }
}

// ---------- the look ----------

const _field = Color(0xFF10151D);
const _ink = Color(0xFFEEF0FF);
const _edge = Color(0xFF0B1226);
const _white = Color(0xFFFFFFFF);
const _black = Color(0xFF000000);

/// The colours: white marks read on every one (3:1 or more), and thick lines part them besides.
const queensColours = <Color>[
  Color(0xFF7A78CC),
  Color(0xFF85694F),
  Color(0xFF64883F),
  Color(0xFFB9713A),
  Color(0xFF9C7F1E),
  Color(0xFF4F7FC9),
  Color(0xFFBD6373),
  Color(0xFF2F8F8A),
];

/// Crowns that clash.
const queensBad = Color(0xFFC4162A);
const int queensDoneMs = 1300; // a solved puzzle on show before the next
const int queensTipMs = 3500; // a hint on show
const int queensTwiceMs = 320; // a double tap, at its slowest

// ---------- the round ----------

// A finger on the board: the marks before it, the squares it began on and is on, where it was last, and
// what it puts down once it's a drag.
class _Drag {
  _Drag(this.pointer, this.was, this.from, this.pos) : at = from;
  final int pointer;
  final List<QueensMark> was;
  final int from;
  int at;
  Offset pos;
  QueensMark? draws;
}

class QueensGame extends StatefulWidget {
  const QueensGame(this.host, {super.key});
  final MiniGameHost host;

  @override
  State<QueensGame> createState() => QueensGameState();
}

class QueensGameState extends State<QueensGame> with SingleTickerProviderStateMixin {
  late final Ticker _ticker = createTicker(_tick);
  final _focus = FocusNode();
  final _boardKey = GlobalKey();
  final _repaint = ValueNotifier<int>(0);
  final _no = ValueNotifier<String>('');
  final _time = ValueNotifier<int>(0);
  final _note = ValueNotifier<String>('');
  final _canUndo = ValueNotifier<bool>(false);

  int _level = 0, _score = 0, _hints = 0;
  late QueensBoard _b;
  final _before = <List<QueensMark>>[];
  QueensMaker? _maker;
  Timer? _making;

  // Milliseconds: the puzzle's clock; and the game's own time, which stands still while paused, so a
  // solved puzzle's wait and a hint on show are held and carry on after.
  double _clock = 0, _now = 0;
  Duration? _last;
  double _drawnAt = 0;
  double? _doneAt;
  bool _dead = false, _dirty = true, _reduced = false, _plain = false;

  _Drag? _drag;
  ({int c, double until})? _tip;
  ({int c, QueensMark had, Duration at})? _tapped; // the last tap
  int _keyAt = 0; // the keyboard's ring
  bool _keyed = false;
  Size _size = Size.zero;

  MiniGameHost get _host => widget.host;
  QueensPuzzle get _p => _b.p;

  @visibleForTesting
  QueensBoard get board => _b;
  @visibleForTesting
  int get level => _level;
  @visibleForTesting
  int get hints => _hints;
  @visibleForTesting
  bool get solved => _doneAt != null;
  @visibleForTesting
  double get clock => _clock;
  @visibleForTesting
  int? get tip => _tip?.c;
  @visibleForTesting
  int? get keyAt => _keyed ? _keyAt : null;

  /// Where a square's middle is on the screen.
  @visibleForTesting
  Offset spotOf(int c) => (_boardKey.currentContext!.findRenderObject()! as RenderBox).localToGlobal(_spot(c));

  @override
  void initState() {
    super.initState();
    _maker = QueensMaker(queensLevels[0], _host.random);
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

  String get _rules => tr('games.queens.start', 'One crown in each row, column and colour, and none may touch. Tap for an X, twice for a crown.');

  void _deal() {
    _b = QueensBoard(_maker!.finish());
    _before.clear();
    _canUndo.value = false;
    _hints = 0;
    _clock = 0;
    _time.value = 0;
    _doneAt = null;
    _drag = null;
    _tip = null;
    _tapped = null;
    _keyAt = 0;
    _note.value = _rules;
    _no.value = tr('games.queens.stat', '{n} of {total}', {'n': _level + 1, 'total': queensLevels.length});
    // The next one is made while this one is played, a try at a time.
    _making?.cancel();
    final maker = _maker = _level + 1 < queensLevels.length ? QueensMaker(queensLevels[_level + 1], _host.random) : null;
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
    } else if (_now - done >= queensDoneMs) {
      if (_level + 1 >= queensLevels.length) return _end();
      _level++;
      _deal();
    }
    _time.value = _clock ~/ 1000;
    if (_tip != null && _now > _tip!.until) {
      _tip = null;
      _dirty = true;
    }
    // Still but for the end's pulse, that at 30 a second.
    if (_dirty || (_doneAt != null && !_reduced && _now - _drawnAt > 32)) {
      _dirty = false;
      _drawnAt = _now;
      _repaint.value++;
    }
  }

  // Something changed: the note, the buzz, and whether the puzzle's done.
  void _changed([int c = -1]) {
    _dirty = true;
    _tip = null;
    if (_b.solved) return _solved();
    _note.value = _b.clash ? tr('games.queens.clash', 'The red crowns clash: they touch, or share a row, column or colour.') : _rules;
    _host.haptic(c >= 0 && _b.marks[c] == QueensMark.crown ? 'hit' : 'tap');
  }

  void _keep(List<QueensMark> was) {
    if (listEquals(was, _b.marks)) return;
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

  // X, crown, clear. [at], when a finger did it: a quick second tap on a square that had an X leaves its crown.
  void _tap(int c, [Duration? at]) {
    final was = _b.marks.toList(), had = _b.shows(c), t = _tapped;
    final twice = at != null && t != null && t.c == c && (at - t.at).inMilliseconds < queensTwiceMs;
    _tapped = twice || at == null ? null : (c: c, had: had, at: at);
    if (twice && t.had == QueensMark.x) return;
    _b.marks[c] = switch (had) {
      QueensMark.none => QueensMark.x,
      QueensMark.x => QueensMark.crown,
      QueensMark.crown => QueensMark.none,
    };
    _keep(was);
    _changed(c);
  }

  void _undo() {
    if (!_live || _drag != null || _before.isEmpty) return;
    _b.marks = _before.removeLast();
    _tapped = null;
    _canUndo.value = _before.isNotEmpty;
    _changed();
  }

  void _solved() {
    final got = queensPoints(queensLevels[_level], _clock / 1000, _hints);
    _score += got;
    _doneAt = _now;
    _drag = null;
    _canUndo.value = false;
    _host.score(_score);
    _host.haptic('win');
    _note.value = tr('games.queens.solved', 'Every crown in its place! +{n}', {'n': got});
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
    _tapped = null;
    final was = _b.marks.toList();
    if (_b.mend()) {
      _keep(was);
      _tip = null;
      _note.value = tr('games.queens.wrong', 'What couldn’t be right has been taken off.');
    } else {
      _tip = (c: _b.next, until: _now + queensTipMs);
      _note.value = tr('games.queens.next', 'A crown goes in the ringed square.');
    }
    _host.haptic('tap');
    _dirty = true;
  }

  // ---------- touch, mouse and keys ----------

  double get _unit => [(_size.width - 20) / _p.n, (_size.height - 12) / _p.n, 96.0].reduce(math.min);
  Offset get _corner => _size.center(Offset.zero) - Offset(_unit * _p.n / 2, _unit * _p.n / 2);
  Offset _spot(int c) => _corner + Offset(c % _p.n + 0.5, c ~/ _p.n + 0.5) * _unit;

  int _squareAt(Offset at) {
    final q = (at - _corner) / _unit, i = q.dx.floor(), j = q.dy.floor();
    return i < 0 || j < 0 || i >= _p.n || j >= _p.n ? -1 : j * _p.n + i;
  }

  void _down(PointerDownEvent e) {
    _focus.requestFocus();
    if (_drag != null || e.buttons & kPrimaryButton == 0 || !_live) return;
    final c = _squareAt(e.localPosition);
    if (c < 0) return;
    _drag = _Drag(e.pointer, _b.marks.toList(), c, e.localPosition);
    if (_keyed) {
      _keyed = false;
      _dirty = true;
    }
  }

  // A drag puts X's on empty squares, or rubs out the player's own if it began on one.
  void _over(_Drag d, int c) {
    if (c < 0 || c == d.at) return;
    d.at = c;
    final first = d.draws == null;
    final draws = d.draws ??= _b.marks[d.from] == QueensMark.x ? QueensMark.none : QueensMark.x;
    for (final m in [if (first) d.from, c]) {
      if (draws == QueensMark.x ? _b.shows(m) != QueensMark.none : _b.marks[m] != QueensMark.x) continue;
      _b.marks[m] = draws;
      _changed(m);
    }
  }

  void _move(PointerMoveEvent e) {
    final d = _drag;
    if (d == null || e.pointer != d.pointer || !_live) return;
    final from = d.pos, to = e.localPosition, off = to - _spot(d.from);
    // A tap that wobbles over a line is still a tap.
    if (d.draws == null && math.max(off.dx.abs(), off.dy.abs()) < _unit * 0.7) return;
    final n = math.max(1, ((to - from).distance / (_unit * 0.25)).ceil());
    for (var i = 1; i <= n; i++) {
      _over(d, _squareAt(Offset.lerp(from, to, i / n)!));
    }
    d.pos = to;
  }

  void _up(PointerEvent e) {
    final d = _drag;
    if (d == null || e.pointer != d.pointer) return;
    _drag = null;
    if (d.draws != null) {
      _tapped = null;
      _keep(d.was);
    } else if (e is PointerUpEvent && _live) {
      _tap(d.from, e.timeStamp);
    }
  }

  KeyEventResult _key(FocusNode node, KeyEvent e) {
    final keys = HardwareKeyboard.instance;
    if (e is KeyUpEvent || !_live || keys.isControlPressed || keys.isMetaPressed || keys.isAltPressed) return KeyEventResult.ignored;
    final key = e.logicalKey, n = _p.n;
    final by = switch (key) {
      LogicalKeyboardKey.arrowLeft => (-1, 0),
      LogicalKeyboardKey.arrowRight => (1, 0),
      LogicalKeyboardKey.arrowUp => (0, -1),
      LogicalKeyboardKey.arrowDown => (0, 1),
      _ => null,
    };
    final space = key == LogicalKeyboardKey.space;
    if (by == null && !space && key != LogicalKeyboardKey.backspace && key != LogicalKeyboardKey.keyH) return KeyEventResult.ignored;
    // A button with the focus keeps its Space.
    if (space && !_focus.hasPrimaryFocus) return KeyEventResult.ignored;
    // Nothing while a finger's on the board.
    if (_drag != null) return KeyEventResult.handled;
    if (by != null || (space && !_keyed)) {
      // The first key only shows the ring.
      final (dx, dy) = by ?? (0, 0);
      final x = _keyAt % n + dx, y = _keyAt ~/ n + dy;
      if (_keyed && x >= 0 && y >= 0 && x < n && y < n) _keyAt = y * n + x;
      _keyed = true;
      _dirty = true;
    } else if (key == LogicalKeyboardKey.backspace) {
      _undo();
    } else if (e is KeyDownEvent) {
      space ? _tap(_keyAt) : _hint();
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
          key: const ValueKey('queens.noteRow'),
          height: MediaQuery.textScalerOf(context).scale(13.6) * 3.7,
          margin: const EdgeInsets.fromLTRB(10, 6, 10, 0),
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
                    builder: (_, s, _) => Text(s, key: const ValueKey('queens.note'), textAlign: TextAlign.center, style: small.copyWith(height: 1.2)),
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
                          key: const ValueKey('queens.time'),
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
                          message: tr('games.queens.undo', 'Undo'),
                          child: button(Icon(Icons.undo, size: 20, semanticLabel: tr('games.queens.undo', 'Undo')), can ? _undo : null, 44, 0),
                        ),
                      ),
                      const SizedBox(width: 8),
                      button(Text(tr('games.queens.help', 'Hint'), style: const TextStyle(fontSize: 14.4, fontWeight: FontWeight.w700)), _hint),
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
        color: _plain ? _black : _field,
        child: Column(
          children: [
            note,
            Expanded(
              child: Semantics(
                container: true,
                image: true,
                label: tr('games.queens.label', 'Queens board. Tap a square for an X, twice for a crown, or use the arrow keys and Space. Backspace undoes.'),
                // Raw pointers, not a GestureDetector, as its slop would miss a quick second tap.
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
  final QueensGameState s;

  // Three points over a band, its corners rounded by the stroke round it.
  static const _corners = [
    Offset(-0.78, 0.72),
    Offset(-1, -0.42),
    Offset(-0.46, 0.04),
    Offset(0, -0.8),
    Offset(0.46, 0.04),
    Offset(1, -0.42),
    Offset(0.78, 0.72),
  ];
  static Path _crown(Offset at, double r) => Path()..addPolygon([for (final c in _corners) at + c * r], true);

  @override
  void paint(Canvas canvas, Size size) {
    if (size.isEmpty) return;
    final b = s._b, p = b.p, n = p.n, plain = s._plain, unit = s._unit, done = s._doneAt, h = unit / 2, thick = math.max(2.5, unit * 0.06);
    final round = RRect.fromRectAndRadius(s._corner & Size(unit * n, unit * n), Radius.circular(unit * 0.12));
    final lit = done == null || s._reduced ? 0.0 : 0.5 - 0.5 * math.cos((s._now - done) / queensDoneMs * math.pi * 4);
    Paint line(Color c, double w) => Paint()
      ..style = PaintingStyle.stroke
      ..strokeCap = StrokeCap.round
      ..strokeJoin = StrokeJoin.round
      ..strokeWidth = w
      ..color = c;
    Rect box(int c, double by) => Rect.fromCenter(center: s._spot(c), width: unit, height: unit).deflate(by);

    canvas
      ..save()
      ..clipRRect(round);
    // Thin lines between squares, thick ones between colours.
    final thin = Path(), wide = Path();
    for (final (c, k) in p.colour.indexed) {
      canvas.drawRect(box(c, -0.5), Paint()..color = plain ? _black : queensColours[k]);
      final at = s._spot(c), corner = at + Offset(h, h);
      if (c % n < n - 1) {
        (p.colour[c + 1] == k ? thin : wide)
          ..moveTo(corner.dx, at.dy - h)
          ..lineTo(corner.dx, corner.dy);
      }
      if (c + n < n * n) {
        (p.colour[c + n] == k ? thin : wide)
          ..moveTo(at.dx - h, corner.dy)
          ..lineTo(corner.dx, corner.dy);
      }
    }
    canvas
      ..drawPath(thin, line(plain ? const Color(0xFF6A6A6A) : _edge.withValues(alpha: 0.35), 1))
      ..drawPath(wide, line(plain ? _white : _edge, thick))
      ..restore();
    if (plain) canvas.drawRRect(round, line(_white, thick));

    for (var c = 0; c < n * n; c++) {
      final at = s._spot(c);
      switch (b.shows(c)) {
        case QueensMark.none:
          break;
        case QueensMark.x:
          final d = unit * 0.075, paint = line(_white, math.max(1.75, unit * 0.045));
          canvas
            ..drawLine(at - Offset(d, d), at + Offset(d, d), paint)
            ..drawLine(at + Offset(d, -d), at + Offset(-d, d), paint);
        case QueensMark.crown:
          if (b.ruled(c)) {
            canvas
              ..drawRect(box(c, thick / 2), Paint()..color = queensBad)
              ..drawRect(box(c, thick / 2 + 1.5), line(_white, 1.5));
          }
          final crown = _crown(at + Offset(0, unit * 0.015), unit * (0.27 + 0.04 * lit));
          canvas
            ..drawPath(crown, line(plain ? _black : _edge, unit * 0.15))
            ..drawPath(crown, line(_white, unit * 0.08))
            ..drawPath(crown, Paint()..color = _white);
      }
    }

    void ring(int c, {bool dashed = false}) {
      final path = Path()..addRRect(RRect.fromRectAndRadius(box(c, unit * 0.12), Radius.circular(unit * 0.14)));
      canvas.drawPath(path, line(_black, math.max(5, unit * 0.11)));
      final white = line(_white, math.max(2.5, unit * 0.055));
      if (!dashed) return canvas.drawPath(path, white);
      for (final m in path.computeMetrics()) {
        for (var d = 0.0; d < m.length; d += unit * 0.26) {
          canvas.drawPath(m.extractPath(d, math.min(m.length, d + unit * 0.14)), white);
        }
      }
    }

    if (s._keyed && done == null) ring(s._keyAt);
    if (s._tip case final t?) ring(t.c, dashed: true);
  }

  @override
  bool shouldRepaint(_BoardPainter old) => true;
}
