// Mini games (lib/data/mini_games.dart, docs/mini-games-spec.md): what a round pays, the bests, sync
// and the picker.
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:sgbus_timings/data/mini_games.dart';
import 'package:sgbus_timings/data/rewards.dart';
import 'package:sgbus_timings/data/store.dart';
import 'package:sgbus_timings/features/games/games.dart';
import 'package:sgbus_timings/theme/theme.dart';

void main() {
  setUp(() => Store.memory());

  test('a round pays points over perCoin, 1 to 25, and nothing for no points', () {
    expect(MiniGames.coinsFor('snake', 0), 0);
    expect(MiniGames.coinsFor('snake', 1), 1);
    expect(MiniGames.coinsFor('snake', 125), 5);
    for (final g in MiniGames.all) {
      expect(MiniGames.coinsFor(g.id, 10000000), 25, reason: g.id);
    }
    expect(MiniGames.coinsFor('nope', 50), 0);
    expect(MiniGames.all.map((g) => g.id), ['2048', 'snake', 'stack', 'blocks', 'pairs', 'station', 'lines', 'wordrain', 'livewire', 'flow', 'queens']);
    expect(MiniGames.all.where((g) => g.canQuit).map((g) => g.id), ['2048', 'livewire', 'flow', 'queens']);
    // Points to a coin, as the site's js/games.js.
    expect({for (final g in MiniGames.all) g.id: g.perCoin}, {'2048': 170, 'snake': 25, 'stack': 40, 'blocks': 150, 'pairs': 29, 'station': 26, 'lines': 60, 'wordrain': 25, 'livewire': 36, 'flow': 36, 'queens': 36});
    expect(MiniGames.coinsFor('livewire', 900), 25);
    expect(MiniGames.coinsFor('flow', 900), 25);
  });

  test('a round over pays coins, counts and keeps the best', () {
    final a = MiniGames.roundOver('snake', 125);
    expect(a, (coins: 5, newBest: true));
    expect(Coins.balance, 5);
    expect(Coins.log.first['why'], 'game');
    expect(Coins.log.first['game'], 'snake');
    expect(Coins.log.first['points'], 125);
    final b = MiniGames.roundOver('snake', 50);
    expect(b, (coins: 2, newBest: false));
    expect(MiniGames.best('snake'), 125);
    expect(MiniGames.played()['snake'], 2);
    expect(MiniGames.roundOver('snake', 0).coins, 0);
    expect(Coins.balance, 7);
  });

  test('sync: clean, key and merge keep the higher best and take nothing away', () {
    expect(MiniGames.syncList(), isEmpty);
    expect(MiniGames.syncClean({'best': {'nope': 5}}), isNull);
    expect(MiniGames.syncClean({'best': {'snake': -1, 'pairs': 'x', '2048': 100.0, 'stack': 7}}), {'best': {'2048': 100, 'stack': 7}});
    expect(MiniGames.syncKey({'best': {'stack': 7, '2048': 100}}), 'games:2048=100,stack=7');
    MiniGames.roundOver('snake', 20);
    MiniGames.roundOver('stack', 9);
    expect(MiniGames.syncList(), [{'best': {'snake': 20, 'stack': 9}}]);
    expect(MiniGames.merge({'best': {'snake': 10, 'stack': 12, 'pairs': 3}}), isTrue);
    expect(MiniGames.bests(), {'snake': 20, 'stack': 12, 'pairs': 3});
    expect(MiniGames.merge({'best': {'snake': 10}}), isFalse);
  });

  testWidgets('the picker lists the eleven games, and a game opens and ends a round', (t) async {
    Store.memory();
    MiniGames.roundOver('stack', 4);
    await t.pumpWidget(MaterialApp(theme: AppLook.I.theme(Brightness.light), home: const MiniGamesScreen()));
    await t.pump();
    expect(find.text('Eleven short games. Every round pays uwuCoins.'), findsOneWidget);
    for (final n in ['2048', 'Snake', 'Stack', 'Blocks', 'Pairs', 'Station guess', 'Line order', 'Word Rain', 'Live Wire', 'Flow', 'Queens']) {
      expect(find.text(n, skipOffstage: false), findsOneWidget, reason: n);
    }
    expect(find.text('Best: 4'), findsOneWidget);
    // A real-time game: its row has Pause and Restart, and Pause puts the veil over it.
    await t.tap(find.byKey(const ValueKey('game.stack')));
    for (var i = 0; i < 10; i++) {
      await t.pump(const Duration(milliseconds: 100));
    }
    expect(find.text('Drop each slab right on top'), findsNothing);
    expect(find.byTooltip('Restart'), findsOneWidget);
    await t.tap(find.byTooltip('Pause'));
    await t.pump(const Duration(milliseconds: 300));
    expect(find.text('Paused'), findsOneWidget);
    await t.tap(find.text('Tap to carry on'));
    await t.pump(const Duration(milliseconds: 300));
    expect(find.text('Paused'), findsNothing);
    // Back goes to the picker, and the round left pays nothing.
    await t.binding.handlePopRoute();
    for (var i = 0; i < 6; i++) {
      await t.pump(const Duration(milliseconds: 100));
    }
    expect(find.text('Best: 4'), findsOneWidget);
    expect(MiniGames.played()['stack'], 1);
    // A turn-based game has no Pause.
    await t.tap(find.byKey(const ValueKey('game.pairs')));
    for (var i = 0; i < 6; i++) {
      await t.pump(const Duration(milliseconds: 100));
    }
    expect(find.byTooltip('Pause'), findsNothing);
    expect(find.byTooltip('Restart'), findsOneWidget);
  });

  testWidgets('Quit, on 2048, Live Wire, Flow and Queens alone, ends the round where it is and pays its coins, once', (t) async {
    Store.memory();
    await t.pumpWidget(MaterialApp(theme: AppLook.I.theme(Brightness.light), home: const MiniGamesScreen(start: 'snake')));
    await t.pump();
    expect(find.text('Quit'), findsNothing);
    await t.pumpWidget(const SizedBox());
    // Live Wire has Pause too, and can be quit while paused.
    await t.pumpWidget(MaterialApp(theme: AppLook.I.theme(Brightness.light), home: const MiniGamesScreen(start: 'livewire')));
    await t.pump();
    await t.tap(find.byTooltip('Pause'));
    await t.pump();
    await t.tap(find.text('Quit'));
    await t.pump();
    expect(find.text('Round over'), findsOneWidget);
    expect(find.byTooltip('Carry on'), findsNothing, reason: 'nothing is paused now');
    expect(MiniGames.played()['livewire'], 1);
    await t.tap(find.text('Play again'));
    await t.pump();
    expect(find.text('Paused'), findsNothing);
    expect(find.text('Round over'), findsNothing);
    await t.pumpWidget(const SizedBox());
    await t.pumpWidget(MaterialApp(theme: AppLook.I.theme(Brightness.light), home: const MiniGamesScreen(start: '2048')));
    await t.pump();
    // No points yet: over, and nothing paid.
    await t.tap(find.text('Quit'));
    await t.pump();
    expect(find.text('Round over'), findsOneWidget);
    expect(Coins.balance, 0);
    await t.tap(find.text('Play again'));
    await t.pump();
    // The board's keys, until there are points.
    for (var i = 0; i < 24; i++) {
      await t.sendKeyEvent([LogicalKeyboardKey.arrowLeft, LogicalKeyboardKey.arrowDown, LogicalKeyboardKey.arrowRight, LogicalKeyboardKey.arrowUp][i % 4]);
      await t.pump(const Duration(milliseconds: 50));
    }
    expect(find.text('Round over'), findsNothing);
    await t.tap(find.text('Quit'));
    await t.pump();
    expect(find.text('Round over'), findsOneWidget);
    final points = MiniGames.best('2048');
    expect(points, greaterThan(0));
    expect(Coins.balance, MiniGames.coinsFor('2048', points));
    expect(find.text('+${Coins.balance} uwuCoins'), findsOneWidget);
    expect(MiniGames.played()['2048'], 2);
    // Over is over: no more moves, no more coins.
    await t.tap(find.text('Quit'), warnIfMissed: false);
    await t.sendKeyEvent(LogicalKeyboardKey.arrowLeft);
    await t.pump(const Duration(seconds: 2));
    expect(MiniGames.played()['2048'], 2);
    expect(Coins.log.length, 1);
  });

  testWidgets('every tap on a card, a button or a tile buzzes, the tiniest, once a tap', (t) async {
    Store.memory();
    final buzz = <String>[];
    t.binding.defaultBinaryMessenger.setMockMethodCallHandler(SystemChannels.platform, (call) async {
      if (call.method == 'HapticFeedback.vibrate') buzz.add('${call.arguments}');
      return null;
    });
    addTearDown(() => t.binding.defaultBinaryMessenger.setMockMethodCallHandler(SystemChannels.platform, null));
    // The 60 ms between buzzes is real time, so wait it out between taps.
    Future<void> gap() => t.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 80)));
    await t.pumpWidget(MaterialApp(theme: AppLook.I.theme(Brightness.light), home: const MiniGamesScreen()));
    await t.pump();
    await t.tap(find.byKey(const ValueKey('game.pairs')));
    for (var i = 0; i < 6; i++) {
      await t.pump(const Duration(milliseconds: 100));
    }
    expect(buzz, ['HapticFeedbackType.selectionClick'], reason: 'a card');
    await gap();
    await t.tap(find.byTooltip('Restart'));
    await t.pump(const Duration(milliseconds: 300));
    expect(buzz.length, 2, reason: 'a button');
    await gap();
    buzz.clear();
    // A tile: the game's own buzz for the same tap is left out.
    await t.tap(find.bySemanticsLabel(RegExp('Card 1')).first);
    await t.pump(const Duration(milliseconds: 300));
    expect(buzz, ['HapticFeedbackType.selectionClick'], reason: 'a tile, once');
  });
}
