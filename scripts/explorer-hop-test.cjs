// Explorer's arrows round a card (main-site/js/map-hop.js, js/map-card.js), in Chrome under
// Playwright, from this checkout:
//
//   node scripts/explorer-hop-test.cjs
//
// Needs Playwright as scripts/crowd-test.cjs does. Nothing is fetched: the bus stops and routes are
// the app's test fixtures (flutter/test/fixtures/*.json.gz), the rail network and shuttles this
// checkout's data/, and the map a flat stand-in, north up. SHOTS=<dir> keeps screenshots.
//
// What it checks:
//   1. A station: an arrow for every station next to it on every line, in its line's colour, each
//      pointing the way that station lies; an interchange (Dhoby Ghaut) and a branch (Tanah Merah).
//   1b. Two stations next to each other on more than one line (City Hall and Raffles Place,
//      Promenade and Bayfront, and any in a later rail.json): one arrow, its circle split in each
//      line's colour on the interchange pills' slant, in their order, its arrow white.
//   2. A bus stop: an arrow for each different stop a bus goes to next or came from, its buses
//      named; Arrows follow narrows them to one bus, and the bus is kept as the card hops along.
//   3. A tap hops (onHop with the stop or station); an arrow key hops to the arrow nearest its way.
//   4. A shuttle stop LTA hasn't got: the stops next to it on its routes.
//   5. No page errors.
const path = require('path');
const fs = require('fs');
const zlib = require('zlib');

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
const gz = (f) => zlib.gunzipSync(fs.readFileSync(path.join(__dirname, '../flutter/test/fixtures', f))).toString();
const ROUTES = gz('bus-routes.json.gz');
const STOPS = gz('bus-stops.json.gz');
const RAIL = JSON.parse(fs.readFileSync(path.join(SITE, 'data/rail.json'), 'utf8'));

let fails = 0;
const ok = (name, cond, extra = '') => { console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${extra ? ` :: ${extra}` : ''}`); if (!cond) fails++; };
const station = (name) => { const s = RAIL.stations.find((x) => x.name.trim() === name); return { kind: 'station', name, codes: s.codes, lat: s.lat, lng: s.lng }; };

(async () => {
  const browser = await playwright.chromium.launch({ headless: true, ...(process.env.CHROME && { executablePath: process.env.CHROME }) });
  if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
  const context = await browser.newContext({ viewport: { width: 900, height: 900 }, deviceScaleFactor: 1, serviceWorkers: 'block', locale: 'en-SG' });
  await context.addInitScript(() => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.clear();
    for (const [k, v] of Object.entries({ sgbus_first_run: 'done', sgbus_first_run_again: '1', sgbus_setup: 'done', sgbus_tour: 'done', sgbus_tours: JSON.stringify(['glance', 'timings', 'favs', 'nav', 'alerts', 'trips', 'places', 'explorer']), sgbus_retrofit: JSON.stringify({ at: 0, trips: 0, coins: 0, feats: [] }) })) localStorage.setItem(k, v);
  });
  await context.route(`${ORIGIN}/**`, async (route) => {
    const url = new URL(route.request().url());
    const json = (body) => route.fulfill({ status: 200, contentType: 'application/json', body });
    if (url.pathname === '/api/bus-routes') return json(ROUTES);
    if (url.pathname === '/api/bus-stops') return json(STOPS);
    if (url.pathname === '/api/bus-arrivals') return json('{"services":[]}');
    if (url.pathname.startsWith('/api/')) return route.fulfill({ status: 404, contentType: 'application/json', body: '{}' });
    const file = path.join(SITE, url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname));
    if (!file.startsWith(SITE) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return route.fulfill({ status: 404, body: '' });
    return route.fulfill({ status: 200, contentType: TYPES[path.extname(file)] || 'application/octet-stream', body: fs.readFileSync(file) });
  });
  await context.route(/^(?!https:\/\/sgbus\.test\/)/, (route) => route.fulfill({ status: 404, body: '' }));
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e.message)));
  await page.goto(`${ORIGIN}/`);
  await page.waitForFunction(() => window.MapCard && window.MapHop && window.BusNet && window.I18n);
  await page.evaluate(async () => { await ensureStopsIndex(); await BusNet.load(); await window.Campus?.load(); });

  // A card on a flat map, north up, 6000 px a degree, the card's dot at the middle; onHop noted.
  const open = (pick) => page.evaluate(async (pick) => {
    window.__hopped = null;
    const index = await ensureStopsIndex();
    const s = pick.lat != null ? pick : pick.kind === 'stop' ? index[pick.code] : window.Campus?.at(pick.key);
    const origin = [s.lat, s.lng];
    const host = {
      panel: document.body,
      ink: { toScreen: ([lat, lng]) => ({ x: 450 + (lng - origin[1]) * 6000, y: 450 - (lat - origin[0]) * 6000 }), panTo() {} },
      onDirections() {}, onTimings() {}, onHop: (p) => { window.__hopped = p; },
    };
    window.__host = host;
    MapCard.open(pick, host);
    for (let i = 0; i < 60 && !document.querySelector('.mcHops .mcHop'); i++) await new Promise((r) => setTimeout(r, 100));
    await new Promise((r) => setTimeout(r, 200));
    return [...document.querySelectorAll('.mcHops .mcHop')].map((b) => ({
      tip: b.querySelector('.mcHopTip').textContent,
      label: b.getAttribute('aria-label'),
      colour: getComputedStyle(b).backgroundColor,
      image: getComputedStyle(b).backgroundImage,
      split: b.classList.contains('split'),
      ink: getComputedStyle(b.querySelector('svg')).color,
      deg: Number((b.querySelector('.mcHopIco').style.transform.match(/-?[\d.]+/) || [NaN])[0]),
    }));
  }, pick);
  const degTo = (a, b) => (Math.atan2(-(b.lat - a.lat), b.lng - a.lng) * 180) / Math.PI;
  const near = (x, y, tol = 30) => Math.abs(((x - y + 540) % 360) - 180) <= tol;

  // ---- 1. stations ----
  const mac = station('MacPherson');
  let arrows = await open(mac);
  const names = arrows.map((a) => a.tip).sort();
  ok('1. MacPherson: both ways on both its lines', JSON.stringify(names) === JSON.stringify(['Mattar · DT', 'Paya Lebar · CC', 'Tai Seng · CC', 'Ubi · DT']), JSON.stringify(names));
  const paya = arrows.find((a) => a.tip.startsWith('Paya Lebar'));
  ok('1. each in its line\'s colour', paya?.colour === 'rgb(250, 158, 13)' && arrows.find((a) => a.tip.startsWith('Ubi'))?.colour === 'rgb(0, 94, 196)', JSON.stringify(arrows.map((a) => a.colour)));
  const pointing = arrows.every((a) => near(a.deg, degTo(mac, station(a.tip.split(' · ')[0])), 35));
  ok('1. each pointing the way its station lies on the map', pointing, JSON.stringify(arrows.map((a) => [a.tip, Math.round(a.deg), Math.round(degTo(mac, station(a.tip.split(' · ')[0])))])));
  ok('1. said in full for a screen reader', paya?.label === 'Go to Paya Lebar · CC', paya?.label);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'hop-station.png') });
  arrows = await open(station('Dhoby Ghaut'));
  ok('1. an interchange: every line\'s both ways (Dhoby Ghaut, 5)', arrows.length === 5 && ['Somerset', 'City Hall', 'Little India', 'Clarke Quay', 'Bras Basah'].every((n) => arrows.some((a) => a.tip.startsWith(n))), JSON.stringify(arrows.map((a) => a.tip)));
  arrows = await open(station('Tanah Merah'));
  ok('1. a branch: all three ways (Tanah Merah)', arrows.length === 3 && ['Bedok', 'Simei', 'Expo'].every((n) => arrows.some((a) => a.tip.startsWith(n))), JSON.stringify(arrows.map((a) => a.tip)));

  // ---- 1b. two stations next to each other on more than one line ----
  const rgb = (hex) => `rgb(${parseInt(hex.slice(1, 3), 16)}, ${parseInt(hex.slice(3, 5), 16)}, ${parseInt(hex.slice(5, 7), 16)})`;
  const GREEN = rgb('#009645'), RED = rgb('#d42e12'), ORANGE = rgb('#fa9e0d'), BLUE = rgb('#005ec4');
  const colours = (a) => (a?.image.match(/rgb\([^)]+\)/g) || []).filter((c, i, all) => all.indexOf(c) === i);
  arrows = await open(station('City Hall'));
  let both = arrows.find((a) => a.tip.startsWith('Raffles Place'));
  ok('1b. City Hall to Raffles Place: one arrow, split green then red on the pills\' slant', both?.split && JSON.stringify(colours(both)) === JSON.stringify([GREEN, RED]) && /linear-gradient\(112deg/.test(both.image), JSON.stringify(both));
  ok('1b. with a white arrow', both?.ink === 'rgb(255, 255, 255)', both?.ink);
  ok('1b. its lines named in the order of its colours', both?.tip === 'Raffles Place · EW · NS', both?.tip);
  ok('1b. City Hall\'s single-line arrows stay one colour', arrows.filter((a) => a !== both).every((a) => !a.split && a.image === 'none'), JSON.stringify(arrows.map((a) => [a.tip, a.split])));
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'hop-split.png') });
  arrows = await open(station('Promenade'));
  both = arrows.find((a) => a.tip.startsWith('Bayfront'));
  ok('1b. Promenade to Bayfront: orange then blue', both?.split && JSON.stringify(colours(both)) === JSON.stringify([ORANGE, BLUE]), JSON.stringify(both));
  // Every pair of stations next to each other on more than one line, now or in a later rail.json:
  // its arrow has each line's colour.
  const multi = new Map();
  for (const l of RAIL.lines) for (const [a, b] of l.links) {
    const key = [l.stops[a], l.stops[b]].sort((x, y) => x - y).join('-');
    multi.set(key, [...(multi.get(key) || []), l.code]);
  }
  for (const [key, lines] of multi) {
    if (lines.length < 2) continue;
    const [x, y] = key.split('-').map(Number);
    arrows = await open(station(RAIL.stations[x].name.trim()));
    const to = arrows.find((a) => a.tip.startsWith(RAIL.stations[y].name.trim()));
    ok(`1b. ${RAIL.stations[x].name.trim()} to ${RAIL.stations[y].name.trim()}: a colour for each of ${lines.join(', ')}`, to?.split && colours(to).length === new Set(lines.map((c) => ({ EW: GREEN, CG: GREEN, NS: RED, CC: ORANGE, CE: ORANGE, DT: BLUE }[c] || c))).size, JSON.stringify(to));
  }

  // ---- 2. a bus stop ----
  const stopCode = await page.evaluate(() => {
    // A stop with three buses or more and two different stops next on them.
    for (const code of Object.keys(stopsIndex)) {
      if (BusNet.servicesAtStop(code).length >= 3) return code;
    }
    return null;
  });
  arrows = await open({ kind: 'stop', code: stopCode });
  ok('2. a bus stop: an arrow for each stop a bus goes to next or came from, its buses named', arrows.length >= 2 && arrows.every((a) => /\d/.test(a.tip.split(' · ')[1] || '')), `${stopCode} ${JSON.stringify(arrows.map((a) => a.tip))}`);
  const followable = await page.evaluate(() => [...document.querySelectorAll('[data-mc-follow] option')].map((o) => o.value));
  ok('2. Arrows follow: every bus, or each bus here', followable[0] === '' && followable.length >= 4, JSON.stringify(followable));
  const bus = followable[1];
  await page.selectOption('[data-mc-follow]', bus);
  await page.waitForTimeout(400);
  const followed = await page.evaluate(() => [...document.querySelectorAll('.mcHops .mcHopTip')].map((t) => t.textContent));
  ok('2. following a bus, only its stops next and before', followed.length >= 1 && followed.length <= 2 && followed.every((t) => t.endsWith(` · ${bus}`)), `${bus} ${JSON.stringify(followed)}`);
  ok('2. each saying which way it is', followed.every((t) => /^(Next|Before): /.test(t)), JSON.stringify(followed));
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'hop-stop.png') });

  // ---- 3. hopping ----
  await page.click('.mcHops .mcHop');
  const hopped = await page.evaluate(() => window.__hopped);
  ok('3. a tap hops to its stop', hopped?.kind === 'stop' && /^\d{5}$/.test(hopped.code), JSON.stringify(hopped));
  await open(hopped);
  const still = await page.evaluate(() => document.querySelector('[data-mc-follow]')?.value);
  ok('3. the bus followed is kept as the card hops along it', still === bus, still);
  await open(mac);
  await page.evaluate(() => { document.activeElement?.blur(); });
  await page.keyboard.press('ArrowRight');
  const east = await page.evaluate(() => window.__hopped);
  ok('3. an arrow key hops to the arrow nearest its way (east of MacPherson)', east?.kind === 'station' && ['Tai Seng', 'Ubi'].includes(east.name), JSON.stringify(east));

  // ---- 4. a shuttle stop LTA hasn't got ----
  const campus = await page.evaluate(() => (window.Campus?.dots() || []).find((d) => Campus.neighbours(d.key).length)?.key || null);
  if (campus) {
    arrows = await open({ kind: 'campus', key: campus });
    ok('4. a shuttle stop: the stops next to it on its routes', arrows.length >= 1, `${campus} ${JSON.stringify(arrows.map((a) => a.tip))}`);
  }
  // A shuttle with a long name (Novotel and Mercure on Stevens'): its name over the stop's, wrapped,
  // the stop's name the card's width, not squeezed beside it.
  const liat = await page.evaluate(() => (window.Campus?.dots() || []).map((d) => Campus.at(d.key)).find((s) => /Liat Towers/i.test(s.name))?.key || null);
  if (liat) {
    await open({ kind: 'campus', key: liat });
    const head = await page.evaluate(() => {
      const c = document.querySelector('.mapCard');
      const uni = c.querySelector('.mcUni').getBoundingClientRect();
      const name = c.querySelector('.mcTitle strong').getBoundingClientRect();
      return { uniAbove: uni.bottom <= name.top + 1, nameShare: name.width / c.querySelector('.mcBody').getBoundingClientRect().width, nameLines: Math.round(name.height / parseFloat(getComputedStyle(c.querySelector('.mcTitle strong')).lineHeight)) };
    });
    ok("4. a long shuttle name sits over the stop's, the stop's name on one line", head.uniAbove && head.nameLines === 1, JSON.stringify(head));
  } else ok('4. a shuttle stop LTA hasn\'t got to try', false);

  ok('5. no page errors', errors.length === 0, errors.join(' | '));
  await browser.close();
  console.log(fails ? `${fails} failed` : 'all passed');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
