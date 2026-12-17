// A reminder, once, that Your trips can make a picture of your stats to share (Augy, 2 December
// 2026): a window with Close and Bring me there, the first time the app opens with a trip in Your
// trips and that page on. Bring me there is a guide (js/tour.js, guide): the Your trips button in
// the Edge Tray, then Your trips opened at Share my stats, whose button makes the picture
// (js/history.js, data-stats-share).
//
// Never over anything else (first open's choice, a tour, a window, a trip, the live map), so it's
// tried every TRY_MS until it's quiet, as js/gta6.js's windows are, and not in the visit one of
// those shows. Kept as offered under KEY, on this device. In step with ShareTip in flutter/lib/features/misc/extras.dart.
// Plain script: exports go on window.
(function () {
  const KEY = 'sgbus_share_tip';
  const WAIT_MS = 4000;
  const TRY_MS = 3000;

  const get = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
  const put = (k, v) => { try { localStorage.setItem(k, v); } catch { /* this visit only */ } };
  const $ = (id) => document.getElementById(id);

  let offeredNow = false;
  const due = () => !get(KEY) && (window.TripHistory?.list() || []).length > 0 && !!window.MainScreen?.shows('trips');

  function quiet() {
    // Nor over setup's pages, Set up the app again's included, once the first run's done.
    if (get('sgbus_first_run') === 'ask' || window.Setup?.active()) return false;
    if (window.Trip?.active() || window.LiveMap?.isOpen()) return false;
    if (document.body.classList.contains('touring') || document.body.classList.contains('modal-open')) return false;
    return document.visibilityState === 'visible';
  }

  function offer() {
    if (!quiet() || window.EventColours?.offeredNow() || window.Recap?.offeredNow()) return false;
    offeredNow = true;
    put(KEY, String(Date.now()));
    window.openModal('shareTipModal');
    return true;
  }

  // The guide: the Your trips button, then the page at Share my stats, whose button makes it.
  function bringMeThere() {
    window.closeModal('shareTipModal');
    setTimeout(() => window.Tour?.guide([
      { el: '#tripsBtn', text: () => I18n.t('shareTip.step1', 'Your trips are here, in the Edge Tray.') },
      {
        el: '#tripsBody [data-stats-share]',
        before: () => window.MainScreen?.open('trips'),
        text: () => I18n.t('shareTip.step2', 'At the bottom of Your trips, Share my stats makes a picture of your stats to share or save.'),
        label: () => I18n.t('history.shareStats', 'Share my stats'),
        act: () => $('tripsBody').querySelector('[data-stats-share]')?.click(),
      },
    ]), 300);
  }

  function init() {
    if (!$('shareTipModal')) return;
    $('shareTipGo').addEventListener('click', bringMeThere);
    $('shareTipClose').addEventListener('click', () => window.closeModal('shareTipModal'));
    if (!due()) return;
    setTimeout(() => {
      if (!due() || offer()) return;
      const timer = setInterval(() => {
        if (!due() || offer()) clearInterval(timer);
      }, TRY_MS);
    }, WAIT_MS);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
  window.ShareTip = { KEY, due, bringMeThere, offeredNow: () => offeredNow };
})();
