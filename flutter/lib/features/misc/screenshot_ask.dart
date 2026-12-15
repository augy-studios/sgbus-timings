// A screenshot of the app (Android 14 and later): a sheet from the bottom, "Took a screenshot?",
// offering Share the current page or Report a bug, each a row with a line saying what it does.
// Android says only that one was taken (MainActivity's ScreenshotWatch, as SgBusPlugin's
// "screenshot" event), never what's in it, so the app draws the page itself the moment it hears,
// before the sheet covers it.
//
// Share the current page sends that picture through Android's share sheet with the page's link
// (pageLink: the screen on show's site address, or the page's), or the link alone where there's no
// picture. Report a bug opens Report a bug with the picture among its pictures, saying which page
// it's of, as Screenshot a page does.
//
// Not over a dialog or sheet, Report a bug itself or its Screenshot a page, a tour, the first
// open's choice, or picture-in-picture. Settings' Trips and alerts turns it off
// (sgbus_screenshot_ask). Android only: the desktop app has no such event, nor the website.
import 'dart:convert';
import 'dart:ui' as ui;

import 'package:flutter/foundation.dart';
import 'package:flutter/rendering.dart';
import 'package:material_ui/material_ui.dart';

import '../../app/links.dart';
import '../../app/nav.dart';
import '../../data/store.dart';
import '../../i18n/i18n.dart';
import '../../native/native_bridge.dart';
import '../../theme/theme.dart';
import '../../widgets/share.dart';
import '../tour/tour.dart';
import 'misc.dart' show BugReport, pageNow;

class ScreenshotAsk {
  ScreenshotAsk._();
  static const key = 'sgbus_screenshot_ask';

  /// The picture's scale: sharp, without a phone's full 3x or more.
  static const _ratio = 2.0;

  /// On unless turned off in Settings.
  static bool get enabled => Store.I.get(key) != 'off';

  /// Whether this phone says when a screenshot's taken: Android 14 and later.
  static bool get available => Native.has('screenshot');

  static NativeListener? _listener;
  static bool _asking = false;

  /// For tests: as if no window were open.
  @visibleForTesting
  static void reset() => _asking = false;

  static void start() {
    if (!available) return;
    _listener?.cancel();
    _listener = Native.on('SgBus', 'screenshot', (_) => taken());
  }

  /// The screen on show, top first: null with nothing open over the pages.
  static Route<dynamic>? _top(NavigatorState? nav) {
    Route<dynamic>? top;
    nav?.popUntil((r) {
      top = r;
      return true;
    });
    return top;
  }

  /// The page on show as a link to the site: the screen open over the pages, if it has an address,
  /// or else the page's own. Never Sync's, whose address holds the code that pairs two devices.
  static String pageLink() {
    for (final nav in [AppNav.nav, AppNav.pane]) {
      final top = _top(nav);
      if (top == null || top.isFirst) continue;
      final address = top.settings.name == 'sync' ? null : AppNav.addressOf(top);
      if (address == null || address.isEmpty) return Links.site;
      if (address.startsWith('http')) return address;
      return address.startsWith('/') ? '${Links.site}$address' : '${Links.site}/$address';
    }
    return switch (AppNav.page.value) {
      'alerts' => '${Links.site}/#alerts',
      'nav' => '${Links.site}/#nav',
      _ => Links.site,
    };
  }

  /// A screenshot was just taken: asks, unless something's in the way.
  static Future<void> taken() async {
    if (!enabled || _asking) return;
    final shown = WidgetsBinding.instance.lifecycleState;
    if (shown != null && shown != AppLifecycleState.resumed) return;
    if (AppNav.context == null || Tours.running || Store.I.get('sgbus_first_run') == 'ask' || AppNav.shooting.value) return;
    final top = _top(AppNav.nav);
    if (top is PopupRoute || top?.settings.name == 'bug') return;
    _asking = true;
    try {
      final page = pageNow();
      final link = pageLink();
      await ask(await picture(), page, link);
    } finally {
      _asking = false;
    }
  }

  /// The sheet, then what was picked, with [png] (the page as it was, if it could be drawn).
  @visibleForTesting
  static Future<void> ask(Uint8List? png, String page, String link) async {
    final context = AppNav.context;
    if (context == null || !context.mounted) return;
    final pick = await showModalBottomSheet<String>(context: context, useRootNavigator: true, showDragHandle: true, builder: (_) => const ScreenshotSheet());
    if (pick == 'share') await share(png, link);
    if (pick == 'bug') await bug(png, page);
  }

  /// The screen as it is, as a PNG, or null where it can't be drawn.
  static Future<Uint8List?> picture() async {
    try {
      final boundary = AppNav.shotKey.currentContext?.findRenderObject();
      if (boundary is! RenderRepaintBoundary) return null;
      final image = await boundary.toImage(pixelRatio: _ratio);
      final data = await image.toByteData(format: ui.ImageByteFormat.png);
      image.dispose();
      return data?.buffer.asUint8List();
    } catch (_) {
      return null;
    }
  }

  /// Share the current page: the picture and the link through the share sheet, or the link alone.
  static Future<void> share(Uint8List? png, String link) async {
    if (png != null && Native.has('shareimage')) {
      try {
        await Native.call('SgBus', 'shareImage', {
          'data': base64Encode(png),
          'name': 'sgbus-page.png',
          'title': 'SG Bus Timings',
          'text': link,
        });
        return;
      } on NativeError {
        // No share sheet for a picture: the link alone.
      }
    }
    final context = AppNav.context;
    if (context != null && context.mounted) await shareLink(context, link, 'SG Bus Timings');
  }

  /// Report a bug, with the picture of [page] among its pictures.
  static Future<void> bug(Uint8List? png, String page) async {
    String? jpeg;
    if (png != null) {
      try {
        jpeg = await compute(BugReport.pageJpeg, png);
      } catch (_) {
        jpeg = null;
      }
    }
    BugReport.openWith(jpeg, page);
  }
}

/// A screenshot's question, from the bottom: Took a screenshot? You might want to… Share the
/// current page, or Report a bug, each with what it does under it.
class ScreenshotSheet extends StatelessWidget {
  const ScreenshotSheet({super.key});

  @override
  Widget build(BuildContext context) {
    final sg = context.sg;
    Widget row(String pick, IconData icon, String title, String note) => ListTile(
          key: ValueKey('shot.$pick'),
          contentPadding: const EdgeInsets.symmetric(horizontal: 24, vertical: 6),
          leading: Icon(icon, size: 28),
          minLeadingWidth: 40,
          title: Text(title, style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w600)),
          subtitle: Padding(padding: const EdgeInsets.only(top: 2), child: Text(note, style: TextStyle(color: sg.muted, fontSize: 15))),
          onTap: () => Navigator.pop(context, pick),
        );
    return SafeArea(
      child: SingleChildScrollView(
        padding: const EdgeInsets.only(bottom: 12),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(24, 0, 24, 4),
              child: Text(tr('shot.title', 'Took a screenshot?'), style: const TextStyle(fontSize: 24, fontWeight: FontWeight.w700)),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(24, 0, 24, 12),
              child: Text(tr('shot.subtitle', 'You might want to…'), style: TextStyle(color: sg.muted, fontSize: 17)),
            ),
            row('share', Icons.share_outlined, tr('shot.share', 'Share the current page'),
                tr('shot.shareNote', 'Send a picture of this page, with its link, to family and friends.')),
            row('bug', Icons.bug_report_outlined, tr('settings.report_a_bug', 'Report a bug'),
                tr('shot.bugNote', 'Something wrong here? Tell Augy, with a picture of this page.')),
          ],
        ),
      ),
    );
  }
}
