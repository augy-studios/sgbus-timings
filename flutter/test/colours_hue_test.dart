// Your colours' hue slider and four intensities (Soft, Natural, Bright, Bold), after Android 17's
// custom hues, and the hex code under them: in step with the site's (js/colours.js, checked in
// scripts/ride-check-test.cjs).
import 'package:material_ui/material_ui.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sgbus_timings/data/eggs_data.dart';
import 'package:sgbus_timings/data/store.dart';
import 'package:sgbus_timings/features/settings/theme_screen.dart';
import 'package:sgbus_timings/theme/colours.dart';
import 'package:sgbus_timings/theme/theme.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  group('the helpers', () {
    test('the hue turns round the wheel, as strong as it was', () {
      final turned = Colours.withHue('#2f5fd0', 120);
      final a = Colours.hsl('#2f5fd0'), b = Colours.hsl(turned);
      expect(b.h, closeTo(120, 1.5));
      expect(b.s, closeTo(a.s, 0.02));
      expect(b.l, closeTo(a.l, 0.02));
    });

    test('a grey, black or white is given colour, so the slider always shows', () {
      for (final grey in ['#808080', '#000000', '#ffffff']) {
        final c = Colours.hsl(Colours.withHue(grey, 200));
        expect(c.s, greaterThan(0.5), reason: grey);
        expect(c.h, closeTo(200, 2), reason: grey);
      }
    });

    test('each intensity is known again, at every hue, and every one reads', () {
      for (final id in Colours.intensities.keys) {
        for (final h in [0.0, 60, 140, 210, 330]) {
          final c = Colours.withIntensity(Colours.withHue(Colours.classic, h.toDouble()), id);
          expect(Colours.intensityOf(c), id, reason: '$id at $h');
          for (final mode in ['light', 'dark']) {
            final t = Colours.derive(c, mode);
            expect(Colours.contrast(t['--ink']!, t['--bg']!), greaterThanOrEqualTo(Colours.aa), reason: '$id at $h, $mode');
            expect(Colours.contrast(t['--on-brand']!, t['--brand']!), greaterThanOrEqualTo(Colours.aa), reason: '$id at $h, $mode');
          }
        }
      }
    });

    test('a hex code as typed: 6 or 3 digits, # or not, any case; else none', () {
      expect(Colours.parseHex(' #ABCDEF '), '#abcdef');
      expect(Colours.parseHex('abc'), '#aabbcc');
      for (final no in ['#abcd', '#ggg', '', '#', '#2f5f']) {
        expect(Colours.parseHex(no), isNull, reason: no);
      }
    });

    test('the same as the site gives', () {
      // Worked out by js/colours.js.
      expect(Colours.withHue('#808080', 120), '#27d927');
      expect(Colours.intensityOf('#2f5fd0'), isNull);
    });
  });

  testWidgets('the slider and the intensities in Theme, once Your colours is unlocked', (t) async {
    Store.memory();
    AppLook.I.materialYou = false;
    Store.I.put(EggsData.unlockedKey, '1');
    t.view.physicalSize = const Size(900, 2600);
    t.view.devicePixelRatio = 1;
    addTearDown(t.view.reset);
    await t.pumpWidget(MaterialApp(theme: AppLook.I.theme(Brightness.light), home: const ThemeScreen()));
    await t.pumpAndSettle();
    final slider = find.byKey(const Key('colours.hue'));
    expect(slider, findsOneWidget);
    for (final id in Colours.intensities.keys) {
      expect(find.byKey(Key('colours.intensity.$id')), findsOneWidget);
    }
    await t.ensureVisible(find.byKey(const Key('colours.intensity.bold')));
    await t.tap(find.byKey(const Key('colours.intensity.bold')));
    await t.pump();
    final hue = t.widget<Slider>(slider).value;
    expect(Colours.hsl(Colours.withIntensity(Colours.classic, 'bold')).h, closeTo(hue, 1.5), reason: 'the hue kept');
    await t.ensureVisible(slider);
    await t.drag(slider, const Offset(200, 0));
    await t.pump();
    expect(t.widget<Slider>(slider).value, isNot(closeTo(hue, 1)), reason: 'the slider turned it');
  });

  testWidgets('the hex code: follows the colour, taken once whole, put back when left half typed', (t) async {
    Store.memory();
    AppLook.I.materialYou = false;
    Store.I.put(EggsData.unlockedKey, '1');
    t.view.physicalSize = const Size(900, 2600);
    t.view.devicePixelRatio = 1;
    addTearDown(t.view.reset);
    await t.pumpWidget(MaterialApp(theme: AppLook.I.theme(Brightness.light), home: const ThemeScreen()));
    await t.pumpAndSettle();
    final field = find.byKey(const Key('colours.hex'));
    final slider = find.byKey(const Key('colours.hue'));
    String text() => t.widget<TextField>(field).controller!.text;
    expect(text(), Colours.classic);
    await t.ensureVisible(field);
    await t.enterText(field, '#2f5f');
    await t.pump();
    expect(Colours.hsl(Colours.classic).h, closeTo(t.widget<Slider>(slider).value, 1.5), reason: 'half typed: left alone');
    await t.enterText(field, '2F5FD0');
    await t.pump();
    expect(t.widget<Slider>(slider).value, closeTo(Colours.hsl('#2f5fd0').h, 1.5), reason: 'taken');
    await t.enterText(field, '#1a3f');
    await t.testTextInput.receiveAction(TextInputAction.done);
    await t.pump();
    expect(text(), '#2f5fd0', reason: 'put back to the colour picked');
  });
}
