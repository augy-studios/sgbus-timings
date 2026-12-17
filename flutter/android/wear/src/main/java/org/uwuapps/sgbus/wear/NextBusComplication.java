/*
 * The watch-face complication: the next bus at your nearest favourite stop (the one the tile
 * picks), as a short "12 / 3m" or a long "12 in 3 min" with the stop's name. The minutes count
 * down on the face by themselves (a TimeDifferenceComplicationText to the bus's arrival), so
 * they stay right between fetches. Fetched at most every five minutes (the manifest's update
 * period), and when the phone sends new favourites (FavouritesListener). A tap opens the
 * watch's screen (MainActivity). With nothing to show, it says so with no data.
 */
package org.uwuapps.sgbus.wear;

import android.app.PendingIntent;
import android.content.Intent;
import android.graphics.drawable.Icon;
import android.location.Location;
import android.os.RemoteException;

import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.wear.watchface.complications.data.ComplicationData;
import androidx.wear.watchface.complications.data.ComplicationText;
import androidx.wear.watchface.complications.data.ComplicationType;
import androidx.wear.watchface.complications.data.CountDownTimeReference;
import androidx.wear.watchface.complications.data.LongTextComplicationData;
import androidx.wear.watchface.complications.data.MonochromaticImage;
import androidx.wear.watchface.complications.data.NoDataComplicationData;
import androidx.wear.watchface.complications.data.PlainComplicationText;
import androidx.wear.watchface.complications.data.ShortTextComplicationData;
import androidx.wear.watchface.complications.data.TimeDifferenceComplicationText;
import androidx.wear.watchface.complications.data.TimeDifferenceStyle;
import androidx.wear.watchface.complications.datasource.ComplicationDataSourceService;
import androidx.wear.watchface.complications.datasource.ComplicationRequest;

import org.json.JSONObject;

import java.time.Instant;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

public class NextBusComplication extends ComplicationDataSourceService {
    private final ExecutorService work = Executors.newSingleThreadExecutor();

    @Override
    public void onDestroy() {
        work.shutdown();
        super.onDestroy();
    }

    // Fetched off the main thread; the listener is always answered, with no data on any failure.
    @Override
    public void onComplicationRequest(@NonNull ComplicationRequest request, @NonNull ComplicationRequestListener listener) {
        ComplicationType type = request.getComplicationType();
        work.execute(() -> {
            ComplicationData data = null;
            try {
                data = next(type);
            } catch (Exception ignored) {
                // No signal, or the site's down: no data, below.
            }
            try {
                listener.onComplicationData(data != null ? data : new NoDataComplicationData());
            } catch (RemoteException ignored) {
                // The watch face has gone.
            }
        });
    }

    // A made-up bus for the picker, which shows it before anything's chosen.
    @Nullable
    @Override
    public ComplicationData getPreviewData(@NonNull ComplicationType type) {
        ComplicationText hint = new PlainComplicationText.Builder(getString(R.string.complication_description)).build();
        if (type == ComplicationType.SHORT_TEXT) {
            return new ShortTextComplicationData.Builder(new PlainComplicationText.Builder("3m").build(), hint)
                    .setTitle(new PlainComplicationText.Builder("12").build())
                    .setMonochromaticImage(icon())
                    .build();
        }
        if (type == ComplicationType.LONG_TEXT) {
            return new LongTextComplicationData.Builder(new PlainComplicationText.Builder("12 · 3 min").build(), hint)
                    .setTitle(new PlainComplicationText.Builder("Bukit Merah Int").build())
                    .setMonochromaticImage(icon())
                    .build();
        }
        return null;
    }

    // The soonest bus at the nearest favourite stop, or null when there's none to show.
    @Nullable
    private ComplicationData next(ComplicationType type) throws Exception {
        if (type != ComplicationType.SHORT_TEXT && type != ComplicationType.LONG_TEXT) return null;
        if (Store.favourites(this).length() == 0) Store.pullFavourites(this);
        Location here = Store.where(this);
        List<JSONObject> stops = Store.byDistance(this, here);
        if (stops.isEmpty()) return null;
        JSONObject stop = stops.get(0);
        String code = stop.optString("code");
        String name = stop.optString("name", code);
        List<Store.Bus> buses = Store.timings(code);
        if (buses.isEmpty()) return null;
        Store.Bus bus = buses.get(0);
        long at = bus.arrivals.get(0);
        boolean due = at <= System.currentTimeMillis();

        ComplicationText spoken = due
                ? new PlainComplicationText.Builder(getString(R.string.complication_arriving_spoken, bus.service, name)).build()
                : countdown(getString(R.string.complication_spoken, bus.service, name), TimeDifferenceStyle.WORDS_SINGLE_UNIT, at);
        PendingIntent open = PendingIntent.getActivity(this, 0, new Intent(this, MainActivity.class), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        if (type == ComplicationType.SHORT_TEXT) {
            ComplicationText minutes = due
                    ? new PlainComplicationText.Builder(getString(R.string.complication_arriving)).build()
                    : countdown(null, TimeDifferenceStyle.SHORT_SINGLE_UNIT, at);
            return new ShortTextComplicationData.Builder(minutes, spoken)
                    .setTitle(new PlainComplicationText.Builder(bus.service).build())
                    .setMonochromaticImage(icon())
                    .setTapAction(open)
                    .build();
        }
        ComplicationText line = due
                ? new PlainComplicationText.Builder(bus.service + " · " + getString(R.string.complication_arriving)).build()
                : countdown(getString(R.string.complication_long, bus.service), TimeDifferenceStyle.WORDS_SINGLE_UNIT, at);
        return new LongTextComplicationData.Builder(line, spoken)
                .setTitle(new PlainComplicationText.Builder(name).build())
                .setMonochromaticImage(icon())
                .setTapAction(open)
                .build();
    }

    // Minutes to `at`, counting down on the face: "Now" at zero. `around` has ^1 where they go.
    private static ComplicationText countdown(@Nullable String around, TimeDifferenceStyle style, long at) {
        TimeDifferenceComplicationText.Builder b = new TimeDifferenceComplicationText.Builder(style, new CountDownTimeReference(Instant.ofEpochMilli(at)))
                .setMinimumTimeUnit(TimeUnit.MINUTES)
                .setDisplayAsNow(true);
        if (around != null) b.setText(around);
        return b.build();
    }

    private MonochromaticImage icon() {
        return new MonochromaticImage.Builder(Icon.createWithResource(this, R.drawable.ic_complication)).build();
    }
}
