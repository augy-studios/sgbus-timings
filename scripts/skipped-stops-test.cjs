// Bus stops being skipped, on the page (docs/skipped-stops-spec.md; main-site/js/skips.js), and a
// stop's Show in Explorer, in Chrome under Playwright, from this checkout:
//
//   node scripts/skipped-stops-test.cjs
//
// Needs Playwright, as scripts/map-route-test.cjs does (PLAYWRIGHT=, CHROME= the same). Nothing is
// fetched: the routes and stops are flutter/test/fixtures', /api/service-alerts gives LTA's own
// message of 30 December 2026 as this checkout reads it, and the map's engine only notes what it's
// asked to draw. SHOTS=<dir> keeps screenshots.
//
// What it checks:
//   1. A stop's timings: "Now: 98, 187 skip this stop", only the buses that call there, with LTA's
//      message; none at a stop that isn't skipped. Show in Explorer opens it there, its card open.
//   2. Its card: the same, and those buses' pills struck through; the others as they were.
//   3. Explorer's dots: every skipped stop marked, and no other; unmarked once LTA's list is empty.
//   4. Service Alerts: Show in Explorer under the message, for all six stops in view.
//   5. A trip whose bus skips where you'd get on: said, with another way that isn't one skipping
//      its stop either, and not switched to by itself; Reroute takes it, and it's told once.
//   6. On the bus, where you'd get off skipped: off at the last stop before it that isn't.
//   7. Only stops on the way skipped: a warning, no other way looked for.
//   8. In Malay; WCAG AA for the notes in light, dark and High contrast; no page errors.
const path = require('path');
const fs = require('fs');
const zlib = require('zlib');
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
const SHOTS = process.env.SHOTS && path.resolve(process.env.SHOTS);
const ORIGIN = 'https://sgbus.test';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };
const gz = (f) => zlib.gunzipSync(fs.readFileSync(path.join(__dirname, '../flutter/test/fixtures', f))).toString();
const ROUTES = gz('bus-routes.json.gz');
const STOPS = gz('bus-stops.json.gz');
const STOP = Object.fromEntries(JSON.parse(STOPS).map((s) => [s.c, s]));
const RUN98 = JSON.parse(ROUTES).runs['98'][1].stops;

const MESSAGE = '30/12/2026 18:45-Bus services 98, 99, 157, 185, 187, 198, 334, 502 and 657 have been diverted due to an accident on Jurong East Avenue 1. 6 bus stops skipped: BS 28389, BS 28399, BS 28491, BS 28501, BS 28511 & BS 28521.';
const SKIPPED = ['28389', '28399', '28491', '28501', '28511', '28521'];
const train = (...c) => ({ Status: 1, AffectedSegments: [], Message: c.map((Content) => ({ Content, CreatedDate: '' })) });

let fails = 0;
const ok = (name, cond, extra = '') => { console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${extra && !cond ? ` :: ${extra}` : ''}`); if (!cond) fails++; };
const CONTRAST = `(el) => {
  const c = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const rgba = (s) => { c.clearRect(0, 0, 1, 1); c.fillStyle = s; c.fillRect(0, 0, 1, 1); return [...c.getImageData(0, 0, 1, 1).data]; };
  const lum = ([r, g, b]) => [r, g, b].map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
  const layers = [];
  for (let n = el; n; n = n.parentElement) { const b = rgba(getComputedStyle(n).backgroundColor); if (b[3]) layers.push(b); if (b[3] === 255) break; }
  let bg = [255, 255, 255];
  for (const l of layers.reverse()) bg = bg.map((v, i) => v + (l[i] - v) * (l[3] / 255));
  const a = lum(rgba(getComputedStyle(el).color)), b = lum(bg);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}`;

(async () => {
  const { busSkips } = await import(pathToFileURL(path.join(SITE, 'api/_push/alerts.js')).href);
  const browser = await playwright.chromium.launch({ headless: true, ...(process.env.CHROME && { executablePath: process.env.CHROME }) });
  const errors = [];
  if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });

  async function open({ mode = 'light', contrast = false, lang = 'en', at = STOP['28501'] } = {}) {
    const net = { alerts: train(MESSAGE), nav: null, asked: [] };
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block', locale: 'en-SG', reducedMotion: 'reduce', geolocation: { latitude: at.la, longitude: at.lo, accuracy: 15 }, permissions: ['geolocation'] });
    await context.addInitScript(({ mode, contrast, lang }) => {
      if (!sessionStorage.getItem('seeded')) {
        sessionStorage.setItem('seeded', '1');
        localStorage.clear();
        for (const [k, v] of Object.entries({ sgbus_first_run: 'done', sgbus_first_run_again: '1', sgbus_setup: 'done', sgbus_ikea_offer: '1', sgbus_gta6_offer: '1', sgbus_tour: 'done', sgbus_start: 'timings', sgbus_lang: lang, 'sgbus.mode': mode, sgbus_contrast: contrast ? 'on' : 'off', sgbus_tours: JSON.stringify(['glance', 'timings', 'favs', 'nav', 'alerts', 'trips', 'places', 'explorer']) })) localStorage.setItem(k, v);
      }
      const M = window.__map = { pois: [], fits: [], jumps: [] };
      let engine;
      Object.defineProperty(window, 'MapEngine', {
        configurable: true,
        get: () => engine,
        set: (real) => {
          const base = {
            canTurn: true, toScreen: () => ({ x: 100, y: 100 }), size: () => ({ x: innerWidth, y: innerHeight }), zoom: () => 16, bounds: () => [[1.2, 103.6], [1.5, 104.1]],
            pois(list) { M.pois = list; }, fit(pts) { M.fits.push(pts); }, jump(p) { M.jumps.push(p); },
          };
          const fake = new Proxy(base, { get: (t, k) => (k in t ? t[k] : k === 'then' ? undefined : () => ({ alive: true, set() {}, remove() {} })) });
          engine = { ...real, open: () => Promise.resolve(fake) };
        },
      });
    }, { mode, contrast, lang });
    await context.route(`${ORIGIN}/**`, async (route) => {
      const url = new URL(route.request().url());
      const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: typeof body === 'string' ? body : JSON.stringify(body) }).catch(() => {});
      if (url.pathname === '/api/bus-routes') return json(ROUTES);
      if (url.pathname === '/api/bus-stops') return json(STOPS);
      if (url.pathname === '/api/service-alerts') return json({ train: net.alerts, traffic: [], lifts: [], skips: busSkips(net.alerts), fetchedAt: Date.now() });
      if (url.pathname === '/api/bus-arrivals') {
        const no = url.searchParams.get('service') || '98';
        return json({ busStopCode: url.searchParams.get('stop'), services: [{ serviceNo: no, next: { eta_ms: 6 * 60e3 }, next2: { eta_ms: 16 * 60e3 }, next3: { eta_ms: 26 * 60e3 } }] });
      }
      if (url.pathname === '/api/nav') { net.asked.push(Object.fromEntries(url.searchParams)); return net.nav ? json(net.nav) : json({}, 502); }
      if (url.pathname.startsWith('/api/')) return json({}, 404);
      const file = path.join(SITE, url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname));
      if (!file.startsWith(SITE) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return route.fulfill({ status: 404, body: '' });
      return route.fulfill({ status: 200, contentType: TYPES[path.extname(file)] || 'application/octet-stream', body: fs.readFileSync(file) });
    });
    await context.route(/^(?!https:\/\/sgbus\.test\/)/, (route) => route.fulfill({ status: 404, body: '' }));
    const page = await context.newPage();
    page.on('pageerror', (e) => errors.push(String(e.message)));
    await page.clock.install({ time: new Date('2026-12-30T19:00:00+08:00') });
    await page.goto(`${ORIGIN}/`);
    await page.waitForFunction(() => window.Trip && window.Skips && window.MainScreen && document.documentElement.hasAttribute('data-view'));
    await page.evaluate(async () => {
      document.querySelectorAll('.modal-backdrop:not(.hidden):not(.docked)').forEach((m) => window.closeModal?.(m.id));
      document.body.classList.remove('touring');
      await ensureStopsIndex();
      await BusNet.load(stopsIndex);
    });
    return { context, page, net };
  }
  const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${name}.png`) }); };
  const aside = (page) => page.evaluate(() => document.querySelector('#stopAside .skipNote')?.textContent.trim() || '');
  const timings = async (page, code) => {
    await page.evaluate((c) => loadStop(c), code);
    await page.waitForFunction((c) => document.querySelector('#stopTools [data-tool="board"]') && window.Skips.list() && !document.querySelector('#stopAside')?.dataset.none && (typeof current === 'undefined' || current?.code === c), code);
    await page.clock.runFor(500);
  };
  const ratios = (page, sel) => page.evaluate(({ sel, fn }) => [...document.querySelectorAll(sel)].map((el) => eval(fn)(el)), { sel, fn: CONTRAST });

  // ---------- 1 to 4 ----------
  {
    const { context, page, net } = await open();
    await timings(page, '28389');
    const said = await aside(page);
    ok('1. the timings say which buses skip it, only those that call there', /^Now: 98, 187 skip this stop\. Bus services 98, 99/.test(said) && !said.includes('18:45'), said);
    await shot(page, 'timings');
    await timings(page, '28091');
    ok('1. a stop that is served says nothing', (await aside(page)) === '');
    await timings(page, '28389');
    await page.click('#stopTools [data-tool="explorer"]');
    await page.waitForFunction(() => LiveMap.mode() === 'explore' && MapCard.isOpen() && document.querySelector('#mapPanel .mapCard .skipsBox'), null, { timeout: 15000 });
    const card = await page.evaluate(() => ({
      label: document.querySelector('#mapPanel .mapCard').getAttribute('aria-label'),
      said: document.querySelector('.skipsHead').textContent.trim(),
      pills: [...document.querySelectorAll('#mapPanel .svcPill')].map((p) => ({ no: p.textContent, struck: getComputedStyle(p).textDecorationLine === 'line-through', title: p.title })),
      jump: window.__map.jumps.at(-1),
    }));
    ok('1. Show in Explorer opens it there, its card open', /28389/.test(card.label) && Math.abs(card.jump[0] - STOP['28389'].la) < 1e-6, JSON.stringify(card));
    ok('2. its card says so', card.said === 'Now: 98, 187 skip this stop.', card.said);
    ok('2. their pills are struck through, no others', card.pills.filter((p) => p.struck).map((p) => p.no).join() === '98,187' && card.pills.length > 2 && /skipping this stop now/.test(card.pills.find((p) => p.no === '98').title), JSON.stringify(card.pills));
    const marked = () => page.evaluate(() => window.__map.pois.filter((p) => p.skipped).map((p) => p.pick.code).sort().join());
    ok('3. every skipped stop is marked, and no other', (await marked()) === SKIPPED.join(), await marked());
    await shot(page, 'card');
    net.alerts = train();
    await page.evaluate(() => Skips.load({ force: true }));
    ok('3. none once the list is empty, on the card too', (await marked()) === '' && !(await page.$('#mapPanel .skipsBox')) && !(await page.$('.svcPill.skips')));
    net.alerts = train(MESSAGE, '30/12/2026 08:40-Bus service 36 has been diverted from Orchard Road.');
    await page.evaluate(() => LiveMap.close());
    await page.clock.runFor(1000);
    await page.evaluate(() => Alerts.open());
    await page.waitForSelector('#alertsBody [data-skips-map]', { state: 'attached' });
    ok('4. Service Alerts: the button only under a message with stops', (await page.$$('#alertsBody [data-skips-map]')).length === 1);
    await shot(page, 'alerts');
    await page.evaluate(() => { window.__map.fits.length = 0; document.querySelector('#alertsBody [data-skips-map]').click(); });
    await page.waitForFunction(() => LiveMap.mode() === 'explore' && window.__map.fits.length, null, { timeout: 15000 });
    ok('4. it opens Explorer on all six', await page.evaluate(() => window.__map.fits.at(-1).length === 6 && !MapCard.isOpen()));
    await context.close();
  }

  // ---------- 5 to 7: a trip ----------
  const leg = (from, to) => {
    const codes = RUN98.slice(RUN98.indexOf(from), RUN98.indexOf(to) + 1);
    return { kind: 'bus', label: '98', service: '98', route: '98', board: from, alight: to, to: STOP[to].n, codes, points: codes.map((c) => [STOP[c].la, STOP[c].lo]), names: codes.map((c) => STOP[c].n), minutes: codes.length * 2, wait: 6 };
  };
  const place = (c) => ({ kind: 'stop', code: c, name: STOP[c].n, lat: STOP[c].la, lng: STOP[c].lo });
  const way = (route, a, b) => ({ minutes: 14, legs: [{ mode: 'walk', minutes: 3, metres: 200, from: place(a), to: place(a), path: [[STOP[a].la, STOP[a].lo], [STOP[a].la, STOP[a].lo]] }, { mode: 'bus', route, minutes: 8, wait: 3, stops: 1, from: place(a), to: place(b), path: [[STOP[a].la, STOP[a].lo], [STOP[b].la, STOP[b].lo]], names: [STOP[a].n, STOP[b].n], codes: [a, b] }] });
  const warn = (page) => page.evaluate(() => ({ hidden: $('#tripWarn').hidden, lines: [...document.querySelectorAll('#tripWarn .tripWarnLine')].map((p) => p.textContent.trim()), another: document.querySelector('#tripWarn .tripAnother p')?.textContent.trim() || '', go: !!document.querySelector('#tripWarn [data-trip-another="switch"]'), switched: !!document.querySelector('#tripWarn .tripSwitched') }));
  const start = async (page, legs) => {
    // Its notifications, kept to look at.
    await page.evaluate(() => { window.__told = []; window.sgbusDesktop = { notify: (n) => window.__told.push(n) }; });
    await page.evaluate((legs) => Trip.start({ title: 'Test', legs }), legs);
    await page.clock.runFor(1000);
    await page.waitForTimeout(400);
    await page.clock.runFor(16e3);
    await page.waitForTimeout(400);
  };
  const legsOf = (page) => page.evaluate(() => (JSON.parse(sessionStorage.getItem('sgbus.trip') || localStorage.getItem('sgbus.trip') || 'null'))?.legs?.map((l) => ({ kind: l.kind, service: l.service, to: l.to, alight: l.alight })) || null);
  {
    const { context, page, net } = await open();
    net.nav = { options: [way('187', '28501', '28091'), way('335', '28389', '28091')], others: {}, alerts: { lines: [] } };
    await start(page, [leg('28501', '28091')]);
    let w = await warn(page);
    ok('5. where you get on is skipped: said', w.lines.length === 1 && w.lines[0] === '98 is diverted and skipping Blk 490, where you\'d get on.', JSON.stringify(w));
    ok('5. another way, not one skipping its stop too', /335/.test(w.another) && !/187/.test(w.another) && w.go, w.another);
    ok('5. suggested, not switched to by itself', !w.switched && (await legsOf(page))?.[0].service === '98', JSON.stringify(await legsOf(page)));
    await page.clock.runFor(130e3);
    await page.waitForTimeout(300);
    const told = await page.evaluate(() => window.__told);
    ok('5. told once, with the other way', told.filter((t) => t.title === 'Your stop is being skipped').length === 1 && /335/.test(told.find((t) => t.title === 'Your stop is being skipped').body), JSON.stringify(told));
    await shot(page, 'trip');
    await page.evaluate(() => document.querySelector('[data-trip-another="switch"]').click());
    await page.clock.runFor(1000);
    w = await warn(page);
    ok('5. Reroute takes it, with Undo', w.switched && !w.lines.length && (await legsOf(page)).some((l) => l.service === '335'), JSON.stringify([w, await legsOf(page)]));
    await context.close();
  }
  {
    // On the 98 from Blk 239; Blk 463, where you'd get off, skipped, and the two
    // before it. Off at Blk 347 instead.
    const { context, page, net } = await open({ at: STOP['28321'] });
    net.nav = { options: [way('335', '28461', '28511')], others: {}, alerts: { lines: [] } };
    await start(page, [leg('28321', '28511')]);
    ok('6. still to board: said of where you get off', /skipping Blk 463, where you'd get off/.test((await warn(page)).lines[0] || ''), JSON.stringify(await warn(page)));
    // Ridden for real, a stop at a time, to Parc Oasis: Blk 347 is next.
    for (const c of ['28321', '28331', '28451']) {
      for (let i = 0; i < 4; i++) {
        await context.setGeolocation({ latitude: STOP[c].la + i * 1e-6, longitude: STOP[c].lo, accuracy: 10 });
        await page.waitForTimeout(80);
        await page.clock.runFor(20e3);
      }
    }
    await page.waitForTimeout(500);
    const w = await warn(page);
    ok('6. on board: off at the last stop before it that is served', /^After 98 to Blk 347: /.test(w.another) && w.go, JSON.stringify(w));
    await page.evaluate(() => document.querySelector('[data-trip-another="switch"]')?.click());
    await page.clock.runFor(1000);
    const legs = await legsOf(page);
    ok('6. Reroute cuts the ride short there', legs?.[0].service === '98' && legs[0].alight === '28461' && legs.some((l) => l.service === '335'), JSON.stringify(legs));
    await context.close();
  }
  {
    const { context, page } = await open({ at: STOP['28461'] });
    await start(page, [leg('28461', '28091')]);
    const w = await warn(page);
    ok('7. only stops on the way: a warning, no other way', w.lines[0] === '98 is diverted, skipping 6 stops on your way. It may take longer.' && !w.another && !w.go && !w.switched, JSON.stringify(w));
    await context.close();
  }

  // ---------- 8 ----------
  for (const [name, o] of Object.entries({ light: {}, dark: { mode: 'dark' }, contrast: { contrast: true }, 'dark contrast': { mode: 'dark', contrast: true } })) {
    const { context, page } = await open(o);
    await timings(page, '28389');
    const a = await ratios(page, '#stopAside .skipNote span, #stopTools [data-tool="explorer"]');
    await page.evaluate(() => LiveMap.exploreAt({ kind: 'stop', code: '28389' }));
    await page.waitForSelector('#mapPanel .skipsBox');
    await page.clock.runFor(1000);
    const b = await ratios(page, '#mapPanel .skipsHead span, #mapPanel .skipsHead strong, #mapPanel .skipsBox .mcNote, #mapPanel .svcPill.skips');
    ok(`8. WCAG AA, ${name}`, a.length >= 2 && b.length >= 5 && [...a, ...b].every((r) => r >= 4.5), JSON.stringify([a, b].map((x) => x.map((r) => r.toFixed(1)))));
    await shot(page, `card-${name.replace(' ', '-')}`);
    await context.close();
  }
  {
    const { context, page } = await open({ lang: 'ms' });
    await timings(page, '28389');
    ok('8. in Malay', /^Sekarang: 98, 187 tidak berhenti di perhentian ini\./.test(await aside(page)), await aside(page));
    ok('8. and the button', (await page.textContent('#stopTools [data-tool="explorer"]')).trim() === 'Tunjukkan dalam Penjelajah');
    await context.close();
  }
  ok('8. no page errors', !errors.length, errors.join(' | '));
  await browser.close();
  console.log(fails ? `${fails} failed` : 'All passed');
  process.exit(fails ? 1 : 0);
})();
