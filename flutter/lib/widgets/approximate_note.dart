// Says when the phone gives the app only approximate location (precise turned off for it, Android
// 12 and later), which Android puts a few kilometres off on purpose, with Use precise location:
// Android's own "Change to precise location?", or the app's page in Android's settings where it
// won't ask again (Locate.askPrecise, SgBusPlugin.precise). Looked at again when the app comes
// back, so a switch turned on in settings is seen. Android only. Shown where stops near you are
// listed: Bus timings' Stops near me, Glance's Nearby and Explorer (reported 5 December 2026:
// Bedok Reservoir shown as Tampines).
import 'dart:io' show Platform;

import 'package:material_ui/material_ui.dart';

import '../data/location.dart';
import '../i18n/i18n.dart';
import '../theme/theme.dart';

class ApproximateNote extends StatefulWidget {
  const ApproximateNote({super.key, this.onPrecise, this.padding = const EdgeInsets.only(top: 10)});

  /// Precise now allowed: to look again from where you really are.
  final VoidCallback? onPrecise;
  final EdgeInsets padding;

  /// For tests and screenshots: whether location is approximate.
  static bool? fake;

  /// Whether it would show: on Android, with approximate location only.
  static Future<bool> applies() async => fake ?? (Platform.isAndroid && await Locate.approximate());

  @override
  State<ApproximateNote> createState() => _ApproximateNoteState();
}

class _ApproximateNoteState extends State<ApproximateNote> with WidgetsBindingObserver {
  bool _rough = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _check();
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) _check();
  }

  Future<void> _check() async {
    final rough = await ApproximateNote.applies();
    if (!mounted || rough == _rough) return;
    final wasRough = _rough;
    setState(() => _rough = rough);
    if (wasRough && !rough) {
      Locate.forget();
      widget.onPrecise?.call();
    }
  }

  Future<void> _ask() async {
    await Locate.askPrecise();
    await _check();
  }

  @override
  Widget build(BuildContext context) {
    if (!_rough) return const SizedBox.shrink();
    final sg = context.sg;
    return Padding(
      padding: widget.padding,
      child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Padding(padding: const EdgeInsets.only(top: 1), child: Icon(Icons.location_searching, size: 18, color: sg.muted)),
        const SizedBox(width: 8),
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(tr('location.approximate', 'Your location is approximate, so it may be a few km off.'), style: TextStyle(color: sg.muted, fontSize: 13)),
            TextButton.icon(
              key: const Key('location.usePrecise'),
              style: TextButton.styleFrom(padding: const EdgeInsets.symmetric(horizontal: 4), visualDensity: VisualDensity.compact),
              onPressed: _ask,
              icon: const Icon(Icons.my_location, size: 18),
              label: Text(tr('location.usePrecise', 'Use precise location')),
            ),
          ]),
        ),
      ]),
    );
  }
}
