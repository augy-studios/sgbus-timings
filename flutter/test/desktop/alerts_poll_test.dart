// Service Alerts on the desktop (lib/desktop/alerts_poll.dart), by the server's rules
// (main-site/api/_push/alerts.js) as the site's desktop polling applies them: the first look only
// notes how things are; after that, only what changed, by each kind's choice. Then the looking
// itself: what it fetches, and starting afresh when the choice changes.
import 'dart:async';

import 'package:flutter_test/flutter_test.dart';
import 'package:sgbus_timings/api/api.dart';
import 'package:sgbus_timings/data/store.dart';
import 'package:sgbus_timings/desktop/alerts_poll.dart';
import 'package:sgbus_timings/features/alerts/alerts.dart';

const _all = {'train': 'all', 'traffic': 'all', 'newsfeed': 'all'};
const _disruptions = {'train': 'disruptions', 'traffic': 'disruptions', 'newsfeed': 'disruptions'};
const _normal = {'Status': 1, 'AffectedSegments': [], 'Message': []};
const _disrupted = {
  'Status': 2,
  'AffectedSegments': [
    {'Line': 'EWL', 'Direction': 'Both', 'Stations': 'EW1,EW2,EW3'},
  ],
  'Message': [],
};
const _hour = 60 * 60 * 1000;

/// One look's notification as (title, body), or null for none. A look that told of two kinds fails:
/// those tests read the whole list.
(String, String)? _c(Map<String, dynamic> data, Map<String, String> modes, int now, {List<String>? liftStations}) {
  final all = AlertsPoll.check(data, modes, now, liftStations: liftStations);
  if (all.length > 1) throw StateError('more than one notification: $all');
  return all.isEmpty ? null : (all.first.title, all.first.body);
}

const _busMsg = '16/12/2026 10:06-Bus services 170 and 170X have been diverted from Woodlands Road. 4 bus stops skipped: BS 46021, BS 46031.';
const _busMsg2 = '16/12/2026 11:00-Bus service 36 will skip BS 12345 and BS 12351.';
Map<String, Object?> _withBus(List<String> bus) => {
      ..._normal,
      'Message': [for (final b in bus) {'Content': b}],
    };

/// An LTA traffic incident.
Map<String, String> _incident(String type, String message) => {'type': type, 'message': message};

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  setUp(AlertsPoll.reset);
  tearDown(() {
    AlertsPoll.reset();
    Api.fake = null;
  });

  group('station lifts', () {
    const boon = {'codes': ['NE9'], 'station': 'Boon Keng', 'id': 'B2L01', 'desc': 'Platform – concourse'};
    const mac = {'codes': ['DT26'], 'station': 'MacPherson', 'id': '', 'desc': 'Exit A street level – concourse'};
    const liftsAll = {'train': 'off', 'traffic': 'off', 'newsfeed': 'off', 'lifts': 'all'};
    const liftsMine = {'train': 'off', 'traffic': 'off', 'newsfeed': 'off', 'lifts': 'mine'};

    test('the first look only notes the lifts out', () {
      expect(_c({'lifts': [boon]}, liftsAll, 0), isNull);
      expect(_c({'lifts': [boon]}, liftsAll, 1), isNull);
    });

    test('then each lift gone out of service, and each back in it', () {
      _c({'lifts': [boon]}, liftsAll, 0);
      expect(_c({'lifts': [boon, mac]}, liftsAll, 1), ('Lift out of service', 'Lift out of service at MacPherson: Exit A street level – concourse.'));
      expect(_c({'lifts': [mac]}, liftsAll, 2), ('Lift working again', 'Lift working again at Boon Keng: Platform – concourse (lift B2L01).'));
    });

    test("'My navs' stations' only hears those stations' lifts", () {
      _c({'lifts': []}, liftsMine, 0, liftStations: ['DT26']);
      expect(_c({'lifts': [boon]}, liftsMine, 1, liftStations: ['DT26']), isNull);
      expect(_c({'lifts': [boon, mac]}, liftsMine, 2, liftStations: ['DT26'])?.$1, 'Lift out of service');
    });

    test('with a train update too, one notification for each kind', () {
      final both = {..._all, 'lifts': 'all'};
      _c({'train': _normal, 'lifts': []}, both, 0);
      final told = AlertsPoll.check({'train': _disrupted, 'lifts': [mac]}, both, 1);
      expect(told.map((n) => n.kind), ['trains', 'lifts']);
      expect(told[0].title, 'Train disruption');
      expect(told[1].body, contains('Lift out of service at MacPherson'));
    });
  });

  group('trains', () {
    test('the first look only notes how they are, even mid-disruption', () {
      expect(_c({'train': _disrupted}, _all, 0), isNull);
      expect(_c({'train': _disrupted}, _all, 60000), isNull);
    });

    test('a change is heard, titled by whether a disruption is on', () {
      _c({'train': _normal}, _all, 0);
      expect(_c({'train': _disrupted}, _all, 1), ('Train disruption', Alerts.disruptionText(_disrupted)));
      expect(_c({'train': _normal}, _all, 2), ('Train service update', 'All train services are running normally again.'));
    });

    test('"disruptions" hears changes while one is on, and when it clears, but not others', () {
      const notice = {'Status': 1, 'AffectedSegments': [], 'Message': [{'Content': 'Track works this weekend'}]};
      _c({'train': _normal}, _disruptions, 0);
      expect(_c({'train': notice}, _disruptions, 1), isNull);
      expect(_c({'train': _disrupted}, _disruptions, 2)?.$1, 'Train disruption');
      expect(_c({'train': notice}, _disruptions, 3)?.$1, 'Train service update');
    });

    test('"all" hears a change of notice too', () {
      const notice = {'Status': 1, 'AffectedSegments': [], 'Message': [{'Content': 'Track works this weekend'}]};
      _c({'train': _normal}, _all, 0);
      expect(_c({'train': notice}, _all, 1), ('Train service update', 'All train services are running normally again.'));
    });

    test('"off" hears nothing about the trains', () {
      const off = {'train': 'off', 'traffic': 'all', 'newsfeed': 'off'};
      _c({'train': _normal}, off, 0);
      expect(_c({'train': _disrupted}, off, 1), isNull);
    });

    test('a status of 0, or none, counts as running normally (1)', () {
      _c({'train': _normal}, _all, 0);
      expect(_c({'train': {..._normal, 'Status': 0}}, _all, 1), isNull);
      expect(_c({'train': {'AffectedSegments': [], 'Message': []}}, _all, 2), isNull);
    });
  });

  group('traffic', () {
    final crash = _incident('Accident', 'Accident on PIE (towards Changi) after Adam Rd.');
    final works = _incident('Roadwork', 'Roadworks on Bukit Timah Rd.');
    final breakdown = _incident('Vehicle breakdown', 'Vehicle breakdown on CTE.');

    test('the first look only notes what is listed', () {
      expect(_c({'traffic': [crash]}, _all, 0), isNull);
      expect(_c({'traffic': [crash]}, _all, 60000), isNull);
    });

    test('each new incident is heard once', () {
      _c({'traffic': [works]}, _all, 0);
      expect(_c({'traffic': [works, crash]}, _all, 1), ('New accident', crash['message']));
      expect(_c({'traffic': [works, crash]}, _all, 2), isNull);
    });

    test('several new ones are summed up under the first', () {
      _c({'traffic': []}, _all, 0);
      expect(_c({'traffic': [crash, works]}, _all, 1), ('2 new traffic incidents', '${crash['message']}\nAnd 1 more traffic incident.'));
      final three = [_incident('Accident', 'a'), _incident('Accident', 'b'), _incident('Accident', 'c')];
      expect(_c({'traffic': three}, _all, 2), ('3 new traffic incidents', 'a\nAnd 2 more traffic incidents.'));
    });

    test('one listed again within six hours is not new; after six hours unseen it is', () {
      _c({'traffic': [crash]}, _all, 0);
      expect(_c({'traffic': []}, _all, _hour), isNull);
      expect(_c({'traffic': [crash]}, _all, 2 * _hour), isNull);
      expect(_c({'traffic': []}, _all, 3 * _hour), isNull);
      expect(_c({'traffic': [crash]}, _all, 8 * _hour + 1)?.$1, 'New accident');
    });

    test('"disruptions" hears only incidents that can block or reroute a bus', () {
      _c({'traffic': []}, _disruptions, 0);
      expect(_c({'traffic': [works, breakdown]}, _disruptions, 1), ('New vehicle breakdown', breakdown['message']));
      expect(_c({'traffic': [works, breakdown, _incident('Roadwork', 'More roadworks.')]}, _disruptions, 2), isNull);
    });
  });

  test('trains and traffic make a notification each, by kind', () {
    final crash = _incident('Accident', 'Accident on PIE.');
    _c({'train': _normal, 'traffic': []}, _all, 0);
    final out = AlertsPoll.check({'train': _disrupted, 'traffic': [crash]}, _all, 1);
    expect([for (final n in out) (n.kind, n.title, n.body)], [
      ('trains', 'Train disruption', Alerts.disruptionText(_disrupted)!),
      ('roads', 'New accident', 'Accident on PIE.'),
    ]);
  });

  group('buses', () {
    const trainsOff = {'train': 'off', 'buses': 'all', 'traffic': 'off', 'newsfeed': 'off'};

    test('the first look only notes the bus messages', () {
      expect(_c({'train': _withBus([_busMsg])}, _all, 0), isNull);
      expect(_c({'train': _withBus([_busMsg])}, _all, 1), isNull);
    });

    test('a new bus message is its own notification, kind buses, "Bus diversion"', () {
      _c({'train': _normal}, _all, 0);
      final out = AlertsPoll.check({'train': _withBus([_busMsg])}, _all, 1);
      expect([for (final n in out) (n.kind, n.title, n.body)], [('buses', 'Bus diversion', _busMsg)]);
      expect(_c({'train': _withBus([_busMsg])}, _all, 2), isNull, reason: 'told once');
    });

    test('a bus message never counts as a train update', () {
      _c({'train': _normal}, _all, 0);
      final out = AlertsPoll.check({'train': _withBus([_busMsg])}, _all, 1);
      expect(out.where((n) => n.kind == 'trains'), isEmpty);
    });

    test('several: counted, and the rest told as more', () {
      _c({'train': _normal}, _all, 0);
      expect(_c({'train': _withBus([_busMsg, _busMsg2])}, _all, 1), ('2 bus updates', '$_busMsg\n$_busMsg2'));
      final five = [for (var i = 0; i < 5; i++) 'Bus services $i have been diverted.'];
      _c({'train': _normal}, _all, 2);
      final out = _c({'train': _withBus(five)}, _all, 3)!;
      expect(out.$1, '5 bus updates');
      expect(out.$2.split('\n').last, 'And 2 more bus updates.');
    });

    test('Bus alerts off hears nothing; with the trains off it still hears buses', () {
      const off = {'train': 'all', 'buses': 'off', 'traffic': 'off', 'newsfeed': 'off'};
      _c({'train': _normal}, off, 0);
      expect(_c({'train': _withBus([_busMsg])}, off, 1), isNull);
      _c({'train': _normal}, trainsOff, 2);
      expect(_c({'train': _withBus([_busMsg])}, trainsOff, 3)?.$1, 'Bus diversion');
    });

    test('a choice without buses is on if the trains are', () {
      const old = {'train': 'disruptions', 'traffic': 'off', 'newsfeed': 'off'};
      _c({'train': _normal}, old, 0);
      expect(_c({'train': _withBus([_busMsg])}, old, 1)?.$1, 'Bus diversion');
      AlertsPoll.reset();
      const oldOff = {'train': 'off', 'traffic': 'all', 'newsfeed': 'off'};
      _c({'train': _normal}, oldOff, 0);
      expect(_c({'train': _withBus([_busMsg])}, oldOff, 1), isNull);
    });
  });

  test('nothing to read (offline) changes nothing', () {
    _c({'train': _normal, 'traffic': []}, _all, 0);
    expect(_c({}, _all, 1), isNull);
    expect(_c({'train': _disrupted}, _all, 2)?.$1, 'Train disruption');
  });

  group('newsfeed', () {
    const sources = {'sbst': 'SBS Transit', 'smrt': 'SMRT'};
    Map<String, dynamic> feed(List<Map<String, String>> items) => {'items': items, 'sources': sources};
    const old = {'id': '1', 'source': 'sbst', 'title': 'Service 12 diverted'};
    const lta = {'id': '2', 'source': 'lta', 'title': 'Fare review results'};
    const fares = {'id': '3', 'source': 'smrt', 'title': 'New fare cards on sale'};
    const route = {'id': '4', 'source': 'smrt', 'title': 'Bus service 190 extended to Tuas'};

    test('the first look only notes what is there', () {
      expect(AlertsPoll.news(feed([old]), 'all'), isNull);
      expect(AlertsPoll.news(feed([old]), 'all'), isNull);
    });

    test('one new notice is titled by who it is from', () {
      AlertsPoll.news(feed([old]), 'all');
      expect(AlertsPoll.news(feed([old, fares]), 'all'), ('Newsfeed: SMRT', 'New fare cards on sale'));
    });

    test('"disruptions" hears only LTA\'s own and service changes, not fares and the like', () {
      AlertsPoll.news(feed([old]), 'disruptions');
      expect(AlertsPoll.news(feed([old, lta, fares, route]), 'disruptions'), ('Newsfeed: 2 new notices', 'LTA: Fare review results\nSMRT: Bus service 190 extended to Tuas'));
    });

    test('at most three titles are listed', () {
      AlertsPoll.news(feed([]), 'all');
      final many = [for (var i = 0; i < 5; i++) {'id': 'n$i', 'source': 'sbst', 'title': 'Notice $i'}];
      final out = AlertsPoll.news(feed(many), 'all');
      expect(out?.$1, 'Newsfeed: 5 new notices');
      expect(out?.$2.split('\n'), ['SBS Transit: Notice 0', 'SBS Transit: Notice 1', 'SBS Transit: Notice 2']);
    });
  });

  test('the newsfeed rules match the site\'s words', () {
    expect(AlertsPoll.changes.hasMatch('Last bus timings amended'), isTrue);
    expect(AlertsPoll.notChanges.hasMatch('Bus Captain of the Year award winner'), isTrue);
  });

  group('looking', () {
    test('with only the newsfeed on, the service alerts are still fetched, for the disruptions bar', () async {
      Store.memory({Alerts.modesKey: '{"train":"off","traffic":"off","newsfeed":"all"}'});
      final asked = <String>[];
      Api.fake = (path) async {
        asked.add(path);
        return path.startsWith('service-alerts') ? {'train': _disrupted, 'traffic': []} : {'items': [], 'sources': {}};
      };
      Alerts.bar.value = null;
      await AlertsPoll.poll();
      expect(asked.where((p) => p.startsWith('service-alerts')), hasLength(1));
      expect(asked.where((p) => p.startsWith('notices')), hasLength(1));
      expect(Alerts.bar.value, Alerts.disruptionText(_disrupted));
    });

    test('with everything off, nothing is fetched', () async {
      Store.memory({});
      var asked = 0;
      Api.fake = (path) async {
        asked++;
        return {};
      };
      await AlertsPoll.poll();
      expect(asked, 0);
    });

    test('a look that started before the choice changed drops its answer when it comes', () async {
      Store.memory({Alerts.modesKey: '{"train":"all","traffic":"all","newsfeed":"off"}'});
      final late = Completer<Object?>();
      var n = 0;
      Api.fake = (path) {
        n++;
        return n == 1 ? late.future : Future.value({'train': _normal, 'traffic': []});
      };
      final stale = AlertsPoll.poll();
      const now = {'train': 'disruptions', 'traffic': 'all', 'newsfeed': 'off'};
      Store.I.putJson(Alerts.modesKey, now);
      await AlertsPoll.poll();
      Alerts.bar.value = 'untouched';
      late.complete({'train': _disrupted, 'traffic': []});
      await stale;
      expect(Alerts.bar.value, 'untouched');
      // The new choice's look noted the trains running normally, so a disruption is news.
      expect(_c({'train': _disrupted}, now, 1)?.$1, 'Train disruption');
    });

    test('changing the choice looks again at once, once, though saving it writes two keys', () async {
      Store.memory({Alerts.modeKey: 'all'});
      var n = 0;
      Api.fake = (path) async {
        if (path.startsWith('service-alerts')) n++;
        return {'train': _normal, 'traffic': [], 'items': []};
      };
      AlertsPoll.start();
      await Future<void>.delayed(const Duration(milliseconds: 20));
      expect(n, 1);
      Alerts.storeModes({'train': 'disruptions', 'traffic': 'off', 'newsfeed': 'off'});
      await Future<void>.delayed(const Duration(milliseconds: 20));
      expect(n, 2);
    });

    test('a look on its way when the choice changes is dropped, even before the next look starts', () async {
      Store.memory({Alerts.modesKey: '{"train":"all","traffic":"all","newsfeed":"off"}'});
      final late = Completer<Object?>();
      var n = 0;
      Api.fake = (path) {
        n++;
        return n == 1 ? late.future : Future.value({'train': _normal, 'traffic': []});
      };
      AlertsPoll.start();
      await Future<void>.delayed(Duration.zero);
      Alerts.storeModes({'train': 'disruptions', 'traffic': 'all', 'newsfeed': 'off'});
      Alerts.bar.value = 'untouched';
      // The old look's answer comes back while the change is still on its way to a new look.
      late.complete({'train': _disrupted, 'traffic': []});
      await Future<void>.delayed(Duration.zero);
      expect(Alerts.bar.value, 'untouched');
    });
  });
}
