// Navigate: from any place to any other by bus and train, the site's version of the bot's /nav.
// The journeys come from /api/nav (api/_nav/), which keeps the best for every mix of buses and
// trains; the ends come from /api/places. Bus legs get live timings here, from
// /api/bus-arrivals, and any journey can be started as a trip for the Get Off Alert
// (js/trip.js). Offline, the same router plans on the phone (planOnPhone), and the ends come
// from the stations and stops it keeps (placesOnPhone).
// Loaded before script.js and uses its helpers ($, LS, loadStop, ...), so nothing here runs
// until script.js calls initNav().

// walksOpen: the walks of the open way whose Directions have been opened into map apps.
// doorsOpen: the train rides of the open way whose doors panel is opened (doorsPanel), by leg.
// when: the time picked (js/when.js), null for Leave now.
// pickWay: a shared way to open once the ways are in (openNavAt).
// via: one stop on the way, a place like either end, or null; viaOpen: its box shown, not yet
// set (Add a stop).
const nav = { forTrip: false, from: null, to: null, via: null, viaOpen: false, options: [], option: null, onemap: false, when: null, whenPicker: null, token: 0, walksOpen: new Set(), doorsOpen: new Set(), walksFor: null, pickWay: null, plannedAt: 0, wayGone: false };

// Ways planned to leave now are planned again once they're this old and Navigate's shown
// (bug report 20261113-M8K5: a way from the morning, with a 96A long gone for the day, still
// open in the afternoon). The same as NavState.staleMs in the Android app.
const NAV_STALE_MS = 10 * 60000;
const navStale = () => !nav.when && nav.plannedAt > 0 && Date.now() - nav.plannedAt > NAV_STALE_MS;

// Plans again if the ways on show are stale, keeping the way open if it's still one of them,
// and saying so over the list if it isn't.
async function freshenNav() {
  if (!navStale() || !nav.from || !nav.to) return false;
  const was = nav.option ? wayKey(nav.option) : null;
  nav.pickWay = was;
  await runNav();
  if (was && !nav.option && nav.options.length) {
    nav.wayGone = true;
    renderNav();
  }
  return true;
}

// The first bus of a way that won't be running by the time you'd reach its stop, setting off at
// `leaveMs`, by LTA's first and last bus there that day (When.busRunsAt), with its last bus
// there today: { route, stop, last }; null if every bus runs then, or the routes aren't loaded.
function wayStopped(o, leaveMs) {
  if (!window.BusNet?.isReady()) return null;
  let t = 0;
  for (const l of o.legs || []) {
    const code = l.from?.code;
    if (l.mode === 'bus' && !l.campus && code) {
      const times = BusNet.timesAt(String(l.route), code);
      if (times && !When.busRunsAt(times, leaveMs + t * 60000)) {
        const last = BusNet.firstLast(String(l.route), code)?.last;
        return { route: String(l.route), stop: l.from.name || code, last: last && last !== '-' ? last : null };
      }
    }
    t += (l.wait || 0) + (l.minutes || 0);
  }
  return null;
}

function wayStoppedText(s) {
  return s.last
    ? I18n.t('nav.wayStopped', '{no} has finished for today: the last one from {stop} was at {time}. Pick another way from All ways.', { no: s.route, stop: s.stop, time: s.last })
    : I18n.t('nav.wayNotRunning', '{no} isn’t running when you’d reach {stop}. Pick another way from All ways.', { no: s.route, stop: s.stop });
}

const NAV_PLACES_DELAY_MS = 300;
// A Google Maps link, which /api/places reads for the one place it points at (api/_lib/gmaps.js).
const MAPS_LINK_RE = /maps\.app\.goo\.gl\/|goo\.gl\/maps\/|google\.[a-z]{2,3}(?:\.[a-z]{2})?\/maps|maps\.google\./i;

function initNav() {
  // Back to the tab with Navigate open, leave-now ways planned a while ago are planned again.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && !$('#navSection').hidden) freshenNav();
  });
  for (const field of ['from', 'to']) {
    const id = field === 'from' ? 'navFrom' : 'navTo';
    attachPlaceSearch($(`#${id}`), $(`#${id}Ac`), (place) => setNavEnd(field, place), {
      recents: true,
      calendar: true,
      onSaved: (item) => (item.kind === 'event' ? navToEvent(field, item) : setNavEnd(field, { label: item.place.name, lat: item.place.lat, lng: item.place.lng })),
    });
  }
  // A stop on the way (Add a stop): searched as the ends are, calendar events too.
  attachPlaceSearch($('#navVia'), $('#navViaAc'), (place) => setNavEnd('via', place), {
    recents: true,
    calendar: true,
    onSaved: (item) => (item.kind === 'event' ? navToEvent('via', item) : setNavEnd('via', { label: item.place.name, lat: item.place.lat, lng: item.place.lng })),
  });
  $('#navAddStop').addEventListener('click', () => {
    nav.viaOpen = true;
    showEnds();
    $('#navVia').focus({ preventScroll: true });
  });
  $('#navViaRemove').addEventListener('click', () => {
    const had = !!nav.via;
    nav.via = null;
    nav.viaOpen = false;
    nav.option = null;
    showEnds();
    if (had) runNav();
  });
  initSavedPlaces();
  nav.whenPicker = When.picker($('#navWhen'), (when) => {
    nav.when = when;
    nav.option = null;
    runNav();
  });

  // The Edge Tray's Navigate opens it on the tab last picked, Bus and train or Bus only (the
  // route planner, js/planner.js), and closes whichever is open.
  $('#navBtn').addEventListener('click', () => {
    if (!$('#navSection').hidden) closeNav();
    else if (!$('#plannerSection').hidden) closePlanner();
    else if (lastNavMode() === 'bus') openPlanner();
    else openNav();
  });
  for (const id of ['#navSection', '#plannerSection']) {
    $(id).querySelector('.navModes').addEventListener('click', (e) => {
      const tab = e.target.closest('[data-nav-mode]');
      if (tab) switchNavMode(tab.dataset.navMode);
    });
  }
  $('#navClose').addEventListener('click', closeNav);
  wirePanel('navSection', closeNav);
  // The stop stays where it is, between the two.
  $('#navSwap').addEventListener('click', () => {
    [nav.from, nav.to] = [nav.to, nav.from];
    showEnds();
    runNav();
  });
  $('#navRefresh').addEventListener('click', refreshNav);
  // Back from a way, to All ways (the way's step, above).
  window.addEventListener('popstate', (e) => {
    if (!nav.option || e.state?.navWay) return;
    nav.option = null;
    if (!$('#navSection').hidden) renderNav();
  });
  // Back online (js/offline.js): Bus and train on show, with both ends, plans again (or its way
  // open fetches its live timings again), as Refresh would; ways planned offline are planned
  // again by /api/nav. Gone offline with it on show: the phone's planner gets ready.
  window.Offline?.onChange((off) => {
    if ($('#navSection').hidden) return;
    if (off) return warmPhonePlanner();
    if (!nav.from || !nav.to) return;
    // A way open from an offline plan opens again from the new plan, if it's still one of them.
    if (nav.offline && nav.option) {
      nav.pickWay = wayKey(nav.option);
      nav.option = null;
    }
    refreshNav();
  });
  $('#navFavBtn').addEventListener('click', () => {
    toggleFavNav(nav.from, nav.to, nav.via);
    renderNavFav();
  });
  // Share: these directions, the start or the end, or your ETA on a trip, as short links
  // (js/share.js). With nothing set yet, the link to Navigate itself.
  $('#navShare').addEventListener('click', (e) => {
    if (!nav.from && !nav.to && !Trip.active()) {
      shareLink(e.currentTarget, `${location.origin}/${navHash()}`, I18n.t('nav.shareTitle', 'Navigate by bus and train'));
      return;
    }
    Share.openMenu();
  });

  $('.navFields').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-nav-here]');
    if (btn) locateNavEnd(btn.dataset.navHere);
    const saved = e.target.closest('[data-saved-place]');
    if (saved) useSavedPlace(saved.dataset.savedPlace, (place) => setNavEnd(saved.dataset.savedFor, place));
  });

  // A doors panel opened or folded: kept so, when the way's drawn again with its live timings.
  // A toggle doesn't bubble, so it's caught on the way down.
  $('#navBody').addEventListener('toggle', (e) => {
    const key = e.target.dataset?.doors;
    if (key == null) return;
    if (e.target.open) nav.doorsOpen.add(key);
    else nav.doorsOpen.delete(key);
  }, true);
  $('#navBody').addEventListener('click', (e) => {
    const sort = e.target.closest('[data-nav-sort]');
    if (sort) {
      Ways.setSort(sort.dataset.navSort);
      renderNav();
      return;
    }
    const option = e.target.closest('[data-nav-option]');
    if (option) {
      nav.option = nav.options[Number(option.dataset.navOption)] || null;
      // A step of its own, so Back (a browser's, Telegram's) goes back to All ways first, as its
      // button does, and only then leaves Navigate. In step with the app's AppNav.pageBack.
      if (nav.option && !history.state?.navWay) window.Steps?.step({ navWay: true });
      renderNav();
      $('#navSection').scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    const live = e.target.closest('[data-live-map]');
    if (live) {
      try {
        LiveMap.walkTo(JSON.parse(live.dataset.liveMap));
      } catch { /* a button of this page's own making: always JSON */ }
      return;
    }
    // Walk it, Cycle it and Drive it: the way on the live map, from the start. Driving asks
    // whether to use Waze instead first (js/waze.js).
    const other = e.target.closest('[data-nav-other]');
    if (other && nav.to) {
      const kind = other.dataset.navOther;
      const to = nav.to;
      const from = nav.from;
      const go = () => LiveMap.walkTo(to, { from, cycle: kind === 'cycle', drive: kind === 'drive' });
      if (kind !== 'drive' || !window.Waze) go();
      else Waze.ask(to).then((c) => { if (c === 'stay') go(); });
      return;
    }
    // A bus leg's way, from its traffic warning or its own Route on the map button: its stops
    // and road on the live map, the road coloured by how jammed it is.
    const jam = e.target.closest('[data-nav-traffic], [data-nav-route]');
    if (jam && nav.option) {
      const leg = nav.option.legs[Number(jam.dataset.navTraffic ?? jam.dataset.navRoute)];
      if (leg?.path) LiveMap.traffic({ points: leg.path, names: leg.names, title: I18n.t('trip.busTo', 'Bus {no} to {stop}', { no: leg.route, stop: leg.to?.name || I18n.t('nav.itsStop', 'its stop') }) });
      return;
    }
    const walk = e.target.closest('[data-nav-walk]');
    if (walk && nav.option) {
      // Swapped in place, so the live timings already shown aren't fetched again.
      nav.walksOpen.add(Number(walk.dataset.navWalk));
      walk.outerHTML = walkDirections(nav.option, Number(walk.dataset.navWalk));
      return;
    }
    const stop = e.target.closest('[data-nav-stop]');
    // The stop's timings and the trip bar are on the page, so Navigate gets out of their way,
    // with Back to Navigate on the timings to come back to this way (backToNav). A bus leg's
    // are for every bus that goes straight to where it's left, as its live rows show, "65,154,61"
    // (directAlong, worked out now, as the routes may have come in since it was drawn); the
    // button is named for them all, "228, 168, 69 timings at …".
    if (stop) {
      const leg = stop.dataset.navLeg != null ? nav.option?.legs[Number(stop.dataset.navLeg)] : null;
      const service = leg ? directAlong(leg).join(',') : stop.dataset.navBus;
      closeNav();
      loadStop(stop.dataset.navStop, { service, scroll: true, ctx: { kind: 'nav' } });
      return;
    }
    const action = e.target.closest('[data-nav-action]')?.dataset.navAction;
    if (action === 'back') {
      // Takes the way's step off, which popstate (below) answers by showing All ways.
      if (history.state?.navWay) history.back();
      else { nav.option = null; renderNav(); }
    } else if (action === 'refresh') {
      refreshNav();
    } else if (action === 'trip' && nav.option) {
      const trip = tripFromNav(nav.option, nav.to);
      // A way with no ride it can follow stop by stop, such as walking all the way, says so
      // rather than closing as if the trip had started.
      if (!trip.legs.length) {
        alert(I18n.t("nav.cantFollow", "This way can't be followed as a trip. Try another way."));
        return;
      }
      // This screen, for the timeline's Back to Navigate (openTripOrigin).
      const origin = { kind: 'nav', from: nav.from, to: nav.to, via: nav.via, when: nav.when, way: wayKey(nav.option) };
      // Change destination: the trip going goes there from here (js/trip.js, changeTo).
      if (changingTrip()) {
        Trip.changeTo({ ...trip, origin, option: nav.option });
        nav.forTrip = false;
        closeNav();
        return;
      }
      // A trip still going: ask before this one ends it (js/trip.js, okToStart).
      if (!Trip.okToStart()) return;
      Trip.start({ ...trip, origin });
      closeNav();
    } else if (action === 'retry') {
      runNav();
    }
  });
}

// ---- Choosing the ends ----

// Place suggestions from /api/places under an input, for Navigate's ends and Places' search.
// `onPick` gets the place picked. With `recents`, the box also drops down past searches until
// something's typed (js/recents.js), and keeps what's picked from the suggestions as one; a
// recent picked there comes back as a place, and a saved place or calendar event (with
// `calendar`) goes to `onSaved` if given, otherwise to `onPick` as a place.
function attachPlaceSearch(input, box, pick, { recents = false, calendar = false, onSaved = null } = {}) {
  window.wireCombobox?.(input, box);
  const onPick = (place) => {
    if (recents) Recents.add(Recents.placeItem(place));
    pick(place);
  };
  let timer = null;
  let token = 0;
  let found = [];

  // `q` is what they were found for, which may no longer be what's in the box.
  const render = (places, q = '') => {
    found = places;
    // Not reopened by an answer that comes in after the field has been left.
    if (!places.length || document.activeElement !== input) {
      box.hidden = true;
      box.innerHTML = '';
      return;
    }
    // What was searched for instead, when nothing matched as typed (js/spelling.js).
    const fixed = places[0].fixed;
    box.innerHTML = (fixed ? `<div class="acNote acFixed">${escapeHtml(fixedNote(q, fixed))}</div>` : '') + places.map((p, i) =>
      `<div class="acItem" data-place="${i}">` +
      `<span class="code">${ico(p.kind === 'station' ? 'train' : p.kind === 'stop' ? 'bus' : 'pin')}</span>` +
      `<span class="name">${placeNameHtml(p)}${p.sub ? `<span class="road"> · ${escapeHtml(p.sub)}</span>` : ''}${placeHintHtml(p)}</span>` +
      `</div>`
    ).join('');
    box.hidden = false;
  };

  const note = (text) => {
    found = [];
    box.innerHTML = `<div class="acNote">${escapeHtml(text)}</div>`;
    box.hidden = false;
  };

  input.addEventListener('focus', () => input.select());
  input.addEventListener('input', () => {
    clearTimeout(timer);
    const q = input.value.trim();
    if (q.length < 2) return render([]);
    // A Google Maps link is pasted whole, so it's read at once and, once placed, set as the end.
    const link = MAPS_LINK_RE.test(q);
    // Offline (js/offline.js), only what the phone has: stations and bus stops (placesOnPhone).
    if (window.Offline?.on()) {
      ++token;
      if (link) return note(I18n.t('nav.gmapsOffline', 'Reading a Google Maps link needs a connection. Pick a stop, a station or one of your places.'));
      return render(placesOnPhone(q), q);
    }
    if (link) note(I18n.t('nav.gmapsReading', 'Reading the Google Maps link…'));
    timer = setTimeout(async () => {
      const mine = ++token;
      try {
        const r = await fetch(`/api/places?q=${encodeURIComponent(q)}&lang=${encodeURIComponent(I18n.lang())}&fix=1`);
        const data = await r.json().catch(() => null);
        if (mine !== token) return;
        if (link && !r.ok) return note(data?.error || I18n.t("nav.gmapsFailed", "Couldn't read that Google Maps link. Please try again."));
        // Coordinates or a plus code outside Singapore and Johor Bahru: say so rather than show an empty list.
        if (r.status === 422 && data?.error) return note(data.error);
        const places = r.ok && Array.isArray(data) ? data : [];
        if (link && places.length === 1) {
          box.hidden = true;
          onPick(places[0]);
          return;
        }
        render(places, q);
      } catch {
        if (mine !== token) return;
        if (link) note(I18n.t("nav.gmapsOfflineTry", "Couldn't read that Google Maps link. Check your connection and try again."));
        // Not reached: what the phone has, as offline.
        else render(placesOnPhone(q), q);
      }
    }, link ? 0 : NAV_PLACES_DELAY_MS);
  });
  // Not if the box has been tapped back into meanwhile, which would close what that opened.
  input.addEventListener('blur', () => setTimeout(() => { if (document.activeElement !== input) box.hidden = true; }, 150));
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && found[0]) {
      box.hidden = true;
      onPick(found[0]);
    }
  });
  box.addEventListener('click', (e) => {
    const item = e.target.closest('[data-place]');
    if (!item) return;
    box.hidden = true;
    onPick(found[Number(item.dataset.place)]);
  });
  if (!recents) return;
  Recents.attach(input, box, {
    accepts: Recents.hasPoint,
    saved: ['places', 'favs'],
    calendar,
    onPick: (item) => {
      if (item.kind === 'saved' || item.kind === 'event') return onSaved ? onSaved(item) : pick(item.kind === 'saved' ? item.place : item.place || item);
      pick(Recents.asPlace(item));
    },
  });
}

// A place's name in the list. In Chinese or Tamil a station's is its name in that language,
// marked with it, then the English: "勿洛地铁站 / Bedok" (StationSearch.shown, the MRT as 地铁),
// "பிடோக் / Bedok station". Others as they are.
function placeNameHtml(p) {
  const local = p.kind === 'station' ? StationSearch.display({ name: '', zh: p.zh, ta: p.ta }, I18n.lang()) : null;
  if (local?.lang === 'zh') {
    const s = StationSearch.shown({ name: p.label.replace(/ station$/, ''), codes: String(p.code || '').split('/'), zh: p.zh }, 'zh');
    return `<span lang="zh">${escapeHtml(s.local)}</span> / ${escapeHtml(s.rest)}`;
  }
  return local?.lang ? `<span lang="${local.lang}">${escapeHtml(local.name)}</span> / ${escapeHtml(p.label)}` : escapeHtml(p.label);
}

// A stop found through a station has the station's name in Chinese or Tamil as a hint.
function placeHintHtml(p) {
  const local = p.kind === 'stop' ? StationSearch.display({ name: '', zh: p.zh, ta: p.ta }, I18n.lang()) : null;
  return local?.lang ? `<span class="road"> · <span lang="${local.lang}">${escapeHtml(local.name)}</span></span>` : '';
}

// Places offline, with no /api/places to ask: MRT and LRT stations (js/station-search.js) and
// bus stops (matchStops, script.js), as /api/places lists them, an exact stop code first. No
// addresses or buildings, which are OneMap's.
const PHONE_STATIONS = 4;
const PHONE_STOPS = 6;
function placesOnPhone(q) {
  const found = searchOnPhone(q);
  if (found.length || !window.Spelling) return found;
  // Nothing: what was probably meant (js/spelling.js).
  const fixed = Spelling.fix(q, Spelling.vocab(acData, StationSearch.all()), (text) => searchOnPhone(text).length > 0);
  return fixed ? searchOnPhone(fixed).map((p) => ({ ...p, fixed })) : found;
}

function searchOnPhone(q) {
  const lang = I18n.lang();
  const lower = q.trim().toLowerCase();
  const hits = StationSearch.match(q, lang);
  const stationItem = (s) => ({ kind: 'station', label: `${s.name} station`, sub: s.codes.join(' / '), code: s.codes.join('/'), lat: s.lat, lng: s.lng, zh: s.zh, ta: s.ta });
  // Stops by name, and through a station's name in another language (searchStops, script.js).
  const found = searchStops(q, PHONE_STOPS).stops;
  // A station by its English name or code, or by another language's (StationSearch.named).
  const stations = hits.filter((h) => h.via.includes('en') || StationSearch.named([h], lang, found.length).length)
    .slice(0, PHONE_STATIONS).map((h) => stationItem(h.station));
  const stops = found.flatMap((s) => {
    const at = stopsIndex?.[s.code];
    if (at?.lat == null || at?.lng == null) return [];
    return [{ kind: 'stop', label: s.name || s.code, sub: `${I18n.t('favs.stop', 'Bus stop {code}', { code: s.code })}${s.road ? ` · ${s.road}` : ''}`, code: s.code, lat: at.lat, lng: at.lng, zh: s.via?.zh, ta: s.via?.ta }];
  });
  const exact = stops.filter((s) => s.code === lower);
  const heard = StationSearch.fixedName(hits);
  return [...exact, ...stations, ...stops.filter((s) => s.code !== lower)].map((p) => (heard ? { ...p, fixed: heard } : p));
}

// ---- Home, Work and your places ----

// Set in Places (js/places.js) and offered as buttons under each end of Navigate and the route
// planner: Home and Work always, dashed while unset, then every other place saved. The row
// wraps onto more lines once there are more than fit.
function initSavedPlaces() {
  showSavedPlaces();
}

function showSavedPlaces() {
  const places = Places.all({ unset: true });
  for (const row of $$('.savedPlaceBtns[data-saved-for]')) {
    const field = row.dataset.savedFor;
    row.innerHTML = places.map((p) =>
      `<button class="iconBtn${p.unset ? ' unset' : ''}" type="button" data-saved-place="${escapeHtml(p.key)}" data-saved-for="${field}"` +
      ` title="${escapeHtml(p.unset ? I18n.t('nav.setInPlaces', 'Set your {place} in Places', { place: p.name.toLowerCase() }) : `${p.name}: ${p.label}`)}">` +
      `${ico(p.icon)} ${escapeHtml(p.name)}</button>`
    ).join('');
  }
}

// A saved place handed to `use`, or, while Home or Work isn't set, Places opened to set it.
function useSavedPlace(key, use) {
  const place = Places.get(key);
  if (place) return use(place);
  Places.edit(key);
}

const HERE_LABEL = I18n.t('nav.yourLocation', 'Your location');
// Where you are, by its label: this language's, or English, as kept before there were others.
const isHereLabel = (label) => label === HERE_LABEL || label === 'Your location';

// An end set to where you are, by its pin button, which shows it's working meanwhile.
function locateNavEnd(field) {
  return withLocating($(`[data-nav-here="${field}"]`), () =>
    new Promise((resolve, reject) => {
      if (!navigator.geolocation) return reject(new Error(I18n.t("location.cantShare", "This browser can't share its location.")));
      navigator.geolocation.getCurrentPosition(
        (pos) => resolve(setNavEnd(field, { label: HERE_LABEL, lat: pos.coords.latitude, lng: pos.coords.longitude })),
        (err) => reject(new Error(locationMessage(err, I18n.t('location.toStartHere', 'to start from where you are')))),
        { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 }
      );
    })
  );
}

function setNavEnd(field, place) {
  nav[field] = { label: place.label, lat: place.lat, lng: place.lng };
  nav.option = null;
  showEnds();
  if (field === 'from' && !nav.to) $('#navTo').focus({ preventScroll: true });
  runNav();
}

// A calendar event (js/calendar.js) picked in From, To or Add a stop. In To, it's the way there
// from wherever From is, or from where you are, set to Arrive by the event's start when that's
// a time Navigate can plan for; in Add a stop, the stop on the way, the time left as it is, as
// it's when you arrive at the end. An event whose location matched no place puts that location
// in the box, to pick the right place from the suggestions.
function navToEvent(field, ev) {
  if (!ev.place) {
    const input = $(field === 'from' ? '#navFrom' : field === 'via' ? '#navVia' : '#navTo');
    input.value = ev.location;
    input.focus({ preventScroll: true });
    input.dispatchEvent(new Event('input'));
    return;
  }
  const end = { label: ev.place.label, lat: ev.place.lat, lng: ev.place.lng };
  if (field === 'from' || field === 'via') return setNavEnd(field, end);
  const when = !ev.allDay && ev.start > Date.now() ? { mode: 'arrive', at: When.msToAt(ev.start) } : null;
  openNavAt(nav.from || 'here', end, when && When.problem(when) == null ? when : null);
}

function showEnds() {
  $('#navFrom').value = nav.from?.label || '';
  $('#navTo').value = nav.to?.label || '';
  $('#navVia').value = nav.via?.label || '';
  const stop = !!(nav.via || nav.viaOpen);
  $('#navViaField').hidden = !stop;
  $('#navAddStop').hidden = stop;
}

// ---- Opening and closing ----

// Navigate's two tabs: Bus and train (this file) and Bus only, the route planner
// (js/planner.js), each its own panel. Switching carries the ends across where it can: a place
// to the bus stop at it, or the nearest within NEAR_STOP_M, and a stop to its place; and the
// time picked. The tab picked is the one the Edge Tray's Navigate opens next time.
const NAV_MODE_KEY = 'sgbus_nav_mode';
const NEAR_STOP_M = 150;

function lastNavMode() {
  try {
    return localStorage.getItem(NAV_MODE_KEY) === 'bus' ? 'bus' : 'all';
  } catch {
    return 'all';
  }
}

function stopNear(place) {
  if (!place || !stopsIndex) return null;
  let best = null;
  let bestM = NEAR_STOP_M;
  for (const [code, s] of Object.entries(stopsIndex)) {
    const m = haversine(place.lat, place.lng, s.lat, s.lng);
    if (m != null && m < bestM) [best, bestM] = [code, m];
  }
  return best;
}

function placeOfStop(code) {
  const s = code && stopsIndex?.[code];
  return s ? { label: nameOf(code) || code, lat: s.lat, lng: s.lng } : null;
}

function switchNavMode(mode) {
  try {
    localStorage.setItem(NAV_MODE_KEY, mode);
  } catch { /* opens on Bus and train next time */ }
  if (mode === 'bus' && $('#plannerSection').hidden) {
    const { from, to, when } = nav;
    closeNav();
    openPlanner(stopNear(from), stopNear(to), { when });
  } else if (mode === 'all' && $('#navSection').hidden) {
    const { start, end, when } = planner;
    closePlanner();
    nav.from = placeOfStop(start);
    nav.to = placeOfStop(end);
    openNav(nav.from, nav.to, { when });
  }
}

// Opens over the page (a .panelModal, js/ui.js), at Leave now unless it's given a time: one
// picked before isn't kept. Given an end, it starts without a stop on the way unless it's
// given one too (`via`, a link's: openNavAt).
function openNav(from = null, to = null, { when = null, focus = true, via, forTrip = false } = {}) {
  nav.forTrip = forTrip;
  if (from) nav.from = from;
  if (to) nav.to = to;
  if (via !== undefined || from || to) {
    nav.via = via || null;
    nav.viaOpen = false;
  }
  nav.option = null;
  nav.when = when;
  nav.whenPicker.set(when);
  showPanel('navSection', true);
  showEnds();
  if (nav.from && nav.to) runNav();
  else renderNav();
  // Offline, the phone's planner gets ready while the ends are picked.
  if (window.Offline?.on() && !(nav.from && nav.to)) warmPhonePlanner();
  if (!nav.from && focus) Recents.quietFocus($('#navFrom'));
}

// Bus and train, from where you are to `to`: the live map's Directions on a stop or station
// (js/map-card.js). The tab it opens on is Bus and train whichever was last.
function openNavFromHere(to) {
  if (!$('#plannerSection').hidden) closePlanner();
  try {
    localStorage.setItem(NAV_MODE_KEY, 'all');
  } catch { /* opens on Bus and train this time anyway */ }
  nav.from = null;
  openNav(null, to, { focus: false });
  locateNavEnd('from').catch(() => {});
}

// Change destination, from a trip's timeline (js/trip.js, Augy, 6 December 2026): Bus and train
// from where you are, or `from` (where the trip reckons you are) without a recent fix, with To
// empty for the new place. While it's open for the trip, a way's Start trip is Go this way,
// which sends the trip there from here (Trip.changeTo) rather than starting another. Any other
// way of opening Navigate is for a trip of its own again.
function openNavForTrip(from = null) {
  if (!$('#plannerSection').hidden) closePlanner();
  try {
    localStorage.setItem(NAV_MODE_KEY, 'all');
  } catch { /* opens on Bus and train this time anyway */ }
  nav.from = from;
  nav.to = null;
  openNav(from, null, { focus: false, via: null, forTrip: true });
  if (!from) locateNavEnd('from').catch(() => {});
  // Your places and past searches open under To, to pick the new place from.
  $('#navTo').focus({ preventScroll: true });
}

// Whether a way picked now changes the trip going (openNavForTrip), not starts one.
const changingTrip = () => nav.forTrip && Boolean(window.Trip?.active());

// Something shared into the installed app (manifest.json's share_target): a Google Maps place,
// or text naming one, goes in To as if pasted there. A link is set as the end once it's read;
// anything else leaves its suggestions open to pick from.
function openNavShared(text) {
  openNav();
  const input = $('#navTo');
  input.value = text;
  if (!MAPS_LINK_RE.test(text)) input.focus({ preventScroll: true });
  input.dispatchEvent(new Event('input'));
}

function closeNav() {
  showPanel('navSection', false);
  nav.token++;
  if (location.hash.startsWith('#nav/')) history.replaceState(null, '', stopHash() || location.pathname);
}

// Back from a stop's timings opened off a way (Back to Navigate, script.js goBack): Navigate as
// it was left, the same ends and the same way open, not planned afresh as openNav would.
function backToNav() {
  showPanel('navSection', true);
  if (nav.from && nav.to) history.replaceState(null, '', navHash());
  renderNav();
  freshenNav();
}

// Back to Navigate, from a trip's timeline (js/trip.js): the screen the trip was started from,
// its `origin`, on the tab it was on. A way in Bus and train shows as it was left if Navigate
// still has it (the same ends, stop, time and way open), as backToNav does; otherwise it's
// planned again with that way open, if it's still one of them. A journey in Bus only opens as
// it was. A time picked that has passed since is left out, so it plans for now rather than
// only saying the time has gone.
function openTripOrigin(o) {
  const when = o.when && When.problem(o.when) == null ? o.when : null;
  try {
    localStorage.setItem(NAV_MODE_KEY, o.kind === 'route' ? 'bus' : 'all');
  } catch { /* the tab opened this time all the same */ }
  if (o.kind === 'route') {
    if (!$('#navSection').hidden) closeNav();
    openPlanner(o.start, o.end, { journey: o.journey, when });
    return;
  }
  if (!$('#plannerSection').hidden) closePlanner();
  const same = (a, b) => (!a && !b) || (!!a && !!b && a.label === b.label && coord(a) === coord(b));
  const kept = nav.option && wayKey(nav.option) === o.way && same(nav.from, o.from) && same(nav.to, o.to) &&
    same(nav.via, o.via) && JSON.stringify(nav.when) === JSON.stringify(o.when);
  if (kept) return backToNav();
  openNavAt(o.from, o.to, when, o.way, o.via);
}

const coord = (p) => `${p.lat.toFixed(5)},${p.lng.toFixed(5)}`;

// The nav as a link, for the address bar and Share: "#nav/1.30050,103.85580~Bedok%20Mall/here",
// with "/via/1.35330,103.94520~Tampines" after the ends for a stop on the way, and
// "/arrive/2026-10-09T08:30" on the end for a picked time. Each end is its point and name;
// "here" for Your location, so whoever opens the link starts or ends where they are; or "-"
// while it isn't set. Just "#nav" with nothing set at all.
function navHash() {
  return navHashFor(nav.from, nav.to, nav.when, nav.via);
}

// The same for any two ends, each a place, null, or "here" (as Share has them), and a stop, a
// place or null: Offline Sharing's link (js/offline-share.js), which opens with no server to
// look it up.
function navHashFor(from, to, when = null, via = null) {
  const end = (p) => {
    if (!p) return '-';
    if (p === 'here' || isHereLabel(p.label)) return 'here';
    // The name escaped further than encodeURIComponent goes, so "~" only ever starts it and a
    // closing bracket doesn't end the link where it's pasted.
    return `${coord(p)}~${encodeURIComponent(p.label).replace(/[!'()*~]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)}`;
  };
  // A stop is always a point: Your location as one is where you were.
  const stop = via && via !== 'here' ? `/via/${end({ ...via, label: isHereLabel(via.label) ? 'My location' : via.label })}` : '';
  return from || to || when ? `#nav/${end(from)}/${end(to)}${stop}${When.hashPart(when)}` : '#nav';
}

// Opens a nav link (navHash). A link from before ends carried names takes a saved nav's
// names for its points, or Start and End.
function openNavHash(fromText, toText, when = null, viaText = null) {
  const point = (t, fallback) => {
    if (t === '-' || t === 'here') return null;
    const [pos, ...rest] = t.split('~');
    const [lat, lng] = pos.split(',').map(Number);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
    let label = rest.join('~');
    try { label = decodeURIComponent(label); } catch { /* left as it came */ }
    if (!label.trim()) {
      const fav = LS.getFavNavs().find((n) => coord(n.from) === pos || coord(n.to) === pos);
      label = fav ? (coord(fav.from) === pos ? fav.from.label : fav.to.label) : fallback;
    }
    return { label: label.trim(), lat, lng };
  };
  openNavAt(fromText === 'here' ? 'here' : point(fromText, I18n.t('nav.start', 'Start')), toText === 'here' ? 'here' : point(toText, I18n.t('nav.end', 'End')), when, null, viaText ? point(viaText, I18n.t('settings.stop', 'Stop')) : null);
}

// Opens Navigate at two ends, from a link: each a place, null for not set, or "here" for
// wherever the person opening it is, and `via`, a stop on the way or null. `way` (wayKey) is
// the way to open once they're planned, if it's still among them.
function openNavAt(from, to, when = null, way = null, via = null) {
  nav.from = from === 'here' ? null : from;
  nav.to = to === 'here' ? null : to;
  nav.pickWay = way;
  // Not the keyboard up over From while it's finding where you are.
  openNav(nav.from, nav.to, { when, focus: from !== 'here', via });
  if (from === 'here') locateNavEnd('from');
  if (to === 'here') locateNavEnd('to');
}

// A way, as it's told apart from the others: its rides and where each is boarded.
const wayKey = (o) => (o.walkOnly ? 'walk' : o.legs.filter((l) => l.mode !== 'walk').map((l) => `${l.mode}:${l.route}@${l.from?.code || l.from?.name || ''}`).join('>'));

// ---- Planning ----

// The ways by bus and train from one place to another, now or at `when`, and by `via` if
// it's given, a stop on the way: /api/nav's answer. Also the trip's Find another way, when a
// last bus is lost (js/trip.js). Offline (js/offline.js), or when /api/nav can't be reached,
// planned on the phone instead (planOnPhone), in the same shape with `offline` set.
async function fetchWays(from, to, when = null, via = null) {
  const data = window.Offline?.on() ? await planOnPhone(from, to, when, via) : await askNav(from, to, when, via);
  // Each way's stop (`via`, api/_nav/via.js) by its name, for the way and its trip to show.
  if (via) for (const o of data.options || []) if (o.via) o.via.label = via.label;
  return data;
}

async function askNav(from, to, when, via) {
  const at = when ? `&when=${when.mode}&at=${encodeURIComponent(when.at)}` : '';
  // Settings' Restricted areas (BusNet.setOpenAccess), and Immigration time when it's your own.
  const open = BusNet.openAccess() ? '&restricted=1' : '';
  const customs = LS.getCustoms() === 'auto' ? '' : `&customs=${LS.getCustoms()}`;
  // Settings' Cycling: ways by bike weighed too (`others.cycle`).
  const bike = LS.getBike() ? '&bike=1' : '';
  // Settings' Shuttle buses: paid ones too (js/nav-core/campus.js, rideable).
  const shuttles = LS.getShuttlesPaid() ? '&shuttles=paid' : '';
  const stop = via ? `&via=${coord(via)}` : '';
  // The preferred stops of the saved places at each end (js/ways.js), for the planner to offer
  // a way through them.
  const prefer = Ways.preferredStopsFor(from, to);
  const pref = `${prefer.from.length ? `&pfrom=${prefer.from.join(',')}` : ''}${prefer.to.length ? `&pto=${prefer.to.join(',')}` : ''}`;
  let r;
  try {
    r = await fetch(`/api/nav?from=${coord(from)}&to=${coord(to)}${stop}${at}${open}${customs}${bike}${shuttles}${pref}`, { cache: 'no-store' });
  } catch (e) {
    // Not reached at all (a network error is a TypeError): planned on the phone.
    if (e instanceof TypeError) return planOnPhone(from, to, when, via);
    throw e;
  }
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || I18n.t("nav.planFailed", "Couldn't plan that right now."));
  return data;
}

// ---- Planning on the phone, offline ----

// Bus and train with no connection (js/nav-core/offline.js): the same router as /api/nav, on
// the bus routes and stops the phone keeps and the rail network precached with the app, in
// js/nav-worker.js so building its graph doesn't hold the page still. Where a module worker
// can't start, the same module runs in the page. No OneMap, live traffic, last bus warnings,
// walking, cycling or driving the whole way, or train disruptions: times are the router's estimates.
const navWorker = { worker: null, failed: false, seq: 0, waiting: new Map(), stopsSent: null };

async function planOnPhone(from, to, when = null, via = null) {
  const point = (p) => ({ lat: p.lat, lng: p.lng });
  const customs = LS.getCustoms() === 'auto' ? null : Number(LS.getCustoms());
  const ask = { from: point(from), to: point(to), via: via ? point(via) : null, when: when ? { mode: when.mode, at: when.at } : null, open: BusNet.openAccess(), customs, shuttles: { paid: LS.getShuttlesPaid() }, crowd: window.Crowd?.fresh() || null, prefer: Ways.preferredStopsFor(from, to), now: Date.now() };
  return phoneCall({ ask });
}

// Builds the graph ahead of the first plan, once offline with Navigate open, so the first plan
// doesn't wait for it. Nothing happens if it can't.
function warmPhonePlanner() {
  phoneCall({ warm: { open: BusNet.openAccess() } }).catch(() => {});
}

async function phoneCall(message) {
  const stops = await ensureStopsIndex();
  if (!navWorker.failed && typeof Worker !== 'undefined' && !navWorker.worker) {
    try {
      navWorker.worker = new Worker('/js/nav-worker.js', { type: 'module' });
      navWorker.worker.onmessage = ({ data }) => {
        const waiting = navWorker.waiting.get(data.id);
        navWorker.waiting.delete(data.id);
        if (waiting) waiting.done(data);
      };
      // A worker that didn't start (no module workers here) hands what it was asked to the page.
      navWorker.worker.onerror = (e) => {
        e.preventDefault?.();
        navWorker.failed = true;
        navWorker.worker = null;
        for (const waiting of navWorker.waiting.values()) waiting.fallback();
        navWorker.waiting.clear();
      };
    } catch {
      navWorker.failed = true;
      navWorker.worker = null;
    }
  }
  if (!navWorker.worker) return phoneHere(message, stops);
  const id = ++navWorker.seq;
  const sendStops = navWorker.stopsSent !== stops;
  navWorker.stopsSent = stops;
  return new Promise((resolve, reject) => {
    navWorker.waiting.set(id, {
      done: (data) => (data.error ? reject(new Error(data.error)) : resolve(data.data)),
      fallback: () => phoneHere(message, stops).then(resolve, reject),
    });
    navWorker.worker.postMessage(sendStops ? { id, ...message, stops } : { id, ...message });
  });
}

// The same, on the page's own thread.
let phoneModule = null;
let phoneStops = null;
async function phoneHere({ ask, warm }, stops) {
  if (!phoneModule) {
    phoneModule = import('/js/nav-core/offline.js').catch((e) => {
      phoneModule = null;
      throw e;
    });
  }
  let mod;
  try {
    mod = await phoneModule;
  } catch {
    throw new Error(I18n.t("nav.offlineNoTrain", "Bus and train can't plan offline in this browser. Plan by Bus only, or try again when you reconnect."));
  }
  if (phoneStops !== stops) {
    mod.setStops(stops);
    phoneStops = stops;
  }
  return warm ? mod.warm(warm) : mod.planOffline(ask);
}

async function runNav() {
  renderNavFav();
  if (!nav.from || !nav.to) {
    renderNav();
    return;
  }
  const token = ++nav.token;
  history.replaceState(null, '', navHash());
  const late = When.problem(nav.when);
  if (late) {
    $('#navBody').innerHTML = plannerStatus(late);
    return;
  }
  const when = nav.when;
  $('#navBody').innerHTML = plannerStatus(window.Offline?.on() ? I18n.t('nav.planningOffline', 'Planning by bus and train on your phone…') : I18n.t('nav.finding', 'Finding journeys by bus and train…'));
  try {
    const data = await fetchWays(nav.from, nav.to, when, nav.via);
    if (token !== nav.token) return;
    nav.options = data.options || [];
    nav.plannedAt = Date.now();
    nav.wayGone = false;
    nav.onemap = !!data.onemap;
    // Planned on the phone (planOnPhone): estimates, with nothing live.
    nav.offline = !!data.offline;
    // Bus times by the traffic right now, and walking, cycling or driving the whole way (api/_nav/live.js).
    nav.traffic = data.traffic || null;
    nav.others = data.others || {};
    // A shared way (openNavAt) opens once, if it's still one of the ways.
    nav.option = nav.pickWay ? nav.options.find((o) => wayKey(o) === nav.pickWay) || null : null;
    nav.pickWay = null;
    // A favourite nav's stations, for Station lifts' "My navs' stations" (js/alerts.js).
    window.Alerts?.noteNavStations(nav.from, nav.to, nav.via, nav.options);
    renderNav();
  } catch (e) {
    if (token !== nav.token) return;
    // Offline, planning on the phone says why it couldn't (planOnPhone).
    $('#navBody').innerHTML = plannerStatus(e.message || I18n.t('nav.couldnt', 'Couldn’t plan that right now.')) +
      `<button type="button" class="iconBtn" data-nav-action="retry">${escapeHtml(I18n.t('common.tryAgain', 'Try again'))}</button>`;
  }
}

function renderNav() {
  const body = $('#navBody');
  renderNavFav();
  if (!nav.from || !nav.to) {
    body.innerHTML = changingTrip() ? plannerStatus(I18n.t('nav.setNewEnd', 'Where to now? Set the new destination, open a way, then tap Go this way. Your trip goes there from where you are.')) : plannerStatus(I18n.t('nav.setEnds', 'Set where you’re starting and where you’re going: an address, a building, a postal code, a station, a bus stop, a Google Maps link, or your location.'));
    return;
  }
  if (nav.option) {
    renderNavOption(nav.option);
    return;
  }
  if (!nav.options.length) {
    body.innerHTML = plannerStatus(nav.when ? I18n.t('nav.noneAtTime', 'No way by bus or train running at that time was found between these two places. Try another time, or somewhere nearby.') : I18n.t('nav.noneNow', 'No way by bus or train running right now was found between these two places. Try another time, or somewhere nearby.'));
    return;
  }
  body.innerHTML =
    (nav.offline ? `<p class="navOffline">${ico('alert')} ${escapeHtml(I18n.t('nav.plannedOffline', 'Planned offline: times are estimates.'))}</p>` : '') +
    (nav.wayGone ? `<p class="journeyWarn">${ico('alert')} ${escapeHtml(I18n.t('nav.wayGone', 'The way you had open doesn’t run from now. These are the ways from now.'))}</p>` : '') +
    plannerStatus((nav.options.length === 1 ? I18n.t('nav.waysOne', '1 way to get there') : I18n.t('nav.waysMany', '{n} ways to get there', { n: nav.options.length })) + (nav.when ? `, ${When.describe(nav.when).replace(/^\w/, (c) => c.toLowerCase())}` : '') + I18n.t('nav.waysTailSort', '. Every mix of bus and train is listed, not just the fastest.')) +
    navSortRow() +
    `<div class="journeyList">${navOrdered().map((o) => navOptionItem(o, nav.options.indexOf(o))).join('')}</div>` +
    navOthers() +
    `<p class="estimateNote">${escapeHtml([
      nav.traffic ? I18n.t('nav.note.timesTraffic', 'Times include walking and an average wait to board, estimated from distance, with buses slowed by the traffic on their way right now, from LTA.') : I18n.t('nav.note.times', 'Times include walking and an average wait to board, estimated from distance.'),
      I18n.t('nav.note.running', 'Only buses and trains running at the time are used, going by first and last bus times and train hours.'),
      nav.onemap && I18n.t('nav.note.onemap', 'OneMap’s timetable-based estimate is shown where it rides the same way.'),
      nav.via && I18n.t('nav.note.via', 'No time is counted at your stop: add what you’ll spend there.'),
      nav.offline && I18n.t('nav.note.offline', 'Planned on your phone with no connection: walks are straight lines, and there’s no live traffic, last bus warning or train disruption. It plans again when you reconnect.'),
      navFareNote(),
    ].filter(Boolean).join(' '))}</p>` +
    customsNote(nav.options);
  showListLive();
  loadListLive();
}

// ---- The list's order, tags, fares and live buses (js/ways.js) ----

// Best, Fastest, Least walking and Fewest changes, over the list; the one picked is kept.
const NAV_SORTS = {
  best: () => I18n.t('nav.sort.best', 'Best'),
  fastest: () => I18n.t('nav.sort.fastest', 'Fastest'),
  walk: () => I18n.t('nav.sort.walk', 'Least walking'),
  changes: () => I18n.t('nav.sort.changes', 'Fewest changes'),
};
function navSortRow() {
  if (nav.options.length < 2) return '';
  const on = Ways.getSort();
  return `<div class="navSort" role="radiogroup" aria-label="${escapeHtml(I18n.t('nav.sort.label', 'Sort the ways'))}">` +
    Ways.SORTS.map((k) => `<button type="button" class="pill${k === on ? ' on' : ''}" role="radio" aria-checked="${k === on}" data-nav-sort="${k}">${escapeHtml(NAV_SORTS[k]())}</button>`).join('') +
    `</div>`;
}

// Your buses going to this end: Settings' and those of any saved place near it. Your stops:
// those of any saved place near either end.
const navPreferred = () => Ways.preferredFor(nav.to);
const navPreferredStops = () => Ways.preferredStopsFor(nav.from, nav.to);
const navOrdered = () => Ways.order(nav.options, Ways.getSort(), navPreferred(), navPreferredStops());

const NAV_TAGS = {
  fastest: () => I18n.t('nav.tag.fastest', 'Fastest'),
  walk: () => I18n.t('nav.tag.walk', 'Least walking'),
  changes: () => I18n.t('nav.tag.changes', 'Fewest changes'),
  mine: () => I18n.t('nav.tag.mine', 'Your bus'),
  stop: () => I18n.t('nav.tag.stop', 'Your stop'),
};
function navTags(o) {
  const tags = (nav.tagsFor === nav.options ? nav.tags : (nav.tagsFor = nav.options, nav.tags = Ways.tags(nav.options, navPreferred(), navPreferredStops()))).get(o) || [];
  return tags.length ? `<span class="wayTags">${tags.map((t) => `<span class="wayTag wayTag-${t}">${t === 'mine' || t === 'stop' ? '★ ' : ''}${escapeHtml(NAV_TAGS[t]())}</span>`).join('')}</span>` : '';
}

// What a way should cost, by Settings' fare type: "~S$1.82".
const NAV_FARE_TYPES = {
  adult: () => I18n.t('fare.adult', 'Adult'),
  student: () => I18n.t('fare.student', 'Student'),
  senior: () => I18n.t('fare.senior', 'Senior citizen or PwD'),
  workfare: () => I18n.t('fare.workfare', 'Workfare'),
};
const busCategory = (no) => (window.BusNet?.isReady() ? BusNet.serviceInfo(no)?.cat || null : null);
function navFare(o) {
  const f = Ways.fare(o, Ways.getFareType(), busCategory);
  return f ? `~${Ways.fareText(f.cents)}` : '';
}
function navFareNote() {
  if (!nav.options.some((o) => Ways.fare(o))) return '';
  return I18n.t('nav.note.fare', 'Fares are {type} card fares by distance, roughly: change the fare type in Settings.', { type: NAV_FARE_TYPES[Ways.getFareType()]().toLowerCase() });
}

// The first bus of a way, the one you'd catch next, when it has live timings to show: leaving
// now, or soon enough for them to be the buses you'd catch.
function firstBus(o) {
  if (o.offline || nav.offline) return null;
  if (nav.when && When.liveLead(When.span(nav.when, o.minutes).leave) == null) return null;
  const first = (o.legs || []).find((l) => l.mode !== 'walk');
  return first?.mode === 'bus' && !first.campus && first.from?.code ? first : null;
}

// The buses that go straight from a bus leg's first stop to its last: its own first, then any
// other by the route list (js/network.js), as a trip's Also direct.
function directAlong(leg) {
  const own = String(leg.route);
  if (!window.BusNet?.isReady() || !leg.to?.code) return [own];
  const others = BusNet.servicesAtStop(leg.from.code).filter((no) => no.toUpperCase() !== own.toUpperCase() && BusNet.directions(no).some((dir) => {
    const stops = BusNet.runStops(no, dir);
    const i = stops.indexOf(leg.from.code);
    return i !== -1 && stops.indexOf(leg.to.code, i + 1) !== -1;
  }));
  return [own, ...others];
}

// Arrivals at a stop for the list, by its code: { at, services }, or { at, failed }.
const navLive = new Map();
const NAV_LIVE_FRESH_MS = 30000;
const NAV_LIVE_SHOWN = 4;

// Each bus that goes straight there, with its next three and how full each is, in the colours
// the timings use: the bus you'd catch bold. "Live" leads it while the timings are fresh.
function liveRows(leg, live) {
  if (!live || live.failed) return '';
  const left = (ms) => (ms == null ? null : Math.max(0, ms - (Date.now() - live.at)));
  const rows = directAlong(leg).map((no) => {
    const svc = live.services.find((s) => s.serviceNo.toUpperCase() === no.toUpperCase());
    const buses = svc ? [svc.next, svc.next2, svc.next3].filter((b) => b && b.eta_ms != null) : [];
    return { no, buses, first: left(buses[0]?.eta_ms) };
  }).filter((r) => r.buses.length || r.no === String(leg.route));
  if (!rows.some((r) => r.buses.length)) return `<span class="wayLiveNone">${escapeHtml(I18n.t('nav.noLive', 'No live timings for this bus right now.'))}</span>`;
  rows.sort((a, b) => (a.no === String(leg.route) ? -1 : b.no === String(leg.route) ? 1 : (a.first ?? Infinity) - (b.first ?? Infinity)));
  const eta = (b, i) => {
    const ms = left(b.eta_ms);
    // Whole minutes, so three fit side by side: Arr, 7 min, 21 min (or the clock time, by Settings).
    const text = LS.getClockTimes() ? etaText(ms) : ms < 60000 ? I18n.t('glance.arr', 'Arr') : I18n.t('trip.chipMin', '{m} min', { m: Math.floor(ms / 60000) });
    // How full it is in words too, for screen readers, not only in its colour (WCAG 1.4.1).
    const words = loadWords(b.load);
    return `<span class="wayEta ${loadTextClass(b.load)}${i === 0 ? ' first' : ''}" title="${escapeHtml(words)}">${escapeHtml(text)}${words ? `<span class="sr">, ${escapeHtml(words)}</span>` : ''}</span>`;
  };
  return rows.slice(0, NAV_LIVE_SHOWN).map((r) => `<span class="wayBus"><span class="wayBusNo">${escapeHtml(r.no)}</span>` +
    (r.buses.length ? r.buses.map(eta).join('') : `<span class="wayEta">-</span>`) + `</span>`).join('');
}

function liveBlock(o) {
  const leg = firstBus(o);
  if (!leg) return '';
  const live = navLive.get(leg.from.code);
  const fresh = live && !live.failed && Date.now() - live.at < 2 * NAV_LIVE_FRESH_MS;
  return `<span class="wayLiveHead">${fresh ? `<span class="liveDot" aria-hidden="true"></span>${escapeHtml(I18n.t('nav.live', 'Live'))} · ` : ''}` +
    `${escapeHtml(I18n.t('nav.liveFrom', 'From {stop}', { stop: leg.from.name || leg.from.code }))}</span>` +
    (live ? `<span class="wayBuses">${liveRows(leg, live)}</span>` : `<span class="wayLiveNone">${escapeHtml(I18n.t('nav.loadingLive', 'Loading live timings…'))}</span>`);
}

// The live buses drawn into the list where it has them, without drawing the list again.
function showListLive() {
  for (const el of $$('#navBody [data-way-live]')) {
    const o = nav.options[Number(el.dataset.wayLive)];
    if (o) el.innerHTML = liveBlock(o);
  }
}

// Fetches the arrivals at every way's first stop, once they're older than NAV_LIVE_FRESH_MS,
// and the route list for the other buses that go straight there; then keeps them fresh while the
// list is on show.
let navLiveTimer = null;
async function loadListLive() {
  clearTimeout(navLiveTimer);
  if (nav.option || $('#navSection').hidden) return;
  const token = nav.token;
  const codes = [...new Set(nav.options.map(firstBus).filter(Boolean).map((l) => l.from.code))];
  if (!codes.length) return;
  const routes = window.BusNet && !BusNet.isReady() ? BusNet.load().catch(() => {}) : null;
  const stale = codes.filter((c) => !navLive.has(c) || Date.now() - navLive.get(c).at > NAV_LIVE_FRESH_MS);
  await Promise.all([routes, ...stale.map((code) => fetchArrivals(code)
    .then((data) => navLive.set(code, { at: Date.now(), services: data?.services || [] }))
    .catch(() => navLive.set(code, { at: Date.now(), failed: true })))]);
  if (token !== nav.token || nav.option) return;
  showListLive();
  navLiveTimer = setTimeout(loadListLive, NAV_LIVE_FRESH_MS);
}

// Walking, cycling or driving the whole way (/api/nav's `others`), under the ways in that order,
// each with a button to follow it on the live map. Said to be quicker when it beats every way
// by bus and train.
const NAV_OTHERS = {
  walk: { icon: 'walk', what: () => I18n.t('nav.walkThere', 'Walk there'), go: () => I18n.t('nav.walkIt', 'Walk it') },
  cycle: { icon: 'route', what: () => I18n.t('nav.cycleThere', 'Cycle there'), go: () => I18n.t('nav.cycleIt', 'Cycle it') },
  drive: { icon: 'route', what: () => I18n.t('nav.driveThere', 'Drive there'), go: () => I18n.t('nav.driveIt', 'Drive it') },
};
function navOthers() {
  const best = nav.options.find((o) => !o.walkOnly)?.minutes ?? Infinity;
  const row = (kind, o) => {
    const k = NAV_OTHERS[kind];
    const quicker = o.minutes < best ? `, ${I18n.t('nav.quickerThanAny', 'quicker than any bus or train')}` : '';
    return `<div class="navOther">${ico(k.icon)}<span><b>${escapeHtml(k.what())}</b>: ~${o.minutes} min, ${escapeHtml(formatDistance(o.distance))}${quicker}</span>` +
      `<button type="button" class="iconBtn" data-nav-other="${kind}">${escapeHtml(k.go())}</button></div>`;
  };
  const rows = Object.keys(NAV_OTHERS).filter((k) => nav.others?.[k]).map((k) => row(k, nav.others[k]));
  return rows.length ? `<div class="navOthers">${rows.join('')}</div>` : '';
}

// What a bus leg's traffic is (/api/nav's `traffic`), and why, in words: "~6 min slower than
// usual: heavy traffic on Bedok North Road. Accident on PIE (towards Tuas)."
function trafficText(t) {
  const parts = [];
  if (t.extra >= 1) parts.push(t.roads?.length ? I18n.t('nav.slowerRoads', '~{m} min slower than usual: heavy traffic on {roads}.', { m: t.extra, roads: t.roads.join(I18n.t('trip.and', ' and ')) }) : I18n.t('nav.slower', '~{m} min slower than usual.', { m: t.extra }));
  for (const i of t.incidents || []) parts.push(incidentText(i));
  return parts.join(' ');
}

// An incident in words: LTA's message without when it was reported ("(25/10)00:41"), led by
// its type unless the message already is ("Accident on PIE ...").
function incidentText({ type, message }) {
  const m = String(message || '').replace(/^\(\d+\/\d+\)\d+:\d+\s*/, '');
  return m.toLowerCase().startsWith(String(type).toLowerCase()) ? m : `${type}: ${m}`;
}

// Under ways across the Causeway: the time counted for immigration, the longest of them.
function customsNote(options) {
  const minutes = options.flatMap((o) => o.legs.flatMap((l) => (l.customs || []).map((c) => c.minutes)));
  if (!minutes.length) return '';
  const most = Math.max(...minutes);
  const least = Math.min(...minutes);
  return `<p class="estimateNote">${escapeHtml(I18n.t('nav.customsNote', 'Ways across the Causeway count ~{m} min to clear immigration at both checkpoints{byTime}. Your own time can be set in Settings.', { m: least === most ? most : I18n.t('planner.clockRange', '{a} to {b}', { a: least, b: most }), byTime: LS.getCustoms() === 'auto' ? I18n.t('nav.byTimeThere', ', by the time of day you’d get there') : '' }))}</p>`;
}

// "08:12 → 08:50" for a way, by the time picked.
const navClocks = (o) => {
  const { leave, arrive } = When.span(nav.when, o.minutes);
  return `${When.clock(leave)} → ${When.clock(arrive)}`;
};

// For Arrive by: a way you'd have had to set off on already.
const navTooLate = (o) => nav.when?.mode === 'arrive' && When.span(nav.when, o.minutes).leave < Date.now() - 60000;

// Where to stand on a train (js/mrt-doors.js), at a glance: the station, then a row for each
// way off the platform with its icon and its doors, each drawn as a little platform door in
// the line's colour with its number, as the number is shown on the real one. `text` says it all
// in words for a screen reader.
const DOOR_TYPE = {
  get escalator() { return I18n.t('nav.transfer_method.escalator', 'Escalator'); },
  get lift() { return I18n.t('nav.transfer_method.lift', 'Lift'); },
  get stairs() { return I18n.t('nav.transfer_method.stairs', 'Stairs'); },
};
// Where to look for the door's number on the platform (js/mrt-doors.js, numberAt): a little
// drawing of that kind of platform door, the spot ringed, and the words. Full-height doors have
// a panel over them, in the line's colour; half-height ones stand between posts.
function doorNumberAt(at) {
  const full = '<rect x="3" y="2" width="34" height="27" rx="1.5" class="dnFrame"/>' +
    '<rect x="3" y="2" width="34" height="6" class="dnBand"/>' +
    '<rect x="7" y="10" width="12.5" height="19" class="dnGlass"/><rect x="20.5" y="10" width="12.5" height="19" class="dnGlass"/>';
  const half = '<rect x="2" y="5" width="6" height="24" rx="1" class="dnFrame"/><rect x="32" y="5" width="6" height="24" rx="1" class="dnFrame"/>' +
    '<rect x="2" y="5" width="6" height="3" class="dnBand"/><rect x="32" y="5" width="6" height="3" class="dnBand"/>' +
    '<rect x="9" y="14" width="10.5" height="15" class="dnGlass"/><rect x="20.5" y="14" width="10.5" height="15" class="dnGlass"/>';
  const spot = { above: [20, 5], corner: [31, 11.5], post: [35, 11] }[at];
  return `<svg class="dnSvg" viewBox="0 0 40 32" aria-hidden="true">${at === 'post' ? half : full}` +
    `<circle cx="${spot[0]}" cy="${spot[1]}" r="4.2" class="dnRing"/><circle cx="${spot[0]}" cy="${spot[1]}" r="1.6" class="dnDot"/></svg>`;
}
function doorsPanel(p, text, color, key = null) {
  if (!p) return '';
  const stn = escapeHtml(p.station);
  const head = p.cross ? escapeHtml(I18n.t('nav.doors.at', 'At {stn}', { stn: p.station }))
    : p.change ? I18n.t('nav.transfer_train.description', 'Changing at {transferStn} for the {transferLine}', { transferStn: stn, transferLine: escapeHtml(p.change) })
    : p.change != null ? I18n.t('nav.transfer_train.changing', 'Changing at {transferStn}', { transferStn: stn })
    : escapeHtml(I18n.t('nav.doors.off', 'Getting off at {stn}', { stn: p.station }));
  const rows = p.cross
    ? `<li class="doorRow">${ico('swap')}<span class="doorWhere">${escapeHtml(I18n.t('nav.doors.cross', 'Change across the platform to the {line}', { line: p.cross }))}</span></li>`
    : p.rows.map((r) => `<li class="doorRow">${ico(DOOR_TYPE[r.t] ? r.t : 'train')}` +
        `<span class="doorChips">${r.doors.map((n) => `<span class="doorChip"><span class="doorTop">${escapeHtml(I18n.t('doors.door', 'Door'))}</span><b>${n}</b></span>`).join('')}</span>` +
        `<span class="doorWhere">${escapeHtml(r.places.length ? I18n.t('mapCard.typeTo', '{type} to {places}', { type: DOOR_TYPE[r.t] || r.t, places: r.places.join(', ') }) : DOOR_TYPE[r.t] || r.t)}</span></li>`).join('');
  // With black or white for the doors' labels on it, whichever meets WCAG (js/campus.js, inkOn).
  const line = color ? ` style="--line:${escapeHtml(color)};--line-ink:${window.inkOn ? inkOn(color) : '#fff'}"` : '';
  // Folded away to its heading unless it's been opened (nav.doorsOpen, by `key`), so the doors
  // don't push the rest of the way down the screen; tapping the heading opens or folds it.
  // Explorer's (js/map-card.js) stays open, as it's in a card of its own.
  const open = key != null && nav.doorsOpen.has(key) ? ' open' : '';
  return `<details class="legDoors"${key != null ? ` data-doors="${escapeHtml(key)}"` : ''}${open}${line}>` +
    `<summary class="doorHead">${ico('train')}<span>${head}</span>${ico('chevron')}</summary>` +
    (text ? `<span class="srOnly">${escapeHtml(text)}</span>` : '') +
    `<ul class="doorRows" aria-hidden="true">${rows}</ul>` +
    (p.cross ? '' : `<div class="doorFoot" aria-hidden="true">${p.numberAt ? doorNumberAt(p.numberAt) : ''}` +
      `<span>${MrtDoors.numberAtHtml(p.numberAt)}</span></div>`) +
    `</details>`;
}

// Each boarding station's train times (js/trains.js), once in, by its codes: null when there
// are none to be had.
const navTrains = new Map();

// The next trains on a train ride that reach its stop, from `reachMs`, when you're on the
// platform: LTA's timetable, or a disruption's changes to it. Empty until they're in.
function legTrainsHtml(leg, reachMs) {
  if (!window.Trains || !leg.from?.code || !leg.to?.code) return '';
  const data = navTrains.get(Trains.codesKey(leg.from.code.split('/')));
  const next = data && Trains.forLeg(data, leg.to.code, reachMs);
  if (!next) return '';
  const head = next.live
    ? I18n.t('nav.trainsLive', 'Trains to {stop}, with LTA’s disruption changes:', { stop: leg.to.name })
    : I18n.t('nav.trainsTimetable', 'Trains to {stop} by the timetable:', { stop: leg.to.name });
  // The day's last train there, as the bus rides' last bus: a warning once the one you'd catch is
  // one of the last three, else said plainly.
  const last = next.rank
    ? `<div class="legNote legWarn">${ico('alert')} ${escapeHtml(next.rank === 1
      ? I18n.t('nav.lastTrain', 'Last train to {stop} from here today is at {time}. Don’t miss it.', { stop: leg.to.name, time: When.clock(next.lastMs) })
      : I18n.t('nav.lastTrains', 'Only the last {n} trains to {stop} are left today. The last is at {time}.', { n: next.rank, stop: leg.to.name, time: When.clock(next.lastMs) }))}</div>`
    : `<div class="legNote">${escapeHtml(I18n.t('nav.lastTrainAt', 'Last train there today at {time}.', { time: When.clock(next.lastMs) }))}</div>`;
  return `<div class="legNote legTrains">${ico('clock')}<span>${escapeHtml(head)}</span>` +
    next.trains.map((x, i) => `<span class="legTrain${x.state === 1 ? ' changed' : ''}${next.rank && i < next.rank ? ' last' : ''}">${escapeHtml(When.clock(x.ms))}` +
      // A new time from the disruption feed, in words too (WCAG 1.4.1).
      `${x.state === 1 ? `<small>${escapeHtml(I18n.t('trains.changedShort', '(new time)'))}</small>` : ''}</span>`).join('') +
    `</div>` + last;
}

// A shuttle bus (js/nav-core/campus.js) in its route's colour, with whose it is: "NUS A1".
function legChip(leg) {
  if (leg.campus) return `<span class="busChip shuttleChip" style="--route:${escapeHtml(leg.campus.colour || '#7a4fd6')};--route-ink:${shuttleInk(leg.campus.colour)}">${ico('bus')} ${escapeHtml(`${leg.campus.name} ${leg.route}`)}</span>`;
  if (leg.mode === 'bus') return `<span class="busChip">${ico('bus')} ${escapeHtml(leg.route)}</span>`;
  const dot = leg.color ? `<span class="lineDot" style="--line:${escapeHtml(leg.color)}"></span>` : '';
  return `<span class="busChip lineChip">${dot}${escapeHtml(leg.route)}</span>`;
}

const shuttleInk = (hex) => (window.Campus?.inkOn ? Campus.inkOn(hex) : '#fff');

// A way on a shuttle bus service that's ending (shuttles.json's `ends`, help desk #22), a line
// each: "IKEA's shuttle bus service ends on 31 Dec 2026." (js/campus.js, endsNotice), from each
// leg's `campus`, as /api/nav and the phone's planning send it. None once it's ended, as Navigate
// no longer rides it then.
const endsNotice = (o) => (window.Campus?.endsNotice ? Campus.endsNotice(o.legs) : []);

// What a shuttle costs and who may ride it, in words: "Free", "S$2.50", "Hotel guests only".
function shuttleTerms(c) {
  const fare = c.fare === 'paid' ? (c.fareText || I18n.t('nav.shuttle.paid', 'Paid')) : I18n.t('nav.shuttle.free', 'Free');
  const who = c.access === 'guests' ? I18n.t('nav.shuttle.guests', 'Hotel guests only') : c.access === 'residents' ? I18n.t('nav.shuttle.residents', 'Residents only') : '';
  return [fare, who].filter(Boolean).join(' · ');
}

function walkMetres(o) {
  return o.legs.filter((l) => l.mode === 'walk').reduce((sum, l) => sum + (l.metres || 0), 0);
}

// A way's legs before its stop on the way and after it (/api/nav's `via`), or all in one.
const wayHalves = (o) => (o.via ? [o.legs.slice(0, o.via.leg), o.legs.slice(o.via.leg)] : [o.legs]);

function navMixText(o) {
  if (o.walkOnly) return I18n.t('nav.walkAll', 'Walk all the way');
  // Getting off at the stop on the way isn't a change.
  const changes = wayHalves(o).reduce((sum, legs) => sum + Math.max(0, legs.filter((l) => l.mode !== 'walk').length - 1), 0);
  return `${changes === 0 ? I18n.t('nav.noChange', 'No change') : changes === 1 ? I18n.t('nav.oneChange', '1 change') : I18n.t('nav.changes', '{n} changes', { n: changes })} · ${I18n.t('nav.walkDist', '{d} walk', { d: formatDistance(walkMetres(o)) })}`;
}

// A start or end with no stop or station within a walk (js/nav-core/router.js, `far`, help desk
// #11): how far it is to the nearest, so the long walk in the way isn't a surprise.
function farNotes(o) {
  const out = [];
  if (o.far?.from != null) out.push(I18n.t('nav.farFrom', 'The nearest stop is {d} from where you’re starting', { d: formatDistance(o.far.from) }));
  if (o.far?.to != null) out.push(I18n.t('nav.farTo', 'The nearest stop is {d} from where you’re going', { d: formatDistance(o.far.to) }));
  return out;
}

function navOptionItem(o, i) {
  // The rides in order, with a pin where the stop on the way comes.
  const chips = o.walkOnly ? `<span class="busChip">${ico('walk')} ${escapeHtml(I18n.t('trip.walk', 'Walk'))}</span>`
    : wayHalves(o).map((legs) => legs.filter((l) => l.mode !== 'walk').map(legChip)).reduce((all, half) => [...all, `<span class="busChip viaChip">${ico('pin')} ${escapeHtml(I18n.t('settings.stop', 'Stop'))}</span>`, ...half]).join(legArrow);
  const notes = o.via ? [I18n.t('nav.stopAt', 'Stop at {place}', { place: viaName(o) })] : [];
  if (o.onemapMinutes != null) notes.push(I18n.t('nav.onemapMin', 'OneMap ~{m} min', { m: o.onemapMinutes }));
  if (o.source === 'onemap') notes.push(I18n.t('nav.foundByOnemap', 'Found by OneMap'));
  // With a time picked, the clock times lead and the minutes go with the rest.
  const lead = nav.when ? navClocks(o) : I18n.t('planner.aboutMin', '~{m} min', { m: o.minutes });
  const detail = [...(nav.when ? [I18n.t('planner.aboutMin', '~{m} min', { m: o.minutes })] : []), navMixText(o), ...notes, navFare(o)].filter(Boolean).join(' · ');
  return `<button type="button" class="journeyItem${o.disrupted ? ' disrupted' : ''}" data-nav-option="${i}">` +
    navTags(o) +
    `<span class="journeyBuses">${chips}</span>` +
    `<span class="journeyMeta">${escapeHtml(lead)}</span>` +
    `<span class="journeyDetail">${escapeHtml(detail)}</span>` +
    (firstBus(o) ? `<span class="wayLive" data-way-live="${i}">${liveBlock(o)}</span>` : '') +
    (o.disrupted ? `<span class="journeyWarn">${ico('alert')} ${escapeHtml(I18n.t('nav.disruptedLine', 'A line on this journey has a disruption'))}</span>` : '') +
    endsNotice(o).map((t) => `<span class="journeyWarn shuttleEnds">${ico('alert')} ${escapeHtml(t)}</span>`).join('') +
    farNotes(o).map((t) => `<span class="journeyWarn">${ico('walk')} ${escapeHtml(t)}</span>`).join('') +
    (navTooLate(o) ? `<span class="journeyWarn">${ico('alert')} ${escapeHtml(I18n.t("planner.tooLateBy", "Too late: you'd have had to leave by {time}", { time: When.clock(When.span(nav.when, o.minutes).leave) }))}</span>` : '') +
    o.legs.filter((l) => l.lastBus).map((l) => `<span class="journeyWarn">${ico('alert')} ${escapeHtml(I18n.t('nav.lastFrom', 'Last {no} from {stop} at {time}', { no: l.route, stop: l.from?.name || I18n.t('nav.itsStop', 'its stop'), time: l.lastBus }))}</span>`).join('') +
    o.legs.filter((l) => l.lastTrain).map((l) => `<span class="journeyWarn">${ico('alert')} ${escapeHtml(lastTrainText(l))}</span>`).join('') +
    // Why it's slower, in a line; tapped, the way's own page has it on the map.
    o.legs.filter((l) => l.traffic).map((l) => `<span class="journeyTraffic">${ico('alert')} ${escapeHtml(I18n.t('stop.svc.way.title', 'Bus {no}: {way}', { no: l.route, way: trafficText(l.traffic) }))}</span>`).join('') +
    `</button>`;
}

// A train ride whose train is one of the day's last three there (api/_nav/last-trains.js): which
// of them, as the train times mark them, and when the last one leaves.
function lastTrainText(leg) {
  const words = { to: placeName(leg.to), from: placeName(leg.from), time: leg.lastTrain };
  return leg.lastTrainRank === 3 ? I18n.t('nav.lastTrain3From', '3rd last train to {to} from {from}. The last is at {time}', words)
    : leg.lastTrainRank === 2 ? I18n.t('nav.lastTrain2From', '2nd last train to {to} from {from}. The last is at {time}', words)
    : I18n.t('nav.lastTrainFrom', 'Last train to {to} from {from} at {time}', words);
}

// A station by its own name: OneMap's ways, and navs saved before api/_nav/onemap-check.js
// named them as the router does, say "PASIR RIS MRT STATION" (help desk #6).
const STATION_SUFFIX = /\s+(?:MRT|LRT)(?:\s+STATION)?(?:\s*\/\s*(?:MRT|LRT)(?:\s+STATION)?)?\s*$/i;
function stationName(name) {
  const s = String(name || '').replace(STATION_SUFFIX, '').trim();
  return /[a-z]/.test(s) ? s : s.toLowerCase().replace(/(^|[\s(/-])\S/g, (c) => c.toUpperCase());
}
const placeName = (p) => (p?.kind === 'station' ? `${stationName(p.name)} station`
  : STATION_SUFFIX.test(p?.name || '') ? `${stationName(p.name)} station`
  : p?.name ? `${p.name}${p.code && p.kind === 'stop' ? ` (${p.code})` : ''}` : '');
// A way's stop on the way by name (fetchWays), and any place on a way, that stop included:
// the walks to and from it end and start at it (api/_nav/via.js), marked `via`.
const viaName = (o) => o?.via?.label || nav.via?.label || 'your stop';
const wayPlaceName = (o, p) => (p?.via ? viaName(o) : placeName(p));
// A walk's end at a station, by its exit (js/nav-core/router.js, toExit and fromExit): "Tampines
// station, Exit B", or the station alone where the exit has no name. And where it is: the exit's
// point, or the place's own without one.
const exitPlaceName = (o, p, exit) => (exit?.name ? I18n.t('nav.stationExit', '{station}, Exit {exit}', { station: wayPlaceName(o, p), exit: exit.name }) : wayPlaceName(o, p));
const exitPoint = (p, exit) => (exit?.lat != null && exit?.lng != null ? { ...p, lat: exit.lat, lng: exit.lng } : p);
// A way's stop on the way as a place, { label, lat, lng }: where its walks to and from it meet,
// or Navigate's own stop; null if neither has a point.
function viaPlace(o) {
  const p = [o.legs[o.via.leg - 1]?.to, o.legs[o.via.leg]?.from].find((x) => x?.via && x.lat != null) || nav.via;
  return p?.lat != null && p?.lng != null ? { label: viaName(o), lat: Number(p.lat), lng: Number(p.lng) } : null;
}

async function renderNavOption(o) {
  const body = $('#navBody');
  const token = nav.token;
  if (nav.walksFor !== o) {
    nav.walksFor = o;
    nav.walksOpen = new Set();
    nav.doorsOpen = new Set();
  }
  const head =
    `<div class="plannerNav">` +
    `<button type="button" class="iconBtn" data-nav-action="back">${ico('back')} ${escapeHtml(I18n.t('nav.allWays', 'All ways'))}</button>` +
    // Here as well as in the card's header, which has scrolled away by the time you're
    // reading a way on a phone; the route planner has its Refresh in the same place.
    `<button type="button" class="iconBtn" data-nav-action="refresh">${escapeHtml(I18n.t('nav.refresh', 'Refresh'))}</button>` +
    (changingTrip()
      ? `<button type="button" class="btn" data-nav-action="trip">${ico('pin')} ${escapeHtml(I18n.t('nav.goThisWay', 'Go this way'))}</button>`
      : `<button type="button" class="btn" data-nav-action="trip">${ico('bell')} ${escapeHtml(I18n.t('nav.startTrip', 'Start trip'))}</button>`) +
    `</div>` +
    // A shuttle on the way that's ending, first of all.
    endsNotice(o).map((t) => `<p class="journeyWarn shuttleEnds">${ico('alert')} ${escapeHtml(t)}</p>`).join('') +
    (o.offline ? `<p class="navOffline">${ico('alert')} ${escapeHtml(I18n.t('nav.plannedOffline', 'Planned offline: times are estimates.'))}</p>` : '') +
    `<p class="journeyHead">${escapeHtml(I18n.t('planner.aboutMin', '~{m} min', { m: o.minutes }))} · ${escapeHtml(navMixText(o))}${o.onemapMinutes != null ? ` · ${escapeHtml(I18n.t('nav.onemapMin', 'OneMap ~{m} min', { m: o.onemapMinutes }))}` : ''}` +
    `${navFare(o) ? ` · <span title="${escapeHtml(navFareNote())}">${escapeHtml(navFare(o))}</span>` : ''}</p>` +
    farNotes(o).map((t) => `<p class="journeyWarn">${ico('walk')} ${escapeHtml(t)}.</p>`).join('') +
    // Leaving now: a bus of the way gone for the day since it was planned, said before anything.
    (!nav.when && wayStopped(o, Date.now()) ? `<p class="journeyWarn">${ico('alert')} ${escapeHtml(wayStoppedText(wayStopped(o, Date.now())))}</p>` : '') +
    (nav.when
      ? navTooLate(o)
        ? `<p class="journeyWarn">${ico('alert')} ${escapeHtml(I18n.t("planner.tooLateLeave", "To arrive by {time} you'd have had to leave by {leave}.", { time: When.clock(When.atToMs(nav.when.at)), leave: When.clock(When.span(nav.when, o.minutes).leave) }))}</p>`
        : plannerStatus(I18n.t('nav.setOffArrive', 'Set off around {leave}, arrive around {arrive}.', { leave: When.clockDay(When.span(nav.when, o.minutes).leave), arrive: When.clock(When.span(nav.when, o.minutes).arrive) }))
      : '');

  // Live timings only when setting off soon enough for them to be the buses you'd catch;
  // otherwise each bus is timed by the clock, from when the router has it boarded.
  const leaveMs = When.span(nav.when, o.minutes).leave;
  // Planned offline (planOnPhone), there are none to fetch.
  const live = !o.offline && (!nav.when || When.liveLead(leaveMs) != null);

  // The stop on the way, between the walk or ride that reaches it and the one that leaves it.
  const viaStep = o.via
    ? `<li class="step stepArrive">${ico('pin')}<span>${escapeHtml(I18n.t('nav.stopAround', 'Stop at {place}, around {time}', { place: viaName(o), time: When.clock(leaveMs + o.via.minutes * 60000) }))}</span></li>`
    : '';
  // Every bus leg's stops and road on the live map, with its traffic: a button of its own, so
  // it's there whether or not the bus is slowed, and plainly something to tap.
  const routeButton = (leg, k) => leg.path?.length >= 2
    ? `<button type="button" class="iconBtn" data-nav-route="${k}">${ico('map')} ${escapeHtml(I18n.t('nav.routeMap', 'Route on the map'))}</button>`
    : '';
  const legStep = (leg, k, timings) => {
    if (leg.mode === 'walk') {
      const where = k === o.legs.length - 1 ? escapeHtml(nav.to?.label || I18n.t('nav.theEnd', 'the end')) : escapeHtml(exitPlaceName(o, leg.to, leg.toExit));
      // Out of a station by the exit nearest where the walk goes (js/nav-core/router.js).
      const out = leg.fromExit?.name
        ? `<span class="walkExit">${escapeHtml(I18n.t('nav.leaveByExit', 'Leave {station} by Exit {exit}.', { station: wayPlaceName(o, leg.from || o.legs[k - 1]?.to), exit: leg.fromExit.name }))}</span>`
        : '';
      return `<li class="step stepWalk">${ico('walk')}<div class="walkBody">` +
        out +
        `<span>${escapeHtml(I18n.t('nav.walkStep', 'Walk ~{m} m to {to}, ~{min} min', { m: leg.metres, to: '\u0000', min: Math.max(1, Math.round(leg.minutes)) })).replace('\u0000', where)}</span>` +
        walkDirections(o, k) +
        `</div></li>`;
    }
    if (leg.mode === 'train') {
      // Where to stand for the way off the platform, or the change across it (js/mrt-doors.js):
      // no change when it's to the stop on the way.
      const next = o.legs.slice(k + 1, k < o.via?.leg ? o.via.leg : undefined).find((l) => l.mode !== 'walk') || null;
      const doors = doorsPanel(window.MrtDoors?.plan(leg, next), window.MrtDoors?.tip(leg, next), leg.color, String(k));
      return `<li class="step stepLeg">` +
        `<div class="legHead">${legChip(leg)}<span>${escapeHtml(leg.name || leg.route)}</span></div>` +
        `<div class="legRide">${escapeHtml(leg.towards
          ? I18n.t('nav.trainRideTowards', 'From {from}, towards {towards}: {n} stops to {to}, ~{min} min', { from: placeName(leg.from), towards: leg.towards, n: leg.stops, to: placeName(leg.to), min: Math.round(leg.minutes) })
          : I18n.t('nav.trainRide', 'From {from}: {n} stops to {to}, ~{min} min', { from: placeName(leg.from), n: leg.stops, to: placeName(leg.to), min: Math.round(leg.minutes) }))}</div>` +
        ((nav.when || o.offline) && leg.board != null ? `<div class="legNote">${escapeHtml(I18n.t('nav.boardAround', 'Board around {time}.', { time: When.clock(leaveMs + leg.board * 60000) }))}</div>` : '') +
        // Setting off now: how crowded the station it's boarded at is (js/crowd.js).
        (live && window.Crowd ? Crowd.legHtml(leg, o.legs.slice(0, k).reverse().find((l) => l.mode !== 'walk')) : '') +
        // A lift out of service where it's boarded or left (js/lifts.js): today's list, so not
        // offline, when there's none to be had.
        (!o.offline && window.Lifts ? Lifts.legHtml(leg, o.legs.slice(0, k).reverse().find((l) => l.mode !== 'walk')) : '') +
        (() => {
          const trains = leg.board != null ? legTrainsHtml(leg, leaveMs + (leg.board - (leg.wait || 0)) * 60000) : '';
          // Until the ride's own trains are in (or with none to be had), the plan's last train.
          if (trains || !leg.lastTrain) return trains;
          const stop = leg.to?.name || I18n.t('nav.itsStop', 'its stop');
          return `<div class="legNote legWarn">${ico('alert')} ${escapeHtml(leg.lastTrainRank > 1
            ? I18n.t('nav.lastTrains', 'Only the last {n} trains to {stop} are left today. The last is at {time}.', { n: leg.lastTrainRank, stop, time: leg.lastTrain })
            : I18n.t('nav.lastTrain', 'Last train to {stop} from here today is at {time}. Don’t miss it.', { stop, time: leg.lastTrain }))}</div>`;
        })() +
        doors +
        (leg.disrupted ? `<div class="legNote legWarn">${ico('alert')} ${escapeHtml(I18n.t('nav.disrupted', 'LTA reports a disruption on this line. Check Service alerts.'))}</div>` : '') +
        `</li>`;
    }
    // A shuttle: its timetable's average wait, and what it costs; no LTA timings. The stop's
    // button opens its shuttle times (script.js, loadStop).
    if (leg.campus) {
      return `<li class="step stepLeg">` +
        `<div class="legHead">${legChip(leg)}<span>${escapeHtml(leg.stops === 1 ? I18n.t('nav.oneStopMin', '1 stop · ~{min} min', { min: Math.round(leg.minutes) }) : I18n.t('nav.stopsMin', '{n} stops · ~{min} min', { n: leg.stops, min: Math.round(leg.minutes) }))}</span></div>` +
        `<div class="legRide">${escapeHtml(I18n.t('nav.busRideTowards', 'From {from} to {to}, towards {towards}', { from: placeName(leg.from), to: placeName(leg.to), towards: leg.towards }))}</div>` +
        (leg.board != null ? `<div class="legNote">${escapeHtml(I18n.t('nav.shuttle.board', 'Board around {time}, after the timetable’s average wait.', { time: When.clock(leaveMs + leg.board * 60000) }))}</div>` : '') +
        `<div class="legNote">${escapeHtml([leg.campus.label || I18n.t('campus.routeTitle', '{uni} shuttle {route}', { uni: leg.campus.name, route: leg.route }), shuttleTerms(leg.campus)].filter(Boolean).join(' · '))}</div>` +
        (leg.from?.code ? `<button type="button" class="iconBtn" data-nav-stop="${escapeHtml(leg.from.code)}">${ico('clock')} ${escapeHtml(I18n.t('nav.shuttle.times', 'Shuttle times at {stop}', { stop: leg.from.name }))}</button>` : '') +
        routeButton(leg, k) +
        `</li>` +
        navCrossingSteps(leg);
    }
    const t = timings[k];
    const board = (nav.when || o.offline) && leg.board != null
      ? `<div class="legNote">${escapeHtml(I18n.t('nav.boardAroundWait', 'Board around {time}, after an average wait.', { time: When.clock(leaveMs + leg.board * 60000) }))}</div>`
      : '';
    const etas = !live ? board
      : t === undefined ? `${board}<div class="legNote">${escapeHtml(I18n.t('nav.loadingLive', 'Loading live timings…'))}</div>`
      : t ? `${board}<div class="legLive"><span class="legLiveHead"><span class="liveDot" aria-hidden="true"></span>${escapeHtml(I18n.t('nav.liveStraight', 'Live · buses straight to {stop}', { stop: leg.to?.name || I18n.t('nav.itsStop', 'its stop') }))}</span>` +
        `<span class="wayBuses">${liveRows(leg, t)}</span></div>`
      : `${board}<div class="legNote">${escapeHtml(I18n.t('nav.noLive', 'No live timings for this bus right now.'))}</div>`;
    return `<li class="step stepLeg">` +
      `<div class="legHead">${legChip(leg)}<span>${escapeHtml(leg.stops === 1 ? I18n.t('nav.oneStopMin', '1 stop · ~{min} min', { min: Math.round(leg.minutes) }) : I18n.t('nav.stopsMin', '{n} stops · ~{min} min', { n: leg.stops, min: Math.round(leg.minutes) }))}</span></div>` +
      `<div class="legRide">${escapeHtml(leg.towards
        ? I18n.t('nav.busRideTowards', 'From {from} to {to}, towards {towards}', { from: placeName(leg.from), to: placeName(leg.to), towards: leg.towards })
        : I18n.t('nav.busRide', 'From {from} to {to}', { from: placeName(leg.from), to: placeName(leg.to) }))}</div>` +
      etas +
      (leg.lastBus ? `<div class="legNote legWarn">${ico('alert')} ${escapeHtml(I18n.t('nav.lastBus', 'Last {no} from here today is at {time}. Don’t miss it.', { no: leg.route, time: leg.lastBus }))}</div>` : '') +
      (leg.traffic ? `<button type="button" class="legTraffic" data-nav-traffic="${k}">${ico('alert')}<span>${escapeHtml(trafficText(leg.traffic))} <u>${escapeHtml(I18n.t('trip.seeOnMap', 'See it on the map'))}</u></span></button>` : '') +
      (leg.from?.code ? `<button type="button" class="iconBtn" data-nav-stop="${escapeHtml(leg.from.code)}" data-nav-bus="${escapeHtml(leg.route)}" data-nav-leg="${k}">${ico('bus')} ${escapeHtml(I18n.t('planner.timingsAt', '{bus} timings at {stop}', { bus: directAlong(leg).join(', '), stop: leg.from.name }))}</button>` : '') +
      routeButton(leg, k) +
      `</li>` +
      navCrossingSteps(leg);
  };
  const steps = (timings = {}) => o.legs.map((leg, k) => (k === o.via?.leg ? viaStep : '') + legStep(leg, k, timings)).join('');

  let shown = undefined;
  const draw = (timings) => {
    shown = timings;
    body.innerHTML = head + `<ol class="journeySteps">${steps(timings)}</ol>` +
      `<p class="estimateNote">${live
        ? I18n.t('nav.estimated_times.description', 'Train times are estimates from distance. Bus timings are live from LTA.')
        : o.offline
          ? I18n.t('nav.estOffline', 'Times are estimates from distance, with an average wait to board. Live bus timings show here when you reconnect.')
          : I18n.t('nav.estLater', 'Times are estimates from distance, with an average wait to board. Live bus timings show here from half an hour before you set off.')}</p>`;
  };
  draw();
  // The doors for its train rides, drawn in once they're in, if it's still this way on show.
  if (window.MrtDoors && !MrtDoors.ready() && o.legs.some((l) => l.mode === 'train')) {
    MrtDoors.load().then(() => { if (token === nav.token && nav.option === o && MrtDoors.ready()) draw(shown); });
  }
  // Its train rides' times (js/trains.js), drawn in the same way; a kept copy when offline.
  const trainFroms = window.Trains ? [...new Set(o.legs.filter((l) => l.mode === 'train' && l.from?.code).map((l) => l.from.code))] : [];
  const wanted = trainFroms.filter((c) => !navTrains.has(Trains.codesKey(c.split('/'))));
  if (wanted.length) {
    Promise.all(wanted.map((c) => Trains.load(c.split('/')).then((d) => navTrains.set(Trains.codesKey(c.split('/')), d)))).then(() => {
      if (token === nav.token && nav.option === o) draw(shown);
    });
  }
  // The crowd at its stations now, and lifts out of service, drawn in the same way.
  if (live && window.Crowd && trainFroms.length) {
    Crowd.load().then(() => { if (token === nav.token && nav.option === o) draw(shown); }).catch(() => {});
  }
  if (!o.offline && window.Lifts && trainFroms.length) {
    Lifts.load().then(() => { if (token === nav.token && nav.option === o) draw(shown); }).catch(() => {});
  }
  if (!live) return;

  // Every bus at each bus leg's stop, for the others that go straight to where it's left too
  // (directAlong), each with its next three and how full it is.
  const busLegs = o.legs.map((l, k) => [l, k]).filter(([l]) => l.mode === 'bus' && !l.campus && l.from?.code);
  const routes = window.BusNet && !BusNet.isReady() ? BusNet.load().catch(() => {}) : null;
  const [, ...results] = await Promise.allSettled([routes, ...busLegs.map(([l]) => fetchArrivals(l.from.code))]);
  if (token !== nav.token || nav.option !== o) return;
  const timings = {};
  busLegs.forEach(([l, k], j) => {
    const r = results[j];
    const services = r.status === 'fulfilled' ? r.value?.services || [] : [];
    timings[k] = services.length ? { at: Date.now(), services } : null;
    if (timings[k]) navLive.set(l.from.code, timings[k]);
  });
  draw(timings);
}

// A bus leg's crossings of the Causeway (/api/nav's `customs`): get off, through both
// checkpoints, on again, with the minutes the way counts for it.
function navCrossingSteps(leg) {
  return (leg.customs || []).map((c) => {
    const v = { from: stopText(c.from), to: stopText(c.to), m: c.minutes, byTime: LS.getCustoms() === 'auto' ? I18n.t('planner.byTimeOfDay', ', by the time of day') : '' };
    return `<li class="step stepWalk">${ico('flag')}<span>${escapeHtml(c.way === 'out'
      ? I18n.t("planner.crossOut", "Get off at {from} and clear Singapore's immigration, ride any bus across to {to} and clear Malaysia's, then get on again: ~{m} min for both{byTime}.", { ...v })
      : I18n.t("planner.crossIn", "Get off at {from} and clear Malaysia's immigration, ride any bus across to {to} and clear Singapore's, then get on again: ~{m} min for both{byTime}.", { ...v }))}</span></li>`;
  }).join('');
}

// Directions for a walk, from where it starts to where it ends: the start of the nav or the stop
// or station the last ride got off at, to the next one or the end. Like a stop's Directions
// (renderStopTools in script.js), the button opens into the live map (js/map.js) and links to
// Citymapper and Google Maps (MAP_APPS).
// A walk to or from a station goes to or from the exit nearest its other end (toExit, fromExit).
function walkDirections(o, k) {
  const leg = o.legs[k];
  const from = exitPoint(leg.from || o.legs[k - 1]?.to || nav.from, leg.fromExit);
  const last = k === o.legs.length - 1;
  const to = last ? nav.to : exitPoint(leg.to, leg.toExit);
  if (to?.lat == null || to?.lng == null) return '';
  const dest = { lat: to.lat, lng: to.lng, n: to.label || (last ? wayPlaceName(o, to) : exitPlaceName(o, leg.to, leg.toExit)) };
  const opts = { from: from?.lat != null && from?.lng != null ? from : null, walk: true };
  if (!nav.walksOpen.has(k)) {
    return `<button type="button" class="iconBtn" data-nav-walk="${k}">${ico('navigate')} ${escapeHtml(I18n.t('stop.tool.directions', 'Directions'))}</button>`;
  }
  return `<div class="walkApps">` +
    `<button type="button" class="iconBtn" data-live-map="${escapeHtml(JSON.stringify(dest))}">${ico('map')} ${escapeHtml(I18n.t('trip.live_map', 'Live map'))}</button>` +
    MAP_APPS.map((app) =>
      `<a class="iconBtn" href="${escapeHtml(directionsUrl(dest, app.id, opts))}" target="_blank" rel="noopener noreferrer">${ico('navigate')} ${escapeHtml(app.label)}</a>`
    ).join('') + `</div>`;
}

// ---- Favourite navs ----

// A saved nav is its two ends and its stop on the way, if it has one: A to B and A to B by way
// of C are two favourites, and so are a nav and its reverse, like a route. Synced with the stop
// (js/sync.js), and the bot keeps it too.
const sameVia = (a, b) => (a?.lat != null && a?.lng != null ? b?.lat != null && b?.lng != null && coord(a) === coord(b) : !(b?.lat != null && b?.lng != null));
const sameNav = (n, from, to, via = null) => from && to && coord(n.from) === coord(from) && coord(n.to) === coord(to) && sameVia(n.via, via);
// Where you are is saved as the spot it was, named after the nearest stop ("Near Opp Waterfront
// Waves"), as a favourite can't follow you. In step with the app's _pinned (nav_page.dart).
const navEnd = (p) => ({ label: isHereLabel(p.label) ? pinnedLabel(p) : p.label, lat: p.lat, lng: p.lng });
function pinnedLabel(p) {
  const near = typeof stopsNear === 'function' ? stopsNear(p.lat, p.lng, 1)[0] : null;
  const name = near && typeof stopsIndex !== 'undefined' ? stopsIndex?.[near.code]?.n : null;
  return name ? I18n.t('history.near', 'Near {stop}', { stop: name }) : I18n.t('map.pinned', 'Pinned place');
}

function isFavNav(from, to, via = null) {
  return LS.getFavNavs().some((n) => sameNav(n, from, to, via));
}

function toggleFavNav(from, to, via = null) {
  if (!from || !to) return;
  const navs = LS.getFavNavs();
  if (navs.some((n) => sameNav(n, from, to, via))) {
    LS.setFavNavs(navs.filter((n) => !sameNav(n, from, to, via)));
  } else {
    navs.push({ from: navEnd(from), to: navEnd(to), ...(via?.lat != null && via?.lng != null && { via: navEnd(via) }) });
    LS.setFavNavs(navs);
  }
  // Its stations noted (or forgotten) now, from the ways on show, for Station lifts.
  window.Alerts?.noteNavStations(from, to, via, nav.options);
  renderFavs();
}

// Save nav and Refresh, in the card's header, once both ends are set.
function renderNavFav() {
  const btn = $('#navFavBtn');
  btn.hidden = !(nav.from && nav.to);
  $('#navRefresh').hidden = btn.hidden;
  if (!btn.hidden) setFavButton(btn, isFavNav(nav.from, nav.to, nav.via), I18n.t('nav.saveNav', 'Save nav'), I18n.t('stop.saved', 'Saved'));
  btn.title = nav.via ? I18n.t('nav.saveViaTitle', 'Save to favourites, with your stop on the way') : I18n.t('nav.save_to_favourites', 'Save to favourites');
}

// Refresh: the ways planned again, for new disruptions and the time of day, or, with one
// open, its buses' live timings. Shown busy until the answer is in.
async function refreshNav() {
  const btn = $('#navRefresh');
  if (btn.classList.contains('busy')) return;
  btn.classList.add('busy');
  try {
    await (nav.option ? renderNavOption(nav.option) : runNav());
  } finally {
    btn.classList.remove('busy');
  }
}

// ---- Trips, for the Get Off Alert ----

// The trip, from where you set off to where you're going: the walks as legs of their own
// (js/trip.js follows them as it does the rides), from the start to the first stop, between
// rides, and from the last stop to the end. A walk too short to follow (a change within a
// station), or with an end that isn't known, counts towards the ride before it, for a live ETA
// link (js/share.js), or before the first ride, towards the trip, for Your trips (js/history.js).
const WALK_LEG_MIN_M = 60;

// A bus leg's stop codes, one per point: from /api/nav, or for a nav saved before it sent them,
// from the bus's route once it's loaded (js/network.js). Null if neither fits.
function busCodes(l) {
  if (l.codes?.length === l.path.length) return l.codes;
  if (!window.BusNet?.isReady() || l.dir == null || !l.from?.code || !l.to?.code) return null;
  const stops = BusNet.runStops(l.route, l.dir);
  const i = stops.indexOf(l.from.code);
  const j = stops.indexOf(l.to.code, i + 1);
  const codes = i !== -1 && j !== -1 ? stops.slice(i, j + 1) : null;
  return codes?.length === l.path.length ? codes : null;
}

// A way with a stop on the way (`via`) is one trip, its two halves' legs in turn: the walk to
// the stop is named for it, and no time is counted there. The first leg after the stop is
// marked `afterVia` with the stop, { label, lat, lng }, so the trip (js/trip.js, goal) plans
// any other way to the stop while it's still ahead, not past it to the end.
function tripFromNav(o, to, from = nav.from) {
  const legs = [];
  let walkBefore = 0;
  let viaAt = -1;
  const at = (p) => (p?.lat != null && p?.lng != null ? [Number(p.lat), Number(p.lng)] : null);
  o.legs.forEach((l, k) => {
    if (o.via && k === o.via.leg) viaAt = legs.length;
    if (l.mode === 'walk') {
      // From and to a station's exit, the one nearest the walk's other end (js/nav-core/router.js).
      const startPlace = k === 0 ? from : l.from || o.legs[k - 1]?.to;
      const start = at(k === 0 ? from : exitPoint(startPlace, l.fromExit));
      const last = k === o.legs.length - 1;
      const endPlace = last ? to : l.to;
      const end = at(last ? endPlace : exitPoint(endPlace, l.toExit));
      if (start && end && (l.metres ?? WALK_LEG_MIN_M) >= WALK_LEG_MIN_M) {
        const startName = k === 0 ? from?.label || I18n.t('trip.whereSetOff', 'Where you set off') : exitPlaceName(o, startPlace, l.fromExit);
        const endName = last ? to?.label || placeName(endPlace) : exitPlaceName(o, endPlace, l.toExit);
        legs.push({
          kind: 'walk',
          label: I18n.t('trip.walk', 'Walk'),
          to: endName,
          points: [start, end],
          names: [startName, endName],
          minutes: Math.max(1, Math.round(l.minutes || 1)),
          wait: 0,
          walkAfter: 0,
        });
      } else if (legs.length) {
        legs[legs.length - 1].walkAfter += l.minutes || 0;
      } else {
        walkBefore += l.minutes || 0;
      }
      return;
    }
    if (!(l.path?.length >= 2)) return;
    legs.push({
      kind: l.mode,
      label: l.campus ? I18n.t('trip.shuttle', '{name} shuttle {no}', { name: l.campus.name, no: l.route })
        : l.mode === 'bus' ? I18n.t('trip.bus', 'Bus {no}', { no: l.route }) : l.lrt ? I18n.t('trip.lrt', '{line} LRT', { line: l.route }) : I18n.t('trip.line', '{line} Line', { line: l.route }),
      to: placeName(l.to),
      points: l.path,
      names: l.mode === 'train' ? (l.names || []).map(stationName) : l.names,
      minutes: l.minutes,
      wait: l.wait,
      walkAfter: 0,
      // For the server to find the bus while the app is in the background.
      // `codes`, each stop's, so the timeline's stops open their timings.
      // `usual`, its minutes without traffic (api/_nav/live.js), for timing it by the traffic.
      ...(l.mode === 'bus' && !l.campus && { service: l.route, board: l.from?.code, alight: l.to?.code, codes: busCodes(l), usual: l.usual }),
      // A shuttle bus: no LTA timings to follow it by (js/trip.js, which needs `service` for
      // them), only the plan's; its stops still open their shuttle times. `ends`, its last day
      // while it's ending, for the trip's notice (js/campus.js, endsNotice).
      ...(l.campus && { shuttle: { name: l.campus.name, colour: l.campus.colour, route: l.route, ...(l.campus.ends && { ends: l.campus.ends }) }, codes: busCodes(l) }),
      // The line, for Your trips' chips and Trip Modes.
      // Its stations' codes, for Last train soon (js/trip.js, watchLastTrain).
      ...(l.mode === 'train' && { route: l.route, color: l.color, lrt: !!l.lrt, trainFrom: l.from?.code, trainTo: l.to?.code }),
    });
  });
  const stop = o.via && legs[viaAt] ? viaPlace(o) : null;
  if (stop) legs[viaAt].afterVia = stop;
  return {
    title: to?.label ? I18n.t('trip.to', 'To {to}', { to: to.label }) : I18n.t('trip.toYourStop', 'To your stop'),
    legs,
    to: to ? { label: to.label, lat: to.lat, lng: to.lng } : null,
    from: from ? { label: from.label, lat: from.lat, lng: from.lng } : null,
    walkBefore,
  };
}
