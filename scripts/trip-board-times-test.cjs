// Tests your bus's timings on a trip (help desk 20261202-SYF3, main-site/js/trip.js): while you
// wait at the stop, the trip bar says your bus's next three times, and tapping it opens that
// stop's timings; each bus part of the timeline has a Timings button, a later one too. The page
// runs in Chrome under Playwright, from this checkout, with /api/bus-arrivals answered here and
// the clock moved along by hand.
//
//   node scripts/trip-board-times-test.cjs
//
// Needs Playwright, as scripts/ride-check-test.cjs does (PLAYWRIGHT=, CHROME= the same).
//
// What it checks:
//   1. Waiting for the 255: "255 at Sing Huat Hardware: 1 min, 13 min, 20 min" on the bar, with
//      Timings; a time under a minute says arriving; one gone by is left out.
//   2. Tapping it opens Sing Huat Hardware's timings for the 255.
//   3. The timeline: a Timings button on each bus part, the 255's stop and the 190's after the
//      change; the walk has none. Tapping the 190's opens its stop's timings for the 190.
//   4. No answer for a while: the line goes, rather than old times.
//   5. On board (Next part): no line.
//   6. In Malay, the line's in Malay.
//   7. No errors.
// SHOT=<file.png> saves the bar with the timeline open.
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

const STOP = [1.3712, 103.8495];
const LEGS = [
  { kind: 'bus', label: '255', service: '255', board: '54321', alight: '54329', to: 'Ang Mo Kio Int', points: [STOP, [1.3722, 103.8485], [1.3732, 103.8475]], names: ['Sing Huat Hardware', 'Blk 330', 'Ang Mo Kio Int'], minutes: 6, wait: 4 },
  { kind: 'walk', label: 'Walk', to: 'Opp Ang Mo Kio Int', points: [[1.3732, 103.8475], [1.3735, 103.8478]], names: ['Ang Mo Kio Int', 'Opp Ang Mo Kio Int'], minutes: 2, wait: 0 },
  { kind: 'bus', label: '190', service: '190', board: '54339', alight: '54349', to: 'Blk 120', points: [[1.3735, 103.8478], [1.3745, 103.8468]], names: ['Opp Ang Mo Kio Int', 'Blk 120'], minutes: 5, wait: 6 },
];

(async () => {
  const browser = await playwright.chromium.launch({ headless: true, ...(process.env.CHROME && { executablePath: process.env.CHROME }) });
  const errors = [];
  // What /api/bus-arrivals answers: a status, and the times from now for each bus.
  let answer = { status: 200, times: { 255: [80e3, 13.2 * 60e3, 20.2 * 60e3] } };

  async function open(lang) {
    const context = await browser.newContext({ viewport: { width: 400, height: 860 }, geolocation: { latitude: STOP[0], longitude: STOP[1], accuracy: 20 }, permissions: ['geolocation'], serviceWorkers: 'block' });
    if (lang) await context.addInitScript((l) => localStorage.setItem('sgbus_lang', l), lang);
    await context.addInitScript(() => { localStorage.setItem('sgbus_gta6_offer', '1'); localStorage.setItem('sgbus_ikea_offer', '1');
      localStorage.setItem('sgbus_tour', 'done'); localStorage.setItem('sgbus_first_run', 'done'); localStorage.setItem('sgbus_setup', 'done');
      localStorage.setItem('sgbus_tours', JSON.stringify(['glance', 'timings', 'favs', 'nav', 'alerts', 'trips', 'places', 'explorer']));
    });
    await context.route(`${ORIGIN}/**`, async (route) => {
      const url = new URL(route.request().url());
      if (url.pathname === '/api/bus-arrivals') {
        if (answer.status !== 200) return route.fulfill({ status: answer.status, body: '' });
        const services = Object.entries(answer.times).map(([serviceNo, t]) => ({ serviceNo, next: { eta_ms: t[0] }, next2: t[1] != null ? { eta_ms: t[1] } : null, next3: t[2] != null ? { eta_ms: t[2] } : null }));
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
    // Where a stop's timings would open, kept to look at.
    await page.evaluate(() => { window.__opened = []; window.loadStop = (code, opts) => window.__opened.push({ code, service: opts?.service ?? null }); });
    return { context, page };
  }
  const mine = (page) => page.evaluate(() => ({ hidden: $('#tripMine').hidden, text: $('#tripMine').textContent.trim() }));

  {
    const { context, page } = await open();
    await page.evaluate((legs) => Trip.start({ title: 'Test', legs }), LEGS);
    await page.clock.runFor(16e3);
    let m = await mine(page);
    ok('1. the bar says your bus\'s next three times', !m.hidden && /^255 at Sing Huat Hardware: 1 min, 13 min, 20 min\s+Timings$/.test(m.text), m.text);

    await page.click('#tripMine');
    let opened = await page.evaluate(() => window.__opened.pop());
    ok('2. tapped, the stop\'s timings for the 255', opened?.code === '54321' && opened.service === '255', JSON.stringify(opened));

    // The first gone by, the next under a minute.
    answer = { status: 200, times: { 255: [-40e3, 50e3, 9 * 60e3] } };
    await page.clock.runFor(31e3);
    m = await mine(page);
    ok('1. under a minute says arriving; one gone by is left out', /^255 at Sing Huat Hardware: arriving, 9 min\s+Timings$/.test(m.text), m.text);

    await page.click('#tripToggle');
    if (process.env.SHOT) { await page.clock.runFor(1e3); await page.waitForTimeout(600); console.log('expanded', await page.getAttribute('#tripToggle', 'aria-expanded')); await page.screenshot({ path: process.env.SHOT }); }
    const heads = await page.evaluate(() => [...document.querySelectorAll('#tripTimeline .tlLeg')].map((s) => {
      const b = s.querySelector('.tlHead .tlTimes');
      return b ? { stop: b.dataset.tlStop, bus: b.dataset.tlBus, text: b.textContent.trim() } : null;
    }));
    ok('3. a Timings button on each bus part, none on the walk', heads.length === 3 && heads[0]?.stop === '54321' && heads[0].bus === '255' && heads[1] === null && heads[2]?.stop === '54339' && heads[2].bus === '190' && heads[2].text === 'Timings', JSON.stringify(heads));
    await page.evaluate(() => document.querySelectorAll('#tripTimeline .tlLeg')[2].querySelector('.tlTimes').click());
    opened = await page.evaluate(() => window.__opened.pop());
    ok('3. the 190\'s opens its stop\'s timings for the 190', opened?.code === '54339' && opened.service === '190', JSON.stringify(opened));

    answer = { status: 500 };
    await page.clock.runFor(90e3);
    m = await mine(page);
    ok('4. no answer for a while: the line goes', m.hidden, m.text);

    answer = { status: 200, times: { 255: [5 * 60e3, 15 * 60e3], 190: [3 * 60e3] } };
    await page.clock.runFor(31e3);
    ok('4. and back once heard again', !(await mine(page)).hidden);
    await page.evaluate(() => $('#tripNext').click());
    await page.clock.runFor(1e3);
    m = await mine(page);
    ok('5. on to the next part: no line for the 255', m.hidden || !/^255/.test(m.text), m.text);
    await context.close();
  }

  {
    answer = { status: 200, times: { 255: [80e3, 13.2 * 60e3, 20.2 * 60e3] } };
    const { context, page } = await open('ms');
    await page.evaluate((legs) => Trip.start({ title: 'Test', legs }), LEGS);
    await page.clock.runFor(16e3);
    const m = await mine(page);
    ok('6. in Malay', /^255 di Sing Huat Hardware: 1 min, 13 min, 20 min\s+Waktu$/.test(m.text), m.text);
    await context.close();
  }

  ok('7. no errors', !errors.length, errors.join(' | '));
  await browser.close();
  console.log(failures ? `${failures} failed` : 'All passed');
  process.exit(failures ? 1 : 0);
})();
