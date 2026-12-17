/*
 * Following a trip with the screen off, for the Get Off Alert (main-site/js/trip.js, through
 * js/app-bridge.js). A web page only gets your location while it's on screen; this app's
 * TripService gets it the whole trip.
 *
 *   start({ title, text })   asks for location if it hasn't got it, then starts TripService
 *                            with its notification. The first time, it also asks for location
 *                            "all the time", which Android 11 and later ask on a settings page
 *                            of their own; the trip works without it. Rejects "permission" if
 *                            location is refused.
 *   update({ title, text })  the notification's text, as the trip goes on. Both also take `ask`,
 *                            a label for a Not this one button while the page asks "On the
 *                            228?"; empty takes it away
 *   alert({ title, body, quiet, kind })   the Get Off Alert, as a notification over the lock screen;
 *                            `quiet`, its sound in earphones only (2.1.0); `kind` "now", its
 *                            last call, buzzing "NOW", or "end", the trip's end, buzzing "END"
 *                            (2.7.3)
 *                            The first trip also asks to leave the app out of battery
 *                            optimisation, once (2.1.0).
 *   stop()                   the trip's over
 *   status()                 { running, location, background, notifications, liveUpdates }:
 *                            `liveUpdates` on Android 16 and later only, whether the trip's
 *                            notification may be a Live Update (promoted to the top and the
 *                            status bar), which most phones leave off until it's turned on
 *   liveUpdates()            opens the app's Live Updates setting (Android 16), or failing that
 *                            its notification settings
 *
 * Events: "notOn" when Not this one is tapped, "location" { lat, lng, accuracy, heading,
 * speed, time, pace, kmh } for each fix, and
 * "end" when the notification's End trip is tapped. `pace` is "walking", "riding" or "still" by
 * your average speed over the last few seconds, `kmh` (Pace, 2.0.8); both are left out with
 * nothing recent to go by.
 */
package org.uwuapps.sgbus;

import android.Manifest;
import android.app.NotificationManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.location.Location;
import android.os.Build;
import android.provider.Settings;

import androidx.core.content.ContextCompat;

import org.uwuapps.sgbus.bridge.JSObject;
import org.uwuapps.sgbus.bridge.PermissionState;
import org.uwuapps.sgbus.bridge.Plugin;
import org.uwuapps.sgbus.bridge.PluginCall;
import org.uwuapps.sgbus.bridge.PluginMethod;
import org.uwuapps.sgbus.bridge.AppPlugin;
import org.uwuapps.sgbus.bridge.Permission;
import org.uwuapps.sgbus.bridge.PermissionCallback;

import java.lang.ref.WeakReference;

@AppPlugin(
        name = "Trip",
        permissions = {
                @Permission(alias = "location", strings = {
                        Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION}),
                @Permission(alias = "background", strings = {Manifest.permission.ACCESS_BACKGROUND_LOCATION}),
                @Permission(alias = "notifications", strings = {Manifest.permission.POST_NOTIFICATIONS}),
        }
)
public class TripPlugin extends Plugin {
    private static final String PREFS = "trip";
    private static final String ASKED_BACKGROUND = "asked_background";
    private static final String ASKED_NOTIFICATIONS = "asked_notifications";
    private static final String ASKED_BATTERY = "asked_battery";

    private static WeakReference<TripPlugin> sPlugin = new WeakReference<>(null);

    // Set by stop(): a trip ended while its permission screens were up isn't started after them.
    private volatile boolean mStopped;

    @Override
    public void load() {
        sPlugin = new WeakReference<>(this);
    }

    static boolean hasLocation(Context context) {
        return ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
                || ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED;
    }

    private boolean hasBackground() {
        return Build.VERSION.SDK_INT < Build.VERSION_CODES.Q
                || ContextCompat.checkSelfPermission(getContext(), Manifest.permission.ACCESS_BACKGROUND_LOCATION) == PackageManager.PERMISSION_GRANTED;
    }

    private boolean hasNotifications() {
        return Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU
                || getPermissionState("notifications") == PermissionState.GRANTED;
    }

    private SharedPreferences prefs() {
        return getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    // Asked once each, so a trip never starts with a prompt you've already answered.
    private boolean firstTime(String key) {
        if (prefs().getBoolean(key, false)) return false;
        prefs().edit().putBoolean(key, true).apply();
        return true;
    }

    @PluginMethod
    public void start(PluginCall call) {
        mStopped = false;
        if (!hasLocation(getContext())) {
            requestPermissionForAlias("location", call, "afterLocation");
            return;
        }
        afterLocation(call);
    }

    @PermissionCallback
    private void afterLocation(PluginCall call) {
        if (!hasLocation(getContext())) {
            call.reject("Location wasn't allowed", "permission");
            return;
        }
        if (!hasNotifications() && firstTime(ASKED_NOTIFICATIONS)) {
            requestPermissionForAlias("notifications", call, "afterNotifications");
            return;
        }
        afterNotifications(call);
    }

    @PermissionCallback
    private void afterNotifications(PluginCall call) {
        // Not in a Google Play build's manifest: a trip works without it.
        if (!hasBackground() && SgBusPlugin.declares(getContext(), Manifest.permission.ACCESS_BACKGROUND_LOCATION)
                && firstTime(ASKED_BACKGROUND)) {
            requestPermissionForAlias("background", call, "afterBackground");
            return;
        }
        afterBackground(call);
    }

    @PermissionCallback
    private void afterBackground(PluginCall call) {
        // Back from a permission screen, the page may have ended the trip meanwhile.
        if (mStopped) {
            call.reject("The trip ended", "ended");
            return;
        }
        // Once, on the first trip: Android's own yes/no to leaving the app out of battery
        // optimisation, which some phones (Xiaomi, Samsung, Oppo) use to stop a trip in the
        // background (2.1.0). The trip starts either way.
        // A Google Play build can't ask this, and doesn't open Android's list unasked.
        if (!SgBusPlugin.batteryFree(getContext())
                && SgBusPlugin.declares(getContext(), Manifest.permission.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS)
                && firstTime(ASKED_BATTERY)) {
            try {
                getActivity().startActivity(SgBusPlugin.batteryIntent(getContext()));
            } catch (android.content.ActivityNotFoundException ignored) {
                // A phone without the screen: nothing to ask.
            }
        }
        TripService.start(getContext(), call.getString("title", "On a trip"), call.getString("text", ""),
                call.getString("icon"), call.getString("color"), call.getString("sub"),
                call.getString("chip"), call.getString("progress"), call.getString("ask"));
        call.resolve(status());
    }

    @PluginMethod
    public void update(PluginCall call) {
        TripService.update(getContext(), call.getString("title", "On a trip"), call.getString("text", ""),
                call.getString("icon"), call.getString("color"), call.getString("sub"),
                call.getString("chip"), call.getString("progress"), call.getString("ask"));
        call.resolve();
    }

    // `quiet`: Settings has the alert's sound in earphones only (2.1.0). It buzzes, and sounds in
    // earphones if there are any, never out loud (EarBeep: a call-only Bluetooth earpiece too,
    // from 2.2.6). `kind` (2.7.3): "now" for the last call a stop before you get off, buzzing
    // "NOW", in place of the Get Off Alert's notification; "end" as the trip ends, buzzing "END",
    // with no sound; left out, the Get Off Alert, buzzing "OFF".
    @PluginMethod
    public void alert(PluginCall call) {
        boolean quiet = Boolean.TRUE.equals(call.getBoolean("quiet", false));
        String kind = call.getString("kind", "");
        JSObject out = new JSObject();
        if ("end".equals(kind)) {
            out.put("shown", Notifications.post(getContext(), Notifications.TRIP_END, "trip-end",
                    call.getString("title", "Trip ended"), call.getString("body", ""), null));
            Notifications.buzz(getContext(), Notifications.END);
            call.resolve(out);
            return;
        }
        boolean now = "now".equals(kind);
        // To the watch, if it has the app, which buzzes for it: then the phone's own copy isn't
        // bridged to it as well. This runs off the main thread, so it can wait on Play services.
        String title = call.getString("title", now ? "Ring the bell NOW" : "Get Off Alert");
        String body = call.getString("body", "");
        boolean onWatch = WearSync.alert(getContext(), title, body);
        String channel = now ? (quiet ? Notifications.GET_OFF_NOW_QUIET : Notifications.GET_OFF_NOW)
                : (quiet ? Notifications.GET_OFF_QUIET : Notifications.GET_OFF);
        out.put("shown", Notifications.post(getContext(), channel, "get-off",
                title, body, null, onWatch));
        Notifications.buzz(getContext(), now ? Notifications.NOW : Notifications.OFF);
        if (quiet) EarBeep.beep(getContext());
        call.resolve(out);
    }

    // Spoken stops (Settings): `text` said in the phone's voice for `lang`, in earphones or
    // hearing aids only, never out loud (StopSpeaker). Answers said: false with none in, or no
    // voice for the language.
    @PluginMethod
    public void speak(PluginCall call) {
        JSObject out = new JSObject();
        out.put("said", StopSpeaker.speak(getContext(), call.getString("text", ""), call.getString("lang", "en")));
        call.resolve(out);
    }

    // A buzz with no notification from here: "board", two short ones, for Get ready to board and
    // the like.
    @PluginMethod
    public void buzz(PluginCall call) {
        Notifications.buzz(getContext(), "get_off".equals(call.getString("what", "")) ? Notifications.OFF : Notifications.BOARD_BUZZ);
        call.resolve();
    }

    @PluginMethod
    public void stop(PluginCall call) {
        mStopped = true;
        TripService.stop(getContext());
        call.resolve();
    }

    @PluginMethod
    public void status(PluginCall call) {
        call.resolve(status());
    }

    // The app's own Live Updates setting, where Android has one (16 and later), else its
    // notification settings.
    @PluginMethod
    public void liveUpdates(PluginCall call) {
        Context context = getContext();
        String action = Build.VERSION.SDK_INT >= Build.VERSION_CODES.BAKLAVA
                ? Settings.ACTION_APP_NOTIFICATION_PROMOTION_SETTINGS
                : Settings.ACTION_APP_NOTIFICATION_SETTINGS;
        Intent intent = Outside.settings(new Intent(action)
                .putExtra(Settings.EXTRA_APP_PACKAGE, context.getPackageName()));
        try {
            context.startActivity(intent);
        } catch (RuntimeException e) {
            try {
                context.startActivity(Outside.settings(new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                        .putExtra(Settings.EXTRA_APP_PACKAGE, context.getPackageName())));
            } catch (RuntimeException again) {
                call.reject("Couldn't open the notification settings", "settings");
                return;
            }
        }
        call.resolve();
    }

    // Whether the trip's notification may be a Live Update: Android 16 and later only.
    private static Boolean liveUpdatesAllowed(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.BAKLAVA) return null;
        NotificationManager nm = context.getSystemService(NotificationManager.class);
        return nm == null ? null : nm.canPostPromotedNotifications();
    }

    private JSObject status() {
        JSObject out = new JSObject();
        out.put("running", TripService.running());
        out.put("location", hasLocation(getContext()));
        out.put("background", hasBackground());
        out.put("notifications", Notifications.allowed(getContext()));
        Boolean live = liveUpdatesAllowed(getContext());
        if (live != null) out.put("liveUpdates", live.booleanValue());
        Location last = TripService.last();
        if (last != null) out.put("last", fix(last));
        return out;
    }

    private static JSObject fix(Location l) {
        JSObject out = new JSObject();
        out.put("lat", l.getLatitude());
        out.put("lng", l.getLongitude());
        out.put("accuracy", l.hasAccuracy() ? l.getAccuracy() : 9999);
        if (l.hasBearing()) out.put("heading", l.getBearing());
        if (l.hasSpeed()) out.put("speed", l.getSpeed());
        out.put("time", l.getTime());
        Pace pace = TripService.pace();
        String state = pace.state();
        if (state != null) out.put("pace", state);
        double kmh = pace.kmh();
        if (kmh >= 0) out.put("kmh", Math.round(kmh * 10) / 10.0);
        return out;
    }

    static void onFix(Location l) {
        TripPlugin plugin = sPlugin.get();
        if (plugin != null) plugin.notifyListeners("location", fix(l));
    }

    // Not this one, on the notification's "On the 228?".
    static void onNotOn() {
        TripPlugin plugin = sPlugin.get();
        if (plugin != null) plugin.notifyListeners("notOn", new JSObject());
    }

    static void onEnd() {
        TripPlugin plugin = sPlugin.get();
        if (plugin != null) plugin.notifyListeners("end", new JSObject());
    }
}
