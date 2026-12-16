// A station on a trip's timeline opens its card as a sheet (main-site/js/trip.js, openStation;
// js/map-card.js, openSheet; js/map.js, exploreAt), in Chrome under Playwright, from this checkout:
//
//   node scripts/trip-station-sheet-test.cjs
//
// Needs Playwright, as scripts/trip-change-dest-test.cjs does. No server: the page is served from
// main-site/ by Playwright itself. /api/trains, /api/crowd, /api/crowd-forecast, /api/lifts and
// /api/mrt-doors answer with small made-up data (the doors from scripts/fixtures); the rest of /api/
// answers "not found", so nothing live is asked. SHOTS=<dir> keeps screenshots.
//
// What it checks:
//   1. A trip with a bus ride then a train ride (MacPherson to Serangoon, on the Circle Line) and a
//      walk. Every station of the train ride, first and last too, is a button on the timeline.
//   2. Tapping a station (the middle one, and the first and last) opens the sheet over the trip,
//      with its name, its codes in their colours, how crowded it is with today's forecast, train
//      times, the doors with their arrows, and a lift out of service. The trip is still running.
//   3. The sheet's close button closes it, and the timeline is as it was. Escape does too.
//   4. Show on the map closes the sheet and opens Explorer on that station, its card open.
//   5. A bus stop row still opens its timings; the Change here and I'm here buttons are still there.
//   6. A light, a dark and a High contrast look: the sheet's text is readable.
//   7. No page errors.
//   8. It opens on the platform going the ride's way (MapCard.pageFor).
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

const SITE = path.resolve(process.env.SITE || path.join(__dirname, '../main-site'));
const ORIGIN = 'https://sgbus.test';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };
const SHOTS = process.env.SHOTS && path.resolve(process.env.SHOTS);
const DOORS = fs.readFileSync(path.join(__dirname, 'fixtures/mrt-doors-sample.json'), 'utf8');

let failures = 0;
const ok = (name, cond, extra = '') => {
  console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${extra ? ` :: ${extra}` : ''}`);
  if (!cond) failures++;
};

const rail = JSON.parse(fs.readFileSync(path.join(SITE, 'data/rail-stations.json'), 'utf8')).stations;
function stretch(line, from, count) {
  const num = (c) => Number(c.slice(line.length));
  const on = rail
    .map((s) => ({ s, code: s.codes.find((c) => c.startsWith(line) && /^\d+$/.test(c.slice(line.length))) }))
    .filter((x) => x.code && num(x.code) >= from)
    .sort((a, b) => num(a.code) - num(b.code));
  return on.slice(0, count).map((x) => ({ name: x.s.name, at: [x.s.lat, x.s.lng], codes: x.s.codes }));
}

// MacPherson, Tai Seng, Bartley, Serangoon.
const stops = stretch('CC', 10, 4);
// The bus ride's three stops, short of MacPherson.
const BUS_STOPS = [
  { c: '70011', n: 'Opp Test A', r: 'Test Road', la: stops[0].at[0] - 0.004, lo: stops[0].at[1] },
  { c: '70012', n: 'Test B', r: 'Test Road', la: stops[0].at[0] - 0.002, lo: stops[0].at[1] },
  { c: '70013', n: 'MacPherson Stn', r: 'Test Road', la: stops[0].at[0], lo: stops[0].at[1] },
];

// The made-up day. Crowd and lifts for MacPherson (CC10, DT26) and Serangoon (CC13, NE12).
const day = () => new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
const CROWD = () => ({ at: Date.now() - 3 * 60000, stations: { CC10: 'm', DT26: 'l', CC11: 'l', CC12: 'h', CC13: 'm', NE12: 'l' } });
const FORECAST = 'l'.repeat(14) + 'mmhhhm' + 'l'.repeat(16) + 'mmhhm' + 'l'.repeat(7);
const LIFTS = () => ({
  at: Date.now(),
  lifts: [
    { codes: ['CC10', 'DT26'], station: 'MacPherson', id: 'B2L01', desc: 'Exit A street level – concourse' },
    { codes: ['CC13', 'NE12'], station: 'Serangoon', id: '', desc: 'Platform – concourse' },
  ],
});
// Trains at a station, as /api/trains answers: a platform towards the next station on the Circle
// Line each way, a train every five minutes from now.
function trains(codes) {
  const start = Date.parse(`${day()}T00:00:00Z`) - 8 * 3600000;
  const now = Math.round((Date.now() - start) / 1000);
  const platforms = [];
  for (const code of codes.split(',')) {
    const line = code.match(/^[A-Z]+/)[0];
    const colour = line === 'CC' ? '#FA9E0D' : line === 'NE' ? '#9900AA' : '#0354A6';
    const run = (m) => Array.from({ length: 6 }, (_, i) => [now + (m + i * 5) * 60, 0, 0, 0]);
    // The next station each way: CC10 to Serangoon (CC13) and Dhoby Ghaut; the ways are how the
    // card matches a doors page to its trains.
    const ahead = { CC10: [['CC13'], 'Serangoon'], CC13: [['CC10'], 'MacPherson'] }[code];
    if (!ahead) continue;
    platforms.push({ id: `${code}_A`, code, name: code === 'CC10' ? 'MacPherson' : 'Serangoon', line, colour, platform: 'A', heads: [ahead[1]], ways: [ahead[0]], trains: run(2), first: [19281, 0] });
  }
  return { day: day(), start, now, live: false, feedAt: null, platforms };
}

// A bus ride to the train, the train, and a walk home.
function tripLegs() {
  const end = stops[stops.length - 1].at;
  const first = stops[0].at;
  const busAt = [[first[0] - 0.004, first[1]], [first[0] - 0.002, first[1]], first];
  return [
    { kind: 'bus', label: '12', service: '12', board: '70011', alight: '70013', codes: ['70011', '70012', '70013'], points: busAt, names: ['Opp Test A', 'Test B', 'MacPherson Stn'], to: 'MacPherson Stn', minutes: 6, wait: 0 },
    {
      kind: 'train', label: 'Circle Line', route: 'CC', lrt: false,
      points: stops.map((s) => s.at), names: stops.map((s) => s.name), to: stops[stops.length - 1].name,
      minutes: (stops.length - 1) * 2.5, wait: 0, walkAfter: 0,
    },
    { kind: 'walk', label: 'Walk', points: [end, [end[0] + 0.0055, end[1]]], names: [stops[stops.length - 1].name, 'Home'], to: 'Home', minutes: 8 },
  ];
}

(async () => {
  const browser = await playwright.chromium.launch({ headless: true, ...(process.env.CHROME && { executablePath: process.env.CHROME }) });
  const errors = [];

  async function setUp({ mode = 'light', contrast = null } = {}) {
    const at = tripLegs()[0].points[0];
    const context = await browser.newContext({
      viewport: { width: 420, height: 880 }, isMobile: true, hasTouch: true, colorScheme: mode,
      geolocation: { latitude: at[0], longitude: at[1], accuracy: 20 }, permissions: ['geolocation'], serviceWorkers: 'block',
    });
    await context.addInitScript(([m, c]) => {
      if (sessionStorage.getItem('seeded')) return;
      sessionStorage.setItem('seeded', '1');
      localStorage.clear();
      const set = (k, v) => localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v));
      set('sgbus_first_run', 'done'); set('sgbus_first_run_again', '1'); set('sgbus_setup', 'done');
      set('sgbus_tour', 'done');
      set('sgbus_tours', ['glance', 'timings', 'favs', 'nav', 'alerts', 'trips', 'places', 'explorer']);
      set('sgbus_start', 'timings');
      set('sgbus.mode', m);
      set('sgbus_contrast', c ? 'on' : 'off');
    }, [mode, contrast]);
    await context.route(`${ORIGIN}/**`, async (route) => {
      const url = new URL(route.request().url());
      const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
      if (url.pathname === '/api/bus-stops') return json(BUS_STOPS);
      if (url.pathname === '/api/trains') return json(trains(url.searchParams.get('codes') || ''));
      if (url.pathname === '/api/crowd') return json(CROWD());
      if (url.pathname === '/api/crowd-forecast') {
        const codes = (url.searchParams.get('codes') || '').split(',').filter(Boolean);
        return json({ day: day(), stations: Object.fromEntries(codes.map((c) => [c, FORECAST])) });
      }
      if (url.pathname === '/api/lifts') return json(LIFTS());
      if (url.pathname === '/api/mrt-doors') return route.fulfill({ status: 200, contentType: 'application/json', body: DOORS });
      if (url.pathname.startsWith('/api/')) return json({}, 404);
      const file = path.join(SITE, url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname));
      if (!file.startsWith(SITE) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return route.fulfill({ status: 404, body: '' });
      return route.fulfill({ status: 200, contentType: TYPES[path.extname(file)] || 'application/octet-stream', body: fs.readFileSync(file) });
    });
    await context.route(/^(?!https:\/\/sgbus\.test\/)/, (route) => route.fulfill({ status: 404, body: '' }));
    const page = await context.newPage();
    page.on('pageerror', (e) => errors.push(String(e.message)));
    await page.goto(`${ORIGIN}/`);
    await page.waitForFunction(() => window.Trip && window.MapCard && window.MrtDoors && window.Crowd && window.MainScreen);
    await page.evaluate(() => {
      document.querySelectorAll('.modal-backdrop:not(.hidden):not(.docked)').forEach((m) => window.closeModal(m.id));
      document.body.classList.remove('touring');
      window.__stops = [];
      window.loadStop = (code, o) => { window.__stops.push([code, o?.service ?? null]); };
    });
    const legs = tripLegs();
    await page.evaluate((l) => Trip.start({ title: 'To Home', legs: l, to: { label: 'Home', lat: l[2].points[1][0], lng: l[2].points[1][1] } }), legs);
    await page.waitForFunction(() => Trip.active());
    await page.evaluate(() => document.querySelector('#tripBar .tripBarInner').click());
    await page.waitForSelector('#tripTimeline .tlLeg');
    return { context, page };
  }

  const sheetOpen = (page) => page.evaluate(() => !document.querySelector('#stationSheet').classList.contains('hidden'));
  // The sheet opens once the rail data's in: wait for it.
  const sheetShown = (page) => page.waitForFunction(() => !document.querySelector('#stationSheet').classList.contains('hidden'), null, { timeout: 5000 }).then(() => true, () => false);
  // Waits for the sheet to have its trains (or its note) and its crowd.
  const settle = (page) => page.waitForFunction(() => {
    const b = document.querySelector('#stationSheetBody');
    return b && b.querySelector('.crowdBox') && b.querySelector('.mcDir');
  }, null, { timeout: 8000 }).catch(() => {});
  const tapStation = (page, i) => page.evaluate((i) => {
    const b = [...document.querySelectorAll('#tripTimeline [data-tl-station]')].find((x) => x.dataset.tlStation.endsWith(`,${i}`));
    if (!b) return false;
    b.click();
    return true;
  }, i);

  // ---- 1-5, light ----
  {
    const { context, page } = await setUp();
    const rows = await page.evaluate(() => ({
      buttons: [...document.querySelectorAll('#tripTimeline [data-tl-station]')].map((b) => b.textContent.trim()),
      bus: document.querySelectorAll('#tripTimeline [data-tl-stop]').length,
    }));
    ok('every station of the train ride is a button, first and last too', rows.buttons.length === stops.length && rows.buttons.join('|') === stops.map((s) => s.name).join('|'), rows.buttons.join('|'));
    ok('the bus ride\'s stops are still timings buttons', rows.bus >= 3, String(rows.bus));

    // The middle one, Bartley.
    ok('tapping a station opens', await tapStation(page, 2));
    ok('the sheet opens', await sheetShown(page));
    await settle(page);
    const s = await page.evaluate(() => {
      const b = document.querySelector('#stationSheetBody');
      const modal = document.querySelector('#stationSheet .modal');
      return {
        name: b.querySelector('.mcTitle strong')?.textContent,
        codes: [...b.querySelectorAll('.mcCodes .lineCode')].map((c) => c.textContent),
        label: modal.getAttribute('aria-label'),
        crowd: !!b.querySelector('.crowdBox'),
        strip: b.querySelectorAll('.crowdStrip').length,
        trains: !!b.querySelector('.mcSlide .trainsCompact, .mcSlide [class*="train"], .mcOthers [class*="train"]'),
        doors: b.querySelectorAll('.doorRow').length,
        arrows: [...b.querySelectorAll('.mcArrow')].length,
        map: !!b.querySelector('[data-mc-map]'),
        close: !!b.querySelector('[data-mc-close]'),
        directions: !!b.querySelector('[data-mc-go]'),
        hops: !!document.querySelector('.mcHops'),
        active: Trip.active(),
        tripBar: !document.querySelector('#tripBar').classList.contains('hidden'),
      };
    });
    ok('the sheet names the station and its codes', s.name === stops[2].name && s.codes.join() === stops[2].codes.join(), JSON.stringify([s.name, s.codes]));
    ok('it is a dialog with the station\'s name', /Bartley station/.test(s.label || ''), s.label);
    ok('Bartley has no door details but says how crowded it is', s.crowd && s.strip >= 1, JSON.stringify(s));
    ok('no arrows to other stations, no Directions', !s.hops && !s.directions);
    ok('it has Show on the map and a close button', s.map && s.close);
    ok('the trip carries on underneath', s.active && s.tripBar);

    // Close.
    await page.click('#stationSheet [data-mc-close]');
    await page.waitForTimeout(300);
    ok('close returns to the timeline', !(await sheetOpen(page)) && (await page.locator('#tripTimeline .tlLeg').count()) >= 2);
    await tapStation(page, 0);
    ok('reopens', await sheetShown(page));
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
    ok('Escape closes it too', !(await sheetOpen(page)));

    // MacPherson, the first: doors, trains, crowd and lifts.
    ok('the first station opens', await tapStation(page, 0));
    await settle(page);
    const f = await page.evaluate(() => {
      const b = document.querySelector('#stationSheetBody');
      return {
        name: b.querySelector('.mcTitle strong')?.textContent,
        codes: [...b.querySelectorAll('.mcCodes .lineCode')].map((c) => c.textContent),
        crowd: [...b.querySelectorAll('.crowdRow')].map((r) => r.textContent.replace(/\s+/g, ' ').trim()),
        strips: [...b.querySelectorAll('.crowdStrip')].map((x) => ({ cells: x.children.length, now: x.querySelectorAll('.now').length })),
        lifts: [...b.querySelectorAll('.liftsBox li')].map((li) => li.textContent),
        doors: b.querySelectorAll('.mcSlide .doorRow').length,
        towards: b.querySelector('.mcSlide .mcDirText b')?.textContent,
        arrows: [...b.querySelectorAll('.mcArrow')].map((a) => ({ hidden: a.hidden, label: a.getAttribute('aria-label') })),
        count: b.querySelector('.mcCount')?.textContent,
        times: b.querySelector('.mcSlide')?.textContent.replace(/\s+/g, ' ').trim(),
      };
    });
    ok('MacPherson: name and codes in the sheet', f.name === 'MacPherson' && f.codes.join() === stops[0].codes.join(), JSON.stringify([f.name, f.codes]));
    ok('MacPherson: crowd now for each line', f.crowd.length >= 1, JSON.stringify(f.crowd));
    // The strip runs from 05:00 to 01:00, so between the two no half hour is now.
    const sgHour = new Date(Date.now() + 8 * 3600e3).getUTCHours();
    ok('MacPherson: today\'s forecast strip of 40 half hours, now marked', f.strips.length >= 1 && f.strips.every((x) => x.cells === 40 && x.now === (sgHour >= 1 && sgHour < 5 ? 0 : 1)), JSON.stringify(f.strips));
    ok('MacPherson: its lift out of service', f.lifts.length === 1 && /B2L01|Exit A/.test(f.lifts[0]), JSON.stringify(f.lifts));
    ok('MacPherson: the doors for a platform', f.doors >= 1 && /Door/.test(f.times || ''), `${f.doors} ${f.times}`);
    ok('MacPherson: its platform arrows page through the directions', f.arrows.length === 2 && f.arrows.every((a) => !a.hidden) && /^1 of \d/.test(f.count || ''), JSON.stringify([f.arrows, f.count]));
    const trainsOnPage = await page.evaluate(() => /\d+ min|\bNow\b/.test(document.querySelector('#stationSheetBody .mcSlide')?.textContent || ''));
    ok('MacPherson: train times for the platform', trainsOnPage, f.times);
    // The arrow turns the page.
    const before = await page.evaluate(() => document.querySelector('#stationSheetBody .mcCount').textContent);
    await page.click('#stationSheetBody [data-mc-step="1"]');
    const after = await page.evaluate(() => document.querySelector('#stationSheetBody .mcCount').textContent);
    ok('the arrow turns to the next platform', before !== after, `${before} -> ${after}`);
    if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, 'sheet-light.png') }); }

    // The sheet opens on the platform going the ride's way (MapCard.pageFor), not its first page.
    // The sample's Circle Line has MacPherson and Serangoon only, so each is the other's next.
    const pages = await page.evaluate(() => {
      const at = (codes, way) => {
        const slides = MrtDoors.station(codes);
        const i = MapCard.pageFor(slides, way);
        return i == null ? null : { towards: slides[i].towards, next: slides[i].next, last: slides[i].last };
      };
      return {
        onTo: at(['CC13'], { line: 'CC', next: 'MacPherson', prev: null }),
        endFrom: at(['CC13'], { line: 'CC', next: null, prev: 'MacPherson' }),
        startTo: at(['CC10'], { line: 'CC', next: 'Serangoon', prev: null }),
        endBack: at(['CC10'], { line: 'CC', next: null, prev: 'Serangoon' }),
        none: at(['CC10'], null),
      };
    });
    ok('a ride on to the next station opens on that platform', pages.onTo?.next === 'MacPherson', JSON.stringify(pages.onTo));
    ok('the ride\'s end opens on the platform it came in on', pages.endFrom?.last === true && pages.endBack?.last === true, JSON.stringify([pages.endFrom, pages.endBack]));
    ok('the ride\'s start opens on the platform it leaves from', pages.startTo?.next === 'Serangoon', JSON.stringify(pages.startTo));
    ok('no ride: no page picked', pages.none === null);

    // Show on the map.
    await page.click('#stationSheetBody [data-mc-map]');
    await page.waitForFunction(() => window.LiveMap.mode() === 'explore', null, { timeout: 8000 }).catch(() => {});
    await page.waitForFunction(() => window.MapCard.isOpen(), null, { timeout: 10000 }).catch(() => {});
    const m = await page.evaluate(() => ({
      mode: LiveMap.mode(),
      sheet: !document.querySelector('#stationSheet').classList.contains('hidden'),
      card: document.querySelector('#mapPanel .mapCard')?.getAttribute('aria-label') || null,
      cardCodes: [...document.querySelectorAll('#mapPanel .mapCard .mcCodes .lineCode')].map((c) => c.textContent),
    }));
    ok('Show on the map closes the sheet and opens Explorer', m.mode === 'explore' && !m.sheet, JSON.stringify(m));
    ok('Explorer has that station\'s card open', /MacPherson station/.test(m.card || '') && m.cardCodes.join() === stops[0].codes.join(), JSON.stringify(m));
    await page.evaluate(() => LiveMap.close());
    await page.waitForTimeout(600);
    ok('closing Explorer returns to the trip', await page.evaluate(() => Trip.active() && !LiveMap.isOpen()));

    // The last station, and a bus stop and the buttons.
    await page.evaluate(() => document.querySelector('#tripBar .tripBarInner').click());
    await page.waitForTimeout(200);
    const expanded = await page.evaluate(() => !!document.querySelector('#tripTimeline .tlLeg'));
    if (!expanded) await page.evaluate(() => document.querySelector('#tripBar .tripBarInner').click());
    ok('the last station opens too', await tapStation(page, stops.length - 1));
    await settle(page);
    const l = await page.evaluate(() => document.querySelector('#stationSheetBody .mcTitle strong')?.textContent);
    ok('it is Serangoon', l === 'Serangoon', String(l));
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);

    // A bus stop opens its timings.
    const bus = await page.evaluate(() => {
      const b = document.querySelector('#tripTimeline [data-tl-stop="70012"]');
      if (!b) return null;
      b.click();
      return window.__stops.slice();
    });
    ok('a bus stop row still opens its timings', bus && bus.length === 1 && bus[0][0] === '70012' && bus[0][1] === '12', JSON.stringify(bus));
    ok('and no sheet for it', !(await sheetOpen(page)));
    await context.close();
  }

  // ---- Change here and I'm here beside station rows ----
  {
    const { context, page } = await setUp();
    await page.evaluate(() => document.querySelector('[data-tl-change-mode="on"]')?.click());
    const ch = await page.evaluate(() => ({
      change: document.querySelectorAll('#tripTimeline [data-tl-change]').length,
      stationButtons: document.querySelectorAll('#tripTimeline [data-tl-station]').length,
    }));
    ok('Change here still sits beside the station rows', ch.change >= 3 && ch.stationButtons === stops.length, JSON.stringify(ch));
    const here = await page.evaluate(() => {
      document.querySelector('[data-tl-change-mode="off"]')?.click();
      return { here: document.querySelectorAll('#tripTimeline [data-tl-here]').length, rows: document.querySelectorAll('#tripTimeline .tlStop').length };
    });
    ok('the timeline still has its rows', here.rows >= 8, JSON.stringify(here));
    await context.close();
  }

  // ---- dark and High contrast ----
  for (const [label, opts] of [['dark', { mode: 'dark' }], ['High contrast', { mode: 'light', contrast: 'more' }]]) {
    const { context, page } = await setUp(opts);
    await tapStation(page, 0);
    await settle(page);
    const c = await page.evaluate(() => {
      // rgb(...) and color(srgb ...), with any alpha, as [r, g, b, a] in 0-255.
      const parse = (col) => {
        const n = col.match(/-?\d*\.?\d+(?:e-?\d+)?/g).map(Number);
        const unit = col.startsWith('color(') ? 255 : 1;
        return [n[0] * unit, n[1] * unit, n[2] * unit, n.length > 3 ? n[3] : 1];
      };
      const lum = ([r, g, b]) => {
        const [x, y, z] = [r, g, b].map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
        return 0.2126 * x + 0.7152 * y + 0.0722 * z;
      };
      const bg = (el) => {
        for (let e = el; e; e = e.parentElement) {
          const c = getComputedStyle(e).backgroundColor;
          if (parse(c)[3] > 0.9) return parse(c);
        }
        return [255, 255, 255, 1];
      };
      const title = document.querySelector('#stationSheetBody .mcTitle strong');
      const note = document.querySelector('#stationSheetBody .mcNote');
      const ratio = (el) => {
        const back = bg(el);
        const [r, g, b0, al] = parse(getComputedStyle(el).color);
        const a = lum([0, 1, 2].map((i) => [r, g, b0][i] * al + back[i] * (1 - al)));
        const b = lum(back);
        return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      };
      return { title: title ? ratio(title) : 0, note: note ? ratio(note) : 21, mode: document.documentElement.getAttribute('data-mode'), contrast: document.documentElement.getAttribute('data-contrast') };
    });
    ok(`${label}: the page is in that mode`, c.mode === opts.mode && (opts.contrast === 'more') === (c.contrast === 'more'), JSON.stringify([c.mode, c.contrast]));
    ok(`${label}: the station's name reads at 4.5:1 or better`, c.title >= 4.5, c.title.toFixed(2));
    ok(`${label}: its notes read at 4.5:1 or better`, c.note >= 4.5, c.note.toFixed(2));
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `sheet-${label.replace(' ', '-')}.png`) });
    await context.close();
  }

  ok('no page errors', errors.length === 0, errors.join(' | '));
  await browser.close();
  console.log(failures ? `${failures} failed` : 'all passed');
  process.exit(failures ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
