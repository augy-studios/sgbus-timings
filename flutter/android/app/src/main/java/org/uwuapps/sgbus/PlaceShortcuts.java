/*
 * Bus home and Bus to work: Home and Work from the page's Places (SgBusPlugin.setPlaces), as
 * long-press shortcuts on the app's icon and as Quick Settings tiles (PlaceTile). Each opens
 * Navigate from where you are to there. Kept here too for LeaveTime, which plans from Home
 * when the phone won't say where you are.
 *
 * The launcher shows two static shortcuts (res/xml/shortcuts.xml) and two of these at most,
 * so with Home or Work set, Near me and Navigate stay and Alerts and Card value make way.
 *
 * And Ask by voice: your favourite stops (WidgetStore.favourites, the page's), after Home and
 * Work, each opening its timings and bound to GET_THING by its name, so "Show Bedok Int on SG
 * Bus" to Google Assistant or Gemini opens it. androidx.core.google.shortcuts gives every one of
 * these shortcuts to Google Play services' index on the phone (the privacy policy says so). Six
 * at most, inside Android's limit with the four static ones.
 */
package org.uwuapps.sgbus;

import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.service.quicksettings.TileService;

import androidx.core.content.pm.ShortcutInfoCompat;
import androidx.core.content.pm.ShortcutManagerCompat;
import androidx.core.graphics.drawable.IconCompat;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

final class PlaceShortcuts {
    private static final String PREFS = "places";
    static final int MAX_FAVOURITES = 6;

    private PlaceShortcuts() {}

    private static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    // { label, lat, lng, url } for "home" or "work", or null if it isn't set.
    static JSONObject place(Context c, String kind) {
        try {
            String s = prefs(c).getString(kind, null);
            return s == null ? null : new JSONObject(s);
        } catch (JSONException e) {
            return null;
        }
    }

    // `url` must be a link to the site: Navigate's, from the page.
    static void set(Context c, JSONObject home, JSONObject work) {
        SharedPreferences.Editor edit = prefs(c).edit();
        for (String kind : new String[]{"home", "work"}) {
            JSONObject p = "home".equals(kind) ? home : work;
            if (p != null && p.optString("url").startsWith(MainActivity.SITE + "/")) edit.putString(kind, p.toString());
            else edit.remove(kind);
        }
        edit.apply();
        refresh(c);
    }

    // The favourite stops' shortcuts, ranked after `from`: each a stop's timings (#code), known
    // to Google Assistant and Gemini by its name.
    @SuppressWarnings("deprecation")
    static List<ShortcutInfoCompat> favourites(Context c, int from) {
        List<ShortcutInfoCompat> list = new ArrayList<>();
        int room = MAX_FAVOURITES;
        try {
            room = Math.min(room, ShortcutManagerCompat.getMaxShortcutCountPerActivity(c) - 4 - from);
        } catch (RuntimeException ignored) {
            // Not asked: six, as most launchers allow.
        }
        JSONArray stops = WidgetStore.favourites(c);
        for (int i = 0; i < stops.length() && list.size() < room; i++) {
            JSONObject s = stops.optJSONObject(i);
            String code = s == null ? "" : s.optString("code");
            if (!code.matches("\\d{5}")) continue;
            String name = s.optString("name").trim();
            if (name.isEmpty()) name = code;
            Intent open = new Intent(Intent.ACTION_VIEW, Uri.parse(MainActivity.SITE + "/#" + code)).setClass(c, MainActivity.class);
            String short_ = name.length() > 24 ? name.substring(0, 23) + "…" : name;
            list.add(new ShortcutInfoCompat.Builder(c, "stop-" + code)
                    .setShortLabel(short_)
                    .setLongLabel(name)
                    .setIcon(IconCompat.createWithResource(c, R.drawable.shortcut_0))
                    .setIntent(open)
                    .setRank(from + list.size())
                    .addCapabilityBinding("actions.intent.GET_THING", "thing.name", Collections.singletonList(name))
                    .build());
        }
        return list;
    }

    static void refresh(Context c) {
        List<ShortcutInfoCompat> list = new ArrayList<>();
        String[][] kinds = {{"home", "Bus home", "Bus home from here"}, {"work", "Bus to work", "Bus to work from here"}};
        for (String[] k : kinds) {
            JSONObject p = place(c, k[0]);
            if (p == null) continue;
            Intent open = new Intent(Intent.ACTION_VIEW, Uri.parse(p.optString("url"))).setClass(c, MainActivity.class);
            list.add(new ShortcutInfoCompat.Builder(c, k[0])
                    .setShortLabel(k[1])
                    .setLongLabel(k[2])
                    .setIcon(IconCompat.createWithResource(c, "home".equals(k[0]) ? R.drawable.shortcut_home : R.drawable.shortcut_work))
                    .setIntent(open)
                    .setRank(list.size())
                    .build());
        }
        list.addAll(favourites(c, list.size()));
        try {
            if (list.isEmpty()) ShortcutManagerCompat.removeAllDynamicShortcuts(c);
            else ShortcutManagerCompat.setDynamicShortcuts(c, list);
        } catch (IllegalStateException | IllegalArgumentException ignored) {
            // Rate-limited, or the launcher won't: the next change tries again.
        }
        // The tiles, if they're in Quick Settings, show whether they've somewhere to go.
        TileService.requestListeningState(c, new ComponentName(c, PlaceTile.Home.class));
        TileService.requestListeningState(c, new ComponentName(c, PlaceTile.Work.class));
    }
}
