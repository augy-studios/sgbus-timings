// Mini games (js/games.js, js/game-<id>.js; docs/mini-games-spec.md).
//
//   node scripts/games-test.cjs
//
// Needs Playwright as scripts/snow-test.cjs does (PLAYWRIGHT=, CHROME= the same). No server: the
// page is served from main-site/ by Playwright itself, with /api/* answering 404.
//
// What it checks:
//   1. The ways in: Help and extras' Mini games, and the uwuCoins wheel's button. Help and extras'
//      line names Mini games.
//   2. The picker: eight cards, each with its name, hint and colour; a best shows once there is one.
//   3. A game opens in the picker's place, under its name; Back goes to the picker, then to Help
//      and extras, then to Settings' list.
//   4. The round: the score row follows ctx.score, Pause and the veil, Restart, a round over pays
//      coins (why 'game' in History) and keeps the best, Play again.
//   5. coins(): 0 for nothing, at least 1, at most 15.
//   6. Sync: syncList, syncKey, syncClean (unknown games and bad numbers out), merge (the higher
//      best of each, nothing taken away).
//   7. Every real game: loads, draws something in its field, pauses and carries on, Restart, and
//      finish() ends the round with the over veil and its points. Dark mode and High contrast too.
//   8. No errors on the page.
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
const IDS = ['2048', 'snake', 'stack', 'blocks', 'pairs', 'station', 'lines', 'wordrain'];
// Only these, from the command line: node scripts/games-test.cjs snake stack
const ONLY = process.argv.slice(2);
let fails = 0;
const ok = (name, cond, extra = '') => { console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${extra && !cond ? ` :: ${extra}` : ''}`); if (!cond) fails++; };

(async () => {
  const browser = await playwright.chromium.launch({ headless: true, ...(process.env.CHROME && { executablePath: process.env.CHROME }) });
  const errors = [];

  async function open({ mode = 'light', contrast = '', seed } = {}) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
    await context.addInitScript(({ mode, contrast, seed }) => {
      if (sessionStorage.getItem('seeded')) return;
      sessionStorage.setItem('seeded', '1');
      localStorage.clear();
      const set = (k, v) => localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v));
      set('sgbus_first_run', 'done'); set('sgbus_first_run_again', '1'); set('sgbus_setup', 'done');
      set('sgbus_tour', 'done');
      set('sgbus_tours', ['glance', 'timings', 'favs', 'nav', 'alerts', 'trips', 'places', 'explorer']);
      set('sgbus_start', 'timings');
      set('sgbus_gta6_offer', '1'); set('sgbus_ikea_offer', '1'); set('sgbus_share_tip', '1');
      set('sgbus_snow', 'off'); set('sgbus_fireworks', 'off');
      set('sgbus.mode', mode);
      set('sgbus_contrast', contrast ? 'on' : 'off');
      if (seed != null) window.__gameSeed = seed;
    }, { mode, contrast, seed });
    await context.route(`${ORIGIN}/**`, async (route) => {
      const url = new URL(route.request().url());
      if (url.pathname.startsWith('/api/')) return route.fulfill({ status: 404, contentType: 'application/json', body: '{}' });
      const file = path.join(SITE, url.pathname === '/' ? 'index.html' : url.pathname);
      if (!file.startsWith(SITE) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return route.fulfill({ status: 404, body: '' });
      return route.fulfill({ status: 200, contentType: TYPES[path.extname(file)] || 'application/octet-stream', body: fs.readFileSync(file) });
    });
    await context.route(/^(?!https:\/\/sgbus\.test\/)/, (route) => route.fulfill({ status: 404, body: '' }));
    const page = await context.newPage();
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`${ORIGIN}/`);
    await page.waitForFunction(() => window.MiniGames && window.Coins && document.readyState === 'complete');
    await page.waitForTimeout(300);
    return page;
  }
  const close = (page) => page.context().close();
  const title = (page) => page.evaluate(() => document.getElementById('settingsTitle').textContent.trim());
  const visible = (page, sel) => page.evaluate((s) => { const el = document.querySelector(s); return !!el && !!el.offsetParent; }, sel);
  const back = async (page) => { await page.goBack(); await page.waitForTimeout(200); };

  // ---------- 1. the ways in ----------
  let page = await open();
  await page.evaluate(() => openSettings());
  ok('1. Help and extras names Mini games', await page.evaluate(() => document.querySelector('[data-settings-open="help"] .sub').textContent.includes('Mini games')));
  ok('1. Mini games has no row of its own on the list', !(await page.$('[data-settings-open="games"]')));
  await page.click('[data-settings-open="help"]');
  await page.click('#settingsGames');
  ok('1. Help and extras › Mini games opens the picker', (await title(page)) === 'Mini games' && (await visible(page, '#gamesPicker')));
  await back(page);
  ok('1. Back from Mini games goes to Help and extras', (await title(page)) === 'Help and extras');
  await page.click('#coinGames');
  ok('1. the uwuCoins wheel’s button opens Mini games', (await title(page)) === 'Mini games');

  // ---------- 2. the picker ----------
  const cards = await page.evaluate(() => [...document.querySelectorAll('#gamesPicker .gameCard')].map((c) => ({ id: c.dataset.game, name: c.querySelector('strong').textContent, hint: c.querySelector('.gameHint').textContent, colour: c.style.getPropertyValue('--game'), best: !!c.querySelector('.gameBest') })));
  ok('2. eight cards, in order', JSON.stringify(cards.map((c) => c.id)) === JSON.stringify(IDS), JSON.stringify(cards.map((c) => c.id)));
  ok('2. each has a name, a hint and a colour', cards.every((c) => c.name && c.hint && /^#/.test(c.colour)));
  ok('2. no best yet', cards.every((c) => !c.best));
  ok('2. two to a row on a phone', await page.evaluate(() => {
    const [a, b, c] = [...document.querySelectorAll('#gamesPicker .gameCard')].map((x) => x.getBoundingClientRect());
    return Math.abs(a.top - b.top) < 2 && c.top > a.bottom - 1;
  }));

  // ---------- 3 and 4. a round of a stand-in game ----------
  // A stand-in for 2048, defined before it's loaded, so the page has nothing to fetch.
  await page.evaluate(() => {
    window.__made = 0; window.__paused = 0; window.__resumed = 0; window.__destroyed = 0;
    MiniGames.define('2048', (ctx) => {
      window.__made++;
      window.__ctx = ctx;
      ctx.field.textContent = 'stand-in';
      return { pause() { window.__paused++; }, resume() { window.__resumed++; }, destroy() { window.__destroyed++; }, finish() { ctx.over(); } };
    });
    MiniGames.list.find((g) => g.id === '2048').realTime = true; // for Pause, this once
  });
  // Every tap on a button or tile buzzes, the tiniest (6 ms), once a tap.
  await page.evaluate(() => { window.__buzz = []; navigator.vibrate = (p) => { __buzz.push(p); return true; }; });
  await page.click('#gamesPicker [data-game="2048"]');
  await page.waitForTimeout(100);
  ok('4. a tap on a card buzzes, the tiniest', JSON.stringify(await page.evaluate(() => __buzz)) === '[6]', JSON.stringify(await page.evaluate(() => __buzz)));
  await page.waitForTimeout(80);
  await page.click('#gameField');
  ok('4. and a tap on the field', JSON.stringify(await page.evaluate(() => __buzz)) === '[6,6]', JSON.stringify(await page.evaluate(() => __buzz)));
  await page.evaluate(() => { __ctx.haptic('tap'); });
  ok('4. a game’s own buzz for the same tap is left out', (await page.evaluate(() => __buzz.length)) === 2);
  await page.evaluate(() => { __ctx.haptic('win'); });
  ok('4. but a win always buzzes', JSON.stringify(await page.evaluate(() => __buzz[2])) === '[20,40,30]');
  await page.waitForTimeout(80);
  await page.click('.gameBar', { position: { x: 2, y: 2 } });
  ok('4. a tap on nothing in particular doesn’t', (await page.evaluate(() => __buzz.length)) === 3, JSON.stringify(await page.evaluate(() => __buzz)));
  ok('3. a game opens in the picker’s place', (await visible(page, '#gameView')) && !(await visible(page, '#gamesPicker')));
  ok('3. under its name', (await title(page)) === '2048');
  ok('3. its round is made', (await page.evaluate(() => window.__made)) === 1);
  await page.evaluate(() => { __ctx.score(1234); __ctx.stat('Level 2'); });
  ok('4. the score row follows the round', (await page.evaluate(() => [document.getElementById('gameScore').textContent, document.getElementById('gameStat').textContent].join('|'))) === '1,234|Level 2');
  await page.click('#gamePause');
  ok('4. Pause pauses, under a veil', (await page.evaluate(() => __paused)) === 1 && (await page.evaluate(() => document.getElementById('gameVeil').dataset.kind)) === 'paused' && (await visible(page, '#gameVeil')));
  await page.click('#gameVeil');
  ok('4. a tap on the veil carries on', (await page.evaluate(() => __resumed)) === 1 && !(await visible(page, '#gameVeil')));
  await page.click('#gameRestart');
  await page.waitForTimeout(50);
  ok('4. Restart makes a new round, the old one gone', (await page.evaluate(() => [__made, __destroyed].join())) === '2,1');
  ok('4. and the score starts again', (await page.evaluate(() => document.getElementById('gameScore').textContent)) === '0');
  const before = await page.evaluate(() => Coins.balance());
  await page.evaluate(() => { __ctx.score(2000); __ctx.over(); });
  const after = await page.evaluate(() => Coins.balance());
  ok('4. a round over pays its coins', after - before === 5, `${after - before}`);
  ok('4. the veil says so', await page.evaluate(() => { const v = document.getElementById('gameVeil'); return v.dataset.kind === 'over' && v.textContent.includes('2,000 points') && v.textContent.includes('+5 uwuCoins') && v.textContent.includes('New best!'); }));
  ok('4. History says where they came from', await page.evaluate(() => Coins.entryWords(JSON.parse(localStorage.getItem('sgbus_coins')).log[0]).what === 'Mini game: 2048, 2,000 points'));
  ok('4. the best is kept', (await page.evaluate(() => [MiniGames.best('2048'), document.getElementById('gameBest').textContent].join())) === '2000,2,000');
  ok('4. a score after the round’s over is ignored', await page.evaluate(() => { __ctx.score(99999); return document.getElementById('gameScore').textContent === '2,000'; }));
  await page.click('#gameVeil [data-game-again]');
  await page.waitForTimeout(50);
  ok('4. Play again makes a new round', (await page.evaluate(() => __made)) === 3 && !(await visible(page, '#gameVeil')));
  await page.evaluate(() => { __ctx.score(10); __ctx.over(); });
  ok('4. a lower round isn’t a new best', await page.evaluate(() => MiniGames.best('2048') === 2000 && !document.getElementById('gameVeil').textContent.includes('New best!')));
  await back(page);
  ok('3. Back from a game goes to the picker', (await title(page)) === 'Mini games' && (await visible(page, '#gamesPicker')));
  ok('3. and ends its round', (await page.evaluate(() => __destroyed)) === 3);
  ok('2. the picker shows the best', await page.evaluate(() => document.querySelector('[data-game="2048"] .gameBest')?.textContent === 'Best: 2,000'));
  await back(page);
  ok('3. then Help and extras', (await title(page)) === 'Help and extras');
  await back(page);
  ok('3. then Settings’ list', (await title(page)) === 'Settings');
  // Settings closed from inside a game: every step it took is gone with it.
  await page.evaluate(() => openSettings('help'));
  await page.click('#settingsGames');
  await page.click('#gamesPicker [data-game="2048"]');
  const depth = await page.evaluate(() => history.length);
  await page.evaluate(() => closeModal('settingsModal'));
  await page.waitForTimeout(400);
  ok('3. closing Settings from a game ends the round', (await page.evaluate(() => __destroyed)) === 4);
  ok('3. and takes its steps off', await page.evaluate(() => !history.state?.modal), String(depth));

  // ---------- 5. coins ----------
  ok('5. coins: nothing for nothing', await page.evaluate(() => MiniGames.coins('snake', 0) === 0));
  ok('5. coins: at least 1', await page.evaluate(() => MiniGames.coins('2048', 4) === 1));
  ok('5. coins: at most 15', await page.evaluate(() => MiniGames.coins('2048', 1e9) === 15));
  ok('5. coins: an unknown game, none', await page.evaluate(() => MiniGames.coins('chess', 100) === 0));

  // ---------- 6. sync ----------
  ok('6. syncList', await page.evaluate(() => JSON.stringify(MiniGames.syncList()) === JSON.stringify([{ best: { 2048: 2000 } }])));
  ok('6. syncKey, sorted', await page.evaluate(() => MiniGames.syncKey({ best: { snake: 3, 2048: 9 } }) === 'games:2048=9,snake=3'));
  ok('6. syncClean drops unknown games and bad numbers', await page.evaluate(() => JSON.stringify(MiniGames.syncClean({ best: { chess: 5, snake: -2, stack: 'x', pairs: 12.7, lines: 40 } })) === JSON.stringify({ best: { pairs: 12, lines: 40 } })));
  ok('6. syncClean of nothing is null', await page.evaluate(() => MiniGames.syncClean({ best: {} }) === null && MiniGames.syncClean(null) === null));
  ok('6. merge keeps the higher of each', await page.evaluate(() => MiniGames.merge({ best: { 2048: 1000, snake: 30 } }) && MiniGames.best('2048') === 2000 && MiniGames.best('snake') === 30));
  ok('6. merge of nothing new changes nothing', await page.evaluate(() => MiniGames.merge({ best: { 2048: 5 } }) === false));
  ok('6. sync offers the kind', await page.evaluate(() => typeof ownKinds === 'function' && ownKinds().includes('games')));
  await close(page);

  // ---------- 7. every real game ----------
  for (const [mode, contrast] of [['light', ''], ['dark', ''], ['light', 'on']]) {
    page = await open({ mode, contrast });
    await page.evaluate(() => openSettings('help'));
    await page.click('#settingsGames');
    for (const id of IDS) {
      if (ONLY.length && !ONLY.includes(id)) continue;
      const tag = `7. ${id} (${mode}${contrast ? ', high contrast' : ''})`;
      const exists = fs.existsSync(path.join(SITE, `js/game-${id}.js`));
      if (!exists) { ok(`${tag}: its script is there`, false); continue; }
      await page.click(`#gamesPicker [data-game="${id}"]`);
      await page.waitForFunction(() => document.getElementById('gameVeil').dataset.kind !== 'loading' || document.getElementById('gameVeil').hidden, null, { timeout: 8000 }).catch(() => {});
      await page.waitForTimeout(500);
      ok(`${tag}: loads and draws`, await page.evaluate(() => {
        const f = document.getElementById('gameField');
        const r = f.getBoundingClientRect();
        return r.height > 100 && f.childElementCount > 0 && document.getElementById('gameVeil').hidden;
      }));
      const g = await page.evaluate((id) => ({ realTime: MiniGames.list.find((x) => x.id === id).realTime }), id);
      if (g.realTime) {
        await page.click('#gamePause');
        ok(`${tag}: pauses`, await page.evaluate(() => document.getElementById('gameVeil').dataset.kind === 'paused'));
        await page.click('#gameVeil');
        ok(`${tag}: carries on`, await page.evaluate(() => document.getElementById('gameVeil').hidden));
      }
      await page.click('#gameRestart');
      await page.waitForTimeout(300);
      ok(`${tag}: restarts`, await page.evaluate(() => document.getElementById('gameVeil').hidden && document.getElementById('gameScore').textContent === '0'));
      const ended = await page.evaluate(() => {
        const r = MiniGames.round?.();
        if (!r?.finish) return 'no finish()';
        r.finish();
        const v = document.getElementById('gameVeil');
        return v.dataset.kind === 'over' && !v.hidden ? 'ok' : `veil ${v.dataset.kind}`;
      });
      ok(`${tag}: finish() ends the round`, ended === 'ok', ended);
      await back(page);
    }
    await close(page);
  }

  // ---------- 8. errors ----------
  ok('8. no errors on the page', errors.length === 0, errors.join(' | '));
  await browser.close();
  console.log(fails ? `\n${fails} failed` : '\nAll passed');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
