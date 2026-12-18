// The seasonal app icon on the website (js/season-icon.js; docs/season-icon-spec.md).
//
//   node scripts/season-icon-test.cjs
//
// Needs Playwright as scripts/snow-test.cjs does (PLAYWRIGHT=, CHROME= the same). No server: the
// page is served from main-site/ by Playwright itself, with /api/* answering 404.
//
// What it checks:
//   1. Which picture on each day: snow in December, New Year's Day's fireworks over the snow, snow
//      again when those fireworks are off, Lunar New Year (English and Chinese only), National
//      Day, and the usual icon on any other day.
//   2. The tab's icon (both <link>s) and the greeting's logo follow it.
//   3. sgbus_season_icon off: the usual icon, even in snow.
//   1b. Deepavali and its eve (English and Tamil only) and Christmas Eve and Day (every language, its
//      own switch, before snow's icon).
//   4. Settings' Seasonal app icon buttons change the tab's icon at once, and are kept.
//   5. No errors on the page.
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
// Singapore is UTC+8, and the context's own zone is Singapore's too.
const DEC_15 = '2026-12-15T04:00:00Z';
const JAN_1 = '2027-01-01T04:00:00Z';
const LNY = '2027-02-06T04:00:00Z';
const NDP = '2026-08-09T04:00:00Z';
const DW_EVE = '2026-11-07T04:00:00Z', DW_DAY = '2026-11-08T04:00:00Z', DW_AFTER = '2026-11-09T04:00:00Z';
const XM_23 = '2026-12-23T04:00:00Z', XM_24 = '2026-12-24T04:00:00Z', XM_25 = '2026-12-25T04:00:00Z', XM_26 = '2026-12-26T04:00:00Z';
const JUNE = '2026-06-10T04:00:00Z';
let fails = 0;
const ok = (name, cond, extra = '') => { console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${extra && !cond ? ` :: ${extra}` : ''}`); if (!cond) fails++; };

(async () => {
  const browser = await playwright.chromium.launch({ headless: true, ...(process.env.CHROME && { executablePath: process.env.CHROME }) });
  const errors = [];

  // A fresh page at a fixed moment. Each switch is its stored value ('' for none). Under
  // automation the snow and fireworks need 'on', so the cases say so.
  async function open({ at, snow = '', fw = '', lny = '', ndp = '', dw = '', xm = '', icon = '', lang = 'en' } = {}) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: 'block', timezoneId: 'Asia/Singapore' });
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
      set('sgbus_lang', s.lang);
      if (s.snow) set('sgbus_snow', s.snow);
      if (s.fw) set('sgbus_fireworks', s.fw);
      if (s.lny) set('sgbus_fireworks_lny', s.lny);
      if (s.ndp) set('sgbus_fireworks_ndp', s.ndp);
      if (s.dw) set('sgbus_fireworks_diwali', s.dw);
      if (s.xm) set('sgbus_christmas', s.xm);
      if (s.icon) set('sgbus_season_icon', s.icon);
    }, { snow, fw, lny, ndp, dw, xm, icon, lang });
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
    await page.waitForFunction(() => window.SeasonIcon && document.readyState === 'complete');
    await page.waitForTimeout(400);
    return page;
  }
  const icons = (page) => page.evaluate(() => ({
    kind: window.SeasonIcon.kind(),
    tabs: [...document.querySelectorAll('link[rel="icon"], link[rel="shortcut icon"]')].map((l) => l.getAttribute('href')),
    logo: document.querySelector('img.logo').getAttribute('src'),
  }));
  // The picture's name ('snow', ...), or 'default' for the usual icon.
  async function expectIcon(name, opts, want) {
    const page = await open(opts);
    const i = await icons(page);
    if (want === 'default') {
      ok(`${name}: kind null`, i.kind === null, String(i.kind));
      ok(`${name}: tab is favicon.ico`, i.tabs.length === 2 && i.tabs.every((h) => h.endsWith('favicon.ico')), i.tabs.join());
      ok(`${name}: logo is sgbusicon1.png`, i.logo.endsWith('/sgbusicon1.png'), i.logo);
    } else {
      ok(`${name}: kind ${want}`, i.kind === want, String(i.kind));
      ok(`${name}: tab is ${want}-64.png`, i.tabs.length === 2 && i.tabs.every((h) => h.endsWith(`${want}-64.png`)), i.tabs.join());
      ok(`${name}: logo is ${want}.png`, i.logo.endsWith(`/${want}.png`), i.logo);
    }
    await page.context().close();
    return page;
  }

  await expectIcon('15 Dec, snow on', { at: DEC_15, snow: 'on' }, 'snow');
  await expectIcon('15 Dec, snow off', { at: DEC_15, snow: 'off' }, 'default');
  await expectIcon('15 Dec, snow not set (automation)', { at: DEC_15 }, 'default');
  await expectIcon('1 Jan, fireworks on', { at: JAN_1, fw: 'on', snow: 'on' }, 'newyear');
  await expectIcon('1 Jan, fireworks off, snow on', { at: JAN_1, fw: 'off', snow: 'on' }, 'snow');
  await expectIcon('1 Jan, both off', { at: JAN_1, fw: 'off', snow: 'off' }, 'default');
  await expectIcon('Lunar New Year, en', { at: LNY, lny: 'on', lang: 'en' }, 'lunar');
  await expectIcon('Lunar New Year, zh-SG', { at: LNY, lny: 'on', lang: 'zh-SG' }, 'lunar');
  await expectIcon('Lunar New Year, ms', { at: LNY, lny: 'on', lang: 'ms' }, 'default');
  await expectIcon('Lunar New Year, ta', { at: LNY, lny: 'on', lang: 'ta' }, 'default');
  await expectIcon('Lunar New Year, switch off', { at: LNY, lny: 'off' }, 'default');
  await expectIcon('9 Aug, ndp on', { at: NDP, ndp: 'on' }, 'national');
  await expectIcon('9 Aug, ndp on, ms', { at: NDP, ndp: 'on', lang: 'ms' }, 'national');
  await expectIcon('9 Aug, ndp off', { at: NDP, ndp: 'off' }, 'default');
  await expectIcon('Diwali eve, en', { at: DW_EVE, dw: 'on', lang: 'en' }, 'diwali');
  await expectIcon('Deepavali, en', { at: DW_DAY, dw: 'on', lang: 'en' }, 'diwali');
  await expectIcon('Deepavali, ta', { at: DW_DAY, dw: 'on', lang: 'ta' }, 'diwali');
  await expectIcon('Deepavali, zh-SG', { at: DW_DAY, dw: 'on', lang: 'zh-SG' }, 'default');
  await expectIcon('Deepavali, ms', { at: DW_DAY, dw: 'on', lang: 'ms' }, 'default');
  await expectIcon('Deepavali, switch off', { at: DW_DAY, dw: 'off' }, 'default');
  await expectIcon('the day after Deepavali', { at: DW_AFTER, dw: 'on' }, 'default');
  await expectIcon('Deepavali, season icon off', { at: DW_DAY, dw: 'on', icon: 'off' }, 'default');
  await expectIcon('23 Dec, christmas on, snow on', { at: XM_23, xm: 'on', snow: 'on' }, 'snow');
  await expectIcon('24 Dec, christmas on, snow on', { at: XM_24, xm: 'on', snow: 'on' }, 'christmas');
  await expectIcon('25 Dec, christmas on, snow off', { at: XM_25, xm: 'on', snow: 'off' }, 'christmas');
  for (const lang of ['zh-SG', 'ms', 'ta']) await expectIcon(`25 Dec, ${lang}`, { at: XM_25, xm: 'on', lang }, 'christmas');
  await expectIcon('26 Dec, christmas on, snow on', { at: XM_26, xm: 'on', snow: 'on' }, 'snow');
  await expectIcon('25 Dec, christmas off, snow on', { at: XM_25, xm: 'off', snow: 'on' }, 'snow');
  await expectIcon('25 Dec, christmas off, snow off', { at: XM_25, xm: 'off', snow: 'off' }, 'default');
  await expectIcon('25 Dec, christmas not set (automation)', { at: XM_25, snow: 'on' }, 'snow');
  await expectIcon('25 Dec, season icon off', { at: XM_25, xm: 'on', snow: 'on', icon: 'off' }, 'default');
  await expectIcon('June', { at: JUNE, snow: 'on', fw: 'on', lny: 'on', ndp: 'on' }, 'default');
  await expectIcon('15 Dec, season icon off', { at: DEC_15, snow: 'on', icon: 'off' }, 'default');
  await expectIcon('1 Jan, season icon off', { at: JAN_1, fw: 'on', snow: 'on', icon: 'off' }, 'default');
  await expectIcon('9 Aug, season icon off', { at: NDP, ndp: 'on', icon: 'off' }, 'default');

  // Settings' buttons change the tab's icon at once, and the choice is kept.
  {
    const page = await open({ at: DEC_15, snow: 'on' });
    const press = (v) => page.evaluate((x) => document.querySelector(`[data-season-icon="${x}"]`).click(), v);
    await page.evaluate(() => openSettings());
    ok('Settings: has On and Off buttons', await page.evaluate(() => document.querySelectorAll('[data-season-icon]').length === 2));
    ok('Settings: On is pressed by default', await page.evaluate(() => document.querySelector('[data-season-icon="on"]').getAttribute('aria-pressed') === 'true'));
    await press('off');
    let i = await icons(page);
    ok('Settings: Off puts the usual tab icon back at once', i.tabs.every((h) => h.endsWith('favicon.ico')) && i.logo.endsWith('/sgbusicon1.png'), i.tabs.join());
    ok('Settings: Off is kept as sgbus_season_icon off', await page.evaluate(() => localStorage.getItem('sgbus_season_icon') === 'off'));
    ok('Settings: Off is pressed', await page.evaluate(() => document.querySelector('[data-season-icon="off"]').getAttribute('aria-pressed') === 'true'));
    await press('on');
    i = await icons(page);
    ok('Settings: On brings the snow icon back at once', i.tabs.every((h) => h.endsWith('snow-64.png')) && i.logo.endsWith('/snow.png'), i.tabs.join());
    ok('Settings: On clears the key', await page.evaluate(() => localStorage.getItem('sgbus_season_icon') === null));
    // Turning Snow off takes the snow icon away too.
    await page.evaluate(() => document.querySelector('[data-snow="off"]').click());
    i = await icons(page);
    ok('Settings: Snow off takes the snow icon away', i.tabs.every((h) => h.endsWith('favicon.ico')), i.tabs.join());
    await page.context().close();
  }

  ok('no errors on the page', errors.length === 0, errors.join(' | '));
  await browser.close();
  console.log(fails ? `\n${fails} failed` : '\nall passed');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
