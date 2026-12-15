// Prestige (docs/prestige-spec.md): once all nine Easter eggs are found, the uwuCoins page offers it;
// the eggs go back on the wheel, what they unlocked stays, and a feat not done is done.
import 'package:material_ui/material_ui.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sgbus_timings/data/eggs_data.dart';
import 'package:sgbus_timings/data/gta6.dart';
import 'package:sgbus_timings/data/rewards.dart';
import 'package:sgbus_timings/data/store.dart';
import 'package:sgbus_timings/data/when.dart';
import 'package:sgbus_timings/features/coins/coins.dart';
import 'package:sgbus_timings/theme/theme.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  setUp(() {
    Store.memory({});
    When.now = () => DateTime.utc(2026, 11, 7, 4);
    // An event's colours would come before the eggs on the wheel.
    Store.I.putJson(Gta6.key, {'at': 1, 'how': 'set'});
  });
  tearDown(() => When.now = DateTime.now);

  Future<void> open(WidgetTester t) async {
    AppLook.I.materialYou = true;
    t.view.physicalSize = const Size(412, 1600) * 3;
    t.view.devicePixelRatio = 3;
    addTearDown(t.view.reset);
    await t.pumpWidget(MaterialApp(theme: AppLook.I.theme(Brightness.light), home: const CoinsScreen()));
    await t.pump();
  }

  void findAll([int n = 9]) {
    for (final id in Feats.ids.take(n)) {
      Feats.found(id);
    }
  }

  final button = find.byKey(const ValueKey('prestige'));

  testWidgets('not offered with eight eggs, offered with nine', (t) async {
    findAll(8);
    await open(t);
    expect(button, findsNothing);
    Feats.found(Feats.ids.last);
    await open(t);
    expect(button, findsOneWidget);
    expect(find.textContaining('All nine found.'), findsOneWidget);
  });

  testWidgets('Cancel changes nothing', (t) async {
    findAll();
    await open(t);
    await t.tap(button);
    await t.pumpAndSettle();
    expect(find.text('Confirm prestige?'), findsOneWidget);
    expect(find.textContaining('You’ll be granted completion on 1 random feat.'), findsOneWidget);
    await t.tap(find.text('Cancel'));
    await t.pumpAndSettle();
    expect(Feats.eggs().length, 9);
    expect(Feats.prestigeLevel, 0);
    expect(Feats.done(), isEmpty);
    expect(Coins.balance, 0);
    expect(button, findsOneWidget);
  });

  testWidgets('Prestige: eggs back on the wheel, a feat done, the colours kept', (t) async {
    findAll();
    final presets = EggsData.presets().length;
    expect(presets, 8);
    expect(Feats.coloursUnlocked, isTrue);
    await open(t);
    await t.tap(button);
    await t.pumpAndSettle();
    await t.tap(find.byKey(const ValueKey('prestigeYes')));
    await t.pumpAndSettle();
    expect(Store.I.map('sgbus_eggs'), isEmpty);
    expect(Store.I.map('sgbus_eggs_ever').length, 9);
    expect(Store.I.get('sgbus_prestige'), '1');
    expect(Feats.done().length, 1);
    expect(Coins.balance, 100);
    expect(Coins.log.first['why'], 'feat');
    expect(Coins.log.first['n'], 100);
    expect(EggsData.presets().length, presets, reason: 'the presets are kept');
    expect(Feats.coloursUnlocked, isTrue);
    expect(Feats.settle(), isEmpty);
    // The page: the level, the note and button gone, what was said.
    expect(find.textContaining('★ Prestige 1'), findsOneWidget);
    expect(button, findsNothing);
    expect(find.textContaining('is done for you.'), findsOneWidget);
    expect(find.textContaining('0 of 9 Easter eggs found'), findsOneWidget);
    // The wheel's egg slot is an egg again.
    expect(Coins.eggsLeft().length, 9);
    expect(Coins.slotNow(0), isNull);
  });

  testWidgets('an egg won again: its colours are yours already, so 80 uwuCoins', (t) async {
    findAll();
    Feats.prestige();
    final before = Coins.balance;
    final got = Feats.found('ktm')!;
    expect(got.again, isTrue);
    expect(got.secrets, isEmpty);
    expect(got.preset, isNull);
    expect(Coins.balance, before + 80);
    expect(Coins.log.first['why'], 'eggAgain');
    expect(Coins.log.first['n'], 80);
    expect(coinEntryWords(Coins.log.first).what, 'An Easter egg found again');
    expect(Feats.eggs(), ['ktm']);

    // An egg link says so in words.
    final r = Coins.eggLinkPrize();
    expect(r.egg, isNotNull);
    expect(r.got!.again, isTrue);
    expect(r.coins, 80);
    expect(eggLinkWords(r).$2, 'Its colours are already yours. Here’s 80 uwuCoins for finding it again.');

    // And the wheel does the same.
    Coins.setBalance(1000);
    final spun = Coins.spin;
    for (var i = 0; i < 400 && Coins.eggsLeft().isNotEmpty; i++) {
      final s = spun()!;
      if (s.egg != null) {
        expect(s.got!.again, isTrue);
        expect(s.coins, 80);
        Coins.setBalance(1000);
      }
    }
    expect(Coins.eggsLeft(), isEmpty);
  });

  testWidgets('every feat done already: 100 uwuCoins instead, with the reason prestige', (t) async {
    final now = When.nowMs();
    Store.I.putJson('sgbus_feats', {for (final id in Feats.ids) id: now});
    findAll();
    await open(t);
    await t.tap(button);
    await t.pumpAndSettle();
    await t.tap(find.byKey(const ValueKey('prestigeYes')));
    await t.pumpAndSettle();
    expect(Coins.balance, 100);
    expect(Coins.log.first['why'], 'prestige');
    expect(Coins.log.first['n'], 100);
    expect(coinEntryWords(Coins.log.first).what, 'Prestige');
    expect(find.textContaining('Every feat’s done already, so here’s 100 uwuCoins.'), findsOneWidget);
  });

  testWidgets('a second round: ★ Prestige 2, and the eggs found stay in the ever list', (t) async {
    findAll();
    Feats.prestige();
    findAll();
    expect(Feats.canPrestige, isTrue);
    await open(t);
    await t.tap(button);
    await t.pumpAndSettle();
    await t.tap(find.byKey(const ValueKey('prestigeYes')));
    await t.pumpAndSettle();
    expect(find.textContaining('★ Prestige 2'), findsOneWidget);
    expect(Feats.done().length, 2);
    expect(Store.I.map('sgbus_eggs_ever').length, 9);
    expect(Feats.prestige(), isNull, reason: 'not without nine eggs found this round');
  });

  syncTests();

  test('sgbus_eggs_ever is filled from sgbus_eggs when it is missing', () {
    Store.I.putJson('sgbus_eggs', {'ktm': 5});
    expect(EggsData.everFound(), ['ktm']);
    Feats.settle();
    expect(Store.I.map('sgbus_eggs_ever')['ktm'], 5);
  });
}

// Sync's `eggs` kind (Feats.mergeSync, in step with the site's js/sync.js).
void syncTests() {
  group('sync: eggs, feats and Prestige', () {
    setUp(() {
      Store.memory({});
      When.now = () => DateTime.utc(2026, 11, 7, 4);
    });

    Map item(int level, List<String> eggs, List<String> ever, List<String> feats) => Feats.syncClean({
          'level': level,
          'eggs': {for (final e in eggs) e: 10},
          'ever': {for (final e in ever) e: 10},
          'feats': {for (final e in feats) e: 20},
        })!;

    test('nothing to offer with nothing', () => expect(Feats.syncList(), isEmpty));

    test('the higher level wins its round’s eggs; ever and feats are both together; no coins', () {
      Store.I.putJson('sgbus_eggs', {'ktm': 5, 'long': 5});
      Store.I.putJson('sgbus_feats', {'ktm': 7});
      Store.I.put('sgbus_prestige', '1');
      expect(Feats.mergeSync(item(2, ['up'], ['up', 'down'], ['ktm', 'up'])), isTrue);
      expect(Store.I.get('sgbus_prestige'), '2');
      expect(Feats.eggs(), ['up']);
      expect(EggsData.everFound().toSet(), {'up', 'down', 'ktm', 'long'});
      expect(Store.I.map('sgbus_feats')['ktm'], 7, reason: 'the earlier date');
      expect(Feats.done().toSet(), {'ktm', 'up'});
      expect(Coins.balance, 0, reason: 'a feat new here pays nothing');
      expect(Feats.told(), contains('feat:up'), reason: 'and is not said later');
      // Presets settle from ever, and Your colours unlocks.
      expect(Feats.coloursUnlocked, isTrue);
      expect(EggsData.presets().length, 4);
    });

    test('a lower level keeps this round’s eggs; the same level joins them', () {
      Store.I.putJson('sgbus_eggs', {'ktm': 5});
      Store.I.put('sgbus_prestige', '2');
      Feats.mergeSync(item(1, ['up'], ['up'], []));
      expect(Feats.eggs(), ['ktm']);
      expect(Store.I.get('sgbus_prestige'), '2');
      Feats.mergeSync(item(2, ['up'], ['up'], []));
      expect(Feats.eggs().toSet(), {'ktm', 'up'});
    });

    test('an identical item is already there, and a bad one is dropped', () {
      Store.I.putJson('sgbus_eggs', {'ktm': 5});
      final mine = Feats.syncList().single;
      expect(Feats.syncKey(Feats.syncClean(mine)!), Feats.syncKey(mine));
      expect(Feats.syncClean({'level': -1}), isNull);
      expect(Feats.syncClean({'level': 'x'}), isNull);
      expect(Feats.syncClean({'level': 1, 'eggs': {'nope': 3}})!['eggs'], isEmpty);
    });
  });
}
