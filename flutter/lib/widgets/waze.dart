// Driving: "Drive with Waze?" first (the site's js/waze.js), from Navigate's Drive it and a trip's
// I'm driving (features/trips/trip_change.dart). Open Waze opens Waze's directions to the place, in
// its app where it's installed and its website otherwise; Stay here carries on in SG Bus Timings.
// Only for driving.
import 'package:material_ui/material_ui.dart';

import '../app/links.dart';
import '../i18n/i18n.dart';
import '../native/native_bridge.dart';

/// 'waze' (opened), 'stay', or null (closed unanswered).
Future<String?> askWaze(BuildContext context, {required double lat, required double lng, required String place}) async {
  final pick = await showDialog<String>(
    context: context,
    builder: (context) => AlertDialog(
      title: Text(tr('waze.title', 'Drive with Waze?')),
      content: Text(tr('waze.text', 'Waze can take you to {place}, with live traffic. Or carry on here in SG Bus Timings.', {'place': place})),
      actions: [
        TextButton(key: const ValueKey('waze.stay'), onPressed: () => Navigator.pop(context, 'stay'), child: Text(tr('waze.stay', 'Stay here'))),
        FilledButton(key: const ValueKey('waze.open'), onPressed: () => Navigator.pop(context, 'waze'), child: Text(tr('waze.open', 'Open Waze'))),
      ],
    ),
  );
  if (pick == 'waze') await Native.call('SgBus', 'openLink', {'url': Links.waze(lat, lng)}).catchError((_) => null);
  return pick;
}
