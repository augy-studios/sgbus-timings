// The X at the top right of the search boxes' drop-down lists (js/ui.js, wireCombobox; past
// searches' own, beside their tabs, in js/recents.js): Bus timings' search, Navigate's From.
//
//   node scripts/search-close-test.cjs
//
// Needs Playwright as scripts/bus-times-test.cjs does (PLAYWRIGHT=, CHROME= the same). No server:
// the page is served from main-site/ by Playwright itself, with /api/* answered from below.
//
// What it checks:
//   1. Tapping into the main search drops down past searches, with the X beside the tabs. On a
//      phone, neither the X nor the rows' menus are under the Edge Tray's strip.
//   2. A tab keeps the list open; the X hides it and the box loses its focus.
//   3. Tapping the box again brings it back.
//   4. Typing "bedok" lists suggestions with one X at their top, which isn't a suggestion;
//      tapping it hides the list and opens no stop.
//   5. Navigate's From box has the X beside its tabs too, and it closes.
//   6. Escape still closes a list; picking a past search still picks it and closes the list.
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
const STOPS = [
  { c: '84009', n: 'Bedok Int', r: 'Bedok Central', la: 1.3240, lo: 103.9300 },
  { c: '84031', n: 'Bedok Stn Exit A', r: 'New Upp Changi Rd', la: 1.3200, lo: 103.9300 },
  { c: '84349', n: 'Opp Bedok Mall', r: 'Bedok North Ave 4', la: 1.3250, lo: 103.9290 },
  { c: '75009', n: 'Tampines Int', r: 'Tampines Central', la: 1.3540, lo: 103.9450 },
  { c: '01012', n: 'Hotel Grand Pacific', r: 'Victoria St', la: 1.2960, lo: 103.8520 },
];
let fails = 0;
const ok = (name, cond, extra = '') => { console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${extra && !cond ? ` :: ${extra}` : ''}`); if (!cond) fails++; };

(async () => {
  const browser = await playwright.chromium.launch({ headless: true, ...(process.env.CHROME && { executablePath: process.env.CHROME }) });
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: 'block',
  });
  await context.addInitScript(() => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.clear();
    const set = (k, v) => localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v));
    set('sgbus_first_run', 'done'); set('sgbus_first_run_again', '1'); set('sgbus_setup', 'done');
    set('sgbus_tour', 'done');
    set('sgbus_tours', ['glance', 'timings', 'favs', 'nav', 'alerts', 'trips', 'places', 'explorer']);
    set('sgbus_start', 'timings');
    set('sgbus_gta6_offer', '1');
    set('sgbus_ikea_offer', '1');
    set('sgbus_share_tip', '1');
    const now = Date.now();
    set('sgbus_recents', [
      { kind: 'stop', label: 'Bedok Int', sub: '84009', code: '84009', lat: 1.324, lng: 103.93, at: now - 3600000 },
      { kind: 'bus', label: 'Bus 196', code: '196', at: now - 7200000 },
      { kind: 'stop', label: 'Tampines Int', sub: '75009', code: '75009', lat: 1.354, lng: 103.945, at: now - 10800000 },
    ]);
  });
  await context.route(`${ORIGIN}/**`, async (route) => {
    const url = new URL(route.request().url());
    const json = (body) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    if (url.pathname === '/api/bus-stops') return json(STOPS);
    if (url.pathname === '/api/bus-arrivals') return json({ busStopCode: url.searchParams.get('stop') || '', services: [] });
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
  await page.waitForFunction(() => window.MainScreen && document.documentElement.hasAttribute('data-view'));
  await page.evaluate(() => document.querySelectorAll('.modal-backdrop:not(.hidden):not(.docked)').forEach((m) => window.closeModal?.(m.id)));
  await page.click('#timingsBtn').catch(() => {});
  await page.waitForSelector('#q', { state: 'visible' });
  const hidden = (sel) => page.evaluate((s) => document.querySelector(s).hidden, sel);
  // Tapped in its middle, as a thumb would: the Edge Tray's strip under its tab mustn't cover it
  // on a phone (style.css, .hud > .tray), nor the rows' menus beside it.
  const uncovered = (sel) => page.evaluate((s) => [...document.querySelectorAll(s)].every((el) => {
    const r = el.getBoundingClientRect();
    return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
  }), sel);
  const tapX = async (sel) => {
    ok(`the X isn't covered (${sel})`, await uncovered(sel));
    await page.click(sel);
  };
  const focused = (sel) => page.evaluate((s) => document.activeElement === document.querySelector(s), sel);

  // ---------- 1. past searches ----------
  await page.click('#q');
  await page.waitForSelector('#acList.recents [data-recent-tab]', { timeout: 15000 });
  ok('1. past searches drop down', !(await hidden('#acList')));
  ok('1. with an X beside the tabs', await page.evaluate(() => !!document.querySelector('#acList .recentTop .recentTabs ~ [data-ac-close]')));
  ok('1. and only one', await page.locator('#acList [data-ac-close]').count() === 1);
  ok('1. it has a name', await page.evaluate(() => !!document.querySelector('#acList [data-ac-close]').getAttribute('aria-label')));

  // ---------- 2. tab, then X ----------
  await page.click('#acList [data-recent-tab="places"]');
  ok('2. a tab keeps the list open', !(await hidden('#acList')));
  await page.click('#acList [data-recent-tab="recent"]').catch(() => {});
  ok('1. the rows\' menus aren\'t covered', await uncovered('#acList [data-recent-menu]'));
  await tapX('#acList [data-ac-close]');
  ok('2. the X hides the list', await hidden('#acList'));
  ok('2. and the box loses its focus', !(await focused('#q')));
  ok('2. no stop opened', await page.evaluate(() => !location.hash.replace('#', '').match(/\d{5}/)));

  // ---------- 3. back again ----------
  await page.click('#q');
  await page.waitForSelector('#acList.recents [data-recent-tab]', { timeout: 15000 });
  ok('3. tapping the box brings the list back', !(await hidden('#acList')));

  // ---------- 4. suggestions ----------
  await page.fill('#q', '');
  await page.type('#q', 'bedok');
  await page.waitForSelector('#acList .acItem[data-code]', { timeout: 15000 });
  await page.waitForFunction(() => document.querySelector('#acList .acTop [data-ac-close]'));
  ok('4. suggestions list, not past searches', await page.evaluate(() => !document.querySelector('#acList').classList.contains('recents')));
  ok('4. with the X in a row at the top', await page.evaluate(() => document.querySelector('#acList').firstElementChild.classList.contains('acTop')));
  ok('4. exactly one X', await page.locator('#acList [data-ac-close]').count() === 1);
  ok('4. the X is not a suggestion', await page.evaluate(() => !document.querySelector('#acList [data-ac-close]').closest('[role="option"]') && document.querySelector('#acList [data-ac-close]').getAttribute('role') !== 'option'));
  ok('4. the stops are still suggestions', await page.locator('#acList .acItem[data-code]').count() >= 3);
  const hashBefore = await page.evaluate(() => location.hash);
  await tapX('#acList .acTop [data-ac-close]');
  ok('4. the X hides the list', await hidden('#acList'));
  ok('4. no stop opened', await page.evaluate((h) => location.hash === h, hashBefore));
  ok('4. the result is not shown', await page.evaluate(() => { const c = document.querySelector('#stopCode'); return !c || /^[-–—\s]*$/.test(c.textContent); }));

  // ---------- 6a. Escape ----------
  await page.fill('#q', '');
  await page.click('#q');
  await page.waitForSelector('#acList.recents [data-recent-tab]', { timeout: 15000 });
  await page.keyboard.press('Escape');
  ok('6. Escape still closes the list', await hidden('#acList'));

  // ---------- 5. Navigate's From ----------
  await page.evaluate(() => { location.hash = '#nav'; });
  await page.waitForSelector('#navFrom', { state: 'visible', timeout: 15000 });
  await page.click('#navFrom');
  await page.waitForSelector('#navFromAc.recents [data-recent-tab]', { timeout: 15000 });
  ok('5. From has the X beside its tabs', await page.evaluate(() => !!document.querySelector('#navFromAc .recentTop .recentTabs ~ [data-ac-close]')));
  await tapX('#navFromAc [data-ac-close]');
  ok('5. it closes the list', await hidden('#navFromAc'));
  ok('5. and the box loses its focus', !(await focused('#navFrom')));

  // ---------- 6b. picking a past search ----------
  await page.click('#navFrom');
  await page.waitForSelector('#navFromAc.recents [data-recent-pick]', { timeout: 15000 });
  await page.click('#navFromAc [data-recent-pick="0"]');
  await page.waitForTimeout(300);
  ok('6. picking a past search closes the list', await hidden('#navFromAc'));
  ok('6. and fills the box', await page.evaluate(() => /Bedok Int/.test(document.querySelector('#navFrom').value)), await page.evaluate(() => document.querySelector('#navFrom').value));

  ok('7. no errors on the page', errors.length === 0, errors.join(' | '));
  await browser.close();
  console.log(fails ? `${fails} FAILED` : 'All passed');
  process.exit(fails ? 1 : 0);
})();
