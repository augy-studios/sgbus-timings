// A search that finds nothing shows what was probably meant instead (docs/search-typos-spec.md), on
// the page: js/spelling.js for English and Malay, StationSearch.bySound for Chinese, and matchStops,
// renderAcList, js/nav.js's places and js/reminders.js's stop picker around them.
//
//   node scripts/search-typos-test.cjs
//
// Needs Playwright as scripts/bus-times-test.cjs does (PLAYWRIGHT=, CHROME= the same). No server: the
// page is served from main-site/ by Playwright itself, with /api/* answered from below.
//
// What it checks: the line saying so comes first, in the app's language, with the stops and train
// times of what was meant; nothing's said when the search found something, or for nonsense; a campus
// shuttle's stop isn't "corrected"; Enter lists the stops, even one, rather than opening it; a screen
// reader hears the line; Navigate's boxes do
// the same with /api/places' `fixed`, and offline on their own; a routine's stop picker too; and no
// errors on the page.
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
const STOPS = [
  { c: '84009', n: 'Bedok Int', r: 'Bedok Central', la: 1.3240, lo: 103.9300 },
  { c: '84031', n: 'Bedok Stn Exit A', r: 'New Upp Changi Rd', la: 1.3200, lo: 103.9300 },
  { c: '84041', n: 'Bedok Stn Exit B', r: 'New Upp Changi Rd', la: 1.3201, lo: 103.9301 },
  { c: '84349', n: 'Opp Bedok Mall', r: 'Bedok North Ave 4', la: 1.3250, lo: 103.9290 },
  { c: '84111', n: 'Bedok North Stn', r: 'Bedok North St 3', la: 1.3350, lo: 103.9180 },
  { c: '75009', n: 'Tampines Int', r: 'Tampines Central', la: 1.3540, lo: 103.9450 },
  // Bishan: a stop found by its English road only, listed before the one named after the station.
  { c: '53001', n: 'Blk 1', r: 'Bishan St 11', la: 1.3500, lo: 103.8480 },
  { c: '53009', n: 'Bishan Int', r: 'Bishan Rd', la: 1.3510, lo: 103.8490 },
  // Jurong East, the same, for Tamil (ஜூரோங் கிழக்கு, "jurong kizhakku").
  { c: '28001', n: 'Blk 2', r: 'Jurong East St 13', la: 1.3330, lo: 103.7420 },
  { c: '28009', n: 'Jurong East Int', r: 'Jurong Gateway Rd', la: 1.3340, lo: 103.7430 },
];
let fails = 0;
const ok = (name, cond, extra = '') => { console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${extra && !cond ? ` :: ${extra}` : ''}`); if (!cond) fails++; };

(async () => {
  const browser = await playwright.chromium.launch({ headless: true, ...(process.env.CHROME && { executablePath: process.env.CHROME }) });
  const errors = [];

  async function open(lang) {
    let online = true;
    let slow = 0; // ms before /api/places answers
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
    await context.addInitScript((l) => {
      if (sessionStorage.getItem('seeded')) return;
      sessionStorage.setItem('seeded', '1');
      localStorage.clear();
      const set = (k, v) => localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v));
      set('sgbus_first_run', 'done'); set('sgbus_first_run_again', '1'); set('sgbus_setup', 'done');
      set('sgbus_tour', 'done');
      set('sgbus_tours', ['glance', 'timings', 'favs', 'nav', 'alerts', 'trips', 'places', 'explorer']);
      set('sgbus_start', 'timings');
      set('sgbus_gta6_offer', '1'); set('sgbus_ikea_offer', '1'); set('sgbus_share_tip', '1');
      set('sgbus_lang', l);
    }, lang);
    await context.route(`${ORIGIN}/**`, async (route) => {
      const url = new URL(route.request().url());
      const json = (body) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
      if (url.pathname === '/api/bus-stops') return json(STOPS);
      if (url.pathname === '/api/places') {
        if (!online) return route.abort();
        if (slow) await new Promise((r) => setTimeout(r, slow));
        const fixed = url.searchParams.get('q') === 'bedok' || url.searchParams.get('fix') !== '1' ? {} : { fixed: 'Bedok' };
        return json([{ kind: 'station', label: 'Bedok station', sub: 'EW5', code: 'EW5', lat: 1.324, lng: 103.93, zh: '勿洛', ta: 'பிடோக்', ...fixed }]);
      }
      if (url.pathname === '/api/bus-arrivals') return json({ busStopCode: url.searchParams.get('stop') || '', services: [] });
      if (url.pathname === '/api/service-alerts') return json({ train: { Status: 1, AffectedSegments: [], Message: [] }, traffic: [], lifts: [], fetchedAt: Date.now() });
      if (url.pathname === '/api/notices') return json({ at: Date.now(), items: [] });
      if (url.pathname.startsWith('/api/')) return route.fulfill({ status: 404, contentType: 'application/json', body: '{}' });
      const file = path.join(SITE, url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname));
      if (!file.startsWith(SITE) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return route.fulfill({ status: 404, body: '' });
      return route.fulfill({ status: 200, contentType: TYPES[path.extname(file)] || 'application/octet-stream', body: fs.readFileSync(file) });
    });
    await context.route(/^(?!https:\/\/sgbus\.test\/)/, (route) => route.fulfill({ status: 404, body: '' }));
    const page = await context.newPage();
    page.on('pageerror', (e) => errors.push(String(e.message)));
    await page.goto(`${ORIGIN}/`);
    await page.waitForFunction(() => window.MainScreen && document.documentElement.hasAttribute('data-view') && window.StationSearch);
    await page.evaluate(() => document.querySelectorAll('.modal-backdrop:not(.hidden):not(.docked)').forEach((m) => window.closeModal?.(m.id)));
    await page.click('#timingsBtn').catch(() => {});
    await page.waitForSelector('#q', { state: 'visible' });
    await page.waitForFunction(() => StationSearch.all() && StationSearch.all().length > 100);
    // The stop list is fetched with the first search box; give it a moment.
    await page.focus('#q');
    return { page, context, offline: () => { online = false; }, slowly: (ms) => { slow = ms; } };
  }

  // What the list for a search holds: the stop codes in order, the station rows' HTML, and the lot.
  async function search(page, text) {
    await page.fill('#q', '');
    await page.fill('#q', text);
    await page.waitForFunction(() => !document.querySelector('#acList').hidden);
    return page.evaluate(() => ({
      codes: [...document.querySelectorAll('#acList [data-code]')].map((e) => e.dataset.code),
      trains: [...document.querySelectorAll('#acList .acTrains')].map((e) => e.innerHTML),
      stopHtml: [...document.querySelectorAll('#acList [data-code]')].map((e) => e.innerHTML),
      first: document.querySelector('#acList > :not(.acTop)')?.className || '',
      note: document.querySelector('#acList .acNote')?.textContent || '',
    }));
  }

  const NOTE = {
    en: (a, b) => `Nothing for “${a}”. Showing “${b}”.`,
    ms: (a, b) => `Tiada hasil untuk “${a}”. Menunjukkan “${b}”.`,
    'zh-SG': (a, b) => `找不到“${a}”。显示“${b}”的结果。`,
    ta: (a, b) => `“${a}” க்கு எதுவும் இல்லை. “${b}” காட்டப்படுகிறது.`,
  };
  for (const lang of ['en', 'ms', 'zh-SG', 'ta']) {
    const { page, context } = await open(lang);
    const tag = `[${lang}]`;
    const en = await search(page, 'bedko');
    ok(`${tag} bedko: Bedok's stops, under the line saying so`, en.first === 'acNote acFixed' && en.note === NOTE[lang]('bedko', 'Bedok') && en.codes.includes('84009'), JSON.stringify(en));
    const zh = await search(page, '欲狼');
    ok(`${tag} 欲狼: Jurong East's stops and train times, under 裕廊`, zh.first === 'acNote acFixed' && zh.note === NOTE[lang]('欲狼', '裕廊') && zh.codes.includes('28009') && zh.trains.some((t) => /Jurong East/.test(t)), JSON.stringify(zh));
    for (const q of ['bedok', '勿洛', 'tampin']) ok(`${tag} ${q}: nothing said, as it found stops`, !(await search(page, q)).note.includes(`“${q}”`));
    await context.close();
  }

  const { page, context, offline, slowly } = await open('en');
  const spoken = (list) => page.evaluate((id) => document.querySelector(`#${id} + .sr`).textContent, list);
  await search(page, 'bedok');
  const plain = await spoken('acList');
  await search(page, 'bedko');
  await page.waitForTimeout(50);
  ok('a screen reader hears the line, then how many', (await spoken('acList')) === `${NOTE.en('bedko', 'Bedok')} ${plain}` && /^\d+ suggestions$/.test(plain), `${plain} / ${await spoken('acList')}`);
  await page.fill('#q', 'asdfgh');
  await page.waitForTimeout(150);
  ok('nonsense: no list at all', await page.evaluate(() => document.querySelector('#acList').hidden));
  // PGP is a campus shuttle's stop (data/campus): never a misspelling of something else.
  await page.evaluate(() => Campus.load());
  const pgp = await search(page, 'pgp');
  ok('PGP: the shuttle stop, uncorrected', !pgp.note, JSON.stringify(pgp));
  await page.fill('#q', 'tampnies');
  await page.press('#q', 'Enter');
  await page.waitForFunction(() => /Tampines/.test(document.querySelector('#stopListTitle')?.textContent || '') , null, { timeout: 5000 }).catch(() => {});
  ok('Enter on a misspelt stop: its one stop is listed, not opened', (await page.textContent('#stopListTitle')) === NOTE.en('tampnies', 'Tampines') && !(await page.evaluate(() => Recents.syncList().some((r) => r.code === '75009'))), await page.textContent('#stopListTitle'));
  await page.evaluate(() => { document.querySelectorAll('.modal-backdrop:not(.hidden):not(.docked)').forEach((m) => window.closeModal?.(m.id)); });
  await page.fill('#q', 'bedko');
  await page.press('#q', 'Enter');
  await page.waitForFunction(() => /bedko/.test(document.querySelector('#stopListTitle')?.textContent || ''), null, { timeout: 5000 }).catch(() => {});
  ok('Enter on one with several: they are listed to pick from', (await page.textContent('#stopListTitle')) === NOTE.en('bedko', 'Bedok'), await page.textContent('#stopListTitle'));
  await page.evaluate(() => { document.querySelectorAll('.modal-backdrop:not(.hidden):not(.docked)').forEach((m) => window.closeModal?.(m.id)); });

  // A routine's stop picker: the same search (js/reminders.js).
  ok('a routine’s stop picker says so too', await page.evaluate(() => {
    const { stops, note } = matchStops('tampnies');
    return stops[0]?.code === '75009' && /Showing “Tampines”/.test(note);
  }));

  await page.evaluate(() => { location.hash = '#nav'; });
  await page.waitForSelector('#navFrom', { state: 'visible', timeout: 15000 });
  const nav = async (text) => {
    await page.fill('#navFrom', '');
    await page.fill('#navFrom', text);
    await page.waitForSelector('#navFromAc [data-place]', { timeout: 15000 });
    return page.evaluate(() => ({ note: document.querySelector('#navFromAc .acNote')?.textContent || '', labels: [...document.querySelectorAll('#navFromAc [data-place]')].map((e) => e.textContent.trim()) }));
  };
  const n1 = await nav('bedko');
  ok('Navigate: the line from /api/places’ `fixed`', n1.note === NOTE.en('bedko', 'Bedok') && /Bedok station/.test(n1.labels[0]), JSON.stringify(n1));
  const n2 = await nav('bedok');
  ok('Navigate: no line when it was found as typed', n2.note === '', JSON.stringify(n2));
  slowly(400);
  await page.fill('#navFrom', '');
  const asked = page.waitForRequest((r) => /api\/places\?q=bedko&/.test(r.url()));
  await page.fill('#navFrom', 'bedko');
  await asked;
  // More typed until after the answer: each key puts the next search off.
  for (const more of [' ', 'm', 'r', 't', ' ', 's', 't', 'n']) { await page.type('#navFrom', more); await page.waitForTimeout(90); if (await page.$('#navFromAc .acNote')) break; }
  const late = await page.textContent('#navFromAc .acNote').catch(() => '');
  ok('Navigate: the line names what was searched for, not what’s been typed since', late === NOTE.en('bedko', 'Bedok') && (await page.inputValue('#navFrom')) !== 'bedko', late);
  slowly(0);
  await page.waitForTimeout(500);
  offline();
  const n3 = await nav('tampnies');
  ok('Navigate, offline: Tampines, by itself', n3.note === NOTE.en('tampnies', 'Tampines') && /Tampines station/.test(n3.labels[0]), JSON.stringify(n3));
  const n4 = await nav('欲狼');
  ok('Navigate, offline: 欲狼 is Jurong East', n4.note === NOTE.en('欲狼', '裕廊') && /Jurong East station/.test(n4.labels[0]), JSON.stringify(n4));
  await context.close();

  ok('no errors on the page', errors.length === 0, errors.join(' | '));
  await browser.close();
  console.log(fails ? `${fails} FAILED` : 'All passed');
  process.exit(fails ? 1 : 0);
})();
