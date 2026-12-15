// Your trips, as Citymapper's Go Trips: every trip taken with the Get Off Alert (js/trip.js),
// newest first and grouped by week, then the stats over all of them: Trip Mix, the time spent
// walking, waiting and riding, and Trip Modes, the share of rides taken with each operator.
//
// A trip is kept once at least one ride on it was taken; one ended before the first bus or
// train came leaves nothing. trip.js hands over the trip as it stands at each step (record),
// and the rides and their times are worked out here:
//
//   waiting  from the leg's start to boarding, when the fixes showed you board (less the walk
//            to the first stop, on the first leg); otherwise the plan's wait.
//   riding   from boarding to getting off, when both were seen; a train from the leg's start
//            to its end less the plan's wait, when neither was the clock's (js/trip.js,
//            startBy and endBy: underground, a change of line is when the plan has you there)
//            and it's near the plan, as trains keep to time; otherwise the plan's ride time, or
//            the share of it covered on a ride the trip ended partway along.
//   walking  always the plan's walks, before the first ride and after each one finished.
//
// A measured time far off the plan (a trip started well before leaving, a bar left running
// after getting off) goes by the plan instead. Kept in this browser only, up to MAX_TRIPS,
// and offered to favourites sync (js/sync.js) as the "Trips" kind.
//
// Loaded before script.js and uses its helpers ($, escapeHtml, ico, ...), so nothing here
// draws until the panel opens. Plain script: exports go on window.
(function () {
  const KEY = 'sgbus_trips';
  const MAX_TRIPS = 1000;
  // Trips shown before All trips.
  const RECENT = 5;
  // A waited time over this was the trip started early, not a wait.
  const MAX_WAIT_MIN = 60;
  // A measured ride outside this share of the plan's (plus a little) wasn't the ride.
  const RIDE_MIN_SHARE = 0.3;
  const RIDE_MAX_SHARE = 3;
  // A train's, which runs to time: outside this, the leg's span took in more than the ride (a
  // change it never saw, Next tapped late).
  const TRAIN_MIN_SHARE = 0.5;
  const TRAIN_MAX_SHARE = 1.5;
  const TRAIN_EXTRA_MIN = 5;
  // An end this near a saved place is named after it: "To Home".
  const NEAR_PLACE_M = 150;

  const OPERATORS = { SBST: 'SBS Transit', SMRT: 'SMRT', TTS: 'Tower Transit', GAS: 'Go-Ahead Singapore' };
  const SG_OFFSET_MS = 8 * 3600 * 1000;
  const DAY_MS = 24 * 3600 * 1000;

  const LOCALE = I18n.lang() === 'en' ? 'en-GB' : I18n.lang();
  const dayFmt = new Intl.DateTimeFormat(LOCALE, { timeZone: 'Asia/Singapore', weekday: 'short', day: 'numeric', month: 'short' });
  const shortFmt = new Intl.DateTimeFormat(LOCALE, { timeZone: 'Asia/Singapore', day: 'numeric', month: 'short', year: 'numeric' });
  const tripsText = (n) => (n === 1 ? I18n.t('history.oneTrip', '1 trip') : I18n.t('history.trips', '{n} trips', { n }));
  const ridesText = (n) => (n === 1 ? I18n.t('history.oneRide', '1 ride') : I18n.t('history.rides', '{n} rides', { n }));
  const day = (ms) => dayFmt.format(ms).replace(',', '');

  // ---------- storage ----------

  function load() {
    try {
      const v = JSON.parse(localStorage.getItem(KEY) || '[]');
      return Array.isArray(v) ? v : [];
    } catch {
      return [];
    }
  }

  function store(trips) {
    trips.sort((a, b) => b.startedAt - a.startedAt);
    try {
      localStorage.setItem(KEY, JSON.stringify(trips.slice(0, MAX_TRIPS)));
    } catch (err) {
      console.warn("couldn't save Your trips:", err);
    }
    if (!$('#tripsSection').hidden) render();
  }

  // ---------- a trip from trip.js ----------

  const minutes = (ms) => ms / 60000;
  const point = (p) => (Array.isArray(p) ? { lat: p[0], lng: p[1] } : null);

  function operatorOf(service) {
    try {
      return window.BusNet?.isReady?.() ? BusNet.serviceInfo(service)?.op || '' : '';
    } catch {
      return '';
    }
  }

  // The rides taken on a trip as trip.js has it, each with its times, or null with none.
  function fromSnapshot(s) {
    const legs = [];
    let walkMin = 0;
    let endedAt = s.startedAt;

    s.legs.forEach((leg, i) => {
      const t = s.times?.[i] || {};
      const current = i === s.leg;
      const done = i < s.leg || (current && !!s.arrived);
      const taken = done || (current && (s.boarded || s.at > 0 || (s.pos || 0) >= 0.5));
      if (!taken) return;
      // A walk (to the first ride, between two, or to the end) is walking time, not a ride:
      // as long as it took, once it's done and that's believable, or else as planned.
      // A way gone by bike or car instead (js/trip.js's footLeg) isn't walking, nor a ride here.
      if (leg.kind === 'walk' && (leg.cycle || leg.drive)) {
        endedAt = Math.max(endedAt, t.end || 0, t.start || 0);
        return;
      }
      if (leg.kind === 'walk') {
        const plan = leg.minutes || 0;
        const took = done && t.start && t.end ? minutes(t.end - t.start) : null;
        walkMin += took != null && took >= 0 && took <= plan * 3 + 10 ? took : plan * (done ? 1 : Math.min(1, s.pos || s.at || 0));
        endedAt = Math.max(endedAt, t.end || 0, t.start || 0);
        return;
      }
      const last = Math.max(1, leg.points.length - 1);
      const planRide = leg.minutes || 0;
      const planWait = leg.wait || (leg.kind === 'bus' ? When.BUS_WAIT_MIN : 0);

      let waitMin = planWait;
      let waitMeasured = false;
      if (t.gps && t.board && t.start) {
        const w = minutes(t.board - t.start) - (i === 0 ? s.walkBefore || 0 : 0);
        if (w <= MAX_WAIT_MIN) {
          waitMin = Math.max(0, w);
          waitMeasured = true;
        }
      }

      const share = done ? 1 : Math.min(1, Math.max(s.at || 0, s.pos || 0) / last);
      let rideMin = planRide * share;
      let rideMeasured = false;
      let measured = null;
      const train = leg.kind === 'train' && !(t.gps && t.board);
      if (t.gps && t.board && t.end) measured = minutes(t.end - t.board);
      else if (leg.kind === 'train' && t.start && t.end && t.startBy !== 'clock' && t.endBy !== 'clock') measured = minutes(t.end - t.start) - planWait;
      const plan = planRide * share;
      const believable = train
        ? measured >= plan * TRAIN_MIN_SHARE && measured <= plan * TRAIN_MAX_SHARE + TRAIN_EXTRA_MIN
        : !done || (measured >= plan * RIDE_MIN_SHARE && measured <= plan * RIDE_MAX_SHARE + 10);
      if (measured != null && measured >= 0 && believable) {
        rideMin = measured;
        rideMeasured = true;
      }

      if (i === 0) walkMin += s.walkBefore || 0;
      if (done) walkMin += leg.walkAfter || 0;
      endedAt = Math.max(endedAt, t.end || 0, t.board || 0, t.start || 0);

      legs.push({
        kind: leg.kind === 'train' ? 'train' : 'bus',
        route: leg.kind === 'train' ? leg.route || leg.label.replace(/ (Line|LRT)$/, '') : leg.service || leg.label.replace(/^Bus /, ''),
        ...(leg.kind === 'train' ? { color: leg.color || '', lrt: !!leg.lrt } : { op: operatorOf(leg.service) }),
        from: leg.names?.[0] || '',
        to: leg.to || '',
        waitMin: Math.round(waitMin * 10) / 10,
        rideMin: Math.round(rideMin * 10) / 10,
        waitMeasured,
        rideMeasured,
        done,
      });
    });
    if (!legs.length) return null;

    const first = s.legs[0];
    const final = s.legs[s.legs.length - 1];
    // "Your location" means nothing once you've left it: named after the first stop instead.
    let from = s.from || { label: first.names?.[0] || I18n.t('nav.start', 'Start'), ...point(first.points[0]) };
    if (typeof isHereLabel === 'function' ? isHereLabel(from.label) : from.label === 'Your location') from = { ...from, label: first.names?.[0] ? I18n.t('history.near', 'Near {stop}', { stop: first.names[0] }) : I18n.t('history.whereStarted', 'Where you started') };
    const to = s.to || { label: final.to, ...point(final.points[final.points.length - 1]) };

    return {
      id: s.tripId,
      startedAt: s.startedAt,
      endedAt,
      title: s.title || '',
      from: { label: from.label, lat: from.lat, lng: from.lng },
      to: { label: to.label, lat: to.lat, lng: to.lng },
      arrived: !!s.arrived,
      walkMin: Math.round(walkMin * 10) / 10,
      legs,
    };
  }

  // From trip.js, at each step of a trip: kept, replacing what was kept of it before, or, with
  // no ride taken yet, nothing (and anything kept of it dropped).
  function record(snapshot) {
    const kept = fromSnapshot(snapshot);
    const before = load();
    const trips = before.filter((t) => t.id !== snapshot.tripId);
    if (!kept && trips.length === before.length) return;
    if (kept) trips.push(kept);
    store(trips);
  }

  function remove(id) {
    store(load().filter((t) => t.id !== id));
  }

  // ---------- sync (js/sync.js) ----------

  const isPoint = (p) => p && Number.isFinite(p.lat) && Number.isFinite(p.lng) && p.lat > 1.15 && p.lat < 1.62 && p.lng > 103.55 && p.lng < 104.1;
  const text = (v, max = 120) => (typeof v === 'string' ? v.slice(0, max) : '');
  const num = (v, max) => (Number.isFinite(v) && v >= 0 ? Math.min(v, max) : 0);

  // A trip from another device, checked field by field, or null.
  function clean(raw) {
    if (!raw || typeof raw !== 'object' || typeof raw.id !== 'string' || !/^[\w-]{8,64}$/.test(raw.id)) return null;
    if (!Number.isFinite(raw.startedAt) || !isPoint(raw.from) || !isPoint(raw.to) || !Array.isArray(raw.legs) || !raw.legs.length) return null;
    const legs = raw.legs.slice(0, 20).filter((l) => l && (l.kind === 'bus' || l.kind === 'train')).map((l) => ({
      kind: l.kind,
      route: text(l.route, 12),
      ...(l.kind === 'train'
        ? { color: /^#[0-9a-f]{3,8}$/i.test(l.color || '') ? l.color : '', lrt: !!l.lrt }
        : { op: text(l.op, 8) }),
      from: text(l.from),
      to: text(l.to),
      waitMin: num(l.waitMin, 600),
      rideMin: num(l.rideMin, 600),
      waitMeasured: !!l.waitMeasured,
      rideMeasured: !!l.rideMeasured,
      done: !!l.done,
    }));
    if (!legs.length) return null;
    return {
      id: raw.id,
      startedAt: raw.startedAt,
      endedAt: Number.isFinite(raw.endedAt) ? raw.endedAt : raw.startedAt,
      title: text(raw.title),
      from: { label: text(raw.from.label) || I18n.t('nav.start', 'Start'), lat: raw.from.lat, lng: raw.from.lng },
      to: { label: text(raw.to.label) || I18n.t('nav.end', 'End'), lat: raw.to.lat, lng: raw.to.lng },
      arrived: !!raw.arrived,
      walkMin: num(raw.walkMin, 600),
      legs,
    };
  }

  // Adds the trips this device doesn't have, and says how many that was. Never replaces one.
  function merge(trips) {
    const have = load();
    const ids = new Set(have.map((t) => t.id));
    const added = trips.filter((t) => !ids.has(t.id));
    if (added.length) store([...have, ...added]);
    return added.length;
  }

  // ---------- how a trip reads ----------

  function chip(leg) {
    if (leg.kind === 'bus') return `<span class="busChip">${ico('bus')} ${escapeHtml(leg.route)}</span>`;
    const dot = leg.color ? `<span class="lineDot" style="--line:${escapeHtml(leg.color)}"></span>` : '';
    return `<span class="busChip lineChip">${dot}${escapeHtml(leg.route)}</span>`;
  }

  const chips = (trip) => trip.legs.map(chip).join('<span class="tripDot" aria-hidden="true">&middot;</span>');

  // Where a trip went, by a saved place's name when it ended at one.
  function toName(trip) {
    return window.Places?.nameNear(trip.to, NEAR_PLACE_M) || trip.to.label;
  }

  function duration(min) {
    const m = Math.round(min);
    if (m < 60) return I18n.t('time.min', '{m} min', { m });
    const h = Math.round(m / 60);
    return h === 1 ? I18n.t('history.oneHour', '1 hour') : I18n.t('history.hours', '{h} hours', { h });
  }

  const planned = (measured) => (measured ? '' : ` <span class="tripPlanned">${escapeHtml(I18n.t('history.planned', '(planned)'))}</span>`);

  function details(trip) {
    const legs = trip.legs.map((l) =>
      `<li class="tripLeg">${chip(l)}<div>` +
      `<p>${escapeHtml(l.from ? I18n.t('planner.fromTo', '{from} to {to}', { from: l.from, to: l.to }) : I18n.t('trip.to', 'To {to}', { to: l.to }))}${l.done ? '' : ` <span class="tripPlanned">${escapeHtml(I18n.t('history.partway', '(ended partway)'))}</span>`}</p>` +
      `<p class="tripTimes">${escapeHtml(I18n.t('history.waited', 'Waited {d}', { d: duration(l.waitMin) }))}${planned(l.waitMeasured)} &middot; ${escapeHtml(I18n.t('history.rode', 'Rode {d}', { d: duration(l.rideMin) }))}${planned(l.rideMeasured)}</p>` +
      `</div></li>`
    ).join('');
    const total = trip.walkMin + trip.legs.reduce((sum, l) => sum + l.waitMin + l.rideMin, 0);
    return `<div class="tripDetails">` +
      `<ol class="tripLegs">${legs}</ol>` +
      (trip.walkMin ? `<p class="tripTimes">${ico('walk')} ${escapeHtml(I18n.t('history.walked', 'Walked {d}', { d: duration(trip.walkMin) }))}${planned(false)}</p>` : '') +
      `<p class="tripTimes">${escapeHtml(trip.arrived ? I18n.t('history.inAll', 'About {d} in all, from {time}.', { d: duration(total), time: When.clock(trip.startedAt) }) : I18n.t('history.inAllEnded', 'About {d} in all, from {time}. Ended before getting there.', { d: duration(total), time: When.clock(trip.startedAt) }))}</p>` +
      `<div class="tripActions">` +
      `<button type="button" class="iconBtn" data-trip-act="plan" data-trip="${escapeHtml(trip.id)}">${ico('navigate')} ${escapeHtml(I18n.t('history.planAgain', 'Plan again'))}</button>` +
      `<button type="button" class="iconBtn" data-trip-act="share" data-trip="${escapeHtml(trip.id)}">${ico('share')} ${escapeHtml(I18n.t('history.share', 'Share'))}</button>` +
      `<button type="button" class="iconBtn" data-trip-act="delete" data-trip="${escapeHtml(trip.id)}">${ico('trash')} ${escapeHtml(I18n.t('history.delete', 'Delete'))}</button>` +
      `</div></div>`;
  }

  function row(trip) {
    const open = openId === trip.id;
    return `<div class="tripRow${open ? ' open' : ''}">` +
      `<button type="button" class="tripRowMain" data-trip-open="${escapeHtml(trip.id)}" aria-expanded="${open}">` +
      `<span class="tripWhen">${escapeHtml(day(trip.startedAt))} &middot; ${escapeHtml(When.clock(trip.startedAt))}</span>` +
      `<span class="tripChips">${chips(trip)}<span class="tripTo">${escapeHtml(I18n.t('trip.to', 'To {to}', { to: toName(trip) }))}</span></span>` +
      `</button>` +
      `<div class="tripMore"><div>${details(trip)}</div></div>` +
      `</div>`;
  }

  // Monday of the week a moment falls in, Singapore's, as a moment.
  function weekStart(ms) {
    const d = new Date(ms + SG_OFFSET_MS);
    const midnight = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - SG_OFFSET_MS;
    return midnight - ((d.getUTCDay() + 6) % 7) * DAY_MS;
  }

  function weeks(trips) {
    const groups = [];
    for (const trip of trips) {
      const start = weekStart(trip.startedAt);
      if (groups[groups.length - 1]?.start !== start) groups.push({ start, trips: [] });
      groups[groups.length - 1].trips.push(trip);
    }
    return groups.map((g) =>
      `<section class="tripWeek card">` +
      `<p class="tripWeekHead">${escapeHtml(day(g.start))} - ${escapeHtml(day(g.start + 6 * DAY_MS))}</p>` +
      g.trips.map(row).join('') +
      `</section>`
    ).join('');
  }

  // ---------- stats ----------

  function modeOf(leg) {
    if (leg.kind === 'train') return leg.lrt ? 'LRT' : 'MRT';
    const op = leg.op || operatorOf(leg.route);
    return OPERATORS[op] || op || I18n.t('history.bus', 'Bus');
  }

  const pct = (part, whole) => `${whole ? Math.round((part / whole) * 100) : 0}%`;

  function statRow(icon, label, value) {
    return `<div class="statRow">${icon ? ico(icon) : ''}<span class="statLabel">${escapeHtml(label)}</span><span class="statValue">${escapeHtml(value)}</span></div>`;
  }

  // The numbers the stats show, for the panel and the picture of them (statsImage).
  function statsData(trips) {
    let walk = 0;
    let wait = 0;
    let ride = 0;
    const modes = new Map();
    let rides = 0;
    for (const trip of trips) {
      walk += trip.walkMin;
      for (const leg of trip.legs) {
        wait += leg.waitMin;
        ride += leg.rideMin;
        const mode = modeOf(leg);
        modes.set(mode, (modes.get(mode) || 0) + 1);
        rides++;
      }
    }
    const all = walk + wait + ride;
    // The first trip's start, whatever order they're stored in (a sync can bring any).
    const since = Math.min(...trips.map((t) => t.startedAt));
    const byCount = [...modes].sort((a, b) => b[1] - a[1]);
    return { trips: trips.length, rides, walk, wait, ride, all, since, byCount };
  }

  // Your year in a video (js/recap.js): a button for each year it has a story for.
  function recapButton(trips) {
    return (window.Recap?.years(trips) || []).map((year) =>
      `<button type="button" class="btn recapBtn" data-recap="${year}">${ico('li:film')} ${escapeHtml(I18n.t('recap.storyTitle', 'Your {year} story', { year }))}</button>`
    ).join('');
  }

  function stats(trips) {
    const { rides, walk, wait, ride, all, since, byCount } = statsData(trips);
    return `<h3 class="statsTitle">${escapeHtml(I18n.t('history.stats', 'Stats'))}</h3>` +
      `<p class="statsSince">${escapeHtml(I18n.t('history.since', '{trips} and {rides} since {date}, about {d} on the move.', { trips: tripsText(trips.length), rides: ridesText(rides), date: shortFmt.format(since), d: duration(all) }))}</p>` +
      `<p class="statsHead">${escapeHtml(I18n.t('history.mix', 'Trip Mix'))}</p>` +
      `<div class="statsCard card">` +
      statRow('walk', I18n.t('history.walking', 'Walking - {d}', { d: duration(walk) }), pct(walk, all)) +
      statRow('clock', I18n.t('history.waiting', 'Waiting - {d}', { d: duration(wait) }), pct(wait, all)) +
      statRow('navigate', I18n.t('history.riding', 'Riding - {d}', { d: duration(ride) }), pct(ride, all)) +
      `</div>` +
      `<p class="statsHead">${escapeHtml(I18n.t('history.modes', 'Trip Modes'))}</p>` +
      `<div class="statsCard card">` +
      byCount.map(([mode, n]) => statRow('', `${mode} (${ridesText(n)})`, pct(n, rides))).join('') +
      `</div>` +
      `<p class="estimateNote">${escapeHtml(I18n.t("history.statsNote", "Waiting and riding are measured on the trip where your location showed when you got on; otherwise, and for walking, they're the plan's. Trip Modes counts each bus or train you got on."))}</p>` +
      `<div class="statsShare">` +
      `<button type="button" class="btn" data-stats-share>${ico('share')} ${escapeHtml(I18n.t('history.shareStats', 'Share my stats'))}</button>` +
      `<button type="button" class="iconBtn" data-stats-save>${ico('download')} ${escapeHtml(I18n.t('history.saveStats', 'Save as image'))}</button>` +
      `</div>` +
      recapButton(trips);
  }

  // ---------- the stats as a picture ----------
  // One portrait card, 1080 by 1350 (a phone's feed and stories both take it), of Total Stats,
  // Trip Mix and Trip Modes, in the colours on show: shared through the phone's share sheet, or
  // saved. Drawn here, so nothing about your trips leaves the device unless you share it. In
  // step with the app's trips_page.dart (StatsCard).
  const IMG_W = 1080;
  const IMG_H = 1350;
  const MAX_MODES = 5;

  // A CSS colour as the page shows it (color-mix() and var() worked out), for the canvas.
  function cssColour(value, fallback) {
    const el = document.createElement('span');
    el.style.color = fallback;
    el.style.color = value;
    el.style.display = 'none';
    document.body.appendChild(el);
    const out = getComputedStyle(el).color || fallback;
    el.remove();
    return out;
  }

  // A colour as rgba() with another opacity, for the tiles and tracks, which read on any page.
  function alpha(colour, a) {
    const m = colour.match(/rgba?\(([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/);
    return m ? `rgba(${m[1]}, ${m[2]}, ${m[3]}, ${a})` : colour;
  }

  function roundRect(g, x, y, w, h, r) {
    g.beginPath();
    g.roundRect ? g.roundRect(x, y, w, h, r) : g.rect(x, y, w, h);
  }

  // Text cut short with an ellipsis to fit `max` pixels.
  function fit(g, text, max) {
    if (g.measureText(text).width <= max) return text;
    let t = text;
    while (t.length > 1 && g.measureText(`${t}…`).width > max) t = t.slice(0, -1);
    return `${t}…`;
  }

  function statsImage(trips) {
    const d = statsData(trips);
    const c = {
      brand: cssColour('var(--brand)', '#2bb673'),
      onBrand: cssColour('var(--on-brand)', '#121815'),
      bg: cssColour('var(--surface)', '#ffffff'),
      ink: cssColour('var(--ink)', '#121815'),
      muted: cssColour('var(--muted-strong)', '#5b625f'),
      bar: cssColour('var(--brand-ink)', '#0f7234'),
      // Trip Mix's three, the same whatever the colours: told apart at a glance.
      walk: '#2f9e44',
      wait: '#f08c00',
      ride: '#1c7ed6',
    };
    // The page behind is solid, even where the colours' surface lets the backdrop through.
    if (/rgba\(.*,\s*0(\.\d+)?\)$/.test(c.bg)) c.bg = /^rgba?\(\s*(\d+)/.exec(c.ink)?.[1] > 128 ? '#15191a' : '#ffffff';
    c.card = alpha(c.ink, 0.07);
    c.track = alpha(c.ink, 0.12);
    // The look's own font (Jua, or the phone's own in Material You): fontsReady has it loaded.
    const font = statsFont();
    const f = (size, weight = 400) => `${weight} ${size}px ${font}`;
    const canvas = document.createElement('canvas');
    canvas.width = IMG_W;
    canvas.height = IMG_H;
    const g = canvas.getContext('2d');
    const pad = 72;
    const inner = IMG_W - pad * 2;

    // The page behind, and the banner.
    g.fillStyle = c.bg;
    g.fillRect(0, 0, IMG_W, IMG_H);
    g.fillStyle = c.brand;
    roundRect(g, 0, -40, IMG_W, 330, 48);
    g.fill();
    g.fillStyle = c.onBrand;
    g.textBaseline = 'alphabetic';
    g.font = f(36, 600);
    g.fillText('SG Bus Timings', pad, 110);
    g.font = f(76, 800);
    g.fillText(fit(g, I18n.t('history.myStats', 'My trip stats'), inner), pad, 196);
    g.font = f(34, 500);
    g.fillText(fit(g, I18n.t('history.sinceDate', 'Since {date}', { date: shortFmt.format(d.since) }), inner), pad, 250);

    // Total Stats: three tiles.
    let y = 340;
    g.fillStyle = c.ink;
    g.font = f(40, 700);
    g.fillText(I18n.t('history.totalStats', 'Total Stats'), pad, y);
    y += 28;
    const tiles = [
      [String(d.trips), d.trips === 1 ? I18n.t('history.tripWord', 'trip') : I18n.t('history.tripsWord', 'trips')],
      [String(d.rides), d.rides === 1 ? I18n.t('history.rideWord', 'ride') : I18n.t('history.ridesWord', 'rides')],
      [duration(d.all), I18n.t('history.onTheMove', 'on the move')],
    ];
    const gap = 24;
    const tileW = (inner - gap * 2) / 3;
    tiles.forEach(([big, small], i) => {
      const x = pad + i * (tileW + gap);
      g.fillStyle = c.card;
      roundRect(g, x, y, tileW, 190, 28);
      g.fill();
      g.fillStyle = c.ink;
      let size = 76;
      g.font = f(size, 800);
      while (size > 34 && g.measureText(big).width > tileW - 40) g.font = f((size -= 4), 800);
      g.fillText(big, x + 24, y + 104);
      g.fillStyle = c.muted;
      g.font = f(30, 500);
      g.fillText(fit(g, small, tileW - 48), x + 24, y + 158);
    });

    // Trip Mix: one bar in three parts, and what each part is.
    y += 190 + 80;
    g.fillStyle = c.ink;
    g.font = f(40, 700);
    g.fillText(I18n.t('history.mix', 'Trip Mix'), pad, y);
    y += 30;
    const parts = [
      [I18n.t('history.walkingWord', 'Walking'), d.walk, c.walk],
      [I18n.t('history.waitingWord', 'Waiting'), d.wait, c.wait],
      [I18n.t('history.ridingWord', 'Riding'), d.ride, c.ride],
    ];
    g.save();
    roundRect(g, pad, y, inner, 56, 28);
    g.clip();
    g.fillStyle = c.track;
    g.fillRect(pad, y, inner, 56);
    let x = pad;
    for (const [, min, colour] of parts) {
      const w = d.all ? (min / d.all) * inner : 0;
      g.fillStyle = colour;
      g.fillRect(x, y, w, 56);
      x += w;
    }
    g.restore();
    y += 56 + 54;
    for (const [label, min, colour] of parts) {
      g.fillStyle = colour;
      g.beginPath();
      g.arc(pad + 14, y - 11, 14, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = c.ink;
      g.font = f(34, 600);
      g.fillText(fit(g, `${label} · ${duration(min)}`, inner - 180), pad + 44, y);
      g.font = f(34, 700);
      g.textAlign = 'right';
      g.fillText(pct(min, d.all), pad + inner, y);
      g.textAlign = 'left';
      y += 54;
    }

    // Trip Modes: a bar each, the most ridden first, the rest as Others.
    y += 36;
    g.fillStyle = c.ink;
    g.font = f(40, 700);
    g.fillText(I18n.t('history.modes', 'Trip Modes'), pad, y);
    y += 22;
    const shown = d.byCount.slice(0, MAX_MODES);
    const rest = d.byCount.slice(MAX_MODES).reduce((n, [, k]) => n + k, 0);
    if (rest) shown[MAX_MODES - 1] = [I18n.t('history.others', 'Others'), shown[MAX_MODES - 1][1] + rest];
    const rowH = Math.min(84, (IMG_H - 110 - y) / Math.max(1, shown.length));
    for (const [mode, n] of shown) {
      y += rowH;
      g.fillStyle = c.ink;
      g.font = f(32, 600);
      g.fillText(fit(g, `${mode} (${ridesText(n)})`, inner - 140), pad, y - 26);
      g.font = f(32, 700);
      g.textAlign = 'right';
      g.fillText(pct(n, d.rides), pad + inner, y - 26);
      g.textAlign = 'left';
      g.fillStyle = c.track;
      roundRect(g, pad, y - 14, inner, 14, 7);
      g.fill();
      g.fillStyle = c.bar;
      roundRect(g, pad, y - 14, Math.max(14, d.rides ? (n / d.rides) * inner : 0), 14, 7);
      g.fill();
    }

    // Where it's from.
    g.fillStyle = c.muted;
    g.font = f(30, 600);
    g.textAlign = 'center';
    g.fillText('sgbus.uwuapps.org', IMG_W / 2, IMG_H - 56);
    g.textAlign = 'left';
    return canvas;
  }

  // The font the page is in, as the look and theme set it (style.css: Jua, or system-ui in
  // Material You), for the picture to be drawn in the same.
  const statsFont = () => getComputedStyle(document.body).fontFamily || 'system-ui, sans-serif';
  const STATS_WEIGHTS = [500, 600, 700, 800];

  // A canvas draws a web font only once it's loaded, and falls back without a word otherwise:
  // each weight the picture uses, asked for first (a second at most, then drawn regardless).
  async function fontsReady() {
    if (!document.fonts?.load) return;
    const font = statsFont();
    const loads = Promise.all(STATS_WEIGHTS.map((w) => document.fonts.load(`${w} 40px ${font}`).catch(() => null)));
    await Promise.race([loads, new Promise((r) => setTimeout(r, 1000))]);
  }

  const imageBlob = (trips) => new Promise((resolve, reject) => statsImage(trips).toBlob((b) => (b ? resolve(b) : reject(new Error('no image'))), 'image/png'));

  // Share: the phone's share sheet with the picture where the browser can send one, otherwise
  // it's saved. Save as image: straight to a file.
  async function shareStats(save) {
    const trips = load();
    if (!trips.length) return;
    let file;
    try {
      await fontsReady();
      file = new File([await imageBlob(trips)], 'sgbus-stats.png', { type: 'image/png' });
    } catch {
      alert(I18n.t('history.imageFailed', 'Couldn’t make the picture. Please try again.'));
      return;
    }
    if (!save && navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: I18n.t('history.myStats', 'My trip stats'), text: I18n.t('history.shareText', 'My trip stats from SG Bus Timings: sgbus.uwuapps.org') });
        return;
      } catch (err) {
        if (err?.name === 'AbortError') return;
      }
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(file);
    a.download = 'sgbus-stats.png';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  }

  // ---------- the panel ----------

  let showAll = false;
  let openId = null;

  function render() {
    const trips = load();
    const body = $('#tripsBody');
    if (!trips.length) {
      body.innerHTML = `<div class="empty">${escapeHtml(I18n.t("history.empty", "No trips yet. Start a trip from Navigate (Bus and train or Bus only) or a bus's route (Get Off Alert), and each one you take shows here, with your stats."))}</div>`;
      return;
    }
    const shown = showAll ? trips : trips.slice(0, RECENT);
    body.innerHTML =
      weeks(shown) +
      (trips.length > RECENT
        ? `<button type="button" class="btn tripsAll" data-trips-all>${escapeHtml(showAll ? I18n.t('history.fewer', 'Fewer trips') : I18n.t('history.all', 'All trips ({n})', { n: trips.length }))}</button>`
        : '') +
      `<hr class="tripsRule">` +
      stats(trips) +
      `<button type="button" class="iconBtn tripsClear" data-trips-clear>${ico('trash')} ${escapeHtml(I18n.t('history.clear', 'Clear Your trips'))}</button>`;
  }

  function open() {
    showAll = false;
    openId = null;
    render();
    showPanel('tripsSection', true);
  }

  function close() {
    showPanel('tripsSection', false);
  }

  function share(trip) {
    const legs = trip.legs.map((l) => (l.kind === 'bus' ? I18n.t('favs.bus', 'Bus {no}', { no: l.route }) : l.route)).join(', ');
    window.Share.directions({ from: trip.from, to: trip.to, summary: I18n.t('history.taken', '{legs}, taken {day}', { legs, day: day(trip.startedAt) }) });
  }

  function init() {
    $('#tripsBtn').addEventListener('click', () => ($('#tripsSection').hidden ? open() : close()));
    $('#tripsClose').addEventListener('click', close);
    wirePanel('tripsSection', close);
    $('#tripsBody').addEventListener('click', (e) => {
      const toggle = e.target.closest('[data-trip-open]');
      // Every trip's details are there, shut; one opens, and the one open before shuts, by
      // their class alone, so both animate (.tripMore in style.css).
      if (toggle) {
        openId = openId === toggle.dataset.tripOpen ? null : toggle.dataset.tripOpen;
        for (const btn of $$('#tripsBody [data-trip-open]')) {
          const on = btn.dataset.tripOpen === openId;
          btn.closest('.tripRow').classList.toggle('open', on);
          btn.setAttribute('aria-expanded', on);
        }
        return;
      }
      if (e.target.closest('[data-trips-all]')) {
        showAll = !showAll;
        render();
        return;
      }
      if (e.target.closest('[data-stats-share]')) return shareStats(false);
      if (e.target.closest('[data-stats-save]')) return shareStats(true);
      if (e.target.closest('[data-trips-clear]')) {
        if (confirm(I18n.t('history.clearConfirm', 'Clear every trip from Your trips on this device? Your stats go with them.'))) store([]);
        return;
      }
      const act = e.target.closest('[data-trip-act]');
      if (!act) return;
      const trip = load().find((t) => t.id === act.dataset.trip);
      if (!trip) return;
      if (act.dataset.tripAct === 'plan') {
        close();
        openNav(trip.from, trip.to);
      } else if (act.dataset.tripAct === 'share') {
        share(trip);
      } else if (act.dataset.tripAct === 'delete' && confirm(I18n.t('history.deleteConfirm', 'Delete this trip from Your trips?'))) {
        remove(trip.id);
      }
    });
  }

  window.TripHistory = { init, open, record, list: load, clean, merge, chip, toName, day, statsImage, statsFont, fontsReady };
})();
