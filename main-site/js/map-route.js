// A bus's whole route on Explorer (js/map.js; docs/explorer-bus-route-spec.md): its road, its
// stops, and its buses where they are now. Picked by number (Explorer's Bus route button,
// #busRouteModal), by a bus's pill on a stop's card (js/map-card.js), by Show on map in the bus's
// Route window (script.js), or by a link, #busmap/14 or #busmap/14/2.
//
//   MapRoute.show(no, dir, host)  the route up, one way of it: `host` is Explorer's { ink, panel,
//                                 follow, redraw } (js/map.js)
//   MapRoute.clear()              put away, and nothing more asked for
//   MapRoute.now()                { service, dir } of the one up, or null
//   MapRoute.callsAt(code)        whether the way up calls at this stop
//   MapRoute.openPicker(typed)    the sheet to type a bus number in
//
// The road is /api/road's through the stops in order, PART_POINTS at most a request, kept for the
// page view; straight from stop to stop until it's in, or without it. The other bus stops are put
// away meanwhile (js/map.js, drawDots), and Explorer's `busroutechange` event says the route's
// gone up, changed or been put away.
//
// Its buses: LTA only gives where a bus is in the arrivals at a stop ahead of it, three buses a
// stop. So the last stop is asked for, which gives the buses nearest behind it; then the last stop
// the furthest back of those has passed, and so on to the start (findBuses). MAX_ASKS requests a
// round at most (a stop that doesn't answer is asked once more), a round every EVERY_MS, never two at once, and none while the page is hidden or
// once the route's put away.
//
// Keep in step with flutter/lib/features/map/map_route.dart.
// Plain script: exports go on window.
(function () {
  const $ = (sel) => document.querySelector(sel);

  const PART_POINTS = 100;
  const MAX_ASKS = 10;
  const EVERY_MS = 30 * 1000;
  // A bus this near one already found is the same one, from another stop's arrivals.
  const SAME_M = 60;
  // A bus further than this from the route isn't on it. Without the road, a long stretch between
  // two stops has room to bend away from the straight line (as in js/network.js).
  const ON_ROUTE_M = 500;
  const BEND_SHARE = 0.3;
  // Stretches this near to equally near (the two sides of one road): the one that fits the bus's
  // ETA is it, at the planner's speed (js/network.js, metresAlong).
  const TIE_M = 60;
  const BUS_M_PER_MIN = 250;
  // A bus without a position is guessed at by its ETA, at a crawl: too near the stop asked only costs
  // a request, too far back would skip the buses between.
  const CRAWL_M_PER_MIN = 150;
  // A bus found again this near where it was is drawn gliding there, rather than afresh.
  const GLIDE_WITHIN_M = 1500;
  const GLIDE_MS = 900;
  // A bus further back than a round got to stays where it was last seen, for this long.
  const KEEP_MS = 3 * EVERY_MS;
  // Navy, as the map's own marks are (js/map-marks.js): no train line's colour, so it isn't taken
  // for one. In step with .mapRouteNo in style.css.
  const COLOUR = '#14213d';
  const MATCHES = 20;

  const metres = (a, b) => BusNet.haversine(a, b);

  // ---------- the route and its buses, worked out (no map, for the checks too) ----------

  // One way of a bus's route: { codes, points, cum, ends, shared, unsure }, a stop it passes twice in
  // it twice, `cum` the metres to each stop, `ends` where its buses say they're going, and `shared`
  // the stops the other way calls at too. `unsure` is those of them where the two ways come in from
  // different stops but say they're going to the same place, so nothing tells their buses apart: the
  // interchange of a loop that runs both ways round (382).
  function wayOf(service, dir, coordOf) {
    const all = BusNet.rideStops(service, dir);
    const codes = all.filter((c) => coordOf(c));
    const points = codes.map(coordOf);
    const cum = [0];
    for (let i = 1; i < points.length; i++) cum.push(cum[i - 1] + metres(points[i - 1], points[i]));
    const otherWays = BusNet.directions(service).filter((d) => d !== dir);
    const others = otherWays.flatMap((d) => BusNet.runStops(service, d));
    const sameEnd = otherWays.some((d) => endOf(service, d) === endOf(service, dir));
    const shared = new Set(all.filter((c) => others.includes(c)));
    return {
      codes, points, cum, shared,
      ends: new Set([all[all.length - 1], endOf(service, dir)].filter(Boolean)),
      unsure: new Set(sameEnd ? all.filter((c, i) => i > 0 && shared.has(c) && !shared.has(all[i - 1])) : []),
    };
  }

  // A run's points in pieces of at most `max`, each starting where the last ended.
  function roadParts(points, max = PART_POINTS) {
    const parts = [];
    for (let i = 0; i < points.length - 1; i += max - 1) parts.push(points.slice(i, i + max));
    return parts;
  }

  // How far a point is from each stretch of a line: { s, t, raw, off } for stretch s, t along it
  // (`raw` before it's held to the stretch) and off it in metres.
  function stretches(points, at, upTo = points.length - 1) {
    const kx = 111320 * Math.cos((at[0] * Math.PI) / 180);
    const ky = 110540;
    const out = [];
    for (let s = 0; s < upTo; s++) {
      const ax = (points[s][1] - at[1]) * kx, ay = (points[s][0] - at[0]) * ky;
      const dx = (points[s + 1][1] - points[s][1]) * kx, dy = (points[s + 1][0] - points[s][0]) * ky;
      const len2 = dx * dx + dy * dy;
      const raw = len2 ? -(ax * dx + ay * dy) / len2 : 0;
      const t = Math.max(0, Math.min(1, raw));
      out.push({ s, t, raw, off: Math.hypot(ax + t * dx, ay + t * dy) });
    }
    return out;
  }

  // Where a bus still to come to the way's `target`-th stop is on it: { passed, next, along, left,
  // leftNext }, the last stop it's passed (-1 before the first) and the next, how far along it's
  // got, and the metres to the target and to the next stop. Null off the route.
  function placeOn(way, target, at, etaMs = null) {
    const near = stretches(way.points, at, target);
    const onIt = way.road
      ? stretches(way.road, at).some((f) => f.off <= ON_ROUTE_M)
      : near.some((f) => f.off <= Math.max(ON_ROUTE_M, BEND_SHARE * (way.cum[f.s + 1] - way.cum[f.s])));
    if (!near.length || !onIt) return null;
    const nearest = Math.min(...near.map((f) => f.off));
    const expect = etaMs == null ? null : (Math.max(0, etaMs) / 60000) * BUS_M_PER_MIN;
    let best = null;
    for (const f of near) {
      const along = way.cum[f.s] + f.t * (way.cum[f.s + 1] - way.cum[f.s]);
      const fit = { f, along, left: way.cum[target] - along };
      if (expect == null ? !best || f.off < best.f.off : f.off <= nearest + TIE_M && (!best || Math.abs(fit.left - expect) < Math.abs(best.left - expect))) best = fit;
    }
    const passed = best.f.s === 0 && best.f.raw < 0 ? -1 : best.f.s;
    return { passed, next: passed + 1, along: best.along, left: best.left, leftNext: way.cum[passed + 1] - best.along };
  }

  // Which of the way's stops a bus in the arrivals at its `asked`-th is coming to, or null when it
  // isn't this way's. At a stop both ways share, only a bus bound for this way's end is; at one
  // passed twice, `visit` says which time; at the start again, one waiting to leave isn't yet.
  function targetOf(way, asked, bus) {
    const code = way.codes[asked];
    if (way.shared.has(code) && (!way.ends.has(bus.dest) || way.unsure?.has(code))) return null;
    const times = way.codes.flatMap((c, i) => (c === code ? [i] : []));
    const target = times.length < 2 ? asked : bus.visit === 2 ? times[1] : bus.visit === 1 ? times[0] : asked;
    return target > 0 ? target : null;
  }

  const hasPlace = (bus) => !bus.rough && !!bus.lat && !!bus.lng;

  // Every bus on the way, furthest back last. `ask(code)` gives the bus's own entries in a stop's
  // arrivals ([{ next, next2, next3 }, ...], /api/bus-arrivals), or throws; `alive()` false stops
  // it. { buses: [{ at, passed, next, along, min, load }], asks, failed, from }. A stop that doesn't
  // answer is asked once more. `failed` when that leaves no buses at all; otherwise `from` is the stop
  // it got no further back than, there or at `max` requests, null when it got to the start.
  async function findBuses(way, ask, { max = MAX_ASKS, alive = () => true } = {}) {
    const buses = [];
    const last = way.codes.length - 1;
    let asks = 0;
    let i = last;
    let from = null;
    let again = false;
    while (i > 0 && alive()) {
      if (asks >= max) { from = i; break; }
      let entries;
      asks++;
      try {
        entries = await ask(way.codes[i]);
      } catch {
        if (!again && asks < max && alive()) { again = true; continue; }
        if (!buses.length) return { buses, asks, failed: true, from: i };
        from = i;
        break;
      }
      again = false;
      let ours = 0;
      let others = 0;
      let back = null; // the last stop passed by the furthest back with a live position
      let guess = null; // and by the furthest back without one, asked from only when there's none with
      for (const bus of (entries || []).flatMap((e) => [e.next, e.next2, e.next3])) {
        if (bus?.eta_ms == null) continue;
        const target = targetOf(way, i, bus);
        if (target == null) { others++; continue; }
        ours++;
        if (hasPlace(bus)) {
          const at = [bus.lat, bus.lng];
          const on = placeOn(way, target, at, bus.eta_ms);
          if (!on) continue;
          back = Math.min(back ?? i - 1, on.passed);
          if (!buses.some((b) => metres(b.at, at) <= SAME_M)) {
            buses.push({ at, passed: on.passed, next: on.next, along: on.along, min: Math.round((bus.eta_ms / 60000) * (on.left > 0 ? Math.min(1, on.leftNext / on.left) : 1)), load: bus.load });
          }
        } else {
          // No position, so not drawn; but one that's likely on its way may have more behind it.
          const along = way.cum[target] - (bus.eta_ms / 60000) * CRAWL_M_PER_MIN;
          if (along <= 0) continue;
          guess = Math.min(guess ?? i - 1, way.cum.filter((m) => m <= along).length - 1);
        }
      }
      back ??= guess;
      // None of this way's: at the end (LTA often lists only the buses leaving it) or a stop the
      // other way crowds out, the stop before it is asked instead.
      if (!ours && (i === last || others)) { i--; continue; }
      // Fewer than three and nothing else in their place: there are no more behind.
      if (back == null || (ours < 3 && !others)) break;
      i = back;
    }
    buses.sort((a, b) => b.along - a.along);
    return { buses, asks, failed: false, from };
  }

  // The buses found now matched to those on the map, each to the nearest not yet taken: the ids to
  // keep, null for a new one.
  function matchBuses(before, found) {
    const free = new Set(before.keys());
    return found.map((b) => {
      let best = null;
      let bestM = GLIDE_WITHIN_M;
      for (const id of free) {
        const m = metres(before.get(id), b.at);
        if (m < bestM) [best, bestM] = [id, m];
      }
      if (best != null) free.delete(best);
      return best;
    });
  }

  // ---------- on the map ----------

  const roads = new Map(); // "14:1" -> its road, or null where a piece has none, this page view
  let host = null;
  let up = null; // { service, dir, way, line, casing }
  let token = 0;
  let marks = new Map(); // id -> { mark, at, frame, bus }
  let nextId = 1;
  let openId = null; // the bus whose words are showing

  const coordOf = (code) => {
    const s = (typeof stopsIndex === 'undefined' ? null : stopsIndex)?.[code];
    return s?.lat != null && s?.lng != null ? [s.lat, s.lng] : null;
  };
  const changed = () => window.dispatchEvent(new Event('busroutechange'));
  const now = () => (up ? { service: up.service, dir: up.dir } : null);
  const callsAt = (code) => !!up && BusNet.runStops(up.service, up.dir).includes(code);
  const isLoop = (service) => { const t = BusNet.terminals(service); return !!(t.loop || (t.origin && t.origin === t.dest)); };
  const endOf = (service, dir) => { const stops = BusNet.rideStops(service, dir); return BusNet.serviceInfo(service)?.dirs?.[dir]?.[1] || stops[stops.length - 1]; };
  // A loop that runs both ways round (358, 382) starts and ends at the one place either way, so each
  // way goes by its first stop out.
  const bothWaysRound = (service) => isLoop(service) && BusNet.directions(service).length > 1;
  const viaText = (service, dir) => I18n.t('mapRoute.via', 'Via {stop}', { stop: BusNet.stopName(BusNet.runStops(service, dir)[1]) });
  const loopText = (service, dir) => [serviceEndsText(service), bothWaysRound(service) && viaText(service, dir)].filter(Boolean).join(' · ');
  // Where it's going, for the stop card's row, and for the way switch.
  const headingText = (service, dir) => (isLoop(service) ? loopText(service, dir) : I18n.t('mapRoute.to', 'To {stop}', { stop: BusNet.stopName(endOf(service, dir)) }));
  const wayText = (service, dir) => (isLoop(service) ? viaText(service, dir) : headingText(service, dir));

  // False when there's no such bus, or no route list to find it in.
  async function show(service, dir, hostNow) {
    const mine = ++token;
    try {
      await ensureStopsIndex();
      await BusNet.load(stopsIndex);
    } catch {
      return false;
    }
    if (mine !== token) return true;
    service = BusNet.spelled(service);
    if (!service) return false;
    const dirs = BusNet.directions(service);
    if (!dirs.includes(dir)) dir = dirs[0];
    const way = wayOf(service, dir, coordOf);
    if (way.points.length < 2) return false;
    takeDown();
    host = hostNow;
    const key = `${service}:${dir}`;
    way.road = roads.get(key) || null;
    up = { service, dir, way };
    const { ink } = host;
    const path = way.road || way.points;
    up.casing = ink.line('lines', path, { color: '#fff', weight: 10, opacity: 0.95 });
    up.line = ink.line('lines', path, { color: COLOUR, weight: 6 });
    const drawn = new Set();
    way.codes.forEach((code, i) => {
      if (drawn.has(code)) return;
      drawn.add(code);
      ink.dot('stops', way.points[i], { radius: 6, far: 2.5, stroke: COLOUR, weight: 3, fill: '#fff', label: BusNet.stopName(code), pick: { kind: 'stop', code } });
    });
    drawBar();
    host.redraw();
    host.follow(false);
    ink.fit(path, pads(), 18);
    changed();
    if (!roads.has(key)) findRoad(key, way, mine);
    startRounds();
    return true;
  }

  // Clear of the bars at the top and bottom, and of the buttons down the side.
  const pads = () => ({ top: 90, left: 30, right: 70, bottom: ($('#mapRouteBar').offsetHeight || 120) + 40 });

  // The road, piece by piece: a piece without one stays straight. Kept only once every piece has
  // answered, so one that didn't is asked for again the next time.
  async function findRoad(key, way, mine) {
    const parts = roadParts(way.points);
    const got = await Promise.all(parts.map(async (pts) => {
      const r = await fetch(`/api/road?points=${encodeURIComponent(pts.map(([a, b]) => `${a.toFixed(5)},${b.toFixed(5)}`).join(';'))}`);
      if (!r.ok) throw new Error(`road ${r.status}`);
      return (await r.json())?.path || null;
    }).map((p) => p.catch(() => undefined)));
    const any = got.some((p) => p?.length >= 2);
    const road = any ? got.flatMap((p, i) => (p?.length >= 2 ? p : parts[i])) : null;
    if (!got.includes(undefined)) roads.set(key, road);
    if (!road || mine !== token || up?.way !== way) return;
    way.road = road;
    up.casing.set(road);
    up.line.set(road);
  }

  function takeDown() {
    stopRounds();
    if (!up) return;
    up = null;
    openId = null;
    for (const m of marks.values()) cancelAnimationFrame(m.frame);
    marks = new Map();
    for (const group of ['lines', 'stops', 'buses']) host.ink.clear(group);
  }

  function clear() {
    token++;
    if (!up) return;
    const focused = $('#mapRouteBar').contains(document.activeElement);
    takeDown();
    drawBar();
    host.redraw();
    changed();
    if (focused) $('#mapBusRoute').focus({ preventScroll: true });
  }

  // ---------- the bar at the bottom ----------

  function drawBar() {
    const bar = $('#mapRouteBar');
    bar.hidden = !up;
    $('#mapPanel').classList.toggle('routeUp', !!up);
    if (!up) return;
    const { service, dir } = up;
    const name = I18n.t('favs.bus', 'Bus {no}', { no: service });
    const ends = isLoop(service) ? loopText(service, dir) : dirLabel(service, dir);
    bar.setAttribute('aria-label', `${name}, ${ends}`);
    $('#mapRouteNo').textContent = name;
    $('#mapRouteEnds').textContent = ends;
    const dirs = BusNet.directions(service);
    const ways = $('#mapRouteWays');
    ways.hidden = dirs.length < 2;
    ways.innerHTML = ways.hidden ? '' : dirs.map((d) => `<button type="button" class="tab${d === dir ? ' active' : ''}" aria-pressed="${d === dir}" data-mr-dir="${d}">${escapeHtml(wayText(service, d))}</button>`).join('');
    size();
  }

  // The buttons and the map's credit keep clear of the bar, however tall its words make it.
  function size() {
    if (up) $('#mapPanel').style.setProperty('--route-bar', `${$('#mapRouteBar').offsetHeight}px`);
  }

  // The live line, and what a screen reader's told: the bus, where it's going and its count as a
  // route goes up, then only the count, only when it changes.
  let said = null;
  function sayLive(text, count) {
    $('#mapRouteLive').textContent = text;
    if (count !== said) {
      $('#mapRouteSay').textContent = said == null ? `${I18n.t('favs.bus', 'Bus {no}', { no: up.service })}. ${headingText(up.service, up.dir)}. ${count}` : count;
      said = count;
    }
    size();
  }
  // `short` when the round didn't get back to the start, so there may be more.
  const countText = (n, short) => (short ? I18n.t('mapRoute.countAtLeast', 'At least {n} on the way', { n }) : n === 0 ? I18n.t('mapRoute.noBuses', 'No buses on the way now') : n === 1 ? I18n.t('mapRoute.countOne', '1 bus on the way') : I18n.t('mapRoute.count', '{n} buses on the way', { n }));
  const liveText = (n, at, short) => {
    const time = When.clock(at);
    if (short) return I18n.t('mapRoute.liveAtLeast', 'At least {n} on the way, as of {time}', { n, time });
    return n === 0 ? countText(0) : n === 1 ? I18n.t('mapRoute.liveOne', '1 bus on the way, as of {time}', { time }) : I18n.t('mapRoute.live', '{n} buses on the way, as of {time}', { n, time });
  };
  function sayOffline() {
    const text = I18n.t('mapRoute.offline', 'Live buses need a connection.');
    drawBuses([]);
    sayLive(text, text);
  }

  // ---------- rounds ----------

  let timer = null;
  let calling = null; // the round under way's AbortController
  let askedAt = 0;

  function startRounds() {
    stopRounds();
    askedAt = 0;
    said = null;
    $('#mapRouteSay').textContent = '';
    sayLive(I18n.t('mapRoute.finding', 'Finding its buses…'), null);
    round();
  }

  function stopRounds() {
    clearTimeout(timer);
    timer = null;
    calling?.abort();
    calling = null;
  }

  // The next round, EVERY_MS after the last began.
  function wait() {
    clearTimeout(timer);
    timer = setTimeout(round, Math.max(0, askedAt + EVERY_MS - Date.now()));
  }

  async function round() {
    if (!up || calling || document.visibilityState === 'hidden') return;
    askedAt = Date.now();
    if (window.Offline?.on()) {
      sayOffline();
      return wait();
    }
    const { service, way } = up;
    const mine = calling = new AbortController();
    const alive = () => calling === mine;
    const ask = async (code) => {
      const r = await fetch(`/api/bus-arrivals?stop=${encodeURIComponent(code)}&service=${encodeURIComponent(service)}`, { cache: 'no-store', signal: mine.signal });
      if (!r.ok) throw new Error(`arrivals ${r.status}`);
      return ((await r.json())?.services || []).filter((s) => String(s.serviceNo).toUpperCase() === service.toUpperCase());
    };
    const { buses, failed, from } = await findBuses(way, ask, { alive });
    if (!alive()) return;
    calling = null;
    if (failed) sayOffline();
    else {
      for (const b of buses) b.seen = askedAt;
      if (from != null) buses.push(...keptBuses(buses, way.cum[from]));
      drawBuses(buses);
      sayLive(liveText(buses.length, askedAt, from != null), countText(buses.length, from != null));
    }
    wait();
  }

  document.addEventListener('visibilitychange', () => {
    if (!up) return;
    if (document.visibilityState === 'hidden') {
      // One cut short is asked for again as soon as the page is back.
      if (calling) askedAt = 0;
      stopRounds();
    } else wait();
  });
  window.Offline?.onChange(() => {
    if (!up) return;
    stopRounds();
    round();
  });

  // ---------- the buses ----------

  const still = () => !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  // What a bus's marker says: the next stop, the minutes to it, and how full it is.
  function busText(b) {
    const stop = BusNet.stopName(up.way.codes[b.next]);
    const at = b.min < 1 ? I18n.t('mapRoute.nextNow', 'Next stop {stop}, arriving', { stop }) : I18n.t('mapRoute.next', 'Next stop {stop}, about {m} min', { stop, m: b.min });
    return [at, loadWords(b.load)].filter(Boolean).join(' · ');
  }

  // The buses on the map a round didn't get back as far as, those before `along` metres of the way,
  // to stay as they were.
  function keptBuses(found, along) {
    const seen = matchBuses(new Map([...marks].map(([id, m]) => [id, m.at])), found);
    return [...marks].filter(([id, { bus }]) => !seen.includes(id) && bus.along < along && askedAt - bus.seen <= KEEP_MS).map(([, m]) => m.bus);
  }

  // Kept and moved where it's the same bus as last round, so one with its words open, or the
  // focus on it, stays so.
  function drawBuses(buses) {
    const ids = matchBuses(new Map([...marks].map(([id, m]) => [id, m.at])), buses);
    for (const [id, m] of marks) {
      if (ids.includes(id)) continue;
      cancelAnimationFrame(m.frame);
      m.mark.remove();
      marks.delete(id);
      if (openId === id) openId = null;
    }
    buses.forEach((b, i) => {
      let id = ids[i];
      if (id == null) {
        id = nextId++;
        marks.set(id, { at: b.at, mark: host.ink.mark('buses', b.at, { ...MapMarks.bus(id), z: 9 }) });
      } else glide(marks.get(id), b.at);
      marks.get(id).bus = b;
      const el = markEl(id);
      if (!el) return;
      const text = busText(b);
      el.className = `markBus ${loadTextClass(b.load)}`;
      el.setAttribute('aria-label', `${I18n.t('favs.bus', 'Bus {no}', { no: up.service })}. ${text}`);
      el.querySelector('.markBusTip').textContent = text;
    });
    openBus(openId);
  }
  const markEl = (id) => document.querySelector(`#liveMap [data-mr-bus="${id}"]`);

  function glide(m, to) {
    cancelAnimationFrame(m.frame);
    const from = m.at;
    m.at = to;
    if (still()) return m.mark.set(to);
    let start = null;
    const step = (t) => {
      start ??= t;
      const f = Math.min(1, (t - start) / GLIDE_MS);
      const e = f * (2 - f);
      m.mark.set([from[0] + (to[0] - from[0]) * e, from[1] + (to[1] - from[1]) * e]);
      if (f < 1) m.frame = requestAnimationFrame(step);
    };
    m.frame = requestAnimationFrame(step);
  }

  // One bus's words over it, moved along to stay on the screen; null for none.
  function openBus(id) {
    openId = id;
    for (const other of marks.keys()) {
      const el = markEl(other);
      if (!el) continue;
      const on = other === id;
      el.setAttribute('aria-expanded', String(on));
      const mark = el.closest('.sgMark');
      if (mark) mark.style.zIndex = on ? '12' : '9';
      if (!on) continue;
      const tip = el.querySelector('.markBusTip');
      tip.style.setProperty('--tip-x', '0px');
      const box = tip.getBoundingClientRect();
      const panel = $('#mapPanel').getBoundingClientRect();
      const x = box.left < panel.left + 8 ? panel.left + 8 - box.left : box.right > panel.right - 8 ? panel.right - 8 - box.right : 0;
      tip.style.setProperty('--tip-x', `${x}px`);
    }
  }

  // ---------- picking one by its number ----------

  const input = $('#busRouteInput');
  const list = $('#busRouteList');
  let loadFailed = false; // the route list never came
  // Esc puts the list away (wireCombobox, wired after this), then the sheet.
  input.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !list.hidden) return;
    e.preventDefault();
    window.closeModal('busRouteModal');
  }, true);
  window.wireCombobox?.(input, list);

  function matches() {
    const q = input.value.trim();
    const found = BusNet.matchServices(q, MATCHES);
    list.innerHTML = found.map((no) => `<div class="acItem acService" data-mr-pick="${escapeHtml(no)}">` +
      `<span class="code">${ico('bus')} ${escapeHtml(I18n.t('favs.bus', 'Bus {no}', { no }))}</span>` +
      `<span class="name">${escapeHtml(serviceEndsText(no))}</span></div>`).join('');
    list.hidden = !found.length;
    const note = $('#busRouteNote');
    note.textContent = !q || found.length ? '' : BusNet.isReady() ? I18n.t('mapRoute.none', 'No bus starts with {q}.', { q }) : loadFailed ? I18n.t('route.loadFailed', 'Could not load route information.') : I18n.t('mapRoute.loading', 'Loading bus routes…');
    return found;
  }

  function openPicker(typed = '') {
    input.value = typed;
    loadFailed = false;
    window.openModal('busRouteModal');
    input.focus();
    matches();
    // The route list, if it isn't in yet.
    if (!BusNet.isReady()) ensureStopsIndex().then(() => BusNet.load(stopsIndex)).then(matches, () => { loadFailed = true; matches(); });
  }

  function pick(no) {
    window.closeModal('busRouteModal');
    window.LiveMap.bus(no);
  }

  input.addEventListener('input', matches);
  input.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const first = matches()[0];
    if (first) pick(first);
  });
  list.addEventListener('click', (e) => {
    const row = e.target.closest('[data-mr-pick]');
    if (row) pick(row.dataset.mrPick);
  });
  $('#mapBusRoute').addEventListener('click', () => openPicker());

  // ---------- the bar's and the buses' taps ----------

  $('#mapRouteClose').addEventListener('click', clear);
  $('#mapRouteWays').addEventListener('click', async (e) => {
    const dir = Number(e.target.closest('[data-mr-dir]')?.dataset.mrDir);
    if (!up || !dir || dir === up.dir) return;
    await show(up.service, dir, host);
    $(`#mapRouteWays [data-mr-dir="${dir}"]`)?.focus({ preventScroll: true });
  });
  // Turned, bigger text, or shorter while a stop's card is open.
  new ResizeObserver(size).observe($('#mapRouteBar'));
  // Before the map has the tap, or it would open the stop under the bus as well.
  $('#liveMap').addEventListener('click', (e) => {
    const id = Number(e.target.closest?.('[data-mr-bus]')?.dataset.mrBus);
    if (!id) {
      if (openId != null) openBus(null);
      return;
    }
    e.stopPropagation();
    openBus(openId === id ? null : id);
  }, true);

  // The focus on a bus off the screen (Tab goes through them all) brings the map to it. The browser
  // scrolls the map's own box to the button instead, which would leave the map out of place.
  $('#liveMap').addEventListener('focusin', (e) => {
    const m = marks.get(Number(e.target.closest?.('[data-mr-bus]')?.dataset.mrBus));
    if (!m) return;
    const unscroll = () => { for (let el = e.target; el && el.id !== 'mapPanel'; el = el.parentElement) if (el.scrollLeft || el.scrollTop) el.scrollLeft = el.scrollTop = 0; };
    unscroll();
    requestAnimationFrame(unscroll);
    const panel = $('#mapPanel').getBoundingClientRect();
    const top = $('#mapPanel .mapTop').getBoundingClientRect().bottom - panel.top;
    const foot = $('#mapRouteBar').getBoundingClientRect().top - panel.top;
    const p = host.ink.toScreen(m.at);
    if (p.x < 16 || p.x > panel.width - 16 || p.y < top + 16 || p.y > foot - 16) host.ink.panTo(m.at, 350);
  });

  window.MapRoute = {
    show, clear, now, callsAt, openPicker, headingText,
    // For the checks (scripts/map-route-test.cjs).
    wayOf, roadParts, placeOn, targetOf, findBuses, matchBuses, MAX_ASKS, EVERY_MS,
  };
})();
