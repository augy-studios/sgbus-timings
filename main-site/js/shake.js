// Shaking the phone, on phones' browsers that tell the page how the phone moves (Android's do
// without asking; iPhones would need a prompt, so not there), and in the app (its own, in step:
// Shake in flutter/lib/features/misc/extras.dart). Two kinds, each with its own switch in
// Settings:
//
// - Shake to refresh: a firm shake refreshes the stop's timings on screen, for a hand that's
//   holding on to a pole. Four sharp swings back and forth within a second: the push of a bus
//   pulling away or braking is one way at a time, and its bumps are far softer.
// - Shake to report a bug (Augy, 3 December 2026): a violent shake, six much harder swings within
//   a second and a half, anywhere, asks "Report a bug?" first, and Continue opens Report a bug
//   (js/bug-report.js). Never straight to it.
//
// A shake is judged once the phone's been still for SETTLE_MS, so a violent one on a stop's
// timings asks about a bug report rather than refreshing them first. After either, the next
// REST_MS are left alone. Shake.feed and Shake.settle are the detector alone, for the checks.
// Plain script: exports go on window.
(function () {
  const KEY = 'sgbus_shake';
  const BUG_KEY = 'sgbus_shake_bug';
  // m/s², gravity aside: a deliberate shake goes well past HARD, a bus ride doesn't; a violent one
  // past VIOLENT, which a firm shake to refresh doesn't reach.
  const HARD = 14;
  const SWINGS = 4;
  const WITHIN_MS = 1000;
  const VIOLENT = 25;
  const VIOLENT_SWINGS = 6;
  const VIOLENT_WITHIN_MS = 1500;
  const SETTLE_MS = 400;
  const REST_MS = 4000;

  const $ = (sel) => document.querySelector(sel);

  // A phone's browser that may say how it moves. Whether it does is known only from a reading
  // (init): Chrome now has DeviceMotionEvent.requestPermission too, as Safari has, but sends its
  // readings without being asked, where an iPhone sends none until asked, which this never does.
  const supported = () => 'DeviceMotionEvent' in window && matchMedia('(pointer: coarse)').matches;

  const on = (key) => {
    try { return localStorage.getItem(key) !== 'off'; } catch { return true; }
  };

  // ---------- the detector ----------

  let swings = [];
  let wild = [];
  let firm = false;
  let violent = false;
  let lastSign = 0;
  let restUntil = 0;
  let settleTimer = null;

  // One reading of how the phone's moving, gravity aside (m/s²), at `now`.
  function feed(x, y, z, now = Date.now()) {
    // The axis it's swinging along most.
    const axis = [x, y, z].reduce((m, v) => (Math.abs(v) > Math.abs(m) ? v : m), 0);
    if (Math.abs(axis) < HARD) return;
    const sign = Math.sign(axis);
    if (sign === lastSign) return;
    lastSign = sign;
    if (now < restUntil) return;
    swings = swings.filter((t) => now - t < WITHIN_MS);
    swings.push(now);
    if (swings.length >= SWINGS) firm = true;
    if (Math.abs(axis) >= VIOLENT) {
      wild = wild.filter((t) => now - t < VIOLENT_WITHIN_MS);
      wild.push(now);
      if (wild.length >= VIOLENT_SWINGS) violent = true;
    }
    if (firm || violent) {
      clearTimeout(settleTimer);
      settleTimer = setTimeout(() => shaken(settle(now + SETTLE_MS)), SETTLE_MS);
    }
  }

  // The shake just over, at `now`: 'bug' (violent, with its switch on), 'refresh' (firm), or null.
  function settle(now = Date.now()) {
    const kind = violent && on(BUG_KEY) ? 'bug' : firm || violent ? 'refresh' : null;
    swings = [];
    wild = [];
    firm = false;
    violent = false;
    if (kind) restUntil = now + REST_MS;
    return kind;
  }

  // ---------- what a shake does ----------

  function shaken(kind) {
    if (!kind || document.visibilityState !== 'visible') return;
    if (kind === 'bug') return askBug();
    if (!on(KEY)) return;
    // The timings on screen, with nothing open over them.
    if ($('#resultCard').hidden || document.body.classList.contains('modal-open')) return;
    if (typeof refreshStop !== 'function') return;
    navigator.vibrate?.(30);
    refreshStop();
  }

  // "Report a bug?", unless a window's open already (Report a bug's own among them), a tour's
  // going or the first open's choice is up.
  function askBug() {
    if (!window.BugReport || document.body.classList.contains('modal-open') || document.body.classList.contains('touring')) return;
    try { if (localStorage.getItem('sgbus_first_run') === 'ask') return; } catch { /* asked anyway */ }
    if (window.Setup?.active()) return; // nor over setup's pages
    navigator.vibrate?.([40, 60, 40]);
    window.openModal('shakeBugModal');
    setTimeout(() => $('#shakeBugGo')?.focus(), 50);
  }

  // ---------- Settings ----------

  function syncSetting() {
    for (const [attr, key] of [['shake', KEY], ['shakeBug', BUG_KEY]]) {
      document.querySelectorAll(`[data-${attr === 'shake' ? 'shake' : 'shake-bug'}]`).forEach((btn) => {
        const pressed = (btn.dataset[attr] === 'on') === on(key);
        btn.classList.toggle('active', pressed);
        btn.setAttribute('aria-pressed', String(pressed));
      });
    }
  }

  function init() {
    $('#shakeBugClose')?.addEventListener('click', () => window.closeModal('shakeBugModal'));
    $('#shakeBugGo')?.addEventListener('click', () => {
      window.closeModal('shakeBugModal');
      setTimeout(() => window.BugReport?.open(), 250);
    });
    if (!supported()) return;
    syncSetting();
    for (const [attr, key] of [['shake', KEY], ['shake-bug', BUG_KEY]]) {
      document.querySelectorAll(`[data-${attr}]`).forEach((btn) => btn.addEventListener('click', () => {
        const value = btn.getAttribute(`data-${attr}`);
        try { localStorage.setItem(key, value === 'on' ? 'on' : 'off'); } catch { /* this visit only */ }
        syncSetting();
      }));
    }
    // The settings show once the phone's said how it moves at all.
    let felt = false;
    window.addEventListener('devicemotion', (e) => {
      const a = e.acceleration;
      if (!a || a.x == null) return;
      if (!felt) {
        felt = true;
        $('#shakeSetting').hidden = false;
        $('#shakeBugSetting').hidden = false;
      }
      feed(a.x, a.y, a.z);
    });
  }

  init();
  window.Shake = { feed, settle, KEY, BUG_KEY, HARD, VIOLENT, SETTLE_MS };
})();
