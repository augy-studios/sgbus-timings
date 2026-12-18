// Mini game: Station guess (docs/mini-games-spec.md), after the uwuapps Station Guess game
// (mrtguess-game). Name the MRT or LRT station from its name with the letters hidden.
//
// Rules: five stations a round. Each shows its name with its letters hidden (spaces and dashes
// shown), and its line codes as badges. A letter shows every 4 seconds, at random places, until
// two thirds of them are showing; a further 4 seconds and the time is up. Pick the name from four
// choices. A wrong pick is crossed out and shows a letter at once. Points: a station starts at 120;
// each letter the clock shows costs 12, each wrong pick 15 (the letter it shows is free); never
// under 10 for a right pick, 0 for a time up. All five right adds 50. So a round is 50 to 650
// points. Stations are the app's own list (data/stations.dart); LRT stations, which few know, are
// only the answer one time in five.
//
// Look: follows the original's (mrtguess-game main-site/js/round-view.js maskMarkup and
// css/style.css .mask, .tile, .tile.blank, .tile.fresh, tile-pop, .reveal-bar, .chip, .field.shake,
// .feedback.miss): flat tiles on the surface with a thin border, 8 px corners and 4 px between a
// word's tiles; a hidden letter is a blank tile with a short line low down; a letter showing for
// the first time pops in (scale 0.6 to 1 in 0.22 s) in the brand fill; a 6 px pill bar fills to the
// next letter (hidden with reduced motion); a wrong pick shakes the choices and says so in the warn
// colour; the line codes are pill chips with a dot in the line's colour. The choices stand in for
// the original's text field and take its look. Its map hint is left out.
//
// In step with the site's js/game-station.js.
import 'dart:math' as math;

import 'package:flutter/scheduler.dart';
import 'package:material_ui/material_ui.dart';

import '../../data/stations.dart';
import '../../i18n/i18n.dart';
import '../../theme/theme.dart';
import '../nav/doors.dart' show lineColour;
import 'games.dart';

/// One station's turn: the pure rules, no widgets.
class StationTurn {
  StationTurn(this.station, List<String> others, math.Random rnd)
      : slots = [for (var i = 0; i < station.name.length; i++) if (isLetter(station.name[i])) i],
        choices = [station.name, ...others] {
    slots.shuffle(rnd);
    choices.shuffle(rnd);
  }

  static const startPoints = 120;
  static const autoCost = 12;
  static const wrongCost = 15;
  static const minRight = 10;
  static const everyMs = 4000;

  final Station station;
  final List<int> slots; // letter positions, in the order they show
  final List<String> choices;
  final Set<int> crossed = {};
  int shown = 0, autos = 0, wrongs = 0, ticks = 0, clockMs = 0;
  bool done = false;
  int gain = 0;

  static bool isLetter(String c) => RegExp(r'[A-Za-z]').hasMatch(c);
  static int capOf(int letters) => math.max(2, (letters * 2) ~/ 3);
  static int pointsFor(int autos, int wrongs) => math.max(minRight, startPoints - autoCost * autos - wrongCost * wrongs);

  int get cap => capOf(slots.length);
  Set<int> get shownSet => slots.take(shown).toSet();
  bool get timedOut => done && gain == 0;

  /// The clock moves on: letters show, then the time is up. Returns true when the time ran out.
  bool advance(int ms) {
    if (done) return false;
    clockMs += ms;
    while (clockMs >= everyMs && !done) {
      clockMs -= everyMs;
      if (ticks >= cap) {
        done = true;
        gain = 0;
        return true;
      }
      ticks++;
      if (shown < cap) {
        shown++;
        autos++;
      }
    }
    return false;
  }

  /// Picks choice [i]: true if right.
  bool pick(int i) {
    if (done || crossed.contains(i)) return false;
    if (choices[i] == station.name) {
      done = true;
      gain = pointsFor(autos, wrongs);
      return true;
    }
    crossed.add(i);
    wrongs++;
    if (shown < cap) shown++;
    return false;
  }
}

/// The five stations of a round: mostly MRT, an LRT one now and then.
List<Station> stationRound(List<Station> all, math.Random rnd, {int count = 5}) {
  final lrt = RegExp('^(${Stations.lrtPrefixes.join('|')}|SK|PG)\\d');
  final usable = all.where((s) => s.name.isNotEmpty && s.codes.isNotEmpty).toList();
  final mrt = usable.where((s) => s.codes.any((c) => !lrt.hasMatch(c))).toList()..shuffle(rnd);
  final lr = usable.where((s) => !mrt.contains(s)).toList()..shuffle(rnd);
  final out = <Station>[];
  while (out.length < count && (mrt.isNotEmpty || lr.isNotEmpty)) {
    final useLrt = lr.isNotEmpty && (rnd.nextDouble() < 0.2 || mrt.isEmpty);
    out.add(useLrt ? lr.removeLast() : mrt.removeLast());
  }
  return out;
}

Widget buildStationGame(MiniGameHost host) => _StationGame(host);

class _StationGame extends StatefulWidget {
  const _StationGame(this.host);
  final MiniGameHost host;

  @override
  State<_StationGame> createState() => _StationGameState();
}

class _StationGameState extends State<_StationGame> with SingleTickerProviderStateMixin {
  static const _stations = 5, _perfectBonus = 50, _nextMs = 1500;
  late final Ticker _ticker;
  List<Station> _all = [];
  List<Station> _round = [];
  int _idx = 0, _total = 0, _rights = 0, _nextLeft = 0;
  StationTurn? _turn;
  String _note = '';
  bool _failed = false, _ended = false;
  Duration _last = Duration.zero;
  final Set<int> _fresh = {}; // letters that just showed, popping in
  int _seen = 0, _shakes = 0;
  bool _miss = false;

  MiniGameHost get host => widget.host;

  @override
  void initState() {
    super.initState();
    _ticker = createTicker(_tick);
    host.paused.addListener(_onPaused);
    _load();
  }

  Future<void> _load() async {
    if (Stations.all == null) await Stations.load();
    if (!mounted) return;
    final all = Stations.all;
    if (all == null || all.length < 4) {
      setState(() => _failed = true);
      return;
    }
    _all = all;
    _round = stationRound(all, host.random, count: _stations);
    _start();
  }

  void _start() {
    final s = _round[_idx];
    final others = (_all.where((x) => x.name != s.name).toList()..shuffle(host.random)).take(3).map((x) => x.name).toList();
    setState(() {
      _turn = StationTurn(s, others, host.random);
      _note = '';
      _miss = false;
      _fresh.clear();
      _seen = 0;
    });
    host.stat(tr('games.station.progress', '{n} of {total}', {'n': _idx + 1, 'total': _stations}));
    if (!host.paused.value && !_ticker.isActive) {
      _last = Duration.zero;
      _ticker.start();
    }
  }

  /// Letters that have just come up pop in (unless animations are off).
  void _syncFresh() {
    final t = _turn;
    if (t == null) return;
    if (t.shown > _seen && !(WidgetsBinding.instance.platformDispatcher.accessibilityFeatures.disableAnimations)) {
      for (var k = _seen; k < t.shown; k++) {
        _fresh.add(t.slots[k]);
      }
    }
    _seen = t.shown;
  }

  void _onPaused() {
    if (host.paused.value) {
      _ticker.stop();
    } else if (!_ended && _turn != null && !_ticker.isActive) {
      _last = Duration.zero;
      _ticker.start();
    }
  }

  void _tick(Duration elapsed) {
    final dt = math.min(100, (elapsed - _last).inMilliseconds);
    _last = elapsed;
    final t = _turn;
    if (t == null || _ended) return;
    if (t.done) {
      _nextLeft -= dt;
      if (_nextLeft <= 0) _next();
      return;
    }
    setState(() {
      final up = t.advance(dt);
      _syncFresh();
      if (up) {
        host.haptic('hit');
        _miss = false;
        _note = tr('games.station.up', 'Time’s up');
        _nextLeft = _nextMs;
      }
    });
  }

  void _pick(int i) {
    final t = _turn;
    if (t == null || t.done || host.paused.value || _ended) return;
    final right = t.pick(i);
    setState(() {
      if (right) {
        _total += t.gain;
        _rights++;
        host.score(_total);
        host.haptic('win');
        _miss = false;
        _note = tr('games.station.right', '+{n} points', {'n': t.gain});
        _nextLeft = _nextMs;
      } else {
        host.haptic('hit');
        _shakes++;
        _miss = true;
        _note = tr('games.station.miss', 'Not {name}: {n} points off', {'name': t.choices[i], 'n': StationTurn.wrongCost});
        _syncFresh();
      }
    });
  }

  void _next() {
    _idx++;
    if (_idx >= _stations || _idx >= _round.length) {
      if (_rights == _stations) {
        _total += _perfectBonus;
        host.score(_total);
      }
      _ended = true;
      _ticker.stop();
      host.over();
      return;
    }
    _start();
  }

  @override
  void dispose() {
    host.paused.removeListener(_onPaused);
    _ticker.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final sg = context.sg;
    final t = _turn;
    if (t == null) {
      return Center(child: Text(_failed ? tr('games.station.failed', 'Couldn’t load the stations.') : '…', style: TextStyle(color: sg.muted)));
    }
    return LayoutBuilder(builder: (context, c) {
      final u = math.max(11.0, c.maxWidth / 24);
      final shown = t.shownSet;
      final name = t.station.name;
      final longest = name.split(' ').map((w) => w.length).reduce(math.max);
      final tile = math.max(14.0, math.min(34.0, ((c.maxWidth - u * 1.6) / longest).floorToDouble() - 4));
      final reduce = MediaQuery.of(context).disableAnimations;
      Widget mask() {
        final words = <Widget>[];
        var cells = <Widget>[];
        void flush() {
          if (cells.isNotEmpty) words.add(Row(mainAxisSize: MainAxisSize.min, children: cells));
          cells = [];
        }

        for (var i = 0; i < name.length; i++) {
          final ch = name[i];
          if (ch == ' ') {
            flush();
            continue;
          }
          final letter = StationTurn.isLetter(ch);
          final show = letter && (t.done || shown.contains(i));
          final fresh = show && _fresh.contains(i);
          final txt = TextStyle(fontSize: tile * 0.72, fontWeight: FontWeight.w600, height: 1, color: fresh ? sg.onBrand : scheme.onSurface);
          Widget cell;
          if (!letter) {
            cell = SizedBox(height: tile * 1.25, child: Center(child: Text(ch, style: txt)));
          } else {
            cell = Container(
              width: tile,
              height: tile * 1.25,
              alignment: show ? Alignment.center : Alignment.bottomCenter,
              padding: show ? null : EdgeInsets.only(bottom: tile * 1.25 * 0.18),
              decoration: BoxDecoration(
                color: fresh ? sg.brand : sg.surfaceStrong,
                borderRadius: BorderRadius.circular(8),
                border: Border.all(color: sg.border),
              ),
              child: show ? Text(ch.toUpperCase(), style: txt) : Container(width: tile * 0.56, height: 2, decoration: BoxDecoration(color: sg.muted, borderRadius: BorderRadius.circular(2))),
            );
            if (fresh) {
              cell = TweenAnimationBuilder<double>(
                key: ValueKey('station.pop.${t.station.name}.$i'),
                tween: Tween(begin: 0.6, end: 1),
                duration: const Duration(milliseconds: 220),
                curve: Curves.ease,
                onEnd: () => setState(() => _fresh.remove(i)),
                builder: (_, v, child) => Opacity(opacity: ((v - 0.6) / 0.4).clamp(0, 1), child: Transform.scale(scale: v, child: child)),
                child: cell,
              );
            }
          }
          cells.add(KeyedSubtree(key: ValueKey('station.cell.$i'), child: Padding(padding: const EdgeInsets.symmetric(horizontal: 2), child: cell)));
        }
        flush();
        return Semantics(
          label: t.done ? name : tr('games.station.mask', '{n} letters', {'n': t.slots.length}),
          excludeSemantics: true,
          child: Wrap(alignment: WrapAlignment.center, crossAxisAlignment: WrapCrossAlignment.center, spacing: tile * 0.6, runSpacing: 10, children: words),
        );
      }

      Widget choice(int i) {
        final n = t.choices[i];
        final crossed = t.crossed.contains(i);
        final right = t.done && n == t.station.name;
        return _Key(
          key: ValueKey('station.choice.$i'),
          label: n,
          size: u,
          right: right,
          crossed: crossed,
          onTap: t.done || crossed ? null : () => _pick(i),
        );
      }

      return Padding(
        padding: EdgeInsets.all(u * 0.8),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Row(children: [
            for (final code in t.station.codes.take(4))
              Container(
                margin: const EdgeInsets.only(right: 6),
                padding: EdgeInsets.symmetric(horizontal: u * 0.6, vertical: 2),
                decoration: BoxDecoration(color: scheme.surface, borderRadius: BorderRadius.circular(99), border: Border.all(color: sg.border)),
                child: Row(mainAxisSize: MainAxisSize.min, children: [
                  Container(width: u * 0.8, height: u * 0.8, decoration: BoxDecoration(color: lineColour(code), shape: BoxShape.circle)),
                  SizedBox(width: 6),
                  Text(code, style: TextStyle(fontSize: u * 0.85, letterSpacing: 0.4, color: scheme.onSurface)),
                ]),
              ),
            const Spacer(),
            Text(tr('games.station.prompt', 'Which station?'), style: TextStyle(fontSize: u * 0.85, color: sg.muted)),
          ]),
          Expanded(child: Center(child: mask())),
          Center(
            child: Opacity(
              opacity: reduce ? 0 : 1,
              child: SizedBox(
                width: math.min(260, c.maxWidth * 0.8),
                child: ClipRRect(
                  borderRadius: BorderRadius.circular(99),
                  child: LinearProgressIndicator(
                    key: const ValueKey('station.bar'),
                    value: t.done ? 0 : t.clockMs / StationTurn.everyMs,
                    minHeight: 6,
                    color: sg.brandInk,
                    backgroundColor: sg.surfaceStrong,
                  ),
                ),
              ),
            ),
          ),
          SizedBox(height: u * 1.4, child: Center(child: Text(_note, key: const ValueKey('station.note'), style: TextStyle(fontSize: u * 0.9, fontWeight: FontWeight.w600, color: _miss ? sg.warn : scheme.onSurface)))),
          TweenAnimationBuilder<double>(
            key: ValueKey('station.shake.$_shakes'),
            tween: Tween(begin: 0, end: 1),
            duration: Duration(milliseconds: _shakes == 0 || reduce ? 0 : 300),
            builder: (_, v, child) {
              // 25% left 6, 50% right 5, 75% left 3, then home (the original's shake).
              final dx = v < .25 ? -6 * v / .25 : v < .5 ? -6 + 11 * (v - .25) / .25 : v < .75 ? 5 - 8 * (v - .5) / .25 : -3 + 3 * (v - .75) / .25;
              return Transform.translate(offset: Offset(dx, 0), child: child);
            },
            child: Column(children: [
              Row(children: [Expanded(child: choice(0)), SizedBox(width: u * 0.5), Expanded(child: choice(1))]),
              SizedBox(height: u * 0.5),
              Row(children: [Expanded(child: choice(2)), SizedBox(width: u * 0.5), Expanded(child: choice(3))]),
            ]),
          ),
        ]),
      );
    });
  }
}

/// A choice, in the look of the original's text field: the surface, a thin border, 12 px corners.
class _Key extends StatelessWidget {
  const _Key({super.key, required this.label, required this.size, required this.right, required this.crossed, required this.onTap});
  final String label;
  final double size;
  final bool right, crossed;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final sg = context.sg;
    final edge = right ? sg.brand : scheme.onSurface.withValues(alpha: crossed ? 0.35 : 0.45);
    return SizedBox(
      height: size * 2.8,
      child: Material(
        color: right ? sg.brand : sg.surfaceStrong,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12), side: BorderSide(color: edge)),
        child: InkWell(
          borderRadius: BorderRadius.circular(12),
          onTap: onTap,
          child: Center(
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 8),
              child: Text(
                label,
                textAlign: TextAlign.center,
                maxLines: 2,
                style: TextStyle(
                  fontSize: size * 0.95,
                  fontWeight: FontWeight.w600,
                  height: 1.15,
                  color: right ? sg.onBrand : (crossed ? sg.muted : scheme.onSurface),
                  decoration: crossed ? TextDecoration.lineThrough : null,
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
