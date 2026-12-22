// Pairs (Augy, 18 December 2026; docs/mini-games-spec.md): a mini version of uwuMemy's match game.
// A 4 by 4 board, eight pairs of little transport pictures, face down. Turn two cards a go: a pair
// stays up, anything else turns back after a moment. The round is over when every pair is found.
// No difficulty to pick, and no clock to race: not real time, so no Pause.
//
// Points, as the full game's, scaled to eight pairs:
//   - A match: 20 points, +20% for each match in a row after the first (up to +100%), and up to +50%
//     for a quick turn (full at 1.5 seconds or less, none at 10 seconds or more).
//   - A slip, a miss on a card whose partner you'd already seen: -5 points (never below 0).
//   - Done: + 12 x 8 x 8 / turns (8 turns is the best, 96), then up to +50% for time to spare out of
//     96 seconds. The clock only counts the time between taps (each gap at most 15 seconds).
// Look: follows memory-game's flat board (js/board.js, css/style.css .mcard): a "?" back in the brand
// fill, a light face with a brand border, green-edged quiet matches, a 0.22 s flip, a pop on a match,
// a shake on a miss (shown 0.9 s). The pictures are ours.
// Reduced motion: no flip, the card just changes.
// In step with the site's js/game-pairs.js. perCoin 29 (data/mini_games.dart): the
// best round, about 730, pays 25.
import 'dart:async';
import 'dart:math' as math;

import 'package:material_ui/material_ui.dart';

import '../../data/mini_games.dart';
import '../../i18n/i18n.dart';
import 'games.dart';

Widget buildPairsGame(MiniGameHost host) => _PairsGame(host);

/// What a turn did: [first] for the first card of a go, else [match] or a miss ([slip] when the
/// card's partner had been seen).
class PairsFlip {
  const PairsFlip({
    this.first = false,
    this.match = false,
    this.slip = false,
    this.points = 0,
    this.done = false,
    this.a = -1,
    this.b = -1,
  });
  final bool first, match, slip, done;
  final int points;

  /// The two cards of a turn.
  final int a, b;
}

/// The rules, no widgets in them. [status]: 0 face down, 1 up, 2 matched.
class PairsRules {
  PairsRules(math.Random random) {
    cards = [
      for (var k = 0; k < pairs; k++) ...[k, k],
    ];
    cards.shuffle(random);
    status = List.filled(cards.length, 0);
    seen = List.filled(cards.length, false);
  }

  static const pairs = 8;
  static const matchPoints = 20;
  static const streakStep = 20;
  static const streakMax = 100;
  static const quickMs = 1500;
  static const slowMs = 10000;
  static const speedMax = 50;
  static const slipPoints = 5;
  static const efficiencyPoints = 12;
  static const timeBonusMax = 50;
  static const windowMs = pairs * 12000;
  static const maxGapMs = 15000;

  late final List<int> cards;
  late final List<int> status;
  late final List<bool> seen;
  List<int> up = [];
  int streak = 0, raw = 0, turns = 0, matched = 0, turnStart = 0, bonus = 0;
  bool done = false;

  static int pointsFor(int streak, int turnTime) {
    final streakPct = 100 + math.min(streakMax, streakStep * (streak - 1));
    final used = turnTime.clamp(quickMs, slowMs);
    final speedPct = 100 + (speedMax * (slowMs - used)) ~/ (slowMs - quickMs);
    return (matchPoints * streakPct * speedPct) ~/ 10000;
  }

  /// Turn card [i] over at [t] ms of play, or null if it can't be.
  PairsFlip? flip(int i, int t) {
    if (done || status[i] != 0 || up.length >= 2) return null;
    status[i] = 1;
    up.add(i);
    if (up.length == 1) {
      seen[i] = true;
      return const PairsFlip(first: true);
    }
    final a = up[0];
    final knew =
        seen[cards.indexWhere((k) => k == cards[a], a + 1) >= 0
            ? cards.indexWhere((k) => k == cards[a], a + 1)
            : cards.indexOf(cards[a])];
    final turnTime = t - turnStart;
    turnStart = t;
    seen[i] = true;
    turns++;
    if (cards[a] == cards[i]) {
      status[a] = status[i] = 2;
      up = [];
      matched++;
      streak++;
      final points = pointsFor(streak, turnTime);
      raw += points;
      if (matched == pairs) {
        done = true;
        final completion = (efficiencyPoints * pairs * pairs) ~/ turns;
        bonus = (timeBonusMax * math.max(0, windowMs - t)) ~/ windowMs;
        raw = ((raw + completion) * (100 + bonus)) ~/ 100;
      }
      return PairsFlip(match: true, points: points, done: done, a: a, b: i);
    }
    streak = 0;
    if (knew) raw = math.max(0, raw - slipPoints);
    return PairsFlip(slip: knew, a: a, b: i);
  }

  /// A miss's two cards, turned back.
  void hide() {
    for (final i in up) {
      status[i] = 0;
    }
    up = [];
  }
}

const _pics = <IconData>[
  Icons.directions_bus,
  Icons.train,
  Icons.toll,
  Icons.signpost,
  Icons.credit_card,
  Icons.place,
  Icons.schedule,
  Icons.star,
];
// The pictures' names, for screen readers, in the same order as the pictures (the site's NAMES).
List<String> _names() => [
  tr('games.pairs.pic.bus', 'Bus'),
  tr('games.pairs.pic.train', 'Train'),
  tr('games.pairs.pic.coin', 'Coin'),
  tr('games.pairs.pic.stop', 'Stop sign'),
  tr('games.pairs.pic.card', 'Ticket card'),
  tr('games.pairs.pic.pin', 'Map pin'),
  tr('games.pairs.pic.clock', 'Clock'),
  tr('games.pairs.pic.star', 'Star'),
];

class _PairsGame extends StatefulWidget {
  const _PairsGame(this.host);
  final MiniGameHost host;

  @override
  State<_PairsGame> createState() => _PairsGameState();
}

class _PairsGameState extends State<_PairsGame> {
  late final PairsRules _s = PairsRules(widget.host.random);
  final Stopwatch _watch = Stopwatch()..start();
  int _clock = 0, _last = 0;
  Timer? _hideTimer;
  Timer? _overTimer;
  bool _reduced = false;
  final List<int> _pulseId = List.filled(16, 0);
  final List<bool> _pulseMatch = List.filled(16, false);
  int _pulses = 0;

  @override
  void initState() {
    super.initState();
    widget.host.score(0);
    widget.host.stat(tr('games.pairs.found', '{n} of 8 pairs', {'n': 0}));
  }

  @override
  void dispose() {
    _hideTimer?.cancel();
    _overTimer?.cancel();
    super.dispose();
  }

  void _unhide() {
    if (_hideTimer == null) return;
    _hideTimer!.cancel();
    _hideTimer = null;
    setState(_s.hide);
  }

  // The pop for a match and the shake for a miss, on the two cards.
  void _pulse(PairsFlip r) {
    setState(() {
      for (final i in [r.a, r.b]) {
        _pulseId[i] = ++_pulses;
        _pulseMatch[i] = r.match;
      }
    });
  }

  void _tap(int i) {
    if (_s.done) return;
    _unhide();
    final now = _watch.elapsedMilliseconds;
    _clock += math.min(now - _last, PairsRules.maxGapMs);
    _last = now;
    PairsFlip? r;
    setState(() => r = _s.flip(i, _clock));
    if (r == null) return;
    final h = widget.host;
    h.haptic('tap');
    if (r!.first) return;
    h.score(_s.raw);
    h.stat(tr('games.pairs.found', '{n} of 8 pairs', {'n': _s.matched}));
    _pulse(r!);
    if (r!.match) {
      h.haptic('win');
      if (_s.done) {
        _overTimer = Timer(
          Duration(milliseconds: _reduced ? 200 : 690),
          h.over,
        );
      }
    } else {
      h.haptic('hit');
      _hideTimer = Timer(const Duration(milliseconds: 900), () {
        _hideTimer = null;
        if (mounted) setState(_s.hide);
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    _reduced = MediaQuery.disableAnimationsOf(context);
    final cs = Theme.of(context).colorScheme;
    final dark = Theme.of(context).brightness == Brightness.dark;
    final game = MiniGames.byId('pairs')!.colour;
    // The original's brand fill: the game's colour 55% over the surface (75% under a hover, which
    // a touch screen has none of), and a "?" in whichever of near-black and white reads better.
    final fill = Color.lerp(cs.surfaceContainerHighest, game, .55)!;
    final fill2 = Color.lerp(cs.surfaceContainerHighest, game, .75)!;
    final mark = _markColour([fill, fill2]);
    return LayoutBuilder(
      builder: (context, box) {
        final gap = (math.min(box.maxWidth, box.maxHeight) * .016).clamp(
          4.0,
          10.0,
        );
        return GridView.count(
          crossAxisCount: 4,
          mainAxisSpacing: gap,
          crossAxisSpacing: gap,
          padding: EdgeInsets.zero,
          physics: const NeverScrollableScrollPhysics(),
          children: [
            for (var i = 0; i < _s.cards.length; i++)
              _PairsCard(
                key: ValueKey('pairs.$i'),
                shown: _s.status[i] != 0,
                matched: _s.status[i] == 2,
                icon: _pics[_s.cards[i]],
                label: _s.status[i] != 0
                    ? tr('games.pairs.card.up', 'Card {n}: {name}', {
                        'n': i + 1,
                        'name': _names()[_s.cards[i]],
                      })
                    : tr('games.pairs.card.down', 'Card {n}, face down', {
                        'n': i + 1,
                      }),
                game: game,
                fill: fill,
                mark: mark,
                face: dark ? const Color(0xFFE4EBE7) : Colors.white,
                ok: dark ? const Color(0xFF4ADE80) : const Color(0xFF0F7234),
                duration: _reduced
                    ? Duration.zero
                    : const Duration(milliseconds: 220),
                pulseId: _pulseId[i],
                pulseMatch: _pulseMatch[i],
                reduced: _reduced,
                onTap: () => _tap(i),
              ),
          ],
        );
      },
    );
  }
}

const _onBrand = Color(0xFF121815);

double _contrast(Color a, Color b) {
  final x = a.computeLuminance(), y = b.computeLuminance();
  return (math.max(x, y) + .05) / (math.min(x, y) + .05);
}

Color _markColour(List<Color> fills) {
  final d = fills.map((f) => _contrast(f, _onBrand)).reduce(math.min);
  final w = fills.map((f) => _contrast(f, Colors.white)).reduce(math.min);
  return d >= w ? _onBrand : Colors.white;
}

/// One card, as the original's flat board draws it (memory-game's .mcard): a "?" back in the brand
/// fill, a light face with a 2px brand border, a green-edged quiet match, a 0.22 s flip at
/// perspective, a 0.32 s pop on a match and a 0.3 s shake on a miss.
class _PairsCard extends StatelessWidget {
  const _PairsCard({
    super.key,
    required this.shown,
    required this.matched,
    required this.icon,
    required this.label,
    required this.game,
    required this.fill,
    required this.mark,
    required this.face,
    required this.ok,
    required this.duration,
    required this.pulseId,
    required this.pulseMatch,
    required this.reduced,
    required this.onTap,
  });
  final bool shown, matched, pulseMatch, reduced;
  final IconData icon;
  final String label;
  final Color game, fill, mark, face, ok;
  final Duration duration;
  final int pulseId;
  final VoidCallback onTap;

  static const _shadow = [
    BoxShadow(color: Color(0x24000000), offset: Offset(0, 4), blurRadius: 12),
  ];

  @override
  Widget build(BuildContext context) {
    final radius = BorderRadius.circular(12);
    return Semantics(
      button: true,
      label: label,
      excludeSemantics: true,
      onTap: onTap,
      child: GestureDetector(
        behavior: HitTestBehavior.opaque,
        onTap: onTap,
        child: LayoutBuilder(
          builder: (context, box) {
            final size = math.min(box.maxWidth, box.maxHeight);
            return _pulse(_flip(radius, size));
          },
        ),
      ),
    );
  }

  // The pop (scale 1.08 at the middle) or the shake (4 px left at a quarter, right at three).
  Widget _pulse(Widget child) {
    if (pulseId == 0 || reduced) return child;
    return TweenAnimationBuilder<double>(
      key: ValueKey('pulse.$pulseId'),
      tween: Tween(begin: 0, end: 1),
      duration: Duration(milliseconds: pulseMatch ? 320 : 300),
      curve: Curves.ease,
      child: child,
      builder: (context, t, c) {
        if (pulseMatch) {
          return Transform.scale(
            scale: 1 + .08 * (1 - (2 * t - 1).abs()),
            child: c,
          );
        }
        final x = t < .25
            ? -4 * (t / .25)
            : t < .75
            ? -4 + 8 * ((t - .25) / .5)
            : 4 * (1 - (t - .75) / .25);
        return Transform.translate(offset: Offset(x, 0), child: c);
      },
    );
  }

  Widget _flip(BorderRadius radius, double size) =>
      TweenAnimationBuilder<double>(
        tween: Tween(end: shown ? 1 : 0),
        duration: duration,
        builder: (context, v, _) {
          final front = v >= 0.5;
          return Transform(
            alignment: Alignment.center,
            transform: Matrix4.identity()
              ..setEntry(3, 2, 1 / 700 * 1.0)
              ..rotateY(v * math.pi),
            child: front
                ? Transform(
                    alignment: Alignment.center,
                    transform: Matrix4.rotationY(math.pi),
                    child: Container(
                      decoration: BoxDecoration(
                        color: face,
                        borderRadius: radius,
                        border: Border.all(
                          color: matched
                              ? ok
                              : Color.lerp(_onBrand, game, .55)!,
                          width: 2,
                        ),
                        boxShadow: matched ? null : _shadow,
                      ),
                      child: Center(
                        child: Icon(
                          icon,
                          color: _onBrand.withValues(alpha: matched ? .6 : 1),
                          size: size * .62,
                        ),
                      ),
                    ),
                  )
                : Container(
                    decoration: BoxDecoration(
                      color: fill,
                      borderRadius: radius,
                      border: Border.all(color: mark.withValues(alpha: .4)),
                      boxShadow: _shadow,
                    ),
                    child: Center(
                      child: Text(
                        '?',
                        style: TextStyle(
                          fontSize: size * .46,
                          height: 1,
                          fontWeight: FontWeight.w700,
                          color: mark,
                        ),
                      ),
                    ),
                  ),
          );
        },
      );
}
