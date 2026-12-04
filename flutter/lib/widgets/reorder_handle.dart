// The ⠿ handle a list's rows are moved by (Places, Favourites' Reorder lists): dragged straight
// away. On the desktop it has its tooltip, and the up and down arrow keys move its row once it has
// the focus, as the site's handle does. On a phone a held tooltip would take the hold and stop the
// drag, so it has none: its words are for screen readers, and the row itself drags once held
// (ReorderableDelayedDragStartListener round it).
import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';

import '../i18n/i18n.dart';
import '../native/native_bridge.dart';
import '../theme/theme.dart';

class ReorderHandle extends StatelessWidget {
  const ReorderHandle({super.key, required this.index, required this.name, required this.onMove, this.padding = const EdgeInsets.only(right: 8), this.iconKey});

  final int index;
  final String name;

  /// Up (-1) or down (1) a row, from the arrow keys.
  final void Function(int by) onMove;
  final EdgeInsets padding;
  final Key? iconKey;

  static bool get keys => Native.has('desktop');

  @override
  Widget build(BuildContext context) {
    final icon = Padding(padding: padding, child: Icon(Icons.drag_indicator, color: context.sg.muted, key: iconKey));
    final Widget child = keys
        ? Focus(
            onKeyEvent: (_, e) {
              if (e is KeyUpEvent) return KeyEventResult.ignored;
              final by = e.logicalKey == LogicalKeyboardKey.arrowUp ? -1 : (e.logicalKey == LogicalKeyboardKey.arrowDown ? 1 : 0);
              if (by == 0) return KeyEventResult.ignored;
              onMove(by);
              return KeyEventResult.handled;
            },
            child: Builder(builder: (context) {
              final focused = Focus.of(context).hasFocus;
              return Tooltip(
                message: tr('places.moveName', 'Move {place}. Drag, or use the up and down arrow keys.', {'place': name}),
                child: DecoratedBox(
                  decoration: BoxDecoration(borderRadius: BorderRadius.circular(6), border: focused ? Border.all(color: context.sg.brandInk, width: 2) : null),
                  child: icon,
                ),
              );
            }),
          )
        : Semantics(label: tr('places.moveHold', 'Move {place}. Drag this, or hold the row and drag.', {'place': name}), child: icon);
    return ReorderableDragStartListener(index: index, child: child);
  }
}

/// Move up and Move down, for a row's menu.
List<PopupMenuEntry<String>> moveItems({required bool up, required bool down}) => [
      if (up) PopupMenuItem(value: 'up', child: Text(tr('places.moveUp', 'Move up'))),
      if (down) PopupMenuItem(value: 'down', child: Text(tr('places.moveDown', 'Move down'))),
    ];
