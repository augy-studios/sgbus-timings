// Bus stops being skipped now: LTA's bus messages say which buses are diverted and which stops they
// miss. The server reads them (busSkips, api/_push/alerts.js) and /api/service-alerts gives them as
// `skips`, [{ text, services, stops }]. See docs/skipped-stops-spec.md.
//
// Five places use it:
// - Explorer's dots (js/map.js): a no-entry sign on each stop some bus is skipping;
// - Explorer's stop cards (js/map-card.js): which buses, over its pills, those marked too;
// - a stop's timings (script.js, renderStopAside): the same, with LTA's message;
// - the Service Alerts card (js/alerts.js): Show in Explorer under each message with stops;
// - a trip (js/trip.js, skipWord): a bus skipping where you get on or off, with another way.
//
// Navigate has none of its own: /api/nav leaves the skipped stops out (api/_nav/skips.js). Offline,
// nothing: an old list could send someone past a stop that's served again. Keep in step with
// flutter/lib/data/skips.dart.
// Plain script: exports go on window.
(function () {
  const FRESH_MS = 2 * 60 * 1000;
  const KEEP_MS = 30 * 60 * 1000;
  const tr = (key, en, params) => (window.I18n ? I18n.t(key, en, params) : en.replace(/\{(\w+)\}/g, (_, k) => params?.[k] ?? ''));
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ico = (n) => (window.icon ? `<span class="ico" aria-hidden="true">${window.icon(n)}</span>` : '');
  const upper = (s) => String(s ?? '').toUpperCase();

  let had = null; // { fetchedAt, skips }
  let asking = null;
  function load({ force = false } = {}) {
    if (!force && had && Date.now() - had.fetchedAt < FRESH_MS) return Promise.resolve(list());
    if (asking) return asking;
    asking = fetch('/api/service-alerts', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((data) => { take(data?.skips); return list(); })
      .catch(() => list())
      .finally(() => { asking = null; });
    return asking;
  }
  // A list from elsewhere (js/alerts.js asks /api/service-alerts too), as fresh as ours. Anything
  // else (LTA down, a server from before this) leaves what's here.
  function take(skips) {
    if (!Array.isArray(skips)) return;
    const changed = JSON.stringify(skips) !== JSON.stringify(list());
    had = { fetchedAt: Date.now(), skips };
    if (changed) window.dispatchEvent(new CustomEvent('skipschange'));
  }
  // Every message with stops skipped now, or null when there's no recent list.
  const list = () => (had && Date.now() - had.fetchedAt < KEEP_MS ? had.skips : null);

  // The buses skipping a stop now, in order: those that call there, as a message lists its buses and
  // its stops together. All of the message's if none is known to.
  function at(code) {
    const said = [...new Set((list() || []).filter((s) => s.stops.includes(String(code))).flatMap((s) => s.services))];
    if (!said.length || !window.BusNet?.isReady()) return said;
    const here = new Set(BusNet.servicesAtStop(code).map(upper));
    const some = said.filter((s) => here.has(upper(s)));
    return some.length ? some : said;
  }
  // Whether `service` is skipping any of these stops now.
  const hit = (service, ...codes) => (list() || []).some((s) => s.services.some((x) => upper(x) === upper(service)) && codes.some((c) => c && s.stops.includes(String(c))));

  const sentence = (services) => (services.length === 1
    ? tr('alerts.skipsOne', '{list} skips this stop', { list: services[0] })
    : tr('alerts.skipsMany', '{list} skip this stop', { list: services.join(', ') }));
  // LTA's message without the time it starts with, "30/12/2026 18:45-".
  const said = (text) => String(text || '').replace(/^\s*\d{1,2}\/\d{1,2}\/\d{4}\s+\d{1,2}:\d{2}\s*[-–]?\s*/, '');

  // Explorer's stop card. '' with none, or no list.
  function cardHtml(code) {
    const services = at(code);
    if (!services.length) return '';
    return `<div class="skipsBox"><p class="skipsHead">${ico('alert')} <span><strong>${esc(tr('skips.now', 'Now:'))}</strong> ${esc(sentence(services))}.</span></p>` +
      `<p class="mcNote">${esc(tr('skips.note', 'Diverted, says LTA. Board at another stop.'))}</p></div>`;
  }
  // A stop's notes for its timings, as Alerts.stopNotes: [{ html }].
  function stopNotes(code) {
    const services = at(code);
    if (!services.length) return [];
    const why = (list() || []).filter((s) => s.stops.includes(String(code))).map((s) => said(s.text)).join(' ');
    return [{ html: `<p class="stopAsideNote skipNote">${ico('alert')} <span><strong>${esc(tr('skips.now', 'Now:'))}</strong> ${esc(sentence(services))}. ${esc(why)}</span></p>` }];
  }

  window.Skips = { load, take, list, at, hit, cardHtml, stopNotes };
})();
