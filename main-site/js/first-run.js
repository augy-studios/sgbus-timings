// The first open's choice (help desk #3): Simple (Lite), the essentials only; Normal, most of it; or
// Advanced Super App, everything on, as the app has always opened (their values, here and in
// index.html: minimal, standard, full). Asked once, in a window before the welcome (js/tour.js),
// so the welcome then shows only what's on.
//
// - Minimal turns off Your trips (js/main-screen.js, setShown) and every optional Edge Tray button
//   but Explorer (script.js, setTrayExtra): the same switches as Settings, Edge Tray buttons, so
//   Settings shows them and js/sync.js syncs them. Glance, Bus timings, Favourites, Navigate,
//   Places, Service alerts and Explorer stay (MINIMAL_KEEP, Augy, 5 December 2026), and in the
//   app its Check for app updates too, which the site hasn't. Coin pop-ups off (js/coins.js,
//   setPops). In step with tour.dart's _askFirstRun.
// - Standard (Augy, 2 November 2026) is Full less the Edge Tray's uwuCoins, Buy Augy a Coffee,
//   Receive nearby, Telegram bot and Card value buttons (STANDARD_OFF), with coin pop-ups off.
// - Full changes nothing. The window put away without Start (Back, a tap around it, Esc) is Full.
// - Only someone new is asked: nothing of the app's in storage as the page loads ("sgbus" keys),
//   checked here before anything writes. Once more for anyone else who hasn't yet taken a trip
//   (none in Your trips, js/history.js), on the first visit from 2.10.6, Simple having changed
//   (AGAIN_KEY, Augy, 5 December 2026). In step with tour.dart's decide. They're kept as "ask" under KEY until asked, and asked
//   on the first visit the welcome would show, so not over a link that opened something, nor
//   offline. Anyone who's used the app before is never asked.
// - Settings used before then (a switch, or a sync, which brings another device's in) answers
//   it: they're left as they are.
// The answer isn't synced (js/sync.js): another device has its own, if it's ever new.
// Plain script: exports go on window. Loaded early, just after js/offline.js.
(function () {
  const KEY = 'sgbus_first_run';
  const AGAIN_KEY = 'sgbus_first_run_again';
  const ID = 'firstRunModal';

  // "ask" until asked, "done" after. Storage that can't be read or kept asks nobody.
  let state = 'done';
  try {
    state = localStorage.getItem(KEY);
    if (!state) {
      // Not the words js/i18n.js has just kept, in any language but English, before this runs:
      // they say nothing of having been here, and nobody with another language was ever asked.
      state = Object.keys(localStorage).some((k) => k.startsWith('sgbus') && k !== 'sgbus_lang_words') ? 'done' : 'ask';
      if (state === 'ask') localStorage.setItem(KEY, state);
    }
    if (!localStorage.getItem(AGAIN_KEY)) {
      localStorage.setItem(AGAIN_KEY, '1');
      const trips = JSON.parse(localStorage.getItem('sgbus_trips') || '[]');
      if (state === 'done' && !(Array.isArray(trips) && trips.length)) localStorage.setItem(KEY, state = 'ask');
    }
  } catch { state = 'done'; }

  function done() {
    state = 'done';
    try { localStorage.setItem(KEY, 'done'); } catch { /* asked again next time */ }
  }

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

  let after = null;
  let picked = null;

  // Asks, if it's to be asked, and `then` runs once it's answered: true if so, false if not.
  function ask(then) {
    if (state !== 'ask' || !document.getElementById(ID)) return false;
    after = then;
    picked = null;
    const form = document.getElementById('firstRunForm');
    form.reset();
    window.openModal(ID);
    form.querySelector('input:checked').focus({ preventScroll: true });
    return true;
  }

  // However it's put away: Start's pick, or Full.
  function closed() {
    if (state !== 'ask') return;
    if (picked === 'minimal') minimal();
    else if (picked === 'standard') standard();
    done();
    const then = after;
    after = null;
    if (then) setTimeout(then, 0);
  }

  function init() {
    const backdrop = document.getElementById(ID);
    if (!backdrop) return;
    const form = document.getElementById('firstRunForm');
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      picked = form.elements.firstRun.value;
      window.closeModal(ID);
    });
    backdrop.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') window.closeModal(ID);
    });
    backdrop.addEventListener('modalclose', closed);
    // Settings used first answers it.
    document.addEventListener('click', (e) => {
      if (state === 'ask' && e.target.closest?.('#settingsModal')) done();
    }, true);
  }

  // Its window is in index.html above the scripts, so it's there already.
  init();

  window.FirstRun = { ask };
})();
