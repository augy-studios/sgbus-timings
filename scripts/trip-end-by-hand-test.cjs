// Tests End trip (main-site/js/trip.js, settle): once you've got off at the last stop the trip
// counts as got there (offLastRide, arriveByHand), earning its uwuCoins (js/coins.js) and kept as
// arrived in Your trips (js/history.js); ended sooner, it earns for the rides so far, with
// nothing for getting there (Coins.forPart). The page runs in Chrome under Playwright, from this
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
//   2. Ended a station before the last, it earns the distance ridden so far, kept as early, with
//      nothing for getting there, the line or its operator; Your trips keeps it as ended early.
//   3. The ride skipped through with Next to the walk, End trip earns nothing.
//   4. Ended at the first station before moving, nothing.
//   5. On two train rides, ended part-way along the second: the first in full (its distance,
//      line and operator), the second by its distance so far.
//   6. A new trip started part-way along one pays the old one's rides so far, as End trip would.
//   7. Part-way along a ride gone faster than a train goes, nothing.
//   8. uwuCoins History says a trip ended early was.
//   9. Start trip asks first with a trip still going (Trip.okToStart): Cancel keeps it, OK lets
//      the new one start; with none going, or one got there, it doesn't ask.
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

  const lastTrip = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('sgbus_coins') || '{"log":[]}').log.find((e) => e.why === 'trip') || null);
  const metres = ([lat1, lng1], [lat2, lng2]) => {
    const rad = (d) => (d * Math.PI) / 180;
    const h = Math.sin(rad(lat2 - lat1) / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lng2 - lng1) / 2) ** 2;
    return 6371000 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
  };
  // Kilometres along stations, stop to stop.
  const km = (st) => st.slice(1).reduce((sum, s, i) => sum + metres(st[i].at, s.at), 0) / 1000;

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

  // ---- 2. ended a station before the last: the distance so far ----
  {
    const legs = tripLegs(stops);
    const { context, page } = await setUp(stops[0].at);
    await ride(page, context, legs, 2);
    await endTrip(page);
    const s = await state(page);
    const e = await lastTrip(page);
    const want = Math.floor(km(stops.slice(0, 3)) / 2);
    ok('End trip a station early ends the trip', !s.active);
    ok('it earns the distance ridden so far, once', want > 0 && s.paid === 1 && s.balance === want && e.parts.km === want, JSON.stringify({ s, e, want }));
    ok('kept as early, nothing for getting there, the line or its operator', e.early === true && !e.parts.finish && !e.parts.lines && !e.parts.trainOps, JSON.stringify(e));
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

  // ---- 4. ended before moving: nothing ----
  {
    const legs = tripLegs(stops);
    const { context, page } = await setUp(stops[0].at);
    await page.evaluate((l) => Trip.start({ title: 'Test', legs: l }), legs);
    await wait(page, 60 * 1000);
    await go(context, stops[0].at);
    await wait(page, 5000);
    await endTrip(page);
    const s = await state(page);
    ok('End trip before moving earns nothing', !s.active && s.balance === 0 && s.paid === 0, JSON.stringify(s));
    await context.close();
  }

  // ---- 5. two rides, ended part-way along the second ----
  const more = stretch('EW', 23, 4);
  {
    const legs = [tripLegs(stops)[0], { ...tripLegs(more)[0] }, tripLegs(more)[1]];
    const { context, page } = await setUp(stops[0].at);
    await ride(page, context, legs);
    ok('on to the second train at the change', (await page.evaluate(() => Trip.progress()?.legIndex)) === 1);
    // The second: at its first station a minute, then two stations along.
    await wait(page, 60 * 1000);
    await go(context, more[0].at);
    await wait(page, 2000);
    for (const k of [1, 2]) {
      await wait(page, 2.5 * 60000);
      await go(context, more[k].at);
      await wait(page, 3000);
    }
    await endTrip(page);
    const e = await lastTrip(page);
    const want = Math.floor((km(stops) + km(more.slice(0, 3))) / 2);
    ok('the first ride in full, the second so far', e && e.early && e.parts.km === want && e.parts.lines === 2 && e.parts.trainOps === 4 && !e.parts.changes && !e.parts.finish, JSON.stringify({ e, want }));
    await context.close();
  }

  // ---- 6. a new trip started part-way along one ----
  {
    const legs = tripLegs(stops);
    const { context, page } = await setUp(stops[0].at);
    await ride(page, context, legs, 2);
    await page.evaluate((l) => Trip.start({ title: 'Another', legs: l }), tripLegs(more));
    const s = await state(page);
    ok('a new trip pays the old one\'s rides so far', s.active && s.paid === 1 && s.balance === Math.floor(km(stops.slice(0, 3)) / 2), JSON.stringify(s));
    await page.evaluate(() => Trip.stop());
    await context.close();
  }

  // ---- 7. part-way, faster than a train goes: nothing ----
  {
    const legs = tripLegs(stops);
    const { context, page } = await setUp(stops[0].at);
    await go(context, stops[0].at);
    await page.evaluate((l) => Trip.start({ title: 'Test', legs: l }), legs);
    await wait(page, 60 * 1000);
    await go(context, stops[0].at);
    await wait(page, 2000);
    for (const k of [1, 2]) {
      await wait(page, 15 * 1000);
      await go(context, stops[k].at);
      await wait(page, 2000);
    }
    await endTrip(page);
    const s = await state(page);
    ok('part-way, faster than a train goes: nothing', !s.active && s.balance === 0 && s.paid === 0, JSON.stringify(s));
    await context.close();
  }

  // ---- 8. History says so ----
  {
    const legs = tripLegs(stops);
    const { context, page } = await setUp(stops[0].at);
    await ride(page, context, legs, 2);
    await endTrip(page);
    const words = await page.evaluate(() => Coins.entryWords(JSON.parse(localStorage.getItem('sgbus_coins')).log[0]));
    ok('History: ended before getting there, then the distance', /^Ended before getting there · \d+ for the distance$/.test(words.more), JSON.stringify(words));
    await context.close();
  }

  // ---- 9. Start trip asks first ----
  {
    const legs = tripLegs(stops);
    const { context, page } = await setUp(stops[0].at);
    const asked = [];
    let answer = false;
    page.on('dialog', (d) => { asked.push(d.message()); return answer ? d.accept() : d.dismiss(); });
    ok('no trip going: no question', (await page.evaluate(() => Trip.okToStart())) === true && asked.length === 0, JSON.stringify(asked));
    await ride(page, context, legs, 2);
    ok('a trip going: Cancel keeps it', (await page.evaluate(() => Trip.okToStart())) === false && asked.length === 1 && /You're on a trip: Test\./.test(asked[0]), JSON.stringify(asked));
    let s = await state(page);
    ok('…unpaid and still going', s.active && s.paid === 0, JSON.stringify(s));
    answer = true;
    ok('OK lets the new one start', (await page.evaluate(() => Trip.okToStart())) === true && asked.length === 2, JSON.stringify(asked));
    await page.evaluate(() => Trip.stop());
    await context.close();
  }

  ok('no page errors', errors.length === 0, errors.join(' | '));
  await browser.close();
  console.log(failures ? `\n${failures} failed` : '\nAll passed');
  process.exit(failures ? 1 : 0);
})();
