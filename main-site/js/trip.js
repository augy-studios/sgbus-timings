// The Get Off Alert: while you're on a trip, the site follows your live location along each
// bus or train ride and alerts you about two stops before you get off, at a change or at the
// end. On by default; Settings turns it off.
//
// A website only gets your location while it's open with the screen on, so the trip keeps
// the screen awake (the Wake Lock API) while it runs. Underground, where GPS gives out, it
// falls back on the time each ride should take. With notifications allowed, the trip is also
// sent to the server, which follows the bus from LTA's live positions while the app is in the
// background and pushes the alert itself (api/push/trip-poll.js).
//
// Trip.start({ title, legs, to, from, walkBefore, origin }) with legs of
// { kind: "bus" | "train" | "walk", label, to, points: [[lat, lng], ...], names, minutes, wait,
//   walkAfter, service, board, alight, route, color, lrt }, and `to` (optional) the place it
// ends at, { label, lat, lng }, for a live ETA link (js/share.js); `walkAfter` is the minutes
// walked after the ride, to the next one or the end, for the same. `from` (optional) is where
// it starts and `walkBefore` the minutes walked to the first ride, for Your trips
// (js/history.js); a train leg's `route`, `color` and `lrt` are its line, for the same.
// `origin` (optional) is the Navigate screen it was started from, for Back to Navigate (below).
// Start trip calls Trip.okToStart() first: with a trip still going, it asks before ending it.
// Trip.changeTo({ title, legs, to, origin, option }) sends the trip on somewhere else from where
// you are: Change destination, below.
//
// Your trips hears of the trip as it goes (record): when it starts, as each ride is boarded
// and left, and as it ends, so a tab closed mid-trip still leaves the rides taken so far.
// `points` are the stops from boarding to alighting, so a leg of 5 stops has 6 points, and
// `names` (optional) names each of them for the timeline. A bus leg's `service` and `alight`
// (the stop code you get off at) let the server find the bus, and `board` (the stop code you
// get on at) lets the clock wait for it; without them it goes by the clock alone.
//
// A walk leg (js/nav.js's tripFromNav) is the way on foot from the start to the first stop,
// between two rides, or from the last stop to the end: two points, where it starts and where it
// ends, and how long it should take. You're along it by how near its end you are, or by the
// clock without a fix, and it's done once you're there; a ride that ends at a walk is done
// once you're off. No Get Off Alert for a walk.
//
// In the Android app (2.0.0 and later), the trip's followed by the app's own service
// (TripPlugin, through js/app-bridge.js) instead of the page: it keeps your location coming with
// the screen off, shows the trip in a notification (its End trip ends it here too), and
// sounds the alert over the lock screen. The page still works everything out; the screen
// needn't stay on.
//
// Tapping the trip bar opens that timeline: the stops still ahead, with a blue dot where you
// are, gliding between stops like a progress bar. It's drawn once a frame only while the dot
// is moving, and moved with transforms, so an open timeline doesn't make the page lag. A bus
// leg's `codes` (optional) are the stop codes of its points: with them, tapping a stop on the
// timeline closes it and opens that stop's timings for the bus, below.
//
// Get ready to board: while you wait at the stop for a bus leg's bus (not on board yet: the
// fixes haven't shown you moving along its route), its live timing at your stop (`board`) is
// checked, and once it's about a minute away you're told, once per leg: a notification, a buzz
// and the bar. The server does the same while the app's in the background (api/_push/trip.js),
// and each side hears of the other's (`readied`), so it's said only once.
//
// Last train soon: each train ride still to board is checked the same way, against its station's
// train times (js/trains.js): once the train you'd catch is one of the day's last three that
// reach where you get off, the bar says so; once the last one leaves before you'd be on the
// platform, or has gone, it says that, and the trip finds another way, as for a lost last bus.
// A notification and a buzz the first time for each, as for buses.
//
// Last bus soon: each bus leg still to board has its last bus of the day at the stop you get on
// at (the route list's, js/network.js) checked against its live timings there, about once a
// minute. Down to its last three buses, as Explorer's stop cards tell it (js/map-card.js), its
// last bus due before you'd get to the stop, or gone already, and the bar says so in red, with
// a notification and a buzz the first time for each leg. A last bus you'll miss or have missed
// has the trip find another way by itself, by bus and train to where it ends (fetchWays,
// js/nav.js), leaving out that bus from that stop. It keeps the trip up to the waypoint, where
// the last ride before the lost bus ends, and plans from there for when you'd get there; with
// no ride before it, or nothing running from there, from where you are. The bar says what to
// do first, in words ("After Bus 21 to Blk 390: take Bus 12 there"), so there's nothing to work
// out: Reroute makes it the trip after the waypoint (replan). With your location on, Navigate
// from here opens Navigate from where you are to the end; without it, See all ways, from the
// waypoint.
//
// When it's switched by itself: a last bus lost and another way found, the trip doesn't wait
// to be asked. It becomes the trip after the waypoint straight away (autoSwitch), with a
// notification saying why, and the bar says so too, with Undo to go back to the way it was.
//
// A stop being skipped: with the last buses, each bus leg ahead is checked against the stops LTA says
// diverted buses are skipping (js/skips.js, skipWord; docs/skipped-stops-spec.md). Skipping where
// you'd get on or off, the bar says so, with a notification the first time, and another way is
// found as for a lost last bus; on the bus already, from the last stop before yours that it still
// serves. That way's only suggested (Reroute), never switched to, as a diversion can end before
// you're there. Only stops you'd ride past: it says it may take longer.
//
// Traffic: every 5 minutes, each bus leg still ahead asks how the traffic is on its way
// (/api/traffic, LTA's live speeds), and its minutes left go by it: its usual minutes, from
// Navigate, stretched stop by stop. A bus slowed by it, or with an incident on its way, has an
// orange line on the bar saying by how much and why, the road by name; tapped, the live map
// shows its road, orange where slow and red where jammed (LiveMap.traffic).
//
// A faster way: every 3 minutes the trip plans again from where you are (or from the next stop,
// on a ride), and if some other way gets you in at least FASTER_MIN minutes and FASTER_SHARE
// sooner, with its first bus's live timing in place of an average wait, the bar suggests it,
// and why: traffic, or a long wait for your bus. Walking the rest, or cycling with Settings'
// Cycling on, counts too. Reroute takes it; Keep my way puts it away for a while.
//
// Are you walking?: on a walk, a pace no walk keeps up (over NOT_WALKING_KMH for a minute or
// so of good fixes), with no steps to go with it (Motion) and not along the next ride, asks
// once a trip (#paceModal). I'm cycling or I'm driving says to ride safely, and offers each bus
// or train ride still ahead on the trip: one picked makes the trip a ride by bike or car to its
// stop or station, then the trip as it was from that ride on; or all the way there, to where
// the trip ends. Either is timed by the route there (/api/walk) and opens the live map on it;
// the bar says so, with Undo. Closing it keeps the walk.
//
// Change here: Change my way, at the top of the timeline, puts a Change here by every stop still
// ahead on a ride (hidden otherwise, so a stray tap on the timeline changes nothing). One plans
// the way on from there to where the trip ends, for getting off somewhere else and changing to
// another bus or train. The bar lists the ways, quickest first; the one picked becomes the trip
// from that stop (replan), the ride cut short there. That stop is then like a stop on the way:
// every way on from it is kept (trip.ways), and till you're on one the trip follows whichever you
// take, by location or LTA's buses (wayAhead, onSeen); the timeline lists them to pick by hand
// (takeWay). In step with flutter/lib/features/trips/trip.dart.
//
// Approximate location (precise location off, or the Google Play app) or none: fixes over
// ROUGH_FIX_M can't follow a ride, so on a bus the trip follows your bus itself on LTA's
// arrivals (followBus), or else the clock. A bus taken as boarded on a guess is asked about,
// "On Bus 228?" (askBoard), and I'm here by each stop on the timeline says where you are
// (imHere): with no location or approximate only, or after a minute with no good fix.
//
// Back to Navigate, beside Change my way, opens the Navigate screen the trip was started from,
// `origin`: { kind: "nav", from, to, via, when, way } for Bus and train (js/nav.js, `way` its
// wayKey), or { kind: "route", start, end, journey, when } for Bus only (js/planner.js)
// (openTripOrigin, js/nav.js). A trip started anywhere else has none, and no button. When the
// trip takes another way (switched by itself, Reroute, a faster way, Change here, or the other
// of Change here's ways you board), it's Navigate from where it changed to where the trip goes,
// on that way (wayOrigin, Augy, 15 December 2026); Undo puts it back. I'm cycling and I'm
// driving keep it as it was, as Navigate has no way of theirs to open.
//
// Change destination, beside Change my way, opens Navigate from where you are for a new place to
// go; a way picked there with Go this way becomes the trip from here, still the one trip, to the
// new place (changeTo).
//
// Every change to the trip, by itself or by you (a way picked after Change here, Reroute), says
// so on the bar with Undo, to put the trip back as it was if it was a slip (trip.switched).
//
// A bus leg's stops alone are a poor guide to where the bus goes: the straight line from one
// to the next can be kilometres off an expressway. So at the start each bus leg's road is
// fetched (/api/road, kept in `trip.roads`), and you're followed along it, within ON_ROAD_M.
// Without it (the router's down), the straight lines are used with room for the road to bend.
// The road can miss a bus's real way (a bus-only road the car router won't take), so a fix off
// it falls back on the straight lines, and a fix near a stop well down the route counts as on
// board whatever the road says.
//
// Walking is told from riding by the phone's accelerometer (Motion, below): the rhythm of your
// steps. Walking along a bus's route to your stop is never taken for riding it; once you've
// stopped walking, being 150 m down the route is enough to be on board (100 m down the next
// ride after a walk), and after you get off a bus your first steps near its last stop end
// the ride. On a walk with no good fix, your steps say how far you've got, not the clock.
// Without an accelerometer (or with it not allowed), the distances are as before it.
// In the Android app (2.0.8 and later), your average speed tells them apart too, as the page
// can't feel your steps with the screen off (Pace.java): about 10 km/h at most is walking,
// and a bus or train's 40 km/h or so is riding. Riding speed is never walking, whatever the
// steps say, and riding speed 150 m down a bus's route is enough to be on board.
//
// Off a train: a train runs beside roads and comes in to stations along bus routes, so a fix
// there is no sign you've got off. Off it near the next ride's first stop only once you've
// stopped (atSpeed), and on a bus after it only going its way (headingAlong), never back
// towards its first stop. A bus taken as boarded that a good fix then has standing at its first
// stop is waited for again (backAtStop). From one line to the next, underground, the clock
// moves you on at the interchange, and says so (`startBy`, `endBy` on trip.times) for Your trips.
//
// On the bar, a trip of more than one part (each ride and each walk; `legs` here) has Back and
// Next, to move it by hand. Back puts you where you were on the part before, or at its start if
// you'd finished it, and re-arms its alerts; the server hears it was by hand (`movedAt`), so
// it doesn't move you on again with what it had.
//
// A trip that rides or walks to Tuas or Woodlands Checkpoint (BusNet.isCheckpoint and
// nearCheckpoint, js/network.js), from the route planner or Navigate, has a MyICA button on the
// bar, for ICA's app and its immigration QR code, on phones only. In the Android app from 2.2.1
// (feature "myica") it opens MyICA itself, as the SimplyGo button does SimplyGo
// (OpenAppActivity.java), or its Play Store page where it isn't installed; anywhere else on
// Android, the Play Store page, and on iPhone and iPad, the App Store's. Either says Open once
// it's installed.
// Plain script: this project does not use ES modules, so exports go on window.
(function () {
  const $ = (sel) => document.querySelector(sel);
  const SETTING_KEY = "sgbus.getOffAlert";
  const SAVED_KEY = "sgbus.trip";
  // The trip kept past the page too, { at, trip }: sessionStorage goes with the app's process,
  // so a force close, or Android closing the app in the background, lost the trip and left
  // its shared ETA never arriving. Brought back on opening if it was saved within
  // KEPT_FOR_MS, and no other tab is running it (LOCK, held while one is).
  const KEPT_KEY = "sgbus.tripKept";
  const KEPT_FOR_MS = 3 * 60 * 60 * 1000;
  const LOCK = "sgbus-trip";

  const ALERT_STOPS = 2;
  // The last call, a stop before the end of a ride: "Ring the bell NOW" on a bus, "Get off at
  // the next station" on a train, buzzing "NOW" in Morse code. Keep api/_push/trip.js in step.
  const NOW_STOPS = 1;
  // Given only once it's sure you've left the stop before the last (Augy, 29 November 2026),
  // never as you come up to it or wait there (trip.past, surePast). On a bus, by a good fix:
  // this share of the way on from that stop, and further from it than the fix's accuracy plus
  // PAST_M, so the stop isn't within what the fix could mean. On a train, by such a fix, or
  // underground by the clock once it's TRAIN_PAST_SHARE of the way on. Keep in step with
  // flutter/lib/features/trips/trip.dart and api/_push/trip.js.
  const PAST_SHARE = 0.15;
  const PAST_M = 20;
  const TRAIN_PAST_SHARE = 1 / 3;
  // A fix this accurate counts; a rough one (indoors, underground) is ignored.
  const GOOD_FIX_M = 150;
  // A rough fix up to this is still good enough to tell you're nowhere near where the trip
  // has you, and realign it (see realign), though not to move you on.
  const ROUGH_FIX_M = 500;
  // Further than this, beyond the fix's own accuracy, from where the trip has you, and the
  // trip is wrong: the clock ran on while you waited indoors, or a stray fix sent it ahead.
  const REALIGN_M = 400;
  // While you wait at the first stop with no good fix, its live timings are checked this
  // often, and the clock held until your bus is due.
  const HOLD_CHECK_MS = 30 * 1000;
  // On board for sure once the fixes have moved you this many stops along the route within
  // this long (noteMove), or this far down its road, away from the stop you got on at.
  const MOVE_STOPS = 0.5;
  const MOVE_M = 150;
  const LEFT_STOP_M = 150;
  // From a walk to the next ride, by how much further from the walk's end than you've been:
  // WALK_LEFT_M once the accelerometer says you've stopped walking, WALK_LEFT_UNSURE_M
  // without it, so walking past a later stop on the route to yours doesn't count.
  const WALK_LEFT_M = 100;
  const WALK_LEFT_UNSURE_M = 300;
  const MOVE_WINDOW_MS = 10 * 60 * 1000;
  // Fixes come many times a second; one this often is kept to tell you've moved.
  const MOVE_SAMPLE_MS = 3 * 1000;
  // Near enough to a stop on the leg to say you're there.
  const ON_ROUTE_M = 250;
  // Near enough to a bus leg's road (trip.roads) to be on it.
  const ON_ROAD_M = 100;
  // Without the road, as much of the straight line between two stops as the road may bend
  // away from it, at least ON_ROUTE_M.
  const BEND_SHARE = 0.3;
  // A fix comes many times a second: the bar and the saved trip are brought up to date at most
  // this often. The timeline's dot eases between them on its own.
  const REDRAW_MS = 500;
  // With no good fix for this long, go by the clock instead.
  const FIX_STALE_MS = 60 * 1000;
  const TICK_MS = 15 * 1000;
  // Following your bus on LTA's arrivals while the location can't follow you (followBus): how
  // often it's looked up; how far, in stops, a bus may be from where yours should be and still
  // be taken for it (MATCH_STOPS in api/_push/trip.js); and, waiting at the stop, how lately a
  // bus must have left it to have taken you (no earlier than the part began, or I'm here put you
  // there), and how far past the stop it must be to have left. With an approximate fix, a bus
  // further from it than its accuracy and BUS_ROUGH_SLACK_M isn't yours. In step with the app's
  // trip.dart.
  const BUS_EVERY_MS = 30 * 1000;
  const MATCH_STOPS = 2;
  const BUS_LEFT_MS = 90 * 1000;
  const BUS_LEFT_STOPS = 0.2;
  const BUS_ROUGH_SLACK_M = 1000;
  // How long "On the 228?" stays asked (askBoard): no answer by then is yes.
  const ASK_FOR_MS = 3 * 60 * 1000;
  // "OFF" in Morse code (--- ..-. ..-.), buzz and pause in turn, with a 120 ms dot: a dash is
  // three dots, the gap inside a letter one dot, and between letters three. Keep sw.js in step.
  const VIBRATION = [
    360, 120, 360, 120, 360, 360, // O  ---
    120, 120, 120, 120, 360, 120, 120, 360, // F  ..-.
    120, 120, 120, 120, 360, 120, 120, // F  ..-.
  ];
  // "NOW" (-. --- .--) for the last call, and "END" (. -. -..) as the trip ends: the same dot,
  // dash and gaps. Keep sw.js and Notifications.java in step.
  const NOW_VIBRATION = [
    360, 120, 120, 360, // N  -.
    360, 120, 360, 120, 360, 360, // O  ---
    120, 120, 360, 120, 360, // W  .--
  ];
  const END_VIBRATION = [
    120, 360, // E  .
    360, 120, 120, 360, // N  -.
    360, 120, 120, 120, 120, // D  -..
  ];

  // The timeline's dot closes this share of the gap to where you are every FRAME_MS, at
  // whatever rate the screen draws, so it eases rather than jumps when a new fix comes in.
  const FRAME_MS = 50;
  const EASE = 0.15;
  // With no fix, the clock moves the dot on slowly; this often it's checked for that.
  const NUDGE_MS = 1000;

  // Get ready to board: the bus's timing at your stop is checked this often while you wait,
  // and more often once it's close, and you're told once it's this near. Keep BOARD_MS and the
  // wording in step with api/_push/trip.js.
  const BOARD_CHECK_MS = 30 * 1000;
  const BOARD_CHECK_NEAR_MS = 15 * 1000;
  const BOARD_NEAR_MS = 3 * 60 * 1000;
  const BOARD_MS = 75 * 1000;
  // A bus LTA has as already at the stop for longer than this has likely gone.
  const BOARD_GONE_MS = -30 * 1000;
  // Two short buzzes: not the Get Off Alert's "OFF".
  const BOARD_VIBRATION = [200, 120, 200];

  let trip = null;
  let arrivedTimer = null; // ends the trip a minute after you've arrived
  let watchId = null;
  let nativeSubs = null; // the app's location and end events, while it follows the trip
  let nativeText = null; // what its notification last said
  let tick = null;
  let wakeLock = null;
  let expanded = false;
  let frame = null; // the pending animation frame, while the dot is moving
  let nudge = null;
  let lastFrame = null;
  let shown = null; // the dot's drawn position, as a stop index with a fraction
  let builtLeg = null;
  let shownStop = null;
  let geo = null; // the current leg's column, measured (see measure)
  let passedUpTo = null;
  let busAt = 0; // when followBus last looked
  let lastHere = null; // the last fix, of any accuracy, as { lat, lng, accuracy }
  let builtHere = null; // whether the timeline was drawn with I'm here, and the ways open

  const enabled = () => {
    try {
      return localStorage.getItem(SETTING_KEY) !== "off";
    } catch {
      return true;
    }
  };

  function setEnabled(on) {
    try {
      if (on) localStorage.removeItem(SETTING_KEY);
      else localStorage.setItem(SETTING_KEY, "off");
    } catch {}
  }

  const isWalk = (leg) => leg?.kind === "walk";
  // A walk taken on foot, not by bike or car (footLeg).
  const onFoot = (leg) => isWalk(leg) && !leg.cycle && !leg.drive;
  // On a walk, this near its end and you're there.
  const WALK_ARRIVE_M = 40;
  const inApp = () => Boolean(window.AppBridge?.native && AppBridge.has("trip"));

  function metres([lat1, lng1], [lat2, lng2]) {
    const rad = (d) => (d * Math.PI) / 180;
    const h = Math.sin(rad(lat2 - lat1) / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lng2 - lng1) / 2) ** 2;
    return 6371000 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
  }

  function save() {
    try {
      if (trip) sessionStorage.setItem(SAVED_KEY, JSON.stringify(trip));
      else sessionStorage.removeItem(SAVED_KEY);
    } catch {}
    try {
      if (trip) localStorage.setItem(KEPT_KEY, JSON.stringify({ at: Date.now(), trip }));
    } catch {}
  }

  // The kept trip gone with the trip it is, not another tab's since.
  function forget(tripId) {
    try {
      if (JSON.parse(localStorage.getItem(KEPT_KEY) || "null")?.trip?.tripId === tripId) localStorage.removeItem(KEPT_KEY);
    } catch {}
  }

  // Held while this page runs a trip, so another tab opened meanwhile leaves the kept one be.
  // Waited for, not tried once: a new trip straight after another asks before the last
  // release has gone through. Granted with no trip by then, it's let go at once.
  let unlock = null;
  let locking = false;
  function lock() {
    if (locking || !navigator.locks) return;
    locking = true;
    navigator.locks.request(LOCK, () => {
      if (!trip) {
        locking = false;
        return null;
      }
      return new Promise((done) => { unlock = done; });
    }).catch(() => { locking = false; });
  }
  function release() {
    if (!unlock) return;
    unlock();
    unlock = null;
    locking = false;
  }

  // ---------- walking or not, by the accelerometer ----------

  // A step is a rise in the phone's acceleration above the pull of gravity, past STEP_HIGH, and
  // its fall back below STEP_LOW, at least STEP_GAP_MS after the last. Walking is
  // WALK_STEPS of them in the last WALK_WINDOW_MS at a walker's even rhythm; a bus's bumps
  // come unevenly. "still" (riding, or standing) once there's been no step for STILL_MS.
  const STEP_HIGH = 1.3; // m/s², above the slow average (gravity)
  const STEP_LOW = -0.4;
  const STEP_GAP_MS = 280;
  const WALK_WINDOW_MS = 5000;
  const WALK_STEPS = 7;
  const STEP_EVENNESS = 0.3; // the steps' gaps vary by at most this share of their average
  const STILL_MS = 8000;
  // No reading for this long and there's no accelerometer to go by (or the page is hidden).
  const MOTION_STALE_MS = 3000;
  const STRIDE_M = 0.7;
  const WALK_DETOUR = 1.3;
  // The app's last word on your speed (Pace.java) goes for this long.
  const PACE_STALE_MS = 10000;

  const Motion = (() => {
    let listening = false;
    let base = null;
    let smooth = null;
    let rising = false;
    let lastStep = 0;
    let lastReading = 0;
    let firstReading = 0;
    let steps = [];
    let pace = null; // { state, t }: the app's walking, riding or still, by your average speed

    function onMotion(e) {
      const a = e.accelerationIncludingGravity;
      if (!a || a.x == null || a.y == null || a.z == null) return;
      const now = Date.now();
      if (!firstReading || now - lastReading > MOTION_STALE_MS) {
        firstReading = now;
        base = null;
        steps = [];
      }
      lastReading = now;
      const mag = Math.hypot(a.x, a.y, a.z);
      base = base == null ? mag : base + (mag - base) * 0.02;
      smooth = smooth == null ? mag : smooth + (mag - smooth) * 0.35;
      const d = smooth - base;
      if (!rising && d > STEP_HIGH) rising = true;
      else if (rising && d < STEP_LOW) {
        rising = false;
        if (now - lastStep >= STEP_GAP_MS) {
          lastStep = now;
          steps.push(now);
          if (steps.length > 2000) steps = steps.slice(-1000);
        }
      }
    }

    // Whether the steps in the window are a walk: enough of them, evenly spaced.
    function walking(now) {
      const recent = steps.filter((t) => now - t <= WALK_WINDOW_MS);
      if (recent.length < WALK_STEPS) return false;
      const gaps = recent.slice(1).map((t, i) => t - recent[i]);
      const mean = gaps.reduce((x, y) => x + y, 0) / gaps.length;
      const spread = Math.sqrt(gaps.reduce((x, g) => x + (g - mean) ** 2, 0) / gaps.length);
      return mean <= 1100 && spread / mean <= STEP_EVENNESS;
    }

    return {
      // From a tap, for iOS. Elsewhere there's nothing to ask.
      allow() {
        try {
          if (typeof DeviceMotionEvent !== "undefined" && typeof DeviceMotionEvent.requestPermission === "function") {
            DeviceMotionEvent.requestPermission().then((r) => r === "granted" && trip && Motion.start()).catch(() => {});
          }
        } catch {}
      },
      start() {
        if (listening || typeof window.DeviceMotionEvent === "undefined") return;
        listening = true;
        window.addEventListener("devicemotion", onMotion);
      },
      stop() {
        if (!listening) return;
        listening = false;
        window.removeEventListener("devicemotion", onMotion);
        steps = [];
        firstReading = lastReading = 0;
        pace = null;
      },
      // From the app, with each fix: "walking", "riding", "still", or nothing to go by.
      setPace(state) {
        pace = state ? { state, t: Date.now() } : null;
      },
      // "walking", "still" (standing, or riding with no word on speed), "riding" (at a bus or
      // train's speed), or null with nothing to go by. Riding speed goes over the steps (a
      // bus's bumps can pass for them); walking speed with no steps for a while is a bus in a
      // jam, not a walk; and with no steps to go by (the screen off), the speed alone.
      state() {
        const now = Date.now();
        const byStep = Motion.byStep(now);
        const bySpeed = pace && now - pace.t <= PACE_STALE_MS ? pace.state : null;
        if (bySpeed === "riding") return "riding";
        if (bySpeed === "walking") return byStep === "still" ? "still" : "walking";
        return byStep ?? bySpeed;
      },
      // By the steps alone.
      byStep(now = Date.now()) {
        if (!listening || now - lastReading > MOTION_STALE_MS || now - firstReading < 2000) return null;
        if (walking(now)) return "walking";
        return now - lastStep >= STILL_MS && now - firstReading >= STILL_MS ? "still" : null;
      },
      // Whether readings are coming in; the steps since a time; and since when the readings
      // have run unbroken.
      reading: () => listening && Date.now() - lastReading <= MOTION_STALE_MS,
      stepsSince: (t) => steps.filter((x) => x > t).length,
      since: () => firstReading || Infinity,
    };
  })();

  // ---------- across the Causeway ----------

  // A bus ride across the Causeway, as three legs: to the first checkpoint, across to the
  // other, and on. Everyone gets off at each to clear immigration (BusNet.crossing), so the
  // Get Off Alert says so at both, and the time to clear, by Settings' Immigration time or the
  // time of day (When.customsMin), is the wait before getting on again, half at each. Each
  // part's minutes are from its own distance, as tripLegForBus (script.js) times a ride.
  const HOP_M_PER_MIN = 250;
  function acrossTheCauseway(legs) {
    return legs.flatMap((leg) => {
      const codes = leg.kind === "bus" && leg.codes?.length === leg.points?.length ? leg.codes : null;
      const crossings = codes ? codes.map((c, k) => k && window.BusNet?.crossing(codes[k - 1], c) && [k, BusNet.crossing(codes[k - 1], c)]).filter(Boolean) : [];
      if (!crossings.length) return [leg];
      // script.js's LS, a top-level const rather than on window.
      const own = typeof LS !== "undefined" ? LS.getCustoms() : "auto";
      const clearing = (way) => (own === "auto" ? When.customsMin(way, Date.now()) : Number(own));
      const cuts = [0, ...crossings.flatMap(([k]) => [k - 1, k]), codes.length - 1];
      const parts = [];
      for (let p = 1; p < cuts.length; p++) {
        const [a, b] = [cuts[p - 1], cuts[p]];
        if (b <= a) continue;
        const points = leg.points.slice(a, b + 1);
        let along = 0;
        for (let i = 1; i < points.length; i++) along += metres(points[i - 1], points[i]);
        // Across, after Singapore's or Malaysia's side: the first half of the clearing; on
        // from the other checkpoint: the second half.
        const crossing = crossings.find(([k]) => k === b && a === k - 1);
        const after = crossings.find(([k]) => k === a);
        const wait = crossing ? Math.ceil(clearing(crossing[1]) / 2) : after ? Math.floor(clearing(after[1]) / 2) : leg.wait;
        parts.push({
          ...leg,
          label: crossing ? I18n.t("trip.acrossCauseway", "{ride} across the Causeway", { ride: leg.label }) : leg.label,
          to: leg.names?.[b] || leg.to,
          points,
          names: leg.names?.slice(a, b + 1),
          codes: codes.slice(a, b + 1),
          minutes: along / HOP_M_PER_MIN,
          wait,
          walkAfter: b === codes.length - 1 ? leg.walkAfter : 0,
          board: codes[a],
          alight: codes[b],
        });
      }
      return parts;
    });
  }

  // ---------- starting and ending ----------

  // Whether a new trip may start (Augy, 6 December 2026): with one still going, Start trip asks
  // first, as starting another ends it the way End trip does (settle: arrived if you're off at
  // its last ride's stop, else its rides so far earn their coins). One that's got there already
  // doesn't ask. In step with the app's Trip.okToStart (features/trips/trip.dart) and the bot's
  // trip_start (telegram-bot/src/handlers/trips.py).
  function okToStart() {
    if (!trip || trip.arrived) return true;
    return confirm(I18n.t("trip.replaceConfirm", "You're on a trip: {trip}. End it and start this one? It earns uwuCoins for the rides so far.", { trip: trip.title || "" }));
  }

  function start({ title, legs, to = null, from = null, walkBefore = 0, origin = null }) {
    if (!legs?.length) return;
    legs = acrossTheCauseway(legs);
    // A trip still running is over as this one starts: Your trips keeps what it got to, and it
    // earns what it rode (settle).
    if (trip) settle();
    stop(false);
    // iOS asks before a page may read the accelerometer, and only from a tap: this one.
    Motion.allow();
    boardCheckedAt = 0;
    boardEta = null;
    lastCheckedAt = 0;
    lastHeard = {};
    another = null;
    changing = null;
    trafficHeard = {};
    trafficCheckedAt = 0;
    faster = null;
    fasterCheckedAt = 0;
    fasterKept = null;
    roadsAsked = null;
    const now = Date.now();
    trip = {
      tripId: crypto.randomUUID(),
      title,
      legs,
      to,
      from,
      walkBefore,
      origin,
      startedAt: now,
      leg: 0,
      at: 0, // the index of the stop you're at or have just passed, on the current leg
      legStartedAt: now,
      lastFixAt: 0,
      alerted: legs.map(() => false),
      // Whether each ride's last call (NOW_STOPS) was given.
      nowAlerted: legs.map(() => false),
      // The ride it's sure you've left the stop before the last on, for its last call (surePast).
      past: null,
      // Whether each leg's Get ready to board was given.
      readied: legs.map(() => false),
      // Whether each leg's last bus warning was sent as a notification (watchLastBus).
      lastWarned: legs.map(() => false),
      // Each bus leg's road (fetchRoads), as { path, stops, cum }; false if there's none to
      // be had, null if it's not been got yet.
      roads: legs.map(() => null),
      noLocation: false,
      // When each leg began, was boarded (`gps` when the fixes showed it) and ended.
      times: legs.map((_, i) => (i === 0 ? { start: now } : {})),
    };
    save();
    record();
    run();
    // Asked once, so the alert can also show as a notification over a locked screen's wake.
    // Once allowed, the server can send it while the app is in the background too.
    if ("Notification" in window && Notification.permission === "default") Notification.requestPermission().then(sync).catch(() => {});
  }

  function run() {
    if (!trip) return;
    lock();
    render();
    if (inApp()) followNatively();
    else watchHere();
    Motion.start();
    tick = setInterval(onTick, TICK_MS);
    keepAwake();
    sync();
    watchBoard();
    watchLastBus();
    watchTraffic();
    fetchRoads();
  }

  // Each bus leg's road, once per trip (a reload asks again for any it didn't get).
  let roadsAsked = null;
  function fetchRoads() {
    if (!trip || roadsAsked === trip) return;
    roadsAsked = trip;
    const asked = trip;
    asked.roads ??= asked.legs.map(() => null);
    asked.legs.forEach(async (leg, i) => {
      if (leg.kind !== "bus" || leg.points.length < 2 || asked.roads[i] != null) return;
      try {
        const points = leg.points.map(([lat, lng]) => `${lat.toFixed(5)},${lng.toFixed(5)}`).join(";");
        const res = await fetch(`/api/road?points=${encodeURIComponent(points)}`);
        if (!res.ok) return;
        const road = await res.json();
        if (trip !== asked) return;
        asked.roads[i] = road?.path?.length >= 2 && road.stops?.length === leg.points.length ? withCum(road) : false;
        save();
      } catch {}
    });
  }

  // The road with the distance along it to each of its points, for alongRoad.
  function withCum({ path, stops }) {
    const cum = [0];
    for (let k = 1; k < path.length; k++) cum.push(cum[k - 1] + metres(path[k - 1], path[k]));
    // The stops as measured on the server, scaled to this measure of the path.
    const scale = stops[stops.length - 1] ? cum[cum.length - 1] / stops[stops.length - 1] : 1;
    return { path, stops: stops.map((m) => m * scale), cum };
  }

  const roadOf = (leg) => trip?.roads?.[trip.legs.indexOf(leg)] || null;

  function watchHere() {
    if ("geolocation" in navigator) {
      watchId = navigator.geolocation.watchPosition(onFix, onFixError, { enableHighAccuracy: true, maximumAge: 0, timeout: 30000 });
    } else {
      trip.noLocation = true;
    }
  }

  // How the app's trip notification looks for the part you're on (help desk #6): a bus, a train
  // or walking for its icon, tinted the line's colour on a train (the bus green, a walk blue, as
  // the live map draws them), and the bus or line next to the app's name. An app from before
  // 2.2.7 ignores them and keeps its own icon.
  const NATIVE_COLOURS = { bus: "#1f9d55", walk: "#2f7dff", train: "#7a4fd6" };
  const LINE_COLOURS = { EW: "#009645", CG: "#009645", NS: "#d42e12", NE: "#9900aa", CC: "#fa9e0d", CE: "#fa9e0d", DT: "#005ec4", TE: "#9d5b25" };
  function nativeLook() {
    const leg = trip?.legs[trip.leg];
    if (!leg) return {};
    const kind = leg.kind === "train" ? "train" : leg.kind === "walk" ? "walk" : "bus";
    const line = kind === "train" ? String(leg.route || "").toUpperCase().slice(0, 2) : "";
    const color = /^#[0-9a-f]{6}$/i.test(leg.color || "") ? leg.color : LINE_COLOURS[line] || (leg.lrt ? "#748477" : NATIVE_COLOURS[kind]);
    return { icon: kind, color, sub: leg.label || "" };
  }

  // The app's TripService: its fixes come here as the browser's would, screen off or not.
  function followNatively() {
    const asked = trip;
    nativeSubs = [
      AppBridge.on("Trip", "location", (f) => {
        Motion.setPace(f.pace);
        onFix({ coords: { latitude: f.lat, longitude: f.lng, accuracy: f.accuracy } });
      }),
      AppBridge.on("Trip", "end", () => stop()),
      // Not this one, on the notification's "On the 228?" (TripService.java).
      AppBridge.on("Trip", "notOn", () => notThisOne()),
    ];
    nativeText = statusText();
    AppBridge.call("Trip", "start", { title: trip.title, text: nativeText, ...nativeLook() }).catch((err) => {
      if (trip !== asked) return;
      if (err?.code === "permission") {
        trip.noLocation = true;
        render();
      } else if (err?.code !== "ended") {
        // The app couldn't: the page follows the trip itself, while it's on screen.
        console.warn("the app couldn't follow the trip:", err);
        dropNative();
        watchHere();
      }
    });
  }

  function dropNative() {
    nativeSubs?.forEach((sub) => sub.remove());
    nativeSubs = null;
    nativeText = null;
  }

  function stop(clear = true) {
    if (clear && trip) settle();
    if (watchId != null) navigator.geolocation.clearWatch(watchId);
    watchId = null;
    if (nativeSubs) {
      dropNative();
      AppBridge.call("Trip", "stop").catch(() => {});
    }
    clearInterval(tick);
    tick = null;
    Motion.stop();
    clearTimeout(arrivedTimer);
    arrivedTimer = null;
    releaseAwake();
    release();
    if (clear) {
      // A trip being shared as a live ETA link says it's over (js/share.js).
      if (trip) window.dispatchEvent(new CustomEvent("trip:end", { detail: { tripId: trip.tripId } }));
      if (trip) forget(trip.tripId);
      trip = null;
      save();
      unsync();
      setExpanded(false);
      $("#tripBar").classList.add("hidden");
      document.body.classList.remove("on-trip");
    }
  }

  // ---------- where you are ----------

  // As far along a ride as anything could have gone since the last place the trip was sure of
  // (its anchor): at MAX_KMH, plus REACH_SLACK_M for the fixes' wobble. A fix further on than
  // that, near a later stop the route comes back past or a stray, doesn't move you on there,
  // and nor does realign; the anchor's time is kept, so a real jump is taken once time allows.
  const MAX_KMH_ON = { bus: 80, train: 100 };
  const REACH_SLACK_M = 400;
  function reach(leg) {
    const a = trip.anchor;
    const kmh = MAX_KMH_ON[leg.kind];
    if (!a || !kmh) return Infinity;
    const last = leg.points.length - 1;
    const m = metresAlong(leg, Math.min(last, a.pos)) + (Math.max(0, Date.now() - a.t) / 1000) * (kmh / 3.6) + REACH_SLACK_M;
    return posAtMetres(leg, m);
  }

  // Where along a leg, as a stop index with a fraction, `m` metres down it is.
  function posAtMetres(leg, m) {
    const last = leg.points.length - 1;
    let prev = 0;
    for (let i = 1; i <= last; i++) {
      const at = metresAlong(leg, i);
      if (at >= m) return i - 1 + (at > prev ? (m - prev) / (at - prev) : 1);
      prev = at;
    }
    return last;
  }

  // Good fixes of the last few minutes on this trip, one every MOVE_SAMPLE_MS, as { p, acc, t }:
  // for how fast you're going (speedKmh) and which way along a ride (headingAlong), so a train
  // running beside a bus's route, or coming in to the station it starts at, isn't taken for
  // getting off the train and on the bus.
  const RECENT_KEEP_MS = 3 * 60 * 1000;
  // Your speed over this much of them, at least SPEED_MIN_MS.
  const SPEED_SPAN_MS = 30 * 1000;
  const SPEED_MIN_MS = 10 * 1000;
  // Which way along a ride, from a fix this long ago or more, up to RECENT_KEEP_MS.
  const HEADING_MIN_MS = 10 * 1000;
  let recentFixes = [];
  let recentFor = null;

  function keepFix(here, accuracy) {
    const now = Date.now();
    if (recentFor !== trip.tripId) [recentFixes, recentFor] = [[], trip.tripId];
    const last = recentFixes[recentFixes.length - 1];
    if (last && now - last.t < MOVE_SAMPLE_MS) return;
    recentFixes = [...recentFixes.filter((f) => now - f.t <= RECENT_KEEP_MS), { p: here, acc: accuracy, t: now }];
  }

  // Your speed lately in km/h, less the fixes' own wobble, or null without fixes enough apart.
  function speedKmh() {
    const now = Date.now();
    const last = recentFixes[recentFixes.length - 1];
    const first = recentFixes.find((f) => now - f.t <= SPEED_SPAN_MS);
    if (recentFor !== trip?.tripId || !last || !first || last.t - first.t < SPEED_MIN_MS || now - last.t > SPEED_SPAN_MS) return null;
    return (Math.max(0, metres(first.p, last.p) - (first.acc + last.acc) / 2) / ((last.t - first.t) / 1000)) * 3.6;
  }

  // Going at a bus or train's speed: by the app's word on your pace (Motion), or the fixes.
  const atSpeed = () => Motion.state() === "riding" || (speedKmh() ?? 0) > NOT_WALKING_KMH;

  // Which way you've gone along `leg` lately, from where you are: 1 down it (MOVE_M further
  // on than a fix of the last few minutes), -1 back up it towards its start (MOVE_M nearer),
  // 0 for neither, or without a fix on it to go by.
  function headingAlong(leg, here) {
    const now = Date.now();
    const at = alongLeg(here, leg, 0);
    if (at == null || recentFor !== trip.tripId) return 0;
    const m = metresAlong(leg, at);
    let way = 0;
    for (const f of recentFixes) {
      if (now - f.t < HEADING_MIN_MS) continue;
      const was = alongLeg(f.p, leg, 0);
      if (was == null) continue;
      const d = m - metresAlong(leg, was);
      if (d >= MOVE_M) way = 1;
      else if (d <= -MOVE_M) way = -1;
    }
    return way;
  }

  function onFix(pos) {
    const accuracy = pos.coords.accuracy;
    if (!trip) return;
    lastHere = { lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy };
    if (accuracy > ROUGH_FIX_M) {
      // Nothing better lately: approximate location, as Android gives an app or a browser with
      // precise location off. The clock takes over, as with none, and LTA follows your bus.
      if (!trip.roughOnly && goingByClock()) {
        trip.roughOnly = true;
        save();
        render();
      }
      return;
    }
    const here = [pos.coords.latitude, pos.coords.longitude];
    let leg = trip.legs[trip.leg];
    if (accuracy <= GOOD_FIX_M) trip.me = { lat: here[0], lng: here[1], accuracy: Math.round(accuracy), t: Date.now() };
    // Already on a later ride: on to it, on board.
    const ahead = accuracy <= GOOD_FIX_M ? rideAhead(here, leg) : -1;
    if (accuracy <= GOOD_FIX_M) keepFix(here, accuracy);
    if (ahead !== -1) {
      while (trip.leg < ahead) nextLeg(false, "fix");
      leg = trip.legs[trip.leg];
      boardedNow(alongLeg(here, leg, 0) ?? 0);
    } else if (accuracy <= GOOD_FIX_M) {
      // On another of Change here's ways: the trip takes it, on board, with Undo.
      const w = wayAhead(here, leg);
      if (w) {
        takeWay(w.way, { onBoard: true, note: { title: I18n.t("trip.tookWay", "On {ride} now: the trip follows that way.", { ride: rideName(firstRide(trip.ways[w.way])) }), reason: "", now: "" } });
        leg = trip.legs[trip.leg];
        boardedNow(w.along);
      }
    }
    // What's seen of this ride, for whether it was really taken (js/rides.js).
    window.RideCheck?.see(trip, trip.leg, here, accuracy);
    if (isWalk(leg)) return onWalkFix(here, accuracy, leg);
    if (realign(here, accuracy, leg)) return;
    if (accuracy > GOOD_FIX_M) return;
    if (backAtStop(here, accuracy, leg)) return;
    trip.lastFixAt = Date.now();
    trip.noLocation = false;
    trip.roughOnly = false;
    trip.busTrack = null;
    trip.boardAsk = null;
    // Alerted well before the stop, by the server about another bus: it can go off again.
    if (trip.alerted[trip.leg] && wellShort()) overrule();

    // Not yet on the bus for sure: you stay at the first stop, and the clock waits, until the
    // fixes show you moving along its route (noteMove).
    if (!underWay(leg) && !noteMove(here, alongLeg(here, leg, 0), accuracy)) {
      trip.anchor = { pos: 0, t: Date.now() };
      soon();
      return;
    }

    const road = roadOf(leg);
    const far = reach(leg);
    // The nearest stop on this leg at or past the last one, so a fix that wobbles behind
    // can't send you back; realign deals with one that's really somewhere else. Not past
    // where you could have got to by now (reach).
    let best = -1;
    let bestM = Infinity;
    for (let i = Math.max(0, trip.at - 1); i < leg.points.length; i++) {
      const m = metres(here, leg.points[i]);
      if (m < bestM) [best, bestM] = [i, m];
    }
    const tooFar = best !== -1 && bestM <= (road ? ON_ROAD_M : ON_ROUTE_M) && best > far;
    if (best !== -1 && bestM <= (road ? ON_ROAD_M : ON_ROUTE_M) && !tooFar) trip.at = Math.max(trip.at, best);
    // How far between stops, for the timeline's dot; and every stop behind that, passed. On
    // the road that's sure enough to go by, so a stop passed at speed, between fixes, or one
    // after a long stretch that the fixes never came near counts all the same.
    const along = alongLeg(here, leg, trip.at);
    if (along != null && along <= far) {
      trip.pos = Math.max(trip.pos || 0, along);
      trip.at = Math.max(trip.at, Math.floor(along + 0.001));
      trip.onLegAt = Date.now();
      if (surePast(leg, here, along, accuracy)) trip.past = trip.leg;
    }
    // Ahead of anywhere you could be: no move, and the clock's anchor kept as it was.
    if (tooFar || (along != null && along > far)) {
      soon();
      return;
    }
    // The clock goes on from here if the fixes stop.
    trip.anchor = { pos: Math.max(trip.pos || 0, trip.at), t: Date.now() };

    // Off the bus: walking, by the accelerometer, near its last stop, once you're nearly there.
    const lastStop = leg.points.length - 1;
    if (leg.kind === "bus" && trip.at >= lastStop - 1 && Motion.state() === "walking" && metres(here, leg.points[lastStop]) <= ON_ROUTE_M) {
      trip.at = lastStop;
      trip.pos = lastStop;
    }

    // Off at the end of this leg and already near the next one's first stop: on to it. Off a
    // train once it's stopped, too: the clock can have it at the station while it's still
    // coming in, past the stops of a bus from there.
    const next = trip.legs[trip.leg + 1];
    if (next && trip.at >= leg.points.length - 1 && metres(here, next.points[0]) <= ON_ROUTE_M && !(leg.kind === "train" && atSpeed())) nextLeg(false, "fix");
    check();
  }

  // On a walk: how far along it you are, by how much nearer its end you are than its start, and
  // there once you're near it. Never back, so a wobbling fix doesn't undo the way walked.
  function onWalkFix(here, accuracy, leg) {
    if (accuracy > GOOD_FIX_M) return;
    const now = Date.now();
    trip.lastFixAt = now;
    trip.noLocation = false;
    trip.roughOnly = false;
    const start = leg.points[0];
    const end = leg.points[leg.points.length - 1];
    const left = metres(here, end);
    trip.nearEnd = Math.min(trip.nearEnd ?? Infinity, left);
    const pos = Math.min(1, Math.max(0, 1 - left / Math.max(1, metres(start, end))));
    trip.pos = Math.max(trip.pos || 0, pos);
    trip.anchor = { pos: trip.pos, t: now };
    trip.onLegAt = now;
    if (left <= WALK_ARRIVE_M + Math.min(accuracy, 40)) {
      trip.at = 1;
      trip.pos = 1;
    }
    watchPace(here, accuracy, leg);
    check();
  }

  // Whether this leg is under way for sure. A bus leg is once the fixes have shown you moving
  // along its route (noteMove); until then the trip keeps you at the first stop and the clock
  // doesn't run, so waiting for the bus never counts as riding it. A train leg goes by the
  // clock from the start, as GPS gives out underground, and so does any leg with location
  // turned off or only approximate, where the clock (and LTA's buses, followBus) is all there is.
  function underWay(leg) {
    return Boolean(trip.boarded) || leg.kind !== "bus" || clockOnly();
  }

  // The clock's all the trip has: location refused, or only fixes too rough to follow you by
  // (approximate location) with no good one lately. A good fix takes over again.
  const clockOnly = () => Boolean(trip.noLocation || trip.roughOnly);
  // No good fix for FIX_STALE_MS: going by the clock.
  const goingByClock = () => !trip.lastFixAt || Date.now() - trip.lastFixAt > FIX_STALE_MS;

  // Whether there's another ride after this leg, to change to.
  const ridesAfter = () => trip.legs.slice(trip.leg + 1).some((l) => !isWalk(l));

  // Good fixes along the leg before boarding, as { along, m, t }, one every MOVE_SAMPLE_MS:
  // `m` is how far down the route that is, in metres. Boarded once you're really moving down
  // the route, not a fix wobbling about the stop you wait at: LEFT_STOP_M from the stop and
  // MOVE_M further down than a fix in the last MOVE_WINDOW_MS (or the leg's whole time, if
  // that's longer, for a long stretch with no stop); or at or past the second stop and
  // MOVE_STOPS on from such a fix; or at any stop after the first, within ON_ROAD_M of it.
  // Or, LEFT_STOP_M from the stop, within ON_ROUTE_M of a later one, whether or not the fix is
  // on the route's road. Says whether you're now on board.
  function noteMove(here, along, accuracy = 0) {
    const now = Date.now();
    const leg = trip.legs[trip.leg];
    // On foot, by the accelerometer: walking to the stop, or about it, not riding.
    if (Motion.state() === "walking") {
      trip.moves = [];
      return false;
    }
    // A rough fix can be LEFT_STOP_M out on its own.
    const fromStop = metres(here, leg.points[0]) - Math.max(0, accuracy - 50);
    // A stop by the one you got on at (across the road, on a route that comes back) doesn't count.
    let near = -1;
    let nearM = Infinity;
    leg.points.forEach((p, i) => {
      const d = metres(here, p);
      if (i > 0 && d < nearM && metres(p, leg.points[0]) >= LEFT_STOP_M) [near, nearM] = [i, d];
    });
    const atStop = near !== -1 && (nearM <= ON_ROAD_M || (fromStop >= LEFT_STOP_M && nearM <= ON_ROUTE_M));
    along ??= atStop ? near : null;
    if (along == null) return false;
    const m = metresAlong(leg, along);
    const span = Math.max(MOVE_WINDOW_MS, (leg.minutes || 0) * 60000);
    const moves = (trip.moves || []).filter((x) => now - x.t <= span);
    const moved = atStop
      || (fromStop >= LEFT_STOP_M && moves.some((x) => m - (x.m ?? 0) >= MOVE_M))
      || (fromStop >= LEFT_STOP_M && m >= MOVE_M && Motion.state() === "riding")
      || (along >= 1 && fromStop > ON_ROAD_M && moves.some((x) => along - x.along >= MOVE_STOPS));
    const lastT = moves.length ? moves[moves.length - 1].t : 0;
    trip.moves = now - lastT >= MOVE_SAMPLE_MS ? [...moves.slice(-240), { along, m, t: now }] : moves;
    // Going back up the route, towards the stop you get on at: on something else coming to it
    // (a train into the station there), not on board.
    if (!moved || headingAlong(leg, here) === -1) return false;
    boardedNow(along, moves);
    return true;
  }

  // On board for sure, `along` the leg now. Boarded about as long ago as riding this far along
  // takes, by the leg's own time per stop, though not before the last fix in `moves` that still
  // had you at the stop.
  function boardedNow(along, moves = [], guess = false) {
    const now = Date.now();
    const leg = trip.legs[trip.leg];
    trip.boarded = true;
    trip.moves = [];
    trip.pos = Math.max(trip.pos || 0, along);
    trip.at = Math.max(trip.at, Math.floor(along + 0.001));
    trip.anchor = { pos: trip.pos, t: now };
    const t = trip.times[trip.leg];
    if (t) {
      const perStopMs = ((leg.minutes || 0) / Math.max(1, leg.points.length - 1)) * 60000;
      const waiting = moves.filter((x) => x.along < 0.25).map((x) => x.t);
      const board = Math.max(now - along * perStopMs, ...waiting, t.start || 0);
      // `gps` only when the fixes saw it: not LTA's bus or I'm here (guess).
      t.board = Math.min(now, board);
      if (guess) delete t.gps;
      else t.gps = true;
    }
    sync();
    record();
  }

  // The next ride after this part, past any walk before it, if a fix shows you already on it:
  // LEFT_STOP_M from its first stop and half a stop down its route. Then this part's over,
  // though it never saw you get to its end: a walk whose end is off from where you waited,
  // or a ride the fixes lost. From a walk, never while the accelerometer says you're walking,
  // and only once you're WALK_LEFT_M further from its end than you've been (WALK_LEFT_UNSURE_M
  // without the accelerometer), so walking to your stop past a later one isn't riding. From
  // a ride, only once the fix isn't on it any more, so a ride that carries on along the same
  // road, or comes back along it, doesn't end early. The index of that ride, or -1.
  function rideAhead(here, leg) {
    if (isWalk(leg)) {
      const motion = Motion.state();
      if (motion === "walking") return -1;
      const need = motion === "still" || motion === "riding" ? WALK_LEFT_M : WALK_LEFT_UNSURE_M;
      if (!(metres(here, leg.points[leg.points.length - 1]) - (trip.nearEnd ?? Infinity) >= need)) return -1;
    } else if (alongLeg(here, leg, trip.at) != null) return -1;
    const k = trip.legs.findIndex((l, i) => i > trip.leg && !isWalk(l));
    const ride = trip.legs[k];
    if (!ride || ride.points.length < 2 || metres(here, ride.points[0]) < LEFT_STOP_M) return -1;
    if ((alongLeg(here, ride, 0) ?? 0) < MOVE_STOPS) return -1;
    // From a ride, only once the fixes have gone down the next one: a train beside its route,
    // or coming the other way into the station it starts at, is still the train.
    return isWalk(leg) || headingAlong(ride, here) === 1 ? k : -1;
  }

  // Checked on every fix, rough ones too: if you're clearly not where the trip has you, it
  // moves to the stop you're at, backwards if need be. That's how it recovers when the
  // clock ran on while you waited somewhere GPS can't reach, like inside an interchange, or
  // when a stray fix sent it ahead. Wobbles of a stop or two never trigger it. Says whether
  // it moved.
  function realign(here, accuracy, leg) {
    if (leg.points.length < 2) return false;
    const believed = Math.min(leg.points.length - 1, target());
    const i = Math.floor(believed);
    const j = Math.min(leg.points.length - 1, i + 1);
    const f = believed - i;
    const shownAt = [
      leg.points[i][0] + (leg.points[j][0] - leg.points[i][0]) * f,
      leg.points[i][1] + (leg.points[j][1] - leg.points[i][1]) * f,
    ];
    if (metres(here, shownAt) <= accuracy + REALIGN_M) return false;

    let best = -1;
    let bestM = Infinity;
    leg.points.forEach((p, k) => {
      const m = metres(here, p);
      if (m < bestM) [best, bestM] = [k, m];
    });
    if (best === -1 || bestM > accuracy + ON_ROUTE_M) return false;
    // Ahead only once you're on board for sure, and not past where you could be by now;
    // before that only back to the first stop.
    if (best > believed && (!underWay(leg) || best > reach(leg))) return false;

    const now = Date.now();
    const along = accuracy <= GOOD_FIX_M ? alongLeg(here, leg, 0) : null;
    trip.at = best;
    trip.pos = along ?? best;
    trip.anchor = { pos: trip.pos, t: now };
    trip.realignedAt = now;
    if (accuracy <= GOOD_FIX_M) trip.lastFixAt = trip.onLegAt = now;
    trip.noLocation = false;
    trip.roughOnly = false;
    // Back at the first stop: you're waiting for the bus, not on it.
    if (best === 0) {
      trip.boarded = false;
      trip.moves = [];
      const t = trip.times[trip.leg];
      if (t) delete t.board;
    }
    // Moved back before the alert stop: the alert that went off too early can go off again.
    const last = leg.points.length - 1;
    if (trip.at < last - ALERT_STOPS && trip.alerted[trip.leg]) {
      trip.alerted[trip.leg] = false;
      trip.alertText = null;
    }
    if (trip.at < last - NOW_STOPS) {
      nowAlerted()[trip.leg] = false;
      unpast(trip.leg);
    }
    shown = null; // the dot jumps rather than gliding back across the stops
    save();
    sync();
    check();
    return true;
  }

  // On a bus leg taken as boarded, a stop or more on, but a good fix has you standing at the
  // stop you get on at: you never got on (a train running beside its route set it off), and
  // you're waiting for the bus again, the clock held till it comes. Only in the first part of
  // the ride, so a route that comes back near where it began isn't sent back. Says whether it
  // moved you.
  function backAtStop(here, accuracy, leg) {
    if (leg.kind !== "bus" || !trip.boarded || clockOnly()) return false;
    const last = leg.points.length - 1;
    const believed = target();
    if (believed < 1 || believed > Math.max(2, last * 0.6)) return false;
    const fromStop = metres(here, leg.points[0]);
    if (fromStop > ON_ROAD_M / 2 + Math.min(accuracy, ON_ROAD_M / 2)) return false;
    if (leg.points.some((p, k) => k > 0 && metres(here, p) < fromStop)) return false;
    if (atSpeed()) return false;
    const now = Date.now();
    Object.assign(trip, { at: 0, pos: 0, anchor: { pos: 0, t: now }, boarded: false, moves: [], realignedAt: now, lastFixAt: now, onLegAt: now });
    const t = trip.times[trip.leg];
    if (t) {
      delete t.board;
      delete t.gps;
    }
    if (trip.alerted[trip.leg]) {
      trip.alerted[trip.leg] = false;
      trip.alertText = null;
    }
    nowAlerted()[trip.leg] = false;
    unpast(trip.leg);
    shown = null;
    save();
    sync();
    record();
    render();
    return true;
  }

  function onFixError(err) {
    if (!trip) return;
    if (err.code === 1) trip.noLocation = true; // permission refused: the clock only
    render();
  }

  // How far the ride should have got by the clock, from the last place it was sure of (a good
  // fix, a realignment, or the leg's start once the wait for the bus is over) and the time
  // it was there. Null for a leg with no time to go by.
  function clockPos(leg) {
    const last = leg.points.length - 1;
    const from = trip.anchor || { pos: 0, t: trip.legStartedAt + (leg.wait || 0) * 60000 };
    // On a walk, with the accelerometer: by the steps taken since, so waiting at a crossing
    // doesn't walk you on. The way's taken as WALK_DETOUR times the straight line.
    if (onFoot(leg) && Motion.reading() && Motion.since() <= from.t) {
      const way = Math.max(1, metres(leg.points[0], leg.points[last]) * WALK_DETOUR);
      return Math.min(last, seenCap(leg), from.pos + (Motion.stepsSince(from.t) * STRIDE_M) / way);
    }
    if (!leg.minutes) return null;
    const perStop = leg.minutes / Math.max(1, last);
    return Math.min(last, seenCap(leg), from.pos + Math.max(0, Date.now() - from.t) / 60000 / perStop);
  }

  // With a fresh good fix (trip.me), however it fits the leg, the clock goes no further than
  // it shows: on a walk, not to the end till you're near it; on a ride, half a stop past
  // where it is along it, or a stop past where the trip was last sure of, if it's off the leg
  // (a road the route's line misses, a rough patch). Infinity with no fresh fix: underground,
  // the clock's all there is.
  function seenCap(leg) {
    const me = trip.me;
    if (!me || Date.now() - me.t > FIX_STALE_MS) return Infinity;
    const here = [me.lat, me.lng];
    const last = leg.points.length - 1;
    if (isWalk(leg)) {
      const left = metres(here, leg.points[last]);
      if (left <= WALK_ARRIVE_M + Math.min(me.accuracy || 0, 40)) return last;
      return Math.min(0.95, Math.max(trip.pos || 0, 1 - left / Math.max(1, metres(leg.points[0], leg.points[last]))) + 0.1);
    }
    const from = Math.max(0, Math.floor((trip.anchor?.pos ?? trip.at) || 0));
    const along = alongLeg(here, leg, from);
    return along != null ? along + 0.5 : Math.max(trip.pos || 0, trip.at, trip.anchor?.pos || 0) + 1;
  }

  // No good fix lately that put you on the leg: the clock moves you on. A fix that comes but
  // is off the leg (the road's left it for a bit, or without the road, the straight line's far
  // from it) doesn't hold the clock up.
  const stale = () => Date.now() - (trip.onLegAt || 0) > FIX_STALE_MS;

  // Without a recent good fix, how far the ride should have got by the clock.
  function onTick() {
    if (!trip) return;
    const leg = trip.legs[trip.leg];
    if (stale() && underWay(leg)) {
      followBus(leg);
      holdForBus(leg);
      const guess = clockPos(leg);
      // Past the wait for a bus by the clock, with no location to see you get on: taken as on
      // it, and asked about.
      if (guess != null && guess > 0 && leg.kind === "bus" && clockOnly() && !trip.boarded) {
        trip.boarded = true;
        const t = trip.times[trip.leg];
        if (t) t.board = Date.now();
        askBoard(leg);
        record();
        sync();
      }
      if (guess != null) {
        trip.at = Math.max(trip.at, Math.floor(guess));
        // Underground, the clock's all a train has: past the station before the last once it's
        // well on from it. Never a bus: the clock can't be sure where it's got to.
        if (leg.kind === "train" && guess >= leg.points.length - 1 - NOW_STOPS + TRAIN_PAST_SHARE) trip.past = trip.leg;
        check();
      }
    }
    watchBoard();
    watchLastBus();
    watchTraffic();
    watchFaster();
    if (following() && Date.now() - syncedAt >= LIVE_SYNC_MS) sync();
    render();
  }

  // Still at the first stop with no good fix, often inside an interchange: the clock waits
  // for your bus, by its live timing there, rather than setting off as soon as the trip
  // starts. Only before the clock has you halfway to the second stop, so a ride that has
  // begun isn't pulled back by the next bus's timing.
  let holdCheckedAt = 0;
  async function holdForBus(leg) {
    if (leg.kind !== "bus" || !leg.service || !leg.board) return;
    if (Math.max(trip.at, trip.pos || 0, clockPos(leg) ?? 0) >= 0.5) return;
    if (Date.now() - holdCheckedAt < HOLD_CHECK_MS) return;
    holdCheckedAt = Date.now();
    const asked = trip;
    try {
      const res = await fetch(`/api/bus-arrivals?stop=${encodeURIComponent(leg.board)}&service=${encodeURIComponent(leg.service)}`, { cache: "no-store" });
      if (!res.ok) return;
      const svc = (await res.json()).services?.find((s) => String(s.serviceNo).toUpperCase() === String(leg.service).toUpperCase());
      const eta = svc?.next?.eta_ms;
      if (trip !== asked || asked.legs[asked.leg] !== leg || eta == null || eta <= 60 * 1000) return;
      trip.anchor = { pos: 0, t: Date.now() + eta };
      trip.at = 0;
      trip.pos = 0;
      save();
      render();
    } catch {}
  }

  // ---------- approximate location: your bus by LTA, I'm here and "On the 228?" ----------

  // With no location, or only approximate location, your bus followed by its own position:
  // LTA's arrivals at the stop you get off at say where each bus heading there is, yours and the
  // ones that also go straight there (directBuses), and while you wait for the first ride of
  // Change here's ways, each way's first bus from your stop too (busCandidates). Waiting at the
  // first stop, the furthest of those that have just left it took you, on whichever way it is; on
  // board, it's the one nearest where you should be by now; then that bus, wherever it goes, back
  // as well as on. An approximate fix rules out a bus well outside it. Without a bus LTA tracks,
  // the clock goes on. In step with the app's trip.dart (_followBus) and whereNow in
  // api/_push/trip.js.
  async function followBus(leg) {
    if (!clockOnly() || leg.kind !== "bus" || !leg.service || !leg.alight || leg.points.length < 2) return;
    if (Date.now() - busAt < BUS_EVERY_MS) return;
    busAt = Date.now();
    const asked = trip;
    const cands = busCandidates(leg);
    try {
      const at = {};
      for (const c of cands) {
        if (at[c.ride.alight]) continue;
        const res = await fetch(`/api/bus-arrivals?stop=${encodeURIComponent(c.ride.alight)}`, { cache: "no-store" });
        at[c.ride.alight] = res.ok ? (await res.json()).services || [] : [];
      }
      if (trip !== asked || trip.legs[trip.leg] !== leg || !clockOnly()) return;
      const buses = [];
      for (const c of cands) {
        for (const s of at[c.ride.alight]) {
          if (!c.services.has(String(s.serviceNo).toUpperCase())) continue;
          for (const b of [s.next, s.next2, s.next3]) {
            if (b && !b.rough && b.lat != null && b.lng != null) buses.push({ way: c.way, service: s.serviceNo, at: [b.lat, b.lng] });
          }
        }
      }
      onSeen(buses);
    } catch {}
  }

  // The buses that may be yours on bus leg `leg`: its own and those that also go straight there,
  // or only the one followed; and while Change here's ways are open and you wait for the first
  // ride, each way's first bus from the same stop, with theirs. `way` null is the way the trip has.
  function busCandidates(leg) {
    const of = (r) => new Set([r.service, ...directBuses(r)].map((no) => String(no).toUpperCase()));
    const track = trip.busTrack;
    if (track?.service) return [{ way: null, ride: leg, services: new Set([String(track.service).toUpperCase()]) }];
    const out = [{ way: null, ride: leg, services: of(leg) }];
    if (waysOpen() && !trip.boarded) {
      trip.ways.forEach((w, i) => {
        if (i === trip.way) return;
        const r = firstRide(w);
        if (r?.kind === "bus" && r.service && r.alight && r.board === leg.board && r.points.length >= 2) out.push({ way: i, ride: r, services: of(r) });
      });
    }
    return out;
  }

  // Where LTA has buses, as [{ way, service, at: [lat, lng] }]: where you are on the bus leg
  // you're on, as followBus says.
  function onSeen(buses) {
    let leg = trip?.legs[trip.leg];
    if (!leg || leg.kind !== "bus" || !clockOnly()) return;
    const now = Date.now();
    const rideOf = (w) => (w == null || w === trip.way ? leg : trip.ways?.[w] ? firstRide(trip.ways[w]) : null);
    const seen = [];
    for (const b of buses) {
      if (lastHere && metres([lastHere.lat, lastHere.lng], b.at) > lastHere.accuracy + BUS_ROUGH_SLACK_M) continue;
      const r = rideOf(b.way);
      const p = r ? alongLeg(b.at, r, 0) : null;
      if (p != null) seen.push({ way: b.way === trip.way ? null : b.way, service: b.service, p });
    }
    const closest = (list, expect) => {
      let best = null;
      for (const p of list) if (Math.abs(p - expect) <= MATCH_STOPS && (best == null || Math.abs(p - expect) < Math.abs(best - expect))) best = p;
      return best;
    };
    const last = leg.points.length - 1;
    const perStop = Math.max(0.3, (leg.minutes || 0) / Math.max(1, last));
    const stopsSince = (t) => Math.max(0, now - t) / 60000 / perStop;
    const mine = seen.filter((x) => x.way == null);
    const track = trip.busTrack;
    const believed = target();
    let pick = null;
    let service = track?.service ?? null;
    if (track) {
      const same = mine.filter((x) => !track.service || String(x.service).toUpperCase() === String(track.service).toUpperCase());
      pick = closest(same.map((x) => x.p).filter((p) => p >= track.pos - 0.3), track.pos + stopsSince(track.t));
      // Gone from the arrivals once nearly at the stop: it's there.
      if (pick == null && track.pos >= last - 1.5) pick = last;
    } else if (trip.boarded || believed >= 0.5) {
      const from = trip.anchor?.pos ?? believed;
      const near = mine.filter((x) => x.p >= from - 0.5);
      pick = closest(near.map((x) => x.p), believed);
      service = near.find((x) => x.p === pick)?.service ?? null;
    } else {
      const since = stopsSince(Math.max(trip.legStartedAt, now - BUS_LEFT_MS)) + BUS_LEFT_STOPS + 0.05;
      const left = seen.filter((x) => x.p >= BUS_LEFT_STOPS && x.p <= since);
      if (left.length) {
        const took = left.reduce((a, b) => (b.p > a.p ? b : a));
        // On another of Change here's ways: the trip takes it, on board.
        if (took.way != null) {
          takeWay(took.way, { onBoard: true });
          leg = trip.legs[trip.leg];
        }
        pick = took.p;
        service = took.service;
      }
    }
    if (pick == null) return;
    const end = leg.points.length - 1;
    const was = target();
    const pos = Math.min(end, pick);
    trip.pos = pos;
    trip.at = Math.floor(pos + 0.001);
    if (!trip.boarded) {
      boardedNow(pos, [], true);
      askBoard(leg, service);
    }
    trip.anchor = { pos, t: now };
    trip.busTrack = { pos, t: now, service };
    // Your bus, not the clock, has left the stop before the last: the last call can go.
    if (pos >= end - NOW_STOPS + PAST_SHARE) trip.past = trip.leg;
    // Moved back before the alert's stop: it can go off again.
    if (pos < was) {
      if (trip.at < end - ALERT_STOPS && trip.alerted[trip.leg]) {
        trip.alerted[trip.leg] = false;
        trip.alertText = null;
      }
      if (trip.at < end - NOW_STOPS) {
        nowAlerted()[trip.leg] = false;
        unpast(trip.leg);
      }
      shown = null;
    }
    save();
    check();
  }

  // Following your bus on LTA's arrivals lately, for the bar's note.
  const followingBus = () => Boolean(trip?.busTrack) && Date.now() - trip.busTrack.t <= 2 * BUS_EVERY_MS + 15 * 1000;

  // A bus taken as boarded on a guess, LTA's or the clock's, with no location to see you get on:
  // "On the 228?" on the bar, till answered or ASK_FOR_MS, no answer meaning yes (Yes, I'm on it;
  // Not this one). `bus` is the one that left, when it's one that also goes straight there.
  function askBoard(leg, service = null) {
    if (leg.kind !== "bus" || !clockOnly()) return;
    trip.boardAsk = { leg: trip.leg, at: Date.now(), bus: service && String(service).toUpperCase() !== String(leg.service || "").toUpperCase() ? service : null };
    if (navigator.vibrate) navigator.vibrate(BOARD_VIBRATION);
    save();
  }

  const asking = () => Boolean(trip?.boardAsk) && trip.boardAsk.leg === trip.leg && Date.now() - trip.boardAsk.at <= ASK_FOR_MS;

  // "On the 228? It just left Blk 123. If you aren't on it, tap Not this one."
  function askText() {
    const leg = trip.legs[trip.leg];
    const ride = trip.boardAsk?.bus ? I18n.t("trip.bus", "Bus {no}", { no: trip.boardAsk.bus }) : rideName(leg);
    return I18n.t("trip.onBoardAsk", "On {ride}? It just left {stop}. If you aren't on it, tap Not this one.", { ride, stop: stopName(leg, 0) });
  }

  // Yes to "On the 228?": on it, as the trip has you.
  function onBoardYes() {
    if (!trip?.boardAsk) return;
    trip.boardAsk = null;
    save();
    render();
  }

  // Not this one: back to waiting at the stop, for a bus that leaves after now.
  function notThisOne() {
    if (!trip || !asking()) return;
    trip.boardAsk = null;
    imHere(trip.leg, 0);
  }

  // I'm here on the timeline: straight away with no location or only approximate location; with
  // precise location, only after FIX_STALE_MS with no good fix, and not at a trip's start before
  // the first, so it doesn't flash up and go. In step with the app's Trip.offerHere.
  function offerHere() {
    if (!trip) return false;
    if (clockOnly()) return true;
    const now = Date.now();
    return trip.lastFixAt ? now - trip.lastFixAt > FIX_STALE_MS : now - trip.startedAt > FIX_STALE_MS;
  }

  // I'm here, from the timeline: you're at ride j's kth stop, where the location can't say so
  // (approximate only, weak, or a trip started on the way). The parts before it are taken as
  // done. Past a ride's first stop you're on board, and the clock goes on from there; at its
  // first stop you're waiting for it. A good fix later moves you as ever.
  function imHere(j, k) {
    if (!trip || j < trip.leg || j >= trip.legs.length || isWalk(trip.legs[j])) return;
    const last = trip.legs[j].points.length - 1;
    if (k < 0 || k > last || (j === trip.legs.length - 1 && k === last)) return;
    while (trip.leg < j) nextLeg(true);
    handMoved();
    const leg = trip.legs[trip.leg];
    const now = Date.now();
    Object.assign(trip, { at: k, pos: k, moves: [], busTrack: null, boardAsk: null });
    busAt = 0;
    const t = trip.times[trip.leg] || (trip.times[trip.leg] = { start: now });
    if (k === 0) {
      // Waiting at the stop: the clock goes on once your bus is due (holdForBus).
      Object.assign(trip, { boarded: false, anchor: null, legStartedAt: now });
      delete t.board;
      delete t.gps;
    } else {
      boardedNow(k, [], true);
    }
    // Before the alert's stop again: it can go off again.
    if (k < last - ALERT_STOPS && trip.alerted[trip.leg]) {
      trip.alerted[trip.leg] = false;
      trip.alertText = null;
    }
    if (k < last - NOW_STOPS) {
      nowAlerted()[trip.leg] = false;
      unpast(trip.leg);
    }
    trip.realignedAt = now;
    // The clock goes on from here straight away, not after a fix's minute.
    trip.onLegAt = now - FIX_STALE_MS - 1;
    shown = null;
    save();
    sync();
    record();
    check();
    render();
  }

  // ---------- Change here's ways ----------

  // A way's first bus or train ride, or undefined for a way that's all walking.
  const firstRide = (w) => w?.find((l) => !isWalk(l));

  // Change here's ways (takeChange): every way from its stop to the trip's end, in `trip.ways`;
  // from leg `waysFrom` on, the trip's legs are ways[way]. They're still yours to pick from while
  // you're on the way to the first ride of the way the trip has, or waiting for it, not on board.
  function waysOpen() {
    const ws = trip?.ways;
    if (!ws || ws.length < 2 || !(trip.way < ws.length) || trip.leg < trip.waysFrom) return false;
    const first = ws[trip.way].findIndex((l) => !isWalk(l));
    if (first === -1) return trip.leg === trip.waysFrom;
    const at = trip.waysFrom + first;
    return trip.leg < at || (trip.leg === at && !trip.boarded);
  }

  // The trip as way w of Change here's from where they start: at its first ride with `onBoard`
  // (the caller boards it, taken by location or LTA's bus), or from its start (picked on the
  // timeline). With `note`, the bar says so, with Undo. In step with the app's Trip._takeWay.
  function takeWay(w, { onBoard = false, note = null } = {}) {
    const ws = trip?.ways;
    if (!ws || w < 0 || w >= ws.length || w === trip.way) return;
    const undo = note ? JSON.stringify(Object.fromEntries(SNAPSHOT.map((x) => [x, trip[x] ?? null]))) : null;
    const from = trip.waysFrom;
    const now = Date.now();
    // Off the ride cut short at the change, though the trip never saw you get to its end.
    if (trip.leg < from) endLegTime();
    const legs = ws[w];
    const pad = (xs, blank) => [...(xs || []).slice(0, from), ...legs.map(blank)];
    trip.alerted = pad(trip.alerted, () => false);
    trip.nowAlerted = pad(nowAlerted(), () => false);
    trip.readied = pad(trip.readied, () => false);
    trip.lastWarned = pad(trip.lastWarned, () => false);
    trip.roads = pad(trip.roads, () => null);
    trip.times = pad(trip.times, () => ({}));
    if (trip.left) trip.left.length = Math.min(trip.left.length, from);
    trip.legs = [...trip.legs.slice(0, from), ...legs];
    trip.way = w;
    trip.origin = trip.wayOrigins?.[w] ?? trip.origin;
    const first = legs.findIndex((l) => !isWalk(l));
    trip.leg = from + (onBoard && first !== -1 ? first : 0);
    trip.times[trip.leg] = { start: now };
    Object.assign(trip, { at: 0, pos: 0, anchor: null, boarded: false, moves: [], legStartedAt: now, busTrack: null, boardAsk: null });
    if (trip.past != null && trip.past >= from) trip.past = null;
    trip.switched = note ? { ...note, at: now, undo } : null;
    shown = null;
    afterChange();
  }

  // Another of Change here's ways that a good fix has you on: down its first ride and past its
  // first stop, as rideAhead has it, and not on the first ride of the way the trip has as well
  // (two buses along the same road). Its index and how far along, or null.
  function wayAhead(here, leg) {
    const ws = trip.ways;
    if (!ws || ws.length < 2 || Motion.state() === "walking") return null;
    // Or still on the ride cut short at the change, the fix no longer on it.
    const offTheRide = trip.leg === trip.waysFrom - 1 && !isWalk(leg) && alongLeg(here, leg, trip.at) == null;
    if (!waysOpen() && !offTheRide) return null;
    const mine = firstRide(ws[trip.way]);
    if (mine && (alongLeg(here, mine, 0) ?? -1) >= MOVE_STOPS) return null;
    for (let w = 0; w < ws.length; w++) {
      if (w === trip.way) continue;
      const r = firstRide(ws[w]);
      if (!r || r.points.length < 2 || metres(here, r.points[0]) < LEFT_STOP_M) continue;
      const along = alongLeg(here, r, 0);
      if (along == null || along < MOVE_STOPS || headingAlong(r, here) !== 1) continue;
      return { way: w, along };
    }
    return null;
  }

  // While Change here's ways are open and you wait for a bus leg's bus, the other ways' first
  // buses from the same stop, and theirs: upper case, without the leg's own or its direct buses.
  function waysBuses(leg) {
    if (!waysOpen() || leg.kind !== "bus") return [];
    const skip = new Set([leg.service, ...directBuses(leg)].map((no) => String(no).toUpperCase()));
    const out = new Set();
    for (const w of trip.ways) {
      const r = firstRide(w);
      if (r?.kind !== "bus" || !r.service || r.board !== leg.board) continue;
      for (const no of [r.service, ...directBuses(r)]) if (!skip.has(String(no).toUpperCase())) out.add(String(no).toUpperCase());
    }
    return [...out];
  }

  // Where a point is along a leg, as a stop index with a fraction: 3.4 is 40% of the way
  // from its fourth stop to its fifth, from the one before `from` on; null when the point isn't
  // on the leg. On the leg's road if it has one (alongRoad); otherwise, or when the road's lost
  // you (the bus took a road the car router wouldn't), on the nearest stretch between two
  // stops, allowing for the road to bend away from the straight line.
  function alongLeg(here, leg, from) {
    const road = roadOf(leg);
    const onRoad = road ? alongRoad(here, road, from) : null;
    if (onRoad != null) return onRoad;
    const pts = leg.points;
    const kx = 111320 * Math.cos((here[0] * Math.PI) / 180);
    const ky = 110540;
    let best = null;
    let bestM = Infinity;
    for (let i = Math.max(0, from - 1); i < pts.length - 1; i++) {
      const ax = pts[i][1] * kx, ay = pts[i][0] * ky;
      const dx = pts[i + 1][1] * kx - ax, dy = pts[i + 1][0] * ky - ay;
      const px = here[1] * kx - ax, py = here[0] * ky - ay;
      const len2 = dx * dx + dy * dy;
      const t = len2 ? Math.max(0, Math.min(1, (px * dx + py * dy) / len2)) : 0;
      const m = Math.hypot(px - t * dx, py - t * dy);
      if (m <= Math.max(ON_ROUTE_M, BEND_SHARE * Math.sqrt(len2)) && m < bestM) [best, bestM] = [i + t, m];
    }
    return best;
  }

  // The same on the leg's road: the nearest point on it within ON_ROAD_M, from the stop before
  // `from` on, as a stop index with a fraction by distance along the road.
  function alongRoad(here, { path, stops, cum }, from) {
    const kx = 111320 * Math.cos((here[0] * Math.PI) / 180);
    const ky = 110540;
    const after = stops[Math.max(0, Math.min(stops.length - 1, Math.floor(from) - 1))];
    let k0 = 0;
    while (k0 < path.length - 2 && cum[k0 + 1] <= after) k0++;
    let bestD = null;
    let bestM = Infinity;
    for (let k = k0; k < path.length - 1; k++) {
      const ax = path[k][1] * kx, ay = path[k][0] * ky;
      const dx = path[k + 1][1] * kx - ax, dy = path[k + 1][0] * ky - ay;
      const px = here[1] * kx - ax, py = here[0] * ky - ay;
      const len2 = dx * dx + dy * dy;
      const t = len2 ? Math.max(0, Math.min(1, (px * dx + py * dy) / len2)) : 0;
      const m = Math.hypot(px - t * dx, py - t * dy);
      // A later stretch has to be clearly nearer to win, where the road comes back along itself.
      if (m < bestM - (bestM <= ON_ROAD_M ? 15 : 0)) [bestD, bestM] = [cum[k] + t * (cum[k + 1] - cum[k]), m];
    }
    if (bestM > ON_ROAD_M) return null;
    const last = stops.length - 1;
    let i = 0;
    while (i < last - 1 && stops[i + 1] <= bestD) i++;
    const span = stops[i + 1] - stops[i];
    return Math.min(last, i + (span > 0 ? Math.max(0, Math.min(1, (bestD - stops[i]) / span)) : 1));
  }

  // How far down a leg a place along it is, in metres: on its road, or the straight lines.
  function metresAlong(leg, along) {
    const road = roadOf(leg);
    const i = Math.min(leg.points.length - 1, Math.floor(along));
    const j = Math.min(leg.points.length - 1, i + 1);
    if (road) return road.stops[i] + (road.stops[j] - road.stops[i]) * (along - i);
    let m = 0;
    for (let k = 0; k < i; k++) m += metres(leg.points[k], leg.points[k + 1]);
    return m + metres(leg.points[i], leg.points[j]) * (along - i);
  }

  // ---------- get ready to board ----------

  // Whether you're waiting at the stop for this leg's bus: a bus leg with a stop and service to
  // ask about, its ping not yet given, and you not on board. On board is when the fixes have
  // shown you moving along its route (noteMove); without location, once the clock's moved you
  // half a stop on. A recent good fix already along the route counts as on board too, before
  // noteMove is sure of it.
  function waitingForBus() {
    const leg = trip?.legs[trip.leg];
    if (leg?.kind !== "bus" || !leg.service || !leg.board) return false;
    if (trip.readied?.[trip.leg] || trip.boarded || target() >= 0.5) return false;
    if (trip.me && Date.now() - trip.me.t < FIX_STALE_MS && (alongLeg([trip.me.lat, trip.me.lng], leg, 0) ?? 0) >= 0.5) return false;
    return true;
  }

  let boardCheckedAt = 0;
  let boardEta = null; // the last timing heard, to check more often once it's close
  let boardAsking = false;
  // The other direct buses' next arrivals at the stop, from the same check:
  // { leg, at, etas: { "51": ms } }.
  let alsoHeard = null;
  // This leg's bus's, for the minutes left (minutesLeft) and the bar's next three times
  // (mineText): { tripId, leg, at, eta, etas: [ms, ms, ms] }.
  let busHeard = null;
  async function watchBoard() {
    if (!trip || !waitingForBus() || boardAsking) return;
    const every = boardEta != null && boardEta <= BOARD_NEAR_MS ? BOARD_CHECK_NEAR_MS : BOARD_CHECK_MS;
    // It's run on the tick, so half a tick's slack keeps it from slipping a whole tick late.
    if (Date.now() - boardCheckedAt < every - TICK_MS / 2) return;
    boardCheckedAt = Date.now();
    boardAsking = true;
    const asked = trip;
    const legAt = trip.leg;
    const leg = trip.legs[legAt];
    try {
      // Every bus at the stop, with the other direct buses (directBuses) wanted too.
      const also = [...directBuses(leg), ...waysBuses(leg)];
      const only = also.length ? "" : `&service=${encodeURIComponent(leg.service)}`;
      const res = await fetch(`/api/bus-arrivals?stop=${encodeURIComponent(leg.board)}${only}`, { cache: "no-store" });
      if (!res.ok) return;
      const services = (await res.json()).services || [];
      const svcOf = (no) => services.find((s) => String(s.serviceNo).toUpperCase() === String(no).toUpperCase());
      const etaOf = (no) => svcOf(no)?.next?.eta_ms;
      const mine = svcOf(leg.service);
      const eta = mine?.next?.eta_ms;
      boardEta = eta ?? null;
      if (trip === asked && trip.leg === legAt) {
        if (eta != null) busHeard = { tripId: trip.tripId, leg: legAt, at: Date.now(), eta, etas: [mine.next, mine.next2, mine.next3].map((n) => n?.eta_ms).filter((ms) => ms != null) };
        if (also.length) alsoHeard = { leg: legAt, at: Date.now(), etas: Object.fromEntries(also.map((no) => [no, etaOf(no)])) };
        render();
      }
      // Checked again after the wait: still the same leg, and still not on board.
      if (trip !== asked || trip.leg !== legAt || eta == null || !waitingForBus()) return;
      if (eta <= BOARD_MS && eta > BOARD_GONE_MS) readyToBoard(leg, eta);
    } catch {
    } finally {
      boardAsking = false;
    }
  }

  function boardText(leg, eta) {
    const where = stopName(leg, 0);
    return eta <= 20 * 1000
      ? I18n.t("trip.boardArriving", "{ride} is arriving at {stop}. Get ready to board.", { ride: leg.label, stop: where })
      : I18n.t("trip.boardOneMin", "{ride} is 1 min away from {stop}. Get ready to board.", { ride: leg.label, stop: where });
  }

  function readyToBoard(leg, eta) {
    const text = boardText(leg, eta);
    trip.readied[trip.leg] = true;
    trip.boardText = text;
    if (navigator.vibrate) navigator.vibrate(BOARD_VIBRATION);
    notify({ title: I18n.t("trip.getReady", "Get ready to board"), body: text, tag: "board", vibrate: BOARD_VIBRATION, channel: "board" });
    flash();
    save();
    render();
    sync();
  }

  // ---------- last bus soon ----------

  // Each bus leg still to board is checked this often.
  const LAST_CHECK_MS = 60 * 1000;
  // With fewer than three buses coming, a last bus within this many minutes is among its last
  // three, as on Explorer's stop cards.
  const LAST_MIN = 30;
  // A last bus before this hour belongs to the day before: Saturday's runs past midnight.
  const NIGHT_HOURS = 3;
  const DAY_MS = 24 * 60 * 60 * 1000;
  const SG_MS = 8 * 60 * 60 * 1000;

  // A bus's last bus at a stop on today's service day, { left: minutes from now, text: "00:18" },
  // or null where the route list has none.
  function lastBusAt(service, code) {
    const times = BusNet.lastBuses(service, code);
    if (!times) return null;
    const sgNow = Date.now() + SG_MS;
    const day = Math.floor((sgNow - NIGHT_HOURS * 3600 * 1000) / DAY_MS) * DAY_MS;
    const weekday = new Date(day).getUTCDay();
    const t = weekday === 6 ? times.sat : weekday === 0 ? times.sun : times.wd;
    if (!/^\d{4}$/.test(t || "")) return null;
    let m = Number(t.slice(0, 2)) * 60 + Number(t.slice(2));
    if (m < NIGHT_HOURS * 60) m += 24 * 60;
    // Its midnight, "2400", as 00:00.
    return { left: (day + m * 60000 - sgNow) / 60000, text: `${String(Number(t.slice(0, 2)) % 24).padStart(2, "0")}:${t.slice(2)}` };
  }

  // What the bar says of a leg's last bus, if anything: gone, due before you'd get to the stop
  // `reach` minutes from now, or among the last three. `etas` are the minutes to its next buses.
  function lastBusWord(leg, last, etas, reach) {
    const bus = leg.label || I18n.t("trip.bus", "Bus {no}", { no: leg.service });
    const where = leg.names?.[0] || window.nameOf?.(leg.board) || leg.board;
    if (!etas.length && last.left < 0) return { kind: "gone", text: I18n.t("trip.lastGone", "{bus}'s last bus from {stop} has gone ({time}).", { bus, stop: where, time: last.text }) };
    if (last.left < reach && !etas.some((e) => e >= reach)) return { kind: "miss", text: I18n.t("trip.lastMiss", "{bus}'s last bus from {stop} is at {time}, before you'll get there.", { bus, stop: where, time: last.text }) };
    if (etas.length >= 3 ? last.left <= etas[2] + 1 : last.left <= LAST_MIN) return { kind: "soon", text: I18n.t("trip.lastSoonText", "Last bus soon: {bus}'s last from {stop} is at {time}.", { bus, stop: where, time: last.text }) };
    return null;
  }

  // Whether leg i is a bus ride still to board.
  const toBoard = (i) => {
    const leg = trip.legs[i];
    return i >= trip.leg && leg?.kind === "bus" && !!leg.service && !!leg.board && !(i === trip.leg && (trip.boarded || target() >= 0.5));
  };

  // Whether leg i is a train ride still to board, with its stations known (js/nav.js, tripOf).
  const trainToBoard = (i) => {
    const leg = trip.legs[i];
    return i >= trip.leg && leg?.kind === "train" && !!leg.trainFrom && !!leg.trainTo && !(i === trip.leg && (trip.boarded || target() >= 0.5));
  };

  // What the bar says of a train ride, if anything, as lastBusWord does of a bus: its last train
  // to where you get off gone, leaving before you'd be on the platform `reach` minutes from now,
  // or the one you'd catch among the day's last three. Null when the station's trains can't be
  // had, or the day's last is hours off.
  async function lastTrainWord(leg, reach) {
    if (!window.Trains) return null;
    const data = await Trains.load(leg.trainFrom.split("/"));
    if (!data?.platforms) return null;
    const words = { line: leg.label || leg.route, stop: leg.to || leg.trainTo, from: leg.names?.[0] || leg.trainFrom };
    const now = Trains.forLeg(data, leg.trainTo, Date.now());
    // None left today that reach there: the last has gone. The station's answer lists only the
    // trains still to come, so there's no time to give for it.
    if (!now) return { kind: "gone", train: true, text: I18n.t("trip.lastTrainGone", "No more {line} trains to {stop} from {from} today: the last has gone.", words) };
    const next = Trains.forLeg(data, leg.trainTo, Date.now() + reach * 60000);
    const time = When.clock(now.lastMs);
    if (!next) return { kind: "miss", train: true, text: I18n.t("trip.lastTrainMiss", "The last {line} train to {stop} from {from} is at {time}, before you'll get there.", { ...words, time }) };
    if (!next.rank) return null;
    return {
      kind: "soon",
      train: true,
      text: next.rank === 1
        ? I18n.t("trip.lastTrainSoonText", "Last train soon: the next {line} train to {stop} from {from} is the last, at {time}.", { ...words, time })
        : I18n.t("trip.lastTrainsSoonText", "Last train soon: only {n} more {line} trains to {stop} from {from} today, the last at {time}.", { ...words, time, n: next.rank }),
    };
  }

  // ---------- a stop being skipped ----------

  // What the bar says of a bus skipping stops now (LTA's bus messages, js/skips.js): `skip`, where
  // you'd get on or, on it or not, where you'd get off, which finds another way as a lost last bus
  // does; or `detour`, only stops you'd ride past, which just says so. Null with none. In step with
  // the app's skipWord (features/trips/trip_watch.dart).
  function skipWord(leg, i) {
    if (!trip || i < trip.leg || leg?.kind !== "bus" || !leg.service || !window.Skips?.list()?.length) return null;
    const codes = stopCodes(leg);
    const last = leg.points.length - 1;
    const pos = i === trip.leg ? target() : 0;
    const bus = leg.label || I18n.t("trip.bus", "Bus {no}", { no: leg.service });
    const board = leg.board || codes?.[0];
    if (toBoard(i) && Skips.hit(leg.service, board)) return { kind: "skip", at: "board", text: I18n.t("trip.skipBoard", "{bus} is diverted and skipping {stop}, where you'd get on.", { bus, stop: stopName(leg, 0) }) };
    if (pos < last && Skips.hit(leg.service, leg.alight || codes?.[last])) return { kind: "skip", at: "alight", text: I18n.t("trip.skipAlight", "{bus} is diverted and skipping {stop}, where you'd get off.", { bus, stop: stopName(leg, last) }) };
    const n = (codes || []).filter((c, k) => k > pos && k < last && Skips.hit(leg.service, c)).length;
    if (!n) return null;
    return { kind: "detour", text: n === 1 ? I18n.t("trip.skipPassOne", "{bus} is diverted, skipping 1 stop on your way. It may take longer.", { bus }) : I18n.t("trip.skipPass", "{bus} is diverted, skipping {n} stops on your way. It may take longer.", { bus, n }) };
  }

  // Whether a leg's word means its ride can't be taken as planned, rather than only a warning.
  const isLost = (w) => w.kind !== "soon" && w.kind !== "detour";
  // Whether leg i's word still stands: a ride still to board, or for a stop skipped further on, one
  // you're on.
  const stillSaid = (i, w) => toBoard(i) || trainToBoard(i) || (i >= trip.leg && (w.at === "alight" || w.kind === "detour"));

  let lastCheckedAt = 0;
  // What was found for each leg, by its index: { kind, text }.
  let lastHeard = {};
  async function watchLastBus() {
    if (!trip || !window.BusNet?.isReady()) return;
    if (Date.now() - lastCheckedAt < LAST_CHECK_MS - TICK_MS / 2) return;
    lastCheckedAt = Date.now();
    const asked = trip;
    const heard = {};
    await window.Skips?.load();
    if (trip !== asked) return;
    await Promise.all(trip.legs.map(async (leg, i) => {
      if (trainToBoard(i)) {
        try {
          const word = await lastTrainWord(leg, minutesTo(i));
          if (word) heard[i] = word;
        } catch {}
        return;
      }
      const skipped = skipWord(leg, i);
      if (skipped) heard[i] = skipped;
      if (skipped?.kind === "skip" || !toBoard(i)) return;
      const last = lastBusAt(leg.service, leg.board);
      const reach = minutesTo(i);
      // Hours off yet: nothing to say, so nothing to ask.
      if (!last || last.left > reach + 2 * 60) return;
      try {
        const res = await fetch(`/api/bus-arrivals?stop=${encodeURIComponent(leg.board)}&service=${encodeURIComponent(leg.service)}`, { cache: "no-store" });
        if (!res.ok) return;
        const svc = (await res.json()).services?.find((s) => String(s.serviceNo).toUpperCase() === String(leg.service).toUpperCase());
        const etas = [svc?.next, svc?.next2, svc?.next3].map((b) => b?.eta_ms).filter((ms) => ms != null && ms > BOARD_GONE_MS).map((ms) => ms / 60000);
        const word = lastBusWord(leg, last, etas, reach);
        if (word) heard[i] = word;
      } catch {}
    }));
    if (trip !== asked) return;
    lastHeard = heard;
    // A last bus lost: another way, before the notification, so it can say what it is.
    const lost = Object.entries(heard).filter(([, w]) => isLost(w));
    if (lost.length) await findAnother(lost.map(([i]) => Number(i)));
    else another = null;
    if (trip !== asked) return;
    // Lost, with another way found: switched to it straight away, unless it was undone. A stop being
    // skipped only suggests it, as a diversion can end before you're there.
    if (lost.some(([, w]) => w.kind !== "skip") && another?.way && trip.keptWay !== another.key) {
      autoSwitch(lost.map(([, w]) => w));
      return;
    }
    trip.lastWarned ??= trip.legs.map(() => false);
    for (const [i, word] of Object.entries(heard)) {
      // Told once for its last bus (true), and once for each kind of skipped stop.
      const mark = word.kind === "skip" || word.kind === "detour" ? word.kind : true;
      const told = [].concat(trip.lastWarned[i] || []);
      if (told.includes(mark)) continue;
      trip.lastWarned[i] = [...told, mark];
      if (navigator.vibrate) navigator.vibrate(BOARD_VIBRATION);
      const instead = isLost(word) && another ? ` ${anotherText()}` : "";
      const title = word.kind === "skip" ? I18n.t("trip.skipTitle", "Your stop is being skipped")
        : word.kind === "detour" ? I18n.t("trip.detourTitle", "Your bus is diverted")
        : word.train ? (word.kind === "soon" ? I18n.t("trip.lastTrainSoon", "Last train soon") : I18n.t("trip.lastTrain", "Last train"))
        : word.kind === "soon" ? I18n.t("trip.lastSoon", "Last bus soon") : I18n.t("settings.short.last_bus", "Last bus");
      notify({ title, body: word.text + instead, tag: `${mark === true ? "lastbus" : "skip"}-${i}`, vibrate: BOARD_VIBRATION, channel: "board" });
      save();
    }
    render();
  }

  // ---------- another way, when a last bus is lost ----------

  // Asked again this often while the last bus stays lost, as what's running thins out.
  const ANOTHER_EVERY_MS = 5 * 60 * 1000;
  // { from, to, way, at, key }: the quickest way found from where you were to the trip's end,
  // without the lost buses (`way` null if there's none), and what it was asked for.
  let another = null;

  // Where you are: your last good fix if it's recent, or where the trip has you.
  function whereNow() {
    if (trip.me && Date.now() - trip.me.t < 2 * 60 * 1000) return { label: I18n.t("trip.whereYouAre", "Where you are"), lat: trip.me.lat, lng: trip.me.lng };
    const [lat, lng] = progress().at;
    return { label: I18n.t("trip.whereYouAre", "Where you are"), lat, lng };
  }

  // Where the trip ends.
  function tripEnd() {
    if (trip.to) return trip.to;
    const final = trip.legs[trip.legs.length - 1];
    const [lat, lng] = final.points[final.points.length - 1];
    return { label: final.to, lat, lng };
  }

  // Where another way from leg `from` on goes: the trip's stop on the way (Navigate's Add a
  // stop: the leg after it is marked `afterVia`, tripFromNav) while it's still ahead, or else
  // where the trip ends. `upTo` is the leg the trip goes on with from there (the legs' length
  // at the end), so a way found to the stop is followed by the rest of the trip as it was
  // (withRest), not planned past it.
  function goal(from = trip.leg) {
    const i = trip.legs.findIndex((l, k) => k > from && l.afterVia);
    return i === -1 ? { to: tripEnd(), upTo: trip.legs.length, via: false } : { to: trip.legs[i].afterVia, upTo: i, via: true };
  }

  // A way's legs to `g` (goal), then the trip as it was from there.
  const withRest = (legs, g) => [...legs, ...trip.legs.slice(g.upTo)];

  // Back to Navigate once the trip's taken another way: Navigate from `from`, where it changed,
  // to where the trip goes, with `key` (the way's wayKey, js/nav.js) open. A way only to the
  // trip's stop on the way (`g`, goal) has the stop as Navigate's, and opens on the list, as its
  // key is only of the part to the stop. Called before the trip's legs change. In step with the
  // app's Trip.wayOrigin (features/trips/trip.dart).
  function wayOrigin(key, from, g) {
    if (!from) return trip.origin ?? null;
    // Navigate's own end, as it had it, before the trip's.
    const end = (trip.origin?.kind === "nav" ? trip.origin.to : null) || trip.to || tripEnd();
    const part = g.upTo < trip.legs.length;
    return { kind: "nav", from, to: end, via: part ? g.to : null, when: null, way: part ? null : key };
  }
  const keyOf = (o) => (typeof wayKey === "function" ? wayKey(o) : null);

  // The ride a way takes, as "bus:59@84031", to tell it from the lost ones.
  const rideKey = (mode, route, code) => `${mode}:${String(route).toUpperCase()}@${code || ""}`;

  // Another way for the lost buses, legs `lostAt`: { from, to, j, k, reach, via, way, at, key }.
  // From the waypoint, `via` the ride that ends there, and `reach` the minutes till you're there;
  // or from where you are (k null). `way` is null if there's none.
  async function findAnother(lostAt) {
    if (typeof fetchWays !== "function") return;
    const first = Math.min(...lostAt);
    // Already on a bus that's skipping where you'd get off: the last stop before it that it isn't.
    let off = null;
    if (first === trip.leg && !toBoard(first) && lastHeard[first]?.at === "alight") {
      const leg = trip.legs[first];
      const codes = stopCodes(leg);
      let k = codes ? codes.length - 2 : -1;
      while (k > target() && Skips.hit(leg.service, codes[k])) k--;
      if (k > target()) off = { from: { label: stopName(leg, k), lat: leg.points[k][0], lng: leg.points[k][1] }, j: first, k, via: leg.label, reach: Math.max(0, rideMinutes(first, target()) - rideMinutes(first, k)) };
    }
    // A lost bus by its service and stop, a lost train by its line and station. A bus skipping only
    // where you'd get off can still be taken, to another stop: its own mark, "/off",
    // with that stop's place on it once you're on board, so what was found before isn't kept.
    const key = lostAt.map((i) => (trip.legs[i].kind === "train" ? rideKey("train", trip.legs[i].route, trip.legs[i].trainFrom) : rideKey("bus", trip.legs[i].service, trip.legs[i].board) + (lastHeard[i]?.at === "alight" ? `/off${i === first && !toBoard(i) ? off?.k ?? "-" : ""}` : ""))).join(">");
    if (another?.key === key && Date.now() - another.at < ANOTHER_EVERY_MS) return;
    const asked = trip;
    const g = goal();
    const to = g.to;
    const skip = new Set(key.split(">"));
    const barred = (l) => ((l.mode === "bus" || l.mode === "train") && skip.has(rideKey(l.mode, l.route, l.from?.code))) ||
      (l.mode === "bus" && window.Skips?.hit(l.route, l.from?.code, l.to?.code));
    const pick = (data) => (data.options || []).find((o) => !o.walkOnly && !o.legs.some(barred)) ||
      (data.options || []).find((o) => o.walkOnly) || null;
    // The waypoint: where the last ride before the first lost bus ends, if there's one from here on.
    const tries = [];
    if (off) tries.push(off);
    for (let r = first - 1; r >= trip.leg; r--) {
      const leg = trip.legs[r];
      if (isWalk(leg)) continue;
      const last = leg.points.length - 1;
      const from = { label: stopName(leg, last), lat: leg.points[last][0], lng: leg.points[last][1] };
      tries.push({ from, j: r, k: last, via: leg.label, reach: Math.max(0, minutesTo(r + 1) - (leg.walkAfter || 0)) });
      break;
    }
    tries.push({ from: whereNow(), j: trip.leg, k: null, via: null, reach: 0 });
    let failed = 0;
    for (const t of tries) {
      // For when you'd be there, as the buses running then aren't the ones running now.
      const when = t.reach >= 1 && window.When?.msToAt ? { mode: "leave", at: When.msToAt(Date.now() + t.reach * 60000) } : null;
      try {
        const data = await fetchWays(t.from, to, when);
        if (trip !== asked) return;
        const way = pick(data);
        if (way || t === tries[tries.length - 1]) {
          another = { ...t, to, upTo: g.upTo, way, at: Date.now(), key };
          return;
        }
      } catch {
        failed += 1;
      }
    }
    if (trip !== asked) return;
    // Not asked again for a minute, rather than on every check.
    if (failed) another = { ...tries[0], to, upTo: g.upTo, way: null, at: Date.now() - ANOTHER_EVERY_MS + 60 * 1000, key, failed: true };
  }

  // A way's rides, "Bus 12 → NE Line".
  const ridesText = (o) => o.legs.filter((l) => l.mode !== "walk").map((l) => (l.mode === "bus" ? I18n.t("trip.bus", "Bus {no}", { no: l.route }) : l.lrt ? I18n.t("trip.lrt", "{line} LRT", { line: l.route }) : I18n.t("trip.line", "{line} Line", { line: l.route }))).join(" → ");
  // When you'd get in, setting off `after` minutes from now.
  const byClock = (o, after = 0) => (window.When?.clock ? I18n.t("trip.thereBy", ", there by {time}", { time: When.clock(Date.now() + (after + o.minutes) * 60000) }) : "");

  // What to do first on a way, in words: "Walk 3 min to Opp Blk 5, take Bus 12 there", or "Take
  // Bus 12 from Blk 390".
  function firstStep(o) {
    const name = (p) => (typeof placeName === "function" ? placeName(p) : p?.name || "");
    const ride = o.legs.find((l) => l.mode !== "walk");
    if (!ride) return I18n.t("trip.walkRest", "Walk the rest of the way");
    const what = ride.mode === "bus" ? I18n.t("trip.bus", "Bus {no}", { no: ride.route }) : ride.lrt ? I18n.t("trip.theLrt", "the {line} LRT", { line: ride.route }) : I18n.t("trip.theLine", "the {line} Line", { line: ride.route });
    const walk = o.legs[0].mode === "walk" && (o.legs[0].metres ?? 100) >= 60 ? o.legs[0] : null;
    return walk
      ? I18n.t("trip.walkThenTake", "Walk {m} min to {stop}, take {ride} there", { m: Math.max(1, Math.round(walk.minutes || 1)), stop: name(ride.from), ride: what })
      : I18n.t("trip.takeFrom", "Take {ride} from {stop}", { ride: what, stop: name(ride.from) });
  }

  // The way found, in a line: "Instead: walk 3 min to Opp Blk 5, take Bus 12 there. Bus 12 →
  // NE Line, ~35 min, there by 01:20."
  // `lead` false leaves off "Instead: ", for after "Now: ".
  function anotherText(lead = true) {
    const o = another?.way;
    if (!o) return another?.failed ? I18n.t("trip.anotherFailed", "Couldn't look for another way just now. It'll try again in a minute.") : I18n.t("trip.anotherNone", "No other way by bus or train is running now.");
    const by = byClock(o, another.reach || 0);
    const way = o.walkOnly
      ? I18n.t("trip.walkRestAbout", "Walk the rest of the way, ~{m} min{by}.", { m: o.minutes, by })
      : I18n.t("trip.stepThenRides", "{step}. {rides}, ~{m} min{by}.", { step: firstStep(o), rides: ridesText(o), m: o.minutes, by });
    if (another.via) return I18n.t("trip.afterVia", "After {via} to {stop}: {way}", { via: another.via, stop: another.from.label, way });
    return lead ? I18n.t("trip.instead", "Instead: {way}", { way }) : way;
  }

  // Whether your location's on and recent: Navigate from here can find you.
  const located = () => !trip.noLocation && Boolean(trip.me) && Date.now() - trip.me.t < 2 * 60 * 1000;

  // The way found, as the trip from here on.
  // `note` is what the bar says of it (replan): by default, that you rerouted.
  function switchToAnother(note = { title: I18n.t("trip.rerouted", "Rerouted."), reason: "", now: anotherText(false) }) {
    if (!another?.way || typeof tripFromNav !== "function") return;
    const next = tripFromNav(another.way, another.to, another.from);
    if (!next.legs.length) return;
    const g = { to: another.to, upTo: another.upTo ?? trip.legs.length };
    const origin = wayOrigin(keyOf(another.way), another.from, g);
    replan(another.j, another.k, withRest(next.legs, g), note, { before: () => { trip.origin = origin; } });
  }

  // ---------- switched by itself ----------

  // What a trip is, for putting it back as it was (Undo).
  const SNAPSHOT = ["legs", "alerted", "nowAlerted", "past", "readied", "lastWarned", "roads", "times", "left", "leg", "at", "pos", "anchor", "boarded", "moves", "legStartedAt", "ways", "waysFrom", "way", "busTrack", "boardAsk", "to", "title", "origin", "wayOrigins", "seen"];

  function autoSwitch(words) {
    const reason = words.map((w) => w.text).join(" ");
    const now = anotherText(false);
    switchToAnother({ title: I18n.t("trip.switched", "Switched to another way."), reason, now, key: another.key });
    if (navigator.vibrate) navigator.vibrate(BOARD_VIBRATION);
    notify({ title: I18n.t("trip.switchedTitle", "Switched to another way"), body: `${reason} ${I18n.t("trip.now", "Now: {now}", { now })}`, tag: "switched", vibrate: BOARD_VIBRATION, channel: "board" });
  }

  function undoSwitch() {
    const s = trip?.switched;
    if (!s) return;
    Object.assign(trip, JSON.parse(s.undo));
    trip.switched = null;
    // Undoing a switch made by itself: not switched again for the same lost bus, as you chose
    // the way as it was.
    if (s.key) trip.keptWay = s.key;
    afterChange();
    watchLastBus();
  }

  // ---------- changing the trip from a stop on ----------

  // The trip from leg j's stop k on, as `legs`: that leg cut short there, then them. With k null,
  // `legs` from leg j on instead, j being the leg you're on: you're at the start of the first.
  // The server's told it was by hand, so its copy gives way (api/push/trips/[id].js). With `note`
  // ({ title, reason, now, key? }), the bar says so, with Undo back to the trip as it was. With
  // `ways` (Change here), every way on from there, `legs` being ways[pick]: kept, and followed
  // whichever you take (waysOpen); any other change leaves them. `before`, if given, runs once
  // Undo's copy is taken, for more of the trip to change with it (changeTo).
  function replan(j, k, legs, note = null, { ways = null, pick = 0, before = null } = {}) {
    const undo = note ? JSON.stringify(Object.fromEntries(SNAPSHOT.map((x) => [x, trip[x] ?? null]))) : null;
    before?.();
    const cutLeg = k == null ? null : trip.legs[j];
    let cut = [];
    if (cutLeg) {
      const codes = stopCodes(cutLeg);
      const last = cutLeg.points.length - 1;
      cut = [{
        ...cutLeg,
        points: cutLeg.points.slice(0, k + 1),
        names: cutLeg.names?.slice(0, k + 1),
        codes: codes?.slice(0, k + 1),
        to: stopName(cutLeg, k),
        alight: codes ? codes[k] : undefined,
        minutes: ((cutLeg.minutes || 0) * k) / Math.max(1, last),
        walkAfter: 0,
        also: undefined,
      }];
    }
    const n = j + cut.length;
    const pad = (xs, keepCut, blank) => [...(xs || []).slice(0, j), ...(cut.length ? [keepCut ? xs?.[j] ?? blank() : blank()] : []), ...legs.map(blank)];
    trip.alerted = pad(trip.alerted, false, () => false);
    trip.nowAlerted = pad(nowAlerted(), false, () => false);
    trip.readied = pad(trip.readied, true, () => false);
    trip.lastWarned = pad(trip.lastWarned, true, () => false);
    trip.roads = pad(trip.roads, false, () => null);
    trip.times = pad(trip.times, true, () => ({}));
    if (trip.left) trip.left.length = Math.min(trip.left.length, j);
    trip.legs = [...trip.legs.slice(0, j), ...cut, ...legs];
    const keep = ways?.length >= 2;
    trip.ways = keep ? ways.map((w, i) => (i === pick ? trip.legs.slice(n) : w)) : null;
    if (!keep) trip.wayOrigins = null;
    trip.waysFrom = keep ? n : -1;
    trip.way = keep ? pick : 0;
    if (!cut.length) {
      // On the first of the new legs, from its start.
      trip.times[j] = { start: Date.now() };
      Object.assign(trip, { at: 0, pos: 0, anchor: null, boarded: false, moves: [], legStartedAt: Date.now() });
      shown = null;
    }
    trip.switched = note ? { ...note, at: Date.now(), undo } : null;
    afterChange();
    // Cut short at or past where you are: off at the next stop, alerts and all.
    if (trip.leg < n) check();
    render();
    watchLastBus();
  }

  // The trip's legs changed (replan, Undo): what was found for the old ones goes, and the
  // server's told it was by hand.
  function afterChange() {
    delete trip.nearEnd;
    trip.alertText = null;
    trip.boardText = null;
    handMoved();
    builtLeg = null;
    lastHeard = {};
    another = null;
    changing = null;
    faster = null;
    trafficHeard = {};
    lastCheckedAt = 0;
    boardCheckedAt = 0;
    trafficCheckedAt = 0;
    fasterCheckedAt = Date.now();
    roadsAsked = null;
    save();
    sync();
    record();
    fetchRoads();
    watchTraffic();
    render();
  }

  // ---------- changing where the trip ends ----------

  // Change destination, from the timeline (Augy, 6 December 2026): Navigate opens from where
  // you are, with To left for the new place (openNavForTrip, js/nav.js), or from where the trip
  // reckons you are without a recent fix. A way picked there with Go this way becomes the trip
  // from here (changeTo). In step with the app's Trip.changeTo (features/trips/trip.dart) and the
  // bot's change_trip (telegram-bot/src/bot_trips.py).
  function changeDestination() {
    if (!trip || typeof openNavForTrip !== "function") return;
    setExpanded(false);
    openNavForTrip(located() ? null : whereNow());
  }

  // The trip goes on to somewhere else, by `legs` from where you are (Navigate's Go this way):
  // still the one trip, to `to` now, so getting there counts as arriving, coins and feats and
  // all, and Your trips and a shared link say where it goes. On a ride, it's cut short at the
  // stop you're at or have just passed, the ride so far kept as seen to there (its end then,
  // for js/rides.js), and you're off there; otherwise the leg you're on gives way to them. The
  // bar says so, with Undo. `option` is Navigate's way, for the bar's first step.
  function changeTo({ title, legs, to = null, origin = null, option = null }) {
    if (!trip || !legs?.length) return;
    legs = acrossTheCauseway(legs);
    const j = trip.leg;
    const leg = trip.legs[j];
    // On it once past its first stop: a train's never boarded by the clock alone.
    const k = !isWalk(leg) && trip.at >= 1 ? Math.min(trip.at, leg.points.length - 1) : null;
    const label = to?.label || legs[legs.length - 1].to;
    const note = { title: I18n.t("trip.destChanged", "Now going to {to}.", { to: label }), reason: "", now: option ? `${firstStep(option)}.` : "" };
    replan(j, k, legs, note, {
      before: () => {
        Object.assign(trip, { title, to, origin });
        const seen = trip.seen?.[j];
        if (k != null && seen && seen.startAt != null && seen.endAt == null && (seen.along || []).some((x) => x >= k)) seen.endAt = Date.now();
      },
    });
  }

  // ---------- traffic on the buses still ahead ----------

  const TRAFFIC_EVERY_MS = 5 * 60 * 1000;
  // Said on the bar from this many minutes slower.
  const TRAFFIC_SAY_MIN = 2;
  // /api/traffic for each bus leg still ahead, by its index: { at, flows, factors, roads, incidents }.
  let trafficHeard = {};
  let trafficCheckedAt = 0;

  async function watchTraffic() {
    if (!trip || Date.now() - trafficCheckedAt < TRAFFIC_EVERY_MS - TICK_MS / 2) return;
    trafficCheckedAt = Date.now();
    const asked = trip;
    const legs = trip.legs;
    const heard = {};
    await Promise.all(legs.map(async (leg, i) => {
      if (i < trip.leg || leg.kind !== "bus" || leg.points.length < 2 || leg.points.length > 120) return;
      try {
        const points = leg.points.map(([a, b]) => `${a.toFixed(5)},${b.toFixed(5)}`).join(";");
        const res = await fetch(`/api/traffic?points=${encodeURIComponent(points)}`);
        const t = res.ok ? await res.json() : null;
        if (t?.at) heard[i] = t;
      } catch {}
    }));
    if (trip !== asked || trip.legs !== legs) return;
    trafficHeard = heard;
    render();
  }

  // The first bus still ahead that the traffic slows, or has an incident on its way: { i, leg,
  // extra, text }, the text saying why.
  function trafficNote() {
    for (let i = trip.leg; i < trip.legs.length; i++) {
      const t = trafficHeard[i];
      const leg = trip.legs[i];
      if (!t || leg.kind !== "bus") continue;
      const pos = i === trip.leg ? target() : 0;
      if (i === trip.leg && pos >= leg.points.length - 1) continue;
      const extra = Math.round(trafficExtra(i, pos));
      const incidents = (t.incidents || []).map((inc) => (typeof incidentText === "function" ? incidentText(inc) : inc.message));
      if (extra < TRAFFIC_SAY_MIN && !incidents.length) continue;
      const roads = t.roads?.join(I18n.t("trip.and", " and "));
      const slow = extra >= TRAFFIC_SAY_MIN
        ? (roads ? I18n.t("trip.slowerRoads", "{ride} ~{m} min slower than usual: heavy traffic on {roads}.", { ride: leg.label, m: extra, roads }) : I18n.t("trip.slower", "{ride} ~{m} min slower than usual.", { ride: leg.label, m: extra }))
        : `${leg.label}:`;
      return { i, leg, extra, text: [slow, ...incidents].join(" ") };
    }
    return null;
  }

  // ---------- a faster way ----------

  const FASTER_EVERY_MS = 3 * 60 * 1000;
  // Suggested only if it gets you in this many minutes sooner, and this share of what's left.
  const FASTER_MIN = 5;
  const FASTER_SHARE = 0.15;
  // Not worth looking with less than this left.
  const FASTER_FROM_MIN = 10;
  // Keep my way puts suggestions away for this long, unless one comes that saves more again.
  const KEEP_FOR_MS = 15 * 60 * 1000;
  // Getting a bike out and parking it again.
  const BIKE_EXTRA_MIN = 2;
  // { from, to, j, k, reach, kind: "way" | "walk" | "cycle", way, minutes, saves, why }.
  let faster = null;
  let fasterCheckedAt = 0;
  let fasterKept = null; // { at, saves }
  let fasterSaid = null; // the last suggestion notified, so it's said once

  const rideKeyOf = (l) => `${l.kind || l.mode}:${String(l.kind === "bus" || l.mode === "bus" ? l.service || l.route : l.route || String(l.label || "").split(" ")[0]).toUpperCase()}`;

  // A way's minutes with its first bus by its live timing at the stop, catchable after the walk
  // there; null if none comes in time.
  async function liveMinutes(o) {
    const k = o.legs.findIndex((l) => l.mode !== "walk");
    if (k === -1) return o.minutes;
    const ride = o.legs[k];
    if (ride.mode !== "bus" || !ride.from?.code) return o.minutes;
    const walk = o.legs.slice(0, k).reduce((sum, l) => sum + (l.minutes || 0), 0);
    try {
      const res = await fetch(`/api/bus-arrivals?stop=${encodeURIComponent(ride.from.code)}&service=${encodeURIComponent(ride.route)}`, { cache: "no-store" });
      if (!res.ok) return o.minutes;
      const svc = (await res.json()).services?.find((s) => String(s.serviceNo).toUpperCase() === String(ride.route).toUpperCase());
      const due = [svc?.next, svc?.next2, svc?.next3].map((b) => b?.eta_ms).filter((ms) => ms != null).map((ms) => ms / 60000).find((m) => m >= walk);
      return due == null ? null : o.minutes - (ride.wait || 0) + (due - walk);
    } catch {
      return o.minutes;
    }
  }

  // Why another way's quicker, as far as the trip can tell: traffic, or a long wait.
  function whyFaster() {
    const note = trafficNote();
    if (note?.extra >= TRAFFIC_SAY_MIN) {
      const roads = trafficHeard[note.i]?.roads?.join(I18n.t("trip.and", " and "));
      return roads ? I18n.t("trip.slowedOn", "{ride} is slowed by traffic on {roads}", { ride: note.leg.label, roads }) : I18n.t("trip.slowed", "{ride} is slowed by traffic", { ride: note.leg.label });
    }
    const leg = trip.legs[trip.leg];
    if (toBoard(trip.leg) && busHeard?.tripId === trip.tripId && busHeard.leg === trip.leg) {
      const wait = Math.round((busHeard.at + busHeard.eta - Date.now()) / 60000);
      if (wait >= 8) return I18n.t("trip.notDueFor", "{ride} isn't due for {m} min", { ride: leg.label, m: wait });
    }
    return "";
  }

  async function watchFaster() {
    if (!trip || typeof fetchWays !== "function") return;
    if (Date.now() - fasterCheckedAt < FASTER_EVERY_MS - TICK_MS / 2) return;
    // A lost last bus comes first, and a switch just made stands.
    if (Object.values(lastHeard).some(isLost) || trip.switched) return;
    // To the trip's stop on the way while it's ahead, against the minutes to it; else to the end.
    const g = goal();
    const left = minutesTo(g.upTo);
    if (left < FASTER_FROM_MIN) return;
    fasterCheckedAt = Date.now();
    const asked = trip;
    const legs = trip.legs;
    const leg = legs[trip.leg];
    const last = leg.points.length - 1;
    // On a ride: from its next stop, getting off there. Otherwise from where you are.
    let start;
    if (!isWalk(leg) && !toBoard(trip.leg)) {
      const k = Math.min(last, Math.floor(target()) + 1);
      if (k >= last) return;
      start = { from: { label: stopName(leg, k), lat: leg.points[k][0], lng: leg.points[k][1] }, j: trip.leg, k, reach: Math.max(0, rideMinutes(trip.leg, target()) - rideMinutes(trip.leg, k)) };
    } else {
      start = { from: whereNow(), j: trip.leg, k: null, reach: 0 };
    }
    const to = g.to;
    let data;
    try {
      const when = start.reach >= 1 && window.When?.msToAt ? { mode: "leave", at: When.msToAt(Date.now() + start.reach * 60000) } : null;
      data = await fetchWays(start.from, to, when);
    } catch {
      return;
    }
    if (trip !== asked || trip.legs !== legs) return;
    // Your own way from there, which isn't another.
    const mine = legs.slice(start.k == null ? start.j : start.j + 1, g.upTo).filter((l) => !isWalk(l)).map(rideKeyOf).join(">");
    const picks = [];
    for (const o of (data.options || []).filter((x) => !x.walkOnly && x.legs.filter((l) => l.mode !== "walk").map(rideKeyOf).join(">") !== mine).slice(0, 2)) {
      const minutes = await liveMinutes(o);
      if (minutes != null) picks.push({ kind: "way", way: o, minutes: start.reach + minutes });
    }
    if (data.others?.walk) picks.push({ kind: "walk", minutes: start.reach + data.others.walk.minutes });
    if (data.others?.cycle && LS.getBike()) picks.push({ kind: "cycle", minutes: start.reach + data.others.cycle.minutes + BIKE_EXTRA_MIN });
    if (trip !== asked || trip.legs !== legs) return;
    const best = picks.sort((a, b) => a.minutes - b.minutes)[0];
    const saves = best ? Math.round(left - best.minutes) : 0;
    const kept = fasterKept && Date.now() - fasterKept.at < KEEP_FOR_MS && saves < fasterKept.saves + FASTER_MIN;
    faster = best && saves >= Math.max(FASTER_MIN, left * FASTER_SHARE) && !kept
      ? { ...start, to, upTo: g.upTo, via: g.via, ...best, minutes: Math.round(best.minutes), saves, why: whyFaster() }
      : null;
    if (faster) {
      const said = `${faster.kind}:${faster.way ? faster.way.legs.map((l) => l.route || l.mode).join(">") : ""}`;
      if (said !== fasterSaid) {
        fasterSaid = said;
        notify({ title: I18n.t("trip.fasterTitle", "A faster way: saves {m} min", { m: faster.saves }), body: fasterText(), tag: "faster", channel: "board" });
      }
    }
    render();
  }

  function fasterText() {
    const f = faster;
    const by = byClock({ minutes: f.minutes });
    const why = f.why ? I18n.t("trip.fasterWhy", ", as {why}", { why: f.why }) : "";
    const v = { stop: f.from?.label, m: f.minutes, by, saves: f.saves, why };
    // To the trip's stop on the way, not its end: said so, as the rest of the trip stands.
    if (f.via) return `${fasterWords(f, v)} ${I18n.t("trip.fasterThenStop", "That's to {place}, then on as planned.", { place: f.to.label })}`;
    return fasterWords(f, v);
  }

  function fasterWords(f, v) {
    if (f.kind === "walk") return f.k != null ? I18n.t("trip.fasterWalkFrom", "Faster to walk from {stop}: ~{m} min{by}. Saves {saves} min{why}.", v) : I18n.t("trip.fasterWalk", "Faster to walk: ~{m} min{by}. Saves {saves} min{why}.", v);
    if (f.kind === "cycle") return f.k != null ? I18n.t("trip.fasterBikeFrom", "Faster by bike from {stop}: ~{m} min{by}. Saves {saves} min{why}.", v) : I18n.t("trip.fasterBike", "Faster by bike: ~{m} min{by}. Saves {saves} min{why}.", v);
    const head = I18n.t("trip.fasterWay", "Faster: {rides}, ~{m} min{by}. Saves {saves} min{why}.", { ...v, rides: ridesText(f.way) });
    const step = firstStep(f.way);
    return `${head} ${f.k != null ? I18n.t("trip.getOffThen", "Get off at {stop}, then: {step}.", { stop: f.from.label, step }) : `${step}.`}`;
  }

  // On foot, by bike or by car from one place to another, as a trip's leg: `mode` "walk",
  // "cycle" (marked `cycle`) or "drive" (marked `drive`).
  const FOOT_LABELS = { walk: I18n.t("trip.walk", "Walk"), cycle: I18n.t("trip.foot.cycle", "Cycle"), drive: I18n.t("trip.foot.drive", "Drive") };
  const footLeg = (from, to, minutes, mode = "walk") => ({
    kind: "walk", label: FOOT_LABELS[mode], to: to.label, points: [[from.lat, from.lng], [to.lat, to.lng]],
    names: [from.label, to.label], minutes: Math.max(1, Math.round(minutes)), wait: 0, walkAfter: 0, ...(mode !== "walk" && { [mode]: true }),
  });

  function takeFaster() {
    const f = faster;
    if (!f) return;
    let legs;
    if (f.kind === "way") {
      if (typeof tripFromNav !== "function") return;
      legs = tripFromNav(f.way, f.to, f.from).legs;
    } else {
      legs = [footLeg(f.from, f.to, f.minutes - f.reach, f.kind)];
    }
    if (!legs.length) return;
    legs = withRest(legs, f);
    const m = f.minutes - Math.round(f.reach);
    const now = f.kind === "way" ? `${firstStep(f.way)}.`
      : f.via ? (f.kind === "cycle" ? I18n.t("trip.cycleToStop", "Cycle to {place}, ~{m} min.", { place: f.to.label, m }) : I18n.t("trip.walkToStop", "Walk to {place}, ~{m} min.", { place: f.to.label, m }))
        : f.kind === "cycle" ? I18n.t("trip.cycleRest", "Cycle the rest of the way, ~{m} min.", { m }) : I18n.t("trip.walkRestMin", "Walk the rest of the way, ~{m} min.", { m });
    // Back to Navigate on it: a way, or walking all the way (Navigate's own walk); cycling has none.
    const key = f.kind === "way" ? keyOf(f.way) : f.kind === "walk" ? "walk" : undefined;
    const origin = key === undefined ? trip.origin : wayOrigin(key, f.from, f);
    replan(f.j, f.k, legs, { title: f.k != null ? I18n.t("trip.changedFaster", "Changed at {stop} for a faster way.", { stop: f.from.label }) : I18n.t("trip.reroutedFaster", "Rerouted to a faster way."), reason: "", now }, { before: () => { trip.origin = origin; } });
  }

  // ---------- are you walking? ----------

  // Average speeds in Singapore, km/h: walking about 5 (4.4 in a 1986 study of its pedestrians,
  // and 6.2 in 2007's, when they were the world's fastest), cycling 10 to 20 (25 the limit on
  // park connectors), and driving 29 on arterial roads and 60 on expressways at peak hours
  // (LTA, MOT). Faster than NOT_WALKING_KMH on a walk, past even the fastest walkers with room
  // for the GPS, isn't walking; from CAR_KMH, the park connectors' limit, a car's likelier than
  // a bike. PACE_KMH times a ride when there's no route for it, as api/_lib/foot.js does.
  const NOT_WALKING_KMH = 8;
  const CAR_KMH = 25;
  const PACE_KMH = { cycle: 15, drive: 30 };
  const PACE_DETOUR = 1.2;
  // Your pace from fixes this good, one kept every PACE_SAMPLE_MS for PACE_KEEP_MS, over at
  // least PACE_SPAN_MS of them, so a single wobbling fix can't make a walk a ride.
  const PACE_FIX_M = 50;
  const PACE_SAMPLE_MS = 3 * 1000;
  const PACE_SPAN_MS = 45 * 1000;
  const PACE_KEEP_MS = 90 * 1000;
  // Not asked this near the walk's end, with next to nothing of it left to switch.
  const PACE_NEAR_END_M = 200;
  let paceLeg = null; // the walk the fixes below are on
  let paceFixes = []; // { p: [lat, lng], acc, t }

  // On each fix on a walk: your pace over the last minute or so, and the question once it's no
  // walk's. Not with steps at that pace (a run for the bus, Motion), nor along the next ride
  // (on it already: rideAhead moves you on), nor with the page hidden, where it'd go unseen.
  function watchPace(here, accuracy, leg) {
    if (paceLeg !== leg) {
      paceLeg = leg;
      paceFixes = [];
    }
    if (trip.paceAsked || !onFoot(leg) || accuracy > PACE_FIX_M) return;
    const now = Date.now();
    const lastT = paceFixes.length ? paceFixes[paceFixes.length - 1].t : 0;
    if (now - lastT >= PACE_SAMPLE_MS) paceFixes = [...paceFixes.filter((f) => now - f.t <= PACE_KEEP_MS), { p: here, acc: accuracy, t: now }];
    const first = paceFixes[0];
    if (now - first.t < PACE_SPAN_MS) return;
    // The way covered for sure, less the two fixes' own wobble, over the time between.
    const kmh = (Math.max(0, metres(first.p, here) - (first.acc + accuracy) / 2) / ((now - first.t) / 1000)) * 3.6;
    if (kmh <= NOT_WALKING_KMH || Motion.state() === "walking") return;
    const ride = trip.legs.find((l, i) => i > trip.leg && !isWalk(l));
    if (ride && alongLeg(here, ride, 0) != null) return;
    if (metres(here, leg.points[leg.points.length - 1]) <= PACE_NEAR_END_M) return;
    if (document.visibilityState !== "visible" || typeof window.openModal !== "function") return;
    trip.paceAsked = true;
    save();
    // The likelier of the two, by your pace, is the main button.
    const car = kmh >= CAR_KMH;
    $("#paceCycle").className = car ? "iconBtn" : "btn";
    $("#paceDrive").className = car ? "btn" : "iconBtn";
    paceStep(null);
    window.openModal("paceModal");
  }

  // Where leg k is boarded, by name: its own first stop's, or where the part before it ends,
  // which is there; "Where you got on" (stopName) for neither.
  const boardName = (k) => trip.legs[k].names?.[0] || trip.legs[k - 1]?.to || stopName(trip.legs[k], 0);

  // The modal's step: the question (mode null), or, by bike or car, to ride safely and where to.
  function paceStep(mode) {
    $("#paceAsk").hidden = !!mode;
    $("#paceNext").hidden = !mode;
    $("#paceAskTitle").hidden = !!mode;
    $("#paceSafeTitle").hidden = !mode;
    if (!mode) return;
    const drive = mode === "drive";
    $("#paceSafeTitle").textContent = drive ? I18n.t("pace.driveSafe", "Drive safely") : I18n.t("pace.cycleSafe", "Cycle safely");
    $("#paceSafe").textContent = drive
      ? I18n.t("pace.driveSafeText", "Keep your eyes on the road and your phone down while you drive. Pull over first, or have a passenger check the trip.")
      : I18n.t("pace.cycleSafeText", "Keep to 10 km/h on footpaths and 25 km/h on park connectors and shared paths, give way to people walking, and keep your phone down while you ride.");
    // The rides still ahead on the trip, each to go on to from its stop or station.
    const rides = trip ? trip.legs.map((l, i) => ({ l, i })).filter(({ l, i }) => i >= trip.leg && !isWalk(l) && !(i === trip.leg && trip.boarded)) : [];
    $("#paceNextAsk").hidden = !rides.length;
    $("#paceRides").innerHTML = rides.map(({ l, i }) => `<button type="button" class="tripChangeWay" data-pace-ride="${i}">` +
      `<b>${esc(drive ? I18n.t("pace.driveToRide", "Drive to {stop}, then {ride}", { stop: boardName(i), ride: l.label }) : I18n.t("pace.cycleToRide", "Cycle to {stop}, then {ride}", { stop: boardName(i), ride: l.label }))}</b>` +
      `<span>${esc(I18n.t("pace.rideTo", "{ride} to {to}", { ride: l.label, to: l.to }))}</span></button>`).join("");
    $("#paceAllWay").textContent = drive ? I18n.t("pace.driveAllWay", "Drive all the way there") : I18n.t("pace.cycleAllWay", "Cycle all the way there");
    $("#paceAllWay").dataset.mode = mode;
  }

  // I'm cycling or I'm driving: the rest of the trip that way, from where you are to where it
  // ends, or with `k` to leg k's stop or station and the trip as it was from that ride on.
  // Timed by the route there, or by the straight line at PACE_KMH without one.
  async function goBy(mode, k = null) {
    window.closeModal("paceModal");
    if (!trip) return;
    const asked = trip;
    const legs = trip.legs;
    const ride = k == null ? null : legs[k];
    const from = whereNow();
    const g = goal();
    const to = ride ? { label: boardName(k), lat: ride.points[0][0], lng: ride.points[0][1] } : g.to;
    const at = (p) => `${p.lat.toFixed(4)},${p.lng.toFixed(4)}`;
    let minutes = null;
    try {
      const r = await fetch(`/api/walk?from=${at(from)}&to=${at(to)}&mode=${mode}`);
      if (r.ok) minutes = (await r.json()).minutes ?? null;
    } catch {}
    if (trip !== asked || trip.legs !== legs) return;
    minutes ??= (metres([from.lat, from.lng], [to.lat, to.lng]) * PACE_DETOUR) / ((PACE_KMH[mode] * 1000) / 60);
    const m = Math.max(1, Math.round(minutes));
    const drive = mode === "drive";
    const now = ride
      ? (drive ? I18n.t("trip.driveToRide", "Drive to {to}, ~{m} min, then {ride}.", { to: to.label, m, ride: ride.label })
        : I18n.t("trip.cycleToRide", "Cycle to {to}, ~{m} min, then {ride}.", { to: to.label, m, ride: ride.label }))
      : drive ? I18n.t("trip.driveRest", "Drive the rest of the way, ~{m} min.", { m }) : I18n.t("trip.cycleRest", "Cycle the rest of the way, ~{m} min.", { m });
    const title = drive ? I18n.t("trip.switchedDrive", "Switched to driving.") : I18n.t("trip.switchedCycle", "Switched to cycling.");
    replan(trip.leg, null, [footLeg(from, to, minutes, mode), ...(ride ? legs.slice(k) : legs.slice(g.upTo))], { title, reason: "", now });
    // Its way there, from where you are.
    window.LiveMap?.trip();
  }

  // ---------- changing the trip from a stop on ----------

  // Change here, from the timeline: { j, k, from, to, ways, failed }, ways null while looked for.
  let changing = null;
  const MAX_CHANGE_WAYS = 4;

  async function changeAt(j, k) {
    const leg = trip.legs[j];
    if (!leg || typeof fetchWays !== "function") return;
    const from = { label: stopName(leg, k), lat: leg.points[k][0], lng: leg.points[k][1] };
    const g = goal(j);
    const to = g.to;
    const asked = (changing = { j, k, from, to, upTo: g.upTo, ways: null });
    setExpanded(false);
    render();
    // Driving (and cycling, with a bike set) all the way on from there, looked for beside the ways.
    const foot = (mode) => footMinutes(mode, from, to).then((m) => {
      if (changing === asked) asked[mode] = m + (mode === "cycle" ? BIKE_EXTRA_MIN : 0);
    });
    const feet = Promise.all([foot("drive"), LS.getBike() ? foot("cycle") : null]);
    try {
      const data = await fetchWays(from, to);
      if (changing !== asked) return;
      // Not staying on the ride you're getting off.
      const same = rideKey(leg.kind, leg.kind === "bus" ? leg.service : String(leg.route || leg.label || "").split(" ")[0], leg.kind === "bus" ? stopCodes(leg)?.[k] : "");
      changing.ways = (data.options || []).filter((o) => {
        const first = o.legs.find((l) => l.mode !== "walk");
        return !first || rideKey(first.mode, first.route, first.mode === "bus" ? first.from?.code : "") !== same;
      }).slice(0, MAX_CHANGE_WAYS);
    } catch {
      if (changing !== asked) return;
      changing.ways = [];
      changing.failed = true;
    }
    await feet;
    if (changing !== asked) return;
    render();
  }

  // A way picked: the trip from that stop, like a stop on the way, with every other way on from
  // it kept, so the trip follows whichever you take (waysOpen, takeWay). In step with the app's
  // trip_change.dart.
  function takeChange(i) {
    const o = changing?.ways?.[i];
    if (!o || typeof tripFromNav !== "function") return;
    const all = [];
    // Each way's Back to Navigate, for whichever you take (takeWay).
    const origins = [];
    let pick = -1;
    changing.ways.forEach((way, w) => {
      const legs = tripFromNav(way, changing.to, changing.from).legs;
      if (!legs.length) return;
      if (w === i) pick = all.length;
      all.push(withRest(legs, changing));
      origins.push(wayOrigin(keyOf(way), changing.from, changing));
    });
    if (pick === -1) return;
    replan(changing.j, changing.k, all[pick], { title: I18n.t("trip.changedAt", "Changed at {stop}.", { stop: changing.from.label }), reason: "", now: `${firstStep(o)}.` }, {
      ways: all, pick, before: () => { trip.origin = origins[pick]; trip.wayOrigins = origins; },
    });
  }

  // Minutes from a to b by car or bike: the route's (api/walk), or the straight line at PACE_KMH
  // without one. Never fails.
  async function footMinutes(mode, a, b) {
    try {
      const r = await fetch(`/api/walk?from=${a.lat.toFixed(4)},${a.lng.toFixed(4)}&to=${b.lat.toFixed(4)},${b.lng.toFixed(4)}&mode=${mode}`);
      const m = r.ok ? (await r.json()).minutes : null;
      if (m != null) return m;
    } catch {}
    return (metres([a.lat, a.lng], [b.lat, b.lng]) * PACE_DETOUR) / ((PACE_KMH[mode] * 1000) / 60);
  }

  // Drive (or cycle) all the way: on to the stop as now, off there, then by car (or bike) to where
  // the trip goes. Back to Navigate stays as it was (it can't show driving). Driving asks about
  // Waze first, as the pace modal does (paceGo). In step with the app's trip_change.dart /
  // trip_timeline.dart and the bot's bot_trips.py.
  function takeChangeFoot(mode) {
    const c = changing;
    const minutes = c?.[mode];
    if (!c || minutes == null) return;
    const go = () => {
      if (changing !== c || !trip) return;
      const m = Math.max(1, Math.round(minutes));
      replan(c.j, c.k, withRest([footLeg(c.from, c.to, minutes, mode)], c), {
        title: I18n.t("trip.changedAt", "Changed at {stop}.", { stop: c.from.label }), reason: "",
        now: mode === "drive" ? I18n.t("trip.driveRest", "Drive the rest of the way, ~{m} min.", { m }) : I18n.t("trip.cycleRest", "Cycle the rest of the way, ~{m} min.", { m }),
      });
    };
    if (mode !== "drive" || !window.Waze) return go();
    Waze.ask(c.to).then((ok) => { if (ok) go(); });
  }

  function renderChange() {
    const box = $("#tripChange");
    // A leg moved on past, or the trip changed, since it was asked.
    if (changing && (changing.j < trip.leg || !trip.legs[changing.j])) changing = null;
    box.hidden = !changing;
    if (!changing) return;
    const head = `<p class="tripChangeHead">${esc(I18n.t("trip.changeAt", "Change at {stop}", { stop: changing.from.label }))}</p>`;
    const body = changing.ways == null
      ? `<p>${esc(I18n.t("trip.findingOn", "Finding the ways on from there…"))}</p>`
      : changing.ways.length
        ? (changing.ways.length > 1 ? `<p>${esc(I18n.t("trip.changeAny", "Pick one to go on with. The trip follows whichever of these you take."))}</p>` : "") + changing.ways.map((o, i) => `<button type="button" class="tripChangeWay" data-trip-change="${i}">` +
          `<b>${esc(o.walkOnly ? I18n.t("trip.walkRest", "Walk the rest of the way") : ridesText(o))}</b><span>~${o.minutes} min${esc(byClock(o))}. ${esc(firstStep(o))}.</span></button>`).join("")
        : `<p>${esc(changing.failed ? I18n.t("trip.changeFailed", "Couldn't find the ways on just now.") : I18n.t("trip.changeNone", "No other way on by bus or train is running from there now."))}</p>`;
    // After the ways by bus and train: all the way by car, and by bike with one set.
    const foot = (mode, all, from) => changing.ways != null && changing[mode] != null
      ? `<button type="button" class="tripChangeWay" data-trip-change="${mode}"><b>${esc(all)}</b>` +
        `<span>~${Math.max(1, Math.round(changing[mode]))} min${esc(byClock({ minutes: Math.max(1, Math.round(changing[mode])) }))}. ${esc(from)}.</span></button>` : "";
    const feet = foot("drive", I18n.t("trip.driveAllWay", "Drive all the way"), I18n.t("trip.driveFrom", "Drive from {stop}", { stop: changing.from.label })) +
      (LS.getBike() ? foot("cycle", I18n.t("trip.cycleAllWay", "Cycle all the way"), I18n.t("trip.cycleFrom", "Cycle from {stop}", { stop: changing.from.label })) : "");
    box.innerHTML = head + body + feet +
      `<div class="tripChangeActions"><button type="button" class="iconBtn" data-trip-change="all">${esc(I18n.t("trip.seeAllWays", "See all ways"))}</button>` +
      `<button type="button" class="iconBtn" data-trip-change="cancel">${esc(I18n.t("common.cancel", "Cancel"))}</button></div>`;
  }

  // Navigate's Bus and train, from `from` to the trip's end, for every way.
  function seeAllWays(from, to) {
    if (!from || typeof openNav !== "function") return;
    try {
      localStorage.setItem("sgbus_nav_mode", "all");
    } catch {}
    openNav(from, to, { focus: false });
  }

  // The server said it while the app was in the background (sw.js, or the app's push through
  // js/alerts.js): shown on the bar, and not said again. If the page hasn't, and you're still
  // waiting, it's shown as a notification here too, as a push to an app in front isn't.
  function readiedElsewhere({ tripId, leg, text }, show = false) {
    if (!trip || tripId !== trip.tripId || trip.readied?.[leg]) return;
    const waiting = leg === trip.leg && waitingForBus();
    trip.readied[leg] = true;
    if (waiting) {
      trip.boardText = text;
      if (show) notify({ title: I18n.t("trip.getReady", "Get ready to board"), body: text, tag: "board", vibrate: BOARD_VIBRATION, channel: "board" });
      flash();
    }
    save();
    render();
  }

  // A notification, wherever the site is: in the Android app, through the app (on `channel`,
  // if this build has it); in the desktop app, through it; otherwise from the service worker.
  function notify({ title, body, tag, vibrate, channel }) {
    if (window.AppBridge?.native) {
      if (AppBridge.has("notify")) {
        // Every 2.0 build has alerts and get_off; board came in 2.0.4.
        const ch = channel === "board" && !AppBridge.has("board") ? "alerts" : channel;
        AppBridge.notify({ channel: ch, tag, title, body, url: "/" });
      }
      return;
    }
    if (window.sgbusDesktop?.notify) {
      window.sgbusDesktop.notify({ title, body });
      return;
    }
    navigator.serviceWorker?.ready
      .then((reg) => {
        if (Notification.permission !== "granted") return;
        return reg.showNotification(title, {
          body,
          tag,
          renotify: true,
          requireInteraction: true,
          vibrate,
          icon: "/sgbusicon1.png",
          badge: "/sgbusnotificon.png",
          data: { url: "/", kind: tag },
        });
      })
      .catch(() => {});
  }

  function flash() {
    const bar = $("#tripBar");
    bar.classList.add("alerting");
    setTimeout(() => bar.classList.remove("alerting"), 8000);
  }

  // On to the next part, by itself or by hand (Next). Where you'd got to on this one is kept,
  // for Back. `by` is what moved it on, for Your trips: "fix", "clock" (no recent good fix:
  // it's when the plan has you there, not when you were) or "hand"; by default the clock
  // when the fixes are stale, else a fix.
  function nextLeg(byHand = false, by = null) {
    by = byHand ? "hand" : by || (stale() ? "clock" : "fix");
    endLegTime(by);
    (trip.left ??= [])[trip.leg] = {
      at: trip.at, pos: trip.pos || 0, anchor: trip.anchor || null, boarded: Boolean(trip.boarded), legStartedAt: trip.legStartedAt,
    };
    if (byHand) handMoved();
    trip.leg += 1;
    trip.times[trip.leg] = { start: Date.now(), ...(by !== "fix" && { startBy: by }) };
    delete trip.nearEnd;
    trip.at = 0;
    trip.pos = 0;
    trip.anchor = null;
    trip.boarded = false;
    trip.moves = [];
    trip.busTrack = null;
    busAt = 0;
    trip.alertText = null;
    trip.boardText = null;
    trip.legStartedAt = Date.now();
    shown = null;
    save();
    sync();
    record();
    boardCheckedAt = 0;
    watchBoard();
  }

  // Back to the part before, by hand: it's on again where you'd got to on it, or from its start
  // if you'd finished it (the move on was wrong, so you hadn't), and your location takes it from
  // there. Its alert, if you're back before its stop, and every alert and Get ready to board
  // after it, can go off again.
  function prevLeg() {
    if (!trip || trip.leg === 0) return;
    const from = trip.leg;
    trip.times[from] = {};
    trip.leg -= 1;
    // Back on a ride judged not taken (moved on from too soon): it can be taken yet.
    const seen = trip.seen?.[trip.leg];
    if (seen && !seen.ok) seen.judged = false;
    const leg = trip.legs[trip.leg];
    const last = leg.points.length - 1;
    const was = trip.left?.[trip.leg];
    const t = trip.times[trip.leg] || (trip.times[trip.leg] = { start: Date.now() });
    delete t.end;
    delete t.endBy;
    if (was && was.at < last) {
      Object.assign(trip, { at: was.at, pos: was.pos, anchor: was.anchor, boarded: was.boarded, legStartedAt: was.legStartedAt });
    } else {
      Object.assign(trip, { at: 0, pos: 0, anchor: null, boarded: false, legStartedAt: Date.now() });
      delete t.board;
      delete t.gps;
    }
    if (trip.left) trip.left.length = trip.leg;
    trip.moves = [];
    trip.busTrack = null;
    busAt = 0;
    trip.onLegAt = 0;
    delete trip.nearEnd;
    trip.alertText = null;
    trip.boardText = null;
    trip.arrived = false;
    clearTimeout(arrivedTimer);
    arrivedTimer = null;
    for (let i = trip.leg; i < trip.legs.length; i++) {
      if (i > trip.leg || trip.at < last - ALERT_STOPS) trip.alerted[i] = false;
      if (i > trip.leg || trip.at < last - NOW_STOPS) {
        nowAlerted()[i] = false;
        unpast(i);
      }
      if (i > trip.leg || !trip.boarded) trip.readied[i] = false;
    }
    handMoved();
    shown = null;
    save();
    sync();
    record();
    boardCheckedAt = 0;
    watchBoard();
  }

  // Moved by hand: the server's told so its place doesn't win (sync), and an answer to a sync
  // sent before it is ignored (adopt).
  let handMoves = 0;
  function handMoved() {
    handMoves += 1;
    trip.movedAt = Date.now();
  }

  // ---------- Your trips (js/history.js) ----------

  // The leg on now has ended, if it hadn't: changed from, arrived at, or the trip ended on it.
  // `by` (nextLeg) is kept on it unless it was a fix, so Your trips knows a time the clock set.
  function endLegTime(by = null) {
    const t = trip.times?.[trip.leg];
    if (t && !t.end) {
      t.end = Date.now();
      if (by && by !== "fix") t.endBy = by;
    }
    // The ride's judged: kept by line or bus if it was really taken (js/rides.js).
    try { window.RideCheck?.done(trip, trip.leg); } catch (err) { console.warn("couldn't judge the ride:", err); }
  }

  // The trip as it stands, for Your trips to keep. It works out the rides taken and their
  // times itself, so nothing here has to.
  function record() {
    if (!trip || !window.TripHistory) return;
    const { tripId, title, from, to, walkBefore, startedAt, legs, times, leg, at, pos, boarded, arrived, noLocation } = trip;
    try {
      window.TripHistory.record({ tripId, title, from, to, walkBefore, startedAt, legs, times, leg, at, pos, boarded, arrived, noLocation });
    } catch (err) {
      console.warn("couldn't keep the trip in Your trips:", err);
    }
  }

  // Whether a good fix at `along` (stops along the leg) shows you've left the stop before the
  // last for sure (PAST_SHARE, PAST_M).
  function surePast(leg, here, along, accuracy) {
    const last = leg.points.length - 1;
    if (last < 1 || accuracy > GOOD_FIX_M) return false;
    const stop = last - NOW_STOPS;
    return along >= stop + PAST_SHARE && metres(here, leg.points[Math.max(0, stop)]) > accuracy + PAST_M;
  }

  // Not past the stop before the last on ride i after all: moved back, or a new place.
  function unpast(i) {
    if (trip.past === i) trip.past = null;
  }

  // The ride on now, the last before the trip's end or a walk to it, reads as at its last stop
  // (the clock, or a fix a stop or two short), but the location, which saw you board, hasn't yet
  // seen you there: the trip doesn't end or move on yet, so the ride isn't cut off while you're
  // still on the bus (js/rides.js, holdEnd). With no location, the clock's word stands.
  function endHeld(leg) {
    if (isWalk(leg) || clockOnly()) return false;
    const next = trip.legs[trip.leg + 1];
    if (next && !isWalk(next)) return false;
    return Boolean(window.RideCheck?.holdEnd(leg, trip.seen?.[trip.leg], Date.now() - (trip.legStartedAt || Date.now())));
  }

  function stopsLeft() {
    const leg = trip.legs[trip.leg];
    return Math.max(0, leg.points.length - 1 - trip.at);
  }

  function check() {
    const left = stopsLeft();
    const leg = trip.legs[trip.leg];
    const next = trip.legs[trip.leg + 1];
    // The last call, once you're on board: it stands for the Get Off Alert too, if that's not
    // been given, so a short ride doesn't buzz twice at once.
    if (!isWalk(leg) && trip.past === trip.leg && underWay(leg) && !nowAlerted()[trip.leg]) {
      nowAlerted()[trip.leg] = true;
      trip.alerted[trip.leg] = true;
      if (enabled()) lastCallNow(left);
    } else if (!isWalk(leg) && left <= ALERT_STOPS && !trip.alerted[trip.leg]) {
      trip.alerted[trip.leg] = true;
      if (enabled()) alertNow(left);
    }
    speakProgress();
    // At the end of a walk, or off a ride with a walk next: on to the next leg. And from one
    // train line to the next at an interchange, where underground nothing but the clock can say
    // you've changed: otherwise the first line's ride ran on through the change and the next.
    // And with no location, or only approximate location, where no fix will come to say so.
    if (left === 0 && next && !(isWalk(next) && endHeld(leg)) && (isWalk(leg) || isWalk(next) || (leg.kind === "train" && next.kind === "train") || clockOnly())) {
      nextLeg();
      render();
      return;
    }
    // At the last stop of the last leg: the trip's done, once the location has seen you there.
    if (left === 0 && trip.leg === trip.legs.length - 1 && !endHeld(leg)) {
      if (!trip.arrived) {
        trip.arrived = true;
        endLegTime(stale() && underWay(leg) ? "clock" : null);
        save();
        record();
        // Its uwuCoins (js/coins.js), and its feats: back where it started, over three hours,
        // the old railway (js/eggs.js).
        try { window.Coins?.tripDone(trip); } catch (err) { console.warn("couldn't count the coins:", err); }
        try { window.Eggs?.tripDone(trip); } catch (err) { console.warn("couldn't look for feats:", err); }
        // "END" in Morse code, with the trip's summary and its coins, unless the server already
        // said so while the page was away.
        if (enabled() && !trip.endAlerted) endAlert();
        trip.endAlerted = true;
        save();
      }
      render(I18n.t("trip.arrived", "You've arrived."));
      arrivedTimer ??= setTimeout(() => {
        arrivedTimer = null;
        stop();
      }, 60 * 1000);
      return;
    }
    soon();
  }

  // The trip's over, arrived or not: the leg on now ended and judged, and the trip kept in Your
  // trips. Ended by hand once off at the last ride's stop, that's arriving, coins and all;
  // ended sooner, it earns for the rides so far (js/coins.js, tripPart).
  function settle() {
    endLegTime();
    if (!trip.arrived) {
      if (offLastRide()) arriveByHand();
      else {
        try { window.Coins?.tripPart(trip); } catch (err) { console.warn("couldn't count the coins:", err); }
      }
    }
    record();
  }

  // Whether you've got off at the last ride's stop: the trip's on that ride or past it, and the
  // location saw you reach its end (js/rides.js, END_M). A ride skipped through with Next never
  // was. In step with the app's offLastRide (features/trips/trip.dart) and the bot's _arrived
  // (telegram-bot/src/bot_trips.py).
  function offLastRide() {
    const last = trip.legs.findLastIndex((l) => l.kind === "bus" || l.kind === "train");
    return last !== -1 && trip.leg >= last && trip.seen?.[last]?.endAt != null;
  }

  // End trip tapped once you'd got off at the last stop (offLastRide): the trip counts as got
  // there, as if you'd walked the rest. Your trips keeps it as arrived, and it earns its coins
  // and feats. No "END" in Morse code: you ended it yourself.
  function arriveByHand() {
    trip.arrived = true;
    try { window.Coins?.tripDone(trip); } catch (err) { console.warn("couldn't count the coins:", err); }
    try { window.Eggs?.tripDone(trip); } catch (err) { console.warn("couldn't look for feats:", err); }
  }

  // The bar and the saved trip brought up to date, at most every REDRAW_MS: fixes come many
  // times a second.
  let soonTimer = null;
  let soonAt = 0;
  function soon() {
    if (soonTimer) return;
    soonTimer = setTimeout(() => {
      soonTimer = null;
      soonAt = Date.now();
      if (!trip) return;
      save();
      render();
    }, Math.max(0, soonAt + REDRAW_MS - Date.now()));
  }

  // ---------- the alert ----------

  function alertNow(left) {
    const leg = trip.legs[trip.leg];
    const last = !ridesAfter();
    const text = left === 0
      ? I18n.t("trip.getOffNow", "Get off now at {stop}.", { stop: leg.to })
      : left === 1
        ? (last ? I18n.t("trip.getOffOne", "Get off in 1 stop, at {stop}.", { stop: leg.to }) : I18n.t("trip.getOffOneChange", "Get off in 1 stop, at {stop}, to change.", { stop: leg.to }))
        : (last ? I18n.t("trip.getOffMany", "Get off in {n} stops, at {stop}.", { n: left, stop: leg.to }) : I18n.t("trip.getOffManyChange", "Get off in {n} stops, at {stop}, to change.", { n: left, stop: leg.to }));

    soundAlert(text);
    said();
    flash();
    // The bar keeps saying so until you pass another stop, rather than until the next
    // redraw, which comes straight after this.
    trip.alertText = text;
    trip.alertLeft = left;
    render(text);
    sync();
  }

  // The alert's buzz, beeps and notification. In the app, its own notification, which sounds
  // over the lock screen even with the page in the background; with Settings' earphones only
  // (js/reminders.js), the app plays the beeps itself, in the earphones if they're in, and
  // never out loud (TripPlugin.alert's quiet).
  function soundAlert(text) {
    const quiet = nativeSubs && Boolean(window.Reminders?.earphonesOnly());
    if (navigator.vibrate) navigator.vibrate(VIBRATION);
    if (!quiet) beep();
    if (nativeSubs) AppBridge.call("Trip", "alert", { title: I18n.t("route.get_off_alert", "Get Off Alert"), body: text, quiet }).catch(() => {});
    else notify({ title: I18n.t("route.get_off_alert", "Get Off Alert"), body: text, tag: "get-off", vibrate: VIBRATION, channel: "get_off" });
    window.Speak?.say(text);
  }

  // Each ride's last call (NOW_STOPS), kept with the trip; a trip saved before it had none.
  function nowAlerted() {
    if (!Array.isArray(trip.nowAlerted) || trip.nowAlerted.length !== trip.legs.length) {
      trip.nowAlerted = trip.legs.map((_, i) => Boolean(trip.nowAlerted?.[i]));
    }
    return trip.nowAlerted;
  }

  // The last call's title and text: on a bus, ring the bell for the next stop; on a train, get
  // off at the next station. Already at the stop (left 0), get off now. The same as
  // lastCallText in api/_push/trip.js.
  function lastCallText(leg, left) {
    const bus = leg.kind === "bus";
    const title = bus ? I18n.t("trip.ringNow", "Ring the bell NOW")
      : left === 0 ? I18n.t("route.get_off_alert", "Get Off Alert") : I18n.t("trip.getOffNext", "Get off at the next station");
    const body = left === 0 ? I18n.t("trip.getOffNow", "Get off now at {stop}.", { stop: leg.to })
      : bus ? I18n.t("trip.nextStop", "Next stop: {stop}.", { stop: leg.to }) : I18n.t("trip.nextStation", "Next station: {stop}.", { stop: leg.to });
    return { title, body };
  }

  function lastCallNow(left) {
    const { title, body } = lastCallText(trip.legs[trip.leg], left);
    const text = `${title}. ${body}`;
    soundLastCall(title, body);
    said();
    flash();
    trip.alertText = text;
    trip.alertLeft = left;
    render(text);
    sync();
  }

  // As soundAlert, buzzing "NOW", on its own channel (get_off_now) in the app.
  function soundLastCall(title, body) {
    const quiet = nativeSubs && Boolean(window.Reminders?.earphonesOnly());
    if (navigator.vibrate) navigator.vibrate(NOW_VIBRATION);
    if (!quiet) beep();
    if (nativeSubs) AppBridge.call("Trip", "alert", { title, body, quiet, kind: "now" }).catch(() => {});
    else notify({ title, body, tag: "get-off", vibrate: NOW_VIBRATION, channel: "get_off_now" });
    window.Speak?.say(`${title}. ${body}`);
  }

  // ---------- spoken stops (js/speak.js) ----------

  // On a ride once you're on board, the next stop said each time you pass one ("Next stop: …";
  // on a train, "Next station: …"), from Settings' Spoken stops. Not with an alert, which is said
  // itself, nor for the last stop, which the alerts cover. In step with the app's speakProgress
  // (trip.dart).
  function speakProgress() {
    const leg = trip.legs[trip.leg];
    const spoke = trip.spoke?.leg === trip.leg ? trip.spoke.at : -1;
    if (isWalk(leg) || !underWay(leg) || trip.at <= spoke) return;
    trip.spoke = { leg: trip.leg, at: trip.at };
    const next = trip.at + 1;
    if (next >= leg.points.length - 1 || stopsLeft() <= ALERT_STOPS || !window.Speak?.on()) return;
    const stop = stopName(leg, next);
    window.Speak.say(leg.kind === "train" ? I18n.t("trip.nextStation", "Next station: {stop}.", { stop }) : I18n.t("trip.nextStop", "Next stop: {stop}.", { stop }), { now: true });
  }

  // An alert's just been said: the stop it's at isn't said again.
  function said() {
    trip.spoke = { leg: trip.leg, at: trip.at };
  }

  // The trip's sums, for its end: what its rides cost by card, roughly, as Navigate has it
  // (js/ways.js, by the fare type in Settings), or null with nothing to pay (walks, shuttles) or
  // no fare known (across the Causeway); and how far it went, rides along their stops and walks
  // straight, each with the fare's allowance for bends (ROAD_FACTOR, TRACK_FACTOR in js/ways.js).
  // The same as tripSums in flutter/lib/features/trips/trip.dart.
  const SUM_ROAD_FACTOR = 1.15;
  const SUM_TRACK_FACTOR = 1.1;
  function tripSums() {
    const across = trip.legs.some((l) => l.kind === "bus" && window.BusNet && [l.board, l.alight].some((c) => c && BusNet.isCheckpoint(c)));
    const way = {
      legs: trip.legs.map((l) => ({
        mode: isWalk(l) ? "walk" : l.kind,
        path: l.points,
        route: l.service || l.route,
        ...(l.shuttle && { campus: l.shuttle }),
        ...(across && { customs: [{}] }),
      })),
    };
    let fare = null;
    try {
      // nav.js's, a top-level function rather than on window.
      const category = typeof busCategory === "function" ? busCategory : null; // eslint-disable-line no-undef
      fare = window.Ways?.fare(way, Ways.getFareType(), category) || null;
    } catch {}
    let m = 0;
    for (const l of trip.legs) {
      let along = 0;
      for (let i = 1; i < (l.points?.length || 0); i++) along += metres(l.points[i - 1], l.points[i]);
      m += along * (l.kind === "train" ? SUM_TRACK_FACTOR : SUM_ROAD_FACTOR);
    }
    return { cents: fare?.cents ?? null, metres: Math.round(m) };
  }

  // The summary under the trip's end: "About S$1.68 in fares · 12.3 km travelled · 23 uwuCoins
  // earned", each part left out when there's none. `coins` null leaves the coins out.
  function summaryText(coins) {
    const { cents, metres: m } = tripSums();
    const distance = m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m / 10) * 10} m`;
    const fare = cents == null ? null : window.Ways ? Ways.fareText(cents) : `S$${(cents / 100).toFixed(2)}`;
    return [
      fare && I18n.t("trip.endFare", "About {fare} in fares", { fare }),
      m > 0 && I18n.t("trip.endDistance", "{distance} travelled", { distance }),
      coins > 0 && I18n.t("trip.endCoins", "{n} uwuCoins earned", { n: coins }),
    ].filter(Boolean).join(" · ");
  }

  // The coins this trip earned (js/coins.js), while coins are shown: none for a trip with no ride
  // seen on its way.
  function coinsEarned() {
    try {
      if (!window.Coins || !Coins.shown()) return null;
      return Coins.forTrip(trip)?.n || 0;
    } catch {
      return null;
    }
  }

  // The trip's over: "END" in Morse code, and a notification saying so (trip_end in the app),
  // with its summary on a line of its own.
  function endAlert() {
    const title = I18n.t("trip.endTitle", "Trip ended");
    const arrivedAt = I18n.t("trip.arrivedAt", "You've arrived at {to}.", { to: tripEnd()?.label || trip.legs.at(-1)?.to || "" });
    const summary = summaryText(coinsEarned());
    const body = summary ? `${arrivedAt}\n${summary}` : arrivedAt;
    if (navigator.vibrate) navigator.vibrate(END_VIBRATION);
    if (nativeSubs) AppBridge.call("Trip", "alert", { title, body, quiet: false, kind: "end" }).catch(() => {});
    else notify({ title, body, tag: "trip-end", vibrate: END_VIBRATION, channel: "trip_end" });
    window.Speak?.say(arrivedAt, { now: true });
  }

  // The server sent the last call or the end of the trip while the page was away (sw.js): taken
  // as given, so it isn't sounded again.
  function lastCallElsewhere({ tripId, leg, text }, sound = false) {
    if (!trip || tripId !== trip.tripId || nowAlerted()[leg]) return;
    nowAlerted()[leg] = true;
    trip.alerted[leg] = true;
    if (leg === trip.leg) {
      if (sound && enabled()) {
        const { title, body } = lastCallText(trip.legs[leg], Math.min(NOW_STOPS, stopsLeft()));
        soundLastCall(title, body);
      }
      trip.alertText = text;
      trip.alertLeft = stopsLeft();
      flash();
    }
    save();
    render();
  }

  function endedElsewhere({ tripId }, sound = false) {
    if (!trip || tripId !== trip.tripId || trip.endAlerted) return;
    trip.endAlerted = true;
    if (sound && enabled()) endAlert();
    save();
  }

  // The server sent the alert (it follows the bus too, from LTA's live positions): shown on
  // the bar. From sw.js, which has already shown it as a notification, it isn't sounded again;
  // from the app while it's in front (`sound`), where Android shows nothing for a push, it's
  // sounded here as if the page had found it, unless the page already has.
  function alertedElsewhere({ tripId, leg, text }, sound = false) {
    if (!trip || tripId !== trip.tripId || trip.alerted[leg]) return;
    if (leg === trip.leg && wellShort()) return overrule();
    trip.alerted[leg] = true;
    if (leg === trip.leg) {
      if (sound && enabled()) soundAlert(text);
      trip.alertText = text;
      trip.alertLeft = stopsLeft();
      flash();
    }
    save();
    render();
  }

  // Whether a fresh fix has you well short of the Get Off Alert on this part: more than a stop
  // before where it goes off. Then an alert from the server, which follows a bus rather than
  // you, was about the wrong one (one that left the stop before you got there, say), and the
  // app's own place stands.
  function wellShort() {
    const leg = trip.legs[trip.leg];
    return !isWalk(leg) && trip.lastFixAt > 0 && Date.now() - trip.lastFixAt <= FIX_STALE_MS && stopsLeft() > ALERT_STOPS + 1;
  }

  // Turns down the server's alert for this part: it can go off again, and the server hears the
  // app's place stands over the bus it was following (realignedAt, as realign does).
  function overrule() {
    trip.alerted[trip.leg] = false;
    nowAlerted()[trip.leg] = false;
    unpast(trip.leg);
    trip.alertText = null;
    trip.realignedAt = Date.now();
    save();
    render();
    sync();
  }

  // ---------- the server, for while the app is in the background ----------
  // Sent at the start, at each change of leg or alert, and as the app goes into or comes back
  // from the background. The answer says how far the server has got, so a change of leg or an
  // alert it made while the app was away is picked up here.

  const TRIPS_API = "/api/push/trips";
  let pushTo = null; // { deviceId, subscription }, from js/alerts.js
  let syncedAt = 0;
  // While the app has good fixes, the server hears so this often (fixAt), so it leaves the
  // trip to the app and doesn't move it on, or alert, by its clock.
  const LIVE_SYNC_MS = 60 * 1000;
  const following = () => Boolean(trip?.lastFixAt) && Date.now() - trip.lastFixAt <= FIX_STALE_MS;

  // The server's notifications in the app's language: the same words as the app's own.
  function serverWords() {
    const t = (key, en) => I18n.t(key, en);
    return {
      lang: I18n.lang(),
      alertTitle: t("route.get_off_alert", "Get Off Alert"),
      boardTitle: t("trip.getReady", "Get ready to board"),
      getOffNow: t("trip.getOffNow", "Get off now at {stop}."),
      getOffOne: t("trip.getOffOne", "Get off in 1 stop, at {stop}."),
      getOffOneChange: t("trip.getOffOneChange", "Get off in 1 stop, at {stop}, to change."),
      getOffMany: t("trip.getOffMany", "Get off in {n} stops, at {stop}."),
      getOffManyChange: t("trip.getOffManyChange", "Get off in {n} stops, at {stop}, to change."),
      boardArriving: t("trip.boardArriving", "{ride} is arriving at {stop}. Get ready to board."),
      boardOneMin: t("trip.boardOneMin", "{ride} is 1 min away from {stop}. Get ready to board."),
      ringNow: t("trip.ringNow", "Ring the bell NOW"),
      getOffNext: t("trip.getOffNext", "Get off at the next station"),
      nextStop: t("trip.nextStop", "Next stop: {stop}."),
      nextStation: t("trip.nextStation", "Next station: {stop}."),
      endTitle: t("trip.endTitle", "Trip ended"),
      arrivedAt: t("trip.arrivedAt", "You've arrived at {to}."),
      // The trip's fare and distance, worked out here, for the server's end of the trip. Its
      // coins are kept on the phone, so they aren't in it.
      endSummary: trip ? summaryText(null) : "",
    };
  }

  async function sync() {
    if (!trip || !enabled()) return;
    try {
      pushTo ??= await window.Alerts.pushTarget();
    } catch (err) {
      console.warn("get off alert can't subscribe:", err);
    }
    if (!pushTo || !trip) return;
    const body = JSON.stringify({
      tripId: trip.tripId,
      subscription: pushTo.subscription,
      legs: trip.legs.map((l) => ({
        kind: l.kind, to: l.to, points: l.points, minutes: l.minutes || 0, wait: l.wait || 0, service: l.service, alight: l.alight,
        label: l.label, walkAfter: l.walkAfter || 0,
        // For Get ready to board: the stop you get on at, and its name.
        board: l.board, boardName: l.kind === "bus" ? stopName(l, 0).slice(0, 80) : undefined,
      })),
      // A live ETA link, kept updated by the server while the app is in the background.
      share: trip.share || null,
      leg: trip.leg,
      at: trip.at,
      pos: trip.pos || 0,
      legStartedAt: trip.legStartedAt,
      seenAt: trip.lastFixAt || trip.legStartedAt,
      // Where the clock goes on from, and when the trip last moved itself back (realign):
      // the server takes the app's place and alerts over its own after that.
      anchor: trip.anchor || null,
      realignedAt: trip.realignedAt || 0,
      // When you last moved the trip by hand (Back or Next): its place stands over the server's.
      movedAt: trip.movedAt || 0,
      // Whether the clock may move you on: not on a bus until you're on board for sure.
      clockRuns: underWay(trip.legs[trip.leg]),
      // When the app last had a good fix: while that's recent, it's following you itself, and
      // its place stands over the server's clock (api/push/trips/[id].js, api/push/trip-poll.js).
      fixAt: trip.lastFixAt || 0,
      alerted: trip.alerted,
      nowAlerted: nowAlerted(),
      readied: trip.readied,
      // Settings' earphones only, in the app: the server's Get Off Alert goes on the app's
      // quiet channel, which buzzes and never sounds out loud (api/_push/fcm.js).
      quiet: Boolean(window.Reminders?.earphonesOnly()),
      // The alerts' words in the app's language, for the server to fill in (api/_push/trip.js,
      // say): {stop}, {n} and {ride} as here.
      words: serverWords(),
    });
    const moves = handMoves;
    syncedAt = Date.now();
    try {
      const res = await fetch(`${TRIPS_API}/${pushTo.deviceId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        // So the one sent as the app goes into the background still goes. Browsers cap a
        // keepalive body at 64 KB; a trip that long is sent without it.
        keepalive: body.length < 60000,
        body,
      });
      if (!res.ok) throw new Error(`replied ${res.status}`);
      const state = await res.json();
      // Moved by hand since this went: what the server had then is out of date.
      if (moves === handMoves) adopt(state);
    } catch (err) {
      console.warn("get off alert server unavailable:", err);
    }
  }

  function adopt(state) {
    if (!trip || state?.tripId !== trip.tripId) return;
    // An alert the server sent for this part while a fresh fix has you well short of it: turned
    // down, rather than taken as given, which would keep the app's own from going off.
    const wrong = state.leg === trip.leg && state.alerted[trip.leg] && wellShort();
    const ahead = state.leg > trip.leg && following();
    state.alerted.forEach((a, i) => {
      if (a && !(wrong && i === trip.leg) && !(ahead && i >= trip.leg)) trip.alerted[i] = true;
    });
    state.readied?.forEach((r, i) => {
      if (r) trip.readied[i] = true;
    });
    state.nowAlerted?.forEach((a, i) => {
      if (a && !(wrong && i === trip.leg) && !(ahead && i >= trip.leg)) nowAlerted()[i] = true;
    });
    // Moved on by the server's clock while a fresh fix has the app following you itself: the
    // app's place stands, and the server's told so (realignedAt).
    const overruled = ahead;
    if (overruled) trip.realignedAt = Date.now();
    const moved = !overruled && state.leg > trip.leg && state.leg < trip.legs.length;
    if (moved) {
      // The server moved the trip on while the app was away: the leg it left ended about when
      // the next one began, and any it skipped over are taken but untimed.
      const began = state.legStartedAt || Date.now();
      const t = trip.times[trip.leg];
      if (t && !t.end) t.end = began;
      trip.times[state.leg] = { start: began };
      Object.assign(trip, { leg: state.leg, at: 0, pos: 0, anchor: null, boarded: false, moves: [], alertText: null, boardText: null, legStartedAt: began, nearEnd: undefined });
      shown = null;
    }
    save();
    render();
    if (moved) record();
    if (wrong) overrule();
    else if (overruled) sync();
  }

  function unsync() {
    if (pushTo) fetch(`${TRIPS_API}/${pushTo.deviceId}`, { method: "DELETE", keepalive: true }).catch(() => {});
  }

  // Three short beeps, made in the page, so there's nothing to download.
  function beep() {
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      [0, 0.25, 0.5].forEach((at) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.frequency.value = 880;
        gain.gain.setValueAtTime(0.0001, ctx.currentTime + at);
        gain.gain.exponentialRampToValueAtTime(0.3, ctx.currentTime + at + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + at + 0.18);
        osc.connect(gain).connect(ctx.destination);
        osc.start(ctx.currentTime + at);
        osc.stop(ctx.currentTime + at + 0.2);
      });
      setTimeout(() => ctx.close(), 1500);
    } catch {}
  }

  // ---------- sharing a live ETA (js/share.js) ----------

  // How far the trip has got, and when it should get in: the rest of this ride by how far
  // along it is, the wait for the bus if it hasn't come, the walk after it, and every ride
  // after that with its wait and walk. Null with no trip. Keep in step with etaFromTrip in
  // api/_lib/share-links.js, which works it out for the server's copy of the trip.
  // The minutes still to go, as progress counts them: the trip bar and the app's notification
  // say it too (statusText).
  function minutesLeft() {
    return minutesTo(trip.legs.length);
  }

  // The same up to where leg n begins: its stop, before its wait. 0 for the leg you're on.
  function minutesTo(n) {
    if (n <= trip.leg) return 0;
    const leg = trip.legs[trip.leg];
    const last = leg.points.length - 1;
    const pos = target();
    let minutes = rideMinutes(trip.leg, pos) + (leg.walkAfter || 0);
    if (pos < 0.5 && !underWay(leg)) {
      // The bus's live timing at your stop (watchBoard) over the wait planned for it.
      const heard = busHeard?.tripId === trip.tripId && busHeard.leg === trip.leg ? busHeard.at + busHeard.eta : null;
      const due = heard ?? trip.anchor?.t ?? trip.legStartedAt + (leg.wait || 0) * 60000;
      minutes += Math.max(0, due - Date.now()) / 60000;
    }
    for (let i = trip.leg + 1; i < n; i++) {
      const l = trip.legs[i];
      minutes += (l.wait || 0) + rideMinutes(i, 0) + (l.walkAfter || 0);
    }
    return minutes;
  }

  // A ride's minutes from `pos` (a stop index with a fraction) to its end: for a bus whose
  // usual minutes are known, stretch by stretch by the traffic on each (watchTraffic);
  // otherwise its planned minutes, by how far along it you are.
  function rideMinutes(i, pos = 0) {
    const leg = trip.legs[i];
    const last = Math.max(1, leg.points.length - 1);
    const t = trafficHeard[i];
    if (leg.kind !== "bus" || !leg.usual || t?.factors?.length !== last) return (leg.minutes || 0) * (1 - Math.min(pos, last) / last);
    const per = leg.usual / last;
    const from = Math.min(Math.floor(pos), last);
    let m = 0;
    for (let s = from; s < last; s++) m += per * t.factors[s] * (s === from ? 1 - (pos - s) : 1);
    return m;
  }

  // How many minutes the traffic adds to a bus ride from `pos` on, over its usual.
  function trafficExtra(i, pos = 0) {
    const leg = trip.legs[i];
    if (!leg.usual || !trafficHeard[i]) return 0;
    const last = Math.max(1, leg.points.length - 1);
    return rideMinutes(i, pos) - leg.usual * (1 - Math.min(pos, last) / last);
  }

  function progress() {
    if (!trip) return null;
    const leg = trip.legs[trip.leg];
    const last = leg.points.length - 1;
    const pos = target();
    const minutes = minutesLeft();
    const i = Math.min(last, Math.floor(pos));
    const j = Math.min(last, i + 1);
    const f = pos - i;
    const final = trip.legs[trip.legs.length - 1];
    const end = final.points[final.points.length - 1];
    return {
      tripId: trip.tripId,
      to: trip.to || { label: final.to, lat: end[0], lng: end[1] },
      minutesLeft: minutes,
      leg: { label: leg.label, to: leg.to, stopsLeft: stopsLeft(), kind: leg.kind },
      legIndex: trip.leg,
      legCount: trip.legs.length,
      at: [leg.points[i][0] + (leg.points[j][0] - leg.points[i][0]) * f, leg.points[i][1] + (leg.points[j][1] - leg.points[i][1]) * f],
      path: trip.legs.flatMap((l) => l.points),
      // Each train ride's line and stations, so a shared ETA's live map draws it along its
      // track (js/rail-tracks.js).
      trains: trip.legs.map((l, i) => l.kind === "train" && { leg: i, route: l.route || String(l.label || "").split(" ")[0], points: l.points }).filter(Boolean),
      arrived: stopsLeft() === 0 && trip.leg === trip.legs.length - 1,
      // On the ride you're on yet, for your icon on the live map (js/map.js, rideKind).
      boarded: !!trip.boarded,
      share: trip.share || null,
      // Your last good fix, if it's recent: on a shared ETA, where you really are.
      me: trip.me && Date.now() - trip.me.t < 2 * 60 * 1000 ? trip.me : null,
      // The stops from here on, for the timeline on a shared ETA.
      timeline: {
        pos: target(),
        legs: trip.legs.slice(trip.leg).slice(0, 6).map((l) => ({
          kind: l.kind, label: l.label, to: l.to, names: l.points.map((_, i) => stopName(l, i)).slice(0, 80),
        })),
      },
    };
  }

  // The ETA link this trip is shared as, { id, secret, name, to }, or null to stop. Sent to the
  // server with the trip, so it can carry on updating the link in the background.
  function setShare(share) {
    if (!trip) return;
    trip.share = share;
    save();
    sync();
  }

  // ---------- keeping the screen on ----------

  async function keepAwake() {
    // The app follows the trip with the screen off; no need to keep it on.
    if (nativeSubs) return;
    try {
      if ("wakeLock" in navigator && document.visibilityState === "visible") wakeLock = await navigator.wakeLock.request("screen");
    } catch {}
  }

  function releaseAwake() {
    wakeLock?.release().catch(() => {});
    wakeLock = null;
  }

  // ---------- the trip bar ----------

  // The trip bar's line: where you are on this part, or the alert while it stands.
  // Other buses that go straight from a bus leg's stop to where it's left, from the route
  // list (js/network.js): any of them gets you there without a change. Worked out once the
  // routes are in, and kept with the leg.
  function directBuses(leg) {
    if (leg.kind !== "bus" || !leg.service || !leg.board || !leg.alight) return [];
    if (leg.also) return leg.also;
    if (!window.BusNet?.isReady()) return [];
    const own = String(leg.service).toUpperCase();
    leg.also = BusNet.servicesAtStop(leg.board).filter((no) => no.toUpperCase() !== own && BusNet.directions(no).some((dir) => {
      const stops = BusNet.runStops(no, dir);
      const i = stops.indexOf(leg.board);
      return i !== -1 && stops.indexOf(leg.alight, i + 1) !== -1;
    }));
    return leg.also;
  }

  // Which of them call at a stop along the leg on their way from its first stop to its last,
  // for that stop's timings from the timeline: with the leg's own bus, as "21,59".
  function busesAt(leg, code) {
    const also = directBuses(leg).filter((no) => BusNet.directions(no).some((dir) => {
      const stops = BusNet.runStops(no, dir);
      const from = stops.indexOf(leg.board);
      const at = stops.indexOf(code, from);
      return from !== -1 && at !== -1 && stops.indexOf(leg.alight, at) !== -1;
    }));
    return [leg.service, ...also].filter(Boolean).join(",");
  }

  // Your bus's next three times at the stop, for the bar while you wait there (help desk
  // 20261202-SYF3), while the last check is fresh: "255 at Sing Huat Hardware: 1 min, 13 min,
  // 20 min". In step with the app's TripWatch.mineText (trip_watch.dart).
  function mineText(leg) {
    const heard = busHeard?.tripId === trip.tripId && busHeard.leg === trip.leg && Date.now() - busHeard.at < 2 * BOARD_CHECK_MS ? busHeard : null;
    if (!heard) return "";
    const times = (heard.etas || [heard.eta])
      .map((eta) => eta - (Date.now() - heard.at))
      .filter((ms) => ms > BOARD_GONE_MS)
      .map((ms) => (ms <= 60 * 1000 ? I18n.t("trip.arriving", "arriving") : I18n.t("trip.inMin", "{min} min", { min: Math.round(ms / 60000) })));
    if (!times.length) return "";
    return I18n.t("trip.yourBusTimes", "{ride} at {stop}: {times}", { ride: leg.label, stop: stopName(leg, 0), times: times.join(", ") });
  }

  // The direct buses for the bar while you wait at the stop, soonest first, each with its
  // time while the last check is fresh: "Also direct: 51 in 3 min, 63".
  // While Change here's ways are open, the other ways' buses from the stop after it, the same way
  // (waysBuses): "Also 229 in 4 min, 25 arriving", as the app's TripWatch.mineText says them.
  function alsoText(leg) {
    const also = directBuses(leg);
    const others = waysBuses(leg);
    if (!also.length && !others.length) return "";
    const heard = alsoHeard?.leg === trip.leg && Date.now() - alsoHeard.at < 2 * BOARD_CHECK_MS ? alsoHeard : null;
    const left = (no) => {
      const eta = heard?.etas[no];
      return eta == null ? null : eta - (Date.now() - heard.at);
    };
    const timed = (list) => list
      .map((no) => ({ no, ms: left(no) }))
      .filter(({ ms }) => ms == null || ms > BOARD_GONE_MS)
      .sort((a, b) => (a.ms ?? Infinity) - (b.ms ?? Infinity));
    const one = ({ no, ms }) => (ms == null ? no
      : ms <= 60 * 1000 ? I18n.t("nav.alternate_buses.arriving", "{busList} arriving", { busList: no })
      : I18n.t("nav.alternate_buses.in_minutes", "{busList} in {busTime} min", { busList: no, busTime: Math.round(ms / 60000) }));
    const direct = timed(also);
    const ways = timed(others);
    return [
      direct.length ? `${I18n.t("nav.alternate_buses", "Also direct:")} ${direct.map(one).join(", ")}` : "",
      ways.length ? I18n.t("trip.alsoTimes", "Also {buses}", { buses: ways.map(one).join(", ") }) : "",
    ].filter(Boolean).join(". ");
  }

  // The route list, for the stops' codes on the timeline and the direct buses; asked for
  // once a trip, then everything's drawn again with them.
  let routesAsked = false;
  function needRoutes() {
    if (routesAsked || !window.BusNet || BusNet.isReady()) return;
    if (!trip.legs.some((leg) => leg.kind === "bus")) return;
    routesAsked = true;
    BusNet.load()
      .then(() => {
        if (!trip) return;
        builtLeg = null;
        render();
      })
      .catch(() => {});
  }

  // Which way a Circle Line ride goes round the loop (Augy, 2 November 2026): "cw" clockwise or
  // "acw" anticlockwise, as the map has it, north up, by how its stations turn about the loop's
  // middle (CCL_MIDDLE, the average of its stations, data/rail.json); null for any other ride,
  // or one too short to tell.
  const CCL_MIDDLE = [1.3047, 103.8411];
  function loopWay(leg) {
    if (leg?.kind !== "train" || !/^C[CE]/i.test(String(leg.route || leg.label || ""))) return null;
    let turn = 0;
    for (let i = 1; i < leg.points.length; i++) {
      const [y1, x1] = [leg.points[i - 1][0] - CCL_MIDDLE[0], leg.points[i - 1][1] - CCL_MIDDLE[1]];
      const [y2, x2] = [leg.points[i][0] - CCL_MIDDLE[0], leg.points[i][1] - CCL_MIDDLE[1]];
      turn += x1 * y2 - x2 * y1;
    }
    if (Math.abs(turn) < 1e-6) return null;
    return turn > 0 ? "acw" : "cw";
  }
  // A ride's name, with which way round on the Circle Line: "CC Line (clockwise)".
  function rideName(leg) {
    const way = loopWay(leg);
    if (!way) return leg.label;
    return way === "cw" ? I18n.t("trip.rideCw", "{ride} (clockwise)", { ride: leg.label }) : I18n.t("trip.rideAcw", "{ride} (anticlockwise)", { ride: leg.label });
  }
  // The same as a chip, CW or ACW, for the timeline.
  function loopChip(leg) {
    const way = loopWay(leg);
    if (!way) return "";
    const full = way === "cw" ? I18n.t("trip.clockwise", "Clockwise") : I18n.t("trip.anticlockwise", "Anticlockwise");
    const short = way === "cw" ? I18n.t("trip.cwShort", "CW") : I18n.t("trip.acwShort", "ACW");
    return ` <span class="loopWay ${way}" title="${esc(full)}" aria-label="${esc(full)}">${window.icon(way)}${esc(short)}</span>`;
  }

  // What the trip bar and the app's notification say: where you are on this part, and the
  // minutes to the end of the whole trip, which an alert or Get ready to board keeps too.
  function statusText(message) {
    const leg = trip.legs[trip.leg];
    const left = stopsLeft();
    const arrived = left === 0 && trip.leg === trip.legs.length - 1;
    // Not on a walk that's the whole trip, which says its minutes already.
    const togo = arrived || (trip.legs.length === 1 && isWalk(leg)) ? "" : ` · ${I18n.t("trip.minLeft", "~{m} min left", { m: Math.max(1, Math.round(minutesLeft())) })}`;
    if (!message && trip.alertText && trip.alertLeft === left) message = trip.alertText;
    // Get ready to board stands while you're still waiting for the bus.
    if (!message && trip.boardText && trip.readied?.[trip.leg] && leg.kind === "bus" && !trip.boarded && target() < 0.5) message = trip.boardText;
    if (message) return message + togo;
    const m = Math.max(1, Math.round((leg.minutes || 1) * (1 - target())));
    const where = isWalk(leg)
      ? (left === 0
        ? (leg.drive ? I18n.t("trip.driveThere", "Drive to {to}: there", { to: leg.to })
          : leg.cycle ? I18n.t("trip.cycleThere", "Cycle to {to}: there", { to: leg.to }) : I18n.t("trip.walkThere", "Walk to {to}: there", { to: leg.to }))
        : (leg.drive ? I18n.t("trip.driveAbout", "Drive to {to}, about {m} min", { to: leg.to, m })
          : leg.cycle ? I18n.t("trip.cycleAbout", "Cycle to {to}, about {m} min", { to: leg.to, m })
          : I18n.t("trip.walkAbout", "Walk to {to}, about {m} min", { to: leg.to, m })))
      : left === 0 ? I18n.t("trip.atStop", "{ride}: at {to}", { ride: rideName(leg), to: leg.to })
      : left === 1 ? I18n.t("trip.oneStop", "{ride}: 1 stop to {to}", { ride: rideName(leg), to: leg.to })
      : I18n.t("trip.stops", "{ride}: {n} stops to {to}", { ride: rideName(leg), n: left, to: leg.to });
    return where + (trip.legs.length > 1 ? ` · ${I18n.t("trip.part", "part {n} of {of}", { n: trip.leg + 1, of: trip.legs.length })}` : "") + togo;
  }

  // ---------- MyICA, on a trip to a checkpoint ----------

  const ICA_PLAY = "https://play.google.com/store/apps/details?id=sg.gov.ica.mobile.app";
  const ICA_APP_STORE = "https://apps.apple.com/sg/app/myica-mobile/id1584952674";
  const ICA_ANDROID = "intent://open/myica#Intent;scheme=org.uwuapps.sgbus;package=org.uwuapps.sgbus;" +
    `S.browser_fallback_url=${encodeURIComponent(ICA_PLAY)};end`;

  // Where the button goes, or null off a phone.
  function icaLink() {
    const ua = navigator.userAgent;
    // iPadOS asks for desktop sites, so says it's a Mac; a touch screen gives it away.
    if (/iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 0)) return ICA_APP_STORE;
    if (!/Android/i.test(ua)) return null;
    // Only an app that knows MyICA: an older one's OpenAppActivity would do nothing with it.
    return window.AppBridge?.native && AppBridge.has("myica") ? ICA_ANDROID : ICA_PLAY;
  }

  // Whether a trip goes to a checkpoint: gets on or off a ride at one, rides on across the
  // border (where everyone gets off to clear it), or walks or ends there. Not a ride that only
  // passes one, as buses along Woodlands Centre Rd pass the train checkpoint's stop. Worked out
  // once a trip.
  const atCheckpoint = new WeakMap();
  function toCheckpoint(t) {
    if (!atCheckpoint.has(t)) {
      const net = window.BusNet;
      const ends = (l) => [l.points?.[0], l.points?.[l.points.length - 1]];
      atCheckpoint.set(t, !!net && (
        t.legs.some((l) => [l.board, l.alight, l.codes?.[0], l.codes?.[l.codes.length - 1]].some((c) => c && (net.isCheckpoint(c) || net.crossBorder(c)?.abroad)) ||
          (l.codes || []).some((c) => net.crossBorder(c)?.abroad) ||
          ends(l).some(net.nearCheckpoint)) ||
        (!!t.to && net.nearCheckpoint([t.to.lat, t.to.lng]))));
    }
    return atCheckpoint.get(t);
  }

  function renderIca() {
    const btn = $("#tripIca");
    const href = toCheckpoint(trip) ? icaLink() : null;
    btn.hidden = !href;
    if (!href) return;
    btn.href = href;
    // An intent is handed to Android, not opened in a tab. A store page is, so this page and
    // its trip stay put even where the store's own app doesn't take it.
    if (href === ICA_ANDROID) btn.removeAttribute("target");
    else btn.target = "_blank";
    btn.rel = "noopener noreferrer";
  }

  let spokenStatus = "";
  function render(message) {
    if (!trip) return;
    const leg = trip.legs[trip.leg];
    $("#tripTitle").textContent = trip.title;
    const status = statusText(message);
    $("#tripStatus").textContent = status;
    // Said aloud by a screen reader (#tripSay, polite) only when it says something new: a part,
    // a stop or an alert, not each minute counting down (help desk #6).
    const said = message ? `!${status}` : status.replace(/\d+(\.\d+)?\s*(min|m|km)\b/g, "");
    if (said !== spokenStatus) {
      spokenStatus = said;
      $("#tripSay").textContent = status;
    }
    // The app's notification says the same, when it's changed.
    // While asking "On the 228?", it says that instead, with a Not this one button.
    const ask = asking();
    const native = ask ? askText() : status;
    if (nativeSubs && native !== nativeText) {
      nativeText = native;
      AppBridge.call("Trip", "update", { title: trip.title, text: native, ask: ask ? I18n.t("trip.notThisOne", "Not this one") : "", ...nativeLook() }).catch(() => {});
    }
    // "On the 228?": Yes, I'm on it, or Not this one, which has you waiting at the stop again.
    $("#tripAsk").hidden = !ask;
    if (ask) {
      const text = askText();
      if ($("#tripAsk").dataset.text !== text) {
        $("#tripAsk").dataset.text = text;
        $("#tripAsk").innerHTML = `<p>${window.icon("bus")}<span>${esc(text)}</span></p>` +
          `<div class="tripAnother"><button type="button" class="btn tripGo" data-trip-ask="yes">${esc(I18n.t("trip.yesOnIt", "Yes, I'm on it"))}</button>` +
          `<button type="button" class="iconBtn" data-trip-ask="no">${esc(I18n.t("trip.notThisOne", "Not this one"))}</button></div>`;
      }
    } else {
      delete $("#tripAsk").dataset.text;
    }
    needRoutes();
    const notes = [];
    // While you wait at the stop: the other buses that go straight there.
    if (leg.kind === "bus" && !trip.boarded && target() < 0.5) {
      const also = alsoText(leg);
      if (also) notes.push(`${also}.`);
    }
    if (!enabled()) notes.push(I18n.t("trip.alertOff", "Get Off Alert is off in Settings."));
    if (followingBus()) notes.push(I18n.t("trip.followingBus", "Following your bus by its live position."));
    else if (trip.roughOnly && !trip.noLocation) notes.push(I18n.t("trip.roughLocation", "Location approximate: going by the clock. Tap I'm here by the stop you're at."));
    else if (trip.noLocation) notes.push(I18n.t("trip.noLocation", "No location: going by the clock."));
    else if (Date.now() - trip.lastFixAt > FIX_STALE_MS && trip.lastFixAt) notes.push(I18n.t("trip.weakLocation", "Location weak: going by the clock."));
    $("#tripNote").textContent = notes.join(" ");
    $("#tripNote").hidden = !notes.length;
    // Last bus soon, or a stop being skipped, for the rides ahead (watchLastBus), with another way for a lost one.
    const warns = Object.entries(lastHeard).filter(([i, w]) => stillSaid(Number(i), w)).map(([, w]) => w);
    const lost = warns.some(isLost);
    $("#tripWarn").innerHTML = warns.map((w) => `<p class="tripWarnLine">${window.icon("alert")}<span>${esc(w.text)}</span></p>`).join("") +
      (lost && another
        ? `<div class="tripAnother"><p>${esc(anotherText())}</p>` +
          (another.way ? `<button type="button" class="btn tripGo" data-trip-another="switch" title="${esc(another.via ? I18n.t("trip.keepThenGo", "Keep the trip to {stop}, then go this way", { stop: another.from.label }) : I18n.t("trip.goFromHere", "Go this way from where you are"))}">${esc(I18n.t("trip.reroute", "Reroute"))}</button>` : "") +
          (located()
            ? `<button type="button" class="iconBtn" data-trip-another="here">${esc(I18n.t("trip.navFromHere", "Navigate from here"))}</button>`
            : `<button type="button" class="iconBtn" data-trip-another="all">${esc(I18n.t("trip.seeAllWays", "See all ways"))}</button>`) + `</div>`
        : lost ? `<div class="tripAnother"><p>${esc(I18n.t("trip.findingAnother", "Finding another way…"))}</p></div>` : "");
    // The trip changed, by itself (autoSwitch) or by you: what, why, what's next, and Undo.
    const sw = trip.switched;
    if (sw) {
      $("#tripWarn").innerHTML = `<p class="tripSwitched">${window.icon("alert")}<span><b>${esc(sw.title || I18n.t("trip.switched", "Switched to another way."))}</b>${sw.reason ? ` ${esc(sw.reason)}` : ""}${sw.now ? ` ${esc(I18n.t("trip.now", "Now: {now}", { now: sw.now }))}` : ""}</span></p>` +
        `<div class="tripAnother"><button type="button" class="iconBtn" data-trip-switched="undo">${esc(I18n.t("trip.undo", "Undo"))}</button>` +
        `<button type="button" class="iconBtn" data-trip-switched="ok">${esc(I18n.t("trip.ok", "OK"))}</button></div>` + $("#tripWarn").innerHTML;
    }
    $("#tripWarn").hidden = !warns.length && !sw;
    // Your bus's next times while you wait for it; tapped, the stop's timings for it.
    const mine = leg.kind === "bus" && leg.board && !trip.boarded && target() < 0.5 ? mineText(leg) : "";
    $("#tripMine").hidden = !mine;
    if (mine) {
      $("#tripMine").dataset.tlStop = leg.board;
      $("#tripMine").dataset.tlBus = (stopCodes(leg)?.[0] === leg.board ? busesAt(leg, leg.board) : "") || leg.service;
      $("#tripMine").innerHTML = `${window.icon("clock")}<span>${esc(mine)} <u>${esc(I18n.t("trip.timings", "Timings"))}</u></span>`;
    }
    // Traffic on a bus still ahead, and why; tapped, its road on the live map.
    const jam = trafficNote();
    $("#tripTraffic").hidden = !jam;
    if (jam) {
      $("#tripTraffic").dataset.leg = jam.i;
      $("#tripTraffic").innerHTML = `${window.icon("alert")}<span>${esc(jam.text)} <u>${esc(I18n.t("trip.seeOnMap", "See it on the map"))}</u></span>`;
    }
    // A faster way, and why.
    $("#tripFaster").hidden = !faster;
    if (faster) {
      $("#tripFaster").innerHTML = `<p>${window.icon("route")}<span>${esc(fasterText())}</span></p>` +
        `<div class="tripAnother"><button type="button" class="btn tripGo" data-trip-faster="take">${esc(I18n.t("trip.reroute", "Reroute"))}</button>` +
        `<button type="button" class="iconBtn" data-trip-faster="keep">${esc(I18n.t("trip.keepMyWay", "Keep my way"))}</button></div>`;
    }
    renderChange();
    $("#tripPrev").hidden = trip.leg === 0;
    $("#tripNext").hidden = trip.leg >= trip.legs.length - 1;
    renderIca();
    const icon = $("#tripBar [data-icon]");
    icon.setAttribute("data-icon", legIcon(leg));
    $("#tripStrip").innerHTML = tripStrip(leg);
    window.hydrateIcons($("#tripBar"));
    $("#tripBar").classList.remove("hidden");
    document.body.classList.add("on-trip");
    if (expanded && (builtLeg !== trip.leg || builtHere !== hereKey())) buildTimeline();
    else kick();
  }

  // What the timeline's I'm here buttons and ways card were drawn for, to draw it again when it
  // changes: whether they're on, the stop you're at (which has none), and the way shown.
  const hereKey = () => `${offerHere()}/${offerHere() ? Math.floor(target()) : ""}/${waysOpen()}/${trip.way ?? 0}`;

  // ---------- the strip ----------

  // The trip bar's strip (in step with flutter/lib/features/trips/trip_strip.dart): the part
  // you're on as a line from where it starts to where you get off, a dot for each stop or
  // station, filled as you pass them, a ring where you are and a dark dot where you get off;
  // over it, the stops left, the minutes and the distance to there, and an icon for every part
  // of the trip, the one you're on picked out. So where you are is on the bar without opening it.
  const STRIP_MAX_DOTS = 60;
  function tripStrip(leg) {
    const n = Math.max(2, leg.points.length);
    const waiting = !isWalk(leg) && !trip.boarded && target() < 0.5;
    const pos = waiting ? 0 : target();
    const at = Math.min(1, Math.max(0, pos / (n - 1)));
    // Metres left along the part, from where you are.
    let left = 0;
    const i = Math.min(n - 2, Math.floor(pos));
    if (leg.points.length >= 2) {
      left += metres(leg.points[i], leg.points[i + 1]) * (1 - (pos - i));
      for (let k = i + 1; k < n - 1; k++) left += metres(leg.points[k], leg.points[k + 1]);
    }
    const stops = stopsLeft();
    const stats = [
      !isWalk(leg) && (stops === 1 ? I18n.t("trip.chipStop", "1 stop") : I18n.t("trip.chipStops", "{n} stops", { n: stops })),
      I18n.t("trip.chipMin", "{m} min", { m: Math.max(1, Math.round(minutesTo(trip.leg + 1))) }),
      formatDistance(Math.round(left)),
    ].filter(Boolean);
    const colour = nativeLook().color;
    // Drawn in a box 100 wide, stretched to the bar; the dots kept round by drawing them in HTML.
    const x = (share) => `calc(7px + (100% - 14px) * ${share.toFixed(4)})`;
    const dots = !isWalk(leg) && n <= STRIP_MAX_DOTS
      ? Array.from({ length: n - 2 }, (_, k) => {
          const share = (k + 1) / (n - 1);
          return `<i class="sDot${share <= at ? " passed" : ""}" style="left:${x(share)}"></i>`;
        }).join("")
      : "";
    const parts = trip.legs.length > 1 && trip.legs.length <= 8
      ? `<span class="stripParts">${trip.legs.map((l, k) => `<span class="stripPart${k === trip.leg ? " on" : k < trip.leg ? " done" : ""}" data-icon="${legIcon(l)}"></span>`).join(`<span class="stripSep">›</span>`)}</span>`
      : "";
    const names = (leg.names || []).filter(Boolean);
    return `<div class="stripHead"><b>${esc(stats.join("  ·  "))}</b>${parts}</div>` +
      `<div class="stripLine${isWalk(leg) ? " walk" : ""}" style="--strip:${esc(colour)}">` +
      `<i class="sTrack"></i><i class="sDone" style="width:calc((100% - 14px) * ${at.toFixed(4)})"></i>${dots}` +
      `<i class="sEnd sStart" style="left:${x(0)}"></i><i class="sEnd sOff" style="left:${x(1)}"></i><i class="sYou" style="left:${x(at)}"></i></div>` +
      `<div class="stripNames"><span>${esc(names[0] || "")}</span><b>${esc(leg.to || "")}</b></div>`;
  }

  // ---------- the timeline ----------

  // A ride by bike or car has Navigate's Cycle there icon, the way's, not a walker.
  const legIcon = (leg) => (leg.kind === "train" ? "train" : !isWalk(leg) ? "bus" : onFoot(leg) ? "walk" : "route");

  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

  function stopName(leg, i) {
    const last = leg.points.length - 1;
    return leg.names?.[i] || (i === last ? leg.to : i === 0 ? (isWalk(leg) ? I18n.t("trip.whereSetOff", "Where you set off") : I18n.t("trip.whereGotOn", "Where you got on")) : I18n.t("trip.stopN", "Stop {n}", { n: i + 1 }));
  }

  // A bus leg's stop codes, one per point, for the timeline's buttons: its own, or for a leg
  // without them (a OneMap way, or a trip from before they were sent), worked out from the
  // bus's route (js/network.js) by where it's boarded and left. Null if neither fits.
  function stopCodes(leg) {
    if (leg.kind !== "bus") return null;
    if (leg.codes?.length === leg.points.length) return leg.codes;
    if (!leg.service || !leg.board || !leg.alight || !window.BusNet?.isReady()) return null;
    for (const dir of BusNet.directions(leg.service)) {
      const stops = BusNet.runStops(leg.service, dir);
      const i = stops.indexOf(leg.board);
      const j = i === -1 ? -1 : stops.indexOf(leg.alight, i + 1);
      if (j !== -1 && j - i + 1 === leg.points.length) return (leg.codes = stops.slice(i, j + 1));
    }
    return null;
  }

  // Every leg from this one on, each a column of its stops. Only this leg has the dot.
  function buildTimeline() {
    const box = $("#tripTimeline");
    // Change my way, where there's a ride still ahead to change from, and beside it Back to
    // Navigate, for a trip started there.
    const canChange = trip.legs.some((l, i) => i >= trip.leg && !isWalk(l));
    const change = canChange ? `<button type="button" class="iconBtn" data-tl-change-mode="on">${window.icon("swap")} ${esc(I18n.t("nav.change_current_route", "Change my way"))}</button>` : "";
    const back = trip.origin ? `<button type="button" class="iconBtn" data-tl-origin>${window.icon("navigate")} ${esc(I18n.t("stop.back.nav", "Back to Navigate"))}</button>` : "";
    // Change destination (changeDestination), on every trip.
    const dest = `<button type="button" class="iconBtn" data-tl-dest>${window.icon("pin")} ${esc(I18n.t("trip.changeDest", "Change destination"))}</button>`;
    const mode = canChange && choosingChange
      ? `<p class="tlChangeMode"><span>${esc(I18n.t("trip.tapChangeHere", "Tap Change here by the stop to get off at."))}</span><button type="button" class="iconBtn" data-tl-change-mode="off">${esc(I18n.t("common.cancel", "Cancel"))}</button></p>`
      : `<p class="tlChangeMode">${change}${dest}${back}</p>`;
    // A shuttle bus service on the trip that's ending, at the top (help desk #22): "IKEA's
    // shuttle bus service ends on 31 Dec 2026." From its legs' `shuttle` (js/nav.js,
    // tripFromNav; js/campus.js, endsNotice), so a trip saved and resumed says it too.
    const ending = (window.Campus?.endsNotice?.(trip.legs) || []).map((t) => `<p class="tlEnds">${window.icon("alert")}<span>${esc(t)}</span></p>`).join("");
    // I'm here by each stop of a ride but where the dot is (offerHere, imHere); Change here's ways
    // on, before the part they start at, to pick from by hand (waysCard).
    const here = !choosingChange && offerHere();
    const passed = Math.floor(target());
    const ws = trip.ways;
    const waysAt = ws && (waysOpen() || trip.leg < trip.waysFrom) ? Math.max(trip.leg, trip.waysFrom) : -1;
    box.innerHTML = ending + mode + trip.legs
      .slice(trip.leg)
      .map((leg, k) => {
        const last = leg.points.length - 1;
        const final = trip.leg + k === trip.legs.length - 1;
        const canHere = (i) => here && !isWalk(leg) && !(k === 0 && i === passed) && !(final && i === last);
        const alertAt = last - ALERT_STOPS;
        const codes = stopCodes(leg);
        const also = directBuses(leg);
        // Timings for this bus at its stop, for each bus part, a later one after a change too.
        const board = leg.kind === "bus" && leg.service ? leg.board || codes?.[0] : null;
        const boardBuses = board ? (codes?.[0] === board ? busesAt(leg, board) : "") || leg.service : "";
        const timings = board
          ? `<button type="button" class="iconBtn tlTimes" data-tl-stop="${esc(board)}" data-tl-bus="${esc(boardBuses)}" title="${esc(I18n.t("trip.timingsAt", "Timings for {ride} at {stop}", { ride: leg.label, stop: stopName(leg, 0) }))}">${window.icon("clock")} ${esc(I18n.t("trip.timings", "Timings"))}</button>`
          : "";
        const stops = leg.points
          .map((_, i) => {
            const tag = i === last
              ? `<span class="tlTag">${window.icon("flag")} ${esc(isWalk(leg) ? (final ? I18n.t("trip.tag.arrive", "Arrive") : I18n.t("trip.tag.board", "Board")) : final ? I18n.t("trip.tag.getOff", "Get off") : I18n.t("trip.tag.change", "Change"))}</span>`
              : i === alertAt && alertAt > 0 && enabled() && !canHere(i)
                ? `<span class="tlTag">${window.icon("bell")} ${esc(I18n.t("trip.tag.alert", "Alert"))}</span>`
                : "";
            // A bus stop with its code: a button to its timings for this bus, and the other direct
            // buses that call there (init).
            const code = codes?.[i] || null;
            const buses = code ? busesAt(leg, code) : "";
            const which = buses.includes(",") ? I18n.t("trip.busesList", "buses {list}", { list: buses.split(",").join(", ") }) : leg.label;
            // A station on a train ride, passed or ahead: its card, as a sheet (openStation).
            const name = code
              ? `<button type="button" class="tlName tlGo" data-tl-stop="${esc(code)}" data-tl-bus="${esc(buses)}" title="${esc(I18n.t("trip.timingsHere", "Timings for {which} here", { which }))}">${esc(stopName(leg, i))}</button>`
              : leg.kind === "train"
                ? `<button type="button" class="tlName tlGo" data-tl-station="${trip.leg + k},${i}" aria-haspopup="dialog" title="${esc(I18n.t("trip.stationCard", "{name} station: trains, doors and crowds", { name: stopName(leg, i) }))}">${esc(stopName(leg, i))}</button>`
                : `<span class="tlName">${esc(stopName(leg, i))}</span>`;
            // Change here: a stop still ahead on a ride, to get off at and go on another way, once
            // Change my way's been tapped.
            const ahead = choosingChange && !isWalk(leg) && i > 0 && (k > 0 || i > Math.floor(target()));
            const change = ahead ? `<button type="button" class="tlChange" data-tl-change="${trip.leg + k},${i}" title="${esc(I18n.t("trip.changeHereTitle", "Get off here and go on another way"))}">${esc(I18n.t("trip.changeHere", "Change here"))}</button>` : "";
            const imHere = canHere(i) ? `<button type="button" class="tlChange tlHere" data-tl-here="${trip.leg + k},${i}" aria-label="${esc(I18n.t("trip.imHereAt", "I'm at {stop}", { stop: stopName(leg, i) }))}">${esc(I18n.t("trip.imHere", "I'm here"))}</button>` : "";
            return `<li class="tlStop${i === last ? " end" : ""}"><span class="tlNode"></span>${name}${tag}${change}${imHere}</li>`;
          })
          .join("");
        return (
          (trip.leg + k === waysAt ? waysCard() : "") +
          `<section class="tlLeg${k === 0 ? " current" : ""}">` +
          `<p class="tlHead">${window.icon(legIcon(leg))} ${esc(leg.label)}${loopChip(leg)} <span>${esc(I18n.t("trip.legTo", "to {to}", { to: leg.to }))}</span>${timings}</p>` +
          (also.length ? `<p class="tlAlso">${esc(I18n.t("nav.alternate_buses", "Also direct:"))} ${also.map(esc).join(", ")}</p>` : "") +
          `<ol class="tlStops"><span class="tlTrack"><span class="tlDone"></span></span>${stops}` +
          (k === 0 ? `<span class="tlDot" aria-hidden="true"></span>` : "") +
          `</ol></section>`
        );
      })
      .join("");
    builtLeg = trip.leg;
    builtHere = hereKey();
    shown = null;
    shownStop = null;
    geo = null;
    passedUpTo = null;
    kick();
  }

  // A station of a train ride on the timeline: its card as a sheet over the trip (js/map-card.js,
  // openSheet), which carries on underneath. The station is the nearest to the ride's point, from
  // the rail data Explorer uses. Show on the map opens Explorer there (LiveMap.exploreAt).
  let railStations = null;
  const STATION_NEAR_M = 300;
  async function openStation(j, k) {
    const leg = trip?.legs[j];
    const pt = leg?.points[k];
    if (!pt || leg.kind !== "train" || !window.MapCard?.openSheet) return;
    railStations ??= fetch("/data/rail-stations.json")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("no stations"))))
      .then((d) => d.stations || [])
      .catch(() => { railStations = null; return []; });
    const list = await railStations;
    const best = stationNear(list, pt);
    if (!best) return;
    MapCard.openSheet(
      { kind: "station", name: best.name, codes: best.codes, lat: best.lat, lng: best.lng },
      { onMap: (pick) => { setExpanded(false); window.LiveMap?.exploreAt(pick); }, way: wayAt(list, best, leg.points, k) },
    );
  }

  // The station of `list` nearest point `pt` ([lat, lng]), within STATION_NEAR_M, or null.
  function stationNear(list, pt) {
    const rad = Math.PI / 180;
    const metres = (s) => {
      const dy = (s.lat - pt[0]) * 111320;
      const dx = (s.lng - pt[1]) * 111320 * Math.cos(pt[0] * rad);
      return Math.hypot(dx, dy);
    };
    let best = null;
    let bestM = STATION_NEAR_M;
    for (const s of list) {
      const m = metres(s);
      if (m < bestM) [best, bestM] = [s, m];
    }
    return best;
  }

  // The way a ride (its points) goes through station `here`, its `k`th point: { line, next, prev },
  // the line it shares with the nearest other station after it (or before, at the ride's end) and
  // those stations' names, for the sheet to open on that platform (MapCard's pageFor). Null if
  // there's no telling. In step with the app's TripStationSheet.wayAt and RideWay.between.
  function wayAt(list, here, points, k) {
    const from = (step) => {
      for (let j = k + step; j >= 0 && j < points.length; j += step) {
        const s = stationNear(list, points[j]);
        if (s && s.name !== here.name) return s;
      }
      return null;
    };
    const next = from(1);
    const prev = from(-1);
    const by = next || prev;
    if (!by) return null;
    const lines = (codes) => new Set((codes || []).map((c) => (/^[A-Za-z]+/.exec(c)?.[0] || "").toUpperCase()).filter(Boolean));
    const theirs = lines(by.codes);
    const line = [...lines(here.codes)].find((l) => theirs.has(l));
    return line ? { line, next: next?.name || null, prev: prev?.name || null } : null;
  }

  // Change here's ways on, on the timeline: each way's rides and minutes, the one the trip shows
  // ticked; tapped while still open, the trip shows that one (takeWay). In step with the app's
  // _WaysCard (trip_timeline.dart).
  function waysCard() {
    const ws = trip.ways;
    const open = waysOpen();
    const from = stopName(ws[trip.way][0], 0);
    const rides = (w) => {
      const r = w.filter((l) => !isWalk(l)).map((l) => l.label);
      return r.length ? r.join(" → ") : I18n.t("trip.walkRest", "Walk the rest of the way");
    };
    const mins = (w) => Math.round(w.reduce((m, l) => m + (l.minutes || 0) + (l.wait || 0), 0));
    return `<section class="tlWays"><p class="tlWaysHead"><b>${esc(I18n.t("trip.waysOn", "Ways on from {stop}", { stop: from }))}</b>` +
      `<span>${esc(I18n.t("trip.waysAny", "The trip follows whichever you take. Tap one to show it."))}</span></p>` +
      ws.map((w, i) => `<button type="button" class="tlWay${i === trip.way ? " on" : ""}" data-tl-way="${i}" aria-pressed="${i === trip.way}"${i === trip.way || !open ? " disabled" : ""}>` +
        `${window.icon(i === trip.way ? "check" : "route")}<b>${esc(rides(w))}</b><span>${esc(I18n.t("trip.wayMin", "~{m} min", { m: mins(w) }))}</span></button>`).join("") +
      `</section>`;
  }

  // Where the dot should be: the last fix's place along the leg, or, without a recent good
  // fix, how far the ride should have got by the clock, whichever is further.
  function target() {
    const leg = trip.legs[trip.leg];
    const last = leg.points.length - 1;
    let pos = Math.max(trip.pos || 0, trip.at);
    if (stale() && underWay(leg)) pos = Math.max(pos, clockPos(leg) ?? 0);
    return Math.min(last, pos);
  }

  // Where everything on the current leg's column is, measured once per build (and again if
  // the panel changes width, which rewraps the names), so drawing a frame reads no layout.
  function measure(list) {
    const items = [...list.querySelectorAll(".tlStop")];
    const track = list.querySelector(".tlTrack");
    return {
      list,
      width: list.clientWidth,
      items,
      mids: items.map((el) => el.offsetTop + el.offsetHeight / 2),
      tops: items.map((el) => el.offsetTop),
      dot: list.querySelector(".tlDot"),
      done: list.querySelector(".tlDone"),
      trackTop: track.offsetTop,
      trackHeight: Math.max(1, track.offsetHeight),
    };
  }

  // One frame: eases the dot towards where you are. Says whether it's still moving, so the
  // frames stop once it settles and nothing is redrawn while the dot sits still.
  function draw(now) {
    if (!trip || !expanded) return false;
    const list = $("#tripTimeline .tlLeg.current .tlStops");
    if (!list) return false;
    let remeasured = false;
    if (!geo || geo.list !== list || geo.width !== list.clientWidth) {
      geo = measure(list);
      lastFrame = null;
      remeasured = true;
    }
    const goal = target();
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const before = shown;
    if (shown == null || still) {
      shown = goal;
    } else {
      // The same easing at any frame rate: EASE of the gap per FRAME_MS.
      const dt = lastFrame == null ? FRAME_MS : Math.min(200, now - lastFrame);
      shown += (goal - shown) * (1 - Math.pow(1 - EASE, dt / FRAME_MS));
    }
    lastFrame = now;
    if (Math.abs(goal - shown) < 0.002) shown = goal;
    if (shown === before && !remeasured) return false;

    const { items, mids, tops } = geo;
    const i = Math.min(Math.floor(shown), items.length - 1);
    const y = i >= items.length - 1 ? mids[i] : mids[i] + (shown - i) * (mids[i + 1] - mids[i]);
    geo.dot.style.transform = `translateY(${y}px)`;
    // Scaled rather than resized, so the line grows without a layout each frame.
    geo.done.style.transform = `scaleY(${Math.min(1, Math.max(0, (y - geo.trackTop) / geo.trackHeight))})`;
    const passed = Math.floor(shown + 0.001);
    if (passed !== passedUpTo) {
      items.forEach((el, n) => el.classList.toggle("passed", n <= passed));
      passedUpTo = passed;
    }

    // Keep the stop you're at in view as you pass each one.
    if (shownStop !== i) {
      shownStop = i;
      const box = $("#tripTimeline");
      box.scrollTo({ top: Math.max(0, tops[i] - box.clientHeight / 3), behavior: still ? "auto" : "smooth" });
    }
    return shown !== goal;
  }

  // Starts the frames if they've stopped. Called on each new fix or tick; the slow nudge in
  // setExpanded catches the clock moving the dot on when there's no fix at all.
  function kick() {
    if (frame || !expanded) return;
    frame = requestAnimationFrame(function step(now) {
      frame = draw(now) ? requestAnimationFrame(step) : null;
    });
  }

  // How much of the bottom of the screen the trip bar takes, as --trip-h on the page, so the
  // Edge Tray's column ends above it (style.css) and its last buttons, Settings among them, can
  // be scrolled to rather than sitting under the bar; the page's end likewise. Kept in step as the bar grows or goes.
  function fitTray() {
    const bar = $("#tripBar");
    if (!bar) return;
    const shown = !bar.classList.contains("hidden") && bar.offsetHeight > 0;
    const h = shown ? Math.max(0, window.innerHeight - bar.getBoundingClientRect().top) : 0;
    document.documentElement.style.setProperty("--trip-h", `${Math.round(h)}px`);
  }
  // The phone's keyboard up (help desk #6): typing in a search box or Navigate's ends on a trip,
  // the bar shrinks to its one line, the trip and where you're at, so the page above has the
  // room (style.css, data-keyboard). Up is a text field focused and the screen this much
  // shorter than it is without one: the app's WebView shrinks the window for its keyboard, and
  // Chrome its visual viewport.
  const KEYBOARD_PX = 120;
  let tallest = 0;
  let wide = 0;
  const typingIn = (el) => !!el && (el.isContentEditable || el.tagName === "TEXTAREA" ||
    (el.tagName === "INPUT" && !/^(button|checkbox|radio|range|color|file|submit|reset|image|hidden)$/i.test(el.type || "")));
  function fitKeyboard() {
    const h = window.visualViewport?.height ?? window.innerHeight;
    // A turn of the phone starts the count again.
    if (window.innerWidth !== wide) { wide = window.innerWidth; tallest = 0; }
    const typing = typingIn(document.activeElement);
    if (!typing) tallest = Math.max(tallest, h);
    const up = typing && tallest - h > KEYBOARD_PX;
    if (up === document.documentElement.hasAttribute("data-keyboard")) return;
    document.documentElement.toggleAttribute("data-keyboard", up);
    fitTray();
  }
  window.visualViewport?.addEventListener("resize", fitKeyboard);
  window.addEventListener("resize", fitKeyboard);
  document.addEventListener("focusin", () => setTimeout(fitKeyboard, 0));
  document.addEventListener("focusout", () => setTimeout(fitKeyboard, 0));
  fitKeyboard();

  if ("ResizeObserver" in window) new ResizeObserver(fitTray).observe($("#tripBar"));
  new MutationObserver(fitTray).observe($("#tripBar"), { attributes: true, attributeFilter: ["class"] });
  window.addEventListener("resize", fitTray);

  // Whether Change my way's been tapped, for the timeline's Change here buttons.
  let choosingChange = false;

  function setExpanded(on) {
    expanded = on && !!trip;
    if (!expanded) choosingChange = false;
    $("#tripBar").classList.toggle("expanded", expanded);
    $("#tripToggle").setAttribute("aria-expanded", String(expanded));
    cancelAnimationFrame(frame);
    frame = null;
    clearInterval(nudge);
    nudge = null;
    if (expanded) {
      buildTimeline();
      nudge = setInterval(kick, NUDGE_MS);
    }
  }

  function syncSetting() {
    document.querySelectorAll("[data-getoff]").forEach((btn) => {
      const on = (btn.dataset.getoff === "on") === enabled();
      btn.classList.toggle("active", on);
      btn.setAttribute("aria-pressed", String(on));
    });
  }

  function init() {
    // Anywhere on the bar but its buttons opens or closes the timeline; the title is the
    // button for keyboards and screen readers.
    $("#tripBar .tripBarInner").addEventListener("click", (e) => {
      if (e.target.closest("#tripEnd, #tripPrev, #tripNext, #tripShare, #tripMap, #tripIca")) return;
      setExpanded(!expanded);
    });
    $("#tripEnd").addEventListener("click", () => stop());
    // A stop on the timeline: the timeline closes, and the page goes down to its timings for
    // that bus.
    $("#tripTimeline").addEventListener("click", (e) => {
      const mode = e.target.closest("[data-tl-change-mode]");
      if (mode) {
        choosingChange = mode.dataset.tlChangeMode === "on";
        buildTimeline();
        return;
      }
      if (e.target.closest("[data-tl-dest]")) return changeDestination();
      // Back to Navigate: the timeline closes, as for a stop, and Navigate opens over the page.
      if (e.target.closest("[data-tl-origin]")) {
        if (!trip?.origin || typeof openTripOrigin !== "function") return;
        setExpanded(false);
        return openTripOrigin(trip.origin);
      }
      const here = e.target.closest("[data-tl-here]");
      if (here) {
        const [j, k] = here.dataset.tlHere.split(",").map(Number);
        return imHere(j, k);
      }
      const way = e.target.closest("[data-tl-way]");
      if (way) {
        if (!waysOpen()) return;
        takeWay(Number(way.dataset.tlWay));
        return render();
      }
      const change = e.target.closest("[data-tl-change]");
      if (change) {
        choosingChange = false;
        const [j, k] = change.dataset.tlChange.split(",").map(Number);
        return changeAt(j, k);
      }
      const stn = e.target.closest("[data-tl-station]");
      if (stn) {
        const [j, k] = stn.dataset.tlStation.split(",").map(Number);
        return openStation(j, k);
      }
      const go = e.target.closest("[data-tl-stop]");
      if (!go || typeof window.loadStop !== "function") return;
      setExpanded(false);
      window.loadStop(go.dataset.tlStop, { service: go.dataset.tlBus || null, scroll: true });
    });
    $("#tripMap").addEventListener("click", () => window.LiveMap?.trip());
    // Are you walking? (watchPace): no, by bike or by car; then to ride safely, and on to a bus
    // or train still ahead, or all the way there.
    $("#paceCycle").addEventListener("click", () => paceStep("cycle"));
    $("#paceDrive").addEventListener("click", () => paceStep("drive"));
    // Driving asks whether to use Waze instead first (js/waze.js): Open Waze opens it to where the
    // drive goes and still switches the trip to driving, for the ride after and the alerts.
    const paceGo = (k = null) => {
      const mode = $("#paceAllWay").dataset.mode;
      if (mode !== "drive" || !window.Waze || !trip) return goBy(mode, k);
      const to = k == null ? goal().to : { label: boardName(k), lat: trip.legs[k].points[0][0], lng: trip.legs[k].points[0][1] };
      window.closeModal("paceModal");
      Waze.ask(to).then((c) => { if (c) goBy(mode, k); });
    };
    $("#paceRides").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-pace-ride]");
      if (btn) paceGo(Number(btn.dataset.paceRide));
    });
    $("#paceAllWay").addEventListener("click", () => paceGo());
    $("#tripWarn").addEventListener("click", (e) => {
      const what = e.target.closest("[data-trip-another]")?.dataset.tripAnother;
      if (what === "switch") switchToAnother();
      else if (what === "all") seeAllWays(another?.from, another?.to);
      else if (what === "here" && another && typeof openNavFromHere === "function") openNavFromHere(another.to);
    });
    $("#tripWarn").addEventListener("click", (e) => {
      const what = e.target.closest("[data-trip-switched]")?.dataset.tripSwitched;
      if (what === "undo") undoSwitch();
      else if (what === "ok" && trip) {
        trip.switched = null;
        save();
        render();
      }
    });
    $("#tripAsk").addEventListener("click", (e) => {
      const what = e.target.closest("[data-trip-ask]")?.dataset.tripAsk;
      if (what === "yes") onBoardYes();
      else if (what === "no") notThisOne();
    });
    $("#tripMine").addEventListener("click", () => {
      const go = $("#tripMine").dataset;
      if (!go.tlStop || typeof window.loadStop !== "function") return;
      setExpanded(false);
      window.loadStop(go.tlStop, { service: go.tlBus || null, scroll: true });
    });
    $("#tripTraffic").addEventListener("click", () => {
      const leg = trip?.legs[Number($("#tripTraffic").dataset.leg)];
      if (leg) window.LiveMap?.traffic({ points: leg.points, names: leg.names, title: I18n.t("trip.rideTo", "{ride} to {to}", { ride: leg.label, to: leg.to }) });
    });
    $("#tripFaster").addEventListener("click", (e) => {
      const what = e.target.closest("[data-trip-faster]")?.dataset.tripFaster;
      if (what === "take") takeFaster();
      else if (what === "keep" && faster) {
        fasterKept = { at: Date.now(), saves: faster.saves };
        faster = null;
        render();
      }
    });
    $("#tripChange").addEventListener("click", (e) => {
      const what = e.target.closest("[data-trip-change]")?.dataset.tripChange;
      if (what == null) return;
      if (what === "all") seeAllWays(changing?.from, changing?.to);
      else if (what === "cancel") changing = null;
      else if (what === "drive" || what === "cycle") return takeChangeFoot(what);
      else return takeChange(Number(what));
      if (what === "cancel") render();
    });
    $("#tripNext").addEventListener("click", () => {
      if (!trip || trip.leg >= trip.legs.length - 1) return;
      nextLeg(true);
      render();
    });
    $("#tripPrev").addEventListener("click", () => {
      if (!trip) return;
      prevLeg();
      render();
    });
    // The stop marked for the alert goes or comes back with the setting.
    document.querySelectorAll("[data-getoff]").forEach((btn) =>
      btn.addEventListener("click", () => expanded && buildTimeline())
    );
    document.querySelectorAll("[data-getoff]").forEach((btn) =>
      btn.addEventListener("click", () => {
        setEnabled(btn.dataset.getoff === "on");
        syncSetting();
        render();
        if (enabled()) sync();
        else unsync();
      })
    );
    syncSetting();
    // The wake lock goes when the page is hidden; take it back on return. Either way the
    // server hears: going, how far you'd got; back, what it did meanwhile.
    document.addEventListener("visibilitychange", () => {
      if (!trip) return;
      if (document.visibilityState === "visible") {
        keepAwake();
        onTick();
      }
      sync();
    });
    // Newer words in (js/i18n.js): the bar and timeline drawn again in them.
    window.addEventListener("i18n:updated", () => {
      if (!trip) return;
      builtLeg = null;
      render();
    });
    navigator.serviceWorker?.addEventListener("message", (event) => {
      if (event.data?.type === "get-off") alertedElsewhere(event.data);
      if (event.data?.type === "get-off-now") lastCallElsewhere(event.data);
      if (event.data?.type === "trip-end") endedElsewhere(event.data);
      if (event.data?.type === "board") readiedElsewhere(event.data);
    });
    // The same from the server through the app (js/alerts.js), while it's in front, where
    // Android leaves the push for the app to show.
    window.addEventListener("push:get-off", (e) => alertedElsewhere(e.detail, true));
    window.addEventListener("push:get-off-now", (e) => lastCallElsewhere(e.detail, true));
    window.addEventListener("push:trip-end", (e) => endedElsewhere(e.detail, true));
    window.addEventListener("push:board", (e) => readiedElsewhere(e.detail, true));
    // A reload mid-trip carries on, and so does opening again after the app was closed.
    try {
      const saved = JSON.parse(sessionStorage.getItem(SAVED_KEY) || "null");
      if (saved?.legs?.length) return resume(saved);
      const kept = JSON.parse(localStorage.getItem(KEPT_KEY) || "null");
      if (!kept?.trip?.legs?.length) return;
      if (!(Date.now() - kept.at < KEPT_FOR_MS)) return forget(kept.trip.tripId);
      // Another tab still running it keeps it to itself.
      if (!navigator.locks) return resume(kept.trip);
      navigator.locks.query()
        .then((state) => { if (!trip && !state.held?.some((l) => l.name === LOCK)) resume(kept.trip); })
        .catch(() => {});
    } catch {}
  }

  function resume(saved) {
    trip = saved;
    trip.tripId ??= crypto.randomUUID();
    // A trip saved by a version from before Your trips.
    trip.times ??= trip.legs.map((_, i) => (i === trip.leg ? { start: trip.legStartedAt } : {}));
    trip.startedAt ??= trip.legStartedAt;
    // And from before Get ready to board.
    trip.readied ??= trip.legs.map(() => false);
    // And from before the roads.
    trip.roads ??= trip.legs.map(() => null);
    save();
    // For its shared ETA, which may have looked for it before it was back (js/share.js).
    window.dispatchEvent(new CustomEvent("trip:resume", { detail: { tripId: trip.tripId } }));
    if (window.AppBridge?.native) AppBridge.ready(5000).then(() => trip && run());
    else run();
  }

  window.Trip = {
    start, okToStart, changeTo, stop, enabled, active: () => Boolean(trip), progress, setShare,
    // For the live map (js/map.js).
    legs: () => trip?.legs || null,
    title: () => trip?.title || null,
    status: () => (trip ? statusText() : null),
    // Leg i's road (fetchRoads), { path, stops, cum }: null till it's in, false if there's none.
    road: (i) => trip?.roads?.[i] ?? null,
    // The stop where the trip next gets off a bus, for the route list's "Get off here"
    // (script.js): the bus ride you're on, or the next one ahead. Null when there's none.
    // In step with getOffStop in flutter/lib/features/trips/trip.dart and get_off_stop in
    // telegram-bot/src/bot_trips.py.
    getOff: () => {
      if (!trip || trip.arrived) return null;
      const leg = trip.legs.find((l, i) => i >= trip.leg && l.kind === "bus" && (l.alight || l.codes?.length));
      return leg ? { code: String(leg.alight || leg.codes[leg.codes.length - 1]), service: leg.service || null } : null;
    },
  };
  init();
})();
