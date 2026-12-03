// Ask by voice: what Google Assistant or Gemini opens in the app (res/xml/shortcuts.xml). A
// #find/ link searched as the mic's words are, in step with the site's (js/voice.js, checked in
// scripts/voice-actions-test.cjs), and Get me to's ?text= put in Navigate's To.
import 'package:flutter_test/flutter_test.dart';
import 'package:sgbus_timings/app/links.dart';
import 'package:sgbus_timings/app/nav.dart';
import 'package:sgbus_timings/data/search.dart';

void main() {
  test('what was said, as it would be typed', () {
    expect(StopSearch.asTyped('8 4 0 0 9'), '84009');
    expect(StopSearch.asTyped('84 009.'), '84009');
    expect(StopSearch.asTyped('stop 84009'), '84009');
    expect(StopSearch.asTyped('Bus 65'), '65');
    expect(StopSearch.asTyped('service number 174e'), '174e');
    expect(StopSearch.asTyped('Bedok Int'), 'Bedok Int');
    expect(StopSearch.asTyped('4 6 0 0 1 2'), '460012');
    expect(StopSearch.asTyped('  '), '');
  });

  group('the links', () {
    final opened = <String, Map<String, Object?>>{};
    setUp(() {
      opened.clear();
      for (final what in ['find', 'navShared', 'near', 'nav', 'alerts', 'card']) {
        AppNav.register(what, (a) => opened[what] = a);
      }
    });

    test('#find/ hands over what was said', () {
      expect(Links.open('https://sgbus.uwuapps.org/#find/Bedok%20Int'), isTrue);
      expect(opened['find'], {'text': 'Bedok Int'});
      expect(Links.open('https://sgbus.uwuapps.org/#find/bus%2065'), isTrue);
      expect(opened['find'], {'text': 'bus 65'});
    });

    test("Get me to: Navigate's To", () {
      expect(Links.open('https://sgbus.uwuapps.org/?text=Orchard'), isTrue);
      expect(opened['navShared'], {'text': 'Orchard'});
    });

    test("each feature's shortcut opens its screen", () {
      for (final id in ['near', 'nav', 'alerts', 'card']) {
        expect(Links.open('https://sgbus.uwuapps.org/#$id'), isTrue, reason: id);
        expect(opened.containsKey(id), isTrue, reason: id);
      }
    });
  });
}
