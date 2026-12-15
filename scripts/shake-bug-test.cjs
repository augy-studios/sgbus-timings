// Tests shaking the phone on the website (main-site/js/shake.js), on a phone's browser: a violent
// shake anywhere asks "Report a bug?" (Close does nothing, Continue opens Report a bug); a firm
// shake on a stop's timings refreshes them, and a violent one there asks rather than refreshing;
// Shake to report a bug's switch in Settings; and not over a window already open. The page runs
// in Chrome under Playwright, as a phone, with the phone's movement sent as devicemotion events
// and the clock moved on by hand. This Chrome (158) has DeviceMotionEvent.requestPermission, as
// Safari has, and the page still feels shakes without asking for it, as an Android phone does. The app's own is checked by flutter/test/shake_bug_test.dart.
//
//   node scripts/shake-bug-test.cjs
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
  const errors = [];

  async function open(storage = {}) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
    await context.addInitScript((seed) => {
      if (sessionStorage.getItem('seeded')) return;
      sessionStorage.setItem('seeded', '1');
      localStorage.clear();
      for (const [k, v] of Object.entries(seed)) localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v));
    }, {
      sgbus_first_run: 'done', sgbus_first_run_again: '1', sgbus_setup: 'done', sgbus_tour: 'done', sgbus_hold_hint: '1', sgbus_start: 'timings',
      sgbus_tours: ['glance', 'timings', 'favs', 'nav', 'alerts', 'trips', 'places', 'explorer'],
      sgbus_gta6_offer: '1', sgbus_ikea_offer: '1', sgbus_share_tip: '1',
      ...storage,
    });
    await context.route(`${ORIGIN}/**`, async (route) => {
      const url = new URL(route.request().url());
      if (url.pathname === '/api/bus-arrivals') {
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ busStopCode: '84009', services: [{ serviceNo: '14', operator: 'SBST', next: { eta_ms: 120000 }, next2: null, next3: null }] }) });
      }
      if (url.pathname.startsWith('/api/')) return route.fulfill({ status: 404, contentType: 'application/json', body: '{}' });
      const file = path.join(SITE, url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname));
      if (!file.startsWith(SITE) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return route.fulfill({ status: 404, body: '' });
      return route.fulfill({ status: 200, contentType: TYPES[path.extname(file)] || 'application/octet-stream', body: fs.readFileSync(file) });
    });
    await context.route(/^(?!https:\/\/sgbus\.test\/)/, (route) => route.fulfill({ status: 404, body: '' }));
    const page = await context.newPage();
    page.on('pageerror', (e) => errors.push(String(e.message)));
    await page.clock.install({ time: new Date('2026-12-03T09:00:00+08:00') });
    await page.goto(`${ORIGIN}/`);
    await page.waitForFunction(() => window.Shake && window.BugReport && window.MainScreen);
    await page.evaluate(() => document.querySelectorAll('.modal-backdrop:not(.hidden):not(.docked)').forEach((m) => window.closeModal(m.id)));
    return { context, page };
  }

  // Swings back and forth at `force` m/s², `count` of them `gap` ms apart, as the phone sends
  // them, then the phone still long enough for the shake to be judged.
  async function shake(page, force, count, gap = 120) {
    for (let i = 0; i < count; i++) {
      await page.evaluate((a) => window.dispatchEvent(new DeviceMotionEvent('devicemotion', { acceleration: { x: 0, y: a, z: 0 }, accelerationIncludingGravity: { x: 0, y: a + 9.8, z: 0 }, interval: 16 })), i % 2 ? -force : force);
      await page.clock.runFor(gap);
    }
    await page.clock.runFor(600);
  }
  const asked = (page) => page.evaluate(() => !document.getElementById('shakeBugModal').classList.contains('hidden'));
  const reporting = (page) => page.evaluate(() => !document.getElementById('bugModal').classList.contains('hidden'));
  // Five seconds on, past the rest after a shake.
  const rest = (page) => page.clock.runFor(5000);

  // ---------- 1. a violent shake anywhere: asked first ----------
  {
    const { context, page } = await open();
    await shake(page, 32, 8, 150);
    ok('1. a violent shake: "Report a bug?"', await asked(page));
    ok('1. it says so, with Close then Continue', await page.evaluate(() => document.getElementById('shakeBugText').textContent.trim() === 'Are you sure you want to report a bug?'
      && [...document.querySelectorAll('#shakeBugModal .tripActions button')].map((b) => b.textContent.trim()).join() === 'Close,Continue'));
    ok('1. and Report a bug isn\'t open yet', !(await reporting(page)));
    await page.click('#shakeBugClose');
    await page.clock.runFor(500);
    ok('1. Close: nothing opens', !(await asked(page)) && !(await reporting(page)));

    await rest(page);
    await shake(page, 32, 8, 150);
    await page.click('#shakeBugGo');
    await page.clock.runFor(600);
    ok('1. Continue: Report a bug', !(await asked(page)) && (await reporting(page)));
    await rest(page);
    await shake(page, 32, 8, 150);
    ok('1. not asked again over Report a bug', !(await asked(page)));
    await context.close();
  }

  // ---------- 2. a firm shake: no question ----------
  {
    const { context, page } = await open();
    await shake(page, 18, 6);
    ok('2. a firm shake off the timings: no question', !(await asked(page)));
    await rest(page);
    await shake(page, 32, 3, 150);
    ok('2. three hard swings: no question', !(await asked(page)));
    await context.close();
  }

  // ---------- 3. on a stop's timings ----------
  {
    const { context, page } = await open();
    await page.evaluate(() => { window.__refreshed = 0; window.refreshStop = () => { window.__refreshed++; }; document.getElementById('resultCard').hidden = false; });
    await shake(page, 18, 6);
    ok('3. on the timings, a firm shake refreshes them', await page.evaluate(() => window.__refreshed === 1) && !(await asked(page)));
    await rest(page);
    await shake(page, 32, 8, 150);
    ok('3. a violent one asks, rather than refreshing first', await page.evaluate(() => window.__refreshed === 1) && (await asked(page)));
    await context.close();
  }

  // ---------- 4. the switch in Settings ----------
  {
    const { context, page } = await open();
    ok('4. before the phone\'s said how it moves: no shake settings', await page.evaluate(() => document.getElementById('shakeBugSetting').hidden && document.getElementById('shakeSetting').hidden));
    await shake(page, 1, 2);
    ok('4. once it has: Settings has Shake to report a bug, on', await page.evaluate(() => !document.getElementById('shakeBugSetting').hidden
      && document.querySelector('[data-shake-bug="on"]').getAttribute('aria-pressed') === 'true'));
    await page.evaluate(() => document.querySelector('[data-shake-bug="off"]').click());
    ok('4. off, kept', await page.evaluate(() => localStorage.getItem('sgbus_shake_bug') === 'off'));
    await shake(page, 32, 8, 150);
    ok('4. off: a violent shake asks nothing', !(await asked(page)));
    await context.close();
  }

  // ---------- 5. not over a window already open ----------
  {
    const { context, page } = await open();
    await page.evaluate(() => window.openModal('donateModal'));
    await shake(page, 32, 8, 150);
    ok('5. over another window: not asked', !(await asked(page)));
    await context.close();
  }

  // ---------- 6. in Malay ----------
  {
    const { context, page } = await open({ sgbus_lang: 'ms' });
    await shake(page, 32, 8, 150);
    ok('6. in Malay', await page.evaluate(() => document.getElementById('shakeBugTitle').textContent === 'Laporkan pepijat?' && document.getElementById('shakeBugGo').textContent === 'Teruskan'));
    await context.close();
  }

  ok('7. no errors', !errors.length, errors.join(' | '));
  await browser.close();
  console.log(failures ? `${failures} failed` : 'All passed');
  process.exit(failures ? 1 : 0);
})();
