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
//   2. The picker: eleven cards, each with its name, hint and colour; a best shows once there is one.
//   3. A game opens in the picker's place, under its name; Back goes to the picker, then to Help
//      and extras, then to Settings' list.
//   4. The round: the score row follows ctx.score, Pause and the veil, Restart, a round over pays
//      coins (why 'game' in History) and keeps the best, Play again.
//   5. coins(): 0 for nothing, at least 1, at most 25.
//   6. Sync: syncList, syncKey, syncClean (unknown games and bad numbers out), merge (the higher
//      best of each, nothing taken away).
//   7. Every real game: loads, draws something in its field, pauses and carries on, Restart, and
//      finish() ends the round with the over veil and its points. Dark mode and High contrast too.
//   8. Quit: on 2048, Live Wire, Flow and Queens alone; it ends the round where it is, pays its coins once and keeps its best.
//   9. Blocks' strokes, the original's (tetris-game): tap, drag sideways, drag down, flick down, flick
//      up, the Hold box, one axis a stroke, one finger at a time.
//  10. Live Wire: every kind of puzzle made has one solution, through every dot; a round, and one of each
//      kind (diagonal, mixing, portals, two sets, two parts), played by hand; a tap takes a wire off, a wire over another cuts it, back undoes, a hint, Pause, Quit.
//  11. Flow: every puzzle made has one solution, over every square; a round played by hand: walls, the
//      numbers' order, back, Undo, a touch along the line, a hint, keys, Pause, Quit.
//  12. Queens: every puzzle made has one answer, reached by reasoning; a round played by hand: taps,
//      a crown's own X's, clashes, drags, Undo, hints, keys, Pause, Quit.
//  13. No errors on the page.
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
const IDS = ['2048', 'snake', 'stack', 'blocks', 'pairs', 'station', 'lines', 'wordrain', 'livewire', 'flow', 'queens'];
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
  ok('2. eleven cards, in order', JSON.stringify(cards.map((c) => c.id)) === JSON.stringify(IDS), JSON.stringify(cards.map((c) => c.id)));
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
  ok('4. a round over pays its coins', after - before === 12, `${after - before}`);
  ok('4. the veil says so', await page.evaluate(() => { const v = document.getElementById('gameVeil'); return v.dataset.kind === 'over' && v.textContent.includes('2,000 points') && v.textContent.includes('+12 uwuCoins') && v.textContent.includes('New best!'); }));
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
  ok('5. coins: at most 25', await page.evaluate(() => MiniGames.list.every((g) => MiniGames.coins(g.id, 1e9) === 25)));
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

  // ---------- 8. Quit ----------
  if (!ONLY.length || ONLY.includes('2048')) {
    page = await open({ seed: 7 });
    await page.evaluate(() => openSettings('help'));
    await page.click('#settingsGames');
    await page.click('#gamesPicker [data-game="snake"]');
    await page.waitForFunction(() => MiniGames.round());
    ok('8. Snake has no Quit', !(await visible(page, '#gameQuit')));
    await back(page);
    await page.click('#gamesPicker [data-game="2048"]');
    await page.waitForFunction(() => MiniGames.round());
    ok('8. 2048 has Quit', (await visible(page, '#gameQuit')) && (await page.evaluate(() => document.getElementById('gameQuit').textContent.trim())) === 'Quit');
    await page.evaluate(() => {
      const t = MiniGames.round()._test;
      t.grid = [[128, 128, 64, 64], [64, 64, 32, 32], [0, 0, 0, 0], [0, 0, 0, 0]];
      t.move(0); t.move(0); t.move(0);
    });
    const points = await page.evaluate(() => Number(document.getElementById('gameScore').textContent.replace(/\D/g, '')));
    const had = await page.evaluate(() => Coins.balance());
    await page.click('#gameQuit');
    const quit = await page.evaluate(() => ({ kind: document.getElementById('gameVeil').dataset.kind, text: document.getElementById('gameVeil').textContent, got: Coins.balance(), best: MiniGames.best('2048'), due: MiniGames.coins('2048', Number(document.getElementById('gameScore').textContent.replace(/\D/g, ''))) }));
    ok('8. Quit ends the round at once, with its points', points > 0 && quit.kind === 'over' && quit.text.includes(`${points.toLocaleString()} points`), JSON.stringify({ points, quit }));
    ok('8. and pays its coins', quit.due > 0 && quit.got - had === quit.due && quit.text.includes(`+${quit.due} uwuCoins`), JSON.stringify({ had, quit }));
    ok('8. and keeps the best', quit.best === points);
    ok('8. then Quit is gone', !(await visible(page, '#gameQuit')));
    await page.evaluate(() => { document.getElementById('gameQuit').click(); MiniGames.round()?.finish(); MiniGames.round()?._test.move(3); });
    await page.waitForTimeout(700);
    ok('8. it pays once', (await page.evaluate(() => Coins.balance())) === quit.got);
    await page.click('#gameVeil [data-game-again]');
    await page.waitForTimeout(200);
    ok('8. Play again starts anew, Quit back', (await visible(page, '#gameQuit')) && (await page.evaluate(() => document.getElementById('gameScore').textContent)) === '0');
    await page.click('#gameQuit');
    ok('8. Quit with no points pays nothing', (await page.evaluate(() => Coins.balance())) === quit.got && (await page.evaluate(() => document.getElementById('gameVeil').dataset.kind)) === 'over');
    await close(page);
  }

  // ---------- 9. Blocks' strokes ----------
  if (!ONLY.length || ONLY.includes('blocks')) {
    page = await open({ seed: 7 });
    await page.evaluate(() => openSettings('help'));
    await page.click('#settingsGames');
    await page.click('#gamesPicker [data-game="blocks"]');
    await page.waitForFunction(() => MiniGames.round()?.rules);
    // A stroke by hand, with times of its own: points are [x, y, ms] in cells from the field's top left.
    // Gravity's frames can't come between, as it all runs in one go.
    await page.evaluate(() => {
      window.__stroke = (pts, { id = 1, end = 'pointerup' } = {}) => {
        const cv = document.querySelector('#gameField canvas'), r = cv.getBoundingClientRect(), cell = r.width / 14;
        const send = (type, [x, y, t]) => {
          const e = new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: id, pointerType: 'touch', button: type === 'pointermove' ? -1 : 0, clientX: r.left + x * cell, clientY: r.top + y * cell });
          Object.defineProperty(e, 'timeStamp', { value: 1000 + t });
          cv.dispatchEvent(e);
        };
        send('pointerdown', pts[0]);
        pts.slice(1).forEach((p) => send('pointermove', p));
        if (end) send(end, pts[pts.length - 1]);
      };
      // An even stroke from a to b in ms.
      window.__line = (a, b, ms, n = 12) => Array.from({ length: n + 1 }, (_, i) => [a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n, (ms * i) / n]);
      // From a fresh T at the top of an empty well: the stroke, then what changed.
      window.__try = (fn) => {
        const g = MiniGames.round().rules;
        g.board = g.board.map((row) => row.map(() => 0));
        g.held = null; g.canHold = true;
        g.cur = { type: 'T', r: 0, x: 3, y: 2 };
        const s = g.score;
        fn();
        return { type: g.cur.type, x: g.cur.x - 3, y: g.cur.y - 2, r: g.cur.r, held: g.held, down: g.board.flat().filter(Boolean).length, score: g.score - s };
      };
    });
    const T = { type: 'T', x: 0, y: 0, r: 0, held: null, down: 0, score: 0 };
    const same = async (name, fn, want) => { const got = await page.evaluate(fn); ok(`9. ${name}`, JSON.stringify(got) === JSON.stringify({ ...T, ...want }), JSON.stringify(got)); };
    await same('a tap turns', () => __try(() => __stroke([[5, 10, 0], [5.1, 10.1, 60]])), { r: 1 });
    await same('a long press doesn’t', () => __try(() => __stroke([[5, 10, 0], [5, 10, 400]])), {});
    await same('a drag sideways moves a cell per cell', () => __try(() => __stroke(__line([3, 10], [5.5, 10], 300))), { x: 2 });
    await same('and back again in the one stroke', () => __try(() => __stroke([...__line([5, 10], [7.5, 10], 300), ...__line([7.5, 10], [3.5, 10], 300).map(([x, y, t]) => [x, y, t + 300])])), { x: -1 });
    await same('a sideways drag that drifts down never drops', () => __try(() => __stroke([...__line([3, 5], [5.5, 5], 200), ...__line([5.5, 5], [5.5, 12], 100).map(([x, y, t]) => [x, y, t + 200])])), { x: 2 });
    await same('a slow drag down drops softly, a point a row', () => __try(() => __stroke(__line([5, 5], [5, 8.5], 1500, 40))), { y: 3, score: 3 });
    await same('a downward drag that drifts sideways never moves it', () => __try(() => __stroke([...__line([5, 5], [5, 7.5], 900, 30), ...__line([5, 7.5], [9, 7.5], 900, 30).map(([x, y, t]) => [x, y, t + 900])])), { y: 2, score: 2 });
    const flick = await page.evaluate(() => __try(() => __stroke(__line([5, 5], [5, 9], 90))));
    ok('9. a flick down drops hard', flick.down === 4 && flick.held === null, JSON.stringify(flick));
    const up = await page.evaluate(() => { const next = MiniGames.round().rules.queue[0]; return { next, ...__try(() => __stroke(__line([5, 12], [5, 8], 90))) }; });
    ok('9. a flick up holds', up.held === 'T' && up.type === up.next && up.down === 0 && up.score === 0, JSON.stringify(up));
    await same('a slow drag up does nothing', () => __try(() => __stroke(__line([5, 12], [5, 8], 1500, 40))), {});
    await same('a flick shorter than a cell does nothing', () => __try(() => __stroke(__line([5, 5], [5, 5.8], 20))), {});
    const box = await page.evaluate(() => __try(() => __stroke([[12, 2, 0], [12, 2, 400]])));
    ok('9. a tap on the Hold box holds', box.held === 'T' && box.r === 0, JSON.stringify(box));
    await same('a stroke the system takes does nothing more', () => __try(() => __stroke(__line([5, 5], [5, 5.8], 20).concat([[5, 5.9, 25]]), { end: 'pointercancel' })), {});
    await same('a second finger is left out, and the first goes on', () => __try(() => {
      __stroke(__line([3, 10], [4.5, 10], 200), { end: null });
      __stroke([[6, 10, 210], [6, 10, 230]], { id: 2 });
      const cv = document.querySelector('#gameField canvas');
      cv.dispatchEvent(new PointerEvent('pointerup', { pointerId: 1, pointerType: 'touch' }));
    }), { x: 1 });
    await close(page);
  }

  // ---------- 10. Live Wire ----------
  if (!ONLY.length || ONLY.includes('livewire')) {
    page = await open({ seed: 7 });
    await page.evaluate(() => openSettings('help'));
    await page.click('#settingsGames');
    await page.click('#gamesPicker [data-game="livewire"]');
    await page.waitForFunction(() => MiniGames.round()?._test);
    const made = await page.evaluate(() => {
      const { FIRST, SQUARE, DIAGONAL, Maker, solve } = MiniGames.round()._test;
      const specs = [['first', FIRST]];
      for (const i of [1, 2]) { for (const k in SQUARE[i]) specs.push([`square ${i} ${k}`, SQUARE[i][k]]); for (const k in DIAGONAL[i]) specs.push([`diagonal ${i} ${k}`, DIAGONAL[i][k]]); }
      const bad = [];
      for (const [name, spec] of specs) for (let i = 0; i < 20; i++) {
        const p = new Maker(spec, Math.random).finish();
        const near = (a, b) => p.adj[a].includes(b), on = new Set(p.wires.flat()), gates = p.portals.flat();
        const ways = solve(p, 3);
        const same = ways?.length === 1 && JSON.stringify(ways[0]) === JSON.stringify(p.wires);
        const run = p.wires.every((w) => w.every((c, k) => !k || near(w[k - 1], c) || p.portals.some((g) => g.includes(c) && g.includes(w[k - 1]))));
        const full = on.size === p.adj.filter((m) => m.length).length && p.wires.flat().length === on.size + (p.mix ? 2 : 0);
        const twins = p.pairs.every(([x, y]) => !near(x, y)) && !p.pairs.flat().some((c) => gates.includes(c));
        const shape = p.wires.length === spec.wires && p.portals.length === spec.sets && !!p.mix === spec.mix && p.diagonal === !!spec.rows;
        // A mix: red and blue end at one of purple's triangles, the same one.
        const mixed = !p.mix || (p.pairs[p.mix.red][1] === p.pairs[p.mix.blue][1] && p.pairs[p.mix.purple].includes(p.pairs[p.mix.red][1]));
        if (!same || !run || !full || !twins || !shape || !mixed) bad.push(`${name}/${i}`);
      }
      return { bad, n: specs.length * 20 };
    });
    ok(`10. ${made.n} puzzles of every kind: solvable, one way only, through every dot`, made.n === 280 && made.bad.length === 0, made.bad.join());
    ok('10. a round: a plain one first, then of every kind, a diagonal one now and then', await page.evaluate(() => {
      const { FIRST, SQUARE, DIAGONAL, specFor } = MiniGames.round()._test;
      const got = [new Set(), new Set(), new Set()];
      let diagonal = 0;
      for (let i = 0; i < 3000; i++) for (const l of [0, 1, 2]) { const x = specFor(l, Math.random); got[l].add(x); if (l && x.rows) diagonal++; }
      return got[0].size === 1 && got[0].has(FIRST) && [1, 2].every((l) => got[l].size === Object.keys(SQUARE[l]).length + Object.keys(DIAGONAL[l]).length) && Math.abs(diagonal / 6000 - 0.3) < 0.04;
    }));
    ok('10. points: speed pays, hints cost', await page.evaluate(() => { const { LEVELS, pointsFor } = MiniGames.round()._test; return LEVELS.reduce((n, l) => n + pointsFor(l, 1, 0), 0) === 900 && pointsFor(LEVELS[0], 60, 0) === 60 && pointsFor(LEVELS[0], 1, 1) === 113 && pointsFor(LEVELS[0], 1, 9) === 38; }));
    // Where a wire's dots are on the page, and a drag along some.
    const dots = (k) => page.evaluate((k) => {
      const t = MiniGames.round()._test, q = document.querySelector('.lwBoard canvas').getBoundingClientRect();
      return t.puzzle.wires[k].map((c) => { const [x, y] = t.spot(c); return { x: x + q.left, y: y + q.top, gate: t.puzzle.portals.flat().includes(c) }; });
    }, k);
    const drag = async (pts, up = true) => {
      await page.mouse.move(pts[0].x, pts[0].y);
      await page.mouse.down();
      for (let i = 1; i < pts.length; i++) {
        // Into a portal: lift, and carry on from the other.
        if (pts[i].gate && pts[i - 1].gate) { await page.mouse.up(); await page.mouse.move(pts[i].x, pts[i].y); await page.mouse.down(); } else await page.mouse.move(pts[i].x, pts[i].y);
      }
      if (up) await page.mouse.up();
    };
    const wires = () => page.evaluate(() => MiniGames.round()._test.wires.map((w) => w.slice()));
    const way = (k) => page.evaluate((k) => MiniGames.round()._test.puzzle.wires[k].slice(), k);
    const w0 = await dots(0);
    await drag(w0);
    ok('10. a drag from a symbol to its twin joins them', JSON.stringify((await wires())[0]) === JSON.stringify(await way(0)));
    await page.mouse.click(w0[0].x, w0[0].y);
    ok('10. a tap on a symbol takes its wire off', (await wires())[0].length === 0);
    await drag([...w0.slice(0, 3), w0[1]]);
    ok('10. dragging back undoes', (await wires())[0].length === 2);
    await drag(w0);
    // A pair's wire, drawn over another's where the grid lets it.
    const crossed = await page.evaluate(() => {
      const t = MiniGames.round()._test, p = t.puzzle;
      for (let j = 0; j < p.pairs.length; j++) for (let k = 0; k < p.pairs.length; k++) for (const a of p.pairs[k]) for (const m of p.adj[a]) if (j !== k && p.wires[j].slice(1, -1).includes(m)) return { j, k, at: p.wires[j].indexOf(m), pts: [a, m].map((c) => { const q = document.querySelector('.lwBoard canvas').getBoundingClientRect(), [x, y] = t.spot(c); return { x: x + q.left, y: y + q.top }; }) };
      return null;
    });
    ok('10. (a wire beside a symbol of another pair, to cross)', !!crossed);
    if (crossed) {
      if (crossed.j) await drag(await dots(crossed.j));
      if (crossed.k === 0) await page.mouse.click(w0[0].x, w0[0].y);
      await drag(crossed.pts);
      const now = await wires();
      ok('10. a wire over another cuts it', now[crossed.k].length === 2 && now[crossed.j].length === (crossed.at > 1 ? crossed.at : 0), JSON.stringify(now));
      await page.click('.lwHint');
      ok('10. a hint cuts back a wire gone wrong', (await wires())[crossed.k].length === 0 && (await page.evaluate(() => document.querySelector('.lwNote').textContent.includes('went wrong'))));
    }
    await page.click('.lwHint');
    ok('10. with none wrong, it shows the next', await page.evaluate(() => document.querySelector('.lwNote').textContent === 'Try this one next.' && MiniGames.round()._test.hints === 2));
    await page.click('#gamePause');
    const at = await page.evaluate(() => document.querySelector('.lwTime').textContent);
    await page.waitForTimeout(1200);
    ok('10. Pause stops the clock', (await page.evaluate(() => document.querySelector('.lwTime').textContent)) === at);
    await page.click('#gameVeil');
    for (let l = 0; l < 3; l++) {
      await page.waitForFunction((l) => MiniGames.round()._test.level === l && !MiniGames.round()._test.done, l);
      const n = await page.evaluate(() => MiniGames.round()._test.puzzle.pairs.length);
      for (let k = 0; k < n; k++) await drag(await dots(k));
      ok(`10. puzzle ${l + 1} lights up when every pair is joined`, await page.evaluate(() => MiniGames.round()._test.done));
      if (l === 1) { // Paused as it shows it's done: it waits, then goes on.
        await page.click('#gamePause');
        await page.waitForTimeout(1300);
        ok('10. paused as it lights up, it waits', await page.evaluate(() => MiniGames.round()._test.level === 1));
        await page.click('#gameVeil');
      }
    }
    await page.waitForFunction(() => document.getElementById('gameVeil').dataset.kind === 'over');
    ok('10. the third ends the round, and pays', await page.evaluate(() => MiniGames.best('livewire') > 500 && document.getElementById('gameVeil').textContent.includes(`+${MiniGames.coins('livewire', MiniGames.best('livewire'))} uwuCoins`)));
    // Quit after one puzzle keeps what it paid.
    await page.click('#gameVeil [data-game-again]');
    await page.waitForFunction(() => MiniGames.round()?._test.level === 0);
    for (let k = 0; k < 4; k++) await drag(await dots(k));
    await page.waitForFunction(() => MiniGames.round()._test.level === 1);
    const purse = await page.evaluate(() => Coins.balance());
    await page.click('#gameQuit');
    ok('10. Quit pays for the puzzles done', await page.evaluate((had) => Coins.balance() - had === MiniGames.coins('livewire', Number(document.getElementById('gameScore').textContent)) && Coins.balance() > had, purse));
    // Each kind of puzzle, played by hand to its end; the board stays put as the note over it changes.
    const kinds = [[1, false, 'mix'], [1, true, 'plain'], [1, true, 'mix'], [2, false, 'two'], [2, false, 'parts'], [2, true, 'two'], [2, true, 'mix'], [2, true, 'portals']];
    for (const [level, diagonal, twist] of kinds) {
      await page.evaluate((w) => { MiniGames.round()._test.want = w; }, { diagonal, twist });
      if (await page.evaluate(() => document.getElementById('gameVeil').hidden)) await page.click('#gameRestart'); else await page.click('#gameVeil [data-game-again]');
      for (let l = 0; l <= level; l++) {
        await page.waitForFunction((l) => MiniGames.round()?._test?.level === l && !MiniGames.round()._test.done, l);
        const n = await page.evaluate(() => MiniGames.round()._test.puzzle.pairs.length), before = await page.evaluate(() => JSON.stringify(MiniGames.round()._test.spot(MiniGames.round()._test.puzzle.pairs[0][0])));
        for (let k = 0; k < n; k++) {
          await drag(await dots(k));
          if (!k && l === level) ok(`10. ${diagonal ? 'diagonal' : 'square'} ${twist}: the board stays put`, await page.evaluate((was) => JSON.stringify(MiniGames.round()._test.spot(MiniGames.round()._test.puzzle.pairs[0][0])) === was, before));
        }
      }
      ok(`10. ${diagonal ? 'diagonal' : 'square'} ${twist} (puzzle ${level + 1}): played to its end`, await page.evaluate(() => MiniGames.round()._test.done), JSON.stringify(await wires()));
    }
    // A mix: a tap on the triangle takes purple off, and then red and blue.
    await page.evaluate(() => { MiniGames.round()._test.want = { diagonal: false, twist: 'mix' }; });
    await page.click('#gameRestart');
    await page.waitForFunction(() => MiniGames.round()?._test?.level === 0);
    for (let k = 0; k < 4; k++) await drag(await dots(k));
    await page.waitForFunction(() => MiniGames.round()._test.level === 1);
    const mix = await page.evaluate(() => { const { puzzle, kinds } = MiniGames.round()._test; return { ...puzzle.mix, kinds: [puzzle.mix.red, puzzle.mix.blue, puzzle.mix.purple].map((k) => kinds[k][0]).join() }; });
    ok('10. a mix is a circle, a square and triangles', mix.kinds === 'circle,square,triangle', mix.kinds);
    const says = () => page.evaluate(() => document.querySelector('.lwNote').textContent.startsWith('Join red and blue'));
    ok('10. and says so', await says());
    await drag(await dots(mix.purple));
    await drag((await dots(mix.purple)).reverse());
    ok('10. purple is locked before red and blue', (await wires())[mix.purple].length === 0);
    await drag(await dots(mix.red));
    await drag(await dots(mix.purple));
    ok('10. and with red alone, the rule still up', (await wires())[mix.purple].length === 0 && (await wires())[mix.red].length > 2 && await says());
    await drag(await dots(mix.blue));
    ok('10. with both it unlocks, and the rule goes', await page.evaluate(() => document.querySelector('.lwNote').textContent === ''));
    await drag(await dots(mix.purple));
    const blue = (await dots(mix.blue))[0];
    const drawn = (await wires())[mix.purple].length;
    await page.mouse.click(blue.x, blue.y);
    ok('10. blue taken off locks it again, its wire gone', drawn > 2 && (await wires())[mix.purple].length === 0 && await says());
    await drag(await dots(mix.blue));
    await drag(await dots(mix.purple));
    const joined3 = await wires();
    const hub = (await dots(mix.purple))[0];
    await page.mouse.click(hub.x, hub.y);
    const two = await wires();
    await page.mouse.click(hub.x, hub.y);
    const none = await wires();
    ok('10. red, blue and purple meet; taps take purple off, then the other two', [mix.red, mix.blue, mix.purple].every((k) => joined3[k].length > 2) && !two[mix.purple].length && two[mix.red].length > 2 && two[mix.blue].length > 2 && !none[mix.red].length && !none[mix.blue].length, JSON.stringify([joined3, two, none]));
    // A key in the middle of a drag is let go by.
    const mid = await dots(mix.red);
    await drag(mid.slice(0, 3), false);
    await page.keyboard.press('Backspace');
    await page.mouse.move(mid[1].x, mid[1].y);
    await page.mouse.up();
    ok('10. a key during a drag does nothing', (await wires())[mix.red].length === 2);
    // Paused: Enter on Quit is Quit's; then Enter plays again.
    await page.click('#gamePause');
    await page.focus('#gameQuit');
    await page.keyboard.press('Enter');
    ok('10. paused, Enter on Quit ends the round', await page.evaluate(() => document.getElementById('gameVeil').dataset.kind === 'over'));
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => document.getElementById('gameVeil').hidden, null, { timeout: 3000 }).catch(() => {});
    ok('10. and Enter plays again', await page.evaluate(() => document.getElementById('gameVeil').hidden && MiniGames.round()._test.level === 0));
    // The key that ends a pause is only the pause's: the wire on the board stays.
    await drag(await dots(0));
    const kept = JSON.stringify(await wires());
    for (const key of ['Space', 'Enter']) {
      await page.evaluate(() => document.activeElement.blur());
      await page.keyboard.press('p');
      await page.keyboard.press(key);
      ok(`10. ${key} after a pause carries on, and leaves the wires alone`, (await page.evaluate(() => document.getElementById('gameVeil').hidden)) && JSON.stringify(await wires()) === kept, JSON.stringify(await wires()));
    }
    // Hint by pointer keeps Space for the wires; held down, H is one hint.
    await page.click('.lwHint');
    await page.keyboard.press('Space');
    await page.keyboard.down('h'); await page.keyboard.down('h'); await page.keyboard.down('h'); await page.keyboard.up('h');
    ok('10. Space after a tap on Hint isn’t another, and H held is one', (await page.evaluate(() => MiniGames.round()._test.hints)) === 2);
    await close(page);
    // By keys alone: a plain one, then a diagonal one, leaning with Shift.
    page = await open({ seed: 7 });
    await page.evaluate(() => openSettings('help'));
    await page.click('#settingsGames');
    await page.click('#gamesPicker [data-game="livewire"]');
    await page.waitForFunction(() => MiniGames.round()?._test);
    await page.evaluate(() => { MiniGames.round()._test.want = { diagonal: true, twist: 'portals' }; });
    await page.click('#gameRestart');
    await page.evaluate(() => document.activeElement.blur());
    await page.waitForFunction(() => MiniGames.round()?._test?.level === 0);
    // Walks the ring to a dot, then draws a wire with it.
    const byKeys = async (k) => {
      const plan = await page.evaluate((k) => {
        const { puzzle: p } = MiniGames.round()._test;
        return p.wires[k].map((c, i, w) => {
          if (!i || p.portals.some((g) => g.includes(c) && g.includes(w[i - 1]))) return null;
          const [a, b] = [p.xy[w[i - 1]], p.xy[c]], dx = b[0] - a[0], dy = b[1] - a[1];
          const wide = p.diagonal && p.flip ? Math.abs(dx) > 0.1 : Math.abs(dy) < 0.1;
          const lean = p.diagonal && (p.flip ? dx && dy < 0 : dy && dx < 0);
          return { key: wide ? (dx > 0 ? 'ArrowRight' : 'ArrowLeft') : dy > 0 ? 'ArrowDown' : 'ArrowUp', shift: !!lean && Math.abs(dx) > 0.1 && Math.abs(dy) > 0.1 };
        });
      }, k);
      for (const s of plan) if (s) await page.keyboard.press(s.shift ? `Shift+${s.key}` : s.key);
    };
    await page.keyboard.press('Space');
    await byKeys(0);
    ok('10. by keys: Space, then the arrows', JSON.stringify((await wires())[0]) === JSON.stringify(await way(0)), JSON.stringify(await wires()));
    await page.keyboard.press('Backspace');
    ok('10. and Backspace takes it off', (await wires())[0].length === 0);
    for (let k = 0; k < 4; k++) await drag(await dots(k));
    await page.waitForFunction(() => MiniGames.round()._test.level === 1);
    await page.keyboard.press('Space');
    await byKeys(0);
    ok('10. by keys on a diagonal board, through its portals', JSON.stringify((await wires())[0]) === JSON.stringify(await way(0)), JSON.stringify([await wires(), await way(0)]));
    await close(page);
  }

  // ---------- 11. Flow ----------
  if (!ONLY.length || ONLY.includes('flow')) {
    page = await open({ seed: 7 });
    await page.evaluate(() => openSettings('help'));
    await page.click('#settingsGames');
    await page.click('#gamesPicker [data-game="flow"]');
    await page.waitForFunction(() => MiniGames.round()?._test);
    const made = await page.evaluate(() => {
      const { LEVELS, Maker, solve } = MiniGames.round()._test, bad = [];
      LEVELS.forEach((l) => {
        for (let i = 0; i < 40; i++) {
          const p = new Maker(l, Math.random).finish(), ways = solve(p, 3);
          const one = ways?.length === 1 && ways[0].join() === p.way.join() && new Set(p.way).size === l.n * l.n;
          const run = p.way.every((c, k) => !k || p.adj[p.way[k - 1]].includes(c));
          const at = p.stops.map((c) => p.way.indexOf(c));
          const order = at[0] === 0 && at[at.length - 1] === l.n * l.n - 1 && at.every((v, k) => !k || v >= at[k - 1] + 2);
          const walls = p.walls.every(([a, b]) => !p.adj[a].includes(b) && !p.adj[b].includes(a));
          if (!one || !run || !order || !walls || p.stops.length < l.numbers[0] || p.stops.length > l.numbers[1]) bad.push(`${l.n}/${i}`);
        }
      });
      return bad;
    });
    ok('11. 120 puzzles: solvable, one way only, over every square, the numbers in order', made.length === 0, made.join());
    // Netflix's own of 29 December 2026: the solver finds its one answer.
    ok('11. the original’s board has one answer', await page.evaluate(() => {
      const { solve, squares } = MiniGames.round()._test, adj = squares(5);
      for (const [a, b] of [[16, 17], [17, 18], [22, 23]]) { adj[a] = adj[a].filter((m) => m !== b); adj[b] = adj[b].filter((m) => m !== a); }
      return solve({ adj, stops: [18, 17, 13, 11, 16] }, 9).map((w) => w.join()).join('|') === '18,23,24,19,14,9,4,3,2,1,0,5,10,15,20,21,22,17,12,13,8,7,6,11,16';
    }));
    ok('11. points: speed pays, hints cost', await page.evaluate(() => { const { LEVELS, pointsFor } = MiniGames.round()._test; return LEVELS.reduce((n, l) => n + pointsFor(l, 1, 0), 0) === 900 && pointsFor(LEVELS[0], 80, 0) === 60 && pointsFor(LEVELS[0], 1, 9) === 38; }));
    const at = (cs) => page.evaluate((cs) => { const q = document.querySelector('.flBoard canvas').getBoundingClientRect(); return cs.map((c) => { const [x, y] = MiniGames.round()._test.spot(c); return [x + q.left, y + q.top]; }); }, cs);
    const drag = async (cs, steps = 1) => {
      const pts = await at(cs);
      await page.mouse.move(...pts[0]);
      await page.mouse.down();
      for (const q of pts.slice(1)) await page.mouse.move(...q, { steps });
      await page.mouse.up();
    };
    const path = () => page.evaluate(() => MiniGames.round()._test.path.slice());
    const note = () => page.evaluate(() => document.querySelector('.flNote').textContent);
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    const pz = () => page.evaluate(() => { const { way, stops, walls, adj, n } = MiniGames.round()._test.puzzle; return { way, stops, walls, adj, n }; });
    let p = await pz();
    ok('11. the line starts at 1', same(await path(), [p.stops[0]]) && (await page.evaluate(() => document.querySelector('.flUndo').disabled)));
    await drag(p.way.slice(0, 8));
    ok('11. a drag from 1 fills squares', same(await path(), p.way.slice(0, 8)), JSON.stringify(await path()));
    await page.click('.flUndo');
    ok('11. Undo takes the stroke back', same(await path(), [p.stops[0]]));
    await drag([...p.way.slice(0, 6), p.way[4], p.way[3]]);
    ok('11. dragging back undoes', same(await path(), p.way.slice(0, 4)));
    await drag(p.way.slice(3, 9));
    await drag([p.way[2]]);
    ok('11. a touch on the line goes back to there', same(await path(), p.way.slice(0, 3)));
    await page.click('.flUndo');
    ok('11. and Undo brings it back', same(await path(), p.way.slice(0, 9)));
    await drag([p.way[0]]);
    // The way on's right; then a wrong turn, which the hint cuts back.
    await page.click('.flHint');
    ok('11. with nothing wrong, a hint shows the way', (await note()) === 'Go this way next.');
    const wrong = await page.evaluate(() => {
      const { puzzle: q } = MiniGames.round()._test;
      for (let k = 0; k < q.way.length - 1; k++) for (const m of q.adj[q.way[k]]) if (m !== q.way[k + 1] && !q.way.slice(0, k).includes(m) && !q.stops.includes(m)) return { k, m };
      return null;
    });
    await drag([...p.way.slice(0, wrong.k + 1), wrong.m]);
    ok('11. (a wrong turn)', same(await path(), [...p.way.slice(0, wrong.k + 1), wrong.m]));
    await page.click('.flHint');
    ok('11. a hint cuts it back to where it was right', same(await path(), p.way.slice(0, wrong.k + 1)) && (await note()).includes('Cut back') && (await page.evaluate(() => MiniGames.round()._test.hints)) === 2);
    // Keys.
    await drag([p.way[0]]);
    const arrow = (a, b) => ({ 1: 'ArrowRight', '-1': 'ArrowLeft', [p.n]: 'ArrowDown', [-p.n]: 'ArrowUp' })[b - a];
    for (let i = 1; i < 4; i++) await page.keyboard.press(arrow(p.way[i - 1], p.way[i]));
    ok('11. by the arrows', same(await path(), p.way.slice(0, 4)));
    await page.keyboard.press(arrow(p.way[3], p.way[2]));
    ok('11. back over itself, too', same(await path(), p.way.slice(0, 3)));
    await page.keyboard.press('Backspace');
    ok('11. Backspace undoes the last one', same(await path(), p.way.slice(0, 4)));
    await page.click('#gamePause');
    const time = await page.evaluate(() => document.querySelector('.flTime').textContent);
    await page.waitForTimeout(1200);
    ok('11. Pause stops the clock', (await page.evaluate(() => document.querySelector('.flTime').textContent)) === time);
    await page.click('#gameVeil');
    for (let l = 0; l < 3; l++) {
      await page.waitForFunction((l) => MiniGames.round()._test.level === l && !MiniGames.round()._test.done, l);
      p = await pz();
      ok(`11. puzzle ${l + 1} is ${5 + l} by ${5 + l}`, p.n === 5 + l && p.way.length === (5 + l) ** 2);
      // Every wall and every number, tried from each side with the line just there.
      const through = await page.evaluate(async () => {
        const t = MiniGames.round()._test, q = t.puzzle, el = document.querySelector('.flBoard canvas'), box = el.getBoundingClientRect();
        const send = (type, c) => { const [x, y] = t.spot(c); el.dispatchEvent(new PointerEvent(type, { pointerId: 9, button: type === 'pointermove' ? -1 : 0, clientX: x + box.left, clientY: y + box.top, bubbles: true })); };
        const bad = [];
        const tries = [...q.walls.flatMap(([a, b]) => [[a, b], [b, a]]), ...q.stops.slice(2).flatMap((c) => q.adj[c].map((a) => [a, c]))];
        for (const [a, b] of tries) {
          const i = q.way.indexOf(a), j = q.way.indexOf(b);
          if (j <= i + 1) continue; // already over it, or its own next one
          send('pointerdown', q.way[0]); for (const c of q.way.slice(1, i + 1)) send('pointermove', c); send('pointermove', b); send('pointerup', b);
          const wall = q.walls.some((w) => w.includes(a) && w.includes(b)), due = q.stops.find((c) => q.way.indexOf(c) > i);
          if (t.path.length !== i + 1 && (wall || (q.stops.includes(b) && due !== b))) bad.push([a, b]);
        }
        send('pointerdown', q.way[0]); send('pointerup', q.way[0]);
        return { bad, n: tries.length };
      });
      ok(`11. no way through its walls, or to a number out of turn (${through.n} tried)`, through.bad.length === 0, JSON.stringify(through.bad));
      await drag(p.way, l === 1 ? 3 : 1);
      ok(`11. puzzle ${l + 1} is done once every square's filled`, await page.evaluate(() => MiniGames.round()._test.done), JSON.stringify(await path()));
    }
    await page.waitForFunction(() => document.getElementById('gameVeil').dataset.kind === 'over');
    ok('11. the third ends the round, and pays', await page.evaluate(() => MiniGames.best('flow') > 500 && document.getElementById('gameVeil').textContent.includes(`+${MiniGames.coins('flow', MiniGames.best('flow'))} uwuCoins`)));
    await page.click('#gameVeil [data-game-again]');
    await page.waitForFunction(() => MiniGames.round()?._test.level === 0);
    await drag((await pz()).way);
    await page.waitForFunction(() => MiniGames.round()._test.level === 1);
    const purse = await page.evaluate(() => Coins.balance());
    await page.click('#gameQuit');
    ok('11. Quit pays for the puzzles done', await page.evaluate((had) => Coins.balance() > had && Coins.balance() - had === MiniGames.coins('flow', Number(document.getElementById('gameScore').textContent)), purse));
    await close(page);
  }

  // ---------- 12. Queens ----------
  if (!ONLY.length || ONLY.includes('queens')) {
    page = await open({ seed: 7 });
    await page.evaluate(() => openSettings('help'));
    await page.click('#settingsGames');
    await page.click('#gamesPicker [data-game="queens"]');
    await page.waitForFunction(() => MiniGames.round()?._test);
    const made = await page.evaluate(() => {
      const { LEVELS, Maker, solve, logic } = MiniGames.round()._test, bad = [];
      LEVELS.forEach((l) => {
        for (let i = 0; i < 40; i++) {
          const p = new Maker(l, Math.random).finish(), ways = solve(p, 3), n = l.n;
          const whole = Array.from({ length: n }, (_, k) => k).every((k) => {
            const mine = p.colour.map((x, c) => (x === k ? c : -1)).filter((c) => c >= 0), seen = new Set([mine[0]]), todo = [mine[0]];
            while (todo.length) { const c = todo.pop(); for (const m of [c - n, c + n, c % n ? c - 1 : -1, c % n < n - 1 ? c + 1 : -1]) if (p.colour[m] === k && !seen.has(m)) { seen.add(m); todo.push(m); } }
            return mine.length && seen.size === mine.length;
          });
          if (ways.length !== 1 || ways[0].join() !== p.crowns.join() || !logic(p) || !whole) bad.push(`${n}/${i}`);
        }
      });
      return bad;
    });
    ok('12. 120 puzzles: one answer, by reasoning alone, every colour in one piece', made.length === 0, made.join());
    // Netflix's own of 29 December 2026.
    ok('12. the original’s board has its one answer', await page.evaluate(() => {
      const { solve, logic } = MiniGames.round()._test;
      const p = { n: 7, colour: [...'PPPBBGGPPOOOGGPPOYOGGRPOOOLLRRRROLLRROOOLLRRRRRRR'].map((c) => 'PBGOYRL'.indexOf(c)) };
      return logic(p) && solve(p, 9).map((w) => w.join()).join('|') === '4,6,3,1,5,2,0';
    }));
    ok('12. points: speed pays, hints cost', await page.evaluate(() => { const { LEVELS, pointsFor } = MiniGames.round()._test; return LEVELS.reduce((n, l) => n + pointsFor(l, 1, 0), 0) === 900 && pointsFor(LEVELS[0], 120, 0) === 60 && pointsFor(LEVELS[0], 1, 9) === 38; }));
    ok('12. white marks read on every colour, 3:1 or more', await page.evaluate(() => MiniGames.round()._test.COLOURS.every((h) => {
      const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
      return 1.05 / (0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05) >= 3;
    })));
    const at = (cs) => page.evaluate((cs) => { const q = document.querySelector('.qnBoard canvas').getBoundingClientRect(); return cs.map((c) => { const [x, y] = MiniGames.round()._test.spot(c); return [x + q.left, y + q.top]; }); }, cs);
    const tap = async (c, times = 1) => { const [q] = await at([c]); for (let i = 0; i < times; i++) await page.mouse.click(...q); };
    const slow = () => page.waitForTimeout(360);
    const drag = async (cs) => { const pts = await at(cs); await page.mouse.move(...pts[0]); await page.mouse.down(); for (const q of pts.slice(1)) await page.mouse.move(...q); await page.mouse.up(); };
    const shows = () => page.evaluate(() => { const t = MiniGames.round()._test; return t.marks.map((_, c) => t.shows(c)).join(''); });
    const show = (c) => page.evaluate((c) => MiniGames.round()._test.shows(c), c);
    const note = () => page.evaluate(() => document.querySelector('.qnNote').textContent);
    const answer = () => page.evaluate(() => { const { crowns, n } = MiniGames.round()._test.puzzle; return crowns.map((x, r) => r * n + x); });
    const solve = async () => { for (const c of await answer()) if ((await show(c)) !== 2) await tap(c, 2); };
    const none = '0'.repeat(36);
    let q = await answer();
    await tap(q[2]); await slow();
    ok('12. a tap draws an X', (await show(q[2])) === 1);
    await tap(q[2]); await slow();
    ok('12. the next, a crown, with its own X’s', (await show(q[2])) === 2 && await page.evaluate((c) => { const t = MiniGames.round()._test, s = new Set(t.shuts(t.puzzle)[c]); return t.marks.every((_, m) => m === c || (t.shows(m) === 1) === s.has(m)); }, q[2]));
    await tap(q[2]); await slow();
    ok('12. a third clears it, and its X’s', (await shows()) === none);
    await tap(q[2], 2);
    ok('12. a double tap draws a crown', (await show(q[2])) === 2);
    await tap(q[2]); await slow();
    ok('12. a quick third clears it', (await shows()) === none);
    await tap(q[2]); await slow(); await tap(q[2], 2);
    ok('12. a double tap on an X leaves a crown', (await show(q[2])) === 2);
    await page.click('.qnUndo');
    ok('12. Undo', (await show(q[2])) === 1);
    await page.click('.qnUndo'); await slow();
    await drag([0, 1, 2, 3]);
    ok('12. a drag draws X’s', (await shows()) === `1111${'0'.repeat(32)}`, await shows());
    await drag([1, 2]);
    ok('12. from an X, it rubs them out', (await shows()) === `1001${'0'.repeat(32)}`, await shows());
    await page.click('.qnUndo'); await page.click('.qnUndo');
    ok('12. Undo takes a drag back whole', (await shows()) === none);
    const wrong = await page.evaluate((a) => { const t = MiniGames.round()._test; return t.shuts(t.puzzle)[a[0]].find((c) => !a.includes(c)); }, q);
    await tap(q[0], 2); await slow(); await tap(wrong);
    ok('12. crowns that clash are said', (await show(wrong)) === 2 && (await note()).startsWith('The red crowns clash'), await note());
    await page.click('.qnHint');
    ok('12. a hint takes off what can’t be right', (await show(q[0])) === 2 && (await show(wrong)) === 1 && (await note()).includes('taken off'));
    await page.click('.qnHint');
    ok('12. then rings where a crown goes', q.slice(1).includes(await page.evaluate(() => MiniGames.round()._test.tip)) && (await page.evaluate(() => MiniGames.round()._test.hints)) === 2);
    await page.click('.qnUndo'); await page.click('.qnUndo'); await page.click('.qnUndo'); await page.click('.qnUndo');
    // Keys: the first arrow only shows the ring.
    for (const k of ['ArrowRight', 'ArrowRight', 'ArrowDown', 'ArrowUp', 'ArrowUp', 'Space', 'Space']) await page.keyboard.press(k);
    ok('12. by keys', (await page.evaluate(() => MiniGames.round()._test.keyAt)) === 1 && (await show(1)) === 2, await shows());
    await page.keyboard.press('Backspace'); await page.keyboard.press('Backspace');
    ok('12. Backspace undoes', (await shows()) === none, await shows());
    await page.click('#gamePause');
    const time = await page.evaluate(() => document.querySelector('.qnTime').textContent);
    await page.waitForTimeout(1200);
    ok('12. Pause stops the clock', (await page.evaluate(() => document.querySelector('.qnTime').textContent)) === time);
    await page.click('#gameVeil');
    for (let l = 0; l < 3; l++) {
      await page.waitForFunction((l) => MiniGames.round()._test.level === l && !MiniGames.round()._test.done, l);
      ok(`12. puzzle ${l + 1} is ${6 + l} by ${6 + l}`, (await answer()).length === 6 + l);
      await solve();
      ok(`12. puzzle ${l + 1} is done once every crown's in place`, await page.evaluate(() => MiniGames.round()._test.done));
    }
    await page.waitForFunction(() => document.getElementById('gameVeil').dataset.kind === 'over');
    ok('12. the third ends the round, and pays', await page.evaluate(() => MiniGames.best('queens') > 500 && document.getElementById('gameVeil').textContent.includes(`+${MiniGames.coins('queens', MiniGames.best('queens'))} uwuCoins`)));
    await page.click('#gameVeil [data-game-again]');
    await page.waitForFunction(() => MiniGames.round()?._test.level === 0);
    await solve();
    await page.waitForFunction(() => MiniGames.round()._test.level === 1);
    const purse = await page.evaluate(() => Coins.balance());
    await page.click('#gameQuit');
    ok('12. Quit pays for the puzzles done', await page.evaluate((had) => Coins.balance() > had && Coins.balance() - had === MiniGames.coins('queens', Number(document.getElementById('gameScore').textContent)), purse));
    await close(page);
  }

  // ---------- 13. errors ----------
  ok('13. no errors on the page', errors.length === 0, errors.join(' | '));
  await browser.close();
  console.log(fails ? `\n${fails} failed` : '\nAll passed');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
