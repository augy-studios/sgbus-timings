/*
 * The app itself, to the Dart side (android/lib/native/), as it was to the site's page in the
 * WebView from 2.0.0 to 2.3.1 (main-site/js/app-bridge.js):
 *
 *   info()                   { version, versionCode, installedAt, features, lang, android, model }: what this app can do
 *   notify({ channel, tag, title, body, url })   a notification (Notifications.java)
 *   notificationsAllowed()   { allowed }
 *   openSettings({ what })   the app's page in Android's settings ("app"), its notification
 *                            settings ("notifications"), NFC's ("nfc"), or Location's
 *                            ("location", 2.2.0)
 *   location()               { on }: whether the phone's Location is on at all (2.2.0)
 *   turnOnLocation()         Play services' "Turn on location" dialog, or Android's Location
 *                            settings without it: { on, settings } (2.2.0)
 *   precise()                with approximate location allowed, Android's own "Change to
 *                            precise location?", or the app's page in Android's settings
 *                            where it won't ask again: { precise, settings } (2.10.5)
 *   pip({ auto, ratio })     whether leaving the app now shrinks it into picture-in-picture,
 *                            and its shape as [width, height] (MainActivity); "pip" events
 *                            say { active } as it goes in and out. With parts: { prev, next,
 *                            prevLabel, nextLabel }, the small window has previous and next
 *                            buttons; a tap is a "pipAction" event, { action }
 *   setFavourites({ stops })  the favourite stops, [{ code, name }], for the widget's setup
 *                            (WidgetStore)
 *   share({ title, text, url })  Android's share sheet, as navigator.share is in Chrome: the
 *                            WebView has none (js/app-bridge.js stands this in for it)
 *   share({ text, url, app })  straight to Telegram or WhatsApp ("telegram", "whatsapp"), for
 *                            the share card's buttons (js/share.js): { sent: false } when it
 *                            isn't installed
 *   recapStart({ width, height, fps, durationMs, name, audio, audioStartMs }),
 *   recapFrame({ path, index }),
 *   recapFinish() -> { name, size }, recapCancel(), recapShare({ name, title, text })
 *                            Your year in a video (RecapVideo), shared as shareImage's are
 *   recapPlay({ path, startMs }), recapStop()  its song played back from startMs (the video's
 *                            audioStartMs), then round from its start, looping, as the
 *                            window replays the video and keeps its last page up; stopped when
 *                            the app's left
 *   shareImage({ data, name, title, text })  a PNG (base64 `data`) through Android's share
 *                            sheet, as a file in the app's cache shared by FileProvider
 *                            (res/xml/share_paths.xml): your trip stats' picture
 *   "screenshot" events      a screenshot of the app was just taken ("screenshot" in features,
 *                            Android 14 and later): that alone, never the picture
 *   setPlaces({ home, work })  Home and Work from Places, each { label, lat, lng, url } or
 *                            null, for Bus home and Bus to work (PlaceShortcuts) (2.1.0)
 *   listen()                 Android's own speech screen, for searching by voice: { text },
 *                            or rejects "cancelled" or "unavailable". The app needs no
 *                            microphone permission; the speech screen has its own (2.1.0)
 *   flag({ on, torch })      the flag-down screen (js/flag.js): the screen at full brightness
 *                            while it's up, and the torch on, steady, if asked; { torch } says
 *                            whether there is one (2.1.0)
 *   audioOut()               { earphones }: whether sound would go to earphones or a headset,
 *                            wired or Bluetooth, for the Get Off Alert's earphones-only sound
 *                            (js/trip.js) (2.1.0)
 *   openSettings({ what: "battery" })  asks Android to stop optimising the app's battery use,
 *                            so a trip isn't stopped in the background (2.1.0)
 *   releases()               { on }: whether "New versions of the app" is on (2.1.1)
 *   setReleases({ on })      turns it on or off, as the sgbus-releases FCM topic, which the
 *                            server pushes to when a release is published
 *                            (main-site/api/push/release.js), so it keeps no list of phones.
 *                            Rejects with a sentence when Firebase can't be reached (2.1.1).
 *                            On Google Play, a daily check with Play instead (PlayUpdateWorker),
 *                            so it's said once Play has the version for this phone (2.7.3)
 *   phoneColours()           the phone's own colours, Material You's, from its wallpaper or the
 *                            colours picked in its settings, for the secret "Your phone's
 *                            colours" (js/colours.js): { accent1, accent2, accent3, neutral1,
 *                            neutral2 }, each tone ("0", "10", "50", "100" … "900", "1000") as
 *                            "#rrggbb". Android 12 and later only, as "phonecolours" (2.3.0)
 *   setLanguage({ lang })    the app's own language, as Android's per-app languages have it
 *                            (Settings, Apps, SG Bus Timings, Language on Android 13 and later):
 *                            "en", "ms", "ta" or "zh-SG", "" for the phone's. Set by the page's
 *                            Language as it changes, so the app's notifications, widget and
 *                            update page say the same; info() says it back as `lang`, and a
 *                            "language" event says { lang } when it's changed in Android's
 *                            settings while the app's open (MainActivity), for the page to
 *                            follow. As "applang" (2.3.1)
 *   background()             the app to the background, for Back pressed twice (2.4.0)
 *   openLink({ url })        a link off the site in whatever app takes it (2.4.0)
 *   playStore()              the app's page in the Play Store, or on Google Play's website
 *                            without the Store: Rate it, or the GitHub copy's Get it on Google
 *                            Play. As "rate" (3.0.0)
 *   askReview()              Google Play's in-app review card, the Play copy only ("review"):
 *                            Play decides whether it shows, and limits how often, so it resolves
 *                            either way and never says whether you rated. Never from a button,
 *                            as Play's guidelines say (lib/data/review_ask.dart) (3.0.0)
 *   openApp({ name })        SimplyGo or MyICA, on its own, or its store page (OpenAppActivity)
 *   "open" events            { url }: the site's address for what the app was opened with
 *                            (MainActivity.pageFor), for the Dart side's router (2.4.0)
 *
 * And intent: links, which openLink follows as Chrome does: the SimplyGo button and the update
 * bar each link to one of this app's activities with one (OpenAppActivity, UpdateActivity), and
 * they're started here; any other app's is opened if it's installed, or its fallback page if
 * not.
 */
package org.uwuapps.sgbus;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.location.LocationManager;
import android.media.MediaPlayer;
import android.hardware.camera2.CameraAccessException;
import android.hardware.camera2.CameraCharacteristics;
import android.hardware.camera2.CameraManager;
import android.net.Uri;
import android.nfc.NfcAdapter;
import android.os.Build;
import android.os.PowerManager;
import android.provider.Settings;
import android.speech.RecognizerIntent;
import android.util.Base64;
import android.view.WindowManager;

import androidx.activity.result.ActivityResult;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.IntentSenderRequest;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.core.content.FileProvider;
import androidx.core.location.LocationManagerCompat;

import org.uwuapps.sgbus.bridge.JSArray;
import org.uwuapps.sgbus.bridge.JSObject;
import org.uwuapps.sgbus.bridge.Plugin;
import org.uwuapps.sgbus.bridge.PluginCall;
import org.uwuapps.sgbus.bridge.PluginMethod;
import org.uwuapps.sgbus.bridge.ActivityCallback;
import org.uwuapps.sgbus.bridge.AppPlugin;
import com.google.android.gms.common.api.ResolvableApiException;
import com.google.android.gms.location.LocationRequest;
import com.google.android.gms.location.LocationServices;
import com.google.android.gms.location.LocationSettingsRequest;
import com.google.android.gms.location.Priority;
import com.google.android.play.core.review.ReviewManager;
import com.google.android.play.core.review.ReviewManagerFactory;
import com.google.firebase.messaging.FirebaseMessaging;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.net.URISyntaxException;

@AppPlugin(name = "SgBus")
public class SgBusPlugin extends Plugin {

    @PluginMethod
    public void info(PluginCall call) {
        JSObject out = new JSObject();
        try {
            PackageInfo info = getContext().getPackageManager().getPackageInfo(getContext().getPackageName(), 0);
            out.put("version", info.versionName);
            out.put("versionCode", Build.VERSION.SDK_INT >= Build.VERSION_CODES.P ? info.getLongVersionCode() : info.versionCode);
            // When the app was first installed, in ms: the review card waits a week (3.0.0).
            out.put("installedAt", info.firstInstallTime);
        } catch (PackageManager.NameNotFoundException e) {
            out.put("version", null);
        }
        // For a bug report's details: "Android 15", "Google Pixel 8".
        out.put("android", Build.VERSION.RELEASE);
        out.put("model", (Build.MODEL.toLowerCase().startsWith(Build.MANUFACTURER.toLowerCase()) ? "" : Build.MANUFACTURER + " ") + Build.MODEL);
        JSArray features = new JSArray();
        features.put("calendar"); // PhoneCalendarPlugin
        features.put("update"); // UpdateActivity
        features.put("checkupdate"); // UpdateActivity's check, for the Edge Tray (2.0.8)
        features.put("trip"); // TripPlugin
        features.put("pace"); // TripPlugin's walking or riding by speed (Pace, 2.0.8)
        features.put("notify");
        features.put("board"); // the board channel, for Get ready to board (Notifications)
        features.put("share");
        features.put("shareto"); // share's app, straight to Telegram or WhatsApp (2.1.0)
        features.put("shareimage"); // shareImage: a picture through the share sheet
        // Your year in a video (RecapVideo): H.264 from Android 7, every phone the app runs on.
        features.put("recapvideo");
        // Offline Sharing (OfflineSharePlugin, 2.1.0): by tap, as an NFC tag, and by Nearby.
        if (OfflineSharePlugin.canTap(getContext())) features.put("sharetap");
        if (OfflineSharePlugin.canNearby(getContext())) features.put("sharenearby");
        features.put("widget");
        features.put("seasonicon"); // the launcher icon following the season (SeasonIcon)
        features.put("backtwice"); // Back pressed twice to leave, on any page (MainActivity, 2.2.7)
        // 2.1.0
        features.put("places"); // setPlaces: Bus home and Bus to work
        features.put("flag"); // the flag-down screen's brightness
        if (getContext().getPackageManager().hasSystemFeature(PackageManager.FEATURE_CAMERA_FLASH)) features.put("torch");
        features.put("earphones"); // audioOut, and TripPlugin.alert's quiet
        features.put("battery"); // openSettings "battery"
        features.put("lastbus"); // RemindersPlugin.lastBus
        features.put("leavetime"); // RemindersPlugin.leaveTime
        if (OfflineSharePlugin.canNearby(getContext())) {
            features.put("nearstops"); // RemindersPlugin.nearStops, Play services' geofences
            features.put("onabus"); // RemindersPlugin.onABus, Play services' activity recognition
            if (getContext().getPackageManager().hasSystemFeature(PackageManager.FEATURE_CAMERA_ANY)) {
                features.put("scan"); // ScanPlugin, ML Kit's text recognition
            }
        }
        if (NfcAdapter.getDefaultAdapter(getContext()) != null) features.put("sticker"); // OfflineSharePlugin.write
        if (new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).resolveActivity(getContext().getPackageManager()) != null) {
            features.put("listen");
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                && getContext().getPackageManager().hasSystemFeature(PackageManager.FEATURE_PICTURE_IN_PICTURE)) {
            features.put("pip");
        }
        if (NfcAdapter.getDefaultAdapter(getContext()) != null) {
            features.put("card"); // CardPlugin
        }
        // 2.2.0
        features.put("locationon"); // location, turnOnLocation: the phone's Location switch
        features.put("routines"); // RemindersPlugin.routines (Routines)
        // 2.2.1
        features.put("myica"); // OpenAppActivity opens MyICA Mobile, from a trip to a checkpoint
        features.put("routinewild"); // 2.2.3: a routine's buses can be a wildcard, "22*" (NearStops.wanted)
        features.put("cardreading"); // CardPlugin's "reading" event
        // 2.3.0
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) features.put("phonecolours"); // phoneColours
        // 2.3.1
        features.put("applang"); // setLanguage, `lang` here and "language" events
        // 2.4.0: the app's screens in Flutter, not the site in a WebView
        features.put("flutter");
        features.put("materialyou"); // Material You, on by default: no longer an Easter egg's
        // Firebase is set up for this build (google-services.json): the server can push.
        if (firebaseReady()) features.put("push");
        // setReleases, "New versions of the app" (2.1.1): from the server, or on Google Play from
        // Play itself (PlayUpdateWorker, 2.7.3).
        if (firebaseReady() || BuildConfig.PLAY) features.put("releases");
        // 3.0.0
        features.put("rate"); // playStore
        if (BuildConfig.PLAY) features.put("review"); // askReview, Play's in-app review card
        // A "screenshot" event when one's taken of the app (MainActivity's ScreenshotWatch):
        // Android 14 and later only, which tell an app without its seeing the picture.
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) features.put("screenshot");
        out.put("features", features);
        out.put("android", Build.VERSION.SDK_INT);
        out.put("lang", appLanguage());
        call.resolve(out);
    }

    // ---------- the app's language (2.3.1) ----------
    // Android's per-app languages (res/xml/locales_config.xml): kept by Android itself from
    // Android 13, and by AppCompat before it (AppLocalesMetadataHolderService, autoStoreLocales,
    // in AndroidManifest.xml). Two-way with the page's Language (main-site/js/app-bridge.js).

    // The app's own language as a tag ("ms", "zh-SG"), or "" when it follows the phone's.
    static String appLanguage() {
        androidx.core.os.LocaleListCompat list = androidx.appcompat.app.AppCompatDelegate.getApplicationLocales();
        return list.isEmpty() || list.get(0) == null ? "" : list.get(0).toLanguageTag();
    }

    @PluginMethod
    public void setLanguage(PluginCall call) {
        String tag = call.getString("lang", "");
        String wanted = tag == null ? "" : tag.trim();
        getActivity().runOnUiThread(() -> {
            if (!wanted.equalsIgnoreCase(appLanguage())) {
                androidx.appcompat.app.AppCompatDelegate.setApplicationLocales(wanted.isEmpty()
                        ? androidx.core.os.LocaleListCompat.getEmptyLocaleList()
                        : androidx.core.os.LocaleListCompat.forLanguageTags(wanted));
            }
            JSObject out = new JSObject();
            out.put("lang", appLanguage());
            call.resolve(out);
        });
    }

    // The app's language as it is now, to the page, when the configuration changes
    // (MainActivity.onConfigurationChanged): changed in Android's settings, or by setLanguage.
    private static String sLastLanguage = null;

    static void onLanguage() {
        String now = appLanguage();
        if (now.equals(sLastLanguage)) return;
        sLastLanguage = now;
        SgBusPlugin plugin = sPlugin.get();
        if (plugin == null) return;
        JSObject out = new JSObject();
        out.put("lang", now);
        plugin.notifyListeners("language", out);
    }

    // Material You's tonal palettes, as Android 12 and later name them: system_accent1_500 and
    // the rest. Read each time, so a new wallpaper's colours come with the next ask.
    private static final String[] PALETTES = { "accent1", "accent2", "accent3", "neutral1", "neutral2" };
    private static final int[] TONES = { 0, 10, 50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 1000 };

    @PluginMethod
    public void phoneColours(PluginCall call) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) {
            call.reject("unavailable");
            return;
        }
        Context context = getContext();
        JSObject out = new JSObject();
        for (String palette : PALETTES) {
            JSObject tones = new JSObject();
            for (int tone : TONES) {
                @SuppressLint("DiscouragedApi")
                int id = context.getResources().getIdentifier("system_" + palette + "_" + tone, "color", "android");
                if (id == 0) continue;
                tones.put(String.valueOf(tone), String.format("#%06x", context.getColor(id) & 0xffffff));
            }
            out.put(palette, tones);
        }
        call.resolve(out);
    }

    // The phone's own fonts, as Android 12 and later name them for apps drawn in Material You:
    // Google Sans on a Pixel, the maker's or the person's chosen font elsewhere. "sans-serif" is
    // the phone's default font on every version.
    @PluginMethod
    public void phoneFonts(PluginCall call) {
        JSObject out = new JSObject();
        out.put("body", systemString("config_bodyFontFamily", "sans-serif"));
        out.put("headline", systemString("config_headlineFontFamily", "sans-serif"));
        out.put("bodyMedium", systemString("config_bodyFontFamilyMedium", ""));
        call.resolve(out);
    }

    @SuppressLint("DiscouragedApi")
    private static String systemString(String name, String fallback) {
        try {
            android.content.res.Resources r = android.content.res.Resources.getSystem();
            int id = r.getIdentifier(name, "string", "android");
            if (id == 0) return fallback;
            String v = r.getString(id);
            return v == null || v.trim().isEmpty() ? fallback : v.trim();
        } catch (Exception e) {
            return fallback;
        }
    }

    @PluginMethod
    public void notify(PluginCall call) {
        String channel = call.getString("channel", Notifications.ALERTS_TRAINS);
        // The old single channel is gone: a request for it goes to the trains' category.
        if (Notifications.ALERTS.equals(channel)) channel = Notifications.ALERTS_TRAINS;
        if (!Notifications.isAlertChannel(channel) && !Notifications.GET_OFF.equals(channel)
                && !Notifications.BOARD.equals(channel)) {
            call.reject("Unknown channel");
            return;
        }
        String url = call.getString("url");
        if (url != null && !url.startsWith(MainActivity.SITE + "/")) url = null;
        boolean shown = Notifications.post(getContext(), channel, call.getString("tag", channel),
                call.getString("title", "SG Bus Timings"), call.getString("body", ""), url);
        JSObject out = new JSObject();
        out.put("shown", shown);
        call.resolve(out);
    }

    @PluginMethod
    public void notificationsAllowed(PluginCall call) {
        JSObject out = new JSObject();
        out.put("allowed", Notifications.allowed(getContext()));
        call.resolve(out);
    }

    // ---------- new versions of the app (2.1.1) ----------

    // FCM topics are shared by every app in the UwU Apps Firebase project, hence the prefix.
    private static final String RELEASES_TOPIC = "sgbus-releases";
    private static final String PREFS = "sgbus.releases";

    // google-services.json was in the build, so Firebase starts with the app. Without it,
    // FirebaseMessaging.getInstance() throws.
    static boolean firebaseReady(Context c) {
        return c.getResources().getIdentifier("google_app_id", "string", c.getPackageName()) != 0;
    }

    private boolean firebaseReady() {
        return firebaseReady(getContext());
    }

    @PluginMethod
    public void releases(PluginCall call) {
        JSObject out = new JSObject();
        out.put("on", getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE).getBoolean("on", false));
        call.resolve(out);
    }

    // The page asks for Android's notification permission first (js/app-update.js); this only
    // joins or leaves the topic, and remembers which once Firebase has said it's done.
    @PluginMethod
    public void setReleases(PluginCall call) {
        boolean on = Boolean.TRUE.equals(call.getBoolean("on", false));
        // Google Play: Play says when it has the version, not the server (PlayUpdateWorker).
        if (BuildConfig.PLAY) {
            if (on) PlayUpdateWorker.schedule(getContext());
            else PlayUpdateWorker.cancel(getContext());
            getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putBoolean("on", on).apply();
            JSObject out = new JSObject();
            out.put("on", on);
            call.resolve(out);
            return;
        }
        if (!firebaseReady()) {
            call.reject("This copy of the app can't get notifications from the server yet.");
            return;
        }
        FirebaseMessaging messaging = FirebaseMessaging.getInstance();
        messaging.setAutoInitEnabled(true);
        (on ? messaging.subscribeToTopic(RELEASES_TOPIC) : messaging.unsubscribeFromTopic(RELEASES_TOPIC))
                .addOnCompleteListener(task -> {
                    if (!task.isSuccessful()) {
                        call.reject("Couldn't reach Firebase. Check you're online, then try again.");
                        return;
                    }
                    getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putBoolean("on", on).apply();
                    JSObject out = new JSObject();
                    out.put("on", on);
                    call.resolve(out);
                });
    }

    private static java.lang.ref.WeakReference<SgBusPlugin> sPlugin = new java.lang.ref.WeakReference<>(null);

    @Override
    public void load() {
        sPlugin = new java.lang.ref.WeakReference<>(this);
        PlayUpdateWorker.clearIfUpdated(getContext());
        if (sPendingOpen != null) {
            String url = sPendingOpen;
            sPendingOpen = null;
            open(url);
        }
        // Registered as the app starts, as Android needs: Play services' "Turn on location" dialog.
        mLocationDialog = bridge.registerForActivityResult(new ActivityResultContracts.StartIntentSenderForResult(), result -> {
            PluginCall call = mLocationCall;
            mLocationCall = null;
            if (call != null) resolveLocation(call, false);
        });
    }

    // ---------- the phone's Location switch (2.2.0) ----------
    // Location can be allowed for the app and still be off for the whole phone, when nothing
    // finds where you are and the page only hears "couldn't get your location". The page asks
    // first (main-site/js/geo-retry.js), and offers to turn it on.

    private ActivityResultLauncher<IntentSenderRequest> mLocationDialog;
    private PluginCall mLocationCall;

    private boolean locationOn() {
        LocationManager lm = getContext().getSystemService(LocationManager.class);
        return lm != null && LocationManagerCompat.isLocationEnabled(lm);
    }

    private void resolveLocation(PluginCall call, boolean settings) {
        JSObject out = new JSObject();
        out.put("on", locationOn());
        if (settings) out.put("settings", true);
        call.resolve(out);
    }

    @PluginMethod
    public void location(PluginCall call) {
        resolveLocation(call, false);
    }

    // Play services' own "Turn on location" dialog, one tap to say OK: { on } after it. Without
    // Play services, or where it can't ask, Android's Location settings instead, and
    // { on: false, settings: true }, for the page to try again when it's back.
    @PluginMethod
    public void turnOnLocation(PluginCall call) {
        if (locationOn()) {
            resolveLocation(call, false);
            return;
        }
        LocationSettingsRequest ask = new LocationSettingsRequest.Builder()
                .addLocationRequest(new LocationRequest.Builder(Priority.PRIORITY_HIGH_ACCURACY, 10000).build())
                .setAlwaysShow(true)
                .build();
        try {
            LocationServices.getSettingsClient(getActivity()).checkLocationSettings(ask)
                    .addOnSuccessListener(r -> resolveLocation(call, false))
                    .addOnFailureListener(e -> {
                        if (e instanceof ResolvableApiException && mLocationDialog != null && mLocationCall == null) {
                            mLocationCall = call;
                            try {
                                mLocationDialog.launch(new IntentSenderRequest.Builder(((ResolvableApiException) e).getResolution()).build());
                                return;
                            } catch (RuntimeException failed) {
                                mLocationCall = null;
                            }
                        }
                        openLocationSettings(call);
                    });
        } catch (RuntimeException e) {
            openLocationSettings(call);
        }
    }

    // Precise location, asked for alone: on Android 12 and later, with approximate allowed,
    // Android's own "Change to precise location?". Where it won't ask again (turned down twice),
    // it answers at once without showing anything: then the app's page in Android's settings,
    // where Use precise location is a switch, and { settings: true } for the page to look again
    // when it's back (reported 5 December 2026: approximate puts you kilometres off).
    @PluginMethod
    public void precise(PluginCall call) {
        String fine = android.Manifest.permission.ACCESS_FINE_LOCATION;
        Context c = getContext();
        boolean has = androidx.core.content.ContextCompat.checkSelfPermission(c, fine) == PackageManager.PERMISSION_GRANTED;
        if (has || !declares(c, fine)) {
            JSObject out = new JSObject();
            out.put("precise", has);
            out.put("settings", false);
            call.resolve(out);
            return;
        }
        long askedAt = android.os.SystemClock.elapsedRealtime();
        getActivity().runOnUiThread(() -> getBridge().askFor(new String[]{fine}, ok -> {
            boolean settings = !ok && android.os.SystemClock.elapsedRealtime() - askedAt < 500;
            if (settings) {
                try {
                    getActivity().startActivity(Outside.settings(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", c.getPackageName(), null))));
                } catch (ActivityNotFoundException e) {
                    settings = false;
                }
            }
            JSObject out = new JSObject();
            out.put("precise", ok);
            out.put("settings", settings);
            call.resolve(out);
        }));
    }

    private void openLocationSettings(PluginCall call) {
        try {
            getActivity().startActivity(Outside.settings(new Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS)));
        } catch (ActivityNotFoundException e) {
            getActivity().startActivity(Outside.settings(new Intent(Settings.ACTION_SETTINGS)));
        }
        resolveLocation(call, true);
    }

    // ---------- the app's own links (2.4.0) ----------
    // What the app was opened with (MainActivity.pageFor: a uwu://sgbus/ link, one of the site's
    // own, a shortcut, a tapped notification, something shared in), as the site's address for
    // it, which the Dart side's router takes (android/lib/app/links.dart). Kept until it
    // listens, so the link the app was started with isn't lost.

    static void open(String url) {
        SgBusPlugin plugin = sPlugin.get();
        if (plugin == null) {
            sPendingOpen = url;
            return;
        }
        JSObject out = new JSObject();
        out.put("url", url);
        plugin.notifyListeners("open", out, true);
    }

    private static String sPendingOpen;

    // Back with nothing left to close, pressed twice (the Dart side's "Press back again to
    // exit"): to the background rather than closed, so a trip being followed carries on.
    @PluginMethod
    public void background(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            getActivity().moveTaskToBack(true);
            call.resolve();
        });
    }

    // A link off the site: an intent: link (another app, as Chrome opens them), or anything
    // else in whatever app takes it, the browser for a web page. Each in a window of its own
    // (Outside).
    @PluginMethod
    public void openLink(PluginCall call) {
        String url = call.getString("url", "");
        Uri uri = Uri.parse(url);
        if (Boolean.TRUE.equals(shouldOverrideLoad(uri))) {
            call.resolve();
            return;
        }
        try {
            getActivity().startActivity(Outside.own(new Intent(Intent.ACTION_VIEW, uri).addCategory(Intent.CATEGORY_BROWSABLE)));
            call.resolve();
        } catch (ActivityNotFoundException e) {
            call.reject("Nothing on this phone opens that", "unavailable");
        }
    }

    // The app's page in the Play Store, or on Google Play's website where the Store isn't there.
    @PluginMethod
    public void playStore(PluginCall call) {
        String pkg = getContext().getPackageName();
        try {
            getActivity().startActivity(Outside.own(new Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=" + pkg))
                    .setPackage("com.android.vending")));
        } catch (ActivityNotFoundException e) {
            try {
                getActivity().startActivity(Outside.own(new Intent(Intent.ACTION_VIEW,
                        Uri.parse("https://play.google.com/store/apps/details?id=" + pkg))));
            } catch (ActivityNotFoundException none) {
                call.reject("Nothing on this phone opens Google Play", "unavailable");
                return;
            }
        }
        call.resolve();
    }

    // Google Play's in-app review card, over the app. Play may show nothing (it limits how often
    // the card comes up), and never says whether you rated, so this resolves once Play's done
    // either way. The Play copy only: R8 drops it from GitHub's APK, as PLAY is a constant.
    @PluginMethod
    public void askReview(PluginCall call) {
        if (!BuildConfig.PLAY) {
            call.reject("Not the Google Play copy", "unavailable");
            return;
        }
        Activity activity = getActivity();
        ReviewManager manager = ReviewManagerFactory.create(activity);
        manager.requestReviewFlow().addOnCompleteListener(request -> {
            if (!request.isSuccessful() || activity.isFinishing() || activity.isDestroyed()) {
                call.reject("Google Play couldn't ask", "unavailable");
                return;
            }
            manager.launchReviewFlow(activity, request.getResult()).addOnCompleteListener(done -> call.resolve());
        });
    }

    @PluginMethod
    public void openApp(PluginCall call) {
        String pkg = OpenAppActivity.packageOf(call.getString("name", ""));
        if (pkg == null) {
            call.reject("No such app", "unavailable");
            return;
        }
        try {
            OpenAppActivity.launch(getContext().getApplicationContext(), pkg);
            call.resolve();
        } catch (ActivityNotFoundException e) {
            call.reject("Nothing on this phone opens that", "unavailable");
        }
    }

    static void onPip(boolean active) {
        SgBusPlugin plugin = sPlugin.get();
        if (plugin == null) return;
        JSObject out = new JSObject();
        out.put("active", active);
        plugin.notifyListeners("pip", out);
    }

    // A screenshot of the app was just taken (MainActivity, Android 14 and later): the Dart side
    // offers to share the page or report a bug (features/misc/extras.dart, ScreenshotAsk). Android
    // says only that one was taken, never what's in it.
    static void onScreenshot() {
        SgBusPlugin plugin = sPlugin.get();
        if (plugin != null) plugin.notifyListeners("screenshot", new JSObject());
    }

    static void onPipAction(String action) {
        SgBusPlugin plugin = sPlugin.get();
        if (plugin == null || action == null) return;
        JSObject out = new JSObject();
        out.put("action", action);
        plugin.notifyListeners("pipAction", out);
    }

    @PluginMethod
    public void pip(PluginCall call) {
        boolean auto = Boolean.TRUE.equals(call.getBoolean("auto", false));
        android.util.Rational ratio = null;
        JSArray r = call.getArray("ratio");
        try {
            if (r != null && r.length() == 2) {
                // Android takes 1:2.39 to 2.39:1.
                int w = r.getInt(0), h = r.getInt(1);
                if (w > 0 && h > 0 && w * 100 / h >= 42 && w * 100 / h <= 239) ratio = new android.util.Rational(w, h);
            }
        } catch (org.json.JSONException ignored) {
            // No shape: the last one stands.
        }
        android.util.Rational shape = ratio;
        JSObject parts = call.getObject("parts");
        boolean hasParts = parts != null && parts.has("prev");
        boolean prev = hasParts && parts.optBoolean("prev");
        boolean next = hasParts && parts.optBoolean("next");
        String prevLabel = hasParts ? parts.optString("prevLabel") : null;
        String nextLabel = hasParts ? parts.optString("nextLabel") : null;
        getActivity().runOnUiThread(() -> {
            if (getActivity() instanceof MainActivity) ((MainActivity) getActivity()).setAutoPip(auto, shape, hasParts, prev, next, prevLabel, nextLabel);
            call.resolve();
        });
    }

    @PluginMethod
    public void setFavourites(PluginCall call) {
        JSArray stops = call.getArray("stops");
        if (stops != null) WidgetStore.setFavourites(getContext(), stops);
        call.resolve();
    }

    // The apps share({ app }) sends straight to, each by its builds in the order tried: the Play
    // Store's first, then Telegram's own download and Telegram X, and WhatsApp Business.
    private static final java.util.Map<String, String[]> SHARE_APPS = new java.util.HashMap<>();
    static {
        SHARE_APPS.put("telegram", new String[]{"org.telegram.messenger", "org.telegram.messenger.web", "org.thunderdog.challegram"});
        SHARE_APPS.put("whatsapp", new String[]{"com.whatsapp", "com.whatsapp.w4b"});
    }

    // With app ("telegram" or "whatsapp"), straight to that app's own chat picker rather than
    // the share sheet: { sent: false } when it isn't installed, and the page opens its web link.
    @PluginMethod
    public void share(PluginCall call) {
        String text = call.getString("text", "");
        String url = call.getString("url", "");
        String body = text.isEmpty() ? url : url.isEmpty() ? text : text + " " + url;
        Intent send = new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, body);
        JSObject out = new JSObject();
        String[] packages = SHARE_APPS.get(call.getString("app", ""));
        if (packages != null) {
            // No subject: Telegram puts it above the message, and the text already says it.
            for (String pkg : packages) {
                try {
                    getActivity().startActivity(Outside.own(new Intent(send).setPackage(pkg)));
                    out.put("sent", true);
                    call.resolve(out);
                    return;
                } catch (ActivityNotFoundException e) {
                    // Not installed: the next build of it.
                }
            }
            out.put("sent", false);
            call.resolve(out);
            return;
        }
        String title = call.getString("title");
        if (title != null && !title.isEmpty()) send.putExtra(Intent.EXTRA_SUBJECT, title);
        // The share sheet over this app; the app picked in it, in a window of its own (Outside).
        getActivity().startActivity(Intent.createChooser(Outside.own(send), title));
        out.put("sent", true);
        call.resolve(out);
    }

    // A picture through the share sheet: written to the cache's shared/ folder (the only one
    // FileProvider hands out, res/xml/share_paths.xml), replacing the last one, and lent to the
    // app picked with a read grant for that one share.
    @PluginMethod
    public void shareImage(PluginCall call) {
        String data = call.getString("data", "");
        String name = call.getString("name", "sgbus.png").replaceAll("[^A-Za-z0-9._-]", "");
        if (data.isEmpty() || !name.endsWith(".png")) {
            call.reject("Nothing to share");
            return;
        }
        try {
            byte[] bytes = Base64.decode(data, Base64.DEFAULT);
            File dir = new File(getContext().getCacheDir(), "shared");
            if (!dir.isDirectory() && !dir.mkdirs()) throw new IOException("no folder");
            File file = new File(dir, name);
            try (FileOutputStream out = new FileOutputStream(file)) {
                out.write(bytes);
            }
            Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".files", file);
            Intent send = new Intent(Intent.ACTION_SEND)
                    .setType("image/png")
                    .putExtra(Intent.EXTRA_STREAM, uri)
                    .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            String text = call.getString("text", "");
            if (!text.isEmpty()) send.putExtra(Intent.EXTRA_TEXT, text);
            String title = call.getString("title");
            if (title != null && !title.isEmpty()) send.putExtra(Intent.EXTRA_SUBJECT, title);
            Intent chooser = Intent.createChooser(Outside.own(send), title).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            getActivity().startActivity(chooser);
            JSObject out = new JSObject();
            out.put("sent", true);
            call.resolve(out);
        } catch (IOException | IllegalArgumentException e) {
            call.reject("Couldn't share the picture: " + e.getMessage());
        }
    }

    // Your year in a video (RecapVideo, lib/features/trips/recap.dart): started, a frame at a
    // time from the RGBA file Dart wrote, then finished into the cache's shared/ folder, and
    // shared from there as shareImage's pictures are.
    @PluginMethod
    public void recapStart(PluginCall call) {
        String name = call.getString("name", "sgbus-recap.mp4").replaceAll("[^A-Za-z0-9._-]", "");
        String audio = call.getString("audio");
        try {
            if (!name.endsWith(".mp4")) throw new IOException("not an mp4");
            RecapVideo.start(getContext(), call.getInt("width", 720), call.getInt("height", 1280), call.getInt("fps", 30),
                    call.getInt("durationMs", 15000), name, audio == null || audio.isEmpty() ? null : audio,
                    call.getInt("audioStartMs", 0));
            call.resolve();
        } catch (IOException | RuntimeException e) {
            RecapVideo.cancel();
            call.reject("Couldn't start the video: " + e.getMessage());
        }
    }

    @PluginMethod
    public void recapFrame(PluginCall call) {
        try {
            RecapVideo.frame(call.getString("path", ""), call.getInt("index", 0));
            call.resolve();
        } catch (IOException | RuntimeException e) {
            RecapVideo.cancel();
            call.reject("Couldn't make the video: " + e.getMessage());
        }
    }

    @PluginMethod
    public void recapFinish(PluginCall call) {
        try {
            File file = RecapVideo.finish();
            JSObject out = new JSObject();
            out.put("name", file.getName());
            out.put("size", file.length());
            call.resolve(out);
        } catch (IOException | RuntimeException e) {
            call.reject("Couldn't make the video: " + e.getMessage());
        }
    }

    @PluginMethod
    public void recapCancel(PluginCall call) {
        RecapVideo.cancel();
        call.resolve();
    }

    private MediaPlayer mRecapSong;

    @PluginMethod
    public void recapPlay(PluginCall call) {
        String path = call.getString("path", "");
        File file = new File(path);
        // Only the song the app wrote out into its own cache.
        if (!file.isFile() || !file.getAbsolutePath().startsWith(getContext().getCacheDir().getAbsolutePath())) {
            call.reject("no song");
            return;
        }
        stopRecapSong();
        try {
            MediaPlayer player = new MediaPlayer();
            player.setDataSource(file.getAbsolutePath());
            // Round and round, until the window closes or the app's left.
            player.setLooping(true);
            player.prepare();
            int startMs = call.getInt("startMs", 0);
            if (startMs > 0 && startMs < player.getDuration()) player.seekTo(startMs);
            player.start();
            mRecapSong = player;
            call.resolve();
        } catch (IOException | RuntimeException e) {
            stopRecapSong();
            call.reject("couldn't play", e);
        }
    }

    @PluginMethod
    public void recapStop(PluginCall call) {
        stopRecapSong();
        call.resolve();
    }

    private void stopRecapSong() {
        MediaPlayer player = mRecapSong;
        mRecapSong = null;
        if (player == null) return;
        try { player.stop(); } catch (RuntimeException ignored) { /* not started */ }
        player.release();
    }

    @PluginMethod
    public void recapShare(PluginCall call) {
        String name = call.getString("name", "").replaceAll("[^A-Za-z0-9._-]", "");
        File file = new File(new File(getContext().getCacheDir(), "shared"), name);
        if (!name.endsWith(".mp4") || !file.isFile()) {
            call.reject("Nothing to share");
            return;
        }
        try {
            Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".files", file);
            Intent send = new Intent(Intent.ACTION_SEND)
                    .setType("video/mp4")
                    .putExtra(Intent.EXTRA_STREAM, uri)
                    .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            String text = call.getString("text", "");
            if (!text.isEmpty()) send.putExtra(Intent.EXTRA_TEXT, text);
            String title = call.getString("title");
            if (title != null && !title.isEmpty()) send.putExtra(Intent.EXTRA_SUBJECT, title);
            getActivity().startActivity(Intent.createChooser(Outside.own(send), title).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION));
            JSObject out = new JSObject();
            out.put("sent", true);
            call.resolve(out);
        } catch (IllegalArgumentException e) {
            call.reject("Couldn't share the video: " + e.getMessage());
        }
    }

    @PluginMethod
    public void openSettings(PluginCall call) {
        String what = call.getString("what", "app");
        String pkg = getContext().getPackageName();
        Intent intent;
        if ("notifications".equals(what) && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            intent = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, pkg);
        } else if ("battery".equals(what)) {
            intent = batteryIntent(getContext());
        } else if ("nfc".equals(what)) {
            intent = new Intent(Settings.ACTION_NFC_SETTINGS);
        } else if ("location".equals(what)) {
            intent = new Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS);
        } else {
            intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", pkg, null));
        }
        // Android's battery yes/no answers here and closes; any Settings page, a window of its own.
        if (!Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS.equals(intent.getAction())) Outside.settings(intent);
        try {
            getActivity().startActivity(intent);
        } catch (ActivityNotFoundException e) {
            getActivity().startActivity(Outside.settings(new Intent(Settings.ACTION_SETTINGS)));
        }
        call.resolve();
    }

    // Asks to leave the app out of battery optimisation (the system's own yes/no), or, once it
    // is, the list of apps it applies to.
    @SuppressLint("BatteryLife") // a sideloaded app following trips in the background, not on Play
    static Intent batteryIntent(Context context) {
        PowerManager pm = context.getSystemService(PowerManager.class);
        // A Google Play build can't ask directly (app/src/play/AndroidManifest.xml): Android's list.
        if ((pm != null && pm.isIgnoringBatteryOptimizations(context.getPackageName()))
                || !declares(context, android.Manifest.permission.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS)) {
            return Outside.settings(new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS));
        }
        return new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:" + context.getPackageName()));
    }

    // Whether this build's manifest has a permission: a Google Play build has fewer.
    static boolean declares(Context context, String permission) {
        try {
            String[] all = context.getPackageManager()
                    .getPackageInfo(context.getPackageName(), PackageManager.GET_PERMISSIONS).requestedPermissions;
            if (all != null) for (String p : all) if (permission.equals(p)) return true;
        } catch (PackageManager.NameNotFoundException ignored) {
            // This app, so it's there.
        }
        return false;
    }

    static boolean batteryFree(Context context) {
        PowerManager pm = context.getSystemService(PowerManager.class);
        return pm != null && pm.isIgnoringBatteryOptimizations(context.getPackageName());
    }

    // ---------- Home and Work ----------

    @PluginMethod
    public void setPlaces(PluginCall call) {
        PlaceShortcuts.set(getContext(), call.getObject("home"), call.getObject("work"));
        call.resolve();
    }

    // ---------- voice ----------

    @PluginMethod
    public void listen(PluginCall call) {
        Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
                .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                .putExtra(RecognizerIntent.EXTRA_LANGUAGE, "en-SG")
                .putExtra(RecognizerIntent.EXTRA_PROMPT, call.getString("prompt", "Say a stop, its code, or a bus"))
                .putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 3);
        try {
            startActivityForResult(call, intent, "afterListen");
        } catch (ActivityNotFoundException e) {
            call.reject("No speech recognition on this phone", "unavailable");
        }
    }

    @ActivityCallback
    private void afterListen(PluginCall call, ActivityResult result) {
        Intent data = result.getData();
        java.util.ArrayList<String> heard = data == null ? null : data.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS);
        if (result.getResultCode() != Activity.RESULT_OK || heard == null || heard.isEmpty()) {
            call.reject("Cancelled", "cancelled");
            return;
        }
        JSObject out = new JSObject();
        out.put("text", heard.get(0));
        out.put("alternatives", new JSArray(heard));
        call.resolve(out);
    }

    // ---------- the flag-down screen ----------

    @PluginMethod
    public void flag(PluginCall call) {
        boolean on = Boolean.TRUE.equals(call.getBoolean("on", false));
        boolean torch = on && Boolean.TRUE.equals(call.getBoolean("torch", false));
        Activity activity = getActivity();
        activity.runOnUiThread(() -> {
            WindowManager.LayoutParams lp = activity.getWindow().getAttributes();
            lp.screenBrightness = on ? WindowManager.LayoutParams.BRIGHTNESS_OVERRIDE_FULL : WindowManager.LayoutParams.BRIGHTNESS_OVERRIDE_NONE;
            activity.getWindow().setAttributes(lp);
            if (on) activity.getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            else activity.getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        });
        JSObject out = new JSObject();
        // Only ever turned off here if it was turned on here: not the torch from Quick Settings.
        boolean has = torch || mTorchOn ? setTorch(torch) : hasTorch();
        mTorchOn = torch && has;
        out.put("torch", has);
        call.resolve(out);
    }

    private boolean mTorchOn;

    private boolean hasTorch() {
        return getContext().getPackageManager().hasSystemFeature(PackageManager.FEATURE_CAMERA_FLASH);
    }

    // The back camera's flash, on or off, steady: no camera permission needed. Whether there is
    // one to turn on.
    private boolean setTorch(boolean on) {
        CameraManager cm = getContext().getSystemService(CameraManager.class);
        if (cm == null) return false;
        try {
            for (String id : cm.getCameraIdList()) {
                CameraCharacteristics ch = cm.getCameraCharacteristics(id);
                Boolean flash = ch.get(CameraCharacteristics.FLASH_INFO_AVAILABLE);
                Integer facing = ch.get(CameraCharacteristics.LENS_FACING);
                if (Boolean.TRUE.equals(flash) && facing != null && facing == CameraCharacteristics.LENS_FACING_BACK) {
                    cm.setTorchMode(id, on);
                    return true;
                }
            }
        } catch (CameraAccessException | IllegalArgumentException e) {
            // In use by another app, say: no torch this time.
        }
        return false;
    }

    @Override
    protected void handleOnPause() {
        super.handleOnPause();
        // Leaving the app with the flag-down screen up: the torch doesn't stay on behind it.
        if (mTorchOn) setTorch(false);
        mTorchOn = false;
        // Nor does the year's song.
        stopRecapSong();
    }

    // ---------- where sound goes ----------

    @PluginMethod
    public void audioOut(PluginCall call) {
        JSObject out = new JSObject();
        out.put("earphones", earphones(getContext()));
        call.resolve(out);
    }

    // Wired, Bluetooth (a call-only earpiece too, from 2.2.6), LE Audio or hearing aids: EarBeep.
    static boolean earphones(Context context) {
        return EarBeep.any(context);
    }

    // Asked for every link the page follows off the site (bridge/Bridge.shouldOverrideLoad, from
    // the Flutter side): true when it's been dealt with here, null to leave it to Android.
    @Override
    public Boolean shouldOverrideLoad(Uri url) {
        if (!"intent".equals(url.getScheme())) return null;
        Intent intent;
        try {
            intent = Intent.parseUri(url.toString(), Intent.URI_INTENT_SCHEME);
        } catch (URISyntaxException e) {
            return true;
        }
        // As Chrome does: only what a link may open, never a particular component of an app.
        intent.addCategory(Intent.CATEGORY_BROWSABLE);
        intent.setComponent(null);
        intent.setSelector(null);
        Outside.own(intent);
        String fallback = intent.getStringExtra("browser_fallback_url");
        try {
            getActivity().startActivity(intent);
        } catch (ActivityNotFoundException e) {
            if (fallback != null && fallback.startsWith("https://")) {
                try {
                    getActivity().startActivity(Outside.own(new Intent(Intent.ACTION_VIEW, Uri.parse(fallback))));
                } catch (ActivityNotFoundException ignored) {
                    // No browser at all: nothing to do.
                }
            }
        }
        return true;
    }
}
