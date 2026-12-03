/*
 * Spoken stops (Settings, Trips and alerts; trip.dart's speakProgress): the next stop and the
 * Get Off Alert said in the phone's own voice (Android's text-to-speech), in earphones or hearing
 * aids only. Never out loud: with none in (EarBeep.anyMedia), nothing's said, as the Get Off
 * Alert's beeps with Earphones only. A call-only earpiece doesn't count: speech goes as a
 * navigation app's prompts do (media), ducking any music for the moment, which it never reaches.
 *
 * The voice is the phone's for the app's language (Chinese, Malay or Tamil as most phones have
 * them). With none for it, nothing's said: an English voice can't read the others. The engine is
 * started the first time it's wanted and kept for the app's life; what's asked for before it's
 * ready is said once it is.
 */
package org.uwuapps.sgbus;

import android.content.Context;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.os.Build;
import android.os.Bundle;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

final class StopSpeaker {
    private StopSpeaker() {}

    private static final AudioAttributes ATTRS = new AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_ASSISTANCE_NAVIGATION_GUIDANCE)
            .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
            .build();

    private static TextToSpeech sTts;
    private static boolean sReady;
    private static final List<String[]> sWaiting = new ArrayList<>();
    private static Object sFocus; // an AudioFocusRequest, on Android 8 and later
    private static int sCount;

    // The app's language as a voice's locale.
    static Locale localeFor(String lang) {
        switch (lang == null ? "en" : lang) {
            case "zh-SG": return Locale.SIMPLIFIED_CHINESE;
            case "ms": return new Locale("ms", "MY");
            case "ta": return new Locale("ta", "IN");
            default: return new Locale("en", "SG");
        }
    }

    /** Says [text] if there are earphones in; false if it won't be said. */
    static synchronized boolean speak(Context context, String text, String lang) {
        if (text == null || text.isEmpty() || !EarBeep.anyMedia(context)) return false;
        Context app = context.getApplicationContext();
        if (sTts == null) {
            sTts = new TextToSpeech(app, status -> ready(app, status == TextToSpeech.SUCCESS));
            sTts.setAudioAttributes(ATTRS);
            sTts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                @Override public void onStart(String id) {}
                @Override public void onDone(String id) { done(app); }
                @Override public void onError(String id) { done(app); }
            });
        }
        if (!sReady) {
            sWaiting.add(new String[] {text, lang});
            return true;
        }
        return say(app, text, lang);
    }

    private static synchronized void ready(Context app, boolean ok) {
        sReady = ok;
        if (!ok) {
            sTts = null;
            sWaiting.clear();
            return;
        }
        for (String[] w : sWaiting) say(app, w[0], w[1]);
        sWaiting.clear();
    }

    private static boolean say(Context app, String text, String lang) {
        Locale locale = localeFor(lang);
        int has = sTts.isLanguageAvailable(locale);
        if (has < TextToSpeech.LANG_AVAILABLE) {
            if (!"en".equals(lang)) return false;
            locale = Locale.UK;
        }
        sTts.setLanguage(locale);
        AudioManager am = app.getSystemService(AudioManager.class);
        // Before Android 8, no ducking: said over the music.
        if (am != null && sFocus == null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            AudioFocusRequest focus = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK).setAudioAttributes(ATTRS).build();
            am.requestAudioFocus(focus);
            sFocus = focus;
        }
        sCount++;
        Bundle params = new Bundle();
        return sTts.speak(text, TextToSpeech.QUEUE_ADD, params, "stop-" + sCount) == TextToSpeech.SUCCESS;
    }

    // Music back up once nothing's left to say.
    private static synchronized void done(Context app) {
        if (sTts != null && sTts.isSpeaking()) return;
        AudioManager am = app.getSystemService(AudioManager.class);
        if (am != null && sFocus != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) am.abandonAudioFocusRequest((AudioFocusRequest) sFocus);
        sFocus = null;
    }
}
