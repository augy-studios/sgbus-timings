// The sgbus terminal's commands (features/terminal/core.dart) against the screenshots' still
// data: what each says, in the words the site's js/sgbus-core.js uses.
import 'package:flutter_test/flutter_test.dart';
import 'package:sgbus_timings/api/api.dart';
import 'package:sgbus_timings/data/favs.dart';
import 'package:sgbus_timings/data/places.dart';
import 'package:sgbus_timings/data/store.dart';
import 'package:material_ui/material_ui.dart';
import 'package:sgbus_timings/features/terminal/core.dart';
import 'package:sgbus_timings/features/terminal/terminal.dart';
import 'package:sgbus_timings/theme/theme.dart';

import 'shots/harness.dart';

void main() {
  final printed = <String>[];
  late SgbusCore core;
  String said() => SgbusCore.visible(printed.join('\n'));

  setUp(() async {
    await stillData();
    printed.clear();
    core = SgbusCore(out: printed.add, clear: printed.clear, version: '2.4.0');
  });

  Future<String> run(String line) async {
    printed.clear();
    try {
      await core.run(SgbusCore.wordsOf(line));
    } catch (e) {
      core.report(e);
    }
    return said();
  }

  test('privacy: the privacy policy\'s link, in help and settings too', () async {
    final said = await run('privacy');
    expect(said, contains('https://sgbus.uwuapps.org/privacy'));
    expect(await run('help'), contains('sgbus privacy'));
    expect(await run('settings'), contains('Privacy policy: sgbus privacy'));
  });

  test('words and options, as a shell and the site read them', () {
    expect(SgbusCore.wordsOf('nav "Bedok Mall" \'home\' 22*'), ['nav', 'Bedok Mall', 'home', '22*']);
    final p = SgbusCore.parseArgs(['84009', '-w', '15', '--leave=08:30', '--day', 'tomorrow', '-d']);
    expect(p.args, ['84009']);
    expect(p.opts, {'watch': '15', 'leave': '08:30', 'day': 'tomorrow', 'details': true});
    expect(() => SgbusCore.parseArgs(['--nope']), throwsA(isA<Fail>()));
    expect(SgbusCore.busFilter('174, 175 174'), '174,175');
    expect(SgbusCore.busFilter('22*'), '22*');
    expect(SgbusCore.busFilter('hello world'), isNull);
    expect(SgbusCore.parseDays('mon,wed,fri'), [1, 3, 5]);
    expect(SgbusCore.daysText([1, 2, 3, 4, 5]), 'weekdays');
    expect(SgbusCore.parseHHMM('7:45'), '0745');
    expect(SgbusCore.remembered('calendar set https://x'), isFalse);
    expect(SgbusCore.remembered('favs'), isTrue);
  });

  test('colours are marks, and nothing else gets through', () {
    final line = SgbusCore.bold('Bedok\u001b[2J\u202eInt');
    expect(SgbusCore.visible(SgbusCore.clean('Bedok\u001b[2J\u202eInt')), 'Bedok[2JInt');
    expect(SgbusCore.visible(line).contains('Bedok'), isTrue);
    expect(SgbusCore.clean('a${SgbusCore.open}31${SgbusCore.shut}b'), 'a31b');
  });

  test("a stop's timings", () async {
    final s = await run('84009');
    expect(s, contains('Bedok Int (84009)'));
    expect(s, matches(RegExp(r'\b14\s+\d+ min|\b14\s+Arr')));
    final one = await run('84009 14');
    expect(one, contains('Bedok Int (84009)'));
    expect(one.split('\n').where((l) => RegExp(r'^\s*\*?\d').hasMatch(l)).every((l) => l.trim().startsWith('14')), isTrue);
    expect(await run('84009 hello world'), contains("isn't a list of buses"));
    expect(await run('99999'), contains("There's no bus stop 99999."));
  });

  test("a bus's route, and search", () async {
    expect(await run('14'), startsWith('Bus 14'));
    final s = await run('bus 14');
    expect(s, startsWith('Bus 14'));
    expect(s, contains('84009'));
    expect(await run('14'), isNot(startsWith('Bus 14')), reason: "right after its route, 14 is the route's 14th stop");
    final found = await run('search bedok int');
    expect(found, contains('84009'));
  });

  test('the route planner', () async {
    final s = await run('route 84009 17009');
    expect(s, contains('Bedok Int (84009) → '));
    expect(s, contains('straight between these stops'));
  });

  test('Navigate, from the fixture', () async {
    final s = await run('nav 84009 17009');
    expect(s, contains('to get there, by best:'));
    expect(s, contains('Way 1:'));
  });

  test('Navigate sorts, tags and prices its ways as the Linux one does', () async {
    expect(await run('nav 84009 17009 --sort fastest'), contains('by fastest:'));
    expect(await run('nav 84009 17009 --sort sideways'), contains('--sort wants best, fastest, walk, changes.'));
    final s = await run('nav 84009 17009');
    expect(s, matches(RegExp(r'Fastest|Least walking|Fewest changes')), reason: 'each way tagged with what it is best at');
    expect(s, contains('card fares by distance'));
  });

  test('trains: a station\'s next trains, how crowded, and lifts out', () async {
    expect(await run('trains tampines'), contains('Trains at Tampines'));
    final s = await run('trains EW2');
    expect(s, contains('Trains at'));
    expect(s, anyOf(contains('Timetable times from LTA'), contains('Live:')));
    expect(await run('trains nowhere at all'), contains('No MRT or LRT station matched'));
  });

  test('settings sort, fare and buses, and a place\'s buses, are Navigate\'s own', () async {
    expect(await run('settings sort walk'), contains('sort        walk'));
    expect(Store.I.get('sgbus_nav_sort'), isNotNull);
    expect(await run('settings fare student'), contains('fare        student'));
    expect(await run('settings fare gold'), contains('sgbus settings fare adult|student|senior|workfare'));
    expect(await run('settings buses 228 69'), contains('228,69'));
    expect(await run('settings buses none'), contains('buses       none'));
    await run('place set home 84009');
    expect(await run('place buses home 228'), contains('Buses to home: 228'));
    expect(await run('places'), contains('★ 228'));
    expect(await run('place buses nowhere 228'), contains("There's no place nowhere"));
    expect(await run('place buses home'), contains('No buses kept for home.'));
  });

  test('favourites, places and settings are the app\'s own', () async {
    expect(await run('fav add 84009'), contains('Saved Bedok Int (84009)'));
    expect(Favs.I.isStop('84009'), isTrue);
    expect(await run('fav bus add 14'), contains('Favourite buses: 14'));
    // An express bus is kept as LTA spells it, an old 10E put right, and taken out however it's typed.
    Favs.I.toggleBus('10E');
    expect(await run('fav bus add 10E 10e'), contains('Favourite buses: 14, 10e'));
    expect(Favs.I.isBus('10e'), isTrue);
    expect(await run('fav bus rm 10E'), isNot(contains('10')));
    expect(Favs.I.buses(), ['14']);
    expect(await run('favs'), contains('Bedok Int (84009)'));
    expect(await run('fav'), contains('Favourite stops'));
    expect(await run('fav rm 84009'), contains('Removed Bedok Int (84009)'));
    expect(Favs.I.isStop('84009'), isFalse);

    expect(await run('place set gym 84009'), contains('gym: Bedok Int'));
    expect(Places.custom().single['name'], 'gym');
    expect(await run('places'), contains('gym'));
    expect(core.complete('nav g').$1, contains('gym'));
    await run('place rm gym');
    expect(Places.custom(), isEmpty);

    expect(await run('settings pin.bus bottom'), contains('pin.bus     bottom'));
    expect(Favs.I.pin('bus'), 'bottom');
    await run('settings customs 45');
    expect(Store.I.get('sgbus_customs'), '45');
    await run('settings customs auto');
    expect(Store.I.get('sgbus_customs'), isNull);
    expect(await run('settings nope on'), contains("There's no setting nope."));
  });

  test('alerts and the weather', () async {
    expect(await run('alerts'), contains('Trains'));
    expect(await run('weather'), contains('Today in Singapore'));
  });

  test('alerts: Station lifts between Trains and Traffic, as the site\'s', () async {
    final still = Api.fake;
    Api.fake = (path) async => path.startsWith('service-alerts')
        ? {
            'train': {'Status': 1, 'AffectedSegments': [], 'Message': []},
            'traffic': [],
            'lifts': [
              {'codes': ['DT26'], 'station': 'MacPherson', 'id': 'B2L01', 'desc': 'Exit A street level – concourse'},
            ],
          }
        : still!(path);
    addTearDown(() => Api.fake = still);
    final said = await run('alerts');
    expect(said.indexOf('Station lifts'), allOf(greaterThan(said.indexOf('Trains')), lessThan(said.indexOf('Traffic'))));
    expect(said, contains('1 lift out of service'));
    expect(said, contains('MacPherson DT26  Exit A street level – concourse (lift B2L01)'));
  });

  test('lists are numbered, and a bare number right after one picks from it', () async {
    final list = await run('near 1.3247,103.9293');
    expect(list, matches(RegExp(r'^1\.  \d{5}', multiLine: true)));
    final first = core.offered()!.first;
    expect(first.words.single, matches(RegExp(r'^\d{5}$')));
    expect(await run('1'), contains('(${first.words.single})'), reason: 'its timings');
    expect(await run('22'), contains('Bus 22'), reason: 'after timings, a number is a bus again');
    expect(core.offered()!.first.words, [isA<String>(), '22'], reason: 'a stop on the route picked with the bus');
    expect(await run('3'), contains('22'));
    expect(await run('pick 1'), contains('22'), reason: 'pick reaches back to the last list');
    expect(await run('pick 99'), contains('sgbus pick <1 to'));
  });

  test('a way picked from nav keeps its ends and asks for that way', () async {
    await run('nav 84009 17009 --sort walk');
    final ways = core.offered()!;
    expect(ways.first.words, containsAllInOrder(['nav', '84009', '17009', '--way', '1', '--sort', 'walk']));
    expect(SgbusCore.commandText(['nav', 'Bedok Mall', 'home']), 'nav "Bedok Mall" home');
  });

  testWidgets('the screen: a list\'s numbered lines are tappable', (t) async {
    t.view.physicalSize = const Size(412, 1600);
    t.view.devicePixelRatio = 1;
    addTearDown(t.view.reset);
    await t.pumpWidget(MaterialApp(theme: AppLook.I.theme(Brightness.dark), home: const TerminalScreen()));
    await t.enterText(find.byType(TextField).first, 'near 1.3247,103.9293');
    await t.testTextInput.receiveAction(TextInputAction.done);
    await settle(t);
    final picks = find.byWidgetPredicate((w) => w.key is ValueKey && '${(w.key as ValueKey).value}'.startsWith('pick:'));
    expect(picks, findsNWidgets(SgbusCore.nearby));
    expect(find.textContaining('Tap one, or type its number.', findRichText: true), findsOneWidget);
    await t.tap(picks.at(1));
    await settle(t);
    expect(find.textContaining(RegExp(r'sgbus> \d{5}$'), findRichText: true), findsWidgets, reason: 'echoed as typed');
  });

  test('help, at the prompt without "sgbus"', () {
    final h = SgbusCore.visible(core.promptHelp());
    expect(h, startsWith('sgbus 2.4.0'));
    expect(h, contains('  favs [-w]'));
    expect(h, isNot(contains('sgbus favs')));
  });
}
