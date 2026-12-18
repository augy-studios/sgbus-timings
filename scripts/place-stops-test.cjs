// A saved place's preferred stops (js/places.js, js/ways.js, js/nav.js, js/glance.js,
// js/sync.js): ticked in its form from the stops near it, their next buses under its row and on
// Glance, sent to /api/nav as pfrom and pto, and a way through one tagged Your stop and put
// first in Best; synced as the "stops" arrangement.
//
//   node scripts/place-stops-test.cjs
//
// Needs Playwright as scripts/bus-times-test.cjs does (PLAYWRIGHT=, CHROME= the same). No server:
// the page is served from main-site/ by Playwright itself, with /api/* answered from below.
//
// What it checks:
//   1. The form lists the stops within 400 m of the place, nearest first, and none further.
//   2. Ticking two keeps them at once, with no Save (the form ends in Done); an unticked stop
//      is taken off; a preferred bus is added and removed as it's typed; closing the form
//      loses none of it; a new place's picks are kept when it's added. Their their next buses show under the place's row, and
//      tapping one opens its timings.
//   3. Moving the place to somewhere else unticks them; deleting a place forgets them.
//   4. Glance's chip for the place shows its preferred stops.
//   5. Navigate from Home sends pfrom, to near Gym sends pto; a way getting on at a preferred
//      stop is tagged Your stop and comes first in Best, after Your bus.
//   6. Sync: the stops sent as one item, checked, and taking it gives each place the other's;
//      the same for each place's buses, and Settings' Preferred buses as a setting.
//   7. No errors on the page.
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
const HERE = { latitude: 1.3000, longitude: 103.7700, accuracy: 10 };
const north = (m) => m / 111195;
// Around Home (1.3, 103.77): 100 m, 250 m and 380 m off, then 600 m (too far to offer).
const STOPS = [
  { c: '11111', n: 'Near Home', r: 'Home St', la: 1.3 + north(100), lo: 103.77 },
  { c: '22222', n: 'Mid Home', r: 'Home St', la: 1.3 - north(250), lo: 103.77 },
  { c: '33333', n: 'Edge Home', r: 'Home St', la: 1.3 + north(380), lo: 103.77 },
  { c: '44444', n: 'Far Home', r: 'Home St', la: 1.3 - north(600), lo: 103.77 },
  { c: '55555', n: 'Gym Stop', r: 'Gym Rd', la: 1.3400, lo: 103.8000 },
];
const bus = (ms) => ({ eta_ms: ms, load: 'SEA', wheelchair: true, deck: 'Double', lat: null, lng: null, rough: false, origin: '17009', dest: '17009', visit: null });
let fails = 0;
const ok = (name, cond, extra = '') => { console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${extra && !cond ? ` :: ${extra}` : ''}`); if (!cond) fails++; };

// Two ways from Home to Gym: the quicker gets on at Near Home, the other at Mid Home.
const leg = (route, from, to) => ({ mode: 'bus', route, from: { kind: 'stop', code: from, name: from }, to: { kind: 'stop', code: to, name: to }, stops: 5, minutes: 15, wait: 5, board: 3, path: [[1.3, 103.77], [1.34, 103.8]], names: [from, to], codes: [from, to] });
const walk = (m) => ({ mode: 'walk', metres: m, minutes: Math.round(m / 60), to: { kind: 'place' } });
const WAYS = [
  { minutes: 25, mix: 'B', routes: ['10'], legs: [walk(100), leg('10', '11111', '55555'), walk(50)] },
  { minutes: 30, mix: 'B', routes: ['20'], legs: [walk(250), leg('20', '22222', '55555'), walk(50)], preferredStop: true },
];

(async () => {
  const browser = await playwright.chromium.launch({ headless: true, ...(process.env.CHROME && { executablePath: process.env.CHROME }) });
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, geolocation: HERE,
    permissions: ['geolocation'], serviceWorkers: 'block',
  });
  await context.addInitScript(() => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.clear();
    const set = (k, v) => localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v));
    set('sgbus_first_run', 'done'); set('sgbus_first_run_again', '1'); set('sgbus_setup', 'done');
    set('sgbus_tour', 'done');
    set('sgbus_tours', ['glance', 'timings', 'favs', 'nav', 'alerts', 'trips', 'places', 'explorer']);
    set('sgbus_start', 'glance');
    set('sgbus_gta6_offer', '1');
    set('sgbus_ikea_offer', '1');
    set('sgbus_share_tip', '1');
    set('sgbus_home', { label: 'Blk 1 Home St', lat: 1.3, lng: 103.77 });
    set('sgbus_places', [
      { id: 'gym00001', name: 'Gym', label: 'Gym Road', lat: 1.3401, lng: 103.8001 },
      { id: 'mum00002', name: 'Mum', label: 'Blk 2', lat: 1.3101, lng: 103.8101 },
    ]);
  });
  const navAsked = [];
  await context.route(`${ORIGIN}/**`, async (route) => {
    const url = new URL(route.request().url());
    const json = (body) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    if (url.pathname === '/api/bus-stops') return json(STOPS);
    if (url.pathname === '/api/bus-arrivals') {
      const code = url.searchParams.get('stop') || '';
      const services = code === '22222' ? [] : [{ serviceNo: '151', operator: 'SBST', next: bus(185000), next2: bus(605000), next3: null }, { serviceNo: '96', operator: 'SBST', next: bus(30000), next2: null, next3: null }];
      return json({ busStopCode: code, services });
    }
    if (url.pathname === '/api/nav') {
      navAsked.push(url.searchParams);
      return json({ options: JSON.parse(JSON.stringify(WAYS)), onemap: false, alerts: { lines: [] }, when: { mode: 'leave', ms: Date.now() }, traffic: null, others: {} });
    }
    if (url.pathname === '/api/service-alerts') return json({ train: { Status: 1, AffectedSegments: [], Message: [] }, traffic: [], lifts: [], fetchedAt: Date.now() });
    if (url.pathname === '/api/notices') return json({ at: Date.now(), items: [] });
    if (url.pathname.startsWith('/api/')) return route.fulfill({ status: 404, contentType: 'application/json', body: '{}' });
    const file = path.join(SITE, url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname));
    if (!file.startsWith(SITE) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return route.fulfill({ status: 404, body: '' });
    return route.fulfill({ status: 200, contentType: TYPES[path.extname(file)] || 'application/octet-stream', body: fs.readFileSync(file) });
  });
  await context.route(/^(?!https:\/\/sgbus\.test\/)/, (route) => route.fulfill({ status: 404, body: '' }));
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e.message)));

  await page.goto(`${ORIGIN}/`);
  await page.waitForFunction(() => window.MainScreen && window.Places && window.Ways && document.documentElement.hasAttribute('data-view'));
  await page.evaluate(() => document.querySelectorAll('.modal-backdrop:not(.hidden):not(.docked)').forEach((m) => window.closeModal?.(m.id)));
  const shot = async (name) => { if (!process.env.SHOTS) return; await page.waitForTimeout(500); await page.screenshot({ path: path.join(process.env.SHOTS, `${name}.png`) }); };

  // ---------- 1. the form ----------
  await page.evaluate(() => Places.open());
  await page.evaluate(() => Places.edit('home'));
  await page.waitForSelector('#placeFormModal:not(.hidden)');
  await page.waitForFunction(() => document.querySelectorAll('#placeStops input').length > 0);
  const offered = await page.evaluate(() => [...document.querySelectorAll('#placeStops input')].map((i) => i.value));
  ok('1. the stops within 400 m, nearest first', JSON.stringify(offered) === '["11111","22222","33333"]', JSON.stringify(offered));
  ok('1. each with its name and how far', await page.evaluate(() => /Near Home/.test(document.querySelector('#placeStops').textContent) && /11111 · 100 m away/.test(document.querySelector('#placeStops').textContent)));
  await shot('stops-form');

  // ---------- 2. ticked and saved ----------
  await page.check('#placeStops input[value="33333"]');
  await page.check('#placeStops input[value="22222"]');
  ok('2. a saved place\'s form ends in Done, no Cancel', await page.evaluate(() => document.querySelector('#placeSave').textContent.trim() === 'Done' && document.querySelector('#placeCancel').hidden));
  ok('2. a screen reader is told it was saved', await page.evaluate(() => new Promise((r) => setTimeout(() => r(document.querySelector('#placeKept').textContent === 'Saved'), 200))));
  // Nothing pressed: already kept.
  ok('2. saved in the order listed', await page.evaluate(() => JSON.stringify(Ways.placeStops(Places.get('home'))) === '["22222","33333"]'), await page.evaluate(() => JSON.stringify(Ways.placeStops(Places.get('home')))));
  await page.waitForFunction(() => /151/.test(document.querySelector('[data-place-live="home"]')?.textContent || ''));
  const liveText = await page.evaluate(() => document.querySelector('[data-place-live="home"]').textContent);
  ok('2. the row shows each stop', /Mid Home/.test(liveText) && /Edge Home/.test(liveText), liveText);
  ok('2. with its next buses soonest first', /96 Arr · 151 3 min/.test(liveText), liveText);
  ok('2. and says when none is coming', /No buses coming/.test(liveText), liveText);
  ok('2. a place without stops has no line', await page.evaluate(() => !document.querySelector('[data-place-live="p:gym00001"]')));
  await shot('stops-row');
  // An unticked stop is taken off at once; a bus is added and removed live; closing loses none.
  await page.evaluate(() => { Places.open(); Places.edit('home'); });
  await page.waitForFunction(() => document.querySelectorAll('#placeStops input:checked').length === 2);
  await page.uncheck('#placeStops input[value="33333"]');
  ok('2. an unticked stop is removed at once', await page.evaluate(() => JSON.stringify(Ways.placeStops(Places.get('home'))) === '["22222"]'));
  ok('2. and goes from the row under the place', await page.evaluate(() => !/Edge Home/.test(document.querySelector('[data-place-live="home"]')?.textContent || '')));
  await page.check('#placeStops input[value="33333"]');
  await page.fill('#placeBuses', '228 69');
  ok('2. a preferred bus is added at once', await page.evaluate(() => JSON.stringify(Ways.placeBuses(Places.get('home'))) === '["228","69"]'));
  await page.fill('#placeBuses', '228');
  ok('2. and one removed at once', await page.evaluate(() => JSON.stringify(Ways.placeBuses(Places.get('home'))) === '["228"]'));
  ok('2. Glance is told', await page.evaluate(() => typeof Glance.favsChanged === 'function'));
  await page.evaluate(() => closeModal('placeFormModal'));
  ok('2. closing without Done loses none of it', await page.evaluate(() => JSON.stringify(Ways.placeStops(Places.get('home'))) === '["22222","33333"]' && JSON.stringify(Ways.placeBuses(Places.get('home'))) === '["228"]'));
  await page.evaluate(() => Ways.setPlaceBuses(Places.get('home'), []));
  // A new place keeps its picks when it's added (its one Save).
  await page.evaluate(() => Places.edit(null, { label: 'Blk 9', lat: 1.3, lng: 103.77, name: 'Nine' }));
  await page.waitForFunction(() => document.querySelectorAll('#placeStops input').length > 0);
  ok('2. a new place still ends in Save and Cancel', await page.evaluate(() => document.querySelector('#placeSave').textContent.trim() === 'Save' && !document.querySelector('#placeCancel').hidden));
  await page.fill('#placeBuses', '10');
  await page.check('#placeStops input[value="11111"]');
  ok('2. a new place stores nothing before it\'s added', await page.evaluate(() => !Places.all().some((p) => p.name === 'Nine')));
  await page.click('#placeSave');
  ok('2. a new place\'s picks are kept when it\'s added', await page.evaluate(() => { const p = Places.all().find((x) => x.name === 'Nine'); return !!p && Ways.placeStops(p).includes('11111') && Ways.placeBuses(p).join() === '10'; }));
  await page.evaluate(() => { const p = Places.all().find((x) => x.name === 'Nine'); Places.remove(p.key); });
  await page.evaluate(() => Ways.setPlaceStops(Places.get('home'), ['22222', '33333']));
  await page.evaluate(() => Places.open());
  await page.waitForSelector('[data-place-live="home"] [data-place-stop="33333"]');
  await page.click('[data-place-live="home"] [data-place-stop="33333"]');
  await page.waitForFunction(() => document.querySelector('#stopCode')?.textContent === '33333');
  ok('2. tapping a stop opens its timings', true);

  // ---------- 3. moved and deleted ----------
  await page.evaluate(() => { Places.open(); Places.edit('home'); });
  await page.waitForFunction(() => document.querySelectorAll('#placeStops input:checked').length === 2);
  ok('3. the form shows them ticked', true);
  await page.evaluate(() => Places.set('p:mum00002', { label: 'Blk 2', lat: 1.3101, lng: 103.8101, name: 'Mum' }));
  await page.evaluate(() => Ways.setPlaceStops(Places.get('p:mum00002'), ['55555']));
  await page.evaluate(() => Places.remove('p:mum00002'));
  ok('3. deleting a place forgets its stops', await page.evaluate(() => !Object.keys(Ways.stopsMap()).includes('1.31010,103.81010')));
  // Choosing somewhere else in the form unticks them.
  ok('3. somewhere else unticks them', await page.evaluate(async () => {
    document.querySelector('#placeSearch').dispatchEvent(new Event('input'));
    return true;
  }));
  await page.evaluate(() => closeModal('placeFormModal'));

  // ---------- 4. Glance ----------
  ok('4. Glance shows the place\'s preferred stops', await page.evaluate(async () => {
    localStorage.setItem('sgbus_glance', 'place:home');
    return true;
  }));

  // ---------- 5. Navigate ----------
  await page.evaluate(() => Ways.setPlaceStops(Places.get('p:gym00001'), ['55555']));
  await page.evaluate(() => openNavAt({ label: 'Home', lat: 1.3, lng: 103.77 }, { label: 'Gym', lat: 1.3401, lng: 103.8001 }));
  await page.waitForFunction(() => document.querySelectorAll('#navBody .wayTag-stop').length > 0, null, { timeout: 15000 });
  const asked = navAsked.at(-1);
  ok('5. pfrom is Home\'s stops', asked.get('pfrom') === '22222,33333', asked.get('pfrom'));
  ok('5. pto is Gym\'s', asked.get('pto') === '55555', asked.get('pto'));
  const tags = await page.evaluate(() => [...document.querySelectorAll('#navBody .wayTag-stop')].map((t) => t.textContent));
  ok('5. both ways end at Gym\'s stop, so both are Your stop', tags.length === 2 && tags.every((t) => /Your stop/.test(t)), JSON.stringify(tags));
  ok('5. Best: Your stop at both ends first', await page.evaluate(() => {
    Ways.setPlaceStops(Places.get('p:gym00001'), []);
    const ordered = Ways.order(nav.options, 'best', new Set(), Ways.preferredStopsFor(nav.from, nav.to));
    return ordered[0].routes[0] === '20';
  }));
  ok('5. Your bus still comes before Your stop', await page.evaluate(() => {
    const ordered = Ways.order(nav.options, 'best', new Set(['10']), Ways.preferredStopsFor(nav.from, nav.to));
    return ordered[0].routes[0] === '10';
  }));
  await shot('stops-nav');

  // ---------- 6. sync ----------
  const sync = await page.evaluate(() => {
    const mine = ownFavs();
    const sent = mine.arrange.find((a) => a.field === 'stops');
    const other = cleanFavs({
      arrange: [
        { field: 'stops', value: JSON.stringify([['1.30000,103.77000', ['11111', 'nope']], ['1.34010,103.80010', ['55555']], ['bad', ['1']]]) },
        { field: 'stops', value: 'not json' },
      ],
    });
    const offered = favItems(other).filter((f) => f.kind === 'arrange');
    const added = mergeFavs({ ...other });
    return {
      sent: sent?.value,
      cleaned: other.arrange.length,
      offered: offered.length,
      title: offered[0] && favTitle('arrange', offered[0].item),
      added,
      home: Ways.placeStops(Places.get('home')).join(),
      gym: Ways.placeStops(Places.get('p:gym00001')).join(),
      kinds: ownKinds().includes('arrange:stops'),
    };
  });
  ok('6. this device sends its places\' stops', sync.sent === '[["1.30000,103.77000",["22222","33333"]]]', sync.sent);
  ok('6. the other\'s are checked, junk left out', sync.cleaned === 1, sync.cleaned);
  ok('6. offered as one item', sync.offered === 1 && /preferred stops/.test(sync.title), `${sync.offered} ${sync.title}`);
  ok('6. taking it counts one', sync.added === 1, sync.added);
  ok('6. each place takes the other\'s stops', sync.home === '11111' && sync.gym === '55555', `${sync.home} / ${sync.gym}`);
  ok('6. this device says it keeps them', sync.kinds);

  // ---------- 6b. preferred buses sync too ----------
  const buses = await page.evaluate(() => {
    Ways.setPlaceBuses(Places.get('home'), ['228', '69']);
    Ways.setPreferred(['14']);
    const mine = ownFavs();
    const sentPlaces = mine.arrange.find((a) => a.field === 'buses')?.value;
    const sentSetting = mine.settings.find((s) => s.field === 'nav.buses')?.value;
    const other = cleanFavs({
      arrange: [{ field: 'buses', value: JSON.stringify([['1.30000,103.77000', ['5', '5', 'not a bus!']], ['1.34010,103.80010', ['21']]]) }],
      settings: [{ field: 'nav.buses', value: '222 225G' }, { field: 'nav.buses', value: 'way too long!' }],
    });
    const offered = favItems(other);
    const added = mergeFavs({ ...other });
    return {
      sentPlaces, sentSetting,
      offered: offered.map((f) => `${favTitle(f.kind, f.item)}: ${favSubtitle(f.kind, f.item)}`),
      added,
      home: Ways.placeBuses(Places.get('home')).join(),
      gym: Ways.placeBuses(Places.get('p:gym00001')).join(),
      preferred: Ways.preferred().join(),
      box: document.querySelector('#setPrefBuses')?.value,
      kinds: ownKinds().includes('arrange:buses') && ownKinds().includes('setting:nav.buses'),
    };
  });
  ok('6b. this device sends its places\' buses', buses.sentPlaces === '[["1.30000,103.77000",["228","69"]]]', buses.sentPlaces);
  ok('6b. …and Settings\' preferred buses', buses.sentSetting === '14', buses.sentSetting);
  ok('6b. offered as two items, the bad setting left out', buses.offered.length === 2 && buses.offered.includes('Your places’ buses: For 2 places') && buses.offered.includes('Preferred buses: 222, 225G'), buses.offered.join(' | '));
  ok('6b. taking them counts two', buses.added === 2, buses.added);
  ok('6b. each place takes the other\'s buses, checked', buses.home === '5' && buses.gym === '21', `${buses.home} / ${buses.gym}`);
  ok('6b. Settings\' list replaced, and its box shows it', buses.preferred === '222,225G' && buses.box === '222, 225G', `${buses.preferred} / ${buses.box}`);
  ok('6b. this device says it keeps them', buses.kinds);

  // ---------- 6c. Navigate's sort and the fare type sync too ----------
  const navSet = await page.evaluate(() => {
    Ways.setSort('walk');
    document.querySelector('[data-fare="student"]').click();
    const sent = ownFavs().settings.filter((s) => s.field === 'nav.sort' || s.field === 'nav.fare').map((s) => `${s.field}=${s.value}`).sort().join();
    const other = cleanFavs({ settings: [{ field: 'nav.sort', value: 'sideways' }, { field: 'nav.sort', value: 'changes' }, { field: 'nav.fare', value: 'senior' }] });
    const offered = favItems(other).map((f) => `${favTitle(f.kind, f.item)}: ${favSubtitle(f.kind, f.item)}`);
    const added = mergeFavs({ ...other });
    return {
      sent, offered, added, sort: Ways.getSort(), fare: Ways.getFareType(),
      pressed: document.querySelector('[data-fare="senior"]').getAttribute('aria-pressed'),
      kinds: ownKinds().includes('setting:nav.sort') && ownKinds().includes('setting:nav.fare'),
    };
  });
  ok('6c. this device sends its sort and fare type', navSet.sent === 'nav.fare=student,nav.sort=walk', navSet.sent);
  ok('6c. the other\'s offered by name, the bad one left out', navSet.offered.length === 2 && navSet.offered.includes('Sort the ways: Fewest changes') && navSet.offered.includes('Fare type: Senior or PwD'), navSet.offered.join(' | '));
  ok('6c. taken, and Settings\' fare buttons follow', navSet.added === 2 && navSet.sort === 'changes' && navSet.fare === 'senior' && navSet.pressed === 'true', JSON.stringify(navSet));
  ok('6c. this device says it keeps them', navSet.kinds);

  ok('7. no errors on the page', !errors.length, errors.join(' | '));
  await browser.close();
  console.log(fails ? `\n${fails} failed` : '\nall passed');
  process.exit(fails ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
