// When Google Play's review card is asked for (lib/data/review_ask.dart): after the third real
// trip, a week after installing, at most every 120 days, and only with the app on screen.
import 'package:flutter_test/flutter_test.dart';
import 'package:sgbus_timings/data/review_ask.dart';

void main() {
  const day = 24 * 60 * 60 * 1000;
  const now = 1000 * day;
  const installed = now - 30 * day;

  bool due({int trips = 3, int? installedAt = installed, int? askedAt, bool onScreen = true}) =>
      ReviewAsk.due(trips: trips, now: now, installedAt: installedAt, askedAt: askedAt, onScreen: onScreen);

  test('asks on the third trip, not before', () {
    expect(due(trips: 1), isFalse);
    expect(due(trips: 2), isFalse);
    expect(due(trips: 3), isTrue);
    expect(due(trips: 12), isTrue);
  });

  test('waits a week after installing', () {
    expect(due(installedAt: now - 6 * day), isFalse);
    expect(due(installedAt: now - 7 * day), isTrue);
    expect(due(installedAt: null), isFalse);
  });

  test('asks again only after 120 days', () {
    expect(due(askedAt: now - 119 * day), isFalse);
    expect(due(askedAt: now - 120 * day), isTrue);
  });

  test('never with the app away', () {
    expect(due(onScreen: false), isFalse);
  });
}
