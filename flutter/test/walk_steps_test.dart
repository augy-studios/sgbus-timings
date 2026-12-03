// A walk's turns on the live map in your language (bug report 20261202-4E5C), as the site's
// stepText in js/map.js has them (scripts/walk-steps-test.mjs): from the route's `turn`, `road`
// and `exit`, or, for an older answer without them, the usual English forms of its `text`.
import 'package:flutter_test/flutter_test.dart';
import 'package:sgbus_timings/features/map/live_map.dart';
import 'package:sgbus_timings/i18n/i18n.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  test('in Malay: the reported "Dalam 60 m: Right" says Belok kanan', () async {
    await I18n.I.use('ms', remember: false);
    expect(walkStepText({'text': 'Right', 'turn': 'right'}), 'Belok kanan');
    expect(walkStepText({'text': 'x', 'turn': 'roundabout', 'exit': 2, 'road': 'Upper Changi Road'}), 'Di bulatan, ambil susur keluar 2 ke Upper Changi Road');
    expect(walkStepText({'text': 'Wiggle about', 'turn': 'wiggle'}), 'Wiggle about');
    const older = {
      'Right': 'Belok kanan',
      'Turn Left onto Bedok North Road': 'Belok kiri ke Bedok North Road',
      'Head North on Bedok Road': 'Mula di sepanjang Bedok Road',
      'Bear right onto New Upper Changi Road': 'Condong ke kanan ke New Upper Changi Road',
      'Keep left': 'Condong ke kiri',
      'Sharp Left On Jalan Bahar': 'Belok tajam ke kiri ke Jalan Bahar',
      'Continue along Bedok Road': 'Jalan terus di sepanjang Bedok Road',
      'U-turn': 'Pusing balik',
      "You've arrived": 'Anda sudah tiba',
      'At the roundabout, take exit 3': 'Di bulatan, ambil susur keluar 3',
      'Walk through the void deck': 'Walk through the void deck',
    };
    for (final e in older.entries) {
      expect(walkStepText({'text': e.key}), e.value, reason: e.key);
    }
    expect(tr('map.inDist', 'In {d}: {step}', {'d': '60 m', 'step': walkStepText({'text': 'Right', 'turn': 'right'})}), 'Dalam 60 m: Belok kanan');
  });

  test('in English', () async {
    await I18n.I.use('en', remember: false);
    expect(walkStepText({'text': 'x', 'turn': 'left', 'road': 'Bedok Road'}), 'Turn left onto Bedok Road');
    expect(walkStepText({'text': 'x', 'turn': 'depart'}), 'Head off');
    expect(walkStepText({'text': 'Slight Right'}), 'Bear right');
  });
}
