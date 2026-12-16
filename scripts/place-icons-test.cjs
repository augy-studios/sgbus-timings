// Your places' order and icons, your lists' icons, and where they show (js/places.js,
// js/icon-pick.js, js/recents.js, script.js, js/glance.js, js/map-card.js); Service alerts' tabs
// (js/alerts.js); the stats as a picture (js/history.js); and sync's order and icons
// (js/sync.js, kind "arrange").
//
//   node scripts/place-icons-test.cjs
//
// Needs Playwright as scripts/bus-times-test.cjs does (PLAYWRIGHT=, CHROME= the same). No server:
// the page is served from main-site/ by Playwright itself, with /api/* answered from below.
//
// What it checks:
//   1. Places: Home and Work at the top with no handle; your own places dragged, and moved with
//      the arrow keys, into another order; an icon picked from a place's menu and in its form.
//   2. A list's icon: picked in its tools, on its tab, and worn by its stops in Bus timings'
//      search, Navigate's From and Glance; lists reordered.
//   3. Bus timings' search: Favourites (star) and Places (bookmark) tabs; a place picked opens
//      the stops near it.
//   4. Navigate's From: Places (bookmark, not the star) and Favourites tabs; a favourite stop
//      picked is the start.
//   5. Service alerts: All, Trains, Station lifts, Roads, Newsfeed and Notifications each show
//      only their part.
//   6. The stats picture: 1080 by 1350, and Save as image downloads it.
//   7. Sync: the order and icons offered as one item, and taking it replaces this device's; the
//      sgbus terminal saving your places keeps their icons and order.
//   8. No errors on the page.
const path = require('path');
const fs = require('fs');

let playwright;
try {
  playwright = require(process.env.PLAYWRIGHT || 'playwright');
} catch {
  try { playwright = require('playwright-core'); } catch {
    playwright = require(path.join(require('child_process').execSync('npm root -g').toString().trim(), 'playwright'));
  }
}

const SITE = path.resolve(process.env.SITE || path.join(__dirname, '../main-site'));
const ORIGIN = 'https://sgbus.test';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };
const HERE = { latitude: 1.2990, longitude: 103.7710, accuracy: 10 };
const STOPS = [
  { c: '18331', n: 'Kent Ridge Stn Exit A', r: 'S Buona Vista Rd', la: 1.29400, lo: 103.78470 },
  { c: '16189', n: 'SDE3', r: 'Engineering Dr 1', la: 1.29780, lo: 103.77060 },
  { c: '16009', n: 'NUS Raffles Hall', r: 'Kent Ridge Cres', la: 1.30080, lo: 103.77280 },
];
const bus = (ms) => ({ eta_ms: ms, load: 'SEA', wheelchair: true, deck: 'Double', lat: null, lng: null, rough: false, origin: '17009', dest: '17009', visit: null });
const NOW = Date.now();
const trip = (id, ago, legs) => ({
  id, startedAt: NOW - ago, endedAt: NOW - ago + 40 * 60000, title: 'Trip',
  from: { label: 'A', lat: 1.30, lng: 103.77 }, to: { label: 'B', lat: 1.31, lng: 103.78 }, arrived: true, walkMin: 8, legs,
});
const busLeg = (route, op, wait, ride) => ({ kind: 'bus', route, op, from: 'x', to: 'y', waitMin: wait, rideMin: ride, waitMeasured: true, rideMeasured: true, done: true });
const trainLeg = (route, ride) => ({ kind: 'train', route, color: '#009645', lrt: false, from: 'x', to: 'y', waitMin: 3, rideMin: ride, waitMeasured: true, rideMeasured: true, done: true });
const TRIPS = [
  trip('trip-aaaaaaaa', 86400000, [busLeg('151', 'SBST', 5, 12), trainLeg('EW', 15)]),
  trip('trip-bbbbbbbb', 2 * 86400000, [busLeg('95', 'SMRT', 7, 9)]),
];
let fails = 0;
const ok = (name, cond, extra = '') => { console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${extra && !cond ? ` :: ${extra}` : ''}`); if (!cond) fails++; };

(async () => {
  const browser = await playwright.chromium.launch({ headless: true, ...(process.env.CHROME && { executablePath: process.env.CHROME }) });
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, geolocation: HERE,
    permissions: ['geolocation'], serviceWorkers: 'block', acceptDownloads: true,
  });
  await context.addInitScript(({ stops, trips }) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.clear();
    const set = (k, v) => localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v));
    set('sgbus_first_run', 'done'); set('sgbus_first_run_again', '1'); set('sgbus_setup', 'done');
    set('sgbus_tour', 'done');
    set('sgbus_tours', ['glance', 'timings', 'favs', 'nav', 'alerts', 'trips', 'places', 'explorer']);
    set('sgbus_start', 'glance');
    // The event colours' one-off windows (js/gta6.js), already offered.
    set('sgbus_gta6_offer', '1');
    set('sgbus_ikea_offer', '1');
    set('sgbus_share_tip', '1');
    set('sgbus_home', { label: 'Blk 1 Home St', lat: 1.3, lng: 103.77 });
    set('sgbus_places', [
      { id: 'gym00001', name: 'Gym', label: 'Gym Road', lat: 1.2995, lng: 103.7712 },
      { id: 'mum00002', name: 'Mum', label: 'Blk 2', lat: 1.3101, lng: 103.8101 },
      { id: 'caf00003', name: 'Cafe', label: 'Cafe Lane', lat: 1.3202, lng: 103.8202, stop: '16189' },
    ]);
    set('sgbus_favs_v2', stops.map((s) => ({ code: s.c, name: s.n })));
    set('sgbus_fav_lists', [
      { id: 'uni', name: 'Uni', items: ['stop:16009', 'stop:18331'] },
      { id: 'wkd', name: 'Weekends', items: ['stop:16189'] },
    ]);
    set('sgbus_trips', trips);
  }, { stops: STOPS, trips: TRIPS });
  await context.route(`${ORIGIN}/**`, async (route) => {
    const url = new URL(route.request().url());
    const json = (body) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    if (url.pathname === '/api/bus-stops') return json(STOPS);
    if (url.pathname === '/api/bus-arrivals') {
      const code = url.searchParams.get('stop') || url.searchParams.get('code') || '';
      return json({ busStopCode: code, services: [{ serviceNo: '151', operator: 'SBST', next: bus(185000), next2: bus(605000), next3: null }] });
    }
    if (url.pathname === '/api/service-alerts') {
      return json({ train: { Status: 1, AffectedSegments: [], Message: [] }, traffic: [], lifts: [], fetchedAt: Date.now() });
    }
    if (url.pathname === '/api/notices') return json({ at: Date.now(), items: [] });
    if (url.pathname.startsWith('/api/')) return route.fulfill({ status: 404, contentType: 'application/json', body: '{}' });
    const file = path.join(SITE, url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname));
    if (!file.startsWith(SITE) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return route.fulfill({ status: 404, body: '' });
    return route.fulfill({ status: 200, contentType: TYPES[path.extname(file)] || 'application/octet-stream', body: fs.readFileSync(file) });
  });
  // FONTS=1 lets Google Fonts through (Jua), to look at the stats picture in it.
  await context.route(/^(?!https:\/\/sgbus\.test\/)/, (route) => (process.env.FONTS && /fonts\.(googleapis|gstatic)\.com/.test(route.request().url()) ? route.continue() : route.fulfill({ status: 404, body: '' })));
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e.message)));

  await page.goto(`${ORIGIN}/`);
  await page.waitForFunction(() => window.MainScreen && window.Places && window.IconPick && document.documentElement.hasAttribute('data-view'));
  await page.evaluate(() => document.querySelectorAll('.modal-backdrop:not(.hidden):not(.docked)').forEach((m) => window.closeModal?.(m.id)));
  // SHOTS=<folder>: screenshots of each part, to look at.
  const shot = async (name) => { if (!process.env.SHOTS) return; await page.waitForTimeout(700); await page.screenshot({ path: path.join(process.env.SHOTS, `${name}.png`) }); };
  const own = () => page.evaluate(() => Places.all().filter((p) => p.key.startsWith('p:')).map((p) => p.name));

  // ---------- 1. Places ----------
  await page.evaluate(() => Places.open());
  await page.waitForSelector('#placesList .placeRow');
  ok('1. Home first, with no handle', await page.evaluate(() => {
    const first = document.querySelector('#placesList .placeRow');
    return /Home/.test(first.textContent) && !first.querySelector('[data-reorder-handle]');
  }));
  ok('1. Work stays at the top, unset, with no handle', await page.evaluate(() => {
    const rows = [...document.querySelectorAll('#placesList .placeRow')];
    return rows[1].classList.contains('unset') && !rows[1].querySelector('[data-reorder-handle]');
  }));
  ok('1. each of your own places has a handle', await page.evaluate(() => document.querySelectorAll('#placesList [data-reorder-handle]').length === 3));

  // Arrow Down on Gym's handle: Mum, Gym, Cafe.
  await page.focus('#placesList [data-reorder="p:gym00001"] [data-reorder-handle]');
  await page.keyboard.press('ArrowDown');
  ok('1. Arrow Down moves a place down one', JSON.stringify(await own()) === '["Mum","Gym","Cafe"]', JSON.stringify(await own()));
  ok('1. its handle keeps the focus', await page.evaluate(() => document.activeElement?.closest('[data-reorder]')?.dataset.reorder === 'p:gym00001'));

  // Drag Cafe to the top of your own places.
  const box = async (sel) => page.locator(sel).boundingBox();
  const cafe = await box('#placesList [data-reorder="p:caf00003"] [data-reorder-handle]');
  const mumRow = await box('#placesList [data-reorder="p:mum00002"]');
  await page.mouse.move(cafe.x + cafe.width / 2, cafe.y + cafe.height / 2);
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) await page.mouse.move(cafe.x + cafe.width / 2, cafe.y + cafe.height / 2 - ((cafe.y - mumRow.y + 10) * i) / 8);
  await page.mouse.up();
  ok('1. a place dragged to the top of your own goes there', JSON.stringify(await own()) === '["Cafe","Mum","Gym"]', JSON.stringify(await own()));
  ok('1. Home still first after', await page.evaluate(() => Places.all()[0].key === 'home'));

  // An icon from Mum's menu.
  await page.click('#placesList [data-place-menu="p:mum00002"]');
  await page.click('#placesList [data-place-icon="p:mum00002"]');
  await page.waitForSelector('#iconPickModal:not(.hidden) .iconTile');
  ok('1. the picker has categories, Food and drink among them', await page.evaluate(() => /Food and drink/.test(document.querySelector('#iconPickCats').textContent)));
  ok('1. well over 100 icons to pick from', await page.evaluate(() => document.querySelectorAll('#iconPickGrid .iconTile').length > 100));
  await shot('picker');
  // The search: tabs hidden while it finds, a pixel animal filled, nothing found said, and the
  // tabs back once it's cleared.
  await page.fill('#iconPickSearch', 'rooster');
  ok('1. a search hides the tabs', await page.evaluate(() => document.querySelector('#iconPickCats').classList.contains('hidden')));
  ok('1. and finds the pixel rooster, filled', await page.evaluate(() => {
    const t = [...document.querySelectorAll('#iconPickGrid .iconTile')];
    return t.length === 1 && t[0].dataset.iconPick === 'wi-rooster' && t[0].querySelector('svg').getAttribute('fill') === 'currentColor';
  }));
  await page.fill('#iconPickSearch', 'pet');
  ok('1. "pet" finds a dog by its tag, near the top', await page.evaluate(() => [...document.querySelectorAll('#iconPickGrid .iconTile')].slice(0, 4).some((t) => t.dataset.iconPick === 'dog')));
  await page.fill('#iconPickSearch', 'zzzz');
  ok('1. nothing found says so', await page.evaluate(() => !!document.querySelector('#iconPickGrid .iconPickNone')));
  await page.fill('#iconPickSearch', '');
  ok('1. cleared, the tabs are back', await page.evaluate(() => !document.querySelector('#iconPickCats').classList.contains('hidden') && document.querySelectorAll('#iconPickGrid .iconTile').length > 600));
  await page.click('#iconPickCats [data-icon-cat="food"]');
  ok('1. a category shows only its icons', await page.evaluate(() => document.querySelectorAll('#iconPickGrid .iconPickHead').length === 1));
  await page.click('#iconPickGrid [data-icon-pick="utensils"]');
  await page.waitForFunction(() => document.querySelector('#iconPickModal').classList.contains('hidden'));
  ok('1. the icon picked is Mum\'s', await page.evaluate(() => Places.get('p:mum00002').icon === 'li:utensils'));
  ok('1. and shows on its row', await page.evaluate(() => {
    const row = document.querySelector('#placesList [data-reorder="p:mum00002"] .placeMain');
    return !!row && row.innerHTML.includes(window.PlaceIcons.svg('utensils').match(/<path d="([^"]+)"/)[1]);
  }));
  ok('1. and on Navigate\'s button', await page.evaluate(() => {
    const btn = document.querySelector('[data-saved-place="p:mum00002"]');
    return !!btn && btn.innerHTML.includes(window.PlaceIcons.svg('utensils').match(/<path d="([^"]+)"/)[1]);
  }));

  // An icon in the form, then Default takes it off.
  await shot('places');
  await page.evaluate(() => Places.edit('p:gym00001'));
  await page.waitForSelector('#placeFormModal:not(.hidden)');
  await shot('place-form');
  ok('1. the form has an Icon button for your own place', await page.evaluate(() => !document.querySelector('#placeIconRow').hidden));
  await page.click('#placeIcon');
  await page.click('#iconPickGrid [data-icon-pick="dumbbell"]');
  await page.click('#placeSave');
  ok('1. the form saves the icon picked', await page.evaluate(() => Places.get('p:gym00001').icon === 'li:dumbbell'));
  await page.evaluate(() => Places.edit('home'));
  ok('1. Home\'s form has no Icon button', await page.evaluate(() => document.querySelector('#placeIconRow').hidden));
  await page.evaluate(() => closeModal('placeFormModal'));
  await page.evaluate(() => Places.edit('p:gym00001'));
  await page.click('#placeIcon');
  await page.click('#iconPickDefault');
  await page.click('#placeSave');
  ok('1. Default puts the pin back', await page.evaluate(() => Places.get('p:gym00001').icon === 'pin'));
  await page.evaluate(() => document.querySelector('#placesClose').click());

  // ---------- 2. a list's icon ----------
  await page.evaluate(() => { document.querySelector('#favsBtn').click(); });
  await page.click('#favListTabs [data-fav-list="uni"]');
  await page.click('#favListTools [data-fav-list-icon]');
  await page.click('#iconPickGrid [data-icon-pick="graduation-cap"]');
  await page.waitForFunction(() => LS.getFavLists().find((l) => l.id === 'uni').icon === 'graduation-cap');
  ok('2. the list keeps its icon', true);
  ok('2. on its tab', await page.evaluate(() => document.querySelector('#favListTabs [data-fav-list="uni"]').innerHTML.includes(window.PlaceIcons.svg('graduation-cap').match(/<path d="([^"]+)"/)[1])));
  ok('2. its stops wear it', await page.evaluate(() => favIconFor('stop:16009') === 'li:graduation-cap' && favIconFor('stop:16189') === 'star'));
  await shot('favs');
  await page.click('#favListTools [data-fav-list-order]');
  await shot('favs-order');
  ok('2. Reorder lists shows each list with a handle', await page.evaluate(() => document.querySelectorAll('#favListOrder [data-reorder-handle]').length === 2));
  await page.focus('#favListOrder [data-reorder="wkd"] [data-reorder-handle]');
  await page.keyboard.press('ArrowUp');
  ok('2. a list moved up', await page.evaluate(() => LS.getFavLists().map((l) => l.id).join() === 'wkd,uni'));
  await page.click('#favListOrder [data-fav-list-done]');
  await page.evaluate(() => closeModal('favsModal'));

  // ---------- 3. Bus timings' search ----------
  await page.evaluate(() => MainScreen.open('timings'));
  await page.click('#q');
  await page.waitForSelector('#acList.recents [data-recent-tab]');
  const tabs = await page.evaluate(() => [...document.querySelectorAll('#acList [data-recent-tab]')].map((t) => t.dataset.recentTab).join());
  ok('3. Recent, Favourites, Places', tabs === 'recent,favs,places', tabs);
  await page.click('#acList [data-recent-tab="favs"]');
  ok('3. a stop in Uni wears its icon there', await page.evaluate(() => {
    const row = [...document.querySelectorAll('#acList [data-saved-pick]')].find((b) => /NUS Raffles Hall/.test(b.textContent));
    return !!row && row.innerHTML.includes(window.PlaceIcons.svg('graduation-cap').match(/<path d="([^"]+)"/)[1]);
  }));
  await page.click('#acList [data-recent-tab="places"]');
  ok('3. the Places tab wears the bookmark', await page.evaluate(() => document.querySelector('#acList [data-recent-tab="places"]').innerHTML.includes(window.icons.bookmark.match(/ d="([^"]+)"/)[1])));
  const gymRow = page.locator('#acList [data-saved-pick]', { hasText: 'Gym' });
  await page.click('#acList [data-recent-tab="favs"]');
  await shot('search-favs');
  await page.click('#acList [data-recent-tab="places"]');
  await gymRow.click();
  await page.waitForFunction(() => !document.querySelector('#stopListModal, .stopListModal') || true);
  await page.waitForTimeout(400);
  ok('3. a place picked opens the stops near it', await page.evaluate(() => /Stops near Gym/.test(document.body.innerText)));
  await page.evaluate(() => document.querySelectorAll('.modal-backdrop:not(.hidden):not(.docked)').forEach((m) => closeModal(m.id)));

  // ---------- 4. Navigate's From ----------
  await page.evaluate(() => openNav());
  await page.waitForSelector('#navFrom');
  await page.click('#navFrom');
  await page.waitForSelector('#navFromAc.recents [data-recent-tab]');
  const navTabs = await page.evaluate(() => [...document.querySelectorAll('#navFromAc [data-recent-tab]')].map((t) => t.dataset.recentTab).join());
  ok('4. Recent, Places, Favourites, Calendar', navTabs === 'recent,places,favs,calendar', navTabs);
  ok('4. Places wears the Edge Tray\'s bookmark, not the star', await page.evaluate(() => {
    const t = document.querySelector('#navFromAc [data-recent-tab="places"]').innerHTML;
    return t.includes(window.icons.bookmark.match(/ d="([^"]+)"/)[1]) && !t.includes(window.icons.star.match(/ d="([^"]+)"/)[1]);
  }));
  await page.click('#navFromAc [data-recent-tab="favs"]');
  await page.waitForFunction(() => document.querySelectorAll('#navFromAc [data-saved-pick]').length === 3, null, { timeout: 5000 }).catch(() => {});
  await shot('nav-favs');
  ok('4. every favourite stop is there', await page.evaluate(() => document.querySelectorAll('#navFromAc [data-saved-pick]').length === 3));
  await page.locator('#navFromAc [data-saved-pick]', { hasText: 'SDE3' }).click();
  ok('4. a favourite stop picked is the start', await page.evaluate(() => nav.from?.label === 'SDE3' && Math.abs(nav.from.lat - 1.2978) < 1e-6), await page.evaluate(() => JSON.stringify(nav.from)));
  await page.evaluate(() => closeNav?.());

  // ---------- 5. Service alerts ----------
  await page.evaluate(() => MainScreen.open('alerts'));
  await page.waitForSelector('#alertsBody [data-alerts-part="trains"]');
  const shown = () => page.evaluate(() => ({
    parts: [...document.querySelectorAll('#alertsBody [data-alerts-part]')].filter((p) => !p.hidden && p.offsetParent).map((p) => p.dataset.alertsPart).join(),
    notify: !document.querySelector('#alertsNotify').hidden,
  }));
  await page.click('#alertsTabs [data-alerts-tab="all"]');
  await shot('alerts');
  let s = await shown();
  ok('5. All: every kind of alert, no notification choices', s.parts === 'trains,buses,lifts,roads,newsfeed' && !s.notify, JSON.stringify(s));
  for (const t of ['trains', 'lifts', 'roads', 'newsfeed']) {
    await page.click(`#alertsTabs [data-alerts-tab="${t}"]`);
    s = await shown();
    ok(`5. ${t}: only it`, s.parts === t && !s.notify, JSON.stringify(s));
  }
  await page.click('#alertsTabs [data-alerts-tab="notifications"]');
  s = await shown();
  ok('5. Notifications: the choices, no alerts', s.notify && s.parts === '', JSON.stringify(s));
  ok('5. the tab picked is kept', await page.evaluate(() => localStorage.getItem('sgbus.alertsTab') === 'notifications'));
  await page.click('#alertsTabs [data-alerts-tab="all"]');

  // ---------- 6. the stats picture ----------
  const size = await page.evaluate(() => { const c = TripHistory.statsImage(TripHistory.list()); return [c.width, c.height, c.toDataURL('image/png').length]; });
  ok('6. the picture is 1080 by 1350', size[0] === 1080 && size[1] === 1350, size.join());
  ok('6. with something drawn on it', size[2] > 20000, size.join());
  ok('6. in the page\'s font, Jua', await page.evaluate(() => /Jua/.test(TripHistory.statsFont())));
  ok('6. and in Material You, the phone\'s own', await page.evaluate(() => {
    document.documentElement.setAttribute('data-look', 'material');
    const f = TripHistory.statsFont();
    document.documentElement.removeAttribute('data-look');
    return /system-ui/.test(f) && !/Jua/.test(f);
  }));
  await page.evaluate(() => MainScreen.open('trips'));
  await page.waitForSelector('#tripsBody [data-stats-save]');
  const [download] = await Promise.all([page.waitForEvent('download', { timeout: 5000 }).catch(() => null), page.click('#tripsBody [data-stats-save]')]);
  ok('6. Save as image downloads sgbus-stats.png', download?.suggestedFilename() === 'sgbus-stats.png', download?.suggestedFilename());
  if (process.env.SHOT) fs.writeFileSync(process.env.SHOT, Buffer.from((await page.evaluate(async () => { await TripHistory.fontsReady(); return TripHistory.statsImage(TripHistory.list()).toDataURL('image/png'); })).split(',')[1], 'base64'));

  // ---------- 7. sync ----------
  const sync = await page.evaluate(() => {
    const mine = ownFavs();
    const placesArr = mine.arrange.find((a) => a.field === 'places');
    const listsArr = mine.arrange.find((a) => a.field === 'lists');
    // Another device: the places the other way round, Gym with a heart; Uni first with a bus.
    const other = cleanFavs({
      places: mine.places,
      favLists: [{ name: 'Uni', items: ['stop:16009'], icon: 'bus-front' }],
      arrange: [
        { field: 'places', value: JSON.stringify([['1.29950,103.77120', 'heart'], ['1.31010,103.81010', ''], ['1.32020,103.82020', 'coffee']]) },
        { field: 'lists', value: JSON.stringify([['Uni', 'bus-front'], ['Weekends', 'tent']]) },
        { field: 'places', value: 'not json' },
      ],
    });
    const offered = favItems(other).filter((f) => f.kind === 'arrange');
    const added = mergeFavs({ ...other, places: [], favLists: [] });
    return {
      sent: !!placesArr && !!listsArr && JSON.parse(placesArr.value).length === 3,
      cleaned: other.arrange.length,
      offered: offered.length,
      added,
      places: Places.all().filter((p) => p.key.startsWith('p:')).map((p) => `${p.name}:${p.picked || ''}`).join(),
      lists: LS.getFavLists().map((l) => `${l.name}:${l.icon || ''}`).join(),
      kinds: ownKinds().filter((k) => k.startsWith('arrange:')).join(),
    };
  });
  ok('7. this device sends its order and icons, places and lists', sync.sent);
  ok('7. the other\'s are checked, junk left out', sync.cleaned === 2, sync.cleaned);
  ok('7. offered as their own items', sync.offered === 2, sync.offered);
  ok('7. taking them counts both', sync.added === 2, sync.added);
  ok('7. the places in the other\'s order, with every icon of the other\'s', sync.places === 'Gym:heart,Mum:,Cafe:coffee', sync.places);
  ok('7. the lists too', sync.lists === 'Uni:bus-front,Weekends:tent', sync.lists);
  // And its places' preferred stops (scripts/place-stops-test.cjs).
  ok('7. this device says it keeps both', sync.kinds === 'arrange:places,arrange:lists,arrange:stops,arrange:buses', sync.kinds);

  // ---------- the sgbus terminal keeps them ----------
  // A command that saves (place set, fav add) writes your places back: their icons and order stay.
  const term = async (line) => {
    await page.fill('.termIn', line);
    await page.press('.termIn', 'Enter');
    await page.waitForFunction(() => !document.querySelector('.terminal')?.classList.contains('busy'), null, { timeout: 10000 }).catch(() => {});
    await page.waitForTimeout(300);
  };
  await page.evaluate(() => openTerminal());
  await page.waitForSelector('.termIn');
  await term('place set Cafe 16009');
  await term('fav add 18331');
  const kept = await page.evaluate(() => Places.all().filter((p) => p.key.startsWith('p:')).map((p) => `${p.name}:${p.picked || ''}`).join());
  ok('terminal: a place moved keeps its icon and its place in your order', kept === 'Gym:heart,Mum:,Cafe:coffee', kept);
  ok('terminal: and it moved', await page.evaluate(() => Places.all().find((p) => p.name === 'Cafe')?.stop === '16009'));
  // A list's numbered lines are buttons; and right after a list, its number on its own picks.
  await term('near 1.299,103.771');
  const pickRows = await page.evaluate(() => [...document.querySelectorAll('.termPick')].map((r) => r.textContent.replace('*', ' ').trim().split(/\s+/).slice(0, 2).join(' ')));
  ok('terminal: a list\'s lines are numbered and clickable', pickRows.length === 3 && /^1\. \d{5}$/.test(pickRows[0]), JSON.stringify(pickRows));
  const second = pickRows[1].split(' ')[1];
  await page.evaluate(() => { const rows = document.querySelectorAll('.termPick'); rows[rows.length - 2].click(); });
  await page.waitForTimeout(800);
  ok('terminal: a click runs it, echoed as typed', await page.evaluate((code) => [...document.querySelectorAll('.termEcho')].pop().textContent.endsWith(code), second));
  ok('terminal: and shows its timings', await page.evaluate((code) => document.querySelector('.termScreen, .terminal').textContent.includes(`(${code})`), second));
  await term('near 1.299,103.771');
  const first = pickRows[0].split(' ')[1];
  await term('1');
  ok('terminal: a bare number right after a list picks from it', await page.evaluate((code) => { const rows = [...document.querySelectorAll('.termRow')]; const i = rows.findLastIndex((r) => r.classList.contains('termEcho')); return rows.slice(i).some((r) => r.textContent.includes(`(${code})`)); }, first));
  await page.evaluate(() => Terminal.close());

  // ---------- Glance and Explorer ----------
  ok('Glance: a stop in a list wears its icon', await page.evaluate(async () => {
    MainScreen.open('glance');
    await Glance.refresh();
    return [...document.querySelectorAll('#glanceStops .glanceStopHead')].some((b) => b.dataset.stop === '16009' && b.querySelector('.glanceStopIcon'));
  }));
  await shot('glance');

  ok('8. no errors on the page', !errors.length, errors.join(' | '));
  await browser.close();
  console.log(fails ? `\n${fails} failed` : '\nall passed');
  process.exit(fails ? 1 : 0);
})();
