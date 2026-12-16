// Crowd levels and lifts out of service at stations, in Chrome under Playwright, from this checkout
// (main-site/js/crowd.js, js/lifts.js, js/map-card.js, js/map.js, js/nav.js, js/alerts.js):
//
//   node scripts/crowd-test.cjs
//
// Needs Playwright as scripts/nav-exits-doors-saved-test.cjs does. Nothing is fetched: /api/crowd
// and /api/crowd-forecast are answered here, and /api/nav by this checkout's router over the real
// rail network (trains only), with the same crowd levels. SHOTS=<dir> keeps screenshots.
//
// What it checks:
//   1. Explorer's station card: each line's crowd now as a pill with its word, today's forecast
//      as a strip of 40 half hours with now marked, and LTA's time; light and dark, WCAG AA.
//   2. Explorer's dots: a station's busiest line now (Crowd.busiest), handed to the map.
//   3. Navigate, setting off now: each train ride says the crowd where it's boarded, and the
//      change to the Dhoby Ghaut shuttle is at the least crowded station, and says why.
//   4. With no crowd levels (LTA down), the card has none and nothing breaks.
//   5. No page errors.
//   7. Station lifts notifications: a favourite nav's best way's stations are kept for "My navs'
//      stations", as codes only, and forgotten with the nav.
//   6. Lifts: a station's card lists its lifts out of service; Navigate warns where a ride's boarded
//      or left, a change said once; Service Alerts lists every station's, with a filter; a station
//      with one out is marked for its dot.
const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');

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

let fails = 0;
const ok = (name, cond, extra = '') => { console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${extra ? ` :: ${extra}` : ''}`); if (!cond) fails++; };

// Stadium busy, Nicoll Highway low: the change moves on to Nicoll Highway.
const CROWD = { at: Date.now() - 4 * 60000, stations: { CC10: 'l', DT26: 'm', CC6: 'h', CC5: 'l', CC4: 'm', DT30: 'l', CC3: 'l', EW16: 'l', NE3: 'l', TE17: 'l' } };
const day = new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
const OUTRAM = 'l'.repeat(16) + 'mm' + 'l'.repeat(30);
const FORECAST = { day, stations: { CC10: 'l'.repeat(14) + 'mmhhhm' + 'l'.repeat(16) + 'mmhhm' + 'l'.repeat(7), DT26: 'l'.repeat(48), EW16: OUTRAM, NE3: OUTRAM, TE17: OUTRAM } };

// Lifts out: one at MacPherson (DT26), one at Nicoll Highway (where the change is), and five more
// so Service Alerts has its filter.
const LIFTS = [
  { codes: ['DT26'], station: 'MacPherson', id: 'B2L01', desc: 'Exit A street level – concourse' },
  { codes: ['CC5'], station: 'Nicoll Highway', id: '', desc: 'Platform – concourse' },
  ...['Boon Keng NE9', 'Hougang NE14', 'Kaki Bukit DT28', 'Marsiling NS8', 'Tuas West Road EW32'].map((x) => {
    const code = x.split(' ').pop();
    return { codes: [code], station: x.slice(0, -code.length - 1), id: '', desc: 'Platform – concourse' };
  }),
];

const MAC = { label: 'MacPherson station', lat: 1.32667, lng: 103.89 };
const ESP = { label: 'Esplanade station', lat: 1.29345, lng: 103.85546 };
const enc = (p) => `${p.lat.toFixed(5)},${p.lng.toFixed(5)}~${encodeURIComponent(p.label)}`;

let core = null;
async function router() {
  if (core) return core;
  const imp = (f) => import(pathToFileURL(path.join(SITE, 'js/nav-core', f)).href);
  const [{ buildGraph }, { plan }, { shuttleChange }] = await Promise.all([imp('network.js'), imp('router.js'), imp('crowd.js')]);
  const rail = JSON.parse(fs.readFileSync(path.join(SITE, 'data/rail.json'), 'utf8'));
  const graph = buildGraph(rail, [], { runs: {}, services: {} });
  const pt = (s) => { const [lat, lng] = s.split(',').map(Number); return { lat, lng }; };
  core = (q, crowd) => ({ options: plan(graph, pt(q.get('from')), pt(q.get('to')), { change: shuttleChange(graph, crowd) }), onemap: false, alerts: { lines: [] }, others: {} });
  return core;
}

async function site(browser, { crowd = CROWD, mode = 'light' } = {}) {
  const context = await browser.newContext({ viewport: { width: 400, height: 1600 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, serviceWorkers: 'block', locale: 'en-SG', colorScheme: mode });
  await context.addInitScript((mode) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.clear();
    const base = {
      sgbus_first_run: 'done', sgbus_first_run_again: '1', sgbus_setup: 'done', sgbus_tour: 'done',
      sgbus_tours: JSON.stringify(['glance', 'timings', 'favs', 'nav', 'alerts', 'trips', 'places', 'explorer']),
      sgbus_retrofit: JSON.stringify({ at: 0, trips: 0, coins: 0, feats: [] }),
      sgbus_mode: mode,
    };
    for (const [k, v] of Object.entries(base)) localStorage.setItem(k, v);
  }, mode);
  const plan = await router();
  await context.route(`${ORIGIN}/**`, async (route) => {
    const url = new URL(route.request().url());
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    if (url.pathname === '/api/crowd') return crowd ? json(crowd) : json({ error: 'Could not reach LTA' }, 502);
    if (url.pathname === '/api/crowd-forecast') return crowd ? json({ day, stations: Object.fromEntries(url.searchParams.get('codes').split(',').filter((c) => FORECAST.stations[c]).map((c) => [c, FORECAST.stations[c]])) }) : json({ error: 'x' }, 502);
    if (url.pathname === '/api/nav') return json(plan(url.searchParams, crowd?.stations ?? null));
    if (url.pathname === '/api/lifts') return crowd ? json({ at: Date.now(), lifts: LIFTS }) : json({ error: 'x' }, 502);
    if (url.pathname === '/api/service-alerts') return json({ train: { Status: 1, AffectedSegments: [], Message: [] }, traffic: [], lifts: LIFTS, fetchedAt: Date.now() });
    if (url.pathname === '/api/notices') return json({ notices: [], news: [] });
    if (url.pathname.startsWith('/api/')) return json({}, 404);
    const file = path.join(SITE, url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname));
    if (!file.startsWith(SITE) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return route.fulfill({ status: 404, body: '' });
    return route.fulfill({ status: 200, contentType: TYPES[path.extname(file)] || 'application/octet-stream', body: fs.readFileSync(file) });
  });
  await context.route(/^(?!https:\/\/sgbus\.test\/)/, (route) => route.fulfill({ status: 404, body: '' }));
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e.message)));
  await page.goto(`${ORIGIN}/`);
  await page.waitForFunction(() => window.MainScreen && window.I18n && window.Crowd && window.MapCard);
  return { context, page, errors };
}

const openCard = (page) => page.evaluate(async () => {
  MapCard.open({ kind: 'station', name: 'MacPherson', codes: ['CC10', 'DT26'], lat: 1.32667, lng: 103.89 },
    { panel: document.body, ink: { toScreen: () => ({ x: 200, y: 400 }) }, onDirections() {}, onTimings() {} });
  for (let i = 0; i < 60 && !document.querySelector('.mapCard .crowdBox') && !document.querySelector('.mapCard .mcCount'); i++) await new Promise((r) => setTimeout(r, 100));
  await new Promise((r) => setTimeout(r, 400));
  const c = document.querySelector('.mapCard');
  return {
    box: !!c.querySelector('.crowdBox'),
    lifts: [...c.querySelectorAll('.liftsBox li')].map((li) => li.textContent),
    rows: c.querySelectorAll('.crowdRow').length,
    pills: [...c.querySelectorAll('.crowdRow')].map((r) => `${r.querySelector('.lineCode')?.textContent ?? '-'} ${r.querySelector('.crowdPill').textContent}`),
    strips: [...c.querySelectorAll('.crowdStrip')].map((s) => ({ cells: s.children.length, now: s.querySelectorAll('.now').length, label: s.getAttribute('aria-label') })),
    note: c.querySelector('.crowdBox .mcNote')?.textContent || '',
  };
});

// WCAG contrast of each pill's text on its fill.
const pillContrast = (page) => page.evaluate(() => {
  const lum = (c) => {
    const [r, g, b] = c.match(/\d+(\.\d+)?/g).slice(0, 3).map(Number).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  return [...document.querySelectorAll('.mapCard .crowdPill')].map((p) => {
    const s = getComputedStyle(p);
    const [a, b] = [lum(s.color), lum(s.backgroundColor)].sort((x, y) => y - x);
    return Math.round(((a + 0.05) / (b + 0.05)) * 10) / 10;
  });
});

(async () => {
  const browser = await playwright.chromium.launch({ headless: true, ...(process.env.CHROME && { executablePath: process.env.CHROME }) });
  if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });

  for (const mode of ['light', 'dark']) {
    const { context, page, errors } = await site(browser, { mode });
    const card = await openCard(page);
    ok(`1. ${mode}: the station card says how crowded each line is now`, card.box && JSON.stringify(card.pills) === '["CC10 Low","DT26 Moderate"]', JSON.stringify(card.pills));
    ok(`1. ${mode}: and today's forecast, 40 half hours, now marked`, card.strips.length === 2 && card.strips.every((s) => s.cells === 40 && s.now <= 1), JSON.stringify(card.strips));
    ok(`1. ${mode}: the forecast in words for a screen reader`, /^Today’s forecast: busiest around 08:00$/.test(card.strips[0]?.label || '') && /not crowded/.test(card.strips[1]?.label || ''), JSON.stringify(card.strips.map((s) => s.label)));
    ok(`1. ${mode}: with LTA's time`, /^LTA’s crowd levels at \d\d:\d\d, read every 10 minutes\./.test(card.note), card.note);
    ok(`6. ${mode}: the card lists its lift out of service`, JSON.stringify(card.lifts) === '["Exit A street level – concourse (lift B2L01)"]', JSON.stringify(card.lifts));
    ok(`1. ${mode}: lines that differ keep a row each (MacPherson)`, card.rows === 2, JSON.stringify(card));
    const outram = await page.evaluate(async () => {
      MapCard.close();
      MapCard.open({ kind: 'station', name: 'Outram Park', codes: ['EW16', 'NE3', 'TE17'], lat: 1.28, lng: 103.84 },
        { panel: document.body, ink: { toScreen: () => ({ x: 200, y: 600 }) }, onDirections() {}, onTimings() {} });
      for (let i = 0; i < 60 && !document.querySelector('.mapCard .crowdBox'); i++) await new Promise((r) => setTimeout(r, 100));
      const c = document.querySelector('.mapCard');
      return { rows: c.querySelectorAll('.crowdRow').length, chips: [...c.querySelectorAll('.crowdRow .lineCode')].map((x) => x.textContent), strips: c.querySelectorAll('.crowdStrip').length };
    });
    ok(`1. ${mode}: an interchange whose lines match shows one bar, no chips (they're at the top) (Outram Park)`, outram.rows === 1 && outram.strips === 1 && outram.chips.length === 0, JSON.stringify(outram));
    if (SHOTS) await page.locator('.mapCard').screenshot({ path: path.join(SHOTS, `crowd-outram-${mode}.png`) });
    await page.evaluate(() => MapCard.close());
    await openCard(page);
    const contrast = await pillContrast(page);
    ok(`1. ${mode}: each pill's word meets WCAG AA (4.5:1)`, contrast.length === 2 && contrast.every((c) => c >= 4.5), JSON.stringify(contrast));
    if (SHOTS) await page.locator('.mapCard').screenshot({ path: path.join(SHOTS, `crowd-card-${mode}.png`) });
    await page.evaluate(() => MapCard.close());
    if (mode === 'light') {
      const busiest = await page.evaluate(() => [Crowd.busiest(['CC10', 'DT26']), Crowd.busiest('NS1'), Crowd.busiest(['CC6'])]);
      ok('2. a station dot\'s ring is its busiest line now, none without a reading', JSON.stringify(busiest) === '["m",null,"h"]', JSON.stringify(busiest));
      const marked = await page.evaluate(() => [Lifts.at(['CC10', 'DT26']).length, Lifts.at('NS1').length]);
      ok('6. a station with a lift out is marked for its dot, one without isn\'t', JSON.stringify(marked) === '[1,0]', JSON.stringify(marked));
    }
    ok(`5. ${mode}: no page errors`, errors.length === 0, errors.join(' | '));
    await context.close();
  }

  // ---- 3. Navigate ----
  {
    const { context, page, errors } = await site(browser);
    // MacPherson to Esplanade a favourite nav, for Station lifts' "My navs' stations".
    await page.evaluate(([a, b]) => LS.setFavNavs([{ from: a, to: b }]), [MAC, ESP]);
    await page.evaluate((h) => { location.hash = h; }, `#nav/${enc(MAC)}/${enc(ESP)}`);
    await page.waitForSelector('#navBody [data-nav-option]', { timeout: 20000 });
    const idx = await page.evaluate(() => [...document.querySelectorAll('#navBody [data-nav-option]')].findIndex((b) => /shuttle|Nicoll/i.test(b.textContent)));
    await page.click(`#navBody [data-nav-option="${Math.max(0, idx)}"]`);
    await page.waitForFunction(() => document.querySelectorAll('#navBody .crowdNote').length >= 2, null, { timeout: 10000 }).catch(() => {});
    const legs = await page.$$eval('#navBody .stepLeg', (els) => els.map((e) => e.innerText.replace(/\s+/g, ' ')));
    const notes = await page.$$eval('#navBody .crowdNote', (els) => els.map((e) => e.textContent.replace(/\s+/g, ' ').trim()));
    ok('3. each train ride says the crowd where it\'s boarded', notes.length >= 2 && /Crowd at MacPherson( station)? now: Low/.test(notes[0]), JSON.stringify(notes));
    ok('3. the shuttle is the Dhoby Ghaut shuttle, from Nicoll Highway (Stadium is busy)', legs.some((t) => /Circle Line \(Dhoby Ghaut shuttle\)/.test(t) && /From Nicoll Highway/.test(t)), legs.join(' || ').slice(0, 600));
    const liftNotes = await page.$$eval('#navBody .liftNote', (els) => els.map((e) => e.textContent.trim()));
    ok('6. Navigate warns of the lifts where it\'s boarded and changed at, the change once', JSON.stringify(liftNotes) === JSON.stringify(['Lift out of service at MacPherson: Exit A street level – concourse (lift B2L01).', 'Lift out of service at Nicoll Highway: Platform – concourse.']), JSON.stringify(liftNotes));
    const kept = await page.evaluate(() => Alerts.liftStations());
    ok('7. a favourite nav\'s best way\'s stations are kept, its codes only', ['CC10', 'DT26', 'CC5', 'CC3'].every((c) => kept.includes(c)) && kept.every((c) => /^[A-Z]{1,3}\d{0,2}[A-Z]?$/.test(c)), JSON.stringify(kept));
    const forgotten = await page.evaluate(([a, b]) => { LS.setFavNavs([]); Alerts.noteNavStations(a, b, null, []); return Alerts.liftStations(); }, [MAC, ESP]);
    ok('7. and forgotten once it\'s no longer a favourite', forgotten.length === 0, JSON.stringify(forgotten));
    ok('3. and says why there', legs.some((t) => /Change to the Dhoby Ghaut shuttle at Nicoll Highway: the least crowded of Stadium, Nicoll Highway and Promenade now\./.test(t)), legs.join(' || ').slice(0, 600));
    if (SHOTS) await page.locator('#navSection .card').first().screenshot({ path: path.join(SHOTS, 'crowd-nav.png') });
    ok('5. Navigate: no page errors', errors.length === 0, errors.join(' | '));
    await context.close();
  }

  // ---- 6. Service Alerts ----
  {
    const { context, page, errors } = await site(browser);
    await page.evaluate(() => { location.hash = '#alerts'; });
    await page.waitForSelector('#alertsBody .liftsAll', { timeout: 15000 });
    const before = await page.evaluate(() => ({
      head: [...document.querySelectorAll('#alertsBody .alertsHead')].map((h) => h.textContent.trim()),
      count: [...document.querySelectorAll('#alertsBody .alertsLine')].map((l) => l.textContent.trim()).find((t) => /lifts? out/.test(t)),
      rows: document.querySelectorAll('#alertsBody .liftsAll li').length,
    }));
    ok('6. Service Alerts has Station lifts, between buses and roads', JSON.stringify(before.head) === '["Trains","Buses","Incidents that can stop or reroute a bus","Station lifts","Roads","Newsfeed"]', JSON.stringify(before.head));
    ok('6. with how many are out, and each', before.count === '7 lifts out of service' && before.rows === 7, JSON.stringify(before));
    const field = await page.evaluate(() => {
      const f = document.querySelector('#alertsBody .liftsFilter');
      const s = getComputedStyle(f);
      return { pad: parseFloat(s.paddingLeft), icon: !!f.parentElement.querySelector('.ico svg'), clear: f.parentElement.querySelector('.liftsFindClear').hidden };
    });
    ok('6. the filter is the site\'s field, a magnifier in it, no clear button while empty', field.pad >= 36 && field.icon && field.clear, JSON.stringify(field));
    await page.fill('#alertsBody .liftsFilter', 'bukit');
    const shown = await page.$$eval('#alertsBody .liftsAll li', (els) => els.filter((e) => !e.hidden).map((e) => e.querySelector('strong').textContent));
    ok('6. its filter keeps the stations that match', JSON.stringify(shown) === '["Kaki Bukit"]', JSON.stringify(shown));
    const count = await page.evaluate(() => [document.querySelector('#alertsBody .liftsShown').textContent, document.querySelector('#alertsBody .liftsFindClear').hidden]);
    ok('6. and says how many, with its clear button', count[0] === 'Showing 1 of 7' && count[1] === false, JSON.stringify(count));
    if (SHOTS) await page.locator('#alertsBody').screenshot({ path: path.join(SHOTS, 'lifts-alerts.png') });
    await page.fill('#alertsBody .liftsFilter', 'zzz');
    const none = await page.evaluate(() => document.querySelector('#alertsBody .liftsShown').textContent);
    ok('6. nothing matching says so', none === 'No station matches “zzz”.', none);
    await page.click('#alertsBody .liftsFindClear');
    const cleared = await page.evaluate(() => ({ v: document.querySelector('#alertsBody .liftsFilter').value, rows: [...document.querySelectorAll('#alertsBody .liftsAll li')].filter((e) => !e.hidden).length, focus: document.activeElement?.classList.contains('liftsFilter') }));
    ok('6. its clear button empties it, shows every lift and keeps the focus there', cleared.v === '' && cleared.rows === 7 && cleared.focus, JSON.stringify(cleared));
    await page.fill('#alertsBody .liftsFilter', 'boon');
    await page.keyboard.press('Escape');
    const esc = await page.evaluate(() => [document.querySelector('#alertsBody .liftsFilter').value, !!document.querySelector('#alertsBody .liftsAll')]);
    ok('6. Escape clears it, and leaves Service Alerts open', esc[0] === '' && esc[1], JSON.stringify(esc));
    ok('6. Service Alerts: no page errors', errors.length === 0, errors.join(' | '));
    await context.close();
  }

  // ---- 4. LTA down ----
  {
    const { context, page, errors } = await site(browser, { crowd: null });
    const card = await openCard(page);
    ok('4. with no crowd levels, the card has no crowd section', !card.box, JSON.stringify(card));
    ok('4. and no page errors', errors.length === 0, errors.join(' | '));
    await context.close();
  }

  await browser.close();
  console.log(fails ? `${fails} failed` : 'all passed');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
