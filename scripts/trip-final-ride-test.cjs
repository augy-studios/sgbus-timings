// Tests that a trip's last ride isn't ended early, nor judged false for it (bug report 2VEY:
// "Early trigger of destination reached causes final leg to be marked as false ride"):
// main-site/js/trip.js (check, endHeld) and js/rides.js (see's atEnd, holdEnd, done). The page runs
// in Chrome under Playwright, from this checkout, with the phone's location and the clock moved
// along by hand, as scripts/ride-check-test.cjs does. The trip is made up: a bus (56) with six
// stops 700 m apart, the trip's last (and only) part.
//
//   node scripts/trip-final-ride-test.cjs
//
// What it checks:
//   1. Fixes stop a stop short of the end and the clock runs the ride on: the trip isn't
//      "arrived" while the location hasn't seen you at the last stop, and then a fix there ends it
//      and the ride counts.
//   2. A fix 180 m short of the last stop (near enough for the old end, not at the stop) doesn't end
//      the trip; one at the stop does, and the ride counts.
//   3. Fixes never come back: once the ride's planned time (and its slack) is well past, the trip
//      ends on the clock, and the ride, which the location saw you board and go along, still counts.
//   4. A ride never seen at its start isn't held and isn't counted (nothing was seen to count).
//   5. With no location at all, the clock ends the trip as before, with no ride counted.
//   6. RideCheck.holdEnd, as a unit.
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

// Six stops in a line north, 0.0063 degrees (about 700 m) apart.
const STOP_DEG = 0.0063;
const stop = (k) => [1.3 + k * STOP_DEG, 103.85];
const busLeg = () => ({
  kind: 'bus', label: 'Bus 56', service: '56', route: '56', board: '10001', alight: '10006',
  points: [0, 1, 2, 3, 4, 5].map(stop), names: ['A', 'B', 'C', 'D', 'E', 'F'], to: 'F',
  minutes: 15, wait: 0, walkAfter: 0,
});

(async () => {
  const browser = await playwright.chromium.launch({ headless: true, ...(process.env.CHROME && { executablePath: process.env.CHROME }) });
  const errors = [];

  async function setUp(at, { noLocation = false } = {}) {
    const context = await browser.newContext({ geolocation: noLocation ? undefined : { latitude: at[0], longitude: at[1], accuracy: 20 }, permissions: noLocation ? [] : ['geolocation'], serviceWorkers: 'block' });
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
    await page.clock.install({ time: new Date('2026-12-18T09:00:00+08:00') });
    await page.goto(`${ORIGIN}/`);
    await page.waitForFunction(() => window.Trip && window.RideCheck && window.MainScreen);
    await page.evaluate(() => { document.querySelectorAll('.modal-backdrop:not(.hidden):not(.docked)').forEach((m) => window.closeModal(m.id)); document.body.classList.remove('touring'); });
    return { context, page };
  }

  const go = (context, at, accuracy = 20) => context.setGeolocation({ latitude: at[0], longitude: at[1], accuracy });
  const wait = (page, ms) => page.clock.runFor(ms);
  const busCount = (page) => page.evaluate(() => RideCheck.record().buses['56']?.n || 0);

  // Starts the trip and rides it for real to stop `to`: at the start a minute, then a stop each 3 minutes.
  async function rideTo(page, context, to) {
    await go(context, stop(0));
    await page.evaluate((l) => Trip.start({ title: 'Test', legs: [l] }), busLeg());
    await wait(page, 60 * 1000);
    await go(context, stop(0));
    await wait(page, 2000);
    for (let k = 1; k <= to; k++) {
      await wait(page, 3 * 60 * 1000);
      await go(context, stop(k));
      await wait(page, 3000);
    }
  }
  // Whether the trip has ended as arrived (its saved copy says so, or it's gone from the bar).
  const arrived = (page) => page.evaluate(() => {
    const raw = sessionStorage.getItem('sgbus.trip');
    const t = raw ? JSON.parse(raw) : null;
    return !!t?.arrived || !Trip.active();
  });

  // ---- 1. fixes stop a stop short; the clock runs on ----
  {
    const { context, page } = await setUp(stop(0));
    await rideTo(page, context, 4);
    await wait(page, 4 * 60 * 1000); // no fix: the clock has it at the last stop and past
    ok('1 clock alone does not end the trip at the last stop', !(await arrived(page)) && (await busCount(page)) === 0);
    await go(context, stop(5));
    await wait(page, 5000);
    ok('1 a fix at the last stop ends it', await arrived(page));
    ok('1 and the ride counts', (await busCount(page)) === 1);
    await context.close();
  }

  // ---- 2. a fix near the stop, not at it ----
  {
    const { context, page } = await setUp(stop(0));
    await rideTo(page, context, 4);
    await wait(page, 3 * 60 * 1000);
    await go(context, [stop(5)[0] - 0.0016, stop(5)[1]]); // ~180 m short
    await wait(page, 5000);
    ok('2 180 m short of the last stop: not ended', !(await arrived(page)));
    await go(context, stop(5));
    await wait(page, 5000);
    ok('2 at the stop: ended, and the ride counts', (await arrived(page)) && (await busCount(page)) === 1);
    await context.close();
  }

  // ---- 3. fixes never come back ----
  {
    const { context, page } = await setUp(stop(0));
    await rideTo(page, context, 3);
    await wait(page, 20 * 60 * 1000);
    await wait(page, 20 * 60 * 1000);
    ok('3 far past its time with no fix: ended on the clock', await arrived(page));
    ok('3 the ride seen boarding and along the way still counts', (await busCount(page)) === 1);
    await context.close();
  }

  // ---- 4. never seen at the start ----
  {
    const { context, page } = await setUp([1.4, 103.9]);
    await page.evaluate((l) => Trip.start({ title: 'Test', legs: [l] }), busLeg());
    await wait(page, 60 * 1000);
    await wait(page, 30 * 60 * 1000);
    ok('4 not seen at the start: no ride counted', (await busCount(page)) === 0);
    await context.close();
  }

  // ---- 5. no location ----
  {
    const { context, page } = await setUp(stop(0), { noLocation: true });
    await page.evaluate((l) => Trip.start({ title: 'Test', legs: [l] }), busLeg());
    await wait(page, 25 * 60 * 1000);
    ok('5 no location: the clock ends the trip', await arrived(page));
    ok('5 and no ride is counted', (await busCount(page)) === 0);
    await context.close();
  }

  // ---- 6. holdEnd as a unit ----
  {
    const { context, page } = await setUp(stop(0));
    const r = await page.evaluate((l) => {
      const min = 60000;
      return [
        RideCheck.holdEnd(l, { startAt: 1, atEnd: false }, 10 * min),
        RideCheck.holdEnd(l, { startAt: 1, atEnd: true }, 10 * min),
        RideCheck.holdEnd(l, { startAt: null }, 10 * min),
        RideCheck.holdEnd(l, { startAt: 1, atEnd: false }, 60 * min),
        RideCheck.holdEnd({ kind: 'walk', points: l.points }, { startAt: 1 }, 1),
      ];
    }, busLeg());
    ok('6 holdEnd: held / at the end / never boarded / long overdue / a walk', JSON.stringify(r) === '[true,false,false,false,false]', JSON.stringify(r));
    await context.close();
  }

  ok('no page errors', errors.length === 0, errors.join(' | '));
  await browser.close();
  console.log(failures ? `\n${failures} FAILED` : '\nall passed');
  process.exit(failures ? 1 : 0);
})();
