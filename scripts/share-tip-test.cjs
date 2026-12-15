// Tests the reminder to share your trip stats (main-site/js/share-tip.js): once, with a trip in
// Your trips and that page on, a window with Close and Bring me there; Bring me there lights the
// Your trips button in the Edge Tray, then opens Your trips at Share my stats, whose button makes
// the picture (js/history.js). The page runs in Chrome under Playwright, from this checkout.
//
//   node scripts/share-tip-test.cjs
//
// Needs Playwright, as scripts/ride-check-test.cjs does (PLAYWRIGHT=, CHROME= the same).
// SHOTS=<folder> saves the window and each step.
//
// What it checks:
//   1. With trips: the window, with Close then Bring me there; not again after.
//   2. Bring me there: the Your trips button lit, then Your trips open and Share my stats lit,
//      the card's button saying Share my stats; it makes the picture and shares it.
//   3. Close: no tour, and not offered again.
//   4. No trips, or Your trips switched off, or already offered: no window.
//   5. In Malay. Not in a visit an event's colours were offered in, nor they in its. No errors.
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
const NOW = Date.now();
const TRIPS = [{
  id: 'trip-aaaaaaaa', startedAt: NOW - 86400000, endedAt: NOW - 86400000 + 40 * 60000, title: 'Trip',
  from: { label: 'A', lat: 1.30, lng: 103.77 }, to: { label: 'B', lat: 1.31, lng: 103.78 }, arrived: true, walkMin: 8,
  legs: [{ kind: 'bus', route: '151', op: 'SBST', from: 'x', to: 'y', waitMin: 5, rideMin: 12, waitMeasured: true, rideMeasured: true, done: true }],
}];

let failures = 0;
function ok(name, cond, extra = '') {
  console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${extra && !cond ? ` :: ${extra}` : ''}`);
  if (!cond) failures++;
}

(async () => {
  const browser = await playwright.chromium.launch({ headless: true, ...(process.env.CHROME && { executablePath: process.env.CHROME }) });
  const errors = [];

  async function open(storage) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
    await context.addInitScript((seed) => {
      if (sessionStorage.getItem('seeded')) return;
      sessionStorage.setItem('seeded', '1');
      localStorage.clear();
      for (const [k, v] of Object.entries(seed)) if (v != null) localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v));
      // The picture shared: kept to look at.
      window.__shared = [];
      navigator.canShare = () => true;
      navigator.share = async (data) => { window.__shared.push(data.files?.[0]?.name || 'text'); };
    }, {
      sgbus_first_run: 'done', sgbus_first_run_again: '1', sgbus_setup: 'done', sgbus_tour: 'done', sgbus_start: 'timings', sgbus_hold_hint: '1',
      sgbus_tours: ['glance', 'timings', 'favs', 'nav', 'alerts', 'places', 'explorer'],
      sgbus_gta6_offer: '1', sgbus_ikea_offer: '1', sgbus_retrofit: { at: 0, trips: 0, coins: 0, feats: [] },
      ...storage,
    });
    await context.route(`${ORIGIN}/**`, async (route) => {
      const url = new URL(route.request().url());
      if (url.pathname.startsWith('/api/')) return route.fulfill({ status: 404, contentType: 'application/json', body: '{}' });
      const file = path.join(SITE, url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname));
      if (!file.startsWith(SITE) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return route.fulfill({ status: 404, body: '' });
      return route.fulfill({ status: 200, contentType: TYPES[path.extname(file)] || 'application/octet-stream', body: fs.readFileSync(file) });
    });
    await context.route(/^(?!https:\/\/sgbus\.test\/)/, (route) => route.fulfill({ status: 404, body: '' }));
    const page = await context.newPage();
    page.on('pageerror', (e) => errors.push(String(e.message)));
    await page.goto(`${ORIGIN}/`);
    await page.waitForFunction(() => window.ShareTip && window.MainScreen && document.documentElement.hasAttribute('data-view'));
    return { context, page };
  }
  const shot = async (page, name) => { if (process.env.SHOTS) { await page.waitForTimeout(400); await page.screenshot({ path: path.join(process.env.SHOTS, `share-tip-${name}.png`) }); } };
  const windowShown = (page) => page.evaluate(() => !document.getElementById('shareTipModal').classList.contains('hidden'));
  // The middle of what the tour lights, and whether it's over the element named.
  const lit = (page, sel) => page.evaluate((s) => {
    const hole = document.querySelector('.tour .tourHole');
    const el = document.querySelector(s);
    if (!hole || !el) return false;
    const h = hole.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    return r.left >= h.left - 1 && r.right <= h.right + 1 && r.top >= h.top - 1 && r.bottom <= h.bottom + 1 && r.width > 0;
  }, sel);

  // ---------- 1 and 2: the window, then Bring me there ----------
  {
    const { context, page } = await open({ sgbus_trips: TRIPS });
    await page.waitForFunction(() => !document.getElementById('shareTipModal').classList.contains('hidden'), null, { timeout: 12000 }).catch(() => {});
    ok('1. with trips: the window', await windowShown(page));
    const buttons = await page.evaluate(() => [...document.querySelectorAll('#shareTipModal .tripActions button')].map((b) => b.textContent.trim()));
    ok('1. Close, then Bring me there', buttons.join() === 'Close,Bring me there', buttons.join());
    ok('1. kept as offered', await page.evaluate(() => !!localStorage.getItem('sgbus_share_tip')));
    await shot(page, 'window');

    await page.click('#shareTipGo');
    await page.waitForSelector('.tour .tourCard', { timeout: 5000 }).catch(() => {});
    await page.waitForTimeout(300);
    ok('2. step 1: the Your trips button lit', await lit(page, '#tripsBtn'));
    ok('2. step 1 says where', /Your trips are here/.test(await page.textContent('.tour .tourText')));
    ok('2. step 1: Next', (await page.textContent('.tour .tourNext')).trim() === 'Next');
    await shot(page, 'step1');

    await page.click('.tour .tourNext');
    await page.waitForFunction(() => /Share my stats makes/.test(document.querySelector('.tour .tourText')?.textContent || ''), null, { timeout: 5000 }).catch(() => {});
    await page.waitForTimeout(300);
    ok('2. step 2: Your trips open', await page.evaluate(() => MainScreen.active() === 'trips' && !document.getElementById('tripsSection').hidden));
    ok('2. step 2: Share my stats lit, in view', await lit(page, '#tripsBody [data-stats-share]'));
    ok('2. step 2: the card\'s button says Share my stats', (await page.textContent('.tour .tourNext')).trim() === 'Share my stats');
    await shot(page, 'step2');

    await page.click('.tour .tourNext');
    await page.waitForFunction(() => window.__shared.length, null, { timeout: 8000 }).catch(() => {});
    ok('2. it makes the picture and shares it', await page.evaluate(() => window.__shared[0] === 'sgbus-stats.png'), await page.evaluate(() => JSON.stringify(window.__shared)));
    ok('2. the tour\'s gone, Your trips stays', await page.evaluate(() => !document.querySelector('.tour') && !document.body.classList.contains('touring') && MainScreen.active() === 'trips'));

    await page.reload();
    await page.waitForFunction(() => window.ShareTip);
    await page.waitForTimeout(6000);
    ok('1. not again after', !(await windowShown(page)));
    await context.close();
  }

  // ---------- 3: Close ----------
  {
    const { context, page } = await open({ sgbus_trips: TRIPS });
    await page.waitForFunction(() => !document.getElementById('shareTipModal').classList.contains('hidden'), null, { timeout: 12000 }).catch(() => {});
    await page.click('#shareTipClose');
    await page.waitForTimeout(800);
    ok('3. Close: the window goes, no tour', !(await windowShown(page)) && await page.evaluate(() => !document.querySelector('.tour')));
    ok('3. and it\'s not offered again', await page.evaluate(() => !ShareTip.due()));
    await context.close();
  }

  // ---------- 4: when there's no window ----------
  for (const [name, storage] of [
    ['no trips', {}],
    ['Your trips switched off', { sgbus_trips: TRIPS, sgbus_pages_off: 'trips' }],
    ['already offered', { sgbus_trips: TRIPS, sgbus_share_tip: '1' }],
  ]) {
    const { context, page } = await open(storage);
    await page.waitForTimeout(6500);
    ok(`4. ${name}: no window`, !(await windowShown(page)));
    await context.close();
  }

  // ---------- 5: in Malay ----------
  {
    const { context, page } = await open({ sgbus_trips: TRIPS, sgbus_lang: 'ms' });
    await page.waitForFunction(() => !document.getElementById('shareTipModal').classList.contains('hidden'), null, { timeout: 12000 }).catch(() => {});
    const words = await page.evaluate(() => [document.getElementById('shareTipTitle').textContent, document.getElementById('shareTipGo').textContent]);
    ok('5. in Malay', words[0] === 'Kongsi statistik perjalanan anda' && words[1] === 'Bawa saya ke sana', words.join(' | '));
    await context.close();
  }

  // ---------- 5: one window a visit ----------
  {
    const { context, page } = await open({ sgbus_trips: TRIPS, sgbus_ikea_offer: null });
    await page.waitForTimeout(7000);
    const shown = await page.evaluate(() => [!document.getElementById('ikeaModal').classList.contains('hidden'), !document.getElementById('shareTipModal').classList.contains('hidden')]);
    if (shown[0]) await page.click('#ikeaLater');
    await page.waitForTimeout(6500);
    const after = await windowShown(page);
    ok('5. one window a visit: IKEA\'s colours or the reminder, not both', (shown[0] && !shown[1] && !after) || (!shown[0] && shown[1]) || (!shown[0] && !shown[1] && Date.now() > Date.UTC(2026, 11, 31, 16)), JSON.stringify([...shown, after]));
    await context.close();
  }

  ok('5. no errors', !errors.length, errors.join(' | '));
  await browser.close();
  console.log(failures ? `${failures} failed` : 'All passed');
  process.exit(failures ? 1 : 0);
})();
