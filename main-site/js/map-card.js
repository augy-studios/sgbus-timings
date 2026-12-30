// The live map's card for a stop or station tapped on it (js/map.js): Explorer's dots, and the
// stops and stations drawn on a trip or a walk. It opens out of the dot like a chat bubble, its
// tail on the dot, and stays there as the map moves (js/map-engine.js, hooks.onMove).
//
//   A bus stop   its number and name, and every bus that calls there as a pill to tap, for that
//                bus's route on Explorer (host.onBus, js/map-route.js) with a row under the pills
//                for where it's going and its timings at the stop. The card folds down to that row
//                as the route's drawn, out of its way, and All buses opens it out again. On a
//                trip or a walk a pill goes straight to those timings (host.onTimings with the
//                bus): green while it's running, grey while it isn't (outside today's first and last bus, from
//                the route list, js/network.js), red once its last three buses of the day are
//                all that's left: its last bus is no later than the third coming (live
//                timings), or within LAST_MIN while fewer than three are on their way.
//   A station    its name, its codes in their lines' colours, and a page for each platform, a
//                direction each, with arrows at the sides (or a swipe): its next trains, the
//                last three of the day marked and its last train today, as the bus pills are
//                (js/trains.js); then the doors nearest the escalators, lifts and stairs, and
//                where each leads (js/mrt-doors.js), drawn as Navigate draws them (js/nav.js).
//                Platforms the doors don't know (or a station they've none for) are listed under
//                the pages, trains only. Above them, how crowded each line's platforms are now,
//                and today's forecast (js/crowd.js), asked again with the trains, and any lifts
//                out of service there (js/lifts.js).
//
//   A campus     a stop of NUS's or NTU's shuttles that LTA hasn't got (js/campus.js): its name
//   stop         and university, and each shuttle route there with what its timetable says now,
//                marked as scheduled times, not live. An LTA stop with campus shuttles has the
//                same list under its buses.
//
// Round each card, an arrow for each stop or station next to it, at the way it lies on the map
// (js/map-hop.js): a tap, or the arrow key nearest its way, hops the card there, the map following.
// A stop's card can have them follow one bus (Arrows follow), kept as the card hops along it.
//
// All end with Directions: Navigate's Bus and train, from where you are (openNavFromHere). A
// stop's has Show bus timings above it: the stop's timings on Bus timings, as a search opens
// them (host.onTimings).
// A station's card also opens as a sheet over a trip's timeline (openSheet, js/trip.js), the same
// body, with Show on the map for its foot.
// Plain script: exports go on window.
(function () {
  const LAST_MIN = 30;
  const SG_OFFSET_MS = 8 * 3600 * 1000;
  const DOOR_TYPE = {
    get escalator() { return I18n.t('nav.transfer_method.escalator', 'Escalator'); },
    get lift() { return I18n.t('nav.transfer_method.lift', 'Lift'); },
    get stairs() { return I18n.t('nav.transfer_method.stairs', 'Stairs'); },
  };
  // Each line's colour, as js/map.js has them; LRT lines and anything else grey.
  const LINE_COLOURS = { EW: '#009645', CG: '#009645', NS: '#d42e12', NE: '#9900aa', CC: '#fa9e0d', CE: '#fa9e0d', DT: '#005ec4', TE: '#9d5b25', JS: '#0099aa', JE: '#0099aa', JW: '#0099aa', CR: '#97c616', CP: '#97c616' };
  // A line's colour, and black or white on it, whichever meets WCAG (js/campus.js, inkOn).
  const lineStyle = (c) => `--line:${c};--line-ink:${window.inkOn ? window.inkOn(c) : '#fff'}`;
  const LRT = '#748477';
  const lineOf = (code) => String(code).toUpperCase().match(/^[A-Z]+/)?.[0] || '';
  const colourOf = (code) => LINE_COLOURS[lineOf(code).slice(0, 2)] || LRT;

  let host = null; // { panel, ink, onDirections, onTimings, onHop, onBus }
  let card = null;
  let at = null; // [lat, lng] of the dot
  let token = 0;

  const esc = (s) => escapeHtml(String(s ?? ''));
  const listText = (xs) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')}${I18n.t('trip.and', ' and ')}${xs[xs.length - 1]}`);

  // ---------- where it sits ----------

  // How far down there's room: to a bus route's bar (js/map-route.js), if there's one up.
  const footOf = (panel) => {
    const bar = host.panel.querySelector('.mapRouteBar:not([hidden])')?.getBoundingClientRect();
    return bar ? bar.top - panel.top : panel.height;
  };

  // Above the dot, its tail on it, unless there's no room under the map's top bar: then below.
  // Kept inside the screen's sides, the tail moved along to stay on the dot. With a bus route's bar
  // up it's kept between the bars; otherwise it goes off the top or bottom with its dot.
  function place() {
    if (!card || !at || !host) return;
    foldWhole();
    // The arrows follow the card, once it's where it goes.
    requestAnimationFrame(drawHops);
    const panel = host.panel.getBoundingClientRect();
    const p = host.ink.toScreen(at);
    const off = p.x < -20 || p.y < -20 || p.x > panel.width + 20 || p.y > panel.height + 20;
    card.style.visibility = off ? 'hidden' : '';
    if (off) return;
    const top = (host.panel.querySelector('.mapTop')?.getBoundingClientRect().bottom ?? 0) - panel.top + 8;
    const w = card.offsetWidth;
    const h = card.offsetHeight;
    const gap = 16;
    // Off a bus route's bar by enough for an arrow at the card's foot.
    const room = footOf(panel);
    const barred = room < panel.height;
    const foot = room - (barred ? 26 : 8);
    const below = p.y - gap - h < top;
    // Folded, it leaves the sides to its arrows, as far as its tail still reaches the dot.
    const side = card.classList.contains('folded') ? 44 : 8;
    let x = Math.max(side, Math.min(panel.width - w - side, p.x - w / 2));
    x = Math.max(8, Math.min(panel.width - w - 8, Math.max(p.x + 20 - w, Math.min(p.x - 20, x))));
    const free = below ? Math.min(foot - h, p.y + gap) : p.y - gap - h;
    const y = barred ? Math.max(top, Math.min(foot - h, free)) : free;
    card.classList.toggle('below', below);
    card.style.left = `${x}px`;
    card.style.top = `${y}px`;
    card.style.setProperty('--tail-x', `${Math.max(20, Math.min(w - 20, p.x - x))}px`);
  }

  function close() {
    token++;
    card?.remove();
    card = null;
    redrawStop = null;
    at = null;
    hops?.remove();
    hops = null;
    hopList = [];
  }

  // ---------- the arrows to the stops and stations next to it (js/map-hop.js) ----------

  let current = null; // the pick the card is for
  let follow = null; // a bus followed ("12") or a shuttle route ("campus:nus:A1"), or null
  let hops = null; // their layer, over the map beside the card
  let hopList = []; // [{ n, deg }]: the neighbours and where each arrow points on the screen
  const HOP_OUT = 26; // how far outside the card an arrow's middle sits

  // An arrow's circle in several colours, split as the map's interchange pills are (js/map-engine.js,
  // pillCanvas): equal shares, each boundary leaning right by 0.4 of the height over its height,
  // which is a gradient at 112 degrees with hard stops.
  function hopSplit(colours) {
    const share = 100 / colours.length;
    const stops = colours.map((c, i) => `${esc(c)} ${(i * share).toFixed(2)}% ${((i + 1) * share).toFixed(2)}%`);
    return `linear-gradient(112deg, ${stops.join(', ')})`;
  }

  async function loadHops(pick) {
    if (!window.MapHop) return;
    const mine = token;
    const list = await MapHop.neighbours(pick, { follow }).catch(() => []);
    if (mine !== token || !card) return;
    hops?.remove();
    hops = document.createElement('div');
    hops.className = 'mcHops';
    hops.innerHTML = list.map((n, i) => {
      // A bus's or shuttle's stop says which way it is; a station's lead both ways.
      const name = n.way === 'next' ? I18n.t('mapCard.hopNext', 'Next: {stop}', { stop: n.name })
        : n.way === 'prev' ? I18n.t('mapCard.hopPrev', 'Before: {stop}', { stop: n.name }) : n.name;
      const what = n.label ? `${name} · ${n.label}` : name;
      // One colour, or split on the interchange pills' slant where it leads on more than one line.
      const split = n.colours?.length > 1;
      const fill = split ? hopSplit(n.colours) : esc(n.colour);
      return `<button class="mcHop${split ? ' split' : ''}" type="button" data-hop="${i}" style="--hop:${fill};--hop-ink:${split ? '#fff' : window.inkOn ? window.inkOn(n.colour) : '#fff'}" aria-label="${esc(I18n.t('mapCard.hopTo', 'Go to {what}', { what }))}">` +
        `<span class="mcHopIco">${ico('forward')}</span><span class="mcHopTip">${esc(what)}</span></button>`;
    }).join('');
    hopList = list.map((n) => ({ n, deg: 0 }));
    hops.addEventListener('click', (e) => {
      const b = e.target.closest('[data-hop]');
      if (!b || b.dataset.held) { if (b) delete b.dataset.held; return; }
      hop(hopList[Number(b.dataset.hop)]?.n);
    });
    // A long press shows where an arrow goes, without going: there's no hover on a phone.
    hops.addEventListener('pointerdown', (e) => {
      const b = e.target.closest('[data-hop]');
      if (!b || e.pointerType === 'mouse') return;
      const t = setTimeout(() => { b.classList.add('tipOn'); b.dataset.held = '1'; }, 450);
      const end = () => { clearTimeout(t); setTimeout(() => b.classList.remove('tipOn'), 1500); };
      b.addEventListener('pointerup', end, { once: true });
      b.addEventListener('pointercancel', end, { once: true });
    });
    host.panel.appendChild(hops);
    drawHops();
  }

  // Each arrow round the card at the way its stop lies from the dot on the screen (so a turned map
  // turns them too), spread so none sits on another, inside the map.
  function drawHops() {
    if (!hops || !card || !at || !host || card.style.visibility === 'hidden') {
      if (hops) hops.hidden = true;
      return;
    }
    hops.hidden = false;
    const panel = host.panel.getBoundingClientRect();
    const box = card.getBoundingClientRect();
    const p = host.ink.toScreen(at);
    const degs = MapHop.spread(hopList.map(({ n }) => {
      const q = host.ink.toScreen([n.lat, n.lng]);
      return (Math.atan2(q.y - p.y, q.x - p.x) * 180) / Math.PI;
    }));
    const cx = box.left - panel.left + box.width / 2;
    const cy = box.top - panel.top + box.height / 2;
    hops.querySelectorAll('[data-hop]').forEach((b, i) => {
      const deg = degs[i];
      hopList[i].deg = deg;
      const r = (deg * Math.PI) / 180;
      const cos = Math.cos(r);
      const sin = Math.sin(r);
      const t = Math.min(Math.abs(cos) > 1e-6 ? (box.width / 2 + HOP_OUT) / Math.abs(cos) : Infinity, Math.abs(sin) > 1e-6 ? (box.height / 2 + HOP_OUT) / Math.abs(sin) : Infinity);
      const x = Math.max(22, Math.min(panel.width - 22, cx + t * cos));
      const y = Math.max(22, Math.min(footOf(panel) - 22, cy + t * sin));
      b.style.left = `${x}px`;
      b.style.top = `${y}px`;
      b.querySelector('.mcHopIco').style.transform = `rotate(${deg}deg)`;
      b.classList.toggle('tipLeft', cos < -0.2);
    });
  }

  // The card for the stop or station next door, the map moving to it. A followed bus keeps being
  // followed while it calls there.
  function hop(n) {
    if (!n || !host) return;
    if (host.onHop) host.onHop(n.pick);
    else { host.ink.panTo?.([n.lat, n.lng], 300); open(n.pick, host, true); }
  }

  // The arrow keys hop too, to the arrow nearest the key's way, while a card's open and nothing's
  // being typed.
  document.addEventListener('keydown', (e) => {
    if (!card || !hopList.length || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.target.closest?.('input, textarea, select, [contenteditable="true"]')) return;
    const keyDeg = { ArrowRight: 0, ArrowDown: 90, ArrowLeft: 180, ArrowUp: -90 }[e.key];
    if (keyDeg == null) return;
    const best = MapHop.nearestTo(hopList, keyDeg);
    if (!best) return;
    e.preventDefault();
    hop(best.n);
  });

  // A stop card's "Arrows follow": every bus, or one bus or shuttle route through it.
  function followHtml(code, buses) {
    const routes = window.Campus?.isReady() ? (Campus.at(code)?.routes || []).map(({ route }) => route) : [];
    if (buses.length + routes.length < 2) return '';
    const opt = (v, text) => `<option value="${esc(v)}"${(follow || '') === v ? ' selected' : ''}>${esc(text)}</option>`;
    return `<label class="mcFollow">${ico('route')}<span>${esc(I18n.t('mapCard.followLabel', 'Arrows follow'))}</span>` +
      `<select data-mc-follow>${opt('', I18n.t('mapCard.followAll', 'Every bus'))}${buses.map((no) => opt(no, I18n.t('mapCard.followBus', 'Bus {no}', { no }))).join('')}` +
      `${routes.map((r) => opt(`campus:${r.key}`, `${Campus.uniName(r.uni)} ${r.code}`)).join('')}</select></label>`;
  }

  // The card's frame, its contents to come, in place of any card open: so the dot it's on is
  // set after this.
  function frame(label) {
    close();
    card = document.createElement('div');
    card.className = 'mapCard';
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-label', label);
    card.innerHTML = '<div class="mcBubble"><div class="mcBody"></div></div>';
    card.addEventListener('click', (e) => {
      const timings = e.target.closest('[data-mc-timings]');
      const route = e.target.closest('[data-mc-route]');
      if (e.target.closest('[data-mc-close]')) close();
      else if (e.target.closest('[data-mc-fold]')) { folded = !folded; refold(); }
      else if (route) host.onBus?.(route.dataset.mcRoute, current.code);
      // Offline, Bus timings is away (js/offline.js), so a tap stays on the map: Explorer opens
      // offline once the map's saved (js/map-save.js), and its Show bus timings is hidden then.
      else if (timings) { if (!window.Offline?.on()) host.onTimings?.(timings.dataset.mcTimings, timings.dataset.mcBus || null); }
      else if (e.target.closest('[data-mc-go]')) go();
    });
    host.panel.appendChild(card);
    return card.querySelector('.mcBody');
  }

  let dest = null;
  function go() {
    if (dest) host.onDirections(dest);
  }

  const head = (inner) => `<div class="mcHead">${inner}<button class="icon-btn small mcClose" type="button" data-mc-close aria-label="${esc(I18n.t('common.close', 'Close'))}">${ico('close')}</button></div>`;
  const foot = () => `<button class="btn mcGo" type="button" data-mc-go>${ico('navigate')} ${esc(I18n.t('stop.tool.directions', 'Directions'))}</button>`;
  const timingsBtn = (code) => `<button class="btn mcGo" type="button" data-mc-timings="${esc(code)}">${ico('clock')} ${esc(I18n.t('mapCard.showTimings', 'Show bus timings'))}</button>`;
  // With a route up: where its bus is going, if it calls here, and the button that folds the card and
  // opens it out.
  const foldHtml = (to = '') => `<div class="mcFoldRow"><span>${esc(to)}</span>` +
    `<button class="iconBtn mcFold" type="button" data-mc-fold aria-expanded="${!folded}">${esc(I18n.t('mapCard.allBuses', 'All buses'))} ${ico('chevron')}</button></div>`;
  // A station's or shuttle stop's, under its name: hidden till a route's up (foldWhole).
  const detailsHtml = () => `<div class="mcFoldRow" data-mc-details hidden><button class="iconBtn mcFold" type="button" data-mc-fold>${esc(I18n.t('alerts.details', 'Details'))} ${ico('chevron')}</button></div>`;
  function foldWhole() {
    const row = card.querySelector('[data-mc-details]');
    if (!row) return;
    const up = !!window.MapRoute?.now();
    row.hidden = !up;
    row.firstElementChild.setAttribute('aria-expanded', String(!folded));
    card.classList.toggle('folded', up && folded);
  }
  // Under a stop's pills, for the bus whose route is up: where it's going, and its timings here.
  const pickedHtml = (code, up) => `<div class="mcPicked">${foldHtml(window.MapRoute.headingText(up.service, up.dir))}` +
    `<button class="iconBtn mcGo" type="button" data-mc-timings="${esc(code)}" data-mc-bus="${esc(up.service)}">${ico('clock')} ${esc(I18n.t('mapCard.busTimings', 'Bus {no} timings here', { no: up.service }))}</button></div>`;

  // Yours, under a card's name: the place you saved here (js/places.js), with its icon, or else
  // a list in Favourites this stop is in that wears an icon (script.js). '' for neither.
  function mineHtml({ code = null, lat, lng }) {
    const place = window.Places?.at({ lat, lng, stop: code }, code ? 40 : 150);
    if (place) return `<span class="mcMine">${ico(place.icon)}<span>${esc(place.name)}</span></span>`;
    if (!code) return '';
    const list = LS.getFavLists().find((l) => window.PlaceIcons?.has(l.icon) && l.items.some((k) => k === `stop:${code}` || k.startsWith(`stopbus:${code}/`)));
    return list ? `<span class="mcMine">${ico(`li:${list.icon}`)}<span>${esc(list.name)}</span></span>` : '';
  }

  // ---------- a bus stop ----------

  const sgMinutes = () => {
    const d = new Date(Date.now() + SG_OFFSET_MS);
    return d.getUTCHours() * 60 + d.getUTCMinutes();
  };
  const toMin = (s) => (/^\d\d:\d\d$/.test(s || '') ? Number(s.slice(0, 2)) * 60 + Number(s.slice(3)) : null);

  // 'on', 'last' or 'off' for a bus at a stop, by today's first and last bus and the minutes
  // to its next buses there (`etas`, null before they're in).
  function state(no, code, etas) {
    const fl = BusNet.isReady() ? BusNet.firstLast(no, code) : null;
    const first = toMin(fl?.first);
    const last = toMin(fl?.last);
    const now = sgMinutes();
    let running = false;
    let left = null;
    if (first != null && last != null) {
      // A last bus after midnight (00:30) is the day before's.
      if (last >= first) {
        running = now >= first && now <= last;
        left = last - now;
      } else {
        running = now >= first || now <= last;
        left = (now >= first ? last + 1440 : last) - now;
      }
    }
    if (etas?.length) running = true;
    if (!running) return 'off';
    if (left != null && left >= 0 && (etas?.length >= 3 ? left <= etas[2] + 1 : left <= LAST_MIN)) return 'last';
    return 'on';
  }

  // Drawn again as a bus's route goes up or away (js/map-route.js), for the pill picked. Any card's
  // folded each time one's drawn, so it isn't behind the card, and whole again once it's away.
  let redrawStop = null;
  let folded = false;
  const refold = () => (redrawStop ? redrawStop() : place());
  window.addEventListener('skipschange', () => redrawStop?.());
  window.addEventListener('busroutechange', () => {
    folded = !!window.MapRoute.now();
    refold();
  });

  async function stopCard(code) {
    const s = stopsIndex?.[code];
    if (!s) return;
    const body = frame(`${I18n.t('favs.stop', 'Bus stop {code}', { code })}, ${s.n || ''}`);
    at = [s.lat, s.lng];
    dest = { label: s.n || code, lat: s.lat, lng: s.lng };
    const mine = token;
    let live = null; // the minutes to each bus's next here, once they're in
    const draw = (etas) => {
      if (mine !== token) return;
      live = etas;
      // The route up, if that way of it calls here.
      const up = host.onBus && window.MapRoute?.callsAt(code) ? window.MapRoute.now() : null;
      const held = body.contains(document.activeElement) ? document.activeElement.dataset : {};
      const buses = BusNet.isReady() ? BusNet.servicesAtStop(code) : [];
      const foldable = !!host.onBus && !!window.MapRoute?.now() && buses.length > 0;
      const small = foldable && folded;
      card.classList.toggle('folded', small);
      // Buses skipping it now (js/skips.js), their pills struck through.
      const skipping = new Set((window.Skips?.at(code) || []).map((x) => x.toUpperCase()));
      const pills = buses.length
        ? buses.map((no) => {
          const st = state(no, code, etas ? etas.get(no) || [] : null);
          const skips = skipping.has(no.toUpperCase());
          const what = skips ? I18n.t('skips.pill', 'skipping this stop now') : { on: I18n.t('mapCard.running', 'running'), last: I18n.t('mapCard.lastThree', 'last 3 buses of the day'), off: I18n.t('mapCard.notRunning', 'not running now') }[st];
          if (host.onBus) {
            const picked = up?.service === no;
            return `<button class="svcPill ${skips ? 'off skips' : st}${picked ? ' picked' : ''}" type="button" data-mc-route="${esc(no)}" aria-pressed="${picked}" title="${esc(I18n.t('mapCard.pillRoute', 'Bus {no}: {what}. Its route on the map', { no, what }))}">${esc(no)}</button>`;
          }
          return `<button class="svcPill ${skips ? 'off skips' : st}" type="button" data-mc-timings="${esc(code)}" data-mc-bus="${esc(no)}" title="${esc(I18n.t('mapCard.pillTitle', 'Bus {no}: {what}. Its timings here', { no, what }))}">${esc(no)}</button>`;
        }).join('')
        : `<p class="mcNote">${esc(I18n.t('mapCard.noBuses', 'No buses call here.'))}</p>`;
      body.innerHTML =
        head(`<span class="mcCode">${esc(code)}</span><div class="mcTitle"><strong>${esc(s.n || I18n.t('favs.stopNoName', 'Bus stop'))}</strong><span>${esc(s.road || '')}</span>${mineHtml({ code, lat: s.lat, lng: s.lng })}</div>`) +
        (small ? '' : `${window.Skips?.cardHtml(code) || ''}<div class="mcPills">${pills}</div>`) +
        (up && buses.includes(up.service) ? pickedHtml(code, up) : foldable ? foldHtml() : '') +
        (small ? '' : followHtml(code, buses) +
        (buses.length ? `<p class="mcKey"><span class="mcKeyDot on"></span>${esc(I18n.t('mapCard.keyRunning', 'Running'))}<span class="mcKeyDot last"></span>${esc(I18n.t('mapCard.keyLast', 'Last 3 buses'))}<span class="mcKeyDot off"></span>${esc(I18n.t('mapCard.keyOff', 'Not running now'))}</p>` : '') +
        // Shuttle buses here too (js/campus.js), live where they're seen.
        (window.Campus?.listHtml(code) || '') +
        timingsBtn(code) + foot());
      window.Campus?.live(body);
      // The focus stays on its pill, or goes to the button that brings it back.
      const again = held.mcRoute ? body.querySelector(`[data-mc-route="${CSS.escape(held.mcRoute)}"]`) : null;
      if (held.mcRoute || held.mcFold != null) (again || body.querySelector('[data-mc-fold]'))?.focus({ preventScroll: true });
      place();
    };
    redrawStop = () => draw(live);
    draw(null);
    window.Skips?.load();
    if (window.Campus && !Campus.isReady()) Campus.load().then(() => { if (Campus.at(code)) draw(null); }).catch(() => {});
    if (!BusNet.isReady()) {
      await BusNet.load(stopsIndex).catch(() => {});
      draw(null);
    }
    // The live timings, for what's running now and how many buses are left.
    try {
      const r = await fetch(`/api/bus-arrivals?stop=${encodeURIComponent(code)}`, { cache: 'no-store' });
      const data = r.ok ? await r.json() : null;
      const etas = new Map();
      for (const svc of data?.services || []) {
        const mins = [svc.next, svc.next2, svc.next3].filter((b) => b?.eta_ms != null).map((b) => b.eta_ms / 60000);
        etas.set(svc.serviceNo, [...(etas.get(svc.serviceNo) || []), ...mins].sort((a, b) => a - b));
      }
      draw(etas);
    } catch { /* the timetable's word alone */ }
  }

  // ---------- a campus stop ----------

  function campusCard(key) {
    const s = window.Campus?.at(key);
    if (!s) return;
    const uni = Campus.uniName(s.uni);
    const body = frame(I18n.t('campus.card', '{uni} shuttle stop {name}', { uni, name: s.name }));
    at = [s.lat, s.lng];
    dest = { label: s.name, lat: s.lat, lng: s.lng };
    // A code worth showing: the postcode a campus stop goes by, not a made-up id.
    const code = /^\d+$/.test(s.id) ? ` ${s.id}` : '';
    body.innerHTML =
      // Whose shuttle on a line of its own over the stop's name, wrapping as it must: a hotel's or a
      // mall's name can be long ("Novotel and Mercure on Stevens"), and beside the stop's it left
      // the stop's no room.
      head(`<div class="mcTitle"><span class="mcCode mcUni">${esc(uni)}</span><strong>${esc(s.name)}</strong><span>${esc(s.road || '')}${esc(code)}</span></div>`) +
      detailsHtml() +
      Campus.listHtml(key) +
      `<p class="mcNote">${esc(I18n.t('campus.timetableNote', 'Shuttle times are from the timetable, and live where the operator shares them.'))}</p>` +
      foot();
    Campus.live(body);
    place();
  }

  // ---------- a station ----------

    // A way off the platform, as js/mrt-doors.js names it ("Exit", "NS Line towards Jurong East").
  const leadText = (x) => {
    if (x === 'Exit') return I18n.t('mapCard.theExit', 'the exit');
    const toward = /^(.*\b(?:Line|LRT)) towards (.+)$/.exec(x);
    if (toward) return I18n.t('mapCard.lineTowards', 'the {line} towards {to}', { line: toward[1], to: toward[2] });
    return /\b(Line|LRT)$/.test(x) ? I18n.t('mapCard.theLine', 'the {line}', { line: x }) : x;
  };

  // ---------- a station's trains ----------
  const stationName = (code) => window.MRT?.stationName(code) || null;
  // The train platforms (/api/trains) going the way a doors page does: its line's code, and its
  // next station the first a train calls at, or its end where a train goes.
  function trainsOf(data, p) {
    if (!data?.platforms || p.last) return [];
    return data.platforms.filter((t) => t.code === p.code &&
      (t.ways.some((w) => stationName(w[0]) === p.next) || (!p.next && t.heads.includes(p.towards))));
  }
  function trainsHtml(data, list) {
    if (!window.Trains || !data) return '';
    return list.map((t) => Trains.compactHtml(data, t)).join('');
  }
  // A platform no doors page has: its line and way, then its trains.
  function platformTrainsHtml(data, t) {
    const colour = t.colour || colourOf(t.code);
    return `<div class="mcDir" style="${lineStyle(colour)}"><span class="lineCode" style="${lineStyle(colour)}">${esc(t.code)}</span>` +
      `<span class="mcDirText"><b>${esc(I18n.t('mapCard.towards', 'Towards {to}', { to: t.heads.join(' · ') }))}</b>` +
      `${t.platform ? `<span>${esc(I18n.t('trains.platform', 'Platform {p}', { p: t.platform }))}</span>` : ''}</span></div>` +
      Trains.compactHtml(data, t);
  }
  const trainsNote = (data) => (data?.usual
    ? `<p class="mcNote">${esc(I18n.t('trains.usualNote', 'Offline: LTA’s usual timetable for today. Works or a disruption may change it.'))}</p>`
    : data?.live
      ? `<p class="mcNote">${esc(I18n.t('trains.liveNote', 'Live: LTA reports a disruption here. Changed and cancelled trains are marked.'))}</p>`
      : data ? `<p class="mcNote">${esc(I18n.t('mapCard.trainsTimetable', 'Train times are LTA’s timetable.'))}</p>` : '');

  function slideHtml(p, trains = null) {
    const colour = colourOf(p.code);
    const rows = p.rows.map((r) => `<li class="doorRow">${ico(DOOR_TYPE[r.t] ? r.t : 'train')}` +
      `<span class="doorChips">${r.doors.map((n) => `<span class="doorChip"><span class="doorTop">${esc(I18n.t('doors.door', 'Door'))}</span><b>${n}</b></span>`).join('')}</span>` +
      `<span class="doorWhere">${esc(I18n.t('mapCard.typeTo', '{type} to {places}', { type: DOOR_TYPE[r.t] || r.t, places: listText(r.leads.map(leadText)) }))}</span></li>`).join('');
    return `<div class="mcDir" style="${lineStyle(colour)}">` +
      `<span class="lineCode" style="${lineStyle(colour)}">${esc(p.code)}</span>` +
      `<span class="mcDirText"><b>${esc(p.last ? I18n.t('mapCard.endHere', 'Trains end here') : I18n.t('mapCard.towards', 'Towards {to}', { to: p.towards }))}</b>${p.next ? `<span>${esc(I18n.t('mapCard.next', 'Next: {stn}', { stn: p.next }))}</span>` : ''}</span></div>` +
      trainsHtml(trains, trainsOf(trains, p)) +
      (rows
        ? `<div class="legDoors" style="${lineStyle(colour)}"><ul class="doorRows">${rows}</ul>` +
          `<div class="doorFoot">${p.numberAt ? doorNumberAt(p.numberAt) : ''}<span>${MrtDoors.numberAtHtml(p.numberAt)}</span></div></div>`
        : `<p class="mcNote">${esc(I18n.t('mapCard.noDoorsPlatform', 'No door details for this platform yet.'))}</p>`) +
      (p.cross.length ? `<p class="mcNote">${ico('swap')} ${esc(I18n.t('mapCard.across', 'Across the platform: {lines}', { lines: listText(p.cross) }))}</p>` : '');
  }

  // A station's card body (the header, how crowded it is, its lifts, the trains and the doors) drawn
  // into `body`, for Explorer's bubble (stationCard) and the trip's sheet (openSheet) alike.
  //   alive()   whether to go on: false once the card or sheet has gone, which stops its refreshing
  //   place()   called after each redraw, as the card's size changes
  //   foot      the buttons under it, as html
  // The page among `slides` for a trip's ride through the station, `way` { line, next, prev }
  // (js/trip.js, wayAt): on its line, the platform whose next station is the ride's; at the ride's
  // end, the one it came in on (whose next isn't the one before). Null if none fits. In step with
  // the app's RideWay.pageIn (map_card.dart).
  function pageFor(slides, way) {
    if (!way) return null;
    const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const idx = slides.map((_, i) => i);
    const on = idx.filter((i) => String(slides[i].line).toUpperCase() === way.line);
    if (way.next) {
      const to = norm(way.next);
      for (const pool of [on, idx]) {
        const hit = pool.find((i) => norm(slides[i].next) === to);
        if (hit !== undefined) return hit;
      }
    }
    if (way.prev && on.length > 1) {
      const from = norm(way.prev);
      const away = on.filter((i) => norm(slides[i].next) !== from);
      if (away.length && away.length < on.length) return away[0];
    }
    return on.length ? on[0] : null;
  }

  async function stationInto(st, body, { alive, place, foot, way }) {
    const codes = st.codes.map((c) => `<span class="lineCode" style="${lineStyle(colourOf(c))}">${esc(c)}</span>`).join('');
    const top = head(`<div class="mcTitle"><strong>${esc(st.name)}</strong><span class="mcCodes">${codes}</span>${mineHtml({ lat: st.lat, lng: st.lng })}</div>`) + detailsHtml();
    body.innerHTML = `${top}<p class="mcNote">${esc(I18n.t('mapCard.findingDoors', 'Finding the doors…'))}</p>${foot}`;
    place();
    // The doors and the trains together; the trains asked again every half a minute while the
    // card's open, the minutes counting down between.
    let trains = null;
    // How crowded it is (js/crowd.js), filled in once it's in, and with each redraw.
    let crowd = '';
    const crowdNow = () => window.Crowd?.cardHtml(st.codes, (c) => lineStyle(colourOf(c))).catch(() => '') ?? Promise.resolve('');
    const fillCrowd = () => {
      const slot = body.querySelector('.mcCrowdSlot');
      if (slot) { slot.innerHTML = crowd + (window.Lifts?.cardHtml(st.codes) || ''); place(); }
    };
    window.Lifts?.load().then(() => { if (alive()) fillCrowd(); }).catch(() => {});
    const [, got] = await Promise.all([MrtDoors.load(), window.Trains ? Trains.load(st.codes).catch(() => null) : null]);
    trains = got;
    if (!alive()) return;
    crowdNow().then((html) => { if (!alive()) return; crowd = html; fillCrowd(); });
    const slides = MrtDoors.station(st.codes);
    // Train platforms no doors page goes the way of: listed under the pages.
    const others = () => (trains?.platforms || []).filter((t) => !slides.some((p) => trainsOf(trains, p).includes(t)));
    const othersHtml = () => others().map((t) => platformTrainsHtml(trains, t)).join('');
    const keep = () => {
      const timer = setInterval(async () => {
        if (!alive()) return clearInterval(timer);
        const fresh = window.Trains ? await Trains.load(st.codes).catch(() => null) : null;
        if (!alive()) return clearInterval(timer);
        if (fresh) trains = fresh;
        redraw();
        crowdNow().then((html) => { if (!alive()) return; crowd = html; fillCrowd(); });
      }, 15 * 1000);
    };
    let redraw = () => {};
    if (!slides.length) {
      redraw = () => {
        body.innerHTML = top + `<div class="mcCrowdSlot">${crowd}${window.Lifts?.cardHtml(st.codes) || ''}</div>` + (trains?.platforms?.length ? trainsNote(trains) + othersHtml() : '') +
          `<p class="mcNote">${esc(I18n.t('mapCard.noDoorsStation', 'No door details for this station yet.'))}</p>${foot}`;
        place();
      };
      redraw();
      return keep();
    }
    let i = pageFor(slides, way) ?? 0;
    body.innerHTML = top +
      `<div class="mcCrowdSlot">${crowd}${window.Lifts?.cardHtml(st.codes) || ''}</div>` +
      trainsNote(trains) +
      `<div class="mcCarousel">` +
      `<button class="mcArrow" type="button" data-mc-step="-1" aria-label="Previous direction">${ico('back')}</button>` +
      `<div class="mcSlide" aria-live="polite"></div>` +
      `<button class="mcArrow" type="button" data-mc-step="1" aria-label="Next direction">${ico('forward')}</button>` +
      `</div><p class="mcCount"></p><div class="mcOthers"></div>${foot}`;
    const slide = body.querySelector('.mcSlide');
    const show = (step = 0) => {
      i = (i + step + slides.length) % slides.length;
      slide.innerHTML = slideHtml(slides[i], trains);
      body.querySelector('.mcOthers').innerHTML = othersHtml();
      slide.classList.remove('fromLeft', 'fromRight');
      if (step) {
        void slide.offsetWidth;
        slide.classList.add(step > 0 ? 'fromRight' : 'fromLeft');
      }
      body.querySelector('.mcCount').textContent = `${i + 1} of ${slides.length}`;
      body.querySelectorAll('.mcArrow').forEach((b) => { b.hidden = slides.length < 2; });
      place();
    };
    body.addEventListener('click', (e) => {
      const b = e.target.closest('[data-mc-step]');
      if (b) show(Number(b.dataset.mcStep));
    });
    // A swipe across the page turns it too.
    let x0 = null;
    slide.addEventListener('pointerdown', (e) => { x0 = e.clientX; });
    slide.addEventListener('pointerup', (e) => {
      if (x0 != null && Math.abs(e.clientX - x0) > 40) show(e.clientX < x0 ? 1 : -1);
      x0 = null;
    });
    show();
    redraw = () => show(0);
    keep();
  }

  async function stationCard(st) {
    const body = frame(I18n.t('mapCard.station', '{name} station', { name: st.name }));
    at = [st.lat, st.lng];
    dest = { label: I18n.t('mapCard.station', '{name} station', { name: st.name }), lat: st.lat, lng: st.lng };
    const mine = token;
    return stationInto(st, body, { alive: () => mine === token, place, foot: foot() });
  }

  // ---------- a station's sheet, over a trip ----------

  // The same card as a sheet from the bottom (js/trip.js, a station on the timeline): the trip
  // carries on underneath. No arrows to the next stations, no Directions: Show on the map instead,
  // which closes the sheet and calls `onMap(pick)` (LiveMap.exploreAt). `pick` is { kind:
  // 'station', name, codes, lat, lng }; `way` { line, next, prev }, the ride's way through it,
  // opens it on that platform's page (pageFor).
  let sheetToken = 0;
  let sheetBound = false;
  function openSheet(pick, { onMap, way } = {}) {
    const box = document.getElementById('stationSheet');
    const body = document.getElementById('stationSheetBody');
    if (!box || !body || pick?.kind !== 'station') return;
    const mine = ++sheetToken;
    const label = I18n.t('mapCard.station', '{name} station', { name: pick.name });
    box.querySelector('.modal').setAttribute('aria-label', label);
    if (!sheetBound) {
      sheetBound = true;
      box.addEventListener('click', (e) => {
        if (e.target.closest('[data-mc-close]')) window.closeModal('stationSheet');
        else if (e.target.closest('[data-mc-map]')) {
          const go = box._onMap;
          const to = box._pick;
          // Closing the sheet steps the page's history back; what opens after waits for that
          // (as js/map.js, afterClose, does), or the step would close it again.
          const stepsBack = history.state?.modal === 'stationSheet';
          if (stepsBack) window.addEventListener('popstate', () => setTimeout(() => go && to && go(to), 0), { once: true });
          window.closeModal('stationSheet');
          if (!stepsBack && go && to) go(to);
        }
      });
      // Whichever way it closes (Back, Escape, the backdrop), its refreshing stops.
      box.addEventListener('modalclose', () => { sheetToken++; });
    }
    box._onMap = onMap;
    box._pick = pick;
    const mapBtn = `<button class="btn mcGo" type="button" data-mc-map>${ico('map')} ${esc(I18n.t('mapCard.showOnMap', 'Show on the map'))}</button>`;
    body.innerHTML = '';
    window.openModal('stationSheet');
    return stationInto(pick, body, { alive: () => mine === sheetToken, place: () => {}, foot: mapBtn, way });
  }

  // ---------- opening ----------

  // `pick` is { kind: 'stop', code }, { kind: 'campus', key } or { kind: 'station', name, codes,
  // lat, lng }. Folded with a route up; `hopped` from the card next door, it stays as that was.
  function open(pick, hostNow, hopped = false) {
    host = hostNow;
    if (!hopped) folded = !!window.MapRoute?.now();
    // A followed bus is kept only where it calls; a followed shuttle route where it stops.
    if (follow && pick?.kind === 'stop' && !follow.startsWith('campus:') && !(window.BusNet?.isReady() && BusNet.servicesAtStop(pick.code).includes(follow))) follow = null;
    if (follow?.startsWith('campus:') && !((pick?.kind === 'stop' ? window.Campus?.at(pick.code) : pick?.kind === 'campus' ? window.Campus?.at(pick.key) : null)?.routes || []).some(({ route }) => `campus:${route.key}` === follow)) follow = null;
    if (pick?.kind === 'station') follow = null;
    current = pick;
    const shown = pick?.kind === 'stop' ? stopCard(pick.code) : pick?.kind === 'campus' ? campusCard(pick.key) : pick?.kind === 'station' ? stationCard(pick) : null;
    loadHops(pick);
    // Arrows follow: the arrows again for the bus picked.
    card?.addEventListener('change', (e) => {
      if (!e.target.matches('[data-mc-follow]')) return;
      follow = e.target.value || null;
      loadHops(current);
    });
    return shown;
  }

  window.MapCard = { open, close, place, openSheet, pageFor, isOpen: () => !!card };
})();
