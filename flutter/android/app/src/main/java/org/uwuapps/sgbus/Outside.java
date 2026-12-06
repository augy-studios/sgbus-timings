package org.uwuapps.sgbus;

import android.content.Intent;

/**
 * Another app's screen, opened from this one, in a window of its own (Augy, 6 December 2026): its
 * own card in Recents, not stacked inside this app's, so you can switch between the two without
 * leaving it first. Maps, the browser, Telegram, the Play Store, whatever's picked in the share
 * sheet, and the phone's Settings pages all go through here.
 *
 * <p>Not here: what answers this app and closes again, over it. That's speech recognition (its
 * result comes back to the screen that asked, which a task of its own would cancel), Android's
 * battery yes/no and the update's install confirm (which already opens on its own).
 */
final class Outside {
    private Outside() {}

    /** An app, a link or a share target: its own task, the app's own if it's open already. */
    static Intent own(Intent intent) {
        return intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
    }

    /**
     * One of the phone's Settings pages: a task of its own each time, so that Back from it comes
     * back here, not to whatever Settings page was left open before.
     */
    static Intent settings(Intent intent) {
        return intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_MULTIPLE_TASK);
    }
}
