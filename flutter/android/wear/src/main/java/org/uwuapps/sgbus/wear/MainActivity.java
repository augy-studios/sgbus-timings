/*
 * The watch's screen: your favourite stops, nearest first, and the next buses at the one
 * picked (the nearest to start with). Asks once for the watch's location, to know which is
 * nearest, for here and the tile (TimingsTile). Plain views, scrolled with the crown. At the foot,
 * Privacy policy opens SG Bus Timings' privacy policy on the phone (RemoteActivityHelper), with its
 * address beside it for a phone that can't be reached. Tapping a bus starts the bus watch
 * (BusWatchService), which buzzes the watch when that bus is near.
 */
package org.uwuapps.sgbus.wear;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.graphics.Color;
import android.content.pm.PackageManager;
import android.content.res.ColorStateList;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.RippleDrawable;
import android.location.Location;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

import androidx.wear.remote.interactions.RemoteActivityHelper;
import androidx.wear.tiles.TileService;

import org.json.JSONObject;

import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public class MainActivity extends Activity {
    private static final int ASK_LOCATION = 1;
    private static final int ASK_NOTIFY = 2;
    private static final int ASK_NOTIFICATIONS = 3;
    private static final int BRAND = 0xFFCCFFCC;
    private static final int GREY = 0xFFAAAAAA;
    private static final String PRIVACY = "https://sgbus.uwuapps.org/privacy";

    private final ExecutorService work = Executors.newSingleThreadExecutor();
    private final Handler main = new Handler(Looper.getMainLooper());
    private LinearLayout list;
    private ScrollView scroll;
    private String picked;
    // The bus tapped while the watch asks for notifications.
    private String[] pendingBus;
    // The note at the top that a bus watch started, replaced by the next.
    private TextView startedNote;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        scroll = new ScrollView(this);
        scroll.setBackgroundColor(Color.BLACK);
        list = new LinearLayout(this);
        list.setOrientation(LinearLayout.VERTICAL);
        list.setGravity(Gravity.CENTER_HORIZONTAL);
        // Round screens: room at the top and bottom, and in from the edges.
        int side = dp(18), ends = dp(28);
        list.setPadding(side, ends, side, ends);
        scroll.addView(list);
        setContentView(scroll);
        // The crown scrolls whichever view has focus, so the list takes it from the start.
        scroll.requestFocus();
        if (!Store.canLocate(this)) requestPermissions(new String[]{Manifest.permission.ACCESS_COARSE_LOCATION}, ASK_LOCATION);
        else TripListener.askOnce(this, ASK_NOTIFICATIONS);
        load();
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] results) {
        super.onRequestPermissionsResult(requestCode, permissions, results);
        if (requestCode == ASK_NOTIFY) {
            String[] bus = pendingBus;
            pendingBus = null;
            if (bus != null) watch(bus[0], bus[1], bus[2]);
            return;
        }
        // The question after location: whether your trip may be shown here (TripListener).
        if (requestCode == ASK_LOCATION) TripListener.askOnce(this, ASK_NOTIFICATIONS);
        load();
        TileService.getUpdater(this).requestUpdate(TimingsTile.class);
    }

    @Override
    protected void onDestroy() {
        work.shutdown();
        super.onDestroy();
    }

    private void load() {
        list.removeAllViews();
        startedNote = null;
        list.addView(text(getString(R.string.loading), 14, GREY, false));
        work.execute(() -> {
            if (Store.favourites(this).length() == 0) Store.pullFavourites(this);
            Location here = Store.where(this);
            List<JSONObject> stops = Store.byDistance(this, here);
            JSONObject stop = null;
            for (JSONObject s : stops) if (s.optString("code").equals(picked)) stop = s;
            if (stop == null && !stops.isEmpty()) stop = stops.get(0);
            List<Store.Bus> buses = null;
            String error = null;
            if (stop != null) {
                try {
                    buses = Store.timings(stop.optString("code"));
                } catch (Exception e) {
                    error = getString(R.string.failed);
                }
            }
            JSONObject shown = stop;
            List<Store.Bus> got = buses;
            String why = error;
            main.post(() -> { if (!isDestroyed()) show(stops, shown, got, why, here != null); });
        });
    }

    private void show(List<JSONObject> stops, JSONObject stop, List<Store.Bus> buses, String error, boolean located) {
        list.removeAllViews();
        startedNote = null;
        if (stop == null) {
            list.addView(text(getString(R.string.no_favourites), 14, Color.WHITE, false));
            addTripNote();
            addPrivacy();
            return;
        }
        list.addView(text(stop.optString("name", stop.optString("code")), 16, BRAND, true));
        String code = stop.optString("code");
        list.addView(text(located && stop == stops.get(0) ? getString(R.string.code_nearest, code) : code, 12, GREY, false));
        if (error != null) {
            list.addView(text(error, 14, Color.WHITE, false));
        } else if (buses.isEmpty()) {
            list.addView(text(getString(R.string.none_due), 14, Color.WHITE, false));
        } else {
            for (Store.Bus b : buses) {
                StringBuilder when = new StringBuilder();
                for (int i = 0; i < b.arrivals.size() && i < 2; i++) {
                    if (i > 0) when.append(", ");
                    when.append(Store.minutes(this, b.arrivals.get(i)));
                }
                TextView row = text(b.service + "   " + when, 15, Color.WHITE, false);
                row.setGravity(Gravity.START);
                makeTappable(row, stop, b.service);
                list.addView(row);
            }
        }
        Button refresh = new Button(this);
        refresh.setText(R.string.refresh);
        refresh.setOnClickListener(v -> load());
        list.addView(refresh);
        if (stops.size() > 1) {
            list.addView(text(getString(R.string.other_stops), 12, GREY, false));
            for (JSONObject s : stops) {
                if (s == stop) continue;
                Button b = new Button(this);
                b.setText(s.optString("name", s.optString("code")));
                b.setAllCaps(false);
                b.setOnClickListener(v -> {
                    picked = s.optString("code");
                    scroll.scrollTo(0, 0);
                    load();
                });
                list.addView(b);
            }
        }
        addTripNote();
        addPrivacy();
    }

    // A bus row you can tap, to be buzzed when that bus is near.
    private void makeTappable(TextView row, JSONObject stop, String service) {
        String code = stop.optString("code");
        String name = stop.optString("name", code);
        GradientDrawable back = new GradientDrawable();
        back.setColor(0xFF222222);
        back.setCornerRadius(dp(12));
        row.setBackground(new RippleDrawable(ColorStateList.valueOf(0x55FFFFFF), back, null));
        row.setPadding(dp(10), dp(8), dp(10), dp(8));
        row.setClickable(true);
        row.setFocusable(true);
        row.setContentDescription(getString(R.string.buzz_row_desc, service, BusWatchService.NEAR_MINUTES));
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        lp.setMargins(0, dp(3), 0, dp(3));
        row.setLayoutParams(lp);
        row.setOnClickListener(v -> {
            if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                pendingBus = new String[]{code, name, service};
                requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, ASK_NOTIFY);
            } else {
                watch(code, name, service);
            }
        });
    }

    // Starts the bus watch, and says so at the top. Without notifications it still buzzes.
    private void watch(String code, String name, String service) {
        BusWatchService.start(this, code, name, service);
        boolean notices = Build.VERSION.SDK_INT < 33 || checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED;
        String said = getString(R.string.buzz_started, service, BusWatchService.NEAR_MINUTES)
                + (notices ? "" : "\n" + getString(R.string.buzz_needs_notifications));
        if (startedNote != null) list.removeView(startedNote);
        startedNote = text(said, 13, BRAND, false);
        list.addView(startedNote, 0);
        scroll.scrollTo(0, 0);
    }

    // Your trip needs notifications on Wear OS 4 and later; the Get Off Alert still buzzes without.
    private void addTripNote() {
        if (TripListener.canNotify(this)) return;
        list.addView(text(getString(R.string.trip_needs_notifications), 12, GREY, false));
    }

    // The privacy policy, opened on the phone; its address beside it, to open there by hand. The
    // phone opens it in the browser's own window, apart from the phone app's, as Android starts
    // anything sent from the watch in a task of its own (as the phone app's Outside.java does).
    private void addPrivacy() {
        Button privacy = new Button(this);
        privacy.setText(R.string.privacy);
        privacy.setAllCaps(false);
        privacy.setOnClickListener(v -> {
            Intent open = new Intent(Intent.ACTION_VIEW).addCategory(Intent.CATEGORY_BROWSABLE).setData(Uri.parse(PRIVACY));
            try {
                new RemoteActivityHelper(this, work).startRemoteActivity(open, null);
                privacy.setText(R.string.privacy_opened);
            } catch (RuntimeException e) {
                privacy.setText(R.string.privacy_open_there);
            }
        });
        list.addView(privacy);
        list.addView(text("sgbus.uwuapps.org/privacy", 12, GREY, false));
    }

    private TextView text(String s, float sp, int color, boolean bold) {
        TextView t = new TextView(this);
        t.setText(s);
        t.setTextSize(TypedValue.COMPLEX_UNIT_SP, sp);
        t.setTextColor(color);
        t.setGravity(Gravity.CENTER_HORIZONTAL);
        t.setPadding(0, dp(3), 0, dp(3));
        if (bold) t.setTypeface(Typeface.DEFAULT_BOLD);
        t.setLayoutParams(new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT));
        t.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_YES);
        return t;
    }

    private int dp(int v) {
        return Math.round(v * getResources().getDisplayMetrics().density);
    }
}
