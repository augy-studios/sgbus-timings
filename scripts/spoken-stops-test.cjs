// Spoken stops on the website (js/speak.js, js/trip.js's speakProgress): with Settings' Spoken
// stops on, a ride says each next stop as you pass it, then the Get Off Alert in place of it, in
// the phone's voice (speechSynthesis, faked here to hear what's said); off, nothing's said. The
// setting is in Trips and alerts, and says a sample as it's turned on.
//
//   node scripts/spoken-stops-test.cjs
//
// Needs Playwright as scripts/trip-board-times-test.cjs does.
//
// What it checks:
//   1. The setting: there, off at first; turned on, it's kept and says a sample.
//   2. A bus ride: each next stop as you pass it, then the Get Off Alert, nothing twice.
//   3. In Chinese, with a Chinese voice: said in Chinese, in that voice.
//   4. Off: nothing said, and the alert as ever.
//   5. No errors.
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

const SITE = path.resolve(__dirname, '../main-site');
const ORIGIN = 'https://sgbus.test';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };

let failures = 0;
function ok(name, cond, extra = '') {
  console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${extra && !cond ? ` :: ${extra}` : ''}`);
  if (!cond) failures++;
}

// Stops about 400 m apart along a straight road north.
const PTS = Array.from({ length: 8 }, (_, i) => [1.30 + i * 0.0036, 103.80]);
const LEGS = [{ kind: 'bus', label: '65', service: '65', to: 'S7', points: PTS, names: PTS.map((_, i) => `S${i}`), minutes: 14, wait: 0 }];

(async () => {
  const browser = await playwright.chromium.launch({ headless: true, ...(process.env.CHROME && { executablePath: process.env.CHROME }) });
  const errors = [];

  async function open({ speak, lang } = {}) {
    const context = await browser.newContext({ viewport: { width: 400, height: 860 }, geolocation: { latitude: PTS[0][0], longitude: PTS[0][1], accuracy: 10 }, permissions: ['geolocation'], serviceWorkers: 'block' });
    await context.addInitScript(({ speak, lang }) => {
      if (!sessionStorage.getItem('seeded')) {
        sessionStorage.setItem('seeded', '1');
        for (const [k, v] of Object.entries({ sgbus_gta6_offer: '1', sgbus_ikea_offer: '1', sgbus_share_tip: '1', sgbus_tour: 'done', sgbus_hold_hint: '1',
          sgbus_tours: JSON.stringify(['glance', 'timings', 'favs', 'nav', 'alerts', 'trips', 'places', 'explorer']) })) localStorage.setItem(k, v);
        if (speak != null) localStorage.setItem('sgbus_speak_stops', JSON.stringify(speak));
        if (lang) localStorage.setItem('sgbus_lang', lang);
      }
      // The phone's voice, faked: what's said, with its language and voice, kept to look at.
      window.__said = [];
      const voices = [{ lang: 'en-GB', name: 'English' }, { lang: 'zh-CN', name: 'Chinese' }];
      window.SpeechSynthesisUtterance = function (text) { this.text = text; };
      Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: { getVoices: () => voices, speak: (u) => window.__said.push({ text: u.text, lang: u.lang, voice: u.voice?.name || null }) } });
    }, { speak, lang });
    await context.route(`${ORIGIN}/**`, async (route) => {
      const url = new URL(route.request().url());
      if (url.pathname.startsWith('/api/')) return route.fulfill({ status: 404, contentType: 'application/json', body: '{}' });
      const file = path.join(SITE, url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname));
      if (!file.startsWith(SITE) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return route.fulfill({ status: 404, body: '' });
      return route.fulfill({ status: 200, contentType: TYPES[path.extname(file)] || 'application/octet-stream', body: fs.readFileSync(file) });
    });
    await context.route(/^(?!https:\/\/sgbus\.test\/)/, (route) => route.fulfill({ status: 404, body: '' }));
    const page = await context.newPage();
    page.on('pageerror', (e) => errors.push(String(e.message)));
    await page.clock.install({ time: new Date('2026-12-03T09:00:00+08:00') });
    await page.goto(`${ORIGIN}/`);
    await page.waitForFunction(() => window.Trip && window.MainScreen && window.I18n && window.Speak);
    await page.evaluate(() => { document.querySelectorAll('.modal-backdrop:not(.hidden):not(.docked)').forEach((m) => window.closeModal(m.id)); document.body.classList.remove('touring'); });
    return { context, page };
  }

  // The ride: a fix at each stop in turn, a minute apart.
  async function ride(context, page, stops) {
    await page.evaluate((legs) => Trip.start({ title: 'Test', legs }), LEGS);
    for (const s of stops) {
      await context.setGeolocation({ latitude: PTS[s][0], longitude: PTS[s][1], accuracy: 10 });
      await page.clock.runFor(60e3);
    }
    await page.clock.runFor(2e3);
    return page.evaluate(() => window.__said.map((s) => s.text));
  }

  {
    const { context, page } = await open();
    const setting = await page.evaluate(() => ({ shown: !document.getElementById('speakSetting').hidden, on: Speak.on(), off: document.querySelector('[data-speak="off"]').getAttribute('aria-pressed') }));
    ok('1. the setting is there, off at first', setting.shown && !setting.on && setting.off === 'true', JSON.stringify(setting));
    await page.evaluate(() => document.querySelector('[data-speak="on"]').click());
    const after = await page.evaluate(() => ({ kept: localStorage.getItem('sgbus_speak_stops'), said: window.__said.map((s) => s.text) }));
    ok('1. turned on: kept, and a sample said', after.kept === 'true' && /^Stops will be said like this/.test(after.said[0] || ''), JSON.stringify(after));
    await context.close();
  }

  {
    const { context, page } = await open({ speak: true });
    const said = await ride(context, page, [0, 1, 2, 3, 4, 5]);
    const stops = said.filter((t) => t.startsWith('Next stop:'));
    ok('2. each next stop as you pass it', stops.length >= 2 && stops.every((t, i) => i === 0 || Number(t.match(/S(\d)/)[1]) === Number(stops[i - 1].match(/S(\d)/)[1]) + 1) && stops.includes('Next stop: S4.'), JSON.stringify(said));
    ok('2. then the Get Off Alert, said', said.includes('Get off in 2 stops, at S7.'), JSON.stringify(said));
    ok('2. no next stop past where the alert takes over', !said.includes('Next stop: S6.') && !said.includes('Next stop: S7.'), JSON.stringify(said));
    ok('2. nothing said twice', new Set(said).size === said.length, JSON.stringify(said));
    await context.close();
  }

  {
    const { context, page } = await open({ speak: true, lang: 'zh-SG' });
    await ride(context, page, [0, 1, 2, 3]);
    const said = await page.evaluate(() => window.__said);
    ok('3. in Chinese, in the Chinese voice', said.length > 0 && said.every((s) => s.lang === 'zh-CN' && s.voice === 'Chinese') && said.some((s) => s.text.includes('S')), JSON.stringify(said));
    await context.close();
  }

  {
    const { context, page } = await open({ speak: false });
    const said = await ride(context, page, [0, 1, 2, 3, 4, 5]);
    const alerted = await page.evaluate(() => $('#tripBar')?.textContent || '');
    ok('4. off: nothing said', said.length === 0, JSON.stringify(said));
    ok('4. and the alert as ever', /Get off in 2 stops/.test(alerted), alerted.slice(0, 200));
    await context.close();
  }

  ok('5. no errors', !errors.length, errors.join(' | '));
  await browser.close();
  console.log(failures ? `${failures} failed` : 'All passed');
  process.exit(failures ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
