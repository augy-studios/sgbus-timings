// Service alerts' Buses filter and Bus alerts setting (js/alerts.js; docs/alerts-buses-spec.md).
//
//   node scripts/alerts-buses-test.cjs
//
// Needs Playwright as scripts/bus-times-test.cjs does (PLAYWRIGHT=, CHROME= the same). No server:
// the page is served from main-site/ by Playwright itself, with /api/* answered from below.
//
// What it checks:
//   1. The tabs, in order: All, Trains, Buses, Station lifts, Roads, Newsfeed, Notifications.
//   2. Trains shows the train message and not the bus one; a message like "Free regular bus
//      services ... MRT stations" stays a train message.
//   3. Buses shows the bus message, and the blocking incident but not the other one.
//   4. All shows the bus message once, and the incidents only under Roads.
//   5. A tab id of buses is kept in storage.
//   6. The Notifications tab has the Bus alerts row (Off, All updates) after Train alerts, and
//      the traffic row's new name.
//   7. Turning Bus alerts on sends buses: 'all' and split: true in the PUT, and says so in the note.
//   8. A choice stored before buses gets the default (all if trains weren't off, else off).
//   9. No errors on the page.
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
const BUS_MSG = '16/12/2026 10:06-Bus services 170 and 170X have been diverted from Woodlands Road. 4 bus stops skipped: BS 46021, BS 46031, BS 46041, BS 46051.';
const TRAIN_MSG = '16/12/2026 10:10-Free regular bus services are available between Bedok and Tanah Merah MRT stations.';
const SERVICE_ALERTS = {
  train: { Status: 1, AffectedSegments: [], Message: [{ Content: BUS_MSG, CreatedDate: '2026-12-16 10:06:00' }, { Content: TRAIN_MSG, CreatedDate: '2026-12-16 10:10:00' }] },
  traffic: [
    { type: 'Accident', message: '16/12(10:00)Accident on PIE (towards Tuas) after Bukit Timah Expressway.' },
    { type: 'Road Works', message: '16/12(09:00)Road works on Clementi Ave 6 (towards Clementi Road).' },
  ],
  lifts: [],
};
let fails = 0;
const ok = (name, cond, extra = '') => { console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${extra && !cond ? ` :: ${extra}` : ''}`); if (!cond) fails++; };

(async () => {
  const browser = await playwright.chromium.launch({ headless: true, ...(process.env.CHROME && { executablePath: process.env.CHROME }) });
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
  // What each page load starts from; a test sets window.name to say which choice is stored.
  await context.addInitScript(() => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.clear();
    const set = (k, v) => localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v));
    set('sgbus_first_run', 'done'); set('sgbus_first_run_again', '1'); set('sgbus_setup', 'done');
    set('sgbus_tour', 'done');
    set('sgbus_tours', ['glance', 'timings', 'favs', 'nav', 'alerts', 'trips', 'places', 'explorer']);
    set('sgbus_start', 'timings');
    set('sgbus_gta6_offer', '1'); set('sgbus_ikea_offer', '1'); set('sgbus_share_tip', '1');
    const stored = new URLSearchParams(location.search).get('stored');
    if (stored) set('sgbus.alertModes', JSON.parse(stored));
  });
  // Headless Chromium has no push service: the page gets a stand-in subscription.
  await context.addInitScript(() => {
    const reg = { pushManager: { getSubscription: async () => null, subscribe: async () => ({ endpoint: 'https://push.test/abc', toJSON: () => ({ endpoint: 'https://push.test/abc', keys: { p256dh: 'x', auth: 'y' } }) }) } };
    try { Object.defineProperty(Notification, 'permission', { get: () => 'granted' }); } catch {}
    try { Object.defineProperty(navigator.serviceWorker, 'ready', { get: () => Promise.resolve(reg) }); } catch {}
  });
  const puts = [];
  await context.route(`${ORIGIN}/**`, async (route) => {
    const url = new URL(route.request().url());
    const json = (body) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    if (url.pathname === '/api/service-alerts') return json({ ...SERVICE_ALERTS, fetchedAt: Date.now() });
    if (url.pathname === '/api/notices') return json({ at: Date.now(), items: [] });
    if (url.pathname === '/api/push/vapid-key') return json({ publicKey: 'BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U' });
    if (url.pathname.startsWith('/api/push/devices/')) {
      if (route.request().method() === 'PUT') puts.push(JSON.parse(route.request().postData() || '{}'));
      return json({ ok: true });
    }
    if (url.pathname.startsWith('/api/')) return route.fulfill({ status: 404, contentType: 'application/json', body: '{}' });
    const file = path.join(SITE, url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname));
    if (!file.startsWith(SITE) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return route.fulfill({ status: 404, body: '' });
    return route.fulfill({ status: 200, contentType: TYPES[path.extname(file)] || 'application/octet-stream', body: fs.readFileSync(file) });
  });
  await context.route(/^(?!https:\/\/sgbus\.test\/)/, (route) => route.fulfill({ status: 404, body: '' }));

  const errors = [];
  const open = async (query = '') => {
    const page = await context.newPage();
    page.on('pageerror', (e) => errors.push(String(e.message)));
    await page.goto(`${ORIGIN}/${query}`);
    await page.waitForFunction(() => window.MainScreen && window.Alerts && document.documentElement.hasAttribute('data-view'));
    await page.evaluate(() => document.querySelectorAll('.modal-backdrop:not(.hidden):not(.docked)').forEach((m) => window.closeModal?.(m.id)));
    return page;
  };
  // The visible text of the alert parts, for the tab on show.
  const shown = (page) => page.evaluate(() => [...document.querySelectorAll('#alertsBody [data-alerts-part]')].filter((p) => !p.hidden).map((p) => p.textContent).join('\n'));
  const tab = async (page, id) => { await page.click(`#alertsTabs [data-alerts-tab="${id}"]`); await page.waitForTimeout(50); };
  const count = (text, sub) => text.split(sub).length - 1;

  // ---------- 1 to 5. the filters ----------
  let page = await open();
  await page.evaluate(() => window.Alerts.open());
  await page.waitForSelector('#alertsBody [data-alerts-part="buses"]', { state: 'attached', timeout: 15000 });
  const tabs = await page.evaluate(() => [...document.querySelectorAll('#alertsTabs [data-alerts-tab]')].map((b) => b.dataset.alertsTab));
  ok('1. the tabs, in order', tabs.join() === 'all,trains,buses,lifts,roads,newsfeed,notifications', tabs.join());
  ok('1. Buses has the bus icon', await page.evaluate(() => !!document.querySelector('#alertsTabs [data-alerts-tab="buses"] svg')));

  await tab(page, 'trains');
  let text = await shown(page);
  ok('2. Trains shows the train message', text.includes('Tanah Merah MRT'));
  ok('2. and not the bus one', !text.includes('Woodlands Road'));

  await tab(page, 'buses');
  text = await shown(page);
  ok('3. Buses shows the bus message', text.includes('Woodlands Road'));
  ok('3. and not the train one', !text.includes('Tanah Merah MRT'));
  ok('3. with the blocking part\'s heading', text.includes('Incidents that can stop or reroute a bus'));
  ok('3. and the accident', text.includes('Accident on PIE'));
  ok('3. but not the road works', !text.includes('Road works on Clementi'));
  ok('3. the tab is kept', await page.evaluate(() => localStorage.getItem('sgbus.alertsTab')) === 'buses');

  await tab(page, 'all');
  text = await shown(page);
  ok('4. All shows the bus message once', count(text, 'Woodlands Road') === 1, String(count(text, 'Woodlands Road')));
  ok('4. the accident once, under Roads', count(text, 'Accident on PIE') === 1, String(count(text, 'Accident on PIE')));
  ok('4. without the blocking part', !text.includes('Incidents that can stop or reroute a bus'));
  await page.close();

  page = await open();
  await page.evaluate(() => localStorage.setItem('sgbus.alertsTab', 'buses'));
  await page.reload();
  await page.waitForFunction(() => window.Alerts);
  await page.evaluate(() => window.Alerts.open());
  await page.waitForSelector('#alertsBody [data-alerts-part="buses"]', { state: 'attached', timeout: 15000 });
  ok('5. a stored buses tab opens on it', await page.evaluate(() => document.querySelector('#alertsTabs [data-alerts-tab="buses"]').classList.contains('active')));

  // ---------- 6. the Notifications tab ----------
  await tab(page, 'notifications');
  const kinds = await page.evaluate(() => [...document.querySelectorAll('#alertModes [data-alert-kind]')].map((e) => e.dataset.alertKind));
  ok('6. the rows, in order', kinds.join() === 'train,buses,traffic,newsfeed,lifts', kinds.join());
  const busModes = await page.evaluate(() => [...document.querySelectorAll('[data-alert-kind="buses"] [data-alert-mode]')].map((b) => b.dataset.alertMode));
  ok('6. Bus alerts: Off, All updates', busModes.join() === 'off,all', busModes.join());
  ok('6. the traffic row is called Traffic alerts', (await page.textContent('#alertTrafficLabel')).trim() === 'Traffic alerts');

  // ---------- 7. turning it on ----------
  await page.click('[data-alert-kind="buses"] [data-alert-mode="all"]');
  await page.waitForFunction(() => document.querySelector('[data-alert-kind="buses"] [data-alert-mode="all"]').classList.contains('active'));
  await page.waitForTimeout(300);
  const put = puts[puts.length - 1];
  ok('7. the PUT was sent', !!put);
  ok('7. with buses: all', put?.buses === 'all', JSON.stringify(put));
  ok('7. and split: true', put?.split === true);
  ok('7. the note says so', (await page.textContent('#alertsNote')).includes('every bus diversion and skipped stop'));
  ok('7. the choice is kept', await page.evaluate(() => JSON.parse(localStorage.getItem('sgbus.alertModes')).buses) === 'all');
  await page.close();

  // ---------- 8. a choice from before buses ----------
  page = await open(`?stored=${encodeURIComponent(JSON.stringify({ train: 'disruptions', traffic: 'off', newsfeed: 'off', lifts: 'off' }))}`);
  await page.evaluate(() => window.Alerts.open());
  await page.click('#alertsTabs [data-alerts-tab="notifications"]');
  ok('8. trains on, no buses stored: Bus alerts is All updates', await page.evaluate(() => document.querySelector('[data-alert-kind="buses"] [data-alert-mode="all"]').classList.contains('active')));
  await page.close();
  page = await open(`?stored=${encodeURIComponent(JSON.stringify({ train: 'off', traffic: 'all', newsfeed: 'off', lifts: 'off' }))}`);
  await page.evaluate(() => window.Alerts.open());
  await page.click('#alertsTabs [data-alerts-tab="notifications"]');
  ok('8. trains off, no buses stored: Bus alerts is Off', await page.evaluate(() => document.querySelector('[data-alert-kind="buses"] [data-alert-mode="off"]').classList.contains('active')));
  await page.close();

  ok('9. no errors on the page', errors.length === 0, errors.join(' | '));
  await browser.close();
  console.log(fails ? `${fails} FAILED` : 'All passed');
  process.exit(fails ? 1 : 0);
})();
