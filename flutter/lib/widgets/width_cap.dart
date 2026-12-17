// Reading width on a wide window: a text-heavy full-screen screen (Settings, Theme, the privacy
// policy…) kept to 840 dp and centred, not stretched across a tablet or a Chromebook window. The
// map, the departures board and the screens that draw edge to edge keep the whole window.
import 'package:material_ui/material_ui.dart';

/// The widest a capped screen goes.
const screenMaxWidth = 840.0;

/// The screens (by their route's name) that read better in a column.
const cappedScreens = {'settings', 'theme', 'privacy', 'achievements', 'coins', 'setup', 'bug', 'routines', 'sync', 'team', 'calendar'};

/// Android's page transition, with a capped screen held to [screenMaxWidth] and centred over its
/// own background, on a window wider than that. On any other width it's [inner] as it was.
class CappedTransitions extends PageTransitionsBuilder {
  const CappedTransitions(this.inner);
  final PageTransitionsBuilder inner;

  @override
  Widget buildTransitions<T>(PageRoute<T> route, BuildContext context, Animation<double> animation, Animation<double> secondaryAnimation, Widget child) {
    final capped = cappedScreens.contains(route.settings.name)
        ? LayoutBuilder(builder: (context, box) {
            if (box.maxWidth <= screenMaxWidth) return child;
            return ColoredBox(
              color: Theme.of(context).scaffoldBackgroundColor,
              child: Align(alignment: Alignment.topCenter, child: ConstrainedBox(constraints: const BoxConstraints(maxWidth: screenMaxWidth), child: child)),
            );
          })
        : child;
    return inner.buildTransitions<T>(route, context, animation, secondaryAnimation, capped);
  }
}
