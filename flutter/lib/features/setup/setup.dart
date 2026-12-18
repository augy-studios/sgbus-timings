// Setup (docs/setup-spec.md; the site's js/setup.js, in step): a few full-screen pages that set the
// app up, one step at a time, for someone new and once for everyone on the first open of the
// version that has them. They replace the first open's window (Simple, Normal or Advanced Super
// App: tour.dart's old _FirstRun) and the desktop's Make it yours window.
//
//   1 App language   2 Theme   3 How much of the app?   4 Permissions (optional)
//   5 Home and Work (optional)   6 About you (optional)
//
// Choices take effect as they're picked. Skip, or Get started, ends it: sgbus_setup is "done"
// (on this device only: it isn't synced), sgbus_first_run "done" and sgbus_first_run_again "1",
// so the old window is never asked. While it's showing or waiting, sgbus_first_run is "ask", and
// everything that waits for the first-run window (the shake and screenshot questions, event
// offers, the coffee window, the update bar) waits for it too (tour.dart's Tours.decide).
//
// Someone who's used the app before gets the same steps with what they have picked, and a first
// choice in step 3, Keep my setup, which changes nothing. A language change may restart Android's
// screen, so the step is kept under sgbus_setup_step while setup is open and it comes back there.
//
// The desktop app has the same pages in its window, in a centred column. What only it has (the
// computer's accent colour, starting when you sign in) is given by desktop/desktop_main.dart
// through [SetupDesktop], as shared screens never import desktop/.
import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';

import '../../app/edge_tray.dart';
import '../../app/nav.dart';
import '../../app/pages.dart';
import '../../data/gta6.dart';
import '../../data/location.dart';
import '../../data/places.dart';
import '../../data/rewards.dart';
import '../../data/store.dart';
import '../../i18n/i18n.dart';
import '../../native/native_bridge.dart';
import '../../theme/theme.dart';
import '../../widgets/place_search.dart';
import '../alerts/alerts.dart';
import '../nav/ways.dart';
import '../tour/tour.dart';
import '../trips/trip.dart';

/// What only the desktop app can do here, set from desktop/desktop_main.dart.
class SetupDesktop {
  const SetupDesktop({required this.systemAccent, required this.setSystemAccent, required this.startsAtLogin, required this.setStartAtLogin});

  /// "Use system accent colour": on now, and turning it on or off.
  final ValueListenable<bool> systemAccent;
  final Future<void> Function(bool on) setSystemAccent;

  /// "Start when I sign in": on now, and turning it on or off.
  final Future<bool> Function() startsAtLogin;
  final Future<void> Function(bool on) setStartAtLogin;
}

class Setup {
  Setup._();

  /// "done" once setup's been finished or skipped, on this device.
  static const key = 'sgbus_setup';

  /// The step it's at (1 to 6) while it's open, so a language change that restarts the screen
  /// comes back to it.
  static const stepKey = 'sgbus_setup_step';

  /// "1" if the app had been used before setup first came (an updater), else "0".
  static const usedKey = 'sgbus_setup_used';

  /// The desktop's parts, or null on a phone.
  static SetupDesktop? desktop;

  /// For tests: the permissions' answers, in place of the phone's.
  @visibleForTesting
  static Future<bool> Function()? locationAllowed, askLocation;

  static bool get done => Store.I.get(key) == 'done';

  /// Someone who had used the app before, or has been through setup: step 3 starts with Keep my
  /// setup picked.
  static bool get hasUsed => Store.I.get(usedKey) == '1' || done;

  static bool _open = false;
  static bool get open => _open;

  static void register() => AppNav.register('setup', (_) => openAgain());

  /// As the app opens (Tours.decide): whether this is an updater, remembered once; and setup
  /// not done keeps the first-run question at "ask", which the rest of the app waits for.
  static void decide({required bool hadUsedBefore}) {
    if (Store.I.get(usedKey) == null) Store.I.put(usedKey, hadUsedBefore ? '1' : '0');
    if (!done) Store.I.put(Tours.firstRunKey, 'ask');
  }

  /// Settings, Set up the app again, and the desktop's Make it yours: from step 1, with
  /// everything as it is now.
  static Future<void> openAgain() => show(again: true);

  /// The first open's, if it's due and can show now: not during a trip. Done when it's closed.
  static Future<void> run() async {
    if (done) {
      // Done on this device (or an old "ask" left over): nothing to wait for.
      if (Store.I.get(Tours.firstRunKey) == 'ask') Store.I.put(Tours.firstRunKey, 'done');
      return;
    }
    if (Trip.I.active) return;
    await show(again: false);
  }

  /// Opens the pages over the app. [again]: from step 1; otherwise from the step kept, if any.
  static Future<void> show({required bool again}) async {
    final nav = AppNav.nav;
    if (nav == null || _open) return;
    _open = true;
    final used = hasUsed;
    final first = again ? 1 : (int.tryParse(Store.I.get(stepKey) ?? '') ?? 1);
    try {
      await nav.push<void>(MaterialPageRoute(
        settings: const RouteSettings(name: 'setup'),
        builder: (context) => SetupScreen(
          step: first - 1,
          hasUsed: used,
          onEnd: () => Navigator.of(context).pop(),
        ),
      ));
    } finally {
      _open = false;
    }
  }

  /// Ends it, by Skip or Get started: done, and the first-run window never asked again.
  static void finish() {
    Store.I.put(key, 'done');
    Store.I.put(Tours.firstRunKey, 'done');
    Store.I.put(Tours.againKey, '1');
    Store.I.remove(stepKey);
  }

  /// Step 3's choice, applied: Simple (Lite) leaves Glance, Service alerts, Explorer and Check for
  /// app updates; Normal turns off a few extras; Advanced Super App has everything on. What was
  /// there before the first pick is put back first, so a pick changed on Back isn't added to the
  /// one before. "keep" changes nothing.
  static void applyAmount(String pick, Map<String, String?> before) {
    for (final e in before.entries) {
      Store.I.put(e.key, e.value);
    }
    if (pick == 'minimal') {
      // All but what Simple keeps: Glance, Service alerts, Explorer and Check for app updates
      // (Augy, 5 December 2026). In step with js/first-run.js's MINIMAL_KEEP, less `update`,
      // which the site hasn't: it updates itself.
      const keep = {'glance', 'alerts', 'explorer', 'update'};
      for (final id in Pages.canHide) {
        if (!keep.contains(id)) Pages.setOn(id, false);
      }
      for (final e in EdgeTray.extras) {
        if (!keep.contains(e.id)) EdgeTray.setExtra(e.id, false);
      }
      Coins.pops = false;
    } else if (pick == 'standard') {
      for (final id in const ['coins', 'coffee', 'receive', 'telegram', 'card']) {
        EdgeTray.setExtra(id, false);
      }
      Coins.pops = false;
    }
  }

  /// The settings step 3 changes, as they are now.
  static Map<String, String?> amountNow() => {
        for (final k in [Pages.offKey, Pages.glanceOffKey, EdgeTray.hideKey, Coins.popsKey]) k: Store.I.get(k),
      };
}

/// The steps, in order.
enum _Step { lang, theme, amount, perm, places, you }

class SetupScreen extends StatefulWidget {
  const SetupScreen({super.key, this.step = 0, required this.hasUsed, required this.onEnd});

  /// The step to start at, from 0.
  final int step;

  /// Someone who's used the app: step 3 offers Keep my setup, picked.
  final bool hasUsed;

  /// Called once, as Skip or Get started ends it.
  final VoidCallback onEnd;

  @override
  State<SetupScreen> createState() => _SetupScreenState();
}

class _SetupScreenState extends State<SetupScreen> {
  late int _i;
  late String _amount = widget.hasUsed ? 'keep' : 'standard';
  Map<String, String?>? _before;
  String? _location, _notify; // granted, denied, or null for not asked
  bool _startLogin = false;

  AppLook get look => AppLook.I;
  SetupDesktop? get _desk => Setup.desktop;

  bool get _hasLocation => !Native.has('desktop') || Locate.fallback == null;
  bool get _hasNotify => Native.has('notify');
  bool get _hasPerms => _hasLocation || _hasNotify || _desk != null;

  late final List<_Step> _steps = [for (final s in _Step.values) if (s != _Step.perm || _hasPerms) s];

  _Step get _now => _steps[_i];

  @override
  void initState() {
    super.initState();
    _i = widget.step.clamp(0, _steps.length - 1);
    Store.I.put(Setup.stepKey, '${_i + 1}');
    look.addListener(_changed);
    I18n.I.addListener(_changed);
    unawaited(_readPermissions());
  }

  @override
  void dispose() {
    look.removeListener(_changed);
    I18n.I.removeListener(_changed);
    _name.dispose();
    super.dispose();
  }

  void _changed() {
    if (mounted) setState(() {});
  }

  Future<void> _readPermissions() async {
    try {
      if (_hasLocation) _location = await (Setup.locationAllowed?.call() ?? Locate.allowed()) ? 'granted' : null;
    } catch (_) {}
    try {
      if (_hasNotify) _notify = await Alerts.permission() == 'granted' ? 'granted' : null;
    } catch (_) {}
    try {
      if (_desk != null) _startLogin = await _desk!.startsAtLogin();
    } catch (_) {}
    if (mounted) setState(() {});
  }

  void _go(int to) {
    setState(() => _i = to);
    Store.I.put(Setup.stepKey, '${_i + 1}');
  }

  void _back() {
    if (_i > 0) _go(_i - 1);
  }

  void _next() {
    // What's picked in step 3 is applied as setup moves on from it.
    if (_now == _Step.amount) {
      _before ??= Setup.amountNow();
      Setup.applyAmount(_amount, _before!);
    }
    if (_i >= _steps.length - 1) return _end();
    _go(_i + 1);
  }

  void _end() {
    Setup.finish();
    widget.onEnd();
  }

  // ---------- the page ----------

  @override
  Widget build(BuildContext context) {
    final sg = context.sg;
    final scheme = Theme.of(context).colorScheme;
    final compact = MediaQuery.sizeOf(context).height < 640;
    final (icon, title, sub) = switch (_now) {
      _Step.lang => (Icons.language, tr('setup.lang.title', 'App language'), tr('setup.lang.sub', 'Use the app in your language. You can always change this later.')),
      _Step.theme => (Icons.palette_outlined, tr('theme.title', 'Theme'), tr('setup.theme.sub', 'You can always change this later.')),
      _Step.amount => (Icons.apps, tr('setup.amount.title', 'How much of the app?'), tr('setup.amount.sub', 'Everything, most of it, or just the essentials. You can change this later in Settings, Edge Tray buttons.')),
      _Step.perm => (Icons.verified_user_outlined, tr('setup.perm.title', 'Permissions'), tr('setup.perm.sub', "Allow what you'd like the app to use. You can change these later in your device's settings.")),
      _Step.places => (Icons.home_outlined, tr('setup.places.title', 'Home and Work'), tr('setup.places.sub', 'For Bus home, Navigate and Glance. You can set them later in Places.')),
      _Step.you => (Icons.cake_outlined, tr('setup.you.title', 'About you'), tr('setup.you.sub', 'For a hello by name and confetti on your birthday. Kept on this device.')),
    };
    // The theme step's own title is the Theme words (theme.title); the rest have their own.
    final optional = _now == _Step.perm || _now == _Step.places || _now == _Step.you;
    final panel = context.materialYou ? scheme.surfaceContainerLow : sg.surface;
    final tile = Color.alphaBlend(sg.brand.withValues(alpha: 0.28), Theme.of(context).scaffoldBackgroundColor);
    final big = compact ? 64.0 : 100.0;
    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) _back();
      },
      child: CallbackShortcuts(
        bindings: {const SingleActivator(LogicalKeyboardKey.escape): _back},
        child: Focus(
          autofocus: true,
          child: Scaffold(
            body: SafeArea(
              child: Center(
                child: ConstrainedBox(
                  constraints: const BoxConstraints(maxWidth: 560),
                  child: Column(children: [
                    Padding(
                      padding: const EdgeInsets.fromLTRB(20, 8, 8, 0),
                      child: Row(children: [
                        Semantics(
                          label: tr('setup.stepSpoken', 'Step {n} of {total}', {'n': _i + 1, 'total': _steps.length}),
                          excludeSemantics: true,
                          child: Container(
                            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 6),
                            decoration: ShapeDecoration(color: sg.brand, shape: const StadiumBorder()),
                            child: Text(tr('setup.step', '{n} / {total}', {'n': _i + 1, 'total': _steps.length}),
                                style: TextStyle(color: sg.onBrand, fontWeight: FontWeight.w700)),
                          ),
                        ),
                        const Spacer(),
                        TextButton(onPressed: _end, child: Text(tr('tour.skip', 'Skip'))),
                      ]),
                    ),
                    SizedBox(height: compact ? 4 : 16),
                    Container(
                      width: big,
                      height: big,
                      decoration: BoxDecoration(color: tile, borderRadius: BorderRadius.circular(compact ? 18 : 28)),
                      child: Icon(icon, size: big * 0.5, color: sg.brandInk),
                    ),
                    SizedBox(height: compact ? 6 : 16),
                    Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 24),
                      child: Wrap(alignment: WrapAlignment.center, crossAxisAlignment: WrapCrossAlignment.center, spacing: 10, runSpacing: 4, children: [
                        Semantics(header: true, child: Text(title, textAlign: TextAlign.center, style: Theme.of(context).textTheme.headlineSmall?.copyWith(fontWeight: FontWeight.w800))),
                        if (optional)
                          Container(
                            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 3),
                            decoration: ShapeDecoration(shape: StadiumBorder(side: BorderSide(color: sg.border)), color: sg.surfaceStrong),
                            child: Text(tr('setup.optional', 'Optional'), style: TextStyle(color: sg.muted, fontSize: 12, fontWeight: FontWeight.w600)),
                          ),
                      ]),
                    ),
                    Padding(
                      padding: const EdgeInsets.fromLTRB(28, 6, 28, 14),
                      child: Text(sub, textAlign: TextAlign.center, style: TextStyle(color: sg.muted, fontSize: 14)),
                    ),
                    Expanded(
                      child: SizedBox(
                        width: double.infinity,
                        child: Material(
                          color: panel,
                          shape: RoundedRectangleBorder(
                            borderRadius: const BorderRadius.vertical(top: Radius.circular(28)),
                            side: context.materialYou ? BorderSide.none : BorderSide(color: sg.border),
                          ),
                          clipBehavior: Clip.antiAlias,
                          child: AnimatedSwitcher(
                            duration: const Duration(milliseconds: 160),
                            child: KeyedSubtree(key: ValueKey(_now), child: _body()),
                          ),
                        ),
                      ),
                    ),
                    _bar(sg),
                  ]),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }

  Widget _bar(SgColors sg) {
    final last = _i == _steps.length - 1;
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 12, 16, 12),
      child: Row(children: [
        SizedBox(
          width: 52,
          child: _i == 0
              ? null
              : IconButton.filledTonal(
                  key: const ValueKey('setup.back'),
                  tooltip: tr('trip.back', 'Back'),
                  onPressed: _back,
                  icon: const Icon(Icons.arrow_back),
                ),
        ),
        Expanded(
          child: ExcludeSemantics(
            child: Row(mainAxisAlignment: MainAxisAlignment.center, children: [
              for (var d = 0; d < _steps.length; d++)
                AnimatedContainer(
                  duration: const Duration(milliseconds: 160),
                  margin: const EdgeInsets.symmetric(horizontal: 3),
                  width: d == _i ? 22 : 8,
                  height: 8,
                  decoration: ShapeDecoration(shape: const StadiumBorder(), color: d == _i ? sg.brandInk : sg.muted.withValues(alpha: 0.35)),
                ),
            ]),
          ),
        ),
        FilledButton(
          key: const ValueKey('setup.next'),
          onPressed: _next,
          child: Text(last ? tr('setup.done', 'Get started') : tr('trip.next', 'Next')),
        ),
      ]),
    );
  }

  Widget _body() => switch (_now) {
        _Step.lang => _langBody(),
        _Step.theme => _themeBody(),
        _Step.amount => _amountBody(),
        _Step.perm => _permBody(),
        _Step.places => _placesBody(),
        _Step.you => _youBody(),
      };

  /// A radio row: its label, and a note under it.
  // Each language's name is in its own script. A phone falls back to its own fonts for them; these
  // name Noto's, which the guide's screenshots load (test/shots/harness.dart).
  static const _scripts = ['Noto Sans CJK SC', 'Noto Sans Tamil'];

  Widget _radio(String value, String label, {String? note}) => RadioListTile<String>(
        value: value,
        title: Text(label, style: const TextStyle(fontWeight: FontWeight.w700, fontFamilyFallback: _scripts)),
        subtitle: note == null ? null : Text(note),
        contentPadding: const EdgeInsets.symmetric(horizontal: 12),
      );

  Widget _list(List<Widget> children) => ListView(padding: const EdgeInsets.fromLTRB(8, 12, 8, 12), children: children);

  // ---------- 1 language ----------

  Widget _langBody() {
    final chosen = I18n.I.chosen;
    final device = I18n.match(WidgetsBinding.instance.platformDispatcher.locale.toLanguageTag()) ?? 'en';
    final deviceName = I18n.langs.firstWhere((l) => l.code == device).name;
    return _list([
      RadioGroup<String>(
        groupValue: chosen != null && I18n.langs.any((l) => l.code == chosen) ? chosen : 'system',
        onChanged: (v) {
          if (v != null) unawaited(_pickLang(v));
        },
        child: Column(children: [
          _radio('system', tr('setup.lang.system', 'System default'), note: deviceName),
          // Each in its own language, in the site's order.
          for (final code in const ['en', 'zh-SG', 'ms', 'ta']) _radio(code, I18n.langs.firstWhere((l) => l.code == code).name),
        ]),
      ),
    ]);
  }

  Future<void> _pickLang(String v) async {
    if (v == 'system') {
      await I18n.I.unset();
    } else {
      await I18n.I.use(v);
    }
    // The app's own language follows (Android's per-app languages, SgBusPlugin.setLanguage),
    // which may restart the screen: the step's kept, and setup comes back to it.
    if (Native.has('applang')) Native.call('SgBus', 'setLanguage', {'lang': v == 'system' ? '' : v}).catchError((_) => null);
    if (mounted) setState(() {});
  }

  // ---------- 2 theme ----------

  Widget _themeBody() {
    final sg = context.sg;
    final dynamicOn = Native.has('phonecolours');
    final desk = _desk;
    // The brand colours, where the UwU Apps theme is what's showing (and Your colours' one colour
    // isn't): always on the desktop's own, as in Theme.
    final brand = !look.materialYou && !look.deskLook && look.yourColours == null;
    return _list([
      RadioGroup<String>(
        groupValue: look.modePreference,
        onChanged: (v) {
          if (v != null) look.modePreference = v;
        },
        child: Column(children: [
          _radio('phone', tr('setup.theme.system', 'System default'), note: tr('setup.theme.systemNote', 'Light or dark, as your device is set.')),
          _radio('dark', tr('theme.dark', 'Dark'), note: tr('setup.theme.darkNote', 'Easier on the eyes at night, and on the battery.')),
          _radio('light', tr('theme.light', 'Light')),
          _radio('time', tr('theme.time', 'Time-based'), note: tr('setup.theme.timeNote', 'Light by day, dark by night.')),
        ]),
      ),
      if (dynamicOn && desk == null)
        SwitchListTile(
          key: const ValueKey('setup.dynamic'),
          contentPadding: const EdgeInsets.symmetric(horizontal: 12),
          value: look.materialYou,
          onChanged: (on) {
            look.materialYou = on;
            if (on) look.youColours = 'phone';
          },
          title: Text(tr('theme.dynamicColour', 'Dynamic Colour'), style: const TextStyle(fontWeight: FontWeight.w700)),
          subtitle: Text(tr('setup.theme.dynamicNote', "The app's colours from your wallpaper, as Android's own apps have them.")),
        ),
      if (desk != null)
        ValueListenableBuilder<bool>(
          valueListenable: desk.systemAccent,
          builder: (context, on, _) => SwitchListTile(
            key: const ValueKey('setup.accent'),
            contentPadding: const EdgeInsets.symmetric(horizontal: 12),
            value: on,
            onChanged: (v) => desk.setSystemAccent(v),
            title: Text(tr('desktop.theme.accent', 'Use system accent colour'), style: const TextStyle(fontWeight: FontWeight.w700)),
            subtitle: Text(tr('desktop.theme.accentNote', "Your computer's accent colour for buttons and highlights, with the app's own backgrounds and fonts.")),
          ),
        ),
      if (brand && !(desk?.systemAccent.value ?? false)) ...[
        Padding(
          padding: const EdgeInsets.fromLTRB(12, 14, 12, 8),
          child: Text(tr('theme.brand', 'Brand colour'), style: TextStyle(color: sg.brandInk, fontWeight: FontWeight.w800, fontSize: 15)),
        ),
        // On a phone, cards in a row to swipe. On desktop, a list down the page with every colour
        // in view, as a mouse wheel can't scroll a row sideways.
        if (Native.has('desktop'))
          Padding(
            key: const ValueKey('setup.brands'),
            padding: const EdgeInsets.symmetric(horizontal: 12),
            child: Column(children: [
              for (final s in AppLook.swatches)
                // An event's only where it can be picked now; a locked one isn't shown.
                if (EventColours.byTheme(s.id)?.canPick ?? true) _brandRow(s),
            ]),
          )
        else
          SizedBox(
            height: 150,
            child: ListView(
              key: const ValueKey('setup.brands'),
              scrollDirection: Axis.horizontal,
              padding: const EdgeInsets.symmetric(horizontal: 12),
              children: [
                for (final s in AppLook.swatches)
                  if (EventColours.byTheme(s.id)?.canPick ?? true) _brandCard(s),
              ],
            ),
          ),
      ],
    ]);
  }

  Widget _brandCard(BrandSwatch s) {
    final sg = context.sg;
    final picked = look.swatchId == s.id;
    final colour = Color(s.hex);
    final ink = inkOn(colour);
    return Padding(
      padding: const EdgeInsets.only(right: 12),
      child: Semantics(
        button: true,
        selected: picked,
        label: s.label(),
        excludeSemantics: true,
        child: InkWell(
          key: ValueKey('setup.brand.${s.id}'),
          borderRadius: BorderRadius.circular(20),
          onTap: () => look.swatchId = s.id,
          child: Container(
            width: 120,
            height: 140,
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(
              color: s.dot == null ? colour : null,
              gradient: s.dot == null ? null : LinearGradient(begin: Alignment.topCenter, end: Alignment.bottomCenter, colors: s.dot!),
              borderRadius: BorderRadius.circular(20),
              border: Border.all(color: picked ? sg.brandInk : sg.border, width: picked ? 3 : 1),
            ),
            child: Column(mainAxisAlignment: MainAxisAlignment.end, crossAxisAlignment: CrossAxisAlignment.start, children: [
              if (picked) Icon(Icons.check_circle, color: s.dot == null ? ink : Colors.white, size: 22),
              const Spacer(),
              Text(s.label(), maxLines: 3, overflow: TextOverflow.ellipsis, style: TextStyle(color: s.dot == null ? ink : Colors.white, fontWeight: FontWeight.w700, fontSize: 14)),
            ]),
          ),
        ),
      ),
    );
  }

  /// A brand colour as a row in the desktop list: its dot, its name, and a tick when picked.
  Widget _brandRow(BrandSwatch s) {
    final sg = context.sg;
    final picked = look.swatchId == s.id;
    final colour = Color(s.hex);
    return Padding(
      padding: const EdgeInsets.only(bottom: 8),
      child: Semantics(
        button: true,
        selected: picked,
        label: s.label(),
        excludeSemantics: true,
        child: InkWell(
          key: ValueKey('setup.brand.${s.id}'),
          borderRadius: BorderRadius.circular(14),
          onTap: () => look.swatchId = s.id,
          child: Container(
            constraints: const BoxConstraints(minHeight: 56),
            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
            decoration: BoxDecoration(
              borderRadius: BorderRadius.circular(14),
              border: Border.all(color: picked ? sg.brandInk : sg.border, width: picked ? 3 : 1),
            ),
            child: Row(children: [
              Container(
                width: 32,
                height: 32,
                decoration: BoxDecoration(
                  color: s.dot == null ? colour : null,
                  gradient: s.dot == null ? null : LinearGradient(begin: Alignment.topCenter, end: Alignment.bottomCenter, colors: s.dot!),
                  shape: BoxShape.circle,
                  border: Border.all(color: sg.border),
                ),
              ),
              const SizedBox(width: 14),
              Expanded(child: Text(s.label(), style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 15))),
              if (picked) Icon(Icons.check_circle, color: sg.brandInk, size: 22),
            ]),
          ),
        ),
      ),
    );
  }

  // ---------- 3 how much ----------

  Widget _amountBody() => _list([
        RadioGroup<String>(
          groupValue: _amount,
          onChanged: (v) => setState(() => _amount = v ?? _amount),
          child: Column(children: [
            if (widget.hasUsed) _radio('keep', tr('setup.amount.keep', 'Keep my setup'), note: tr('setup.amount.keepNote', 'Your pages and Edge Tray buttons as they are now.')),
            _radio('minimal', tr('html.minimal', 'Simple (Lite)'),
                note: tr('html.just_bus_timings_favourites_navigate', 'Just Glance, Bus timings, Favourites, Navigate, Places, Service alerts and Explorer. The rest is switched off.')),
            _radio('standard', tr('html.standard', 'Normal'),
                note: tr('html.standard_what', 'Everything but a few extras: no uwuCoins, Buy Augy a Coffee, Receive nearby, Telegram bot or Card value buttons in the Edge Tray.')),
            _radio('full', tr('html.full_2', 'Advanced Super App'), note: tr('html.everything_on_glance_service_alerts', 'Everything on: Glance, Service alerts, Your trips and every Edge Tray button too.')),
          ]),
        ),
      ]);

  // ---------- 4 permissions ----------

  Widget _permBody() {
    final desk = _desk;
    return _list([
      if (_hasLocation)
        _permRow('location', tr('setup.perm.location', 'Location'), tr('setup.perm.locationNote', 'Stops near you, Navigate from where you are, and following your trip for the Get Off Alert.'), _location, () async {
          // Only while in use: the background permission stays asked on the first trip.
          final ok = await (Setup.askLocation?.call() ?? Locate.askPermission());
          if (mounted) setState(() => _location = ok ? 'granted' : 'denied');
        }),
      if (_hasNotify)
        _permRow('notifications', tr('alerts.tab.notifications', 'Notifications'), tr('setup.perm.notificationsNote', 'The Get Off Alert, Service alerts and reminders.'), _notify, () async {
          String got;
          try {
            got = await Alerts.permission(ask: true);
          } catch (_) {
            got = 'denied';
          }
          if (mounted) setState(() => _notify = got == 'granted' ? 'granted' : 'denied');
        }),
      if (desk != null)
        SwitchListTile(
          key: const ValueKey('setup.login'),
          contentPadding: const EdgeInsets.symmetric(horizontal: 12),
          value: _startLogin,
          onChanged: (on) async {
            setState(() => _startLogin = on);
            await desk.setStartAtLogin(on);
          },
          title: Text(tr('desktop.tray.startAtLogin', 'Start when I sign in'), style: const TextStyle(fontWeight: FontWeight.w700)),
        ),
    ]);
  }

  Widget _permRow(String id, String title, String note, String? state, Future<void> Function() ask) {
    final sg = context.sg;
    final granted = state == 'granted';
    return ListTile(
      key: ValueKey('setup.perm.$id'),
      contentPadding: const EdgeInsets.symmetric(horizontal: 12),
      title: Text(title, style: const TextStyle(fontWeight: FontWeight.w700)),
      subtitle: Text(state == 'denied' ? tr('setup.perm.denied', 'Not allowed. You can turn it on in your device’s settings.') : note),
      trailing: granted
          ? Row(mainAxisSize: MainAxisSize.min, children: [
              Icon(Icons.check_circle, color: sg.ok, size: 22),
              const SizedBox(width: 6),
              Text(tr('setup.perm.allowed', 'Allowed'), style: TextStyle(color: sg.ok, fontWeight: FontWeight.w700)),
            ])
          : FilledButton.tonal(onPressed: ask, child: Text(tr('setup.perm.allow', 'Allow'))),
    );
  }

  // ---------- 5 Home and Work ----------

  Widget _placesBody() => _list([_placeRow('home', tr('places.home', 'Home'), Icons.home_outlined), _placeRow('work', tr('places.work', 'Work'), Icons.work_outline)]);

  Widget _placeRow(String kind, String name, IconData icon) {
    final now = Places.fixed(kind);
    return ListTile(
      key: ValueKey('setup.place.$kind'),
      contentPadding: const EdgeInsets.symmetric(horizontal: 12),
      leading: Icon(icon),
      title: Text(name, style: const TextStyle(fontWeight: FontWeight.w700)),
      subtitle: Text(now == null ? tr('setup.places.none', 'Not set') : '${now['label']}'),
      trailing: OutlinedButton(
        onPressed: () => _setPlace(kind),
        child: Text(now == null ? tr('setup.places.set', 'Set') : tr('setup.places.change', 'Change')),
      ),
    );
  }

  /// The app's own place search, and the place saved as Places saves Home and Work
  /// (features/places/places_page.dart's editPlace): it takes its buses and stops with it.
  Future<void> _setPlace(String kind) async {
    final old = Places.fixed(kind);
    final got = await pickPlace(context, title: kind == 'home' ? tr('places.home', 'Home') : tr('places.work', 'Work'));
    if (got == null) return;
    if (old != null) {
      final lat = (old['lat'] as num).toDouble(), lng = (old['lng'] as num).toDouble();
      NavWays.setPlaceBuses(lat, lng, const []);
      NavWays.setPlaceStops(lat, lng, const []);
    }
    Places.setFixed(kind, got.toJson());
    if (mounted) setState(() {});
  }

  // ---------- 6 about you ----------

  late final _name = TextEditingController(text: Store.I.get('sgbus_name') ?? '');

  Widget _youBody() {
    final birthday = Store.I.get('sgbus_birthday') ?? '';
    return _list([
      Padding(
        padding: const EdgeInsets.symmetric(horizontal: 12),
        child: TextField(
          key: const ValueKey('setup.name'),
          controller: _name,
          textCapitalization: TextCapitalization.words,
          decoration: InputDecoration(labelText: tr('sync.yourName', 'Your name')),
          onChanged: (v) => Store.I.put('sgbus_name', v.trim().isEmpty ? null : v.trim()),
        ),
      ),
      const SizedBox(height: 16),
      Padding(
        padding: const EdgeInsets.symmetric(horizontal: 12),
        child: Row(children: [
          Expanded(child: Text(tr('settings.birthday', 'Birthday'), style: Theme.of(context).textTheme.titleSmall)),
          if (birthday.isNotEmpty)
            TextButton(onPressed: () => setState(() => Store.I.put('sgbus_birthday', null)), child: Text(tr('settings.clear', 'Clear'))),
        ]),
      ),
      Padding(
        padding: const EdgeInsets.fromLTRB(12, 4, 12, 0),
        child: Align(
          alignment: Alignment.centerLeft,
          child: FilledButton.tonalIcon(
            key: const ValueKey('setup.birthday'),
            onPressed: () async {
              final now = DateTime.now();
              final initial = DateTime.tryParse(birthday) ?? DateTime(now.year - 20, now.month, now.day);
              final d = await showDatePicker(context: context, initialDate: initial, firstDate: DateTime(now.year - 130), lastDate: now);
              if (d != null) {
                setState(() => Store.I.put('sgbus_birthday', '${d.year}-${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')}'));
              }
            },
            icon: const Icon(Icons.cake_outlined),
            label: Text(birthday.isEmpty ? tr('settings.birthday_pick', 'Choose your birthday') : birthday),
          ),
        ),
      ),
    ]);
  }
}
