/*
 * The app's notification channels, each its own switch in Android's settings for the app, and
 * the notifications the page asks for (SgBusPlugin.notify, TripPlugin.alert):
 *
 *   alerts_trains, alerts_buses, alerts_roads, alerts_lifts, alerts_newsfeed
 *            Service Alerts, a category for each kind (docs/alerts-buses-spec.md §5), in the
 *            channel group "Service alerts" (alerts_group). The old single "alerts" channel is
 *            deleted once these exist.
 *   get_off  the Get Off Alert: loud, buzzing "OFF" in Morse code, over the lock screen
 *   board    Get ready to board: your bus is a minute from the stop you're waiting at
 *   trip     the trip being followed, while it runs (TripService): silent
 *   get_off_quiet  the Get Off Alert when its sound is for earphones only: buzzes, and the
 *            app plays the sound itself, in the earphones, if there are any (EarBeep)
 *   get_off_now  the Get Off Alert's last call, a stop before you get off: "Ring the bell NOW"
 *            on a bus, "Get off at the next station" on a train, buzzing "NOW" in Morse code
 *            (2.7.3)
 *   get_off_now_quiet  the last call when its sound is for earphones only, as get_off_quiet
 *   trip_end the trip has ended, as you arrive: buzzes "END" in Morse code, with no sound (2.7.3)
 *   near     a picked favourite stop's timings as you walk up to it (NearStops): silent
 *   last_bus a heads-up before the last bus (LastBus)
 *   leave    time to leave for a calendar event (LeaveTime)
 *   on_a_bus "On a bus?", offering a trip when you seem to be riding (OnABus): silent
 *   releases a new version of the app is out, from the server (main-site/api/push/release.js),
 *            to the phones that turned it on (SgBusPlugin.setReleases) (2.1.1); on Google Play,
 *            once Play has it for this phone (PlayUpdateWorker) (2.7.3)
 *   routine  a routine's stop timings, at the time you set (Routines) (2.2.0)
 *
 * The server's pushes name the same channels (main-site/api/_push/fcm.js), and Android only
 * takes a channel's sound and buzz from when it's made, so changing one means a new id.
 */
package org.uwuapps.sgbus;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationChannelGroup;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
import android.os.Build;

import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;

final class Notifications {
    // The old single channel for Service Alerts: only a request for it by name is still
    // answered (as alerts_trains), and createChannels deletes it.
    static final String ALERTS = "alerts";
    static final String ALERTS_GROUP = "alerts_group";
    static final String ALERTS_TRAINS = "alerts_trains";
    static final String ALERTS_BUSES = "alerts_buses";
    static final String ALERTS_ROADS = "alerts_roads";
    static final String ALERTS_LIFTS = "alerts_lifts";
    static final String ALERTS_NEWSFEED = "alerts_newsfeed";
    static final String GET_OFF = "get_off";
    static final String BOARD = "board";
    // The trip's own notification, its Live Update on Android 16. "trip_live" since 2.4.12: the
    // first "trip" channel was low importance, so Android filed it under Silent, and a channel's
    // importance can't be raised once it's made; that one's deleted (createChannels).
    static final String TRIP = "trip_live";
    private static final String TRIP_SILENT = "trip";
    static final String GET_OFF_QUIET = "get_off_quiet";
    static final String GET_OFF_NOW = "get_off_now";
    static final String GET_OFF_NOW_QUIET = "get_off_now_quiet";
    static final String TRIP_END = "trip_end";
    static final String NEAR = "near";
    static final String LAST_BUS = "last_bus";
    static final String LEAVE = "leave";
    static final String ON_A_BUS = "on_a_bus";
    static final String RELEASES = "releases";
    static final String ROUTINE = "routine";

    // "OFF" in Morse code (--- ..-. ..-.), as main-site/js/trip.js buzzes it in the page: a wait
    // first, then buzz and pause in turn.
    static final long[] OFF = {
            0, 360, 120, 360, 120, 360, 360,
            120, 120, 120, 120, 360, 120, 120, 360,
            120, 120, 120, 120, 360, 120, 120,
    };

    // "NOW" (-. --- .--) for the last call and "END" (. -. -..) as the trip ends, as
    // main-site/js/trip.js buzzes them (NOW_VIBRATION, END_VIBRATION): the same dot and dash.
    static final long[] NOW = {
            0, 360, 120, 120, 360,
            360, 120, 360, 120, 360, 360,
            120, 120, 360, 120, 360,
    };
    static final long[] END = {
            0, 120, 360,
            360, 120, 120, 360,
            360, 120, 120, 120, 120,
    };

    // Two short buzzes for Get ready to board, as main-site/js/trip.js buzzes it in the page.
    static final long[] BOARD_BUZZ = {0, 200, 120, 200};

    private Notifications() {}

    static void createChannels(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager manager = context.getSystemService(NotificationManager.class);

        NotificationChannelGroup alertsGroup = new NotificationChannelGroup(ALERTS_GROUP, context.getString(R.string.ch_alerts));
        manager.createNotificationChannelGroup(alertsGroup);
        NotificationChannel[] alerts = {
                alertChannel(context, ALERTS_TRAINS, R.string.ch_alerts_trains, R.string.ch_alerts_trains_about),
                alertChannel(context, ALERTS_BUSES, R.string.ch_alerts_buses, R.string.ch_alerts_buses_about),
                alertChannel(context, ALERTS_ROADS, R.string.ch_alerts_roads, R.string.ch_alerts_roads_about),
                alertChannel(context, ALERTS_LIFTS, R.string.ch_alerts_lifts, R.string.ch_alerts_lifts_about),
                alertChannel(context, ALERTS_NEWSFEED, R.string.ch_alerts_newsfeed, R.string.ch_alerts_newsfeed_about),
        };

        NotificationChannel getOff = new NotificationChannel(GET_OFF, context.getString(R.string.ch_get_off),
                NotificationManager.IMPORTANCE_HIGH);
        getOff.setDescription(context.getString(R.string.ch_get_off_about));
        getOff.enableVibration(true);
        getOff.setVibrationPattern(OFF);
        getOff.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        getOff.setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION),
                new AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_NOTIFICATION_EVENT)
                        .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                        .build());

        NotificationChannel board = new NotificationChannel(BOARD, context.getString(R.string.ch_board),
                NotificationManager.IMPORTANCE_HIGH);
        board.setDescription(context.getString(R.string.ch_board_about));
        board.enableVibration(true);
        board.setVibrationPattern(BOARD_BUZZ);
        board.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);

        // Default importance: with the other notifications rather than under Silent, with the
        // phone's notification sound once as a trip starts (TripService sets setOnlyAlertOnce,
        // so its updates through the trip stay quiet), and no buzz: the Get Off Alert has that.
        NotificationChannel trip = new NotificationChannel(TRIP, context.getString(R.string.ch_trip),
                NotificationManager.IMPORTANCE_DEFAULT);
        trip.setDescription(context.getString(R.string.ch_trip_about));
        trip.setShowBadge(false);
        trip.enableVibration(false);
        trip.setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION),
                new AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_NOTIFICATION)
                        .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                        .build());
        trip.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);

        NotificationChannel getOffQuiet = new NotificationChannel(GET_OFF_QUIET, context.getString(R.string.ch_get_off_quiet),
                NotificationManager.IMPORTANCE_HIGH);
        getOffQuiet.setDescription(context.getString(R.string.ch_get_off_quiet_about));
        getOffQuiet.enableVibration(true);
        getOffQuiet.setVibrationPattern(OFF);
        getOffQuiet.setSound(null, null);
        getOffQuiet.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);

        NotificationChannel getOffNow = new NotificationChannel(GET_OFF_NOW, context.getString(R.string.ch_get_off_now),
                NotificationManager.IMPORTANCE_HIGH);
        getOffNow.setDescription(context.getString(R.string.ch_get_off_now_about));
        getOffNow.enableVibration(true);
        getOffNow.setVibrationPattern(NOW);
        getOffNow.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        getOffNow.setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION),
                new AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_NOTIFICATION_EVENT)
                        .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                        .build());

        NotificationChannel getOffNowQuiet = new NotificationChannel(GET_OFF_NOW_QUIET, context.getString(R.string.ch_get_off_now_quiet),
                NotificationManager.IMPORTANCE_HIGH);
        getOffNowQuiet.setDescription(context.getString(R.string.ch_get_off_now_quiet_about));
        getOffNowQuiet.enableVibration(true);
        getOffNowQuiet.setVibrationPattern(NOW);
        getOffNowQuiet.setSound(null, null);
        getOffNowQuiet.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);

        // High, so it shows over what you're doing, but silent: the buzz says it.
        NotificationChannel tripEnd = new NotificationChannel(TRIP_END, context.getString(R.string.ch_trip_end),
                NotificationManager.IMPORTANCE_HIGH);
        tripEnd.setDescription(context.getString(R.string.ch_trip_end_about));
        tripEnd.enableVibration(true);
        tripEnd.setVibrationPattern(END);
        tripEnd.setSound(null, null);
        tripEnd.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);

        NotificationChannel near = new NotificationChannel(NEAR, context.getString(R.string.ch_near),
                NotificationManager.IMPORTANCE_LOW);
        near.setDescription(context.getString(R.string.ch_near_about));
        near.setShowBadge(false);

        NotificationChannel lastBus = new NotificationChannel(LAST_BUS, context.getString(R.string.ch_last_bus),
                NotificationManager.IMPORTANCE_HIGH);
        lastBus.setDescription(context.getString(R.string.ch_last_bus_about));

        NotificationChannel leave = new NotificationChannel(LEAVE, context.getString(R.string.ch_leave),
                NotificationManager.IMPORTANCE_HIGH);
        leave.setDescription(context.getString(R.string.ch_leave_about));

        NotificationChannel onABus = new NotificationChannel(ON_A_BUS, context.getString(R.string.ch_on_a_bus),
                NotificationManager.IMPORTANCE_LOW);
        onABus.setDescription(context.getString(R.string.ch_on_a_bus_about));
        onABus.setShowBadge(false);

        NotificationChannel releases = new NotificationChannel(RELEASES, context.getString(R.string.ch_releases),
                NotificationManager.IMPORTANCE_DEFAULT);
        releases.setDescription(context.getString(R.string.ch_releases_about));

        NotificationChannel routine = new NotificationChannel(ROUTINE, context.getString(R.string.ch_routine),
                NotificationManager.IMPORTANCE_DEFAULT);
        routine.setDescription(context.getString(R.string.ch_routine_about));

        for (NotificationChannel c : alerts) manager.createNotificationChannel(c);
        manager.deleteNotificationChannel(ALERTS);
        manager.createNotificationChannel(routine);
        manager.createNotificationChannel(getOff);
        manager.createNotificationChannel(board);
        manager.createNotificationChannel(trip);
        manager.deleteNotificationChannel(TRIP_SILENT);
        manager.createNotificationChannel(getOffQuiet);
        manager.createNotificationChannel(getOffNow);
        manager.createNotificationChannel(getOffNowQuiet);
        manager.createNotificationChannel(tripEnd);
        manager.createNotificationChannel(near);
        manager.createNotificationChannel(lastBus);
        manager.createNotificationChannel(leave);
        manager.createNotificationChannel(onABus);
        manager.createNotificationChannel(releases);
    }

    // One of Service Alerts' categories, in its group, at the old channel's importance.
    private static NotificationChannel alertChannel(Context context, String id, int name, int about) {
        NotificationChannel c = new NotificationChannel(id, context.getString(name), NotificationManager.IMPORTANCE_DEFAULT);
        c.setDescription(context.getString(about));
        c.setGroup(ALERTS_GROUP);
        return c;
    }

    // Whether a page or push may name this channel for Service Alerts.
    static boolean isAlertChannel(String id) {
        return ALERTS_TRAINS.equals(id) || ALERTS_BUSES.equals(id) || ALERTS_ROADS.equals(id)
                || ALERTS_LIFTS.equals(id) || ALERTS_NEWSFEED.equals(id);
    }

    // Opens the app on `url` (one of the site's pages), or as it is when that's null.
    static PendingIntent open(Context context, String url, int requestCode) {
        Intent intent = new Intent(context, MainActivity.class)
                .setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        if (url != null) intent.putExtra(MainActivity.EXTRA_URL, url);
        return PendingIntent.getActivity(context, requestCode, intent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    /**
     * Buzzes a pattern itself, with the app in front or not: whatever a phone or a channel made
     * long ago does with a notification's vibration, the alert still says OFF. As an alarm, so
     * that "touch feedback off" doesn't silence it.
     */
    @SuppressWarnings("deprecation") // Vibrator.vibrate(long[], int, AudioAttributes), before Android 8
    static void buzz(Context context, long[] pattern) {
        android.os.Vibrator vibrator = Build.VERSION.SDK_INT >= Build.VERSION_CODES.S
                ? context.getSystemService(android.os.VibratorManager.class).getDefaultVibrator()
                : (android.os.Vibrator) context.getSystemService(Context.VIBRATOR_SERVICE);
        if (vibrator == null || !vibrator.hasVibrator()) return;
        android.media.AudioAttributes alarm = new android.media.AudioAttributes.Builder()
                .setUsage(android.media.AudioAttributes.USAGE_ALARM)
                .build();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            vibrator.vibrate(android.os.VibrationEffect.createWaveform(pattern, -1), alarm);
        } else {
            vibrator.vibrate(pattern, -1, alarm);
        }
    }

    static boolean allowed(Context context) {
        return NotificationManagerCompat.from(context).areNotificationsEnabled();
    }

    // The start of one, for the app's own reminders (NearStops, LastBus, LeaveTime, OnABus, Routines) to
    // finish and show().
    static NotificationCompat.Builder builder(Context context, String channel, String tag, String title, String body, String url) {
        return new NotificationCompat.Builder(context, channel)
                .setSmallIcon(R.drawable.ic_notification_icon)
                .setContentTitle(title)
                .setContentText(body)
                .setStyle(new NotificationCompat.BigTextStyle().bigText(body))
                .setAutoCancel(true)
                .setContentIntent(open(context, url, tag.hashCode()));
    }

    @SuppressWarnings("MissingPermission") // allowed() is checked first
    static boolean show(Context context, String tag, NotificationCompat.Builder n) {
        if (!allowed(context)) return false;
        NotificationManagerCompat.from(context).notify(tag, 0, n.build());
        return true;
    }

    static void cancel(Context context, String tag) {
        NotificationManagerCompat.from(context).cancel(tag, 0);
    }

    // A notification on `channel`, replacing any other with the same tag.
    @SuppressWarnings("MissingPermission") // allowed() is checked first
    static boolean post(Context context, String channel, String tag, String title, String body, String url) {
        return post(context, channel, tag, title, body, url, false);
    }

    // `localOnly`: kept off a paired watch, as the watch's own app buzzes for it (WearSync.alert).
    @SuppressWarnings("MissingPermission") // allowed() is checked first
    static boolean post(Context context, String channel, String tag, String title, String body, String url, boolean localOnly) {
        if (!allowed(context)) return false;
        boolean getOff = GET_OFF.equals(channel) || GET_OFF_QUIET.equals(channel);
        boolean lastCall = GET_OFF_NOW.equals(channel) || GET_OFF_NOW_QUIET.equals(channel);
        NotificationCompat.Builder n = new NotificationCompat.Builder(context, channel)
                .setSmallIcon(R.drawable.ic_notification_icon)
                .setContentTitle(title)
                .setContentText(body)
                .setStyle(new NotificationCompat.BigTextStyle().bigText(body))
                .setAutoCancel(true)
                .setLocalOnly(localOnly)
                .setContentIntent(open(context, url, tag.hashCode()));
        if (getOff) {
            n.setPriority(NotificationCompat.PRIORITY_MAX)
                    .setCategory(NotificationCompat.CATEGORY_ALARM)
                    .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                    .setVibrate(OFF);
            // Before Android 8, where there are no channels: sound only from the loud one.
            if (GET_OFF.equals(channel)) n.setDefaults(NotificationCompat.DEFAULT_SOUND);
        } else if (lastCall) {
            n.setPriority(NotificationCompat.PRIORITY_MAX)
                    .setCategory(NotificationCompat.CATEGORY_ALARM)
                    .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                    .setVibrate(NOW);
            if (GET_OFF_NOW.equals(channel)) n.setDefaults(NotificationCompat.DEFAULT_SOUND);
        } else if (TRIP_END.equals(channel)) {
            n.setPriority(NotificationCompat.PRIORITY_HIGH)
                    .setCategory(NotificationCompat.CATEGORY_STATUS)
                    .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                    .setVibrate(END);
        } else if (BOARD.equals(channel)) {
            n.setPriority(NotificationCompat.PRIORITY_HIGH)
                    .setCategory(NotificationCompat.CATEGORY_REMINDER)
                    .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                    .setVibrate(BOARD_BUZZ)
                    .setDefaults(NotificationCompat.DEFAULT_SOUND);
        }
        NotificationManagerCompat.from(context).notify(tag, 0, n.build());
        return true;
    }
}
