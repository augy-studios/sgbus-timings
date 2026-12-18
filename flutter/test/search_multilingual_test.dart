// Stop and station search in other languages (lib/data/stations.dart, lib/data/search.dart), as the
// site's (scripts/search-multilingual-test.cjs and .mjs): a station is found by its Chinese or
// Tamil name, its pinyin or its Tamil in Latin letters, and so are the stops named after it
// ("Bedok Stn Exit B"), the app's language first, and its name shown in that language with the
// English beside it.
import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:sgbus_timings/data/search.dart';
import 'package:sgbus_timings/data/stations.dart';
import 'package:sgbus_timings/data/stops.dart';
import 'package:sgbus_timings/i18n/i18n.dart';
import 'package:sgbus_timings/widgets/station_name.dart';
import 'package:flutter/painting.dart';

final _stops = [
  {'c': '84009', 'n': 'Bedok Int', 'r': 'Bedok Central', 'la': 1.3240, 'lo': 103.9300},
  {'c': '84031', 'n': 'Bedok Stn Exit A', 'r': 'New Upp Changi Rd', 'la': 1.3200, 'lo': 103.9300},
  {'c': '84041', 'n': 'Bedok Stn Exit B', 'r': 'New Upp Changi Rd', 'la': 1.3201, 'lo': 103.9301},
  {'c': '84349', 'n': 'Opp Bedok Mall', 'r': 'Bedok North Ave 4', 'la': 1.3250, 'lo': 103.9290},
  {'c': '84111', 'n': 'Bedok North Stn', 'r': 'Bedok North St 3', 'la': 1.3350, 'lo': 103.9180},
  {'c': '75009', 'n': 'Tampines Int', 'r': 'Tampines Central', 'la': 1.3540, 'lo': 103.9450},
  {'c': '53001', 'n': 'Blk 1', 'r': 'Bishan St 11', 'la': 1.3500, 'lo': 103.8480},
  {'c': '53009', 'n': 'Bishan Int', 'r': 'Bishan Rd', 'la': 1.3510, 'lo': 103.8490},
  {'c': '28001', 'n': 'Blk 2', 'r': 'Jurong East St 13', 'la': 1.3330, 'lo': 103.7420},
  {'c': '28009', 'n': 'Jurong East Int', 'r': 'Jurong Gateway Rd', 'la': 1.3340, 'lo': 103.7430},
];

List<String> _codes(String q, {int limit = 20}) => [for (final h in StopSearch.match(q, limit: limit).stops) h.stop.code];
String _first(String q, [String? lang]) => Stations.match(q, lang).first.station.name;

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  setUp(() async {
    final data = jsonDecode(File('../main-site/data/rail-stations.json').readAsStringSync()) as Map;
    Stations.use([for (final s in data['stations'] as List) Station.from(s as Map)]);
    Stops.useRows(_stops);
    await I18n.I.use('en', remember: false);
  });
  tearDown(() => I18n.I.use('en', remember: false));

  test('every station has its names, and Malay where it has its own', () {
    for (final s in Stations.all!) {
      expect(s.zh, isNotEmpty, reason: s.name);
      expect(s.ta, isNotEmpty, reason: s.name);
      expect(s.py, matches(RegExp(r'^[a-zü ]+$')), reason: s.name);
      expect(s.tr, matches(RegExp(r'^[a-z ]+$')), reason: s.name);
    }
    expect(Stations.all!.firstWhere((s) => s.name == 'Botanic Gardens').ms, 'Kebun Bunga');
  });

  test('Bedok, every way of typing it: Chinese, pinyin joined and spaced, Tamil, Tamil in Latin letters spelt either way', () {
    for (final q in ['勿洛', 'wuluo', 'wu luo', 'Wu-Luo', 'பிடோக்', 'pitok', 'pidok', 'bitok', 'bidok', 'bedok', 'EW5']) {
      expect(_first(q), 'Bedok', reason: q);
    }
    expect(_first('lu zhou'), 'Oasis');
    expect(_first('jurong kilakku'), 'Jurong East');
    expect(Stations.match('kebun bunga').first.via, contains('ms'));
    expect(Stations.match('勿洛').first.via, {'zh'});
    expect(Stations.match('pitok').first.via, {'ta'});
    expect(Stations.match('勿洛').map((h) => h.station.name).take(2), ['Bedok', 'Bedok North'], reason: 'a whole name before part of one');
  });

  test('the stops named after a station: Stn, Int, ...; not another station\'s, not a Mall', () {
    final bedok = Stations.all!.firstWhere((s) => s.name == 'Bedok');
    final list = [
      for (final n in ['Bedok Stn Exit B', 'Bedok Int', 'Bedok Interchange', 'Aft Bedok Ter', 'BEDOK MRT', 'Bedok North Stn', 'Opp Bedok Mall', 'Bedoks Stn'])
        Stop('${n.hashCode}', n, '', null, null)
    ];
    expect([for (final c in Stations.stopsNamed(bedok, list)) list.firstWhere((s) => s.code == c).name],
        ['Bedok Stn Exit B', 'Bedok Int', 'Bedok Interchange', 'Aft Bedok Ter', 'BEDOK MRT']);
  });

  test('a search through a station\'s other name finds its stops, with the station on each', () {
    for (final q in ['勿洛', 'wuluo', 'wu luo', 'பிடோக்', 'pitok', 'bitok']) {
      expect(_codes(q).toSet(), {'84009', '84031', '84041', '84111'}, reason: q);
      expect(StopSearch.match(q).stops.every((h) => h.via != null), isTrue);
      expect(StopSearch.match(q).stations.first.station.name, 'Bedok');
    }
    expect(_codes('bedok'), contains('84349'), reason: 'English still finds the stops it did');
    expect(StopSearch.match('bedok').stations, isEmpty);
  });

  test('ranking: the app\'s language first, in each of the four', () async {
    // "bishan" is Bishan in English, in pinyin (bi shan) and in Tamil letters (pisan). "Blk 1" is on
    // Bishan St 11; "Bishan Int" is named after the station.
    await I18n.I.use('en', remember: false);
    expect(_codes('bishan'), ['53001', '53009'], reason: 'en: the order stands');
    await I18n.I.use('ms', remember: false);
    expect(_codes('bishan'), ['53001', '53009'], reason: 'ms: the order stands');
    await I18n.I.use('zh-SG', remember: false);
    expect(_codes('bishan'), ['53009', '53001'], reason: 'zh-SG: through the Chinese name first');
    await I18n.I.use('ta', remember: false);
    expect(_codes('bishan'), ['53009', '53001'], reason: 'ta: through the Tamil name first');
    // "jurong" is Jurong East in English and in Tamil letters, not in Chinese.
    await I18n.I.use('zh-SG', remember: false);
    expect(_codes('jurong'), ['28001', '28009'], reason: 'zh-SG: no Chinese match, the order stands');
    await I18n.I.use('ta', remember: false);
    expect(_codes('jurong'), ['28009', '28001'], reason: 'ta: through the Tamil name first');
  });

  test('a few letters of pinyin don\'t take over an English search that found stops', () {
    expect(StopSearch.match('tampines').stations, isEmpty);
    expect(_codes('tampines'), ['75009']);
  });

  test('the name to show: the app\'s language first, with the English beside it', () {
    final bedok = Stations.all!.firstWhere((s) => s.name == 'Bedok');
    final zh = Stations.display(bedok, 'zh-SG');
    expect((zh.name, zh.lang, zh.other), ('勿洛', 'zh', 'Bedok'));
    final ta = Stations.display(bedok, 'ta');
    expect((ta.name, ta.lang, ta.other), ('பிடோக்', 'ta', 'Bedok'));
    expect(Stations.display(bedok, 'en').lang, isEmpty);
    expect(Stations.display(bedok, 'ms').lang, isEmpty);
  });

  test('a station\'s name in a list is marked with its language, so a screen reader says it right', () async {
    final bedok = Stations.all!.firstWhere((s) => s.name == 'Bedok');
    await I18n.I.use('zh-SG', remember: false);
    final zh = StationNames.label(bedok);
    expect((zh.first as TextSpan).text, '勿洛地铁站', reason: 'the MRT is 地铁 in Singapore Chinese');
    expect((zh.first as TextSpan).locale, const Locale('zh'));
    expect(StationNames.text(bedok), '勿洛地铁站 / Bedok');
    final said = StationNames.sentence('Next trains at {station}', bedok).map((s) => (s as TextSpan).text).join();
    expect(said, 'Next trains at 勿洛地铁站 / Bedok');
    await I18n.I.use('ta', remember: false);
    expect((StationNames.label(bedok).first as TextSpan).locale, const Locale('ta'));
    expect(StationNames.text(bedok), 'பிடோக் / Bedok MRT station');
    await I18n.I.use('en', remember: false);
    expect(StationNames.label(bedok).length, 1);
    expect(StationNames.text(bedok), 'Bedok MRT station');
  });
}
