// Google Play's in-app review card (SgBusPlugin.askReview), asked for at a good moment: as you
// arrive at the end of a real bus or train ride (Trip's _rewards), once you've finished at least
// [needTrips] of them, the app's been installed a [minDays], and it's been [againDays] since it
// last asked. Play decides whether the card actually shows, and limits how often, so this only
// offers it. The Google Play copy only (Native.has('review')).
//
// Nothing is asked before the card, not even "Love SG Bus Timings?": Play's policy counts a
// question before it as review gating. That line is Settings' own Rate it row instead, which
// opens the Play Store and never this card (Play's guidelines: no card from a button).
//
// Kept on the phone only: none of these keys is in Sync's list.
import 'package:flutter/widgets.dart';

import '../native/native_bridge.dart';
import 'store.dart';
import 'when.dart';

class ReviewAsk {
  ReviewAsk._();

  static const tripsKey = 'sgbus_review_trips';
  static const askedKey = 'sgbus_review_asked';

  static const needTrips = 3;
  static const minDays = 7;
  static const againDays = 120;
  static const _dayMs = 24 * 60 * 60 * 1000;

  /// A real ride's trip finished: counted, and the card asked for once it's time.
  static void tripDone() {
    if (!Native.has('review')) return;
    final trips = (int.tryParse(Store.I.get(tripsKey) ?? '') ?? 0) + 1;
    Store.I.put(tripsKey, '$trips');
    final now = When.nowMs();
    if (!due(
      trips: trips,
      now: now,
      installedAt: (Native.info?['installedAt'] as num?)?.toInt(),
      askedAt: int.tryParse(Store.I.get(askedKey) ?? ''),
      // A trip followed with the screen off ends with the app away: the card would be lost, so
      // the next trip in the app has it.
      onScreen: WidgetsBinding.instance.lifecycleState == AppLifecycleState.resumed,
    )) {
      return;
    }
    Store.I.put(askedKey, '$now');
    Native.call('SgBus', 'askReview').catchError((_) => null);
  }

  /// Whether to ask now.
  static bool due({required int trips, required int now, required int? installedAt, required int? askedAt, required bool onScreen}) {
    if (!onScreen || trips < needTrips) return false;
    if (installedAt == null || now - installedAt < minDays * _dayMs) return false;
    return askedAt == null || now - askedAt >= againDays * _dayMs;
  }
}
