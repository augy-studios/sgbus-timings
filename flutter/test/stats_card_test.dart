// The stats picture (features/trips/stats_card.dart) is only ever the card: drawn and checked
// where its colours are known in every look, light and dark, and a readback that isn't the card
// (what was on screen before, as some Android phones' GPUs hand back) is caught, not shared.
import 'dart:typed_data';
import 'dart:ui' as ui;

import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:sgbus_timings/data/gta6.dart';
import 'package:sgbus_timings/data/store.dart';
import 'package:sgbus_timings/features/trips/stats_card.dart';
import 'package:sgbus_timings/theme/theme.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  const numbers = StatsNumbers(trips: 2, rides: 3, walk: 16, wait: 15, ride: 36, since: 'Sat 29 Nov', modes: [MapEntry('SBS Transit', 2), MapEntry('MRT', 1)]);

  // Every look's colours, as (what it's called, how to set it).
  final looks = <(String, void Function())>[
    ('Material You', () => Store.memory({Gta6.key: '{"at":1,"how":"set"}'})),
    for (final s in AppLook.swatches)
      ('the UwU Apps theme in ${s.id}', () => Store.memory({AppLook.lookKey: 'usual', AppLook.colorKey: s.id, Gta6.key: '{"at":1,"how":"set"}'})),
  ];

  for (final (name, set) in looks) {
    for (final b in Brightness.values) {
      testWidgets('$name, ${b.name}: the card, 1080 by 1350, passes its own check', (t) async {
        set();
        final sg = AppLook.I.theme(b).extension<SgColors>()!;
        final png = (await t.runAsync(() => StatsCard.png(numbers, sg, (m) => '${m.round()} min', (n) => '$n rides')))!;
        expect(png.sublist(1, 4), 'PNG'.codeUnits);
        final codec = (await t.runAsync(() => ui.instantiateImageCodec(png)))!;
        final frame = (await t.runAsync(codec.getNextFrame))!;
        expect([frame.image.width, frame.image.height], [1080, 1350]);
        // The banner's colour where it's known, in the PNG as made.
        final raw = (await t.runAsync(() => frame.image.toByteData(format: ui.ImageByteFormat.rawStraightRgba)))!;
        final bg = sg.surface.a < 1 ? Color.alphaBlend(sg.surface, sg.bg.withValues(alpha: 1)) : sg.surface;
        expect(StatsCard.looksDrawn(raw, 1080, [(const Offset(540, 6), Color.alphaBlend(sg.brand, bg.withValues(alpha: 1)))]), isTrue);
      });
    }
  }

  test('a readback that isn\'t the card is caught', () {
    const w = 1080, h = 1350;
    final raw = ByteData(w * h * 4);
    // Something else entirely: a green page, as the video's last page is.
    for (var i = 0; i < w * h; i++) {
      raw.setUint32(i * 4, 0x7CFF84FF);
    }
    expect(StatsCard.looksDrawn(raw, w, [(const Offset(540, 6), const Color(0xFF2BB673)), (const Offset(8, h - 8), Colors.white)]), isFalse);
    expect(StatsCard.looksDrawn(raw, w, [(const Offset(540, 6), const Color(0xFF7CFF84))]), isTrue);
    expect(StatsCard.looksDrawn(raw, w, [(const Offset(540, h + 5), const Color(0xFF7CFF84))]), isFalse, reason: 'off the picture');
  });
}
