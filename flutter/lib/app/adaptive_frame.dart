// Tablets, unfolded foldables and Chromebook windows (Google Play's "Adaptive ready" tier): the
// Android app on a wide window uses the layouts the desktop app has. From 600 dp wide (and 480 dp
// tall) the navigation rail (widgets/nav_rail.dart) takes the Edge Tray's place, and the shell
// (app/shell.dart) shares the room with its detail pane: one pane from 600 to 840 dp, the list
// and the detail side by side above 840 dp (DeskPanes.layoutForWindow). Under that, and on a
// phone either way up, nothing here draws anything: the app is the phone's as it always was.
//
// It works as desktop/chrome.dart does, around the app's navigator, so a window resized, a
// foldable opened or closed, or a phone turned keeps every screen and its state: the navigator
// has a global key, and only what's drawn beside it changes. Each page and screen is told the
// size of the room it has, not the window's.
import 'package:material_ui/material_ui.dart';
import 'package:flutter/gestures.dart';
import 'package:flutter/services.dart';

import '../widgets/nav_rail.dart';
import 'nav.dart';

/// The app's navigator, with the rail beside it on a wide window. Used by the Android app only;
/// the desktop has its own chrome.
class AdaptiveFrame extends StatefulWidget {
  const AdaptiveFrame({super.key, required this.child});
  final Widget child;

  @override
  State<AdaptiveFrame> createState() => _AdaptiveFrameState();
}

/// Holds the one overlay entry, as the desktop's chrome does: the rail's buttons need an Overlay
/// for their tooltips, and the frame sits above the navigator's own.
class _AdaptiveFrameState extends State<AdaptiveFrame> {
  late final OverlayEntry _entry = OverlayEntry(
    builder: (_) => _Body(child: widget.child),
  );

  /// The app's rebuilt (a new theme, say): the frame is drawn again with it.
  @override
  void didUpdateWidget(covariant AdaptiveFrame oldWidget) {
    super.didUpdateWidget(oldWidget);
    _entry.markNeedsBuild();
  }

  @override
  Widget build(BuildContext context) => Overlay(initialEntries: [_entry]);
}

/// The layout for the window: the rail (if wide) and the content, told its own size.
class _Body extends StatelessWidget {
  const _Body({required this.child});
  final Widget child;

  /// Esc, once nothing closer has used it (a menu's own handler comes first): lets go of a text
  /// box, else closes the dialog or screen in front, or the detail pane's screen, as Back does.
  static KeyEventResult _key(FocusNode node, KeyEvent event) {
    if (event is! KeyDownEvent || event.logicalKey != LogicalKeyboardKey.escape) {
      return KeyEventResult.ignored;
    }
    final focus = FocusManager.instance.primaryFocus;
    if (focus?.context?.findAncestorWidgetOfExactType<EditableText>() != null) {
      focus!.unfocus();
      return KeyEventResult.handled;
    }
    final pane = AppNav.pane;
    final root = AppNav.nav;
    if (root != null && root.canPop()) {
      root.maybePop();
    } else if (pane != null && pane.canPop()) {
      pane.maybePop();
    } else if (!AppNav.pageBack()) {
      return KeyEventResult.ignored;
    }
    return KeyEventResult.handled;
  }

  @override
  Widget build(BuildContext context) {
    final media = MediaQuery.of(context);
    final layout = DeskPanes.layoutForWindow(
      media.size.width,
      media.size.height,
    );
    final wide = layout != DeskLayout.phone;
    final content = wide
        ? LayoutBuilder(
            builder: (context, box) => MediaQuery(
              // The rail keeps clear of the left bar or cutout, so the pages needn't.
              data: media.copyWith(
                size: box.biggest,
                padding: media.padding.copyWith(left: 0),
                viewPadding: media.viewPadding.copyWith(left: 0),
              ),
              child: DeskLayoutScope(layout: layout, child: child),
            ),
          )
        : child;
    // Focus lands back here when nothing else has it, so a keyboard's Esc and Tab still work.
    return FocusScope(
      autofocus: true,
      skipTraversal: true,
      onKeyEvent: _key,
      // Every tap and click notes whether it was in the detail pane (app/nav.dart's fromPane).
      child: Listener(
        behavior: HitTestBehavior.translucent,
        onPointerDown: (e) => AppNav.fromPane = AppNav.paneContains(e.position),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            // Always the first child, so the content keeps its place as the rail comes and goes.
            wide ? const DeskRail(safe: true) : const SizedBox.shrink(),
            Expanded(child: content),
          ],
        ),
      ),
    );
  }
}

/// Scrolling for a mouse or a trackpad on a tablet or a Chromebook: the wheel as ever, a scroll
/// bar to grab while a mouse is connected, and dragging with the mouse as with a finger.
class PointerScrollBehavior extends MaterialScrollBehavior {
  const PointerScrollBehavior();

  @override
  Set<PointerDeviceKind> get dragDevices => {
    ...super.dragDevices,
    PointerDeviceKind.mouse,
  };

  /// A scroll bar only while a mouse is connected; a finger needs none.
  @override
  Widget buildScrollbar(
    BuildContext context,
    Widget child,
    ScrollableDetails details,
  ) {
    if (!WidgetsBinding.instance.mouseTracker.mouseIsConnected) return child;
    return Scrollbar(controller: details.controller, child: child);
  }
}
