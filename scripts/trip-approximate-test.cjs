// Tests a trip on approximate location (main-site/js/trip.js), as the Android app's
// trip_approximate_test.dart and trip_ways_test.dart do the app's: fixes about 2 km out can't
// follow a ride, so your bus's own position on LTA's arrivals does, a bus taken as boarded on a
// guess is asked about ("On Bus 14?"), and I'm here on the timeline says where you are. And
// Change here as a stop on the way: every way on is kept, and the trip follows whichever you take.
// The page runs in Chrome under Playwright, from this checkout, with /api/bus-arrivals answered
// here and the clock moved along by hand.
//
//   node scripts/trip-approximate-test.cjs
//
// Needs Playwright, as scripts/ride-check-test.cjs does (PLAYWRIGHT=, CHROME= the same).
//
// What it checks:
//   1. Approximate location: the bar says so, and I'm here is on the timeline straight away.
//   2. The bus that has just left your stop took you: on board, followed, and asked about.
//   3. Not this one: waiting again, and that bus isn't taken again.
//   4. I'm here: there, and your bus followed from there.
//   5. Precise location: no I'm here at the start, only after a minute with no fix.
//   6. Change here keeps every way on, the one picked shown, and the timeline lists them.
//   7. A way picked by hand on the timeline, once you're at the change.
//   8. Waiting for the ways' first bus: another way's bus leaving with you takes that way, and asks.
//   9. No errors.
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
  console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${extra && !cond ? ` :: ${extra}` : ''}`);
  if (!cond) failures++;
}

// Stops about 400 m apart along a straight road north; at the fourth, S3, a bus east or west.
const NORTH = Array.from({ length: 8 }, (_, i) => [1.30 + i * 0.0036, 103.80]);
const AT = NORTH[3];
const EAST = Array.from({ length: 6 }, (_, i) => [AT[0], 103.80 + i * 0.0036]);
const WEST = Array.from({ length: 6 }, (_, i) => [AT[0], 103.80 - i * 0.0036]);
const along = (pts, at) => {
  const i = Math.min(pts.length - 2, Math.floor(at));
  const f = at - i;
  return [pts[i][0] + (pts[i + 1][0] - pts[i][0]) * f, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * f];
};
const bus14 = () => ({
  kind: 'bus', label: 'Bus 14', service: '14', board: 'N0', alight: 'N7', to: 'S7', points: NORTH,
  names: NORTH.map((_, i) => `S${i}`), codes: NORTH.map((_, i) => `N${i}`), minutes: 14, wait: 4,
});
const way = (no, pts) => ({
  kind: 'bus', label: `Bus ${no}`, service: no, board: 'N3', alight: `${no}5`, to: `${no}-5`, points: pts,
  names: ['S3', ...pts.slice(1).map((_, i) => `${no}-${i + 1}`)], codes: ['N3', ...pts.slice(1).map((_, i) => `${no}${i + 1}`)], minutes: 10, wait: 4,
});

(async () => {
  const browser = await playwright.chromium.launch({ headless: true, ...(process.env.CHROME && { executablePath: process.env.CHROME }) });
  const errors = [];
  // Where LTA has buses, by the stop asked about: { stop: { service: [[lat, lng], ...] } }.
  let buses = {};

  async function open({ accuracy }) {
    const context = await browser.newContext({ viewport: { width: 400, height: 860 }, geolocation: { latitude: NORTH[0][0], longitude: NORTH[0][1], accuracy }, permissions: ['geolocation'], serviceWorkers: 'block' });
    await context.addInitScript(() => {
      localStorage.setItem('sgbus_gta6_offer', '1');
      localStorage.setItem('sgbus_ikea_offer', '1');
      localStorage.setItem('sgbus_tour', 'done'); localStorage.setItem('sgbus_first_run', 'done'); localStorage.setItem('sgbus_setup', 'done');
      localStorage.setItem('sgbus_tours', JSON.stringify(['glance', 'timings', 'favs', 'nav', 'alerts', 'trips', 'places', 'explorer']));
    });
    await context.route(`${ORIGIN}/**`, async (route) => {
      const url = new URL(route.request().url());
      if (url.pathname === '/api/bus-arrivals') {
        const at = buses[url.searchParams.get('stop')] || {};
        const services = Object.entries(at).map(([serviceNo, list]) => {
          const slot = (b) => (b ? { eta_ms: 60e3, lat: b[0], lng: b[1], rough: false } : null);
          return { serviceNo, next: slot(list[0]), next2: slot(list[1]), next3: slot(list[2]) };
        });
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ services }) });
      }
      if (url.pathname.startsWith('/api/')) return route.fulfill({ status: 404, contentType: 'application/json', body: '{}' });
      const file = path.join(SITE, url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname));
      if (!file.startsWith(SITE) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return route.fulfill({ status: 404, body: '' });
      return route.fulfill({ status: 200, contentType: TYPES[path.extname(file)] || 'application/octet-stream', body: fs.readFileSync(file) });
    });
    await context.route(/^(?!https:\/\/sgbus\.test\/)/, (route) => route.fulfill({ status: 404, body: '' }));
    const page = await context.newPage();
    page.on('pageerror', (e) => errors.push(String(e.message)));
    await page.clock.install({ time: new Date('2026-12-02T09:00:00+08:00') });
    await page.goto(`${ORIGIN}/`);
    await page.waitForFunction(() => window.Trip && window.MainScreen && window.I18n);
    await page.evaluate(() => { document.querySelectorAll('.modal-backdrop:not(.hidden):not(.docked)').forEach((m) => window.closeModal(m.id)); document.body.classList.remove('touring'); });
    return { context, page };
  }
  const bar = (page) => page.evaluate(() => ({
    status: $('#tripStatus').textContent,
    note: $('#tripNote').hidden ? '' : $('#tripNote').textContent,
    ask: $('#tripAsk').hidden ? '' : $('#tripAsk').textContent.trim(),
    here: [...document.querySelectorAll('#tripTimeline [data-tl-here]')].map((b) => b.dataset.tlHere),
    ways: [...document.querySelectorAll('#tripTimeline [data-tl-way]')].map((b) => ({ text: b.textContent.trim(), on: b.classList.contains('on'), disabled: b.disabled })),
  }));

  {
    buses = {};
    const { context, page } = await open({ accuracy: 2000 });
    await page.evaluate((legs) => Trip.start({ title: 'Test', legs }), [bus14()]);
    await page.click('#tripToggle');
    await page.clock.runFor(2e3);
    let b = await bar(page);
    ok('1. approximate location: the bar says so', /Location approximate/.test(b.note), b.note);
    ok('1. I\'m here by each stop but where you are and the end, straight away', b.here.join(' ') === '0,1 0,2 0,3 0,4 0,5 0,6', b.here.join(' '));

    // A minute on, LTA has a bus of the 14 just past your stop.
    await page.clock.runFor(58e3);
    buses = { N7: { 14: [along(NORTH, 0.4), along(NORTH, 4)] } };
    await page.clock.runFor(31e3);
    b = await bar(page);
    ok('2. the bus that just left took you, and it\'s asked about', /^On Bus 14\? It just left S0\./.test(b.ask) && /Yes, I'm on it/.test(b.ask) && /Not this one/.test(b.ask), b.ask);
    ok('2. it\'s followed', /Following your bus/.test(b.note), b.note);

    await page.click('[data-trip-ask="no"]');
    b = await bar(page);
    ok('3. Not this one: waiting again', !b.ask && /7 stops to S7/.test(b.status), JSON.stringify(b));
    buses = { N7: { 14: [along(NORTH, 0.7)] } };
    await page.clock.runFor(31e3);
    b = await bar(page);
    ok('3. and the bus that left isn\'t taken again', !b.ask && /7 stops to S7/.test(b.status), JSON.stringify(b));

    await page.click('[data-tl-here="0,3"]');
    b = await bar(page);
    ok('4. I\'m here: at S3, on board', /4 stops to S7/.test(b.status) && !b.ask && !b.here.includes('0,3') && b.here.includes('0,2'), JSON.stringify(b));
    buses = { N7: { 14: [along(NORTH, 4.1), along(NORTH, 0.5)] } };
    await page.clock.runFor(31e3);
    b = await bar(page);
    ok('4. your bus followed from there', /3 stops to S7/.test(b.status) && /Following your bus/.test(b.note), JSON.stringify(b));
    await context.close();
  }

  {
    buses = {};
    const { context, page } = await open({ accuracy: 20 });
    await page.evaluate((legs) => Trip.start({ title: 'Test', legs }), [bus14()]);
    await page.click('#tripToggle');
    await page.clock.runFor(30e3);
    let b = await bar(page);
    ok('5. precise location: no I\'m here at the start', !b.here.length, b.here.join(' '));
    await page.clock.runFor(46e3);
    b = await bar(page);
    ok('5. but after a minute with no fix', b.here.length > 0, b.here.join(' '));
    await context.close();
  }

  {
    buses = {};
    const { context, page } = await open({ accuracy: 2000 });
    // Two ways on from S3, as Navigate finds them, and the trip each is.
    await page.evaluate(({ e, w }) => {
      const opt = (no, legs) => ({ minutes: 14, legs: [{ mode: 'bus', route: no, from: { name: 'S3', code: 'N3' } }], __legs: legs });
      window.fetchWays = async () => ({ options: [opt('E', [e]), opt('W', [w])] });
      window.tripFromNav = (o) => ({ legs: o.__legs });
    }, { e: way('E', EAST), w: way('W', WEST) });
    await page.evaluate((legs) => Trip.start({ title: 'Test', legs }), [bus14()]);
    await page.click('#tripToggle');
    await page.clock.runFor(1e3);
    await page.click('[data-tl-change-mode="on"]');
    await page.click('[data-tl-change="0,3"]');
    await page.clock.runFor(1e3);
    const change = await page.evaluate(() => $('#tripChange').textContent);
    ok('6. Change here says the trip follows whichever you take', /follows whichever of these you take/.test(change), change);
    await page.click('[data-trip-change="1"]');
    await page.click('#tripToggle');
    await page.clock.runFor(1e3);
    let b = await bar(page);
    ok('6. every way kept, the one picked shown', b.ways.length === 2 && b.ways[1].on && !b.ways[0].on && /Bus W/.test(b.ways[1].text) && /Bus E/.test(b.ways[0].text), JSON.stringify(b.ways));
    const legs = await page.evaluate(() => Trip.legs().map((l) => `${l.label}:${l.points.length}`));
    ok('6. the first bus cut short at S3, then Bus W', legs.join(' ') === 'Bus 14:4 Bus W:6', legs.join(' '));

    ok('7. not to be picked while still on the bus before the change', b.ways[0].disabled, JSON.stringify(b.ways));

    // At S3, waiting for the ways' first bus.
    await page.click('[data-tl-here="1,0"]');
    await page.click('[data-tl-way="0"]');
    b = await bar(page);
    ok('7. picked by hand on the timeline', b.ways[0].on && !b.ways[1].on && (await page.evaluate(() => Trip.legs()[1].label)) === 'Bus E', JSON.stringify(b.ways));
    await page.click('[data-tl-way="1"]');

    // Bus E leaves with you.
    await page.clock.runFor(60e3);
    buses = { E5: { E: [along(EAST, 0.4)] }, W5: { W: [along(WEST, 3)] } };
    await page.clock.runFor(31e3);
    b = await bar(page);
    ok('8. another way\'s bus leaving with you takes that way, and asks', b.ways.length === 0 && /^On Bus E\?/.test(b.ask) && /Bus E/.test(b.status), JSON.stringify(b));
    await context.close();
  }

  ok('9. no errors', !errors.length, errors.join(' | '));
  await browser.close();
  console.log(failures ? `${failures} failed` : 'All passed');
  process.exit(failures ? 1 : 0);
})();
