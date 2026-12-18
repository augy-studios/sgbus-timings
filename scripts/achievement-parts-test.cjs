// Achievements' feats open to what's done and what's left (bug report 864K), in Chrome under
// Playwright, from this checkout, in every language.
//
//   node scripts/achievement-parts-test.cjs
//
// Needs Playwright as scripts/achievements-words-test.cjs does (PLAYWRIGHT=, CHROME= the same).
// No server: the page is served from main-site/ by Playwright itself, and /api/* answers "not
// found". SHOTS=<dir> keeps a screenshot of each language's opened feats.
//
// What it checks, in en, ms, ta and zh-SG:
//   1. Every feat is a button, named by its feat and how far along it is, shut at first
//      (aria-expanded false), with its list hidden.
//   2. Tapped, Every line ridden lists all nine lines, those ridden ticked and the rest not,
//      each said so to a screen reader (Done / Not yet) and by their line labels (NS Line,
//      BP LRT); tapped again, it shuts.
//   3. Each bus set lists its five buses in that language ("Bus 12"), the ridden ones ticked.
//   4. First to last lists stops 01012 and 99189 with the code (and the stop's name once the
//      stops are known), Ends of the island its four stations by name, ticked from the rides.
//   5. A single thing (There and back again) says it isn't done and what it takes; done, that it
//      is. 100 rides says "16 of 100 rides".
//   6. A feat done another way (the wheel's Prestige) has every part ticked.
//   7. An opened feat stays open as the list redraws (a ride counted), and the toggle works by
//      keyboard (Enter).
//   8. Bug report 8RE5: with a set's Easter egg already found, a ride on the same bus again is
//      counted (twice), rides on the other buses count, and the last of the set does the feat.
//   9. No page errors.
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

let fails = 0;
const ok = (name, cond, extra = '') => { console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${extra ? ` :: ${extra}` : ''}`); if (!cond) fails++; };
const words = (lang) => JSON.parse(fs.readFileSync(path.join(SITE, 'i18n', `${lang}.json`), 'utf8'));
const fill = (t, v) => Object.entries(v || {}).reduce((s, [k, x]) => s.replace(`{${k}}`, x), t);

async function site(browser, lang) {
  const context = await browser.newContext({ viewport: { width: 354, height: 900 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
  await context.addInitScript((l) => {
    if (!sessionStorage.getItem('seeded')) {
      sessionStorage.setItem('seeded', '1');
      localStorage.clear();
      localStorage.setItem('sgbus_first_run', 'done'); localStorage.setItem('sgbus_first_run_again', '1'); localStorage.setItem('sgbus_setup', 'done');
      localStorage.setItem('sgbus_tour', 'done');
      localStorage.setItem('sgbus_tours', JSON.stringify(['glance', 'timings', 'favs', 'nav', 'alerts', 'trips', 'places', 'explorer']));
      localStorage.setItem('sgbus_retrofit', JSON.stringify({ at: 0, trips: 0, coins: 0, feats: [] }));
      localStorage.setItem('sgbus_lang', l);
    }
    Object.defineProperty(navigator, 'geolocation', { value: { watchPosition: () => 1, clearWatch: () => {}, getCurrentPosition: () => {} } });
  }, lang);
  await context.route(`${ORIGIN}/**`, async (route) => {
    const url = new URL(route.request().url());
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
  await page.waitForFunction(() => window.MainScreen && window.Eggs && window.RideCheck && window.simulateRide);
  return { context, page, errors };
}

(async () => {
  const browser = await playwright.chromium.launch({ headless: true, ...(process.env.CHROME && { executablePath: process.env.CHROME }) });
  if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });

  for (const lang of ['en', 'ms', 'ta', 'zh-SG']) {
    const w = words(lang);
    const done = w['achievements.done'];
    const notYet = w['achievements.notYet'];
    const { context, page, errors } = await site(browser, lang);
    // The EW and BP lines and bus 12 and 90, 16 rides in all; First to last's 01012 and the
    // island's end at Woodlands North and Changi Airport, as rides kept them.
    await page.evaluate(() => {
      for (let i = 0; i < 13; i++) simulateRide('EW');
      simulateRide('BP', '12', '90');
      localStorage.setItem('sgbus_feat_marks', JSON.stringify({ first: { '01012': 1 }, ends: { TE1: 1, CG2: 1 } }));
      localStorage.setItem('sgbus_stops_v3', JSON.stringify({ '01012': { n: 'Hotel Grand Pacific' } }));
      document.querySelectorAll('.modal-backdrop:not(.hidden)').forEach((m) => window.closeModal?.(m.id));
    });
    await page.click('#settingsBtn');
    await page.evaluate(() => { window.openSettingsGroup?.('achievements'); Eggs.renderAchievements(); });
    await page.waitForSelector('#achievementsList .achievement');

    const toggle = (id) => page.locator(`.achievementToggle[data-feat="${id}"]`);
    const panel = (id) => page.locator(`#achievementDetail-${id}`);
    const parts = (id) => page.evaluate((i) => [...document.querySelectorAll(`#achievementDetail-${i} li`)].map((li) => ({ text: li.textContent.replace(/\s+/g, ' ').trim(), done: li.classList.contains('done'), tick: li.querySelector('.achievementTick').getAttribute('aria-hidden') })), id);

    // 1
    const all = await page.evaluate(() => Eggs.progress().map((p) => p.id));
    const states = await page.evaluate(() => [...document.querySelectorAll('.achievementToggle')].map((b) => ({ tag: b.tagName, type: b.type, expanded: b.getAttribute('aria-expanded'), controls: b.getAttribute('aria-controls'), hidden: document.getElementById(b.getAttribute('aria-controls'))?.hidden, name: b.textContent.trim() })));
    ok(`${lang} 1. every feat is a button, shut, with its list hidden`, states.length === all.length && states.every((s) => s.tag === 'BUTTON' && s.type === 'button' && s.expanded === 'false' && s.hidden === true && s.name), JSON.stringify(states[0]));

    // 2
    await toggle('lines').click();
    ok(`${lang} 2. tapped, it opens`, (await toggle('lines').getAttribute('aria-expanded')) === 'true' && await panel('lines').isVisible());
    const lines = await parts('lines');
    ok(`${lang} 2. all nine lines`, lines.length === 9, String(lines.length));
    ok(`${lang} 2. EW and BP ticked, the rest not`, lines.filter((l) => l.done).length === 2 && lines.find((l) => /EW Line/.test(l.text))?.done && lines.find((l) => /BP LRT/.test(l.text))?.done && lines.find((l) => /NS Line/.test(l.text))?.done === false, JSON.stringify(lines.map((l) => l.text)));
    ok(`${lang} 2. each says Done or Not yet to a screen reader, its tick hidden from it`, lines.every((l) => l.text.endsWith(l.done ? done : notYet) && l.tick === 'true'), JSON.stringify(lines.map((l) => l.text)));
    await toggle('lines').click();
    ok(`${lang} 2. tapped again, it shuts`, (await toggle('lines').getAttribute('aria-expanded')) === 'false' && !(await panel('lines').isVisible()));

    // 3
    await toggle('up').click();
    await toggle('down').click();
    const up = await parts('up');
    const down = await parts('down');
    const bus = (n) => fill(w['achievements.bus'], { n });
    ok(`${lang} 3. 12, 34, 56, 78, 90: five buses, 12 and 90 ticked`, up.map((p) => p.text.includes(bus(p.text.match(/\d+/)[0]))).every(Boolean) && up.map((p) => p.done).join() === 'true,false,false,false,true', JSON.stringify(up));
    ok(`${lang} 3. 9, 87, 65, 43, 21: none ticked`, down.length === 5 && down.every((p) => !p.done) && /87/.test(down[1].text), JSON.stringify(down));

    // 4
    await toggle('first').click();
    await toggle('ends').click();
    const first = await parts('first');
    const ends = await parts('ends');
    ok(`${lang} 4. First to last: the stop's name and code, then the code alone`, first.length === 2 && first[0].text.includes(fill(w['achievements.stopNamed'], { name: 'Hotel Grand Pacific', code: '01012' })) && first[0].done && first[1].text.includes(fill(w['achievements.stop'], { code: '99189' })) && !first[1].done, JSON.stringify(first));
    ok(`${lang} 4. Ends of the island: four stations, Woodlands North and Changi Airport ticked`, ends.length === 4 && ends.map((p) => p.done).join() === 'false,true,false,true' && /Tuas Link/.test(ends[0].text) && /Changi Airport/.test(ends[3].text), JSON.stringify(ends));

    // 5
    await toggle('loop').click();
    await toggle('hundred').click();
    const loopText = (await panel('loop').textContent()).trim();
    ok(`${lang} 5. a single thing says it isn't done, and what it takes`, loopText === fill(w['achievements.singleLeft'], { goal: w['eggs.loop.goal'] }), loopText);
    const hundred = (await panel('hundred').textContent()).trim();
    ok(`${lang} 5. 100 rides: 16 of 100`, hundred === fill(w['achievements.ridesCount'], { have: 16, need: 100 }), hundred);
    // A feat done, another way: the wheel's Prestige does one for you.
    await page.evaluate(() => { localStorage.setItem('sgbus_feats', JSON.stringify({ loop: Date.now(), ends: Date.now() })); Eggs.renderAchievements(); });
    ok(`${lang} 5. opened feats stay open as the list redraws`, (await toggle('loop').getAttribute('aria-expanded')) === 'true' && (await toggle('hundred').getAttribute('aria-expanded')) === 'true' && (await toggle('lines').getAttribute('aria-expanded')) === 'false');
    const loopDone = (await panel('loop').textContent()).trim();
    ok(`${lang} 5. done: it says so`, loopDone === fill(w['achievements.singleDone'], { how: w['eggs.loop.how'] }), loopDone);

    // 6
    const endsDone = await parts('ends');
    ok(`${lang} 6. a feat done another way has every part ticked`, endsDone.length === 4 && endsDone.every((p) => p.done), JSON.stringify(endsDone));

    // 7
    await toggle('ktm').focus();
    await page.keyboard.press('Enter');
    ok(`${lang} 7. by keyboard too`, (await toggle('ktm').getAttribute('aria-expanded')) === 'true' && await panel('ktm').isVisible());

    // 8
    const rode = await page.evaluate(() => {
      Eggs.found('up');
      const ride = (no, i) => {
        const now = Date.now();
        const trip = { tripId: `r${i}${no}`, legs: [{ kind: 'bus', service: no, route: no, label: `Bus ${no}`, points: [[1.347, 103.8546], [1.3298, 103.8544]], minutes: 3 }], seen: [{ fixes: 4, startAt: now - 4 * 60000, endAt: now, along: [] }] };
        return RideCheck.done(trip, 0);
      };
      const out = { eggFound: Eggs.list().includes('up'), first: ride('56', 1), second: ride('56', 2) };
      out.n56 = RideCheck.record().buses['56'].n;
      out.haveBefore = Eggs.progress().find((p) => p.id === 'up').have;
      out.rest = ['34', '78'].map((no, i) => ride(no, 10 + i));
      const up = Eggs.progress().find((p) => p.id === 'up');
      return { ...out, done: up.done, parts: up.parts.every((x) => x.done), feats: Eggs.feats().includes('up') };
    });
    ok(`${lang} 8. the egg found: a ride on a bus counts, and again on the same`, rode.eggFound && rode.first && rode.second && rode.n56 === 2 && rode.haveBefore === 3, JSON.stringify(rode));
    ok(`${lang} 8. and the last of the set does the feat`, rode.rest.every(Boolean) && rode.done && rode.feats && rode.parts, JSON.stringify(rode));

    if (SHOTS) {
      await page.evaluate(() => document.getElementById('achievementsList').scrollIntoView({ block: 'start' }));
      await page.waitForTimeout(800);
      await page.screenshot({ path: path.join(SHOTS, `achievement-parts-${lang}.png`) });
    }
    ok(`${lang} 9. no page errors`, errors.length === 0, errors.join(' | '));
    await context.close();
  }

  await browser.close();
  console.log(fails ? `\n${fails} failed` : '\nAll passed');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
