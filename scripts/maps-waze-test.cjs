// Tests directions and driving on the website (3 December 2026): Google Maps beside Citymapper
// (script.js's MAP_APPS and directionsUrl), on a stop's Directions and a Navigate walk's; driving
// asks "Drive with Waze?" first (js/waze.js), from Navigate's Drive there: Open Waze opens Waze's
// directions there, Stay here opens the live map's drive, closed does neither; walking and cycling
// never ask. And Settings' Help and extras links the privacy policy, and the web terminal has
// sgbus privacy. The page runs in Chrome under Playwright; the app's are flutter/test/maps_waze_test.dart.
//
//   node scripts/maps-waze-test.cjs
//
// Needs Playwright, as scripts/ride-check-test.cjs does (PLAYWRIGHT=, CHROME= the same).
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

const SITE = path.resolve(__dirname, '../main-site');
const ORIGIN = 'https://sgbus.test';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };

let failures = 0;
function ok(name, cond, extra = '') {
  console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${extra && !cond ? ` :: ${extra}` : ''}`);
  if (!cond) failures++;
}

(async () => {
  const browser = await playwright.chromium.launch({ headless: true, ...(process.env.CHROME && { executablePath: process.env.CHROME }) });
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
  await context.addInitScript(() => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.clear();
    for (const [k, v] of Object.entries({ sgbus_first_run: 'done', sgbus_first_run_again: '1', sgbus_setup: 'done', sgbus_tour: 'done', sgbus_hold_hint: '1', sgbus_gta6_offer: '1', sgbus_ikea_offer: '1', sgbus_share_tip: '1',
      sgbus_tours: JSON.stringify(['glance', 'timings', 'favs', 'nav', 'alerts', 'trips', 'places', 'explorer', 'terminal']) })) localStorage.setItem(k, v);
  });
  await context.route(`${ORIGIN}/**`, async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.startsWith('/api/')) return route.fulfill({ status: 404, contentType: 'application/json', body: '{}' });
    const file = path.join(SITE, url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname));
    if (!file.startsWith(SITE) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return route.fulfill({ status: 404, body: '' });
    return route.fulfill({ status: 200, contentType: TYPES[path.extname(file)] || 'application/octet-stream', body: fs.readFileSync(file) });
  });
  await context.route(/^(?!https:\/\/sgbus\.test\/)/, (route) => route.fulfill({ status: 404, body: '' }));
  // Waze itself isn't asked: only that its link opens.
  await context.route('https://waze.com/**', (route) => route.fulfill({ contentType: 'text/html', body: 'Waze' }));
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e.message)));
  await page.goto(`${ORIGIN}/`);
  await page.waitForFunction(() => window.Waze && window.MainScreen && window.LiveMap);
  await page.evaluate(() => document.querySelectorAll('.modal-backdrop:not(.hidden):not(.docked)').forEach((m) => window.closeModal(m.id)));

  // ---------- 1. Google Maps beside Citymapper ----------
  const apps = await page.evaluate(() => MAP_APPS.map((a) => a.label).join());
  ok('1. the map apps: Citymapper, then Google Maps', apps === 'Citymapper,Google Maps', apps);
  const g = await page.evaluate(() => directionsUrl({ lat: 1.3247, lng: 103.9297, n: 'Bedok Int' }, 'google'));
  ok('1. Google Maps: walking, to the point itself', g === 'https://www.google.com/maps/dir/?api=1&destination=1.3247%2C103.9297&travelmode=walking', g);
  const gFrom = await page.evaluate(() => directionsUrl({ lat: 1.3247, lng: 103.9297 }, 'google', { from: { lat: 1.3, lng: 103.9 } }));
  ok('1. from a given start', gFrom.endsWith('&origin=1.3%2C103.9'), gFrom);
  const c = await page.evaluate(() => directionsUrl({ lat: 1.3247, lng: 103.9297, n: 'Bedok Int' }, 'citymapper'));
  ok('1. Citymapper\'s as it was', c.startsWith('https://citymapper.com/directions?endcoord=1.3247%2C103.9297&endname=Bedok%20Int'), c);
  const walkLinks = await page.evaluate(() => {
    nav.to = { label: 'Bedok Mall', lat: 1.3247, lng: 103.9297 };
    nav.from = { label: 'Home', lat: 1.32, lng: 103.92 };
    nav.walksOpen = new Set([0]);
    const html = walkDirections({ legs: [{ kind: 'walk', from: nav.from, to: nav.to }] }, 0);
    const div = document.createElement('div');
    div.innerHTML = html;
    return [...div.querySelectorAll('a')].map((a) => `${a.textContent.trim()}|${a.getAttribute('href')}`);
  });
  ok('1. a Navigate walk\'s Directions: Citymapper and Google Maps, from its start', walkLinks.length === 2 && /Google Maps\|https:\/\/www\.google\.com\/maps\/dir\/\?api=1&destination=1\.3247%2C103\.9297&travelmode=walking&origin=1\.32%2C103\.92/.test(walkLinks[1]), walkLinks.join(' ; '));

  // ---------- 2. Drive there: Waze first ----------
  // Navigate's other ways, with what the live map would be asked to do kept.
  const drive = async (kind) => page.evaluate((k) => {
    window.__walkTo = [];
    LiveMap.walkTo = (to, opts) => window.__walkTo.push({ to: to.label, ...opts });
    nav.to = { label: 'Tampines Mall', lat: 1.3526, lng: 103.9447 };
    nav.from = { label: 'Home', lat: 1.32, lng: 103.92 };
    const b = document.createElement('button');
    b.dataset.navOther = k;
    document.getElementById('navBody').appendChild(b);
    b.click();
    b.remove();
  }, kind);
  const asked = () => page.evaluate(() => !document.getElementById('wazeModal').classList.contains('hidden'));

  await drive('walk');
  ok('2. Walk it: no question, straight to the live map', !(await asked()) && (await page.evaluate(() => window.__walkTo.length === 1 && !window.__walkTo[0].drive)));
  await drive('cycle');
  ok('2. Cycle it: no question', !(await asked()));

  await drive('drive');
  ok('2. Drive it: "Drive with Waze?"', await asked());
  ok('2. naming where, and Waze\'s link there', await page.evaluate(() => /Tampines Mall/.test(document.getElementById('wazeText').textContent)
    && document.getElementById('wazeGo').getAttribute('href') === 'https://waze.com/ul?ll=1.3526,103.9447&navigate=yes'));
  ok('2. Stay here, then Open Waze', await page.evaluate(() => [...document.querySelectorAll('#wazeModal .tripActions > *')].map((b) => b.textContent.trim()).join() === 'Stay here,Open Waze'));
  ok('2. nothing on the live map yet', await page.evaluate(() => window.__walkTo.length === 0));
  await page.click('#wazeStay');
  await page.waitForTimeout(200);
  ok('2. Stay here: the live map\'s drive, from the start', !(await asked()) && (await page.evaluate(() => window.__walkTo.length === 1 && window.__walkTo[0].drive === true && window.__walkTo[0].to === 'Tampines Mall')));

  await drive('drive');
  const [popup] = await Promise.all([context.waitForEvent('page', { timeout: 5000 }).catch(() => null), page.click('#wazeGo')]);
  await page.waitForTimeout(200);
  ok('2. Open Waze: Waze opens there', !!popup && popup.url().startsWith('https://waze.com/ul?ll=1.3526,103.9447'), popup?.url());
  ok('2. and the live map isn\'t opened as well', !(await asked()) && (await page.evaluate(() => window.__walkTo.length === 0)));
  if (popup) await popup.close();

  await drive('drive');
  await page.evaluate(() => window.closeModal('wazeModal'));
  await page.waitForTimeout(200);
  ok('2. closed: neither', await page.evaluate(() => window.__walkTo.length === 0));

  // ---------- 3. the privacy policy ----------
  ok('3. Settings, Help and extras: Privacy policy, to its page', await page.evaluate(() => {
    const a = document.getElementById('settingsPrivacy');
    return !!a && a.getAttribute('href') === 'https://sgbus.uwuapps.org/privacy' && a.closest('section') && /Report a bug/.test(a.closest('section').textContent);
  }));
  const said = await page.evaluate(async () => {
    // The terminal's core, loaded as the terminal loads it, the first time it opens.
    if (!window.SgbusCore) await new Promise((resolve, reject) => { const sc = document.createElement('script'); sc.src = '/js/sgbus-core.js'; sc.onload = resolve; sc.onerror = reject; document.head.appendChild(sc); });
    const lines = [];
    const core = SgbusCore.create({ version: 'web', site: location.origin, colour: false, fetch: () => Promise.reject(new Error('no')), stops: async () => ({}),
      scripts: () => window, store: { load: () => null, save: () => {} }, out: (s) => lines.push(s), err: (s) => lines.push(s), clear: () => {},
      savedIn: 'this browser', stopKey: 'Ctrl+C' });
    await core.run(['privacy']);
    await core.run(['help']);
    return lines.join('\n');
  });
  ok('3. the web terminal: sgbus privacy, and it\'s in help', /SG Bus Timings' privacy policy.*https:\/\/sgbus\.uwuapps\.org\/privacy/.test(said) && /sgbus privacy +the privacy policy/.test(said), said.slice(0, 300));

  ok('4. no errors', !errors.length, errors.join(' | '));
  await browser.close();
  console.log(failures ? `${failures} failed` : 'All passed');
  process.exit(failures ? 1 : 0);
})();
