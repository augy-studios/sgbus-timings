/*
 * The launcher icon follows the season: snowflakes while it snows, fireworks on a fireworks day,
 * Christmas on 24 and 25 December (docs/season-icon-spec.md). On by default, and switched off in Settings (sgbus_season_icon).
 * Done as SG PSI does its live icon (LiveIcon.java there).
 *
 * Android can't change an app's icon, so the manifest has seven launcher entries, activity
 * aliases of MainActivity, one per icon, and only one is enabled at a time. Switching them has
 * costs, which is why it only happens while the app is off screen (MainActivity.onStop) and,
 * to keep it right when the app isn't opened, by SeasonIconWorker:
 *
 * - Some launchers close an app whose launcher entry changes, so never while it's open.
 * - Some launchers take the icon off the home screen when its entry is disabled, so the guide
 *   says so. The place shortcuts are published again after a switch.
 * - Not while a trip or a Get Off Alert is running (TripService): its notification opens the app.
 *
 * The rules are the app's, read from Flutter's preferences ("flutter.ls.<key>", as the Dart
 * Store keeps them), in step with lib/widgets/season_icon.dart, fireworks.dart (FireworksKind.wanted)
 * and snow.dart (Snow.inSeason), and the website's js/season-icon.js.
 */
package org.uwuapps.sgbus;

import android.content.ComponentName;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;

import java.util.Calendar;
import java.util.Locale;
import java.util.TimeZone;

final class SeasonIcon {
    private static final String PREFS = "FlutterSharedPreferences";
    private static final String KEY = "flutter.ls.";
    // The manifest's activity aliases: the usual icon first, then the kinds.
    static final String[] ALIASES = {"IconDefault", "IconSnow", "IconNewYear", "IconLunar", "IconNational", "IconDiwali", "IconChristmas"};
    static final int DEFAULT = 0, SNOW = 1, NEW_YEAR = 2, LUNAR = 3, NATIONAL = 4, DIWALI = 5, CHRISTMAS = 6;

    // Deepavali itself, 2026 to 2040, in step with FireworksKind's table in lib/widgets/fireworks.dart.
    // The icon is wanted on that day and the day before. Add the years after 2040 before it ends.
    private static final int[][] DIWALI_DAYS = {
        {2026, 11, 8}, {2027, 10, 28}, {2028, 10, 17}, {2029, 11, 5}, {2030, 10, 26},
        {2031, 11, 14}, {2032, 11, 2}, {2033, 10, 22}, {2034, 11, 11}, {2035, 10, 31},
        {2036, 10, 19}, {2037, 11, 7}, {2038, 10, 27}, {2039, 10, 17}, {2040, 11, 4},
    };

    // The first day of Lunar New Year, 2026 to 2040 (month, day), in step with
    // FireworksKind's table in lib/widgets/fireworks.dart. Add the years after 2040 before it ends.
    private static final int[][] LNY = {
        {2026, 2, 17}, {2027, 2, 6}, {2028, 1, 26}, {2029, 2, 13}, {2030, 2, 3},
        {2031, 1, 23}, {2032, 2, 11}, {2033, 1, 31}, {2034, 2, 19}, {2035, 2, 8},
        {2036, 1, 28}, {2037, 2, 15}, {2038, 2, 4}, {2039, 1, 24}, {2040, 2, 12},
    };

    private SeasonIcon() {}

    private static String setting(Context context, String key) {
        SharedPreferences p = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        try {
            return p.getString(KEY + key, null);
        } catch (ClassCastException e) {
            return null;
        }
    }

    // Missing is on, `off` is off.
    private static boolean on(Context context, String key) {
        return !"off".equals(setting(context, key));
    }

    // The app's language: the one picked in Settings, or the phone's when none is.
    private static String lang(Context context) {
        String l = setting(context, "sgbus_lang");
        if (l != null) return l;
        String tag = context.getResources().getConfiguration().getLocales().get(0).toLanguageTag().toLowerCase(Locale.ROOT);
        if (tag.startsWith("zh")) return "zh-SG";
        if (tag.equals("ms") || tag.startsWith("ms-")) return "ms";
        if (tag.equals("ta") || tag.startsWith("ta-")) return "ta";
        return "en";
    }

    // Whether [c] (local) is the first or second day of Lunar New Year.
    private static boolean lunarDay(Calendar c) {
        int y = c.get(Calendar.YEAR);
        for (int[] d : LNY) {
            if (d[0] != y) continue;
            Calendar a = Calendar.getInstance();
            a.clear();
            a.set(y, d[1] - 1, d[2]);
            for (int i = 0; i < 2; i++) {
                if (c.get(Calendar.MONTH) == a.get(Calendar.MONTH) && c.get(Calendar.DAY_OF_MONTH) == a.get(Calendar.DAY_OF_MONTH)) return true;
                a.add(Calendar.DAY_OF_MONTH, 1);
            }
        }
        return false;
    }

    // Whether [c] (local) is Deepavali or the day before it.
    private static boolean diwaliDay(Calendar c) {
        int y = c.get(Calendar.YEAR);
        for (int[] d : DIWALI_DAYS) {
            if (d[0] != y && d[0] != y + 1) continue;
            Calendar a = Calendar.getInstance();
            a.clear();
            a.set(d[0], d[1] - 1, d[2]);
            for (int i = 0; i < 2; i++) {
                if (c.get(Calendar.YEAR) == a.get(Calendar.YEAR) && c.get(Calendar.MONTH) == a.get(Calendar.MONTH)
                        && c.get(Calendar.DAY_OF_MONTH) == a.get(Calendar.DAY_OF_MONTH)) return true;
                a.add(Calendar.DAY_OF_MONTH, -1);
            }
        }
        return false;
    }

    // The icon wanted now: the index into ALIASES.
    static int wanted(Context context) {
        if (!on(context, "sgbus_season_icon")) return DEFAULT;
        Calendar local = Calendar.getInstance();
        int month = local.get(Calendar.MONTH), day = local.get(Calendar.DAY_OF_MONTH);
        // A fireworks day whose switch is on, New Year's Day first, as the shows go.
        if (month == Calendar.JANUARY && day == 1 && on(context, "sgbus_fireworks")) return NEW_YEAR;
        String lang = lang(context);
        if (on(context, "sgbus_fireworks_lny") && (lang.equals("en") || lang.equals("zh-SG")) && lunarDay(local)) return LUNAR;
        if (month == Calendar.AUGUST && day == 9 && on(context, "sgbus_fireworks_ndp")) return NATIONAL;
        if (on(context, "sgbus_fireworks_diwali") && (lang.equals("en") || lang.equals("ta")) && diwaliDay(local)) return DIWALI;
        // Christmas Eve and Day, with its switch on, then the snow.
        if (month == Calendar.DECEMBER && (day == 24 || day == 25) && on(context, "sgbus_christmas")) return CHRISTMAS;
        // Snow's season, 1 December to 1 January, on Singapore's calendar.
        if (on(context, "sgbus_snow")) {
            Calendar sg = Calendar.getInstance(TimeZone.getTimeZone("Asia/Singapore"));
            if (sg.get(Calendar.MONTH) == Calendar.DECEMBER || (sg.get(Calendar.MONTH) == Calendar.JANUARY && sg.get(Calendar.DAY_OF_MONTH) == 1)) return SNOW;
        }
        return DEFAULT;
    }

    // Puts the icon in step with the season, unless the app is on screen (MainActivity.onStop
    // does it then) or a trip is being followed.
    static void update(Context context) {
        if (MainActivity.inFront || TripService.running()) return;
        show(context, wanted(context));
    }

    // The icon the enabled entry shows. The usual one's enabled in the manifest; the rest only
    // once switched to.
    static int current(Context context) {
        PackageManager pm = context.getPackageManager();
        for (int i = 0; i < ALIASES.length; i++) {
            int state = pm.getComponentEnabledSetting(component(context, i));
            if (state == PackageManager.COMPONENT_ENABLED_STATE_ENABLED
                    || (state == PackageManager.COMPONENT_ENABLED_STATE_DEFAULT && i == DEFAULT)) return i;
        }
        return DEFAULT;
    }

    private static void show(Context context, int kind) {
        if (kind == current(context)) return;
        PackageManager pm = context.getPackageManager();
        // The new one on first, so there's never a moment with no launcher entry at all.
        pm.setComponentEnabledSetting(component(context, kind),
                PackageManager.COMPONENT_ENABLED_STATE_ENABLED, PackageManager.DONT_KILL_APP);
        for (int i = 0; i < ALIASES.length; i++) {
            if (i == kind) continue;
            pm.setComponentEnabledSetting(component(context, i),
                    PackageManager.COMPONENT_ENABLED_STATE_DISABLED, PackageManager.DONT_KILL_APP);
        }
        // Some launchers drop the shortcuts of the entry that went: publish them again.
        PlaceShortcuts.refresh(context);
    }

    private static ComponentName component(Context context, int kind) {
        return new ComponentName(context.getPackageName(), "org.uwuapps.sgbus." + ALIASES[kind]);
    }
}
