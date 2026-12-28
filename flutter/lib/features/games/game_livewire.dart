// Live Wire, a mini game (Augy, 22 December 2026; docs/mini-games-spec.md): join each pair of matching
// symbols with a wire, and never let two wires cross. After Netflix Puzzled's Neon, with our own
// puzzles, made as you play.
//
// Rules, as Neon's own help gives them ("make connections by drawing a line between each pair of
// symbols, remembering that lines can't cross"; "tap a symbol to remove a line connected to it"):
//   - Drag from a symbol, dot to dot along the grid, to its twin. Drag back to undo, or pick a wire
//     up part way along. A tap on a symbol takes its wire off. A wire drawn over another cuts it.
//   - Every pair joined, and the puzzle's done. Filling the grid isn't asked for, but in every puzzle
//     the one way to join them all does.
//   - Portals: a wire into one comes out of the other. Lift, and carry on from there. A board can have
//     two sets, each with rings of its own shape, or be in two parts with only portals between.
//   - Mixing: a lone red circle and a lone blue square both join at a shape that's half of each, as red
//     and blue make purple. Until both are there, purple is locked: then the shape turns into a purple
//     triangle, and joins its twin. Take red or blue off, and it locks again. So purple can't cut them.
//   - Hint: a wire that has gone wrong is cut back to where it was right; with none wrong, it shows
//     where to start, or carry on, the next one.
// Netflix's help gives only the plain rules. Portals, mixing, uneven edges, holes, boards in two parts
// and the diagonal grids are from pictures of 62 of its daily boards (September to December 2026).
//
// A round is three puzzles. The first is always a plain 5 by 5. The second (about 40 dots) and third
// (about 58) are squares, or 3 times in 10 a grid of triangles, in rows or in columns (about 26 and 34
// dots), each with a twist, or none for some second ones.
//
// How a puzzle is made: a random path through every dot is cut into wires, with a few dots left out
// between them (the holes and bites), so it can be solved. Then a solver looks for any other way to join
// the pairs, and takes out a stretch of grid it needs, until there's none. Six of Neon's own boards (one
// of them diagonal), put through the same solver, are the same: one solution, through every dot, a few
// stretches missing.
//
// Points: a puzzle pays 50, 100 or 150, and up to twice that again for speed (all of it within 6, 12
// or 20 seconds, then par / seconds of it); each hint takes a quarter off, down to a quarter. So a
// round is up to 900. perCoin 36 (data/mini_games.dart): the best round pays 25 coins, an unhurried
// one about 11. The clock is why it has Pause; Quit is there for a puzzle that won't come.
//
// Look: neon in every theme, as the original: glowing wires and symbols on a dark teal field. Each
// pair has a colour and a shape of its own, so colour is never the only sign. A symbol is an outline until
// its wire is joined, then filled. High contrast: black, no glow. Reduced motion: the portals keep still. Keys: arrows move, Space or Enter picks a wire up
// and puts it down, Backspace takes it off, H hints. On a diagonal board the arrows across its lines lean
// right (or down), or with Shift left (or up); where there's no way on that side, they take the other.
// In step with the site's js/game-livewire.js.
import 'dart:async';
import 'dart:math' as math;
import 'dart:typed_data';
import 'dart:ui' as ui;

import 'package:flutter/gestures.dart';
import 'package:flutter/scheduler.dart';
import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';

import '../../i18n/i18n.dart';
import 'games.dart';

Widget buildLivewireGame(MiniGameHost host) => LiveWireGame(host);

// ---------- the rules, without the drawing (the site's, the same) ----------

/// What each of a round's three puzzles pays, and the time (seconds) within which it pays its whole
/// speed bonus.
const liveWireLevels = <({int base, int par})>[(base: 50, par: 6), (base: 100, par: 12), (base: 150, par: 20)];

/// A board a puzzle can be. Squares: columns and rows (a board in two parts has two lots of rows).
/// Diagonal: rows, the fewest and most dots in a row, and on the board. Then the wires, the most dots
/// left out, and the fewest dots in a wire, its symbols counted; sets of portals; mix, or not.
class LiveWireSpec {
  const LiveWireSpec.square({required this.w, required this.h, required this.wires, required this.gaps, this.sets = 0, this.mix = false})
    : rows = 0,
      row = (0, 0),
      dots = (0, 0),
      least = 4;
  const LiveWireSpec.diagonal({required this.rows, required this.row, required this.dots, required this.wires, required this.gaps, this.sets = 0, this.mix = false})
    : w = 0,
      h = const [],
      least = 3;
  final int w, rows, wires, gaps, least, sets;
  final List<int> h;
  final (int, int) row, dots;
  final bool mix;
  bool get diagonal => rows > 0;
}

const liveWireFirst = LiveWireSpec.square(w: 5, h: [5], wires: 4, gaps: 1);
const liveWireSquare = <Map<String, LiveWireSpec>>[
  {},
  {
    'plain': LiveWireSpec.square(w: 6, h: [7], wires: 5, gaps: 5),
    'portals': LiveWireSpec.square(w: 6, h: [7], wires: 5, gaps: 5, sets: 1),
    'mix': LiveWireSpec.square(w: 6, h: [7], wires: 6, gaps: 5, mix: true),
  },
  {
    'portals': LiveWireSpec.square(w: 7, h: [9], wires: 8, gaps: 7, sets: 1),
    'two': LiveWireSpec.square(w: 7, h: [9], wires: 8, gaps: 5, sets: 2),
    'parts': LiveWireSpec.square(w: 7, h: [4, 4], wires: 7, gaps: 3, sets: 2),
    'mix': LiveWireSpec.square(w: 7, h: [9], wires: 8, gaps: 7, mix: true),
  },
];
const liveWireDiagonal = <Map<String, LiveWireSpec>>[
  {},
  {
    'plain': LiveWireSpec.diagonal(rows: 6, row: (3, 6), dots: (25, 29), wires: 5, gaps: 2),
    'portals': LiveWireSpec.diagonal(rows: 6, row: (3, 6), dots: (25, 29), wires: 4, gaps: 2, sets: 1),
    'mix': LiveWireSpec.diagonal(rows: 6, row: (3, 6), dots: (25, 29), wires: 5, gaps: 2, mix: true),
  },
  {
    'portals': LiveWireSpec.diagonal(rows: 7, row: (3, 7), dots: (33, 39), wires: 6, gaps: 3, sets: 1),
    'two': LiveWireSpec.diagonal(rows: 7, row: (3, 7), dots: (33, 39), wires: 6, gaps: 2, sets: 2),
    'mix': LiveWireSpec.diagonal(rows: 7, row: (3, 7), dots: (33, 39), wires: 7, gaps: 3, mix: true),
  },
];

/// How often each comes: a diagonal board 3 times in 10, as Neon's do about 1 in 4; then the twist, by
/// these shares.
const double liveWireOdds = 0.3;
const liveWireShares = <Map<String, int>>[
  {},
  {'plain': 4, 'portals': 3, 'mix': 3},
  {'portals': 7, 'two': 3, 'parts': 4, 'mix': 6},
];
const int liveWireAcross = 6; // a diagonal board's width at most, in steps, so its dots stay apart on a phone
const int liveWirePortalsApart = 4; // steps between a set's two portals, at least
const int liveWireSolveCap = 8000; // steps before the solver gives a puzzle up (the maker deals another)

/// For tests and the guide's shots: the board the second and third puzzles are to have.
@visibleForTesting
({bool? diagonal, String? twist})? liveWireWant;

/// The spec of a round's i-th puzzle.
LiveWireSpec liveWireSpecFor(int i, math.Random random) {
  if (i == 0) return liveWireFirst;
  final want = liveWireWant;
  final table = (want?.diagonal ?? random.nextDouble() < liveWireOdds) ? liveWireDiagonal[i] : liveWireSquare[i];
  final wanted = table[want?.twist];
  if (wanted != null) return wanted;
  final shares = liveWireShares[i];
  var at = random.nextDouble() * table.keys.fold(0, (n, x) => n + shares[x]!);
  for (final e in table.entries) {
    if ((at -= shares[e.key]!) < 0) return e.value;
  }
  return table.values.first;
}

/// A puzzle. Its dots are numbered.
class LiveWirePuzzle {
  LiveWirePuzzle({required this.xy, required this.adj, required this.pairs, required this.portals, required this.wires, this.mix, this.diagonal = false, this.flip = false});

  /// Where each dot is, a step apart (a diagonal board's rows are [liveWireRow] apart).
  final List<Offset> xy;

  /// Each dot's neighbours along the grid. One left out has none.
  final List<List<int>> adj;

  /// The two symbols of each wire.
  final List<(int, int)> pairs;

  /// Sets of two dots joined through the air.
  final List<(int, int)> portals;

  /// The wires red, blue and purple of a mix, or null: red's and blue's second symbol is purple's
  /// first.
  final ({int red, int blue, int purple})? mix;

  /// Its one solution.
  final List<List<int>> wires;

  /// Diagonal or not, and [flip] if a diagonal one goes in columns, not rows.
  final bool diagonal, flip;

  /// Stretches of the grid taken out to leave one solution.
  int lost = 0;

  /// Whether a wire is a mix's red or blue, which ends at purple's first symbol, not at one of its own.
  bool feeds(int k) => k == mix?.red || k == mix?.blue;
}

/// How far apart a diagonal board's lines are.
final double liveWireRow = math.sqrt(3) / 2;
int _edgeKey(int a, int b) => a < b ? a * 1000 + b : b * 1000 + a;

/// Every way to join all the pairs with no two wires on a dot, up to [limit]; null past
/// [liveWireSolveCap].
List<List<List<int>>>? liveWireSolve(LiveWirePuzzle p, int limit) {
  final adj = p.adj, pairs = p.pairs;
  final n = adj.length, k = pairs.length;
  final used = Uint8List(n), seen = Int32List(n), stack = Int32List(n * 2);
  final jump = Int32List(n)..fillRange(0, n, -1);
  for (final (a, b) in p.portals) {
    jump[a] = b;
    jump[b] = a;
  }
  for (final (a, b) in pairs) {
    used[a] = 1;
    used[b] = 1;
  }
  var stamp = 0, steps = 0;
  final found = <List<List<int>>>[];
  final wires = [
    for (final (a, _) in pairs) [a],
  ];

  // Whether every pair still open can be joined on its own, past what's drawn.
  bool open(int i) {
    for (var j = i; j < k; j++) {
      final from = j == i ? wires[i].last : pairs[j].$1, goal = pairs[j].$2;
      var top = 0, ok = false;
      stamp++;
      seen[from] = stamp;
      stack[top++] = from;
      while (top > 0 && !ok) {
        final c = stack[--top];
        for (final m in adj[c]) {
          if (m == goal) {
            ok = true;
            break;
          }
          if (used[m] != 0 || seen[m] == stamp) continue;
          seen[m] = stamp;
          stack[top++] = m;
        }
        final q = jump[c];
        if (!ok && q >= 0 && c != from && used[q] == 0 && seen[q] != stamp) {
          seen[q] = stamp;
          stack[top++] = q;
        }
      }
      if (!ok) return false;
    }
    return true;
  }

  void go(int i) {
    if (found.length >= limit || steps > liveWireSolveCap) return;
    steps++;
    if (!open(i)) return;
    final wire = wires[i];
    for (final m in adj[wire.last]) {
      if (m == pairs[i].$2) {
        wire.add(m);
        if (i + 1 == k) {
          found.add([for (final x in wires) x.toList()]);
        } else {
          go(i + 1);
        }
        wire.removeLast();
      } else if (used[m] == 0) {
        final q = jump[m];
        if (q >= 0 && used[q] != 0) continue;
        used[m] = 1;
        wire.add(m);
        if (q >= 0) {
          used[q] = 1;
          wire.add(q);
        }
        go(i);
        if (q >= 0) {
          used[q] = 0;
          wire.removeLast();
        }
        used[m] = 0;
        wire.removeLast();
      }
    }
  }

  go(0);
  return steps > liveWireSolveCap ? null : found;
}

// A board, before it's a puzzle: near, each dot's neighbours; paths, for each of its parts a plain path
// through every dot.
class _Grid {
  _Grid(this.xy, this.near, this.paths, {this.diagonal = false, this.flip = false});
  final List<Offset> xy;
  final List<List<int>> near, paths;
  final bool diagonal, flip;
}

// A board of squares, w wide, in one part or in two with a row's gap between.
_Grid _squares(LiveWireSpec spec) {
  final w = spec.w;
  final xy = <Offset>[], near = <List<int>>[], paths = <List<int>>[];
  var top = 0;
  for (final rows in spec.h) {
    final first = xy.length, path = <int>[];
    for (var y = 0; y < rows; y++) {
      for (var x = 0; x < w; x++) {
        final c = first + y * w + x;
        near.add([if (y > 0) c - w, if (x + 1 < w) c + 1, if (y + 1 < rows) c + w, if (x > 0) c - 1]);
        xy.add(Offset(x.toDouble(), (top + y).toDouble()));
        path.add(first + y * w + (y.isOdd ? w - 1 - x : x));
      }
    }
    paths.add(path);
    top += rows + 1;
  }
  return _Grid(xy, near, paths);
}

// A board of triangles with an uneven edge. Each row is half a step off the last. At one end, by turns,
// it's only that half step, so a to and fro path can turn there; the other end goes where it likes. So
// there's always a path through every dot. Half of them go in columns instead.
_Grid _triangles(LiveWireSpec spec, math.Random random) {
  final (few, many) = spec.row;
  final (low, high) = spec.dots;
  for (;;) {
    final spans = [(0, 2 * (few - 1 + random.nextInt(many - few + 1)))]; // in half steps
    final side = random.nextDouble() < 0.5 ? 0 : 1;
    for (var y = 1; y < spec.rows; y++) {
      final turn = random.nextDouble() < 0.5 ? -1 : 1, free = const [-3, -1, 1, 3][random.nextInt(4)];
      final (l, r) = spans[y - 1];
      spans.add((y + side).isOdd ? (l + turn, r + free) : (l + free, r + turn));
    }
    final left = spans.map((s) => s.$1).reduce(math.min), right = spans.map((s) => s.$2).reduce(math.max);
    final lens = [for (final (l, r) in spans) (r - l) ~/ 2 + 1], n = lens.reduce((a, b) => a + b);
    if (right - left > liveWireAcross * 2 || n < low || n > high || lens.any((m) => m < few || m > many)) continue;
    final flip = random.nextDouble() < 0.5;
    final xy = <Offset>[], path = <int>[], at = <(int, int), int>{};
    for (final (y, (l, r)) in spans.indexed) {
      final line = <int>[];
      for (var x = l; x <= r; x += 2) {
        at[(x, y)] = xy.length;
        line.add(xy.length);
        final along = (x - left) / 2, across = y * liveWireRow;
        xy.add(flip ? Offset(across, along) : Offset(along, across));
      }
      path.addAll((y + 1 + side).isOdd ? line.reversed : line);
    }
    final near = [
      for (final (x, y) in at.keys)
        [
          for (final (a, b) in const [(-1, -1), (1, -1), (2, 0), (1, 1), (-1, 1), (-2, 0)]) ?at[(x + a, y + b)],
        ],
    ];
    return _Grid(xy, near, [path], diagonal: true, flip: flip);
  }
}

// A random path through every dot of a part: the plain one, shuffled by "backbites" (an end reaches to a
// neighbour, and the path from there turns round).
List<int> _wander(List<List<int>> near, List<int> plain, math.Random random) {
  final path = plain.toList(), n = path.length, last = n - 1;
  final at = Int32List(near.length);
  for (var i = 0; i < n; i++) {
    at[path[i]] = i;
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

  for (var i = 0; i < n * 12; i++) {
    final head = random.nextDouble() < 0.5;
    final opts = near[head ? path[0] : path[last]];
    final j = at[opts[random.nextInt(opts.length)]];
    if (head) {
      if (j > 1) flip(0, j - 1);
    } else if (j < last - 1) {
      flip(j + 1, last);
    }
  }
  return path;
}

// Whether b is fewer than [steps] steps from a.
bool _within(List<List<int>> near, int a, int b, int steps) {
  var edge = [a];
  final seen = {a};
  for (var i = 0; i < steps; i++) {
    if (edge.contains(b)) return true;
    edge = [
      for (final c in edge)
        for (final m in near[c])
          if (seen.add(m)) m,
    ];
  }
  return false;
}

// A piece of a path, and the part of the board it's in.
class _Part {
  _Part(this.part, this.dots);
  final int part;
  final List<int> dots;
  late final List<int> back = dots.reversed.toList();
}

typedef _Cut = ({List<List<int>> wires, List<(int, int)> portals, ({int red, int blue, int purple})? mix, int shortcuts});

// The paths cut into pieces at random, a few dots left out here and there between them (holes, and bites
// out of the edge), then the pieces made into wires; or null if this cut won't do.
_Cut? _cut(LiveWireSpec spec, List<List<int>> paths, List<List<int>> near, math.Random random) {
  final pieces = spec.wires + spec.sets, all = paths.fold(0, (n, x) => n + x.length);
  final parts = <_Part>[];
  var left = random.nextInt(spec.gaps + 1), over = pieces;
  for (final (i, path) in paths.indexed) {
    final lastPath = i == paths.length - 1;
    final n = lastPath ? over : (pieces * path.length / all).round();
    over -= n;
    // The dots left out, up to three together.
    final gaps = lastPath ? left : left ~/ 2, skip = List.filled(n + 1, 0);
    left -= gaps;
    for (var g = gaps; g > 0;) {
      final run = math.min(g, 1 + random.nextInt(3));
      skip[random.nextInt(n + 1)] += run;
      g -= run;
    }
    final len = List.filled(n, spec.least);
    for (var spare = path.length - gaps - n * spec.least; spare > 0; spare--) {
      len[random.nextInt(n)]++;
    }
    var at = 0;
    for (var j = 0; j < n; j++) {
      at += skip[j];
      parts.add(_Part(i, path.sublist(at, at + len[j])));
      at += len[j];
    }
  }
  List<int> either(_Part x) => random.nextDouble() < 0.5 ? x.dots : x.back;
  _Part take(List<_Part> list) {
    final x = list[random.nextInt(list.length)];
    parts.remove(x);
    return x;
  }

  // A set of portals makes two pieces one wire, across the gap where the board is in two parts.
  final portals = <(int, int)>[], wires = <List<int>>[];
  for (var s = 0; s < spec.sets; s++) {
    final a = take(parts), rest = parts.where((x) => paths.length < 2 || x.part != a.part).toList();
    if (rest.isEmpty) return null;
    final b = take(rest), one = either(a), two = either(b);
    if (_within(near, one.last, two.first, liveWirePortalsApart)) return null;
    portals.add((one.last, two.first));
    wires.add([...one, ...two]);
  }
  // A mix: a purple piece, and at one end of it the ends of two others, red and blue.
  ({int red, int blue, int purple})? mixed;
  if (spec.mix) {
    final ways = <({_Part x, List<int> purple, (_Part, List<int>) a, (_Part, List<int>) b})>[];
    for (final x in parts) {
      for (final purple in [x.dots, x.back]) {
        final hub = near[purple.first];
        final arms = [
          for (final y in parts)
            if (y != x)
              for (final arm in [y.dots, y.back])
                if (hub.contains(arm.last) && !hub.contains(arm.first)) (y, arm),
        ];
        for (final a in arms) {
          for (final b in arms) {
            if (a.$1 != b.$1) ways.add((x: x, purple: purple, a: a, b: b));
          }
        }
      }
    }
    if (ways.isEmpty) return null;
    final w = ways[random.nextInt(ways.length)], hub = w.purple.first;
    parts.removeWhere((y) => y == w.x || y == w.a.$1 || y == w.b.$1);
    mixed = (red: wires.length, blue: wires.length + 1, purple: wires.length + 2);
    wires.addAll([
      [...w.a.$2, hub],
      [...w.b.$2, hub],
      w.purple,
    ]);
  }
  wires.addAll([for (final x in parts) x.dots]);
  if (wires.any((x) => near[x.first].contains(x.last))) return null;
  // The shortcuts inside a wire: each must lose its stretch of the grid, so the fewer the better.
  var shortcuts = 0;
  for (final x in wires) {
    final pos = {for (var k = 0; k < x.length; k++) x[k]: k};
    for (final e in pos.entries) {
      for (final m in near[e.key]) {
        if ((pos[m] ?? -1) > e.value + 1) shortcuts++;
      }
    }
  }
  return (wires: wires, portals: portals, mix: mixed, shortcuts: shortcuts);
}

/// Makes a puzzle, a try at a time, so a slow phone never stops for long: [step] until it says it's
/// done, then [puzzle]. Solvable, as its wires are laid first, and in one way only: while the solver
/// finds another way, a stretch of the grid that way needs, and the wires don't, is taken out. Of a few
/// tries, the one that lost the least. A diagonal one gets fewer tries, or its wires come out too
/// straight: there each bend needs a stretch taken out.
class LiveWireMaker {
  LiveWireMaker(this.spec, this.random) : _square = spec.diagonal ? null : _squares(spec), most = spec.diagonal ? 6 : 12, cuts = spec.diagonal ? 12 : 40;
  final LiveWireSpec spec;
  final math.Random random;
  final _Grid? _square;

  /// Puzzles made for each one played, and ways to cut a path into wires looked at for each.
  final int most, cuts;
  LiveWirePuzzle? puzzle;
  int tries = 0;

  bool get done => tries >= most && puzzle != null;

  /// One try. True once there's a puzzle to play.
  bool step() {
    if (done) return true;
    tries++;
    final best = puzzle;
    final board = _square ?? _triangles(spec, random), near = board.near;
    _Cut? c;
    var paths = const <List<int>>[];
    for (var i = 0; i < cuts; i++) {
      if (i % 8 == 0) paths = [for (final x in board.paths) _wander(near, x, random)];
      final x = _cut(spec, paths, near, random);
      if (x != null && (c == null || x.shortcuts < c.shortcuts)) c = x;
    }
    if (c == null || (best != null && c.shortcuts >= best.lost)) return done;
    final on = {for (final x in c.wires) ...x};
    final p = LiveWirePuzzle(
      xy: board.xy,
      diagonal: board.diagonal,
      flip: board.flip,
      portals: c.portals,
      mix: c.mix,
      wires: c.wires,
      adj: [for (final (a, ms) in near.indexed) on.contains(a) ? ms.where(on.contains).toList() : <int>[]],
      pairs: [for (final x in c.wires) (x.first, x.last)],
    );
    final mine = {
      for (final x in c.wires)
        for (var i = 1; i < x.length; i++) _edgeKey(x[i - 1], x[i]),
    };
    for (;;) {
      final ways = liveWireSolve(p, 6);
      if (ways == null) return done;
      final count = <int, int>{};
      for (final way in ways) {
        for (final x in way) {
          for (var i = 1; i < x.length; i++) {
            final e = _edgeKey(x[i - 1], x[i]);
            if (!mine.contains(e) && p.adj[x[i - 1]].contains(x[i])) count[e] = (count[e] ?? 0) + 1;
          }
        }
      }
      if (count.isEmpty) {
        // Another way along the wires' own stretches: there's nothing to take out.
        if (ways.length != 1) return done;
        break;
      }
      // The stretch most of the other ways need.
      final e = count.entries.reduce((a, b) => b.value > a.value ? b : a).key;
      final a = e ~/ 1000, b = e % 1000;
      p.adj[a].remove(b);
      p.adj[b].remove(a);
      p.lost++;
      if (best != null && p.lost >= best.lost) return done;
    }
    puzzle = p;
    return done;
  }

  LiveWirePuzzle finish() {
    while (!step()) {}
    return puzzle!;
  }
}

/// What a puzzle pays: its base, and up to twice that again for speed, all of it within par and less
/// the longer it took. Each hint takes a quarter off, down to a quarter.
int liveWirePoints(({int base, int par}) level, double seconds, int hints) =>
    (level.base * (1 + 2 * math.min(1, level.par / math.max(1, seconds))) * math.max(0.25, 1 - 0.25 * hints)).round();

/// The wires drawn so far on a puzzle: each a list of dots from the symbol it began at, or empty.
class LiveWireBoard {
  LiveWireBoard(this.p) : wires = [for (final _ in p.pairs) <int>[]] {
    for (final (k, (a, b)) in p.pairs.indexed) {
      sym[a] = k;
      if (!p.feeds(k)) sym[b] = k;
    }
    for (final (a, b) in p.portals) {
      jump[a] = b;
      jump[b] = a;
    }
  }
  final LiveWirePuzzle p;
  final List<List<int>> wires;

  /// A symbol's dot, to its wire. Where a mix's three meet is purple's.
  final Map<int, int> sym = {};

  /// A portal, to the other one of its set.
  final Map<int, int> jump = {};

  /// The room the dots in play take, in steps.
  late final Rect bounds = [
    for (final (c, q) in p.xy.indexed)
      if (p.adj[c].isNotEmpty) Rect.fromPoints(q, q),
  ].reduce((a, b) => Rect.fromLTRB(math.min(a.left, b.left), math.min(a.top, b.top), math.max(a.right, b.right), math.max(a.bottom, b.bottom)));

  /// Where the wire k ends, from where it starts; and whether it does.
  int end(int k, int from) => from == p.pairs[k].$1 ? p.pairs[k].$2 : p.pairs[k].$1;
  bool joined(int k) => wires[k].length > 1 && end(k, wires[k].first) == wires[k].last;

  /// Whether the wire k is a mix's purple, still waiting for red and blue.
  bool locked(int k) {
    final m = p.mix;
    return m != null && k == m.purple && !(joined(m.red) && joined(m.blue));
  }

  // Purple's wire gone, if it's locked again.
  void _relock() {
    final m = p.mix;
    if (m != null && locked(m.purple)) wires[m.purple].clear();
  }
  bool get solved => [for (var k = 0; k < wires.length; k++) k].every(joined);

  /// The pair whose symbol or wire is on a dot, or -1.
  int on(int c) => sym[c] ?? wires.indexWhere((x) => x.contains(c));

  void _trim(List<int> x, int length) => x.length = math.min(x.length, length);

  /// A wire kept up to its i-th dot: never left inside a portal, with its other side gone.
  void keep(int k, int i) {
    final x = wires[k];
    if (i + 1 < x.length && jump[x[i]] == x[i + 1]) i++;
    _trim(x, i + 1);
  }

  /// Whatever wire is on this dot is cut just before it. A symbol's are left: a mix has three.
  void free(int c, int but) {
    if (sym.containsKey(c)) return;
    for (final (k, x) in wires.indexed) {
      final i = k == but ? -1 : x.indexOf(c);
      if (i < 0) continue;
      _trim(x, i);
      if (i > 0 && jump.containsKey(x[i - 1]) && (i < 2 || x[i - 2] != jump[x[i - 1]])) _trim(x, i - 1);
      if (x.length < 2) x.clear();
    }
  }

  /// The wire k taken on (or back) to the next dot. True if it went.
  bool reach(int k, int c) {
    final x = wires[k];
    if (x.isEmpty || c == x.last) return false;
    final i = x.indexOf(c);
    if (i >= 0) {
      final n = x.length;
      keep(k, i);
      _relock();
      return x.length != n;
    }
    if (joined(k) || !p.adj[x.last].contains(c)) return false;
    if (sym.containsKey(c) && end(k, x.first) != c) return false;
    // Purple can't cut red or blue: it would lock itself.
    if (k == p.mix?.purple && !sym.containsKey(c) && wires.indexed.any((w) => p.feeds(w.$1) && w.$2.contains(c))) return false;
    final q = jump[c];
    free(c, k);
    x.add(c);
    if (q != null) {
      free(q, k);
      x.add(q);
    }
    _relock();
    return true;
  }

  /// The first step away from where a wire was picked up: a symbol starts its wire anew, a dot along a
  /// wire takes the wire up from there.
  void pickUp(int k, int c) {
    if (sym.containsKey(c)) {
      wires[k]
        ..clear()
        ..add(c);
    } else {
      keep(k, wires[k].indexOf(c));
    }
    _relock();
  }

  /// A symbol's wire taken off; where a mix's three meet, with none of purple's own, red's and blue's.
  /// False if there was none.
  bool takeOff(int k, int c) {
    final off = wires[k].length > 1 ? [wires[k]] : [...wires.where((x) => x.contains(c))];
    for (final x in off) {
      x.clear();
    }
    _relock();
    return off.isNotEmpty;
  }

  /// How many of a wire's dots are right: along the solution, from whichever symbol it starts at.
  (int, List<int>) right(int k) {
    final x = wires[k], w = p.wires[k];
    final way = x.isEmpty || w.first == x.first ? w : w.reversed.toList();
    var i = 0;
    while (i < x.length && i < way.length && x[i] == way[i]) {
      i++;
    }
    return (i, way);
  }

  /// Every wire that has gone wrong, cut back to where it was right. False if none had.
  bool cutWrong() {
    var any = false;
    for (var k = 0; k < wires.length; k++) {
      final (i, _) = right(k);
      if (i >= wires[k].length) continue;
      any = true;
      keep(k, i - 1);
      if (wires[k].length < 2) wires[k].clear();
    }
    _relock();
    return any;
  }

  /// The next wire to draw, and its way on from where it is: three dots, and through a portal.
  (int, List<int>) ahead() {
    final k = [for (var j = 0; j < wires.length; j++) j].firstWhere((j) => !joined(j));
    final (_, way) = right(k);
    final from = math.max(0, wires[k].length - 1);
    return (k, way.sublist(from, math.min(way.length, from + 4)));
  }
}

// ---------- the look ----------

/// A pair's shape and its colour: each at least 3:1 on the field. The first three are a mix's: red, blue,
/// purple.
const liveWireKinds = <(String, Color)>[
  ('circle', Color(0xFFFF5070)),
  ('square', Color(0xFF5B9DFF)),
  ('triangle', Color(0xFFC07BFF)),
  ('diamond', Color(0xFF22E052)),
  ('pentagon', Color(0xFFFFE100)),
  ('wedge', Color(0xFFFF7A1F)),
  ('hexagon', Color(0xFFEE4FE6)),
  ('octagon', Color(0xFF22DCF2)),
];

/// The field, from its top middle outwards.
const liveWireField = <Color>[Color(0xFF164C46), Color(0xFF0E2F2C), Color(0xFF070D0D)];

/// A portal no wire has reached, in the first set and the second.
const liveWirePortals = <Color>[Color(0xFFBFF5EE), Color(0xFFFFD7A3)];
const liveWireLock = Color(0xFFA8B5B2); // what's locked, in a mix
const _ink = Color(0xFFEAFFFB);
const _white = Color(0xFFFFFFFF);
const _glow = [4.6, 4.0, 3.4, 2.8, 2.3, 1.8, 1.4]; // the glow's lines, in a wire's widths
const int liveWireDoneMs = 1100; // a solved puzzle on show before the next
const int liveWireTipMs = 3500; // a hint on show

// A shape's outline round (0, 0), about r in size, or null for the circle.
List<Offset>? _outline(String kind, double r) {
  List<Offset> poly(int n, double turn, double k, [double dy = 0]) => [
    for (var i = 0; i < n; i++) Offset(math.cos(turn + i * 2 * math.pi / n) * r * k, math.sin(turn + i * 2 * math.pi / n) * r * k + dy),
  ];
  return switch (kind) {
    'square' => poly(4, math.pi / 4, 1.22),
    'triangle' => poly(3, -math.pi / 2, 1.24, r * 0.2),
    'wedge' => poly(3, math.pi / 2, 1.24, -r * 0.2),
    'diamond' => poly(4, 0, 1.12),
    'pentagon' => poly(5, -math.pi / 2, 1.1),
    'hexagon' => poly(6, -math.pi / 2, 1.06),
    'octagon' => poly(8, math.pi / 8, 1.04),
    _ => null,
  };
}

// ---------- the round ----------

// A finger on the board: the wire it has, the dot it's at, and where it was last.
class _Drag {
  _Drag(this.pointer, this.k, this.at, this.pos);
  final int pointer, k;
  int at;
  bool moved = false;
  Offset pos;
}

class LiveWireGame extends StatefulWidget {
  const LiveWireGame(this.host, {super.key});
  final MiniGameHost host;

  @override
  State<LiveWireGame> createState() => LiveWireGameState();
}

class LiveWireGameState extends State<LiveWireGame> with SingleTickerProviderStateMixin {
  late final Ticker _ticker = createTicker(_tick);
  final _focus = FocusNode();
  final _boardKey = GlobalKey();
  final _repaint = ValueNotifier<int>(0);
  final _no = ValueNotifier<String>('');
  final _time = ValueNotifier<int>(0);
  final _note = ValueNotifier<String>('');

  int _level = 0, _score = 0, _hints = 0;
  late LiveWireBoard _b;
  List<(String, Color)> _kinds = const [];
  LiveWireMaker? _maker;
  Timer? _making;

  // Milliseconds: the puzzle's clock; and the game's own time, which stands still while paused, so a
  // solved puzzle's wait and a hint on show are held and carry on after.
  double _clock = 0, _now = 0;
  Duration? _last;
  double _drawnAt = 0;
  double? _doneAt;
  bool _dead = false, _dirty = true, _reduced = false, _plain = false;

  _Drag? _drag;
  int _keyAt = 0, _held = -1; // the keyboard's dot, and the wire it's drawing
  bool _keyed = false;
  ({int k, List<int> dots, double until})? _tip;
  Size _size = Size.zero;

  MiniGameHost get _host => widget.host;
  LiveWirePuzzle get _p => _b.p;

  @visibleForTesting
  LiveWireBoard get board => _b;
  @visibleForTesting
  int get level => _level;
  @visibleForTesting
  int get hints => _hints;
  @visibleForTesting
  bool get solved => _doneAt != null;
  @visibleForTesting
  double get clock => _clock;
  @visibleForTesting
  set clock(double ms) => _clock = ms;
  @visibleForTesting
  List<(String, Color)> get kinds => _kinds;
  @visibleForTesting
  int get keyAt => _keyAt;
  @visibleForTesting
  List<int>? get tip => _tip?.dots;

  /// Where a dot is on the screen.
  @visibleForTesting
  Offset spotOf(int c) => (_boardKey.currentContext!.findRenderObject()! as RenderBox).localToGlobal(_spot(c));

  @override
  void initState() {
    super.initState();
    _maker = LiveWireMaker(liveWireSpecFor(0, _host.random), _host.random);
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
    _dead = true;
    _host.paused.removeListener(_syncPause);
    _making?.cancel();
    _ticker.dispose();
    _focus.dispose();
    for (final n in <ChangeNotifier>[_repaint, _no, _time, _note]) {
      n.dispose();
    }
    super.dispose();
  }

  void _syncPause() {
    if (_dead) return;
    if (_host.paused.value) {
      _ticker.stop();
      final d = _drag;
      _drag = null;
      if (d != null && _b.wires[d.k].length < 2) _b.wires[d.k].clear();
    } else if (!_ticker.isActive) {
      _dirty = true;
      _last = null;
      _ticker.start();
    }
  }

  void _deal() {
    _b = LiveWireBoard(_maker!.finish());
    final order = [for (var i = 0; i < liveWireKinds.length; i++) i];
    for (var i = order.length - 1; i > 0; i--) {
      final j = _host.random.nextInt(i + 1);
      final t = order[i];
      order[i] = order[j];
      order[j] = t;
    }
    // A mix's are always the same three.
    final mix = _p.mix;
    if (mix != null) order.removeWhere((i) => i < 3);
    var at = 0;
    _kinds = [
      for (var k = 0; k < _p.pairs.length; k++)
        liveWireKinds[k == mix?.red
            ? 0
            : k == mix?.blue
            ? 1
            : k == mix?.purple
            ? 2
            : order[at++]],
    ];
    _hints = 0;
    _clock = 0;
    _time.value = 0;
    _doneAt = null;
    _drag = null;
    _held = -1;
    _tip = null;
    _keyAt = _p.pairs.first.$1;
    _note.value = _level == 0
        ? tr('games.livewire.start', 'Join each pair. No crossing.')
        : mix != null
        ? _rule
        : _p.portals.isNotEmpty
        ? tr('games.livewire.portals', 'Into one portal, out of the other.')
        : '';
    _no.value = tr('games.livewire.stat', '{n} of {total}', {'n': _level + 1, 'total': liveWireLevels.length});
    // The next one is made while this one is played, a try at a time.
    _making?.cancel();
    final maker = _maker = _level + 1 < liveWireLevels.length ? LiveWireMaker(liveWireSpecFor(_level + 1, _host.random), _host.random) : null;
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
    } else if (_now - done >= liveWireDoneMs) {
      if (_level + 1 >= liveWireLevels.length) return _end();
      _level++;
      _deal();
    }
    _time.value = _clock ~/ 1000;
    if (_tip != null && _now > _tip!.until) {
      _tip = null;
      _dirty = true;
    }
    // Still but for the portals, a hint and the end's glow, those at 30 a second.
    if (_dirty || (_now - _drawnAt > 32 && !_reduced && (_p.portals.isNotEmpty || _tip != null || _doneAt != null))) {
      _dirty = false;
      _drawnAt = _now;
      _repaint.value++;
    }
  }

  // A mix's rule stays up until purple is unlocked: a lone circle and square look like a mistake without it.
  String get _rule {
    final mix = _p.mix;
    return mix != null && _b.locked(mix.purple) ? tr('games.livewire.mix', 'Join red and blue at the two-coloured shape to unlock purple.') : '';
  }

  // Something moved: the buzz, and whether the puzzle's done.
  void _moved(int k) {
    _dirty = true;
    _tip = null;
    _note.value = _rule;
    if (!_b.joined(k)) return _host.haptic('tap');
    _held = -1;
    if (_b.solved) {
      _solved();
    } else {
      _host.haptic('hit');
    }
  }

  void _solved() {
    final got = liveWirePoints(liveWireLevels[_level], _clock / 1000, _hints);
    _score += got;
    _doneAt = _now;
    _drag = null;
    _host.score(_score);
    _host.haptic('win');
    _note.value = tr('games.livewire.solved', 'Lit up! +{n}', {'n': got});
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
    _drag = null;
    _held = -1;
    if (_b.cutWrong()) {
      _note.value = tr('games.livewire.wrong', 'A wire went wrong. Cut back to where it was right.');
      _tip = null;
    } else {
      final (k, dots) = _b.ahead();
      _tip = (k: k, dots: dots, until: _now + liveWireTipMs);
      _note.value = tr('games.livewire.next', 'Try this one next.');
    }
    _host.haptic('tap');
    _dirty = true;
  }

  // ---------- touch, mouse and keys ----------

  double get _unit {
    final b = _b.bounds;
    return [_size.width / (b.width + 1.05), _size.height / (b.height + 1.05), 72.0].reduce(math.min);
  }

  // The dots in play, in the middle.
  Offset _spot(int c) => _size.center(Offset.zero) + (_p.xy[c] - _b.bounds.center) * _unit;

  // The nearest dot to a point, if the point is close enough to mean it.
  int _dotAt(Offset at, double within) {
    var best = -1, least = _unit * within;
    for (final (c, ms) in _p.adj.indexed) {
      if (ms.isEmpty) continue;
      final far = (_spot(c) - at).distance;
      if (far <= least) {
        best = c;
        least = far;
      }
    }
    return best;
  }

  void _down(PointerDownEvent e) {
    _focus.requestFocus();
    if (_drag != null || e.buttons & kPrimaryButton == 0 || !_live) return;
    final c = _dotAt(e.localPosition, 0.71);
    if (c < 0) return;
    final k = _b.on(c);
    if (k < 0) return;
    _keyed = false;
    _held = -1;
    _drag = _Drag(e.pointer, k, c, e.localPosition);
    _dirty = true;
  }

  void _toward(_Drag d, int c, Offset at) {
    if (c < 0 || c == d.at) return;
    if (_b.locked(d.k)) {
      d.moved = true;
      return;
    }
    if (!d.moved) {
      _b.pickUp(d.k, d.at);
      d.moved = _dirty = true;
    }
    final wire = _b.wires[d.k], from = wire.last, apart = (_p.xy[from] - _p.xy[c]).distance;
    var went = _b.reach(d.k, c);
    if (!went && !wire.contains(c) && apart > 1.1 && apart < 1.8) {
      // A corner cut by the finger (across a square, or two triangles): round by the dot it passed nearer.
      final by = _p.adj[from].where((m) => _p.adj[m].contains(c) && !_b.jump.containsKey(m) && (_b.sym[m] ?? d.k) == d.k).toList()
        ..sort((a, b) => (_spot(a) - at).distance.compareTo((_spot(b) - at).distance));
      if (by.isNotEmpty && _b.reach(d.k, by.first)) {
        _b.reach(d.k, c);
        went = true;
      }
    }
    d.at = c;
    if (went) _moved(d.k);
  }

  void _move(PointerMoveEvent e) {
    final d = _drag;
    if (d == null || e.pointer != d.pointer || !_live) return;
    // A quick finger skips dots: go along the line it took.
    final from = d.pos, to = e.localPosition;
    final n = math.max(1, ((to - from).distance / (_unit * 0.25)).ceil());
    for (var i = 1; i <= n && _drag != null; i++) {
      final at = Offset.lerp(from, to, i / n)!;
      _toward(d, _dotAt(at, 0.45), at);
    }
    d.pos = to;
  }

  void _up(PointerEvent e) {
    final d = _drag;
    if (d == null || e.pointer != d.pointer) return;
    _drag = null;
    _dirty = true;
    if (!_live) return;
    if (e is PointerUpEvent && !d.moved && _b.sym.containsKey(d.at)) {
      _takeOff(d.k, d.at);
    } else if (_b.wires[d.k].length < 2) {
      _b.wires[d.k].clear();
    }
  }

  void _takeOff(int k, int c) {
    if (!_b.takeOff(k, c)) return;
    _tip = null;
    _note.value = _rule;
  }

  KeyEventResult _key(FocusNode node, KeyEvent e) {
    final keys = HardwareKeyboard.instance;
    if (e is KeyUpEvent || !_live || keys.isControlPressed || keys.isMetaPressed || keys.isAltPressed) return KeyEventResult.ignored;
    final key = e.logicalKey;
    final by = switch (key) {
      LogicalKeyboardKey.arrowLeft => (-1, 0),
      LogicalKeyboardKey.arrowRight => (1, 0),
      LogicalKeyboardKey.arrowUp => (0, -1),
      LogicalKeyboardKey.arrowDown => (0, 1),
      _ => null,
    };
    final other = key == LogicalKeyboardKey.backspace || key == LogicalKeyboardKey.keyH;
    final press = key == LogicalKeyboardKey.space || key == LogicalKeyboardKey.enter || key == LogicalKeyboardKey.numpadEnter;
    if (by == null && !press && !other) return KeyEventResult.ignored;
    // The Hint button's own, when it has the focus.
    if (press && !_focus.hasPrimaryFocus) return KeyEventResult.ignored;
    // Nothing while a finger has a wire.
    if (_drag != null) return KeyEventResult.handled;
    if (by != null) {
      _arrow(by, keys.isShiftPressed);
    } else if (press) {
      if (e is KeyDownEvent) _press();
    } else if (key == LogicalKeyboardKey.backspace) {
      final k = _held >= 0 ? _held : _b.on(_keyAt);
      if (k >= 0) {
        _takeOff(k, _keyAt);
        _held = -1;
        _keyed = _dirty = true;
      }
    } else if (e is KeyDownEvent) {
      _hint();
    }
    return KeyEventResult.handled;
  }

  void _arrow((int, int) by, bool shift) {
    _keyed = _dirty = true;
    final way = Offset(by.$1.toDouble(), by.$2.toDouble()), sideways = by.$1 != 0;
    // Across a diagonal board's lines, its dots lie between each other's, so the arrow leans.
    final across = _p.diagonal && _p.flip == sideways;
    final leans = across ? (shift ? const [-1, 1] : const [1, -1]) : const [0];
    if (_held < 0) {
      _keyAt = _beside(_keyAt, way, leans.first);
      return;
    }
    final k = _held;
    for (final lean in leans) {
      final to = _p.xy[_keyAt] + way * (across ? liveWireRow : 1) + (sideways ? Offset(0, lean / 2) : Offset(lean / 2, 0));
      final c = _p.xy.indexWhere((q) => (q - to).distance < 0.1);
      if (c < 0 || !_b.reach(k, c)) continue;
      _keyAt = _b.wires[k].last;
      return _moved(k);
    }
  }

  // The next dot that way, over any gap: along its line, or in the nearest line across.
  int _beside(int c, Offset way, int lean) {
    var best = c, least = double.infinity;
    for (final (m, ms) in _p.adj.indexed) {
      final d = _p.xy[m] - _p.xy[c];
      final far = d.dx * way.dx + d.dy * way.dy, off = way.dx != 0 ? d.dy : d.dx;
      if (ms.isEmpty || far < 0.1 || (lean == 0 && off.abs() > 0.1)) continue;
      final n = far * 100 + (off - lean / 2).abs();
      if (n < least) {
        best = m;
        least = n;
      }
    }
    return best;
  }

  void _press() {
    _keyed = _dirty = true;
    if (_held >= 0) {
      if (_b.wires[_held].length < 2) _b.wires[_held].clear();
      _held = -1;
      return;
    }
    final k = _b.on(_keyAt);
    if (k < 0 || _b.locked(k)) return;
    _b.pickUp(k, _keyAt);
    _keyAt = _b.wires[k].last;
    _held = k;
    _tip = null;
  }

  // ---------- the page ----------

  @override
  Widget build(BuildContext context) {
    const small = TextStyle(color: _ink, fontSize: 13.6, height: 1.25);
    // A row of its own over the board, always as tall, so the board never moves as it changes. Words too
    // long for it (a big text size, a small phone) are drawn smaller, not cut.
    final note = MediaQuery.withClampedTextScaling(
      maxScaleFactor: 1.6,
      child: Builder(
        builder: (context) => Container(
          key: const ValueKey('livewire.noteRow'),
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
                    builder: (_, s, _) => Text(s, key: const ValueKey('livewire.note'), textAlign: TextAlign.center, style: small.copyWith(height: 1.2)),
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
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
                      ValueListenableBuilder(valueListenable: _no, builder: (_, s, _) => Text(s, style: small)),
                      ValueListenableBuilder(
                        valueListenable: _time,
                        builder: (_, s, _) => Text(
                          '${s ~/ 60}:${'${s % 60}'.padLeft(2, '0')}',
                          key: const ValueKey('livewire.time'),
                          style: small.copyWith(fontWeight: FontWeight.w700, fontFeatures: const [ui.FontFeature.tabularFigures()]),
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ),
            const SizedBox(width: 10),
            OutlinedButton(
              onPressed: _hint,
              style: OutlinedButton.styleFrom(
                foregroundColor: _ink,
                backgroundColor: const Color(0x1FFFFFFF),
                side: const BorderSide(color: Color(0x8CEAFFFB)),
                shape: const StadiumBorder(),
                minimumSize: const Size(0, 40),
                padding: const EdgeInsets.symmetric(horizontal: 16),
              ),
              child: Text(tr('games.livewire.help', 'Hint'), style: const TextStyle(fontSize: 14.4, fontWeight: FontWeight.w700)),
            ),
          ],
        ),
      ),
    );
    return Focus(
      focusNode: _focus,
      autofocus: true,
      onKeyEvent: _key,
      child: CustomPaint(
        painter: _FieldPainter(_plain),
        child: Column(
          children: [
            note,
            Expanded(
              child: Semantics(
                container: true,
                image: true,
                label: tr('games.livewire.label', 'Live Wire board. Drag from a symbol to its twin, or use the arrow keys (with Shift to lean the other way on a diagonal board), and Space to pick a wire up.'),
                // Raw pointers, not a GestureDetector, as its slop would lose a wire's first dot.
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

// The dark teal field, lightest at its top middle; black in High contrast.
class _FieldPainter extends CustomPainter {
  _FieldPainter(this.plain);
  final bool plain;

  @override
  void paint(Canvas canvas, Size size) {
    final paint = Paint()..color = const Color(0xFF000000);
    if (!plain && !size.isEmpty) {
      final m = Float64List(16)
        ..[0] = size.width * 1.2
        ..[5] = size.height * 0.75
        ..[10] = 1
        ..[12] = size.width / 2
        ..[15] = 1;
      paint.shader = ui.Gradient.radial(Offset.zero, 1, liveWireField, const [0, 0.5, 1], TileMode.clamp, m);
    }
    canvas.drawRect(Offset.zero & size, paint);
  }

  @override
  bool shouldRepaint(_FieldPainter old) => old.plain != plain;
}

class _BoardPainter extends CustomPainter {
  _BoardPainter(this.s, Listenable repaint) : super(repaint: repaint);
  final LiveWireGameState s;

  static Path _pip(Offset at, double r) => Path()..addPolygon([at.translate(0, -r), at.translate(r, 0), at.translate(0, r), at.translate(-r, 0)], true);

  static Path _shape(String kind, Offset at, double r) {
    final pts = _outline(kind, r);
    return pts == null ? (Path()..addOval(Rect.fromCircle(center: at, radius: r))) : (Path()..addPolygon([for (final q in pts) at + q], true));
  }

  static Path _dashed(Path path, double on, double off) {
    final out = Path();
    for (final m in path.computeMetrics()) {
      for (var d = 0.0; d < m.length; d += on + off) {
        out.addPath(m.extractPath(d, math.min(m.length, d + on)), Offset.zero);
      }
    }
    return out;
  }

  // A line through dots, broken where a portal carries it.
  Path _trace(List<int> dots) {
    final path = Path();
    for (final (i, c) in dots.indexed) {
      final q = s._spot(c);
      if (i > 0 && s._b.jump[c] != dots[i - 1]) {
        path.lineTo(q.dx, q.dy);
      } else {
        path.moveTo(q.dx, q.dy);
      }
    }
    return path;
  }

  @override
  void paint(Canvas canvas, Size size) {
    if (size.isEmpty) return;
    final b = s._b, p = b.p, plain = s._plain, now = s._now, unit = s._unit, tip = s._tip, done = s._doneAt;
    final lit = done == null ? 0.0 : (s._reduced ? 1.0 : 0.5 - 0.5 * math.cos((now - done) / liveWireDoneMs * math.pi * 4));
    final wide = math.max(3.0, unit * 0.11), r = unit * 0.31;
    Paint line(Color c, double w) => Paint()
      ..style = PaintingStyle.stroke
      ..strokeCap = StrokeCap.round
      ..strokeJoin = StrokeJoin.round
      ..strokeWidth = w
      ..color = c;
    Paint fill(Color c) => Paint()..color = c;

    // The grid.
    final grid = Path(), dots = Path();
    for (final (a, ms) in p.adj.indexed) {
      final q = s._spot(a);
      if (ms.isNotEmpty) dots.addPath(_pip(q, unit * 0.07), Offset.zero);
      for (final m in ms) {
        if (m < a) continue;
        final v = s._spot(m);
        grid
          ..moveTo(q.dx, q.dy)
          ..lineTo(v.dx, v.dy);
      }
    }
    canvas.drawPath(grid, line(plain ? const Color(0xFF8A8A8A) : liveWirePortals[0].withValues(alpha: 0.3), math.max(1.5, unit * 0.045)));
    canvas.drawPath(dots, fill(plain ? _white : liveWirePortals[0].withValues(alpha: 0.75)));

    // The portals: rings that waver, in the colour of the wire through them. The second set's are
    // three-cornered, so it's plain which goes with which.
    final t = s._reduced ? 0.0 : now / 900;
    for (final (set, (one, two)) in p.portals.indexed) {
      for (final c in [one, two]) {
        final k = b.on(c), at = s._spot(c);
        final colour = k >= 0 ? s._kinds[k].$2 : (plain ? _white : liveWirePortals[set]);
        for (var i = 0; i < 3; i++) {
          final ring = [
            for (var a = 0; a <= 32; a++)
              () {
                final th = a / 32 * math.pi * 2;
                final waver = set > 0 ? 0.16 * math.sin(th * 3 + math.sin(t) * 0.5) : 0.05 * math.sin(th * 8 + t * (i.isOdd ? -2 : 2) + i);
                final q = unit * (0.24 + i * 0.08) * (1 + waver);
                return at + Offset(math.cos(th) * q, math.sin(th) * q);
              }(),
          ];
          canvas.drawPath(Path()..addPolygon(ring, false), line(colour.withValues(alpha: plain ? 1 : 0.95 - i * 0.25), math.max(1.25, unit * 0.04)));
        }
      }
    }

    // A hint: the way on, dashed.
    if (tip != null) canvas.drawPath(_dashed(_trace(tip.dots), unit * 0.14, unit * 0.2), line(s._kinds[tip.k].$2, wide));

    // The wires, over their glow: faint lines, each narrower, which costs a phone less than a blur.
    for (final (k, wire) in b.wires.indexed) {
      if (wire.length < 2) continue;
      final colour = s._kinds[k].$2, path = _trace(wire);
      if (!plain) {
        for (final m in _glow) {
          canvas.drawPath(path, line(colour.withValues(alpha: 0.075 * (1 + lit)), wide * m));
        }
      }
      canvas.drawPath(path, line(colour, wide * (1 + 0.25 * lit)));
      for (final c in wire) {
        canvas.drawPath(_pip(s._spot(c), wide * 1.15), fill(colour));
      }
    }

    // The symbols: an outline, then filled once joined.
    final thin = math.max(2.0, unit * 0.045);
    // A path as a neon tube.
    void tube(Path path, Color colour) {
      if (!plain) {
        for (final m in _glow) {
          canvas.drawPath(path, line(colour.withValues(alpha: 0.07), thin * m * 1.8));
        }
      }
      canvas.drawPath(path, line(colour, thin));
    }

    // Where a mix's three meet, until red and blue are there: half red's circle, half blue's square, each
    // filled as its wire comes, and a grey triangle for what they'll make.
    void meeting(Offset at) {
      final m = p.mix!;
      final halves = [
        (m.red, Path()..addArc(Rect.fromCircle(center: at, radius: r), math.pi, math.pi)),
        (m.blue, Path()..addPolygon([at.translate(-r, 0), at.translate(-r, r), at.translate(r, r), at.translate(r, 0)], false)),
      ];
      for (final (k, half) in halves) {
        final colour = s._kinds[k].$2;
        if (b.joined(k)) canvas.drawPath(half, fill(colour));
        tube(half, colour);
      }
      final made = _shape('triangle', at, r * 0.55);
      canvas.drawPath(made, fill(liveWireLock));
      canvas.drawPath(made, line(liveWireField.last, thin * 0.8));
    }

    // Purple's other symbol until then: a grey triangle with a padlock.
    void padlock(Offset at) {
      final path = _shape('triangle', at, r);
      canvas.drawPath(path, fill(plain ? const Color(0xFF000000) : const Color(0xFF1B2827)));
      canvas.drawPath(path, line(liveWireLock, thin));
      final lock = Path()
        ..addRect(Rect.fromLTWH(at.dx - r * 0.28, at.dy, r * 0.56, r * 0.42))
        ..moveTo(at.dx - r * 0.17, at.dy)
        ..lineTo(at.dx - r * 0.17, at.dy - r * 0.16)
        ..arcTo(Rect.fromCircle(center: at.translate(0, -r * 0.16), radius: r * 0.17), math.pi, math.pi, false)
        ..lineTo(at.dx + r * 0.17, at.dy)
        ..moveTo(at.dx, at.dy + r * 0.15)
        ..lineTo(at.dx, at.dy + r * 0.27);
      canvas.drawPath(lock, line(liveWireLock, thin * 0.8));
    }

    for (final MapEntry(key: c, value: k) in b.sym.entries) {
      final (kind, colour) = s._kinds[k];
      final grown =
          (s._drag?.k == k || s._held == k ? 1.12 : 1.0) * (tip?.k == k && !s._reduced ? 1.1 + 0.08 * math.sin(now / 130) : 1.0) * (1 + 0.06 * lit);
      final at = s._spot(c);
      if (b.locked(k)) {
        c == p.pairs[k].$1 ? meeting(at) : padlock(at);
        continue;
      }
      if (!b.joined(k)) {
        tube(_shape(kind, at, r * grown), colour);
        continue;
      }
      if (!plain) {
        for (final m in const [1.5, 1.4, 1.3, 1.2, 1.1]) {
          canvas.drawPath(_shape(kind, at, r * grown * m), fill(colour.withValues(alpha: 0.085 * (1 + lit))));
        }
      }
      canvas.drawPath(_shape(kind, at, r * grown), fill(colour));
      canvas.drawPath(_pip(at, unit * 0.1), fill(_white));
    }

    // The keyboard's place.
    if (s._keyed && !s._dead) {
      final ring = Path()..addOval(Rect.fromCircle(center: s._spot(s._keyAt), radius: unit * 0.46));
      canvas.drawPath(
        s._held < 0 ? _dashed(ring, 5, 4) : ring,
        line(_white, 2.5)..strokeCap = StrokeCap.butt,
      );
    }
  }

  @override
  bool shouldRepaint(_BoardPainter old) => true;
}
