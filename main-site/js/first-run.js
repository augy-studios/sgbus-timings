// The first open's choice (help desk #3), now the first step of Setup's third page (js/setup.js,
// docs/setup-spec.md): Simple (Lite), the essentials only; Normal, most of it; or Advanced Super
// App, everything on, as the app has always opened (their values: minimal, standard, full). This
// file decides who's asked, keeps the state, and does what the pick does (apply); js/setup.js
// draws the pages. Setup's asked once, before the welcome (js/tour.js), so the welcome then shows
// only what's on.
//
// - Minimal turns off Your trips (js/main-screen.js, setShown) and every optional Edge Tray button
//   but Explorer (script.js, setTrayExtra): the same switches as Settings, Edge Tray buttons, so
//   Settings shows them and js/sync.js syncs them. Glance, Bus timings, Favourites, Navigate,
//   Places, Service alerts and Explorer stay (MINIMAL_KEEP, Augy, 5 December 2026), and in the
//   app its Check for app updates too, which the site hasn't. Coin pop-ups off (js/coins.js,
//   setPops). In step with tour.dart's _askFirstRun.
// - Standard (Augy, 2 November 2026) is Full less the Edge Tray's uwuCoins, Buy Augy a Coffee,
//   Receive nearby, Telegram bot and Card value buttons (STANDARD_OFF), with coin pop-ups off.
// - Full, and Keep my setup, change nothing.
// - Everyone is asked once (SETUP_KEY, "done" after; Augy, 15 December 2026), someone new and
//   anyone who's used the app. Which of them is kept under SETUP_KEY as "new" or "used" till
//   it's done: someone new has nothing of the app's in storage as the page loads ("sgbus" keys,
//   checked here before anything writes); anyone else has Keep my setup picked. In step with
//   the app's setup page. The old window's KEY is "ask" until setup's done, so everything that
//   waits for the old window waits for this, and Setup sets KEY and AGAIN_KEY as it ends.
// - Asked on the first visit the welcome would show, so not over a link that opened something,
//   nor offline, nor during a trip.
// The answer isn't synced (js/sync.js): another device has its own.
// Plain script: exports go on window. Loaded early, just after js/offline.js.
(function () {
  const KEY = 'sgbus_first_run';
  const AGAIN_KEY = 'sgbus_first_run_again';
  const SETUP_KEY = 'sgbus_setup';

  // "ask" until setup's done, "done" after. Storage that can't be read or kept asks nobody.
  let state = 'done';
  let kind = 'used';
  try {
    const was = localStorage.getItem(SETUP_KEY);
    if (was !== 'done') {
      kind = was;
      if (kind !== 'new' && kind !== 'used') {
        const first = localStorage.getItem(KEY);
        // Not the words js/i18n.js has just kept, in any language but English, before this runs:
        // they say nothing of having been here.
        // The old window's answer, or "ask" left from a visit that never answered it, is a visit
        // before: as the app's Tours.decide has it.
        const before = Object.keys(localStorage).some((k) => k.startsWith('sgbus') && ![KEY, AGAIN_KEY, SETUP_KEY, 'sgbus_lang_words'].includes(k));
        kind = first || before ? 'used' : 'new';
        localStorage.setItem(SETUP_KEY, kind);
      }
      localStorage.setItem(KEY, 'ask');
      state = 'ask';
    }
  } catch { state = 'done'; }

  // Minimal: the pages that can be off, then the tray's optional buttons, the Android app's
  // included, all but what Simple keeps: Glance, Service alerts and Explorer.
  const MINIMAL_KEEP = ['glance', 'alerts', 'explorer'];
  function minimal() {
    for (const id of MainScreen.CAN_HIDE) if (!MINIMAL_KEEP.includes(id)) MainScreen.setShown(id, false);
    document.querySelectorAll('#trayExtrasPick [data-tray-show]').forEach((btn) => {
      if (!MINIMAL_KEEP.includes(btn.dataset.trayShow)) window.setTrayExtra(btn.dataset.trayShow, false);
    });
    window.Coins?.setPops(false);
  }

  // Standard: everything but these Edge Tray buttons, and no coin pop-ups.
  const STANDARD_OFF = ['coins', 'coffee', 'receive', 'telegram', 'card'];
  function standard() {
    for (const id of STANDARD_OFF) window.setTrayExtra(id, false);
    window.Coins?.setPops(false);
  }

  // What a pick does: "minimal", "standard", and "full" or "keep", which change nothing. What it
  // changes is kept as it was before the first pick, and put back before another, so going Back
  // and picking again replaces the pick rather than adding to it (as the app's setup does).
  let before = null;
  const trayButtons = () => [...document.querySelectorAll('#trayExtrasPick [data-tray-show]')].map((b) => b.dataset.trayShow);
  function snapshot() {
    const hidden = (document.documentElement.getAttribute('data-tray-hide') || '').split(' ');
    return {
      pages: MainScreen.CAN_HIDE.map((id) => [id, MainScreen.shows(id)]),
      tray: trayButtons().map((id) => [id, !hidden.includes(id)]),
      pops: window.Coins?.pops?.(),
    };
  }
  function restore(s) {
    for (const [id, on] of s.pages) if (MainScreen.shows(id) !== on) MainScreen.setShown(id, on);
    for (const [id, on] of s.tray) window.setTrayExtra(id, on);
    if (s.pops !== undefined) window.Coins?.setPops(s.pops);
  }
  function apply(pick) {
    if (before) restore(before);
    else before = snapshot();
    if (pick === 'minimal') minimal();
    else if (pick === 'standard') standard();
  }

  let after = null;

  // Asks, if it's to be asked and it can be now, and `then` runs once it's answered: true if
  // so, false if not.
  function ask(then) {
    if (state !== 'ask' || !window.Setup || window.Offline?.on() || window.Trip?.active()) return false;
    after = then;
    return window.Setup.open();
  }

  // However setup ends: Skip, or the last page.
  function finish() {
    try {
      localStorage.setItem(KEY, 'done');
      localStorage.setItem(AGAIN_KEY, '1');
      localStorage.setItem(SETUP_KEY, 'done');
    } catch { /* asked again next time */ }
    state = 'done';
    const then = after;
    after = null;
    if (then) setTimeout(then, 0);
  }

  window.FirstRun = { ask, apply, finish, pending: () => state === 'ask', kind: () => kind };
})();
