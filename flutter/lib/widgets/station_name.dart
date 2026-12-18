// A station's name in a list, in the app's language: in Chinese or Tamil its name in that language
// with the English beside it ("勿洛地铁站 / Bedok", "பிடோக் / Bedok MRT station"), the name marked
// with its language so a screen reader says it right (the site marks it lang="zh" or "ta"). In
// English and Malay, as before. In step with js/station-search.js's shown().
import 'package:material_ui/material_ui.dart';

import '../data/stations.dart';
import '../i18n/i18n.dart';

class StationNames {
  StationNames._();

  /// The name in the app's language as a span marked with it, or null for English and Malay.
  static InlineSpan? local(Station s) {
    final d = Stations.display(s, I18n.I.lang);
    return d.lang.isEmpty ? null : TextSpan(text: d.name, locale: Locale(d.lang));
  }

  /// "勿洛地铁站 / Bedok", "பிடோக் / Bedok MRT station", or "Bedok MRT station".
  static List<InlineSpan> label(Station s) {
    final x = Stations.shown(s, I18n.I.lang);
    return [if (x.local.isNotEmpty) ...[TextSpan(text: x.local, locale: Locale(x.lang)), const TextSpan(text: ' / ')], TextSpan(text: x.rest)];
  }

  /// A sentence with the station in it, [template] having `{station}` in it:
  /// "Next trains at 勿洛地铁站 / Bedok".
  static List<InlineSpan> sentence(String template, Station s) {
    final parts = template.split('{station}');
    return [
      TextSpan(text: parts.first),
      ...label(s),
      if (parts.length > 1) TextSpan(text: parts.sublist(1).join('{station}')),
    ];
  }

  /// The plain text of [sentence], for a place that can't show spans (a tooltip, a label).
  static String text(Station s) => Stations.shownText(s, I18n.I.lang);
}
