// The greeting at the top of the home page wraps rather than running off a phone's screen
// (main-site/style.css, .brand h1), in Chrome under Playwright, from this checkout.
//
//   node scripts/greeting-wrap-test.cjs
//
// Needs Playwright as scripts/setup-test.cjs does (PLAYWRIGHT=<path>, or a global install), and
// CHROME=<path to Chrome> if Playwright has no Chromium. Takes the greeting's words as they are
// (script.js picks them); this only sets a long name or a long greeting and measures.
//
// What it checks, at 320, 360 and 412 px wide, English and Tamil, with a long name and a long
// greeting ("Happy Lunar New Year" plus a long name, and a name with no spaces), and on a birthday:
//   1. The greeting is wholly inside its box and the screen: nothing cut off or overflowing.
//   2. It is taller than one line when it's too wide for one, so it wrapped.
//   3. "Made with ♥ by Augy" stays below it and fully on screen.
//   4. The page doesn't scroll sideways.
const path = require('path');
const fs = require('fs');
let playwright;
try { playwright = require(process.env.PLAYWRIGHT || 'playwright'); } catch {
  try { playwright = require('playwright-core'); } catch {
    playwright = require(path.join(require('child_process').execSync('npm root -g').toString().trim(), 'playwright'));
  }
}
const SITE = path.resolve(__dirname, '../main-site');
const ORIGIN = 'https://sgbus.test';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };
let fails = 0;
const ok = (name, cond, extra = '') => { console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${extra && !cond ? ` :: ${extra}` : ''}`); if (!cond) fails++; };

const NAMES = ['Sam', 'Bartholomew Montgomery-Featherstonehaugh', 'Supercalifragilisticexpialidocious-Nameless'];

(async () => {
  const browser = await playwright.chromium.launch({ headless: true, ...(process.env.CHROME && { executablePath: process.env.CHROME }) });
  const shots = process.env.SHOTS;
  for (const lang of ['en', 'ta']) {
    for (const width of [320, 360, 412]) {
      for (const [mode, at, birthday] of [['plain', null, false], ['lunar', '2027-02-06T12:00:00+08:00', false], ['birthday', null, true]]) {
        if (lang === 'ta' && mode === 'lunar') continue; // the Lunar New Year wish is English and Chinese only
        for (const name of NAMES) {
          const context = await browser.newContext({ viewport: { width, height: 760 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
          if (at) await context.clock.setFixedTime(new Date(at));
          await context.addInitScript(([lang, name, birthday]) => {
            if (sessionStorage.getItem('seeded')) return;
            sessionStorage.setItem('seeded', '1');
            localStorage.clear();
            for (const [k, v] of Object.entries({ sgbus_first_run: 'done', sgbus_setup: 'done', sgbus_first_run_again: '1', sgbus_tour: 'done', sgbus_lang: lang, sgbus_name: name, fireworks: 'off', sgbus_fireworks: 'off', sgbus_snow: 'off' })) localStorage.setItem(k, v);
            localStorage.setItem('sgbus_tours', JSON.stringify(['glance', 'timings', 'favs', 'nav', 'alerts', 'trips', 'places', 'explorer']));
            localStorage.setItem('sgbus_retrofit', JSON.stringify({ at: 0, trips: 0, coins: 0, feats: [] }));
            if (birthday) { const d = new Date(); localStorage.setItem('sgbus_birthday', `1990-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`); }
          }, [lang, name, birthday]);
          await context.route(`${ORIGIN}/**`, async (route) => {
            const url = new URL(route.request().url());
            if (url.pathname.startsWith('/api/')) return route.fulfill({ status: 404, contentType: 'application/json', body: '{}' });
            const file = path.join(SITE, url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname));
            if (!file.startsWith(SITE) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return route.fulfill({ status: 404, body: '' });
            return route.fulfill({ status: 200, contentType: TYPES[path.extname(file)] || 'application/octet-stream', body: fs.readFileSync(file) });
          });
          await context.route(/^(?!https:\/\/sgbus\.test\/)/, (route) => route.fulfill({ status: 404, body: '' }));
          const page = await context.newPage();
          await page.goto(`${ORIGIN}/`);
          await page.waitForFunction(() => window.MainScreen && document.querySelector('#greeting')?.textContent && document.querySelector('#greeting').textContent !== 'Singapore Bus Timings');
          await page.waitForTimeout(300);
          const g = await page.evaluate(() => {
            const h = document.querySelector('#greeting'), box = document.querySelector('.brand-text').getBoundingClientRect(), sub = document.querySelector('#madeWith').getBoundingClientRect();
            const range = document.createRange(); range.selectNodeContents(h);
            const text = [...range.getClientRects()];
            const hr = h.getBoundingClientRect(), cs = getComputedStyle(h);
            const oneLine = parseFloat(cs.lineHeight) * 1.5;
            return {
              text: h.textContent, lines: Math.round(hr.height / parseFloat(cs.lineHeight)),
              inBox: text.every((r) => r.left >= box.left - 1 && r.right <= box.right + 1),
              clipped: h.scrollWidth > h.clientWidth + 1 || h.scrollHeight > h.clientHeight + 1,
              onScreen: text.every((r) => r.right <= window.innerWidth + 0.5 && r.left >= 0),
              subBelow: sub.top >= hr.bottom - 1 && sub.right <= window.innerWidth + 0.5 && sub.left >= 0,
              pageScrollsSideways: document.documentElement.scrollWidth > window.innerWidth,
              tall: hr.height > oneLine,
            };
          });
          const tag = `${lang} ${width}px ${mode} "${name.slice(0, 14)}…"`;
          ok(`1. ${tag}: inside its box and the screen, not clipped`, g.inBox && g.onScreen && !g.clipped, JSON.stringify(g));
          ok(`3. ${tag}: "Made with" below it, on screen`, g.subBelow, JSON.stringify(g));
          ok(`4. ${tag}: no sideways scroll`, !g.pageScrollsSideways, JSON.stringify(g));
          if (name.length > 20 && width <= 360) ok(`2. ${tag}: a long one wraps onto more lines`, g.tall, JSON.stringify(g));
          if (shots && name.length > 20 && name.length < 45) await page.screenshot({ path: path.join(shots, `greet-${lang}-${width}-${mode}.png`), clip: { x: 0, y: 0, width, height: 140 } });
          await context.close();
        }
      }
    }
  }
  await browser.close();
  console.log(fails ? `${fails} failed` : 'all passed');
  process.exit(fails ? 1 : 0);
})().catch((err) => { console.error(err); process.exit(1); });
