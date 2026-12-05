// First run's question, asked again on first opening 2.10.6 of anyone who hasn't yet taken a
// trip (lib/features/tour/tour.dart, decide; in step with js/first-run.js's AGAIN_KEY).
import 'package:flutter_test/flutter_test.dart';
import 'package:sgbus_timings/data/store.dart';
import 'package:sgbus_timings/features/tour/tour.dart';

void main() {
  String? asked() => Store.I.get(Tours.firstRunKey);

  test('someone new is asked, once', () {
    Store.memory({});
    Tours.decide();
    expect(asked(), 'ask');
    Store.I.put(Tours.firstRunKey, 'done');
    Tours.decide();
    expect(asked(), 'done');
  });

  test('someone from before 2.10.6 with no trip is asked again, and only once', () {
    Store.memory({'sgbus_first_run': 'done', 'sgbus_tour': 'done'});
    Tours.decide();
    expect(asked(), 'ask');
    Store.I.put(Tours.firstRunKey, 'done');
    Tours.decide();
    expect(asked(), 'done');
  });

  test('someone from before the question, with no trip, is asked too', () {
    Store.memory({'sgbus_tour': 'done'});
    Tours.decide();
    expect(asked(), 'ask');
  });

  test('someone with a trip in Your trips is left as they are', () {
    Store.memory({'sgbus_first_run': 'done', 'sgbus_trips': '[{"id":"t1","startedAt":0}]'});
    Tours.decide();
    expect(asked(), 'done');
    expect(Store.I.get(Tours.againKey), '1');
  });
}
