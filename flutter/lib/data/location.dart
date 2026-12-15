// Where the phone is, for Near me, Glance's Nearby, Navigate's "here" and the live map: Android's
// own location permission and the phone's Location switch, with Play services' one-tap "Turn on
// location" when it's off (SgBusPlugin.turnOnLocation), as the WebView app did (js/geo-retry.js).
//
// With approximate location only (Android 12 and later, if precise is turned off for the app),
// Android coarsens and throttles fixes, so a high-accuracy one may never come in time: then it asks
// for a balanced one, takes the phone's last known fix (as rough as any fresh one would be) and,
// should none come, falls back to it, so Near me, Explorer and the rest still have somewhere to go
// on (reported 5 December 2026: every location feature failing on approximate).
import 'package:geolocator/geolocator.dart';

import '../i18n/i18n.dart';
import '../native/native_bridge.dart';
import 'store.dart';

/// Worded as it's shown, not as it happens: a page keeps showing it, and it has to follow the language
/// (bug report 20261107-NQCT).
class LocationError implements Exception {
  LocationError(this._words, {this.denied = false});
  LocationError.noFix() : this(() => tr('glance.locationRetrievalFail', "Couldn't get your location. Check that Location is turned on for this device, then try again."));
  final String Function() _words;
  final bool denied;
  String get message => _words();
  @override
  String toString() => message;
}

class Fix {
  const Fix(this.lat, this.lng, {this.accuracy, this.heading, this.speed});
  final double lat;
  final double lng;
  final double? accuracy;
  final double? heading;
  final double? speed;
}

class Locate {
  Locate._();

  /// For tests and screenshots: where the phone is.
  static Fix? fake;
  static LocationError? fakeError;
  static Fix? last;
  static int lastAt = 0;

  /// Glance's and Near me's one yes (js/glance.js's ASKED_KEY).
  static const askedKey = 'sgbus_glance_near';
  static bool get asked => Store.I.get(askedKey) == '1';

  /// The desktop on Linux, where the system may have no location service: finds it itself
  /// (desktop/location.dart), when the system's own can't.
  static Future<Fix> Function()? fallback;

  /// How old the phone's last known fix may be to stand in: on approximate location, where a fresh
  /// one is no nearer than an old one; and otherwise only when a fresh one doesn't come.
  static const roughMaxAge = Duration(minutes: 15);
  static const preciseMaxAge = Duration(minutes: 2);

  /// Approximate location only: precise turned off for the app.
  static Future<bool> approximate() async {
    try {
      return await Geolocator.getLocationAccuracy() == LocationAccuracyStatus.reduced;
    } catch (_) {
      return false;
    }
  }

  static Fix _keep(Position p) {
    Store.I.put(askedKey, '1');
    last = Fix(p.latitude, p.longitude, accuracy: p.accuracy, heading: p.heading, speed: p.speed);
    lastAt = DateTime.now().millisecondsSinceEpoch;
    return last!;
  }

  /// The phone's last known fix, if it's no older than [age].
  static Future<Fix?> _lastKnown(Duration age) async {
    try {
      final p = await Geolocator.getLastKnownPosition();
      if (p == null || DateTime.now().difference(p.timestamp) > age) return null;
      return _keep(p);
    } catch (_) {
      return null;
    }
  }

  /// The fix kept, dropped: precise has just been allowed, so the next is a fresh one.
  static void forget() {
    last = null;
    lastAt = 0;
  }

  /// Precise location, asked for (SgBusPlugin.precise): Android's own "Change to precise
  /// location?", or the app's page in its settings where it won't ask again. Whether it's
  /// allowed now.
  static Future<bool> askPrecise() async {
    try {
      final ok = (await Native.call('SgBus', 'precise'))?['precise'] == true;
      if (ok) forget();
      return ok;
    } on NativeError {
      return false;
    }
  }

  static Future<bool> allowed() async {
    if (fake != null || fakeError != null || fallback != null) return true;
    final p = await Geolocator.checkPermission();
    return p == LocationPermission.always || p == LocationPermission.whileInUse;
  }

  /// Asks for Android's location permission (only while in use: a trip asks for the background
  /// one when it's first started), or sends the person to the app's settings once it's been
  /// refused for good. Whether it's allowed now. For setup's Permissions.
  static Future<bool> askPermission() async {
    if (fake != null || fakeError != null || fallback != null) return true;
    try {
      var p = await Geolocator.checkPermission();
      if (p == LocationPermission.denied) p = await Geolocator.requestPermission();
      if (p == LocationPermission.deniedForever) Native.call('SgBus', 'openSettings', {'what': 'app'}).catchError((_) => null);
      return p == LocationPermission.always || p == LocationPermission.whileInUse;
    } catch (_) {
      return false;
    }
  }

  /// Where the phone is. `ask` is a tap's: it may ask for the permission and to turn Location on;
  /// otherwise it only looks if both are already so. `toDo` ends the sentence on what it's for.
  static Future<Fix> here({bool ask = true, String Function()? toDo, Duration maxAge = const Duration(seconds: 30)}) async {
    if (fakeError != null) throw fakeError!;
    if (fake != null) return fake!;
    if (last != null && DateTime.now().millisecondsSinceEpoch - lastAt < maxAge.inMilliseconds) return last!;
    final why = toDo ?? () => tr('location.toFindStops', 'to find stops near you');
    if (fallback != null) {
      try {
        return await _system(ask: ask, why: why);
      } catch (_) {
        last = await fallback!();
        lastAt = DateTime.now().millisecondsSinceEpoch;
        Store.I.put(askedKey, '1');
        return last!;
      }
    }
    return _system(ask: ask, why: why);
  }

  static Future<Fix> _system({required bool ask, required String Function() why}) async {
    var perm = await Geolocator.checkPermission();
    if (perm == LocationPermission.denied && ask) perm = await Geolocator.requestPermission();
    if (perm == LocationPermission.denied || perm == LocationPermission.deniedForever) {
      if (perm == LocationPermission.deniedForever && ask) {
        // Android won't ask again: its settings are the only way.
        Native.call('SgBus', 'openSettings', {'what': 'app'}).catchError((_) => null);
      }
      throw LocationError(() => tr('glance.locationBlocked', 'Location access is turned off for this site. Allow it in your browser {toDo}.', {'toDo': why()}), denied: true);
    }
    if (!await Geolocator.isLocationServiceEnabled()) {
      var on = false;
      if (ask && Native.available) {
        try {
          on = (await Native.call('SgBus', 'turnOnLocation'))?['on'] == true;
        } on NativeError {
          on = false;
        }
      }
      if (!on) throw LocationError.noFix();
    }
    final rough = await approximate();
    if (rough) {
      final known = await _lastKnown(roughMaxAge);
      if (known != null) return known;
    }
    try {
      final p = await Geolocator.getCurrentPosition(
        locationSettings: LocationSettings(accuracy: rough ? LocationAccuracy.medium : LocationAccuracy.high, timeLimit: const Duration(seconds: 15)),
      );
      return _keep(p);
    } catch (_) {
      final known = await _lastKnown(rough ? roughMaxAge : preciseMaxAge);
      if (known != null) return known;
      throw LocationError.noFix();
    }
  }

  /// Fixes as the phone moves, while the screen listens. On approximate location, the one it has
  /// first, as the stream's may be a while coming, then a balanced stream with no distance filter,
  /// as a coarse fix moves seldom.
  static Stream<Fix> watch() async* {
    if (fake != null) {
      yield fake!;
      return;
    }
    if (fallback != null) {
      // Wi-Fi gives no stream: asked again every ten seconds while the screen listens.
      yield* Stream<void>.periodic(const Duration(seconds: 10)).asyncMap((_) => here(ask: false, maxAge: const Duration(seconds: 4))).handleError((_) {});
      return;
    }
    final rough = await approximate();
    if (rough) {
      try {
        yield await here(ask: false, maxAge: roughMaxAge);
      } catch (_) {
        // None yet: the stream's first.
      }
    }
    yield* Geolocator.getPositionStream(
      locationSettings: LocationSettings(accuracy: rough ? LocationAccuracy.medium : LocationAccuracy.high, distanceFilter: rough ? 0 : 5),
    ).map((p) {
      lastAt = DateTime.now().millisecondsSinceEpoch;
      return last = Fix(p.latitude, p.longitude, accuracy: p.accuracy, heading: p.heading, speed: p.speed);
    });
  }
}
