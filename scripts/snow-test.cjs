// Snow, 1 December to New Year's Day (js/snow.js; docs/snow-spec.md).
//
//   node scripts/snow-test.cjs
//
// Needs Playwright as scripts/alerts-buses-test.cjs does (PLAYWRIGHT=, CHROME= the same). No
// server: the page is served from main-site/ by Playwright itself, with /api/* answering 404.
//
// What it checks:
//   1. In season with sgbus_snow on: a canvas.snow is there and draws, taps go through it.
//   2. The edges by Singapore's clock: 30 Nov none, 1 Dec on, 1 Jan 23:00 on, 2 Jan none.
//   3. sgbus_snow off: none. Webdriver with no key: none.
//   4. Reduce motion: fewer flakes, drawn 20 times a second.
//   5. A hidden page stops the loop, and coming back starts it.
//   6. Settings' Snow buttons start and stop it at once, and are kept.
//   7. Going out of season while open stops it by itself (the minute check).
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
// Singapore is UTC+8.
const DEC_16 = '2026-12-16T04:00:00Z';
const NOV_30 = '2026-11-30T04:00:00Z';
const JAN_1_LATE = '2027-01-01T15:00:00Z'; // 23:00 on 1 January in Singapore
const JAN_2 = '2027-01-01T16:30:00Z'; // 00:30 on 2 January in Singapore
let fails = 0;
const ok = (name, cond, extra = '') => { console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${extra && !cond ? ` :: ${extra}` : ''}`); if (!cond) fails++; };

(async () => {
  const browser = await playwright.chromium.launch({ headless: true, ...(process.env.CHROME && { executablePath: process.env.CHROME }) });
  const errors = [];

  // A fresh page at a fixed moment, with the stored snow choice ('' for none), webdriver left
  // alone unless `webdriver` says otherwise.
  async function open({ at = DEC_16, snow = 'on', reduce = false, webdriver } = {}) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: 'block', reducedMotion: reduce ? 'reduce' : 'no-preference' });
    await context.addInitScript((s) => {
      if (sessionStorage.getItem('seeded')) return;
      sessionStorage.setItem('seeded', '1');
      localStorage.clear();
      const set = (k, v) => localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v));
      set('sgbus_first_run', 'done'); set('sgbus_first_run_again', '1'); set('sgbus_setup', 'done');
      set('sgbus_tour', 'done');
      set('sgbus_tours', ['glance', 'timings', 'favs', 'nav', 'alerts', 'trips', 'places', 'explorer']);
      set('sgbus_start', 'timings');
      set('sgbus_gta6_offer', '1'); set('sgbus_ikea_offer', '1'); set('sgbus_share_tip', '1');
      if (s) set('sgbus_snow', s);
    }, snow);
    if (webdriver === false) await context.addInitScript(() => Object.defineProperty(navigator, 'webdriver', { get: () => false }));
    await context.clock.setFixedTime(new Date(at));
    await context.route(`${ORIGIN}/**`, async (route) => {
      const url = new URL(route.request().url());
      if (url.pathname.startsWith('/api/')) return route.fulfill({ status: 404, contentType: 'application/json', body: '{}' });
      const file = path.join(SITE, url.pathname === '/' ? 'index.html' : url.pathname);
      if (!file.startsWith(SITE) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return route.fulfill({ status: 404, body: '' });
      return route.fulfill({ status: 200, contentType: TYPES[path.extname(file)] || 'application/octet-stream', body: fs.readFileSync(file) });
    });
    await context.route(/^(?!https:\/\/sgbus\.test\/)/, (route) => route.fulfill({ status: 404, body: '' }));
    const page = await context.newPage();
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`${ORIGIN}/`);
    await page.waitForFunction(() => window.Snow && document.readyState === 'complete');
    await page.waitForTimeout(400);
    return page;
  }
  const has = (page) => page.evaluate(() => !!document.querySelector('canvas.snow'));
  const painted = (page) => page.evaluate(() => {
    const c = document.querySelector('canvas.snow');
    if (!c) return 0;
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    let n = 0;
    for (let i = 3; i < d.length; i += 4) if (d[i] > 0) n++;
    return n;
  });
  const close = (page) => page.context().close();

  // ---------- 1. in season, on ----------
  let page = await open();
  ok('1. a canvas.snow is there', await has(page));
  ok('1. it is drawing', (await painted(page)) > 0);
  ok('1. it is hidden from screen readers', await page.evaluate(() => document.querySelector('canvas.snow').getAttribute('aria-hidden') === 'true'));
  ok('1. it is above the page and ignores taps', await page.evaluate(() => {
    const c = document.querySelector('canvas.snow');
    const s = getComputedStyle(c);
    return s.position === 'fixed' && s.pointerEvents === 'none' && +s.zIndex > 100000;
  }));
  ok('1. a point on it hits the page, not the canvas', await page.evaluate(() => {
    const el = document.elementFromPoint(195, 400);
    return !!el && el.tagName !== 'CANVAS';
  }));
  await page.evaluate(() => { window.__tapped = 0; });
  const target = await page.evaluate(() => {
    const b = [...document.querySelectorAll('button')].find((x) => { const r = x.getBoundingClientRect(); return r.width > 20 && r.height > 20 && r.top >= 0 && r.bottom <= innerHeight && getComputedStyle(x).visibility === 'visible' && document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === x; });
    if (!b) return null;
    b.addEventListener('click', () => { window.__tapped++; });
    const r = b.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  });
  if (target) await page.mouse.click(target.x, target.y);
  ok('1. a click on a button under it works', !!target && (await page.evaluate(() => window.__tapped)) === 1);
  const full = await page.evaluate(() => window.Snow.count());
  ok('1. a phone gets about 40 flakes', full >= 30 && full <= 55, String(full));
  await close(page);

  // ---------- 2. the edges ----------
  for (const [name, at, want] of [['30 November', NOV_30, false], ['1 January 23:00', JAN_1_LATE, true], ['2 January 00:30', JAN_2, false]]) {
    page = await open({ at });
    ok(`2. ${name}: ${want ? 'snows' : 'none'}`, (await has(page)) === want);
    await close(page);
  }
  page = await open({ at: '2026-11-30T16:30:00Z' }); // 00:30 on 1 December in Singapore
  ok('2. 1 December 00:30: snows', await has(page));
  await close(page);

  // ---------- 3. off, and webdriver ----------
  page = await open({ snow: 'off' });
  ok('3. sgbus_snow off: none', !(await has(page)));
  await close(page);
  page = await open({ snow: '' });
  ok('3. webdriver with no key: none', !(await has(page)));
  await close(page);
  page = await open({ snow: '', webdriver: false });
  ok('3. a person with no key: snows', await has(page));
  await close(page);

  // ---------- 4. reduce motion ----------
  page = await open({ reduce: true });
  const few = await page.evaluate(() => window.Snow.count());
  ok('4. reduce motion has about a third as many', few > 0 && few <= Math.ceil(full / 3) + 1, `${few} of ${full}`);
  ok('4. it still draws', (await painted(page)) > 0);
  const fps = await page.evaluate(() => new Promise((res) => {
    const c = document.querySelector('canvas.snow');
    const g = c.getContext('2d');
    let draws = 0;
    const orig = g.clearRect.bind(g);
    g.clearRect = (...a) => { draws++; return orig(...a); };
    setTimeout(() => res(draws), 1000);
  }));
  ok('4. about 20 frames a second', fps >= 8 && fps <= 24, String(fps));
  await close(page);

  // ---------- 5. hidden ----------
  page = await open();
  ok('5. the loop runs', await page.evaluate(() => window.Snow.running()));
  const hide = (hidden) => page.evaluate((h) => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => h });
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (h ? 'hidden' : 'visible') });
    document.dispatchEvent(new Event('visibilitychange'));
  }, hidden);
  await hide(true);
  ok('5. hidden: the loop stops', !(await page.evaluate(() => window.Snow.running())));
  await hide(false);
  ok('5. back: it runs again', await page.evaluate(() => window.Snow.running()));
  await close(page);

  // ---------- 6. the setting ----------
  page = await open({ snow: '', webdriver: false });
  await page.evaluate(() => openSettings('you'));
  const btn = (v) => `[data-snow="${v}"]`;
  ok('6. Settings has Snow On and Off', await page.evaluate((a) => !!document.querySelector(a), btn('on')) && await page.evaluate((a) => !!document.querySelector(a), btn('off')));
  ok('6. it starts On', await page.evaluate(() => document.querySelector('[data-snow="on"]').classList.contains('active')));
  await page.evaluate(() => document.querySelector('[data-snow="off"]').click());
  ok('6. Off: stops at once', !(await has(page)));
  ok('6. Off: kept as off', await page.evaluate(() => localStorage.getItem('sgbus_snow')) === 'off');
  ok('6. Off: the button shows it', await page.evaluate(() => document.querySelector('[data-snow="off"]').getAttribute('aria-pressed')) === 'true');
  await page.evaluate(() => document.querySelector('[data-snow="on"]').click());
  ok('6. On: starts at once', await has(page));
  ok('6. On: the key is gone', await page.evaluate(() => localStorage.getItem('sgbus_snow')) === null);
  await close(page);

  // ---------- 7. the season ending while open ----------
  page = await open({ at: JAN_1_LATE });
  ok('7. snowing late on 1 January', await has(page));
  await page.context().clock.setFixedTime(new Date(JAN_2));
  await page.evaluate(() => window.Snow.refresh());
  ok('7. after midnight it stops', !(await has(page)));
  await close(page);

  ok('8. no errors on the page', errors.length === 0, errors.join(' | '));
  await browser.close();
  console.log(fails ? `${fails} FAILED` : 'All passed');
  process.exit(fails ? 1 : 0);
})();
