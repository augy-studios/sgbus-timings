// Stop and station search in other languages (js/station-search.js, script.js's matchStops and
// renderAcList, js/nav.js's places): a station is found by its Chinese or Tamil name, its pinyin
// or its Tamil in Latin letters, and so are the stops named after it ("Bedok Stn Exit B"), the
// app's language first, and the station's name shown in that language with the English beside it.
//
//   node scripts/search-multilingual-test.cjs
//
// Needs Playwright as scripts/bus-times-test.cjs does (PLAYWRIGHT=, CHROME= the same). No server:
// the page is served from main-site/ by Playwright itself, with /api/* answered from below, and
// the real data/rail-stations.json.
//
// What it checks, in each of the four languages:
//   1. 勿洛 finds Bedok: its train-times row and the stops named after it (Stn, Int), and Bedok
//      North's (勿洛北), none of the stops that aren't ("Opp Bedok Mall").
//   2. wuluo and wu luo (pinyin), பிடோக் (Tamil), pitok, bitok and pidok (Tamil in Latin
//      letters, spelt two ways) find it too; Bedok in English still finds its stops as before.
//   3. Ranking: a stop found through a station's name in the app's language lists above one
//      found only by its English name, and below it in English.
//   4. Display: in Chinese the row says "勿洛地铁站 / Bedok" (the MRT as 地铁), in Tamil
//      "பிடோக் / Bedok MRT station", with the name in a
//      lang="zh" or lang="ta" span; a stop found through the station has it as a hint; in
//      English and Malay, the English name alone, with no lang spans.
//   5. Navigate's places (from /api/places) show a station's name the same way.
//   6. A few letters of pinyin don't hijack an English search that found stops of its own.
//   7. No errors on the page.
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
        return json([
          { kind: 'station', label: 'Bedok station', sub: 'EW5', code: 'EW5', lat: 1.324, lng: 103.93, zh: '勿洛', ta: 'பிடோக்' },
          { kind: 'stop', label: 'Bedok Stn Exit B', sub: 'Bus stop 84041 · New Upp Changi Rd', code: '84041', lat: 1.3201, lng: 103.9301, zh: '勿洛', ta: 'பிடோக்' },
        ]);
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
    return { page, context };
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
      html: document.querySelector('#acList').innerHTML,
    }));
  }

  const BEDOK_NAMED = ['84009', '84031', '84041', '84111'];
  const sameSet = (a, b) => a.length === b.length && b.every((x) => a.includes(x));

  for (const lang of ['en', 'ms', 'zh-SG', 'ta']) {
    const { page, context } = await open(lang);
    const tag = `[${lang}]`;
    const local = lang === 'zh-SG' ? 'zh' : lang === 'ta' ? 'ta' : '';

    // 1 and 2. Every way of typing Bedok.
    for (const q of ['勿洛', 'wuluo', 'wu luo', 'பிடோக்', 'pitok', 'bitok', 'pidok']) {
      const r = await search(page, q);
      ok(`${tag} ${q}: the stops named after Bedok and Bedok North stations, and no others`, sameSet(r.codes, BEDOK_NAMED), r.codes.join());
      ok(`${tag} ${q}: Bedok's train times are offered`, r.trains.some((t) => /Bedok/.test(t)), r.trains.join());
    }
    ok(`${tag} Bedok in English still finds its stops`, (await search(page, 'bedok')).codes.includes('84349'));

    // 4. Display: in Chinese or Tamil, that language's name first, marked, with the English
    // beside it; in English and Malay the English name alone.
    const r = await search(page, '勿洛');
    const named = lang === 'zh-SG' ? ['zh', '勿洛'] : lang === 'ta' ? ['ta', 'பிடோக்'] : null;
    const row = lang === 'zh-SG' ? '<span lang="zh">勿洛地铁站</span> / Bedok' : `<span lang="ta">பிடோக்</span> / Bedok MRT station`;
    if (named) {
      ok(`${tag} the station row says ${row.replace(/<[^>]+>/g, '')}, marked lang="${named[0]}"`, r.trains.some((t) => t.includes(row)), r.trains.join());
      if (lang === 'zh-SG') ok(`${tag} no 列车 and no "MRT station" in Chinese`, r.trains.every((t) => !t.includes('列车') && !t.includes('MRT station')), r.trains.join());
      ok(`${tag} a stop found through it has the name as a hint, marked`, r.stopHtml.every((h) => h.includes(`<span lang="${named[0]}">${named[1]}`)), r.stopHtml.join('\n'));
    } else {
      ok(`${tag} the station row is the English name alone`, r.trains.every((t) => /Bedok( North)? MRT station/.test(t) && !/lang=/.test(t)), r.trains.join());
      ok(`${tag} no lang spans, no hint`, !/lang="(zh|ta)"/.test(r.html), r.html);
    }

    // 3. Ranking. "bishan" is Bishan in English and, spelt out, in pinyin (碧山, bi shan): "Bishan
    // Int" is named after the station, "Blk 1" (on Bishan St 11) only matches by its road. In Chinese
    // the first ranks above; in English "Blk 1" keeps the lead it has by order.
    const b = await search(page, 'bishan');
    // (Bishan is பீஷான், "pisan", which "bishan" also spells in Tamil letters, so in Tamil too.)
    if (local === 'zh' || local === 'ta') ok(`${tag} ranking: a stop through the station's name in this language first`, b.codes[0] === '53009' && b.codes.includes('53001'), b.codes.join());
    else ok(`${tag} ranking: English-name matches keep their order`, b.codes[0] === '53001' && b.codes.includes('53009'), b.codes.join());
    // Tamil: jurong kizhakku, "jurong" typed. Through the station in Tamil first.
    const j = await search(page, 'jurong');
    if (local === 'ta') ok(`${tag} ranking: a stop through the station's Tamil name first`, j.codes[0] === '28009' && j.codes.includes('28001'), j.codes.join());
    else ok(`${tag} ranking: English-name matches keep their order (jurong)`, j.codes[0] === '28001' && j.codes.includes('28009'), j.codes.join());

    // 6. A few letters of someone's pinyin don't take over an English search that found stops.
    const tam = await search(page, 'tampines');
    ok(`${tag} tampines: stops of its own, no Chinese rows`, tam.codes.includes('75009') && !tam.trains.some((x) => /lang="zh"/.test(x)), tam.html);

    // 5. Navigate's places.
    await page.evaluate(() => { location.hash = '#nav'; });
    await page.waitForSelector('#navFrom', { state: 'visible', timeout: 15000 });
    await page.fill('#navFrom', '勿洛');
    await page.waitForSelector('#navFromAc [data-place]', { timeout: 15000 });
    const nav = await page.evaluate(() => [...document.querySelectorAll('#navFromAc [data-place]')].map((e) => e.innerHTML));
    if (local === 'zh') {
      ok(`${tag} Navigate: 勿洛地铁站 / Bedok, marked`, /<span lang="zh">勿洛地铁站<\/span> \/ Bedok</.test(nav[0]), nav[0]);
      ok(`${tag} Navigate: the stop has the hint`, /<span lang="zh">勿洛<\/span>/.test(nav[1]), nav[1]);
    } else if (local === 'ta') {
      ok(`${tag} Navigate: பிடோக் / Bedok station, marked`, /<span lang="ta">பிடோக்<\/span> \/ Bedok station/.test(nav[0]), nav[0]);
    } else {
      ok(`${tag} Navigate: English only`, nav.every((h) => !/lang=/.test(h)) && /Bedok station/.test(nav[0]), nav.join());
    }
    await context.close();
  }

  ok('7. no errors on the page', errors.length === 0, errors.join(' | '));
  await browser.close();
  console.log(fails ? `${fails} FAILED` : 'All passed');
  process.exit(fails ? 1 : 0);
})();
