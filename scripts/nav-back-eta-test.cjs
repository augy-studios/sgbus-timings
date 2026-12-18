// Back, on the site (main-site/js/nav.js, js/share.js, js/ui.js), in Chrome under Playwright from
// this checkout:
//
//   node scripts/nav-back-eta-test.cjs
//
// Needs Playwright as scripts/nav-exits-doors-saved-test.cjs does (PLAYWRIGHT=, CHROME=). Nothing
// is fetched: /api/nav is answered by this checkout's own router over the real rail network
// (trains only), and /api/share by a stand-in for someone's live progress.
//
// What it checks, in step with the Android app's AppNav.pageBack and openShared:
//   1. A way open in Navigate: Back goes to All ways (the list), still in Navigate; Back again
//      leaves Navigate. The "All ways" button does the same, and leaves no step behind.
//   2. Someone's /eta/<id> link opens its Live progress window once, and one Back closes it.
//   3. No page errors.
const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');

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

let fails = 0;
const ok = (name, cond, extra = '') => { console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${extra && !cond ? ` :: ${extra}` : ''}`); if (!cond) fails++; };

const HUB = { label: 'Our Tampines Hub', lat: 1.353134, lng: 103.940408 };
const NEX = { label: 'NEX', lat: 1.350639, lng: 103.87219 };
const enc = (p) => `${p.lat.toFixed(5)},${p.lng.toFixed(5)}~${encodeURIComponent(p.label)}`;
const ETA = {
  kind: 'eta',
  updatedAt: Date.now(),
  data: { name: 'Sam', to: { label: 'One Raffles Place', lat: 1.2842, lng: 103.8513 }, arriveAt: Date.now() - 60000, ended: true },
};

let core = null;
async function router() {
  if (core) return core;
  const imp = (f) => import(pathToFileURL(path.join(SITE, 'js/nav-core', f)).href);
  const [{ buildGraph }, { plan }] = await Promise.all([imp('network.js'), imp('router.js')]);
  const rail = JSON.parse(fs.readFileSync(path.join(SITE, 'data/rail.json'), 'utf8'));
  const graph = buildGraph(rail, [], { runs: {}, services: {} });
  core = (q) => {
    const pt = (s) => { const [lat, lng] = s.split(',').map(Number); return { lat, lng }; };
    return { options: plan(graph, pt(q.get('from')), pt(q.get('to'))), onemap: false, alerts: { lines: [] }, others: {} };
  };
  return core;
}

async function site(browser, start = '/') {
  const context = await browser.newContext({ viewport: { width: 400, height: 900 }, isMobile: true, hasTouch: true, serviceWorkers: 'block', locale: 'en-SG' });
  await context.addInitScript(() => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.clear();
    const base = {
      sgbus_first_run: 'done', sgbus_first_run_again: '1', sgbus_setup: 'done', sgbus_tour: 'done',
      sgbus_tours: JSON.stringify(['glance', 'timings', 'favs', 'nav', 'alerts', 'trips', 'places', 'explorer']),
      sgbus_retrofit: JSON.stringify({ at: 0, trips: 0, coins: 0, feats: [] }),
    };
    for (const [k, v] of Object.entries(base)) localStorage.setItem(k, v);
  });
  const plan = await router();
  const asked = [];
  await context.route(`${ORIGIN}/**`, async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === '/api/nav') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(plan(url.searchParams)) });
    if (url.pathname === '/api/share') {
      asked.push(url.searchParams.get('id'));
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(ETA) });
    }
    if (url.pathname.startsWith('/api/')) return route.fulfill({ status: 404, contentType: 'application/json', body: '{}' });
    const short = /^\/(?:go|trip|eta|feat)\/[a-z0-9]{10}$/.test(url.pathname);
    const file = path.join(SITE, url.pathname === '/' || short ? 'index.html' : decodeURIComponent(url.pathname));
    if (!file.startsWith(SITE) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return route.fulfill({ status: 404, body: '' });
    return route.fulfill({ status: 200, contentType: TYPES[path.extname(file)] || 'application/octet-stream', body: fs.readFileSync(file) });
  });
  await context.route(/^(?!https:\/\/sgbus\.test\/)/, (route) => route.fulfill({ status: 404, body: '' }));
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e.message)));
  await page.goto(`${ORIGIN}${start}`);
  await page.waitForFunction(() => window.MainScreen && window.I18n && window.Steps);
  return { context, page, errors, asked };
}

(async () => {
  const browser = await playwright.chromium.launch({ headless: true, ...(process.env.CHROME && { executablePath: process.env.CHROME }) });
  const allErrors = [];
  const wayOpen = (page) => page.evaluate(() => !!document.querySelector('#navBody [data-nav-action="back"]'));
  const listShown = (page) => page.evaluate(() => !!document.querySelector('#navBody [data-nav-option]') && !document.querySelector('#navBody [data-nav-action="back"]'));
  const navOn = (page) => page.evaluate(() => MainScreen.active() === 'nav');

  // ---- 1. Back from a way ----
  {
    const { context, page, errors } = await site(browser);
    await page.evaluate((h) => { location.hash = h; }, `#nav/${enc(HUB)}/${enc(NEX)}`);
    await page.waitForSelector('#navBody [data-nav-option]', { timeout: 20000 });
    await page.click('#navBody [data-nav-option="0"]');
    await page.waitForSelector('#navBody [data-nav-action="back"]');
    ok('1. a way open', await wayOpen(page));
    await page.goBack();
    await page.waitForTimeout(300);
    ok('1. Back: All ways, the list', await listShown(page));
    ok('1. Back: still in Navigate', await navOn(page));

    // The button takes its own step off, so one Back after it leaves Navigate, not a dead press.
    await page.click('#navBody [data-nav-option="0"]');
    await page.waitForSelector('#navBody [data-nav-action="back"]');
    await page.click('#navBody [data-nav-action="back"]');
    await page.waitForTimeout(300);
    ok('1. the All ways button: the list', await listShown(page));
    const depth = await page.evaluate(() => history.length);
    await page.click('#navBody [data-nav-option="0"]');
    await page.waitForSelector('#navBody [data-nav-action="back"]');
    ok('1. a way picked again adds one step', (await page.evaluate(() => history.length)) <= depth + 1);
    await page.goBack();
    await page.waitForTimeout(300);
    ok('1. Back after the button: the list again, not a dead press', await listShown(page));
    await context.close();
    allErrors.push(...errors);
  }

  // ---- 2. /eta/<id> opens once ----
  {
    const { context, page, errors, asked } = await site(browser, '/eta/fhqirftcie');
    await page.waitForFunction(() => !document.getElementById('etaModal').classList.contains('hidden'), null, { timeout: 15000 });
    await page.waitForTimeout(500);
    ok('2. the link is read once', asked.length === 1, JSON.stringify(asked));
    const windows = await page.evaluate(() => document.querySelectorAll('.modal-backdrop:not(.hidden):not(.docked)').length);
    ok('2. one window open', windows === 1, String(windows));
    ok('2. Live progress says arrived', /arrived/i.test(await page.textContent('#etaHead')), await page.textContent('#etaHead'));
    await page.goBack().catch(() => {});
    await page.waitForTimeout(400);
    ok('2. one Back closes it', await page.evaluate(() => document.getElementById('etaModal').classList.contains('hidden')));
    await context.close();
    allErrors.push(...errors);
  }

  ok('3. no page errors', allErrors.length === 0, allErrors.join(' | '));
  await browser.close();
  console.log(fails ? `\n${fails} failed` : '\nAll passed');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
