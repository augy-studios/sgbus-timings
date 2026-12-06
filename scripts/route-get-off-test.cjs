// Tests "Get off here" in a bus's route list (main-site/script.js, renderServiceModal; Trip.getOff
// in js/trip.js): on a trip, Route from here picks out the stop the trip gets off a bus at, for
// the ride you're on or the next one ahead, on both tabs, with a label, and scrolls the list to
// it. Only if the bus shown stops there after the stop it was opened from; never with no trip.
// The page runs in Chrome under Playwright, from this checkout, with a made-up bus route.
//
//   node scripts/route-get-off-test.cjs
//
// Needs Playwright, as scripts/ride-check-test.cjs does. No server: the page is served from
// main-site/ by Playwright itself, /api/bus-routes answers with the made-up route, and the
// rest of /api/* answers "not found", so nothing live is asked.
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
  console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${extra ? ` :: ${extra}` : ''}`);
  if (!cond) failures++;
}

// Bus 99: 40 stops, 90001 to 90040, there and back. Bus 98 runs 90001 to 90010 only.
const code = (i) => String(90001 + i);
const along = Array.from({ length: 40 }, (_, i) => code(i));
const times = (n) => Array(n).fill('0600-2300'.padEnd(24, ' '));
const ROUTES = {
  services: { 99: { op: 'SBST', cat: 'TRUNK', dirs: { 1: [along[0], along[39]], 2: [along[39], along[0]] } }, 98: { op: 'SBST', cat: 'TRUNK', dirs: { 1: [along[0], along[9]] } } },
  runs: {
    99: { 1: { stops: along, times: times(40) }, 2: { stops: [...along].reverse(), times: times(40) } },
    98: { 1: { stops: along.slice(0, 10), times: times(10) } },
  },
};
const at = (i) => [1.30 + i * 0.002, 103.80];

// A walk to stop `board`, then bus 99 from `board` to `alight`, then a walk.
function tripLegs(board, alight) {
  const ride = Array.from({ length: alight - board + 1 }, (_, k) => board + k);
  return [
    { kind: 'walk', label: 'Walk', points: [[1.299, 103.80], at(board)], names: ['Start', code(board)], to: code(board), minutes: 2 },
    {
      kind: 'bus', label: 'Bus 99', service: '99', board: code(board), alight: code(alight),
      points: ride.map(at), names: ride.map(code), codes: ride.map(code), to: code(alight),
      minutes: ride.length, wait: 0, walkAfter: 0,
    },
    { kind: 'walk', label: 'Walk', points: [at(alight), [at(alight)[0], 103.801]], names: [code(alight), 'Home'], to: 'Home', minutes: 2 },
  ];
}

(async () => {
  const browser = await playwright.chromium.launch({ headless: true, ...(process.env.CHROME && { executablePath: process.env.CHROME }) });
  const errors = [];
  const context = await browser.newContext({ geolocation: { latitude: 1.299, longitude: 103.80, accuracy: 20 }, permissions: ['geolocation'], serviceWorkers: 'block', viewport: { width: 420, height: 800 } });
  await context.route(`${ORIGIN}/**`, async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === '/api/bus-routes') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(ROUTES) });
    if (url.pathname.startsWith('/api/')) return route.fulfill({ status: 404, contentType: 'application/json', body: '{}' });
    const file = path.join(SITE, url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname));
    if (!file.startsWith(SITE) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return route.fulfill({ status: 404, body: '' });
    return route.fulfill({ status: 200, contentType: TYPES[path.extname(file)] || 'application/octet-stream', body: fs.readFileSync(file) });
  });
  await context.route(/^(?!https:\/\/sgbus\.test\/)/, (route) => route.fulfill({ status: 404, body: '' }));
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(String(e.message)));
  page.on('dialog', (d) => d.accept());
  await page.clock.install({ time: new Date('2026-12-05T09:00:00+08:00') });
  await page.goto(`${ORIGIN}/`);
  await page.waitForFunction(() => window.Trip && window.BusNet && typeof openService === 'function');
  await page.evaluate(() => { document.querySelectorAll('.modal-backdrop:not(.hidden):not(.docked)').forEach((m) => window.closeModal(m.id)); document.body.classList.remove('touring'); });

  // Opens bus `no`'s Route from here at `from`, and reads the list: the stops picked out, their
  // labels, and how far it's scrolled.
  async function look(no, from, { tab = null, dir = null } = {}) {
    return page.evaluate(async ([no, from, tab, dir]) => {
      await openService(no, { fromStop: from, onward: true, dir: 1 });
      if (tab) document.querySelector(`#svcModeTabs [data-svc-mode="${tab}"]`).click();
      if (dir) document.querySelector(`#svcDirTabs [data-dir="${dir}"]`).click();
      const list = document.querySelector('#routeList');
      const marked = [...list.querySelectorAll('.routeStop.getOff')];
      return {
        stops: marked.map((b) => b.dataset.stop),
        labels: marked.map((b) => b.querySelector('.getOffTag')?.textContent || ''),
        tags: list.querySelectorAll('.getOffTag').length,
        scroll: list.scrollTop,
        inView: marked[0] ? (() => { const r = marked[0].getBoundingClientRect(), l = list.getBoundingClientRect(); return r.top >= l.top && r.bottom <= l.bottom; })() : null,
      };
    }, [no, from, tab, dir]);
  }
  const close = () => page.evaluate(() => window.closeModal('svcModal'));

  // ---- 1. no trip: nothing picked out ----
  {
    const r = await look('99', code(2));
    ok('with no trip, no stop is picked out', r.stops.length === 0 && r.tags === 0, JSON.stringify(r));
    ok('Trip.getOff is null with no trip', (await page.evaluate(() => Trip.getOff())) === null);
    await close();
  }

  // ---- 2. on a trip, walking to the bus: the ride ahead's stop ----
  await page.evaluate((l) => Trip.start({ title: 'To Home', legs: l, to: { label: 'Home', lat: 1.4, lng: 103.801 } }), tripLegs(2, 30));
  {
    const off = await page.evaluate(() => Trip.getOff());
    ok('Trip.getOff gives the ride ahead\'s stop', off?.code === code(30) && off?.service === '99', JSON.stringify(off));
    const r = await look('99', code(2));
    ok('From here: the stop is picked out', r.stops.length === 1 && r.stops[0] === code(30), JSON.stringify(r));
    ok('it says Get off here', r.labels[0] === 'Get off here', r.labels[0]);
    ok('the list scrolls to it', r.scroll > 0 && r.inView === true, JSON.stringify(r));
    await close();
  }

  // ---- 3. the whole route, on the other tab ----
  {
    const r = await look('99', code(2), { tab: 'whole' });
    ok('All stops: the stop is picked out too', r.stops.length === 1 && r.stops[0] === code(30), JSON.stringify(r));
    ok('and in view', r.inView === true, JSON.stringify(r));
    await close();
  }

  // ---- 3b. the tag's green on what it's on: AA in light, dark and High contrast ----
  for (const [mode, contrast] of [['light', ''], ['dark', ''], ['light', 'more'], ['dark', 'more']]) {
    const ratio = await page.evaluate(async ([mode, contrast]) => {
      document.documentElement.dataset.mode = mode;
      if (contrast) document.documentElement.dataset.contrast = contrast; else delete document.documentElement.dataset.contrast;
      await openService('99', { fromStop: '90003', onward: true, dir: 1 });
      // Every colour as [r, g, b, a], 0 to 1, from rgb() or color(srgb ...).
      const parse = (c) => {
        const n = c.match(/[\d.]+/g).map(Number);
        const srgb = c.startsWith('color(');
        const [r, g, b] = srgb ? n.slice(0, 3) : n.slice(0, 3).map((v) => v / 255);
        return [r, g, b, n[3] ?? 1];
      };
      const over = (top, under) => top.slice(0, 3).map((v, i) => v * top[3] + under[i] * (1 - top[3])).concat(1);
      const tag = document.querySelector('.getOffTag');
      const layers = [];
      for (let el = tag; el; el = el.parentElement) layers.push(parse(getComputedStyle(el).backgroundColor));
      let bg = [1, 1, 1, 1];
      if (mode === 'dark') bg = [0, 0, 0, 1];
      for (const l of layers.reverse()) bg = over(l, bg);
      const lum = ([r, g, b]) => [r, g, b].map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0);
      const ink = over(parse(getComputedStyle(tag).color), bg);
      const [hi, lo] = [lum(ink), lum(bg)].sort((a, b) => b - a);
      window.closeModal('svcModal');
      return (hi + 0.05) / (lo + 0.05);
    }, [mode, contrast]);
    ok(`Get off here's green is AA, ${mode}${contrast ? ', High contrast' : ''}`, ratio >= 4.5, ratio.toFixed(2));
  }

  // ---- 4. from a stop past it, or the other way: nothing ----
  {
    const r = await look('99', code(35));
    ok('opened past the stop, nothing is picked out', r.stops.length === 0, JSON.stringify(r));
    const back = await look('99', code(2), { tab: 'whole', dir: 2 });
    ok('the way back, where it comes before here: nothing', back.stops.length === 0, JSON.stringify(back));
    await close();
  }

  // ---- 5. another bus that doesn't go there: nothing ----
  {
    const r = await look('98', code(2));
    ok('a bus that doesn\'t stop there: nothing', r.stops.length === 0, JSON.stringify(r));
    await close();
  }

  // ---- 6. after the trip ends: nothing ----
  {
    await page.evaluate(() => Trip.stop());
    const r = await look('99', code(2));
    ok('once the trip ends, nothing is picked out', r.stops.length === 0 && (await page.evaluate(() => Trip.getOff())) === null, JSON.stringify(r));
    await close();
  }

  ok('no page errors', errors.length === 0, errors.join(' | '));
  await browser.close();
  console.log(failures ? `${failures} failed` : 'all passed');
  process.exit(failures ? 1 : 0);
})();
