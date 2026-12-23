// A search that finds nothing, tried again as what was probably meant (docs/search-typos-spec.md):
// English and Malay by their spelling (lib/data/spelling.dart) and Chinese by its sound (`say` in
// rail-stations.json, lib/data/stations.dart), case for case as the site's
// scripts/search-typos-test.mjs, then the line saying so everywhere the app shows results.
import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:sgbus_timings/api/api.dart';
import 'package:sgbus_timings/api/net.dart';
import 'package:sgbus_timings/app/nav.dart';
import 'package:sgbus_timings/data/campus.dart';
import 'package:sgbus_timings/data/recents.dart';
import 'package:sgbus_timings/data/search.dart';
import 'package:sgbus_timings/data/spelling.dart';
import 'package:sgbus_timings/data/stations.dart';
import 'package:sgbus_timings/data/stops.dart';
import 'package:sgbus_timings/data/store.dart';
import 'package:sgbus_timings/desktop/command_bar.dart';
import 'package:sgbus_timings/features/timings/campus_ui.dart';
import 'package:sgbus_timings/features/reminders/stop_picker.dart';
import 'package:sgbus_timings/features/terminal/core.dart';
import 'package:sgbus_timings/features/timings/timings_page.dart';
import 'package:sgbus_timings/i18n/i18n.dart';
import 'package:sgbus_timings/theme/theme.dart';
import 'package:sgbus_timings/widgets/place_search.dart';

import 'shots/harness.dart';

const _rows = [
  ('84009', 'Bedok Int', 'Bedok Nth Dr', 1.3240, 103.9300), ('84031', 'Bedok Stn Exit A', 'New Upp Changi Rd', 1.3200, 103.9300),
  ('84501', 'Blk 109', 'Bedok Nth Rd', 1.3310, 103.9360), ('75009', 'Tampines Int', 'Tampines Ctrl 1', 1.3540, 103.9450),
  ('76051', 'Blk 897', 'Tampines St 81', 1.3490, 103.9330), ('28009', 'Jurong East Int', 'Jurong Gateway Rd', 1.3340, 103.7430),
  ('54009', 'Ang Mo Kio Int', 'Ang Mo Kio Ave 8', 1.3690, 103.8480), ('46009', 'Woodlands Int', 'Woodlands Sq', 1.4370, 103.7860),
  ('43009', 'Bt Batok Int', 'Bt Batok Ctrl', 1.3490, 103.7500), ('08057', 'Dhoby Ghaut Stn Exit B', 'Penang Rd', 1.2990, 103.8450),
  ('09047', 'Orchard Stn/Lucky Plaza', 'Orchard Rd', 1.3040, 103.8330), ('11401', 'Holland Village', 'Holland Rd', 1.3110, 103.7960),
];

final _data = jsonDecode(File('../main-site/data/rail-stations.json').readAsStringSync()) as Map;
final _say = _data['say'] as Map;

void _stationsAndStops({bool say = true}) {
  Stations.use([for (final s in _data['stations'] as List) Station.from(s as Map)], say ? _say : null);
  Stops.useRows([for (final (c, n, r, la, lo) in _rows) {'c': c, 'n': n, 'r': r, 'la': la, 'lo': lo}]);
}

String _heard(String q) {
  final h = Stations.match(q, 'zh-SG');
  return '${h.firstOrNull?.station.name ?? ''}:${Stations.fixedName(h)}';
}

String _note(String typed, String fixed) => 'Nothing for “$typed”. Showing “$fixed”.';
List<String> _codes(String q) => [for (final h in StopSearch.match(q).stops) h.stop.code];

Future<void> _show(WidgetTester t, Widget page) async {
  t.view.physicalSize = const Size(412, 1400);
  t.view.devicePixelRatio = 1;
  addTearDown(t.view.reset);
  await t.pumpWidget(MaterialApp(navigatorKey: AppNav.navigatorKey, theme: AppLook.I.theme(Brightness.light), home: page));
  await settle(t);
}

const _state = {'sgbus_tour': 'done', 'sgbus_first_run': 'done', 'sgbus_first_run_again': '1', 'sgbus_start': 'timings'};

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  setUp(() async {
    _stationsAndStops();
    await I18n.I.use('en', remember: false);
  });
  tearDown(() => I18n.I.use('en', remember: false));

  group('1. Chinese by its sound', () {
    for (final (typed, name, fixed) in [
      ('欲狼', 'Jurong East', '裕廊'), ('欲狼地铁站', 'Jurong East', '裕廊'), ('玉郎東', 'Jurong East', '裕廊东'), ('红毛桥', 'Ang Mo Kio', '宏茂桥'),
      ('今文泰', 'Clementi', '金文泰'), ('無落', 'Bedok', '勿洛'), ('中巴鲁', 'Tiong Bahru', '中峇鲁'), ('张宜机场', 'Changi Airport', '樟宜机场'),
    ]) {
      test('$typed finds $name, as $fixed', () => expect(_heard(typed), '$name:$fixed'));
    }
    test('sounds alike count when nothing sounds the same: 山巴旺 (shan) finds 三巴旺 (san)', () => expect(_heard('山巴旺'), 'Sembawang:三巴旺'));
    test('the right characters aren’t called wrong, with 站 after them or not', () {
      expect(_heard('裕廊'), 'Jurong East:');
      expect(_heard('裕廊站'), 'Jurong East:');
    });
    test('one character, or a place that’s no station, finds nothing', () {
      expect(Stations.match('椰', 'zh-SG'), isEmpty);
      expect(Stations.match('万里长城', 'zh-SG'), isEmpty);
    });
    test('every station is found by its own name and by the pinyin table', () {
      for (final s in Stations.all!) {
        final zh = [for (final r in s.zh.runes) String.fromCharCode(r)];
        final py = s.py.split(' ');
        expect(zh.length, py.length, reason: s.name);
        for (var i = 0; i < py.length; i++) {
          expect('${_say[py[i]]}', contains(zh[i]), reason: s.name);
        }
      }
    });
    test('a copy of the stations kept from before `say`: names as typed, and no crash', () {
      _stationsAndStops(say: false);
      expect(_heard('裕廊'), 'Jurong East:');
      expect(_heard('裕廊站'), 'Jurong East:');
      expect(_heard('欲狼'), ':');
      expect(StopSearch.match('欲狼').stops, isEmpty);
      expect(StopSearch.match('bedko').fixed, 'Bedok');
    });
  });

  group('2. English and Malay by their spelling', () {
    String fix(String q) => Spelling.fix(q, Spelling.vocab(Stops.all, Stations.all), (t) => StopSearch.search(t, limit: 1).stops.isNotEmpty);
    for (final (typed, fixed) in [
      ('bedko', 'Bedok'), ('tampnies', 'Tampines'), ('tampenis st 81', 'Tampines St 81'), ('blk 109 bedko', 'Blk 109 Bedok'), ('bedko mrt', 'Bedok MRT'),
      ('angmokio', 'Ang Mo Kio'), ('ang mo koi', 'Ang Mo Kio'), ('dhobi gaut', 'Dhoby Ghaut'), ('wood lands', 'Woodlands'), ('bedokint', 'Bedok Int'),
      ('bukti batok', 'Bukit Batok'), ('orchad rd', 'Orchard Rd'), ('jurnog', 'Jurong'), ('holand v', 'Holland v'),
    ]) {
      test('$typed is $fixed', () => expect(fix(typed), fixed));
    }
    for (final typed in ['asdfgh', 'xyz', 'mcdonalds', 'abc', '99999', '', '欲狼', 'a very long sentence about nothing that anyone would call a stop']) {
      test('"$typed" is left alone', () => expect(fix(typed), ''));
    }
    test('numbers stay as they were typed', () {
      expect(fix('tampenis st 82'), '');
      expect(Spelling.guess('tampenis st 82', Spelling.vocab(Stops.all, Stations.all)), 'Tampines St 82');
    });
    // Words that are right, near ones that are something else: real names, from the real stops.
    const others = ['Opp Southpoint', 'Kentish Lodge', 'Aft Baker St', 'Bef Hypermarket', 'Petrochem', 'Water', 'Cath', 'Wen', 'Cube', 'Kassim', 'Galmon', 'Mountbatten Stn', 'Stevens Stn', 'Tanah Merah', 'Siglap Ctr', 'Basin', 'Light Ctr', 'Southaven', "S'pore Zoo", 'Rochor Stn'];
    for (final typed in ['northpoint', 'dentist', 'hawker', 'petrol', 'weather', 'watten', 'cathay', 'when', 'jcube', 'nassim', 'gallop', 'mount e', 'stesen', 'takash', 'singap', 'badmin', 'tampines mall', 'zoom', 'doctor']) {
      test('$typed isn’t another place', () {
        Stops.useRows([
          for (final (c, n, r, la, lo) in _rows) {'c': c, 'n': n, 'r': r, 'la': la, 'lo': lo},
          for (final (i, n) in others.indexed) {'c': '${90001 + i}', 'n': n, 'r': '', 'la': 1.3, 'lo': 103.8},
        ]);
        expect(fix(typed), '');
      });
    }
    test('the first letter left out, or swapped with the next', () => expect([fix('edok'), fix('ebdok'), fix('vedok')], ['Bedok', 'Bedok', '']));
    test('far too long to be a stop: left alone, at once', () {
      expect(fix('bedko' * 5000), '');
      expect(fix('bedko ${'x' * 100}'), '');
    });
    test('distance: a swap of two letters next to each other is one', () {
      expect(Spelling.distance('bedko', 'bedok').whole, 1);
      expect(Spelling.distance('bedk', 'bedok').whole, 1);
      expect(Spelling.distance('tampn', 'tampines').start, 1);
    });
  });

  group('3. the searches', () {
    test('the main search: the stops of what was meant, and a note in each language', () async {
      for (final (lang, note) in [
        ('en', _note('tampnies', 'Tampines')),
        ('ms', 'Tiada hasil untuk “tampnies”. Menunjukkan “Tampines”.'),
        ('zh-SG', '找不到“tampnies”。显示“Tampines”的结果。'),
        ('ta', '“tampnies” க்கு எதுவும் இல்லை. “Tampines” காட்டப்படுகிறது.'),
      ]) {
        await I18n.I.use(lang, remember: false);
        expect(_codes('tampnies').toSet(), {'75009', '76051'}, reason: lang);
        expect(StopSearch.match('tampnies').note, note);
      }
    });
    test('欲狼: Jurong East’s stops, as 裕廊', () {
      final m = StopSearch.match('欲狼');
      expect((m.fixed, m.note), ('裕廊', _note('欲狼', '裕廊')));
      expect(_codes('欲狼'), contains('28009'));
      expect(m.stations.first.station.name, 'Jurong East');
    });
    test('nothing said for a search that found stops, or for nonsense', () {
      for (final q in ['bedok', '勿洛', 'tampin', 'asdfgh', '99999', '']) {
        expect(StopSearch.match(q).fixed, '', reason: q);
        expect(StopSearch.match(q).note, isNot(contains('Nothing for')), reason: q);
      }
      expect(_codes('asdfgh'), isEmpty);
    });
    test('Navigate, offline: the phone’s own places', () {
      final typo = PhonePlaces.find('tampnies');
      expect((typo.places.first.label, typo.fixed), ('Tampines station', 'Tampines'));
      final zh = PhonePlaces.find('欲狼');
      expect((zh.places.first.label, zh.fixed), ('Jurong East station', '裕廊'));
      expect(PhonePlaces.find('bedok').fixed, '');
      expect(PhonePlaces.find('asdfgh').places, isEmpty);
    });
    test('the terminal says it in the command line’s words', () async {
      final typo = await SgbusCore.matchStops('tampnies');
      expect(typo.note, 'Nothing for "tampnies". Showing "Tampines".');
      expect(typo.stops.map((s) => s.code), contains('75009'));
      final zh = await SgbusCore.matchStops('欲狼');
      expect(zh.note, 'Nothing for "欲狼". Showing "裕廊".');
      expect(zh.stops.map((s) => s.code), contains('28009'));
      expect((await SgbusCore.matchStops('tampines')).note, isNot(contains('Nothing for')));
      expect((await SgbusCore.matchStops('asdfgh')).stops, isEmpty);
    });
    test('the terminal says its one stop is a guess, where it shows no list', () async {
      Store.memory();
      final said = <String>[];
      final core = SgbusCore(out: said.add, clear: () {}, version: '1');
      expect(await core.resolveStop('holand village', 'Stop'), '11401');
      expect(said.single, contains('Nothing for "holand village". Showing "Holland Village".'));
      said.clear();
      expect(await core.resolveStop('holland village', 'Stop'), '11401');
      expect(said, isEmpty);
    });
    test('the desktop’s command bar: a guess only when nothing else matches, headed by the note', () {
      Store.memory();
      final hits = CommandSearch.search('tampnies');
      expect(hits.map((h) => h.title), contains('Tampines Int'));
      expect(hits.map((h) => h.section).toSet(), {_note('tampnies', 'Tampines')});
    });
  });

  group('4. the line on screen', () {
    Future<void> timings(WidgetTester t) async {
      await t.runAsync(() => stillData(state: _state));
      _stationsAndStops();
      await _show(t, onPage('timings', const TimingsPage()));
      await t.tap(find.byType(TextField).first);
    }

    testWidgets('the main search: above everything found, and a screen reader reaches it', (t) async {
      final semantics = t.ensureSemantics();
      await timings(t);
      await t.enterText(find.byType(TextField).first, '欲狼');
      await settle(t);
      final note = find.text(_note('欲狼', '裕廊'));
      expect(note, findsOneWidget);
      expect(t.getSemantics(find.bySemanticsLabel(_note('欲狼', '裕廊'))), isSemantics(isLiveRegion: true), reason: 'spoken as it comes up');
      final trains = find.text('Next trains at Jurong East MRT station');
      expect(trains, findsOneWidget);
      expect(t.getTopLeft(note).dy, lessThan(t.getTopLeft(trains).dy));
      expect(t.getTopLeft(note).dy, lessThan(t.getTopLeft(find.text('28009')).dy));
      await t.enterText(find.byType(TextField).first, 'bedok');
      await settle(t);
      expect(find.textContaining('Nothing for'), findsNothing);
      semantics.dispose();
    });

    testWidgets('a misspelt station has its trains too', (t) async {
      await timings(t);
      await t.enterText(find.byType(TextField).first, 'bedko mrt');
      await settle(t);
      expect(find.text(_note('bedko mrt', 'Bedok MRT')), findsOneWidget);
      expect(find.text('Next trains at Bedok MRT station'), findsOneWidget);
    });

    testWidgets('a campus shuttle’s stop isn’t corrected, on screen or by Enter', (t) async {
      await timings(t);
      // Kent Vale is only the shuttles' stop. A bus stop a letter away would be the guess.
      Stops.useRows([{'c': '99009', 'n': 'Kent Vane', 'r': '', 'la': 1.3, 'lo': 103.8}]);
      Campus.use({for (final f in ['nus', 'ntu', 'config', 'shuttles']) f: jsonDecode(File('../main-site/data/campus/$f.json').readAsStringSync())});
      expect(StopSearch.match('kent vale').fixed, 'Kent Vane');
      await t.enterText(find.byType(TextField).first, 'kent vale');
      await settle(t);
      expect(find.textContaining('Nothing for'), findsNothing);
      expect(find.text('99009'), findsNothing);
      expect(find.textContaining('Kent Vale'), findsOneWidget);
      await t.testTextInput.receiveAction(TextInputAction.search);
      await settle(t);
      expect(find.byType(CampusStopScreen), findsOneWidget);
    });

    testWidgets('Enter lists the stops of a guess', (t) async {
      await timings(t);
      await t.enterText(find.byType(TextField).first, 'tampnies');
      await t.testTextInput.receiveAction(TextInputAction.search);
      await settle(t);
      expect(find.text(_note('tampnies', 'Tampines')), findsOneWidget, reason: 'the list’s title');
      expect(find.byType(BottomSheet), findsOneWidget);
      expect(find.textContaining('Blk 897'), findsWidgets);
      expect(Recents.all().where((r) => r.kind == 'stop'), isEmpty);
    });

    testWidgets('Enter lists the only stop of a guess too, rather than opening it', (t) async {
      await timings(t);
      await t.enterText(find.byType(TextField).first, 'wodlands');
      await t.testTextInput.receiveAction(TextInputAction.search);
      await settle(t);
      expect(find.text(_note('wodlands', 'Woodlands')), findsOneWidget, reason: 'the list’s title');
      expect(find.byType(BottomSheet), findsOneWidget);
      expect(Recents.all().where((r) => r.kind == 'stop'), isEmpty);
    });

    testWidgets('a routine’s stop picker', (t) async {
      await t.runAsync(() => stillData(state: _state));
      _stationsAndStops();
      final semantics = t.ensureSemantics();
      await _show(t, Scaffold(body: SingleChildScrollView(child: RoutineStopPicker(selected: null, onPick: (_) {}))));
      await t.enterText(find.byType(TextField), 'tampnies');
      await settle(t);
      expect(find.bySemanticsLabel(_note('tampnies', 'Tampines')), findsOneWidget);
      expect(find.byKey(const ValueKey('routine-stop:75009')), findsOneWidget);
      semantics.dispose();
    });

    testWidgets('Navigate’s boxes: from /api/places’ `fixed`, and offline by themselves', (t) async {
      await t.runAsync(() => stillData(state: _state));
      _stationsAndStops();
      final semantics = t.ensureSemantics();
      Api.fake = (path) async {
        final u = Uri.parse('/$path');
        if (u.path != '/places') return null;
        return [
          {'kind': 'station', 'label': 'Bedok station', 'sub': 'EW5', 'code': 'EW5', 'lat': 1.324, 'lng': 103.93, if (u.queryParameters['q'] != 'bedok' && u.queryParameters['fix'] == '1') 'fixed': 'Bedok'},
        ];
      };
      addTearDown(() => Net.off.value = false);
      await _show(t, Scaffold(body: Builder(builder: (c) => TextButton(onPressed: () => pickPlace(c), child: const Text('go')))));
      await t.tap(find.text('go'));
      await settle(t);
      Future<void> type(String q) async {
        await t.enterText(find.byType(TextField), q);
        await t.pump(const Duration(milliseconds: 300));
        await settle(t);
      }

      await type('bedko');
      expect(t.getSemantics(find.bySemanticsLabel(_note('bedko', 'Bedok'))), isSemantics(isLiveRegion: true), reason: 'spoken as it comes up');
      expect(find.text('Bedok station'), findsOneWidget);
      await type('bedok');
      expect(find.textContaining('Nothing for'), findsNothing);
      Net.off.value = true;
      await type('tampnies');
      expect(find.bySemanticsLabel(_note('tampnies', 'Tampines')), findsOneWidget);
      expect(find.text('Tampines station'), findsOneWidget);
      semantics.dispose();
    });
  });
}
