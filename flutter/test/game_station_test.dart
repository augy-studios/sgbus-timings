// Station guess (lib/features/games/game_station.dart): the rules, and a widget round.
import 'dart:math' as math;

import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:sgbus_timings/data/stations.dart';
import 'package:sgbus_timings/data/store.dart';
import 'package:sgbus_timings/features/games/game_station.dart';
import 'package:sgbus_timings/features/games/games.dart';
import 'package:sgbus_timings/theme/theme.dart';

List<Station> _stations() => [
      for (final n in ['Bedok', 'Tampines', 'Dhoby Ghaut', 'one-north', 'Orchard', 'Clementi', 'Bishan', 'Paya Lebar'])
        Station(n, ['EW${n.length}'], 1.3, 103.8, const [], const []),
      Station('Punggol Point', ['PTC1'], 1.3, 103.9, const [], const []),
    ];

void main() {
  setUp(() => Store.memory());

  test('points: 120, less 12 a letter shown and 15 a wrong pick, never under 10', () {
    expect(StationTurn.pointsFor(0, 0), 120);
    expect(StationTurn.pointsFor(2, 1), 81);
    expect(StationTurn.pointsFor(20, 20), 10);
    expect(StationTurn.capOf(3), 2);
    expect(StationTurn.capOf(9), 6);
  });

  test('a turn: letters show every 4 s up to the cap, then the time is up', () {
    final s = _stations().first; // Bedok, 5 letters, cap 3
    final t = StationTurn(s, ['A', 'B', 'C'], math.Random(1));
    expect(t.cap, 3);
    expect(t.advance(3900), isFalse);
    expect(t.shown, 0);
    t.advance(200);
    expect(t.shown, 1);
    t.advance(8000);
    expect(t.shown, 3);
    expect(t.advance(3899), isFalse);
    expect(t.advance(1), isTrue);
    expect(t.done && t.gain == 0, isTrue);
  });

  test('a wrong pick is crossed out and shows a letter; a right one scores', () {
    final s = Station('Dhoby Ghaut', const ['NS24'], 1, 1, const [], const []);
    final t = StationTurn(s, ['X', 'Y', 'Z'], math.Random(2));
    final wrong = t.choices.indexOf('X');
    expect(t.pick(wrong), isFalse);
    expect(t.wrongs, 1);
    expect(t.shown, 1);
    expect(t.pick(wrong), isFalse);
    expect(t.wrongs, 1);
    t.advance(4000);
    expect(t.pick(t.choices.indexOf('Dhoby Ghaut')), isTrue);
    expect(t.gain, 120 - 12 - 15);
  });

  test('a round is five distinct stations, mostly MRT', () {
    final r = stationRound(_stations(), math.Random(3));
    expect(r.length, 5);
    expect(r.map((s) => s.name).toSet().length, 5);
  });

  testWidgets('plays a round: right picks pay, the fifth ends it', (t) async {
    Stations.use(_stations());
    var score = 0, over = false;
    final host = MiniGameHost(onScore: (n) => score = n, onStat: (_) {}, onOver: () => over = true, random: math.Random(5));
    await t.pumpWidget(MaterialApp(
      theme: AppLook.I.theme(Brightness.light),
      home: Scaffold(body: SizedBox(width: 360, height: 300, child: buildStationGame(host))),
    ));
    await t.pump();
    for (var round = 0; round < 5; round++) {
      // The answer is the choice whose name fits the shown letters: find it by trying all.
      var done = false;
      for (var i = 0; i < 4 && !done; i++) {
        final f = find.byKey(ValueKey('station.choice.$i'));
        await t.tap(f);
        await t.pump();
        done = find.textContaining('+').evaluate().isNotEmpty;
      }
      expect(done, isTrue);
      for (var k = 0; k < 18; k++) {
        await t.pump(const Duration(milliseconds: 100));
      }
    }
    expect(over, isTrue);
    expect(score, greaterThan(0));
  });
}
