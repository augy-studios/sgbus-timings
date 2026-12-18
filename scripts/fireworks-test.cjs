// New Year fireworks (js/fireworks.js; docs/fireworks-spec.md).
//
//   node scripts/fireworks-test.cjs
//
// Needs Playwright as scripts/snow-test.cjs does (PLAYWRIGHT=, CHROME= the same). No server: the
// page is served from main-site/ by Playwright, with /api/* answering 404.
//
// What it checks:
//   1. 1 January, local time, with `on`: a canvas.fireworks draws, taps go through, it ends (~10 s).
//   2. 31 December and 2 January: none. Local time decides: the same instant is 1 January in
//      Singapore and 31 December in London.
//   3. Off: none. Webdriver with no `on`: none.
//   4. Away 10 minutes or more replays it; sooner doesn't.
//   5. Reduce motion: 4 bursts, no rockets, 24 sparks each.
//   6. Snow doesn't fall on the day with fireworks on, and does with them off.
//   7. A tap ends a show with a fade; the greeting says Happy New Year; Settings' buttons work.
//   8. Lunar New Year (English and Chinese only, red and gold) and National Day (every language,
//      red and white): days, languages, switches, palettes, greetings, Settings.
//   9. No errors on the page.
//  10. Diwali (English and Tamil only, saffron and gold; Deepavali and its eve) and Christmas (every
//      language, 24 and 25 December, no fireworks): days, languages, switches, greetings, Settings.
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
const SG = 'Asia/Singapore';
const LON = 'Europe/London';
const JAN_1 = '2027-01-01T04:00:00Z'; // noon in Singapore, 04:00 in London: 1 January in both
const DEC_31 = '2026-12-31T04:00:00Z';
const JAN_2 = '2027-01-02T04:00:00Z';
const SG_JAN_1_LON_DEC_31 = '2026-12-31T20:00:00Z'; // 04:00 on 1 January in Singapore, 20:00 on 31 December in London
const DEC_16 = '2026-12-16T04:00:00Z';
let fails = 0;
const ok = (name, cond, extra = '') => { console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${extra && !cond ? ` :: ${extra}` : ''}`); if (!cond) fails++; };

(async () => {
  const browser = await playwright.chromium.launch({ headless: true, ...(process.env.CHROME && { executablePath: process.env.CHROME }) });
  const errors = [];

  async function open({ at = JAN_1, tz = SG, fw = 'on', snow = 'on', reduce = false, webdriver, name = '', lang = '', lny = 'on', ndp = 'on', dw = 'on', xm = 'on' } = {}) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: 'block', timezoneId: tz, reducedMotion: reduce ? 'reduce' : 'no-preference' });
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
      if (s.fw) set('sgbus_fireworks', s.fw);
      if (s.snow) set('sgbus_snow', s.snow);
      if (s.name) set('sgbus_name', s.name);
      if (s.lang) localStorage.setItem('sgbus_lang', s.lang);
      if (s.lny) set('sgbus_fireworks_lny', s.lny);
      if (s.ndp) set('sgbus_fireworks_ndp', s.ndp);
      if (s.dw) set('sgbus_fireworks_diwali', s.dw);
      if (s.xm) set('sgbus_christmas', s.xm);
    }, { fw, snow, name, lang, lny, ndp, dw, xm });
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
    await page.waitForFunction(() => window.Fireworks && window.Snow && document.readyState === 'complete');
    await page.waitForTimeout(400);
    return page;
  }
  const has = (page, cls = 'fireworks') => page.evaluate((c) => !!document.querySelector(`canvas.${c}`), cls);
  const painted = (page) => page.evaluate(() => {
    const c = document.querySelector('canvas.fireworks');
    if (!c) return 0;
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    let n = 0;
    for (let i = 3; i < d.length; i += 4) if (d[i] > 0) n++;
    return n;
  });
  const close = (page) => page.context().close();
  const hide = (page, hidden) => page.evaluate((h) => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => h });
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (h ? 'hidden' : 'visible') });
    document.dispatchEvent(new Event('visibilitychange'));
  }, hidden);

  // ---------- 1. the day, on ----------
  let page = await open();
  ok('1. a canvas.fireworks is there', await has(page));
  await page.waitForTimeout(2500);
  ok('1. it draws sparks', (await painted(page)) > 0);
  ok('1. it is hidden from screen readers', await page.evaluate(() => document.querySelector('canvas.fireworks').getAttribute('aria-hidden') === 'true'));
  ok('1. it is over the snow and ignores taps', await page.evaluate(() => {
    const c = document.querySelector('canvas.fireworks');
    const s = getComputedStyle(c);
    return s.position === 'fixed' && s.pointerEvents === 'none' && +s.zIndex > 100001 && c.width <= 780;
  }));
  ok('1. a point on it hits the page', await page.evaluate(() => { const el = document.elementFromPoint(195, 400); return !!el && el.tagName !== 'CANVAS'; }));
  ok('1. never more than 500 sparks', await page.evaluate(() => window.Fireworks.sparks() <= 500));
  ok('1. rockets and bursts happen', await page.evaluate(() => window.Fireworks.rockets() >= 1 && window.Fireworks.bursts() >= 1));
  // The canvas never dims the page: sparks only, at most 0.9 opaque.
  ok('1. no pixel is more than 0.9 opaque', await page.evaluate(() => {
    // The canvas as a whole is at 0.9, so however the sparks overlap, nothing's more than that.
    const c = document.querySelector('canvas.fireworks');
    if (!c) return true;
    return Number(getComputedStyle(c).opacity) <= 0.9;
  }));
  await page.waitForTimeout(8500);
  ok('1. it is gone after about 10 seconds', !(await has(page)));
  ok('1. no loop left running', !(await page.evaluate(() => window.Fireworks.running())));
  await close(page);

  // ---------- 2. the edges, in local time ----------
  for (const [name, at, tz, want] of [
    ['31 December (Singapore)', DEC_31, SG, false],
    ['2 January (Singapore)', JAN_2, SG, false],
    ['1 January (Singapore)', JAN_1, SG, true],
    ['1 January 00:00 Singapore, 31 December in London: London none', SG_JAN_1_LON_DEC_31, LON, false],
    ['the same instant in Singapore: shows', SG_JAN_1_LON_DEC_31, SG, true],
    ['1 January (London)', JAN_1, LON, true],
    ['16 December', DEC_16, SG, false],
  ]) {
    page = await open({ at, tz });
    ok(`2. ${name}: ${want ? 'plays' : 'none'}`, (await has(page)) === want);
    await close(page);
  }

  // ---------- 3. off, and webdriver ----------
  page = await open({ fw: 'off' });
  ok('3. off: none', !(await has(page)));
  await close(page);
  page = await open({ fw: '' });
  ok('3. webdriver with no key: none', !(await has(page)));
  await close(page);
  page = await open({ fw: '', webdriver: false });
  ok('3. a person with no key: plays', await has(page));
  await close(page);

  // ---------- 4. coming back ----------
  page = await open();
  await page.evaluate(() => window.Fireworks.stop());
  ok('4. stopped', !(await has(page)));
  await hide(page, true);
  await page.context().clock.setFixedTime(new Date(new Date(JAN_1).getTime() + 5 * 60 * 1000));
  await hide(page, false);
  ok('4. back after 5 minutes: none', !(await has(page)));
  await hide(page, true);
  await page.context().clock.setFixedTime(new Date(new Date(JAN_1).getTime() + 20 * 60 * 1000));
  await hide(page, false);
  ok('4. back after 15 minutes more: plays again', await has(page));
  await hide(page, true);
  ok('4. hidden: the loop stops', !(await page.evaluate(() => window.Fireworks.running())));
  await close(page);

  // ---------- 5. reduce motion ----------
  page = await open({ reduce: true });
  ok('5. a show plays', await has(page));
  ok('5. reduced', await page.evaluate(() => window.Fireworks.reduced()));
  const fps = await page.evaluate(() => new Promise((res) => {
    const g = document.querySelector('canvas.fireworks').getContext('2d');
    let draws = 0;
    const orig = g.clearRect.bind(g);
    g.clearRect = (...a) => { draws++; return orig(...a); };
    setTimeout(() => res(draws), 1000);
  }));
  ok('5. about 20 frames a second', fps >= 8 && fps <= 24, String(fps));
  await page.waitForTimeout(500);
  ok('5. a burst has 24 sparks at most', await page.evaluate(() => window.Fireworks.sparks() <= 24 * 2));
  await page.waitForTimeout(6000);
  ok('5. exactly 4 bursts and no rockets', await page.evaluate(() => window.Fireworks.bursts() === 4 && window.Fireworks.rockets() === 0), await page.evaluate(() => `${window.Fireworks.bursts()} ${window.Fireworks.rockets()}`));
  await page.waitForTimeout(3500);
  ok('5. it is gone afterwards', !(await has(page)));
  await close(page);

  // ---------- 6. snow gives way ----------
  page = await open({ at: JAN_1, snow: 'on' });
  ok('6. fireworks on, 1 January: no snow', !(await has(page, 'snow')));
  await close(page);
  page = await open({ at: JAN_1, fw: 'off', snow: 'on' });
  ok('6. fireworks off, 1 January: snow', await has(page, 'snow'));
  await close(page);
  page = await open({ at: DEC_31, snow: 'on' });
  ok('6. 31 December: snow, no fireworks', (await has(page, 'snow')) && !(await has(page)));
  await close(page);

  // ---------- 7. a tap, the greeting, the setting, midnight ----------
  page = await open({ name: 'Sam' });
  await page.waitForTimeout(500);
  await page.mouse.click(195, 400);
  await page.waitForTimeout(150);
  ok('7. a tap: the show is ending, still there', await has(page));
  await page.waitForTimeout(700);
  ok('7. then the layer is gone', !(await has(page)));
  ok('7. the greeting says Happy New Year', await page.evaluate(() => document.querySelector('#greeting').textContent.trim()) === 'Happy New Year, Sam!');
  await close(page);

  page = await open({ fw: 'off', name: 'Sam' });
  ok('7. the greeting says it with fireworks off too', (await page.evaluate(() => document.querySelector('#greeting').textContent.trim())) === 'Happy New Year, Sam!');
  await close(page);

  page = await open({ fw: '', webdriver: false });
  await page.evaluate(() => window.Fireworks.stop());
  await page.evaluate(() => openSettings('you'));
  ok('7. Settings has On and Off', await page.evaluate(() => !!document.querySelector('[data-fireworks="on"]') && !!document.querySelector('[data-fireworks="off"]')));
  ok('7. it starts On', await page.evaluate(() => document.querySelector('[data-fireworks="on"]').classList.contains('active')));
  await page.evaluate(() => document.querySelector('[data-fireworks="on"]').click());
  ok('7. On during the day: starts at once', await has(page));
  await page.evaluate(() => document.querySelector('[data-fireworks="off"]').click());
  ok('7. Off: stops at once', !(await has(page)));
  ok('7. Off: kept', await page.evaluate(() => localStorage.getItem('sgbus_fireworks')) === 'off');
  await close(page);

  page = await open({ at: DEC_31 });
  ok('7. 31 December: none', !(await has(page)));
  await page.context().clock.setFixedTime(new Date(SG_JAN_1_LON_DEC_31));
  await page.evaluate(() => window.Fireworks.check());
  ok('7. midnight comes while open (minute check): plays', await has(page));
  await close(page);

  // ---------- 8. Lunar New Year and National Day ----------
  const LNY_1 = '2027-02-06T04:00:00Z', LNY_2 = '2027-02-07T04:00:00Z', LNY_3 = '2027-02-08T04:00:00Z';
  const NDP = '2027-08-09T04:00:00Z', NDP_BEFORE = '2027-08-08T04:00:00Z', NDP_AFTER = '2027-08-10T04:00:00Z';
  const greeting = (p) => p.evaluate(() => document.querySelector('#greeting').textContent.trim());
  const blueish = (page) => page.evaluate(() => {
    const c = document.querySelector('canvas.fireworks');
    if (!c) return -1;
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    let n = 0, seen = 0;
    for (let i = 0; i < d.length; i += 4) { if (d[i + 3] < 40) continue; seen++; if (d[i + 2] > d[i] + 60) n++; }
    return seen ? n : -1;
  });
  for (const [name, at, lang, want] of [
    ['LNY day 1, English', LNY_1, 'en', true], ['LNY day 2, English', LNY_2, 'en', true],
    ['LNY day 1, Chinese', LNY_1, 'zh-SG', true], ['LNY day 2, Chinese', LNY_2, 'zh-SG', true],
    ['LNY day 1, Malay', LNY_1, 'ms', false], ['LNY day 1, Tamil', LNY_1, 'ta', false],
    ['LNY day 3, English', LNY_3, 'en', false],
  ]) {
    page = await open({ at, lang, name: 'Sam' });
    ok(`8. ${name}: ${want ? 'plays' : 'none'}`, (await has(page)) === want);
    if (want) {
      ok(`8. ${name}: red and gold palette`, await page.evaluate(() => window.Fireworks.kind() === 'lny' && window.Fireworks.colours().includes('#e63946')));
      await page.waitForTimeout(2500);
      const b = await blueish(page);
      ok(`8. ${name}: sparks are red and gold, not blue`, b === 0, String(b));
    }
    const g = await greeting(page);
    const wantG = lang === 'en' ? 'Happy Lunar New Year, Sam!' : lang === 'zh-SG' ? '新年快乐, Sam!' : null;
    if (lang === 'ms' || lang === 'ta') ok(`8. ${name}: no LNY greeting`, !g.includes('Lunar') && !g.includes('新年'));
    else if (at !== LNY_3) ok(`8. ${name}: greeting`, g === wantG, g);
    await close(page);
  }
  page = await open({ at: LNY_1, lny: 'off', name: 'Sam' });
  ok('8. LNY switch off: none, greeting stays', !(await has(page)) && (await greeting(page)) === 'Happy Lunar New Year, Sam!');
  await close(page);
  page = await open({ at: LNY_1, lny: '' });
  ok('8. LNY under webdriver with no key: none', !(await has(page)));
  await close(page);
  page = await open({ at: LNY_1, lang: 'ms' });
  await page.evaluate(() => openSettings('you'));
  ok('8. the LNY switch is hidden in Malay', await page.evaluate(() => { const r = document.querySelector('[data-fireworks-lny-row]'); return r.hidden || getComputedStyle(r).display === 'none'; }));
  await close(page);
  page = await open({ at: LNY_1, lang: 'en', lny: '', webdriver: false });
  await page.evaluate(() => window.Fireworks.stop());
  await page.evaluate(() => openSettings('you'));
  ok('8. the LNY switch shows in English', await page.evaluate(() => { const r = document.querySelector('[data-fireworks-lny-row]'); const b = document.querySelector('[data-fireworks-lny="on"]'); return !r.hidden && b.getBoundingClientRect().height > 0; })); // the row is display: contents, so it has no box itself
  await page.evaluate(() => document.querySelector('[data-fireworks-lny="off"]').click());
  ok('8. LNY Off kept', await page.evaluate(() => localStorage.getItem('sgbus_fireworks_lny')) === 'off');
  await page.evaluate(() => document.querySelector('[data-fireworks-lny="on"]').click());
  ok('8. LNY On during the day: starts at once', await has(page));
  await close(page);

  for (const lang of ['en', 'zh-SG', 'ms', 'ta']) {
    page = await open({ at: NDP, lang, name: 'Sam' });
    ok(`8. National Day, ${lang}: plays`, await has(page));
    ok(`8. National Day, ${lang}: red and white palette`, await page.evaluate(() => window.Fireworks.kind() === 'ndp' && window.Fireworks.colours().join() === '#ef3340,#ff4d4d,#ffffff'));
    if (lang === 'en') {
      await page.waitForTimeout(2500);
      const b = await blueish(page);
      ok('8. National Day: sparks are red and white', b === 0, String(b));
    }
    const g = await greeting(page);
    const want = { en: 'Happy National Day, Sam!', 'zh-SG': '国庆日快乐, Sam!', ms: 'Selamat Hari Kebangsaan, Sam!', ta: 'இனிய தேசிய தின வாழ்த்துகள், Sam!' }[lang];
    ok(`8. National Day, ${lang}: greeting`, g === want, g);
    await close(page);
  }
  for (const [name, at] of [['8 August', NDP_BEFORE], ['10 August', NDP_AFTER]]) {
    page = await open({ at });
    ok(`8. ${name}: none`, !(await has(page)));
    await close(page);
  }
  page = await open({ at: NDP, ndp: 'off', name: 'Sam' });
  ok('8. National Day switch off: none, greeting stays', !(await has(page)) && (await greeting(page)) === 'Happy National Day, Sam!');
  await close(page);
  page = await open({ at: NDP, ndp: '' });
  ok('8. National Day under webdriver with no key: none', !(await has(page)));
  await close(page);
  page = await open({ at: NDP, ndp: '', webdriver: false });
  await page.evaluate(() => window.Fireworks.stop());
  await page.evaluate(() => openSettings('you'));
  ok('8. National Day: switch starts On', await page.evaluate(() => document.querySelector('[data-fireworks-ndp="on"]').classList.contains('active')));
  await page.evaluate(() => document.querySelector('[data-fireworks-ndp="off"]').click());
  ok('8. National Day Off kept', await page.evaluate(() => localStorage.getItem('sgbus_fireworks_ndp')) === 'off');
  await page.evaluate(() => document.querySelector('[data-fireworks-ndp="on"]').click());
  ok('8. National Day On: starts at once', await has(page));
  await close(page);
  page = await open({ at: NDP, name: 'Sam', fw: 'off' });
  ok('8. the 1 January switch does not turn National Day off', await has(page));
  await close(page);

  // ---------- 10. Diwali and Christmas ----------
  const DW_EVE = '2026-11-07T04:00:00Z', DW_DAY = '2026-11-08T04:00:00Z', DW_BEFORE = '2026-11-06T04:00:00Z', DW_AFTER = '2026-11-09T04:00:00Z';
  for (const [name, at, lang, want] of [
    ['Diwali eve, English', DW_EVE, 'en', true], ['Deepavali, English', DW_DAY, 'en', true],
    ['Diwali eve, Tamil', DW_EVE, 'ta', true], ['Deepavali, Tamil', DW_DAY, 'ta', true],
    ['Deepavali, Chinese', DW_DAY, 'zh-SG', false], ['Deepavali, Malay', DW_DAY, 'ms', false],
    ['two days before, English', DW_BEFORE, 'en', false], ['the day after, English', DW_AFTER, 'en', false],
  ]) {
    page = await open({ at, lang, name: 'Sam' });
    ok(`10. ${name}: ${want ? 'plays' : 'none'}`, (await has(page)) === want);
    if (want) {
      ok(`10. ${name}: saffron and gold palette`, await page.evaluate(() => window.Fireworks.kind() === 'diwali' && window.Fireworks.colours().join() === '#ff9933,#ffd166,#ffb703,#e0218a'));
      if (lang === 'en' && at === DW_DAY) {
        await page.waitForTimeout(2500);
        const b = await blueish(page);
        ok('10. Diwali sparks are warm, not blue', b === 0, String(b));
      }
    }
    const g = await greeting(page);
    if (want) ok(`10. ${name}: greeting`, g === (lang === 'en' ? 'Happy Diwali, Sam! \u{1FA94}' : 'இனிய தீபாவளி நல்வாழ்த்துகள், Sam! \u{1FA94}'), g);
    else ok(`10. ${name}: no Diwali greeting`, !g.includes('\u{1FA94}'), g);
    if (want) ok(`10. ${name}: the icon is Diwali's`, await page.evaluate(() => window.SeasonIcon.kind() === 'diwali' && document.querySelector('link[rel="icon"]').getAttribute('href') === '/images/season/diwali-64.png'));
    await close(page);
  }
  page = await open({ at: DW_DAY });
  ok('10. Diwali without a name: greeting', (await greeting(page)) === 'Happy Diwali! \u{1FA94}', await greeting(page));
  await close(page);
  page = await open({ at: DW_DAY, dw: 'off', name: 'Sam' });
  ok('10. Diwali switch off: none, greeting stays, no icon', !(await has(page)) && (await greeting(page)) === 'Happy Diwali, Sam! \u{1FA94}' && (await page.evaluate(() => window.SeasonIcon.kind())) !== 'diwali');
  await close(page);
  page = await open({ at: DW_DAY, dw: '' });
  ok('10. Diwali under webdriver with no key: none', !(await has(page)));
  await close(page);
  page = await open({ at: DW_DAY, lang: 'zh-SG' });
  await page.evaluate(() => openSettings('you'));
  ok('10. the Diwali switch is hidden in Chinese', await page.evaluate(() => { const r = document.querySelector('[data-fireworks-diwali-row]'); return r.hidden || getComputedStyle(r).display === 'none'; }));
  await close(page);
  page = await open({ at: DW_DAY, lang: 'ms' });
  await page.evaluate(() => openSettings('you'));
  ok('10. the Diwali switch is hidden in Malay', await page.evaluate(() => { const r = document.querySelector('[data-fireworks-diwali-row]'); return r.hidden || getComputedStyle(r).display === 'none'; }));
  await close(page);
  page = await open({ at: DW_DAY, lang: 'ta', dw: '', webdriver: false });
  await page.evaluate(() => window.Fireworks.stop());
  await page.evaluate(() => openSettings('you'));
  ok('10. the Diwali switch shows in Tamil, starting On', await page.evaluate(() => { const r = document.querySelector('[data-fireworks-diwali-row]'); const b = document.querySelector('[data-fireworks-diwali="on"]'); return !r.hidden && b.getBoundingClientRect().height > 0 && b.classList.contains('active'); }));
  await page.evaluate(() => document.querySelector('[data-fireworks-diwali="off"]').click());
  ok('10. Diwali Off kept', await page.evaluate(() => localStorage.getItem('sgbus_fireworks_diwali')) === 'off');
  await page.evaluate(() => document.querySelector('[data-fireworks-diwali="on"]').click());
  ok('10. Diwali On during the day: starts at once', await has(page));
  await close(page);

  const XM_EVE = '2026-12-24T04:00:00Z', XM_DAY = '2026-12-25T04:00:00Z', XM_BEFORE = '2026-12-23T04:00:00Z', XM_AFTER = '2026-12-26T04:00:00Z';
  const xmasWant = { en: 'Merry Christmas, Sam! \u{1F384}', 'zh-SG': '圣诞快乐, Sam! \u{1F384}', ms: 'Selamat Hari Krismas, Sam! \u{1F384}', ta: 'இனிய கிறிஸ்துமஸ் வாழ்த்துகள், Sam! \u{1F384}' };
  for (const [at, lang] of [[XM_EVE, 'en'], [XM_DAY, 'en'], [XM_EVE, 'zh-SG'], [XM_DAY, 'ms'], [XM_EVE, 'ta']]) {
    page = await open({ at, lang, name: 'Sam' });
    const g = await greeting(page);
    ok(`10. Christmas ${at.slice(0, 10)}, ${lang}: greeting`, g === xmasWant[lang], g);
    ok(`10. Christmas ${at.slice(0, 10)}, ${lang}: icon`, await page.evaluate(() => window.SeasonIcon.kind() === 'christmas' && document.querySelector('link[rel="icon"]').getAttribute('href') === '/images/season/christmas-64.png' && document.querySelector('img.logo').getAttribute('src') === '/images/season/christmas.png'));
    ok(`10. Christmas ${at.slice(0, 10)}, ${lang}: no fireworks`, !(await has(page)));
    ok(`10. Christmas ${at.slice(0, 10)}, ${lang}: snow keeps falling`, await page.evaluate(() => window.Snow.running()));
    await close(page);
  }
  for (const [name, at] of [['23 December', XM_BEFORE], ['26 December', XM_AFTER]]) {
    page = await open({ at, name: 'Sam' });
    const g = await greeting(page);
    ok(`10. ${name}: no Christmas greeting`, !g.includes('Christmas') && !g.includes('\u{1F384}'), g);
    ok(`10. ${name}: snow's icon, not Christmas's`, (await page.evaluate(() => window.SeasonIcon.kind())) === 'snow');
    await close(page);
  }
  page = await open({ at: XM_DAY, xm: 'off', name: 'Sam' });
  ok('10. Christmas switch off: the usual greeting, snow icon', !(await greeting(page)).includes('Christmas') && (await page.evaluate(() => window.SeasonIcon.kind())) === 'snow');
  await close(page);
  page = await open({ at: XM_DAY, xm: '', name: 'Sam' });
  ok('10. Christmas under webdriver with no key: off', !(await greeting(page)).includes('Christmas'));
  await close(page);
  page = await open({ at: XM_DAY, xm: '', name: 'Sam', webdriver: false });
  await page.evaluate(() => openSettings('you'));
  ok('10. the Christmas switch is shown in every language, starting On', await page.evaluate(() => { const b = document.querySelector('[data-christmas="on"]'); return b.classList.contains('active') && b.getBoundingClientRect().height > 0; }));
  await page.evaluate(() => document.querySelector('[data-christmas="off"]').click());
  ok('10. Christmas Off kept, greeting goes at once', await page.evaluate(() => localStorage.getItem('sgbus_christmas')) === 'off' && !(await greeting(page)).includes('Christmas'));
  await page.evaluate(() => document.querySelector('[data-christmas="on"]').click());
  ok('10. Christmas On: greeting back at once', (await greeting(page)) === 'Merry Christmas, Sam! \u{1F384}', await greeting(page));
  await close(page);

  ok('9. no errors on the page', errors.length === 0, errors.join(' | '));
  await browser.close();
  console.log(fails ? `${fails} FAILED` : 'All passed');
  process.exit(fails ? 1 : 0);
})();
