// Syncing favourites, and everything else of yours, with another device or the Telegram bot,
// from the Settings modal.
//
// With another device, one shows a code (with a link and a QR code of it) and the other enters
// it. PeerJS's public broker introduces the two, then everything goes straight from one to the
// other over a WebRTC data channel, STUN only (js/p2p.js; docs/STUN-p2p-spec.md says why). When
// that can't open, as between two different networks, the guest tries once more through
// Cloudflare's relay, with short-lived keys from api/turn.js (docs/CFTURN-p2p-spec.md). The relay
// only passes on the encrypted channel. If it's switched off or unreachable, the guest says it
// couldn't reach the other device, as it did before there was one.
//
// With the Telegram bot, this device shows a code and the bot's /sync takes it: the bot can't
// join a WebRTC channel, so the same messages go through the site's server instead
// (js/sync-relay.js, api/sync.js), kept there 10 minutes at most. This device is the host.
//
// Once connected, each side sees the other's and ticks which to import, or which of its own to
// send over, or all of them. Copying only adds, except where there's only one of a thing (your
// name, your calendar's link, a setting): taking the other's replaces this one's. Nothing is
// ever removed. Closing Settings ends the session.
//
// Each side says which kinds it can keep (`kinds`), and only those are offered to it: the
// website has no routines, and the bot no trips. Whatever the bot and the website both keep,
// two devices sync too.
//
// Loaded before script.js and uses its helpers ($, LS, nameOf, ...), so nothing here runs until
// script.js calls initSync().
//
// The wire, on top of p2p.js's hello and bye:
//   { type: 'favs', favs, kinds }  either way: all of the sender's, on connecting (the host in
//                                  answer to hello) and whenever they change, and the kinds it
//                                  can keep (FAV_KINDS' `kind`, and `setting:<field>` for each
//                                  setting). One without `kinds` is from before there were any
//                                  beyond LEGACY_KINDS.
//   { type: 'add', id, favs }      either way: add these to yours
//   { type: 'added', id, count }   the answer to add, with how many were new there

const SYNC_HOST_KEY = 'sgbus_sync_host_code';
const SYNC_LAST_KEY = 'sgbus_sync_last_code';
// The code that last needed the relay, for this tab only (sessionStorage), so coming back to it
// goes straight through the relay rather than spending 15 seconds failing the direct way first.
const SYNC_RELAY_KEY = 'sgbus_sync_relay_code';
// How long a direct attempt runs before the relay's keys are fetched, ready in case it fails.
const SYNC_PREFETCH_MS = 5000;

// More than anybody saves, and it keeps one message to tens of kilobytes.
const SYNC_MAX_ITEMS = 500;

// How long a device has to answer an `add` before this one says it heard nothing. The bot
// longer, as both it and this device only check the relay every couple of seconds.
const SYNC_ACK_MS = 5000;
const SYNC_BOT_ACK_MS = 15000;

const FAV_KINDS = [
  // You: your name and birthday from Settings, as { field, value }. Keyed by value too, so one
  // that differs from the other device's is offered, and taking it replaces this device's;
  // the same one shows as already there. A device from before this ignores them.
  { kind: 'profile', list: 'profile', label: I18n.t('settings.you', 'You'), key: (p) => `profile:${p.field}=${p.value}` },
  { kind: 'stop',  list: 'stops',  label: I18n.t('favs.group.stops', 'Bus stops'), key: (s) => `stop:${s.code}` },
  { kind: 'bus',   list: 'buses',  label: I18n.t('favs.group.buses', 'Buses'),     key: (b) => `bus:${b}` },
  { kind: 'route', list: 'routes', label: I18n.t('sync.kind.routes', 'Routes'),    key: (r) => `route:${r.start}>${r.end}` },
  // A bus at one stop, and the lists you've made in Favourites (help desk #6, script.js). A
  // device from before these doesn't say it keeps them, so they aren't offered to it. A list
  // is keyed by its name and what's in it: taking one adds what it has to the list of that name.
  { kind: 'stopbus', list: 'stopBuses', label: I18n.t('favs.group.stopBuses', 'Buses at stops'), key: (b) => `stopbus:${b.code}/${b.service}` },
  { kind: 'favlist', list: 'favLists', label: I18n.t('sync.kind.lists', 'Lists'), key: (l) => `favlist:${l.name.toLowerCase()}=${[...l.items].sort().join(',')}` },
  // Navs, from Navigate (js/nav.js): two places and a stop on the way if there's one, keyed by
  // where they are. A device from before navs synced sends none and ignores these, so sync
  // still works between the two; one from before stops were kept takes the two ends.
  { kind: 'nav',   list: 'navs',   label: I18n.t('favs.group.navs', 'Navs'),      key: navKey },
  // Places (js/places.js): Home and Work as themselves, so one is only ever filled where it
  // isn't set, never replaced, and the rest by where they are. Trips (js/history.js) by id.
  // A device from before these sends none and ignores them, as with navs.
  { kind: 'place', list: 'places', label: I18n.t('settings.places', 'Places'),    key: (p) => Places.syncKey(p) },
  // The order your own places and your lists are in, and the icons they wear, as { field,
  // value }: 'places' (Places.arrangeValue) and 'lists' (favListsArrangeValue in script.js).
  // Keyed by value, as a setting is, so one that differs is offered, and taking it replaces
  // this device's whole order and every icon (Augy, 30 November 2026). A place or list itself
  // carries its icon too, for one that's new here. A device from before these ignores them.
  // 'stops' (Places.stopsValue) is every place's preferred stops: taking it gives each place
  // here the stops the other has for it. 'buses' (Places.busesValue), every place's buses, the
  // same. A device from before them isn't offered them.
  { kind: 'arrange', list: 'arrange', label: I18n.t('sync.kind.arrange', 'Order and icons'), key: (a) => `arrange:${a.field}=${a.value}` },
  { kind: 'trip',  list: 'trips',  label: I18n.t('sync.kind.trips', 'Trips'),     key: (t) => `trip:${t.id}` },
  // Past searches (js/recents.js), merged in by when each was searched.
  { kind: 'search', list: 'searches', label: I18n.t('sync.kind.searches', 'Past searches'), key: (r) => `search:${Recents.syncKey(r)}` },
  // The Android app's routines and last bus reminders (js/reminders.js), the bot's routines too.
  { kind: 'routine', list: 'routines', label: I18n.t('settings.routines', 'Routines'), key: (r) => `routine:${r.code}@${r.time}/${[...r.days].sort().join('')}/${[...r.buses].sort().join(',')}` },
  { kind: 'lastbus', list: 'lastbus', label: I18n.t('settings.last_bus_reminders', 'Last bus reminders'), key: (r) => `lastbus:${r.code}/${r.service}` },
  // Your calendar's link (js/calendar.js), the bot's /calendar too. One of it, as with your name.
  // webcal:// is https://, as the bot keeps it.
  { kind: 'calendar', list: 'calendar', label: I18n.t('settings.calendar', 'Calendar'), key: (c) => `calendar:${c.url.replace(/^webcals?:\/\//i, 'https://')}` },
  // Settings, as { field, value }, each one as your name is (SYNC_SETTINGS below). Only those
  // changed from how they start, so taking another device's never just undoes a choice.
  { kind: 'setting', list: 'settings', label: I18n.t('settings.settings', 'Settings'), key: (s) => `setting:${s.field}=${s.value}` },
  // uwuCoins (js/coins.js): this device's balance, as { id, balance }, `id` this device's own
  // (Coins.syncId). Taking it adds that balance to yours (Augy, 10 November 2026): taken again
  // later, it's added again. The bot's /coins is the same.
  { kind: 'coins', list: 'coins', label: I18n.t('sync.kind.coins', 'uwuCoins'), key: (c) => `coins:${c.id}=${c.balance}` },
  // Easter eggs, feats and prestige (js/eggs.js; docs/prestige-spec.md): one item a device,
  // { level, eggs, ever, feats }, keyed by what's in it (Eggs.syncKey). Taking it merges and
  // takes nothing away (Eggs.merge); a feat new here is done without its coins. The bot keeps no
  // eggs, so it never says it keeps this kind. In step with the app's sync (flutter/lib/sync/).
  { kind: 'eggs', list: 'eggs', label: I18n.t('sync.kind.eggs', 'Easter eggs and feats'), key: (e) => Eggs.syncKey(e) },
  // Mini games' best scores (js/games.js; docs/mini-games-spec.md): one item a device, { best },
  // keyed by what's in it (MiniGames.syncKey). Taking it keeps the higher best of each game. The
  // bot keeps no games. In step with the app's sync.
  { kind: 'games', list: 'games', label: I18n.t('sync.kind.games', 'Mini games’ best scores'), key: (g) => MiniGames.syncKey(g) },
];

// What a device from before `kinds` keeps.
const LEGACY_KINDS = ['profile', 'stop', 'bus', 'route', 'nav', 'place', 'trip', 'search'];

const navPoint = (p) => `${Number(p.lat).toFixed(5)},${Number(p.lng).toFixed(5)}`;
function navKey(n) { return `nav:${navPoint(n.from)}>${navPoint(n.to)}${n.via ? `/via/${navPoint(n.via)}` : ''}`; }

// ---- Settings ----
// Each: what Settings calls it, its value as words, what it starts as, and how it's read and
// put in place, through the same buttons Settings has, so the page follows as if tapped.
// `here` is whether this device has it. The bot keeps only the two pins, Cycling and Bus times.

const tap = (selector) => document.querySelector(selector)?.click();
const onOff = (v) => (v === 'on' ? I18n.t('settings.on', 'On') : I18n.t('settings.off', 'Off'));
const TRAY_EXTRAS = ['explorer', 'simplygo', 'telegram', 'coffee', 'guide', 'nearstops', 'routines', 'card', 'receive', 'coins'];
// The pages "pages.off" keeps (js/main-screen.js): Glance's is "glance", as it was before.
const PAGES_OFF = () => MainScreen.CAN_HIDE.filter((n) => n !== 'glance');

const SYNC_SETTINGS = {
  'pin.stop': {
    label: I18n.t('settings.pin_favourite_stops_in_lists', 'Pin favourite stops in lists'), values: ['top', 'bottom'], start: 'top',
    text: (v) => (v === 'bottom' ? I18n.t('settings.bottom', 'Bottom') : I18n.t('settings.top', 'Top')),
    get: () => LS.getPin('stop'), set: (v) => tap(`[data-pin-kind="stop"] [data-pin="${v}"]`),
  },
  'pin.bus': {
    label: I18n.t('sync.set.pinBus', 'Pin favourite buses at a stop'), values: ['top', 'bottom'], start: 'top',
    text: (v) => (v === 'bottom' ? I18n.t('settings.bottom', 'Bottom') : I18n.t('settings.top', 'Top')),
    get: () => LS.getPin('bus'), set: (v) => tap(`[data-pin-kind="bus"] [data-pin="${v}"]`),
  },
  'bus.times': {
    label: I18n.t('settings.bus_times', 'Bus times'), values: ['mins', 'clock'], start: 'mins',
    text: (v) => (v === 'clock' ? I18n.t('settings.clock_time', 'Clock time') : I18n.t('settings.minutes_and_seconds', 'Minutes and seconds')),
    get: () => (LS.getClockTimes() ? 'clock' : 'mins'), set: (v) => tap(`[data-times="${v}"]`),
  },
  'theme.mode': {
    label: I18n.t('sync.set.mode', 'Light or dark'), values: () => window.MODE_PREFERENCES || [], start: 'light',
    text: (v) => ({ light: I18n.t('theme.light', 'Light'), dark: I18n.t('theme.dark', 'Dark'), time: I18n.t('sync.set.modeTime', 'By the time of day') })[v] || v,
    get: () => window.getModePreference?.() || 'light', set: (v) => window.applyMode?.(v),
  },
  'theme.colour': {
    label: I18n.t('sync.set.colour', 'Colour'), values: () => (window.COLOR_THEMES || []).map((t) => t.id), start: 'classic',
    text: (v) => (window.COLOR_THEMES || []).find((t) => t.id === v)?.label || v,
    get: () => window.getStoredColorTheme?.() || 'classic', set: (v) => window.applyColorTheme?.(v),
  },
  getoff: {
    label: I18n.t('settings.get_off_alert_on_a', 'Get Off Alert on a trip'), values: ['on', 'off'], start: 'on', text: onOff,
    get: () => (Trip.enabled() ? 'on' : 'off'), set: (v) => tap(`[data-getoff="${v}"]`),
  },
  earphones: {
    label: I18n.t('settings.get_off_alerts_sound', "Get Off Alert's sound"), values: ['on', 'off'], start: 'off',
    text: (v) => (v === 'on' ? I18n.t('settings.earphones_only', 'Earphones only') : I18n.t('settings.out_loud', 'Out loud')),
    here: () => Reminders.has('earphones'),
    get: () => (Reminders.earphonesOnly() ? 'on' : 'off'), set: (v) => tap(`[data-earphones="${v}"]`),
  },
  pip: {
    label: I18n.t('settings.pictureinpicture', 'Picture-in-picture'), values: ['on', 'off'], start: 'on', text: onOff,
    here: () => !!window.Pip?.available(),
    get: () => (Pip.enabled() ? 'on' : 'off'), set: (v) => tap(`[data-pip-pref="${v}"]`),
  },
  shake: {
    label: I18n.t('settings.shake_to_refresh', 'Shake to refresh'), values: ['on', 'off'], start: 'on', text: onOff,
    get: () => { try { return localStorage.getItem('sgbus_shake') === 'off' ? 'off' : 'on'; } catch { return 'on'; } },
    set: (v) => { try { localStorage.setItem('sgbus_shake', v); } catch { /* this visit only */ } tap(`[data-shake="${v}"]`); },
  },
  shakeBug: {
    label: I18n.t('settings.shake_to_report_a_bug', 'Shake to report a bug'), values: ['on', 'off'], start: 'on', text: onOff,
    get: () => { try { return localStorage.getItem('sgbus_shake_bug') === 'off' ? 'off' : 'on'; } catch { return 'on'; } },
    set: (v) => { try { localStorage.setItem('sgbus_shake_bug', v); } catch { /* this visit only */ } tap(`[data-shake-bug="${v}"]`); },
  },
  confetti: {
    label: I18n.t('settings.birthday_confetti', 'Birthday confetti'), values: ['on', 'off'], start: 'on', text: onOff,
    get: () => (LS.getConfetti() ? 'on' : 'off'), set: (v) => tap(`[data-confetti="${v}"]`),
  },
  snow: {
    label: I18n.t('settings.snow', 'Snow'), values: ['on', 'off'], start: 'on', text: onOff,
    get: () => (LS.getSnow() ? 'on' : 'off'), set: (v) => tap(`[data-snow="${v}"]`),
  },
  christmas: {
    label: I18n.t('settings.christmas', 'Christmas'), values: ['on', 'off'], start: 'on', text: onOff,
    get: () => (LS.getChristmas() ? 'on' : 'off'), set: (v) => tap(`[data-christmas="${v}"]`),
  },
  fireworks: {
    label: I18n.t('settings.fireworks', 'New Year fireworks'), values: ['on', 'off'], start: 'on', text: onOff,
    get: () => (LS.getFireworks() ? 'on' : 'off'), set: (v) => tap(`[data-fireworks="${v}"]`),
  },
  'fireworks.lny': {
    label: I18n.t('settings.fireworks_lny', 'Lunar New Year fireworks'), values: ['on', 'off'], start: 'on', text: onOff,
    get: () => (LS.getFireworksLny() ? 'on' : 'off'), set: (v) => tap(`[data-fireworks-lny="${v}"]`),
  },
  'fireworks.ndp': {
    label: I18n.t('settings.fireworks_ndp', 'National Day fireworks'), values: ['on', 'off'], start: 'on', text: onOff,
    get: () => (LS.getFireworksNdp() ? 'on' : 'off'), set: (v) => tap(`[data-fireworks-ndp="${v}"]`),
  },
  'fireworks.diwali': {
    label: I18n.t('settings.fireworks_diwali', 'Diwali fireworks'), values: ['on', 'off'], start: 'on', text: onOff,
    get: () => (LS.getFireworksDiwali() ? 'on' : 'off'), set: (v) => tap(`[data-fireworks-diwali="${v}"]`),
  },
  'tray.side': {
    label: I18n.t('settings.edge_tray_side', 'Edge Tray side'), values: ['left', 'right'], start: 'right',
    text: (v) => (v === 'left' ? I18n.t('settings.left', 'Left') : I18n.t('settings.right', 'Right')),
    get: () => (page.getAttribute('data-tray-side') === 'left' ? 'left' : 'right'), set: (v) => setTraySide(v),
  },
  // The buttons turned off, as "coffee telegram".
  'tray.hide': {
    label: I18n.t('sync.set.trayHide', 'Edge Tray buttons turned off'), start: '',
    ok: (v) => v.split(' ').filter(Boolean).every((n) => TRAY_EXTRAS.includes(n)),
    text: (v) => v.split(' ').filter(Boolean).map((n) => $(`#trayExtrasPick [data-tray-show="${n}"]`)?.textContent || n).join(', ') || I18n.t('sync.set.none', 'None'),
    get: () => [...trayHidden()].sort().join(' '),
    set: (v) => { const off = v.split(' '); for (const n of TRAY_EXTRAS) setTrayExtra(n, !off.includes(n)); },
  },
  restricted: {
    label: I18n.t('settings.restricted_areas', 'Restricted areas'), values: ['on', 'off'], start: 'off',
    text: (v) => (v === 'on' ? I18n.t('settings.i_have_a_pass', 'I have a pass') : I18n.t('settings.keep_out', 'Keep out')),
    get: () => (LS.getRestricted() ? 'on' : 'off'), set: (v) => tap(`[data-restricted="${v}"]`),
  },
  customs: {
    label: I18n.t('settings.immigration_time', 'Immigration time'), values: ['auto', '15', '30', '45', '60'], start: 'auto',
    text: (v) => (v === 'auto' ? I18n.t('settings.by_the_time', 'By the time') : v === '60' ? I18n.t('settings.1_hr', '1 hr') : I18n.t('time.min', '{m} min', { m: v })),
    get: () => LS.getCustoms(), set: (v) => tap(`[data-customs="${v}"]`),
  },
  bike: {
    label: I18n.t('settings.cycling', 'Cycling'), values: ['off', 'on'], start: 'off',
    text: (v) => (v === 'on' ? I18n.t('settings.i_have_a_bike', 'I have a bike') : I18n.t('settings.no_bike', 'No bike')),
    get: () => (LS.getBike() ? 'on' : 'off'), set: (v) => tap(`[data-bike="${v}"]`),
  },
  glance: {
    label: I18n.t('sync.set.glance', 'Next bus at a glance'), values: ['on', 'off'], start: 'on', text: onOff,
    get: () => (Glance.enabled() ? 'on' : 'off'), set: (v) => Glance.setEnabled(v === 'on'),
  },
  // The other pages turned off in Settings' Edge Tray buttons, as "alerts trips".
  'pages.off': {
    label: I18n.t('sync.set.pagesOff', 'Pages turned off'), start: '',
    ok: (v) => v.split(' ').filter(Boolean).every((n) => PAGES_OFF().includes(n)),
    text: (v) => v.split(' ').filter(Boolean).map((n) => MainScreen.label(n)).join(', ') || I18n.t('sync.set.none', 'None'),
    get: () => MainScreen.hidden().filter((n) => n !== 'glance').sort().join(' '),
    set: (v) => { const off = v.split(' '); for (const n of PAGES_OFF()) MainScreen.setShown(n, !off.includes(n)); },
  },
  // Custom home (js/main-screen.js). The default, Glance, is kept as "stop", as Opens on's
  // default was: what a version from before Glance was a page sends for its Bus timings, with
  // the glance at its top. Bus timings on its own is "timings", which such a version leaves be.
  start: {
    label: I18n.t('settings.custom_home', 'Custom home'), values: () => ['stop', ...MainScreen.IDS.filter((n) => n !== 'glance')], start: 'stop',
    text: (v) => MainScreen.label(v === 'stop' ? 'glance' : v),
    get: () => (MainScreen.home() === 'glance' ? 'stop' : MainScreen.home()),
    set: (v) => MainScreen.setHome(v === 'stop' ? 'glance' : v),
  },
  // How Navigate sorts its ways, and the fare type its fares are for (js/ways.js).
  'nav.sort': {
    label: I18n.t('nav.sort.label', 'Sort the ways'), values: ['best', 'fastest', 'walk', 'changes'], start: 'best',
    text: (v) => ({ best: I18n.t('nav.sort.best', 'Best'), fastest: I18n.t('nav.sort.fastest', 'Fastest'), walk: I18n.t('nav.sort.walk', 'Least walking'), changes: I18n.t('nav.sort.changes', 'Fewest changes') })[v] || v,
    get: () => Ways.getSort(),
    set: (v) => {
      Ways.setSort(v);
      if (document.querySelector('#navSection')?.hidden === false) window.renderNav?.();
    },
  },
  'nav.fare': {
    label: I18n.t('settings.fare_type', 'Fare type'), values: ['adult', 'student', 'senior', 'workfare'], start: 'adult',
    text: (v) => ({ adult: I18n.t('fare.adult', 'Adult'), student: I18n.t('fare.student', 'Student'), senior: I18n.t('fare.seniorShort', 'Senior or PwD'), workfare: I18n.t('fare.workfare', 'Workfare') })[v] || v,
    get: () => Ways.getFareType(), set: (v) => tap(`[data-fare="${v}"]`),
  },
  // Settings' Preferred buses, going anywhere (js/ways.js), as "228 69". A place's own go with
  // the "buses" arrangement.
  'nav.buses': {
    label: I18n.t('settings.preferred_buses', 'Preferred buses'), start: '',
    ok: (v) => { const list = v.split(' '); return list.length <= 20 && Ways.parseBuses(v).join(' ') === v; },
    text: (v) => v.split(' ').filter(Boolean).join(', ') || I18n.t('sync.set.none', 'None'),
    get: () => Ways.preferred().join(' '),
    set: (v) => {
      Ways.setPreferred(v.split(' ').filter(Boolean));
      const box = document.querySelector('#setPrefBuses');
      if (box) box.value = Ways.preferred().join(', ');
      if (document.querySelector('#navSection')?.hidden === false) window.renderNav?.();
    },
  },
  'nav.mode': {
    label: I18n.t('sync.set.navMode', 'Navigate opens on'), values: ['all', 'bus'], start: 'all',
    text: (v) => (v === 'bus' ? I18n.t('nav.bus_only', 'Bus only') : I18n.t('nav.bus_and_train', 'Bus and train')),
    get: () => { try { return localStorage.getItem('sgbus_nav_mode') === 'bus' ? 'bus' : 'all'; } catch { return 'all'; } },
    set: (v) => { try { localStorage.setItem('sgbus_nav_mode', v); } catch { /* opens on Bus and train */ } },
  },
};

const settingValues = (s) => (typeof s.values === 'function' ? s.values() : s.values);
const settingOk = (field, value) => {
  const s = SYNC_SETTINGS[field];
  if (!s || typeof value !== 'string' || value.length > 100) return false;
  return s.ok ? s.ok(value) : settingValues(s).includes(value);
};
const settingHere = (field) => !SYNC_SETTINGS[field].here || SYNC_SETTINGS[field].here();

function ownSettings() {
  return Object.entries(SYNC_SETTINGS)
    .filter(([field, s]) => settingHere(field) && s.get() !== s.start)
    .map(([field, s]) => ({ field, value: s.get() }));
}

// The kinds this device keeps, for the other side to offer only those.
function ownKinds() {
  return [
    ...LEGACY_KINDS, 'calendar', 'stopbus', 'favlist', 'coins', 'eggs', 'games', ...ARRANGE_FIELDS.map((f) => `arrange:${f}`),
    ...(Reminders.has('routines') ? ['routine'] : []),
    ...(Reminders.has('lastbus') ? ['lastbus'] : []),
    ...Object.keys(SYNC_SETTINGS).filter(settingHere).map((field) => `setting:${field}`),
  ];
}

const keeps = (kinds, { kind, item }) => kinds.includes(kind === 'setting' ? `setting:${item.field}` : kind === 'arrange' ? `arrange:${item.field}` : kind);

// The arrangements a device can keep: its own places', its lists', and its places' preferred
// stops and buses.
const ARRANGE_FIELDS = ['places', 'lists', 'stops', 'buses'];
function ownArrange() {
  const out = [];
  const places = Places.arrangeValue();
  if (places) out.push({ field: 'places', value: places });
  const stops = Places.stopsValue();
  if (stops) out.push({ field: 'stops', value: stops });
  const buses = Places.busesValue();
  if (buses) out.push({ field: 'buses', value: buses });
  const lists = favListsArrangeValue();
  if (lists) out.push({ field: 'lists', value: lists });
  return out;
}
const arrangeOk = (a) => typeof a?.value === 'string' && a.value.length <= 20000
  && (a.field === 'places' ? !!Places.cleanArrange(a.value) : a.field === 'lists' ? !!cleanFavListsArrange(a.value) : a.field === 'stops' ? !!Places.cleanStops(a.value) : a.field === 'buses' ? !!Places.cleanBuses(a.value) : false);

const sync = {
  role: null,        // 'host' | 'guest' | 'bot' (hosting for the Telegram bot) while a session runs
  conn: null,        // its P2P.Host, P2P.Guest or BotRelay
  status: 'idle',
  theirs: null,      // the other side's favourites, once they've arrived
  theirKinds: LEGACY_KINDS, // what the other side keeps
  tab: 'import',
  picked: { import: new Set(), export: new Set() },
  cat: { import: 'all', export: 'all' }, // the kind on show in each tab (FAV_KINDS' `kind`), or 'all'
  pending: new Map(), // add id -> timer, for sends not yet answered
  lastId: 0,
  retriedTaken: false,
  droppedCode: '',   // a guest's code whose channel dropped, to reconnect on return
  relay: false,      // a guest trying, or connected, through the relay attempt
  relayed: false,    // its channel does go through the relay (not every relay attempt's does)
  attempt: 0,        // counts a guest's attempts, so a late answer from an old one is ignored
  prefetch: null,    // the relay's servers being fetched while a slow direct attempt runs
  prefetchTimer: 0,
  wakeLock: null,
};

function initSync() {
  $('#syncHostBtn').addEventListener('click', () => {
    sync.retriedTaken = false;
    startHosting();
  });
  $('#syncBotBtn').addEventListener('click', startBotSync);
  $('#syncBotCommand').addEventListener('click', () => {
    navigator.clipboard?.writeText($('#syncBotCommand').textContent)
      .then(() => showSyncNote(I18n.t('sync.commandCopied', 'Command copied. Paste it to the bot.')))
      .catch(() => {});
  });
  $('#syncJoinBtn').addEventListener('click', () => joinSync($('#syncCodeInput').value));
  $('#syncCodeInput').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') joinSync(e.target.value);
  });
  $('#syncCode').addEventListener('click', copySyncLink);
  $('#syncNewCode').addEventListener('click', () => newHostCode());
  $('#syncEnd').addEventListener('click', stopSync);

  $('#syncTabs').addEventListener('click', (e) => {
    const tab = e.target.closest('[data-sync-tab]');
    if (!tab) return;
    sync.tab = tab.dataset.syncTab;
    renderSyncList();
    $('#syncList').scrollTop = 0;
  });
  $('#syncList').addEventListener('change', (e) => {
    const key = e.target.dataset.syncKey;
    if (!key) return;
    const picked = sync.picked[sync.tab];
    if (e.target.checked) picked.add(key);
    else picked.delete(key);
    renderSyncPicks();
  });
  $('#syncCats').addEventListener('click', (e) => {
    const cat = e.target.closest('[data-sync-cat]');
    if (!cat) return;
    sync.cat[sync.tab] = cat.dataset.syncCat;
    renderSyncList();
    $('#syncList').scrollTop = 0;
  });
  // Ticks or unticks what's on show: the kind picked, or everything. Ticks in other kinds stay.
  $('#syncAll').addEventListener('change', (e) => {
    const picked = sync.picked[sync.tab];
    for (const { key } of shownAvailable()) {
      if (e.target.checked) picked.add(key);
      else picked.delete(key);
    }
    $$('#syncList [data-sync-key]:not(:disabled)').forEach((box) => { box.checked = picked.has(box.dataset.syncKey); });
    renderSyncPicks();
  });
  $('#syncGo').addEventListener('click', copyPicked);

  // A session belongs to the open Settings modal, so nothing is left running out of sight.
  $('#settingsModal').addEventListener('modalclose', () => {
    stopSync();
    showSyncStatus('');
    showSyncNote('');
  });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    // The browser lets go of the wake lock whenever the page is hidden.
    if (sync.role) holdScreenOn();
    // Back from the background with a channel that died meanwhile. An unreachable one isn't
    // retried: the network hasn't changed, so the result wouldn't either.
    else if (sync.droppedCode && !$('#settingsModal').classList.contains('hidden')) joinSync(sync.droppedCode);
  });

  renderSync();
}

// Called as Settings opens: the last code this device joined with, ready to use again.
function prepareSync() {
  if (!sync.role && !$('#syncCodeInput').value) $('#syncCodeInput').value = readSyncKey(SYNC_LAST_KEY);
  renderSync();
}

// A link from another device's QR code (#sync/CODE): the code filled in, waiting for a tap on
// Connect rather than connecting outright, since connecting shows this device's favourites to
// whoever made the link. Settings opens straight on its Sync group (script.js).
function openSyncLink(code) {
  history.replaceState(null, '', location.pathname + location.search);
  openSettings('sync');
  if (sync.role) return;
  $('#syncCodeInput').value = P2P.normaliseCode(code);
  showSyncStatus(I18n.t('sync.tapConnect', 'Tap Connect to sync with the device showing this code.'), 'busy');
  $('#syncJoinBtn').scrollIntoView({ block: 'nearest' });
  $('#syncJoinBtn').focus({ preventScroll: true });
}

// ---- Storage ----

function readSyncKey(key) {
  try { return localStorage.getItem(key) || ''; } catch { return ''; }
}

function writeSyncKey(key, value) {
  try {
    if (value) localStorage.setItem(key, value);
    else localStorage.removeItem(key);
  } catch { /* private mode: codes just aren't remembered */ }
}

// This tab's sessionStorage, which can throw (storage switched off).
function readSessionKey(key) {
  try { return sessionStorage.getItem(key) || ''; } catch { return ''; }
}
function writeSessionKey(key, value) {
  try {
    if (value) sessionStorage.setItem(key, value);
    else sessionStorage.removeItem(key);
  } catch {}
}

const syncLink = (code) => `${location.origin}/#sync/${code}`;

// ---- Favourites ----

const BIRTHDAY_RE = /^\d{4}-\d{2}-\d{2}$/;

function ownProfile() {
  const out = [];
  const name = LS.getName().trim();
  const birthday = LS.getBirthday();
  if (name) out.push({ field: 'name', value: name });
  if (BIRTHDAY_RE.test(birthday)) out.push({ field: 'birthday', value: birthday });
  return out;
}

function ownFavs() {
  return {
    profile: ownProfile(),
    stops: LS.getFavs(), buses: LS.getFavBuses(), routes: LS.getFavRoutes(), navs: LS.getFavNavs(),
    stopBuses: LS.getFavStopBuses(), favLists: LS.getFavLists().map((l) => ({ name: l.name, items: l.items, ...(window.PlaceIcons?.has(l.icon) && { icon: l.icon }) })),
    places: Places.syncList(), trips: TripHistory.list().slice(0, SYNC_MAX_ITEMS), searches: Recents.syncList(),
    routines: Reminders.syncRoutines(), lastbus: Reminders.syncLastBus(), calendar: Calendar.syncList(),
    settings: ownSettings(), coins: window.Coins?.syncList() || [], eggs: window.Eggs?.syncList() || [], games: window.MiniGames?.syncList() || [], arrange: ownArrange(),
  };
}

// Every favourite as one flat list, each with a key that names it the same way on both devices.
function favItems(favs) {
  return FAV_KINDS.flatMap(({ kind, list, key }) => (favs[list] || []).map((item) => ({ key: key(item), kind, item })));
}

function pickFavs(favs, keys) {
  return Object.fromEntries(FAV_KINDS.map(({ list, key }) => [list, (favs[list] || []).filter((item) => keys.has(key(item)))]));
}

// What the other side said it keeps: the kinds it named that this version knows.
function cleanKinds(raw) {
  if (!Array.isArray(raw)) return LEGACY_KINDS;
  const known = new Set([...FAV_KINDS.map((k) => k.kind), ...Object.keys(SYNC_SETTINGS).map((f) => `setting:${f}`), ...ARRANGE_FIELDS.map((f) => `arrange:${f}`)]);
  return raw.filter((k) => typeof k === 'string' && known.has(k));
}

// Favourites from the other device, checked field by field. They're input from another
// machine, so anything malformed is dropped rather than stored, and duplicates go too.
function cleanFavs(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const list = (v) => (Array.isArray(v) ? v.slice(0, SYNC_MAX_ITEMS) : []);
  const isStop = (v) => typeof v === 'string' && /^\d{5}$/.test(v);
  const text = (v) => (typeof v === 'string' ? v.slice(0, 80) : '');
  const seen = new Set();
  const once = (key) => !seen.has(key) && !!seen.add(key);
  // A nav's end: a label and a point in Singapore or Johor Bahru (api/_nav/area.js, in step).
  const isPlace = (p) => p && typeof p === 'object' && Number.isFinite(p.lat) && Number.isFinite(p.lng)
    && p.lat > 1.15 && p.lat < 1.62 && p.lng > 103.55 && p.lng < 104.1;
  const place = (p) => ({ label: text(p.label) || 'Place', lat: p.lat, lng: p.lng });

  return {
    profile: list(raw.profile)
      .filter((p) => (p?.field === 'name' && typeof p.value === 'string' && p.value.trim() && p.value.length <= 64)
        || (p?.field === 'birthday' && BIRTHDAY_RE.test(p.value)))
      .filter((p) => once(`profile:${p.field}`))
      .map((p) => ({ field: p.field, value: p.value.trim() })),
    stops: list(raw.stops)
      .filter((s) => isStop(s?.code) && once(`stop:${s.code}`))
      .map((s) => ({ code: s.code, name: text(s.name) })),
    buses: list(raw.buses)
      .filter((b) => typeof b === 'string' && /^[0-9A-Z]{1,5}$/.test(b) && once(`bus:${b}`)),
    stopBuses: list(raw.stopBuses)
      .filter((b) => isStop(b?.code) && typeof b.service === 'string' && /^[0-9A-Z]{1,5}$/.test(b.service) && once(`stopbus:${b.code}/${b.service}`))
      .map((b) => ({ code: b.code, service: b.service })),
    // A list's items are keys of the kinds above, nothing else.
    favLists: list(raw.favLists)
      .filter((l) => typeof l?.name === 'string' && l.name.trim() && Array.isArray(l.items))
      .map((l) => ({
        name: l.name.trim().slice(0, 40),
        items: [...new Set(l.items.filter((k) => typeof k === 'string' && /^(stop:\d{5}|bus:[0-9A-Z]{1,5}|stopbus:\d{5}\/[0-9A-Z]{1,5})$/.test(k)))].slice(0, SYNC_MAX_ITEMS),
        ...(window.PlaceIcons?.has(l.icon) && { icon: l.icon }),
      }))
      .filter((l) => !/^favou?rites$/i.test(l.name) && once(`favlist:${l.name.toLowerCase()}=${[...l.items].sort().join(',')}`))
      .slice(0, 20),
    routes: list(raw.routes)
      .filter((r) => isStop(r?.start) && isStop(r?.end) && once(`route:${r.start}>${r.end}`))
      .map((r) => ({ start: r.start, startName: text(r.startName), end: r.end, endName: text(r.endName) })),
    navs: list(raw.navs)
      .filter((n) => isPlace(n?.from) && isPlace(n?.to))
      .map((n) => ({ from: place(n.from), to: place(n.to), ...(isPlace(n.via) && { via: place(n.via) }) }))
      .filter((n) => once(navKey(n))),
    places: list(raw.places).map(Places.clean).filter((p) => p && once(Places.syncKey(p))),
    trips: list(raw.trips).map(TripHistory.clean).filter((t) => t && once(`trip:${t.id}`)),
    searches: list(raw.searches).map(Recents.clean).filter((r) => r && once(`search:${Recents.syncKey(r)}`)),
    routines: list(raw.routines)
      .filter((r) => isStop(r?.code) && /^([01]\d|2[0-3])[0-5]\d$/.test(r.time)
        && Array.isArray(r.days) && r.days.length && r.days.every((d) => Number.isInteger(d) && d >= 1 && d <= 7)
        && Array.isArray(r.buses) && r.buses.length <= 20 && r.buses.every((b) => typeof b === 'string' && /^[0-9A-Z]{1,5}$|^[0-9A-Z]{1,3}\*$/.test(b)))
      .map((r) => ({ code: r.code, name: text(r.name), buses: [...new Set(r.buses)], time: r.time, days: [...new Set(r.days)].sort() }))
      .filter((r) => once(FAV_KINDS.find((k) => k.kind === 'routine').key(r)))
      .slice(0, Reminders.MAX_ROUTINES),
    lastbus: list(raw.lastbus)
      .filter((r) => isStop(r?.code) && typeof r.service === 'string' && /^[0-9A-Z]{1,5}$/.test(r.service)
        && ['wd', 'sat', 'sun'].every((d) => /^(\d{4}|-)$/.test(r[d])) && once(`lastbus:${r.code}/${r.service}`))
      .map((r) => ({ code: r.code, name: text(r.name), service: r.service, wd: r.wd, sat: r.sat, sun: r.sun }))
      .slice(0, 20),
    // A link to a calendar, https or webcal (which is https).
    calendar: list(raw.calendar)
      .filter((c) => typeof c?.url === 'string' && c.url.length <= 2000 && /^(https|webcal):\/\/[^\s]+$/i.test(c.url))
      .slice(0, 1)
      .map((c) => ({ url: c.url })),
    settings: list(raw.settings)
      .filter((s) => settingOk(s?.field, s?.value) && once(`setting:${s.field}`))
      .map((s) => ({ field: s.field, value: s.value })),
    coins: list(raw.coins)
      .filter((c) => typeof c?.id === 'string' && /^[\w-]{4,40}$/.test(c.id) && Number.isInteger(c.balance) && c.balance > 0 && c.balance <= 1e7)
      .slice(0, 1)
      .map((c) => ({ id: c.id, balance: c.balance })),
    eggs: list(raw.eggs)
      .slice(0, 1)
      .map((e) => window.Eggs?.syncClean(e))
      .filter((e) => e && once(Eggs.syncKey(e))),
    games: list(raw.games)
      .slice(0, 1)
      .map((g) => window.MiniGames?.syncClean(g))
      .filter((g) => g && once(MiniGames.syncKey(g))),
    arrange: list(raw.arrange)
      .filter((a) => arrangeOk(a) && once(`arrange:${a.field}`))
      .map((a) => ({ field: a.field, value: a.value })),
  };
}

// Adds whichever of `favs` this device doesn't have yet, after the ones it has, and says how
// many that was. Names are this device's own where it knows the stop.
function mergeFavs(favs) {
  const have = new Set(favItems(ownFavs()).map((f) => f.key));
  const stops = LS.getFavs();
  const buses = LS.getFavBuses();
  const routes = LS.getFavRoutes();
  const navs = LS.getFavNavs();
  const stopBuses = LS.getFavStopBuses();
  const favLists = LS.getFavLists();
  let listsChanged = false;
  const places = [];
  const trips = [];
  const searches = [];
  const routines = [];
  const lastbus = [];
  const arrange = [];
  const kinds = ownKinds();
  let added = 0;
  let profile = false;

  for (const fav of favItems(favs)) {
    const { key, kind, item } = fav;
    if (have.has(key) || !keeps(kinds, fav)) continue;
    have.add(key);
    if (kind === 'routine') {
      routines.push(item);
      continue;
    }
    if (kind === 'lastbus') {
      lastbus.push(item);
      continue;
    }
    if (kind === 'calendar') {
      added += Calendar.mergeSync(item.url);
      continue;
    }
    if (kind === 'coins') {
      if (window.Coins && item.id !== Coins.syncId()) {
        Coins.add(item.balance, { why: 'sync' });
        added++;
      }
      continue;
    }
    if (kind === 'eggs') {
      if (window.Eggs?.merge(item)) added++;
      continue;
    }
    if (kind === 'games') {
      if (window.MiniGames?.merge(item)) added++;
      continue;
    }
    if (kind === 'setting') {
      SYNC_SETTINGS[item.field].set(item.value);
      added++;
      continue;
    }
    if (kind === 'profile') {
      if (item.field === 'name') LS.setName(item.value);
      else LS.setBirthday(item.value);
      profile = true;
      added++;
      continue;
    }
    if (kind === 'place') {
      places.push(item);
      continue;
    }
    // Once the places and lists that came with it are in (below).
    if (kind === 'arrange') {
      arrange.push(item);
      continue;
    }
    // Into the list of the same name if there's one, adding only what it hasn't got.
    if (kind === 'favlist') {
      const same = favLists.find((l) => l.name.toLowerCase() === item.name.toLowerCase());
      if (same) same.items = [...new Set([...same.items, ...item.items])];
      else if (favLists.length < 20) favLists.push({ id: `l${Date.now().toString(36)}${favLists.length}`, name: item.name, items: item.items, ...(item.icon && { icon: item.icon }) });
      else continue;
      listsChanged = true;
      added++;
      continue;
    }
    if (kind === 'stopbus') {
      stopBuses.push(item);
      added++;
      continue;
    }
    if (kind === 'trip') {
      trips.push(item);
      continue;
    }
    if (kind === 'search') {
      searches.push(item);
      continue;
    }
    added++;
    if (kind === 'stop') {
      stops.push({ code: item.code, name: nameOf(item.code) || item.name });
    } else if (kind === 'bus') {
      buses.push(item);
    } else if (kind === 'nav') {
      navs.push(item);
    } else {
      routes.push({
        start: item.start, startName: nameOf(item.start) || item.startName || item.start,
        end: item.end, endName: nameOf(item.end) || item.endName || item.end,
      });
    }
  }

  if (added) {
    LS.setFavs(stops);
    LS.setFavBuses(buses);
    LS.setFavRoutes(routes);
    LS.setFavNavs(navs);
    LS.setFavStopBuses(stopBuses);
    if (listsChanged) LS.setFavLists(favLists);
    favouritesChanged();
  }
  // The greeting, and Settings if it's open, show the name and birthday taken.
  if (profile) {
    updateGreeting();
    $('#setName').value = LS.getName();
    $('#setBirthday').value = LS.getBirthday();
  }
  // Places and trips keep themselves, and say how many they took.
  if (places.length) added += Places.merge(places);
  if (trips.length) added += TripHistory.merge(trips);
  if (searches.length) added += Recents.merge(searches);
  if (routines.length) added += Reminders.mergeRoutines(routines);
  if (lastbus.length) added += Reminders.mergeLastBus(lastbus);
  // The other's order and icons, over whatever's here now.
  for (const a of arrange) {
    const changed = a.field === 'places' ? Places.applyArrange(a.value) : a.field === 'stops' ? Places.applyStops(a.value) : a.field === 'buses' ? Places.applyBuses(a.value) : applyFavListsArrange(a.value);
    if (!changed) continue;
    added++;
    if (a.field === 'lists') favouritesChanged();
  }
  return added;
}

// ---- Sessions ----

function beginSession(role) {
  sync.role = role;
  sync.status = 'connecting';
  sync.theirs = null;
  sync.theirKinds = LEGACY_KINDS;
  sync.droppedCode = '';
  sync.relay = false;
  sync.relayed = false;
  sync.tab = 'import';
  sync.picked.import.clear();
  sync.picked.export.clear();
  sync.cat = { import: 'all', export: 'all' };
  showSyncNote('');
  holdScreenOn();
}

// Tears down whatever is running. `bye` is for a guest leaving on purpose, which retires the
// host's code; anything else just closes.
function endSession({ bye = false, text = '', tone = 'busy' } = {}) {
  const conn = sync.conn;
  // Cleared first, so the status the closing connection reports on its way out is ignored.
  sync.conn = null;
  if (conn) {
    if (bye && sync.role === 'guest') conn.leave();
    else conn.close();
  }
  for (const timer of sync.pending.values()) clearTimeout(timer);
  sync.pending.clear();
  clearTimeout(sync.prefetchTimer);
  sync.prefetch = null;
  sync.attempt++;
  sync.role = null;
  sync.status = 'idle';
  sync.theirs = null;
  releaseScreen();
  showSyncStatus(text, tone);
  renderSync();
}

// Stop, Cancel or Disconnect, or Settings closing.
function stopSync() {
  sync.droppedCode = '';
  writeSessionKey(SYNC_RELAY_KEY, '');
  if (sync.role) endSession({ bye: true });
}

async function startHosting() {
  if (sync.role) return;
  const stored = readSyncKey(SYNC_HOST_KEY);
  const code = P2P.isValidCode(stored) ? stored : P2P.generateCode();
  writeSyncKey(SYNC_HOST_KEY, code);

  beginSession('host');
  $('#syncCode').textContent = code;
  $('#syncLink').textContent = syncLink(code);
  $('#syncQr').innerHTML = qrToSvg(syncLink(code));

  const host = new P2P.Host({ maxGuests: 1 });
  sync.conn = host;
  host.addEventListener('status', ({ detail }) => {
    if (sync.conn !== host) return;
    // The stored code is held by something else: another tab, or the broker not yet letting go
    // of it after a reload. A fresh one, once; a second collision in a row is not stale state.
    if (detail.taken && !sync.retriedTaken) {
      sync.retriedTaken = true;
      newHostCode();
      return;
    }
    if (detail.status === 'error') {
      if (detail.taken) writeSyncKey(SYNC_HOST_KEY, '');
      endSession({ text: detail.message, tone: 'error' });
      return;
    }
    if (detail.status === 'waiting') sync.retriedTaken = false;
    onSyncStatus(detail.status);
  });
  // A newcomer replaces the device that was connected, whose favourites no longer apply.
  host.addEventListener('join', () => {
    if (sync.conn !== host) return;
    sync.theirs = null;
    renderSyncList();
  });
  host.addEventListener('message', ({ detail }) => {
    if (sync.conn === host) onSyncMessage(detail.message);
  });
  renderSync();
  revealSync();

  try {
    await host.start(code);
  } catch {
    if (sync.conn === host) endSession({ text: I18n.t('sync.couldNotLoad', 'Could not load syncing. Check your connection.'), tone: 'error' });
  }
}

// The Telegram bot's username, for its links. The same as index.html's Telegram button.
const SYNC_BOT = 'sgbus_app';
const botLink = (code) => `https://t.me/${SYNC_BOT}?start=sync_${code}`;

// Syncing with the Telegram bot: a fresh code each time, which the bot takes with its /sync
// (or its link, which says it for you), through the site's relay (js/sync-relay.js).
async function startBotSync() {
  if (sync.role) return;
  const code = P2P.generateCode();
  beginSession('bot');
  $('#syncCode').textContent = code;
  $('#syncLink').textContent = botLink(code);
  $('#syncQr').innerHTML = qrToSvg(botLink(code));
  $('#syncBotOpen').href = botLink(code);
  $('#syncBotCommand').textContent = `/sync ${code}`;

  const relay = new BotRelay();
  sync.conn = relay;
  relay.addEventListener('status', ({ detail }) => {
    if (sync.conn !== relay) return;
    if (detail.status === 'ended') endSession({ text: detail.message, tone: 'warn' });
    else if (detail.status === 'error') endSession({ text: detail.message, tone: 'error' });
    else onSyncStatus(detail.status);
  });
  relay.addEventListener('message', ({ detail }) => {
    if (sync.conn === relay) onSyncMessage(detail.message);
  });
  renderSync();
  revealSync();

  try {
    await relay.start(code);
  } catch (err) {
    if (sync.conn === relay) endSession({ text: err.message, tone: 'error' });
  }
}

// Gives up the code on show for a fresh one, which the old one stops working the moment it does.
async function newHostCode(note = '') {
  endSession();
  writeSyncKey(SYNC_HOST_KEY, '');
  await startHosting();
  if (note) showSyncNote(note);
}

// `forceRelay` skips the direct attempt, for testing the relay from the console:
// joinSync('BCDFGH', { forceRelay: true }).
async function joinSync(input, { forceRelay = false } = {}) {
  const code = P2P.normaliseCode(input);
  if (!P2P.isValidCode(code)) {
    showSyncStatus(I18n.t('sync.codeIs', "The code is the {n} letters and numbers on the other device's screen.", { n: P2P.CODE_LENGTH }), 'error');
    return;
  }
  if (sync.role) endSession();

  beginSession('guest');
  writeSyncKey(SYNC_LAST_KEY, code);
  $('#syncCodeInput').value = code;
  renderSync();
  revealSync();

  // A code that needed the relay last time skips the direct attempt.
  const relayFirst = forceRelay || readSessionKey(SYNC_RELAY_KEY) === code;
  await joinAttempt(code, relayFirst ? 'relay' : 'direct');
}

// One attempt at reaching the device showing `code`: 'direct' is STUN only, as ever; 'relay' adds
// Cloudflare's relay servers. A direct attempt that's unreachable is followed by one relay attempt,
// never more, and the status stays Connecting between the two.
async function joinAttempt(code, mode) {
  const attempt = ++sync.attempt;
  const old = sync.conn;
  sync.conn = null;
  old?.close();
  clearTimeout(sync.prefetchTimer);
  sync.relay = mode === 'relay';
  sync.relayed = false;

  let iceServers; // left out: STUN only
  if (sync.relay) {
    sync.status = 'connecting';
    renderSync();
    iceServers = await (sync.prefetch || P2P.getRelayIceServers());
    sync.prefetch = null;
    if (attempt !== sync.attempt || sync.role !== 'guest') return; // cancelled meanwhile
    // The relay is switched off or unreachable: said as it was before there was one.
    if (!iceServers) {
      endSession({ text: unreachableText(), tone: 'error' });
      return;
    }
  }

  const guest = new P2P.Guest();
  sync.conn = guest;
  guest.addEventListener('status', ({ detail }) => {
    if (sync.conn !== guest) return;
    const { status } = detail;
    if (status === 'connecting' && !sync.relay) {
      // The relay's servers fetched while a slow direct attempt still runs, ready if it fails.
      clearTimeout(sync.prefetchTimer);
      sync.prefetchTimer = setTimeout(() => {
        if (sync.conn === guest && !sync.relay && guest.status === 'connecting') sync.prefetch = P2P.getRelayIceServers();
      }, SYNC_PREFETCH_MS);
    }
    if (status === 'dropped') {
      endSession({ text: I18n.t('sync.lost', 'Lost the connection to the other device. Tap Connect to try again.'), tone: 'warn' });
      sync.droppedCode = code;
    } else if (status === 'unreachable') {
      if (!sync.relay) joinAttempt(code, 'relay');
      else endSession({ text: unreachableText(), tone: 'error' });
    } else if (status === 'error') {
      endSession({ text: detail.message, tone: 'error' });
    } else {
      if (status === 'connected') {
        clearTimeout(sync.prefetchTimer);
        writeSessionKey(SYNC_RELAY_KEY, sync.relay ? code : '');
        // Whether the channel actually goes through the relay: ICE still picks a direct pair
        // when one works.
        if (sync.relay) {
          P2P.isRelayed(guest.link).then((relayed) => {
            if (sync.conn !== guest || sync.status !== 'connected') return;
            sync.relayed = relayed;
            renderSync();
          });
        }
      }
      onSyncStatus(status);
    }
  });
  guest.addEventListener('message', ({ detail }) => {
    if (sync.conn === guest) onSyncMessage(detail.message);
  });

  try {
    await guest.connect(code, undefined, { iceServers, timeoutMs: sync.relay ? P2P.RELAY_TIMEOUT_MS : undefined });
  } catch {
    if (sync.conn === guest) endSession({ text: I18n.t('sync.couldNotLoad', 'Could not load syncing. Check your connection.'), tone: 'error' });
  }
}

function unreachableText() {
  return I18n.t('sync.unreachable', 'Could not reach the other device. Try joining the same wifi, or turn on a hotspot on one and join it from the other. Check the code is still the one on screen.');
}

function onSyncStatus(status) {
  const was = sync.status;
  sync.status = status;
  if (status !== 'connected') {
    sync.theirs = null;
  } else if (was !== 'connected' && sync.role !== 'host') {
    // The host answers p2p.js's hello with its favourites; these are ours for it. The bot has
    // sent its own on joining, and hears ours now.
    sendFavs();
  }
  renderSync();
  if (status === 'connected' && was !== 'connected') revealSync();
}

function sendSync(message) {
  sync.conn?.send(message);
}

function sendFavs() {
  sendSync({ type: 'favs', favs: ownFavs(), kinds: ownKinds() });
}

// The other side, in the notes.
const otherSide = () => (sync.role === 'bot' ? I18n.t('sync.theBot', 'the Telegram bot') : I18n.t('sync.theDevice', 'the other device'));
const OtherSide = () => (sync.role === 'bot' ? I18n.t('sync.TheBot', 'The Telegram bot') : I18n.t('sync.TheDevice', 'The other device'));

// Everything the other device sends goes through here. Unknown types are ignored, never
// thrown on: the other device may be a version ahead or behind.
function onSyncMessage(message) {
  switch (message.type) {
    case 'hello':
      if (sync.role === 'host') sendFavs();
      break;

    case 'favs': {
      const favs = cleanFavs(message.favs);
      if (!favs) break;
      sync.theirs = favs;
      sync.theirKinds = cleanKinds(message.kinds);
      renderSyncList();
      break;
    }

    case 'add': {
      const favs = cleanFavs(message.favs);
      if (!favs || !Number.isInteger(message.id)) break;
      const added = mergeFavs(favs);
      sendSync({ type: 'added', id: message.id, count: added });
      if (added) sendFavs();
      showSyncNote(added
        ? (added === 1 ? I18n.t('sync.gotOne', '{who} sent 1 thing, now saved here.', { who: OtherSide() }) : I18n.t('sync.gotMany', '{who} sent {n} things, now saved here.', { who: OtherSide(), n: added }))
        : I18n.t('sync.gotNone', '{who} sent things this device already has.', { who: OtherSide() }));
      renderSyncList();
      break;
    }

    case 'added': {
      const timer = sync.pending.get(message.id);
      if (timer === undefined) break;
      clearTimeout(timer);
      sync.pending.delete(message.id);
      const count = Math.max(0, Math.min(SYNC_MAX_ITEMS * FAV_KINDS.length, Math.floor(Number(message.count)) || 0));
      showSyncNote(count
        ? (count === 1 ? I18n.t('sync.sentOne', 'Sent. {who} saved 1 new thing.', { who: OtherSide() }) : I18n.t('sync.sentMany', 'Sent. {who} saved {n} new things.', { who: OtherSide(), n: count }))
        : I18n.t('sync.sentNone', 'Sent. {who} already had all of those.', { who: OtherSide() }));
      break;
    }

    // The guest is finished with this code, so nobody else gets to use it.
    case 'bye':
      if (sync.role === 'host') newHostCode(I18n.t('sync.guestLeft', 'The other device disconnected. The old code no longer works; this is a new one.'));
      break;

    default:
      break;
  }
}

// ---- Copying ----

// The favourites on offer in the tab on show, minus those the other end already has.
function syncSource() {
  return sync.tab === 'import' ? sync.theirs : ownFavs();
}

// The kinds the receiving end of the tab on show keeps.
const destKinds = () => (sync.tab === 'import' ? ownKinds() : sync.theirKinds);

// What's listed in the tab on show: only what the receiving end can keep.
function syncListed() {
  const source = syncSource();
  if (!source) return [];
  const kinds = destKinds();
  return favItems(source).filter((f) => keeps(kinds, f));
}

function syncAvailable() {
  const dest = sync.tab === 'import' ? ownFavs() : sync.theirs;
  if (!syncSource() || !dest) return [];
  const there = new Set(favItems(dest).map((f) => f.key));
  return syncListed().filter((f) => !there.has(f.key));
}

// Of those, the ones in the kind on show.
const inShownCat = (f) => sync.cat[sync.tab] === 'all' || f.kind === sync.cat[sync.tab];
const shownAvailable = () => syncAvailable().filter(inShownCat);

function copyPicked() {
  const picked = sync.picked[sync.tab];
  if (!picked.size || !syncSource()) return;
  const chosen = pickFavs(syncSource(), picked);
  const count = picked.size;
  picked.clear();

  if (sync.tab === 'import') {
    const added = mergeFavs(chosen);
    if (added) sendFavs();
    showSyncNote(added === 1 ? I18n.t('sync.importedOne', 'Imported 1 thing to this device.') : I18n.t('sync.importedMany', 'Imported {n} things to this device.', { n: added }));
  } else {
    const id = ++sync.lastId;
    sendSync({ type: 'add', id, favs: chosen });
    sync.pending.set(id, setTimeout(() => {
      sync.pending.delete(id);
      showSyncNote(I18n.t('sync.noAnswer', 'No answer from {who}. Check it still says connected, then try again.', { who: otherSide() }), 'error');
    }, sync.role === 'bot' ? SYNC_BOT_ACK_MS : SYNC_ACK_MS));
    showSyncNote(count === 1 ? I18n.t('sync.sendingOne', 'Sending 1 thing…') : I18n.t('sync.sendingMany', 'Sending {n} things…', { n: count }));
  }
  renderSyncList();
}

function copySyncLink() {
  const link = $('#syncLink').textContent;
  if (!link || !navigator.clipboard) return;
  navigator.clipboard.writeText(link)
    .then(() => showSyncNote(I18n.t('sync.linkCopied', 'Link copied.')))
    .catch(() => showSyncNote(I18n.t('sync.linkNotCopied', "Couldn't copy the link. Type the code on the other device instead."), 'error'));
}

// ---- Screen wake lock ----

// A phone that locks mid-sync suspends the page and drops the channel with it.
async function holdScreenOn() {
  if (!sync.role || sync.wakeLock || !navigator.wakeLock) return;
  try {
    const lock = await navigator.wakeLock.request('screen');
    if (!sync.role) { lock.release().catch(() => {}); return; }
    sync.wakeLock = lock;
    lock.addEventListener('release', () => { if (sync.wakeLock === lock) sync.wakeLock = null; });
  } catch { /* battery saver, or not allowed: the session carries on without it */ }
}

function releaseScreen() {
  sync.wakeLock?.release().catch(() => {});
  sync.wakeLock = null;
}

// ---- Rendering ----

function showSyncStatus(text, tone = 'busy') {
  $('#syncStatus').hidden = !text;
  $('#syncStatusText').textContent = text;
  $('#syncStatus .statusDot').className = `statusDot ${tone}`;
}

function showSyncNote(text, tone = '') {
  $('#syncNote').hidden = !text;
  $('#syncNote').textContent = text;
  $('#syncNote').classList.toggle('error', tone === 'error');
}

// The status, in Settings' Sync group (script.js), which comes back on show if Back took
// Settings to its list or another group meanwhile, as the other device connects.
function revealSync() {
  openSettingsGroup('sync');
  $('#syncStatus').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function renderSync() {
  const { role, status } = sync;
  const connected = status === 'connected';

  const hosting = role === 'host' || role === 'bot';
  $('#syncStart').hidden = !!role;
  $('#syncHost').hidden = !hosting || connected;
  $('#syncBot').hidden = role !== 'bot';
  $('#syncLive').hidden = !connected;
  $('#syncControls').hidden = !role;
  $('#syncNewCode').hidden = role !== 'host';
  $('#syncEnd').textContent = connected ? I18n.t('sync.disconnect', 'Disconnect') : hosting ? I18n.t('settings.stop', 'Stop') : I18n.t('common.cancel', 'Cancel');

  if (role === 'host' && status === 'waiting') {
    showSyncStatus(I18n.t('sync.waitDevice', 'Waiting for the other device. In its Settings, Sync, enter this code, or scan the QR code with its camera.'), 'warn');
  } else if (role === 'bot' && status === 'waiting') {
    showSyncStatus(I18n.t('sync.waitBot', 'Waiting for the Telegram bot. Tap Open the bot, or send it the command below. On a computer, scan the QR code with your phone.'), 'warn');
  } else if (role && status === 'connecting') {
    showSyncStatus(hosting ? I18n.t('sync.gettingCode', 'Getting the code ready…') : sync.relay ? I18n.t('sync.anotherRoute', 'Trying another route…') : I18n.t('sync.connecting', 'Connecting to the other device…'), 'busy');
  } else if (connected) {
    showSyncStatus(role === 'bot' ? I18n.t('sync.connectedBot', 'Connected to the Telegram bot.') : sync.relayed ? I18n.t('sync.connectedRelay', 'Connected to the other device, through a relay.') : I18n.t('sync.connectedDevice', 'Connected to the other device.'), 'ok');
  }

  renderSyncList();
}

function favTitle(kind, item) {
  if (kind === 'profile') return item.field === 'name' ? I18n.t('sync.yourName', 'Your name') : I18n.t('sync.yourBirthday', 'Your birthday');
  if (kind === 'stop') return nameOf(item.code) || item.name || I18n.t('favs.stopNoName', 'Bus stop');
  if (kind === 'bus') return I18n.t('favs.bus', 'Bus {no}', { no: item });
  if (kind === 'stopbus') return I18n.t('sync.busAt', 'Bus {no} at {stop}', { no: item.service, stop: nameOf(item.code) || item.code });
  if (kind === 'favlist') return item.name;
  if (kind === 'nav') return `${item.from.label} → ${item.to.label}`;
  if (kind === 'place') return Places.FIXED[item.key]?.name || item.name || item.label;
  if (kind === 'trip') return I18n.t('sync.tripTo', 'To {place}', { place: item.to.label });
  if (kind === 'search') return item.label;
  if (kind === 'routine') return I18n.t('sync.routineAt', '{time} at {stop}', { time: `${item.time.slice(0, 2)}:${item.time.slice(2)}`, stop: nameOf(item.code) || item.name || item.code });
  if (kind === 'lastbus') return I18n.t('sync.lastAt', 'Last {no} at {stop}', { no: item.service, stop: nameOf(item.code) || item.name || item.code });
  if (kind === 'calendar') return I18n.t('sync.calendarLink', 'Your calendar’s link');
  if (kind === 'coins') return I18n.t('sync.coinsN', '{n} uwuCoins', { n: item.balance });
  if (kind === 'eggs') return I18n.t('sync.kind.eggs', 'Easter eggs and feats');
  if (kind === 'games') return I18n.t('sync.kind.games', 'Mini games’ best scores');
  if (kind === 'setting') return SYNC_SETTINGS[item.field].label;
  if (kind === 'arrange') return item.field === 'places' ? I18n.t('sync.arrangePlaces', 'Your places’ order and icons') : item.field === 'stops' ? I18n.t('sync.arrangeStops', 'Your places’ preferred stops') : item.field === 'buses' ? I18n.t('sync.arrangeBuses', 'Your places’ buses') : I18n.t('sync.arrangeLists', 'Your lists’ order and icons');
  return `${nameOf(item.start) || item.startName || item.start} → ${nameOf(item.end) || item.endName || item.end}`;
}

// "Weekdays", "Every day", "Weekends" or the days, as the routines in js/reminders.js say.
function syncDays(days) {
  const set = [...days].sort().join(',');
  if (set === '1,2,3,4,5,6,7') return I18n.t('routine.days.every_day', 'Every day');
  if (set === '1,2,3,4,5') return I18n.t('routine.days.weekdays', 'Weekdays');
  if (set === '6,7') return I18n.t('routine.days.weekends', 'Weekends');
  return days.map((d) => ['', I18n.t('campus.dow.mon', 'Mon'), I18n.t('campus.dow.tue', 'Tue'), I18n.t('campus.dow.wed', 'Wed'), I18n.t('campus.dow.thu', 'Thu'), I18n.t('campus.dow.fri', 'Fri'), I18n.t('campus.dow.sat', 'Sat'), I18n.t('campus.dow.sun', 'Sun')][d]).join(', ');
}

// An arrangement's line: the lists by name, in order; places by how many, as their names are
// the other device's.
function arrangeText(item) {
  if (item.field === 'lists') return (cleanFavListsArrange(item.value) || []).map(([name]) => name).join(', ');
  if (item.field === 'stops' || item.field === 'buses') {
    const n = ((item.field === 'stops' ? Places.cleanStops : Places.cleanBuses)(item.value) || []).length;
    return n === 1 ? I18n.t('sync.stopsOne', 'For 1 place') : I18n.t('sync.stopsMany', 'For {n} places', { n });
  }
  const n = (Places.cleanArrange(item.value) || []).length;
  return n === 1 ? I18n.t('sync.arrangeOne', '1 place, taking its icon') : I18n.t('sync.arrangeMany', '{n} places, in their order, with their icons', { n });
}

function favSubtitle(kind, item) {
  if (kind === 'profile') {
    if (item.field === 'name') return item.value;
    const [y, m, d] = item.value.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString(I18n.lang() === 'en' ? 'en-GB' : I18n.lang(), { timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric' });
  }
  if (kind === 'stop') {
    const road = stopsIndex?.[item.code]?.road;
    return road ? `${item.code} · ${road}` : item.code;
  }
  if (kind === 'bus') return serviceEndsText(item);
  if (kind === 'stopbus') return I18n.t('favs.stop', 'Bus stop {code}', { code: item.code });
  if (kind === 'favlist') return item.items.length ? (item.items.length === 1 ? I18n.t('sync.oneFav', '1 favourite') : I18n.t('sync.manyFavs', '{n} favourites', { n: item.items.length })) : I18n.t('sync.empty', 'Empty');
  if (kind === 'nav') return I18n.t('sync.byBusTrain', 'By bus and train');
  if (kind === 'place') return item.label;
  if (kind === 'search') return item.sub;
  if (kind === 'trip') return `${TripHistory.day(item.startedAt)} · ${item.legs.map((l) => (l.kind === 'bus' ? I18n.t('favs.bus', 'Bus {no}', { no: l.route }) : l.route)).join(', ')}`;
  if (kind === 'routine') return `${syncDays(item.days)} · ${item.buses.length ? I18n.t('favs.bus', 'Bus {no}', { no: item.buses.join(', ') }) : I18n.t('sync.everyBus', 'Every bus')}`;
  if (kind === 'lastbus') return item.code;
  // Enough of the link to tell which, not the private part.
  if (kind === 'calendar') return item.url.replace(/^(\w+:\/\/[^/]+).*$/, '$1/…');
  if (kind === 'coins') return I18n.t('sync.coinsSub', 'Taking them adds them to yours');
  if (kind === 'games') return I18n.t('sync.gamesSub', 'Best scores in {n} games', { n: Object.keys(item.best).length });
  if (kind === 'eggs') return I18n.t('sync.eggsSub', '★ Prestige {level} · {eggs} of 9 Easter eggs · {feats} of 9 feats', { level: item.level, eggs: Object.keys(item.eggs).length, feats: Object.keys(item.feats).length });
  if (kind === 'setting') return SYNC_SETTINGS[item.field].text(item.value);
  if (kind === 'arrange') return arrangeText(item);
  return `${item.start} → ${item.end}`;
}

function renderSyncList() {
  if (sync.status !== 'connected') return;
  const importing = sync.tab === 'import';
  $$('#syncTabs [data-sync-tab]').forEach((tab) => {
    const on = tab.dataset.syncTab === sync.tab;
    tab.classList.toggle('active', on);
    tab.setAttribute('aria-selected', String(on));
  });
  $('#syncListNote').textContent = importing
    ? (sync.role === 'bot' ? I18n.t('sync.noteImportBot', 'The Telegram bot’s favourites, places and more. Tick the ones to add to this device.') : I18n.t('sync.noteImportDevice', 'The other device’s favourites, places and more. Tick the ones to add to this device.'))
    : (sync.role === 'bot' ? I18n.t('sync.noteSendBot', 'This device’s favourites, places and more that the bot keeps. Tick the ones to add to the Telegram bot.') : I18n.t('sync.noteSendDevice', 'This device’s favourites, places and more. Tick the ones to add to the other device.'));

  const source = syncSource();
  const picked = sync.picked[sync.tab];
  if (!source || !sync.theirs) {
    picked.clear();
    $('#syncList').innerHTML = `<div class="empty">${escapeHtml(I18n.t('sync.waitingFor', 'Waiting for {who}…', { who: otherSide() }))}</div>`;
    renderSyncPicks();
    return;
  }

  const available = new Set(syncAvailable().map((f) => f.key));
  // A pick the other end has since saved some other way isn't on offer any more.
  for (const key of picked) if (!available.has(key)) picked.delete(key);

  const listed = syncListed();
  // Back to everything when the kind on show has nothing left in this tab.
  if (sync.cat[sync.tab] !== 'all' && !listed.some((f) => f.kind === sync.cat[sync.tab])) sync.cat[sync.tab] = 'all';
  const all = sync.cat[sync.tab] === 'all';
  const items = listed.filter(inShownCat);
  const row = ({ key, kind, item }) => {
    const done = !available.has(key);
    const sub = favSubtitle(kind, item);
    return `<label class="syncItem${done ? ' done' : ''}">` +
      `<input type="checkbox" data-sync-key="${escapeHtml(key)}"${done ? ' disabled' : picked.has(key) ? ' checked' : ''}>` +
      `<span class="syncItemText">` +
      `<span class="name">${escapeHtml(favTitle(kind, item))}</span>` +
      (sub ? `<span class="sub">${escapeHtml(sub)}</span>` : '') +
      `</span>` +
      (done ? `<span class="syncTag">${importing ? I18n.t('sync.alreadyHere', 'Already here') : I18n.t('sync.alreadyThere', 'Already there')}</span>` : '') +
      `</label>`;
  };

  // Each kind under its heading when they're all on show; one kind needs none.
  $('#syncList').innerHTML = FAV_KINDS.map(({ kind, label }) => {
    const rows = items.filter((f) => f.kind === kind);
    return rows.length ? `${all ? `<div class="favGroupLabel">${label}</div>` : ''}${rows.map(row).join('')}` : '';
  }).join('') || `<div class="empty">${escapeHtml(importing ? I18n.t('sync.theyHaveNothing', '{who} has nothing to share yet.', { who: OtherSide() }) : I18n.t('sync.weHaveNothing', 'This device has nothing to share yet.'))}</div>`;

  renderSyncPicks();
}

// A button per kind in the tab, with how many of it are on offer: highlighted with some of it
// ticked. Only with more than one kind to choose between.
function renderSyncCats() {
  const listed = syncListed();
  const kinds = FAV_KINDS.filter(({ kind }) => listed.some((f) => f.kind === kind));
  const box = $('#syncCats');
  box.hidden = kinds.length < 2;
  if (box.hidden) { box.innerHTML = ''; return; }
  const available = syncAvailable();
  const picked = sync.picked[sync.tab];
  const button = (cat, label, offered) => {
    const on = sync.cat[sync.tab] === cat;
    const some = offered.some((f) => picked.has(f.key));
    return `<button type="button" class="tab${on ? ' active' : ''}${some ? ' picked' : ''}" data-sync-cat="${cat}" aria-pressed="${on}">` +
      `${escapeHtml(label)}<span class="syncCatCount">${offered.length}</span></button>`;
  };
  box.innerHTML = button('all', I18n.t('sync.all', 'All'), available) +
    kinds.map(({ kind, label }) => button(kind, label, available.filter((f) => f.kind === kind))).join('');
}

// The Select all box, the kinds' buttons and the button under the list, which follow the
// ticks without redrawing the list. Select all is for the kind on show.
function renderSyncPicks() {
  const importing = sync.tab === 'import';
  const n = sync.picked[sync.tab].size;
  const shown = shownAvailable();
  const ticked = shown.filter((f) => sync.picked[sync.tab].has(f.key)).length;
  const cat = FAV_KINDS.find((k) => k.kind === sync.cat[sync.tab]);

  renderSyncCats();
  const all = $('#syncAll');
  all.disabled = !shown.length;
  all.checked = shown.length > 0 && ticked === shown.length;
  all.indeterminate = ticked > 0 && ticked < shown.length;
  $('#syncAllLabel').textContent = cat ? I18n.t('sync.selectAllOf', 'Select all: {kind}', { kind: cat.label }) : I18n.t('settings.select_all', 'Select all');

  const go = $('#syncGo');
  go.disabled = !n;
  go.textContent = !n
    ? (importing ? I18n.t('sync.tickImport', 'Tick what to import') : I18n.t('sync.tickSend', 'Tick what to send'))
    : importing
      ? (n === 1 ? I18n.t('sync.importOne', 'Import 1 thing to this device') : I18n.t('sync.importMany', 'Import {n} things to this device', { n }))
      : (n === 1 ? I18n.t('sync.sendOne', 'Send 1 thing to {who}', { who: otherSide() }) : I18n.t('sync.sendMany', 'Send {n} things to {who}', { n, who: otherSide() }));
}
