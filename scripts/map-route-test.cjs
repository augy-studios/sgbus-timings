// A bus's route on Explorer (main-site/js/map-route.js, with js/map.js and js/map-card.js;
// docs/explorer-bus-route-spec.md), in Chrome under Playwright, from this checkout:
//
//   node scripts/map-route-test.cjs
//
// Needs Playwright as scripts/crowd-test.cjs does. Nothing is fetched: the bus stops and routes are
// the app's test fixtures (flutter/test/fixtures/*.json.gz), the arrivals a made-up fleet answered
// as LTA answers (the next three buses at a stop, both ways' at one both share, and only the buses
// leaving at the end of a way), and the map a stand-in that keeps what it's asked to draw.
//
// What it checks:
//   1. By number: Bus route's sheet lists the buses that start with what's typed, Enter takes the
//      first, and one there's none of says so; 10e, a small e and all; Esc; the list still loading.
//   2. The route: its road over straight lines until /api/road answers, its stops drawn and the
//      others put away, stations kept, fitted once; the bar and the way switch.
//   3. Its buses: found through several stops, one a stop shares with the other way dropped, one
//      without a live position dropped; no more than 10 requests, never two at once; the labels.
//   4. The next round 30 seconds on; none while the page is hidden, the route put away or Explorer
//      closed.
//   5. By pill, on a stop's card: the card folds out of the route's way, All buses opens it out
//      again and hopping next door keeps it folded; picked, its row, its timings, a second tap puts it
//      away. A station's and a shuttle stop's card fold too.
//   6. By Show on map in the Route window, the way on show; by link, with and without a way, and one
//      there's no bus for.
//   7. A loop: no switch, its road back to where it starts; one that runs both ways round (382), a
//      switch that tells them apart.
//   8. No road: straight; offline: the live line says so and nothing's asked for.
//   9. The workings alone: a run split into road requests, a bus placed, the two ways told apart,
//      buses found twice, one without a position in slow traffic, a stop that doesn't answer.
//  10. Aria, and WCAG AA in light, dark and High contrast; nothing overlapping at 320, 390 and 1280, or on a
//      phone on its side; a bus off the screen that takes the focus is brought on to it.
//  11. No page errors.
const path = require('path');
const fs = require('fs');
const zlib = require('zlib');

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
const gz = (f) => zlib.gunzipSync(fs.readFileSync(path.join(__dirname, '../flutter/test/fixtures', f))).toString();
const ROUTES = gz('bus-routes.json.gz');
const STOPS = gz('bus-stops.json.gz');
const { runs: RUNS, services: SERVICES } = JSON.parse(ROUTES);
const AT = Object.fromEntries(JSON.parse(STOPS).map((s) => [s.c, [s.la, s.lo]]));

let fails = 0;
const ok = (name, cond, extra = '') => { console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${extra ? ` :: ${extra}` : ''}`); if (!cond) fails++; };

// The fleet: { no, dir, i, load, gps }, a bus `i` stops along its way (2.5 is halfway from the
// third to the fourth), at 250 m a minute.
let fleet = [];
let net = { asked: [], open: 0, most: 0, down: false, roads: [], road: 'curve', slow: 0, fail: null, routesWait: 0 };
const placeOf = (b) => {
  const run = RUNS[b.no][b.dir].stops;
  const a = AT[run[Math.floor(b.i)]], c = AT[run[Math.min(run.length - 1, Math.floor(b.i) + 1)]], f = b.i % 1;
  return [a[0] + (c[0] - a[0]) * f, a[1] + (c[1] - a[1]) * f];
};
const metres = (a, b) => { const k = Math.PI / 180; return 6371000 * Math.hypot((b[0] - a[0]) * k, (b[1] - a[1]) * k * Math.cos(a[0] * k)); };
const along = (no, dir, i) => { const p = RUNS[no][dir].stops.map((c) => AT[c]); let m = 0; for (let k = 0; k < i; k++) m += metres(p[k], p[k + 1]) * Math.min(1, i - k); return m; };
function arrivals(stop, no) {
  const list = [];
  for (const b of fleet.filter((x) => x.no === no)) {
    const run = RUNS[no][b.dir].stops;
    const at = run.indexOf(stop);
    // At the end of a way, LTA lists the buses leaving it, not those arriving.
    const loop = SERVICES[no]?.loop;
    if (at < 0 || at <= b.i || (at === run.length - 1 && !loop)) continue;
    const [lat, lng] = b.gps === false ? [null, null] : placeOf(b);
    list.push({ eta_ms: Math.round((along(no, b.dir, at) - along(no, b.dir, b.i)) / 250 * 60000), load: b.load || 'SEA', lat, lng, rough: b.gps === false, dest: run[run.length - 1], visit: 1 });
  }
  list.sort((x, y) => x.eta_ms - y.eta_ms);
  return { busStopCode: stop, services: list.length ? [{ serviceNo: no, next: list[0], next2: list[1] || null, next3: list[2] || null }] : [] };
}

async function open(browser, { width = 390, height = 844, mode = 'light', contrast = false, hash = '', lang = 'en' } = {}) {
  const context = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', locale: 'en-SG', reducedMotion: 'reduce' });
  await context.addInitScript(({ mode, contrast, lang }) => {
    if (!sessionStorage.getItem('seeded')) {
      sessionStorage.setItem('seeded', '1');
      localStorage.clear();
      for (const [k, v] of Object.entries({ sgbus_first_run: 'done', sgbus_first_run_again: '1', sgbus_setup: 'done', sgbus_ikea_offer: '1', sgbus_gta6_offer: '1', sgbus_tour: 'done', sgbus_start: 'timings', sgbus_lang: lang, 'sgbus.mode': mode, sgbus_contrast: contrast ? 'on' : 'off', sgbus_tours: JSON.stringify(['glance', 'timings', 'favs', 'nav', 'alerts', 'trips', 'places', 'explorer']), sgbus_retrofit: JSON.stringify({ at: 0, trips: 0, coins: 0, feats: [] }) })) localStorage.setItem(k, v);
    }
    // The map's engine, kept to what it's asked to draw (window.__map), its marks on the page.
    const M = window.__map = { groups: {}, pois: [], fits: [], view: null };
    const put = (g, it) => { (M.groups[g] ??= []).push(it); return it; };
    const handle = (g, it) => ({ get alive() { return (M.groups[g] || []).includes(it); }, set(p) { it.at = p; it.place?.(); }, remove() { M.groups[g] = (M.groups[g] || []).filter((x) => x !== it); it.el?.remove(); } });
    let engine;
    Object.defineProperty(window, 'MapEngine', {
      configurable: true,
      get: () => engine,
      set: (real) => {
        const box = () => document.getElementById('liveMap');
        const toScreen = ([lat, lng]) => { const v = M.view || { at: [1.35, 103.82], k: 2000 }; return { x: v.x + (lng - v.at[1]) * v.k, y: v.y - (lat - v.at[0]) * v.k }; };
        const placeAll = () => Object.values(M.groups).flat().forEach((it) => it.place?.());
        const look = (at, k, x = innerWidth / 2, y = innerHeight / 2) => { M.view = { at, k, x, y }; placeAll(); };
        const base = {
          canTurn: true, toScreen,
          line: (g, pts, s) => handle(g, put(g, { kind: 'line', at: pts, ...s })),
          dot: (g, at, s) => handle(g, put(g, { kind: 'dot', at, ...s })),
          mark(g, at, m) {
            const el = document.createElement('div');
            el.className = 'sgMark';
            el.innerHTML = m.html;
            box().appendChild(el);
            const it = put(g, { kind: 'mark', at, el, place() { const p = toScreen(this.at); el.style.cssText = `position:absolute;left:${p.x}px;top:${p.y}px;transform:translate(-50%,-50%);z-index:${m.z}`; } });
            it.place();
            return handle(g, it);
          },
          clear(g) { (M.groups[g] || []).forEach((it) => it.el?.remove()); M.groups[g] = []; },
          pois(list) { M.pois = list; },
          fit(pts, pad) {
            M.fits.push({ pts, pad });
            const lats = pts.map((p) => p[0]), lngs = pts.map((p) => p[1]);
            const w = innerWidth - pad.left - pad.right, h = innerHeight - pad.top - pad.bottom;
            const k = Math.min(w / (Math.max(...lngs) - Math.min(...lngs) || 1e-3), h / (Math.max(...lats) - Math.min(...lats) || 1e-3));
            look([(Math.max(...lats) + Math.min(...lats)) / 2, (Math.max(...lngs) + Math.min(...lngs)) / 2], k, pad.left + w / 2, pad.top + h / 2);
          },
          setView: (at) => look(at, 20000), jump: (at) => { if (at) look(at, 20000); }, panTo: (at) => look(at, M.view?.k || 20000),
          size: () => ({ x: innerWidth, y: innerHeight }), zoom: () => M.zoom ?? 16, bounds: () => [[1.2, 103.6], [1.5, 104.1]],
        };
        const fake = new Proxy(base, { get: (t, k) => (k in t ? t[k] : k === 'then' ? undefined : () => ({ alive: true, set() {}, remove() {} })) });
        engine = { ...real, open: (el, hooks) => { window.__hooks = hooks; return Promise.resolve(fake); } };
      },
    });
  }, { mode, contrast, lang });
  await context.route(`${ORIGIN}/**`, async (route) => {
    const url = new URL(route.request().url());
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: typeof body === 'string' ? body : JSON.stringify(body) }).catch(() => {});
    if (url.pathname === '/api/bus-routes') { await new Promise((r) => setTimeout(r, net.routesWait)); return json(ROUTES); }
    if (url.pathname === '/api/bus-stops') return json(STOPS);
    if (url.pathname === '/api/bus-arrivals') {
      const no = url.searchParams.get('service');
      // The card asks for a whole stop; only the route's own are counted.
      if (!no) return json({ services: [] });
      net.asked.push(url.searchParams.get('stop'));
      net.open++;
      net.most = Math.max(net.most, net.open);
      await new Promise((r) => setTimeout(r, net.slow || 15));
      net.open--;
      return net.down || net.fail?.(net.asked.length) ? json({}, 502) : json(arrivals(url.searchParams.get('stop'), no));
    }
    if (url.pathname === '/api/road') {
      const pts = url.searchParams.get('points').split(';').map((p) => p.split(',').map(Number));
      net.roads.push(pts.length);
      if (net.road === 'none') return json({ path: null, source: 'line' });
      if (net.road === 'down') return json({}, 502);
      return json({ path: pts.flatMap((p, i) => (i ? [[(p[0] + pts[i - 1][0]) / 2 + 0.0004, (p[1] + pts[i - 1][1]) / 2], p] : [p])), stops: [], source: 'osm' });
    }
    if (url.pathname.startsWith('/api/')) return json({}, 404);
    const file = path.join(SITE, url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname));
    if (!file.startsWith(SITE) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return route.fulfill({ status: 404, body: '' });
    return route.fulfill({ status: 200, contentType: TYPES[path.extname(file)] || 'application/octet-stream', body: fs.readFileSync(file) });
  });
  await context.route(/^(?!https:\/\/sgbus\.test\/)/, (route) => route.fulfill({ status: 404, body: '' }));
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e.message)));
  await page.goto(`${ORIGIN}/${hash}`);
  await page.waitForFunction(() => window.MapRoute && window.MainScreen && document.documentElement.hasAttribute('data-view'));
  if (!hash) await page.evaluate(async () => { await ensureStopsIndex(); await BusNet.load(stopsIndex); });
  return { context, page, errors };
}

const explorer = async (page) => {
  await page.evaluate(() => LiveMap.explore());
  await page.waitForFunction(() => window.__map.pois.length > 5000);
};
const settled = (page) => page.waitForFunction(() => /\d|No buses|connection/.test(document.querySelector('#mapRouteLive').textContent), null, { timeout: 15000 });
const state = (page) => page.evaluate(() => {
  const g = window.__map.groups;
  const lines = g.lines || [];
  return {
    now: MapRoute.now(),
    bar: !document.querySelector('#mapRouteBar').hidden,
    no: document.querySelector('#mapRouteNo').textContent,
    ends: document.querySelector('#mapRouteEnds').textContent,
    ways: [...document.querySelectorAll('#mapRouteWays:not([hidden]) button')].map((b) => `${b.textContent}=${b.getAttribute('aria-pressed')}`),
    live: document.querySelector('#mapRouteLive').textContent,
    said: document.querySelector('#mapRouteSay').textContent,
    points: lines[1]?.at.length || 0,
    lines: lines.length,
    dots: (g.stops || []).map((d) => d.pick?.code),
    kinds: [...new Set(window.__map.pois.map((p) => p.kind))].sort().join(','),
    fits: window.__map.fits.length,
    buses: [...document.querySelectorAll('#liveMap [data-mr-bus]')].map((b) => ({ label: b.getAttribute('aria-label'), cls: b.className })),
  };
});
const show = async (page, no, dir = null) => { await page.evaluate(([no, dir]) => LiveMap.bus(no, dir), [no, dir]); await settled(page); };
const reset = () => { net = { asked: [], open: 0, most: 0, down: false, roads: [], road: 'curve', slow: 0, fail: null, routesWait: 0 }; };

const RUN14 = RUNS['14'][1].stops;
// Eight on the way in question, 2 with no live position, and three coming the other way.
const FLEET = [
  { no: '14', dir: 1, i: 74.5 }, { no: '14', dir: 1, i: 66.4, load: 'SDA' }, { no: '14', dir: 1, i: 55.2, load: 'LSD' },
  { no: '14', dir: 1, i: 47.7 }, { no: '14', dir: 1, i: 40.1, gps: false }, { no: '14', dir: 1, i: 31.6 },
  { no: '14', dir: 1, i: 20.3 }, { no: '14', dir: 1, i: 11.5 }, { no: '14', dir: 1, i: 2.5 }, { no: '14', dir: 1, i: 0, gps: false },
  { no: '14', dir: 2, i: 10.5 }, { no: '14', dir: 2, i: 40.5 }, { no: '14', dir: 2, i: 70.5 },
];

(async () => {
  const browser = await playwright.chromium.launch({ headless: true, ...(process.env.CHROME && { executablePath: process.env.CHROME }) });
  const allErrors = [];

  {
    // ---- 1. by number ----
    fleet = FLEET;
    reset();
    const { context, page, errors } = await open(browser);
    allErrors.push(errors);
    await page.clock.install();
    await explorer(page);
    const before = await state(page);
    ok('1. Explorer alone: no bar, every stop drawn', !before.bar && before.kinds.includes('stop') && net.asked.length === 0);
    await page.click('#mapBusRoute');
    ok('1. Bus route opens its sheet, the box ready', await page.evaluate(() => !document.querySelector('#busRouteModal').classList.contains('hidden') && document.activeElement.id === 'busRouteInput'));
    await page.fill('#busRouteInput', '14');
    const rows = await page.$$eval('#busRouteList .acItem', (els) => els.map((e) => e.textContent.trim()));
    ok('1. the buses that start with it, each with where it runs', rows.length > 2 && /Bus 14.*Bedok Int → Clementi Int/.test(rows[0]) && rows.every((r) => /Bus 14\d?\w?/.test(r)), JSON.stringify(rows.slice(0, 4)));
    await page.fill('#busRouteInput', '14z');
    ok('1. one there is none of says so', /No bus starts with 14z/.test(await page.textContent('#busRouteNote')) && await page.evaluate(() => document.querySelector('#busRouteList').hidden));
    await page.fill('#busRouteInput', '14');
    await page.press('#busRouteInput', 'Enter');
    await settled(page);

    // ---- 2. the route ----
    let s = await state(page);
    ok('1. Enter takes the first', s.now?.service === '14' && s.now.dir === 1, JSON.stringify(s.now));
    ok('1. the sheet gone, Explorer still open', await page.evaluate(() => document.querySelector('#busRouteModal').classList.contains('hidden') && LiveMap.mode() === 'explore'));
    ok('2. its stops, each once, in order', JSON.stringify(s.dots) === JSON.stringify(RUN14.filter((c, i, a) => AT[c] && a.indexOf(c) === i)), String(s.dots.length));
    ok('2. the other stops put away, stations kept', s.kinds === 'station', s.kinds);
    ok('2. along its road', s.points > RUN14.length * 1.5 && s.lines === 2, String(s.points));
    ok('2. fitted once', s.fits === 1, String(s.fits));
    ok('2. the bar: the bus and where it runs', s.bar && s.no === 'Bus 14' && s.ends === 'Bedok Int → Clementi Int', `${s.no} ${s.ends}`);
    ok('2. the way switch, this way picked', JSON.stringify(s.ways) === JSON.stringify(['To Clementi Int=true', 'To Bedok Int=false']), JSON.stringify(s.ways));

    // ---- 3. its buses ----
    ok('3. every bus on the way with a live position, no others', s.buses.length === 8 && s.said === 'Bus 14. To Clementi Int. 8 buses on the way', `${s.buses.length} ${s.said}`);
    ok('3. through several stops, 10 requests at most, never two at once', net.asked.length > 2 && net.asked.length <= 10 && net.most === 1, `${net.asked.length} ${JSON.stringify(net.asked)}`);
    ok('3. the live line, with the time', /^8 buses on the way, as of \d{1,2}:\d\d/.test(s.live), s.live);
    const name = (code) => JSON.parse(STOPS).find((x) => x.c === code).n;
    ok('3. labelled: next stop, minutes, how full', s.buses.some((b) => b.label.startsWith(`Bus 14. Next stop ${name(RUN14[67])}, about 2 min · standing room`) && /load-warn/.test(b.cls)), JSON.stringify(s.buses.map((b) => b.label)));
    await page.evaluate(() => document.querySelector('#liveMap [data-mr-bus]').click());
    ok('3. a tap shows its words', await page.evaluate(() => { const b = document.querySelector('#liveMap [data-mr-bus]'); const t = b.querySelector('.markBusTip').getBoundingClientRect(); return b.getAttribute('aria-expanded') === 'true' && t.width > 60 && t.left >= 0 && t.right <= innerWidth; }));

    // ---- 4. rounds ----
    const first = net.asked.length;
    await page.clock.runFor(29000);
    ok('4. nothing for 29 seconds', net.asked.length === first, String(net.asked.length - first));
    const kept = await page.evaluate(() => document.querySelector('#liveMap [data-mr-bus]').dataset.mrBus);
    fleet = FLEET.map((b) => ({ ...b, i: b.i + (b.i > 0 ? 0.3 : 0) }));
    await page.clock.runFor(1500);
    await page.waitForFunction((n) => window.MapRoute && document.querySelector('#mapRouteSay').textContent && n, first);
    await page.waitForTimeout(400);
    s = await state(page);
    ok('4. again at 30, the buses moved, not made again', net.asked.length > first && s.buses.length === 8 && await page.evaluate((id) => document.querySelector(`#liveMap [data-mr-bus="${id}"]`)?.getAttribute('aria-expanded') === 'true', kept), String(net.asked.length - first));
    ok('4. no more than 10 a round', net.asked.length - first <= 10 && net.most === 1);
    const hide = (v) => page.evaluate((v) => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => v }); document.dispatchEvent(new Event('visibilitychange')); }, v);
    await hide('hidden');
    let n = net.asked.length;
    await page.clock.runFor(120000);
    ok('4. none while the page is hidden', net.asked.length === n, String(net.asked.length - n));
    await hide('visible');
    await page.clock.runFor(50);
    await page.waitForTimeout(300);
    ok('4. at once when it is back', net.asked.length > n);

    // The way switch.
    await page.waitForFunction(() => document.querySelector('#mapRouteSay').textContent.endsWith('8 buses on the way'));
    await page.click('#mapRouteWays [data-mr-dir="2"]');
    await page.waitForFunction(() => /3 buses/.test(document.querySelector('#mapRouteLive').textContent));
    s = await state(page);
    ok('2. switched: the other way, its stops and its buses, fitted again', s.now.dir === 2 && s.ends === 'Clementi Int → Bedok Int' && s.dots[0] === RUNS['14'][2].stops[0] && s.buses.length === 3 && s.fits === 2 && s.ways[1] === 'To Bedok Int=true', JSON.stringify([s.now, s.ends, s.buses.length, s.fits]));
    ok('10. the focus stays on the way picked', await page.evaluate(() => document.activeElement?.dataset.mrDir === '2'));
    const roads = net.roads.length;
    await page.click('#mapRouteWays [data-mr-dir="1"]');
    await page.waitForFunction(() => /8 buses/.test(document.querySelector('#mapRouteLive').textContent));
    ok('2. a road already in is kept', net.roads.length === roads && (await state(page)).points > RUN14.length * 1.5);
    ok('3. still never two requests at once', net.most === 1, String(net.most));

    ok('10. switched back, the count said afresh with the way', (await state(page)).said === 'Bus 14. To Clementi Int. 8 buses on the way', (await state(page)).said);

    // Requests that fail part of the way back.
    const tick = async (fail) => { net.fail = fail && ((from) => (k) => fail(k - from))(net.asked.length); await page.clock.runFor(31000); await page.waitForTimeout(500); return state(page); };
    s = await tick((k) => k === 2);
    ok('3. one blip is asked again', s.said.endsWith('8 buses on the way') && s.buses.length === 8, s.said);
    s = await tick((k) => k > 2);
    ok('3. a stop that keeps failing: the buses behind it stay, and "at least"', s.buses.length === 8 && s.said === 'At least 8 on the way' && /^At least 8 on the way, as of \d/.test(s.live), `${s.buses.length} ${s.live}`);
    s = await tick(null);
    ok('3. answered again: the whole count', s.said === '8 buses on the way', s.said);

    // Put away.
    await page.click('#mapRouteClose');
    n = net.asked.length;
    s = await state(page);
    ok('2. put away: no bar, line or buses, every stop back', !s.bar && s.lines === 0 && s.dots.length === 0 && s.buses.length === 0 && s.kinds === before.kinds && s.now === null, JSON.stringify([s.bar, s.lines, s.kinds]));
    ok('10. the focus on Bus route', await page.evaluate(() => document.activeElement?.id === 'mapBusRoute'));
    await page.clock.runFor(90000);
    ok('4. none once put away', net.asked.length === n);

    // ---- 5. by pill ----
    const stop = RUNS['14'][2].stops[30];
    await page.evaluate((code) => window.__hooks.onPick({ kind: 'stop', code }), stop);
    await page.waitForSelector('.mapCard [data-mc-route="14"]');
    await page.click('.mapCard [data-mc-route="14"]');
    await page.waitForSelector('.mapCard .mcPicked');
    await settled(page);
    s = await state(page);
    ok('5. a pill: its route, the way that calls there', s.now.service === '14' && s.now.dir === 2, JSON.stringify(s.now));
    const card = () => page.evaluate(() => ({ open: MapCard.isOpen(), pressed: [...document.querySelectorAll('.mapCard [data-mc-route]')].filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.dataset.mcRoute), row: document.querySelector('.mapCard .mcPicked')?.innerText.replace(/\s+/g, ' ').trim() || null, folded: !document.querySelector('.mapCard .mcPills'), fold: document.querySelector('.mapCard .mcFold')?.getAttribute('aria-expanded') ?? null, focus: document.activeElement?.dataset?.mcFold != null, h: document.querySelector('.mapCard').offsetHeight }));
    let c = await card();
    ok('5. the card stays, folded to its name and the bus picked, out of the way', c.open && c.folded && c.fold === 'false' && c.row === 'To Bedok Int All buses Bus 14 timings here' && c.h < 200, JSON.stringify(c));
    ok('5. the focus goes from the pill to All buses', c.focus);
    await page.click('.mapCard .mcFold');
    ok('5. opened out', !(await card()).folded);
    await page.evaluate((code) => window.__hooks.onPick({ kind: 'stop', code }), stop);
    await page.waitForSelector('.mapCard .mcFold');
    ok('5. a stop tapped with a route up: folded', (await card()).folded);
    await page.waitForSelector('.mcHop');
    await page.evaluate(() => document.querySelector('.mcHop').click());
    await page.waitForFunction((code) => document.querySelector('.mapCard .mcCode')?.textContent !== code && document.querySelector('.mapCard .mcFold'), stop);
    ok('5. next door from a folded card: folded', (await card()).folded);
    await page.evaluate((code) => window.__hooks.onPick({ kind: 'stop', code }), stop);
    await page.click('.mapCard .mcFold');
    c = await card();
    ok('5. All buses: the whole card, the pill picked, its row under them', !c.folded && c.fold === 'true' && c.focus && JSON.stringify(c.pressed) === '["14"]' && c.row === 'To Bedok Int All buses Bus 14 timings here', JSON.stringify(c));
    await page.click('.mapCard [data-mc-route="14"]');
    c = await card();
    ok('5. a second tap puts it away, the card whole', c.open && !c.folded && c.fold === null && !c.pressed.length && !c.row && (await state(page)).now === null, JSON.stringify(c));
    // The other way up: not this stop's, so not picked, and a tap draws the one that is.
    await page.evaluate(() => LiveMap.bus('14', 1));
    await page.waitForFunction(() => MapRoute.now()?.dir === 1);
    c = await card();
    ok("5. the way that doesn't call there up: no pill picked, folded still", c.open && c.folded && c.fold === 'false' && !c.row, JSON.stringify(c));
    await page.click('.mapCard .mcFold');
    ok('5. and none picked opened out', !(await card()).pressed.length);
    await page.click('.mapCard [data-mc-route="14"]');
    await page.waitForSelector('.mapCard .mcPicked');
    ok('5. a tap draws the way that does', (await state(page)).now.dir === 2);
    await page.evaluate(() => document.querySelector('.mcPicked [data-mc-timings]').click());
    await page.waitForFunction(() => !LiveMap.isOpen());
    await page.clock.runFor(1000);
    await page.waitForTimeout(200);
    ok('5. Bus 14 timings here: Bus timings, narrowed to it', await page.evaluate((code) => current?.code === code && String(current.service) === '14', stop), await page.evaluate(() => JSON.stringify(typeof current === 'undefined' ? null : { code: current?.code, service: current?.service })));
    n = net.asked.length;
    await page.clock.runFor(90000);
    ok('4. none once Explorer is closed', net.asked.length === n, String(net.asked.length - n));

    // ---- 6. by Show on map ----
    await page.evaluate(() => openService('14', { dir: 2 }));
    await page.click('#svcMapBtn');
    await page.clock.runFor(1000);
    await settled(page);
    s = await state(page);
    ok('6. Show on map: Explorer on the way on show, the window gone', s.now?.dir === 2 && s.bar && await page.evaluate(() => LiveMap.mode() === 'explore' && document.querySelector('#svcModal').classList.contains('hidden')), JSON.stringify(s.now));
    await page.goBack();
    await page.clock.runFor(500);
    ok('6. Back closes Explorer', await page.evaluate(() => !LiveMap.isOpen() && document.querySelector('#mapPanel').hidden));
    ok('6. and the route with it', (await state(page)).now === null);

    // ---- 7. a loop ----
    fleet = [{ no: '4', dir: 1, i: 5.5 }, { no: '4', dir: 1, i: 24.5 }];
    await page.evaluate(() => LiveMap.bus('4'));
    await page.clock.runFor(1000);
    await settled(page);
    s = await state(page);
    const loopEnds = await page.evaluate(() => { const p = __map.groups.lines[1].at; return JSON.stringify(p[0]) === JSON.stringify(p[p.length - 1]); });
    ok('7. a loop: no switch, back to where it starts', !s.ways.length && /^Loop from /.test(s.ends) && loopEnds, `${s.ends} ${loopEnds}`);
    ok('7. its buses, out and on the way back', s.buses.length === 2, JSON.stringify(s.buses.map((b) => b.label)));
    const both = Object.values(RUNS['382']).map((r) => r.stops);
    fleet = [{ no: '382', dir: 1, i: 5.5 }, { no: '382', dir: 2, i: 2.5 }, { no: '382', dir: 2, i: 7.5 }];
    await page.evaluate(() => LiveMap.bus('382'));
    await page.clock.runFor(1000);
    await settled(page);
    s = await state(page);
    const via = both.map((r) => `Via ${name(r[1])}`);
    ok('7. a loop both ways round: a switch, each way by its first stop', JSON.stringify(s.ways) === JSON.stringify([`${via[0]}=true`, `${via[1]}=false`]) && s.ends === `Loop from Punggol Int · ${via[0]}` && s.buses.length === 1, JSON.stringify([s.ways, s.ends, s.buses.length]));
    await page.click('#mapRouteWays [data-mr-dir="2"]');
    await page.waitForFunction(() => /2 buses/.test(document.querySelector('#mapRouteLive').textContent));
    s = await state(page);
    ok('7. its other way drawn', s.now.dir === 2 && s.dots.includes(both[1][3]) && s.ends.endsWith(via[1]), JSON.stringify([s.now, s.ends]));
    await page.evaluate(() => LiveMap.close());
    await page.clock.runFor(500);

    // ---- 8. no road, and offline ----
    reset();
    fleet = [];
    net.road = 'none';
    await page.evaluate(() => LiveMap.bus('2'));
    await page.clock.runFor(1000);
    await settled(page);
    s = await state(page);
    ok('8. no road: straight from stop to stop', s.points === s.dots.length && s.lines === 2, `${s.points} ${s.dots.length}`);
    ok('8. no buses says so', s.live === 'No buses on the way now' && s.said === `Bus 2. ${await page.evaluate(() => MapRoute.headingText('2', 1))}. ${s.live}`, s.said);
    net.down = true;
    await page.clock.runFor(31000);
    await page.waitForFunction(() => /connection/.test(document.querySelector('#mapRouteLive').textContent));
    ok("8. LTA not answering: live buses need a connection", (await state(page)).buses.length === 0);
    net.down = false;
    await context.setOffline(true);
    await page.evaluate(() => window.dispatchEvent(new Event('offline')));
    await page.clock.runFor(2000);
    n = net.asked.length;
    await page.clock.runFor(90000);
    s = await state(page);
    ok('8. offline: the line says so, nothing asked for, the route still up', s.live === 'Live buses need a connection.' && net.asked.length === n && s.dots.length > 10, `${s.live} ${net.asked.length - n}`);
    await context.setOffline(false);
    await context.close();
  }

  // ---- 1. a small e, Esc, and the sheet over Explorer ----
  {
    fleet = [{ no: '10e', dir: 1, i: 5.5 }];
    reset();
    const { context, page, errors } = await open(browser);
    allErrors.push(errors);
    await explorer(page);
    const at = RUNS['10e'][1].stops[8];
    await page.evaluate((code) => window.__hooks.onPick({ kind: 'stop', code }), at);
    await page.waitForSelector('.mapCard [data-mc-route="10e"]', { state: 'attached' });
    await page.evaluate(() => document.querySelector('.mapCard [data-mc-route="10e"]').click());
    await settled(page);
    ok('1. 10e by its pill', (await state(page)).now?.service === '10e' && (await state(page)).buses.length === 1, JSON.stringify((await state(page)).now));
    await page.click('#mapRouteClose');
    await page.evaluate(() => MapCard.close());
    for (const typed of ['10e', '10E']) {
      await page.click('#mapBusRoute');
      await page.fill('#busRouteInput', typed);
      ok(`1. ${typed} typed: listed`, /Bus 10e/.test(await page.textContent('#busRouteList')));
      await page.press('#busRouteInput', 'Enter');
      await page.waitForFunction(() => MapRoute.now());
      ok(`1. and drawn`, (await state(page)).now.service === '10e');
      await page.click('#mapRouteClose');
    }
    const sheet = () => page.evaluate(() => ({ sheet: !document.querySelector('#busRouteModal').classList.contains('hidden'), mode: LiveMap.mode() }));
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    // A pick there turns out to be no route for: the sheet again, over Explorer.
    await page.click('#mapBusRoute');
    await page.evaluate(() => { closeModal('busRouteModal'); return LiveMap.bus('999Z'); });
    await page.waitForTimeout(400);
    ok('1. a pick that fails: the sheet again, Explorer still behind it', same(await sheet(), { sheet: true, mode: 'explore' }), JSON.stringify(await sheet()));
    await page.fill('#busRouteInput', '14');
    await page.keyboard.press('Escape');
    ok('1. Esc in the box puts its list away first', same(await sheet(), { sheet: true, mode: 'explore' }) && await page.evaluate(() => document.querySelector('#busRouteList').hidden));
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
    ok('1. then the sheet, Explorer still open', same(await sheet(), { sheet: false, mode: 'explore' }), JSON.stringify(await sheet()));
    await page.click('#mapBusRoute');
    await page.focus('#busRouteModal [data-close-modal]');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
    ok('1. Esc on its Close button: the sheet alone', same(await sheet(), { sheet: false, mode: 'explore' }), JSON.stringify(await sheet()));
    await page.evaluate(() => document.activeElement.blur());
    await page.keyboard.press('Escape');
    ok('1. Esc once more closes Explorer', (await sheet()).mode === null);
    await page.evaluate(() => openService('10E'));
    ok('6. the Route window opens for 10E', await page.evaluate(() => svcState?.service === '10e' && !document.querySelector('#svcModal').classList.contains('hidden')));
    await context.close();
  }
  {
    reset();
    net.routesWait = 2500;
    const { context, page, errors } = await open(browser, { hash: '#x' });
    allErrors.push(errors);
    await page.evaluate(() => { MapRoute.openPicker('14'); });
    ok('1. the list still loading says so', (await page.textContent('#busRouteNote')) === 'Loading bus routes…', await page.textContent('#busRouteNote'));
    await page.waitForFunction(() => /Bus 14/.test(document.querySelector('#busRouteList').textContent), null, { timeout: 8000 });
    ok('1. and lists them once in', (await page.textContent('#busRouteNote')) === '');
    await context.close();
  }

  // ---- 6. by link ----
  {
    fleet = FLEET;
    reset();
    for (const [hash, want] of [['#busmap/14', 1], ['#busmap/14/2', 2], ['#busmap/10e', 1]]) {
      const { context, page, errors } = await open(browser, { hash });
      allErrors.push(errors);
      await settled(page);
      const s = await state(page);
      ok(`6. ${hash}`, s.now?.service === hash.split('/')[1] && s.now.dir === want && s.bar, JSON.stringify(s.now));
      await page.click('#mapClose');
      await page.waitForTimeout(700);
      ok(`6. ${hash}: closed, it stays closed`, await page.evaluate(() => !LiveMap.isOpen() && !location.hash.startsWith('#busmap')));
      await context.close();
    }
    const { context, page, errors } = await open(browser, { hash: '#busmap/999Z' });
    allErrors.push(errors);
    await page.waitForFunction(() => /No bus starts with 999Z/.test(document.querySelector('#busRouteNote').textContent), null, { timeout: 15000 }).catch(() => {});
    ok('6. a link to a bus there is none of: the sheet, saying so', await page.evaluate(() => !document.querySelector('#busRouteModal').classList.contains('hidden') && /999Z/.test(document.querySelector('#busRouteNote').textContent)));
    await context.close();
  }

  // ---- 9. the workings ----
  {
    const { context, page, errors } = await open(browser);
    allErrors.push(errors);
    const w = await page.evaluate(async () => {
      const pts = (n) => Array.from({ length: n }, (_, i) => [1.3, 103.6 + i * 0.005]);
      const sizes = (n) => MapRoute.roadParts(pts(n)).map((p) => p.length);
      const joined = (() => { const p = MapRoute.roadParts(pts(250)); return p.every((x, i) => !i || JSON.stringify(x[0]) === JSON.stringify(p[i - 1][p[i - 1].length - 1])); })();
      // A straight way of 21 stops, about 556 m apart, for a bus and its asks.
      const n = 21;
      const points = pts(n);
      const codes = points.map((_, i) => `s${i}`);
      const cum = points.map((_, i) => i * BusNet.haversine(points[0], points[1]));
      const way = (more = {}) => ({ codes, points, cum, ends: new Set([`s${n - 1}`]), shared: new Set(), ...more });
      const bus = (i, target, more = {}) => ({ lat: 1.3, lng: 103.6 + i * 0.005, eta_ms: (target - i) * 90000, load: 'SEA', dest: `s${n - 1}`, visit: 1, rough: false, ...more });
      const fleet = (list, way) => { const asked = []; return { asked, ask: async (code) => { asked.push(code); const t = codes.indexOf(code); const b = list.filter((x) => x < t).sort((a, c) => c - a).slice(0, 3).map((x) => bus(x, t)); return b.length ? [{ next: b[0], next2: b[1], next3: b[2] }] : []; } }; };
      const all = fleet([19.5, 17.5, 15.5, 13.5, 11.5, 9.5, 7.5]);
      const found = await MapRoute.findBuses(way(), all.ask);
      const many = fleet(Array.from({ length: 60 }, (_, i) => 19.9 - i * 0.33));
      const capped = await MapRoute.findBuses(way(), many.ask);
      const few = fleet([12.5, 6.5]);
      const fewFound = await MapRoute.findBuses(way(), few.ask);
      const one = async (b, more) => (await MapRoute.findBuses(way(more), async (c) => (c === 's20' ? [{ next: b, next2: null, next3: null }] : []))).buses.length;
      // Slow traffic, 170 m a minute, the furthest back of three without a position.
      const crawl = async (rough) => {
        const at = [17.5, 15.5, 12.5, 10.5, 7.5];
        const r = await MapRoute.findBuses(way(), async (code) => {
          const t = codes.indexOf(code);
          const b = at.filter((x) => x < t).slice(0, 3).map((x) => bus(x, t, { eta_ms: ((t - x) * cum[1] / 170) * 60000, rough: rough.includes(x) }));
          return b.length ? [{ next: b[0], next2: b[1], next3: b[2] }] : [];
        });
        return r.buses.map((b) => b.passed);
      };
      const slow = [await crawl([12.5]), await crawl([17.5, 15.5, 12.5])];
      // Answers `n` times, then never.
      let left = 1;
      const part = await MapRoute.findBuses(way(), async (code) => { if (left-- <= 0) throw new Error('down'); return all.ask(code); });
      let fails = 0;
      const down = await MapRoute.findBuses(way(), async () => { fails++; throw new Error('down'); });
      return {
        sizes: [sizes(2), sizes(100), sizes(101), sizes(199), sizes(200)], joined,
        found: found.buses.map((b) => b.passed), foundAsks: all.asked,
        slow, part: [part.buses.map((b) => b.passed), part.failed, part.from, part.asks],
        capped: capped.asks, froms: [found.from, capped.from != null, fewFound.from], few: [fewFound.buses.length, fewFound.asks],
        on: await one(bus(5, 20)),
        off: await one(bus(5, 20, { lat: 1.3055 })),
        near: await one(bus(5, 20, { lat: 1.304 })),
        rough: await one(bus(5, 20, { rough: true })),
        zero: await one(bus(5, 20, { lat: 0, lng: 0 })),
        wrong: await one(bus(5, 20, { dest: 's0' }), { shared: new Set(['s20']) }),
        right: await one(bus(5, 20), { shared: new Set(['s20']) }),
        shortTurn: await one(bus(5, 20, { dest: 's15' })),
        place: (({ passed, next }) => [passed, next])(MapRoute.placeOn(way(), 20, [1.3, 103.6 + 4.5 * 0.005], 15.5 * 90000)),
        down: [down.failed, fails],
        match: MapRoute.matchBuses(new Map([[7, [1.3, 103.8]], [8, [1.3, 103.85]]]), [{ at: [1.3, 103.852] }, { at: [1.3, 103.803] }, { at: [1.4, 103.7] }]),
        // Out and back along one road: the ETA tells which side.
        back: (() => { const p = [[1.3, 103.8], [1.31, 103.8], [1.32, 103.8], [1.31, 103.8001], [1.3, 103.8001]]; const c = [0]; for (let i = 1; i < 5; i++) c.push(c[i - 1] + BusNet.haversine(p[i - 1], p[i])); const v = { codes: ['a', 'b', 'c', 'd', 'e'], points: p, cum: c, ends: new Set(['e']), shared: new Set() }; return [MapRoute.placeOn(v, 4, [1.305, 103.80005], 60000).passed, MapRoute.placeOn(v, 4, [1.305, 103.80005], 15 * 60000).passed]; })(),
      };
    });
    const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    ok('9. a run in road requests of 100 points at most, sharing an end', eq(w.sizes, [[2], [100], [100, 2], [100, 100], [100, 100, 2]]) && w.joined, JSON.stringify(w.sizes));
    ok('9. every bus found, asking from the furthest back each time', eq(w.found, [19, 17, 15, 13, 11, 9, 7]) && w.foundAsks[0] === 's20' && w.foundAsks.length <= 4, JSON.stringify([w.found, w.foundAsks]));
    ok('9. a crowded way stops at 10 requests', w.capped === 10, String(w.capped));
    ok('9. fewer than three buses: one request', eq(w.few, [2, 1]), JSON.stringify(w.few));
    ok('9. on the route or within 500 m kept, further off dropped', w.on === 1 && w.near === 1 && w.off === 0, JSON.stringify([w.on, w.near, w.off]));
    ok('9. no live position, or 0, dropped', w.rough === 0 && w.zero === 0);
    ok("9. at a stop both ways share, only this way's", w.wrong === 0 && w.right === 1 && w.shortTurn === 1, JSON.stringify([w.wrong, w.right, w.shortTurn]));
    ok('9. a bus between two stops: the one passed and the next', eq(w.place, [4, 5]), JSON.stringify(w.place));
    ok('9. out and back on one road, by its ETA', eq(w.back, [3, 0]), JSON.stringify(w.back));
    ok('9. the first stop not answering, twice, ends the round', eq(w.down, [true, 2]), JSON.stringify(w.down));
    ok('9. the furthest back without a position, in slow traffic: none missed', eq(w.slow, [[17, 15, 10, 7], [10, 7]]), JSON.stringify(w.slow));
    ok('9. a later stop not answering: how far back it got', eq(w.part, [[19, 17, 15], false, 15, 3]), JSON.stringify(w.part));
    ok('9. and so when the requests run out, not when the start is reached', eq(w.froms, [null, true, null]), JSON.stringify(w.froms));
    ok('9. the same bus kept from round to round', eq(w.match, [8, 7, null]), JSON.stringify(w.match));
    await context.close();
  }

  // ---- 10. aria, contrast and room ----
  const SHOTS = process.env.SHOTS && path.resolve(process.env.SHOTS);
  if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
  for (const [label, opts] of [['light', {}], ['dark', { mode: 'dark' }], ['contrast', { contrast: true }], ['contrast-dark', { mode: 'dark', contrast: true }], ['small', { width: 320, height: 568 }], ['small-ta', { width: 320, height: 568, lang: 'ta' }], ['wide', { width: 1280, height: 800 }]]) {
    fleet = FLEET;
    reset();
    const { context, page, errors } = await open(browser, opts);
    allErrors.push(errors);
    await explorer(page);
    await page.evaluate(() => LiveMap.bus('14', 1));
    await page.waitForFunction(() => /8/.test(document.querySelector('#mapRouteSay').textContent));
    await page.evaluate(() => document.querySelectorAll('#liveMap [data-mr-bus]')[2].click());
    const a = await page.evaluate(() => {
      const parse = (c) => { const x = document.createElement('canvas').getContext('2d', { willReadFrequently: true }); x.fillStyle = c; x.fillRect(0, 0, 1, 1); const d = x.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
      const over = (f, b) => [0, 1, 2].map((i) => f[i] * f[3] + b[i] * (1 - f[3])).concat(1);
      const page = parse(getComputedStyle(document.documentElement).getPropertyValue('--bg').trim());
      const bg = (el) => { const chain = []; for (let e = el; e && e.id !== 'mapPanel'; e = e.parentElement) chain.unshift(parse(getComputedStyle(e).backgroundColor)); return chain.reduce((b, f) => over(f, b), page); };
      const lum = (c) => { const [r, g, b] = c.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
      const ratio = (el, prop = 'color', on = null) => { const b = on || bg(el); const f = over(parse(getComputedStyle(el)[prop]), b); const [x, y] = [lum(f), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
      const text = ['#mapRouteNo', '#mapRouteEnds', '#mapRouteLive', '#mapRouteWays .tab.active', '#mapRouteWays .tab:not(.active)', '.markBus[aria-expanded="true"] .markBusTip'].map((q) => [q, ratio(document.querySelector(q))]);
      const edges = [...document.querySelectorAll('.markBus')].map((b) => ratio(b, 'borderTopColor', bg(b)));
      const box = (q) => { const r = document.querySelector(q).getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; };
      const hit = (x, y) => x.l < y.r && y.l < x.r && x.t < y.b && y.t < x.b;
      const bar = box('#mapRouteBar'), fabs = box('.mapFabs'), top = box('.mapTop');
      const tip = box('.markBus[aria-expanded="true"] .markBusTip');
      return {
        low: text.filter(([, r]) => r < 4.5), edges: Math.min(...edges),
        apart: !hit(bar, fabs) && !hit(fabs, top) && bar.l >= 0 && bar.r <= innerWidth && bar.b <= innerHeight,
        tip: tip.l >= 0 && tip.r <= innerWidth,
        role: document.querySelector('#mapRouteBar').getAttribute('aria-label'),
        group: document.querySelector('#mapRouteWays').getAttribute('role'),
        polite: document.querySelector('#mapRouteSay').getAttribute('aria-live'),
        quiet: !document.querySelector('#mapRouteLive').hasAttribute('aria-live'),
      };
    });
    ok(`10. ${label}: text 4.5:1, a bus's edge 3:1`, !a.low.length && a.edges >= 3, JSON.stringify([a.low, a.edges]));
    ok(`10. ${label}: the bar, the buttons and the top bar apart, words on the screen`, a.apart && a.tip, JSON.stringify(a));
    if (label === 'light') ok('10. named for a screen reader, the count alone read out', a.role === 'Bus 14, Bedok Int → Clementi Int' && a.group === 'group' && a.polite === 'polite' && a.quiet, JSON.stringify(a));
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `route-${label}.png`) });
    // A stop's card over it, clear of the bar.
    await page.evaluate((code) => window.__hooks.onPick({ kind: 'stop', code }), RUN14[40]);
    await page.waitForSelector('.mapCard .mcPicked');
    await page.click('.mapCard .mcFold');
    await page.waitForTimeout(400);
    const clear = await page.evaluate(() => {
      const c = document.querySelector('.mapCard').getBoundingClientRect(), b = document.querySelector('#mapRouteBar').getBoundingClientRect(), t = document.querySelector('.mapTop').getBoundingClientRect();
      return { ok: c.bottom <= b.top + 1 && c.top >= t.bottom - 1, card: [c.top, c.bottom], bar: b.top, top: t.bottom };
    });
    ok(`10. ${label}: a stop's card between the bars`, clear.ok, JSON.stringify(clear));
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `card-${label}.png`) });
    // Folded, most of the map between the bars is clear, and nothing's cut off.
    await page.waitForSelector('.mcHop');
    await page.click('.mapCard .mcFold');
    await page.waitForTimeout(100);
    const small = await page.evaluate(() => {
      const box = (q) => document.querySelector(q).getBoundingClientRect();
      const c = box('.mapCard'), b = box('#mapRouteBar'), t = box('.mapTop'), body = document.querySelector('.mapCard .mcBody');
      const parts = [...document.querySelectorAll('.mapCard .mcFoldRow > *, .mapCard .mcGo')].map((x) => [x, x.getBoundingClientRect()]);
      const inside = parts.every(([x, r]) => r.left >= c.left && r.right <= c.right && r.top >= c.top && r.bottom <= c.bottom && x.scrollWidth <= x.clientWidth + 1);
      const hops = [...document.querySelectorAll('.mcHop')].map((x) => x.getBoundingClientRect());
      const clear = hops.length > 0 && parts.every(([, r]) => hops.every((h) => h.right <= r.left || h.left >= r.right || h.bottom <= r.top || h.top >= r.bottom));
      return { share: c.height / (b.top - t.bottom), inside, clear, all: body.scrollHeight <= body.clientHeight + 1, between: c.bottom <= b.top + 1 && c.top >= t.bottom - 1 };
    });
    ok(`10. ${label}: folded, clear of most of the map, its arrows off its words`, small.share < (label.startsWith('small') ? 0.7 : 0.35) && small.inside && small.clear && small.all && small.between, JSON.stringify(small));
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `folded-${label}.png`) });
    await context.close();
  }

  // On its side: the buttons on the screen, clear of the bars, with a route up or without.
  for (const [width, height] of [[844, 390], [740, 360], [667, 375], [568, 320]]) {
    fleet = FLEET;
    reset();
    const { context, page, errors } = await open(browser, { width, height });
    allErrors.push(errors);
    await explorer(page);
    const look = () => page.evaluate(() => {
      const box = (el) => { const r = el.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; };
      const hit = (x, y) => x.l < y.r && y.l < x.r && x.t < y.b && y.t < x.b;
      const fabs = [...document.querySelectorAll('.mapFab')].filter((b) => b.offsetWidth).map(box);
      const bars = ['.mapTop', '#mapRouteBar', '#mapSaveSheet'].map((q) => document.querySelector(q)).filter((el) => el.offsetWidth).map(box);
      const all = [...fabs, ...bars];
      return { n: fabs.length, bars, fabs, ok: fabs.every((f, i) => f.l >= 0 && f.t >= 0 && f.r <= innerWidth && f.b <= innerHeight && all.every((o, k) => k === i || !hit(f, o))) };
    });
    let l = await look();
    ok(`10. ${width}x${height}: the buttons clear of the top bar`, l.ok && l.n >= 4, JSON.stringify(l));
    await page.evaluate(() => LiveMap.bus('14', 1));
    await settled(page);
    l = await look();
    ok(`10. ${width}x${height}: and of the route's bar`, l.ok && l.n >= 5 && l.bars.length === 2, JSON.stringify(l));
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `side-${width}.png`) });
    await page.evaluate((code) => window.__hooks.onPick({ kind: 'stop', code }), RUN14[40]);
    await page.waitForSelector('.mapCard .mcPicked');
    await page.waitForTimeout(300);
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `side-card-${width}.png`) });
    await page.evaluate(() => { MapCard.close(); document.querySelector('#mapSave').click(); });
    await page.waitForTimeout(200);
    l = await look();
    ok(`10. ${width}x${height}: and of the save sheet`, l.ok, JSON.stringify(l));
    await context.close();
  }

  // Text at 200%, on a small phone on its side: the bar keeps under the top bar, scrolling what
  // doesn't fit, and a stop's card fits between them; the
  // sheet's list can be got to.
  for (const lang of ['en', 'ms', 'ta']) {
    fleet = FLEET;
    reset();
    const { context, page, errors } = await open(browser, { width: 568, height: 320, lang });
    allErrors.push(errors);
    await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
    await explorer(page);
    await page.evaluate(() => LiveMap.bus('382', 1));
    await page.waitForFunction(() => document.querySelector('#mapRouteSay').textContent);
    const big = () => page.evaluate(() => {
      const box = (q) => { const r = document.querySelector(q).getBoundingClientRect(); return { t: r.top, b: r.bottom, h: r.height }; };
      const el = document.querySelector('#mapRouteBar');
      return { top: box('.mapTop'), bar: box('#mapRouteBar'), all: el.scrollHeight <= el.clientHeight + 1 || getComputedStyle(el).overflowY === 'auto', card: document.querySelector('.mapCard') && box('.mapCard') };
    });
    let b = await big();
    ok(`10. 200% text on its side (${lang}): the bar under the top bar, all of it to be read`, b.bar.t >= b.top.b && b.bar.b <= 320 && b.all, JSON.stringify(b));
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `big-${lang}.png`) });
    await page.evaluate((code) => window.__hooks.onPick({ kind: 'stop', code }), RUNS['382'][1].stops[3]);
    await page.waitForSelector('.mapCard .mcPicked');
    await page.waitForTimeout(400);
    b = await big();
    ok(`10. 200% text on its side (${lang}): a stop's card between the bars`, b.card.t >= b.top.b - 1 && b.card.b <= b.bar.t + 1 && b.card.h > 50, JSON.stringify(b));
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `big-card-${lang}.png`) });
    // The sheet: its box, then its last bus, to be got to and tapped.
    await page.evaluate(() => { MapCard.close(); MapRoute.openPicker(); });
    await page.fill('#busRouteInput', '1');
    const row = page.locator('#busRouteList [data-mr-pick]').last();
    await row.scrollIntoViewIfNeeded();
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `big-sheet-${lang}.png`) });
    const no = await row.getAttribute('data-mr-pick');
    await row.click({ timeout: 3000 }).catch(() => {});
    await page.waitForTimeout(300);
    ok(`10. 200% text on its side (${lang}): the sheet's last bus can be picked`, (await state(page)).now?.service === no, no);
    await context.close();
  }

  // A bus off the screen that takes the focus, and a card that goes off with its stop.
  {
    fleet = FLEET;
    reset();
    const { context, page, errors } = await open(browser);
    allErrors.push(errors);
    await explorer(page);
    await page.evaluate((code) => window.__hooks.onPick({ kind: 'stop', code }), RUN14[40]);
    await page.waitForSelector('.mapCard .svcPill', { state: 'attached' });
    const top = (y) => page.evaluate(([at, y]) => { __map.view = { at, k: 20000, x: 195, y }; MapCard.place(); const c = document.querySelector('.mapCard'); return [c.offsetTop, c.offsetTop + c.offsetHeight]; }, [AT[RUN14[40]], y]);
    ok('10. no route up: a card stays by its stop as it goes off', (await top(30))[0] === 46 && (await top(-15))[0] === 1 && (await top(860))[1] === 844, JSON.stringify([await top(30), await top(-15), await top(860)]));
    await page.evaluate(() => MapCard.close());
    await show(page, '14', 1);
    await page.waitForFunction(() => document.querySelectorAll('#liveMap [data-mr-bus]').length === 8);
    await page.evaluate((at) => { __map.view = { at, k: 200000, x: 195, y: 400 }; Object.values(__map.groups).flat().forEach((it) => it.place?.()); }, AT[RUN14[40]]);
    const seen = [];
    for (let i = 0; i < 8; i++) {
      seen.push(await page.evaluate(async (i) => {
        const b = document.querySelectorAll('#liveMap [data-mr-bus]')[i];
        b.focus();
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        const r = b.getBoundingClientRect(), m = document.querySelector('#liveMap');
        return r.left >= 0 && r.right <= innerWidth && r.top >= 60 && r.bottom <= document.querySelector('#mapRouteBar').getBoundingClientRect().top && !m.scrollLeft && !m.scrollTop;
      }, i));
    }
    ok('10. a bus off the screen is brought on to it with the focus', seen.every(Boolean), JSON.stringify(seen));
    await context.close();
  }

  // A station's and a shuttle stop's card: folded as a route's drawn, Details opens it out, and it's
  // whole, without the button, once the route's away.
  {
    fleet = FLEET;
    reset();
    const { context, page, errors } = await open(browser);
    allErrors.push(errors);
    await explorer(page);
    const look = () => page.evaluate(() => { const c = document.querySelector('.mapCard'), b = c.querySelector('.mcFold'); return { h: c.offsetHeight, name: !!c.querySelector('.mcTitle strong').offsetHeight, go: !!c.querySelector('[data-mc-go]').offsetHeight, button: b.offsetHeight ? b.innerText.trim() : null, open: b.getAttribute('aria-expanded') }; });
    const campus = await page.evaluate(() => Campus.load().then(() => Campus.dots(() => true)[0].key));
    for (const [what, pick] of [['a station', { kind: 'station', name: 'Bedok', codes: ['EW5'], lat: 1.324, lng: 103.93 }], ['a shuttle stop', { kind: 'campus', key: campus }]]) {
      await page.evaluate((p) => window.__hooks.onPick(p), pick);
      await page.waitForTimeout(300);
      const whole = await look();
      ok(`5. ${what}, no route up: whole, no Details`, whole.go && whole.button === null, JSON.stringify(whole));
      await show(page, '14', 1);
      const small = await look();
      ok(`5. ${what}: folded as a route's drawn`, small.name && !small.go && small.button === 'Details' && small.open === 'false' && small.h < 180 && small.h < whole.h, JSON.stringify(small));
      if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `folded-${pick.kind}.png`) });
      await page.click('.mapCard .mcFold');
      const again = await look();
      ok(`5. ${what}: Details opens it out`, again.go && again.open === 'true', JSON.stringify(again));
      await page.evaluate((p) => window.__hooks.onPick(p), pick);
      ok(`5. ${what} tapped with a route up: folded`, !(await look()).go);
      await page.evaluate(() => MapRoute.clear());
      const after = await look();
      ok(`5. ${what}: whole once it's away`, after.go && after.button === null, JSON.stringify(after));
    }
    await context.close();
  }

  // Clear to read, zoomed out: no crowd rings while a route's up, and smaller buses.
  {
    fleet = FLEET;
    reset();
    const { context, page, errors } = await open(browser);
    allErrors.push(errors);
    await explorer(page);
    await page.evaluate(() => { Crowd.busiest = () => 'h'; window.dispatchEvent(new Event('crowdchange')); });
    const rings = () => page.evaluate(() => __map.pois.filter((p) => p.kind === 'station' && p.crowd).length);
    const before = await rings();
    await show(page, '14', 1);
    await page.waitForFunction(() => document.querySelectorAll('#liveMap [data-mr-bus]').length === 8);
    ok('10. a route up: the stations have no crowd rings', before > 100 && (await rings()) === 0, `${before} ${await rings()}`);
    const size = (zoom) => page.evaluate((z) => { __map.zoom = z; __hooks.onMove(); return Math.round(document.querySelector('[data-mr-bus]').offsetWidth); }, zoom);
    ok('10. its buses are smaller zoomed out, and as they were closer in', (await size(12)) === 22 && (await size(15)) === 32, `${await size(12)} ${await size(15)}`);
    await page.evaluate(() => MapRoute.clear());
    ok('10. put away: the rings are back', (await rings()) === before);
    await context.close();
  }

  const errs = allErrors.flat();
  ok('11. no page errors', errs.length === 0, errs.join(' | '));
  await browser.close();
  console.log(fails ? `${fails} failed` : 'all passed');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
