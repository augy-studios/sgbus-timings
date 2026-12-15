// Tests the bigger offline map on the website (3 December 2026): Explorer's Save the map sheet
// offers Just Singapore and Malaysia, Singapore and Brunei; the second comes through /api/mappack
// in 4 MiB pieces into the browser (js/map-save.js), and offline sw.js answers OpenFreeMap's vector
// tiles from it (js/pmtiles-lite.js), unzipped, where the network can't. A download stopped keeps
// what came, and carries on from there; Remove takes it all away.
//
//   node scripts/map-pack-test.cjs
//
// Stands in Singapore's own pack for the bigger one, so it's quick: uwuMaps' singapore-<build>
// .base.000 (about 18 MB, the same kind of file), fetched once from its release into PACK_CACHE_DIR
// (the system's temporary folder, by default), or PACK=<a pack's base file>. Served with the site by
// a server started here on http://localhost:PORT (8766; a secure context, so sw.js runs), with
// /api/mappack answered from it as the real one answers. Needs Playwright as
// scripts/map-save-3d-test.cjs does.
//
// The pack's other parts (Overture's buildings, uwuMaps' routing and search data) are stood in by
// a made-up "route" part of a few pieces, served as ?a=route.
//
// What it checks:
//   1. The sheet: Just Singapore, then Malaysia, Singapore and Brunei with its size, every part's.
//   2. Download: every piece of every part in, saved, and sw.js answers a Singapore tile from it offline, as a
//      vector tile, marked as from the pack; one outside it (Tokyo) isn't answered.
//   3. Stopped partway: what came is kept, and downloading again fetches only the rest.
//   4. Remove: the pieces go, and offline the tile isn't answered.
//   5. The map's edges: Singapore's, then all of Malaysia, Singapore and Brunei once it's saved
//      (js/map-engine.js, edges()), then Singapore's again once it's removed.
//   6. No errors.
const path = require('path');
const fs = require('fs');
const os = require('os');
const http = require('http');

process.env.PW_EXPERIMENTAL_SERVICE_WORKER_NETWORK_EVENTS = '1';
let playwright;
try {
  playwright = require(process.env.PLAYWRIGHT || 'playwright');
} catch {
  try { playwright = require('playwright-core'); } catch {
    playwright = require(path.join(require('child_process').execSync('npm root -g').toString().trim(), 'playwright'));
  }
}

const SITE = path.resolve(__dirname, '../main-site');
const PORT = Number(process.env.PORT) || 8766;
const ORIGIN = `http://localhost:${PORT}`;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.woff2': 'font/woff2' };
const RELEASE = 'https://github.com/augy-studios/uwuMaps/releases/download/offline-packs';
const PART = 4 * 1024 * 1024;
const BUILD = '1';
// A Singapore tile at zoom 14 (Raffles Place), and one far outside (Tokyo).
const IN = '14/12918/8132';
const OUT = '14/14552/6451';

let fails = 0;
const ok = (name, cond, extra = '') => { console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${extra && !cond ? ` :: ${extra}` : ''}`); if (!cond) fails++; };

async function packFile() {
  if (process.env.PACK) return fs.readFileSync(process.env.PACK);
  const dir = process.env.PACK_CACHE_DIR || os.tmpdir();
  const kept = path.join(dir, 'sgbus-test-singapore.base');
  if (fs.existsSync(kept)) return fs.readFileSync(kept);
  const m = await (await fetch(`${RELEASE}/singapore.json`)).json();
  const name = m.archives.base.files[0].name;
  const buf = Buffer.from(await (await fetch(`${RELEASE}/${name}`)).arrayBuffer());
  fs.writeFileSync(kept, buf);
  return buf;
}

(async () => {
  const pack = await packFile();
  // Another part of the pack: 2½ pieces of bytes that mean nothing.
  const route = Buffer.alloc(PART * 2 + PART / 2, 7);
  const ROUTE_PIECES = 3;
  const SIZE = pack.length + route.length;
  let pieces = 0;
  let offline = false;
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, ORIGIN);
    const json = (status, body) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
    if (url.pathname === '/api/mappack') {
      if (offline) { res.writeHead(503); return res.end(); }
      if (!url.searchParams.has('part')) return json(200, { id: 'malaysia', name: 'Malaysia, Singapore and Brunei', build: BUILD, built: '2026-12-03T00:00:00Z', size: SIZE, part: PART, archives: [{ name: 'base', size: pack.length }, { name: 'route', size: route.length }] });
      const n = Number(url.searchParams.get('part'));
      const a = url.searchParams.get('a') || 'base';
      const file = a === 'base' ? pack : a === 'route' ? route : null;
      if (!file) return json(404, {});
      const body = file.subarray(n * PART, (n + 1) * PART);
      if (!body.length) return json(416, {});
      pieces++;
      res.writeHead(200, { 'content-type': 'application/octet-stream' });
      return res.end(body);
    }
    if (url.pathname === '/api/bus-stops') return json(200, []);
    if (url.pathname.startsWith('/api/')) return json(404, {});
    const file = path.join(SITE, url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname));
    if (!file.startsWith(SITE) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-cache' });
    res.end(fs.readFileSync(file));
  });
  await new Promise((resolve) => server.listen(PORT, 'localhost', resolve));

  const browser = await playwright.chromium.launch({ headless: true, ...(process.env.CHROME && { executablePath: process.env.CHROME }) });
  const context = await browser.newContext({ viewport: { width: 400, height: 820 }, isMobile: true, hasTouch: true, serviceWorkers: 'allow' });
  // The live map's MapLibre map, caught as js/map-engine.js makes it.
  await context.addInitScript(() => {
    let ml;
    Object.defineProperty(window, 'maplibregl', {
      configurable: true,
      get: () => ml,
      set(v) {
        ml = v;
        const on = v.Map.prototype.on;
        v.Map.prototype.on = function (...a) {
          window.__map = window.__map || this;
          return on.apply(this, a);
        };
      },
    });
  });
  await context.addInitScript(() => {
    if (localStorage.getItem('sgbus_test_seeded')) return;
    localStorage.clear();
    for (const [k, v] of Object.entries({ sgbus_test_seeded: '1', sgbus_first_run: 'done', sgbus_first_run_again: '1', sgbus_setup: 'done', sgbus_tour: 'done', sgbus_hold_hint: '1', sgbus_gta6_offer: '1', sgbus_ikea_offer: '1', sgbus_share_tip: '1', sgbus_start: 'timings',
      sgbus_tours: JSON.stringify(['glance', 'timings', 'favs', 'nav', 'alerts', 'trips', 'places', 'explorer']) })) localStorage.setItem(k, v);
  });
  // OpenFreeMap and anything else off this machine: not reached (the network can't give a tile).
  await context.route(/^https?:\/\/(?!localhost)/, (route) => route.abort('internetdisconnected'));
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e.message)));
  await page.goto(`${ORIGIN}/`);
  await page.waitForFunction(() => window.MapSave && window.MainScreen);
  await page.evaluate(() => navigator.serviceWorker.ready);
  if (!(await page.evaluate(() => !!navigator.serviceWorker.controller))) await page.reload();
  await page.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 20000 });
  await page.evaluate(() => document.querySelectorAll('.modal-backdrop:not(.hidden):not(.docked)').forEach((m) => window.closeModal(m.id)));

  // A tile asked for as MapLibre asks: through sw.js, from OpenFreeMap's address.
  const tile = (zxy) => page.evaluate(async (z) => {
    try {
      const r = await fetch(`https://tiles.openfreemap.org/planet/20261202_001001_pt/${z}.pbf`);
      const b = new Uint8Array(await r.arrayBuffer());
      return { ok: r.ok, fromPack: r.headers.get('x-from-pack') === '1', first: b[0], bytes: b.length };
    } catch (e) { return { ok: false, error: String(e) }; }
  }, zxy);
  const sheet = () => page.evaluate(() => document.getElementById('mapSaveBody').innerText);
  const click = (action) => page.evaluate((a) => document.querySelector(`[data-map-pack="${a}"]`).click(), action);

  // The map's edges now: its box's west and east, and its least zoom (MapLibre's).
  const edges = () => page.evaluate(() => { const b = window.__map.getMaxBounds(); return { west: b.getWest(), east: b.getEast(), minZoom: window.__map.getMinZoom() }; });
  await page.evaluate(() => window.LiveMap.explore());
  await page.waitForFunction(() => !!window.__map, null, { timeout: 30000 });
  const narrow = await edges();
  ok('5. before: Singapore\'s edges', narrow.west === 103.2 && narrow.east === 104.5 && narrow.minZoom === 9, JSON.stringify(narrow));

  // ---------- 1. the sheet ----------
  await page.evaluate(() => MapSave.open());
  // Both sizes: Singapore's estimate, and the pack's from /api/mappack, every part's together
  // (540 MB is the guess before).
  await page.waitForFunction((mb) => { const t = document.getElementById('mapSaveBody').innerText; return /about \d+(\.\d)? MB\. Best on Wi-Fi/.test(t) && t.includes(`About ${mb} MB.`); }, (SIZE / 1024 / 1024).toFixed(0), { timeout: 10000 }).catch(() => {});
  const text = await sheet();
  ok('1. Just Singapore, then Malaysia, Singapore and Brunei', /Just Singapore[\s\S]*Download the Singapore map[\s\S]*Malaysia, Singapore and Brunei[\s\S]*Download Malaysia, Singapore and Brunei/.test(text), text);
  ok('1. with its size, every part\'s', text.includes(`About ${(SIZE / 1024 / 1024).toFixed(0)} MB. Best on Wi-Fi.`), text);
  ok('1. offline, a Singapore tile isn\'t there before', !(await tile(IN)).ok);

  // ---------- 3, first: stopped partway ----------
  const total = Math.ceil(pack.length / PART) + ROUTE_PIECES;
  await click('download');
  await page.waitForFunction(() => /Saving the map/.test(document.getElementById('mapSaveBody').innerText), null, { timeout: 10000 });
  await page.waitForFunction(() => document.querySelector('[data-map-pack="cancel"]') && Number(document.querySelector('#mapSaveBody progress')?.value) >= 1, null, { timeout: 30000 });
  await click('cancel');
  await page.waitForFunction(() => /Stopped\. What came is kept/.test(document.getElementById('mapSaveBody').innerText), null, { timeout: 30000 });
  const kept = await page.evaluate(async () => (await (await caches.open('sgbus-map-pack')).keys()).length);
  ok('3. stopped: what came is kept, not the whole', kept >= 1 && kept < total && !(await page.evaluate(() => localStorage.getItem('sgbus_map_pack'))), `${kept} kept`);
  const before = pieces;

  // ---------- 2. download ----------
  await click('download');
  await page.waitForFunction(() => !!localStorage.getItem('sgbus_map_pack'), null, { timeout: 60000 });
  ok('3. carried on: only the rest fetched', pieces - before === total - kept, `${pieces - before} fetched, ${total - kept} left`);
  const m = await page.evaluate(() => JSON.parse(localStorage.getItem('sgbus_map_pack')));
  ok('2. saved: its build and size, every part\'s', m.build === BUILD && m.size === SIZE, JSON.stringify(m));
  ok('2. the sheet says so, with Remove', /Map saved for offline[\s\S]*Remove/.test((await sheet()).split('Malaysia, Singapore and Brunei')[1] || ''), await sheet());
  ok('2. every piece kept, and marked whole', await page.evaluate(async (t) => {
    const keys = (await (await caches.open('sgbus-map-pack')).keys()).map((k) => new URL(k.url).pathname);
    return keys.filter((k) => /^\/__pack\/malaysia\/1\/\d+$/.test(k)).length === t - 3 && keys.filter((k) => /^\/__pack\/malaysia\/1\/route\/\d+$/.test(k)).length === 3 && keys.includes('/__pack/malaysia/1/complete');
  }, total));
  ok('2. the basemap read by its own size', await page.evaluate(async (n) => (await (await (await caches.open('sgbus-map-pack')).match('/__pack/malaysia/1/complete')).json()).size === n, pack.length));
  offline = true;
  const got = await tile(IN);
  ok('2. offline: a Singapore tile, from the pack, a vector tile unzipped', got.ok && got.fromPack && got.first === 0x1a && got.bytes > 10000, JSON.stringify(got));
  ok('2. a tile outside it isn\'t answered', !(await tile(OUT)).ok);
  ok('2. Explorer\'s button stays offline (data-map-saved)', await page.evaluate(() => document.documentElement.hasAttribute('data-map-saved')));
  const wide = await edges();
  ok('5. saved: the map goes over Malaysia, Singapore and Brunei', wide.west === 99 && wide.east === 119.5 && wide.minZoom === 4, JSON.stringify(wide));

  // ---------- 4. remove ----------
  offline = false;
  await click('remove');
  await page.waitForFunction(() => !localStorage.getItem('sgbus_map_pack'), null, { timeout: 10000 });
  ok('4. Remove: the pieces go', !(await page.evaluate(() => caches.has('sgbus-map-pack'))));
  const after = await tile(IN);
  ok('4. and offline the tile isn\'t answered', !after.ok, JSON.stringify(after));
  const back = await edges();
  ok('5. removed: Singapore\'s edges again', back.west === 103.2 && back.east === 104.5 && back.minZoom === 9, JSON.stringify(back));

  ok('6. no errors', !errors.length, errors.join(' | '));
  await browser.close();
  server.close();
  console.log(fails ? `${fails} failed` : 'All passed');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
