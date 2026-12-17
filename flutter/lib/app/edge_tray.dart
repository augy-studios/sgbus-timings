// The Edge Tray (the site's docs/edge-tray-spec.md): a column of round buttons down one side
// of the screen (sgbus_tray_side, right unless set to left), the pages' tabs first, the one on
// show in the brand colour, then the extras Settings can hide (sgbus_tray_hide) and Settings
// and Theme. Its tab tucks it away (sgbus_tray_closed), leaving the whole width to the page. On a
// wide screen (a tablet), each button says what it is beside its icon.
//
// The desktop app's navigation rail (widgets/nav_rail.dart) shows the same extras. An extra that
// needs a phone (SimplyGo's app, the card reader, Offline Sharing, the phone's reminders) is
// left out there, and out of Settings' Edge Tray buttons ([EdgeTray.offered]).
import 'package:material_ui/material_ui.dart';

import '../api/net.dart';
import '../data/favs.dart';
import '../data/rewards.dart';
import '../data/store.dart';
import '../i18n/i18n.dart';
import '../native/native_bridge.dart';
import '../theme/theme.dart';
import '../widgets/coin_icon.dart';
import '../widgets/place_icon.dart';
import 'nav.dart';
import 'pages.dart';
import '../features/map/map_save.dart';
import '../features/tour/tour.dart';

/// One of the Edge Tray's extras (and the desktop rail's): a button under the pages' tabs that
/// opens a feature or a link, and that Settings can hide.
class TrayExtra {
  const TrayExtra(this.id, this.icon, this.label, this.open, {this.when, this.badge, this.short, this.face, this.glyph});

  /// Its name in sgbus_tray_hide and in Settings' Edge Tray buttons.
  final String id;

  /// Its icon, unless [face] draws a picture instead.
  final IconData icon;

  /// What it's called: its tooltip, and its words on a wide screen unless [short] is given.
  final String Function() label;

  /// What a tap does.
  final void Function() open;

  /// Whether it shows now (online, on this device), or always if null.
  final bool Function()? when;

  /// A number on it (the uwuCoins balance), or null for none.
  final String? Function()? badge;

  /// What it's called beside its icon on a wide screen, where `label` says too much.
  final String Function()? short;

  /// A picture of its own in place of `icon`, at a button's size.
  final Widget Function(double size)? face;

  /// A vendored icon in place of [icon], by its name in lib/data/place_icons_data.dart (Lucide's,
  /// or Tabler's tb-), drawn in the button's colour as the website's js/icons.js draws it.
  final String? glyph;
}

/// The Edge Tray around the page ([child]), which keeps clear of it.
class EdgeTray extends StatefulWidget {
  const EdgeTray({super.key, required this.child});
  final Widget child;

  static const sideKey = 'sgbus_tray_side';
  static const closedKey = 'sgbus_tray_closed';
  static const hideKey = 'sgbus_tray_hide';

  /// From this wide, a button says what it is beside its icon.
  static const wideFrom = 600.0;
  static const wideButton = 196.0;

  /// Whether the tray is down the left side (Settings' Edge Tray side), rather than the right.
  static bool left() => Store.I.get(sideKey) == 'left';

  /// The extras turned off in Settings' Edge Tray buttons, by id.
  static Set<String> hidden() => (Store.I.get(hideKey) ?? '').split(' ').where((s) => s.isNotEmpty).toSet();

  /// Shows or hides one extra, by id, as its button in Settings does.
  static void setExtra(String id, bool show) {
    final h = hidden()..remove(id);
    if (!show) h.add(id);
    Store.I.put(hideKey, h.isEmpty ? null : h.join(' '));
  }

  /// The guide, for the Guide extra and Settings' Guide: its page on the desktop app on a
  /// computer, its Android overview on a phone.
  static String get guideUrl => Native.has('desktop') ? 'https://guide.sgbus.uwuapps.org/desktop/overview' : 'https://guide.sgbus.uwuapps.org/android/overview';

  /// The bridge feature each phone-only extra needs (native/native_bridge.dart's features): the
  /// phone's own reminders, its card reader, Offline Sharing and Android's update check (the
  /// desktop app updates itself). Their [TrayExtra.when] asks it.
  static const phoneFeature = {'nearstops': 'nearstops', 'routines': 'routines', 'card': 'card', 'receive': 'sharenearby', 'update': 'checkupdate'};

  /// Whether Settings' Edge Tray buttons offers the extra [id] to turn on or off. On a phone,
  /// every one, as ever. In the desktop app, not SimplyGo (its app is a phone's) nor a phone-only
  /// extra the app can't do ([phoneFeature]), since neither ever shows there.
  static bool offered(String id) {
    if (!Native.has('desktop')) return true;
    if (id == 'simplygo') return false;
    final feature = phoneFeature[id];
    return feature == null || Native.has(feature);
  }

  /// Every extra, in the tray's order.
  static final extras = <TrayExtra>[
    // Offline, only with Singapore's map saved.
    TrayExtra('explorer', Icons.explore_outlined, () => tr('tray.explorer', 'Explorer'), () => AppNav.open('explorer'), when: () => !Net.off.value || MapSave.anySaved),
    // Its balance on it; hidden with Show uwuCoins off.
    TrayExtra('coins', Icons.toll_outlined, () => tr('coins.title', 'uwuCoins'), () => AppNav.open('coins'),
        when: () => Coins.shown, badge: () => '${Coins.balance}', face: (size) => CoinIcon(size: size * 0.62)),
    // In step with index.html's Edge Tray: an alarm clock for Timings near a stop, a clock for
    // Routines, Android's share symbol for Receive nearby, its old icon for app updates, Tabler's
    // Telegram plane and Lucide's coffee cup.
    TrayExtra('nearstops', Icons.alarm, () => tr('tray.nearStops', 'Timings near a stop'),
        () => AppNav.open('nearStopsReminder'), when: () => Native.has('nearstops') && !Net.off.value),
    TrayExtra('routines', Icons.schedule, () => tr('tray.routines', 'Routines'), () => AppNav.open('routines'), when: () => Native.has('routines') && !Net.off.value),
    TrayExtra('card', Icons.credit_card, () => tr('tray.card', 'Card value'), () => AppNav.open('card'), when: () => Native.has('card')),
    TrayExtra('receive', Icons.share_outlined, () => tr('tray.receive', 'Receive nearby'),
        () => AppNav.open('receive'), when: () => Native.has('sharenearby')),
    TrayExtra('update', Icons.download_for_offline_outlined, () => tr('tray.appUpdate', 'Check for app updates'),
        () => AppNav.open('appUpdate'), when: () => Native.has('checkupdate') && !Net.off.value),
    // SimplyGo's app is a phone's: not on the desktop.
    TrayExtra('simplygo', Icons.contactless_outlined, () => tr('html.open_simplygo', 'Open SimplyGo'), () => AppNav.open('simplygo'),
        when: () => !Native.has('desktop'), short: () => tr('settings.simplygo', 'SimplyGo'),
        face: (size) => ClipOval(child: Image.asset('assets/images/simplygo.png', width: size, height: size, fit: BoxFit.cover, excludeFromSemantics: true))),
    TrayExtra('telegram', Icons.send_outlined, () => tr('html.singapore_bus_timings_on_telegram', 'Singapore Bus Timings on Telegram'),
        () => _link('https://t.me/sgbus_app'), short: () => tr('settings.telegram_bot', 'Telegram bot'), glyph: 'tb-brand-telegram'),
    TrayExtra('coffee', Icons.coffee_outlined, () => tr('settings.buy_augy_a_coffee', 'Buy Augy a Coffee'),
        () => _link('https://donate.stripe.com/28o2akeAr3hv0DK6oo'), glyph: 'coffee'),
    TrayExtra('guide', Icons.help_outline, () => tr('html.how_to_use_sg_bus', 'How to use SG Bus Timings'),
        () => _link(guideUrl), short: () => tr('settings.guide', 'Guide')),
  ];

  /// Opens a link through the bridge: the browser, on a phone or a computer.
  static void _link(String url) => Native.call('SgBus', 'openLink', {'url': url}).catchError((_) => null);

  @override
  State<EdgeTray> createState() => _EdgeTrayState();
}

/// Redraws the tray as the page, the coins, the connection or its settings change.
class _EdgeTrayState extends State<EdgeTray> {
  /// Whether the tray is tucked away.
  bool get _closed => Store.I.get(EdgeTray.closedKey) == '1';

  /// Starts following what the tray shows.
  @override
  void initState() {
    super.initState();
    AppNav.page.addListener(_redraw);
    Rewards.I.addListener(_redraw);
    Net.off.addListener(_redraw);
    Store.I.changes.listen((k) {
      if (mounted && (k.startsWith('sgbus_tray') || k.startsWith('sgbus_fav') || k == Pages.offKey || k == Pages.glanceOffKey || k == Pages.homeKey || k == 'sgbus_lang')) {
        setState(() {});
      }
    });
  }

  /// Stops following them.
  @override
  void dispose() {
    AppNav.page.removeListener(_redraw);
    Rewards.I.removeListener(_redraw);
    Net.off.removeListener(_redraw);
    super.dispose();
  }

  /// Something the tray shows changed: drawn again.
  void _redraw() => setState(() {});

  static const _time = Duration(milliseconds: 340);
  static const _ease = Cubic(0.2, 0.8, 0.2, 1);

  /// Opens the tray if it's tucked away ([closed]), or tucks it away, and keeps that.
  void _toggle(bool closed) => setState(() => Store.I.put(EdgeTray.closedKey, closed ? null : '1'));

  /// The page, kept clear of the tray, with the tray's buttons and its tab beside it.
  @override
  Widget build(BuildContext context) {
    final left = EdgeTray.left();
    final closed = _closed;
    final sg = context.sg;
    final you = context.materialYou;
    final tabs = Pages.tabs();
    final hidden = EdgeTray.hidden();
    final extras = EdgeTray.extras.where((e) => !hidden.contains(e.id) && (e.when?.call() ?? true)).toList();
    final pad = MediaQuery.paddingOf(context);
    final still = MediaQuery.disableAnimationsOf(context);
    final time = still ? Duration.zero : _time;
    const button = 48.0, gap = 8.0, edge = 12.0, bleed = 6.0;
    final wide = MediaQuery.sizeOf(context).width >= EdgeTray.wideFrom;
    final favCount = Favs.I.stops().length;
    var index = 0;

    // Each button unrolls on open: it fades in, slides 12px back from the edge and grows from
    // 85%, 18ms after the one above it. On collapse they all go together.
    Widget unroll(Widget child) {
      final delay = still ? 0 : 18 * index++;
      return TweenAnimationBuilder<double>(
        key: ValueKey('$closed$delay'),
        tween: Tween(begin: closed ? 1 : 0, end: closed ? 0 : 1),
        duration: time + Duration(milliseconds: closed ? 0 : delay),
        curve: closed ? _ease : Interval(delay / (340 + delay), 1, curve: _ease),
        builder: (context, t, child) => Opacity(
          opacity: t.clamp(0, 1),
          child: Transform.translate(
            offset: Offset((1 - t) * 12 * (left ? -1 : 1), 0),
            child: Transform.scale(scale: 0.85 + 0.15 * t, child: child),
          ),
        ),
        child: child,
      );
    }

    Widget round(IconData icon, String label, VoidCallback onTap, {bool on = false, String? badge, String? short, Widget Function(double size)? face, String? glyph}) {
      final fill = on ? sg.tray : (you ? Theme.of(context).colorScheme.surfaceContainerHigh : sg.surfaceStrong);
      final ink = on ? sg.onTray : sg.ink;
      final picture = SizedBox(
          width: button, height: button, child: Center(child: face?.call(button) ?? (glyph != null ? LucideIcon(glyph, size: 22, color: ink) : Icon(icon, size: 22, color: ink))));
      final ShapeBorder shape = you
          ? RoundedRectangleBorder(borderRadius: BorderRadius.circular(on ? 16 : 24))
          : wide
              ? StadiumBorder(side: BorderSide(color: sg.border))
              : CircleBorder(side: BorderSide(color: sg.border));
      final b = Material(
        color: fill,
        shape: shape,
        elevation: you ? 0 : 2,
        shadowColor: Colors.black26,
        child: InkWell(
          customBorder: shape,
          onTap: onTap,
          child: wide
              ? SizedBox(
                  width: EdgeTray.wideButton,
                  height: button,
                  child: Row(children: [
                    picture,
                    Expanded(
                      child: Padding(
                        padding: const EdgeInsets.only(right: 14),
                        child: Text(short ?? label, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(color: ink, fontSize: 14, fontWeight: on ? FontWeight.w700 : null)),
                      ),
                    ),
                  ]),
                )
              : picture,
        ),
      );
      return Padding(
        padding: const EdgeInsets.symmetric(vertical: 4),
        child: unroll(Tooltip(
          message: label,
          child: Semantics(
            selected: on,
            button: true,
            label: label,
            child: badge == null
                ? b
                : Stack(clipBehavior: Clip.none, children: [
                    b,
                    Positioned(
                      top: -4,
                      right: left ? null : -4,
                      left: left ? -4 : null,
                      child: ExcludeSemantics(
                        child: Container(
                          constraints: const BoxConstraints(minWidth: 20),
                          padding: const EdgeInsets.symmetric(horizontal: 5, vertical: 1),
                          decoration: BoxDecoration(color: sg.brandInk, borderRadius: BorderRadius.circular(10)),
                          child: Text(badge,
                              textAlign: TextAlign.center,
                              style: TextStyle(color: you ? Theme.of(context).colorScheme.onPrimary : Colors.white, fontSize: 11, fontWeight: FontWeight.w700)),
                        ),
                      ),
                    ),
                  ]),
          ),
        )),
      );
    }

    Widget rule() => unroll(Container(width: 28, height: 1, margin: const EdgeInsets.symmetric(vertical: 6), color: sg.border));

    final buttons = Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        TourTarget(
          id: 'tray.pages',
          child: Column(mainAxisSize: MainAxisSize.min, children: [
            // Each page's own too, for a guide to light (ShareTip's: tray.page.trips).
            for (final p in tabs)
              TourTarget(
                id: 'tray.page.${p.id}',
                child: round(p.icon, p.label(), () => AppNav.showPage(p.id),
                    on: AppNav.page.value == p.id, badge: p.id == 'favs' && favCount > 0 ? '$favCount' : null),
              ),
          ]),
        ),
        if (extras.isNotEmpty) rule(),
        for (final e in extras) round(e.icon, e.label(), e.open, badge: e.badge?.call(), short: e.short?.call(), face: e.face, glyph: e.glyph),
        rule(),
        TourTarget(id: 'tray.settings', child: round(Icons.settings_outlined, tr('settings.settings', 'Settings'), () => AppNav.open('settings'))),
        round(Icons.palette_outlined, tr('theme.title', 'Theme'), () => AppNav.open('theme')),
      ],
    );

    // The tab: a pill beside the open tray, pointing the way it goes; flush with the edge and
    // flat on that side once the tray is away.
    const r = Radius.circular(12);
    final tab = AnimatedContainer(
      duration: time,
      curve: _ease,
      margin: EdgeInsets.only(left: left && !closed ? gap : 0, right: !left && !closed ? gap : 0),
      decoration: ShapeDecoration(
        color: you ? Theme.of(context).colorScheme.surfaceContainerHighest : sg.surfaceStrong,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.horizontal(
            left: left && closed ? Radius.zero : r,
            right: !left && closed ? Radius.zero : r,
          ),
          side: you ? BorderSide.none : BorderSide(color: sg.border),
        ),
      ),
      child: Material(
        type: MaterialType.transparency,
        child: InkWell(
          borderRadius: BorderRadius.circular(12),
          onTap: () => _toggle(closed),
          child: Tooltip(
            message: closed ? tr('tray.showTray', 'Show the Edge Tray') : tr('tray.hideTray', 'Hide the Edge Tray'),
            child: Semantics(
              button: true,
              expanded: !closed,
              child: SizedBox(
                width: 24,
                height: 56,
                child: AnimatedRotation(
                  turns: closed ? 0.5 : 0,
                  duration: time,
                  curve: _ease,
                  child: Icon(left ? Icons.chevron_left : Icons.chevron_right, size: 20, color: sg.muted),
                ),
              ),
            ),
          ),
        ),
      ),
    );

    // In landscape the navigation bar or the camera's cutout can be down the tray's side: the
    // tray sits inside it, not under it.
    final side = left ? pad.left : pad.right;
    // The page keeps clear of the open tray (the buttons, the edge, a gap and that inset), and
    // follows it in and out at the tray's pace. While it's open the page's own SafeArea needn't
    // keep clear of the inset too; tucked away, it does.
    final room = closed ? 0.0 : (wide ? EdgeTray.wideButton : button) + edge + gap + side;
    return Stack(
      children: [
        Positioned.fill(
          child: AnimatedPadding(
            duration: time,
            curve: _ease,
            padding: EdgeInsets.only(left: left ? room : 0, right: left ? 0 : room),
            child: MediaQuery.removePadding(
              context: context,
              removeLeft: left && !closed,
              removeRight: !left && !closed,
              child: widget.child,
            ),
          ),
        ),
        Positioned(
          top: pad.top + 12,
          bottom: pad.bottom + 12,
          left: left ? side : null,
          right: left ? null : side,
          child: Row(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              if (!left) tab,
              AnimatedSize(
                duration: time,
                curve: _ease,
                child: closed
                    ? const SizedBox(width: 0)
                    : ExcludeFocus(
                        excluding: closed,
                        // The scroll view clips what's outside it, so the count on a button's
                        // corner (4px past its edge, on the screen's side) gets room inside it: [bleed] of the edge's
                        // margin moves in, and the buttons stay where they were.
                        child: Padding(
                          padding: EdgeInsets.only(left: left ? edge - bleed : 0, right: left ? 0 : edge - bleed),
                          child: SingleChildScrollView(
                            child: Padding(padding: EdgeInsets.only(left: left ? bleed : 0, right: left ? 0 : bleed), child: buttons),
                          ),
                        ),
                      ),
              ),
              if (left) tab,
            ],
          ),
        ),
      ],
    );
  }
}
