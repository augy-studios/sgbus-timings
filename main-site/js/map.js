// The live map: full screen over the page, following where you are, drawn by js/map-engine.js
// (MapLibre over OpenFreeMap's vector tiles, buildings in 3D when you tilt it with two fingers;
// OpenStreetMap's tiles as the fallback). It takes the place of sending you off to Google
// Maps, in three ways:
//
//   LiveMap.walkTo(place)   walking directions to a stop or place, turn by turn, from where
//                           you are: a stop's Directions (script.js), a walk in a nav
//                           (js/nav.js), #map/<stop> or #map/<lat>,<lng>~<name> links (the
//                           Telegram bot's Live map button). The route is /api/walk's, asked
//                           for again if you stray from it.
//   LiveMap.trip()          the trip being followed (js/trip.js): every ride and walk on it,
//                           the stops, where you get off, and you. A bus ride along its road
//                           (Trip.road), a train along its track, a walk along its streets.
//   LiveMap.follow(data)    someone's shared trip (js/share.js): where they are, the way
//                           they're going and where to, updated as their link is.
//   LiveMap.exploreAt(pick) Explorer on a stop or station, its card open (a trip's station sheet,
//                           js/trip.js: Show on the map).
//   LiveMap.explore()       Explorer, from its Edge Tray button: no way to follow, just every bus
//                           stop and MRT and LRT station as a dot, and you, over the MRT and
//                           LRT lines in their colours. A tap on a dot opens its card
//                           (js/map-card.js): a stop's buses, a station's doors. Its Save the
//                           map button keeps Singapore's map for offline (js/map-save.js).
//                           Its Layers button turns each of those off or on (#layersModal,
//                           LAYERS_KEY). Its Bus route button draws a bus's whole route and
//                           its buses now (js/map-route.js), as a bus's pill on a stop's card does.
//                           NUS's and NTU's campus shuttles too (js/campus.js): each route a
//                           thin line in its colour, and the campus stops LTA hasn't got as
//                           dots of their own, whose card has the routes' timetables. A route
//                           past its last day (shuttles.json's `ends`, help desk #22), and its
//                           own stops, are in a layer of their own, Discontinued shuttles: off
//                           until turned on, its line dashed, and in Layers only once one has
//                           ended.
//   LiveMap.bus(no, dir)    Explorer on a bus's route, one way of it: Show on map in the bus's
//                           Route window and #busmap/ links (script.js), and the button's sheet.
//   LiveMap.traffic(way)    the traffic on a bus's way, from wherever the site says there's
//                           traffic (Navigate, a trip, #traffic/ links from the Telegram bot):
//                           its road, orange where it's slow and red where it's jammed, by LTA's
//                           live speeds (/api/traffic), its incidents, and why, in words.
//
// LiveMap.walkTo(place, { cycle: true }) is the way by bike instead, for Navigate's Cycle it, and
// { drive: true } the way by car, for its Drive it.
//
// The stops and stations on a trip or a walk open the same card when tapped.
//
// It opens at street level, as close in as the map goes, on you (or on them, for a shared
// trip), and keeps following. Overview shows the whole way at once; Recentre goes back to
// street level and following.
//
// Made to stay light on a phone, as a map can easily make a page lag:
// - The map's code is only fetched the first time it opens, and sw.js keeps it.
// - What's drawn is made once and moved, never redrawn from scratch.
// - Fixes are drawn at most once every DRAW_MS, and the map only pans when you've moved a
//   fair way across it, so a fix a second doesn't mean a pan a second.
// - sw.js keeps every tile, style, font and sprite it's shown, so a place seen once comes back
//   instantly, and offline.
// - Nothing runs while the map's closed: no location, no timers.
// Plain script: this project does not use ES modules, so exports go on window.
(function () {
  const $ = (sel) => document.querySelector(sel);

  const DRAW_MS = 1000;
  // Panned to keep you on screen once you've moved this share of the way to its edge.
  const PAN_SHARE = 0.25;
  // On a walk: further than this from its route (beyond the fix's own accuracy) for
  // OFF_ROUTE_FIXES fixes running and the route's asked for again, at most every REROUTE_MS.
  const OFF_ROUTE_M = 35;
  const OFF_ROUTE_FIXES = 3;
  const REROUTE_MS = 20 * 1000;
  // This near the end of a walk and you're there.
  const ARRIVE_M = 25;
  // A fix rougher than this isn't drawn as where you are.
  const ROUGH_M = 200;
  const TRIP_EVERY_MS = 5000;
  // Street level: the closest OpenStreetMap's tiles go. Explorer opens further out, to see the
  // stops round about.
  const STREET_ZOOM = 19;
  const EXPLORE_ZOOM = 16;
  // A train ride's dot is the station within this of it.
  const STATION_M = 300;

  const COLOURS = { walk: '#2f7dff', cycle: '#0b8f8a', drive: '#5c6b7a', bus: '#1f9d55', train: '#7a4fd6', me: '#2f7dff', them: '#e8590c', done: '#9aa7a0' };
  // The traffic on a road, by how freely it flows (/api/traffic's flows): below SLOW_FLOW is slow,
  // below JAM_FLOW jammed. Keep in step with the trip's and Navigate's words for it.
  const JAM_FLOW = 0.4;
  const SLOW_FLOW = 0.7;
  const TRAFFIC_COLOURS = { jammed: '#d1242f', slow: '#f08c00', clear: '#1f9d55' };
  // Each MRT and LRT line's own colour, for a train leg without one. Keep in step with
  // LINE_COLORS in js/recents.js.
  const LINE_COLOURS = { EW: '#009645', CG: '#009645', NS: '#d42e12', NE: '#9900aa', CC: '#fa9e0d', CE: '#fa9e0d', DT: '#005ec4', TE: '#9d5b25', BP: '#748477', SE: '#748477', SW: '#748477', PE: '#748477', PW: '#748477' };

  // The map (js/map-engine.js): what's drawn goes in its groups, lines, stops, marks and me.
  let ink = null;
  let meDot = null;
  let meRing = null;
  let meCone = null;
  let destMark = null;

  let mode = null; // 'walk' | 'trip' | 'follow' | 'explore'
  let place = null; // where a walk goes: { lat, lng, label }
  let walk = null; // its route from /api/walk: { distance, minutes, path, steps, source }
  let walkFrom = null;
  let walkAsked = 0;
  let offRoute = 0;
  let here = null; // { lat, lng, accuracy, heading, t }
  let lastHere = null;
  let watchId = null;
  let drawTimer = null;
  let tripTimer = null;
  let followData = null;
  let following = true; // the map keeps you in view, until you move it yourself
  let pushed = false; // whether opening added a step to the page's history
  let builtTripLeg = null;
  let builtTripLegs = null; // the trip's legs as drawn, to redraw when it's changed (js/trip.js replan)
  let tripTrack = null; // the ride you're on's track or road, as { path, stops }
  let roadsDue = []; // the trip's bus rides still drawn straight, as { i, line }, till their road's in

  const routes = new Map(); // walks already asked for, this page view
  let walkCycle = false; // the walk being followed is by bike
  let walkDrive = false; // or by car

  // ---------- geometry ----------

  function metres(a, b) {
    const rad = (d) => (d * Math.PI) / 180;
    const h = Math.sin(rad(b[0] - a[0]) / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(rad(b[1] - a[1]) / 2) ** 2;
    return 6371000 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
  }

  // The nearest point on a line to `p`: { i, t, m, along } with i the segment, t how far along
  // it, m the metres off it, and along the metres from the line's start.
  function nearestOn(path, p) {
    const kx = 111320 * Math.cos((p[0] * Math.PI) / 180);
    const ky = 110540;
    let best = { i: 0, t: 0, m: Infinity, along: 0 };
    let run = 0;
    for (let i = 0; i < path.length - 1; i++) {
      const ax = path[i][1] * kx, ay = path[i][0] * ky;
      const dx = path[i + 1][1] * kx - ax, dy = path[i + 1][0] * ky - ay;
      const px = p[1] * kx - ax, py = p[0] * ky - ay;
      const len2 = dx * dx + dy * dy;
      const len = Math.sqrt(len2);
      const t = len2 ? Math.max(0, Math.min(1, (px * dx + py * dy) / len2)) : 0;
      const m = Math.hypot(px - t * dx, py - t * dy);
      if (m < best.m) best = { i, t, m, along: run + t * len };
      run += len;
    }
    return best;
  }

  function lengthOf(path) {
    let d = 0;
    for (let i = 0; i < path.length - 1; i++) d += metres(path[i], path[i + 1]);
    return d;
  }

  // Where the trip has you on a train ride, on its track ({ path, stops }, js/rail-tracks.js):
  // `pos` is a stop index with a fraction, as Trip has it, and you're that far along the track
  // between the two stations. Null without a position.
  function onTrack({ path, stops }, pos) {
    if (pos == null || !(pos >= 0)) return null;
    const last = stops.length - 1;
    const i = Math.min(last, Math.floor(pos));
    const j = Math.min(last, i + 1);
    const way = path.slice(stops[i], stops[j] + 1);
    let left = lengthOf(way) * Math.min(1, pos - i);
    for (let k = 0; k < way.length - 1; k++) {
      const d = metres(way[k], way[k + 1]);
      if (left <= d) {
        const f = d ? left / d : 0;
        return [way[k][0] + (way[k + 1][0] - way[k][0]) * f, way[k][1] + (way[k + 1][1] - way[k][1]) * f];
      }
      left -= d;
    }
    return way[way.length - 1];
  }

  function bearing(a, b) {
    const rad = (d) => (d * Math.PI) / 180;
    const y = Math.sin(rad(b[1] - a[1])) * Math.cos(rad(b[0]));
    const x = Math.cos(rad(a[0])) * Math.sin(rad(b[0])) - Math.sin(rad(a[0])) * Math.cos(rad(b[0])) * Math.cos(rad(b[1] - a[1]));
    return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
  }

  const distText = (m) => (m < 950 ? `${Math.max(10, Math.round(m / 10) * 10)} m` : `${(m / 1000).toFixed(1)} km`);
  const clock = (ms) => new Date(ms).toLocaleTimeString('en-GB', { timeZone: 'Asia/Singapore', hour: '2-digit', minute: '2-digit' });

  // ---------- loading ----------

  let opening = null;
  async function ensureMap() {
    // Moving the map yourself stops it following you, until Recentre. Turned with the way you
    // face, it can't be dragged, and zooms about you.
    opening ??= MapEngine.open($('#liveMap'), {
      onUserMove: () => setFollowing(false),
      onUserZoom: () => { if (!turning) setFollowing(false); },
      onTurn: needle,
      onPick: openCard,
      onBlank: () => MapCard.close(),
      onMove: () => { MapCard.place(); markZoom(); },
      onMoveEnd: () => creditShuttles(),
    }).catch((err) => {
      opening = null;
      throw err;
    });
    ink = await opening;
    // Leaflet, where there's no WebGL, can't turn.
    $('#mapHeading').classList.toggle('noTurn', !ink.canTurn);
    return ink;
  }

  // The compass button's needle keeps pointing north, however the map's turned: by the
  // compass, or by two fingers twisting it.
  function needle(bearing) {
    $('#mapHeading svg')?.style.setProperty('rotate', `${-bearing}deg`);
  }

  // ---------- turned with the way you face ----------
  // The compass button: the map centred on you, turned so the way the phone points is up, as
  // a map app's compass mode. The phone's compass where it has one (iOS asks first, from the
  // tap), the way you're moving where it hasn't. Off with the button again, Overview, or
  // closing the map.

  const COMPASS_FRESH_MS = 3000;
  // How far each reading moves the smoothed heading towards it, so the map doesn't shake.
  const SMOOTH = 0.25;
  let turning = false;
  let facing = null; // the compass's smoothed heading, degrees from north
  let compassAt = 0;
  let turned = 0; // the turn on show, unwrapped, so 359 to 1 goes 2 degrees, not 358
  let turnFrame = null;
  let compassNote = null;

  function onOrient(e) {
    let deg = null;
    if (Number.isFinite(e.webkitCompassHeading)) deg = e.webkitCompassHeading;
    else if ((e.absolute || e.type === 'deviceorientationabsolute') && Number.isFinite(e.alpha)) deg = 360 - e.alpha;
    if (deg == null) return;
    // The way the top of the screen points, held sideways too.
    deg = (deg + (screen.orientation?.angle ?? window.orientation ?? 0) + 360) % 360;
    facing = facing == null ? deg : (facing + (((deg - facing + 540) % 360) - 180) * SMOOTH + 360) % 360;
    compassAt = Date.now();
    turnSoon();
  }

  const heading = () => (Date.now() - compassAt < COMPASS_FRESH_MS ? facing : here?.heading ?? null);

  function turnSoon() {
    if (!turnFrame) turnFrame = requestAnimationFrame(applyTurn);
  }

  // The map on you, the way you face up. `turned` is kept unwrapped, so 359 to 1 goes 2 degrees.
  function applyTurn() {
    turnFrame = null;
    if (!turning) return;
    const h = heading();
    if (h == null) return;
    turned += (((h - turned) % 360) + 540) % 360 - 180;
    ink.turn(following ? focus() : null, turned);
  }

  async function setTurning(on) {
    if (!ink?.canTurn || on === turning) return;
    if (on) {
      // iOS lets a page read the compass only once asked, and asks only from a tap.
      if (typeof window.DeviceOrientationEvent?.requestPermission === 'function') {
        try { await DeviceOrientationEvent.requestPermission(); } catch { /* the way you move instead */ }
      }
      turning = true;
      window.addEventListener('deviceorientationabsolute', onOrient);
      window.addEventListener('deviceorientation', onOrient);
      ink.setTurning(true);
      setFollowing(true);
      clearTimeout(compassNote);
      compassNote = setTimeout(() => {
        if (turning && !compassAt) note(here?.heading != null ? I18n.t('map.noCompassMoving', 'No compass here, so the map turns the way you move.') : I18n.t('map.noCompass', 'No compass here: the map turns once you start moving.'));
      }, COMPASS_FRESH_MS);
      turnSoon();
    } else {
      turning = false;
      window.removeEventListener('deviceorientationabsolute', onOrient);
      window.removeEventListener('deviceorientation', onOrient);
      clearTimeout(compassNote);
      turned = 0;
      facing = null;
      compassAt = 0;
      ink.setTurning(false);
    }
    $('#mapHeading').setAttribute('aria-pressed', String(turning));
  }

  // Who the map follows: them on a shared trip, otherwise you. Null until there's a fix.
  function focus() {
    if (mode === 'follow') return followData ? (followData.me ? [followData.me.lat, followData.me.lng] : followData.at) : null;
    return here ? [here.lat, here.lng] : null;
  }

  // Following goes back in to street level on whoever's followed: gliding there, or with
  // `jump`, straight there, flat and north up.
  function setFollowing(on, { jump = false } = {}) {
    following = on;
    $('#mapRecentre').hidden = on;
    const at = on && focus();
    if (jump) ink.jump(at || null, followZoom());
    else if (at) ink.setView(at, followZoom(), true);
  }
  const followZoom = () => (mode === 'explore' ? EXPLORE_ZOOM : STREET_ZOOM);

  // The whole way at once: what's left of the walk or trip, or their trip, with you or them
  // and where it ends. Clear of the bars at the top and bottom.
  function showOverview() {
    if (!ink || !mode) return;
    const pts = [];
    if (mode === 'walk') {
      if (walk) pts.push(...walk.path);
      if (place) pts.push([place.lat, place.lng]);
    } else if (mode === 'trip') {
      const p = window.Trip?.progress();
      const legs = window.Trip?.legs?.();
      if (p && legs) pts.push(...legs.slice(p.legIndex).flatMap((l) => l.points));
    } else if (mode === 'follow' && followData) {
      if (followData.path) pts.push(...followData.path);
      if (followData.to) pts.push([followData.to.lat, followData.to.lng]);
    } else if (mode === 'traffic' && trafficWay) {
      pts.push(...trafficWay);
    }
    const at = focus();
    if (at) pts.push(at);
    if (!pts.length) return;
    setTurning(false);
    setFollowing(false);
    ink.fit(pts, { top: 90, left: 30, right: 70, bottom: 120 }, STREET_ZOOM - 1);
  }

  // ---------- opening and closing ----------

  async function show(title, sub) {
    $('#mapTitle').textContent = title;
    $('#mapSub').textContent = sub || '';
    $('#mapStep').textContent = '';
    $('#mapNote').hidden = true;
    $('#mapActions').innerHTML = '';
    $('#mapOverview').hidden = false;
    const panel = $('#mapPanel');
    panel.classList.toggle('exploring', mode === 'explore');
    panel.setAttribute('aria-label', mode === 'explore' ? I18n.t('tour.explorer', 'Explorer') : I18n.t('trip.live_map', 'Live map'));
    MapCard.close();
    // Explorer's Save the map sheet (js/map-save.js), shut whichever way it opens.
    window.MapSave?.close();
    const wasOpen = !panel.hidden;
    panel.hidden = false;
    document.body.classList.add('map-open');
    // Back closes the map, in a browser and the Android app alike.
    if (!wasOpen && !pushed) {
      history.pushState({ liveMap: true }, '', location.href);
      pushed = true;
    }
    try {
      await ensureMap();
    } catch (err) {
      note(err.message);
      throw err;
    }
    ink.resize();
    ink.refetch();
    ink.clear('lines');
    ink.clear('stops');
    ink.clear('marks');
    ink.clear('bubbles');
    bubblesFor = null;
    if (mode !== 'explore') {
      window.MapRoute?.clear();
      ink.pois([]);
      ink.rails([]);
      clearShuttles();
    }
    destMark = null;
    builtTripLeg = null;
    builtTripLegs = null;
    // Opened afresh, it starts where this way of opening it does, not where the last left it
    // (turned, tilted, or across town) and glides over.
    setFollowing(true, { jump: !wasOpen });
  }

  function close({ fromHistory = false } = {}) {
    const panel = $('#mapPanel');
    if (panel.hidden) return;
    setTurning(false);
    MapCard.close();
    window.MapSave?.close();
    window.MapRoute?.clear();
    exploreReady = false;
    routeDue = null;
    panel.hidden = true;
    panel.classList.remove('exploring');
    document.body.classList.remove('map-open');
    stopWatching();
    clearInterval(tripTimer);
    tripTimer = null;
    // Nothing left drawn for the next time it opens, in whatever way: a walk's route, a
    // trip's stops, their dot from a shared trip (drawn with yours).
    if (ink) {
      ink.clear('lines');
      ink.clear('stops');
      ink.clear('marks');
      ink.clear('bubbles');
      bubblesFor = null;
      ink.rails([]);
      clearShuttles();
      hideMe();
    }
    destMark = null;
    mode = null;
    walk = null;
    followData = null;
    cardPick = null;
    leftFrom = null;
    if (location.hash.startsWith('#map/') || location.hash.startsWith('#traffic/')) history.replaceState(history.state, '', location.pathname);
    if (pushed && !fromHistory) {
      pushed = false;
      history.back();
    }
    pushed = false;
  }

  function note(text) {
    $('#mapNote').textContent = text;
    $('#mapNote').hidden = !text;
  }

  // ---------- where you are ----------

  function startWatching() {
    if (watchId != null || !('geolocation' in navigator)) {
      if (!('geolocation' in navigator)) note(I18n.t("map.noGeo", "This browser can't share your location, so the map can't follow you."));
      return;
    }
    watchId = navigator.geolocation.watchPosition(onFix, (err) => {
      if (err.desktopMessage) note(`${err.desktopMessage} ${I18n.t('map.untilThen', 'Until then, the map can only show the way, not follow you.')}`);
      else if (err.code === 1) note(I18n.t('map.locationOff', 'Location is off for this site, so the map can only show the way, not follow you. Allow location to be followed.'));
    }, { enableHighAccuracy: true, maximumAge: 3000, timeout: 30000 });
    drawTimer = setInterval(drawMe, DRAW_MS);
    // Where you were last, straight away, rather than a timer's wait after it opens.
    drawMe();
  }

  function stopWatching() {
    if (watchId != null) navigator.geolocation.clearWatch(watchId);
    watchId = null;
    clearInterval(drawTimer);
    drawTimer = null;
  }

  function onFix(pos) {
    const c = pos.coords;
    if (c.accuracy > ROUGH_M && here) return;
    const next = { lat: c.latitude, lng: c.longitude, accuracy: c.accuracy, heading: Number.isFinite(c.heading) && c.speed > 0.5 ? c.heading : null, t: Date.now() };
    // No heading from the phone: the way you've walked since the last fix that far back.
    if (next.heading == null && lastHere && metres([lastHere.lat, lastHere.lng], [next.lat, next.lng]) > 8) {
      next.heading = bearing([lastHere.lat, lastHere.lng], [next.lat, next.lng]);
    }
    if (!lastHere || metres([lastHere.lat, lastHere.lng], [next.lat, next.lng]) > 8) lastHere = next;
    const first = !here;
    here = next;
    if (first && following && mode !== 'follow') ink.setView([here.lat, here.lng], followZoom());
    if (mode === 'walk') onWalkFix();
  }

  // What you're riding, for your icon (js/map-marks.js): on a trip, a bus or a train once you're
  // on it, a car or a bike on a part you drive or cycle; with directions, a car or a bike to
  // drive or cycle there. Null on foot, where you're the dot and its cone. Keep in step with
  // _rideKind in flutter/lib/features/map/live_map.dart.
  function rideKind() {
    if (mode === 'trip') {
      const p = window.Trip?.progress();
      const leg = window.Trip?.legs?.()?.[p?.legIndex];
      if (!leg) return null;
      if (leg.kind !== 'walk' && p.boarded) return leg.kind === 'train' ? 'train' : 'bus';
      if (leg.kind === 'walk' && leg.drive) return 'car';
      if (leg.kind === 'walk' && leg.cycle) return 'bike';
      return null;
    }
    if (mode === 'walk') return walkDrive ? 'car' : walkCycle ? 'bike' : null;
    return null;
  }

  function rideColour(kind) {
    if (kind === 'car') return COLOURS.drive;
    if (kind === 'bike') return COLOURS.cycle;
    const p = window.Trip?.progress();
    const leg = window.Trip?.legs?.()?.[p?.legIndex];
    return kind === 'train' && leg ? legColour(leg, false) : COLOURS.bus;
  }

  // You on what you're riding, while you are (rideKind): made again when that changes.
  let meMark = null;
  let meRide = null;

  // You, as a dot with a ring for how sure the fix is and a cone for the way you face. Drawn
  // on the timer, not on each fix, and only moved, never made again. On a ride, your icon.
  function drawMe() {
    if (!here || !ink) return;
    const at = [here.lat, here.lng];
    const ride = rideKind();
    if (ride) {
      const look = `${ride}:${rideColour(ride)}`;
      if (!meMark?.alive || meRide !== look) {
        ink.clear('me');
        meDot = meRing = meCone = null;
        meRide = look;
        meMark = ink.mark('me', at, { ...MapMarks.ride(ride, rideColour(ride)), z: 10 });
      } else {
        meMark.set(at);
      }
      keepInView(at);
      return;
    }
    if (meMark) {
      ink.clear('me');
      meMark = meRide = null;
    }
    const ring = Math.min(here.accuracy, 500);
    if (!meDot?.alive) {
      ink.clear('me');
      meRing = ink.disc('me', at, ring, { fill: COLOURS.me, opacity: 0.12 });
      meCone = ink.poly('me', [at, at, at], { fill: COLOURS.me, opacity: 0.25 });
      meDot = ink.dot('me', at, { radius: 7, stroke: '#fff', weight: 3, fill: COLOURS.me });
    } else {
      meDot.set(at);
      meRing.set(at, ring);
    }
    // The way you face: the compass while the map turns with it, otherwise the way you move.
    const faces = turning ? heading() : here.heading;
    if (faces != null) {
      const zoomM = 40 * Math.pow(2, 17 - ink.zoom());
      const tip = (deg) => {
        const r = ((faces + deg) * Math.PI) / 180;
        return [here.lat + (Math.cos(r) * zoomM) / 110540, here.lng + (Math.sin(r) * zoomM) / (111320 * Math.cos((here.lat * Math.PI) / 180))];
      };
      meCone.set([at, tip(-25), tip(25)]);
    } else {
      meCone.set([at, at, at]);
    }
    keepInView(at);
  }

  function keepInView(at) {
    if (!following) return;
    // Turned with the way you face, you stay in the middle, which it turns about (applyTurn).
    if (turning) return turnSoon();
    const size = ink.size();
    const p = ink.toScreen(at);
    const dx = Math.abs(p.x - size.x / 2) / (size.x / 2);
    const dy = Math.abs(p.y - size.y / 2) / (size.y / 2);
    if (dx > PAN_SHARE || dy > PAN_SHARE) ink.panTo(at, 600);
  }

  function hideMe() {
    ink?.clear('me');
    meDot = meRing = meCone = null;
    meMark = meRide = null;
  }

  // ---------- a walk ----------

  const key = (p) => `${p.lat.toFixed(4)},${p.lng.toFixed(4)}`;

  // By bike with `cycle`, or by car with `drive` (a trip switched to driving, js/trip.js).
  async function fetchWalk(from, to, { cycle = false, drive = false } = {}) {
    const by = drive ? 'drive' : cycle ? 'cycle' : '';
    const k = `${key(from)}>${key(to)}${by ? `>${by}` : ''}`;
    if (routes.has(k)) return routes.get(k);
    const r = await fetch(`/api/walk?from=${key(from)}&to=${key(to)}${by ? `&mode=${by}` : ''}`);
    if (!r.ok) throw new Error((await r.json().catch(() => null))?.error || I18n.t("map.noWalk", "Couldn't find a way to walk there."));
    const route = await r.json();
    routes.set(k, route);
    return route;
  }

  async function walkTo(to, { from = null, title = null, cycle = false, drive = false } = {}) {
    if (to?.lat == null || to?.lng == null) return;
    $('#mapHeading').hidden = false;
    mode = 'walk';
    walkCycle = cycle && !drive;
    walkDrive = drive;
    await show(title || (drive ? I18n.t('map.driveTo', 'Drive to {place}', { place: to.label || I18n.t('map.here', 'here') }) : cycle ? I18n.t('map.cycleTo', 'Cycle to {place}', { place: to.label || I18n.t('map.here', 'here') }) : I18n.t('map.walkTo', 'Walk to {place}', { place: to.label || I18n.t('map.here', 'here') })), '');
    mode = 'walk';
    place = { lat: Number(to.lat), lng: Number(to.lng), label: to.label || I18n.t('map.destination', 'Your destination') };
    walk = null;
    walkFrom = from;
    offRoute = 0;
    // A stop's (to.code): its card on a tap.
    destMark = flag([place.lat, place.lng], place.label, undefined, to.code ? { kind: 'stop', code: to.code } : null);
    // On you already (show() went in on your last fix); until there's one, on where it ends.
    if (!here) ink.setView([place.lat, place.lng], STREET_ZOOM - 2);
    $('#mapStep').textContent = I18n.t('map.finding', 'Finding where you are…');
    startWatching();
    // From the given start, or where you are once that's known; the end alone until then.
    if (from) route(from);
    else if (here) route(here);
  }

  async function route(from) {
    walkAsked = Date.now();
    const asked = place;
    try {
      const got = await fetchWalk(from, place, { cycle: walkCycle, drive: walkDrive });
      if (mode !== 'walk' || place !== asked) return;
      walk = { ...got, total: lengthOf(got.path) };
      drawWalk();
      onWalkFix();
    } catch (err) {
      if (mode === 'walk') note(err.message);
    }
  }

  function drawWalk() {
    ink.clear('lines');
    if (!walk) return;
    ink.line('lines', walk.path, { color: '#fff', weight: 9, opacity: 0.9 });
    ink.line('lines', walk.path, { color: walkDrive ? COLOURS.drive : walkCycle ? COLOURS.cycle : COLOURS.walk, weight: 5, dash: walk.source === 'line' });
    note(walk.source === 'line' ? (walkDrive ? I18n.t("map.lineDrive", "Couldn't find the roads for this drive, so this is the straight line there.") : walkCycle ? I18n.t("map.lineRide", "Couldn't find the streets for this ride, so this is the straight line there.") : I18n.t("map.lineWalk", "Couldn't find the streets for this walk, so this is the straight line there."))
      : walk.expressway ? I18n.t('map.expressway', 'It ends on an expressway, where no one may walk, so the walk stops at the nearest footpath.')
      : walk.roadside >= 20 ? I18n.t('map.roadside', 'About {m} m of this walk is along the road, with no footpath. Keep to the side and watch for traffic.', { m: Math.round(walk.roadside / 10) * 10 })
      : walk.shortcut ? I18n.t('map.shortcut', 'This way crosses a road where there may be no marked crossing. Look both ways and take care.')
      : '');
  }

  function onWalkFix() {
    if (!here) return;
    const me = [here.lat, here.lng];
    if (!walk) {
      if (!walkFrom && Date.now() - walkAsked > 5000) route(here);
      return;
    }
    const left = metres(me, [place.lat, place.lng]);
    if (left <= ARRIVE_M + Math.min(here.accuracy, 30)) {
      $('#mapStep').textContent = I18n.t("map.arrivedAt", "You've arrived at {place}.", { place: place.label });
      $('#mapSub').textContent = '';
      return;
    }
    const near = nearestOn(walk.path, me);
    // Off the route for a few fixes running: a new one from here.
    if (near.m > OFF_ROUTE_M + Math.min(here.accuracy, 50)) {
      if (++offRoute >= OFF_ROUTE_FIXES && Date.now() - walkAsked > REROUTE_MS && here.accuracy < 60) {
        offRoute = 0;
        walkFrom = null;
        route(here);
      }
    } else {
      offRoute = 0;
    }
    const remaining = Math.max(0, walk.total - near.along);
    const mins = Math.max(1, Math.round((remaining / Math.max(1, walk.total)) * walk.minutes));
    $('#mapSub').textContent = `${distText(remaining)} · ${mins} min · ${I18n.t('map.arrive', 'arrive {time}', { time: clock(Date.now() + mins * 60000) })}`;

    // The next turn: the first step whose place is still ahead of you along the route.
    let next = null;
    for (const s of walk.steps) {
      const at = nearestOn(walk.path, s.at);
      if (at.along > near.along + 5) {
        next = { ...s, inM: at.along - near.along };
        break;
      }
    }
    $('#mapStep').textContent = next ? I18n.t('map.inDist', 'In {d}: {step}', { d: distText(next.inM), step: stepText(next) }) : I18n.t('map.ahead', '{place} is {d} ahead', { place: place.label, d: distText(left) });
  }

  // A walk's turn in your language (bug report 20261202-4E5C), from its `turn`, `road` and `exit`
  // (api/_lib/foot.js), or, from a route without them (an older answer still cached), from its
  // English `text` where it's one of the usual forms; else that text as it is. In step with the
  // app's walkStepText (live_map.dart).
  function stepWords(turn, road, exit) {
    const v = { road, n: exit || 1 };
    const said = {
      depart: () => (road ? I18n.t('map.step.departRoad', 'Head along {road}', v) : I18n.t('map.step.depart', 'Head off')),
      left: () => (road ? I18n.t('map.step.leftRoad', 'Turn left onto {road}', v) : I18n.t('map.step.left', 'Turn left')),
      right: () => (road ? I18n.t('map.step.rightRoad', 'Turn right onto {road}', v) : I18n.t('map.step.right', 'Turn right')),
      'slight-left': () => (road ? I18n.t('map.step.slightLeftRoad', 'Bear left onto {road}', v) : I18n.t('map.step.slightLeft', 'Bear left')),
      'slight-right': () => (road ? I18n.t('map.step.slightRightRoad', 'Bear right onto {road}', v) : I18n.t('map.step.slightRight', 'Bear right')),
      'sharp-left': () => (road ? I18n.t('map.step.sharpLeftRoad', 'Turn sharp left onto {road}', v) : I18n.t('map.step.sharpLeft', 'Turn sharp left')),
      'sharp-right': () => (road ? I18n.t('map.step.sharpRightRoad', 'Turn sharp right onto {road}', v) : I18n.t('map.step.sharpRight', 'Turn sharp right')),
      straight: () => (road ? I18n.t('map.step.straightRoad', 'Go straight along {road}', v) : I18n.t('map.step.straight', 'Go straight')),
      uturn: () => I18n.t('map.step.uturn', 'Turn around'),
      roundabout: () => (road ? I18n.t('map.step.roundaboutRoad', 'At the roundabout, take exit {n} onto {road}', v) : I18n.t('map.step.roundabout', 'At the roundabout, take exit {n}', v)),
      arrive: () => I18n.t('map.step.arrive', "You've arrived"),
    }[turn];
    return said ? said() : null;
  }
  const STEP_RE = /^(?:(head)(?:\s+(?:north|south|east|west|north-?east|north-?west|south-?east|south-?west))?|(?:turn\s+|bear\s+|keep\s+|go\s+)?(sharp\s+|slight\s+)?(left|right|straight)|(continue)|(turn\s+around|u-?turn))(?:\s+(?:on|onto|along|into)\s+(.+?))?\.?$/i;
  function stepText(s) {
    if (s.turn) return stepWords(s.turn, s.road, s.exit) || s.text;
    const text = String(s.text || '').trim();
    if (/^you'?ve arrived\.?$/i.test(text)) return stepWords('arrive');
    const round = /^at the roundabout, take exit (\d+)(?:\s+onto\s+(.+))?$/i.exec(text);
    if (round) return stepWords('roundabout', round[2], Number(round[1]));
    const m = STEP_RE.exec(text);
    if (!m) return text;
    const bear = /^bear\s|^keep\s/i.test(text);
    const turn = m[1] ? 'depart' : m[4] ? 'straight' : m[5] ? 'uturn'
      : m[3].toLowerCase() === 'straight' ? 'straight'
      : `${m[2] ? `${m[2].trim().toLowerCase()}-` : bear ? 'slight-' : ''}${m[3].toLowerCase()}`;
    return stepWords(turn, m[6]) || text;
  }

  // ---------- a trip ----------

  // A place on the map, its name on a tap, or its card for a stop or station (`pick`).
  function flag(at, label, colour = '#d6336c', pick = null, radius = 9) {
    return ink.dot('marks', at, { radius, stroke: '#fff', weight: radius > 4 ? 3 : 1, fill: colour, label, ...(pick && { pick }) });
  }

  async function trip() {
    const p = window.Trip?.progress();
    if (!p) return;
    $('#mapHeading').hidden = false;
    mode = 'trip';
    await show(window.Trip.title?.() || I18n.t('map.yourTrip', 'Your trip'), '');
    // For the stations' cards on a train ride's dots.
    await loadStations().catch(() => {});
    mode = 'trip';
    startWatching();
    drawTrip(true);
    tripTimer = setInterval(() => drawTrip(false), TRIP_EVERY_MS);
  }

  // A bus ride's road from js/trip.js, its stops as places along it in metres, as a track:
  // each stop as the index of the point on the path nearest it.
  function roadTrack({ path, stops, cum }) {
    let k = 0;
    return {
      path,
      stops: stops.map((m) => {
        while (k < cum.length - 1 && Math.abs(cum[k + 1] - m) <= Math.abs(cum[k] - m)) k++;
        return k;
      }),
    };
  }

  // The bus rides whose road has come in since they were drawn: along it from now on.
  function drawRoads(legIndex) {
    roadsDue = roadsDue.filter(({ i, line }) => {
      const road = window.Trip.road?.(i);
      if (road == null) return line.alive;
      if (road && line.alive) {
        line.set(road.path);
        if (i === legIndex) tripTrack = roadTrack(road);
      }
      return false;
    });
  }

  // A leg's colour on the map: grey once done, a walk's by how you go, a ride's line or kind.
  function legColour(leg, done) {
    return done ? COLOURS.done : leg.kind === 'walk' ? (leg.drive ? COLOURS.drive : leg.cycle ? COLOURS.cycle : COLOURS.walk)
      : leg.color || (leg.kind === 'train' && LINE_COLOURS[String(leg.route || '').toUpperCase()]) || COLOURS[leg.kind] || COLOURS.bus;
  }

  // A speech bubble over each stop still ahead where you get on or off (js/map-marks.js): Board
  // 67 in the ride's colour, Get off in navy, and Change to 960 where one ride ends where the
  // next begins. Not Get off at the very end, where the end's pin is; not Board on a ride you're
  // on. Drawn again only when the part you're on, or whether you've boarded it, changes. Keep in
  // step with _drawBubbles in flutter/lib/features/map/live_map.dart.
  const CHANGE_M = 80;
  let bubblesFor = null;
  function drawBubbles(p, legs) {
    const key = `${p.legIndex}:${p.boarded}:${legs.length}`;
    if (bubblesFor === key) return;
    bubblesFor = key;
    ink.clear('bubbles');
    const name = (l) => (l.kind === 'bus' ? l.service || l.label : l.route || String(l.label || '').split(' ')[0]);
    const iconOf = (l) => (l.kind === 'train' ? 'train' : 'bus');
    const first = (l) => l.points[0];
    const last = (l) => l.points[l.points.length - 1];
    for (let i = p.legIndex; i < legs.length; i++) {
      const l = legs[i];
      if (l.kind === 'walk') continue;
      const before = legs[i - 1];
      const changing = before && before.kind !== 'walk' && metres(last(before), first(l)) < CHANGE_M;
      if ((i > p.legIndex || !p.boarded) && !changing) {
        ink.mark('bubbles', first(l), { ...MapMarks.bubble(I18n.t('map.board', 'Board {ride}', { ride: name(l) }), legColour(l, false), iconOf(l)), z: 8 });
      }
      const next = legs[i + 1];
      if (next && next.kind !== 'walk' && metres(last(l), first(next)) < CHANGE_M) {
        ink.mark('bubbles', last(l), { ...MapMarks.bubble(I18n.t('map.changeTo', 'Change to {ride}', { ride: name(next) }), legColour(next, false), iconOf(next)), z: 9 });
      } else if (i < legs.length - 1) {
        ink.mark('bubbles', last(l), { ...MapMarks.bubble(I18n.t('map.getOff', 'Get off')), z: 9 });
      }
    }
  }

  // Every leg from the one you're on, its stops, and where each ends. Redrawn only when you
  // move on to another leg; the status line every few seconds.
  function drawTrip(fit) {
    const p = window.Trip?.progress();
    const legs = window.Trip?.legs?.();
    if (!p || !legs) {
      $('#mapStep').textContent = I18n.t('map.tripEnded', 'The trip has ended.');
      clearInterval(tripTimer);
      tripTimer = null;
      return;
    }
    if (builtTripLeg !== p.legIndex || builtTripLegs !== legs) {
      builtTripLeg = p.legIndex;
      builtTripLegs = legs;
      tripTrack = null;
      roadsDue = [];
      ink.clear('lines');
      ink.clear('stops');
      ink.clear('marks');
      legs.forEach((leg, i) => {
        const done = i < p.legIndex;
        // A walk by bike or car (js/trip.js's footLeg) in its own colour, and a car's not dashed.
        const colour = legColour(leg, done);
        const line = ink.line('lines', leg.points, { color: colour, weight: leg.kind === 'walk' ? 4 : 6, opacity: done ? 0.6 : 0.95, dash: leg.kind === 'walk' && !leg.drive });
        // A train ride along its line's track (js/rail-tracks.js), once that's in; straight from
        // station to station till then.
        if (leg.kind === 'train' && window.RailTracks) {
          RailTracks.path(leg.route || String(leg.label || '').split(' ')[0], leg.points).then((track) => {
            if (!track || mode !== 'trip' || builtTripLeg !== p.legIndex || !line.alive) return;
            line.set(track.path);
            if (i === p.legIndex) tripTrack = track;
          });
        }
        if (leg.kind === 'bus') roadsDue.push({ i, line });
        // A walk along its streets, from where you are on the one you're on.
        if (leg.kind === 'walk') {
          const end = leg.points[leg.points.length - 1];
          const from = i === p.legIndex && here ? here : { lat: leg.points[0][0], lng: leg.points[0][1] };
          fetchWalk(from, { lat: end[0], lng: end[1] }, { cycle: !!leg.cycle, drive: !!leg.drive })
            .then((r) => {
              if (mode !== 'trip' || builtTripLeg !== p.legIndex || !line.alive || !(r.path?.length >= 2)) return;
              line.set(r.path);
            })
            .catch(() => {});
        }
        if (leg.kind !== 'walk' && !done) {
          leg.points.forEach((pt, k) => {
            if (k === 0 || k === leg.points.length - 1) return;
            const pick = pickAt(leg, k);
            ink.dot('stops', pt, { radius: 3.5, stroke: colour, weight: 2, fill: '#fff', label: leg.names?.[k] || I18n.t('trip.stopN', 'Stop {n}', { n: k + 1 }), ...(pick && { pick }) });
          });
        }
        if (!done) {
          const end = leg.points[leg.points.length - 1];
          const last = i === legs.length - 1;
          flag(end, last ? leg.to : leg.kind !== 'walk' ? I18n.t('map.getOffAt', 'Get off at {place}', { place: leg.to }) : leg.drive ? I18n.t('map.driveTo', 'Drive to {place}', { place: leg.to }) : leg.cycle ? I18n.t('map.cycleTo', 'Cycle to {place}', { place: leg.to }) : I18n.t('map.walkTo', 'Walk to {place}', { place: leg.to }), last ? '#d6336c' : colour, pickAt(leg, leg.points.length - 1), last ? 3 : 9);
        }
      });
      // Where the trip starts and ends, as pins (js/map-marks.js).
      const end = legs[legs.length - 1].points;
      ink.mark('marks', legs[0].points[0], { ...MapMarks.pin(false), z: 6 });
      ink.mark('marks', end[end.length - 1], { ...MapMarks.pin(true), z: 7 });
      bubblesFor = null;
      if (fit && !here) ink.setView(p.at, STREET_ZOOM);
    }
    drawBubbles(p, legs);
    if (roadsDue.length) drawRoads(p.legIndex);
    const status = window.Trip.status?.() || '';
    $('#mapStep').textContent = status;
    const mins = Math.max(0, Math.round(p.minutesLeft));
    $('#mapSub').textContent = p.arrived ? I18n.t('share.view.arrived', 'Arrived') : I18n.t('map.minsLeft', '{m} min left · arrive {time}', { m: mins, time: clock(Date.now() + mins * 60000) });
    // No fix of your own yet: where the trip has you.
    if (!here) {
      hideMe();
      const at = (tripTrack && onTrack(tripTrack, p.timeline?.pos)) || p.at;
      ink.dot('me', at, { radius: 7, stroke: '#fff', weight: 3, fill: COLOURS.me, fillOpacity: 0.7 });
    }
  }

  // ---------- someone's shared trip ----------

  let themDot = null;
  let themRing = null;
  let themPath = null;
  let themAsked = 0; // the newest update whose tracks are being worked out

  // Where a point is on a path, from `from` on: the first point within a few metres of it, or
  // if thinning (js/share.js) left it out, the nearest within NEAR_STATION_M. Null if neither.
  const NEAR_STATION_M = 300;
  function indexOn(path, p, from) {
    let best = null;
    let bestM = NEAR_STATION_M;
    for (let k = from; k < path.length; k++) {
      const m = metres(path[k], p);
      if (m <= 5) return k;
      if (m < bestM) [best, bestM] = [k, m];
    }
    return best;
  }

  // Their path with each train ride on its line's track (js/rail-tracks.js), in place of the
  // straight lines from station to station; and the track of the one they're on, if a train.
  // A ride that can't be placed stays as it was.
  async function followTracks(data) {
    let path = data.path;
    let current = null;
    let from = 0;
    for (const ride of data.trains || []) {
      const track = await RailTracks.path(ride.route, ride.points);
      if (!track) continue;
      if (ride.leg === data.legIndex) current = track;
      const i = indexOn(path, ride.points[0], from);
      const j = i == null ? null : indexOn(path, ride.points[ride.points.length - 1], i + 1);
      if (j == null) continue;
      path = [...path.slice(0, i), ...track.path, ...path.slice(j + 1)];
      from = i + track.path.length;
    }
    return { path, current };
  }

  // Their dot: where they really are, or else where their trip has them, on the track if
  // they're on a train.
  function themAt(data, track) {
    if (data.me) return [data.me.lat, data.me.lng];
    return (track && onTrack(track, data.timeline?.pos)) || data.at;
  }

  async function follow(data, { title = null } = {}) {
    // Their trip, centred on them: turning it with the way you face would make no sense.
    setTurning(false);
    $('#mapHeading').hidden = true;
    mode = 'follow';
    await show(title || (data.name ? I18n.t("map.theirTrip", "{name}'s trip", { name: data.name }) : I18n.t('map.sharedTrip', 'Shared trip')), '');
    mode = 'follow';
    themDot = themRing = themPath = null;
    hideMe();
    updateFollow(data, true);
  }

  // Their link's newest, from js/share.js as it refreshes.
  function updateFollow(data, fit = false) {
    if (mode !== 'follow' || !data) return;
    followData = data;
    const at = themAt(data, null);
    const ring = Math.min(data.me?.accuracy || 30, 500);
    if (data.path?.length >= 2) {
      if (!themPath) themPath = ink.line('lines', data.path, { color: COLOURS.them, weight: 5, opacity: 0.85 });
      else themPath.set(data.path);
      // Their train rides on the track, once it's in; straight till then.
      if (data.trains?.length && window.RailTracks) {
        const asked = ++themAsked;
        followTracks(data).then(({ path, current }) => {
          if (mode !== 'follow' || asked !== themAsked || !themPath) return;
          themPath.set(path);
          if (themDot && current && !data.me) {
            const on = themAt(data, current);
            themDot.set(on);
            themRing.set(on, ring);
          }
        }).catch(() => {});
      }
    }
    if (!destMark && data.to) destMark = flag([data.to.lat, data.to.lng], data.to.label);
    if (at) {
      if (!themDot) {
        themRing = ink.disc('me', at, ring, { fill: COLOURS.them, opacity: 0.15 });
        themDot = ink.dot('me', at, { radius: 8, stroke: '#fff', weight: 3, fill: COLOURS.them, label: data.name || I18n.t('map.them', 'Them') });
      } else {
        themDot.set(at);
        themRing.set(at, ring);
      }
      if (fit) {
        ink.setView(at, STREET_ZOOM);
      } else if (following) {
        keepInView(at);
      }
    }
    const leg = data.leg;
    const live = !data.ended && !data.stopped;
    $('#mapStep').textContent = !live ? (data.ended ? I18n.t('share.view.arrived', 'Arrived') : I18n.t('share.view.stopped', 'Sharing stopped'))
      : !leg?.label ? '' : leg.stopsLeft === 0 ? I18n.t('trip.atStop', '{ride}: at {to}', { ride: leg.label, to: leg.to }) : leg.stopsLeft === 1 ? I18n.t('trip.oneStop', '{ride}: 1 stop to {to}', { ride: leg.label, to: leg.to }) : I18n.t('trip.stops', '{ride}: {n} stops to {to}', { ride: leg.label, n: leg.stopsLeft, to: leg.to });
    const mins = Math.max(0, Math.round((data.arriveAt - Date.now()) / 60000));
    $('#mapSub').textContent = live ? (mins ? I18n.t('map.arrivingIn', 'Arriving in {m} min, around {time}', { m: mins, time: clock(data.arriveAt) }) : I18n.t('map.arrivingNow', 'Arriving now')) : I18n.t('share.at', 'at {place}', { place: data.to?.label || '' });
  }

  // ---------- Explorer and the cards ----------

  // Every MRT and LRT station, { name, codes, lat, lng }, as station search has them.
  let stations = null;
  let stationsLoading = null;
  function loadStations() {
    stationsLoading ??= fetch('/data/rail-stations.json')
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('no stations'))))
      .then((d) => { stations = d.stations || []; })
      .catch((err) => { stationsLoading = null; throw err; });
    return stationsLoading;
  }

  const stationPick = (s) => ({ kind: 'station', name: s.name, codes: s.codes, lat: s.lat, lng: s.lng });
  const lineColour = (code) => LINE_COLOURS[String(code).toUpperCase().match(/^[A-Z]{2}/)?.[0]] || '#748477';
  // An interchange's colours for its pill, in one order everywhere on the map, whatever order
  // its codes come in: LINE_COLOURS', green, red, purple, orange, blue, brown, the LRT's grey.
  const COLOUR_ORDER = [...new Set(Object.values(LINE_COLOURS))];
  const stationColours = (codes) => [...new Set(codes.map(lineColour))].sort((a, b) => COLOUR_ORDER.indexOf(a) - COLOUR_ORDER.indexOf(b));

  // What a dot on a trip is, for its card: a bus ride's stop by its code (Trip's `codes`), a
  // train ride's station, the nearest within STATION_M. Null for anything else.
  function pickAt(leg, k) {
    if (leg.kind === 'bus' && leg.codes?.length === leg.points.length && leg.codes[k]) return { kind: 'stop', code: leg.codes[k] };
    if (leg.kind !== 'train' || !stations) return null;
    const pt = leg.points[k];
    let best = null;
    let bestM = STATION_M;
    for (const s of stations) {
      const m = metres(pt, [s.lat, s.lng]);
      if (m < bestM) [best, bestM] = [s, m];
    }
    return best ? stationPick(best) : null;
  }

  // The stop or station whose card is open, and the one Explorer was left from by its card's
  // Show bus timings or Directions (help desk #13). Explorer opens on that one again, its card
  // and all, so coming back from Bus timings or Navigate puts you where you were. Closing
  // Explorer yourself, or leaving it any other way, forgets it.
  let cardPick = null;
  let leftFrom = null;

  function openCard(pick, hopped = false) {
    if (!pick) return;
    cardPick = pick;
    MapCard.open(pick, { panel: $('#mapPanel'), ink, onDirections: directionsTo, onTimings: timingsAt, onHop: hopTo, onBus: mode === 'explore' ? routeAt : null }, hopped);
  }

  // A card's arrow (js/map-hop.js): the map glides to the stop or station next door, not
  // following you any more, and its card opens.
  async function hopTo(pick) {
    let at = null;
    if (pick.kind === 'station') at = [pick.lat, pick.lng];
    else if (pick.kind === 'stop') { const s = (await ensureStopsIndex().catch(() => null))?.[pick.code]; if (s?.lat != null) at = [s.lat, s.lng]; }
    else if (pick.kind === 'campus') { const c = window.Campus?.at(pick.key); if (c) at = [c.lat, c.lng]; }
    if (at) {
      setFollowing(false);
      ink.panTo(at, 350);
    }
    openCard(pick, true);
  }

  // `then` once the map's gone: its step back in the page's history first, so whatever `then`
  // opens comes after it.
  function afterClose(then) {
    if (!pushed) {
      close();
      return then();
    }
    window.addEventListener('popstate', () => setTimeout(then, 0), { once: true });
    close();
  }

  // Leaving by a card: Explorer keeps its stop or station for next time (close() forgets it).
  function leaveBy(then) {
    const from = mode === 'explore' ? cardPick : null;
    afterClose(then);
    leftFrom = from;
  }

  // A card's Directions: Navigate's Bus and train, from where you are.
  const directionsTo = (to) => leaveBy(() => openNavFromHere(to));
  // A stop card's Show bus timings: the stop's timings on Bus timings, as a search opens them.
  const timingsAt = (code, service) => leaveBy(() => loadStop(code, { service, scroll: true }));

  // Explorer on a stop or station, its card open: a stop's timings' Show in Explorer (script.js), a
  // trip's station sheet's Show on the map (js/trip.js). `pick` is { kind: 'stop', code } or { kind:
  // 'station', name, codes, lat, lng }; Explorer's own back-from-a-card way (leftFrom, below) puts
  // the map there and opens the card. Or { kind: 'stops', codes }: all of them in view, no card
  // (Service Alerts' skipped stops, js/alerts.js).
  function exploreAt(pick) {
    if (pick?.kind === 'stops' && pick.codes?.length === 1) pick = { kind: 'stop', code: pick.codes[0] };
    if (!['stop', 'station', 'stops'].includes(pick?.kind)) return explore();
    const open = () => { leftFrom = pick; return explore(); };
    // Another map open: it closes first, its step in the page's history too.
    return mode != null ? new Promise((done) => afterClose(() => done(open()))) : open();
  }

  // A bus's route on Explorer (js/map-route.js), one way of it, or its first without `dir`:
  // opening Explorer on it, or on the Explorer that's open. A bus there's none of opens the sheet
  // to pick one by, saying so.
  let exploreReady = false; // its dots in, so a route can go up
  let routeDue = null; // { service, dir } to go up once they are
  function bus(service, dir = null) {
    if (mode === 'explore') {
      if (exploreReady) return routeUp(service, dir);
      routeDue = { service, dir };
      return null;
    }
    const open = () => { routeDue = { service, dir }; return explore(); };
    return mode != null ? new Promise((done) => afterClose(() => done(open()))) : open();
  }

  async function routeUp(service, dir) {
    const shown = await MapRoute.show(service, dir, {
      ink, redraw: drawDots,
      follow: (on) => { if (!on) setTurning(false); setFollowing(on); },
    });
    if (!shown && mode === 'explore') MapRoute.openPicker(String(service));
  }

  // A stop card's bus: its route, the way that calls there, or put away if that's the one up.
  function routeAt(service, code) {
    const up = MapRoute.now();
    if (up?.service === service && MapRoute.callsAt(code)) return MapRoute.clear();
    return routeUp(service, BusNet.directionAt(service, code));
  }

  // Explorer: no way to follow, just you, every stop and every station.
  async function explore() {
    $('#mapHeading').hidden = false;
    mode = 'explore';
    exploreReady = false;
    window.MapRoute?.clear();
    await show(I18n.t('tour.explorer', 'Explorer'), I18n.t('map.tapStop', 'Tap a bus stop or a station'));
    mode = 'explore';
    $('#mapOverview').hidden = true;
    startWatching();
    if (!here) ink.setView([1.3521, 103.8198], 12);
    // The lines under the dots, as soon as their tracks are in (js/rail-tracks.js), without
    // waiting on the stops. None, offline before they were ever fetched.
    RailTracks.lines()
      .then((lines) => {
        exploreRails = lines.map((l) => ({ color: lineColour(l.line), points: l.points }));
        drawRails();
      })
      .catch(() => {});
    const [index] = await Promise.all([ensureStopsIndex(), loadStations().catch(() => {}), window.Campus?.load().catch(() => {})]);
    if (mode !== 'explore') return;
    const dots = [];
    for (const [code, s] of Object.entries(index || {})) {
      if (s.lat != null && s.lng != null) dots.push({ kind: 'stop', lat: s.lat, lng: s.lng, pick: { kind: 'stop', code } });
    }
    // The shuttles' stops LTA hasn't got; those it has are its stops' dots already.
    dots.push(...shuttleDots());
    for (const s of stations || []) dots.push({ kind: 'station', lat: s.lat, lng: s.lng, color: lineColour(s.codes[0]), colors: stationColours(s.codes), pick: stationPick(s), codes: s.codes });
    exploreDots = dots;
    crowdDots();
    drawDots();
    // How crowded each station is now, rings round the dots (js/crowd.js), and a badge on each
    // with a lift out of service (js/lifts.js), and a no-entry sign on each stop some bus is
    // skipping (js/skips.js), asked again while Explorer's open; drawn again
    // whenever new ones come in.
    const fetchLive = () => { window.Crowd?.load().catch(() => {}); window.Lifts?.load().catch(() => {}); window.Skips?.load(); };
    fetchLive();
    clearInterval(crowdTimer);
    crowdTimer = setInterval(() => { if (mode === 'explore') fetchLive(); else clearInterval(crowdTimer); }, CROWD_EVERY_MS);
    drawShuttles();
    exploreReady = true;
    if (routeDue) {
      const { service, dir } = routeDue;
      routeDue = null;
      leftFrom = null;
      return routeUp(service, dir);
    }
    // Back from Bus timings or Navigate: on the stop or station it was left from, card open.
    const back = leftFrom;
    const campusBack = back?.kind === 'campus' ? window.Campus?.at(back.key) : null;
    const at = back?.kind === 'station' ? [back.lat, back.lng]
      : back?.kind === 'stop' && index?.[back.code]?.lat != null ? [index[back.code].lat, index[back.code].lng]
      : campusBack ? [campusBack.lat, campusBack.lng] : null;
    const several = back?.kind === 'stops' ? back.codes.map((c) => index?.[c]).filter((s) => s?.lat != null).map((s) => [s.lat, s.lng]) : [];
    if (at) {
      setFollowing(false);
      ink.jump(at, EXPLORE_ZOOM + 1);
      openCard(back);
    } else if (several.length) {
      setFollowing(false);
      ink.fit(several, { top: 90, left: 40, right: 70, bottom: 120 }, EXPLORE_ZOOM + 1);
    }
    // Its tour, the first time (js/tour.js), the dots round you lit by #mapSpot.
    window.Tour?.first('explorer');
  }

  // Explorer's campus shuttles (js/campus.js): each route along its road from
  // data/campus/roads.json (scripts/shuttle-roads.mjs), drawn at once and offline. A route the
  // file hasn't got for its stops is drawn straight from stop to stop, then along its road once
  // /api/road has it (as a trip's bus rides are), kept for the page view.
  const shuttleRoads = new Map(); // route key -> its road, [[lat, lng], ...]
  let shuttlesDrawn = []; // [{ uni, color, muted, points }], muted once discontinued
  // Settings' Shuttle buses: paid ones (Mandai's, the TS1) only with Free and paid.
  const keepShuttle = (route) => route.fare !== 'paid' || (typeof LS !== 'undefined' && LS.getShuttlesPaid());
  // A stop whose every route has ended is in Discontinued shuttles, not Shuttle bus stops.
  const shuttleDots = () => (window.Campus?.dots(keepShuttle) || []).map((c) => ({ kind: 'campus', layer: c.ended ? 'discontinued' : 'campus', lat: c.lat, lng: c.lng, color: c.color, pick: { kind: 'campus', key: c.key } }));

  // Shuttle buses changed in Settings: Explorer's shuttles drawn again for it.
  window.addEventListener('shuttleschange', () => {
    if (mode !== 'explore' || !window.Campus?.isReady()) return;
    exploreDots = [...exploreDots.filter((d) => d.kind !== 'campus'), ...shuttleDots()];
    drawDots();
    shuttlesDrawn = [];
    ink.shuttles([]);
    drawShuttles();
  });

  async function drawShuttles() {
    const list = window.Campus?.lines(keepShuttle) || [];
    if (!list.length) return;
    await window.Campus.loadRoads?.();
    for (const l of list) {
      const kept = window.Campus.road?.(l.key, l.points);
      if (kept) shuttleRoads.set(l.key, kept);
    }
    // Each in its layer: Shuttle bus routes, or Discontinued shuttles once it's ended, dashed.
    const draw = () => {
      if (mode !== 'explore') return;
      const off = layersOff();
      shuttlesDrawn = list.filter((l) => !off.has(l.ended ? 'discontinued' : 'shuttles'))
        .map((l) => ({ uni: l.uni, color: l.color, muted: l.ended, points: shuttleRoads.get(l.key) || l.points }));
      ink.shuttles(shuttlesDrawn);
      creditShuttles();
    };
    draw();
    for (const l of list) {
      if (shuttleRoads.has(l.key)) continue;
      fetch(`/api/road?points=${pointsParam(l.points)}`)
        .then((r) => (r.ok ? r.json() : undefined))
        .then((got) => {
          if (got === undefined) return; // asked again next time
          // No road the router trusts: the straight lines, not asked again this page view.
          shuttleRoads.set(l.key, got?.path?.length >= 2 ? got.path : null);
          if (got?.path) draw();
        })
        .catch(() => {});
    }
  }

  // ---------- Explorer's layers ----------

  // The layers turned off in Layers (#layersModal), by name, kept in this browser. Each is some
  // of what explore() draws, kept here to draw again without it: the dots by their kind (or the
  // layer a dot says it's in), the MRT and LRT lines, and the campus shuttles' routes.
  //
  // A layer that's off until turned on (OFF_FIRST: Discontinued shuttles, help desk #22) is kept
  // the other way round, under a key of its own, LAYERS_ON_KEY: the ones turned on. So it starts
  // off, and LAYERS_KEY keeps its meaning for the app (flutter/lib/features/map/live_map.dart).
  const LAYERS_KEY = 'sgbus_explorer_layers';
  const LAYERS_ON_KEY = 'sgbus_explorer_layers_on';
  const OFF_FIRST = new Set(['discontinued']);
  const DOT_LAYERS = { stop: 'stops', station: 'stations', campus: 'campus' };
  let exploreRails = [];
  let exploreDots = [];
  const keptSet = (key) => {
    try {
      return new Set(JSON.parse(localStorage.getItem(key) || '[]'));
    } catch {
      return new Set();
    }
  };
  function layersOff() {
    const off = keptSet(LAYERS_KEY);
    const on = keptSet(LAYERS_ON_KEY);
    for (const name of OFF_FIRST) {
      if (on.has(name)) off.delete(name);
      else off.add(name);
    }
    return off;
  }
  function drawRails() {
    if (mode === 'explore') ink.rails(layersOff().has('rails') ? [] : exploreRails);
  }
  // Each station dot's ring for its busiest line now (js/crowd.js): none without a reading.
  const CROWD_EVERY_MS = 3 * 60 * 1000;
  let crowdTimer = null;
  function crowdDots() {
    const skipped = new Set((window.Skips?.list() || []).flatMap((s) => s.stops));
    for (const d of exploreDots) {
      if (d.kind === 'stop') d.skipped = skipped.has(d.pick.code);
      if (d.kind !== 'station') continue;
      d.crowd = window.Crowd?.busiest(d.codes) || null;
      d.liftOff = !!window.Lifts?.at(d.codes).length;
    }
  }
  for (const ev of ['crowdchange', 'liftschange', 'skipschange']) {
    window.addEventListener(ev, () => {
      if (mode !== 'explore') return;
      crowdDots();
      drawDots();
    });
  }
  // Zoomed out, a route's buses are smaller, so they don't hide its road (.mapFar .markBus).
  const FAR_ZOOM = 13.5;
  function markZoom() {
    $('#mapPanel').classList.toggle('mapFar', !!ink && ink.zoom() < FAR_ZOOM);
  }
  function drawDots() {
    if (mode !== 'explore') return;
    const off = layersOff();
    const dots = exploreDots.filter((d) => !off.has(d.layer || DOT_LAYERS[d.kind]));
    // A bus's route up: its own stops only (js/map-route.js), and the stations without their crowd
    // rings, which look like its buses and hide its road zoomed out.
    ink.pois(window.MapRoute?.now() ? dots.filter((d) => d.kind === 'station').map((d) => ({ ...d, crowd: null })) : dots);
  }
  function setLayer(name, on) {
    // Off first: kept when it's on. Otherwise: kept when it's off.
    const first = OFF_FIRST.has(name);
    const key = first ? LAYERS_ON_KEY : LAYERS_KEY;
    const kept = keptSet(key);
    if (on === first) kept.add(name);
    else kept.delete(name);
    try {
      localStorage.setItem(key, JSON.stringify([...kept]));
    } catch {}
    syncLayers();
    if (mode !== 'explore') return;
    drawRails();
    drawDots();
    // Both shuttle layers, each drawn or not (drawShuttles), the credit with them.
    drawShuttles();
  }
  // The modal's switches as the layers are. Discontinued shuttles only once a route Explorer
  // would draw has ended, so till then Layers is as it always was.
  function syncLayers() {
    const gone = document.querySelector('#layersPick [data-layer="discontinued"]');
    if (gone) gone.hidden = !(window.Campus?.lines(keepShuttle) || []).some((l) => l.ended);
    const off = layersOff();
    document.querySelectorAll('#layersPick [data-layer]').forEach((btn) => {
      const on = !off.has(btn.dataset.layer);
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-pressed', String(on));
    });
  }
  function openLayers() {
    syncLayers();
    window.openModal('layersModal');
  }
  $('#mapLayers').addEventListener('click', openLayers);
  $('#layersPick').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-layer]');
    if (btn) setLayer(btn.dataset.layer, btn.getAttribute('aria-pressed') !== 'true');
  });

  function clearShuttles() {
    shuttlesDrawn = [];
    ink.shuttles([]);
    ink.credit('');
  }

  // The credit for each university's shuttles (config.json's), in the map's attribution only
  // while some of its lines are in view: checked as the map stops moving, not as it moves.
  function creditShuttles() {
    if (!ink) return;
    const shown = mode === 'explore' && shuttlesDrawn.length ? window.Campus?.credits?.(ink.bounds(), shuttlesDrawn) || [] : [];
    ink.credit(shown.map((c) => (c.url
      ? `<a href="${escapeHtml(c.url)}" target="_blank" rel="noopener">${escapeHtml(c.text)}</a>`
      : escapeHtml(c.text))).join(' · '));
  }

  // ---------- traffic on a bus's way ----------

  const trafficClass = (flow) => (flow < JAM_FLOW ? 'jammed' : flow < SLOW_FLOW ? 'slow' : 'clear');

  // At most n of a path's points, evenly through it, the ends kept: /api/traffic takes 120.
  function thin(path, n) {
    if (path.length <= n) return path;
    return Array.from({ length: n }, (_, i) => path[Math.round((i * (path.length - 1)) / (n - 1))]);
  }

  const pointsParam = (pts) => encodeURIComponent(pts.map(([a, b]) => `${a.toFixed(5)},${b.toFixed(5)}`).join(';'));

  // `points` are the bus's stops in order, [[lat, lng], ...]; `title` names it, "Bus 21 to
  // Blk 390"; `names` (optional) its stops' names, for their dots.
  async function traffic({ points, title = I18n.t('map.traffic', 'Traffic'), names = null }) {
    if (!(points?.length >= 2)) return;
    $('#mapHeading').hidden = false;
    mode = 'traffic';
    await show(I18n.t('map.trafficOf', 'Traffic: {title}', { title }), '');
    mode = 'traffic';
    setFollowing(false);
    trafficWay = points;
    points.forEach((pt, i) => ink.dot('stops', pt, { radius: 3.5, stroke: TRAFFIC_COLOURS.clear, weight: 2, fill: '#fff', label: names?.[i] || I18n.t('trip.stopN', 'Stop {n}', { n: i + 1 }) }));
    ink.fit(points, { top: 90, left: 30, right: 70, bottom: 150 }, STREET_ZOOM - 1);
    $('#mapStep').textContent = I18n.t('map.findingRoad', 'Finding the road and how its traffic is…');
    startWatching();
    // Along the road the bus takes (/api/road), or straight from stop to stop without it.
    let road = points;
    try {
      const r = await fetch(`/api/road?points=${pointsParam(points)}`);
      const got = r.ok ? await r.json() : null;
      if (got?.path?.length >= 2) road = got.path;
    } catch {}
    if (mode !== 'traffic' || trafficWay !== points) return;
    const way = thin(road, 120);
    let t = null;
    try {
      const r = await fetch(`/api/traffic?points=${pointsParam(way)}`);
      t = r.ok ? await r.json() : null;
    } catch {}
    if (mode !== 'traffic' || trafficWay !== points) return;
    ink.clear('lines');
    ink.line('lines', way, { color: '#fff', weight: 10, opacity: 0.9 });
    if (!t?.at) {
      ink.line('lines', way, { color: COLOURS.done, weight: 6 });
      $('#mapStep').textContent = I18n.t("map.noTraffic", "There's no live traffic from LTA just now, so this is the road without it.");
      return;
    }
    // Each run of stretches flowing alike, in its colour.
    let from = 0;
    for (let i = 1; i <= t.flows.length; i++) {
      if (i < t.flows.length && trafficClass(t.flows[i]) === trafficClass(t.flows[from])) continue;
      ink.line('lines', way.slice(from, i + 1), { color: TRAFFIC_COLOURS[trafficClass(t.flows[from])], weight: 6 });
      from = i;
    }
    const said = (inc) => (typeof incidentText === 'function' ? incidentText(inc) : inc.message);
    for (const inc of t.incidents || []) flag([inc.lat, inc.lng], said(inc), TRAFFIC_COLOURS.jammed);
    // Where the traffic is: the jammed and slow stretches and the incidents, which the map then
    // closes in on. All clear, it stays on the whole way.
    const hot = [];
    t.flows.forEach((f, i) => {
      if (trafficClass(f) !== 'clear' && i < way.length) hot.push(way[i], way[Math.min(i + 1, way.length - 1)]);
    });
    for (const inc of t.incidents || []) if (typeof inc.lat === 'number' && typeof inc.lng === 'number') hot.push([inc.lat, inc.lng]);
    if (hot.length) ink.fit(hot, { top: 90, left: 30, right: 70, bottom: 150 }, STREET_ZOOM - 1);
    const ago = Math.max(0, Math.round((Date.now() - t.at) / 60000));
    $('#mapSub').textContent = ago < 1 ? I18n.t("map.trafficNow", "LTA's live traffic, just now") : I18n.t("map.trafficAgo", "LTA's live traffic, {m} min ago", { m: ago });
    const jammed = t.flows.filter((f) => f < JAM_FLOW).length;
    const slow = t.flows.filter((f) => f < SLOW_FLOW).length;
    const roads = t.roads?.length ? t.roads.join(I18n.t('trip.and', ' and ')) : '';
    const what = jammed ? (roads ? I18n.t('map.jammedOn', 'Jammed in places on {roads}', { roads }) : I18n.t('map.jammed', 'Jammed in places'))
      : slow ? (roads ? I18n.t('map.slowOn', 'Slow in places on {roads}', { roads }) : I18n.t('map.slow', 'Slow in places')) : I18n.t('map.clear', 'The roads are clear');
    const incidents = (t.incidents || []).map(said).join(' ');
    $('#mapStep').textContent = `${I18n.t('map.legend', '{what}. Red is jammed, orange slow, green clear.', { what })}${incidents ? ` ${incidents}` : ''}`;
  }
  let trafficWay = null;

  // ---------- links ----------

  // #traffic/1.3245,103.9295;1.3262,103.9301;...~Bus 21 to Blk 390: a bus's stops, from the
  // Telegram bot's traffic button, as LiveMap.traffic.
  function trafficFromHash(target) {
    const [pts, ...title] = target.split('~');
    const points = pts.split(';').map((p) => p.split(',').map(Number)).filter((p) => p.length === 2 && p.every(Number.isFinite));
    if (points.length < 2) return false;
    traffic({ points, title: title.join('~') || 'A bus’s way' });
    return true;
  }

  // #map/84009 (a stop) and #map/1.3184,103.8932~Name (a place): from script.js's router.
  function openFromHash(target) {
    // stopsIndex is script.js's, a top-level let rather than a property of window.
    const stops = typeof stopsIndex === 'undefined' ? null : stopsIndex; // eslint-disable-line no-undef
    const stop = /^\d{5}$/.test(target) ? stops?.[target] : null;
    if (stop) return walkTo({ lat: stop.lat, lng: stop.lng, label: stop.n || target, code: target }), true;
    const m = /^(-?[\d.]+),(-?[\d.]+)(?:~(.*))?$/.exec(target);
    if (m) return walkTo({ lat: Number(m[1]), lng: Number(m[2]), label: m[3] || I18n.t('map.pinned', 'Pinned place') }), true;
    return false;
  }

  function init() {
    $('#mapClose').addEventListener('click', () => close());
    $('#mapRecentre').addEventListener('click', () => setFollowing(true));
    $('#mapOverview').addEventListener('click', showOverview);
    $('#mapHeading').addEventListener('click', () => setTurning(!turning));
    // Not a step back to the map's own, from a window opened over it (Explorer's Layers).
    // By the step gone back to, not history.state: a window opened as another closes has put its
    // own step on top by now (js/ui.js, deferred).
    window.addEventListener('popstate', (e) => {
      if (!$('#mapPanel').hidden && !e.state?.liveMap) close({ fromHistory: true });
    });
    window.addEventListener('trip:end', () => {
      if (mode === 'trip') drawTrip(false);
    });
    // Back on screen: the map catches up with where you are straight away.
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && mode) drawMe();
    });
  }

  window.LiveMap = { walkTo, trip, follow, explore, exploreAt, bus, traffic, updateFollow, close, openFromHash, trafficFromHash, isOpen: () => mode != null, mode: () => mode };
  init();
})();
