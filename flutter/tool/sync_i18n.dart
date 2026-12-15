// Copies the site's words (main-site/i18n/*.json) into the app's assets, so the app says what the
// site says, and its privacy policy (main-site/privacy.html), which the app draws itself
// (features/settings/privacy_screen.dart): run after either changes. test/i18n_test.dart and
// test/privacy_test.dart check they match.
import 'dart:io';

void main() {
  for (final f in Directory('../main-site/i18n').listSync().whereType<File>()) {
    f.copySync('assets/i18n/${f.uri.pathSegments.last}');
  }
  File('../main-site/privacy.html').copySync('assets/privacy.html');
  stdout.writeln('assets/i18n/ and assets/privacy.html are the site\'s again');
}
