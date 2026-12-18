// A feat done any way counts for the team (the site's js/team.js, syncFeats, catchUp and fold), and
// Achievements' feats open to their parts (bug report 864K, the site's partsOf in js/eggs.js).
import 'package:material_ui/material_ui.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sgbus_timings/data/eggs_data.dart';
import 'package:sgbus_timings/data/rewards.dart';
import 'package:sgbus_timings/data/store.dart';
import 'package:sgbus_timings/data/when.dart';
import 'package:sgbus_timings/features/coins/coins.dart';
import 'package:sgbus_timings/features/team/team.dart';
import 'package:sgbus_timings/theme/theme.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  const joinedAt = 1000;
  Map<String, dynamic> me() => TeamRun.mine()!;

  setUp(() {
    Store.memory({});
    When.now = () => DateTime.utc(2026, 12, 18, 4);
    Store.I.putJson(TeamRun.key, {
      'id': 'abcde12345',
      'name': 'Night Owls',
      'member': {'id': 'memberaaaa', 'secret': 's3cret'},
      'joinedAt': joinedAt,
    });
  });
  tearDown(() => When.now = DateTime.now);

  List<Map> feats() => TeamRun.outbox().where((e) => e['kind'] == 'feat').toList();

  group('a feat the team doesn’t have yet is sent to it', () {
    test('one done after joining goes once, by an id made from the member and the feat', () {
      Store.I.putJson(EggsData.featsKey, {'ends': When.nowMs()});
      expect(TeamRun.syncFeats(me()), 1);
      expect(feats().single, {'eid': 'memberaaaa-f-ends', 'kind': 'feat', 'data': {'feat': 'ends'}});
      expect(TeamRun.syncFeats(me()), 0, reason: 'sent once');
      expect(feats().length, 1);
    });

    test('the one a Prestige does for you goes, as any other', () {
      for (final id in Feats.ids) {
        Feats.found(id);
      }
      // All but one done long before joining.
      Store.I.putJson(EggsData.featsKey, {for (final id in Feats.ids) if (id != 'hundred') id: 1});
      final r = Feats.prestige();
      expect(r?.feat, 'hundred');
      expect(TeamRun.syncFeats(me()), 1);
      expect(feats().single['data'], {'feat': 'hundred'});
    });

    test('one done before joining is left, unless it’s the catch-up', () {
      Store.I.putJson(EggsData.featsKey, {'lines': 5});
      expect(TeamRun.syncFeats(me()), 0);
      expect(TeamRun.syncFeats(me(), all: true), 1);
    });

    test('one the team itself gave you isn’t sent back', () {
      Store.I.putJson(EggsData.featsKey, {'long': When.nowMs()});
      Store.I.putJson(Feats.teamFeatsKey, {'long': {'team': 'Night Owls', 'at': When.nowMs()}});
      expect(TeamRun.syncFeats(me()), 0);
      expect(feats(), isEmpty);
    });
  });

  group('the one-time catch-up', () {
    test('sends every feat done, once, and marks itself done', () {
      Store.I.putJson(EggsData.featsKey, {'lines': 5, 'up': 6});
      TeamRun.catchUp();
      expect(feats().map((e) => (e['data'] as Map)['feat']).toSet(), {'lines', 'up'});
      expect(Store.I.get(TeamRun.catchUpKey), '1');
      // Again, with the outbox sent and the feats forgotten as sent: it doesn't run.
      Store.I.put(TeamRun.outboxKey, null);
      TeamRun.catchUp();
      expect(feats(), isEmpty);
    });

    test('sent again after the sent list is lost, it has the same ids, so the server takes each once', () {
      Store.I.putJson(EggsData.featsKey, {'lines': 5});
      TeamRun.catchUp();
      final first = feats().single['eid'];
      Store.I.put(TeamRun.sentKey, null);
      Store.I.put(TeamRun.catchUpKey, null);
      TeamRun.catchUp();
      expect(feats().single['eid'], first);
      expect(feats().length, 1, reason: 'not queued twice either');
    });

    test('not in a team: nothing sent, and later joining sends only what’s done after', () {
      Store.I.put(TeamRun.key, null);
      Store.I.putJson(EggsData.featsKey, {'lines': 5});
      TeamRun.catchUp();
      expect(TeamRun.outbox(), isEmpty);
      expect(Store.I.get(TeamRun.catchUpKey), '1');
      Store.I.putJson(TeamRun.key, {
        'id': 'abcde12345',
        'name': 'Night Owls',
        'member': {'id': 'memberaaaa', 'secret': 's'},
        'joinedAt': When.nowMs(),
      });
      TeamRun.catchUp();
      expect(TeamRun.syncFeats(me()), 0);
    });
  });

  test('fold: a feat sent as itself is done for the team, with its progress full; an unknown one isn’t', () {
    final f = TeamRun.fold({
      'members': [
        {'id': 'a', 'name': 'a', 'joinedAt': 0}
      ],
      'events': [
        {'eid': 'a-f-up', 'member': 'a', 'kind': 'feat', 'data': {'feat': 'up'}, 'at': 5},
        {'eid': 'a-f-x', 'member': 'a', 'kind': 'feat', 'data': {'feat': 'nope'}, 'at': 6},
        {'eid': 'a-f-long', 'member': 'a', 'kind': 'feat', 'data': {'feat': 'long'}, 'at': 7},
        {'eid': 'a-f-hundred', 'member': 'a', 'kind': 'feat', 'data': {'feat': 'hundred'}, 'at': 8},
      ],
    });
    expect(f.done.keys.toSet(), {'up', 'long', 'hundred'});
    expect(f.have['up'], (5, 5));
    expect(f.have['long'], (Feats.longMs, Feats.longMs));
    expect(f.have['hundred'], (100, 100));
  });

  group('bug report 8RE5: rides count towards the bus feats with the Easter egg found, and again', () {
    var now = DateTime.utc(2026, 12, 18, 4).millisecondsSinceEpoch;
    // A ride on bus `no`, seen at both ends in its time, as the location sees it.
    bool ride(String no, String trip) {
      When.now = () => DateTime.fromMillisecondsSinceEpoch(now, isUtc: true);
      final leg = {
        'kind': 'bus', 'service': no, 'route': no, 'label': 'Bus $no', 'minutes': 3,
        'points': [[1.347, 103.8546], [1.3298, 103.8544]],
      };
      final seen = <String, dynamic>{'fixes': 0, 'startAt': null, 'endAt': null, 'along': <int>[]};
      RideCheck.see(leg, seen, [1.347, 103.8546], 10);
      now += 4 * 60000;
      When.now = () => DateTime.fromMillisecondsSinceEpoch(now, isUtc: true);
      RideCheck.see(leg, seen, [1.3298, 103.8544], 10);
      return RideCheck.done(leg, seen, trip) == true;
    }

    int n(String no) => (((RideCheck.record()['buses'] as Map)[no] as Map?)?['n'] as num?)?.toInt() ?? 0;

    test('a second ride on the same bus is counted, and so is one on another bus of the set', () {
      Feats.found('up'); // the wheel gave its egg first
      expect(ride('56', 't1'), isTrue);
      expect(n('56'), 1);
      expect(Feats.progress().firstWhere((p) => p.id == 'up').have, 1);
      expect(ride('56', 't2'), isTrue);
      expect(n('56'), 2, reason: 'counted again, though the egg is found and the bus was ridden');
      expect(ride('12', 't3'), isTrue);
      expect(n('12'), 1);
      expect(Feats.progress().firstWhere((p) => p.id == 'up').have, 2);
      expect(Feats.done(), isNot(contains('up')));
    });

    test('the last bus of the set does the feat, the egg already found', () {
      Feats.found('up');
      for (final (i, no) in ['12', '34', '56', '78'].indexed) {
        ride(no, 't$i');
      }
      expect(Feats.done(), isNot(contains('up')));
      expect(ride('90', 't9'), isTrue);
      expect(Feats.done(), contains('up'));
      expect(Feats.progress().firstWhere((p) => p.id == 'up').parts!.every((p) => p.done), isTrue);
    });
  });

  group('Achievements: a feat opens to what’s done and what’s left', () {
    test('lines, buses, stops and stations, each ticked or not, by the names the app uses', () {
      Store.I.putJson(RideCheck.key, {
        'lines': {'EW': {'n': 1}, 'BP': {'n': 2}},
        'buses': {'12': {'n': 1}, '90': {'n': 3}},
        'trips': [],
      });
      Store.I.putJson(Feats.marksKey, {'first': {'01012': 1}, 'ends': {'TE1': 1, 'CG2': 1}});
      final all = {for (final p in Feats.progress()) p.id: p};
      final lines = all['lines']!.parts!;
      expect(lines.length, 9);
      expect(lines.where((p) => p.done).map((p) => p.label), ['EW Line', 'BP LRT']);
      expect(lines.firstWhere((p) => !p.done).label, 'NS Line');
      expect(all['up']!.parts!.map((p) => (p.label, p.done)), [('Bus 12', true), ('Bus 34', false), ('Bus 56', false), ('Bus 78', false), ('Bus 90', true)]);
      expect(all['down']!.parts!.every((p) => !p.done), isTrue);
      expect(all['first']!.parts!.map((p) => p.done), [true, false]);
      expect(all['first']!.parts!.map((p) => p.label), ['Stop 01012', 'Stop 99189'], reason: 'the code alone until the stops are known');
      expect(all['ends']!.parts!.map((p) => (p.label, p.done)), [('Tuas Link', false), ('Woodlands North', true), ('Punggol Coast', false), ('Changi Airport', true)]);
      for (final single in ['loop', 'long', 'ktm', 'hundred']) {
        expect(all[single]!.parts, isNull, reason: '$single is a single thing');
      }
    });

    test('a feat done has every part done, however it was done', () {
      Store.I.putJson(EggsData.featsKey, {'lines': 1, 'ends': 1});
      final all = {for (final p in Feats.progress()) p.id: p};
      expect(all['lines']!.parts!.every((p) => p.done), isTrue);
      expect(all['ends']!.parts!.every((p) => p.done), isTrue);
      expect(all['up']!.parts!.every((p) => p.done), isFalse);
    });

    Future<void> open(WidgetTester t) async {
      AppLook.I.materialYou = true;
      t.view.physicalSize = const Size(412, 3200) * 3;
      t.view.devicePixelRatio = 3;
      addTearDown(t.view.reset);
      await t.pumpWidget(MaterialApp(theme: AppLook.I.theme(Brightness.light), home: const AchievementsScreen()));
      await t.pump();
    }

    testWidgets('tapped, a feat opens its list, and again shuts it; each is a button with a label', (t) async {
      Store.I.putJson(RideCheck.key, {'lines': {}, 'buses': {'12': {'n': 1}}, 'trips': []});
      final sem = t.ensureSemantics();
      await open(t);
      expect(find.text('Bus 12'), findsNothing);
      final up = find.byKey(const ValueKey('feat-up'));
      expect(up, findsOneWidget);
      expect(t.getSemantics(up), isSemantics(isButton: true, hasTapAction: true, hasExpandedState: true, isExpanded: false));
      expect(t.getSemantics(up).label, startsWith('12, 34, 56, 78, 90, 1 of 5'));
      await t.tap(up);
      await t.pump();
      expect(find.text('Bus 12'), findsOneWidget);
      expect(find.text('Bus 34'), findsOneWidget);
      expect(find.bySemanticsLabel('Bus 12, Done'), findsOneWidget);
      expect(find.bySemanticsLabel('Bus 34, Not yet'), findsOneWidget);
      expect(find.byIcon(Icons.check_circle), findsOneWidget);
      expect(find.byIcon(Icons.radio_button_unchecked), findsNWidgets(4));
      await t.tap(up);
      await t.pump();
      expect(find.text('Bus 12'), findsNothing);
      sem.dispose();
    });

    testWidgets('a single feat opens to whether it’s done and what it takes; 100 rides to its count', (t) async {
      Store.I.putJson(RideCheck.key, {'lines': {'EW': {'n': 17}}, 'buses': {}, 'trips': []});
      await open(t);
      await t.tap(find.byKey(const ValueKey('feat-loop')));
      await t.tap(find.byKey(const ValueKey('feat-hundred')));
      await t.pump();
      expect(find.text('Not done yet. Go somewhere by way of a stop, and come back to where you started.'), findsOneWidget);
      expect(find.text('17 of 100 rides'), findsOneWidget);
    });
  });
}
