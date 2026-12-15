// What the Electron app's Make it yours window left for the app to apply: its pendingLook (the
// language, theme and colour it picked, kept in settings.json for a site that hadn't loaded yet).
//
// Make it yours itself, the window, is gone: the setup pages (features/setup/setup.dart) do its
// work in the main window, on the first open of this version and from the tray's Make it yours.
// settings.json's setupDone, which the Electron app set, is no longer asked: someone who'd done
// it is shown the pages once more (docs/setup-spec.md).
import '../i18n/i18n.dart';
import '../theme/theme.dart';
import 'settings.dart';

class Welcome {
  Welcome._();

  /// The languages and theme modes pendingLook may set, as the Electron app checked them.
  static const langs = ['auto', 'en', 'zh-SG', 'ms', 'ta'];
  static const modes = ['light', 'dark', 'time', 'phone'];

  /// What's picked and not yet applied, kept by the Electron app for a site that hadn't loaded.
  /// Applied once, then forgotten.
  static Future<void> applyPending() async {
    final look = DeskSettings.get<Map<String, dynamic>>('pendingLook');
    if (look == null) return;
    DeskSettings.write({'pendingLook': null});
    final app = AppLook.I;
    if (modes.contains(look['mode'])) app.modePreference = look['mode'] as String;
    // A brand colour would paint over Your colours, which stand in front of it.
    if (app.yourColours == null && look['color'] is String) app.swatchId = look['color'] as String;
    final lang = look['lang'];
    if (lang == 'auto') {
      await I18n.I.unset();
    } else if (lang is String && langs.contains(lang)) {
      await I18n.I.use(lang);
    }
  }
}
