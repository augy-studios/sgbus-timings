/*
 * Your favourite stops, handed to the Wear OS app (android/native/wear/) over the Wearable
 * Data Layer each time the page sends them (SgBusPlugin.setFavourites): its tile shows the
 * nearest one's buses. Kept by Google Play services, so a watch paired later still gets them.
 * Nothing happens without a watch, or without Play services.
 *
 * Also your trip (TripService), which Android doesn't bridge to a watch as it's an ongoing
 * notification: its words and bar go to the watch's TripListener as a DataItem at /trip each time the
 * notification changes (at most every TRIP_EVERY_MS unless its words changed), and it's deleted when
 * the trip ends. The Get Off Alert goes as a message at /trip/alert, to the watches that have the
 * app (the capability TRIP_CAPABILITY, in the watch's res/values/wear.xml), which then buzz in the
 * alert's place: alert() tells TripPlugin to have Notifications.post keep the phone's own copy off the watch,
 * so it doesn't buzz twice. Without the watch's app, the alert is bridged as it always was.
 */
package org.uwuapps.sgbus;

import android.content.Context;
import android.net.Uri;

import com.google.android.gms.tasks.Tasks;
import com.google.android.gms.wearable.CapabilityClient;
import com.google.android.gms.wearable.CapabilityInfo;
import com.google.android.gms.wearable.Node;
import com.google.android.gms.wearable.PutDataMapRequest;
import com.google.android.gms.wearable.Wearable;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.nio.charset.StandardCharsets;
import java.util.Collections;
import java.util.HashSet;
import java.util.Set;
import java.util.concurrent.TimeUnit;

final class WearSync {
    // Keep in step with wear/.../Store.PATH.
    private static final String PATH = "/favourites";

    // Keep in step with wear/.../TripListener.TRIP_PATH, TRIP_ALERT_PATH and its keys.
    private static final String TRIP_PATH = "/trip";
    private static final String TRIP_ALERT_PATH = "/trip/alert";
    // Keep in step with wear/src/main/res/values/wear.xml (android_wear_capabilities).
    private static final String TRIP_CAPABILITY = "sgbus_trip";
    // The trip's bar moves all the time: it's sent at most this often unless the words changed.
    private static final long TRIP_EVERY_MS = 10_000;
    // How long a look at which watches have the app is believed, and the most it's waited for.
    private static final long CAPABILITY_FRESH_MS = 2 * 60_000;
    private static final long CAPABILITY_WAIT_MS = 1_000;

    private static String sTripWords = "";
    private static String sTripSent = "";
    private static long sTripAt;
    private static boolean sTripOn;
    private static Set<String> sWatches = Collections.emptySet();
    private static long sWatchesAt;

    private WearSync() {}

    static void send(Context c, JSONArray stops) {
        if (!OfflineSharePlugin.canNearby(c)) return;
        try {
            PutDataMapRequest req = PutDataMapRequest.create(PATH);
            req.getDataMap().putString("stops", stops.toString());
            Wearable.getDataClient(c).putDataItem(req.asPutDataRequest().setUrgent())
                    .addOnFailureListener(e -> { /* no Wear OS on this phone */ });
        } catch (RuntimeException ignored) {
            // The Wearable API isn't there: no watch to tell.
        }
    }

    // The trip's notification as it stands, for the watch. `progress` is the page's bar as JSON
    // ({ segments: [{ length }], at }) or null, `color` the line's "#009645" or null. Throttled:
    // the same words go no more often than TRIP_EVERY_MS; new words go at once.
    static synchronized void trip(Context c, String title, String text, String sub, String color, JSONObject progress) {
        long now = System.currentTimeMillis();
        int at = -1;
        int of = -1;
        if (progress != null && progress.has("at")) {
            at = progress.optInt("at");
            JSONArray parts = progress.optJSONArray("segments");
            of = 0;
            for (int i = 0; parts != null && i < parts.length(); i++) {
                JSONObject part = parts.optJSONObject(i);
                if (part != null) of += part.optInt("length");
            }
            if (of <= 0) at = of = -1;
        }
        String words = title + "\n" + text + "\n" + sub + "\n" + color;
        String all = words + "\n" + at + "/" + of;
        boolean same = words.equals(sTripWords);
        if (sTripOn && all.equals(sTripSent)) return;
        if (sTripOn && same && now - sTripAt < TRIP_EVERY_MS) return;
        if (!OfflineSharePlugin.canNearby(c)) return;
        try {
            PutDataMapRequest req = PutDataMapRequest.create(TRIP_PATH);
            req.getDataMap().putString("title", title == null ? "" : title);
            req.getDataMap().putString("text", text == null ? "" : text);
            if (sub != null && !sub.isEmpty()) req.getDataMap().putString("sub", sub);
            if (color != null && !color.isEmpty()) req.getDataMap().putString("color", color);
            if (at >= 0) {
                req.getDataMap().putInt("at", at);
                req.getDataMap().putInt("of", of);
            }
            req.getDataMap().putLong("time", now);
            Wearable.getDataClient(c).putDataItem(req.asPutDataRequest().setUrgent())
                    .addOnFailureListener(e -> { /* no Wear OS on this phone */ });
            sTripWords = words;
            sTripSent = all;
            sTripAt = now;
            sTripOn = true;
        } catch (RuntimeException ignored) {
            // The Wearable API isn't there: no watch to tell.
        }
    }

    // The trip's over: the watch takes its notification down.
    static synchronized void tripEnded(Context c) {
        if (!sTripOn) return;
        sTripOn = false;
        sTripWords = "";
        sTripSent = "";
        try {
            Uri uri = new Uri.Builder().scheme("wear").path(TRIP_PATH).build();
            Wearable.getDataClient(c).deleteDataItems(uri)
                    .addOnFailureListener(e -> { /* no Wear OS on this phone */ });
        } catch (RuntimeException ignored) {
            // The Wearable API isn't there: no watch to tell.
        }
    }

    // The connected watches that have the app: their node ids, from a look believed for two
    // minutes. Waits at most a second, so call it off the main thread (TripService asks at the
    // start of a trip, so the alert itself rarely waits). Empty when it can't tell.
    static Set<String> watches(Context c) {
        long now = System.currentTimeMillis();
        synchronized (WearSync.class) {
            if (sWatchesAt != 0 && now - sWatchesAt < CAPABILITY_FRESH_MS) return sWatches;
        }
        Set<String> ids = new HashSet<>();
        try {
            if (OfflineSharePlugin.canNearby(c)) {
                CapabilityInfo info = Tasks.await(Wearable.getCapabilityClient(c)
                        .getCapability(TRIP_CAPABILITY, CapabilityClient.FILTER_REACHABLE), CAPABILITY_WAIT_MS, TimeUnit.MILLISECONDS);
                if (info != null) for (Node node : info.getNodes()) ids.add(node.getId());
            }
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            return Collections.emptySet();
        } catch (Exception ignored) {
            // Timed out, or no Wearable API: unknown, so the alert is bridged as before.
            return Collections.emptySet();
        }
        synchronized (WearSync.class) {
            sWatches = ids;
            sWatchesAt = System.currentTimeMillis();
        }
        return ids;
    }

    // The Get Off Alert, to the watches that have the app, which buzz and show it themselves.
    // True when it was sent to at least one: Notifications.post then keeps the phone's own copy
    // off the watch (setLocalOnly), so the wrist doesn't buzz twice. Off the main thread, as above.
    static boolean alert(Context c, String title, String body) {
        try {
            Set<String> ids = watches(c);
            if (ids.isEmpty()) return false;
            JSONObject message = new JSONObject();
            message.put("title", title == null ? "" : title);
            message.put("body", body == null ? "" : body);
            byte[] data = message.toString().getBytes(StandardCharsets.UTF_8);
            for (String id : ids) {
                Wearable.getMessageClient(c).sendMessage(id, TRIP_ALERT_PATH, data)
                        .addOnFailureListener(e -> { /* the watch went away */ });
            }
            return true;
        } catch (JSONException | RuntimeException ignored) {
            // No watch, no Play services: the phone's own alert is what's left.
            return false;
        }
    }
}
