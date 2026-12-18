// Routines' stop picker (main-site/js/reminders.js): Add a routine, and the pencil that edits one,
// offer a search (the main search's own matchStops), stops near you, recent stops, and your
// favourites, each a button, then the stop's buses to tick.
//
//   node scripts/routines-stop-picker-test.cjs
//
// Needs Playwright as scripts/layout-check-test.cjs does (PLAYWRIGHT=<path>, or a global
// install), and Chrome: CHROME=<path to Chrome> to use the system's. No server: the page is
// served from main-site/ by Playwright itself, with /api/* answered from what's below, and the
// page told it's inside the Android app (routines are only set there).
//
// What it checks:
//   1. Search by name finds the stop; by code finds it; Enter picks the first; nothing found says so.
//   2. Near you: with location not allowed there's no section and no location lookup at all;
//      allowed, the stops are nearest first with their distance.
//   3. Recent: the main search's stops, newest first, once each, at most eight.
//   4. Favourites are listed, and the stop on screen comes first as "Open now".
//   5. Picking a stop shows it, offers its buses to tick, and a routine saves with it.
//   6. Editing a routine's stop keeps the buses that also call at the new stop, and drops the rest.
//   7. Keyboard: Down from the search into the list, Down and Up through it, Up back to the
//      search, Enter picks the first match, Esc clears the search; every row is a button with its
//      name, code and distance in its text; the search has a label.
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

// Two stops by Clementi (where the phone is), one on Kent Ridge, and twelve far away in Bedok.
const STOPS = [
  { c: '17179', n: 'Clementi Stn Exit B', r: 'Commonwealth Ave West', la: 1.31509, lo: 103.76516 },
  { c: '17009', n: 'Clementi Int', r: 'Clementi Ave 3', la: 1.31560, lo: 103.76460 },
  { c: '16009', n: 'Kent Ridge Ter', r: 'Kent Ridge Cres', la: 1.29452, lo: 103.76918 },
  ...Array.from({ length: 12 }, (_, i) => ({ c: `840${String(i).padStart(2, '0')}`, n: `Bedok Stop ${i}`, r: 'Bedok Rd', la: 1.3236 + i * 0.0003, lo: 103.9300 })),
];
// Which buses call where: 96 and 183 at Clementi Stn, 183 and 33 at Kent Ridge, 33 at Bedok 0.
const ROUTES = {
  services: { 96: {}, 183: {}, 33: {} },
  runs: {
    96: { 1: { stops: ['17179', '17009'], times: [] } },
    183: { 1: { stops: ['17179', '16009'], times: [] } },
    33: { 1: { stops: ['16009', '84000'], times: [] } },
  },
};
const ROUTINE = { id: 'r1', code: '17179', name: 'Clementi Stn Exit B', buses: ['96', '183'], time: '0745', days: [1, 2, 3, 4, 5] };

let fails = 0;
const ok = (name, cond, extra = '') => { console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${extra ? ` :: ${extra}` : ''}`); if (!cond) fails++; };

// The Android app, as far as the page can tell (js/app-bridge.js): Capacitor's bridge, saying it
// has routines. The routines handed over are kept, to look at.
function asApp() {
  window.__routinesSent = [];
  window.Capacitor = {
    getPlatform: () => 'android',
    nativePromise: (plugin, method, options) => {
      if (plugin === 'SgBus' && method === 'info') return Promise.resolve({ version: '3.3.1', features: ['routines', 'routinewild', 'locationon', 'lastbus'] });
      if (plugin === 'SgBus' && method === 'location') return Promise.resolve({ on: true });
      if (plugin === 'Reminders' && method === 'routines') window.__routinesSent.push(options.list);
      if (plugin === 'Reminders' && method === 'status') return Promise.resolve({ notifications: true, lastBus: [], nearStops: [], routines: 0 });
      return Promise.resolve({});
    },
    addListener: () => ({ remove() {} }),
  };
}

async function site(browser, { allowed = false, recents = [], favs = [], routines = [] } = {}) {
  const context = await browser.newContext({
    viewport: { width: 400, height: 900 },
    geolocation: { latitude: 1.31509, longitude: 103.76516, accuracy: 10 },
    permissions: allowed ? ['geolocation'] : [], serviceWorkers: 'block',
  });
  await context.addInitScript((seed) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.clear();
    const set = (k, v) => localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v));
    set('sgbus_first_run', 'done'); set('sgbus_first_run_again', '1'); set('sgbus_setup', 'done');
    set('sgbus_tour', 'done');
    set('sgbus_tours', ['glance', 'timings', 'favs', 'nav', 'alerts', 'trips', 'places', 'explorer']);
    set('sgbus_start', 'timings');
    set('sgbus_lang', 'en');
    if (seed.recents.length) set('sgbus_recents', seed.recents);
    if (seed.favs.length) set('sgbus_favs_v2', seed.favs);
    if (seed.routines.length) set('sgbus_routines', seed.routines);
    // Counts every lookup of where the phone is: with location not allowed, there must be none.
    window.__geoCalls = 0;
    const geo = navigator.geolocation;
    if (geo) {
      const first = geo.getCurrentPosition.bind(geo);
      geo.getCurrentPosition = (...a) => { window.__geoCalls++; return first(...a); };
    }
  }, { recents, favs, routines });
  await context.addInitScript(asApp);
  await context.route(`${ORIGIN}/**`, async (route) => {
    const url = new URL(route.request().url());
    const json = (body) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    if (url.pathname === '/api/bus-stops') return json(STOPS);
    if (url.pathname === '/api/bus-routes') return json(ROUTES);
    if (url.pathname === '/api/bus-arrivals') return json({ busStopCode: url.searchParams.get('stop'), services: [] });
    if (url.pathname.startsWith('/api/')) return route.fulfill({ status: 404, contentType: 'application/json', body: '{}' });
    const file = path.join(SITE, url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname));
    if (!file.startsWith(SITE) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return route.fulfill({ status: 404, body: '' });
    return route.fulfill({ status: 200, contentType: TYPES[path.extname(file)] || 'application/octet-stream', body: fs.readFileSync(file) });
  });
  await context.route(/^(?!https:\/\/sgbus\.test\/)/, (route) => route.fulfill({ status: 404, body: '' }));
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => { errors.push(String(e.message)); if (process.env.DEBUG) console.log(e.stack); });
  await page.goto(`${ORIGIN}/`);
  await page.waitForFunction(() => window.MainScreen && document.documentElement.hasAttribute('data-view'));
  await page.evaluate(() => { document.querySelectorAll('.modal-backdrop:not(.hidden):not(.docked)').forEach((m) => window.closeModal?.(m.id)); document.body.classList.remove('touring'); });
  return { context, page, errors };
}

async function openRoutines(page) {
  await page.evaluate(() => document.getElementById('routinesTrayBtn').click());
  await page.waitForFunction(() => !document.getElementById('routineModal').classList.contains('hidden'));
  await page.waitForFunction(() => document.querySelectorAll('#routineStopList .routineStopBtn').length > 0 || document.querySelector('#routineStopList') !== null);
  await page.waitForTimeout(300);
}

// The picker's sections, as { heading: [button text, ...] }.
const sections = (page) => page.evaluate(() => {
  const out = {};
  document.querySelectorAll('#routineStopList .routineStopHead').forEach((h) => {
    out[h.textContent.trim()] = [...h.parentElement.querySelectorAll(`[aria-labelledby="${h.id}"] .routineStopBtn`)].map((b) => b.textContent.trim().replace(/\s+/g, ' '));
  });
  return out;
});
const codesOf = (page, heading) => sections(page).then((s) => (s[heading] || []).map((t) => t.match(/\b\d{5}\b/)?.[0]));
const chosen = (page) => page.evaluate(() => document.getElementById('routineStopChosen').textContent.trim());
const saved = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('sgbus_routines') || '[]'));

(async () => {
  const browser = await playwright.chromium.launch({ headless: true, ...(process.env.CHROME && { executablePath: process.env.CHROME }) });

  // ---- 1. Search ----
  {
    const { context, page, errors } = await site(browser);
    await openRoutines(page);
    ok('1. nothing to pick from at first: no sections', Object.keys(await sections(page)).length === 0, JSON.stringify(await sections(page)));
    ok('1. and says to pick a stop', await chosen(page) === 'Pick a stop.', await chosen(page));
    ok('1. the search has a label', await page.evaluate(() => document.querySelector('label[for="routineStopSearch"]')?.textContent.trim() === 'Stop'));
    await page.fill('#routineStopSearch', 'kent ridge');
    await page.waitForTimeout(150);
    let found = await codesOf(page, 'Results');
    ok('1. search by name finds the stop', found.includes('16009'), found.join(','));
    await page.fill('#routineStopSearch', '84009');
    await page.waitForTimeout(150);
    found = await codesOf(page, 'Results');
    ok('1. search by a 5-digit code finds that stop', found[0] === '84009', found.join(','));
    await page.fill('#routineStopSearch', 'zzzz nothing');
    await page.waitForTimeout(150);
    ok('1. no match says so', /No bus stops matched/.test(await page.textContent('#routineStopList')));
    await page.fill('#routineStopSearch', 'clementi');
    await page.waitForTimeout(150);
    await page.press('#routineStopSearch', 'Enter');
    await page.waitForTimeout(150);
    ok('1. Enter picks the first match', (await chosen(page)).includes('(17179)') || (await chosen(page)).includes('(17009)'), await chosen(page));
    ok('1. no page errors', errors.length === 0, errors.join('; '));
    await context.close();
  }

  // ---- 2. Near you ----
  {
    const { context, page } = await site(browser, { allowed: false });
    await openRoutines(page);
    ok('2. location not allowed: no Near you', !(await sections(page))['Near you']);
    ok('2. and location was never asked for', await page.evaluate(() => window.__geoCalls) === 0);
    await context.close();
  }
  {
    const { context, page } = await site(browser, { allowed: true });
    await openRoutines(page);
    await page.waitForFunction(() => document.querySelector('#routineStopList .routineStopHead')?.textContent === 'Near you', null, { timeout: 5000 }).catch(() => {});
    const near = (await sections(page))['Near you'] || [];
    ok('2. location allowed: Near you, nearest first', near.length >= 2 && near[0].includes('17179') && near[1].includes('17009'), near.join(' | '));
    ok('2. each with its distance', near.every((t) => /\d+ m\b|\d\.\d km/.test(t)), near.join(' | '));
    await context.close();
  }

  // ---- 3. Recent ----
  {
    const now = Date.now();
    const rec = (code, ago) => ({ kind: 'stop', label: `Bedok Stop ${Number(code.slice(3))}`, sub: `Bus stop ${code}`, code, at: now - ago * 60000 });
    // Newest first, as the main search keeps them; 84003 searched twice, a bus and a place between.
    const recents = [rec('84003', 1), rec('84001', 2), { kind: 'bus', label: 'Bus 96', sub: '', code: '96', at: now - 3 * 60000 },
      rec('84005', 4), rec('84003', 5), rec('84007', 6), rec('84009', 7), rec('84002', 8), rec('84004', 9), rec('84006', 10), rec('84008', 11), rec('84010', 12)];
    const { context, page } = await site(browser, { recents });
    await openRoutines(page);
    const got = await codesOf(page, 'Recent');
    ok('3. recents: newest first, once each, at most eight, stops only', got.join(',') === '84003,84001,84005,84007,84009,84002,84004,84006', got.join(','));
    await context.close();
  }

  // ---- 4. Favourites, and the stop on screen ----
  {
    const favs = [{ code: '16009', name: 'Kent Ridge Ter' }, { code: '84002', name: '' }];
    const { context, page } = await site(browser, { favs });
    await page.evaluate(() => { window.current = { code: '17179' }; });
    // `current` is a script.js `let`: not on window, so set it where the page can see it.
    await page.evaluate(() => { (0, eval)('current = { code: "17179", service: "96" }'); });
    await openRoutines(page);
    const s = await sections(page);
    ok('4. favourites listed', (s.Favourites || []).length === 2 && s.Favourites[0].includes('16009') && s.Favourites[1].includes('84002'), JSON.stringify(s.Favourites));
    ok('4. the stop on screen is first, as Open now', Object.keys(s)[0] === 'Open now' && s['Open now'][0].includes('17179'), Object.keys(s).join(','));
    ok('4. and is the stop picked, with its bus narrowed', (await chosen(page)).includes('(17179)') && await page.inputValue('#routineBuses') === '96', `${await chosen(page)} / ${await page.inputValue('#routineBuses')}`);

    // 5. Pick another, tick a bus, save.
    await page.click('#routineStopList [data-pick-stop="16009"]');
    await page.waitForTimeout(300);
    ok('5. picking shows the stop', (await chosen(page)).includes('Kent Ridge Ter (16009)'), await chosen(page));
    ok('5. the bus 96 (not at Kent Ridge) is dropped', await page.inputValue('#routineBuses') === '', await page.inputValue('#routineBuses'));
    const chips = await page.$$eval('#routineBusChips [data-bus-chip]', (b) => b.map((x) => x.dataset.busChip));
    ok('5. that stop\'s buses are offered', chips.join(',') === '33,183', chips.join(','));
    await page.click('#routineBusChips [data-bus-chip="183"]');
    ok('5. a bus ticked goes in the field', await page.inputValue('#routineBuses') === '183');
    ok('5. and is pressed', await page.$eval('#routineBusChips [data-bus-chip="183"]', (b) => b.getAttribute('aria-pressed')) === 'true');
    await page.fill('#routineTime', '08:15');
    await page.click('#routineSave');
    await page.waitForTimeout(300);
    const list = await saved(page);
    ok('5. the routine is saved with the picked stop and bus', list.length === 1 && list[0].code === '16009' && list[0].buses.join() === '183' && list[0].time === '0815', JSON.stringify(list));
    ok('5. and handed to the app', await page.evaluate(() => window.__routinesSent.length > 0 && window.__routinesSent.at(-1)[0].code === '16009'));
    await context.close();
  }

  // ---- 6. Editing a routine's stop ----
  {
    const { context, page } = await site(browser, { routines: [ROUTINE] });
    await openRoutines(page);
    await page.click('[data-routine-edit="0"]');
    await page.waitForTimeout(300);
    ok('6. editing starts on the routine\'s own stop and buses', (await chosen(page)).includes('(17179)') && await page.inputValue('#routineBuses') === '96, 183');
    await page.fill('#routineStopSearch', '16009');
    await page.waitForTimeout(150);
    await page.click('#routineStopList [data-pick-stop="16009"]');
    await page.waitForTimeout(300);
    ok('6. the new stop keeps 183, which calls there, and drops 96', await page.inputValue('#routineBuses') === '183', await page.inputValue('#routineBuses'));
    await page.click('#routineSave');
    await page.waitForTimeout(300);
    const list = await saved(page);
    ok('6. saved over the same routine', list.length === 1 && list[0].id === 'r1' && list[0].code === '16009' && list[0].buses.join() === '183', JSON.stringify(list));
    await context.close();
  }

  // ---- 7. Keyboard ----
  {
    const favs = [{ code: '16009', name: 'Kent Ridge Ter' }, { code: '84002', name: '' }];
    const { context, page } = await site(browser, { favs });
    await openRoutines(page);
    const focused = () => page.evaluate(() => document.activeElement?.getAttribute('data-pick-stop') ?? document.activeElement?.id);
    await page.focus('#routineStopSearch');
    await page.keyboard.type('bedok stop 1');
    await page.waitForTimeout(200);
    const results = await codesOf(page, 'Results');
    await page.keyboard.press('ArrowDown');
    ok('7. Down from the search goes to the first result', await focused() === results[0], `${await focused()} vs ${results[0]}`);
    await page.keyboard.press('ArrowDown');
    ok('7. Down again, the second', await focused() === results[1], await focused());
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('ArrowUp');
    ok('7. Up from the first goes back to the search', await focused() === 'routineStopSearch', await focused());
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(300);
    ok('7. Enter on a result picks it', (await chosen(page)).includes(`(${results[0]})`), await chosen(page));
    ok('7. the buttons say name, code and are real buttons', await page.$$eval('#routineStopList .routineStopBtn', (b) => b.length > 0 && b.every((x) => x.tagName === 'BUTTON' && /\b\d{5}\b/.test(x.textContent) && x.textContent.trim().length > 7)));
    await page.focus('#routineStopSearch');
    await page.keyboard.press('Escape');
    ok('7. Esc clears the search, and keeps the modal open', await page.inputValue('#routineStopSearch') === '' && await page.evaluate(() => !document.getElementById('routineModal').classList.contains('hidden')));
    ok('7. and the lists come back', Object.keys(await sections(page)).includes('Favourites'));
    await context.close();
  }

  await browser.close();
  console.log(fails ? `${fails} FAILED` : 'all passed');
  process.exit(fails ? 1 : 0);
})();
