// Tests End trip once you've got off at the last stop (main-site/js/trip.js, offLastRide and
// arriveByHand): the trip counts as got there, earning its uwuCoins (js/coins.js) and kept as
// arrived in Your trips (js/history.js). The page runs in Chrome under Playwright, from this
// checkout, with the phone's location and the clock moved along by hand, as a trip would.
//
//   node scripts/trip-end-by-hand-test.cjs
//
// Needs Playwright, as scripts/ride-check-test.cjs does. No server: the page is served from
// main-site/ by Playwright itself, and /api/* answers "not found", so nothing live is asked.
//
// What it checks, on a train ride and then a walk to the end:
//   1. Off at the last station and on the walk, End trip earns the trip's coins, once, and Your
//      trips keeps it as arrived.
//   2. Ended a station before the last, it earns nothing and isn't kept as arrived.
//   3. The ride skipped through with Next to the walk, End trip earns nothing.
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

// Stations in order along a line, from the rail data the site uses.
const rail = JSON.parse(fs.readFileSync(path.join(SITE, 'data/rail-stations.json'), 'utf8')).stations;
function stretch(line, from = 1, count = 4) {
  const num = (c) => Number(c.slice(line.length).replace(/\D.*$/, ''));
  const on = rail
    .map((s) => ({ s, code: s.codes.find((c) => c.startsWith(line) && /^\d+$/.test(c.slice(line.length))) }))
    .filter((x) => x.code)
    .sort((a, b) => num(a.code) - num(b.code));
  const start = Math.max(0, on.findIndex((x) => num(x.code) >= from));
  return on.slice(start, start + count).map((x) => ({ name: x.s.name, at: [x.s.lat, x.s.lng] }));
}

// A train ride along `stops`, then a walk of about 600 m north from the last station.
function tripLegs(stops) {
  const end = stops[stops.length - 1].at;
  const home = [end[0] + 0.0055, end[1]];
  return [
    {
      kind: 'train', label: 'EW Line', route: 'EW', lrt: false,
      points: stops.map((s) => s.at), names: stops.map((s) => s.name), to: stops[stops.length - 1].name,
      minutes: (stops.length - 1) * 2.5, wait: 0, walkAfter: 0,
    },
    { kind: 'walk', label: 'Walk', points: [end, home], names: [stops[stops.length - 1].name, 'Home'], to: 'Home', minutes: 8 },
  ];
}

(async () => {
  const browser = await playwright.chromium.launch({ headless: true, ...(process.env.CHROME && { executablePath: process.env.CHROME }) });
  const errors = [];

  async function setUp(at) {
    const context = await browser.newContext({ geolocation: { latitude: at[0], longitude: at[1], accuracy: 20 }, permissions: ['geolocation'], serviceWorkers: 'block' });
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
    await page.clock.install({ time: new Date('2026-12-05T09:00:00+08:00') });
    await page.goto(`${ORIGIN}/`);
    await page.waitForFunction(() => window.Trip && window.RideCheck && window.Coins && window.TripHistory && window.MainScreen);
    await page.evaluate(() => { document.querySelectorAll('.modal-backdrop:not(.hidden):not(.docked)').forEach((m) => window.closeModal(m.id)); document.body.classList.remove('touring'); });
    return { context, page };
  }

  const go = (context, at) => context.setGeolocation({ latitude: at[0], longitude: at[1], accuracy: 20 });
  const wait = (page, ms) => page.clock.runFor(ms);

  // Starts the trip and rides its train for real up to stop `upTo` (the last, unless given).
  async function ride(page, context, legs, upTo = legs[0].points.length - 1) {
    const leg = legs[0];
    await go(context, leg.points[0]);
    await page.evaluate((l) => Trip.start({ title: 'Test', legs: l }), legs);
    await wait(page, 60 * 1000);
    await go(context, leg.points[0]);
    await wait(page, 2000);
    const step = (leg.minutes * 60000) / (leg.points.length - 1);
    for (let k = 1; k <= upTo; k++) {
      await wait(page, step);
      await go(context, leg.points[k]);
      await wait(page, 3000);
    }
    await wait(page, 5000);
  }

  const endTrip = (page) => page.evaluate(() => document.querySelector('#tripEnd').click());
  const state = (page) => page.evaluate(() => ({
    active: Trip.active(),
    balance: Coins.balance(),
    paid: JSON.parse(localStorage.getItem('sgbus_coins') || '{"log":[]}').log.filter((e) => e.why === 'trip').length,
    arrived: TripHistory.list().at(-1)?.arrived ?? null,
  }));

  const stops = stretch('EW', 20, 4);

  // ---- 1. off at the last station, on the walk: End trip earns the coins ----
  {
    const legs = tripLegs(stops);
    const { context, page } = await setUp(stops[0].at);
    await ride(page, context, legs);
    ok('on the walk after the last station', (await page.evaluate(() => Trip.progress()?.legIndex)) === 1);
    // A little way along the walk, well short of its end.
    await go(context, [stops[3].at[0] + 0.001, stops[3].at[1]]);
    await wait(page, 5000);
    await endTrip(page);
    const s = await state(page);
    ok('End trip off at the last stop ends the trip', !s.active);
    ok('it earns the trip\'s coins', s.balance > 0 && s.paid === 1, JSON.stringify(s));
    ok('Your trips keeps it as arrived', s.arrived === true, JSON.stringify(s));
    await context.close();
  }

  // ---- 2. ended a station before the last: nothing ----
  {
    const legs = tripLegs(stops);
    const { context, page } = await setUp(stops[0].at);
    await ride(page, context, legs, 2);
    await endTrip(page);
    const s = await state(page);
    ok('End trip a station early ends the trip', !s.active);
    ok('it earns nothing', s.balance === 0 && s.paid === 0, JSON.stringify(s));
    ok('Your trips keeps it as ended early', s.arrived === false, JSON.stringify(s));
    await context.close();
  }

  // ---- 3. the ride skipped with Next: nothing ----
  {
    const legs = tripLegs(stops);
    const { context, page } = await setUp(stops[0].at);
    await go(context, stops[0].at);
    await page.evaluate((l) => Trip.start({ title: 'Test', legs: l }), legs);
    await wait(page, 60 * 1000);
    await page.evaluate(() => document.querySelector('#tripNext').click());
    await wait(page, 5000);
    await endTrip(page);
    const s = await state(page);
    ok('Next then End trip earns nothing', !s.active && s.balance === 0 && s.paid === 0, JSON.stringify(s));
    await context.close();
  }

  ok('no page errors', errors.length === 0, errors.join(' | '));
  await browser.close();
  console.log(failures ? `\n${failures} failed` : '\nAll passed');
  process.exit(failures ? 1 : 0);
})();
