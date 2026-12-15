// A station on a trip's timeline, opened over the trip (the site's js/trip.js, in step): the same
// card as Explorer's (features/map/map_card.dart's StationCardBody), in a sheet that scrolls and
// drags shut, with Show on the map at its foot, which closes it and opens Explorer there, the card
// open.
import 'package:material_ui/material_ui.dart';

import '../../data/stations.dart';
import '../../desktop/adaptive.dart';
import '../../i18n/i18n.dart';
import '../map/live_map.dart';
import '../map/map_card.dart';

class TripStationSheet {
  TripStationSheet._();

  /// The sheet for the station at [point] ([lat, lng]) on a train ride, or nothing if no station
  /// is within reach of it.
  static Future<void> open(BuildContext context, List<double> point) async {
    if (Stations.all == null) await Stations.load().catchError((_) {});
    final pick = LiveMap.stationNear(point);
    if (pick == null || !context.mounted) return;
    await show(context, pick);
  }

  static Future<void> show(BuildContext context, MapPick pick) => AppSheet.show<void>(
        context: context,
        isScrollControlled: true,
        desktop: DeskSheet.panel,
        builder: (ctx) => Padding(
          padding: EdgeInsets.fromLTRB(16, 8, 8, 12 + MediaQuery.viewPaddingOf(ctx).bottom),
          child: ConstrainedBox(
            constraints: BoxConstraints(maxHeight: MediaQuery.sizeOf(ctx).height * 0.85),
            child: SingleChildScrollView(
              child: StationCardBody(
                pick: pick,
                onClose: () => Navigator.of(ctx).pop(),
                foot: [
                  Padding(
                    padding: const EdgeInsets.only(top: 8, right: 6),
                    child: SizedBox(
                      width: double.infinity,
                      child: FilledButton.tonalIcon(
                        onPressed: () {
                          Navigator.of(ctx).pop();
                          LiveMap.exploreAt(pick);
                        },
                        icon: const Icon(Icons.map_outlined, size: 18),
                        label: Text(tr('tripStation.showOnMap', 'Show on the map')),
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      );
}
