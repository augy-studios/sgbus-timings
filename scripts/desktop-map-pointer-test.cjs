// Tests the desktop app's map page (flutter/assets/desktop/map/map.js, in the app's WebView): the
// mouse pointer is a hand over the dots a click opens (the layers Dart names with pointerLayers:
// stops, shuttle stops, stations, dots that say what they are), as on the website's map
// (main-site/js/map-engine.js), and MapLibre's own anywhere else. The page runs in Chromium under
// Playwright, driven by the same commands the app's Dart side sends (web/map_commands.dart).
//
//   node scripts/desktop-map-pointer-test.cjs
//
// Needs Playwright, as scripts/ride-check-test.cjs does (PLAYWRIGHT=, CHROME= the same).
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

const PAGE = path.resolve(__dirname, '../flutter/assets/desktop/map');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const CENTRE = [1.3048, 103.8318];
// A style with nothing to fetch: the ground alone.
const STYLE = { version: 8, sources: {}, layers: [{ id: 'ground', type: 'background', paint: { 'background-color': '#f2efe9' } }] };

let failures = 0;
function ok(name, cond, extra = '') {
  console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${extra && !cond ? ` :: ${extra}` : ''}`);
  if (!cond) failures++;
}

(async () => {
  const browser = await playwright.chromium.launch({
    headless: true,
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
    ...(process.env.CHROME && { executablePath: process.env.CHROME }),
  });
  const page = await browser.newPage({ viewport: { width: 800, height: 600 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e.message)));
  await page.route('https://map.test/**', (route) => {
    const file = path.join(PAGE, new URL(route.request().url()).pathname);
    if (!file.startsWith(PAGE) || !fs.existsSync(file)) return route.fulfill({ status: 404, body: '' });
    return route.fulfill({ status: 200, contentType: TYPES[path.extname(file)] || 'application/octet-stream', body: fs.readFileSync(file) });
  });
  // What the page posts to Dart, kept.
  await page.addInitScript(() => {
    window.__posts = [];
    window.SgMapChannel = { postMessage: (m) => window.__posts.push(JSON.parse(m)) };
  });
  await page.goto('https://map.test/map.html');
  await page.waitForFunction(() => window.sgMap);

  let id = 0;
  // A command as Dart sends it (MapCommands.script), and its reply.
  const send = (command, data) => page.evaluate(async ({ command, data }) => {
    await window.sgMap.run(command, data);
    return window.__posts.filter((p) => p.reply === command.id).pop();
  }, { command: { id: ++id, ...command }, data });

  await send({ cmd: 'init', style: STYLE, camera: { target: CENTRE, zoom: 17, bearing: 0, tilt: 0 }, ground: '#f2efe9', compass: false });
  await page.waitForFunction(() => window.__posts.some((p) => p.event === 'style'), null, { timeout: 15000 });
  const point = (lng, lat) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [lng, lat] }, properties: { i: 0, kind: 'stop' } });
  // A stop in the middle; a line (not one a click opens) across the lower part; a dot that says
  // nothing, in a layer not named, to the right.
  await send({ cmd: 'addSource', source: 'sg-poi' }, { type: 'FeatureCollection', features: [point(CENTRE[1], CENTRE[0])] });
  await send({ cmd: 'addLayer', type: 'circle', source: 'sg-poi', layer: 'sg-poi-stop', properties: { 'circle-radius': 8, 'circle-color': '#1a7f37' } });
  await send({ cmd: 'addSource', source: 'sg-other' }, { type: 'FeatureCollection', features: [point(CENTRE[1] + 0.0006, CENTRE[0])] });
  await send({ cmd: 'addLayer', type: 'circle', source: 'sg-other', layer: 'sg-other', properties: { 'circle-radius': 8, 'circle-color': '#888888' } });
  const where = await send({ cmd: 'project', at: CENTRE });
  const other = await send({ cmd: 'project', at: [CENTRE[0], CENTRE[1] + 0.0006] });
  const at = where?.result;
  const off = other?.result;
  if (!at || !off) throw new Error(`project: ${JSON.stringify([where, other])}`);
  const cursor = () => page.evaluate(() => document.querySelector('#map canvas').style.cursor);
  const hover = async (x, y) => { await page.mouse.move(x, y, { steps: 3 }); await page.waitForTimeout(80); return cursor(); };

  ok('0. before any layers are named: no hand, even over the stop', (await hover(at.x, at.y)) === '');

  const reply = await send({ cmd: 'pointerLayers', layers: ['sg-dot', 'sg-poi-station', 'sg-poi-stop', 'sg-poi-campus', 'sg-poi-gone'] });
  ok('1. pointerLayers answers, with layers not there yet left be', reply && !reply.error, JSON.stringify(reply));
  await hover(at.x + 120, at.y + 120);
  ok('2. over a stop: a hand', (await hover(at.x, at.y)) === 'pointer');
  ok('2. near its edge: still a hand', (await hover(at.x + 5, at.y)) === 'pointer');
  ok('3. off it, on the ground: MapLibre\'s own', (await hover(at.x + 120, at.y + 120)) === '');
  ok('3. over a dot in a layer not named: MapLibre\'s own', (await hover(off.x, off.y)) === '');
  await hover(at.x, at.y);
  await page.mouse.move(at.x, 2000);
  await page.evaluate(() => document.querySelector('#map canvas').dispatchEvent(new MouseEvent('mouseout', { bubbles: true })));
  await page.waitForTimeout(80);
  ok('4. the mouse leaving the map: MapLibre\'s own again', (await cursor()) === '');

  // A drag starting on the stop: grabbing, not a hand, while it moves.
  await hover(at.x, at.y);
  await page.mouse.down();
  await page.mouse.move(at.x + 60, at.y + 40, { steps: 6 });
  const dragging = await cursor();
  await page.mouse.up();
  ok('5. a drag from a stop: no hand while it moves', dragging === '', dragging);

  // The drag's glide over first.
  await page.waitForFunction(() => !window.sgMap.map.isMoving(), null, { timeout: 5000 });
  // A layer added after pointerLayers (as the map's style comes back after a theme change).
  await send({ cmd: 'addSource', source: 'sg-dot' }, { type: 'FeatureCollection', features: [point(CENTRE[1] - 0.0006, CENTRE[0])] });
  await send({ cmd: 'addLayer', type: 'circle', source: 'sg-dot', layer: 'sg-dot', properties: { 'circle-radius': 8, 'circle-color': '#0b5fff' } });
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const left = (await send({ cmd: 'project', at: [CENTRE[0], CENTRE[1] - 0.0006] }))?.result;
  ok('6. a named layer added later: a hand over its dots too', left && (await hover(left.x, left.y)) === 'pointer', JSON.stringify(left));

  // The map gliding to a stop under a mouse held still over the stop: a hand once it stops.
  const now = (await send({ cmd: 'project', at: CENTRE })).result;
  await hover(now.x + 150, now.y + 150);
  await send({ cmd: 'camera', update: ['newLatLng', [CENTRE[0] + 0.0004, CENTRE[1]]], animate: true, duration: 300 });
  const after = (await send({ cmd: 'project', at: CENTRE })).result;
  await page.mouse.move(after.x, after.y);
  await page.waitForTimeout(700);
  ok('7. a stop that slides under a still mouse: a hand once the map stops', (await cursor()) === 'pointer', await cursor());

  ok('8. no errors', !errors.length, errors.join(' | '));
  await browser.close();
  console.log(failures ? `${failures} failed` : 'All passed');
  process.exit(failures ? 1 : 0);
})();
