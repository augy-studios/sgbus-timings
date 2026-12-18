// The app's icon wears the season: snowflakes while it snows, fireworks on a fireworks day
// (docs/season-icon-spec.md). In step with js/season-icon.js and, for Android's launcher icon,
// android/app/src/main/java/org/uwuapps/sgbus/SeasonIcon.java. The rules are the snow's and
// the fireworks' own (`Snow.inSeason`, `FireworksKind.wanted`), so a switch or a language that
// takes those away takes the icon away too.
import '../data/store.dart';
import 'christmas.dart';
import 'fireworks.dart';
import 'snow.dart';

/// The icons for a season, the file's name each.
enum SeasonIconKind { snow, newyear, lunar, national, diwali, christmas }

class SeasonIcon {
  SeasonIcon._();

  /// The switch: missing is on, `off` is off. Kept on the device, never synced.
  static const settingKey = 'sgbus_season_icon';

  /// The usual icon.
  static const usual = 'assets/desktop/icon.png';

  static bool get on => Store.I.get(settingKey) != 'off';

  /// The icon for [now], or null for the usual one.
  static SeasonIconKind? kindFor(DateTime now) {
    if (!on) return null;
    switch (FireworksKind.wanted(now)) {
      case FireworksKind.newYear:
        return SeasonIconKind.newyear;
      case FireworksKind.lunar:
        return SeasonIconKind.lunar;
      case FireworksKind.national:
        return SeasonIconKind.national;
      case FireworksKind.diwali:
        return SeasonIconKind.diwali;
      case null:
        break;
    }
    // Christmas Eve and Day, with its switch on, before the snow.
    if (Christmas.wanted(now)) return SeasonIconKind.christmas;
    // Snow's season on Singapore's date; on New Year's Day with its fireworks off, the snow still falls.
    return Snow.allowed() && Snow.inSeason(now) ? SeasonIconKind.snow : null;
  }

  /// The asset of the icon for [now].
  static String asset(DateTime now) {
    final k = kindFor(now);
    return k == null ? usual : 'assets/season/${k.name}.png';
  }
}
