// Tests Change destination (main-site/js/trip.js, changeTo; js/nav.js, openNavForTrip): on a trip,
// Navigate opens from where you are for a new place, and a way picked there with Go this way
// sends the trip there from here. It stays the one trip: a new title and end, Your trips and the
// shared link with them, the ride you were on cut short at the stop you'd passed and kept as
// ridden to there, and getting to the new place counts as arriving, its uwuCoins in full, once.
// Undo puts the trip back as it was. And once the trip takes another way (Change here),
// Back to Navigate opens that way, from where it changed, and Undo puts the first back. The page runs in Chrome under Playwright, from this
// checkout, with the phone's location and the clock moved along by hand, as a trip would.
//
//   node scripts/trip-change-dest-test.cjs
//
// Needs Playwright, as scripts/ride-check-test.cjs does. No server: the page is served from
// main-site/ by Playwright itself, and /api/* answers "not found", so nothing live is asked.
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

  // `nav`, if given, is what /api/nav answers.
  async function setUp(at, nav = null) {
    const context = await browser.newContext({ geolocation: { latitude: at[0], longitude: at[1], accuracy: 20 }, permissions: ['geolocation'], serviceWorkers: 'block' });
    await context.route(`${ORIGIN}/**`, async (route) => {
      const url = new URL(route.request().url());
      if (nav && url.pathname === '/api/nav') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(nav) });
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
  // On from the third station: where you are once the change is made.
  const more = stretch('EW', 7, 4);
  const newEnd = { label: 'Somewhere new', lat: more[more.length - 1].at[0], lng: more[more.length - 1].at[1] };

  // ---- 1. through Navigate: Go this way changes the trip ----
  {
    const { context, page } = await setUp(stops[0].at);
    await page.evaluate((l) => Trip.start({ title: 'To Home', legs: l, to: { label: 'Home', lat: l[1].points[1][0], lng: l[1].points[1][1] } }), tripLegs(stops));
    await rideOn(page, context, tripLegs(stops)[0], 2);
    const id = await page.evaluate(() => Trip.progress().tripId);
    // The timeline's Change destination.
    await page.evaluate(() => document.querySelector('#tripBar .tripBarInner').click());
    const btn = await page.evaluate(() => {
      const b = document.querySelector('[data-tl-dest]');
      if (!b) return null;
      const words = b.textContent.trim();
      b.click();
      return words;
    });
    ok('the timeline has Change destination', btn === 'Change destination', String(btn));
    const opened = await page.evaluate(() => ({ open: !document.querySelector('#navSection').hidden, forTrip: nav.forTrip, to: nav.to }));
    ok('it opens Navigate for the trip, To empty', opened.open && opened.forTrip && !opened.to, JSON.stringify(opened));
    await wait(page, 3000);
    const words = await page.evaluate(() => document.querySelector('#navBody').textContent);
    ok('Navigate says what to do', /Where to now\?/.test(words), words.slice(0, 120));
    // A new place and a way, as if planned, then open.
    await page.evaluate(([to, way, here]) => {
      nav.from ??= { label: 'Your location', lat: here[0], lng: here[1] };
      nav.to = to;
      nav.options = [way];
      nav.option = way;
      renderNav();
    }, [newEnd, navWay(more), more[0].at]);
    await wait(page, 1000);
    const go1 = await page.evaluate(() => document.querySelector('[data-nav-action="trip"]')?.textContent.trim());
    ok('the way\'s button is Go this way', go1 === 'Go this way', String(go1));
    await page.evaluate(() => document.querySelector('[data-nav-action="trip"]').click());
    await wait(page, 2000);
    const s = await page.evaluate(() => ({
      active: Trip.active(), title: Trip.title(), legs: Trip.legs().map((l) => [l.kind, l.points.length]),
      kept: TripHistory.list().map((t) => ({ id: t.id, title: t.title, to: t.to?.label })),
      forTrip: nav.forTrip, to: Trip.progress()?.to?.label,
    }));
    ok('still the one trip, now to the new place', s.active && s.title === 'To Somewhere new' && s.to === 'Somewhere new' && s.kept.length === 1 && s.kept[0].id === id, JSON.stringify(s));
    ok('Your trips says where it goes now', s.kept[0].title === 'To Somewhere new' && s.kept[0].to === 'Somewhere new', JSON.stringify(s.kept));
    ok('the ride cut short at the station passed, then the new way', s.legs[0][0] === 'train' && s.legs[0][1] === 3 && s.legs.length >= 2, JSON.stringify(s.legs));
    ok('Navigate is done changing the trip: a way picked next starts a trip of its own', s.forTrip === false);
    const bar = await page.evaluate(() => document.querySelector('#tripWarn')?.textContent || '');
    ok('the bar says so, with Undo', /Now going to Somewhere new\./.test(bar) && /Undo/.test(bar), bar.slice(0, 200));
    // Navigate opened again some other way is for a trip of its own.
    const again = await page.evaluate(() => { openNav(); return nav.forTrip; });
    ok('Navigate opened any other way starts trips again', again === false);
    await page.evaluate(() => closeNav());
    await page.evaluate(() => Trip.stop());
    await context.close();
  }

  // ---- 2. getting to the new place counts as arriving, the first ride too ----
  {
    const { context, page } = await setUp(stops[0].at);
    await page.evaluate((l) => Trip.start({ title: 'To Home', legs: l }), tripLegs(stops));
    await rideOn(page, context, tripLegs(stops)[0], 2);
    await page.evaluate(([legs, to]) => Trip.changeTo({ title: 'To Somewhere new', legs, to }), [tripLegs(more).slice(0, 1), newEnd]);
    await wait(page, 5000);
    const mid = await page.evaluate(() => ({ leg: Trip.progress().legIndex, legs: Trip.legs().length }));
    ok('off the first train at the station passed, on to the new one', mid.legs === 2 && mid.leg === 1, JSON.stringify(mid));
    // The new train, ridden for real to the end.
    const leg = await page.evaluate(() => Trip.legs()[1]);
    await rideOn(page, context, leg);
    await wait(page, 20000);
    const s = await page.evaluate(() => ({
      active: Trip.active(),
      log: JSON.parse(localStorage.getItem('sgbus_coins') || '{"log":[]}').log.filter((e) => e.why === 'trip'),
      arrived: TripHistory.list().at(-1)?.arrived, title: TripHistory.list().at(-1)?.title,
    }));
    const e = s.log[0];
    ok('it arrives, kept as arrived to the new place', s.arrived === true && s.title === 'To Somewhere new', JSON.stringify(s));
    ok('its uwuCoins in full, once: getting there and both rides', s.log.length === 1 && e.parts.finish > 0 && !e.early && e.parts.changes > 0 && e.name === 'To Somewhere new', JSON.stringify(s.log));
    await context.close();
  }

  // ---- 3. Undo puts it back ----
  {
    const { context, page } = await setUp(stops[0].at);
    await page.evaluate((l) => Trip.start({ title: 'To Home', legs: l }), tripLegs(stops));
    await rideOn(page, context, tripLegs(stops)[0], 1);
    const before = await page.evaluate(() => JSON.stringify(Trip.legs()));
    await page.evaluate(([legs, to]) => Trip.changeTo({ title: 'To Somewhere new', legs, to }), [tripLegs(more), newEnd]);
    await page.evaluate(() => document.querySelector('[data-trip-switched="undo"]').click());
    const s = await page.evaluate(() => ({ title: Trip.title(), legs: JSON.stringify(Trip.legs()), to: Trip.progress().to.label, kept: TripHistory.list().at(-1).title }));
    ok('Undo: the old way, title and end again', s.title === 'To Home' && s.legs === before && s.to === 'Home', JSON.stringify({ ...s, legs: s.legs.length }));
    // Then ridden on to the old end, the first train still counts.
    await page.evaluate(() => Trip.stop());
    await context.close();
  }

  // ---- 4. waiting at the first station, not on yet: the trip from here is the new way ----
  {
    const { context, page } = await setUp(stops[0].at);
    await page.evaluate((l) => Trip.start({ title: 'To Home', legs: l }), tripLegs(stops));
    await wait(page, 5000);
    await page.evaluate(([legs, to]) => Trip.changeTo({ title: 'To Somewhere new', legs, to }), [tripLegs(more), newEnd]);
    const s = await page.evaluate(() => ({ legs: Trip.legs().map((l) => l.points[0]), leg: Trip.progress().legIndex }));
    ok('not on a ride yet: the new way from its start', s.leg === 0 && s.legs.length === 2, JSON.stringify(s));
    await page.evaluate(() => Trip.stop());
    await context.close();
  }

  // ---- 5. Back to Navigate follows the way the trip takes, and Undo puts it back ----
  {
    // Two ways on from the third station, Change here's: by the CC or the DT (made up; not the EW,
    // the train being left, which Change here leaves out).
    const line = (route) => ({ ...navWay(more), legs: [{ ...navWay(more).legs[0], route }] });
    const { context, page } = await setUp(stops[0].at, { options: [line('DT'), line('CC')] });
    const legs = tripLegs(stops);
    const home = { label: 'Home', lat: legs[1].points[1][0], lng: legs[1].points[1][1] };
    const first = { kind: 'nav', from: { label: 'Start', lat: stops[0].at[0], lng: stops[0].at[1] }, to: home, via: null, when: null, way: `train:EW@${stops[0].name}` };
    await page.evaluate(([l, to, origin]) => Trip.start({ title: 'To Home', legs: l, to, origin }), [legs, home, first]);
    await rideOn(page, context, legs[0], 1);
    // Where Back to Navigate goes, without opening it.
    await page.evaluate(() => { window.openTripOrigin = (o) => { window.wentBack = o; }; });
    const back = async () => {
      await page.evaluate(() => { window.wentBack = null; if (!document.querySelector('[data-tl-origin]')) document.querySelector('#tripBar .tripBarInner').click(); });
      await page.evaluate(() => document.querySelector('[data-tl-origin]').click());
      return page.evaluate(() => window.wentBack);
    };
    ok('5. before: the way the trip was started on', (await back())?.way === first.way);
    await page.evaluate(() => { if (!document.querySelector('[data-tl-change-mode="on"]')) document.querySelector('#tripBar .tripBarInner').click(); });
    await page.evaluate(() => document.querySelector('[data-tl-change-mode="on"]').click());
    await page.evaluate(() => document.querySelector('[data-tl-change="0,2"]').click());
    await page.waitForFunction(() => document.querySelector('[data-trip-change="1"]'));
    await page.evaluate(() => document.querySelector('[data-trip-change="1"]').click());
    await wait(page, 1000);
    const o = await back();
    ok('5. after Change here: the way taken, from the stop changed at, to where the trip goes',
      o?.kind === 'nav' && o.way === `train:CC@${more[0].name}` && o.from?.label === more[0].name && o.to?.label === 'Home' && !o.via, JSON.stringify(o));
    await page.evaluate(() => { if (!document.querySelector('[data-trip-switched="undo"]')) document.querySelector('#tripBar .tripBarInner').click(); });
    await page.evaluate(() => document.querySelector('[data-trip-switched="undo"]').click());
    ok('5. Undo: the way the trip was started on again', (await back())?.way === first.way);
    await page.evaluate(() => Trip.stop());
    await context.close();
  }

  ok('no page errors', errors.length === 0, errors.join(' | '));
  await browser.close();
  console.log(failures ? `\n${failures} failed` : '\nAll passed');
  process.exit(failures ? 1 : 0);
})();
