// How crowded MRT and LRT stations are: LTA's platform crowd density now, read every 10
// minutes, and today's forecast by the half hour (api/crowd.js, api/crowd-forecast.js), each
// line's platforms at a station by that line's code ("CC6", "NE16").
//
// Three places use it:
// - Explorer's station cards (js/map-card.js): each line's crowd now, and today's forecast as a
//   strip of half hours with now marked;
// - Explorer's station dots (js/map.js): a ring in the colour of the station's busiest line;
// - Navigate's train rides (js/nav.js): the crowd now at the station each ride is boarded at,
//   and the plan's choice of where to change to the Dhoby Ghaut shuttle (js/nav-core/crowd.js),
//   which /api/nav makes with its own copy and the offline planner with this one (fresh()).
//
// Crowds change, so nothing older than KEEP_MS counts as now; offline, there's none. The
// forecast is kept for its day. Keep in step with flutter/lib/data/crowd.dart and
// telegram-bot/src/crowd.py.
// Plain script: exports go on window.
(function () {
  const FRESH_MS = 2 * 60 * 1000; // asked again after this
  const KEEP_MS = 20 * 60 * 1000; // no longer "now" after this
  const FORECAST_KEY = 'sgbus_crowd_forecast';
  const SG_MS = 8 * 3600 * 1000;
  // Ring and pill colours (js/map-engine.js, CROWD_RING; keep in step). Each pill has its word
  // too, so the colour's never all there is.
  const COLOURS = { l: '#1e9e4a', m: '#e0a100', h: '#d93025' };
  const RANK = { l: 0, m: 1, h: 2 };
  // LTA's lines, and the codes of a ride's route (js/nav-core/network.js) on each.
  const LINE_OF = { CC: 'CCL', CE: 'CCL', CG: 'CGL', DT: 'DTL', EW: 'EWL', NE: 'NEL', NS: 'NSL', BP: 'BPL', SE: 'SLRT', SW: 'SLRT', STC: 'SLRT', SK: 'SLRT', SKE: 'SLRT', SKW: 'SLRT', PE: 'PLRT', PW: 'PLRT', PTC: 'PLRT', PG: 'PLRT', PGE: 'PLRT', PGW: 'PLRT', TE: 'TEL' };
  const lineOf = (code) => LINE_OF[String(code || '').toUpperCase().replace(/\d+[A-Z]?$/, '')] || null;

  const tr = (key, en, params) => (window.I18n ? I18n.t(key, en, params) : en.replace(/\{(\w+)\}/g, (_, k) => params?.[k] ?? ''));
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ico = (n) => (window.icon ? `<span class="ico" aria-hidden="true">${window.icon(n)}</span>` : '');
  const clock = (ms) => (window.When?.clock ? When.clock(ms) : new Date(ms).toTimeString().slice(0, 5));
  const levelText = (l) => (l === 'l' ? tr('crowd.low', 'Low') : l === 'm' ? tr('crowd.moderate', 'Moderate') : l === 'h' ? tr('crowd.high', 'High') : tr('crowd.none', 'No reading'));
  const codesOf = (x) => (Array.isArray(x) ? x : String(x || '').split('/')).map((c) => String(c).trim().toUpperCase()).filter(Boolean);

  // ---------- now ----------
  let now = null; // { fetchedAt, data: { at, stations } }
  let asking = null;
  function load({ force = false } = {}) {
    if (!force && now && Date.now() - now.fetchedAt < FRESH_MS) return Promise.resolve(now.data);
    if (asking) return asking;
    asking = fetch('/api/crowd')
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((data) => {
        now = { fetchedAt: Date.now(), data };
        window.dispatchEvent(new CustomEvent('crowdchange'));
        return data;
      })
      .catch(() => fresh() && now.data)
      .finally(() => { asking = null; });
    return asking;
  }
  // The crowd levels now, { CC6: "l", ... }, if they're recent enough to go by; null if not.
  function fresh() {
    if (!now?.data?.stations) return null;
    const at = now.data.at || now.fetchedAt;
    return Date.now() - Math.max(now.fetchedAt - FRESH_MS, at) < KEEP_MS ? now.data.stations : null;
  }
  const level = (code) => fresh()?.[String(code).toUpperCase()] || null;
  // A station's busiest line now, by its codes: for its dot's ring.
  function busiest(codes) {
    let best = null;
    for (const c of codesOf(codes)) {
      const l = level(c);
      if (l && (best == null || RANK[l] > RANK[best])) best = l;
    }
    return best;
  }

  // ---------- today's forecast ----------
  const today = () => new Date(Date.now() + SG_MS).toISOString().slice(0, 10);
  function keptForecast() {
    try {
      const d = JSON.parse(localStorage.getItem(FORECAST_KEY) || 'null');
      return d?.day === today() ? d : { day: today(), stations: {} };
    } catch { return { day: today(), stations: {} }; }
  }
  // Today's forecast for these codes, { CC6: "lllm…" }: 48 half hours from midnight.
  async function forecast(codes) {
    const want = codesOf(codes).filter(lineOf);
    const kept = keptForecast();
    const missing = want.filter((c) => !kept.stations[c]);
    if (missing.length) {
      try {
        const r = await fetch(`/api/crowd-forecast?codes=${encodeURIComponent(missing.join(','))}`);
        if (r.ok) {
          const got = await r.json();
          if (got?.day === kept.day) Object.assign(kept.stations, got.stations || {});
          try { localStorage.setItem(FORECAST_KEY, JSON.stringify(kept)); } catch { /* asked again */ }
        }
      } catch { /* offline: none */ }
    }
    return Object.fromEntries(want.filter((c) => kept.stations[c]).map((c) => [c, kept.stations[c]]));
  }

  // ---------- drawn ----------
  const pill = (l) => `<span class="crowdPill${l ? ` crowd-${l}` : ''}">${esc(levelText(l))}</span>`;
  // A day's half hours as a strip, now marked, each its level's colour, with its time and
  // level for a screen reader on the whole.
  function stripHtml(slots) {
    const d = new Date(Date.now() + SG_MS);
    const nowSlot = d.getUTCHours() * 2 + (d.getUTCMinutes() >= 30 ? 1 : 0);
    // From 05:00 to 01:00, when trains run.
    const from = 10;
    const to = 50;
    const cells = [];
    for (let i = from; i < to; i++) {
      const l = slots[i % 48] || '-';
      cells.push(`<i class="crowdCell${l !== '-' ? ` crowd-${l}` : ''}${i % 48 === nowSlot ? ' now' : ''}"></i>`);
    }
    const busy = [...slots].map((l, i) => (l === 'h' ? i : -1)).filter((i) => i >= 0);
    const label = busy.length
      ? tr('crowd.forecastBusy', 'Today’s forecast: busiest around {time}', { time: `${String(Math.floor(busy[0] / 2)).padStart(2, '0')}:${busy[0] % 2 ? '30' : '00'}` })
      : tr('crowd.forecastQuiet', 'Today’s forecast: not crowded at any time');
    return `<div class="crowdStrip" role="img" aria-label="${esc(label)}">${cells.join('')}</div>` +
      `<div class="crowdTimes" aria-hidden="true"><span>05:00</span><span>12:00</span><span>19:00</span><span>01:00</span></div>`;
  }

  // An interchange's lines in rows of one reading each: LTA lists each line's crowd at a station, but
  // they're the same, now and in the forecast (Augy, 30 November 2026), so lines that match share one
  // row, all their chips on it, and only a line that differs gets a row of its own. [{ codes, level,
  // slots }], those with neither a reading nor a forecast left out. In step with the app's
  // CrowdBox, the bot's station_lines and sgbus-core.js's crowdLines.
  function groups(codes, fc) {
    const out = [];
    for (const c of codesOf(codes).filter(lineOf)) {
      const l = level(c);
      const slots = fc[c] || null;
      if (!l && !slots) continue;
      const same = out.find((g) => g.level === l && g.slots === slots);
      if (same) same.codes.push(c);
      else out.push({ codes: [c], level: l, slots });
    }
    return out;
  }

  // Explorer's station card: each line's crowd now and today's forecast. `lineStyle(code)` gives
  // a line chip's colours, as the card has them.
  async function cardHtml(codes, lineStyle) {
    await load().catch(() => null);
    const fc = await forecast(codes);
    // The station's codes are at the card's top already, so a row names its lines only when there's
    // more than one row: a line whose reading differs from the others'.
    const gs = groups(codes, fc);
    const rows = gs.map(({ codes: cs, level: l, slots }) =>
      `<div class="crowdRow">${gs.length > 1 ? `<span class="crowdLines">${cs.map((c) => `<span class="lineCode" style="${lineStyle(c)}">${esc(c)}</span>`).join('')}</span>` : ''}${pill(l)}</div>` +
      (slots ? stripHtml(slots) : '')).join('');
    if (!rows) return '';
    const at = now?.data?.at;
    return `<div class="crowdBox"><p class="crowdHead">${ico('people')} ${esc(tr('crowd.title', 'How crowded'))}</p>${rows}` +
      `<p class="mcNote">${esc(fresh() && at ? tr('crowd.note', 'LTA’s crowd levels at {time}, read every 10 minutes. The strip is today’s forecast.', { time: clock(at) }) : tr('crowd.noteForecast', 'No crowd levels now. The strip is LTA’s forecast for today.'))}</p></div>`;
  }

  // A station on a ride, its code on the ride's line: "CC10/DT26" on the CC Line is CC10.
  function codeOn(station, route) {
    const line = lineOf(route);
    return codesOf(station?.code || station).find((c) => lineOf(c) === line) || null;
  }
  // Navigate's train ride: the crowd now where it's boarded, and, getting on the Dhoby Ghaut
  // shuttle off the loop (`prev` the ride before), why there. '' with no reading.
  function legHtml(leg, prev = null) {
    const code = codeOn(leg.from, leg.route);
    const l = code && level(code);
    if (!l) return '';
    const name = String(leg.from?.name || code).trim();
    const why = leg.dhobyShuttle && prev?.mode === 'train' && prev.route === 'CC' && !prev.dhobyShuttle
      ? `<div class="legNote">${esc(tr('crowd.shuttleChange', 'Change to the Dhoby Ghaut shuttle at {stn}: the least crowded of Stadium, Nicoll Highway and Promenade now.', { stn: name }))}</div>`
      : '';
    return `<div class="legNote crowdNote">${ico('people')} ${esc(tr('crowd.atStation', 'Crowd at {stn} now:', { stn: name }))} ${pill(l)}</div>${why}`;
  }

  window.Crowd = { groups, load, fresh, level, busiest, forecast, cardHtml, legHtml, codeOn, levelText, COLOURS };
})();
