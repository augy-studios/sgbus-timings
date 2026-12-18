// Christmas Eve and Day (24 and 25 December, by the device's own clock): a "Merry Christmas" greeting
// and the seasonal Christmas app icon. No fireworks, and the snow (lib/widgets/snow.dart) falls as
// usual. Its own switch, `sgbus_christmas` (missing is on, `off` is off). In step with
// main-site/js/snow.js (isChristmas, christmasToday), SeasonIcon.java and docs/christmas-spec.md.
import 'dart:io' show Platform;

import 'package:flutter/foundation.dart';

import '../data/store.dart';
import '../i18n/i18n.dart';

class Christmas {
  Christmas._();

  static const settingKey = 'sgbus_christmas';

  /// Under automation it only counts as on when the setting is `on` itself, as the snow does.
  static final bool _testing = !kIsWeb && Platform.environment.containsKey('FLUTTER_TEST');

  /// Whether [now] is 24 or 25 December on the device's own clock, not Singapore's.
  static bool isDay(DateTime now) {
    final l = now.toLocal();
    return l.month == 12 && (l.day == 24 || l.day == 25);
  }

  /// Whether the switch lets Christmas show.
  static bool allowed() {
    final v = Store.I.get(settingKey);
    return _testing ? v == 'on' : v != 'off';
  }

  /// Whether Christmas's greeting and icon are wanted at [now].
  static bool wanted(DateTime now) => isDay(now) && allowed();

  /// The greeting, or null on any other day or with the switch off. The tree goes after it.
  static String? greetingFor(DateTime now) => wanted(now) ? tr('greet.christmas', 'Merry Christmas') : null;
}
