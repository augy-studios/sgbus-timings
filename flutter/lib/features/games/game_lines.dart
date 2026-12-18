// Line order, the mini game (docs/mini-games-spec.md; from the MRT Navigator game, mrtroute-game): a
// quiz about the order of stations along an MRT line. Eight questions a round, four answers, one tap
// (or the keys 1 to 4). Every question is made from the station data (rail.json, as the map has it)
// on the six MRT lines, so no round is the same:
//   next      "Towards Jurong East, which station comes right after Bishan?"
//   before    the same, "right before"
//   between   "Which station is between Botanic Gardens and Farrer Road on the Circle Line?"
//   not on    "Which of these is NOT on the Downtown Line?"
//   which     "Which line is Bras Basah on?"
// The wrong answers get closer to the right one as the round goes (the original's three tiers, with
// no choice of them): the first three questions are easy (the wrong answers from other lines), the
// next three medium (the same line, far from the right one), the last two hard (the same line, two
// to four stops from it). Points are the original's, a right answer being worth 100, 200 or 300 by
// its tier, so a perfect round is 1,500. A wrong answer is worth nothing and loses nothing; the right
// one shows for a moment either way, then the next question comes. The round ends after the eighth.
// There's no clock and no Pause. Each line's badge is in its own colour (as the map's).
// The look follows the original's game.js and css/style.css, flat: a segmented progress bar on top
// (the run so far: right in ok, wrong in error, now in brand), a line chip, the question as plain
// text, four answers on the surface with a 1px edge and a numbered key, the right one tinted ok with a
// check and a wrong pick tinted error with a cross, the rest dimmed, and the result in words beneath
// (ok for right, warn for a miss).
// In step with the site's js/game-lines.js.
import 'dart:async';
import 'dart:math' as math;

import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';

import '../../data/stations.dart';
import '../../i18n/i18n.dart';
import '../../theme/theme.dart';
import 'games.dart';

/// One question: its words' kind and variables, four answers and which is right.
class LinesQuestion {
  LinesQuestion(
    this.template,
    this.line,
    this.args,
    this.options,
    this.answer,
    this.points,
  );
  final String template; // next, before, between, noton, which
  final String? line; // the line's code, for its badge
  final Map<String, String> args;
  final List<String> options;
  final int answer;
  final int points;
  String get right => options[answer];
}

class LinesLine {
  LinesLine(this.code, this.name, this.colour, this.chain);
  final String code, name;
  final Color colour;
  final List<int> chain; // rail.json station numbers, in order
}

/// The six MRT lines as chains of stations, and what's next to what. A plain class, for tests.
class LinesModel {
  LinesModel(this.names, this.lines, this.on, this.adj)
    : pool = on.keys.toList();
  final List<String> names;
  final List<LinesLine> lines;
  final Map<int, Set<String>> on;
  final Map<int, Set<int>> adj;
  final List<int> pool;
}

class LinesRules {
  LinesRules._();
  static const questionCount = 8;
  static const points = [100, 100, 100, 200, 200, 200, 300, 300];
  static const lineCodes = ['NS', 'EW', 'NE', 'CC', 'DT', 'TE'];

  /// For tests: rail.json as it'd be loaded.
  @visibleForTesting
  static Map? rail;

  static int _num(String c) =>
      int.tryParse(c.replaceFirst(RegExp(r'^\D+'), '')) ?? 0;
  static String _pre(String c) => c.replaceFirst(RegExp(r'\d+$'), '');

  static LinesModel model(Map rail) {
    final lines = <LinesLine>[];
    final on = <int, Set<String>>{};
    final adj = <int, Set<int>>{};
    void link(int a, int b) {
      (adj[a] ??= {}).add(b);
      (adj[b] ??= {}).add(a);
    }

    final railLines = (rail['lines'] as List).cast<Map>();
    for (final code in lineCodes) {
      final l = railLines.where((x) => x['code'] == code).firstOrNull;
      if (l == null) continue;
      final codes = [for (final c in l['codes'] as List) '$c'];
      final stops = [for (final s in l['stops'] as List) (s as num).toInt()];
      final p = _pre(codes.first);
      final pairs = [
        for (var i = 0; i < codes.length; i++)
          if (_pre(codes[i]) == p) (codes[i], stops[i]),
      ]..sort((a, b) => _num(a.$1).compareTo(_num(b.$1)));
      final chain = [for (final x in pairs) x.$2];
      lines.add(
        LinesLine(code, '${l['name']}', hexColor('${l['color']}'), chain),
      );
      for (var i = 0; i < chain.length; i++) {
        (on[chain[i]] ??= {}).add(code);
        if (i > 0) link(chain[i - 1], chain[i]);
      }
    }
    final names = [
      for (final s in rail['stations'] as List) '${(s as Map)['name']}'.trim(),
    ];
    return LinesModel(names, lines, on, adj);
  }

  static List<T> _shuffle<T>(math.Random r, Iterable<T> a) {
    final o = [...a];
    for (var i = o.length - 1; i > 0; i--) {
      final j = (r.nextDouble() * (i + 1)).floor();
      final t = o[i];
      o[i] = o[j];
      o[j] = t;
    }
    return o;
  }

  static T _pick<T>(math.Random r, List<T> a) =>
      a[(r.nextDouble() * a.length).floor()];

  // Three wrong stations from the pools, the first pool first, none in `skip` or alike in name.
  static List<int>? _wrong(
    LinesModel m,
    math.Random r,
    List<List<int>> pools,
    List<int> skip,
  ) {
    final taken = {for (final s in skip) m.names[s]};
    final out = <int>[];
    for (final pool in pools) {
      for (final s in _shuffle(r, pool.toSet())) {
        if (out.length == 3) break;
        if (taken.contains(m.names[s])) continue;
        taken.add(m.names[s]);
        out.add(s);
      }
    }
    return out.length == 3 ? out : null;
  }

  // Wrong answers by tier (0 easy, 1 medium, 2 hard), around position `at` of a line's chain.
  static List<List<int>> _pools(
    LinesModel m,
    LinesLine line,
    int at,
    int tier,
  ) {
    final off = [
      for (final s in m.pool)
        if (!m.on[s]!.contains(line.code)) s,
    ];
    List<int> away(int lo, int hi) => [
      for (var i = 0; i < line.chain.length; i++)
        if ((i - at).abs() >= lo && (i - at).abs() <= hi) line.chain[i],
    ];
    if (tier == 0) return [off, away(4, 99)];
    if (tier == 1) return [away(4, 99), away(3, 3), off];
    return [away(2, 4), away(5, 99), off];
  }

  static LinesQuestion? make(
    LinesModel m,
    math.Random r,
    int tier,
    String template,
    int points,
  ) {
    LinesQuestion build(
      String? line,
      Map<String, String> args,
      List<String> wrong,
      String right,
    ) {
      final all = _shuffle(r, [right, ...wrong]);
      return LinesQuestion(
        template,
        line,
        args,
        all,
        all.indexOf(right),
        points,
      );
    }

    if (template == 'next' || template == 'before' || template == 'between') {
      final line = _pick(r, m.lines);
      final chain = line.chain, n = chain.length;
      if (template == 'between') {
        final i = 1 + (r.nextDouble() * (n - 2)).floor();
        final a = chain[i - 1], c = chain[i + 1], mid = chain[i];
        final both = [
          for (final s in m.adj[a]!)
            if (m.adj[c]!.contains(s)) s,
        ];
        if (both.length != 1) return null;
        final wrong = _wrong(m, r, _pools(m, line, i, tier), [a, mid, c]);
        if (wrong == null) return null;
        return build(
          line.code,
          {'a': m.names[a], 'c': m.names[c], 'line': line.name},
          [for (final s in wrong) m.names[s]],
          m.names[mid],
        );
      }
      final toLast = r.nextDouble() < 0.5;
      final i = (r.nextDouble() * n).floor();
      final step = (template == 'next') == toLast ? 1 : -1;
      final j = i + step;
      if (j < 0 || j >= n) return null;
      final wrong = _wrong(m, r, _pools(m, line, j, tier), [
        chain[i],
        chain[j],
      ]);
      if (wrong == null) return null;
      final end = toLast ? chain[n - 1] : chain[0];
      if (chain[i] == end) return null;
      return build(
        line.code,
        {'here': m.names[chain[i]], 'end': m.names[end], 'line': line.name},
        [for (final s in wrong) m.names[s]],
        m.names[chain[j]],
      );
    }
    if (template == 'noton') {
      final line = _pick(r, m.lines);
      final off = [
        for (final s in m.pool)
          if (!m.on[s]!.contains(line.code)) s,
      ];
      final near = [
        for (final s in off)
          if (m.adj[s]!.any((x) => m.on[x]!.contains(line.code))) s,
      ];
      final answer = _pick(r, tier == 2 && near.isNotEmpty ? near : off);
      final wrong = _wrong(m, r, [line.chain], [answer]);
      if (wrong == null) return null;
      return build(
        line.code,
        {'line': line.name},
        [for (final s in wrong) m.names[s]],
        m.names[answer],
      );
    }
    // which: a station on one line only.
    final singles = [
      for (final s in m.pool)
        if (m.on[s]!.length == 1) s,
    ];
    final s = _pick(r, singles);
    final code = m.on[s]!.first;
    final line = m.lines.firstWhere((l) => l.code == code);
    final others = _shuffle(
      r,
      m.lines.where((l) => l.code != code),
    ).take(3).toList();
    return build(
      null,
      {'name': m.names[s]},
      [for (final l in others) l.name],
      line.name,
    );
  }

  /// A round's eight questions: no kind twice in a row, none the same twice.
  static List<LinesQuestion> round(LinesModel m, math.Random r) {
    final out = <LinesQuestion>[];
    String? last;
    final used = <String>{};
    String key(LinesQuestion q) => '${q.template}:${q.right}:${q.args}';
    for (var k = 0; k < questionCount; k++) {
      final tier = k < 3 ? 0 : (k < 6 ? 1 : 2);
      LinesQuestion? q;
      for (var tries = 0; tries < 200 && q == null; tries++) {
        final kinds = [
          'next',
          'before',
          'between',
          'noton',
          'which',
        ].where((t) => t != last).toList();
        final got = make(m, r, tier, _pick(r, kinds), points[k]);
        if (got == null || used.contains(key(got))) continue;
        q = got;
      }
      q ??= make(m, r, tier, 'which', points[k])!;
      used.add(key(q));
      last = q.template;
      out.add(q);
    }
    return out;
  }
}

Widget buildLinesGame(MiniGameHost host) => _LinesGame(host);

class _LinesGame extends StatefulWidget {
  const _LinesGame(this.host);
  final MiniGameHost host;

  @override
  State<_LinesGame> createState() => _LinesGameState();
}

class _LinesGameState extends State<_LinesGame> {
  static const _showMs = 1300, _showReducedMs = 900;
  final _focus = FocusNode();
  LinesModel? _model;
  List<LinesQuestion> _qs = const [];
  bool _failed = false;
  int _at = 0, _score = 0;
  int? _picked; // the answer tapped, while its result shows
  final List<bool?> _marks = List.filled(LinesRules.questionCount, null);
  Timer? _timer;
  bool _done = false;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    Object? got = LinesRules.rail;
    got ??= await Stations.siteData(
      'rail.json',
      'app.rail_json',
    ).catchError((_) => null);
    if (!mounted) return;
    if (got is! Map) return setState(() => _failed = true);
    final m = LinesRules.model(got);
    setState(() {
      _model = m;
      _qs = LinesRules.round(m, widget.host.random);
    });
    _stat();
  }

  void _stat() => widget.host.stat(
    tr('games.lines.stat', '{n} of {total}', {
      'n': _at + 1,
      'total': LinesRules.questionCount,
    }),
  );

  @override
  void dispose() {
    _timer?.cancel();
    _focus.dispose();
    super.dispose();
  }

  void _answer(int i) {
    if (_picked != null || _done || _model == null) return;
    final q = _qs[_at];
    final good = i == q.answer;
    _marks[_at] = good;
    if (good) {
      _score += q.points;
      widget.host.score(_score);
    }
    widget.host.haptic(good ? 'tap' : 'hit');
    setState(() => _picked = i);
    final reduced = MediaQuery.disableAnimationsOf(context);
    _timer = Timer(
      Duration(milliseconds: reduced ? _showReducedMs : _showMs),
      () {
        if (!mounted || _done) return;
        if (_at + 1 >= LinesRules.questionCount) {
          _done = true;
          widget.host.over();
        } else {
          setState(() {
            _at++;
            _picked = null;
          });
          _stat();
        }
      },
    );
  }

  KeyEventResult _key(FocusNode _, KeyEvent e) {
    if (e is! KeyDownEvent) return KeyEventResult.ignored;
    final n = {
      LogicalKeyboardKey.digit1: 0,
      LogicalKeyboardKey.digit2: 1,
      LogicalKeyboardKey.digit3: 2,
      LogicalKeyboardKey.digit4: 3,
    }[e.logicalKey];
    if (n == null) return KeyEventResult.ignored;
    _answer(n);
    return KeyEventResult.handled;
  }

  String _ask(LinesQuestion q) => switch (q.template) {
    'next' => tr(
      'games.lines.q.next',
      'Towards {end}, which station comes right after {here}?',
      q.args,
    ),
    'before' => tr(
      'games.lines.q.before',
      'Towards {end}, which station comes right before {here}?',
      q.args,
    ),
    'between' => tr(
      'games.lines.q.between',
      'Which station is between {a} and {c} on the {line}?',
      q.args,
    ),
    'noton' => tr(
      'games.lines.q.notOn',
      'Which of these is NOT on the {line}?',
      q.args,
    ),
    _ => tr('games.lines.q.which', 'Which line is {name} on?', q.args),
  };

  @override
  Widget build(BuildContext context) {
    final sg = context.sg;
    final m = _model;
    if (m == null) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Text(
            _failed
                ? tr('games.lines.failed', 'The stations couldn’t load. Check your connection and try again.')
                : tr('games.lines.loading', 'Getting the stations…'),
            textAlign: TextAlign.center,
            style: TextStyle(color: sg.muted),
          ),
        ),
      );
    }
    final q = _qs[_at];
    final line = q.line == null ? null : m.lines.firstWhere((l) => l.code == q.line);
    final picked = _picked;
    final edge = sg.ink.withValues(alpha: 0.25);
    return Focus(
      focusNode: _focus,
      autofocus: true,
      onKeyEvent: _key,
      child: Padding(
        padding: const EdgeInsets.fromLTRB(12, 10, 12, 10),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Row(children: [
            for (var i = 0; i < LinesRules.questionCount; i++)
              Expanded(
                child: Container(
                  key: ValueKey('lines.seg.$i'),
                  height: 6,
                  margin: EdgeInsets.only(left: i == 0 ? 0 : 4),
                  decoration: BoxDecoration(
                    color: _marks[i] == null ? (i == _at ? sg.brandInk : sg.surfaceStrong) : (_marks[i]! ? sg.ok : sg.error),
                    borderRadius: BorderRadius.circular(999),
                    border: Border.all(color: _marks[i] == null ? (i == _at ? sg.brandInk : edge) : (_marks[i]! ? sg.ok : sg.error)),
                  ),
                ),
              ),
          ]),
          const SizedBox(height: 6),
          Row(children: [
            Container(
              key: const ValueKey('lines.badge'),
              constraints: const BoxConstraints(minWidth: 34),
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 1),
              decoration: BoxDecoration(
                color: line?.colour ?? sg.surfaceStrong,
                borderRadius: BorderRadius.circular(999),
                border: Border.all(color: line?.colour ?? edge),
              ),
              child: Text(line?.code ?? '?', textAlign: TextAlign.center, style: TextStyle(color: line == null ? sg.ink : inkOn(line.colour), fontWeight: FontWeight.w700, fontSize: 13.5)),
            ),
            const SizedBox(width: 8),
            Expanded(child: Text(line?.name ?? '', maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(color: sg.muted, fontSize: 13.5))),
          ]),
          Expanded(
            child: Align(
              alignment: Alignment.centerLeft,
              child: Semantics(header: true, child: Text(_ask(q), key: const ValueKey('lines.ask'), style: TextStyle(color: sg.ink, fontSize: 16, fontWeight: FontWeight.w600, height: 1.3))),
            ),
          ),
          for (var row = 0; row < 2; row++) ...[
            if (row > 0) const SizedBox(height: 8),
            Row(children: [
              for (var col = 0; col < 2; col++) ...[
                if (col > 0) const SizedBox(width: 8),
                Expanded(child: _option(sg, edge, q, row * 2 + col, picked)),
              ],
            ]),
          ],
          const SizedBox(height: 6),
          SizedBox(
            height: 22,
            child: Text(
              picked == null
                  ? ''
                  : (picked == q.answer ? tr('games.lines.right', 'Right! +{n}', {'n': q.points}) : tr('games.lines.wrong', 'Not quite. It was {name}.', {'name': q.right})),
              key: const ValueKey('lines.say'),
              style: TextStyle(color: picked == null ? sg.ink : (picked == q.answer ? sg.ok : sg.warn), fontSize: 15),
            ),
          ),
        ]),
      ),
    );
  }

  Widget _option(SgColors sg, Color edge, LinesQuestion q, int i, int? picked) {
    final isRight = picked != null && i == q.answer;
    final isWrong = picked == i && i != q.answer;
    final dim = picked != null && !isRight && !isWrong;
    final tone = isRight ? sg.ok : (isWrong ? sg.error : null);
    final fill = tone == null ? sg.surfaceStrong : Color.alphaBlend(tone.withValues(alpha: 0.14), sg.surfaceStrong);
    final ink = dim ? sg.muted : sg.ink;
    return Semantics(
      button: true,
      child: Material(
        color: Colors.transparent,
        child: InkWell(
          key: ValueKey('lines.opt.$i'),
          borderRadius: BorderRadius.circular(14),
          onTap: () => _answer(i),
          child: Ink(
            height: 50,
            decoration: BoxDecoration(color: fill, borderRadius: BorderRadius.circular(14), border: Border.all(color: tone ?? edge)),
            padding: const EdgeInsets.symmetric(horizontal: 8),
            child: Row(children: [
              Container(
                width: 22,
                height: 22,
                alignment: Alignment.center,
                decoration: BoxDecoration(borderRadius: BorderRadius.circular(8), border: Border.all(color: ink.withValues(alpha: 0.4))),
                child: Text('${i + 1}', style: TextStyle(color: ink, fontSize: 12.5, height: 1)),
              ),
              const SizedBox(width: 8),
              Expanded(child: Text(q.options[i], maxLines: 2, overflow: TextOverflow.ellipsis, style: TextStyle(color: ink, fontSize: 14.5, height: 1.15))),
              if (isRight || isWrong) Icon(isRight ? Icons.check : Icons.close, size: 20, color: tone),
            ]),
          ),
        ),
      ),
    );
  }
}
