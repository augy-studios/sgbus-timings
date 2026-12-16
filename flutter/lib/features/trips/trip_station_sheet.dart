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
  /// is within reach of it. Given the ride's points and which one this is ([at]), it opens on the
  /// platform going the ride's way.
  static Future<void> open(BuildContext context, List<double> point, {List<List<double>>? ride, int? at}) async {
    if (Stations.all == null) await Stations.load().catchError((_) {});
    final pick = LiveMap.stationNear(point);
    if (pick == null || !context.mounted) return;
    await show(context, pick, way: ride == null || at == null ? null : wayAt(pick, ride, at));
  }

  /// The way the ride ([ride]'s points) goes through station [here], its [at]th point: the
  /// nearest other stations before and after it.
  static RideWay? wayAt(MapPick here, List<List<double>> ride, int at) {
    MapPick? from(Iterable<int> ks) {
      for (final k in ks) {
        final s = LiveMap.stationNear(ride[k]);
        if (s != null && s.name != here.name) return s;
      }
      return null;
    }

    return RideWay.between(here, from([for (var k = at - 1; k >= 0; k--) k]), from([for (var k = at + 1; k < ride.length; k++) k]));
  }

  static Future<void> show(BuildContext context, MapPick pick, {RideWay? way}) => AppSheet.show<void>(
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
                way: way,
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
