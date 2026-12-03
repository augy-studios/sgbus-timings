// Ask by voice: Google Assistant's and Gemini's App Actions in the Android app
// (flutter/android/app/src/main/res/xml/shortcuts.xml, values/voice.xml), and the #find/ link
// they open, on the website (script.js's routeFromHash, js/voice.js). The app's half is
// flutter/test/voice_actions_test.dart.
//
//   node scripts/voice-actions-test.cjs
//
// Needs Playwright as scripts/trip-board-times-test.cjs does.
//
// What it checks:
//   1. shortcuts.xml: Open a feature, Find and Get me to, each opening the site's links in the
//      app, with a fallback for when nothing was said; every shortcut a feature is bound to, by
//      names that are in voice.xml, its id one of the site's # addresses.
//   2. The website: #find/84009 opens the stop, said digit by digit too; #find/bus 65 searches
//      65; a stop's name is searched as typed, opening the stop that matches.
//   3. No errors.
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

const ROOT = path.resolve(__dirname, '..');
const SITE = path.join(ROOT, 'main-site');
const RES = path.join(ROOT, 'flutter/android/app/src/main/res');
const ORIGIN = 'https://sgbus.test';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };

let failures = 0;
function ok(name, cond, extra = '') {
  console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${extra && !cond ? ` :: ${extra}` : ''}`);
  if (!cond) failures++;
}

// ---- 1. shortcuts.xml ----
{
  const xml = fs.readFileSync(path.join(RES, 'xml/shortcuts.xml'), 'utf8');
  const voice = fs.readFileSync(path.join(RES, 'values/voice.xml'), 'utf8');
  const capabilities = [...xml.matchAll(/<capability android:name="([^"]+)"([^>]*)>([\s\S]*?)<\/capability>/g)].map((m) => ({ name: m[1], attrs: m[2], body: m[3] }));
  const names = capabilities.map((c) => c.name);
  ok('1. Open a feature, Find and Get me to', ['actions.intent.OPEN_APP_FEATURE', 'actions.intent.GET_THING', 'custom.actions.intent.GET_ME_TO'].every((n) => names.includes(n)), names.join());
  const templates = [...xml.matchAll(/<url-template android:value="([^"]+)"/g)].map((m) => m[1]);
  ok('1. every one opens the site in the app', templates.length === 3 && templates.every((t) => t.startsWith('https://sgbus.uwuapps.org/')) && capabilities.every((c) => c.body.includes('android:targetClass="org.uwuapps.sgbus.MainActivity"')), templates.join(' '));
  ok('1. Find searches what was said (#find/), Get me to opens Navigate (?text=)', templates.includes('https://sgbus.uwuapps.org/#find/{name}') && templates.includes('https://sgbus.uwuapps.org/{?text}'));
  const fallback = (c) => [...c.body.matchAll(/<intent\b[\s\S]*?(?:\/>|<\/intent>)/g)].some((m) => !/android:required="true"/.test(m[0]) && /android:data="https:\/\/sgbus\.uwuapps\.org\//.test(m[0]));
  ok('1. Find and Get me to have a fallback for when nothing was said', fallback(capabilities.find((c) => c.name.endsWith('GET_THING'))) && fallback(capabilities.find((c) => c.name.endsWith('GET_ME_TO'))));
  const arrays = new Set([...voice.matchAll(/<string-array name="([^"]+)"/g)].map((m) => m[1]));
  const used = [...xml.matchAll(/@array\/([\w]+)/g)].map((m) => m[1]);
  ok('1. every name list is in voice.xml', used.length >= 5 && used.every((a) => arrays.has(a)), used.filter((a) => !arrays.has(a)).join());
  const patterns = [...voice.match(/<string-array name="voice_get_me_to"[\s\S]*?<\/string-array>/)[0].matchAll(/<item>([^<]+)<\/item>/g)].map((m) => m[1]);
  ok('1. Get me to\'s patterns each say where ($place)', patterns.length >= 3 && patterns.every((p) => p.includes('$place')) && /android:name="place"/.test(xml), patterns.join(' | '));
  const bound = [...xml.matchAll(/<shortcut android:shortcutId="(\w+)"[\s\S]*?<\/shortcut>/g)].map((m) => ({ id: m[1], feature: m[0].includes('actions.intent.OPEN_APP_FEATURE') }));
  const script = fs.readFileSync(path.join(SITE, 'script.js'), 'utf8');
  ok('1. every shortcut is a feature, its id one of the site\'s # addresses', bound.length === 4 && bound.every((b) => b.feature && script.includes(`hash === '${b.id}'`)), JSON.stringify(bound));
}

(async () => {
  const browser = await playwright.chromium.launch({ headless: true, ...(process.env.CHROME && { executablePath: process.env.CHROME }) });
  const errors = [];
  const STOPS = [{ c: '84009', n: 'Bedok Int', r: 'Bedok Nth Dr', la: 1.3247, lo: 103.9554 }, { c: '01012', n: 'Hotel Grand Pacific', r: 'Victoria St', la: 1.2969, lo: 103.8525 }];

  async function open(hash) {
    const context = await browser.newContext({ viewport: { width: 400, height: 860 }, serviceWorkers: 'block' });
    await context.addInitScript(() => {
      if (!sessionStorage.getItem('seeded')) {
        sessionStorage.setItem('seeded', '1');
        for (const [k, v] of Object.entries({ sgbus_gta6_offer: '1', sgbus_ikea_offer: '1', sgbus_share_tip: '1', sgbus_tour: 'done', sgbus_hold_hint: '1',
          sgbus_tours: JSON.stringify(['glance', 'timings', 'favs', 'nav', 'alerts', 'trips', 'places', 'explorer']) })) localStorage.setItem(k, v);
      }
    });
    await context.route(`${ORIGIN}/**`, async (route) => {
      const url = new URL(route.request().url());
      if (url.pathname === '/api/bus-stops') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(STOPS) });
      if (url.pathname.startsWith('/api/')) return route.fulfill({ status: 404, contentType: 'application/json', body: '{}' });
      const file = path.join(SITE, url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname));
      if (!file.startsWith(SITE) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return route.fulfill({ status: 404, body: '' });
      return route.fulfill({ status: 200, contentType: TYPES[path.extname(file)] || 'application/octet-stream', body: fs.readFileSync(file) });
    });
    await context.route(/^(?!https:\/\/sgbus\.test\/)/, (route) => route.fulfill({ status: 404, body: '' }));
    const page = await context.newPage();
    page.on('pageerror', (e) => errors.push(String(e.message)));
    await page.goto(`${ORIGIN}/#${hash}`);
    await page.waitForFunction(() => window.Voice && window.MainScreen && document.readyState === 'complete');
    await page.waitForTimeout(800);
    return { context, page };
  }

  for (const [hash, want, name] of [
    ['find/84009', '84009', 'a stop\'s code opens it'],
    ['find/8%204%200%200%209', '84009', 'said digit by digit, the same'],
    ['find/stop%2084009', '84009', '"stop" left out'],
  ]) {
    const { context, page } = await open(hash);
    const r = await page.evaluate(() => ({ q: document.getElementById('q').value, opened: typeof current === 'undefined' ? null : current?.code }));
    ok(`2. ${name}`, r.q === '84009' && r.opened === want, JSON.stringify(r));
    await context.close();
  }
  {
    const { context, page } = await open('find/bus%2065');
    ok('2. "bus 65" searches 65', await page.evaluate(() => document.getElementById('q').value) === '65');
    await context.close();
  }
  {
    const { context, page } = await open('find/Bedok%20Int');
    const r = await page.evaluate(() => ({ opened: typeof current === 'undefined' ? null : current?.code, timings: !document.getElementById('q').closest('[hidden]') }));
    ok('2. a stop\'s name searched as typed: its stop opens, on Bus Timings', r.opened === '84009' && r.timings, JSON.stringify(r));
    await context.close();
  }

  ok('3. no errors', errors.length === 0, errors.join(' | '));
  await browser.close();
  console.log(failures ? `${failures} failed` : 'All passed');
  process.exit(failures ? 1 : 0);
})();
