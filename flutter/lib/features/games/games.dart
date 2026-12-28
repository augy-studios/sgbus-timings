// Mini games (docs/mini-games-spec.md, the site's js/games.js): a plain picker, and the game in its
// place. Above the field one row (score, best, Quit, Pause, Restart); a veil for Paused and for Round over.
// A round over pays uwuCoins (data/mini_games.dart). The games are game_<id>.dart, built by
// game_builders.dart.
import 'dart:math' as math;

import 'package:flutter/foundation.dart';
import 'package:flutter/scheduler.dart';
import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';

import '../../app/nav.dart';
import '../../data/mini_games.dart';
import '../../data/rewards.dart';
import '../../i18n/i18n.dart';
import '../../theme/theme.dart';
import '../../widgets/common.dart';
import '../../widgets/place_icon.dart';
import 'game_builders.dart';

/// What a game is given: where to say its score, and whether it's paused.
class MiniGameHost {
  MiniGameHost({
    required void Function(int n) onScore,
    required void Function(String s) onStat,
    required VoidCallback onOver,
    ValueListenable<bool>? paused,
    math.Random? random,
  }) : _score = onScore,
       _stat = onStat,
       _over = onOver,
       paused = paused ?? ValueNotifier<bool>(false),
       random = random ?? math.Random();

  final void Function(int n) _score;
  final void Function(String s) _stat;
  final VoidCallback _over;

  /// The round's points so far.
  void score(int n) => _score(n);

  /// A short word beside the score (a level, lives), or '' for none.
  void stat(String s) => _stat(s);

  /// The round is over: its points are the last [score].
  void over() => _over();

  /// Set by a game that can be quit ([MiniGameInfo.canQuit]): ends the round where it is, through
  /// [over], so it's paid as any other.
  VoidCallback? onQuit;

  /// 'tap', 'hit' or 'win': a short buzz where the device has one.
  void haptic(String kind) => buzz(kind);

  static int _lastBuzz = 0;

  /// The buzz, as the site's games.js: 'tick' the tiniest (every tap on a button or tile, see
  /// [MiniGamesScreen]), 'tap' a move, 'hit' a bump, 'win' a good thing. One tap buzzes once: a
  /// 'tick' or 'tap' within 60 ms of the last buzz is left out; 'hit' and 'win' always come.
  static void buzz(String kind) {
    final now = DateTime.now().millisecondsSinceEpoch;
    if ((kind == 'tick' || kind == 'tap') && now - _lastBuzz < 60) return;
    _lastBuzz = now;
    switch (kind) {
      case 'hit':
        HapticFeedback.heavyImpact();
      case 'win':
        HapticFeedback.mediumImpact();
      default:
        HapticFeedback.selectionClick();
    }
  }

  /// True while paused: a game with a ticker stops it.
  final ValueListenable<bool> paused;
  final math.Random random;
}

/// Points as the site writes them (toLocaleString): 3,120.
String gamePoints(int n) => n.toString().replaceAllMapped(RegExp(r'\B(?=(\d{3})+(?!\d))'), (_) => ',');

/// The app's own font, for words a game's painter draws itself (a painter has no theme to inherit
/// from): set from the theme each time the game view is built.
TextStyle _gameFont = const TextStyle();

/// [style] in the app's own font, for a game's painter.
TextStyle gameText(TextStyle style) =>
    TextStyle(fontFamily: _gameFont.fontFamily, fontFamilyFallback: _gameFont.fontFamilyFallback).merge(style);

class MiniGamesScreen extends StatefulWidget {
  const MiniGamesScreen({super.key, this.start});

  /// A game to open straight into (for tests and the guide's screenshots).
  final String? start;

  static Future<void> open() => AppNav.push(const MiniGamesScreen(), name: 'games');

  @override
  State<MiniGamesScreen> createState() => _MiniGamesScreenState();
}

class _MiniGamesScreenState extends State<MiniGamesScreen> with WidgetsBindingObserver {
  MiniGameInfo? _game;
  int _round = 0;
  int _score = 0;
  String _stat = '';
  bool _over = false;
  ({int coins, bool newBest})? _result;
  final _paused = ValueNotifier<bool>(false);
  MiniGameHost? _host;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    final s = widget.start == null ? null : MiniGames.byId(widget.start!);
    if (s != null) _begin(s);
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _paused.dispose();
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state != AppLifecycleState.resumed) _pause();
  }

  void _pause() {
    final g = _game;
    if (g != null && g.realTime && !_over && !_paused.value) setState(() => _paused.value = true);
  }

  void _begin(MiniGameInfo g) {
    _game = g;
    _newRound();
  }

  void _newRound() {
    final round = ++_round;
    _score = 0;
    _stat = '';
    _over = false;
    _result = null;
    _paused.value = false;
    final g = _game!;
    // A stale game's late calls (after Restart) are ignored.
    _host = MiniGameHost(
      onScore: (n) {
        if (round == _round && !_over && mounted) _set(() => _score = n);
      },
      onStat: (s) {
        if (round == _round && !_over && mounted) _set(() => _stat = s);
      },
      onOver: () {
        if (round != _round || _over || !mounted) return;
        _over = true;
        _paused.value = false; // Quit from a pause: nothing's paused now
        final r = MiniGames.roundOver(g.id, _score);
        _set(() => _result = r);
      },
      paused: _paused,
    );
  }

  // A game may say its score while it's being built (its first stat in initState or build): then
  // the change waits for the frame to end, as setState can't run during a build.
  void _set(VoidCallback fn) {
    if (SchedulerBinding.instance.schedulerPhase == SchedulerPhase.persistentCallbacks) {
      fn();
      SchedulerBinding.instance.addPostFrameCallback((_) {
        if (mounted) setState(() {});
      });
    } else {
      setState(fn);
    }
  }

  void _toPicker() => setState(() {
    _game = null;
    _round++;
    _paused.value = false;
  });

  @override
  Widget build(BuildContext context) {
    final g = _game;
    return PopScope(
      canPop: g == null,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop && g != null) _toPicker();
      },
      child: SgScaffold(
        title: g?.name() ?? tr('games.title', 'Mini games'),
        // Every tap on a card, a button or the field (where the tiles are): the tiniest buzz.
        body: Listener(
          behavior: HitTestBehavior.translucent,
          onPointerDown: (_) => MiniGameHost.buzz('tick'),
          child: AnimatedSwitcher(
            duration: MediaQuery.disableAnimationsOf(context) ? Duration.zero : const Duration(milliseconds: 200),
            child: g == null
                ? _Picker(key: const ValueKey('picker'), onPick: (g) => setState(() => _begin(g)))
                : _GameView(
                    key: ValueKey('game-${g.id}'),
                    info: g,
                    round: _round,
                    host: _host!,
                    score: _score,
                    stat: _stat,
                    over: _over,
                    result: _result,
                    paused: _paused,
                    onPause: () => setState(() => _paused.value = !_paused.value),
                    onRestart: () => setState(_newRound),
                    onQuit: () => _host?.onQuit?.call(),
                  ),
          ),
        ),
      ),
    );
  }
}

// ---------- the picker ----------

class _Picker extends StatelessWidget {
  const _Picker({super.key, required this.onPick});
  final void Function(MiniGameInfo) onPick;

  @override
  Widget build(BuildContext context) {
    final sg = context.sg;
    return ListenableBuilder(
      listenable: MiniGames.I,
      builder: (context, _) => LayoutBuilder(
        builder: (context, c) {
          final cols = (c.maxWidth / 170).floor().clamp(2, 4);
          final scale = math.max(1.0, MediaQuery.textScalerOf(context).scale(14) / 14);
          final bests = MiniGames.bests();
          return ListView(
            padding: const EdgeInsets.fromLTRB(16, 8, 16, 32),
            children: [
              Text(
                tr('games.note', 'Eleven short games. Every round pays uwuCoins.'),
                style: TextStyle(color: sg.muted),
              ),
              const SizedBox(height: 12),
              GridView(
                shrinkWrap: true,
                physics: const NeverScrollableScrollPhysics(),
                gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
                  crossAxisCount: cols,
                  mainAxisSpacing: 12,
                  crossAxisSpacing: 12,
                  mainAxisExtent: 204 * scale,
                ),
                children: [for (final g in MiniGames.all) _Card(g, bests[g.id], () => onPick(g))],
              ),
            ],
          );
        },
      ),
    );
  }
}

class _Card extends StatelessWidget {
  const _Card(this.g, this.best, this.onTap);
  final MiniGameInfo g;
  final int? best;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final sg = context.sg;
    return Material(
      color: Colors.transparent,
      child: InkWell(
        key: ValueKey('game.${g.id}'),
        borderRadius: BorderRadius.circular(16),
        onTap: onTap,
        child: Ink(
          decoration: BoxDecoration(
            color: g.colour.withValues(alpha: 0.06),
            borderRadius: BorderRadius.circular(16),
            border: Border.all(color: g.colour, width: 1.5),
          ),
          padding: const EdgeInsets.all(12),
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Container(
                width: 56,
                height: 56,
                decoration: BoxDecoration(
                  color: g.colour.withValues(alpha: 0.2),
                  borderRadius: BorderRadius.circular(16),
                ),
                child: Center(child: PlaceIcon.of(g.art, g.icon, color: g.colour, size: 30)),
              ),
              const SizedBox(height: 10),
              Text(
                g.name(),
                textAlign: TextAlign.center,
                style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 16),
              ),
              const SizedBox(height: 4),
              Text(
                g.hint(),
                textAlign: TextAlign.center,
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(color: sg.muted, fontSize: 12.5),
              ),
              if (best != null && best! > 0) ...[
                const SizedBox(height: 4),
                Text(
                  tr('games.bestN', 'Best: {n}', {'n': gamePoints(best!)}),
                  style: TextStyle(color: sg.muted, fontSize: 12.5, fontWeight: FontWeight.w700),
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }
}

// ---------- a game ----------

class _GameView extends StatelessWidget {
  const _GameView({
    super.key,
    required this.info,
    required this.round,
    required this.host,
    required this.score,
    required this.stat,
    required this.over,
    required this.result,
    required this.paused,
    required this.onPause,
    required this.onRestart,
    required this.onQuit,
  });
  final MiniGameInfo info;
  final int round, score;
  final MiniGameHost host;
  final String stat;
  final bool over;
  final ({int coins, bool newBest})? result;
  final ValueNotifier<bool> paused;
  final VoidCallback onPause, onRestart, onQuit;

  @override
  Widget build(BuildContext context) {
    _gameFont = Theme.of(context).textTheme.bodyMedium ?? DefaultTextStyle.of(context).style;
    final sg = context.sg;
    final scheme = Theme.of(context).colorScheme;
    final best = math.max(MiniGames.best(info.id), score);
    Widget stat_(String label, String value) => Text.rich(
      TextSpan(
        children: [
          TextSpan(
            text: '$label ',
            style: TextStyle(color: sg.muted, fontSize: 13),
          ),
          TextSpan(
            text: value,
            style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 16),
          ),
        ],
      ),
    );
    // Never scrolled: a scroll view would take the games' vertical swipes (a drag wins the
    // gesture arena before a pan does). The field shrinks to fit instead.
    return ListView(
      physics: const NeverScrollableScrollPhysics(),
      padding: const EdgeInsets.fromLTRB(16, 8, 16, 32),
      children: [
        Center(
          child: ConstrainedBox(
            constraints: BoxConstraints(
              maxWidth: math
                  .min(480, (MediaQuery.sizeOf(context).height - 220) * info.aspect)
                  .clamp(220, 480)
                  .toDouble(),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Row(
                  children: [
                    Expanded(
                      child: Wrap(
                        spacing: 16,
                        crossAxisAlignment: WrapCrossAlignment.center,
                        children: [
                          stat_(tr('games.score', 'Score'), '${gamePoints(score)}${stat.isEmpty ? '' : ' · $stat'}'),
                          stat_(tr('games.best', 'Best'), gamePoints(best)),
                        ],
                      ),
                    ),
                    if (info.canQuit)
                      Tooltip(
                        message: tr('games.quitHint', 'End the round here and keep its points'),
                        child: TextButton(onPressed: over ? null : onQuit, child: Text(tr('games.quit', 'Quit'))),
                      ),
                    if (info.realTime)
                      ValueListenableBuilder<bool>(
                        valueListenable: paused,
                        builder: (context, p, _) => IconButton(
                          tooltip: p ? tr('games.resume', 'Carry on') : tr('games.pause', 'Pause'),
                          onPressed: over ? null : onPause,
                          icon: Icon(p ? Icons.play_arrow : Icons.pause),
                        ),
                      ),
                    IconButton(
                      tooltip: tr('games.restart', 'Restart'),
                      onPressed: onRestart,
                      icon: const Icon(Icons.refresh),
                    ),
                  ],
                ),
                const SizedBox(height: 8),
                AspectRatio(
                  aspectRatio: info.aspect,
                  child: ClipRRect(
                    borderRadius: BorderRadius.circular(16),
                    child: DecoratedBox(
                      decoration: BoxDecoration(
                        color: scheme.surfaceContainerHighest.withValues(alpha: 0.4),
                        border: Border.all(color: info.colour, width: 1.5),
                        borderRadius: BorderRadius.circular(16),
                      ),
                      child: Stack(
                        fit: StackFit.expand,
                        children: [
                          KeyedSubtree(
                            key: ValueKey('round-$round'),
                            child: (miniGameBuilders[info.id] ?? (_) => const SizedBox())(host),
                          ),
                          ValueListenableBuilder<bool>(
                            valueListenable: paused,
                            builder: (context, p, _) => p && !over
                                ? _Veil(
                                    onTap: onPause,
                                    children: [
                                      Text(
                                        tr('games.paused', 'Paused'),
                                        style: const TextStyle(fontSize: 22, fontWeight: FontWeight.bold),
                                      ),
                                      const SizedBox(height: 6),
                                      Text(
                                        tr('games.tapToResume', 'Tap to carry on'),
                                        style: TextStyle(color: sg.muted),
                                      ),
                                    ],
                                  )
                                : const SizedBox.shrink(),
                          ),
                          if (over)
                            _Veil(
                              children: [
                                Text(
                                  tr('games.over', 'Round over'),
                                  style: const TextStyle(fontSize: 22, fontWeight: FontWeight.bold),
                                ),
                                const SizedBox(height: 6),
                                Text(
                                  tr('games.points', '{n} points', {'n': gamePoints(score)}),
                                  style: const TextStyle(fontSize: 16),
                                ),
                                if (Coins.shown && (result?.coins ?? 0) > 0)
                                  Padding(
                                    padding: const EdgeInsets.only(top: 4),
                                    child: Text(
                                      tr('games.coinsWon', '+{n} uwuCoins', {'n': result!.coins}),
                                      style: TextStyle(color: sg.brandInk, fontWeight: FontWeight.w600),
                                    ),
                                  ),
                                if (result?.newBest == true)
                                  Padding(
                                    padding: const EdgeInsets.only(top: 4),
                                    child: Text(
                                      tr('games.newBest', 'New best!'),
                                      style: TextStyle(color: info.colour, fontWeight: FontWeight.bold),
                                    ),
                                  ),
                                const SizedBox(height: 14),
                                FilledButton(onPressed: onRestart, child: Text(tr('games.again', 'Play again'))),
                              ],
                            ),
                        ],
                      ),
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
      ],
    );
  }
}

class _Veil extends StatelessWidget {
  const _Veil({required this.children, this.onTap});
  final List<Widget> children;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) => SizedBox.expand(
    child: GestureDetector(
      behavior: HitTestBehavior.opaque,
      onTap: onTap,
      child: ColoredBox(
        color: Theme.of(context).colorScheme.surface.withValues(alpha: 0.88),
        child: Center(
          child: Column(mainAxisSize: MainAxisSize.min, children: children),
        ),
      ),
    ),
  );
}
