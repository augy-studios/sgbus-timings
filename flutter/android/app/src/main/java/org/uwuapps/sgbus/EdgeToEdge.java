/*
 * Lays a window out edge to edge, under the status and navigation bars, on every Android: Android 15
 * and later do it whatever an app says, and this makes the ones before match. The screen then keeps
 * its own words and buttons clear of the bars, by the window's insets.
 *
 * androidx.activity's EdgeToEdge.enable and androidx.core's WindowCompat.enableEdgeToEdge do the same,
 * but by Window.setStatusBarColor and setNavigationBarColor, which Android 15 deprecated and Google
 * Play warns of. The bars' colours are the theme's instead (UpdateTheme, values/update.xml).
 */
package org.uwuapps.sgbus;

import android.app.Activity;
import android.content.res.Configuration;
import android.os.Build;
import android.view.Window;

import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;

final class EdgeToEdge {
    private EdgeToEdge() {}

    /** Call it in onCreate, before the content's set. The bars' icons are dark in light mode. */
    static void enable(Activity activity) {
        Window window = activity.getWindow();
        WindowCompat.setDecorFitsSystemWindows(window, false);
        boolean dark = (activity.getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK)
                == Configuration.UI_MODE_NIGHT_YES;
        WindowInsetsControllerCompat bars = WindowCompat.getInsetsController(window, window.getDecorView());
        bars.setAppearanceLightStatusBars(!dark);
        // Before Android 8.0 the navigation bar's icons are always light, on the theme's dark scrim.
        bars.setAppearanceLightNavigationBars(!dark && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O);
    }
}
