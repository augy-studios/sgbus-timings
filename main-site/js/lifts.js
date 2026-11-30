// Lifts out of service at MRT and LRT stations, from LTA's FacilitiesMaintenance (api/lifts.js):
// each lift's station codes, its ID and the part of the station it serves.
//
// Four places use it:
// - Explorer's station cards (js/map-card.js): Lifts out of service, each with what it serves;
// - Explorer's dots (js/map.js): a badge on each station with one out;
// - Navigate's train rides (js/nav.js): a warning where a ride is boarded, changed at or left;
// - the Service Alerts card (js/alerts.js): every station's, from /api/service-alerts.
//
// It only warns: ways are planned as ever (Augy, 29 November 2026). Offline, nothing: an old list
// could send someone to a lift that's been fixed, or past one that's broken. Keep in step with
// flutter/lib/data/lifts.dart and telegram-bot/src/lifts.py.
// Plain script: exports go on window.
(function () {
  const FRESH_MS = 2 * 60 * 1000;
  const KEEP_MS = 30 * 60 * 1000;
  const tr = (key, en, params) => (window.I18n ? I18n.t(key, en, params) : en.replace(/\{(\w+)\}/g, (_, k) => params?.[k] ?? ''));
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ico = (n) => (window.icon ? `<span class="ico" aria-hidden="true">${window.icon(n)}</span>` : '');
  const codesOf = (x) => (Array.isArray(x) ? x : String(x || '').split('/')).map((c) => String(c).trim().toUpperCase()).filter(Boolean);

  let had = null; // { fetchedAt, data: { at, lifts } }
  let asking = null;
  function load({ force = false } = {}) {
    if (!force && had && Date.now() - had.fetchedAt < FRESH_MS) return Promise.resolve(had.data);
    if (asking) return asking;
    asking = fetch('/api/lifts')
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((data) => { take(data?.lifts); return had.data; })
      .catch(() => list() && had.data)
      .finally(() => { asking = null; });
    return asking;
  }
  // A list from elsewhere (the Service Alerts card's /api/service-alerts), as fresh as ours.
  function take(lifts) {
    if (!Array.isArray(lifts)) return;
    had = { fetchedAt: Date.now(), data: { at: Date.now(), lifts } };
    window.dispatchEvent(new CustomEvent('liftschange'));
  }
  // Every lift out now, or null when there's no recent list.
  const list = () => (had && Date.now() - had.fetchedAt < KEEP_MS ? had.data.lifts : null);
  // The lifts out at a station, by its codes ("NS24/NE6/CC1").
  function at(codes) {
    const want = new Set(codesOf(codes));
    return (list() || []).filter((l) => l.codes.some((c) => want.has(c)));
  }
  const what = (l) => l.desc || tr('lifts.aLift', 'A lift');
  const liftText = (l) => (l.id ? tr('lifts.withId', '{what} (lift {id})', { what: what(l), id: l.id }) : what(l));

  // Explorer's station card. '' with none out, or no list.
  function cardHtml(codes) {
    const out = at(codes);
    if (!out.length) return '';
    return `<div class="liftsBox"><p class="liftsHead">${ico('lift')} ${esc(out.length === 1 ? tr('lifts.oneOut', '1 lift out of service') : tr('lifts.manyOut', '{n} lifts out of service', { n: out.length }))}</p>` +
      `<ul class="liftsList">${out.map((l) => `<li>${esc(liftText(l))}</li>`).join('')}</ul>` +
      `<p class="mcNote">${esc(tr('lifts.note', 'From LTA. Use another exit or the station’s other lifts, or ask the station staff.'))}</p></div>`;
  }

  // Navigate's train ride: a warning for each station it's boarded or left at with a lift out.
  // `prev` is the ride before: a change between two trains is said once, on the first.
  function legHtml(leg, prev = null) {
    const stations = [];
    const changedHere = prev?.mode === 'train' && prev.to?.code === leg.from?.code;
    if (!changedHere) stations.push(leg.from);
    stations.push(leg.to);
    return stations.map((s) => {
      const out = s?.code ? at(s.code) : [];
      if (!out.length) return '';
      const name = String(s.name || '').trim();
      return `<div class="legNote legWarn liftNote">${ico('lift')} ${esc(tr('lifts.atStation', 'Lift out of service at {stn}: {lifts}.', { stn: name, lifts: out.map(liftText).join('; ') }))}</div>`;
    }).join('');
  }

  // The Service Alerts card's section: every station's, with a filter past a few.
  function alertsHtml(lifts) {
    let html = `<h3 class="alertsHead">${ico('lift')} ${esc(tr('lifts.title', 'Station lifts'))}</h3>`;
    if (!Array.isArray(lifts)) return html + `<p class="alertsLine">${esc(tr('lifts.failed', 'Couldn’t reach LTA for lift maintenance.'))}</p>`;
    take(lifts);
    if (!lifts.length) return html + `<p class="alertsLine"><span class="statusDot ok" aria-hidden="true"></span>${esc(tr('lifts.allOk', 'Every station lift is working.'))}</p>`;
    html += `<p class="alertsLine"><span class="statusDot warn" aria-hidden="true"></span>${esc(lifts.length === 1 ? tr('lifts.oneOut', '1 lift out of service') : tr('lifts.manyOut', '{n} lifts out of service', { n: lifts.length }))}</p>`;
    // Past five, a field to filter them by station or code: the site's input, a magnifier in it,
    // its own clear button, and how many it shows, read out as it changes.
    if (lifts.length > 5) {
      html += `<div class="liftsFind">${ico('search')}` +
        `<input class="input liftsFilter" type="search" autocomplete="off" spellcheck="false" enterkeyhint="search" aria-label="${esc(tr('lifts.filter', 'Filter by station'))}" placeholder="${esc(tr('lifts.filter', 'Filter by station'))}">` +
        `<button type="button" class="liftsFindClear" aria-label="${esc(tr('places.clear', 'Clear'))}" hidden>${window.icon ? window.icon('close') : '×'}</button></div>` +
        `<p class="liftsShown" aria-live="polite"></p>`;
    }
    return html + `<ul class="alertsList liftsAll">${lifts.map((l) => `<li data-lift-find="${esc(`${l.station} ${l.codes.join(' ')}`.toLowerCase())}"><strong>${esc(l.station)}</strong> <span class="liftCodes">${esc(l.codes.join(' '))}</span>: ${esc(liftText(l))}</li>`).join('')}</ul>`;
  }
  // The filter: the lifts whose station or code has what's typed, and how many that is.
  function filter(field) {
    const box = field.closest('.liftsFind');
    const q = field.value.trim().toLowerCase();
    const rows = [...(box.parentElement.querySelector('.liftsAll')?.querySelectorAll('[data-lift-find]') || [])];
    let shown = 0;
    for (const li of rows) {
      li.hidden = !!q && !li.dataset.liftFind.includes(q);
      if (!li.hidden) shown++;
    }
    box.querySelector('.liftsFindClear').hidden = !field.value;
    const note = box.nextElementSibling;
    if (note?.classList.contains('liftsShown')) {
      note.textContent = !q ? ''
        : shown ? tr('lifts.shown', 'Showing {n} of {total}', { n: shown, total: rows.length })
        : tr('lifts.noMatch', 'No station matches “{q}”.', { q: field.value.trim() });
    }
  }
  document.addEventListener('input', (e) => { if (e.target.matches?.('.liftsFilter')) filter(e.target); });
  document.addEventListener('click', (e) => {
    const clear = e.target.closest?.('.liftsFindClear');
    if (!clear) return;
    const field = clear.parentElement.querySelector('.liftsFilter');
    field.value = '';
    filter(field);
    field.focus();
  });
  // Escape clears it first, before anything else closes.
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !e.target.matches?.('.liftsFilter') || !e.target.value) return;
    e.preventDefault();
    e.stopPropagation();
    e.target.value = '';
    filter(e.target);
  }, true);

  window.Lifts = { load, take, list, at, cardHtml, legHtml, alertsHtml };
})();
