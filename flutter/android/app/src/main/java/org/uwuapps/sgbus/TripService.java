/*
 * A trip being followed with the screen off or the app in the background, for the Get Off
 * Alert (TripPlugin, main-site/js/trip.js): a foreground service of the location type, so
 * Android keeps the app running and its location coming while the trip lasts, with the
 * notification Android requires for one ("On a trip: 3 stops to Bedok Int"), which the page
 * keeps up to date. Its End button ends the trip in the page too.
 *
 * Each fix goes to the page (TripPlugin.onFix), which works out the rest as it does in a
 * browser, with whether you're walking or riding by your average speed (Pace), as the page
 * can't feel your steps with the screen off. A partial wake lock keeps the page's clock running between fixes, as underground,
 * where GPS gives out and the trip goes by the time each ride should take; it's let go when
 * the trip ends, and after MAX_MS whatever happens.
 *
 * Swiping the app away ends it (stopWithTask in AndroidManifest.xml): the page that follows
 * the trip is gone then, and the server carries on with the alert (api/push/trip-poll.js).
 *
 * On Android 16 and later the notification is a Live Update: a bar of the whole trip, a coloured
 * segment for each part with what you're on moving along it and a marker for each alert still to
 * come (lib/features/trips/trip_progress.dart), and a chip in the status bar. Before that, a plain bar.
 *
 * From Android 14 a foreground service's notification can be swiped away, ongoing or not, and
 * Android bundles it with the Get Off Alert's (Notifications.post), so clearing that bundle took the
 * trip's with it until the app was opened again (bug report 20261202-ZJGV). Dismissed while the trip
 * runs, it's put straight back (Dismissed): End trip is how it goes.
 */
package org.uwuapps.sgbus;

import android.annotation.SuppressLint;
import android.app.Notification;
import android.app.PendingIntent;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.graphics.drawable.Icon;
import android.location.Location;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;

import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.annotation.RequiresApi;
import androidx.core.app.NotificationCompat;
import androidx.core.app.ServiceCompat;
import androidx.core.content.ContextCompat;

import com.google.android.gms.location.FusedLocationProviderClient;
import com.google.android.gms.location.LocationCallback;
import com.google.android.gms.location.LocationRequest;
import com.google.android.gms.location.LocationResult;
import com.google.android.gms.location.LocationServices;
import com.google.android.gms.location.Priority;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.List;

public class TripService extends Service {
    static final String ACTION_START = "org.uwuapps.sgbus.trip.START";
    static final String ACTION_UPDATE = "org.uwuapps.sgbus.trip.UPDATE";
    static final String ACTION_END = "org.uwuapps.sgbus.trip.END"; // the notification's End button
    // Its Not this one button, while the page asks "On the 228?": a bus taken as boarded on
    // a guess, with no location to see you get on (lib/features/trips/trip.dart, boardAsk).
    static final String ACTION_NOT_ON = "org.uwuapps.sgbus.trip.NOT_ON";
    static final String EXTRA_TITLE = "title";
    static final String EXTRA_TEXT = "text";
    // How the notification looks for the part of the trip you're on (2.2.7, help desk #6):
    // "bus", "train" or "walk" for its icon, the line's colour ("#009645") and "EW Line".
    static final String EXTRA_ICON = "icon";
    static final String EXTRA_COLOR = "color";
    static final String EXTRA_SUB = "sub";
    // The status bar chip's few words, and the bar as JSON (lib/features/trips/trip_progress.dart).
    static final String EXTRA_CHIP = "chip";
    static final String EXTRA_PROGRESS = "progress";
    // The Not this one button's label, in the app's language; empty for no button.
    static final String EXTRA_ASK = "ask";

    private static final int NOTIFICATION_ID = 7001;
    // What you're on, moving along the bar: dark on its colours, as the icons themselves are white.
    private static final int TRACKER_COLOUR = 0xFF121815;
    // Notification.EXTRA_REQUEST_PROMOTED_ONGOING, which SDK 36 itself doesn't name yet.
    private static final String EXTRA_REQUEST_PROMOTED = "android.requestPromotedOngoing";
    // Twenty fixes a second, as fast as the GPS will give them, so the trip follows the bus
    // closely along its road (js/trip.js); most phones' GPS gives one to ten a second at most.
    private static final long FIX_MS = 50;
    private static final long FASTEST_MS = 50;
    // No trip runs this long; the wake lock goes after it even if the page never says it's over.
    private static final long MAX_MS = 4L * 60 * 60 * 1000;

    private static volatile boolean sRunning;
    // The service while it runs, for Dismissed to put its notification back.
    @Nullable
    private static volatile TripService sService;
    private static volatile Location sLast;
    private static volatile Pace sPace = new Pace();

    private FusedLocationProviderClient mLocations;
    private PowerManager.WakeLock mWake;
    private String mTitle = "On a trip";
    private String mText = "";
    private String mIcon = null;
    private Integer mColor = null;
    private String mSub = null;
    private String mChip = null;
    private JSONObject mProgress = null;
    private String mAsk = null;

    private final LocationCallback mCallback = new LocationCallback() {
        @Override
        public void onLocationResult(@NonNull LocationResult result) {
            Location fix = result.getLastLocation();
            if (fix == null) return;
            sLast = fix;
            sPace.add(fix);
            TripPlugin.onFix(fix);
        }
    };

    static boolean running() {
        return sRunning;
    }

    @Nullable
    static Location last() {
        return sLast;
    }

    static Pace pace() {
        return sPace;
    }

    static void start(Context context, String title, String text, String icon, String color, String sub, String chip, String progress, String ask) {
        Intent intent = new Intent(context, TripService.class).setAction(sRunning ? ACTION_UPDATE : ACTION_START)
                .putExtra(EXTRA_TITLE, title).putExtra(EXTRA_TEXT, text)
                .putExtra(EXTRA_ICON, icon).putExtra(EXTRA_COLOR, color).putExtra(EXTRA_SUB, sub)
                .putExtra(EXTRA_CHIP, chip).putExtra(EXTRA_PROGRESS, progress).putExtra(EXTRA_ASK, ask);
        if (sRunning) context.startService(intent);
        else ContextCompat.startForegroundService(context, intent);
    }

    static void update(Context context, String title, String text, String icon, String color, String sub, String chip, String progress, String ask) {
        if (!sRunning) return;
        context.startService(new Intent(context, TripService.class).setAction(ACTION_UPDATE)
                .putExtra(EXTRA_TITLE, title).putExtra(EXTRA_TEXT, text)
                .putExtra(EXTRA_ICON, icon).putExtra(EXTRA_COLOR, color).putExtra(EXTRA_SUB, sub)
                .putExtra(EXTRA_CHIP, chip).putExtra(EXTRA_PROGRESS, progress).putExtra(EXTRA_ASK, ask));
    }

    static void stop(Context context) {
        context.stopService(new Intent(context, TripService.class));
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String action = intent == null ? null : intent.getAction();
        if (ACTION_END.equals(action)) {
            TripPlugin.onEnd();
            stopSelf();
            return START_NOT_STICKY;
        }
        if (ACTION_NOT_ON.equals(action)) {
            // The page answers with an update that takes the button away. A tap left over from a
            // trip that's over has no service to keep.
            if (sRunning) TripPlugin.onNotOn();
            else stopSelf();
            return START_NOT_STICKY;
        }
        if (intent != null) {
            if (intent.getStringExtra(EXTRA_TITLE) != null) mTitle = intent.getStringExtra(EXTRA_TITLE);
            if (intent.getStringExtra(EXTRA_TEXT) != null) mText = intent.getStringExtra(EXTRA_TEXT);
            if (intent.getStringExtra(EXTRA_ICON) != null) mIcon = intent.getStringExtra(EXTRA_ICON);
            if (intent.getStringExtra(EXTRA_SUB) != null) mSub = intent.getStringExtra(EXTRA_SUB);
            if (intent.getStringExtra(EXTRA_CHIP) != null) mChip = intent.getStringExtra(EXTRA_CHIP);
            // An older page never sends it, and has no button.
            if (intent.getStringExtra(EXTRA_ASK) != null) mAsk = intent.getStringExtra(EXTRA_ASK);
            String progress = intent.getStringExtra(EXTRA_PROGRESS);
            if (progress != null) {
                try {
                    mProgress = new JSONObject(progress);
                } catch (JSONException e) {
                    mProgress = null;
                }
            }
            String color = intent.getStringExtra(EXTRA_COLOR);
            if (color != null) {
                try {
                    mColor = android.graphics.Color.parseColor(color);
                } catch (IllegalArgumentException e) {
                    mColor = null;
                }
            }
        }
        if (!sRunning) {
            // Started with no location permission (it can be taken away in settings mid-trip):
            // nothing to follow, and Android won't run a location service without it.
            if (!TripPlugin.hasLocation(this)) {
                stopSelf();
                return START_NOT_STICKY;
            }
            ServiceCompat.startForeground(this, NOTIFICATION_ID, notification(),
                    Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q ? ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION : 0);
            sRunning = true;
            sService = this;
            sLast = null;
            sPace = new Pace();
            follow();
            hold();
            // Which watches have the app, looked up now so the Get Off Alert needn't wait for it.
            new Thread(() -> WearSync.watches(getApplicationContext()), "sgbus-wear").start();
        } else {
            ServiceCompat.startForeground(this, NOTIFICATION_ID, notification(),
                    Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q ? ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION : 0);
        }
        // Not restarted if Android stops it: only the page knows the trip.
        return START_NOT_STICKY;
    }

    @SuppressLint("MissingPermission") // checked in onStartCommand
    private void follow() {
        mLocations = LocationServices.getFusedLocationProviderClient(this);
        LocationRequest request = new LocationRequest.Builder(Priority.PRIORITY_HIGH_ACCURACY, FIX_MS)
                .setMinUpdateIntervalMillis(FASTEST_MS)
                .setWaitForAccurateLocation(false)
                .build();
        try {
            mLocations.requestLocationUpdates(request, mCallback, Looper.getMainLooper());
        } catch (SecurityException e) {
            stopSelf();
        }
    }

    private void hold() {
        PowerManager power = (PowerManager) getSystemService(POWER_SERVICE);
        mWake = power.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "sgbus:trip");
        mWake.setReferenceCounted(false);
        mWake.acquire(MAX_MS);
    }

    // The icon for the part you're on: the app's own until the page says (an older page never does).
    private int icon() {
        if ("train".equals(mIcon)) return R.drawable.ic_trip_train;
        if ("walk".equals(mIcon)) return R.drawable.ic_trip_walk;
        if ("bus".equals(mIcon)) return R.drawable.ic_trip_bus;
        return R.drawable.ic_notification_icon;
    }

    // Sent by Android when the trip's notification is swiped away or cleared (setDeleteIntent): it's
    // put back while the trip runs. Not when the trip ends, as the app's own taking it down isn't a
    // dismissal, and a trip that's over has no service to put it back.
    public static final class Dismissed extends BroadcastReceiver {
        @Override
        public void onReceive(Context context, Intent intent) {
            // A moment later, once a bundle being cleared has gone.
            new Handler(Looper.getMainLooper()).postDelayed(() -> {
                TripService service = sService;
                if (sRunning && service != null) service.repost();
            }, 300);
        }
    }

    private void repost() {
        try {
            ServiceCompat.startForeground(this, NOTIFICATION_ID, notification(),
                    Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q ? ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION : 0);
        } catch (RuntimeException e) {
            // Location taken away mid-trip: the next update from the page tries again, or ends it.
        }
    }

    private boolean asking() {
        return mAsk != null && !mAsk.isEmpty();
    }

    private PendingIntent notOn() {
        return PendingIntent.getService(this, 3, new Intent(this, TripService.class).setAction(ACTION_NOT_ON),
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private PendingIntent dismissed() {
        return PendingIntent.getBroadcast(this, 2, new Intent(this, Dismissed.class),
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    // The trip's words and bar to the watch, whenever the notification is made (WearSync.trip).
    private void tellWatch() {
        WearSync.trip(this, mTitle, mText, mSub, mColor == null ? null : String.format("#%06X", mColor & 0xFFFFFF), mProgress);
    }

    private Notification notification() {
        tellWatch();
        PendingIntent end = PendingIntent.getService(this, 1,
                new Intent(this, TripService.class).setAction(ACTION_END),
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.BAKLAVA) return liveUpdate(end);
        NotificationCompat.Builder builder = new NotificationCompat.Builder(this, Notifications.TRIP);
        if (asking()) builder.addAction(0, mAsk, notOn());
        if (mProgress != null && mProgress.has("at")) builder.setProgress(barLength(), mProgress.optInt("at"), false);
        // Tinted the line's colour where Android tints a notification's icon and name.
        if (mColor != null) builder.setColor(mColor);
        if (mSub != null && !mSub.isEmpty()) builder.setSubText(mSub);
        return builder
                .setSmallIcon(icon())
                .setContentTitle(mTitle)
                .setContentText(mText)
                .setOngoing(true)
                .setOnlyAlertOnce(true)
                .setCategory(NotificationCompat.CATEGORY_NAVIGATION)
                .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
                .setContentIntent(Notifications.open(this, null, NOTIFICATION_ID))
                .setDeleteIntent(dismissed())
                .addAction(0, "End trip", end)
                .build();
    }

    // Android 16 and later: promoted to the top of the notifications and the lock screen, with a
    // chip in the status bar, unless the person has turned Live Updates off for the app.
    @RequiresApi(Build.VERSION_CODES.BAKLAVA)
    private Notification liveUpdate(PendingIntent end) {
        Notification.Builder builder = new Notification.Builder(this, Notifications.TRIP)
                .setSmallIcon(icon())
                .setContentTitle(mTitle)
                .setContentText(mText)
                .setOngoing(true)
                .setOnlyAlertOnce(true)
                .setCategory(Notification.CATEGORY_NAVIGATION)
                .setForegroundServiceBehavior(Notification.FOREGROUND_SERVICE_IMMEDIATE)
                .setContentIntent(Notifications.open(this, null, NOTIFICATION_ID))
                .setDeleteIntent(dismissed())
                .addAction(new Notification.Action.Builder((Icon) null, "End trip", end).build());
        if (asking()) builder.addAction(new Notification.Action.Builder((Icon) null, mAsk, notOn()).build());
        if (mColor != null) builder.setColor(mColor);
        if (mSub != null && !mSub.isEmpty()) builder.setSubText(mSub);
        if (mChip != null && !mChip.isEmpty()) builder.setShortCriticalText(mChip);
        if (mProgress != null && mProgress.has("at")) builder.setStyle(progressStyle());
        Bundle promoted = new Bundle();
        promoted.putBoolean(EXTRA_REQUEST_PROMOTED, true);
        builder.addExtras(promoted);
        return builder.build();
    }

    @RequiresApi(Build.VERSION_CODES.BAKLAVA)
    private Notification.ProgressStyle progressStyle() {
        List<Notification.ProgressStyle.Segment> segments = new ArrayList<>();
        JSONArray parts = mProgress.optJSONArray("segments");
        for (int i = 0; parts != null && i < parts.length(); i++) {
            JSONObject part = parts.optJSONObject(i);
            if (part == null || part.optInt("length") <= 0) continue;
            segments.add(new Notification.ProgressStyle.Segment(part.optInt("length")).setColor(colour(part.optString("color"))));
        }
        List<Notification.ProgressStyle.Point> points = new ArrayList<>();
        JSONArray marks = mProgress.optJSONArray("points");
        for (int i = 0; marks != null && i < marks.length(); i++) {
            JSONObject mark = marks.optJSONObject(i);
            if (mark == null) continue;
            points.add(new Notification.ProgressStyle.Point(mark.optInt("at")).setColor(colour(mark.optString("color"))));
        }
        Icon tracker = Icon.createWithResource(this, icon());
        tracker.setTint(TRACKER_COLOUR);
        return new Notification.ProgressStyle()
                .setStyledByProgress(true)
                .setProgressSegments(segments)
                .setProgressPoints(points)
                .setProgress(mProgress.optInt("at"))
                .setProgressTrackerIcon(tracker);
    }

    private int barLength() {
        int length = 0;
        JSONArray parts = mProgress.optJSONArray("segments");
        for (int i = 0; parts != null && i < parts.length(); i++) {
            JSONObject part = parts.optJSONObject(i);
            if (part != null) length += part.optInt("length");
        }
        return length;
    }

    private static int colour(String hex) {
        try {
            return android.graphics.Color.parseColor(hex);
        } catch (IllegalArgumentException e) {
            return android.graphics.Color.GRAY;
        }
    }

    @Override
    public void onDestroy() {
        sRunning = false;
        sService = null;
        WearSync.tripEnded(this);
        if (mLocations != null) mLocations.removeLocationUpdates(mCallback);
        if (mWake != null && mWake.isHeld()) mWake.release();
        super.onDestroy();
    }

    @Nullable
    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
