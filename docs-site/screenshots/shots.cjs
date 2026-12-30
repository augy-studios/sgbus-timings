// The guide's screenshots, at 3x, from this checkout's main-site with live data: start
// serve.cjs first (or set ROUTED=1, and the page is served through Playwright's own routing,
// /api/* from the live site, with no server to start), then from docs-site/, `node screenshots/shots.cjs [group ...]` (every group
// without any). Then `python3 screenshots/sizes.py <names>` to set their sizes in the pages.
// Take the ones with live timings (*-live, install-tour) in the day, while buses run.
// Needs Playwright (npm i -g playwright, or Chromium where Playwright finds it). CHROME=<path
// to chrome.exe> uses an installed Chrome instead of Playwright's own.
//
// The app-* groups show the page as the Android app has it (2.1.0's reminders, Offline
// Sharing, the search box's mic and camera): `app: true` stands a fake window.Capacitor in for
// the app, answering as the app would (APP_ANSWERS), so the page draws what it does there.
//
// STILL=1 takes any group still: the page's clock stopped at STILL_AT, and each stop's bus
// timings made up (stillArrivals) for the buses its routes have running then, so a shot comes
// out the same whenever it's taken. The groups after "help desk #13" are always taken still, as
// are 2.3.0's: coins, colours, shuttles, nav-shuttle and shuttle-setting, past-trips, and the
// secret pages': eggs, secrets, material and console. 2 November 2026's (coins-switch, feats-new, bug-pictures, trip-ccl) need no live data at all. 3 November 2026's (nav-exits,
// nav-save-stop, bug-whole) are always still too.
const path = require('path');
let chromium;
try { ({ chromium } = require('playwright')); } catch { ({ chromium } = require(path.join(require('child_process').execSync('npm root -g').toString().trim(), 'playwright'))); }
const OUT = path.resolve(__dirname, '../public/screenshots/web') + '/';
const SITE = `http://127.0.0.1:${Number(process.env.PORT) || 8766}/`;
// ROUTED=1: what serve.cjs does, done by each page's routing instead (served()).
const ROUTED = !!process.env.ROUTED;
const LIVE = 'https://sgbus.uwuapps.org/';
const ROOT = path.resolve(__dirname, '../../main-site');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.ico': 'image/x-icon', '.svg': 'image/svg+xml', '.webp': 'image/webp' };
async function served(route) {
  const url = new URL(route.request().url());
  if (url.pathname.startsWith('/api/')) {
    try {
      const r = await fetch(LIVE + url.pathname.slice(1) + url.search, { method: route.request().method(), body: route.request().postDataBuffer() || undefined, headers: { 'content-type': route.request().headers()['content-type'] || 'application/json' } });
      return route.fulfill({ status: r.status, contentType: r.headers.get('content-type') || 'application/json', body: Buffer.from(await r.arrayBuffer()) });
    } catch (e) {
      return route.fulfill({ status: 502, body: String(e) });
    }
  }
  const fs = require('fs');
  const file = url.pathname === '/' ? path.join(ROOT, 'index.html') : path.join(ROOT, decodeURIComponent(url.pathname));
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return route.fulfill({ status: 404, body: '' });
  route.fulfill({ status: 200, contentType: TYPES[path.extname(file)] || 'application/octet-stream', headers: { 'cache-control': 'no-store' }, body: fs.readFileSync(file) });
}
const only = process.argv.slice(2);
const want = (n) => !only.length || only.includes(n);

const P = {
  bedokMall: { label: 'Bedok Mall', lat: 1.324736, lng: 103.929256 },
  raffles: { label: 'One Raffles Place', lat: 1.284350, lng: 103.851073 },
  botanic: { label: 'Botanic Gardens station', lat: 1.322559, lng: 103.815747 },
  changi: { label: 'Changi Airport', lat: 1.357338, lng: 103.988565 },
  punggol: { label: 'Punggol Coast Mall', lat: 1.414553, lng: 103.908235 },
};
// The moment a still shot is taken: a Friday morning in an NUS term.
const STILL_AT = new Date('2026-10-30T08:30:00+08:00');
const enc = (p) => `${p.lat.toFixed(5)},${p.lng.toFixed(5)}~${encodeURIComponent(p.label)}`;
const navHash = (a, b, when = '') => `#nav/${a === 'here' ? 'here' : enc(a)}/${enc(b)}${when}`;

const STATE = {
  sgbus_name: 'Sam',
  sgbus_hold_hint: '1',
  // Not the tour of the basics over every shot (main-site/js/tour.js), only where it's the subject.
  sgbus_tour: 'done',
  // Nor the window for trips from before uwuCoins (main-site/js/retrofit.js), but in past-trips.
  sgbus_retrofit: JSON.stringify({ at: 0, trips: 0, coins: 0, feats: [] }),
  // Nor the reminder to share your trip stats (main-site/js/share-tip.js).
  sgbus_share_tip: '1',
  // Nor the first-run window (main-site/js/first-run.js), asked again when there are no trips.
  sgbus_first_run: 'done',
  sgbus_first_run_again: '1',
  // Nor setup's pages (main-site/js/setup.js), except in the setup group.
  sgbus_setup: 'done',
  // Nor each page's own the first time it opens.
  sgbus_tours: JSON.stringify(['timings', 'favs', 'nav', 'alerts', 'trips', 'places', 'explorer', 'terminal']),
  sgbus_favs_v2: JSON.stringify([{ code: '84009', name: 'Bedok Int' }, { code: '75009', name: 'Tampines Int' }]),
  sgbus_fav_buses: JSON.stringify(['60', '14']),
  sgbus_fav_routes: JSON.stringify([{ start: '84009', startName: 'Bedok Int', end: '66009', endName: 'Serangoon Int' }]),
  sgbus_fav_navs: JSON.stringify([
    { from: P.bedokMall, to: P.changi },
  ]),
  sgbus_home: JSON.stringify(P.bedokMall),
  sgbus_work: JSON.stringify(P.raffles),
  sgbus_places: JSON.stringify([
    { id: 'gym', name: 'Gym', label: 'Our Tampines Hub', lat: 1.353134, lng: 103.940408 },
    { id: 'mum', name: "Mum's", label: 'Blk 101 Simei Street 1', lat: 1.340850, lng: 103.951434 },
  ]),
};

// What the fake Android app (see the top) says to the page, by plugin and method; anything else
// answers {}. "never" stays waiting, as the app does for a sticker or a card.
const APP_FEATURES = ['calendar', 'update', 'checkupdate', 'trip', 'pace', 'notify', 'board', 'share', 'shareto', 'sharetap', 'sharenearby',
  'widget', 'places', 'flag', 'torch', 'earphones', 'battery', 'lastbus', 'leavetime', 'nearstops', 'onabus', 'scan', 'sticker', 'listen', 'pip', 'card', 'cardtap', 'routines'];
const APP_ANSWERS = {
  'SgBus.info': { version: '2.1.0', versionCode: 13, android: 35, features: APP_FEATURES },
  'OfflineShare.status': { nfc: 'on', tap: true, nearby: true, allowed: true },
  'OfflineShare.write': 'never',
  'Reminders.status': {
    nearStops: ['84009'], lastBus: [{ code: '84009', service: '14' }], leaveTime: true, onABus: false, routines: 2,
    background: true, notifications: true, calendar: true, activity: true,
  },
};
// Run in the page: a window.Capacitor that answers as above, and finds a phone nearby when
// Offline Sharing looks for one.
function fakeApp(answers) {
  const listeners = {};
  const emit = (plugin, event, data) => (listeners[`${plugin}.${event}`] || []).forEach((fn) => fn(data));
  window.Capacitor = {
    getPlatform: () => 'android',
    nativePromise(plugin, method) {
      if (plugin === 'OfflineShare' && method === 'find') setTimeout(() => emit('OfflineShare', 'found', { id: 'p1', name: 'Alex' }), 300);
      const a = answers[`${plugin}.${method}`];
      return a === 'never' ? new Promise(() => {}) : Promise.resolve(a ?? {});
    },
    addListener(plugin, event, fn) {
      (listeners[`${plugin}.${event}`] ||= []).push(fn);
      return { remove() {} };
    },
  };
}

// Made-up timings for STILL (see the top), from the real stops and routes: each bus that calls at
// the stop and runs at STILL_AT on a weekday, due in a few minutes picked by its number, and on
// the road the stops before it that far back, so its distance shows as it does live.
// Fetched once however many stops ask at the same time, and again a few times over: the live site
// answers some of these with an HTML page rather than the route list while the page fetches its own.
let NET = null;
async function liveJson(api, tries = 4) {
  for (let i = 1; ; i++) {
    const r = await fetch(`${ROUTED ? LIVE : SITE}api/${api}`);
    const text = await r.text();
    try { return JSON.parse(text); } catch {
      if (i >= tries) throw new Error(`/api/${api} answered ${r.status} ${text.slice(0, 80)}`);
      await new Promise((ok) => setTimeout(ok, 1500 * i));
    }
  }
}
function stillNet() {
  NET ??= Promise.all(['bus-stops', 'bus-routes'].map((a) => liveJson(a)))
    .then(([stops, routes]) => ({ at: Object.fromEntries(stops.map((x) => [x.c, [x.la, x.lo]])), runs: routes.runs || {}, ops: routes.services || {} }))
    .catch((e) => { NET = null; throw e; });
  return NET;
}
async function stillArrivals(stop) {
  const { at, runs, ops } = await stillNet();
  const now = STILL_AT.toLocaleTimeString('en-GB', { timeZone: 'Asia/Singapore', hour: '2-digit', minute: '2-digit' }).replace(':', '');
  const services = [];
  for (const [no, dirs] of Object.entries(runs)) {
    for (const run of Object.values(dirs)) {
      const i = run.stops.indexOf(stop);
      if (i === -1 || (i === run.stops.length - 1 && run.stops.length > 1 && run.stops[0] !== stop)) continue;
      const t = run.times?.[i] || '';
      const [first, last] = [t.slice(0, 4), t.slice(4, 8)];
      if (!first || (first <= last ? now < first || now > last : now < first && now > last)) continue;
      const h = [...no].reduce((a, c) => a * 31 + c.charCodeAt(0), 7);
      const m1 = (h % 13) + (h % 5 === 0 ? 0 : 1);
      const mins = [m1, m1 + 8 + (h % 6), m1 + 17 + (h % 9)];
      // From where it starts, a bus not out yet is timed by the timetable, with no position: as
      // LTA has it.
      const bus = (m, k) => {
        const back = i - Math.max(1, Math.round(m / 1.8));
        const [lat, lng] = (back >= 0 && at[run.stops[back]]) || [null, null];
        return { eta_ms: m * 60000, load: ['SEA', 'SEA', 'SDA'][(h + k) % 3], wheelchair: true, deck: (h + k) % 3 ? 'Double' : 'Single', lat, lng, rough: back < 0, origin: run.stops[0], dest: run.stops[run.stops.length - 1], visit: 1 };
      };
      services.push({ serviceNo: no, operator: ops[no]?.op || 'SBST', next: bus(mins[0], 0), next2: bus(mins[1], 1), next3: bus(mins[2], 2) });
      break;
    }
  }
  return { busStopCode: stop, services };
}

// `ua`: a browser to be, such as Chrome on Android for the app's download bar. `still`: see the
// top. `mapHook`: the live map's MapLibre map kept as window.__map, to move by hand. `answers`:
// what the fake app says, APP_ANSWERS unless given.
async function open(browser, { width = 1000, height = 1200, hash = '', extra = {}, geo = null, touch = false, app = false, answers = APP_ANSWERS, ua = null, still = !!process.env.STILL, mapHook = false } = {}) {
  const ctx = await browser.newContext({
    viewport: { width, height }, deviceScaleFactor: 3, isMobile: touch, hasTouch: touch, colorScheme: 'light', locale: 'en-SG', timezoneId: 'Asia/Singapore',
    ...(ua && { userAgent: ua }),
    ...(geo && { geolocation: geo, permissions: ['geolocation'] }),
  });
  if (ROUTED) await ctx.route(`${SITE}**`, served);
  // Nothing from outside but the fonts and the live map's tiles.
  await ctx.route(/^(?!http:\/\/127\.0\.0\.1|https:\/\/fonts\.(googleapis|gstatic)\.com|https:\/\/tiles?\.(openfreemap|openstreetmap)\.org)/, (r) => r.abort());
  // A share card makes a short link: a made-up one here, not a real one on the live site.
  await ctx.route(/\/api\/share$/, (r) => (r.request().method() === 'POST'
    ? r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ id: 'k3v9q2x7ma', path: '/go/k3v9q2x7ma' }) })
    : r.continue()));
  if (still) {
    await ctx.clock.setFixedTime(STILL_AT);
    await ctx.route(/\/api\/bus-arrivals\?/, async (r) => {
      const q = new URL(r.request().url()).searchParams;
      const a = await stillArrivals(q.get('stop'));
      if (q.get('service')) a.services = a.services.filter((x) => x.serviceNo === q.get('service'));
      r.fulfill({ contentType: 'application/json', body: JSON.stringify(a) });
    });
  }
  if (mapHook) {
    await ctx.addInitScript(() => {
      let ml;
      Object.defineProperty(window, 'maplibregl', {
        configurable: true,
        get: () => ml,
        set(v) {
          ml = v;
          const on = v.Map.prototype.on;
          v.Map.prototype.on = function (...a) { window.__map = this; return on.apply(this, a); };
        },
      });
    });
  }
  if (app) await ctx.addInitScript(fakeApp, answers);
  await ctx.addInitScript((s) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    // A key given as null is left out, for what STATE puts in.
    for (const [k, v] of Object.entries(s)) if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v);
  }, { ...STATE, ...extra });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('pageerror', e.message));
  await page.goto(SITE + hash);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(1500);
  return { ctx, page };
}

const blur = (page) => page.evaluate(() => document.activeElement?.blur());
// Settings, open on one of its groups (`you`, `pages`, `trips`, `navigate`, `help`, `sync`).
async function settingsGroup(page, id) {
  await page.click('#settingsBtn');
  await page.waitForTimeout(400);
  await page.click(`#settingsGroups [data-settings-open="${id}"]`);
  await page.waitForTimeout(500);
}
async function idle(page, sel, ms = 25000) {
  // Until the panel's body stops saying it's working.
  await page.waitForFunction((s) => {
    const el = document.querySelector(s);
    return el && !/Finding|Looking|Planning|Loading|Working/i.test(el.textContent) && el.textContent.trim().length > 20;
  }, sel, { timeout: ms }).catch(() => console.log('still busy:', sel));
  await page.waitForTimeout(1200);
}
// The card from its top down to the bottom of `to`.
async function cardDown(page, card, to, name, pad = 16) {
  const c = await page.locator(card).boundingBox();
  const t = await page.locator(to).boundingBox();
  await page.screenshot({ path: OUT + name, clip: { x: c.x, y: c.y, width: c.width, height: t.y + t.height + pad - c.y } });
  console.log('wrote', name, Math.round(c.width), Math.round(t.y + t.height + pad - c.y));
}
async function el(page, sel, name) {
  const b = await page.locator(sel).first().boundingBox();
  await page.locator(sel).first().screenshot({ path: OUT + name });
  console.log('wrote', name, Math.round(b.width), Math.round(b.height));
}

// Each command run in `page` as the console would, and what came of it: its logs (gathered in
// `logs`), then its value.
async function typeAll(page, logs, cmds) {
  const out = [];
  for (const cmd of cmds) {
    logs.length = 0;
    const v = await page.evaluate(async (c) => {
      const r = (0, eval)(c);
      if (r && typeof r.then === 'function') return { p: 1, v: await r };
      return r === undefined ? { u: 1 } : { v: r };
    }, cmd);
    await page.waitForTimeout(200);
    out.push({ cmd, logs: [...logs], value: v.u ? undefined : v.v, promise: !!v.p });
    await page.evaluate(() => { window.Confetti?.stop?.(); document.querySelectorAll('.modal-backdrop:not(.hidden):not(.docked)').forEach((m) => window.closeModal(m.id)); });
    await page.waitForTimeout(300);
  }
  return out;
}

// Each command run as the console would (typed), drawn as Chrome's console is, one picture
// per name in `shots`.
async function drawConsole(browser, shots) {
  // Drawn as Chrome's console, dark: a > before what's typed, its logs, then <· and its value.
  const draw = await browser.newPage({ viewport: { width: 900, height: 600 }, deviceScaleFactor: 3 });
  const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
  // A value as Chrome shows it: a string quoted, a promise with what it came to.
  const value = (v) => (v === undefined ? '<span class="undef">undefined</span>' : typeof v === 'string' ? `<span class="str">'${esc(v)}'</span>` : `<span class="num">${esc(JSON.stringify(v))}</span>`);
  const shown = (r) => (r.promise ? `<span>Promise {<span class="undef">&lt;fulfilled&gt;</span>: ${value(r.value)}}</span>` : value(r.value));
  for (const [name, runs] of Object.entries(shots)) {
    const rows = runs.map((r) => `<div class="row in"><span class="mark">&gt;</span><span class="code">${esc(r.cmd)}</span></div>` +
      r.logs.map((l) => `<div class="row log"><span class="mark"></span><span>${esc(l)}</span></div>`).join('') +
      `<div class="row out"><span class="mark">&lt;&middot;</span>${shown(r)}</div>`).join('');
    await draw.setContent(`<!doctype html><meta charset="utf-8"><style>
      body { margin: 0; background: transparent; }
      .con { width: 720px; border-radius: 12px; overflow: hidden; background: #282828; color: #e3e3e3; font: 13px/1.5 Consolas, 'Cascadia Mono', ConsolasLike, 'DejaVu Sans Mono', monospace; }
      .tabs { display: flex; gap: 18px; padding: 8px 14px; background: #3c3c3c; color: #9aa0a6; font: 12px system-ui, sans-serif; }
      .tabs b { color: #a8c7fa; font-weight: 500; border-bottom: 2px solid #a8c7fa; padding-bottom: 6px; margin-bottom: -8px; }
      .row { display: flex; gap: 10px; padding: 4px 14px; border-bottom: 1px solid #3a3a3a; white-space: pre-wrap; word-break: break-word; }
      .mark { flex: 0 0 18px; color: #9aa0a6; }
      .in .mark { color: #a8c7fa; }
      .code { color: #e3e3e3; }
      .str { color: #f28b82; }
      .num { color: #b3a1f9; }
      .undef { color: #9aa0a6; }
      .prompt { padding: 6px 14px 10px; color: #a8c7fa; }
    </style><div class="con"><div class="tabs"><span>Elements</span><b>Console</b><span>Sources</span><span>Network</span></div>${rows}<div class="prompt">&gt;</div></div>`);
    // Without Consolas (Linux, macOS): Inconsolata, made after it, sized to its width (0.55em
    // to Inconsolata's 0.5), so the lines wrap where they do on Windows. Where Consolas is, it's
    // first in .con's fonts, so it's still the one used.
    await draw.evaluate(async () => {
      try {
        const css = await (await fetch('https://fonts.googleapis.com/css2?family=Inconsolata:wght@400')).text();
        const style = document.createElement('style');
        style.textContent = css.replace(/font-family: 'Inconsolata';/g, "font-family: 'ConsolasLike'; size-adjust: 110%;");
        document.head.appendChild(style);
        await document.fonts.load("13px ConsolasLike", 'simulate');
      } catch { /* the next in the list */ }
      await document.fonts.ready;
    });
    await draw.locator('.con').screenshot({ path: OUT + name, omitBackground: true });
    const b = await draw.locator('.con').boundingBox();
    console.log('wrote', name, Math.round(b.width), Math.round(b.height));
  }
  await draw.close();
}

(async () => {
  // WebGL in software, for the live map's MapLibre without a GPU.
  const args = ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'];
  const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME, args } : { args });
  const R = '#plannerSection .card';
  const N = '#navSection .card';

  if (want('install-tour')) {
    const { ctx, page } = await open(browser, { width: 1000, height: 800, hash: '#84009' });
    await page.waitForSelector('#services .svc', { timeout: 20000 }).catch(() => {});
    await page.waitForTimeout(1500);
    await page.evaluate(() => scrollTo(0, 0));
    await page.screenshot({ path: OUT + 'install-tour.png' });
    console.log('wrote install-tour.png 1000 800');
    await ctx.close();
  }
  if (want('route-live')) {
    let { ctx, page } = await open(browser, { hash: '#route/84009/66009' });
    await idle(page, '#plannerBody');
    await blur(page);
    await el(page, R, 'route-planner-journeys.png');
    await page.click('#plannerBody [data-journey="0"]');
    await idle(page, '#plannerBody');
    await page.waitForTimeout(2500);
    await el(page, R, 'route-planner-journey.png');
    await ctx.close();

    ({ ctx, page } = await open(browser, { hash: '#route/84009/75009' }));
    await idle(page, '#plannerBody');
    await blur(page);
    await el(page, R, 'route-planner-direct.png');
    await ctx.close();

    ({ ctx, page } = await open(browser, { hash: '#route/84631/66009' }));
    await idle(page, '#plannerBody');
    await blur(page);
    await cardDown(page, R, '#plannerBody .sideHint', 'route-planner-wrong-side.png');
    await ctx.close();
  }
  if (want('route')) {
    let { ctx, page } = await open(browser, { hash: '#route/84009/66009' });
    await page.waitForTimeout(1000);
    await blur(page);
    await cardDown(page, R, '#plannerSection .plannerFields', 'route-planner-ends.png');
    await el(page, '#plannerSection .cardHeader', 'route-planner-save.png');
    await ctx.close();

    ({ ctx, page } = await open(browser, { hash: '#route/84009/-' }));
    await page.waitForTimeout(1000);
    await page.click('#routeEnd');
    await page.keyboard.type('tampines', { delay: 60 });
    await page.waitForSelector('#routeEndAc:not([hidden])');
    await page.waitForTimeout(2000);
    await cardDown(page, R, '#routeEndAc', 'route-planner-direct-suggest.png', 8);
    await ctx.close();
  }
  if (want('nav')) {
    let { ctx, page } = await open(browser, { hash: navHash(P.bedokMall, P.raffles) });
    await page.waitForTimeout(800);
    await blur(page);
    await cardDown(page, N, '#navSection .navFields', 'nav-home-work.png');
    await ctx.close();

    ({ ctx, page } = await open(browser, { hash: '#nav' }));
    await page.click('#navFrom');
    await page.keyboard.type('Bedok Mall', { delay: 60 });
    await page.waitForSelector('#navFromAc:not([hidden]) [data-place]', { timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(2500);
    await cardDown(page, N, '#navFromAc', 'nav-set-suggest.png', 8);
    await ctx.close();
  }
  if (want('nav-live')) {
    let { ctx, page } = await open(browser, { hash: navHash(P.bedokMall, P.botanic), extra: { sgbus_fav_navs: JSON.stringify([{ from: P.bedokMall, to: P.botanic }, { from: P.bedokMall, to: P.changi }]) } });
    await idle(page, '#navBody', 40000);
    await blur(page);
    await el(page, N, 'nav-ways.png');
    await el(page, '#navSection .cardHeader', 'nav-save.png');
    await page.locator('#navBody [data-nav-option]').first().click();
    await page.waitForTimeout(4000);
    await el(page, N, 'nav-open.png');
    await ctx.close();
  }
  // Which train door to stand at: a change of line, then the way out to a terminal or Jewel.
  if (want('nav-doors')) {
    // In the morning tomorrow, so there are trains whenever it's taken.
    const tomorrow = new Date(Date.now() + 86400000).toLocaleDateString('en-CA', { timeZone: 'Asia/Singapore' });
    const shoot = async (from, to, name, min) => {
      const { ctx, page } = await open(browser, { width: 420, height: 2600, hash: navHash(from, to, `/arrive/${tomorrow}T10:00`) });
      await idle(page, '#navBody', 40000);
      await blur(page);
      // The first way with door tips on its rides.
      const ways = page.locator('#navBody [data-nav-option]');
      for (let i = 0, n = await ways.count(); i < n; i++) {
        await ways.nth(i).click();
        await page.waitForSelector('#navBody .legDoors', { timeout: 8000 }).catch(() => {});
        if (await page.locator('#navBody .legDoors').count() >= min) break;
        await page.goBack().catch(() => {});
        await idle(page, '#navBody', 20000);
      }
      await page.waitForTimeout(1500);
      // Each panel opened, as they start folded to their heading (3 November 2026).
      const folded = page.locator('#navBody .legDoors:not([open]) > summary');
      for (let n = 0; n < 6 && (await folded.count()); n++) await folded.first().click();
      await page.waitForTimeout(400);
      // The train rides, from the first to the last with doors.
      const rides = page.locator('#navBody .stepLeg:has(.legDoors)');
      const a = await rides.first().boundingBox();
      const b = await rides.last().boundingBox();
      const c = await page.locator(N).boundingBox();
      await page.screenshot({ path: OUT + name, clip: { x: c.x, y: a.y - 10, width: c.width, height: b.y + b.height + 10 - (a.y - 10) } });
      console.log('wrote', name, Math.round(c.width), Math.round(b.y + b.height + 20 - a.y));
      await ctx.close();
    };
    // Off at Changi Airport, its escalators and lifts to the terminals and Jewel.
    await shoot({ label: 'Tanah Merah Stn', lat: 1.327262, lng: 103.946513 }, { label: 'Jewel Changi Airport', lat: 1.360365, lng: 103.989567 }, 'nav-doors.png', 1);
    // A change of line at MacPherson, then off at Serangoon.
    await shoot({ label: 'Bedok Reservoir Stn', lat: 1.336284, lng: 103.931887 }, { label: 'Serangoon Stn', lat: 1.349807, lng: 103.873771 }, 'nav-doors-change.png', 2);
    // Across the platform at Jurong East.
    await shoot({ label: 'Clementi Stn', lat: 1.3151, lng: 103.765231 }, { label: 'Bukit Batok Stn', lat: 1.349057, lng: 103.749591 }, 'nav-doors-across.png', 1);
  }
  // 3 November 2026: Navigate's walks to and from a station's nearest exit, and its doors panels
  // folded to their heading; a nav saved with its stop on the way, in Favourites. Planned with
  // this checkout's own router (the live site's has no exits yet) over the live stops and
  // routes; the doors are the live site's. Always still.
  const ownWays = async () => {
    const { pathToFileURL } = require('url');
    const fs = require('fs');
    const site = path.resolve(__dirname, '../../main-site');
    const core = (f) => import(pathToFileURL(path.join(site, 'js/nav-core', f)).href);
    const [{ buildGraph }, { planFor, planViaFor }, { joinWays }] = await Promise.all([core('network.js'), core('plan.js'), core('via.js')]);
    const j = (f) => JSON.parse(fs.readFileSync(path.join(site, f), 'utf8'));
    const [stops, routes] = await Promise.all(['bus-stops', 'bus-routes'].map((a) => liveJson(a)));
    const graph = buildGraph(j('data/rail.json'), stops, routes, { campus: { nus: j('data/campus/nus.json'), ntu: j('data/campus/ntu.json'), config: j('data/campus/config.json'), shuttles: j('data/campus/shuttles.json') } });
    const when = { mode: 'leave', ms: STILL_AT.getTime() };
    return (from, to, via = null) => {
      if (!via) return planFor(graph, from, to, when, null, {}).options;
      const { first, second, fits } = planViaFor(graph, from, via, to, when, null, {});
      return joinWays(first.options, second.options, via, { fits });
    };
  };
  const answerNav = (ctx, options, via = null) => ctx.route(/\/api\/nav\?/, (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ options, onemap: false, alerts: { lines: [] }, when: { mode: 'now', ms: STILL_AT.getTime() }, traffic: null, others: {}, ...(via && { via: { lat: via.lat, lng: via.lng } }) }) }));
  const HUB = { label: 'Our Tampines Hub', lat: 1.353134, lng: 103.940408 };
  const NEX = { label: 'NEX', lat: 1.350639, lng: 103.87219 };
  if (want('nav-exits')) {
    const ways = await ownWays();
    // The way by the Downtown and Circle lines, with its exits at both ends.
    const all = ways(HUB, NEX);
    const byTrain = all.filter((o) => o.legs.some((l) => l.mode === 'train') && o.legs[0]?.toExit && o.legs.at(-1)?.fromExit);
    const options = [...byTrain, ...all.filter((o) => !byTrain.includes(o))];
    const { ctx, page } = await open(browser, { width: 420, height: 2400, still: true });
    await answerNav(ctx, options);
    await page.evaluate((h) => { location.hash = h; }, `#nav/${enc(HUB)}/${enc(NEX)}`);
    await idle(page, '#navBody');
    await page.click('#navBody [data-nav-option="0"]');
    await page.waitForSelector('#navBody .legDoors', { timeout: 15000 }).catch(() => console.log('no doors'));
    await page.waitForTimeout(1200);
    await blur(page);
    await el(page, '#navBody .journeySteps', 'nav-exits.png');
    const ride = page.locator('#navBody .stepLeg:has(.legDoors)').first();
    await el(page, '#navBody .stepLeg:has(.legDoors) >> nth=0', 'nav-doors-folded.png');
    await ride.locator('summary').click();
    await page.waitForTimeout(500);
    await el(page, '#navBody .stepLeg:has(.legDoors) >> nth=0', 'nav-doors-unfolded.png');
    await ctx.close();
  }
  if (want('nav-save-stop')) {
    const ways = await ownWays();
    const gym = { label: 'Bedok Mall', lat: 1.324736, lng: 103.929256 };
    const options = ways(HUB, NEX, gym);
    const { ctx, page } = await open(browser, { width: 420, height: 1400, still: true, extra: { sgbus_fav_navs: JSON.stringify([{ from: P.bedokMall, to: P.changi }]) } });
    await answerNav(ctx, options, gym);
    await page.evaluate((h) => { location.hash = h; }, `#nav/${enc(HUB)}/${enc(NEX)}/via/${enc(gym)}`);
    await idle(page, '#navBody');
    await page.click('#navFavBtn');
    await page.waitForTimeout(500);
    await blur(page);
    await cardDown(page, N, '#navSection .navFields', 'nav-save-stop.png');
    await page.evaluate(() => closeNav());
    await page.click('#favsBtn');
    await page.waitForTimeout(700);
    await el(page, '#favsModal .modal', 'favourites-nav-stop.png');
    await ctx.close();
  }
  // A whole-page screenshot in Report a bug: Bedok Int's timings, longer than the screen, taken
  // top to bottom. Always still.
  if (want('bug-whole')) {
    const { ctx, page } = await open(browser, { width: 390, height: 844, touch: true, hash: '#84009', still: true });
    await page.waitForSelector('#services .svc', { timeout: 20000 }).catch(() => console.log('no timings'));
    await settingsGroup(page, 'help');
    await page.click('#settingsBug');
    await page.waitForTimeout(1500);
    await page.fill('#bugText', 'Bus 14 is missing from the list at Bedok Int.');
    await page.click('#bugScreenshot');
    await page.waitForFunction(() => document.querySelectorAll('#bugShots .bugShot').length === 1 || /Couldn't take/.test(document.getElementById('bugStatus').textContent), null, { timeout: 40000 });
    await blur(page);
    await page.waitForTimeout(400);
    await el(page, '#bugModal .modal', 'bug-report-whole.png');
    await ctx.close();
  }
  if (want('calendar-nav')) {
    const tomorrow = new Date(Date.now() + 86400000).toLocaleDateString('en-CA', { timeZone: 'Asia/Singapore' });
    const { ctx, page } = await open(browser, { width: 416, height: 1400, hash: navHash('here', P.punggol, `/arrive/${tomorrow}T19:00`), geo: { latitude: 1.324736, longitude: 103.929256, accuracy: 20 } });
    await idle(page, '#navBody', 40000);
    await blur(page);
    const c = await page.locator(N).boundingBox();
    await page.screenshot({ path: OUT + 'calendar-nav.png', clip: { x: c.x, y: c.y, width: c.width, height: Math.min(c.height, 560) } });
    console.log('wrote calendar-nav.png', Math.round(c.width), Math.round(Math.min(c.height, 560)));
    await ctx.close();
  }
  if (want('places-list')) {
    const { ctx, page } = await open(browser, { width: 416, height: 1000 });
    await page.click('#placesBtn');
    await page.waitForTimeout(500);
    await page.locator('#placesList [data-menu-toggle]').first().click();
    await page.waitForTimeout(600);
    await el(page, '#placesSection .card', 'places-list.png');
    await ctx.close();
  }
  if (want('favourites-save')) {
    const { ctx, page } = await open(browser, { width: 440, height: 900 });
    await page.click('#favsBtn');
    await page.waitForTimeout(600);
    await el(page, '#favsModal .modal', 'favourites-save.png');
    await ctx.close();
  }
  if (want('settings')) {
    const { ctx, page } = await open(browser, { width: 420, height: 3400, extra: { sgbus_birthday: '1998-04-23' } });
    await page.click('#settingsBtn');
    await page.waitForTimeout(500);
    await el(page, '#settingsModal .modal', 'settings-settings.png');
    await ctx.close();
  }
  if (want('tray')) {
    const { ctx, page } = await open(browser, { width: 390, height: 844, touch: true });
    await el(page, '#trayButtons', 'trips-tray.png');
    const cdp = await ctx.newCDPSession(page);
    const box = await page.locator('#navBtn').boundingBox();
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: box.x + box.width / 2, y: box.y + box.height / 2 }] });
    await page.waitForTimeout(800);
    const tip = await page.locator('.holdTip').boundingBox();
    await page.screenshot({ path: OUT + 'tray-hold.png', clip: { x: tip.x - 12, y: box.y - 64, width: 390 - (tip.x - 12), height: box.height + 128 } });
    console.log('wrote tray-hold.png');
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await ctx.close();
  }
  if (want('tabs')) {
    const { ctx, page } = await open(browser, { width: 420, height: 1000, extra: { sgbus_nav_mode: 'all' } });
    await page.click('#navBtn');
    await page.waitForTimeout(500);
    await blur(page);
    await el(page, N, 'nav-tabs.png');
    await page.click('#navSection [data-nav-mode="bus"]');
    await page.waitForTimeout(500);
    await blur(page);
    await el(page, R, 'route-planner-tab.png');
    await ctx.close();
  }
  if (want('birthday')) {
    // Today in Singapore, where the page's clock is.
    const today = (process.env.STILL ? STILL_AT : new Date()).toLocaleDateString('en-CA', { timeZone: 'Asia/Singapore' }).slice(5);
    const { ctx, page } = await open(browser, { width: 390, height: 844, extra: { sgbus_birthday: `1998-${today}`, sgbus_name: 'Samantha Tan Wei Ling' } });
    await page.waitForTimeout(300);
    await page.screenshot({ path: OUT + 'settings-birthday.png', clip: { x: 0, y: 0, width: 390, height: 300 } });
    console.log('wrote settings-birthday.png');
    await ctx.close();
  }
  // ---- 2.1.0 ----
  // A stop's buttons and "Will I make it?", from about 500 m away. Live timings.
  if (want('stop-live')) {
    const { ctx, page } = await open(browser, {
      width: 420, height: 1400, hash: '#84009', geo: { latitude: 1.3285, longitude: 103.9335, accuracy: 20 },
      extra: { sgbus_makeit: 'on' },
    });
    await page.waitForSelector('#services .svc', { timeout: 20000 }).catch(() => {});
    await page.waitForFunction(() => /walk from you/.test(document.querySelector('#makeIt')?.textContent || ''), null, { timeout: 15000 }).catch(() => console.log('no walk line'));
    await page.waitForTimeout(800);
    await cardDown(page, '#resultCard', '#services .svc:nth-of-type(2)', 'timings-make-it.png');
    // The flag-down screen, for the first bus there.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator('#services [data-flag]').first().click();
    await page.waitForTimeout(800);
    await page.screenshot({ path: OUT + 'timings-flag.png' });
    console.log('wrote timings-flag.png 390 844');
    await ctx.close();
  }
  if (want('board-live')) {
    const { ctx, page } = await open(browser, { width: 1000, height: 600, hash: '#board/84009' });
    await page.waitForSelector('#boardRows .boardRow', { timeout: 20000 }).catch(() => {});
    await page.waitForTimeout(1500);
    await page.screenshot({ path: OUT + 'timings-board.png' });
    console.log('wrote timings-board.png 1000 600');
    await ctx.close();
  }
  if (want('app-search')) {
    const { ctx, page } = await open(browser, { width: 420, height: 600, app: true });
    await blur(page);
    await el(page, '.searchWrap', 'search-voice-scan.png');
    await ctx.close();
  }
  const lastBusExtra = {
    sgbus_lastbus: JSON.stringify([
      { code: '84009', name: 'Bedok Int', service: '14', wd: '2330', sat: '2330', sun: '2330' },
      { code: '75009', name: 'Tampines Int', service: '10', wd: '2315', sat: '2315', sun: '2315' },
    ]),
    sgbus_nearstops: JSON.stringify(['84009']),
  };
  if (want('app-reminders')) {
    const { ctx, page } = await open(browser, { width: 420, height: 2600, app: true, extra: lastBusExtra });
    await page.click('#settingsBtn');
    await page.waitForTimeout(1200);
    await el(page, '#remindersSettings', 'android-reminders.png');
    await page.click('#nearStopsBtn');
    await page.waitForTimeout(800);
    await el(page, '#nearStopsModal .modal', 'android-near-stops.png');
    await ctx.close();
  }
  // The bell by a bus's last bus at a stop. Live timings.
  if (want('app-lastbus-live')) {
    const { ctx, page } = await open(browser, { width: 420, height: 1400, hash: '#84009', app: true, extra: lastBusExtra });
    await page.waitForSelector('#services .lastBusBell.on', { timeout: 30000 }).catch(() => console.log('no bell'));
    await page.waitForTimeout(800);
    await el(page, '#services .svc:has(.lastBusBell.on)', 'android-last-bus.png');
    await ctx.close();
  }
  if (want('app-share')) {
    let { ctx, page } = await open(browser, { width: 420, height: 1000, app: true });
    await page.evaluate((p) => Share.place(p), P.raffles);
    await page.waitForSelector('#shareTargets [data-share-to="offline"]:not([disabled])', { timeout: 10000 }).catch(() => {});
    await page.waitForTimeout(800);
    await el(page, '#shareTargets', 'android-share-targets.png');
    await page.click('#shareTargets [data-share-to="offline"]');
    await page.waitForSelector('#offlineBody [data-offline-peer]', { timeout: 10000 }).catch(() => console.log('no phone found'));
    await page.waitForTimeout(800);
    await el(page, '#offlineModal .modal', 'android-offline-sharing.png');
    await ctx.close();

    ({ ctx, page } = await open(browser, { width: 420, height: 1000, app: true }));
    await page.click('#receiveBtn');
    await page.waitForTimeout(1200);
    await el(page, '#offlineModal .modal', 'android-receive.png');
    await page.evaluate(() => closeModal('offlineModal'));
    await page.evaluate(() => OfflineShare.sticker({ url: `${location.origin}/#84009`, title: 'Bedok Int (84009)' }));
    await page.waitForTimeout(1000);
    await el(page, '#offlineModal .modal', 'android-sticker.png');
    await ctx.close();
  }
  // ---- 2.2.2 ----
  // Navigate's ways to Johor Bahru and with Restricted areas on need this checkout's /api/nav
  // until it's deployed: serve it locally rather than passing it through to the live site.
  const T1 = { label: 'Changi Airport Ter 1', lat: 1.361057, lng: 103.990812 };
  const LARKIN = { label: 'Larkin Ter', lat: 1.495519, lng: 103.743071 };
  const BEDOK_STN = { label: 'Bedok Stn', lat: 1.32398, lng: 103.92998 };
  const AFC = { label: 'AirFreight Ter Bldg', lat: 1.37228, lng: 103.99465 };
  // A stop narrowed to a wildcard. Live timings.
  if (want('several-live')) {
    const { ctx, page } = await open(browser, { width: 1000, height: 1400, hash: '#84009,22*' });
    await page.waitForSelector('#services .svc', { timeout: 20000 }).catch(() => {});
    await page.waitForTimeout(1500);
    await cardDown(page, '#resultCard', '#services', 'search-several.png');
    await ctx.close();
  }
  // A bus going both ways and a loop passing twice, at S'goon Gdn Circus. Live timings.
  if (want('both-ways-live')) {
    const { ctx, page } = await open(browser, { width: 1000, height: 1400, hash: '#66271,136,73' });
    await page.waitForSelector('#services .svc', { timeout: 20000 }).catch(() => {});
    await page.waitForTimeout(1500);
    await cardDown(page, '#resultCard', '#services', 'reading-both-ways.png');
    await ctx.close();
  }
  if (want('restricted')) {
    let { ctx, page } = await open(browser, { width: 420, height: 2400 });
    await page.click('#settingsBtn');
    await page.waitForTimeout(500);
    await page.click('[data-restricted="on"]');
    await page.waitForTimeout(300);
    const a = await page.locator('#settingsModal .modal-section-label', { hasText: 'Restricted areas' }).boundingBox();
    const b = await page.locator('[data-restricted]').first().locator('xpath=../following-sibling::p[1]').boundingBox();
    const m = await page.locator('#settingsModal .modal').boundingBox();
    await page.screenshot({ path: OUT + 'settings-restricted.png', clip: { x: m.x, y: a.y - 12, width: m.width, height: b.y + b.height + 12 - (a.y - 12) } });
    console.log('wrote settings-restricted.png');
    await ctx.close();

    ({ ctx, page } = await open(browser, { hash: navHash(BEDOK_STN, AFC), extra: { sgbus_restricted: 'on' } }));
    await idle(page, '#navBody', 60000);
    await blur(page);
    await el(page, N, 'nav-restricted.png');
    await ctx.close();
  }
  if (want('johor')) {
    const { ctx, page } = await open(browser, { hash: navHash(T1, LARKIN) });
    await idle(page, '#navBody', 60000);
    await blur(page);
    await el(page, N, 'nav-johor.png');
    await ctx.close();
  }
  // Rides on to SAF Ferry Ter, across the road from the end, rather than off at Changi Beach CP 5.
  if (want('ride-nearer')) {
    const { ctx, page } = await open(browser, { hash: '#route/98101/95099' });
    await idle(page, '#plannerBody');
    await blur(page);
    await el(page, R, 'route-planner-ride-nearer.png');
    await ctx.close();
  }
  // Immigration time in Settings, and a journey across the Causeway with its crossing step.
  if (want('customs')) {
    let { ctx, page } = await open(browser, { width: 420, height: 2600 });
    await page.click('#settingsBtn');
    await page.waitForTimeout(500);
    const a = await page.locator('#settingsModal .modal-section-label', { hasText: 'Immigration time' }).boundingBox();
    const b = await page.locator('.customsPick').locator('xpath=following-sibling::p[1]').boundingBox();
    const m = await page.locator('#settingsModal .modal').boundingBox();
    await page.screenshot({ path: OUT + 'settings-customs.png', clip: { x: m.x, y: a.y - 12, width: m.width, height: b.y + b.height + 12 - (a.y - 12) } });
    console.log('wrote settings-customs.png');
    await ctx.close();

    ({ ctx, page } = await open(browser, { hash: '#route/84009/46239' }));
    await idle(page, '#plannerBody');
    await page.click('#plannerBody [data-journey="0"]');
    await idle(page, '#plannerBody');
    await page.waitForTimeout(2500);
    await blur(page);
    await el(page, R, 'route-planner-customs.png');
    await ctx.close();
  }
  // Close on the title's line, on a phone.
  if (want('phone-header')) {
    const { ctx, page } = await open(browser, { width: 390, height: 844, touch: true, hash: navHash(BEDOK_STN, AFC) });
    await page.waitForTimeout(1500);
    await el(page, '#navSection .cardHeader', 'nav-phone-header.png');
    await ctx.close();
  }
  if (want('app-routines')) {
    const { ctx, page } = await open(browser, {
      width: 420, height: 1600, app: true, extra: {
        sgbus_routines: JSON.stringify([
          { id: 'a1', code: '84009', name: 'Bedok Int', buses: ['14', '60'], time: '0745', days: [1, 2, 3, 4, 5] },
          { id: 'b2', code: '75009', name: 'Tampines Int', buses: [], time: '1830', days: [6, 7] },
        ]),
      },
    });
    await page.click('#routinesTrayBtn');
    await page.waitForTimeout(800);
    await page.locator('#routineList [data-routine-edit="0"]').click();
    await page.waitForTimeout(600);
    await el(page, '#routineModal .modal', 'android-routines-edit.png');
    await ctx.close();
  }
  // The Android app offered in Chrome on Android.
  if (want('app-offer')) {
    const { ctx, page } = await open(browser, {
      width: 412, height: 900, touch: true, extra: { sgbus_gta6_offer: '1', sgbus_ikea_offer: '1' },
      ua:'Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Mobile Safari/537.36',
    });
    await page.waitForSelector('.app-update-notice', { timeout: 15000 }).catch(() => console.log('no bar'));
    await page.waitForTimeout(500);
    await el(page, '.app-update-notice', 'android-app-offer.png');
    await ctx.close();
  }
  // Settings' Custom home, and Navigate on show with the pages at the top of the Edge Tray
  // (main-site/js/main-screen.js).
  if (want('main-screen')) {
    let { ctx, page } = await open(browser, { width: 420, height: 3000, extra: {} });
    await settingsGroup(page, 'pages');
    const a = await page.locator('#settingsModal .modal-section-label', { hasText: 'Custom home' }).boundingBox();
    const b = await page.locator('#homePick').locator('xpath=following-sibling::p[1]').boundingBox();
    const m = await page.locator('#settingsModal .modal').boundingBox();
    await page.screenshot({ path: OUT + 'settings-main-screen.png', clip: { x: m.x, y: a.y - 12, width: m.width, height: b.y + b.height + 12 - (a.y - 12) } });
    console.log('wrote settings-main-screen.png');
    await ctx.close();

    ({ ctx, page } = await open(browser, { width: 390, height: 844, touch: true, extra: {} }));
    await page.click('[data-part="nav"]');
    await page.waitForTimeout(800);
    await blur(page);
    await page.screenshot({ path: OUT + 'main-screen-tabs.png' });
    console.log('wrote main-screen-tabs.png 390 844');
    await ctx.close();
  }
  // The next bus at a glance, from the saved stops, and its chip's list. Live timings.
  if (want('glance-live')) {
    const { ctx, page } = await open(browser, { width: 390, height: 1400, touch: true });
    await page.waitForSelector('#glanceStops .glanceRow', { timeout: 20000 }).catch(() => console.log('no buses'));
    await page.waitForTimeout(800);
    await cardDown(page, '#glance', '#glanceStops', 'glance.png', 12);
    await page.click('#glanceSource');
    await page.waitForTimeout(300);
    await cardDown(page, '#glance', '#glanceMenu', 'glance-pick.png', 12);
    await ctx.close();
  }
  // The live map (js/map.js, MapLibre over OpenFreeMap): walking to Bedok Int from Bedok North
  // Street 1, its overview, and tilted by two fingers for the buildings in 3D. Live tiles.
  if (want('live-map')) {
    const geo = { latitude: 1.32706, longitude: 103.93069, accuracy: 10 };
    const { ctx, page } = await open(browser, { width: 400, height: 820, touch: true, geo });
    await page.evaluate(() => LiveMap.walkTo({ lat: 1.324539, lng: 103.929038, label: 'Bedok Int' }));
    await page.waitForTimeout(9000);
    await page.screenshot({ path: OUT + 'live-map-walk.png' });
    console.log('wrote live-map-walk.png 400 820');
    // Two fingers dragged up the screen, as a person tilts it.
    const cdp = await ctx.newCDPSession(page);
    const fingers = (y) => [{ x: 160, y, id: 1 }, { x: 240, y, id: 2 }];
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: fingers(560) });
    for (let y = 550; y >= 340; y -= 15) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: fingers(y) });
      await page.waitForTimeout(30);
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.waitForTimeout(4000);
    await page.screenshot({ path: OUT + 'live-map-3d.png' });
    console.log('wrote live-map-3d.png 400 820');
    await page.click('#mapOverview');
    await page.waitForTimeout(5000);
    await page.screenshot({ path: OUT + 'live-map-overview.png' });
    console.log('wrote live-map-overview.png 400 820');
    await ctx.close();
  }
  // The tour's first step, the first time the app opens. Live timings.
  if (want('tour-live')) {
    const { ctx, page } = await open(browser, { width: 390, height: 844, touch: true, extra: { sgbus_tour: '' } });
    await page.waitForSelector('.tour', { timeout: 20000 }).catch(() => console.log('no tour'));
    await page.waitForTimeout(900);
    await page.screenshot({ path: OUT + 'tour.png' });
    console.log('wrote tour.png 390 844');
    await ctx.close();
  }
  // A page's own tour, the first time it opens: Navigate's.
  if (want('tour-pages')) {
    const { ctx, page } = await open(browser, { width: 390, height: 844, touch: true, extra: { sgbus_tours: '[]' } });
    await page.click('#navBtn');
    await page.waitForSelector('.tour', { timeout: 20000 }).catch(() => console.log('no tour'));
    await page.waitForTimeout(900);
    await page.screenshot({ path: OUT + 'tour-nav.png' });
    console.log('wrote tour-nav.png 390 844');
    await ctx.close();
  }
  // Explorer's tour, the first time it opens, "you" a street from Dhoby Ghaut.
  if (want('tour-views')) {
    const { ctx, page } = await open(browser, {
      width: 390, height: 844, touch: true, geo: { latitude: 1.2972, longitude: 103.8462 },
      extra: { sgbus_tours: JSON.stringify(['timings', 'favs', 'nav', 'alerts', 'trips', 'places', 'terminal']) },
    });
    await page.click('#explorerBtn');
    await page.waitForSelector('.tour', { timeout: 20000 }).catch(() => console.log('no tour'));
    await page.waitForTimeout(900);
    await page.screenshot({ path: OUT + 'tour-explorer.png' });
    console.log('wrote tour-explorer.png 390 844');
    await ctx.close();
  }
  // Navigate's From and To: a plus code, and a stop by any of its names.
  if (want('nav-finds')) {
    const { ctx, page } = await open(browser, { width: 420, height: 900, hash: '#nav' });
    await page.fill('#navTo', '6PH57RQ8+X2');
    await page.waitForSelector('#navToAc:not([hidden]) .acItem', { timeout: 15000 }).catch(() => console.log('no plus code'));
    await page.waitForTimeout(500);
    await cardDown(page, N, '#navToAc', 'nav-plus-code.png');
    await page.fill('#navTo', '');
    await page.fill('#navFrom', 'block 29 bahagia');
    await page.waitForSelector('#navFromAc:not([hidden]) .acItem', { timeout: 15000 }).catch(() => console.log('no stops'));
    await page.waitForTimeout(500);
    await cardDown(page, N, '#navFromAc', 'nav-any-name.png');
    await ctx.close();
  }
  // The sgbus terminal (main-site/js/terminal.js): opened as the console opens it, a stop's
  // timings and a nav typed at its prompt; on a phone from Settings, with -w's Stop; and its
  // button in Settings.
  if (want('terminal-live')) {
    const type = async (page, cmd) => {
      await page.fill('.termIn', cmd);
      await page.press('.termIn', 'Enter');
      await page.waitForFunction(() => !document.querySelector('.termLine').hidden, null, { timeout: 60000 }).catch(() => console.log('still busy:', cmd));
      await page.waitForTimeout(400);
    };
    let { ctx, page } = await open(browser, { width: 1000, height: 640 });
    await page.evaluate(() => window.sgbus);
    await page.waitForSelector('#terminalModal:not(.hidden) .termIn', { timeout: 15000 });
    await type(page, '84009 14,60');
    await type(page, 'fav');
    await page.waitForTimeout(300);
    await el(page, '.terminal', 'terminal.png');
    await type(page, 'clear');
    await type(page, 'nav home work');
    await el(page, '.terminal', 'terminal-nav.png');
    await ctx.close();

    ({ ctx, page } = await open(browser, { width: 390, height: 844, touch: true }));
    await settingsGroup(page, 'help');
    const label = page.locator('#settingsTerminal');
    const box = await page.evaluate(() => {
      const btn = document.getElementById('settingsTerminal');
      btn.scrollIntoView({ block: 'center' });
      const top = btn.previousElementSibling.getBoundingClientRect();
      const bottom = btn.nextElementSibling.getBoundingClientRect();
      const card = btn.closest('.modal').getBoundingClientRect();
      return { x: card.x, y: top.y - 10, width: card.width, height: bottom.bottom + 12 - (top.y - 10) };
    });
    await page.screenshot({ path: OUT + 'terminal-settings.png', clip: box });
    console.log('wrote terminal-settings.png', Math.round(box.width), Math.round(box.height));
    await label.click();
    await page.waitForSelector('#terminalModal:not(.hidden) .termIn', { timeout: 15000 });
    await page.fill('.termIn', '84009 14,60,30 -w');
    await page.press('.termIn', 'Enter');
    await page.waitForSelector('.termStop:not([hidden])', { timeout: 30000 }).catch(() => console.log('no Stop'));
    await page.waitForTimeout(600);
    await page.screenshot({ path: OUT + 'terminal-phone.png', clip: { x: 0, y: 0, width: 390, height: 300 } });
    console.log('wrote terminal-phone.png 390 300');
    await ctx.close();
  }
  // Explorer (main-site/js/map.js, js/map-card.js): on a phone, "you" at a stop or a station,
  // which Explorer opens on; the middle of the map is that dot, and a tap there opens its card.
  // Live timings in the stop's pills, so in the day, while buses run.
  if (want('explorer-live')) {
    const stops = await (await fetch(`${SITE}api/bus-stops`)).json();
    const bedok = stops.find((x) => x.c === '84009');
    const spots = [
      { name: 'stop', geo: { latitude: bedok.la, longitude: bedok.lo } },
      { name: 'station', geo: { latitude: 1.298786, longitude: 103.84502 } },
    ];
    for (const spot of spots) {
      const { ctx, page } = await open(browser, { width: 390, height: 844, touch: true, geo: spot.geo });
      await page.click('#explorerBtn');
      await page.waitForTimeout(7000);
      const box = await page.locator('#liveMap').boundingBox();
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      await page.waitForTimeout(4000);
      await page.screenshot({ path: OUT + `explorer-${spot.name}.png` });
      console.log(`wrote explorer-${spot.name}.png 390 844`);
      if (spot.name === 'station') {
        await page.click('.mcArrow[data-mc-step="1"]');
        await page.waitForTimeout(800);
        await el(page, '.mcBubble', 'explorer-station-next.png');
      }
      await ctx.close();
    }
    // The overview, "you" a street away, so the station's dot isn't under yours.
    let { ctx, page } = await open(browser, { width: 390, height: 844, touch: true, geo: { latitude: 1.2972, longitude: 103.8462 } });
    await page.click('#explorerBtn');
    await page.waitForTimeout(7000);
    await page.screenshot({ path: OUT + 'explorer.png' });
    console.log('wrote explorer.png 390 844');
    await ctx.close();

    ({ ctx, page } = await open(browser, { width: 420, height: 3400 }));
    await page.click('#settingsBtn');
    await page.waitForTimeout(500);
    await el(page, '#trayExtrasPick', 'explorer-settings.png');
    await ctx.close();
  }
  // ---------- traffic, last buses and other ways (main-site/js/trip.js, js/nav.js, js/map.js) ----------
  // LTA's traffic, the bus timings and Navigate's answers are stood in for here (liveMocks), so
  // each shot has what it's about whenever it's taken: a jam, a last bus, a faster way. The rides
  // are real ones, from the route list; only the live feeds are made up.
  const LIVE_TO = { label: 'Our Tampines Hub', lat: 1.353134, lng: 103.940408 };
  const EWL = [['Bedok', 1.323935, 103.929995], ['Tanah Merah', 1.327262, 103.946513], ['Simei', 1.343179, 103.953376], ['Tampines', 1.353374, 103.945084]];
  // A bus from Bedok Int to Tampines Int, with its stops, from the page's route list.
  const liveRide = (page) => page.evaluate(async () => {
    await BusNet.load(typeof stopsIndex === 'undefined' ? undefined : stopsIndex); // eslint-disable-line no-undef
    for (const no of BusNet.servicesAtStop('84009')) {
      for (const dir of BusNet.directions(no)) {
        const stops = BusNet.runStops(no, dir);
        const i = stops.indexOf('84009');
        const j = i === -1 ? -1 : stops.indexOf('75009', i + 1);
        if (j !== -1 && j - i <= 30) {
          const codes = stops.slice(i, j + 1);
          const at = (c) => stopsIndex[c]; // eslint-disable-line no-undef
          return { route: no, dir, codes, path: codes.map((c) => [at(c).lat, at(c).lng]), names: codes.map((c) => at(c).n) };
        }
      }
    }
    return null;
  });
  // Navigate's answer for Bedok Mall to Our Tampines Hub: the train, and the bus slowed by traffic.
  const liveNav = (ride, { lastBus = null } = {}) => {
    const stop = (i) => ({ kind: 'stop', code: ride.codes[i], name: ride.names[i], lat: ride.path[i][0], lng: ride.path[i][1] });
    const station = ([name, lat, lng]) => ({ kind: 'station', name, lat, lng });
    const busMin = Math.round(ride.codes.length * 1.1);
    const bus = {
      minutes: 4 + 5 + busMin + 6 + 7, mix: 'B', routes: [ride.route],
      legs: [
        { mode: 'walk', metres: 260, minutes: 4, to: stop(0) },
        {
          mode: 'bus', route: ride.route, dir: ride.dir, towards: 'Tampines Int', from: stop(0), to: stop(ride.codes.length - 1), stops: ride.codes.length - 1,
          minutes: busMin + 6, usual: busMin, wait: 5, board: 9, path: ride.path, names: ride.names, codes: ride.codes,
          ...(lastBus && { lastBus }),
          traffic: { extra: 6, roads: ['Tampines Avenue 7', 'Bedok North Road'], incidents: [{ type: 'Vehicle breakdown', message: '(25/10)18:02 Vehicle breakdown on Tampines Avenue 7 (towards Tampines Avenue 5).', lat: ride.path[Math.floor(ride.path.length * 0.6)][0], lng: ride.path[Math.floor(ride.path.length * 0.6)][1] }] },
        },
        { mode: 'walk', metres: 520, minutes: 7, to: { kind: 'place' } },
      ],
    };
    const train = {
      minutes: 23, mix: 'T', routes: ['EW'],
      legs: [
        { mode: 'walk', metres: 150, minutes: 4, to: station(EWL[0]) },
        { mode: 'train', route: 'EW', name: 'East-West Line', color: '#009645', towards: 'Pasir Ris', from: station(EWL[0]), to: station(EWL[3]), stops: 3, minutes: 8, wait: 3, board: 7, path: EWL.map(([, a, b]) => [a, b]), names: EWL.map(([n]) => n) },
        { mode: 'walk', metres: 650, minutes: 8, to: { kind: 'place' } },
      ],
    };
    return { options: [train, bus], onemap: false, alerts: { lines: [] }, when: { mode: 'leave', ms: Date.now() }, traffic: { at: Date.now() - 2 * 60000 }, others: { cycle: { minutes: 17, distance: 4300 } } };
  };
  // The live feeds, made up: Navigate (above), the traffic on a road (orange then red partway,
  // or clear where Navigate's bus has none), and each bus's next arrivals (`etas`, minutes by
  // service).
  async function liveMocks(ctx, ride, { nav = liveNav(ride), etas = {} } = {}) {
    await ctx.route(/\/api\/nav\?/, (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(nav) }));
    await ctx.route(/\/api\/traffic\?/, (r) => {
      const n = decodeURIComponent(new URL(r.request().url()).searchParams.get('points')).split(';').length - 1;
      const jam = nav.options[1]?.legs[1]?.traffic;
      const flows = Array.from({ length: n }, (_, i) => (!jam ? 1 : i < n * 0.35 ? 0.9 : i < n * 0.5 ? 0.6 : i < n * 0.7 ? 0.3 : i < n * 0.8 ? 0.55 : 0.85));
      r.fulfill({ contentType: 'application/json', body: JSON.stringify({
        at: Date.now() - 2 * 60000, flows, factors: flows.map((f) => Math.min(1.6, 1 + 0.6 * (1 - f))), roads: jam ? ['Tampines Avenue 7', 'Bedok North Road'] : [],
        incidents: jam?.incidents || [],
      }) });
    });
    await ctx.route(/\/api\/bus-arrivals\?/, (r) => {
      const q = new URL(r.request().url()).searchParams;
      const services = Object.entries(etas).filter(([no]) => !q.get('service') || q.get('service') === no)
        .map(([no, m]) => ({ serviceNo: no, operator: 'SBST', next: { eta_ms: m[0] * 60000, deck: 'Double', load: 'SEA' }, next2: m[1] != null ? { eta_ms: m[1] * 60000, deck: 'Single', load: 'SEA' } : null, next3: null }));
      r.fulfill({ contentType: 'application/json', body: JSON.stringify({ services }) });
    });
  }
  const bedokGeo = { latitude: 1.324736, longitude: 103.929256 };
  // A trip from Navigate's bus way (so its usual minutes come too), started on the page. Late at
  // night the bus's real last bus would be said too, so it's said only where it's the subject
  // (`last`, with BusNet.lastBuses stood in for first).
  const startLiveTrip = (page, nav, { k = 1, last = false } = {}) => page.evaluate(({ nav, k, to, last }) => {
    if (!last) BusNet.lastBuses = () => null;
    const trip = tripFromNav(nav.options[k], to, { label: 'Bedok Mall', lat: 1.324736, lng: 103.929256 }); // eslint-disable-line no-undef
    Trip.start(trip);
  }, { nav, k, to: LIVE_TO, last });
  const bar = (page, name) => el(page, '#tripBar', name);

  // Navigate with the traffic: the ways, cycling, one way's bus slowed, and its road on the map.
  if (want('nav-traffic')) {
    const { ctx, page } = await open(browser, { width: 390, height: 1400, touch: true, geo: bedokGeo, extra: { sgbus_bike: 'on' } });
    const ride = await liveRide(page);
    await liveMocks(ctx, ride, { nav: liveNav(ride, { lastBus: '23:48' }), etas: { [ride.route]: [5, 17] } });
    await page.evaluate(([a, b]) => { location.hash = `#nav/${a}/${b}`; }, [enc(P.bedokMall), enc(LIVE_TO)]);
    await idle(page, '#navBody');
    await blur(page);
    // The ways, from the line saying how many down to the note under them.
    const top = await page.locator('#navBody > :first-child').boundingBox();
    const body = await page.locator('#navBody').boundingBox();
    await page.screenshot({ path: OUT + 'nav-traffic.png', clip: { x: body.x - 8, y: top.y - 10, width: body.width + 16, height: body.y + body.height + 10 - (top.y - 10) } });
    console.log('wrote nav-traffic.png', Math.round(body.width + 16));
    await page.click('[data-nav-option="1"]');
    await page.waitForTimeout(1500);
    await el(page, '#navBody .stepLeg:has(.legTraffic)', 'nav-leg-traffic.png');
    await page.setViewportSize({ width: 390, height: 844 });
    await page.click('.legTraffic');
    await page.waitForTimeout(9000);
    await page.screenshot({ path: OUT + 'live-map-traffic.png' });
    console.log('wrote live-map-traffic.png 390 844');
    await ctx.close();
  }
  // 25 November 2026 (`last-call`): a bus leg's Route on the map, with and without traffic; its
  // stop's timings for every bus straight to where you get off; and the trip's last call, a stop
  // before. Always still: the made-up feeds above, around a real ride from the route list.
  if (want('last-call')) {
    // The GTA VI offer (js/gta6.js) kept out of the way.
    const quietOffer = { sgbus_gta6_offer: '1', sgbus_ikea_offer: '1' };
    let { ctx, page } = await open(browser, { width: 390, height: 1400, touch: true, geo: bedokGeo, extra: quietOffer });
    // The help desk's own ride (25 November 2026): 65 from Opp Mattar Stn Exit B (70231) to Bef
    // Siemens Ctr (60219), which 61 and 154 also go straight to.
    let ride = await page.evaluate(async () => {
      await BusNet.load(typeof stopsIndex === 'undefined' ? undefined : stopsIndex); // eslint-disable-line no-undef
      for (const dir of BusNet.directions('65')) {
        const stops = BusNet.runStops('65', dir);
        const i = stops.indexOf('70231');
        const j = i === -1 ? -1 : stops.indexOf('60219', i + 1);
        if (j === -1) continue;
        const codes = stops.slice(i, j + 1);
        const at = (c) => stopsIndex[c]; // eslint-disable-line no-undef
        return { route: '65', dir, codes, path: codes.map((c) => [at(c).lat, at(c).lng]), names: codes.map((c) => at(c).n) };
      }
      return null;
    });
    let nav = liveNav(ride);
    nav.options[1].legs[1].traffic = undefined;
    nav.options[1].legs[1].towards = 'HarbourFront Int';
    // Every bus straight from Bedok Int to Tampines Int, with its next two.
    const direct = await page.evaluate((leg) => directAlong(leg), nav.options[1].legs[1]); // eslint-disable-line no-undef
    const etas = Object.fromEntries(direct.map((no, i) => [no, [3 + i * 4, 14 + i * 5]]));
    await liveMocks(ctx, ride, { nav, etas });
    await page.evaluate(([a, b]) => { location.hash = `#nav/${a}/${b}`; }, [enc(P.bedokMall), enc(LIVE_TO)]);
    await idle(page, '#navBody');
    await page.click('[data-nav-option="1"]');
    await page.waitForTimeout(1500);
    await blur(page);
    await el(page, '#navBody .stepLeg:has([data-nav-route])', 'nav-leg-route.png');
    // Its timings button: the stop, for those buses.
    await page.click('#navBody [data-nav-leg]');
    await page.waitForSelector('#services .svc', { timeout: 20000 });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(1500);
    // From the stop's name down, a little room over it.
    await page.evaluate(() => {
      const name = document.querySelector('#stopName');
      const box = name?.closest('section, .card') || name;
      box?.scrollIntoView({ block: 'start' });
      window.scrollBy(0, -16);
    });
    await page.waitForTimeout(600);
    await page.screenshot({ path: OUT + 'stop-direct.png' });
    console.log('wrote stop-direct.png 390 844', direct.join(','));
    await ctx.close();

    // The same leg slowed by traffic: its warning, and the button under it.
    ({ ctx, page } = await open(browser, { width: 390, height: 1400, touch: true, geo: bedokGeo, extra: quietOffer }));
    ride = await liveRide(page);
    nav = liveNav(ride);
    await liveMocks(ctx, ride, { nav, etas: { [ride.route]: [5, 17] } });
    await page.evaluate(([a, b]) => { location.hash = `#nav/${a}/${b}`; }, [enc(P.bedokMall), enc(LIVE_TO)]);
    await idle(page, '#navBody');
    await page.click('[data-nav-option="1"]');
    await page.waitForTimeout(1500);
    await blur(page);
    await el(page, '#navBody .stepLeg:has(.legTraffic)', 'nav-leg-traffic.png');
    await ctx.close();

    // On the bus, a stop before Tampines Int. The page's location stood in for (window.__fix) and
    // its clock moved on by hand (window.__later), as scripts/train-handoff-test.cjs does, and the
    // bus ridden from its first stop: the trip finds you a stop before the end, and gives the last
    // call itself.
    ({ ctx, page } = await open(browser, { width: 390, height: 844, touch: true, geo: bedokGeo, extra: quietOffer }));
    await ctx.addInitScript(() => {
      const real = Date.now.bind(Date);
      let ahead = 0;
      Date.now = () => real() + ahead;
      window.__later = (ms) => { ahead += ms; };
      let onFix = null;
      Object.defineProperty(navigator, 'geolocation', { value: {
        watchPosition: (ok) => { onFix = ok; return 1; },
        clearWatch: () => { onFix = null; },
        getCurrentPosition: (ok) => ok({ coords: { latitude: 1.324736, longitude: 103.929256, accuracy: 10 } }),
      } });
      window.__fix = (lat, lng) => onFix?.({ coords: { latitude: lat, longitude: lng, accuracy: 10 } });
    });
    await page.reload();
    await page.waitForTimeout(1500);
    ride = await liveRide(page);
    nav = liveNav(ride);
    nav.options[1].legs[1].traffic = undefined;
    await liveMocks(ctx, ride, { nav, etas: {} });
    await startLiveTrip(page, nav);
    await page.waitForTimeout(1500);
    // At the first stop, then along the road to a stop before the end, a fix every 20 s.
    const along = [];
    for (let i = 0; i < ride.path.length - 1; i++) {
      for (const f of [0, 0.5]) along.push([ride.path[i][0] + (ride.path[i + 1][0] - ride.path[i][0]) * f, ride.path[i][1] + (ride.path[i + 1][1] - ride.path[i][1]) * f]);
    }
    const upTo = along.slice(0, along.length - 1);
    await page.evaluate((pts) => { window.__fix(pts[0][0], pts[0][1]); window.__later(60000); window.__fix(pts[0][0], pts[0][1]); }, upTo);
    for (const [lat, lng] of upTo) {
      await page.evaluate(([a, b]) => { window.__later(20000); window.__fix(a, b); }, [lat, lng]);
      await page.waitForTimeout(60);
    }
    await page.waitForFunction(() => /Ring the bell NOW/.test(document.querySelector('#tripBar')?.textContent || ''), null, { timeout: 30000 }).catch(() => console.log('no last call'));
    await page.waitForTimeout(800);
    await bar(page, 'trip-last-call.png');
    await ctx.close();
  }
  // 3 December 2026 (`trip-wait`): at the stop, waiting for the trip's bus. The bar gives its next
  // two times and a Timings button, and the stops ahead give each bus part one too. The page's
  // location and clock stood in for, as in `last-call`, and the bus's times made up.
  if (want('trip-wait')) {
    const quietOffer = { sgbus_gta6_offer: '1', sgbus_ikea_offer: '1' };
    const { ctx, page } = await open(browser, { width: 390, height: 844, touch: true, geo: bedokGeo, extra: quietOffer });
    await ctx.addInitScript(() => {
      const real = Date.now.bind(Date);
      let ahead = 0;
      Date.now = () => real() + ahead;
      window.__later = (ms) => { ahead += ms; };
      let onFix = null;
      Object.defineProperty(navigator, 'geolocation', { value: {
        watchPosition: (ok) => { onFix = ok; return 1; },
        clearWatch: () => { onFix = null; },
        getCurrentPosition: (ok) => ok({ coords: { latitude: 1.324736, longitude: 103.929256, accuracy: 10 } }),
      } });
      window.__fix = (lat, lng) => onFix?.({ coords: { latitude: lat, longitude: lng, accuracy: 10 } });
    });
    await page.reload();
    await page.waitForTimeout(1500);
    const ride = await liveRide(page);
    const nav = liveNav(ride);
    nav.options[1].legs[1].traffic = undefined;
    await liveMocks(ctx, ride, { nav, etas: { [ride.route]: [4, 15] } });
    await startLiveTrip(page, nav);
    await page.waitForTimeout(1500);
    // At the stop, and still there a minute on.
    const [lat, lng] = ride.path[0];
    await page.evaluate(([a, b]) => { window.__fix(a, b); window.__later(60000); window.__fix(a, b); }, [lat, lng]);
    await page.waitForSelector('#tripMine:not([hidden])', { timeout: 40000 }).catch(() => console.log('no tripMine'));
    await page.waitForTimeout(800);
    await bar(page, 'trip-waiting.png');
    // The stops ahead, from the bus part's name to its Timings.
    await page.click('#tripToggle');
    await page.waitForTimeout(1200);
    const part = page.locator('#tripTimeline .tlTimes').first();
    await part.scrollIntoViewIfNeeded();
    await page.waitForTimeout(400);
    await bar(page, 'trip-timeline-timings.png');
    await ctx.close();
  }
  // Settings' Cycling.
  if (want('cycling')) {
    const { ctx, page } = await open(browser, { width: 420, height: 2800, extra: { sgbus_bike: 'on' } });
    await page.click('#settingsBtn');
    await page.waitForTimeout(500);
    const a = await page.locator('#settingsModal .modal-section-label', { hasText: 'Cycling' }).boundingBox();
    const b = await page.locator('[data-bike="on"]').locator('xpath=../following-sibling::p[1]').boundingBox();
    const m = await page.locator('#settingsModal .modal').boundingBox();
    await page.screenshot({ path: OUT + 'settings-cycling.png', clip: { x: m.x, y: a.y - 12, width: m.width, height: b.y + b.height + 12 - (a.y - 12) } });
    console.log('wrote settings-cycling.png');
    await ctx.close();
  }
  // On a trip: the traffic on the bus ahead, a faster way, the last bus, a switch made by
  // itself, and Change here.
  if (want('trip-live')) {
    // The bus slowed by traffic, and a faster way while you wait 16 min for it.
    let { ctx, page } = await open(browser, { width: 390, height: 844, touch: true, geo: bedokGeo });
    let ride = await liveRide(page);
    let nav = liveNav(ride);
    await liveMocks(ctx, ride, { nav, etas: { [ride.route]: [16, 30] } });
    await startLiveTrip(page, nav);
    await page.waitForTimeout(4000);
    await bar(page, 'trip-traffic.png');
    // The faster way's checked on the trip's tick, every 15 s.
    await page.waitForSelector('#tripFaster:not([hidden])', { timeout: 40000 }).catch(() => console.log('no faster way'));
    await page.waitForTimeout(800);
    await bar(page, 'trip-faster.png');
    await ctx.close();

    // The last bus soon: its last from here 25 min away, with its next three in 6, 17 and 28.
    ({ ctx, page } = await open(browser, { width: 390, height: 844, touch: true, geo: bedokGeo }));
    ride = await liveRide(page);
    nav = liveNav(ride);
    nav.options[1].legs[1].traffic = undefined;
    await liveMocks(ctx, ride, { nav, etas: { [ride.route]: [6, 17, 28] } });
    await page.evaluate((route) => {
      const t = new Date(Date.now() + 8 * 3600e3 + 25 * 60e3);
      const hhmm = String(t.getUTCHours()).padStart(2, '0') + String(t.getUTCMinutes()).padStart(2, '0');
      BusNet.lastBuses = (no) => (no === route ? { wd: hhmm, sat: hhmm, sun: hhmm } : null);
    }, ride.route);
    await startLiveTrip(page, nav, { last: true });
    await page.waitForSelector('#tripWarn:not([hidden])', { timeout: 40000 }).catch(() => console.log('no last bus warning'));
    await page.waitForTimeout(800);
    await bar(page, 'trip-last-bus.png');
    await ctx.close();

    // Its last bus gone, and the trip switched to the train by itself.
    ({ ctx, page } = await open(browser, { width: 390, height: 844, touch: true, geo: bedokGeo }));
    ride = await liveRide(page);
    nav = liveNav(ride);
    await liveMocks(ctx, ride, { nav, etas: {} });
    await page.evaluate((route) => {
      const t = new Date(Date.now() + 8 * 3600e3 - 10 * 60e3);
      const hhmm = String(t.getUTCHours()).padStart(2, '0') + String(t.getUTCMinutes()).padStart(2, '0');
      BusNet.lastBuses = (no) => (no === route ? { wd: hhmm, sat: hhmm, sun: hhmm } : null);
    }, ride.route);
    await startLiveTrip(page, nav, { last: true });
    await page.waitForFunction(() => /Switched/.test(document.querySelector('#tripWarn')?.textContent || ''), null, { timeout: 40000 }).catch(() => console.log('no switch'));
    await page.waitForTimeout(800);
    await bar(page, 'trip-switched.png');
    await ctx.close();

    // Change here: the timeline's stops, and the ways on from one, with Drive and Cycle all the
    // way after them (a bike set, a made-up time for each by car and by bike).
    ({ ctx, page } = await open(browser, { width: 390, height: 844, touch: true, geo: bedokGeo, extra: { sgbus_bike: 'on' } }));
    await ctx.route(/\/api\/walk\?/, (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ minutes: new URL(r.request().url()).searchParams.get('mode') === 'drive' ? 14 : 31 }) }));
    ride = await liveRide(page);
    nav = liveNav(ride);
    nav.options[1].legs[1].traffic = undefined;
    // Off at Tanah Merah Stn Exit 2, for the train from there.
    const station = ([name, lat, lng]) => ({ kind: 'station', name, lat, lng });
    const fromTanahMerah = {
      minutes: 19, mix: 'T', routes: ['EW'],
      legs: [
        { mode: 'walk', metres: 140, minutes: 2, to: station(EWL[1]) },
        { mode: 'train', route: 'EW', name: 'East-West Line', color: '#009645', towards: 'Pasir Ris', from: station(EWL[1]), to: station(EWL[3]), stops: 2, minutes: 6, wait: 3, board: 5, path: EWL.slice(1).map(([, a, b]) => [a, b]), names: EWL.slice(1).map(([n]) => n) },
        { mode: 'walk', metres: 650, minutes: 8, to: { kind: 'place' } },
      ],
    };
    await liveMocks(ctx, ride, { nav: { ...nav, options: [fromTanahMerah] }, etas: { [ride.route]: [3, 14] } });
    await startLiveTrip(page, nav);
    await page.waitForTimeout(3000);
    await page.click('#tripBar .tripBarInner');
    await page.waitForTimeout(1200);
    await page.click('[data-tl-change-mode="on"]');
    await page.waitForTimeout(600);
    await bar(page, 'trip-change-timeline.png');
    const atTanahMerah = page.locator('.tlStop', { hasText: 'Tanah Merah' }).locator('[data-tl-change]');
    await ((await atTanahMerah.count()) ? atTanahMerah.first() : page.locator('[data-tl-change]').nth(3)).click();
    await page.waitForSelector('.tripChangeWay', { timeout: 20000 }).catch(() => console.log('no ways on'));
    await page.mouse.move(0, 0);
    await page.waitForTimeout(800);
    await bar(page, 'trip-change-ways.png');
    // The way picked: the trip changed, with Undo.
    await page.click('[data-trip-change="0"]');
    await page.waitForTimeout(1500);
    await bar(page, 'trip-changed.png');
    await ctx.close();
  }
  // A bus's own refresh, under Flag, on its card in a stop's timings.
  if (want('svc-refresh')) {
    const { ctx, page } = await open(browser, { width: 390, height: 1400, touch: true });
    const ride = await liveRide(page);
    await liveMocks(ctx, ride, { etas: { [ride.route]: [4, 15], 60: [7, 19] } });
    await page.evaluate(() => { location.hash = '#84009'; });
    await page.waitForSelector('#services .svc', { timeout: 20000 });
    await page.waitForTimeout(1500);
    await el(page, '#services .svc', 'timings-svc-refresh.png');
    await ctx.close();
  }
  // The Newsfeed (main-site/js/alerts.js, api/notices.js): Service alerts' part for it, its
  // notification choice, and a stop's note when its buses skip it. NOTICES=<file> stands a saved
  // /api/notices in for the live one, as before the site has it; otherwise it's the live one.
  if (want('newsfeed')) {
    const saved = process.env.NOTICES ? require('fs').readFileSync(process.env.NOTICES, 'utf8') : null;
    const { ctx, page } = await open(browser, { width: 420, height: 2400, extra: { sgbus_favs_v2: JSON.stringify([{ code: '03501', name: 'Marina Bay Sands Theatre' }, { code: '84009', name: 'Bedok Int' }]) } });
    if (saved) await ctx.route(/\/api\/notices/, (r) => r.fulfill({ contentType: 'application/json', body: saved }));
    await page.click('#alertsBtn');
    await page.waitForFunction(() => /Newsfeed/.test(document.querySelector('#alertsBody')?.textContent || ''), null, { timeout: 30000 }).catch(() => console.log('no newsfeed'));
    await page.waitForTimeout(1200);
    const head = page.locator('#alertsBody .alertsHead', { hasText: 'Newsfeed' });
    const a = await head.boundingBox();
    const b = await page.locator('#alertsBody').boundingBox();
    const m = await page.locator('#alertsSection .card').boundingBox();
    await page.screenshot({ path: OUT + 'alerts-newsfeed.png', clip: { x: m.x, y: a.y - 12, width: m.width, height: b.y + b.height + 12 - (a.y - 12) } });
    console.log('wrote alerts-newsfeed.png');
    const l = await page.locator('#alertNewsfeedLabel').boundingBox();
    const t = await page.locator('[data-alert-kind="newsfeed"]').boundingBox();
    await page.screenshot({ path: OUT + 'alerts-newsfeed-modes.png', clip: { x: m.x, y: l.y - 10, width: m.width, height: t.y + t.height + 12 - (l.y - 10) } });
    console.log('wrote alerts-newsfeed-modes.png');
    await page.evaluate(() => Alerts.close());
    // A stop its buses skip today.
    await page.setViewportSize({ width: 390, height: 1100 });
    await page.evaluate(() => { location.hash = '#03501'; });
    await page.waitForSelector('#stopAside .noticeNote', { timeout: 20000 }).catch(() => console.log('no stop note'));
    await page.waitForTimeout(800);
    await cardDown(page, '#resultCard', '#stopAside', 'timings-newsfeed-note.png');
    await ctx.close();
  }
  // ---------- help desk #13 (always still) ----------
  const stopsList = async () => (await stillNet(), (await (await fetch(`${SITE}api/bus-stops`)).json()));
  const geoOf = (stops, code) => { const x = stops.find((y) => y.c === code); return { latitude: x.la, longitude: x.lo, accuracy: 10 }; };
  const exploreOpen = async (page, ms = 7000) => {
    await page.click('#explorerBtn');
    await page.waitForFunction(() => window.LiveMap?.mode() === 'explore', null, { timeout: 15000 });
    await page.waitForTimeout(ms);
  };
  const tapMiddle = async (page) => {
    const box = await page.locator('#liveMap').boundingBox();
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await page.waitForTimeout(4000);
  };
  // Stops near me, a card on Bus timings while no stop's open (main-site/script.js), "you" at
  // Bedok Mall with location allowed.
  if (want('near-me')) {
    const { ctx, page } = await open(browser, {
      width: 440, height: 1400, touch: true, geo: { latitude: 1.324736, longitude: 103.929256, accuracy: 10 }, still: true,
      extra: { sgbus_glance_near: '1' },
    });
    await page.click('#timingsBtn');
    await page.waitForSelector('#nearStops:not([hidden]) #nearStopsBody [data-stop]', { timeout: 20000 }).catch(() => console.log('no stops near'));
    await page.waitForTimeout(800);
    await blur(page);
    await el(page, '#nearStops', 'search-near-me.png');
    // Before location's allowed: the button that asks.
    await ctx.close();
    const second = await open(browser, { width: 440, height: 1400, touch: true, still: true });
    await second.page.click('#timingsBtn');
    await second.page.waitForTimeout(800);
    await el(second.page, '#nearStops', 'search-near-me-ask.png');
    await second.ctx.close();
  }
  // Report a bug (main-site/js/bug-report.js), from Settings' Help and extras: its button, the
  // form filled in with what's sent with it, and sent, /api/bug-report stood in for as it
  // answers once the site's set up. Chrome on an Android phone.
  if (want('bug-report')) {
    const ua = 'Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Mobile Safari/537.36';
    const { ctx, page } = await open(browser, { width: 390, height: 844, touch: true, ua, hash: '#84009', still: true });
    let sent = null;
    await ctx.route(/\/api\/bug-report$/, (r) => { sent = r.request().postDataJSON(); r.fulfill({ status: 200, contentType: 'application/json', body: '{"id":"20261103-7K3Q"}' }); });
    // The site's version as its service worker says it, the first time the form opens.
    await page.evaluate(async () => { await navigator.serviceWorker?.ready; });
    if (!(await page.evaluate(() => !!navigator.serviceWorker?.controller))) {
      await page.reload();
      await page.waitForTimeout(1500);
    }
    await page.waitForSelector('#services .svc', { timeout: 20000 }).catch(() => console.log('no timings'));
    await settingsGroup(page, 'help');
    const box = await page.evaluate(() => {
      const btn = document.getElementById('settingsBug');
      btn.scrollIntoView({ block: 'center' });
      const top = btn.previousElementSibling.getBoundingClientRect();
      const bottom = btn.nextElementSibling.getBoundingClientRect();
      const card = btn.closest('.modal').getBoundingClientRect();
      return { x: card.x, y: top.y - 10, width: card.width, height: bottom.bottom + 12 - (top.y - 10) };
    });
    await page.screenshot({ path: OUT + 'bug-report-settings.png', clip: box });
    console.log('wrote bug-report-settings.png', Math.round(box.width), Math.round(box.height));
    await page.click('#settingsBug');
    await page.waitForTimeout(2500);
    await page.fill('#bugText', "Bus 60's timings at Bedok Int showed Arr for 5 minutes, but the bus didn't come till 8 minutes later.");
    await page.fill('#bugContact', '@sam_tan');
    await blur(page);
    await page.waitForTimeout(400);
    await el(page, '#bugModal .modal', 'bug-report.png');
    await page.click('#bugSend');
    await page.waitForFunction(() => /Sent/.test(document.querySelector('#bugStatus')?.textContent || ''), null, { timeout: 10000 }).catch(() => console.log('not sent'));
    await page.waitForTimeout(400);
    await blur(page);
    await el(page, '#bugModal .modal', 'bug-report-sent.png');
    console.log('sent', JSON.stringify(sent));
    await ctx.close();
  }
  // Explorer back on the stop it was left from (main-site/js/map.js): Tampines Int's Show bus
  // timings, then Explorer again from Bedok, a few km away.
  if (want('explorer-back')) {
    const stops = await stopsList();
    const { ctx, page } = await open(browser, { width: 390, height: 844, touch: true, geo: geoOf(stops, '75009'), still: true });
    await exploreOpen(page);
    await tapMiddle(page);
    await page.click('#mapPanel .mapCard .mcGo[data-mc-timings]');
    await page.waitForSelector('#services .svc', { timeout: 20000 }).catch(() => console.log('no timings'));
    await ctx.setGeolocation({ latitude: 1.324736, longitude: 103.929256, accuracy: 10 });
    await page.waitForTimeout(1000);
    await exploreOpen(page, 6000);
    await page.screenshot({ path: OUT + 'explorer-back.png' });
    console.log('wrote explorer-back.png 390 844');
    await ctx.close();
  }
  // A bus's route on Explorer (main-site/js/map-route.js): bus 14 whole with its buses now, and
  // a stop in Simei's card with a pill picked; and a search with typos (js/spelling.js). Always still.
  if (want('bus-route')) {
    const stops = await stopsList();
    let { ctx, page } = await open(browser, { width: 390, height: 844, touch: true, hash: '#busmap/14/1', still: true });
    await page.waitForFunction(() => document.querySelectorAll('#liveMap [data-mr-bus]').length > 3, null, { timeout: 40000 });
    await page.waitForTimeout(6000);
    await page.screenshot({ path: OUT + 'explorer-route.png' });
    console.log('wrote explorer-route.png 390 844');
    await ctx.close();
    ({ ctx, page } = await open(browser, { width: 390, height: 844, touch: true, geo: geoOf(stops, '96159'), still: true }));
    await exploreOpen(page);
    await tapMiddle(page);
    await page.locator('.mapCard .svcPill', { hasText: /^38$/ }).click();
    await page.waitForSelector('.mapCard .mcPicked');
    await page.waitForTimeout(9000);
    await page.screenshot({ path: OUT + 'explorer-route-card.png' });
    console.log('wrote explorer-route-card.png 390 844');
    await ctx.close();
  }
  if (want('search-typos')) {
    const { ctx, page } = await open(browser, { width: 520, height: 900, extra: { sgbus_start: 'timings' }, still: true });
    await page.waitForTimeout(2500);
    await page.evaluate(() => document.querySelectorAll('.modal-backdrop:not(.hidden):not(.docked)').forEach((m) => window.closeModal?.(m.id)));
    await page.waitForTimeout(600);
    await page.fill('#q', 'jurnog east');
    await page.waitForSelector('#acList .acFixed', { timeout: 20000 });
    await page.waitForTimeout(500);
    const q = await page.locator('.searchWrap').boundingBox();
    const list = await page.locator('#acList').boundingBox();
    await page.screenshot({ path: OUT + 'search-typos.png', clip: { x: q.x - 8, y: q.y - 8, width: q.width + 16, height: Math.min(list.y + list.height, q.y + 420) + 8 - (q.y - 8) } });
    console.log('wrote search-typos.png');
    await ctx.close();
  }
  // Campus shuttles (main-site/js/campus.js): NUS's routes along their roads (/api/road, from the
  // live site through serve.cjs), an LTA stop the shuttles share on Explorer and on Bus timings,
  // a campus-only stop, and NTU's routes. A Friday morning in term (STILL_AT).
  if (want('campus')) {
    const stops = await stopsList();
    let { ctx, page } = await open(browser, { width: 390, height: 844, touch: true, geo: geoOf(stops, '16181'), still: true, mapHook: true });
    await exploreOpen(page, 9000);
    await tapMiddle(page);
    await page.screenshot({ path: OUT + 'explorer-campus-stop.png' });
    console.log('wrote explorer-campus-stop.png 390 844');
    await page.evaluate(() => window.MapCard?.close());
    await page.evaluate(() => window.__map?.jumpTo({ center: [103.7745, 1.2985], zoom: 14.6 }));
    await page.waitForTimeout(7000);
    await page.screenshot({ path: OUT + 'explorer-campus.png' });
    console.log('wrote explorer-campus.png 390 844');
    await ctx.close();

    // Kent Vale, a stop of NUS's own.
    ({ ctx, page } = await open(browser, { width: 390, height: 844, touch: true, geo: { latitude: 1.302182, longitude: 103.769265, accuracy: 10 }, still: true }));
    await exploreOpen(page, 9000);
    await tapMiddle(page);
    await page.screenshot({ path: OUT + 'explorer-campus-own.png' });
    console.log('wrote explorer-campus-own.png 390 844');
    await ctx.close();

  }
  // NTU's, "you" in the middle of its campus, which Explorer keeps in the middle.
  if (want('campus-ntu')) {
    const { ctx, page } = await open(browser, { width: 390, height: 844, touch: true, geo: { latitude: 1.3462, longitude: 103.6853, accuracy: 10 }, still: true, mapHook: true });
    await exploreOpen(page, 5000);
    await page.evaluate(() => window.__map?.jumpTo({ center: [103.6853, 1.3462], zoom: 14.5 }));
    await page.waitForTimeout(8000);
    await page.screenshot({ path: OUT + 'explorer-campus-ntu.png' });
    console.log('wrote explorer-campus-ntu.png 390 844');
    await ctx.close();
  }
  // Bus timings at Ctrl Lib: its buses, then the shuttles under them.
  if (want('campus-timings')) {
    const { ctx, page } = await open(browser, { width: 420, height: 2400, hash: '#16181', still: true });
    await page.waitForSelector('#services .svc', { timeout: 20000 }).catch(() => console.log('no timings'));
    await page.waitForSelector('#campusSvc:not([hidden]) .campusRow', { timeout: 20000 }).catch(() => console.log('no shuttles'));
    await page.waitForTimeout(1200);
    await blur(page);
    await cardDown(page, '#resultCard', '#campusSvc', 'timings-campus.png');
    await ctx.close();
  }
  // SGH's campus shuttles (data/campus/shuttles.json): its three routes over the campus on
  // Explorer, Bus timings at Outram Pk Stn Exit 6/SGH (10018) with the Orange and Blue under its
  // buses, and the Orange route's window from search. A Friday morning (STILL_AT). Always still.
  if (want('sgh')) {
    let { ctx, page } = await open(browser, { width: 390, height: 844, touch: true, geo: { latitude: 1.2794, longitude: 103.8352, accuracy: 10 }, still: true, mapHook: true });
    await exploreOpen(page, 6000);
    await page.evaluate(() => window.__map?.jumpTo({ center: [103.8352, 1.2794], zoom: 16 }));
    await page.waitForTimeout(9000);
    await page.screenshot({ path: OUT + 'explorer-sgh.png' });
    console.log('wrote explorer-sgh.png 390 844');
    await ctx.close();

    // Outram Park has a long list of buses: the shuttles under them, on their own.
    ({ ctx, page } = await open(browser, { width: 420, height: 6000, hash: '#10018', still: true }));
    await page.waitForSelector('#services .svc', { timeout: 20000 }).catch(() => console.log('no timings'));
    await page.waitForSelector('#campusSvc:not([hidden]) .campusRow', { timeout: 20000 }).catch(() => console.log('no shuttles'));
    await page.waitForTimeout(1200);
    await blur(page);
    await el(page, '#campusSvc', 'timings-sgh.png');
    await ctx.close();

    ({ ctx, page } = await open(browser, { width: 420, height: 1200, still: true }));
    await page.evaluate(() => MainScreen.open('timings'));
    await page.fill('#q', 'Orange');
    await page.press('#q', 'Enter');
    await page.waitForSelector('#campusRouteModal:not(.hidden)', { timeout: 20000 }).catch(() => console.log('no route'));
    await page.waitForTimeout(600);
    await el(page, '#campusRouteModal .modal', 'shuttle-route-sgh.png');
    await ctx.close();
  }
  // Explorer's Save the map (main-site/js/map-save.js): its sheet before a download.
  if (want('map-save')) {
    const { ctx, page } = await open(browser, { width: 390, height: 844, touch: true, geo: { latitude: 1.3040, longitude: 103.8320, accuracy: 10 }, still: true });
    await exploreOpen(page);
    await page.click('#mapSave');
    await page.waitForFunction(() => !/…/.test(document.querySelector('#mapSaveBody')?.textContent || '…'), null, { timeout: 30000 }).catch(() => console.log('no estimate'));
    await page.waitForTimeout(1500);
    await page.screenshot({ path: OUT + 'explorer-save-map.png' });
    console.log('wrote explorer-save-map.png 390 844');
    await ctx.close();
  }
  // Settings' Bus times on Clock time (main-site/script.js, etaText): the setting, then a stop's
  // timings and Glance with each bus as the time it comes. Always still, so the times read the
  // same whenever they're taken.
  if (want('bus-times')) {
    const clock = { sgbus_times: 'clock' };
    let { ctx, page } = await open(browser, { width: 420, height: 2800, extra: clock, still: true });
    await settingsGroup(page, 'pages');
    const a = await page.locator('#settingsModal .modal-section-label', { hasText: 'Bus times' }).boundingBox();
    const b = await page.locator('[data-times="clock"]').locator('xpath=../following-sibling::p[1]').boundingBox();
    const m = await page.locator('#settingsModal .modal').boundingBox();
    await page.screenshot({ path: OUT + 'settings-bus-times.png', clip: { x: m.x, y: a.y - 12, width: m.width, height: b.y + b.height + 12 - (a.y - 12) } });
    console.log('wrote settings-bus-times.png');
    await ctx.close();

    ({ ctx, page } = await open(browser, { width: 420, height: 1400, hash: '#84009', extra: clock, still: true }));
    await page.waitForSelector('#services .svc', { timeout: 20000 }).catch(() => console.log('no buses'));
    await page.waitForTimeout(800);
    await blur(page);
    await cardDown(page, '#resultCard', '#services .svc:nth-of-type(2)', 'timings-clock-times.png');
    await ctx.close();

    ({ ctx, page } = await open(browser, { width: 390, height: 1400, touch: true, extra: clock, still: true }));
    await page.waitForSelector('#glanceStops .glanceRow', { timeout: 20000 }).catch(() => console.log('no buses'));
    await page.waitForTimeout(800);
    await cardDown(page, '#glance', '#glanceStops', 'glance-clock-times.png', 12);
    await ctx.close();
  }
  // Back to Navigate on a trip's timeline (main-site/js/trip.js): a trip started from Navigate's
  // bus way with its Start trip, the timeline with Back to Navigate beside Change my way, and
  // Navigate opened again on that way over the page, the trip bar below.
  if (want('trip-back-nav')) {
    const { ctx, page } = await open(browser, { width: 390, height: 844, touch: true, geo: bedokGeo });
    const ride = await liveRide(page);
    const nav = liveNav(ride);
    nav.options[1].legs[1].traffic = undefined;
    await liveMocks(ctx, ride, { nav, etas: { [ride.route]: [3, 14] } });
    await page.evaluate(() => { BusNet.lastBuses = () => null; });
    await page.evaluate(([a, b]) => { location.hash = `#nav/${a}/${b}`; }, [enc(P.bedokMall), enc(LIVE_TO)]);
    await idle(page, '#navBody');
    await page.click('[data-nav-option="1"]');
    await page.waitForTimeout(1500);
    await page.click('[data-nav-action="trip"]');
    await page.waitForTimeout(3000);
    await page.click('#tripBar .tripBarInner');
    await page.waitForTimeout(1200);
    await bar(page, 'trip-back-nav-timeline.png');
    // Tall enough for both ends and the way above the trip bar.
    await page.setViewportSize({ width: 390, height: 1500 });
    await page.click('[data-tl-origin]');
    await page.waitForTimeout(1500);
    await blur(page);
    await page.evaluate(() => document.querySelector('#navSection').scrollTo(0, 0));
    await page.waitForTimeout(400);
    await page.screenshot({ path: OUT + 'trip-back-nav.png' });
    console.log('wrote trip-back-nav.png 390 1500');
    await ctx.close();
  }
  // uwuCoins (main-site/js/coins.js): the Edge Tray's coin with its balance, and the wheel in
  // Settings' Help and extras, a feat done and an egg found. Always still.
  // events: the event colours (main-site/js/gta6.js). The IKEA shuttle's window, the home page in
  // its colours light and dark, the theme picker with it on, then after 31 December, never set:
  // its swatch locked, and the wheel's egg slice to win it (GTA VI's already theirs). GTA VI's own
  // wheel after 14 December too. Always still: the window and the home page on STILL_AT, the
  // rest with the clock moved on.
  if (want('events')) {
    const coins = { sgbus_coins: JSON.stringify({ balance: 230, log: [], spins: 1 }), sgbus_gta6_offer: '1' };
    let { ctx, page } = await open(browser, { width: 412, height: 892, extra: coins, still: true });
    await page.waitForFunction(() => !document.getElementById('ikeaModal').classList.contains('hidden'), null, { timeout: 15000 });
    await page.waitForTimeout(400);
    await el(page, '#ikeaModal .modal', 'ikea-offer.png');
    // Not now, then the brand colours with each event's note on how to keep it.
    await page.click('#ikeaLater');
    await page.waitForTimeout(400);
    await page.click('#themeBtn');
    await page.waitForTimeout(600);
    await el(page, '#swatchGrid', 'ikea-note.png');
    await el(page, '#themeModal .modal', 'settings-themes.png');
    // Then picked there, as Set it would.
    await page.click('#swatchGrid [data-theme-id="ikea"]');
    await page.evaluate(() => window.closeModal('themeModal'));
    // The next bus's timings in before the home page is taken.
    await page.waitForFunction(() => !/Getting the times/.test(document.body.innerText), null, { timeout: 20000 }).catch(() => console.log('still getting the times'));
    await page.waitForTimeout(800);
    await page.screenshot({ path: OUT + 'ikea-home-light.png' });
    console.log('wrote ikea-home-light.png 412 892');
    // Dark, picked in Theme as anyone would, and the picker taken with it.
    await page.click('#themeBtn');
    await page.waitForTimeout(600);
    await page.click('#themeModal [data-mode="dark"]');
    await page.waitForTimeout(600);
    await el(page, '#themeModal .modal', 'ikea-theme.png');
    await page.evaluate(() => window.closeModal('themeModal'));
    await page.waitForTimeout(600);
    await page.screenshot({ path: OUT + 'ikea-home-dark.png' });
    console.log('wrote ikea-home-dark.png 412 892');
    await ctx.close();

    // After 31 December, the IKEA shuttle's never set, GTA VI's set in time.
    const after = { ...coins, sgbus_ikea_offer: '1', sgbus_gta6: JSON.stringify({ at: 1, how: 'set' }) };
    ({ ctx, page } = await open(browser, { width: 382, height: 1400, extra: after, still: true }));
    await ctx.clock.setFixedTime(new Date('2027-01-02T12:00:00+08:00'));
    await page.reload();
    await page.waitForTimeout(1500);
    await page.click('#themeBtn');
    await page.waitForTimeout(600);
    await el(page, '#swatchGrid', 'ikea-locked.png');
    await page.evaluate(() => window.closeModal('themeModal'));
    await settingsGroup(page, 'help');
    await page.waitForTimeout(500);
    await el(page, '#coinsBox', 'ikea-wheel.png');
    await ctx.close();

    // GTA VI's after 14 December, never set: its wheel.
    ({ ctx, page } = await open(browser, { width: 382, height: 1400, extra: { ...coins, sgbus_ikea_offer: '1' }, still: true }));
    await ctx.clock.setFixedTime(new Date('2026-12-15T12:00:00+08:00'));
    await page.reload();
    await page.waitForTimeout(1500);
    await page.click('#themeBtn');
    await page.waitForTimeout(600);
    await el(page, '#swatchGrid', 'gta6-locked.png');
    await page.evaluate(() => window.closeModal('themeModal'));
    await settingsGroup(page, 'help');
    await page.waitForTimeout(500);
    await el(page, '#coinsBox', 'gta6-wheel.png');
    await ctx.close();

    // GTA VI's on, dark, in Theme.
    ({ ctx, page } = await open(browser, { width: 420, height: 1400, extra: { ...coins, sgbus_ikea_offer: '1' }, still: true }));
    await page.click('#themeBtn');
    await page.waitForTimeout(600);
    await page.click('#swatchGrid [data-theme-id="gta-6"]');
    await page.click('#themeModal [data-mode="dark"]');
    await page.waitForTimeout(600);
    await el(page, '#themeModal .modal', 'gta6-theme.png');
    await ctx.close();
  }
  // coins-history: History under the wheel (main-site/js/coins.js), from a made-up log of trips,
  // a feat, spins and what they won, as the Android app's coins-history has it. Always still.
  if (want('coins-history')) {
    const at = STILL_AT.getTime();
    const hour = 3600000;
    const log = [
      { at: at - hour, n: 50, why: 'wheel' },
      { at: at - hour - 5000, n: -75, why: 'spin' },
      { at: at - 3 * hour, n: 28, why: 'trip', trip: 't2', name: 'To One Raffles Place', parts: { finish: 5, km: 9, changes: 3, busOps: 4, trainOps: 4, lines: 3 } },
      { at: at - 26 * hour, n: 0, why: 'egg', egg: 'ktm' },
      { at: at - 26 * hour - 5000, n: -75, why: 'spin' },
      { at: at - 27 * hour, n: 100, why: 'feat', feat: 'ktm' },
      { at: at - 50 * hour, n: 22, why: 'trip', trip: 't1', name: 'To Bedok Mall', parts: { finish: 5, km: 11, busOps: 4, lines: 2 } },
      { at: at - 200 * hour, n: 250, why: 'past', trips: 13 },
    ];
    const extra = { sgbus_coins: JSON.stringify({ balance: 300, log, spins: 2 }), sgbus_feats: JSON.stringify({ ktm: at - 27 * hour }), sgbus_eggs: JSON.stringify({ ktm: at - 26 * hour }), sgbus_eggs_told: JSON.stringify(['feat:ktm', 'colours']), sgbus_gta6_offer: '1', sgbus_ikea_offer: '1' };
    const { ctx, page } = await open(browser, { width: 420, height: 2400, extra, still: true });
    await settingsGroup(page, 'help');
    await page.waitForTimeout(500);
    await page.evaluate(() => { document.getElementById('coinHistory').open = true; });
    await page.waitForTimeout(500);
    await el(page, '#coinHistory', 'coins-history.png');
    await ctx.close();
  }
  if (want('coins')) {
    const coins = {
      sgbus_coins: JSON.stringify({ balance: 230, log: [], spins: 1 }),
      sgbus_feats: JSON.stringify({ ktm: Date.now() }),
      sgbus_eggs: JSON.stringify({ up: Date.now() }),
      sgbus_colours_unlocked: String(Date.now()),
      sgbus_eggs_told: JSON.stringify(['feat:ktm', 'colours']),
    };
    // Tall enough for the whole of Achievements, its team run and the eggs and event colours under it.
    const { ctx, page } = await open(browser, { width: 420, height: 2600, extra: coins, still: true });
    await el(page, '#coinsBtn', 'tray-coins.png');
    await settingsGroup(page, 'help');
    await page.waitForTimeout(500);
    await el(page, '#coinsBox', 'settings-coins.png');
    // Achievements: each feat and how far along it is, some lines and buses ridden.
    await page.evaluate(() => {
      const now = Date.now();
      localStorage.setItem('sgbus_rides', JSON.stringify({ lines: Object.fromEntries(['NS', 'EW', 'NE', 'CC', 'DT', 'TE'].map((l) => [l, { n: 1, first: now, last: now }])), buses: Object.fromEntries(['12', '34', '56', '87', '65'].map((b) => [b, { n: 1, first: now, last: now }])), trips: [] }));
      document.getElementById('coinAchievements').click();
    });
    await page.waitForTimeout(600);
    await el(page, '[data-settings-group="achievements"]', 'settings-achievements.png');
    await ctx.close();
  }
  // A few moves of each mini game, by keys and taps, on the seeded random (MiniGames.seed).
  async function playGame(page, id, want) {
    const keys = async (list, gap = 160) => { for (const k of list) { await page.keyboard.press(k); await page.waitForTimeout(gap); } };
    if (id === '2048') {
      await keys(Array.from({ length: 12 }, () => ['ArrowLeft', 'ArrowDown', 'ArrowRight', 'ArrowDown']).flat(), 90);
    } else if (id === 'snake') {
      await page.waitForTimeout(500);
      await keys(['ArrowDown'], 700);
      await keys(['ArrowLeft'], 500);
    } else if (id === 'stack') {
      // Timed by the rules (main-site/js/game-stack.js): a slab starts at the left of its swing
      // (centre w / 2 - 150) and slides at 380 a second, 6 faster each slab. Most land right on top;
      // two a little off, so some is cut away.
      let c = 500, w = 400;
      await page.click('#gameRestart'); // the swing starts with the round, so start one now
      for (const [i, off] of [0, 0, 120, 0, -110, 0].entries()) {
        const speed = 380 + 6 * i;
        const x = c + off * speed / 1000;
        await page.waitForTimeout(((x - (w / 2 - 150)) / speed) * 1000);
        await keys(['Space'], 0);
        const d = x - c;
        if (Math.abs(d) > 20) { w -= Math.abs(d); c += d / 2; }
      }
      await page.waitForTimeout(700);
    } else if (id === 'blocks') {
      const drops = [['ArrowLeft', 'ArrowLeft', 'ArrowLeft', 'ArrowLeft'], ['ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowRight'], [], ['ArrowUp', 'ArrowLeft', 'ArrowLeft'], ['ArrowRight', 'ArrowRight'], ['ArrowUp', 'ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowRight'], ['ArrowLeft', 'ArrowLeft', 'ArrowLeft', 'ArrowLeft', 'ArrowLeft']];
      for (const d of drops) { await keys(d, 60); await keys(['Space'], 250); }
      await page.waitForTimeout(1200);
    } else if (id === 'pairs') {
      // Three pairs found (the faces are in the page), then two cards turned up that don't match.
      const faces = await page.$$eval('#gameField .prCard .prFace', (fs) => fs.map((f) => f.innerHTML));
      const cards = await page.$$('#gameField .prCard');
      const done = new Set();
      for (let i = 0; i < faces.length && done.size < 6; i++) {
        if (done.has(i)) continue;
        const j = faces.findIndex((f, k) => k !== i && f === faces[i]);
        await cards[i].click(); await page.waitForTimeout(300);
        await cards[j].click(); await page.waitForTimeout(600);
        done.add(i); done.add(j);
      }
      const rest = faces.map((_, i) => i).filter((i) => !done.has(i));
      const a = rest[0];
      const b = rest.find((i) => faces[i] !== faces[a]);
      await cards[a].click(); await page.waitForTimeout(300);
      await cards[b].click(); await page.waitForTimeout(450);
    } else if (id === 'station') {
      await page.waitForTimeout(9000);
    } else if (id === 'lines') {
      await page.waitForTimeout(600); // the first question
    } else if (id === 'wordrain') {
      await page.waitForTimeout(7000);
    } else if (id === 'flow') {
      // The first two puzzles by their own solutions, then a bit under half of the third.
      for (const l of [0, 1, 2]) {
        await page.waitForFunction((l) => MiniGames.round()?._test?.level === l && !MiniGames.round()._test.done, l);
        const pts = await page.evaluate((l) => {
          const t = MiniGames.round()._test, q = document.querySelector('.flBoard canvas').getBoundingClientRect();
          return (l < 2 ? t.puzzle.way : t.puzzle.way.slice(0, 22)).map((c) => { const [x, y] = t.spot(c); return [x + q.left, y + q.top]; });
        }, l);
        await page.mouse.move(...pts[0]);
        await page.mouse.down();
        for (const s of pts.slice(1)) await page.mouse.move(...s);
        await page.mouse.up();
      }
      await page.waitForTimeout(200);
    } else if (id === 'queens') {
      // The first two puzzles by their own answers, then three of the third's crowns.
      for (const l of [0, 1, 2]) {
        await page.waitForFunction((l) => MiniGames.round()?._test?.level === l && !MiniGames.round()._test.done, l);
        const pts = await page.evaluate((l) => {
          const t = MiniGames.round()._test, { n, crowns } = t.puzzle, q = document.querySelector('.qnBoard canvas').getBoundingClientRect();
          return crowns.map((x, r) => r * n + x).filter((_, r) => l < 2 || [1, 3, 6].includes(r)).map((c) => { const [x, y] = t.spot(c); return [x + q.left, y + q.top]; });
        }, l);
        for (const s of pts) {
          await page.mouse.click(...s);
          if (!(await page.evaluate(() => MiniGames.round()._test.done))) await page.mouse.click(...s);
        }
      }
      await page.waitForTimeout(200);
    } else if (id === 'livewire') {
      // The first two puzzles, joined by their own solutions; then on the third, the wires through its
      // portals or its mix, and a few more, so some are still to do. want: the kind of puzzle.
      await page.evaluate((w) => { MiniGames.seed(w.seed || 7); MiniGames.round()._test.want = w; }, want);
      await page.click('#gameRestart');
      await page.waitForFunction(() => MiniGames.round()?._test?.level === 0);
      const wire = async (k) => {
        const pts = await page.evaluate((k) => {
          const t = MiniGames.round()._test, q = document.querySelector('.lwBoard canvas').getBoundingClientRect();
          return t.puzzle.wires[k].map((c) => { const [x, y] = t.spot(c); return [x + q.left, y + q.top, t.puzzle.portals.flat().includes(c)]; });
        }, k);
        await page.mouse.move(pts[0][0], pts[0][1]);
        await page.mouse.down();
        for (let i = 1; i < pts.length; i++) {
          if (pts[i][2] && pts[i - 1][2]) { await page.mouse.up(); await page.mouse.move(pts[i][0], pts[i][1]); await page.mouse.down(); } else await page.mouse.move(pts[i][0], pts[i][1]);
        }
        await page.mouse.up();
      };
      for (const l of [0, 1]) {
        await page.waitForFunction((l) => MiniGames.round()._test.level === l, l);
        const n = await page.evaluate(() => MiniGames.round()._test.puzzle.wires.length);
        for (let k = 0; k < n; k++) await wire(k);
      }
      await page.waitForFunction(() => MiniGames.round()._test.level === 2);
      const order = await page.evaluate(() => {
        const { wires, portals, mix } = MiniGames.round()._test.puzzle;
        const first = [...wires.keys()].filter((k) => portals.some((g) => wires[k].includes(g[0])) || (mix && Object.values(mix).includes(k)));
        return [...first, ...[...wires.keys()].filter((k) => !first.includes(k)).slice(0, 2)];
      });
      for (const k of order) await wire(k);
      await page.waitForTimeout(300);
    }
  }
  // games: Mini games (main-site/js/games.js; docs/mini-games-spec.md), from Help and extras: the
  // picker with a few bests (light and dark), each game a few moves into its round on a seeded random,
  // and a round of 2048 over with its coins. Always still.
  if (want('games')) {
    const extra = {
      sgbus_coins: JSON.stringify({ balance: 230, log: [], spins: 1 }),
      sgbus_games: JSON.stringify({ best: { 2048: 3120, snake: 42, pairs: 610, lines: 520 }, played: {} }),
    };
    for (const dark of [false, true]) {
      const { ctx, page } = await open(browser, { width: 420, height: 940, extra: dark ? { ...extra, 'sgbus.mode': 'dark' } : extra, still: true });
      await settingsGroup(page, 'help');
      if (!dark) await el(page, '#settingsGames', 'settings-games-button.png');
      await page.click('#settingsGames');
      await page.waitForTimeout(500);
      await page.setViewportSize({ width: 420, height: 1400 }); // tall enough for all eleven cards
      await page.waitForTimeout(300);
      await el(page, '#settingsModal .modal', dark ? 'settings-games-dark.png' : 'settings-games.png');
      await page.setViewportSize({ width: 420, height: 940 });
      if (!dark) {
        // Live Wire once for each kind of puzzle: with portals, a mix, a diagonal one, and one in two parts.
        const wires = [['', { diagonal: false, twist: 'portals' }], ['-mix', { diagonal: false, twist: 'mix' }], ['-diagonal', { diagonal: true, twist: 'portals', seed: 8 }], ['-parts', { diagonal: false, twist: 'parts' }]];
        for (const [id, more = '', want] of [...['2048', 'snake', 'stack', 'blocks', 'pairs', 'station', 'lines', 'wordrain', 'flow', 'queens'].map((x) => [x]), ...wires.map(([m, w]) => ['livewire', m, w])]) {
          await page.evaluate(() => MiniGames.seed(7));
          await page.click(`#gamesPicker [data-game="${id}"]`);
          await page.waitForFunction(() => document.getElementById('gameVeil').hidden, null, { timeout: 8000 }).catch(() => {});
          // A little of each game played, so the shot shows a round under way.
          await page.waitForTimeout(400);
          await playGame(page, id, want);
          await page.evaluate(() => MiniGames.pause());
          await page.mouse.move(1, 1);
          await page.evaluate(() => { document.getElementById('gameVeil').hidden = true; document.querySelectorAll('.coinToast').forEach((t) => t.remove()); document.activeElement?.blur?.(); });
          await el(page, '#settingsModal .modal', `game-${id}${more}.png`);
          if (id === '2048') {
            await page.evaluate(() => MiniGames.round()?.finish());
            await page.waitForTimeout(400);
            await page.evaluate(() => document.querySelectorAll('.coinToast').forEach((t) => t.remove()));
            await el(page, '#settingsModal .modal', 'game-over.png');
          }
          await page.goBack();
          await page.waitForTimeout(400);
        }
      }
      await ctx.close();
    }
  }
  // coins-no-egg: every Easter egg found (main-site/js/coins.js's #coinEggGone), so the wheel's egg
  // slice gives coins and the note under it says why, with Prestige offered under it; the event
  // colours already theirs. Always still.
  if (want('coins-no-egg')) {
    const { ctx, page } = await open(browser, { width: 420, height: 1400, extra: { sgbus_coins: JSON.stringify({ balance: 230, log: [], spins: 1 }) }, still: true });
    await page.evaluate(() => { window.EventColours.due = () => null; for (const id of Eggs.all) Eggs.found(id); });
    await settingsGroup(page, 'help');
    await page.waitForTimeout(500);
    await page.evaluate(() => { document.querySelectorAll('.modal:not(.hidden)').forEach((m) => window.closeModal && m.id && window.closeModal(m.id)); });
    await page.waitForTimeout(300);
    await el(page, '#coinsBox', 'settings-coins-no-egg.png');
    await ctx.close();
  }
  // coins-prestige: after a prestige (main-site/js/eggs.js, Eggs.prestige): the level beside the
  // eggs count, the egg slot back on the wheel, and what it did said under the wheel. The button
  // pressed for real, with the feat picked as the last one not done. Always still.
  if (want('coins-prestige')) {
    const { ctx, page } = await open(browser, { width: 420, height: 1400, extra: { sgbus_coins: JSON.stringify({ balance: 330, log: [], spins: 1 }) }, still: true });
    page.on('dialog', (d) => d.accept());
    await page.evaluate(() => { window.EventColours.due = () => null; for (const id of Eggs.all) Eggs.found(id); });
    await settingsGroup(page, 'help');
    await page.waitForTimeout(500);
    await page.evaluate(() => { window.__random = Math.random; Math.random = () => 0.99; });
    await page.click('#coinPrestigeBtn');
    await page.evaluate(() => { Math.random = window.__random; });
    await page.waitForTimeout(500);
    await page.evaluate(() => { window.Confetti?.stop?.(); document.getElementById('coinsBox').scrollIntoView({ block: 'start' }); });
    await page.waitForTimeout(800);
    await el(page, '#coinsBox', 'settings-coins-prestige.png');
    await ctx.close();
  }
  // past-trips: trips from before uwuCoins (main-site/js/retrofit.js), as Your trips kept them in
  // October, each seen boarding by the location: the window saying what they earned, Achievements
  // after, simulatePastTrips() in the console, and the celebration for someone whose past trips
  // rode every line. Always still.
  if (want('past-trips')) {
    const HOUR = 3600 * 1000;
    const oct = (d, h, m = 0) => Date.parse(`2026-10-${String(d).padStart(2, '0')}T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00+08:00`);
    const ride = (kind, route, from, to, rideMin, op = 'SBST') => ({
      kind, route, ...(kind === 'train' ? { color: '', lrt: ['BP', 'SK', 'PG'].includes(route) } : { op }),
      from, to, waitMin: 4, rideMin, waitMeasured: true, rideMeasured: kind === 'bus', done: true,
    });
    const trip = (id, startedAt, hours, from, to, legs) => ({ id: `past-${id}`, startedAt, endedAt: startedAt + hours * HOUR, title: '', from, to, arrived: true, walkMin: 6, legs });
    const woodlands = { label: 'W\'lands Train Checkpt', lat: 1.442783, lng: 103.769356 };
    const cantonment = { label: 'Cantonment', lat: 1.273115, lng: 103.837028 };
    const tampinesHub = { label: 'Our Tampines Hub', lat: 1.353134, lng: 103.940408 };
    // Two weeks of mornings to work, the gym on a Sunday, down the old railway one Saturday and
    // the long way round to the airport the next.
    const trips = [
      ...[12, 13, 14, 15, 16, 19, 20, 21, 22, 23].map((d) => trip(`work-${d}`, oct(d, 8, 5), 0.7, P.bedokMall, P.raffles, [ride('train', 'EW', 'Bedok', 'Raffles Place', 24)])),
      trip('gym', oct(18, 10), 0.6, P.bedokMall, tampinesHub, [ride('bus', '69', 'Bedok Int', 'Our Tampines Hub', 25)]),
      trip('ktm', oct(11, 9), 1.1, woodlands, cantonment, [ride('train', 'TE', 'Woodlands', 'Outram Park', 38)]),
      trip('long', oct(25, 9), 3.2, woodlands, P.changi, [ride('bus', '858', 'Woodlands Int', 'Changi Airport', 150, 'SMRT')]),
    ];
    const extra = { sgbus_retrofit: null, sgbus_trips: JSON.stringify(trips), sgbus_eggs_told: JSON.stringify(['colours', 'phone']) };
    let { ctx, page } = await open(browser, { width: 420, height: 1800, extra, still: true });
    const logs = [];
    page.on('console', (m) => { if (m.type() === 'log') logs.push(m.text()); });
    // It waits for the bus routes and the app before it says anything.
    await page.waitForFunction(() => !document.getElementById('eggModal').classList.contains('hidden'), null, { timeout: 30000 });
    await page.waitForTimeout(600);
    await page.evaluate(() => window.Confetti?.stop?.());
    await page.waitForTimeout(600);
    await el(page, '#eggModal .modal', 'past-trips.png');
    await page.evaluate(() => window.closeModal('eggModal'));
    await page.waitForTimeout(400);
    // Achievements after: the lines and buses from those trips, and the two feats done.
    await settingsGroup(page, 'help');
    await page.evaluate(() => document.getElementById('coinAchievements').click());
    await page.waitForTimeout(700);
    await el(page, '[data-settings-group="achievements"]', 'past-trips-achievements.png');
    await drawConsole(browser, { 'console-past-trips.png': await typeAll(page, logs, ['simulatePastTrips()']) });
    await ctx.close();

    // Every line ridden on past trips: the celebration says what they earned.
    const lines = [['NS', 'Yishun', 'Orchard', 30], ['NE', 'Punggol', 'Dhoby Ghaut', 28], ['CC', 'Dhoby Ghaut', 'HarbourFront', 22], ['DT', 'Bugis', 'Botanic Gardens', 16],
      ['TE', 'Woodlands', 'Orchard', 26], ['BP', 'Choa Chu Kang', 'Bukit Panjang', 12], ['SK', 'Sengkang', 'Rumbia', 8], ['PG', 'Punggol', 'Damai', 6]];
    const everyLine = [
      ...trips,
      ...lines.map(([line, from, to, min], i) => trip(`line-${line}`, oct(1 + i, 10), 1, P.bedokMall, P.raffles, [ride('train', line, from, to, min)])),
    ];
    ({ ctx, page } = await open(browser, { width: 420, height: 900, extra: { ...extra, sgbus_trips: JSON.stringify(everyLine) }, still: true }));
    await page.waitForFunction(() => window.Celebrate?.running(), null, { timeout: 30000 });
    await page.waitForTimeout(6000);
    // Drawn in software where there's no GPU, each frame slowly: given longer.
    await page.screenshot({ path: OUT + 'past-trips-celebration.png', timeout: 180000 });
    console.log('wrote past-trips-celebration.png 420 900');
    await ctx.close();
  }
  // Your colours (main-site/js/colours.js, js/wheel.js): the wheel, presets and preview in Theme,
  // then the app in a colour picked, light and dark. Always still.
  if (want('colours')) {
    const unlocked = {
      sgbus_eggs: JSON.stringify({ up: Date.now(), down: Date.now() }),
      sgbus_colours_unlocked: String(Date.now()),
      sgbus_eggs_told: JSON.stringify(['colours']),
    };
    let { ctx, page } = await open(browser, { width: 420, height: 2400, extra: unlocked, still: true });
    await page.click('#themeBtn');
    await page.waitForTimeout(600);
    await page.evaluate(() => document.querySelector('#colourPresets [data-colour-preset="sunset"]')?.click());
    await page.waitForTimeout(400);
    await el(page, '#customColours', 'theme-your-colours.png');
    await ctx.close();
    for (const mode of ['light', 'dark']) {
      const picked = { ...unlocked, 'sgbus.mode': mode };
      ({ ctx, page } = await open(browser, { width: 420, height: 1100, hash: '#84009', extra: picked, still: true }));
      await page.evaluate(() => { Colours.open(); });
      await page.waitForTimeout(400);
      await page.evaluate(() => { document.querySelector('#colourPresets [data-colour-preset="sunset"]').click(); document.getElementById('colourKeep').click(); });
      await page.evaluate(() => document.querySelectorAll('.modal-backdrop:not(.hidden):not(.docked)').forEach((m) => window.closeModal(m.id)));
      await page.waitForSelector('#services .svc', { timeout: 20000 }).catch(() => console.log('no buses'));
      await page.waitForTimeout(1200);
      await blur(page);
      await page.screenshot({ path: OUT + `your-colours-${mode}.png` });
      console.log(`wrote your-colours-${mode}.png 420 1100`);
      await ctx.close();
    }
  }
  // Shuttle buses in Bus timings (main-site/js/campus.js, script.js): IKEA's and the others
  // suggested as you type, a shuttle's stop with its times live (made up here), and a route's
  // window. Always still.
  if (want('shuttles')) {
    let { ctx, page } = await open(browser, { width: 420, height: 1200, still: true });
    await ctx.route(/\/api\/shuttle-live\?/, (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ eta: 6, buses: [], at: Date.now() }) }));
    await page.evaluate(() => MainScreen.open('timings'));
    await page.fill('#q', 'ikea');
    await page.waitForSelector('#acList:not([hidden]) [data-campus-stop]', { timeout: 20000 }).catch(() => console.log('no shuttle stops'));
    await page.waitForTimeout(600);
    await cardDown(page, '.searchWrap', '#acList', 'search-shuttles.png');
    await page.click('#acList [data-campus-stop="ikea-tampines"]');
    await page.waitForSelector('#campusSvc .campusLive:not([hidden])', { timeout: 20000 }).catch(() => console.log('no live'));
    await page.waitForTimeout(800);
    await blur(page);
    await cardDown(page, '#resultCard', '#campusSvc', 'timings-shuttle-stop.png');
    await page.fill('#q', 'A1');
    await page.press('#q', 'Enter');
    await page.waitForSelector('#campusRouteModal:not(.hidden)', { timeout: 20000 }).catch(() => console.log('no route'));
    await page.waitForTimeout(600);
    await el(page, '#campusRouteModal .modal', 'shuttle-route.png');
    await ctx.close();
  }
  // Navigate with a shuttle on the way (main-site/js/nav-core/campus.js): from NUS's BIZ 2 to
  // Woodlands, NUS's A1 to the Circle Line first. /api/nav answered with this checkout's own
  // router, as the live site may not have the shuttles yet. Always still.
  if (want('nav-shuttle')) {
    const { pathToFileURL } = require('url');
    const fs = require('fs');
    const site = path.resolve(__dirname, '../../main-site');
    const core = (f) => import(pathToFileURL(path.join(site, 'js/nav-core', f)).href);
    const [{ buildGraph }, { planFor }] = await Promise.all([core('network.js'), core('plan.js')]);
    const j = (f) => JSON.parse(fs.readFileSync(path.join(site, f), 'utf8'));
    const [stops, routes] = await Promise.all(['bus-stops', 'bus-routes'].map((p) => fetch(`https://sgbus.uwuapps.org/api/${p}`).then((r) => r.json())));
    const graph = buildGraph(j('data/rail.json'), stops, routes, { campus: { nus: j('data/campus/nus.json'), ntu: j('data/campus/ntu.json'), config: j('data/campus/config.json'), shuttles: j('data/campus/shuttles.json') } });
    const biz2 = { label: 'NUS Business School (BIZ 2)', lat: 1.29337, lng: 103.77516 };
    const woodlands = { label: 'Woodlands station', lat: 1.43718, lng: 103.78696 };
    const { options } = planFor(graph, biz2, woodlands, { mode: 'leave', ms: STILL_AT.getTime() }, null, {});
    const { ctx, page } = await open(browser, { width: 420, height: 1700, still: true });
    await ctx.route(/\/api\/nav\?/, (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ options, onemap: false, alerts: { lines: [] }, when: { mode: 'now', ms: STILL_AT.getTime() }, traffic: null, others: {} }) }));
    await page.evaluate(([a, b]) => { location.hash = `#nav/${a}/${b}`; }, [enc(biz2), enc(woodlands)]);
    await idle(page, '#navBody');
    await blur(page);
    await cardDown(page, N, '#navBody', 'nav-shuttle-list.png');
    const first = await page.$('[data-nav-option="0"]');
    if (first) await first.click();
    await page.waitForTimeout(1500);
    await blur(page);
    await cardDown(page, N, '#navBody', 'nav-shuttle.png');
    await ctx.close();
  }
  // Settings' Shuttle buses (main-site/script.js): Free only, or Free and paid. Always still.
  if (want('shuttle-setting')) {
    const { ctx, page } = await open(browser, { width: 420, height: 2400, still: true });
    await settingsGroup(page, 'navigate');
    const a = await page.locator('#settingsModal .modal-section-label', { hasText: 'Shuttle buses' }).boundingBox();
    const b = await page.locator('[data-shuttles="paid"]').locator('xpath=../following-sibling::p[1]').boundingBox();
    const m = await page.locator('#settingsModal .modal').boundingBox();
    await page.screenshot({ path: OUT + 'settings-shuttles.png', clip: { x: m.x, y: a.y - 12, width: m.width, height: b.y + b.height + 12 - (a.y - 12) } });
    console.log('wrote settings-shuttles.png');
    await ctx.close();
  }
  // The guide's secret pages (web/easter-eggs.md, web/secret-features.md, web/console.md), shown
  // by triple clicking Web app: advanced in its sidebar. Always still.
  // eggs: the feat windows, the every-line celebration, the wheel landing on an egg, and
  // Navigate set for the loop and old railway feats, planned with this checkout's own router.
  if (want('eggs')) {
    const told = { sgbus_eggs_told: JSON.stringify(['colours', 'phone']) };
    let { ctx, page } = await open(browser, { width: 420, height: 900, extra: told, still: true });
    for (const id of ['up', 'down', 'long', 'ktm', 'loop']) {
      await page.evaluate((f) => Eggs.feat(f), id);
      // Its confetti stopped, and its coins' chip gone, so the words read.
      await page.waitForTimeout(600);
      await page.evaluate(() => window.Confetti?.stop?.());
      await page.waitForTimeout(3200);
      await el(page, '#eggModal .modal', `secret-feat-${id}.png`);
      await page.evaluate(() => window.closeModal('eggModal'));
      await page.waitForTimeout(400);
    }
    await ctx.close();

    // The celebration, in 3D where it can be, a moment in so the network's up and turning.
    ({ ctx, page } = await open(browser, { width: 420, height: 900, extra: told, still: true }));
    await page.evaluate(() => simulateAllLines('3d'));
    await page.waitForTimeout(6000);
    await page.screenshot({ path: OUT + 'secret-celebration.png' });
    console.log('wrote secret-celebration.png 420 900');
    await ctx.close();

    // The wheel on its egg: the first spin lands on the egg slice (0), and the egg it gives is
    // Down the old railway, the last of the six.
    ({ ctx, page } = await open(browser, { width: 420, height: 1800, extra: { ...told, sgbus_coins: JSON.stringify({ balance: 340, log: [], spins: 3 }), sgbus_feats: JSON.stringify({ ktm: Date.now() }) }, still: true }));
    await settingsGroup(page, 'help');
    await page.evaluate(() => {
      const picks = [0, 0.99];
      const real = Math.random;
      Math.random = () => (picks.length ? picks.shift() : real());
      document.getElementById('coinsBox').scrollIntoView({ block: 'start' });
      document.getElementById('coinSpin').click();
    });
    await page.waitForTimeout(4500);
    await page.evaluate(() => window.Confetti?.stop?.());
    await page.waitForTimeout(800);
    await el(page, '#coinsBox', 'secret-wheel-egg.png');
    await ctx.close();

    // Navigate set for a feat: back where it started by way of a stop, and between two of the old
    // railway's places. The ways are this checkout's router's, at STILL_AT.
    const { pathToFileURL } = require('url');
    const fs = require('fs');
    const site = path.resolve(__dirname, '../../main-site');
    const core = (f) => import(pathToFileURL(path.join(site, 'js/nav-core', f)).href);
    const [{ buildGraph }, { planFor, planViaFor }, { joinWays }] = await Promise.all([core('network.js'), core('plan.js'), core('via.js')]);
    const j = (f) => JSON.parse(fs.readFileSync(path.join(site, f), 'utf8'));
    const [stops, routes] = await Promise.all(['bus-stops', 'bus-routes'].map((a) => liveJson(a)));
    const graph = buildGraph(j('data/rail.json'), stops, routes, { campus: { nus: j('data/campus/nus.json'), ntu: j('data/campus/ntu.json'), config: j('data/campus/config.json'), shuttles: j('data/campus/shuttles.json') } });
    const when = { mode: 'leave', ms: STILL_AT.getTime() };
    const shoot = async (from, to, via, name) => {
      let options;
      if (via) {
        const { first, second, fits } = planViaFor(graph, from, via, to, when, null, {});
        options = joinWays(first.options, second.options, via, { fits });
      } else {
        ({ options } = planFor(graph, from, to, when, null, {}));
      }
      const { ctx, page } = await open(browser, { width: 420, height: 1700, still: true });
      await ctx.route(/\/api\/nav\?/, (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ options, onemap: false, alerts: { lines: [] }, when: { mode: 'now', ms: STILL_AT.getTime() }, traffic: null, others: {}, ...(via && { via: { lat: via.lat, lng: via.lng } }) }) }));
      await page.evaluate((h) => { location.hash = h; }, `#nav/${enc(from)}/${enc(to)}${via ? `/via/${enc(via)}` : ''}`);
      await idle(page, '#navBody');
      await blur(page);
      const ways = page.locator('#navBody [data-nav-option]');
      const last = (await ways.count()) > 1 ? ways.nth(1) : ways.first();
      const c = await page.locator(N).boundingBox();
      const b = await last.boundingBox();
      await page.screenshot({ path: OUT + name, clip: { x: c.x, y: c.y, width: c.width, height: b.y + b.height + 16 - c.y } });
      console.log('wrote', name, Math.round(c.width), Math.round(b.y + b.height + 16 - c.y));
      await ctx.close();
    };
    await shoot(P.bedokMall, P.bedokMall, { label: 'Tampines Mall', lat: 1.352448, lng: 103.944832 }, 'secret-loop-nav.png');
    await shoot({ label: 'Cantonment station', lat: 1.273115, lng: 103.837028 }, { label: 'King Albert Park station', lat: 1.33566, lng: 103.78416 }, null, 'secret-ktm-nav.png');
  }
  // secrets: Your colours with every preset and the eggs found in Theme, and Your phone's colours
  // in the 2.x Android app (a made-up wallpaper's palette). Material You is no longer a secret
  // (5 November 2026): the Android app's own, with no unlock.
  if (want('secrets')) {
    const allEggs = Object.fromEntries(['lines', 'up', 'down', 'loop', 'long', 'ktm', 'first', 'hundred', 'ends'].map((id) => [id, Date.now()]));
    const found = { sgbus_feats: JSON.stringify(allEggs), sgbus_eggs: JSON.stringify(allEggs), sgbus_colours_unlocked: String(Date.now()), sgbus_eggs_told: JSON.stringify(['colours', ...Object.keys(allEggs).map((id) => `feat:${id}`)]) };
    let { ctx, page } = await open(browser, { width: 420, height: 2600, extra: found, still: true });
    await page.click('#themeBtn');
    await page.waitForTimeout(600);
    await page.evaluate(() => document.querySelector('#colourPresets [data-colour-preset="ktm"]')?.click());
    await page.waitForTimeout(400);
    await el(page, '#customColours', 'secret-your-colours.png');
    await el(page, '#eggsFound', 'secret-eggs-found.png');
    await ctx.close();

    // A warm wallpaper's Material You palettes, tone by tone, as SgBusPlugin.phoneColours reads them.
    const hex = (h, s, l) => {
      const a = s * Math.min(l, 1 - l);
      const f = (n) => { const k = (n + h / 30) % 12; return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, '0'); };
      return `#${f(0)}${f(8)}${f(4)}`;
    };
    const tones = (h, s) => Object.fromEntries([0, 10, 50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 1000].map((t) => [String(t), hex(h, t === 0 || t === 1000 ? 0 : s, 1 - t / 1000)]));
    const palettes = { accent1: tones(18, 0.62), accent2: tones(18, 0.25), accent3: tones(48, 0.45), neutral1: tones(18, 0.08), neutral2: tones(18, 0.14) };
    const answers = { ...APP_ANSWERS, 'SgBus.info': { ...APP_ANSWERS['SgBus.info'], version: '2.3.0', features: [...APP_FEATURES, 'phonecolours'] }, 'SgBus.phoneColours': palettes };
    const phone = { ...found };
    ({ ctx, page } = await open(browser, { width: 420, height: 2600, extra: phone, app: true, answers, still: true }));
    await page.click('#themeBtn');
    await page.waitForTimeout(1200);
    await el(page, '#phoneColours', 'secret-phone-colours.png');
    await ctx.close();
    ({ ctx, page } = await open(browser, { width: 420, height: 1100, hash: '#84009', extra: phone, app: true, answers, still: true }));
    await page.evaluate(() => Colours.usePhone());
    await page.waitForSelector('#services .svc', { timeout: 20000 }).catch(() => console.log('no buses'));
    await page.waitForTimeout(1200);
    await blur(page);
    await page.screenshot({ path: OUT + 'secret-phone-app.png' });
    console.log('wrote secret-phone-app.png 420 1100');
    await ctx.close();
  }
  // material: the Material You look in the Android app, in Theme, then the app in it, in a warm
  // wallpaper's colours (as secrets' phone shots), with Bedok Int's timings and Theme as a sheet.
  if (want('material')) {
    const allEggs = Object.fromEntries(['lines', 'up', 'down', 'loop', 'long', 'ktm'].map((id) => [id, Date.now()]));
    const hex = (h, s, l) => {
      const a = s * Math.min(l, 1 - l);
      const f = (n) => { const k = (n + h / 30) % 12; return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, '0'); };
      return `#${f(0)}${f(8)}${f(4)}`;
    };
    const tones = (h, s) => Object.fromEntries([0, 10, 50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 1000].map((t) => [String(t), hex(h, t === 0 || t === 1000 ? 0 : s, 1 - t / 1000)]));
    const palettes = { accent1: tones(18, 0.62), accent2: tones(18, 0.25), accent3: tones(48, 0.45), neutral1: tones(18, 0.08), neutral2: tones(18, 0.14) };
    const answers = { ...APP_ANSWERS, 'SgBus.info': { ...APP_ANSWERS['SgBus.info'], version: '2.3.0', features: [...APP_FEATURES, 'phonecolours'] }, 'SgBus.phoneColours': palettes };
    const now = String(Date.now());
    const material = {
      sgbus_feats: JSON.stringify(allEggs), sgbus_eggs: JSON.stringify(allEggs),
      sgbus_colours_unlocked: now,
      sgbus_eggs_told: JSON.stringify(['colours', ...Object.keys(allEggs).map((id) => `feat:${id}`)]),
    };
    let { ctx, page } = await open(browser, { width: 420, height: 2600, extra: material, app: true, answers, still: true });
    await page.click('#themeBtn');
    await page.waitForTimeout(1200);
    await el(page, '#materialLook', 'secret-material.png');
    await ctx.close();
    const look = { ...material, sgbus_look: 'material' };
    ({ ctx, page } = await open(browser, { width: 420, height: 1100, hash: '#84009', extra: look, app: true, answers, still: true }));
    await page.evaluate(() => Colours.usePhone());
    await page.waitForSelector('#services .svc', { timeout: 20000 }).catch(() => console.log('no buses'));
    await page.waitForTimeout(1200);
    await blur(page);
    await page.screenshot({ path: OUT + 'secret-material-app.png' });
    console.log('wrote secret-material-app.png 420 1100');
    await page.click('#themeBtn');
    await page.waitForTimeout(800);
    await page.screenshot({ path: OUT + 'secret-material-sheet.png' });
    console.log('wrote secret-material-sheet.png 420 1100');
    await ctx.close();
    // The usual look beside it, the same stop and colours, for comparing.
    ({ ctx, page } = await open(browser, { width: 420, height: 1100, hash: '#84009', extra: material, app: true, answers, still: true }));
    await page.evaluate(() => Colours.usePhone());
    await page.waitForSelector('#services .svc', { timeout: 20000 }).catch(() => console.log('no buses'));
    await page.waitForTimeout(1200);
    await blur(page);
    await page.screenshot({ path: OUT + 'secret-material-usual.png' });
    console.log('wrote secret-material-usual.png 420 1100');
    await ctx.close();
  }
  // console: each simulate command typed in the browser's console, with what it really answers
  // and logs, drawn as Chrome's console draws it; then what it does in the app.
  if (want('console')) {
    const told = { sgbus_eggs_told: JSON.stringify(['colours', 'phone']), sgbus_coins: JSON.stringify({ balance: 230, log: [], spins: 1 }) };
    let { ctx, page } = await open(browser, { width: 420, height: 900, extra: told, still: true });
    const logs = [];
    page.on('console', (m) => { if (m.type() === 'log') logs.push(m.text()); });
    const typed = (cmds) => typeAll(page, logs, cmds);
    const shots = {
      'console-help.png': await typed(['simulateHelp()']),
      'console-coins.png': await typed(['simulateCoins()', 'simulateCoins(500)', 'simulateCoins(-30)', "simulateCoins('set', 1000)"]),
      'console-rides.png': await typed(["simulateRide('12', '34', '56', 'NE')", "simulateRide('undo')"]),
      'console-eggs.png': await typed(["simulateEgg('ktm')", "simulateEgg('ktm', 'egg')", "simulateEgg('all')", "simulateEgg('all', 'egg')", "simulateEgg('undo')"]),
      'console-lines.png': await typed(["simulateAllLines('help')"]),
    };
    await ctx.close();

    await drawConsole(browser, shots);

    // What they do: 1000 uwuCoins and the coin floating up over the wheel, and Achievements after
    // three of the five buses.
    ({ ctx, page } = await open(browser, { width: 420, height: 900, extra: told, still: true }));
    await settingsGroup(page, 'help');
    await page.evaluate(() => document.getElementById('coinsBox').scrollIntoView({ block: 'start' }));
    await page.waitForTimeout(400);
    await page.evaluate(() => simulateCoins('set', 1000));
    await page.waitForTimeout(700);
    await page.screenshot({ path: OUT + 'console-coins-app.png' });
    console.log('wrote console-coins-app.png 420 900');
    await page.waitForTimeout(3000);
    await page.evaluate(() => simulateRide('12', '34', '56', 'NS', 'EW', 'NE'));
    await page.waitForTimeout(300);
    await page.evaluate(() => document.getElementById('coinAchievements').click());
    await page.waitForTimeout(700);
    await el(page, '[data-settings-group="achievements"]', 'console-rides-app.png');
    await ctx.close();
  }
  // 2 November 2026's (Augy's list): Help and extras' uwuCoins switches, the first open's three
  // ways to start, the three new feats in Achievements and one's window, Report a bug with
  // pictures, and a Circle Line ride's way round on a trip. None needs live data.
  if (want('coins-switch')) {
    const { ctx, page } = await open(browser, { width: 420, height: 1600 });
    await settingsGroup(page, 'help');
    const box = await page.evaluate(() => {
      const top = document.querySelector('[data-i18n="coins.showTitle"]');
      top.scrollIntoView({ block: 'start' });
      const a = top.getBoundingClientRect();
      const b = document.getElementById('coinsPopsSetting').getBoundingClientRect();
      const card = top.closest('.modal').getBoundingClientRect();
      return { x: card.x, y: a.y - 12, width: card.width, height: b.bottom + 12 - (a.y - 12) };
    });
    await page.screenshot({ path: OUT + 'settings-coins-switches.png', clip: box });
    console.log('wrote settings-coins-switches.png', Math.round(box.width), Math.round(box.height));
    await ctx.close();
  }
  if (want('setup')) {
    // Setup's pages (main-site/js/setup.js) for someone new: the shots are the whole screen.
    const { ctx, page } = await open(browser, { width: 420, height: 900, extra: { sgbus_first_run: 'ask', sgbus_setup: 'new', sgbus_name: null, sgbus_home: null, sgbus_work: null } });
    // A headless browser says Notifications are refused; a new phone's browser hasn't been asked.
    await ctx.addInitScript(() => { Object.defineProperty(Notification, 'permission', { get: () => 'default' }); });
    await page.reload();
    await page.waitForSelector('#setupRoot', { timeout: 15000 });
    await page.waitForTimeout(500);
    const shot = async (name) => {
      await page.evaluate(() => document.activeElement?.blur());
      await page.waitForTimeout(300);
      await page.screenshot({ path: OUT + name });
      console.log('wrote', name);
    };
    await shot('setup-language.png');
    await page.click('#setupRoot .setupNext');
    await page.click('#setupRoot .setupBrand[data-theme-id="not-green-2"]');
    await shot('setup-theme.png');
    await page.click('#setupRoot .setupNext');
    await shot('setup-amount.png');
    await page.click('#setupRoot .setupNext');
    await shot('setup-permissions.png');
    // Home and Work: Home set to Bedok Mall, as the app's setup-places has it; Work not set.
    await page.click('#setupRoot .setupNext');
    await page.evaluate(() => LS.setPlace('home', { label: 'Bedok Mall', lat: 1.324736, lng: 103.929256 }));
    await shot('setup-places.png');
    // About you: Sam, and a birthday that isn't today (no confetti). The date field writes it as
    // the browser's own language does: LANG=en_GB.UTF-8 gives Singapore's 14/03/2001.
    await page.click('#setupRoot .setupNext');
    await page.fill('#setupName', 'Sam');
    await page.fill('#setupBirthday', '2001-03-14');
    await shot('setup-you.png');
    await ctx.close();
  }
  if (want('feats-new')) {
    const now = Date.now();
    const extra = {
      sgbus_feats: JSON.stringify({ ktm: now - 86400000 }),
      sgbus_feat_marks: JSON.stringify({ first: { '01012': now }, ends: { EW33: now, TE1: now, CG2: now } }),
      sgbus_rides: JSON.stringify({ lines: Object.fromEntries(['NS', 'EW', 'NE', 'CC', 'DT', 'TE'].map((l, i) => [l, { n: 4 + i, first: now, last: now }])), buses: Object.fromEntries(['12', '34', '56', '60', '14', '222'].map((b, i) => [b, { n: 3 + i * 2, first: now, last: now }])), trips: [] }),
      sgbus_eggs_told: JSON.stringify(['feat:ktm']),
    };
    let { ctx, page } = await open(browser, { width: 420, height: 2600, extra });
    await settingsGroup(page, 'help');
    await page.evaluate(() => document.getElementById('coinAchievements').click());
    await page.waitForTimeout(700);
    await el(page, '[data-settings-group="achievements"]', 'achievements-new-feats.png');
    await ctx.close();
    ({ ctx, page } = await open(browser, { width: 420, height: 900, extra: { ...extra, sgbus_feat_marks: JSON.stringify({ first: {}, ends: { EW33: now, TE1: now, NE18: now } }) } }));
    await page.evaluate(() => Eggs.rideDone({ kind: 'train', route: 'EW', points: [[1.3343, 103.9632], [1.357338, 103.988565]] }));
    await page.waitForFunction(() => !document.getElementById('eggModal').classList.contains('hidden'));
    // After the coin's floated away.
    await page.waitForTimeout(3600);
    await el(page, '#eggModal .modal', 'feat-ends.png');
    await ctx.close();
  }
  if (want('bug-pictures')) {
    const { ctx, page } = await open(browser, { width: 390, height: 844, touch: true, hash: '#nav' });
    await ctx.route(/\/api\/bug-report$/, (r) => r.fulfill({ status: 204, body: '' }));
    await settingsGroup(page, 'help');
    await page.click('#settingsBug');
    await page.waitForTimeout(800);
    await page.fill('#bugText', 'The trip bar said "You’ve arrived" while I was still waiting for bus 183 at Clementi.');
    await page.fill('#bugContact', '@sam_tan');
    await page.setInputFiles('#bugPicFile', path.resolve(__dirname, '../public/screenshots/web/trip-faster.png'));
    await page.waitForFunction(() => document.querySelectorAll('#bugShots .bugShot').length === 1);
    await page.click('#bugScreenshot');
    await page.waitForFunction(() => document.querySelectorAll('#bugShots .bugShot').length === 2, null, { timeout: 30000 }).catch(() => console.log('no screenshot'));
    await blur(page);
    await page.waitForTimeout(400);
    await el(page, '#bugModal .modal', 'bug-report-pictures.png');
    await ctx.close();
  }

  // 21 November 2026: Navigate's sort, tags, Your bus, live buses and fares; the trip bar's
  // strip; the live map's pins, bubbles and you riding; Settings' Fare type and Preferred buses;
  // a place's buses. Kallang to a home by Aft Waterfront Waves (Bedok Reservoir Road), 228 its
  // bus, planned with this checkout's own router. Always still.
  const HOME = { label: 'Home', lat: 1.3390, lng: 103.9297 };
  const KALLANG = { label: 'Kallang Stn', lat: 1.311532, lng: 103.871372 };
  // GTA VI's window, offered once till 15 December, not over these.
  const homeState = { sgbus_home: JSON.stringify(HOME), sgbus_place_buses: JSON.stringify({ '1.33900,103.92970': ['228'] }), sgbus_gta6_offer: '1', sgbus_ikea_offer: '1' };
  if (want('ux-nov')) {
    const ways = await ownWays();
    const options = ways(KALLANG, HOME);
    const { ctx, page } = await open(browser, { width: 420, height: 2600, still: true, extra: homeState, geo: { latitude: KALLANG.lat, longitude: KALLANG.lng } });
    await answerNav(ctx, options);
    await page.evaluate((h) => { location.hash = h; }, `#nav/${enc(KALLANG)}/${enc(HOME)}`);
    await idle(page, '#navBody');
    await page.waitForFunction(() => document.querySelector('#navBody .wayBus'), null, { timeout: 30000 }).catch(() => console.log('no live buses'));
    await page.waitForTimeout(800);
    await blur(page);
    // The list, from the line saying how many to the third way.
    const top = await page.locator('#navBody > :first-child').boundingBox();
    const third = await page.locator('#navBody .journeyItem >> nth=2').boundingBox();
    await page.screenshot({ path: OUT + 'nav-sort.png', clip: { x: top.x - 8, y: top.y - 10, width: top.width + 16, height: third.y + third.height + 10 - (top.y - 10) } });
    console.log('wrote nav-sort.png', Math.round(top.width + 16), Math.round(third.y + third.height + 20 - top.y));
    // The same, by Least walking.
    await page.click('[data-nav-sort="walk"]');
    await page.waitForTimeout(600);
    await el(page, '#navBody .journeyList', 'nav-sort-walk.png');
    await page.click('[data-nav-sort="best"]');
    await page.waitForTimeout(600);
    // The way on 228 opened: its bus ride, with every bus straight there.
    await page.click('#navBody .journeyItem >> nth=0');
    await page.waitForFunction(() => document.querySelector('#navBody .legLive'), null, { timeout: 30000 }).catch(() => console.log('no leg live'));
    await page.waitForTimeout(800);
    await el(page, '#navBody .stepLeg:has(.legLive)', 'nav-leg-live.png');
    // Its trip, on to the bus: the trip bar's strip.
    await page.click('#navBody [data-nav-action="trip"]');
    await page.waitForTimeout(1000);
    while (await page.evaluate(() => !document.getElementById('tripNext').hidden && !/^Bus/.test(document.getElementById('tripStatus').textContent))) {
      await page.click('#tripNext');
      await page.waitForTimeout(500);
    }
    await page.waitForTimeout(800);
    await el(page, '#tripBar', 'trip-strip.png');
    // On the map: the trip's pins and its bubbles.
    await page.setViewportSize({ width: 400, height: 820 });
    await page.click('#tripMap');
    await page.waitForTimeout(9000);
    await page.screenshot({ path: OUT + 'live-map-trip.png' });
    console.log('wrote live-map-trip.png 400 820');
    // The whole way: its start and end pins, Board 228, and where you get off.
    await page.click('#mapOverview');
    await page.waitForTimeout(6000);
    await page.screenshot({ path: OUT + 'live-map-trip-whole.png' });
    console.log('wrote live-map-trip-whole.png 400 820');
    await ctx.close();
  }
  if (want('ux-nov-settings')) {
    const { ctx, page } = await open(browser, { width: 420, height: 2400, still: true, extra: { ...homeState, sgbus_pref_buses: JSON.stringify(['69']), sgbus_fare_type: JSON.stringify('student') } });
    await settingsGroup(page, 'navigate');
    await page.waitForTimeout(500);
    const a = await page.locator('[data-i18n="settings.fare_type"]').boundingBox();
    const b = await page.locator('[data-i18n="settings.preferred_note"]').boundingBox();
    await page.screenshot({ path: OUT + 'settings-fare.png', clip: { x: a.x - 16, y: a.y - 12, width: b.width + 32, height: b.y + b.height + 12 - (a.y - 12) } });
    console.log('wrote settings-fare.png', Math.round(b.width + 32), Math.round(b.y + b.height + 24 - a.y));
    await page.evaluate(() => closeModal('settingsModal'));
    await page.click('#placesBtn');
    await page.waitForTimeout(500);
    await page.evaluate(() => Places.edit('home'));
    await page.waitForTimeout(600);
    await blur(page);
    await el(page, '#placeFormModal .modal', 'places-buses.png');
    await ctx.close();
  }
  if (want('trip-ccl')) {
    const { ctx, page } = await open(browser, { width: 420, height: 900 });
    await page.evaluate(() => {
      const st = [['Dhoby Ghaut', 1.299169, 103.845799], ['Bras Basah', 1.296978, 103.850715], ['Esplanade', 1.293995, 103.855396], ['Promenade', 1.293444, 103.861076], ['Nicoll Highway', 1.300292, 103.863449], ['Stadium', 1.302847, 103.875417], ['Mountbatten', 1.306106, 103.883175], ['Dakota', 1.307638, 103.888818], ['Paya Lebar', 1.317767, 103.892381]];
      Trip.start({ title: 'To Paya Lebar Square', legs: [{ kind: 'train', label: 'CC Line', route: 'CC', color: '#fa9e0d', to: 'Paya Lebar', points: st.map((x) => [x[1], x[2]]), names: st.map((x) => x[0]), minutes: 14, wait: 3 }], to: { label: 'Paya Lebar Square', lat: 1.3181, lng: 103.8926 } });
    });
    await page.waitForTimeout(800);
    await page.click('#tripToggle');
    await page.waitForTimeout(1200);
    await el(page, '#tripBar', 'trip-ccl.png');
    await ctx.close();
  }
  // trip-station: a station on a trip's timeline opened as a sheet over the trip (main-site/js/trip.js,
  // openStation; js/map-card.js, openSheet): MacPherson, on the Circle Line from Paya Lebar. Always
  // still, with made-up trains, crowd, lifts and doors, never the live ones.
  if (want('trip-station')) {
    const fs = require('fs');
    const rail = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/rail-stations.json'), 'utf8')).stations;
    const st = ['CC9', 'CC10', 'CC11', 'CC12', 'CC13'].map((c) => rail.find((x) => x.codes.includes(c)));
    const day = '2026-10-30';
    const start = Date.parse(`${day}T00:00:00+08:00`);
    const now = Math.round((STILL_AT.getTime() - start) / 1000);
    // Every 5 minutes till just before midnight, so the last train is a late one.
    const run = (m) => Array.from({ length: Math.floor((86340 - now - m * 60) / 300) }, (_, i) => [now + (m + i * 5) * 60, 0, 0, 0]);
    // MacPherson's Circle Line platform, towards Serangoon (its next station), and the Downtown
    // Line's towards Tampines, as /api/trains has them.
    const trains = { day, start, now, live: false, feedAt: null, platforms: [
      { id: 'CC10_A', code: 'CC10', name: 'MacPherson', line: 'CC', colour: '#FA9E0D', platform: 'A', heads: ['Serangoon'], ways: [['CC13']], trains: run(2), first: [19281, 0] },
      { id: 'DT26_B', code: 'DT26', name: 'MacPherson', line: 'DT', colour: '#0354A6', platform: 'B', heads: ['Tampines'], ways: [['DT27']], trains: run(4), first: [20563, 0] },
    ] };
    const crowd = { at: STILL_AT.getTime() - 3 * 60000, stations: { CC10: 'm', DT26: 'l' } };
    const forecast = 'l'.repeat(14) + 'mmhhhm' + 'l'.repeat(16) + 'mmhhm' + 'l'.repeat(7);
    const lifts = { at: STILL_AT.getTime(), lifts: [{ codes: ['CC10', 'DT26'], station: 'MacPherson', id: 'B2L01', desc: 'Exit A street level \u2013 concourse' }] };
    const doors = fs.readFileSync(path.join(ROOT, '../scripts/fixtures/mrt-doors-sample.json'), 'utf8');
    const { ctx, page } = await open(browser, { width: 420, height: 1400, still: true, touch: true });
    const json = (body) => ({ status: 200, contentType: 'application/json', body: typeof body === 'string' ? body : JSON.stringify(body) });
    await ctx.route(/\/api\/trains\?/, (r) => r.fulfill(json(trains)));
    await ctx.route(/\/api\/crowd\?|\/api\/crowd$/, (r) => r.fulfill(json(crowd)));
    await ctx.route(/\/api\/crowd-forecast\?/, (r) => {
      const codes = (new URL(r.request().url()).searchParams.get('codes') || '').split(',').filter(Boolean);
      r.fulfill(json({ day, stations: Object.fromEntries(codes.map((c) => [c, forecast])) }));
    });
    await ctx.route(/\/api\/lifts$/, (r) => r.fulfill(json(lifts)));
    await ctx.route(/\/api\/mrt-doors$/, (r) => r.fulfill(json(doors)));
    await page.evaluate((st) => {
      Trip.start({ title: 'To Serangoon', legs: [{ kind: 'train', label: 'CC Line', route: 'CC', color: '#fa9e0d', to: st[4].name, points: st.map((x) => [x.lat, x.lng]), names: st.map((x) => x.name), minutes: 10, wait: 2 }], to: { label: st[4].name, lat: st[4].lat, lng: st[4].lng } });
    }, st);
    await page.waitForTimeout(800);
    await page.click('#tripToggle');
    await page.waitForTimeout(800);
    await page.click('#tripTimeline [data-tl-station$=",1"]');
    await page.waitForSelector('#stationSheetBody .crowdBox', { timeout: 20000 }).catch(() => console.log('no crowd'));
    await page.waitForSelector('#stationSheetBody .mcDir', { timeout: 20000 }).catch(() => console.log('no trains'));
    await page.waitForTimeout(1200);
    await blur(page);
    // The whole sheet, down to Show on the map, not scrolled inside its 85% of the screen.
    await page.evaluate(() => { document.querySelector('#stationSheet .modal').style.maxHeight = 'none'; });
    await page.waitForTimeout(400);
    await page.screenshot({ path: OUT + 'trip-station-sheet.png' });
    console.log('wrote trip-station-sheet.png 420 1400');
    await ctx.close();
  }
  // A place's form, in its own window since 22 November 2026 (main-site/js/places.js): Save a
  // new place with Jewel found and a name typed. Places' search is the live site's.
  if (want('place-form')) {
    const { ctx, page } = await open(browser, { width: 420, height: 1000, extra: { sgbus_gta6_offer: '1', sgbus_ikea_offer: '1' } });
    await page.click('#placesBtn');
    await page.waitForTimeout(500);
    await page.click('#placeNewBtn');
    await page.waitForTimeout(400);
    await page.type('#placeSearch', 'Jewel Changi Airport', { delay: 30 });
    await page.waitForSelector('#placeSearchAc [data-place], #placeSearchAc .acItem', { timeout: 20000 }).catch(() => console.log('no places found'));
    await page.waitForTimeout(800);
    await page.locator('#placeSearchAc .acItem').first().click();
    await page.fill('#placeName', 'Airport');
    await page.waitForTimeout(300);
    await blur(page);
    await el(page, '#placeFormModal .modal', 'places-new.png');
    await ctx.close();
  }
  // Train times (main-site/js/trains.js), 22 November 2026: a station search's Train times, the
  // station's window, and a Navigate ride's next trains, Our Tampines Hub to NEX planned with
  // this checkout's own router as nav-exits is. Always still. With LTA_ACCOUNT_KEY set, the
  // times are this checkout's api/trains.js, from LTA's timetable for STILL_AT; without, the
  // live site's /api/trains.
  if (want('trains')) {
    const { pathToFileURL } = require('url');
    const site = path.resolve(__dirname, '../../main-site');
    const own = process.env.LTA_ACCOUNT_KEY ? await import(pathToFileURL(path.join(site, 'api/trains.js')).href) : null;
    const index = own ? await own.getTimetable() : null;
    const answerTrains = (ctx, at = STILL_AT) => (own ? ctx.route(/\/api\/trains\?/, (r) => {
      const codes = (new URL(r.request().url()).searchParams.get('codes') || '').split(',');
      r.fulfill({ contentType: 'application/json', body: JSON.stringify(own.answer(index, { timestamp: null, updates: [] }, codes, at.getTime())) });
    }) : null);

    // No GTA 6 offer over it (it takes the focus, and the list closes).
    const quiet = { sgbus_gta6_offer: '1', sgbus_ikea_offer: '1' };
    const { ctx, page } = await open(browser, { width: 420, height: 1100, touch: true, still: true, extra: quiet });
    await answerTrains(ctx);
    await page.click('#timingsBtn');
    await page.waitForTimeout(500);
    await page.type('#q', 'Tampines MRT', { delay: 30 });
    await page.waitForSelector('#acList .acTrains', { timeout: 20000 }).catch(() => console.log('no Train times'));
    await page.waitForTimeout(500);
    const q = await page.locator('#q').boundingBox();
    const list = await page.locator('#acList').boundingBox();
    await page.screenshot({ path: OUT + 'search-trains.png', clip: { x: q.x - 8, y: q.y - 8, width: q.width + 16, height: list.y + list.height + 8 - (q.y - 8) } });
    console.log('wrote search-trains.png', Math.round(q.width + 16), Math.round(list.y + list.height + 16 - q.y));
    await page.click('#acList .acTrains');
    await page.waitForSelector('#trainsBody .trainPlatform', { timeout: 30000 }).catch(() => console.log('no trains'));
    await page.waitForTimeout(600);
    await el(page, '#trainsModal .modal', 'trains-station.png');
    await ctx.close();

    const ways = await ownWays();
    const all = ways(HUB, NEX);
    const byTrain = all.filter((o) => o.legs.some((l) => l.mode === 'train'));
    const second = await open(browser, { width: 420, height: 2400, still: true, extra: quiet });
    await answerTrains(second.ctx);
    await answerNav(second.ctx, [...byTrain, ...all.filter((o) => !byTrain.includes(o))]);
    await second.page.evaluate((h) => { location.hash = h; }, `#nav/${enc(HUB)}/${enc(NEX)}`);
    await idle(second.page, '#navBody');
    await second.page.click('#navBody [data-nav-option="0"]');
    await second.page.waitForSelector('#navBody .legTrains', { timeout: 30000 }).catch(() => console.log('no trains on the ride'));
    await second.page.waitForTimeout(800);
    await blur(second.page);
    await el(second.page, '#navBody .stepLeg:has(.legTrains) >> nth=0', 'nav-trains.png');
    await second.ctx.close();

    // Explorer's station card (main-site/js/map-card.js), "you" at Dhoby Ghaut, which Explorer
    // opens on: each direction's next trains, the last three red, and its last train, over its
    // doors; then the next direction's page. Taken still, as the rest of this group; replaces
    // explorer-live's station shots, which were from before trains were on the card.
    const third = await open(browser, { width: 390, height: 844, touch: true, still: true, geo: { latitude: 1.298786, longitude: 103.84502 }, extra: quiet });
    await answerTrains(third.ctx);
    await third.page.click('#explorerBtn');
    await third.page.waitForTimeout(7000);
    const box = await third.page.locator('#liveMap').boundingBox();
    await third.page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await third.page.waitForSelector('.mcBubble .trainCompact', { timeout: 30000 }).catch(() => console.log('no trains on the card'));
    await third.page.waitForTimeout(1500);
    await third.page.screenshot({ path: OUT + 'explorer-station.png' });
    console.log('wrote explorer-station.png 390 844');
    await third.page.click('.mcArrow[data-mc-step="1"]');
    await third.page.waitForTimeout(800);
    await el(third.page, '.mcBubble', 'explorer-station-next.png');
    await third.ctx.close();

    // Just after midnight, the end of Friday's trains: the window's last trains marked, red.
    const late = new Date('2026-10-31T00:20:00+08:00');
    const fourth = await open(browser, { width: 420, height: 1600, touch: true, still: true, extra: quiet });
    await fourth.ctx.clock.setFixedTime(late);
    await answerTrains(fourth.ctx, late);
    await fourth.page.click('#timingsBtn');
    await fourth.page.waitForTimeout(500);
    await fourth.page.type('#q', 'Tampines MRT', { delay: 30 });
    await fourth.page.waitForSelector('#acList .acTrains', { timeout: 20000 }).catch(() => console.log('no Train times'));
    await fourth.page.click('#acList .acTrains');
    await fourth.page.waitForSelector('#trainsBody .trainPlatform', { timeout: 30000 }).catch(() => console.log('no trains'));
    await fourth.page.waitForTimeout(900);
    await el(fourth.page, '#trainsModal .modal', 'trains-last.png');
    await fourth.ctx.close();
  }
  // 2.9.0's crowd levels, lifts out of service and Explorer's arrows (js/crowd.js, js/lifts.js,
  // js/map-hop.js), always still: the crowds, forecast and lifts are made up, and the trains are
  // the live site's usual weekday (/api/trains-all) from STILL_AT. Explorer is at Outram Park.
  if (want('crowd-lifts')) {
    const fs = require('fs');
    const { pathToFileURL } = require('url');
    const site = path.resolve(__dirname, '../../main-site');
    const all = await liveJson('trains-all');
    const sgt = new Date(STILL_AT.getTime() + 8 * 3600000);
    const day = sgt.toISOString().slice(0, 10);
    const start = Date.parse(`${day}T00:00:00+08:00`);
    const now = Math.round((STILL_AT.getTime() - start) / 1000);
    const trainsFor = (codes) => ({
      day, start, now, live: false, feedAt: null,
      platforms: all.platforms.filter((p) => codes.includes(p.code)).map((p) => {
        const wd = p.trains.wd || [];
        const trains = [];
        for (let i = 0; i < wd.length; i += 3) if (wd[i] >= now - 30) trains.push([wd[i], wd[i + 1], wd[i + 2], 0]);
        return { id: p.id, code: p.code, name: p.name, line: p.line, colour: p.colour, platform: p.platform, heads: p.heads, ways: p.ways, trains, first: wd.length ? [wd[0], wd[1]] : null };
      }).filter((p) => p.trains.length || p.first),
    });
    // Outram Park moderate on all three lines (LTA has them the same), its neighbours mixed; for
    // Navigate, Stadium busy and Nicoll Highway low, so the change moves on to Nicoll Highway.
    const CROWD = {
      at: STILL_AT.getTime() - 4 * 60000,
      stations: {
        EW16: 'm', NE3: 'm', TE17: 'm', EW15: 'h', NE4: 'm', DT19: 'm', EW17: 'l', TE16: 'l', TE18: 'l', NE1: 'l', CC29: 'l', EW14: 'h', NS26: 'h', DT18: 'l', TE19: 'l', TE20: 'm',
        CC10: 'l', DT26: 'm', CC6: 'h', CC5: 'l', CC4: 'm', DT30: 'l', CC3: 'l', CC1: 'm', NS24: 'm', NE6: 'm',
      },
    };
    // A day's 48 half hours from midnight, low but for a morning peak from 07:00 and an evening
    // one from 17:30.
    const peaks = (am, pm) => { const d = Array(48).fill('l'); d.splice(14, am.length, ...am); d.splice(35, pm.length, ...pm); return d.join(''); };
    const OUTRAM = peaks('mmmmmm', 'mmhm');
    const FORECAST = { EW16: OUTRAM, NE3: OUTRAM, TE17: OUTRAM, CC10: peaks('mmhhhm', 'mmhm'), DT26: peaks('mm', 'm') };
    const LIFTS = [
      { codes: ['EW16', 'NE3', 'TE17'], station: 'Outram Park', id: 'H1L02', desc: 'Exit H street level – concourse' },
      { codes: ['DT26'], station: 'MacPherson', id: 'B2L01', desc: 'Exit A street level – concourse' },
      { codes: ['CC5'], station: 'Nicoll Highway', id: '', desc: 'Platform – concourse' },
      { codes: ['NE9'], station: 'Boon Keng', id: '', desc: 'Platform – concourse' },
      { codes: ['NE14'], station: 'Hougang', id: 'B1L01', desc: 'Exit B street level – concourse' },
      { codes: ['DT28'], station: 'Kaki Bukit', id: '', desc: 'Platform – concourse' },
      { codes: ['NS8'], station: 'Marsiling', id: '', desc: 'Exit C street level – concourse' },
    ];
    const answerAll = async (ctx) => {
      const json = (r, body) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(body) });
      await ctx.route(/\/api\/trains\?/, (r) => json(r, trainsFor((new URL(r.request().url()).searchParams.get('codes') || '').split(','))));
      await ctx.route(/\/api\/crowd(\?|$)/, (r) => json(r, CROWD));
      await ctx.route(/\/api\/crowd-forecast\?/, (r) => json(r, { day, stations: Object.fromEntries((new URL(r.request().url()).searchParams.get('codes') || '').split(',').filter((c) => FORECAST[c]).map((c) => [c, FORECAST[c]])) }));
      await ctx.route(/\/api\/lifts(\?|$)/, (r) => json(r, { at: STILL_AT.getTime() - 6 * 60000, lifts: LIFTS }));
      await ctx.route(/\/api\/service-alerts(\?|$)/, (r) => json(r, { train: { Status: 1, AffectedSegments: [], Message: [] }, traffic: [], lifts: LIFTS, fetchedAt: STILL_AT.getTime() - 60000 }));
    };
    const quiet = { sgbus_gta6_offer: '1', sgbus_ikea_offer: '1' };
    const OUTRAM_AT = { latitude: 1.280685, longitude: 103.840241 };

    // Explorer, "you" at Outram Park: its card, the arrows round it to the stations next door on
    // each line, and the rings of how crowded the stations round it are.
    {
      const { ctx, page } = await open(browser, { width: 390, height: 844, touch: true, still: true, geo: OUTRAM_AT, extra: quiet });
      await answerAll(ctx);
      await page.click('#explorerBtn');
      await page.waitForTimeout(8000);
      const box = await page.locator('#liveMap').boundingBox();
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      await page.waitForSelector('.mcHops .mcHop', { timeout: 30000 }).catch(() => console.log('no arrows'));
      await page.waitForSelector('.mcBubble .crowdBox', { timeout: 30000 }).catch(() => console.log('no crowd on the card'));
      await page.waitForTimeout(2500);
      await page.screenshot({ path: OUT + 'explorer-hop.png' });
      console.log('wrote explorer-hop.png 390 844');
      await ctx.close();
    }
    // The card on its own, taller, so How crowded and the lift out show whole.
    {
      const { ctx, page } = await open(browser, { width: 390, height: 1400, touch: true, still: true, geo: OUTRAM_AT, extra: quiet });
      await answerAll(ctx);
      await page.click('#explorerBtn');
      await page.waitForTimeout(8000);
      const box = await page.locator('#liveMap').boundingBox();
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      await page.waitForSelector('.mcBubble .liftsBox', { timeout: 30000 }).catch(() => console.log('no lifts on the card'));
      await page.waitForTimeout(2000);
      const c = await page.locator('.mcBubble').boundingBox();
      const l = await page.locator('.mcBubble .liftsBox').boundingBox();
      await page.screenshot({ path: OUT + 'explorer-crowd.png', clip: { x: c.x, y: c.y, width: c.width, height: l.y + l.height + 12 - c.y } });
      console.log('wrote explorer-crowd.png', Math.round(c.width), Math.round(l.y + l.height + 12 - c.y));
      await ctx.close();
    }
    // Navigate, MacPherson to Esplanade setting off now, by train: the crowd where each ride's
    // boarded, the change to the Dhoby Ghaut shuttle at Nicoll Highway, and the lifts out.
    {
      const imp = (f) => import(pathToFileURL(path.join(site, 'js/nav-core', f)).href);
      const [{ buildGraph }, { plan }, { shuttleChange }] = await Promise.all([imp('network.js'), imp('router.js'), imp('crowd.js')]);
      const graph = buildGraph(JSON.parse(fs.readFileSync(path.join(site, 'data/rail.json'), 'utf8')), [], { runs: {}, services: {} });
      const MAC = { label: 'MacPherson station', lat: 1.32667, lng: 103.89 };
      const ESP = { label: 'Esplanade station', lat: 1.29345, lng: 103.85546 };
      const options = plan(graph, MAC, ESP, { change: shuttleChange(graph, CROWD.stations) });
      const { ctx, page } = await open(browser, { width: 420, height: 2400, still: true, extra: quiet });
      await answerAll(ctx);
      await ctx.route(/\/api\/nav\?/, (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ options, onemap: false, alerts: { lines: [] }, when: { mode: 'now', ms: STILL_AT.getTime() }, traffic: null, others: {} }) }));
      await page.evaluate((h) => { location.hash = h; }, `#nav/${enc(MAC)}/${enc(ESP)}`);
      await idle(page, '#navBody');
      const idx = await page.evaluate(() => [...document.querySelectorAll('#navBody [data-nav-option]')].findIndex((b) => /shuttle|Nicoll/i.test(b.textContent)));
      await page.click(`#navBody [data-nav-option="${Math.max(0, idx)}"]`);
      await page.waitForFunction(() => document.querySelectorAll('#navBody .crowdNote').length >= 2, null, { timeout: 15000 }).catch(() => console.log('no crowd notes'));
      await page.waitForSelector('#navBody .legTrains', { timeout: 30000 }).catch(() => console.log('no trains on the ride'));
      await page.waitForTimeout(1200);
      await blur(page);
      await el(page, '#navBody .stepLeg:has(.crowdNote) >> nth=0', 'nav-crowd.png');
      await el(page, '#navBody .stepLeg:has-text("Dhoby Ghaut shuttle") >> nth=0', 'nav-shuttle-change.png');
      await ctx.close();
    }
    // Service Alerts: Station lifts, and its choice under Notify me.
    {
      const { ctx, page } = await open(browser, { width: 420, height: 2400, still: true, extra: quiet });
      await answerAll(ctx);
      await ctx.route(/\/api\/notices/, (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ notices: [], news: [] }) }));
      await page.click('#alertsBtn');
      await page.waitForSelector('#alertsBody .liftsAll', { timeout: 30000 }).catch(() => console.log('no lifts in Service Alerts'));
      await page.waitForTimeout(1200);
      const m = await page.locator('#alertsSection .card').boundingBox();
      const a = await page.locator('#alertsBody .alertsHead', { hasText: 'Station lifts' }).boundingBox();
      const b = await page.locator('#alertsBody .liftsAll').boundingBox();
      await page.screenshot({ path: OUT + 'alerts-lifts.png', clip: { x: m.x, y: a.y - 12, width: m.width, height: b.y + b.height + 12 - (a.y - 12) } });
      console.log('wrote alerts-lifts.png', Math.round(m.width), Math.round(b.y + b.height + 24 - a.y));
      const l = await page.locator('#alertLiftsLabel').boundingBox();
      const t = await page.locator('[data-alert-kind="lifts"]').boundingBox();
      await page.screenshot({ path: OUT + 'alerts-lifts-modes.png', clip: { x: m.x, y: l.y - 10, width: m.width, height: t.y + t.height + 4 - (l.y - 10) } });
      console.log('wrote alerts-lifts-modes.png', Math.round(m.width), Math.round(t.y + t.height + 14 - l.y));
      await ctx.close();
    }
  }
  // December 2026's new parts, each its own group. Always still, but the year in a video, which
  // keeps time by the page's own clock: Places' icon picker (places-icons), Service Alerts' tabs
  // (alerts-tabs), a stop's Directions with Citymapper and Google Maps (stop-directions), Drive
  // with Waze? (waze), Spoken stops in Settings (spoken), Report a bug? on a hard shake (shake),
  // the share reminder (share-tip), and Your trips' stats with the year in a video: its window
  // on the last page with the song's pill, and that page as shared (recap).
  const quietDec = { sgbus_gta6_offer: '1', sgbus_ikea_offer: '1', sgbus_recap_offer: '2026' };
  const shut = (page) => page.evaluate(() => document.querySelectorAll('.modal-backdrop:not(.hidden):not(.docked)').forEach((m) => window.closeModal(m.id)));
  if (want('places-icons')) {
    const { ctx, page } = await open(browser, { width: 420, height: 1000, extra: quietDec, still: true });
    await page.click('#placesBtn');
    await page.waitForTimeout(500);
    await page.evaluate(() => { window.IconPick.open({ title: 'Gym', current: 'dumbbell', fallback: 'pin' }); });
    await page.waitForTimeout(800);
    await el(page, '#iconPickModal .modal', 'places-icon-picker.png');
    // Its Pets and farm tab, the first of the animals', scrolled into view.
    await page.evaluate(() => { window.closeModal('iconPickModal'); window.IconPick.open({ title: 'Mum', current: 'cat', fallback: 'pin' }); });
    await page.waitForTimeout(600);
    await page.locator('[data-icon-cat="pets"]').scrollIntoViewIfNeeded();
    await page.click('[data-icon-cat="pets"]');
    await page.waitForTimeout(500);
    await page.locator('[data-icon-cat="pets"]').evaluate((b) => b.scrollIntoView({ inline: 'center', block: 'nearest' }));
    await page.waitForTimeout(300);
    await el(page, '#iconPickModal .modal', 'places-icon-animals.png');
    // Its Pixel animals and Pixel plants tabs, then a search for "fish": outlines and pixel ones
    // together.
    await page.locator('[data-icon-cat="pixel"]').scrollIntoViewIfNeeded();
    await page.click('[data-icon-cat="pixel"]');
    await page.waitForTimeout(500);
    await page.locator('[data-icon-cat="pixel"]').evaluate((b) => b.scrollIntoView({ inline: 'center', block: 'nearest' }));
    await page.waitForTimeout(300);
    await el(page, '#iconPickModal .modal', 'places-icon-pixel.png');
    await page.locator('[data-icon-cat="pixplants"]').scrollIntoViewIfNeeded();
    await page.click('[data-icon-cat="pixplants"]');
    await page.waitForTimeout(500);
    await page.locator('[data-icon-cat="pixplants"]').evaluate((b) => b.scrollIntoView({ inline: 'center', block: 'nearest' }));
    await page.waitForTimeout(300);
    await el(page, '#iconPickModal .modal', 'places-icon-plants.png');
    await page.fill('#iconPickSearch', 'fish');
    await page.waitForTimeout(400);
    await el(page, '#iconPickModal .modal', 'places-icon-search.png');
    await ctx.close();
  }
  // Bus timings' search and Navigate's From, each dropped down to its Places tab (the places'
  // own icons), and Navigate's Favourites tab of favourite stops (a list's icon on its stops).
  if (want('search-tabs')) {
    const iconned = {
      ...quietDec,
      sgbus_places: JSON.stringify([
        { id: 'gym', name: 'Gym', label: 'Our Tampines Hub', lat: 1.353134, lng: 103.940408, icon: 'dumbbell' },
        { id: 'mum', name: "Mum's", label: 'Blk 101 Simei Street 1', lat: 1.340850, lng: 103.951434, icon: 'heart' },
        { id: 'uni', name: 'Uni', label: 'NUS Raffles Hall', lat: 1.30080, lng: 103.77280, icon: 'graduation-cap', stop: '16009' },
      ]),
      sgbus_fav_lists: JSON.stringify([{ id: 'wkd', name: 'Weekends', icon: 'tent', items: ['stop:75009'] }]),
    };
    const { ctx, page } = await open(browser, { width: 420, height: 1000, extra: iconned, still: true });
    await page.click('#timingsBtn').catch(() => {});
    await page.waitForTimeout(600);
    await page.click('#q');
    await page.waitForSelector('#acList.recents [data-recent-tab]', { timeout: 15000 });
    await page.addStyleTag({ content: '#q, #navFrom { caret-color: transparent; }' });
    // The box keeps the focus, or its list goes: from the box down to the list's end.
    const boxDown = async (box, list, name, above = box) => {
      const top = await page.locator(above).boundingBox();
      const ac = await page.locator(list).boundingBox();
      const b = await page.locator(box).boundingBox();
      const clip = { x: b.x - 8, y: top.y - 8, width: b.width + 16, height: ac.y + ac.height + 8 - (top.y - 8) };
      await page.screenshot({ path: OUT + name, clip });
      console.log('wrote', name, Math.round(clip.width), Math.round(clip.height));
    };
    await page.click('#acList [data-recent-tab="places"]');
    await page.waitForTimeout(500);
    await boxDown('#q', '#acList', 'search-places.png');
    await page.keyboard.press('Escape');
    await page.evaluate(() => { location.hash = '#nav'; });
    await page.waitForSelector('#navFrom', { timeout: 15000 });
    await page.waitForTimeout(600);
    await page.click('#navFrom');
    await page.waitForSelector('#navFromAc.recents [data-recent-tab]', { timeout: 15000 });
    await page.click('#navFromAc [data-recent-tab="places"]');
    await page.waitForTimeout(500);
    await boxDown('#navFrom', '#navFromAc', 'nav-from-places.png', 'label[for="navFrom"]');
    await page.click('#navFromAc [data-recent-tab="favs"]');
    await page.waitForTimeout(1500);
    await boxDown('#navFrom', '#navFromAc', 'nav-from-favs.png', 'label[for="navFrom"]');
    await ctx.close();
  }
  // Bus timings' search with the X at its top right of each list, past searches (beside their
  // tabs, some from the last 24 hours and some earlier) and typed suggestions ("bedok"). Always
  // still, from the box down to the list's end.
  if (want('search-close')) {
    const at = STILL_AT.getTime();
    const past = {
      ...quietDec,
      sgbus_recents: JSON.stringify([
        { kind: 'stop', label: 'Bedok Int', sub: 'Bus stop 84009', code: '84009', lat: 1.324, lng: 103.9300, at: at - 3600000 },
        { kind: 'bus', label: 'Bus 196', sub: '', code: '196', at: at - 5 * 3600000 },
        { kind: 'stop', label: 'Tampines Int', sub: 'Bus stop 75009', code: '75009', lat: 1.3540, lng: 103.9450, at: at - 3 * 86400000 },
        { kind: 'postal', label: '238826', sub: 'Bus stops near this postal code', code: '238826', at: at - 6 * 86400000 },
      ]),
    };
    const { ctx, page } = await open(browser, { width: 420, height: 1000, extra: past, still: true });
    await page.click('#timingsBtn').catch(() => {});
    await page.waitForTimeout(600);
    await page.click('#q');
    await page.waitForSelector('#acList.recents [data-ac-close]', { timeout: 15000 });
    await page.addStyleTag({ content: '#q { caret-color: transparent; }' });
    const boxDown = async (name) => {
      const ac = await page.locator('#acList').boundingBox();
      const b = await page.locator('#q').boundingBox();
      const clip = { x: b.x - 8, y: b.y - 8, width: b.width + 16, height: ac.y + ac.height + 8 - (b.y - 8) };
      await page.screenshot({ path: OUT + name, clip });
      console.log('wrote', name, Math.round(clip.width), Math.round(clip.height));
    };
    await page.waitForTimeout(500);
    await boxDown('recents-search.png');
    await page.keyboard.press('Escape');
    await page.fill('#q', '');
    await page.type('#q', 'bedok');
    await page.waitForSelector('#acList .acTop [data-ac-close]', { timeout: 15000 });
    await page.waitForTimeout(500);
    await boxDown('search-suggest-close.png');
    await ctx.close();
  }
  // The web terminal's numbered list: each line a button, one hovered, that runs what its
  // number picks (main-site/js/terminal.js, clickable).
  if (want('terminal-picks')) {
    const { ctx, page } = await open(browser, { width: 1000, height: 640, extra: quietDec });
    await page.evaluate(() => window.sgbus);
    await page.waitForSelector('#terminalModal:not(.hidden) .termIn', { timeout: 15000 });
    await page.fill('.termIn', 'clear');
    await page.press('.termIn', 'Enter');
    await page.waitForTimeout(300);
    await page.fill('.termIn', 'search bedok stn');
    await page.press('.termIn', 'Enter');
    await page.waitForSelector('.termPick', { timeout: 60000 });
    await page.waitForTimeout(400);
    await page.locator('.termPick').nth(2).hover();
    await page.waitForTimeout(300);
    // From its title down to the prompt, short of the Edge Tray over its right.
    const clip = await page.evaluate(() => {
      const term = document.querySelector('.terminal').getBoundingClientRect();
      const tray = [...document.querySelectorAll('.glass-btn')].map((b) => b.getBoundingClientRect()).filter((r) => r.width && r.left > term.left + 300);
      const right = tray.length ? Math.min(...tray.map((r) => r.left)) - 60 : term.right;
      const prompt = document.querySelector('.termIn').getBoundingClientRect();
      return { x: term.left, y: term.top, width: Math.min(right, 760) - term.left, height: prompt.bottom + 20 - term.top };
    });
    await page.screenshot({ path: OUT + 'terminal-picks.png', clip });
    console.log('wrote terminal-picks.png', Math.round(clip.width), Math.round(clip.height));
    await ctx.close();
  }
  // Service alerts as the app's shots have them (flutter/test/fixtures/service-alerts.json), with
  // a made-up bus message naming the stops being skipped (docs/skipped-stops-spec.md), read by this
  // checkout's own busSkips, for the Buses tab (service-alerts-buses) and the `skips` group, and the
  // Notifications tab's choices (alerts-notify).
  const SKIPPED = ['28389', '28399', '28491', '28501', '28511', '28521'];
  const alertsAt = async (ctx) => {
    const { busSkips } = await import(require('url').pathToFileURL(path.join(ROOT, 'api/_push/alerts.js')).href);
    const got = JSON.parse(require('fs').readFileSync(path.join(__dirname, '../../flutter/test/fixtures/service-alerts.json'), 'utf8'));
    got.train = { Status: 1, AffectedSegments: [], Message: [{ Content: `30/10/2026 08:12-Bus services 98, 99, 157, 185, 187, 198, 334, 502 and 657 have been diverted due to an accident on Jurong East Avenue 1. ${SKIPPED.length} bus stops skipped: ${SKIPPED.slice(0, -1).map((c) => `BS ${c}`).join(', ')} & BS ${SKIPPED.at(-1)}.`, CreatedDate: '2026-10-30 08:12:00' }] };
    got.skips = busSkips(got.train);
    await ctx.route(/\/api\/service-alerts(\?|$)/, (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(got) }));
  };
  if (want('alerts-tabs')) {
    const { ctx, page } = await open(browser, { width: 420, height: 900, extra: quietDec, still: true });
    await alertsAt(ctx);
    await page.click('#alertsBtn');
    await page.waitForTimeout(2500);
    await blur(page);
    await page.screenshot({ path: OUT + 'service-alerts-tabs.png' });
    console.log('wrote service-alerts-tabs.png 420 900');
    await page.click('#alertsTabs [data-alerts-tab="buses"]');
    await page.waitForTimeout(600);
    await blur(page);
    await page.screenshot({ path: OUT + 'service-alerts-buses.png' });
    console.log('wrote service-alerts-buses.png 420 900');
    await ctx.close();
  }
  if (want('alerts-notify')) {
    const { ctx, page } = await open(browser, { width: 960, height: 1200, extra: quietDec, still: true });
    await alertsAt(ctx);
    await page.click('#alertsBtn');
    await page.waitForTimeout(1500);
    await page.click('#alertsTabs [data-alerts-tab="notifications"]');
    await page.waitForTimeout(800);
    await blur(page);
    await el(page, '#alertsNotify', 'service-alerts-notify.png');
    await ctx.close();
  }
  // A stop's timings card, wide, with its buttons.
  if (want('timings-buttons')) {
    const { ctx, page } = await open(browser, { width: 1120, height: 1000, hash: '#84009', extra: quietDec, still: true });
    await page.waitForSelector('#services .svc', { timeout: 20000 }).catch(() => console.log('no timings'));
    await shut(page);
    await blur(page);
    await page.waitForTimeout(800);
    const c = await page.evaluate(() => { const n = document.querySelector('#stopName'); return (n.closest('section, .card') || n).getBoundingClientRect().toJSON(); });
    const svc = await page.locator('#services .svc').first().boundingBox();
    const clip = { x: c.x, y: c.y, width: c.width, height: svc.y + svc.height + 12 - c.y };
    await page.screenshot({ path: OUT + 'timings-buttons.png', clip });
    console.log('wrote timings-buttons.png', Math.round(clip.width), Math.round(clip.height));
    await ctx.close();
  }
  if (want('stop-directions')) {
    const { ctx, page } = await open(browser, { width: 420, height: 1000, hash: '#84009', extra: quietDec, still: true });
    await page.waitForSelector('#stopTools [data-tool="navigate"]', { timeout: 20000 }).catch(() => console.log('no Directions'));
    await page.click('#stopTools [data-tool="navigate"]');
    await page.waitForTimeout(600);
    await shut(page);
    await blur(page);
    await el(page, '#stopTools', 'stop-directions.png');
    await ctx.close();
  }
  // 30 December 2026: bus stops being skipped (js/skips.js), always still. The stops all on Explorer
  // from Service Alerts, one's card, its timings, and a trip whose bus skips where you'd get on, with
  // another way; and Sungei Bedok, one of the three stations opened on 26 December.
  if (['skips', 'skips-trip', 'new-stations'].some(want)) {
    const stops = await stopsList();
    const phone = async (o = {}) => {
      const got = await open(browser, { width: 390, height: 844, touch: true, still: true, geo: geoOf(stops, '28091'), extra: quietDec, ...o });
      await alertsAt(got.ctx);
      await got.page.evaluate(() => window.Skips.load(true));
      return got;
    };
    const whole = async (page, name) => { await page.screenshot({ path: OUT + name }); console.log('wrote', name, 390, 844); };
    let ctx, page;
    if (want('skips')) {
      ({ ctx, page } = await phone());
      await page.evaluate((codes) => LiveMap.exploreAt({ kind: 'stops', codes }), SKIPPED); // eslint-disable-line no-undef
      await page.waitForTimeout(9000);
      await whole(page, 'explorer-skipped.png');
      await ctx.close();

      ({ ctx, page } = await phone());
      await page.evaluate(() => LiveMap.exploreAt({ kind: 'stop', code: '28389' })); // eslint-disable-line no-undef
      await page.waitForSelector('.mapCard .skipsBox', { timeout: 30000 }).catch(() => console.log('no skips on the card'));
      await page.waitForTimeout(6000);
      await whole(page, 'explorer-skipped-card.png');
      await ctx.close();

      ({ ctx, page } = await phone({ height: 1200, hash: '#28389' }));
      await page.waitForSelector('#services .svc', { timeout: 20000 }).catch(() => console.log('no timings'));
      await page.waitForFunction(() => /skip this stop/.test(document.querySelector('#timingsSection, main')?.textContent || document.body.textContent), null, { timeout: 15000 }).catch(() => console.log('no note'));
      await shut(page);
      await blur(page);
      await page.waitForTimeout(800);
      const from = await page.evaluate(() => { const n = document.querySelector('#stopName'); return (n.closest('section, .card') || n).getBoundingClientRect().toJSON(); });
      // Down to the first bus's card, not into it.
      const svc = await page.locator('#services .svc').first().boundingBox();
      const clip = { x: from.x, y: from.y, width: from.width, height: svc.y - 14 - from.y };
      await page.screenshot({ path: OUT + 'timings-skipped.png', clip });
      console.log('wrote timings-skipped.png', Math.round(clip.width), Math.round(clip.height));
      await ctx.close();

    }
    // Waiting for the 98 at Opp Blk 515: it's skipping it, and the 49 still calls there and
    // goes the same way (made up, along each bus's own stops).
    if (want('skips-trip')) {
      ({ ctx, page } = await phone({ geo: geoOf(stops, '28389') }));
      const [nav, legs] = await page.evaluate(async () => {
        await BusNet.load(stopsIndex); // eslint-disable-line no-undef
        const at = (c) => stopsIndex[c]; // eslint-disable-line no-undef
        const place = (c) => ({ kind: 'stop', code: c, name: at(c).n, lat: at(c).lat, lng: at(c).lng });
        const run = (no, a, b) => BusNet.directions(no).map((d) => BusNet.runStops(no, d)).map((r) => { const i = r.indexOf(a), j = r.indexOf(b, i + 1); return i < 0 || j < 0 ? null : r.slice(i, j + 1); }).find(Boolean); // eslint-disable-line no-undef
        const line = (codes) => codes.map((c) => [at(c).lat, at(c).lng]);
        const [from, to] = ['28389', '21609'];
        const old = run('98', from, to), other = run('49', from, to);
        return [
          { options: [{ minutes: 4 + other.length * 2, mix: 'B', routes: ['49'], legs: [
            { mode: 'bus', route: '49', minutes: other.length * 2, wait: 4, stops: other.length - 1, from: place(from), to: place(to), path: line(other), names: other.map((c) => at(c).n), codes: other },
          ] }] },
          [{ kind: 'bus', label: 'Bus 98', service: '98', route: '98', board: from, alight: to, to: at(to).n, codes: old, points: line(old), names: old.map((c) => at(c).n), minutes: old.length * 2, wait: 6 }],
        ];
      });
      await answerNav(ctx, nav.options);
      await page.evaluate((legs) => { BusNet.lastBuses = () => null; Trip.start({ title: `To ${legs[0].to}`, legs }); }, legs); // eslint-disable-line no-undef
      await page.waitForSelector('#tripWarn .tripAnother [data-trip-another="switch"]', { timeout: 40000 }).catch(() => console.log('no other way'));
      await page.waitForTimeout(1000);
      await bar(page, 'trip-skipped.png');
      await ctx.close();

    }
    if (want('new-stations')) {
      // Sungei Bedok's card, its trains the live site's usual weekday (/api/trains-all).
      const all = await liveJson('trains-all');
      const day = STILL_AT.toISOString().slice(0, 10);
      const dayAt = Date.parse(`${day}T00:00:00+08:00`);
      const now = Math.round((STILL_AT.getTime() - dayAt) / 1000);
      const at = JSON.parse(require('fs').readFileSync(path.join(ROOT, 'data/rail-stations.json'), 'utf8')).stations.find((x) => x.codes.includes('DT37'));
      ({ ctx, page } = await phone({ geo: { latitude: at.lat, longitude: at.lng } }));
      await ctx.route(/\/api\/trains\?/, (r) => {
        const codes = (new URL(r.request().url()).searchParams.get('codes') || '').split(',');
        const platforms = all.platforms.filter((p) => codes.includes(p.code)).map(({ trains: t, ...p }) => {
          const wd = t.wd || [];
          const trains = [];
          for (let i = 0; i < wd.length; i += 3) if (wd[i] >= now - 30) trains.push([wd[i], wd[i + 1], wd[i + 2], 0]);
          return { ...p, trains, first: wd.length ? [wd[0], wd[1]] : null };
        });
        r.fulfill({ contentType: 'application/json', body: JSON.stringify({ day, start: dayAt, now, live: false, feedAt: null, platforms }) });
      });
      // How crowded, made up as `crowd-lifts` has it.
      const json = (r, body) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(body) });
      const quietDay = 'l'.repeat(15) + 'mmm' + 'l'.repeat(18) + 'mm' + 'l'.repeat(10);
      await ctx.route(/\/api\/crowd(\?|$)/, (r) => json(r, { at: STILL_AT.getTime() - 4 * 60000, stations: { DT37: 'l', TE31: 'l', DT36: 'l', TE30: 'm' } }));
      await ctx.route(/\/api\/crowd-forecast\?/, (r) => json(r, { day, stations: { DT37: quietDay, TE31: quietDay } }));
      await exploreOpen(page);
      await tapMiddle(page);
      await page.waitForSelector('.mcBubble .trainCompact', { timeout: 30000 }).catch(() => console.log('no trains on the card'));
      await page.waitForTimeout(3000);
      await whole(page, 'explorer-sungei-bedok.png');
      await ctx.close();
    }
  }
  // Snow (main-site/js/snow.js): Bus timings on a December morning, the flakes left to fall a few
  // seconds first. Under automation it only snows with sgbus_snow set to on.
  if (want('snow')) {
    const { ctx, page } = await open(browser, { width: 420, height: 900, hash: '#84009', extra: { ...quietDec, sgbus_snow: 'on' }, still: true });
    await ctx.clock.setFixedTime(new Date('2026-12-16T08:30:00+08:00'));
    await page.evaluate(() => { window.Snow?.refresh(); window.SeasonIcon?.apply(); });
    await page.waitForTimeout(6000);
    await blur(page);
    await page.screenshot({ path: OUT + 'snow.png' });
    console.log('wrote snow.png 420 900');
    await ctx.close();
  }
  // New Year fireworks (main-site/js/fireworks.js): New Year's Day morning, a show caught as its
  // first bursts open. Under automation it only plays with sgbus_fireworks set to on.
  if (want('fireworks')) {
    const { ctx, page } = await open(browser, { width: 420, height: 900, extra: { ...quietDec, sgbus_fireworks: 'on' }, still: true });
    await ctx.clock.setFixedTime(new Date('2027-01-01T09:30:00+08:00'));
    await page.evaluate(() => { window.updateGreeting?.(); window.SeasonIcon?.apply(); window.Fireworks?.show(); });
    await page.waitForFunction(() => (window.Fireworks?.sparks() || 0) > 150, null, { timeout: 8000 }).catch(() => console.log('few sparks'));
    await blur(page);
    await page.screenshot({ path: OUT + 'fireworks.png' });
    console.log('wrote fireworks.png 420 900');
    await ctx.close();
  }
  // Lunar New Year and National Day fireworks: the same show in red and gold, and red and white.
  for (const [name, day, kindKey, dark] of [['fireworks-lny', '2027-02-06T09:30:00+08:00', 'sgbus_fireworks_lny'], ['fireworks-ndp', '2027-08-09T09:30:00+08:00', 'sgbus_fireworks_ndp', true]]) {
    if (!want(name)) continue;
    const { ctx, page } = await open(browser, { width: 420, height: 900, extra: { ...quietDec, [kindKey]: 'on', ...(dark ? { 'sgbus.mode': 'dark' } : {}) }, still: true }); // white sparks need a dark page
    await ctx.clock.setFixedTime(new Date(day));
    await page.evaluate(() => { window.updateGreeting?.(); window.SeasonIcon?.apply(); window.Fireworks?.show(); });
    await page.waitForFunction(() => (window.Fireworks?.sparks() || 0) > 150, null, { timeout: 8000 }).catch(() => console.log('few sparks'));
    await blur(page);
    await page.screenshot({ path: OUT + name + '.png' });
    console.log('wrote ' + name + '.png 420 900', await page.evaluate(() => window.Fireworks?.kind()));
    await ctx.close();
  }
  // Settings' You group: the seasonal switches (Snow, the three fireworks, the seasonal icon).
  if (want('settings-you')) {
    const { ctx, page } = await open(browser, { width: 420, height: 1600, extra: quietDec, still: true });
    await settingsGroup(page, 'you');
    const box = await page.evaluate(() => {
      const top = document.querySelector('[data-i18n="settings.snow"]');
      top.scrollIntoView({ block: 'start' });
      const a = top.getBoundingClientRect();
      const b = document.querySelector('[data-i18n="settings.season_icon_note"]').getBoundingClientRect();
      const card = top.closest('.modal').getBoundingClientRect();
      return { x: card.x, y: a.y - 12, width: card.width, height: b.bottom + 12 - (a.y - 12) };
    });
    await page.screenshot({ path: OUT + 'settings-seasons.png', clip: box });
    console.log('wrote settings-seasons.png', Math.round(box.width), Math.round(box.height));
    await ctx.close();
  }
  // 19 December 2026. Christmas (main-site/js/snow.js, season-icon.js): Christmas Day morning, the
  // greeting with its tree, the logo in its Santa hat and the snow still falling.
  if (want('christmas')) {
    const { ctx, page } = await open(browser, { width: 420, height: 900, hash: '#84009', extra: { ...quietDec, sgbus_snow: 'on', sgbus_christmas: 'on' }, still: true });
    await ctx.clock.setFixedTime(new Date('2026-12-25T08:30:00+08:00'));
    await page.evaluate(() => { window.updateGreeting?.(); window.Snow?.refresh(); window.SeasonIcon?.apply(); });
    await page.waitForTimeout(6000);
    await blur(page);
    await page.screenshot({ path: OUT + 'christmas.png' });
    console.log('wrote christmas.png 420 900', await page.evaluate(() => document.querySelector('h1')?.textContent));
    await ctx.close();
  }
  // Diwali's fireworks (js/fireworks.js): Deepavali 2027 (28 October), English, gold and saffron.
  if (want('diwali')) {
    const { ctx, page } = await open(browser, { width: 420, height: 900, extra: { ...quietDec, sgbus_fireworks_diwali: 'on', ...(process.env.DARK ? { 'sgbus.mode': 'dark' } : {}) }, still: true });
    await ctx.clock.setFixedTime(new Date('2027-10-28T09:30:00+08:00'));
    await page.evaluate(() => { window.updateGreeting?.(); window.SeasonIcon?.apply(); window.Fireworks?.show(); });
    await page.waitForFunction(() => (window.Fireworks?.sparks() || 0) > 150, null, { timeout: 8000 }).catch(() => console.log('few sparks'));
    await blur(page);
    await page.screenshot({ path: OUT + 'diwali.png' });
    console.log('wrote diwali.png 420 900', await page.evaluate(() => window.Fireworks?.kind()));
    await ctx.close();
  }
  // Achievements' feats opened to each line, bus, station or stop, ticked or not.
  if (want('feat-parts')) {
    const now = Date.now();
    const extra = {
      sgbus_feat_marks: JSON.stringify({ first: { '01012': now }, ends: { TE1: now, CG2: now } }),
      sgbus_rides: JSON.stringify({ lines: Object.fromEntries([['NS', 12], ['EW', 9], ['CC', 3]].map(([l, n]) => [l, { n, first: now, last: now }])), buses: Object.fromEntries([['12', 5], ['34', 3], ['56', 7], ['90', 2]].map(([b, n]) => [b, { n, first: now, last: now }])), trips: [] }),
      sgbus_eggs_told: JSON.stringify([]),
    };
    const { ctx, page } = await open(browser, { width: 420, height: 2600, extra, still: true });
    await settingsGroup(page, 'help');
    await page.evaluate(() => document.getElementById('coinAchievements').click());
    await page.waitForSelector('#achievementsList .achievement');
    for (const id of ['lines', 'up', 'ends']) await page.click(`.achievementToggle[data-feat="${id}"]`);
    await page.waitForTimeout(600);
    await blur(page);
    await el(page, '#achievementsList', 'feat-parts.png');
    await ctx.close();
  }
  // 100 rides, opened: how many of its 100 are done.
  if (want('feat-rides')) {
    const now = Date.now();
    const extra = {
      sgbus_rides: JSON.stringify({ lines: Object.fromEntries([['NS', 31], ['EW', 24], ['CC', 9]].map(([l, n]) => [l, { n, first: now, last: now }])), buses: Object.fromEntries([['12', 14], ['34', 9], ['56', 7], ['90', 4]].map(([b, n]) => [b, { n, first: now, last: now }])), trips: [] }),
    };
    const { ctx, page } = await open(browser, { width: 420, height: 2600, extra, still: true });
    await settingsGroup(page, 'help');
    await page.evaluate(() => document.getElementById('coinAchievements').click());
    await page.waitForSelector('#achievementsList .achievement');
    await page.click('.achievementToggle[data-feat="hundred"]');
    await page.waitForTimeout(600);
    await blur(page);
    const t = await page.locator('.achievementToggle[data-feat="hundred"]').boundingBox();
    const d = await page.locator('#achievementDetail-hundred').boundingBox();
    const c = await page.locator('[data-settings-group="achievements"]').boundingBox();
    const clip = { x: c.x, y: t.y - 8, width: c.width, height: Math.max(t.height, d.y + d.height - t.y) + 16 };
    await page.screenshot({ path: OUT + 'feat-rides.png', clip });
    console.log('wrote feat-rides.png', Math.round(clip.width), Math.round(clip.height));
    await ctx.close();
  }
  // The main search finds a station by its Chinese name or pinyin, and in Chinese shows 勿洛 beside Bedok.
  for (const [name, lang, q] of [['search-chinese', 'en', '勿洛'], ['search-chinese-page', 'zh-SG', '勿洛']]) {
    if (!want('search-multilingual') && !want(name)) continue;
    const { ctx, page } = await open(browser, { width: 620, height: 1000, extra: { ...quietDec, sgbus_lang: lang }, still: true });
    await page.click('#timingsBtn').catch(() => {});
    await page.waitForTimeout(600);
    await page.click('#q');
    await page.addStyleTag({ content: '#q { caret-color: transparent; }' });
    await page.fill('#q', q);
    await page.waitForSelector('#acList:not([hidden]) [data-code]', { timeout: 20000 }).catch(() => console.log('no list'));
    await page.waitForTimeout(800);
    const ac = await page.locator('#acList').boundingBox();
    const b = await page.locator('#q').boundingBox();
    const clip = { x: b.x - 8, y: b.y - 8, width: b.width + 16, height: Math.min(ac.y + ac.height + 8 - (b.y - 8), 520) };
    await page.screenshot({ path: OUT + name + '.png', clip });
    console.log('wrote', name + '.png', Math.round(clip.width), Math.round(clip.height));
    await ctx.close();
  }
  // Navigate from your location: the star saves it as Near <the nearest stop>.
  if (want('nav-save-here')) {
    const ways = await ownWays();
    const here = { latitude: 1.32420, longitude: 103.93010, accuracy: 15 };
    const options = ways({ label: 'Your location', lat: here.latitude, lng: here.longitude }, P.changi);
    const { ctx, page } = await open(browser, { width: 420, height: 1400, still: true, geo: here, extra: { ...quietDec, sgbus_fav_navs: JSON.stringify([{ from: P.botanic, to: P.raffles }]) } });
    await answerNav(ctx, options);
    await page.evaluate((h) => { location.hash = h; }, navHash('here', P.changi));
    await idle(page, '#navBody', 40000);
    await page.click('#navFavBtn');
    await page.waitForTimeout(500);
    await blur(page);
    await cardDown(page, N, '#navSection .navFields', 'nav-save-here.png');
    await page.evaluate(() => closeNav());
    await page.click('#favsBtn');
    await page.waitForTimeout(700);
    await el(page, '#favsModal .modal', 'favourites-nav-here.png');
    await ctx.close();
  }
  if (want('waze')) {
    const { ctx, page } = await open(browser, { width: 420, height: 900, extra: quietDec, still: true });
    await page.evaluate((p) => { window.Waze.ask(p); }, P.changi);
    await page.waitForTimeout(600);
    await blur(page);
    await el(page, '#wazeModal .modal', 'waze.png');
    await ctx.close();
  }
  if (want('spoken')) {
    const { ctx, page } = await open(browser, { width: 420, height: 2400, extra: { ...quietDec, sgbus_speak_stops: 'true' }, still: true });
    await settingsGroup(page, 'trips');
    await page.waitForTimeout(400);
    await el(page, '#speakSetting', 'settings-spoken.png');
    await ctx.close();
  }
  if (want('shake')) {
    const { ctx, page } = await open(browser, { width: 420, height: 900, extra: quietDec, still: true });
    await page.evaluate(() => window.openModal('shakeBugModal'));
    await page.waitForTimeout(600);
    await blur(page);
    await el(page, '#shakeBugModal .modal', 'bug-shake.png');
    await ctx.close();
  }
  if (want('share-tip')) {
    const { ctx, page } = await open(browser, { width: 420, height: 900, extra: quietDec, still: true });
    await page.evaluate(() => window.openModal('shareTipModal'));
    await page.waitForTimeout(600);
    await blur(page);
    await el(page, '#shareTipModal .modal', 'trips-share-tip.png');
    await ctx.close();
  }
  // A month of trips, October 2026: work by train, the gym by bus, and the airport.
  const octTrips = () => {
    const oct = (d, h) => Date.parse(`2026-10-${String(d).padStart(2, '0')}T${String(h).padStart(2, '0')}:05:00+08:00`);
    const ride = (kind, route, from, to, rideMin, op = 'SBST') => ({ kind, route, ...(kind === 'train' ? { color: '', lrt: false } : { op }), from, to, waitMin: 4, rideMin, waitMeasured: true, rideMeasured: kind === 'bus', done: true });
    const trip = (id, startedAt, to, legs, walkMin = 6) => ({ id: `y-${id}`, startedAt, endedAt: startedAt + 3600e3, title: '', from: P.bedokMall, to, arrived: true, walkMin, legs });
    const tampinesHub = { label: 'Our Tampines Hub', lat: 1.353134, lng: 103.940408 };
    return [
      ...[12, 13, 14, 15, 16, 19, 20, 21, 22, 23].map((d) => trip(`work-${d}`, oct(d, 8), P.raffles, [ride('train', 'EW', 'Bedok', 'Raffles Place', 24)])),
      ...[5, 18, 26].map((d) => trip(`gym-${d}`, oct(d, 10), tampinesHub, [ride('bus', '69', 'Bedok Int', 'Our Tampines Hub', 25)])),
      trip('long', oct(25, 9), P.changi, [ride('bus', '9', 'Bedok Int', 'Changi Airport', 48), ride('train', 'CG', 'Expo', 'Changi Airport', 8)], 12),
    ];
  };
  // The picture Share my stats makes, as Save as image downloads it: the theme's colours and font.
  if (want('stats-image')) {
    const { ctx, page } = await open(browser, { width: 420, height: 1200, extra: { ...quietDec, sgbus_trips: JSON.stringify(octTrips()), sgbus_eggs_told: JSON.stringify(['colours', 'phone']) } });
    await shut(page);
    await page.evaluate(() => window.TripHistory.open());
    await page.waitForSelector('#tripsBody [data-stats-save]', { timeout: 20000 });
    await page.waitForTimeout(800);
    const [file] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), page.click('#tripsBody [data-stats-save]')]);
    await file.saveAs(OUT + 'trips-stats-image.png');
    console.log('wrote trips-stats-image.png', file.suggestedFilename());
    await ctx.close();
  }
  if (want('recap')) {
    // And three trips in November 2025, so last year's story has its button beside this year's
    // (Recap.years): taken in December, as this year's is offered from then.
    const nov25 = (d) => Date.parse(`2025-11-${d}T08:05:00+08:00`);
    const trips = [
      ...octTrips(),
      ...[10, 17, 24].map((d) => ({ id: `y25-${d}`, startedAt: nov25(d), endedAt: nov25(d) + 3600e3, title: '', from: P.bedokMall, to: P.raffles, arrived: true, walkMin: 6,
        legs: [{ kind: 'train', route: 'EW', color: '', lrt: false, from: 'Bedok', to: 'Raffles Place', waitMin: 4, rideMin: 24, waitMeasured: true, rideMeasured: false, done: true }] })),
    ];
    const { ctx, page } = await open(browser, { width: 420, height: 1600, extra: { ...quietDec, sgbus_trips: JSON.stringify(trips), sgbus_eggs_told: JSON.stringify(['colours', 'phone']) } });
    await shut(page);
    await page.evaluate(() => window.TripHistory.open());
    await page.waitForSelector('#tripsBody [data-recap]', { timeout: 20000 }).catch(() => console.log('no recap button'));
    await page.waitForTimeout(800);
    await blur(page);
    {
      const card = await page.locator('#tripsSection .card').first().boundingBox();
      const top = await page.locator('#tripsBody .statsTitle').boundingBox();
      const end = await page.locator('#tripsBody [data-recap]').last().boundingBox();
      await page.screenshot({ path: OUT + 'trips-stats.png', clip: { x: card.x, y: top.y - 16, width: card.width, height: end.y + end.height + 16 - (top.y - 16) } });
      console.log('wrote trips-stats.png', Math.round(card.width), Math.round(end.y + end.height + 32 - top.y));
    }
    // The story at a phone's height, upright at 9:16.
    await page.setViewportSize({ width: 420, height: 860 });
    await page.click('#tripsBody [data-recap="2026"]');
    // The story, as it plays from the tap: on to its last page by tapping its right, then the
    // song playing on, the pill's bars at a lively moment.
    await page.waitForFunction(() => window.Recap.story() > 300, null, { timeout: 20000 }).catch(() => console.log('no story'));
    for (let i = 0; i < 5; i++) {
      const b = await page.locator('#recapCanvas').boundingBox();
      await page.mouse.click(b.x + b.width * 0.9, b.y + b.height / 2);
      await page.waitForTimeout(150);
    }
    await page.waitForTimeout(3000);
    await blur(page);
    await el(page, '#recapModal .modal', 'recap-window.png');
    const [pic] = await Promise.all([page.waitForEvent('download', { timeout: 10000 }).catch(() => null), page.click('#recapSharePage')]);
    if (pic) {
      require('fs').copyFileSync(await pic.path(), OUT + 'recap-page.png');
      console.log('wrote recap-page.png 360 640');
    }
    await ctx.close();
  }
  // 14 December 2026: Sync's relay fallback. No real WebRTC: a fake P2P.Guest stands in, and
  // /api/turn answers with a made-up relay. The joining device's direct attempt is unreachable,
  // so it retries through the relay ("Trying another route…"); the second shot goes on to connect.
  // 15 December 2026, `sync-eggs`: the same, connected straight to the other device, which sends
  // its Easter eggs and feats (js/eggs.js, Prestige): ★ Prestige 2, 4 of 9 eggs, 3 of 9 feats.
  if (want('sync-relay') || want('sync-eggs')) {
    const modes = [...(want('sync-relay') ? [['route', 'sync-another-route.png'], ['relay', 'sync-relay.png']] : []), ...(want('sync-eggs') ? [['eggs', 'sync-eggs.png']] : [])];
    for (const [mode, name] of modes) {
      const { ctx, page } = await open(browser, { width: 460, height: 1300, still: true });
      await page.route('**/api/turn', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ iceServers: [{ urls: ['turn:turn.example.invalid:3478?transport=udp'], username: 'u', credential: 'c' }], ttl: 14400 }) }));
      await settingsGroup(page, 'sync');
      await page.evaluate((mode) => {
        const favs = {
          profile: [],
          stops: [{ code: '43009', name: 'Marine Pde Stn' }, { code: '52009', name: 'Paya Lebar Stn' }],
          buses: ['196', '33'],
          routes: [], navs: [], trips: [], searches: [],
          places: [{ key: 'place', name: 'Gym', label: 'ActiveSG Bedok Sport Centre', lat: 1.3306, lng: 103.9328, icon: '' }],
        };
        const day = (d) => Date.UTC(2026, 11, d);
        if (mode === 'eggs') {
          favs.eggs = [{
            level: 2,
            eggs: { lines: day(10), up: day(11), ktm: day(12), first: day(13) },
            ever: Object.fromEntries(Eggs.all.map((id, i) => [id, day(1 + i)])),
            feats: { ktm: day(2), loop: day(5), hundred: day(9) },
          }];
        }
        class FakeGuest extends EventTarget {
          constructor() { super(); this.status = 'idle'; this.link = {}; }
          set(status) { this.status = status; this.dispatchEvent(new CustomEvent('status', { detail: { status } })); }
          async connect(code, metadata, opts = {}) {
            this.set('connecting');
            if (!opts.iceServers && mode !== 'eggs') { setTimeout(() => this.set('unreachable'), 150); return; }
            if (mode === 'route') return; // the relay attempt keeps connecting
            setTimeout(() => {
              this.set('connected');
              setTimeout(() => this.dispatchEvent(new CustomEvent('message', { detail: { message: { type: 'favs', favs, kinds: ['stop', 'bus', 'place', ...(mode === 'eggs' ? ['eggs'] : [])] } } })), 200);
            }, 300);
          }
          send() {} close() {} leave() {}
        }
        P2P.Guest = FakeGuest;
        P2P.isRelayed = async () => mode !== 'eggs';
      }, mode);
      await page.evaluate(() => joinSync('BX7K2P'));
      await page.waitForFunction((t) => document.querySelector('#syncStatusText')?.textContent === t, mode === 'route' ? 'Trying another route…' : mode === 'eggs' ? 'Connected to the other device.' : 'Connected to the other device, through a relay.', { timeout: 10000 });
      if (mode !== 'route') await page.waitForSelector('#syncList .syncItem', { timeout: 10000 });
      await blur(page);
      await page.waitForTimeout(1200);
      if (mode !== 'route') await page.evaluate(() => { const a = document.querySelector('#syncAll'); a.checked = true; a.dispatchEvent(new Event('change', { bubbles: true })); });
      // Scrolled to the status, then a little back, so the window's sticky header stays out of it.
      await page.evaluate(() => {
        const e = document.querySelector('#syncStatus');
        e.scrollIntoView({ block: 'start' });
        let n = e.parentElement;
        while (n && n.scrollHeight <= n.clientHeight + 1) n = n.parentElement;
        if (n) n.scrollTop = Math.max(0, n.scrollTop - 90);
      });
      await page.waitForTimeout(600);
      const top = await page.locator('#syncStatus').boundingBox();
      const last = await page.locator(mode === 'route' ? '#syncControls' : '#syncGo').boundingBox() || top;
      const sec = await page.locator('#syncStatus').evaluate((e) => { const b = e.parentElement.getBoundingClientRect(); return { x: b.x, width: b.width }; });
      const y = top.y - 16;
      const h = last.y + last.height + 16 - y;
      await page.screenshot({ path: OUT + name, clip: { x: sec.x - 16, y, width: sec.width + 32, height: h } });
      console.log('wrote', name, Math.round(sec.width + 32), Math.round(h));
      await ctx.close();
    }
  }
  await browser.close();
})();
