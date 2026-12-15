// Prestige, for the Easter eggs (docs/prestige-spec.md; main-site/js/eggs.js, js/coins.js), in
// Chrome under Playwright, from this checkout.
//
//   node scripts/coins-prestige-test.cjs
//
// Needs Playwright as scripts/pace-test.cjs does (PLAYWRIGHT=<path>, or a global install), and
// Chromium where Playwright finds it, or CHROME=<path to Chrome>. No server: the page is served
// from main-site/ by Playwright itself, and /api/* answers "not found".
//
// What it checks: no Prestige with eight eggs; with nine the button and note; Cancel changes
// nothing; Prestige empties sgbus_eggs, fills sgbus_eggs_ever, level 1, one undone feat done with
// 100 uwuCoins, the presets and Your colours kept, the wheel's egg slot an egg again; an egg won
// again gives 80 and says its colours are already yours; with every feat done, 100 with the
// reason prestige; "★ Prestige 2" after a second round; a device from before prestige; no page
// errors. Section 9 is Sync's eggs kind (js/sync.js, Eggs.merge), 10 the Share card.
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

let fails = 0;
const ok = (name, cond, extra = '') => { console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${extra ? ` :: ${extra}` : ''}`); if (!cond) fails++; };

async function site(browser, { fresh = false, returning = null } = {}) {
  const context = await browser.newContext({ viewport: { width: 400, height: 820 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
  await context.addInitScript(([fresh, returning]) => {
    if (!sessionStorage.getItem('seeded')) {
      sessionStorage.setItem('seeded', '1');
      localStorage.clear();
      if (!fresh) {
        localStorage.setItem('sgbus_first_run', 'done');
        localStorage.setItem('sgbus_first_run_again', '1');
        // Someone from before setup (2.10.6 or later): still to be asked, once.
        if (!returning) localStorage.setItem('sgbus_setup', 'done');
        if (returning === 'trip') localStorage.setItem('sgbus_trips', JSON.stringify([{ id: 't1', startedAt: Date.now() - 864e5, legs: [] }]));
        localStorage.setItem('sgbus_tour', 'done');
        localStorage.setItem('sgbus_tours', JSON.stringify(['glance', 'timings', 'favs', 'nav', 'alerts', 'trips', 'places', 'explorer']));
        localStorage.setItem('sgbus_retrofit', JSON.stringify({ at: 0, trips: 0, coins: 0, feats: [] }));
        localStorage.setItem('sgbus_lang', 'en');
      }
    }
    Object.defineProperty(navigator, 'geolocation', { value: { watchPosition: () => 1, clearWatch: () => {}, getCurrentPosition: () => {} } });
  }, [fresh, returning]);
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
  await page.waitForFunction(() => window.MainScreen && window.Coins && window.Eggs && window.Trip);
  return { context, page, errors };
}


(async () => {
  const browser = await playwright.chromium.launch({ headless: true, ...(process.env.CHROME && { executablePath: process.env.CHROME }) });
  const { context, page, errors } = await site(browser);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const dialogs = [];
  let answer = false;
  page.on('dialog', async (d) => { dialogs.push(d.message()); await (answer ? d.accept() : d.dismiss()); });
  const ls = (k) => page.evaluate((k) => localStorage.getItem(k), k);
  const json = async (k) => JSON.parse((await ls(k)) || '{}');
  const state = () => page.evaluate(() => ({
    btn: !document.getElementById('coinPrestigeBtn').hidden && getComputedStyle(document.getElementById('coinPrestigeBtn')).display !== 'none',
    note: !document.getElementById('coinPrestigeNote').hidden,
    noteText: document.getElementById('coinPrestigeNote').textContent,
    feats: document.getElementById('coinFeats').textContent,
    gone: !document.getElementById('coinEggGone').hidden,
    egg: [...document.querySelectorAll('#coinWheel .coinSliceText')].map((t) => t.textContent)[0],
    result: document.getElementById('coinResult').hidden ? '' : document.getElementById('coinResult').textContent,
    balance: Coins.balance(),
  }));
  const log = () => page.evaluate(() => JSON.parse(localStorage.getItem('sgbus_coins') || '{}').log || []);

  await page.evaluate(() => { window.EventColours.due = () => null; Coins.add(1, { why: 'test' }); });
  await page.click('#settingsBtn');
  await page.click('[data-settings-open="help"]');

  // 1. eight eggs: no Prestige
  await page.evaluate(() => { for (const id of Eggs.all.slice(1)) Eggs.found(id); });
  let s = await state();
  ok('1. eight eggs found: no Prestige button or note', !s.btn && !s.note, JSON.stringify(s));
  ok('1. Eggs.prestige() refuses', (await page.evaluate(() => Eggs.prestige())) === null);

  // 2. nine: button and note
  await page.evaluate(() => Eggs.found(Eggs.all[0]));
  s = await state();
  ok('2. nine found: the button and the note show', s.btn && s.note && /All nine found/.test(s.noteText), JSON.stringify(s));
  ok('2. the egg slice gives 80 now', s.gone && s.egg === '80');
  ok('2. no level yet', !/Prestige/.test(s.feats), s.feats);
  const everBefore = await json('sgbus_eggs');
  const presetsBefore = await page.evaluate(() => Eggs.presets().map((p) => p.id).sort().join());
  const secretBefore = await ls('sgbus_colours_unlocked');
  ok('2. a secret is unlocked by the eggs', !!secretBefore && presetsBefore.split(',').length === 8, presetsBefore);

  // 3. Cancel changes nothing
  answer = false;
  const before = await page.evaluate(() => ({ e: localStorage.getItem('sgbus_eggs'), f: localStorage.getItem('sgbus_feats'), p: localStorage.getItem('sgbus_prestige'), c: Coins.balance() }));
  await page.click('#coinPrestigeBtn');
  await page.waitForTimeout(200);
  const after = await page.evaluate(() => ({ e: localStorage.getItem('sgbus_eggs'), f: localStorage.getItem('sgbus_feats'), p: localStorage.getItem('sgbus_prestige'), c: Coins.balance() }));
  ok('3. the question is asked: Confirm prestige?', dialogs.length === 1 && dialogs[0].startsWith('Confirm prestige?') && dialogs[0].includes('You’ll lose all 9 eggs') && dialogs[0].includes('1 random feat'), dialogs.join('|'));
  ok('3. Cancel changes nothing', JSON.stringify(before) === JSON.stringify(after), JSON.stringify([before, after]));

  // 4. Prestige
  await page.evaluate(() => { for (const id of ['up', 'down', 'loop']) Eggs.feat(id, { quiet: true }); });
  const featsBefore = await page.evaluate(() => Eggs.feats().length);
  const coinsBefore = await page.evaluate(() => Coins.balance());
  answer = true;
  await page.click('#coinPrestigeBtn');
  await page.waitForFunction(() => localStorage.getItem('sgbus_prestige') === '1');
  s = await state();
  ok('4. sgbus_eggs is empty', Object.keys(await json('sgbus_eggs')).length === 0);
  const ever = await json('sgbus_eggs_ever');
  ok('4. sgbus_eggs_ever has all nine', Object.keys(ever).length === 9);
  ok('4. level 1 shown as ★ Prestige 1', (await ls('sgbus_prestige')) === '1' && s.feats.includes('★ Prestige 1') && s.feats.includes('0 of 9 Easter eggs found'), s.feats);
  const featsAfter = await page.evaluate(() => Eggs.feats().length);
  ok('4. one undone feat is done, with +100 coins', featsAfter === featsBefore + 1 && s.balance === coinsBefore + 100, `${featsBefore}->${featsAfter}, ${coinsBefore}->${s.balance}`);
  ok('4. said in the page: "Prestige 1! ... is done for you."', /^Prestige 1! .+ is done for you\.$/.test(s.result), s.result);
  ok('4. no window over it', await page.evaluate(() => document.getElementById('eggModal').classList.contains('hidden')));
  ok('4. the button and note are gone', !s.btn && !s.note);
  ok('4. the presets and Your colours are still there', (await page.evaluate(() => Eggs.presets().map((p) => p.id).sort().join())) === presetsBefore && (await ls('sgbus_colours_unlocked')) === secretBefore && (await page.evaluate(() => Eggs.has('colours'))));
  await page.evaluate(() => Eggs.settle());
  ok('4. settle takes nothing away', (await ls('sgbus_colours_unlocked')) === secretBefore);
  ok('4. the wheel\'s egg slot is an egg again', !s.gone && s.egg === '🥚', JSON.stringify(s));
  ok('4. Achievements still shows every egg found', await page.evaluate(() => Eggs.progress().every((p) => p.egg)));
  ok('4. the log says the feat', (await log())[0].why === 'feat');

  // 5. an egg won again: 80 coins and the line
  await page.evaluate(() => { Coins.add(200, { why: 'test' }); window.__random = Math.random; Math.random = () => 0; });
  const bal = (await state()).balance;
  await page.click('#coinSpin');
  await page.waitForFunction(() => document.getElementById('coinResult') && !document.getElementById('coinResult').hidden && /Easter egg/.test(document.getElementById('coinResult').textContent));
  await page.waitForTimeout(300);
  s = await state();
  ok('5. the egg won again says its colours are already yours', /Its colours are already yours\. Here’s 80 uwuCoins for finding it again\./.test(s.result), s.result);
  ok('5. +80 for the egg, 75 for the spin', s.balance === bal - 75 + 80, `${bal} -> ${s.balance}`);
  const l = await log();
  ok('5. the log has eggAgain, 80', l.some((e) => e.why === 'eggAgain' && e.n === 80), JSON.stringify(l.slice(0, 3)));
  ok('5. that egg is back in sgbus_eggs, and the ever list is still nine', Object.keys(await json('sgbus_eggs')).length === 1 && Object.keys(await json('sgbus_eggs_ever')).length === 9);
  ok('5. History words', await page.evaluate(() => Coins.entryWords({ why: 'eggAgain', egg: 'lines' }).what === 'An Easter egg found again' && Coins.entryWords({ why: 'prestige' }).what === 'Prestige'));

  // 6. a second round: every feat done, so +100 with the reason prestige
  await page.evaluate(() => { Math.random = window.__random; });
  await page.evaluate(() => { for (const id of Eggs.all) Eggs.found(id); Eggs.all.forEach((id) => Eggs.feat(id, { quiet: true })); });
  const c2 = (await state()).balance;
  s = await state();
  ok('6. nine again: Prestige offered again', s.btn && s.note, JSON.stringify(s));
  await page.click('#coinPrestigeBtn');
  await page.waitForFunction(() => localStorage.getItem('sgbus_prestige') === '2');
  s = await state();
  ok('6. every feat done: the question says the coins come instead', dialogs[dialogs.length - 1].includes('Every feat’s done already, so you’ll get 100 uwuCoins instead.'), dialogs[dialogs.length - 1]);
  ok('6. every feat done: +100 uwuCoins, reason prestige', s.balance === c2 + 100 && (await log())[0].why === 'prestige' && (await log())[0].n === 100, JSON.stringify((await log())[0]));
  ok('6. said: every feat\'s done already', s.result === 'Prestige 2! Every feat’s done already, so here’s 100 uwuCoins.', s.result);
  ok('6. shown as ★ Prestige 2', s.feats.includes('★ Prestige 2'), s.feats);
  ok('6. Achievements shows it too', await page.evaluate(() => document.getElementById('achievementsEggs').textContent.includes('★ Prestige 2')));
  ok('6. History words for prestige', await page.evaluate(() => Coins.entryWords((JSON.parse(localStorage.getItem('sgbus_coins')).log)[0]).what === 'Prestige'));

  // 7. a device from before prestige: ever filled from sgbus_eggs
  await page.evaluate(() => {
    localStorage.removeItem('sgbus_eggs_ever'); localStorage.removeItem('sgbus_prestige');
    localStorage.setItem('sgbus_eggs', JSON.stringify({ up: 1, down: 2 }));
  });
  ok('7. before prestige: eggs ever follows sgbus_eggs', (await page.evaluate(() => Eggs.ever().join())) === 'up,down' && (await page.evaluate(() => { Eggs.settle(); return Object.keys(JSON.parse(localStorage.getItem('sgbus_eggs_ever'))).join(); })) === 'up,down');
  ok('7. simulatePrestige finds all nine, and is in simulateHelp', await page.evaluate(() => { const lines = []; const o = console.log; console.log = (m) => lines.push(m); simulateHelp(); console.log = o; simulatePrestige(); return Eggs.list().length === 9 && lines.join().includes('simulatePrestige'); }));


  // 9. Sync: the eggs kind (js/sync.js, Eggs.merge). Two devices, by hand: this page's state is
  // "mine", the other's is an item as cleanFavs gets it.
  const T = 1700000000000;
  const merge = (other) => page.evaluate((other) => {
    const favs = cleanFavs({ eggs: [other] });
    const coins = Coins.balance();
    const added = mergeFavs(favs);
    return { added, coins: Coins.balance() - coins, level: localStorage.getItem('sgbus_prestige'), eggs: Object.keys(JSON.parse(localStorage.getItem('sgbus_eggs') || '{}')).sort().join(), ever: Object.keys(JSON.parse(localStorage.getItem('sgbus_eggs_ever') || '{}')).sort().join(), feats: JSON.parse(localStorage.getItem('sgbus_feats') || '{}'), modal: !document.getElementById('eggModal').classList.contains('hidden') };
  }, other);
  const setMine = (o) => page.evaluate((o) => {
    for (const k of ['sgbus_eggs', 'sgbus_eggs_ever', 'sgbus_feats', 'sgbus_prestige', 'sgbus_colours_unlocked', 'sgbus_eggs_told']) localStorage.removeItem(k);
    localStorage.setItem('sgbus_eggs', JSON.stringify(o.eggs)); localStorage.setItem('sgbus_eggs_ever', JSON.stringify(o.ever)); localStorage.setItem('sgbus_feats', JSON.stringify(o.feats)); localStorage.setItem('sgbus_prestige', String(o.level));
  }, o);
  await page.evaluate(() => { document.querySelectorAll('.modal-backdrop:not(.hidden)').forEach((m) => window.closeModal?.(m.id)); });
  ok('9. the kind is kept and offered', await page.evaluate(() => ownKinds().includes('eggs') && cleanKinds(['eggs', 'coins']).includes('eggs') && !LEGACY_KINDS.includes('eggs')));
  ok('9. offered as one item, with its words', await page.evaluate(() => { const f = favItems(ownFavs()).filter((x) => x.kind === 'eggs'); return f.length === 1; }));
  // same level: union of this round's, ever and feats; earlier dates kept
  await setMine({ level: 1, eggs: { up: T + 5 }, ever: { up: T + 5, down: T }, feats: { long: T + 9 } });
  let m = await merge({ level: 1, eggs: { loop: T }, ever: { up: T + 1, loop: T }, feats: { long: T + 2, ktm: T + 3 } });
  ok('9. same level: eggs together, ever together', m.eggs === 'loop,up' && m.ever === 'down,loop,up' && m.level === '1', JSON.stringify(m));
  ok('9. feats together, the earlier date kept', Object.keys(m.feats).sort().join() === 'ktm,long' && m.feats.long === T + 2 && m.feats.ktm === T + 3, JSON.stringify(m.feats));
  ok('9. no coins paid for the feat that came, and nothing said', m.coins === 0 && !m.modal && m.added === 1, JSON.stringify(m));
  ok('9. the feat is marked told, so it\'s never said later', await page.evaluate(() => JSON.parse(localStorage.getItem('sgbus_eggs_told')).includes('feat:ktm')));
  ok('9. what the eggs unlock is settled from ever: Your colours and the presets', await page.evaluate(() => Eggs.has('colours') && Eggs.presets().map((p) => p.id).sort().join() === 'loop,rising,sunset'));
  ok('9. an identical item is already there', await page.evaluate(() => { const mine = favItems(ownFavs()).find((x) => x.kind === 'eggs'); return favItems(cleanFavs({ eggs: [JSON.parse(JSON.stringify(ownFavs().eggs[0]))] })).find((x) => x.kind === 'eggs').key === mine.key; }));
  // theirs higher: their round's eggs
  await setMine({ level: 1, eggs: { up: T }, ever: { up: T, down: T }, feats: {} });
  m = await merge({ level: 2, eggs: { ktm: T }, ever: { ktm: T }, feats: {} });
  ok('9. their level higher: level 2, their round\'s eggs; ever still together', m.level === '2' && m.eggs === 'ktm' && m.ever === 'down,ktm,up', JSON.stringify(m));
  // mine higher: kept
  await setMine({ level: 3, eggs: { up: T }, ever: { up: T }, feats: {} });
  m = await merge({ level: 1, eggs: { ktm: T }, ever: { ktm: T }, feats: { first: T } });
  ok('9. my level higher: level 3 and my round kept; ever and feats together', m.level === '3' && m.eggs === 'up' && m.ever === 'ktm,up' && 'first' in m.feats && m.coins === 0, JSON.stringify(m));
  // junk
  m = await merge({ level: 'x', eggs: { nope: 1 }, ever: 5, feats: null });
  ok('9. junk is dropped', m.added === 0 && m.level === '3');
  ok('9. the bot isn\'t offered it: kinds without eggs offer none', await page.evaluate(() => { const kinds = LEGACY_KINDS; return favItems(ownFavs()).filter((f) => f.kind === 'eggs' && keeps(kinds, f)).length === 0; }));

  // 10. Share card: ★ Prestige beside the feats count from level 1
  const card = async () => {
    await page.evaluate(() => { document.querySelectorAll('.modal-backdrop:not(.hidden)').forEach((m) => window.closeModal?.(m.id)); Share.feat(null); });
    await page.waitForFunction(() => document.getElementById('shareCardName').textContent.trim() !== '');
    return page.evaluate(() => document.getElementById('shareCardName').textContent);
  };
  await page.evaluate((T) => { localStorage.setItem('sgbus_prestige', '0'); localStorage.setItem('sgbus_feats', JSON.stringify({ long: T })); }, T);
  let name = await card();
  ok('10. Share card at level 0: the feats count alone', name === '1 of 9 feats done', name);
  await page.evaluate((T) => { localStorage.setItem('sgbus_prestige', '2'); }, T);
  name = await card();
  ok('10. Share card from level 1: ★ Prestige 2 beside the count', name === '★ Prestige 2 · 1 of 9 feats done', name);

  ok('8. no page errors', errors.length === 0, errors.join(' | '));
  await context.close();
  await browser.close();
  console.log(fails ? `${fails} failed` : 'all passed');
  process.exit(fails ? 1 : 0);
})().catch((err) => { console.error(err); process.exit(1); });
