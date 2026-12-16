/*
 * Keeps the launcher icon in step with the season (SeasonIcon.java) when the app isn't opened:
 * the season starting, a day ending. About every 3 hours, started with the app and kept by
 * Android across restarts.
 */
package org.uwuapps.sgbus;

import android.content.Context;

import androidx.annotation.NonNull;
import androidx.work.ExistingPeriodicWorkPolicy;
import androidx.work.PeriodicWorkRequest;
import androidx.work.WorkManager;
import androidx.work.Worker;
import androidx.work.WorkerParameters;

import java.util.concurrent.TimeUnit;

public class SeasonIconWorker extends Worker {
    private static final String NAME = "season-icon";

    public SeasonIconWorker(@NonNull Context context, @NonNull WorkerParameters params) {
        super(context, params);
    }

    static void schedule(Context context) {
        PeriodicWorkRequest work = new PeriodicWorkRequest.Builder(SeasonIconWorker.class, 3, TimeUnit.HOURS).build();
        WorkManager.getInstance(context).enqueueUniquePeriodicWork(NAME, ExistingPeriodicWorkPolicy.KEEP, work);
    }

    @NonNull
    @Override
    public Result doWork() {
        SeasonIcon.update(getApplicationContext());
        return Result.success();
    }
}
