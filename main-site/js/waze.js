// Driving: "Drive with Waze?" first (Augy, 3 December 2026), from Navigate's Drive there
// (js/nav.js) and a trip's I'm driving (js/trip.js, goBy). Open Waze opens Waze's directions to the
// place, in its app where it's installed and its website otherwise; Stay here carries on in SG Bus
// Timings as before. Only for driving: walking and cycling never ask. In step with the app's
// askWaze (flutter/lib/widgets/waze.dart).
//
// Waze.ask({ lat, lng, label }) answers a Promise: 'waze' (opened), 'stay', or null (closed).
// Waze.url(lat, lng) is the link. Plain script: exports go on window.
(function () {
  const $ = (id) => document.getElementById(id);
  let answer = null;

  const url = (lat, lng) => `https://waze.com/ul?ll=${lat},${lng}&navigate=yes`;

  function done(value) {
    const resolve = answer;
    answer = null;
    window.closeModal('wazeModal');
    resolve?.(value);
  }

  function ask(place) {
    if (!place || place.lat == null || place.lng == null || !$('wazeModal')) return Promise.resolve('stay');
    if (answer) answer(null);
    $('wazeText').textContent = I18n.t('waze.text', 'Waze can take you to {place}, with live traffic. Or carry on here in SG Bus Timings.', { place: place.label || I18n.t('map.here', 'here') });
    $('wazeGo').href = url(place.lat, place.lng);
    window.openModal('wazeModal');
    setTimeout(() => $('wazeGo').focus(), 50);
    return new Promise((resolve) => { answer = resolve; });
  }

  function init() {
    if (!$('wazeModal')) return;
    // The link opens Waze itself (a new tab), and answers 'waze'.
    $('wazeGo').addEventListener('click', () => done('waze'));
    $('wazeStay').addEventListener('click', () => done('stay'));
    $('wazeModal').addEventListener('modalclose', () => {
      const resolve = answer;
      answer = null;
      resolve?.(null);
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
  window.Waze = { ask, url };
})();
