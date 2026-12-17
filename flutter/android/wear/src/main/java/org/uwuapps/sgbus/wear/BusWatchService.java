/*
 * Watches one bus at one stop, and buzzes the watch when it's two minutes away or less. Started
 * from a bus row on MainActivity, and only one runs at a time: a new bus replaces the old. It
 * asks the site for the stop's timings about every 30 seconds (Store.timings), and shows the
 * countdown as an Ongoing Activity, so it sits on the watch face while it runs. It stops by itself
 * once the bus is near, after an hour, when the bus is gone from the timings, or when the
 * network has been out for a long while. A foreground service of the special use type, as no
 * other type fits a short countdown that the person started.
 */
package org.uwuapps.sgbus.wear;

import android.annotation.SuppressLint;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.media.AudioAttributes;
import android.os.Build;
import android.os.SystemClock;
import android.os.IBinder;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.os.VibratorManager;

import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.app.ServiceCompat;
import androidx.wear.ongoing.OngoingActivity;
import androidx.wear.ongoing.Status;

import java.util.List;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.TimeUnit;

public class BusWatchService extends Service {
    static final String ACTION_STOP = "org.uwuapps.sgbus.wear.STOP_BUS_WATCH";
    static final int NEAR_MINUTES = 2;
    private static final String EXTRA_CODE = "code";
    private static final String EXTRA_NAME = "name";
    private static final String EXTRA_SERVICE = "service";
    private static final String CHANNEL_WATCH = "bus_watch";
    private static final String CHANNEL_NEAR = "bus_near";
    private static final int ID_WATCH = 4201;
    private static final int ID_NEAR = 4202;
    private static final long POLL_MS = 30_000;
    private static final long NEAR_MS = NEAR_MINUTES * 60_000L;
    private static final long MAX_MS = 60 * 60_000L;
    private static final int MAX_MISSES = 4; // polls in a row without the bus
    private static final int MAX_FAILS = 10; // polls in a row without the network: about 5 minutes

    private ScheduledExecutorService pool;
    private volatile ScheduledFuture<?> next;
    private volatile String code = "";
    private volatile String name = "";
    private volatile String service = "";
    private volatile long since;
    private volatile int misses;
    private volatile int fails;
    private volatile long lastAt; // the bus's last known arrival, epoch ms
    private volatile boolean done;
    // Counts the watches started, so a poll of an older one that's still running stops itself.
    private volatile int generation;
    private volatile int startId;

    static void start(Context c, String code, String name, String service) {
        Intent i = new Intent(c, BusWatchService.class)
                .putExtra(EXTRA_CODE, code).putExtra(EXTRA_NAME, name).putExtra(EXTRA_SERVICE, service);
        c.startForegroundService(i);
    }

    // The special use type is only checked from Android 14; older ones ignore it.
    @SuppressLint("InlinedApi")
    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        // Stop asks for no foreground notice: it isn't started by startForegroundService.
        if (intent != null && ACTION_STOP.equals(intent.getAction())) {
            finish();
            return START_NOT_STICKY;
        }
        // Every other start must reach startForeground, even when it then stops at once.
        if (next != null) next.cancel(false);
        this.startId = startId;
        int mine = ++generation;
        String c = intent == null ? null : intent.getStringExtra(EXTRA_CODE);
        String n = intent == null ? null : intent.getStringExtra(EXTRA_NAME);
        String s = intent == null ? null : intent.getStringExtra(EXTRA_SERVICE);
        code = c == null ? "" : c;
        service = s == null ? "" : s;
        name = n == null || n.isEmpty() ? code : n;
        since = System.currentTimeMillis();
        misses = 0;
        fails = 0;
        lastAt = 0;
        done = false;
        makeChannels();
        ServiceCompat.startForeground(this, ID_WATCH, watching(0), ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);
        if (c == null || s == null || c.isEmpty() || s.isEmpty()) {
            finish();
            return START_NOT_STICKY;
        }
        if (pool == null) pool = Executors.newSingleThreadScheduledExecutor();
        next = pool.schedule(() -> poll(mine), 0, TimeUnit.MILLISECONDS);
        return START_NOT_STICKY;
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public void onDestroy() {
        done = true;
        if (pool != null) pool.shutdownNow();
        super.onDestroy();
    }

    // Off the main thread.
    private void poll(int mine) {
        if (done || mine != generation) return;
        String code = this.code, service = this.service, name = this.name;
        long now = System.currentTimeMillis();
        if (now - since >= MAX_MS) {
            end(getString(R.string.buzz_gave_up_title), getString(R.string.buzz_gave_up, service, name));
            return;
        }
        try {
            List<Store.Bus> buses = Store.timings(code);
            if (done || mine != generation) return; // replaced or stopped meanwhile
            fails = 0;
            Store.Bus found = null;
            for (Store.Bus b : buses) if (b.service.equals(service)) found = b;
            if (found == null) {
                if (++misses >= MAX_MISSES) {
                    end(getString(R.string.buzz_gone_title), getString(R.string.buzz_gone, service, name));
                    return;
                }
            } else {
                misses = 0;
                lastAt = found.arrivals.get(0);
                if (lastAt - now <= NEAR_MS) {
                    arrived(lastAt - now);
                    return;
                }
                update();
            }
        } catch (Exception e) {
            if (++fails >= MAX_FAILS) {
                end(getString(R.string.buzz_offline_title), getString(R.string.buzz_offline, service));
                return;
            }
        }
        // Sooner when the bus is about to cross the line, so a late poll doesn't miss it.
        long wait = POLL_MS;
        if (lastAt > 0) wait = Math.max(5_000, Math.min(POLL_MS, lastAt - NEAR_MS - System.currentTimeMillis()));
        if (!done) next = pool.schedule(() -> poll(mine), wait, TimeUnit.MILLISECONDS);
    }

    private synchronized void update() {
        try {
            NotificationManagerCompat.from(this).notify(ID_WATCH, watching(lastAt));
        } catch (SecurityException ignored) {
            // No notification permission: it still buzzes at the end.
        }
    }

    // The bus is near: buzz, say so, and stop.
    private void arrived(long left) {
        buzz();
        long mins = Math.max(0, left) / 60_000;
        String text = left < 60_000
                ? getString(R.string.buzz_arriving, service, name)
                : getString(R.string.buzz_near, service, (int) mins, name);
        end(getString(R.string.buzz_near_title, service), text);
    }

    // Stops, leaving one notice behind.
    private synchronized void end(String title, String text) {
        if (done) return;
        done = true;
        stopForeground(STOP_FOREGROUND_REMOVE);
        Notification n = new NotificationCompat.Builder(this, CHANNEL_NEAR)
                .setSmallIcon(R.drawable.ic_buzz)
                .setContentTitle(title)
                .setContentText(text)
                .setStyle(new NotificationCompat.BigTextStyle().bigText(text))
                .setCategory(NotificationCompat.CATEGORY_ALARM)
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setAutoCancel(true)
                .setContentIntent(open())
                .build();
        try {
            NotificationManagerCompat.from(this).notify(ID_NEAR, n);
        } catch (SecurityException ignored) {
            // No notification permission: the buzz is all there is.
        }
        stopSelf(startId);
    }

    // Stopped by the person's own Stop.
    private synchronized void finish() {
        done = true;
        stopForeground(STOP_FOREGROUND_REMOVE);
        stopSelf();
    }

    // Three long pulses.
    @SuppressWarnings("deprecation")
    private void buzz() {
        Vibrator v = Build.VERSION.SDK_INT >= 31
                ? ((VibratorManager) getSystemService(Context.VIBRATOR_MANAGER_SERVICE)).getDefaultVibrator()
                : (Vibrator) getSystemService(Context.VIBRATOR_SERVICE);
        if (v == null || !v.hasVibrator()) return;
        VibrationEffect effect = VibrationEffect.createWaveform(new long[]{0, 700, 300, 700, 300, 700}, -1);
        AudioAttributes alarm = new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).build();
        v.vibrate(effect, alarm);
    }

    // The ongoing notice, with its countdown on the watch face. At 0 there's no time yet.
    private Notification watching(long arrivesAt) {
        Intent stop = new Intent(this, BusWatchService.class).setAction(ACTION_STOP);
        PendingIntent stopIntent = PendingIntent.getService(this, 1, stop, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        PendingIntent open = open();
        String title = getString(R.string.buzz_watching, service);
        NotificationCompat.Builder b = new NotificationCompat.Builder(this, CHANNEL_WATCH)
                .setSmallIcon(R.drawable.ic_buzz)
                .setContentTitle(title)
                .setContentText(name)
                .setCategory(NotificationCompat.CATEGORY_PROGRESS)
                .setOngoing(true)
                .setOnlyAlertOnce(true)
                .setContentIntent(open)
                .addAction(0, getString(R.string.buzz_stop), stopIntent);
        Status.Builder status = new Status.Builder().addPart("service", new Status.TextPart(service));
        if (arrivesAt > System.currentTimeMillis()) {
            // The countdown's clock is the watch's time since it started (elapsedRealtime), not the
            // time of day the timings come in, so the arrival is moved onto it.
            long zero = SystemClock.elapsedRealtime() + (arrivesAt - System.currentTimeMillis());
            status.addTemplate("#service# · #time#").addPart("time", new Status.TimerPart(zero));
        } else {
            status.addTemplate("#service# · #wait#").addPart("wait", new Status.TextPart(getString(R.string.buzz_checking)));
        }
        new OngoingActivity.Builder(this, ID_WATCH, b)
                .setStaticIcon(R.drawable.ic_buzz)
                .setTouchIntent(open)
                .setStatus(status.build())
                .build()
                .apply(this);
        return b.build();
    }

    // A service has to start the activity in a task of its own.
    @SuppressLint("WearRecents")
    private PendingIntent open() {
        Intent i = new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(this, 0, i, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    private void makeChannels() {
        NotificationManager nm = getSystemService(NotificationManager.class);
        NotificationChannel watch = new NotificationChannel(CHANNEL_WATCH, getString(R.string.buzz_channel_watch), NotificationManager.IMPORTANCE_LOW);
        watch.setDescription(getString(R.string.buzz_channel_watch_about));
        NotificationChannel near = new NotificationChannel(CHANNEL_NEAR, getString(R.string.buzz_channel_near), NotificationManager.IMPORTANCE_HIGH);
        near.setDescription(getString(R.string.buzz_channel_near_about));
        // The service buzzes itself, in its own pattern.
        near.enableVibration(false);
        nm.createNotificationChannel(watch);
        nm.createNotificationChannel(near);
    }
}
