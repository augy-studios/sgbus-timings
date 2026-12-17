/*
 * Your trip on the watch. Android doesn't bridge the phone's ongoing trip notification ("On a trip:
 * 3 stops to Bedok Int") to a watch, so the phone's app (WearSync.trip) puts its words and bar on the
 * Wearable Data Layer at /trip, and this shows them as an ongoing notification with an Ongoing
 * Activity: on the watch face and in the recents, with a bar of the trip, and a tap opens the app on
 * the phone (OpenOnPhone). When the trip ends the phone deletes /trip and this takes it down.
 *
 * The Get Off Alert comes as a message at /trip/alert (WearSync.alert): the watch buzzes a long
 * pattern of its own, apart from an ordinary notification's, and shows it at high importance. The
 * phone leaves its own copy off the watch when this app is here (the capability in res/values/wear.xml),
 * so it doesn't buzz twice.
 *
 * No foreground service: Android wakes this listener for each change, and the notifications are posted
 * from it. The paths and keys are in step with the phone's WearSync.java: TRIP_PATH, TRIP_ALERT_PATH,
 * and title, text, sub, color, at, of and time.
 */
package org.uwuapps.sgbus.wear;

import android.Manifest;
import android.app.Activity;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.media.AudioAttributes;
import android.os.Build;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.os.VibratorManager;

import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.wear.ongoing.OngoingActivity;
import androidx.wear.ongoing.Status;

import com.google.android.gms.wearable.DataEvent;
import com.google.android.gms.wearable.DataEventBuffer;
import com.google.android.gms.wearable.DataMap;
import com.google.android.gms.wearable.DataMapItem;
import com.google.android.gms.wearable.MessageEvent;
import com.google.android.gms.wearable.WearableListenerService;

import org.json.JSONObject;

import java.nio.charset.StandardCharsets;

public class TripListener extends WearableListenerService {
    // In step with the phone's WearSync.TRIP_PATH and TRIP_ALERT_PATH.
    static final String TRIP_PATH = "/trip";
    static final String TRIP_ALERT_PATH = "/trip/alert";

    private static final String CHANNEL_TRIP = "trip";
    private static final String CHANNEL_ALERT = "get_off";
    private static final int TRIP_ID = 7101;
    private static final int ALERT_ID = 7102;
    // No trip runs this long (the phone's TripService stops at the same time): a trip left on the
    // Data Layer by a phone that died is not shown, and one shown goes by itself after it.
    private static final long MAX_MS = 4L * 60 * 60 * 1000;
    // Long and strong, three times and then a longer one: nothing like a notification's tick.
    private static final long[] BUZZ = {0, 700, 250, 700, 250, 700, 250, 1200};
    private static final String PREFS = "trip";
    private static final String ASKED = "asked_notifications";

    @Override
    public void onDataChanged(DataEventBuffer events) {
        for (DataEvent e : events) {
            if (!TRIP_PATH.equals(e.getDataItem().getUri().getPath())) continue;
            if (e.getType() == DataEvent.TYPE_DELETED) {
                NotificationManagerCompat.from(this).cancel(TRIP_ID);
            } else if (e.getType() == DataEvent.TYPE_CHANGED) {
                try {
                    show(DataMapItem.fromDataItem(e.getDataItem()).getDataMap());
                } catch (RuntimeException ignored) {
                    // An item we can't read: leave what's shown as it is.
                }
            }
        }
    }

    @Override
    public void onMessageReceived(MessageEvent event) {
        if (!TRIP_ALERT_PATH.equals(event.getPath())) return;
        String title = getString(R.string.trip_alert_default_title);
        String body = "";
        try {
            JSONObject message = new JSONObject(new String(event.getData(), StandardCharsets.UTF_8));
            if (!message.optString("title").isEmpty()) title = message.optString("title");
            body = message.optString("body");
        } catch (Exception ignored) {
            // The default words, and the buzz, are what matter.
        }
        buzz();
        if (!canNotify(this)) return;
        channels(this);
        NotificationCompat.Builder n = new NotificationCompat.Builder(this, CHANNEL_ALERT)
                .setSmallIcon(R.drawable.ic_trip)
                .setContentTitle(title)
                .setContentText(body)
                .setStyle(new NotificationCompat.BigTextStyle().bigText(body))
                .setPriority(NotificationCompat.PRIORITY_MAX)
                .setCategory(NotificationCompat.CATEGORY_ALARM)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setAutoCancel(true)
                .setContentIntent(open());
        post(ALERT_ID, n);
    }

    private void show(DataMap trip) {
        long time = trip.getLong("time", 0);
        if (time != 0 && System.currentTimeMillis() - time > MAX_MS) {
            NotificationManagerCompat.from(this).cancel(TRIP_ID);
            return;
        }
        if (!canNotify(this)) return;
        channels(this);
        String title = trip.getString("title", "");
        if (title.isEmpty()) title = getString(R.string.trip_default_title);
        String text = trip.getString("text", "");
        NotificationCompat.Builder n = new NotificationCompat.Builder(this, CHANNEL_TRIP)
                .setSmallIcon(R.drawable.ic_trip)
                .setContentTitle(title)
                .setContentText(text)
                .setOngoing(true)
                .setOnlyAlertOnce(true)
                .setCategory(NotificationCompat.CATEGORY_NAVIGATION)
                .setTimeoutAfter(MAX_MS)
                .setContentIntent(open());
        String sub = trip.getString("sub", "");
        if (!sub.isEmpty()) n.setSubText(sub);
        String color = trip.getString("color", "");
        if (!color.isEmpty()) {
            try {
                n.setColor(Color.parseColor(color));
            } catch (IllegalArgumentException ignored) {
                // No colour.
            }
        }
        int of = trip.getInt("of", 0);
        if (of > 0 && trip.containsKey("at")) n.setProgress(of, Math.max(0, Math.min(of, trip.getInt("at"))), false);
        Status status = new Status.Builder().addTemplate("#text#").addPart("text", new Status.TextPart(text.isEmpty() ? title : text)).build();
        new OngoingActivity.Builder(this, TRIP_ID, n)
                .setStaticIcon(R.drawable.ic_trip)
                .setTouchIntent(open())
                .setStatus(status)
                .build()
                .apply(this);
        post(TRIP_ID, n);
    }

    @SuppressWarnings("MissingPermission") // canNotify() is checked first
    private void post(int id, NotificationCompat.Builder n) {
        try {
            NotificationManagerCompat.from(this).notify(id, n.build());
        } catch (SecurityException ignored) {
            // Notifications taken away just now.
        }
    }

    // Tapping either opens the app on the phone, where the trip is followed.
    private PendingIntent open() {
        return PendingIntent.getActivity(this, 1, new Intent(this, OpenOnPhone.class),
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    // On the alarm's usage, so Do Not Disturb's rules for ordinary notifications don't mute it.
    private void buzz() {
        Vibrator vibrator = Build.VERSION.SDK_INT >= Build.VERSION_CODES.S
                ? getSystemService(VibratorManager.class).getDefaultVibrator()
                : (Vibrator) getSystemService(Context.VIBRATOR_SERVICE);
        if (vibrator == null || !vibrator.hasVibrator()) return;
        AudioAttributes alarm = new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).build();
        vibrator.vibrate(VibrationEffect.createWaveform(BUZZ, -1), alarm);
    }

    // The channels, named in the watch's language.
    static void channels(Context c) {
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        if (nm == null) return;
        NotificationChannel trip = new NotificationChannel(CHANNEL_TRIP, c.getString(R.string.trip_channel), NotificationManager.IMPORTANCE_LOW);
        trip.setDescription(c.getString(R.string.trip_channel_about));
        trip.setShowBadge(false);
        nm.createNotificationChannel(trip);
        NotificationChannel alert = new NotificationChannel(CHANNEL_ALERT, c.getString(R.string.trip_alert_channel), NotificationManager.IMPORTANCE_HIGH);
        alert.setDescription(c.getString(R.string.trip_alert_channel_about));
        alert.enableVibration(false); // buzz() does it, with a pattern of its own
        nm.createNotificationChannel(alert);
    }

    // Wear OS 4 and later ask for notifications; the buzz needs no permission either way.
    static boolean canNotify(Context c) {
        boolean granted = Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU
                || c.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED;
        return granted && NotificationManagerCompat.from(c).areNotificationsEnabled();
    }

    // MainActivity: asked once, after the location question; false when there's nothing to ask.
    static boolean askOnce(Activity a, int requestCode) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU || canNotify(a)) return false;
        SharedPreferences prefs = a.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        if (prefs.getBoolean(ASKED, false)) return false;
        prefs.edit().putBoolean(ASKED, true).apply();
        a.requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, requestCode);
        return true;
    }
}
