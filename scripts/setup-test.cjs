// Setup, the first open's pages (main-site/js/setup.js, js/first-run.js, docs/setup-spec.md), in
// Chrome under Playwright, from this checkout.
//
//   node scripts/setup-test.cjs
//
// Needs Playwright as scripts/pace-test.cjs does (PLAYWRIGHT=<path>, or a global install), and
// Chromium where Playwright finds it, or CHROME=<path to Chrome>. No server: the page is served
// from main-site/ by Playwright itself, and /api/* answers "not found".
//
// What it checks:
//   1. Someone new sees step 1, App language, "1 / 6", Skip and no Back; System default is picked.
//   2. Theme: System default, Dark, Light and Time-based set the mode as they're picked, a brand
//      colour card sets the colour and is the one pressed, and there's no Dynamic Colour row.
//   3. A language picked opens the page again in it, and setup is back at step 1 in that language.
//   4. How much: Normal is picked for someone new; Simple is applied as setup moves on from it.
//   5. Permissions: Allow asks, then says Allowed; a refusal says so; with neither a location nor
//      notifications to ask for, the step and its count go.
//   6. Home and Work: Set opens the place form over setup; once saved the row says the place and
//      has Change.
//   7. About you: the name and birthday are kept as Settings keeps them.
//   8. Get started and Skip both set sgbus_setup, sgbus_first_run and sgbus_first_run_again, and
//      take back the step kept for the language; Skip keeps what's picked.
//   9. Back and Esc go to the step before; on step 1 they do nothing. The step is read out.
//  10. Someone who's used the app: Keep my setup first and picked, Next to the end changes nothing.
//  11. Not shown over a link, or while a trip's on, or offline: asked on the next open it can be.
//  12. Settings, Help and extras, Set up the app again opens it at step 1, with Keep picked, and
//      no window (the IKEA colours', on a day they're offered) opens over it.
//  13. No page errors.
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
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };

let fails = 0;
const ok = (name, cond, extra = '') => { console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${extra && !cond ? ` :: ${extra}` : ''}`); if (!cond) fails++; };

// `who`: "new" (nothing in storage), "used" (from before setup: the old window answered), or
// "done". `noPerms` takes away geolocation and Notification.
// `at`: the date the page sees, with its timers left running.
async function site(browser, { who = 'new', hash = '', noPerms = false, geo = 'granted', notify = 'granted', setup = '', offline = false, at = null } = {}) {
  const context = await browser.newContext({ viewport: { width: 400, height: 820 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
  if (at) await context.clock.setFixedTime(at);
  await context.addInitScript(([who, noPerms, geo, notify]) => {
    if (!sessionStorage.getItem('seeded')) {
      sessionStorage.setItem('seeded', '1');
      localStorage.clear();
      if (who !== 'new') {
        localStorage.setItem('sgbus_first_run', 'done');
        localStorage.setItem('sgbus_first_run_again', '1');
        if (who === 'done') localStorage.setItem('sgbus_setup', 'done');
        localStorage.setItem('sgbus_tour', 'done');
        localStorage.setItem('sgbus_tours', JSON.stringify(['glance', 'timings', 'favs', 'nav', 'alerts', 'trips', 'places', 'explorer']));
        localStorage.setItem('sgbus_retrofit', JSON.stringify({ at: 0, trips: 0, coins: 0, feats: [] }));
        localStorage.setItem('sgbus_lang', 'en');
      }
    }
    if (noPerms) {
      Object.defineProperty(navigator, 'geolocation', { value: undefined, configurable: true });
      delete window.Notification;
    } else {
      Object.defineProperty(navigator, 'geolocation', { configurable: true, value: {
        watchPosition: () => 1, clearWatch: () => {},
        getCurrentPosition: (ok, bad) => (geo === 'granted' ? ok({ coords: { latitude: 1.3, longitude: 103.8, accuracy: 10 }, timestamp: Date.now() }) : bad({ code: 1, message: 'denied' })),
      } });
      Object.defineProperty(navigator, 'permissions', { configurable: true, value: { query: async () => ({ state: 'prompt' }) } });
      window.Notification = Object.assign(function () {}, { permission: 'default', requestPermission: (cb) => { window.Notification.permission = notify; cb?.(notify); return Promise.resolve(notify); } });
    }
  }, [who, noPerms, geo, notify]);
  await context.route(`${ORIGIN}/**`, async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.startsWith('/api/')) return route.fulfill({ status: 404, contentType: 'application/json', body: '{}' });
    const file = path.join(SITE, url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname));
    if (!file.startsWith(SITE) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return route.fulfill({ status: 404, body: '' });
    return route.fulfill({ status: 200, contentType: TYPES[path.extname(file)] || 'application/octet-stream', body: fs.readFileSync(file) });
  });
  await context.route(/^(?!https:\/\/sgbus\.test\/)/, (route) => route.fulfill({ status: 404, body: '' }));
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e.message)));
  await page.goto(`${ORIGIN}/${hash}`);
  await page.waitForFunction(() => window.MainScreen && window.Setup && window.FirstRun);
  return { context, page, errors };
}

const pill = (page) => page.textContent('#setupRoot .setupPill');
const title = (page) => page.textContent('#setupTitle');
const next = (page) => page.click('#setupRoot .setupNext');
const gone = (page) => page.waitForSelector('#setupRoot', { state: 'detached', timeout: 5000 }).then(() => true, () => false);
async function toStep(page, n) {
  for (let i = 0; i < 8 && !(await pill(page)).startsWith(`${n} /`); i++) await next(page);
}
const keys = (page) => page.evaluate(() => Object.fromEntries(Object.keys(localStorage).sort().map((k) => [k, localStorage.getItem(k)])));

(async () => {
  const browser = await playwright.chromium.launch({ headless: true, ...(process.env.CHROME && { executablePath: process.env.CHROME }) });

  // ---- 1. someone new, step 1 ----
  {
    const { context, page, errors } = await site(browser);
    await page.waitForSelector('#setupRoot', { timeout: 10000 });
    ok('1. step 1 of 6, App language', (await pill(page)).trim() === '1 / 6' && (await title(page)) === 'App language', await pill(page));
    ok('1. Skip, and no Back', await page.isVisible('#setupRoot .setupSkip') && !(await page.isVisible('#setupRoot .setupBack')));
    const rows = await page.$$eval('#setupRoot input[name="setupLang"] + .setupRowText strong', (els) => els.map((e) => e.textContent.trim()));
    ok('1. System default, English, 中文, Bahasa Melayu, தமிழ்', rows.join() === 'System default,English,中文,Bahasa Melayu,தமிழ்', rows.join());
    ok('1. System default picked', await page.evaluate(() => document.querySelector('input[name="setupLang"]:checked').value === 'system'));
    ok('1. Optional only on steps 4 to 6', !(await page.isVisible('#setupRoot .setupOpt')));
    ok('1. the old first-run window is gone and nothing else pops up meanwhile', !(await page.$('#firstRunModal')) && await page.evaluate(() => localStorage.getItem('sgbus_first_run') === 'ask' && localStorage.getItem('sgbus_setup') === 'new'));
    ok('1. a next button, Next', (await page.textContent('#setupRoot .setupNext')) === 'Next');
    ok('1. six dots, the first long', await page.evaluate(() => document.querySelectorAll('#setupRoot .setupDot').length === 6 && document.querySelector('#setupRoot .setupDot').classList.contains('on')));
    ok('13. no page errors (step 1)', errors.length === 0, errors.join(' | '));
    await context.close();
  }

  // ---- 2. theme ----
  {
    const { context, page, errors } = await site(browser);
    await page.waitForSelector('#setupRoot');
    await next(page);
    ok('2. step 2, Theme', (await pill(page)).trim() === '2 / 6' && (await title(page)) === 'Theme');
    const rows = await page.$$eval('#setupRoot input[name="setupMode"] + .setupRowText strong', (els) => els.map((e) => e.textContent.trim()));
    ok('2. System default, Dark, Light, Time-based', rows.join() === 'System default,Dark,Light,Time-based', rows.join());
    ok('2. no Dynamic Colour row on the website', !(await page.evaluate(() => /Dynamic Colour|system accent/i.test(document.getElementById('setupRoot').textContent))));
    for (const [v, pref, mode] of [['dark', 'dark', 'dark'], ['light', 'light', 'light'], ['time', 'time', null], ['phone', 'phone', null]]) {
      await page.click(`#setupRoot label:has(input[value="${v}"])`);
      const got = await page.evaluate(() => ({ pref: document.documentElement.dataset.modePreference, mode: document.documentElement.dataset.mode, stored: localStorage.getItem('sgbus.mode') }));
      ok(`2. ${v}: the mode preference is ${pref}, kept`, got.pref === pref && got.stored === pref && (!mode || got.mode === mode), JSON.stringify(got));
    }
    const cards = await page.$$eval('#setupRoot .setupBrand', (els) => els.map((e) => e.dataset.themeId));
    ok('2. brand colour cards, Classic first, a locked event colour not shown', cards[0] === 'classic' && cards.includes('not-green-5') && cards.includes('really-light-green') && !cards.includes('gta-6'), cards.join());
    await page.click('#setupRoot .setupBrand[data-theme-id="not-green-1"]');
    const c = await page.evaluate(() => ({ t: document.documentElement.dataset.colorTheme, pressed: [...document.querySelectorAll('.setupBrand[aria-pressed="true"]')].map((e) => e.dataset.themeId) }));
    ok('2. a brand colour card sets the colour and is the one pressed', c.t === 'not-green-1' && c.pressed.join() === 'not-green-1', JSON.stringify(c));
    ok('2. the brand colours scroll sideways', await page.evaluate(() => getComputedStyle(document.querySelector('.setupBrands')).overflowX === 'auto'));
    ok('13. no page errors (theme)', errors.length === 0, errors.join(' | '));
    await context.close();
  }

  // ---- 3. language: the page opens again, setup comes back at step 1 ----
  {
    const { context, page, errors } = await site(browser);
    await page.waitForSelector('#setupRoot');
    await Promise.all([page.waitForNavigation({ waitUntil: 'load', timeout: 15000 }), page.click('#setupRoot label:has(input[value="ms"])')]);
    await page.waitForFunction(() => window.Setup && document.getElementById('setupRoot'), null, { timeout: 10000 });
    ok('3. language picked: the page is in it', await page.evaluate(() => I18n.lang() === 'ms'));
    ok('3. setup is back at step 1, in Malay', (await pill(page)).trim() === '1 / 6' && (await title(page)) === 'Bahasa apl', `${await pill(page)} ${await title(page)}`);
    ok('3. Malay picked', await page.evaluate(() => document.querySelector('input[name="setupLang"]:checked').value === 'ms'));
    ok('3. the step is kept while setup is open', await page.evaluate(() => sessionStorage.getItem('sgbus_setup_step') === '1'));
    // System default again.
    await Promise.all([page.waitForNavigation({ waitUntil: 'load', timeout: 15000 }), page.click('#setupRoot label:has(input[value="system"])')]);
    await page.waitForSelector('#setupRoot');
    ok('3. System default: the choice dropped, English again', await page.evaluate(() => localStorage.getItem('sgbus_lang') === null && I18n.lang() === 'en'));
    ok('13. no page errors (language)', errors.length === 0, errors.join(' | '));
    await context.close();
  }

  // ---- 4. how much ----
  for (const pick of ['standard', 'minimal']) {
    const { context, page, errors } = await site(browser);
    await page.waitForSelector('#setupRoot');
    await toStep(page, 3);
    ok(`4. (${pick}) step 3, How much of the app?`, (await title(page)) === 'How much of the app?');
    const rows = await page.$$eval('#setupRoot input[name="setupAmount"] + .setupRowText strong', (els) => els.map((e) => e.textContent.trim()));
    ok(`4. (${pick}) Simple (Lite), Normal, Advanced Super App, and no Keep for someone new`, rows.join() === 'Simple (Lite),Normal,Advanced Super App', rows.join());
    ok(`4. (${pick}) Normal picked`, await page.evaluate(() => document.querySelector('input[name="setupAmount"]:checked').value === 'standard'));
    await page.click(`#setupRoot label:has(input[value="${pick}"])`);
    const before = await page.evaluate(() => !!document.querySelector('[data-tray-extra="coins"]') && getComputedStyle(document.querySelector('[data-tray-extra="coins"]')).display !== 'none');
    ok(`4. (${pick}) nothing applied till setup moves on`, before && await page.evaluate(() => Coins.pops() === true));
    await next(page);
    const st = await page.evaluate(() => ({ pops: Coins.pops(), pages: MainScreen.CAN_HIDE.map((id) => !MainScreen.hidden().includes(id)) }));
    ok(`4. (${pick}) applied on moving on`, st.pops === false && (pick === 'standard' ? !st.pages.includes(false) : JSON.stringify(st.pages) === JSON.stringify([true, true, false])), JSON.stringify(st));
    ok(`13. no page errors (${pick})`, errors.length === 0, errors.join(' | '));
    await context.close();
  }

  // ---- 4b. a pick changed on Back replaces the one before ----
  {
    const { context, page, errors } = await site(browser);
    await page.waitForSelector('#setupRoot');
    await toStep(page, 3);
    await page.click('#setupRoot label:has(input[value="minimal"])');
    await next(page);
    const shows = () => page.evaluate(() => MainScreen.CAN_HIDE.map((id) => MainScreen.shows(id)));
    ok('4b. Simple: Your trips off', JSON.stringify(await shows()) === JSON.stringify([true, true, false]));
    await page.click('#setupRoot .setupBack');
    await page.click('#setupRoot label:has(input[value="full"])');
    await next(page);
    const st = await page.evaluate(() => ({ trips: MainScreen.shows('trips'), coins: !(document.documentElement.getAttribute('data-tray-hide') || '').split(' ').includes('coins'), pops: Coins.pops() }));
    ok('4b. then Advanced Super App: what Simple turned off is back on', st.trips && st.coins && st.pops === true, JSON.stringify(st));
    ok('13. no page errors (pick changed)', errors.length === 0, errors.join(' | '));
    await context.close();
  }

  // ---- 5. permissions ----
  {
    const { context, page, errors } = await site(browser);
    await page.waitForSelector('#setupRoot');
    await toStep(page, 4);
    ok('5. step 4, Permissions, Optional', (await title(page)) === 'Permissions' && await page.isVisible('#setupRoot .setupOpt'));
    const rows = await page.$$eval('#setupRoot .setupPerm strong', (els) => els.map((e) => e.textContent.trim()));
    ok('5. Location and Notifications', rows.join() === 'Location,Notifications', rows.join());
    await page.click('#setupRoot [data-allow="location"]');
    await page.waitForSelector('[data-perm="location"] .setupAllowed');
    ok('5. Location: Allow, then Allowed', (await page.textContent('[data-perm="location"] .setupAllowed')).trim() === 'Allowed');
    await page.click('#setupRoot [data-allow="notifications"]');
    await page.waitForSelector('[data-perm="notifications"] .setupAllowed');
    ok('5. Notifications: Allow, then Allowed', true);
    await context.close();
  }
  {
    const { context, page } = await site(browser, { geo: 'denied', notify: 'denied' });
    await page.waitForSelector('#setupRoot');
    await toStep(page, 4);
    await page.click('#setupRoot [data-allow="location"]');
    await page.click('#setupRoot [data-allow="notifications"]');
    await page.waitForFunction(() => document.querySelectorAll('.setupPerm[data-state="denied"]').length === 2);
    ok('5. refused: the note says so, Allow stays', (await page.textContent('[data-perm="location"] .setupNote')).startsWith('Not allowed.') && await page.isVisible('[data-perm="location"] [data-allow]'));
    await context.close();
  }
  {
    const { context, page, errors } = await site(browser, { noPerms: true });
    await page.waitForSelector('#setupRoot');
    ok('5. nothing to ask for: five steps', (await pill(page)).trim() === '1 / 5' && await page.evaluate(() => document.querySelectorAll('.setupDot').length === 5));
    await toStep(page, 4);
    ok('5. the step after How much is Home and Work', (await title(page)) === 'Home and Work');
    ok('13. no page errors (no permissions)', errors.length === 0, errors.join(' | '));
    await context.close();
  }

  // ---- 6. Home and Work ----
  {
    const { context, page, errors } = await site(browser);
    await page.waitForSelector('#setupRoot');
    await toStep(page, 5);
    ok('6. step 5, Home and Work, Optional', (await title(page)) === 'Home and Work' && await page.isVisible('#setupRoot .setupOpt'));
    ok('6. both Not set, with Set', await page.evaluate(() => [...document.querySelectorAll('[data-place]')].every((r) => r.querySelector('.setupNote').textContent === 'Not set' && r.querySelector('button').textContent === 'Set')));
    await page.click('#setupRoot [data-set="home"]');
    await page.waitForSelector('#placeFormModal:not(.hidden)');
    ok('6. Set opens the place form, over setup', await page.evaluate(() => {
      const r = document.querySelector('#placeFormModal .modal').getBoundingClientRect();
      const top = document.elementFromPoint(r.left + r.width / 2, r.top + 20);
      return !!top.closest('#placeFormModal') && /Home/.test(document.getElementById('placeFormTitle').textContent);
    }));
    await page.evaluate(() => { Places.set('home', { label: 'Test Home', lat: 1.3, lng: 103.8 }); closeModal('placeFormModal'); });
    await page.waitForFunction(() => document.querySelector('[data-place="home"] .setupNote').textContent === 'Test Home');
    ok('6. saved: the row says the place, with Change; sgbus_home is kept', await page.evaluate(() => document.querySelector('[data-place="home"] button').textContent === 'Change' && JSON.parse(localStorage.getItem('sgbus_home')).label === 'Test Home' && document.querySelector('[data-place="work"] .setupNote').textContent === 'Not set'));
    ok('13. no page errors (places)', errors.length === 0, errors.join(' | '));
    await context.close();
  }

  // ---- 7. about you, 8. Get started ----
  {
    const { context, page, errors } = await site(browser);
    await page.waitForSelector('#setupRoot');
    await toStep(page, 6);
    ok('7. step 6, About you, Optional; the last, Get started', (await title(page)) === 'About you' && await page.isVisible('#setupRoot .setupOpt') && (await page.textContent('#setupRoot .setupNext')) === 'Get started');
    await page.fill('#setupName', 'Sam');
    await page.fill('#setupBirthday', '2000-02-03');
    ok('7. name and birthday kept as Settings keeps them', await page.evaluate(() => localStorage.getItem('sgbus_name') === 'Sam' && localStorage.getItem('sgbus_birthday') === '2000-02-03'));
    // The Birthday label sits clearly between the two boxes, at narrow widths and large text too.
    for (const [w, zoom] of [[320, 1], [360, 1], [412, 1], [412, 1.6], [320, 1.6]]) {
      await page.setViewportSize({ width: w, height: 820 });
      await page.evaluate((z) => { document.documentElement.style.fontSize = `${z * 100}%`; }, zoom);
      const g = await page.evaluate(() => {
        const r = (s) => document.querySelector(s).getBoundingClientRect();
        const name = r('#setupName'), bday = r('#setupBirthday'), lab = r('label:has(#setupBirthday) .setupLabel'), lab1 = r('label:has(#setupName) .setupLabel');
        return { gapNameLabel: lab.top - name.bottom, labelToBox: bday.top - lab.bottom, nameLabelToBox: name.top - lab1.bottom, nameH: name.height, bdayH: bday.height };
      });
      ok(`7. Birthday label clear of the name box (${w}px, text ${zoom * 100}%)`, g.gapNameLabel >= 8 && g.labelToBox >= 2 && g.nameLabelToBox >= 2 && g.nameH < 90 && g.bdayH < 90, JSON.stringify(g));
    }
    await page.evaluate(() => { document.documentElement.style.fontSize = ''; });
    await next(page);
    ok('8. Get started puts setup away', await gone(page));
    const k = await keys(page);
    ok('8. sgbus_setup, sgbus_first_run done, sgbus_first_run_again 1', k.sgbus_setup === 'done' && k.sgbus_first_run === 'done' && k.sgbus_first_run_again === '1', JSON.stringify(k));
    ok('8. the step kept for the language is cleared', await page.evaluate(() => sessionStorage.getItem('sgbus_setup_step') === null));
    await page.reload();
    await page.waitForFunction(() => window.Setup);
    await page.waitForTimeout(1500);
    ok('8. not asked again', !(await page.$('#setupRoot')));
    ok('13. no page errors (done)', errors.length === 0, errors.join(' | '));
    await context.close();
  }
  {
    const { context, page, errors } = await site(browser);
    await page.waitForSelector('#setupRoot');
    await next(page);
    await page.click('#setupRoot label:has(input[value="dark"])');
    await page.click('#setupRoot [data-theme-id="not-green-2"]');
    await page.click('#setupRoot .setupSkip');
    ok('8. Skip puts setup away', await gone(page));
    const k = await keys(page);
    ok('8. Skip: setup done, what was picked kept', k.sgbus_setup === 'done' && k.sgbus_first_run === 'done' && k.sgbus_first_run_again === '1' && k['sgbus.mode'] === 'dark' && k['sgbus.colorTheme'] === 'not-green-2', JSON.stringify(k));
    ok('13. no page errors (skip)', errors.length === 0, errors.join(' | '));
    await context.close();
  }

  // ---- 9. Back, Esc, the screen reader ----
  {
    const { context, page } = await site(browser);
    await page.waitForSelector('#setupRoot');
    await page.keyboard.press('Escape');
    ok('9. Esc on step 1 does nothing', (await pill(page)).trim() === '1 / 6' && !!(await page.$('#setupRoot')));
    await next(page);
    ok('9. Back appears from step 2', await page.isVisible('#setupRoot .setupBack'));
    ok('9. the step is read out', (await page.textContent('#setupRoot .setupSay')).startsWith('Step 2 of 6'), await page.textContent('#setupRoot .setupSay'));
    await page.keyboard.press('Escape');
    ok('9. Esc goes back a step', (await pill(page)).trim() === '1 / 6');
    await next(page);
    await page.click('#setupRoot .setupBack');
    ok('9. Back goes back a step', (await pill(page)).trim() === '1 / 6');
    ok('9. every choice is a labelled radio', await page.evaluate(() => [...document.querySelectorAll('#setupRoot input[type="radio"]')].every((i) => i.closest('label').textContent.trim().length > 0) && !!document.querySelector('#setupRoot [role="radiogroup"]') && document.getElementById('setupRoot').getAttribute('aria-modal') === 'true'));
    await context.close();
  }

  // ---- 10. someone who's used the app ----
  {
    const { context, page, errors } = await site(browser, { who: 'used' });
    await page.waitForSelector('#setupRoot', { timeout: 10000 });
    const was = await keys(page);
    await toStep(page, 3);
    const rows = await page.$$eval('#setupRoot input[name="setupAmount"] + .setupRowText strong', (els) => els.map((e) => e.textContent.trim()));
    ok('10. Keep my setup, first, then the three', rows.join() === 'Keep my setup,Simple (Lite),Normal,Advanced Super App', rows.join());
    ok('10. Keep my setup picked', await page.evaluate(() => document.querySelector('input[name="setupAmount"]:checked').value === 'keep'));
    for (let i = 0; i < 8 && await page.$('#setupRoot'); i++) await next(page);
    const now = await keys(page);
    const skip = (o) => Object.fromEntries(Object.entries(o).filter(([k]) => !['sgbus_setup', 'sgbus_first_run', 'sgbus.colorTheme', 'sgbus.mode', 'sgbus_lang_words'].includes(k)));
    ok('10. Next to the end changes nothing', JSON.stringify(skip(was)) === JSON.stringify(skip(now)) && now.sgbus_setup === 'done', JSON.stringify([skip(was), skip(now)]));
    ok('10. everything still on', await page.evaluate(() => Coins.pops() === true && !MainScreen.hidden().length));
    ok('13. no page errors (used)', errors.length === 0, errors.join(' | '));
    await context.close();
  }

  // ---- 11. not over a link ----
  {
    const { context, page, errors } = await site(browser, { hash: '#nav' });
    await page.waitForTimeout(2500);
    ok('11. over a link: not shown, still to ask', !(await page.$('#setupRoot')) && await page.evaluate(() => localStorage.getItem('sgbus_first_run') === 'ask' && localStorage.getItem('sgbus_setup') === 'new'));
    await page.goto(`${ORIGIN}/`);
    await page.waitForSelector('#setupRoot', { timeout: 10000 });
    ok('11. the next open that it can: shown', true);
    ok('13. no page errors (link)', errors.length === 0, errors.join(' | '));
    await context.close();
  }
  {
    const { context, page } = await site(browser, { who: 'used' });
    await page.waitForSelector('#setupRoot');
    await page.click('#setupRoot .setupSkip');
    await page.evaluate(() => { localStorage.setItem('sgbus_setup', 'used'); localStorage.setItem('sgbus_first_run', 'ask'); });
    await page.evaluate(() => { window.Trip.active = () => true; });
    ok('11. during a trip: not asked', await page.evaluate(() => FirstRun.pending() === false || FirstRun.ask(() => {}) === false));
    await context.close();
  }

  // ---- 12. Settings, Set up the app again ----
  {
    // A day the IKEA colours are offered (js/gta6.js), so their window is waiting for a quiet moment.
    const { context, page, errors } = await site(browser, { who: 'done', at: new Date('2026-12-20T12:00:00+08:00') });
    await page.waitForTimeout(1500);
    ok('12. done before: not shown', !(await page.$('#setupRoot')));
    await page.click('#settingsBtn');
    await page.click('[data-settings-open="help"]');
    ok('12. Help and extras has Set up the app again, with its note', (await page.textContent('#settingsSetup')).includes('Set up the app again') && await page.evaluate(() => document.querySelector('[data-i18n="setup.againNote"]').textContent.startsWith('Language, theme')));
    await page.click('#settingsSetup');
    await page.waitForSelector('#setupRoot');
    ok('12. opens at step 1, 1 / 6', (await pill(page)).trim() === '1 / 6' && (await title(page)) === 'App language');
    await page.waitForTimeout(4000); // past js/gta6.js's WAIT_MS and a TRY_MS
    ok('12. no window opens over it', await page.evaluate(() => document.getElementById('ikeaModal').classList.contains('hidden') && !document.body.classList.contains('modal-open')));
    await toStep(page, 3);
    ok('12. Keep my setup picked', await page.evaluate(() => document.querySelector('input[name="setupAmount"]:checked').value === 'keep'));
    await page.click('#setupRoot .setupSkip');
    ok('12. Skip ends it', await gone(page));
    ok('13. no page errors (again)', errors.length === 0, errors.join(' | '));
    await context.close();
  }

  // ---- a wide window: a centred column ----
  {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' });
    await context.route(`${ORIGIN}/**`, async (route) => {
      const url = new URL(route.request().url());
      if (url.pathname.startsWith('/api/')) return route.fulfill({ status: 404, body: '{}' });
      const file = path.join(SITE, url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname));
      if (!file.startsWith(SITE) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return route.fulfill({ status: 404, body: '' });
      return route.fulfill({ status: 200, contentType: TYPES[path.extname(file)] || 'application/octet-stream', body: fs.readFileSync(file) });
    });
    await context.route(/^(?!https:\/\/sgbus\.test\/)/, (route) => route.fulfill({ status: 404, body: '' }));
    const page = await context.newPage();
    await page.goto(`${ORIGIN}/`);
    await page.waitForSelector('#setupRoot', { timeout: 10000 });
    const w = await page.evaluate(() => document.querySelector('.setupCol').getBoundingClientRect().width);
    ok('wide: a column about 560 wide', w <= 560 && w > 500, String(w));
    await context.close();
  }

  await browser.close();
  console.log(fails ? `${fails} failed` : 'all passed');
  process.exit(fails ? 1 : 0);
})().catch((err) => { console.error(err); process.exit(1); });
