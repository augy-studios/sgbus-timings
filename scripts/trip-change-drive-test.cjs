// Tests Drive all the way and Cycle all the way in a trip's Change here (main-site/js/trip.js,
// changeAt, takeChangeFoot, renderChange): after the ways on by bus and train, a row to ride to the
// stop, get off, then drive (or, with a bike set in Settings, cycle) from there to where the trip
// goes. The minutes come from /api/walk (stubbed here), driving asks about Waze first, and Undo
// puts the trip back. In step with the app's trip_change.dart and the bot's bot_trips.py.
//
//   node scripts/trip-change-drive-test.cjs
//
// Needs Playwright, as scripts/trip-change-dest-test.cjs does. No server: the page is served from
// main-site/ by Playwright itself, and the API answers are made up.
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
  const walks = [];

  // `nav`, if given, is what /api/nav answers.
  async function setUp(at, nav = null, bike = false) {
    const context = await browser.newContext({ geolocation: { latitude: at[0], longitude: at[1], accuracy: 20 }, permissions: ['geolocation'], serviceWorkers: 'block' });
    await context.addInitScript((b) => { localStorage.setItem('sgbus_first_run', 'done'); localStorage.setItem('sgbus_setup', 'done'); if (b) localStorage.setItem('sgbus_bike', 'on'); }, bike);
    await context.route(`${ORIGIN}/**`, async (route) => {
      const url = new URL(route.request().url());
      if (nav && url.pathname === '/api/nav') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(nav) });
      if (url.pathname === '/api/walk') { walks.push(url.search); return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ minutes: url.searchParams.get('mode') === 'drive' ? 11.4 : 23 }) }); }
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

  // Rides the train of legs[i] for real, from where the trip is, up to its stop `upTo`.
  async function rideOn(page, context, leg, upTo = leg.points.length - 1) {
    await go(context, leg.points[0]);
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

  // Navigate's way for a train along `st`, as /api/nav answers one.
  const navWay = (st) => ({
    minutes: Math.round((st.length - 1) * 2.5), legs: [{
      mode: 'train', route: 'EW', minutes: (st.length - 1) * 2.5, wait: 0, stops: st.length - 1,
      path: st.map((s) => s.at), names: st.map((s) => s.name),
      from: { kind: 'station', name: st[0].name, lat: st[0].at[0], lng: st[0].at[1] },
      to: { kind: 'station', name: st[st.length - 1].name, lat: st[st.length - 1].at[0], lng: st[st.length - 1].at[1] },
    }],
  });

  const stops = stretch('EW', 5, 4);
  const more = stretch('EW', 7, 4);
  const line = (route) => ({ ...navWay(more), legs: [{ ...navWay(more).legs[0], route }] });
  const legs = tripLegs(stops);
  const home = { label: 'Home', lat: legs[1].points[1][0], lng: legs[1].points[1][1] };

  // Starts the trip, rides to the second station and opens Change here at the third.
  async function open(nav, bike) {
    const s = await setUp(stops[0].at, nav, bike);
    await s.page.evaluate(([l, to]) => Trip.start({ title: 'To Home', legs: l, to }), [legs, home]);
    await rideOn(s.page, s.context, legs[0], 1);
    await s.page.evaluate(() => { if (!document.querySelector('[data-tl-change-mode="on"]')) document.querySelector('#tripBar .tripBarInner').click(); });
    await s.page.evaluate(() => document.querySelector('[data-tl-change-mode="on"]').click());
    await s.page.evaluate(() => document.querySelector('[data-tl-change="0,2"]').click());
    await s.page.waitForFunction(() => document.querySelector('#tripChange [data-trip-change="drive"]'));
    return s;
  }
  const rows = (page) => page.evaluate(() => [...document.querySelectorAll('#tripChange .tripChangeWay')].map((b) => ({ key: b.dataset.tripChange, b: b.querySelector('b').textContent, span: b.querySelector('span').textContent })));

  // ---- 1. no bike: ways, then Drive only; Waze asked; the trip drives from the stop ----
  {
    const { context, page } = await open({ options: [line('DT')] }, false);
    const r = await rows(page);
    ok('1. the way by train, then Drive all the way, no Cycle without a bike', r.length === 2 && r[0].key === '0' && r[1].key === 'drive' && r[1].b === 'Drive all the way', JSON.stringify(r));
    ok('1. its minutes are the stubbed route\'s, and where it drives from', /^~11 min, there by .+\. Drive from /.test(r[1].span) && r[1].span.includes(more[0].name), r[1].span);
    ok('1. /api/walk asked for driving from the stop to the end', walks.some((u) => /mode=drive/.test(u) && u.includes(`from=${more[0].at[0].toFixed(4)},${more[0].at[1].toFixed(4)}`)) && !walks.some((u) => /mode=cycle/.test(u)), walks.join(' '));
    const order = await page.evaluate(() => [...document.querySelectorAll('#tripChange > *')].map((e) => e.dataset.tripChange || e.className || e.tagName));
    ok('1. before See all ways and Cancel', order.join() === 'tripChangeHead,0,drive,tripChangeActions', order.join());
    const before = await page.evaluate(() => JSON.stringify(Trip.legs()));
    // Waze closed unanswered: nothing changes.
    await page.evaluate(() => { window.askedWaze = null; Waze.ask = (to) => { window.askedWaze = to; return Promise.resolve(null); }; });
    await page.evaluate(() => document.querySelector('[data-trip-change="drive"]').click());
    await wait(page, 500);
    const same = await page.evaluate(() => ({ legs: JSON.stringify(Trip.legs()), to: window.askedWaze?.label }));
    ok('1. Drive asks about Waze, to the end; closed unanswered, nothing changes', same.legs === before && same.to === 'Home', String(same.to));
    await page.evaluate(() => { Waze.ask = () => Promise.resolve('stay'); });
    await page.evaluate(() => document.querySelector('[data-trip-change="drive"]').click());
    await wait(page, 1000);
    const s = await page.evaluate(() => ({ legs: Trip.legs().map((l) => ({ kind: l.kind, drive: !!l.drive, to: l.to, from: l.names?.[0], minutes: l.minutes })), bar: document.querySelector('#tripWarn')?.textContent || '' }));
    ok('1. the ride to the stop, then a drive leg from it to the end', s.legs.length === 2 && s.legs[0].kind === 'train' && s.legs[0].to === more[0].name && s.legs[1].drive && s.legs[1].from === more[0].name && s.legs[1].to === 'Home' && s.legs[1].minutes === 11, JSON.stringify(s.legs));
    ok('1. the bar says so, with Undo', /Changed at/.test(s.bar) && /Drive the rest of the way, ~11 min\./.test(s.bar) && /Undo/.test(s.bar), s.bar.slice(0, 200));
    await page.evaluate(() => { if (!document.querySelector('[data-trip-switched="undo"]')) document.querySelector('#tripBar .tripBarInner').click(); });
    await page.evaluate(() => document.querySelector('[data-trip-switched="undo"]').click());
    const back = await page.evaluate(() => JSON.stringify(Trip.legs()));
    ok('1. Undo: the trip as it was', back === before);
    await page.evaluate(() => Trip.stop());
    await context.close();
  }

  // ---- 2. no ways found at all: Drive still offered ----
  {
    const { context, page } = await open({ options: [] }, false);
    const r = await rows(page);
    const msg = await page.evaluate(() => document.querySelector('#tripChange').textContent);
    ok('2. nothing by bus or train, Drive still there', r.length === 1 && r[0].key === 'drive' && /No other way on/.test(msg), JSON.stringify(r));
    await page.evaluate(() => Trip.stop());
    await context.close();
  }

  // ---- 3. with a bike: Cycle too, switched straight away, two minutes longer ----
  {
    const { context, page } = await open({ options: [line('DT')] }, true);
    const r = await rows(page);
    ok('3. Drive, then Cycle all the way', r.length === 3 && r[1].key === 'drive' && r[2].key === 'cycle' && r[2].b === 'Cycle all the way', JSON.stringify(r));
    ok('3. cycling is the route plus the bike\'s two minutes', /^~25 min/.test(r[2].span) && /Cycle from /.test(r[2].span), r[2].span);
    await page.evaluate(() => { window.askedWaze = 0; Waze.ask = () => { window.askedWaze++; return Promise.resolve('stay'); }; });
    await page.evaluate(() => document.querySelector('[data-trip-change="cycle"]').click());
    await wait(page, 1000);
    const s = await page.evaluate(() => ({ legs: Trip.legs().map((l) => ({ kind: l.kind, cycle: !!l.cycle, to: l.to, minutes: l.minutes })), asked: window.askedWaze, bar: document.querySelector('#tripWarn')?.textContent || '' }));
    ok('3. no Waze for a bike; the ride to the stop, then a cycle leg', s.asked === 0 && s.legs.length === 2 && s.legs[1].cycle && s.legs[1].to === 'Home' && s.legs[1].minutes === 25, JSON.stringify(s));
    ok('3. the bar says Cycle the rest of the way', /Cycle the rest of the way, ~25 min\./.test(s.bar), s.bar.slice(0, 200));
    await page.evaluate(() => Trip.stop());
    await context.close();
  }

  ok('no page errors', errors.length === 0, errors.join(' | '));
  await browser.close();
  console.log(failures ? `\n${failures} failed` : '\nAll passed');
  process.exit(failures ? 1 : 0);
})();
