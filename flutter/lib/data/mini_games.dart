// Mini games (docs/mini-games-spec.md, the site's js/games.js): what each game is, the coins a round
// pays, and the best scores kept under sgbus_games as { best: { id: points }, played: { id: rounds } }
// and synced (kind games). In step with the site's js/games.js.
import 'dart:math' as math;

import 'package:material_ui/material_ui.dart';

import '../i18n/i18n.dart';
import 'rewards.dart';
import 'store.dart';

class MiniGameInfo {
  const MiniGameInfo(this.id, this._name, this._hint, this.colour, this.icon, this.realTime, this.aspect, this.perCoin, {this.canQuit = false, this.art});
  final String id;
  final String _name, _hint;
  final Color colour;
  final IconData icon;

  /// One of the place icons (LucideIcon) to wear instead, where Material has none that fits.
  final String? art;

  /// Whether it runs on a clock (and so has Pause).
  final bool realTime;

  /// The field's width over its height.
  final double aspect;

  /// Points to a coin.
  final int perCoin;

  /// Whether it has Quit, which ends the round where it is and pays for its points (a round can go
  /// on for long).
  final bool canQuit;

  String name() => tr('games.$id', _name);
  String hint() => tr('games.$id.hint', _hint);
}

class MiniGames extends ChangeNotifier {
  MiniGames._();
  static final MiniGames I = MiniGames._();

  static const key = 'sgbus_games';
  static const maxRoundCoins = 25;

  static const all = <MiniGameInfo>[
    MiniGameInfo('2048', '2048', 'Slide tiles to merge', Color(0xFFF59563), Icons.grid_4x4, false, 1, 170, canQuit: true),
    MiniGameInfo('snake', 'Snake', 'Eat, grow, don’t bite yourself', Color(0xFF26A69A), Icons.gesture, true, 1, 25),
    MiniGameInfo('stack', 'Stack', 'Drop each slab right on top', Color(0xFFEC407A), Icons.layers, true, 0.75, 40),
    MiniGameInfo('blocks', 'Blocks', 'Fit the shapes, clear lines', Color(0xFF7E57C2), Icons.dashboard, true, 0.7, 150),
    MiniGameInfo('pairs', 'Pairs', 'Flip cards, find the match', Color(0xFF42A5F5), Icons.style, false, 1, 29),
    MiniGameInfo('station', 'Station guess', 'Name the station, letter by letter', Color(0xFFD42E12), Icons.train, true, 1.2, 26),
    MiniGameInfo('lines', 'Line order', 'Which station comes next?', Color(0xFF009645), Icons.linear_scale, false, 1.2, 60),
    MiniGameInfo('wordrain', 'Word Rain', 'Type the words before they land', Color(0xFF29B6F6), Icons.water_drop, true, 0.75, 25),
    MiniGameInfo('livewire', 'Live Wire', 'Join each pair, never cross', Color(0xFF14A3A8), Icons.polyline, true, 0.68, 36, canQuit: true),
    MiniGameInfo('flow', 'Flow', 'One line, every number in order', Color(0xFF6A6CF6), Icons.route, true, 0.8, 36, canQuit: true),
    MiniGameInfo('queens', 'Queens', 'One a row, column and colour', Color(0xFFC2527A), Icons.grid_on, true, 0.74, 36, canQuit: true, art: 'crown'),
  ];

  static MiniGameInfo? byId(String id) => all.where((g) => g.id == id).firstOrNull;
  static List<String> get ids => [for (final g in all) g.id];

  /// What a round of `points` pays: 0 for none, else points / perCoin, at least 1 and at most
  /// [maxRoundCoins].
  static int coinsFor(String id, int points) {
    final g = byId(id);
    if (g == null || points <= 0) return 0;
    return (points / g.perCoin).round().clamp(1, maxRoundCoins);
  }

  static Map<String, int> _ints(Object? v) => {
        if (v is Map)
          for (final g in all)
            if (v[g.id] is num && (v[g.id] as num).isFinite && (v[g.id] as num) >= 0) g.id: (v[g.id] as num).toInt(),
      };

  static Map<String, int> bests() => _ints(Store.I.map(key)['best']);
  static Map<String, int> played() => _ints(Store.I.map(key)['played']);
  static int best(String id) => bests()[id] ?? 0;

  static void _write(Map<String, int> best, Map<String, int> played) {
    Store.I.putJson(key, {'best': best, 'played': played});
    I.notifyListeners();
  }

  /// A round over: pays its coins (History says which game), counts it and keeps the best.
  static ({int coins, bool newBest}) roundOver(String id, int points) {
    if (byId(id) == null) return (coins: 0, newBest: false);
    final p = math.max(0, points);
    final best = bests(), rounds = played();
    rounds[id] = (rounds[id] ?? 0) + 1;
    final newBest = p > (best[id] ?? 0);
    if (newBest) best[id] = p;
    _write(best, rounds);
    final coins = coinsFor(id, p);
    Coins.add(coins, info: {'why': 'game', 'game': id, 'points': p});
    return (coins: coins, newBest: newBest);
  }


  // ---------- sync (kind games) ----------

  /// This device's bests, as the one item Sync offers: nothing if it has none.
  static List<Map<String, Object?>> syncList() {
    final b = bests();
    return b.isEmpty ? [] : [{'best': b}];
  }

  /// What identifies an item: its bests.
  static String syncKey(Map item) {
    final b = _ints(item['best']);
    return 'games:${([for (final e in b.entries) '${e.key}=${e.value}']..sort()).join(',')}';
  }

  /// An item from the other device, checked: known games with whole-number bests, or null for none.
  static Map<String, Object?>? syncClean(Map raw) {
    final b = _ints(raw['best']);
    return b.isEmpty ? null : {'best': b};
  }

  /// Taking the other device's item: the higher best of each game, nothing taken away. True if
  /// anything changed.
  static bool merge(Map raw) {
    final theirs = _ints(raw['best']);
    final mine = bests();
    var changed = false;
    theirs.forEach((id, n) {
      if (n > (mine[id] ?? 0)) {
        mine[id] = n;
        changed = true;
      }
    });
    if (changed) _write(mine, played());
    return changed;
  }
}
