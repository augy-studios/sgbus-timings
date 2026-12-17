/*
 * What tapping your trip on the watch does: opens SG Bus Timings on the phone (the site's address,
 * which the phone's app takes for its own, through RemoteActivityHelper as MainActivity's Privacy
 * policy button does), with no screen of its own. If the phone can't be reached, the watch's own
 * screen opens instead.
 */
package org.uwuapps.sgbus.wear;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;

import androidx.wear.remote.interactions.RemoteActivityHelper;

import com.google.common.util.concurrent.ListenableFuture;

import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public class OpenOnPhone extends Activity {
    private static final String SITE = "https://sgbus.uwuapps.org/";

    private final ExecutorService work = Executors.newSingleThreadExecutor();

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        Intent open = new Intent(Intent.ACTION_VIEW).addCategory(Intent.CATEGORY_BROWSABLE).setData(Uri.parse(SITE));
        try {
            ListenableFuture<Void> sent = new RemoteActivityHelper(this, work).startRemoteActivity(open, null);
            sent.addListener(() -> {
                boolean ok = true;
                try {
                    sent.get();
                } catch (Exception e) {
                    ok = false;
                }
                boolean opened = ok;
                runOnUiThread(() -> {
                    if (isDestroyed()) return;
                    if (!opened) startActivity(new Intent(this, MainActivity.class));
                    finish();
                });
            }, work);
        } catch (RuntimeException e) {
            startActivity(new Intent(this, MainActivity.class));
            finish();
        }
    }

    @Override
    protected void onDestroy() {
        work.shutdown();
        super.onDestroy();
    }
}
