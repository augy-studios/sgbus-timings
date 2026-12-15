// Your year's story on the website (js/recap.js): the year's numbers from Your trips, every
// scene drawn, the story playing as it opens with the song, page by page as Spotify Wrapped's,
// a page shared as a picture, Save as video on its own, its buttons in Your trips, and the window
// each December.
//
//   node scripts/recap-test.cjs
//
// Needs Playwright as scripts/trip-board-times-test.cjs does. Takes about a minute: the story plays
// and the video is recorded in real time.
//
// What it checks:
//   1. The numbers: only the year's trips; totals, Trip Mix, modes, the most-ridden bus and line,
//      the busiest month and the longest trip. In January, last year's until a trip this year.
//   2. The scenes: six, 18.2 seconds in all, each drawn without error, in its order; the last page
//      as shared, without the bar along the top. The words: to you on screen; shared, by the name
//      set in Settings, else "My", and "I took"; the moment shared of each page. The story's
//      pages: each plays, then stays HOLD_MS to be read; the end page stays.
//   3. Your trips: the button, for the year; tapped, the story plays at once with the song,
//      looping, no video made; full screen; on to the next page by itself; tapped on its right on a
//      page, on its left back; held, paused; Share this page shares the page showing as a 1080 by
//      1920 PNG, and holds it still. Save as video, a thing apart: made with the song in it, from
//      SONG_START_MS (with ffmpeg, matched against the song), then offered to share or save. Closed,
//      the song stops.
//   4. Each December: the window, once a year, over nothing else, and the next year's in its
//      December; not in November; Watch my story opens the story.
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
const TYPES = { '.m4a': 'audio/mp4', '.txt': 'text/plain', '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };

let failures = 0;
function ok(name, cond, extra = '') {
  console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${extra && !cond ? ` :: ${extra}` : ''}`);
  if (!cond) failures++;
}

// Where in the song the video's sound starts, in ms, matched by its loudness every 20 ms against
// the song's; null without ffmpeg.
function songAt(video) {
  const loud = (file, from = 0, len = 0) => {
    const args = ['-v', 'error', ...(from ? ['-ss', String(from)] : []), '-i', file, ...(len ? ['-t', String(len)] : []), '-vn', '-ac', '1', '-ar', '8000', '-f', 's16le', '-'];
    const raw = require('child_process').execFileSync('ffmpeg', args, { maxBuffer: 1 << 27 });
    const pcm = new Int16Array(raw.buffer, raw.byteOffset, raw.length >> 1);
    const out = [];
    for (let i = 0; i + 160 <= pcm.length; i += 160) {
      let sum = 0;
      for (let j = i; j < i + 160; j++) sum += pcm[j] * pcm[j];
      out.push(Math.sqrt(sum / 160));
    }
    return out;
  };
  try {
    // Half a second in, for six seconds, clear of the recording's first moments.
    const clip = loud(video, 0.5, 6);
    const song = loud(path.join(SITE, 'audio/recap-song.m4a'));
    const norm = (a) => {
      const m = a.reduce((n, x) => n + x, 0) / a.length;
      const d = Math.sqrt(a.reduce((n, x) => n + (x - m) ** 2, 0)) || 1;
      return a.map((x) => (x - m) / d);
    };
    const c = norm(clip);
    let best = -2;
    let bestAt = 0;
    for (let k = 0; k + c.length <= song.length; k++) {
      const w = norm(song.slice(k, k + c.length));
      let r = 0;
      for (let i = 0; i < c.length; i++) r += c[i] * w[i];
      if (r > best) [best, bestAt] = [r, k];
    }
    return bestAt * 20 - 500;
  } catch {
    return null;
  }
}

const at = (iso) => Date.parse(`${iso}+08:00`);
const bus = (no, ride, wait = 5) => ({ kind: 'bus', route: no, op: 'SBST', from: 'A', to: 'B', waitMin: wait, rideMin: ride, done: true });
const train = (line, ride, colour) => ({ kind: 'train', route: line, color: colour, lrt: false, from: 'C', to: 'D', waitMin: 3, rideMin: ride, done: true });
const trip = (id, iso, legs, walk, to) => ({ id, startedAt: at(iso), endedAt: at(iso) + 3600e3, title: '', from: { label: 'Home', lat: 1.3, lng: 103.8 }, to: { label: to, lat: 1.31, lng: 103.81 }, arrived: true, walkMin: walk, legs });
const TRIPS = [
  trip('a', '2026-03-02T08:00:00', [bus('65', 20)], 6, 'Tampines'),
  trip('b', '2026-03-09T08:00:00', [bus('65', 22), train('NE', 15, '#9900aa')], 4, 'Orchard'),
  trip('c', '2026-03-20T18:00:00', [train('NE', 30, '#9900aa')], 8, 'Punggol'),
  trip('d', '2026-07-01T09:00:00', [bus('65', 18), bus('12', 40)], 10, 'Changi Airport'),
  trip('e', '2026-11-30T23:00:00', [bus('12', 10)], 2, 'Bedok'),
  // Last year's: not in this year's video.
  trip('z', '2025-12-31T10:00:00', [bus('999', 90)], 30, 'Woodlands'),
];

(async () => {
  const browser = await playwright.chromium.launch({ headless: true, args: ['--autoplay-policy=no-user-gesture-required'], ...(process.env.CHROME && { executablePath: process.env.CHROME }) });
  const errors = [];

  async function open({ trips = TRIPS, fixed, offered } = {}) {
    const context = await browser.newContext({ viewport: { width: 400, height: 860 }, serviceWorkers: 'block', acceptDownloads: true });
    await context.addInitScript(({ trips, offered }) => {
      // Windows' Chrome has a share sheet of its own, which a test can't press: downloads instead.
      navigator.canShare = () => false;
      if (!sessionStorage.getItem('seeded')) {
        sessionStorage.setItem('seeded', '1');
        for (const [k, v] of Object.entries({ sgbus_gta6_offer: '1', sgbus_ikea_offer: '1', sgbus_share_tip: '1', sgbus_tour: 'done', sgbus_hold_hint: '1', sgbus_first_run: 'done', sgbus_setup: 'done',
          sgbus_tours: JSON.stringify(['glance', 'timings', 'favs', 'nav', 'alerts', 'trips', 'places', 'explorer']), sgbus_trips: JSON.stringify(trips) })) localStorage.setItem(k, v);
        if (offered) localStorage.setItem('sgbus_recap_offer', offered);
      }
    }, { trips, offered });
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
    if (fixed) await page.clock.setFixedTime(new Date(fixed));
    await page.goto(`${ORIGIN}/`);
    await page.waitForFunction(() => window.Recap && window.TripHistory && window.MainScreen && document.readyState === 'complete');
    return { context, page };
  }

  // ---- 1 and 2: the numbers and the scenes ----
  {
    const { context, page } = await open();
    const d = await page.evaluate(() => Recap.data(TripHistory.list(), 2026));
    ok('1. only the year\'s trips', d.trips === 5 && d.rides === 7, JSON.stringify(d));
    ok('1. totals and Trip Mix', d.walk === 30 && d.wait === 31 && d.ride === 155 && d.all === 216, JSON.stringify(d));
    ok('1. modes, most ridden first', d.modes[0][0] === 'SBS Transit' && d.modes[0][1] === 5 && d.modes[1][0] === 'MRT' && d.modes[1][1] === 2, JSON.stringify(d.modes));
    ok('1. the most-ridden bus and line', d.bus.no === '65' && d.bus.n === 3 && d.line.name === 'NE' && d.line.n === 2 && d.line.colour === '#9900aa', JSON.stringify([d.bus, d.line]));
    ok('1. the busiest month and the longest trip', d.month.month === 2 && d.month.n === 3 && d.longest.to === 'Changi Airport' && d.longest.min === 78, JSON.stringify([d.month, d.longest]));
    const years = await page.evaluate(() => {
      const list = TripHistory.list();
      const n = { ...list[0], id: 'n', startedAt: Date.parse('2027-01-03T08:00:00+08:00') };
      const next = [...list, n];
      const at = (iso) => Date.parse(`${iso}+08:00`);
      return JSON.stringify({
        oct: Recap.years(list, at('2026-10-31T12:00:00')),
        nov: Recap.years(list, at('2026-11-30T12:00:00')),
        dec1: Recap.years(list, at('2026-12-01T12:00:00')),
        jan: Recap.years(next, at('2027-01-05T12:00:00')),
        dec: Recap.years(next, at('2027-12-01T12:00:00')),
        onlyNew: Recap.years([n], at('2027-06-05T12:00:00')),
        onlyNewDec: Recap.years([n], at('2027-12-05T12:00:00')),
        newest: Recap.year(next, at('2027-01-05T12:00:00')),
        none: Recap.year([], at('2027-01-05T12:00:00')),
        whole: Recap.data(next, 2026).trips,
      });
    });
    ok('1. the years: each one before, all of it; this one from December', years === JSON.stringify({
      oct: [2025], nov: [2025], dec1: [2025, 2026], jan: [2025, 2026], dec: [2025, 2026, 2027], onlyNew: [], onlyNewDec: [2027], newest: 2026, none: null, whole: 5,
    }), years);

    const scenes = await page.evaluate(() => {
      const canvas = document.createElement('canvas');
      canvas.width = Recap.W;
      canvas.height = Recap.H;
      const g = canvas.getContext('2d');
      const d = Recap.data(TripHistory.list(), 2026);
      const look = { brand: '#2bb673', onBrand: '#121815', bg: '#ffffff', ink: '#121815', muted: '#5b625f', bar: '#0f7234', walk: '#2f9e44', wait: '#f08c00', ride: '#1c7ed6', font: 'sans-serif' };
      const seen = [];
      const drawn = [];
      for (let ms = 0; ms < Recap.DURATION_MS; ms += 250) {
        const s = Recap.sceneAt(ms);
        if (seen[seen.length - 1] !== s.id) seen.push(s.id);
        Recap.frame(g, ms, d, look);
        if (ms % 2000 === 0) drawn.push(g.getImageData(540, 960, 1, 1).data.join());
      }
      Recap.frame(g, Recap.DURATION_MS, d, look);
      const story = g.getImageData(100, 76, 1, 1).data.join();
      Recap.frame(g, Recap.DURATION_MS, d, look, { still: true });
      const still = g.getImageData(100, 76, 1, 1).data.join();
      return { seen, ms: Recap.DURATION_MS, step: Recap.STEP_MS, varied: new Set(drawn).size, story, still };
    });
    ok('2. six scenes in order', scenes.seen.join() === 'intro,totals,mix,modes,tops,end', scenes.seen.join());
    ok('2. 18.2 seconds, in steps of 650 ms', scenes.ms === 18200 && scenes.step === 650, JSON.stringify(scenes));
    ok('2. the last page as shared, without the bar along the top', scenes.story !== scenes.still, JSON.stringify(scenes));
    ok('2. every scene drawn, and they differ', scenes.varied >= 3, JSON.stringify(scenes));
    const said = await page.evaluate(() => {
      const say = (w) => [w.year(2026), w.took(), w.tops(), w.thatsYear(2026)].join(' | ');
      localStorage.removeItem('sgbus_name');
      const out = { shown: say(Recap.words(false)), mine: say(Recap.words(true)) };
      localStorage.setItem('sgbus_name', 'Augy');
      out.named = say(Recap.words(true));
      out.shownNamed = say(Recap.words(false));
      localStorage.removeItem('sgbus_name');
      out.stills = [Recap.stillAt(100), Recap.stillAt(Recap.STARTS[2] + 10), Recap.stillAt(Recap.DURATION_MS + 5000)];
      out.starts = Recap.STARTS;
      return out;
    });
    ok('2. on screen, to you', said.shown === "Your 2026 | You took | Your tops | That's your 2026" && said.shownNamed === said.shown, JSON.stringify(said));
    ok('2. shared, with no name: my and I', said.mine === "My 2026 | I took | My tops | That's my 2026", said.mine);
    ok('2. shared, with a name: theirs in the titles', said.named === "Augy's 2026 | I took | Augy's tops | That's my 2026", said.named);
    ok('2. the moment shared of a page: its last; the end page still', said.stills[0] === said.starts[1] - 1 && said.stills[1] === said.starts[3] - 1 && said.stills[2] === 18200, JSON.stringify(said));
    const story = await page.evaluate(() => ({
      starts: Recap.STORY_STARTS,
      a: Recap.storyAt(1000), held: Recap.storyAt(4000), next: Recap.storyAt(5200), end: Recap.storyAt(60000),
    }));
    ok('2. the story\'s pages: each plays, then stays to be read', story.starts.join() === '0,5100,10850,16600,21700,28100'
      && story.a.i === 0 && story.a.v === 1000 && story.held.i === 0 && story.held.v === 2599 && story.next.i === 1 && story.next.v === 2700, JSON.stringify(story));
    ok('2. the end page stays, moving to the song', story.end.i === 5 && story.end.v === 15600 + 60000 - 28100 && story.end.share === 1, JSON.stringify(story.end));
    await context.close();
  }

  // ---- 3: Your trips' button, the story, and Save as video ----
  {
    const now = new Date();
    const thisYear = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Singapore', year: 'numeric' }).format(now));
    // The story played: last year's.
    const y = thisYear - 1;
    const december = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Singapore', month: 'numeric' }).format(now)) === 12;
    // Last year's trips, and this year's: last year's story is offered whatever the month; this
    // year's only from December.
    const mine = [
      ...TRIPS.map((t, i) => ({ ...t, id: `n${i}`, startedAt: Date.now() - (i + 1) * 3600e3 })),
      ...TRIPS.map((t, i) => ({ ...t, id: `l${i}`, startedAt: Date.UTC(y, 5, 1 + i, 2) })),
    ];
    const { context, page } = await open({ trips: mine, offered: String(thisYear) });
    await page.evaluate(() => { document.querySelectorAll('.modal-backdrop:not(.hidden):not(.docked)').forEach((m) => window.closeModal(m.id)); TripHistory.open(); });
    const labels = await page.evaluate(() => [...document.querySelectorAll('#tripsBody [data-recap]')].map((b) => b.textContent.trim()));
    const want = [`Your ${y} story`, ...(december ? [`Your ${thisYear} story`] : [])];
    ok('3. Your trips has a button a year: last year\'s, and this one\'s from December', labels.join('|') === want.join('|'), labels.join('|'));
    await page.evaluate((yr) => document.querySelector(`#tripsBody [data-recap="${yr}"]`).click(), y);
    await page.waitForTimeout(1500);
    const playing = await page.evaluate(() => ({
      open: !document.getElementById('recapModal').classList.contains('hidden'), title: document.getElementById('recapTitle').textContent,
      status: document.getElementById('recapStatus').textContent, make: !document.getElementById('recapMake').hidden, share: !document.getElementById('recapShare').hidden,
      story: Recap.story(), page: Recap.storyAt(Recap.story()).i, playing: Recap.playing(), looping: Recap.looping(),
    }));
    ok('3. tapped: the story plays at once, no video made', playing.open && playing.title === `Your ${y} story` && playing.status === '' && playing.story > 500 && playing.page === 0, JSON.stringify(playing));
    ok('3. with the song, looping', playing.playing && playing.looping, JSON.stringify(playing));
    ok('3. Save as video offered, a thing apart', playing.make && !playing.share, JSON.stringify(playing));
    const fit = await page.evaluate(() => { const b = document.getElementById('recapCanvas').getBoundingClientRect(); return { h: b.height, w: b.width, vh: innerHeight }; });
    ok('3. the story: full screen, upright', fit.h > fit.vh * 0.6 && Math.abs(fit.w / fit.h - 9 / 16) < 0.02, JSON.stringify(fit));
    await page.waitForFunction(() => Recap.storyAt(Recap.story()).i === 1, null, { timeout: 8000 }).catch(() => {});
    ok('3. on to the next page by itself', await page.evaluate(() => Recap.storyAt(Recap.story()).i === 1));
    const tap = async (side) => {
      const b = await page.evaluate(() => { const r = document.getElementById('recapCanvas').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
      await page.mouse.click(b.x + b.w * (side === 'left' ? 0.1 : 0.9), b.y + b.h / 2);
      await page.waitForTimeout(120);
      return page.evaluate(() => Recap.storyAt(Recap.story()).i);
    };
    const on = await tap('right');
    const back = await tap('left');
    const again = await tap('right');
    ok('3. tapped on its right, on a page; on its left, just begun, back one', on === 2 && back === 1 && again === 2, `${on} ${back} ${again}`);
    {
      const b = await page.evaluate(() => { const r = document.getElementById('recapCanvas').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
      await page.mouse.move(b.x, b.y);
      await page.mouse.down();
      await page.waitForTimeout(600);
      const held = await page.evaluate(() => ({ paused: Recap.paused(), t: Recap.story() }));
      await page.waitForTimeout(400);
      const still = await page.evaluate(() => Recap.story());
      await page.mouse.up();
      await page.waitForTimeout(300);
      ok('3. held: paused where it is; let go, on again', held.paused && still === held.t && !(await page.evaluate(() => Recap.paused())), JSON.stringify(held));
    }
    const [picture] = await Promise.all([page.waitForEvent('download', { timeout: 5000 }).catch(() => null), page.click('#recapSharePage')]);
    const pic = picture ? fs.readFileSync(await picture.path()) : Buffer.alloc(0);
    ok('3. Share this page: the page showing as a 1080 by 1920 PNG', picture?.suggestedFilename() === `sgbus-${y}.png` && pic.slice(1, 4).toString() === 'PNG' && pic.readUInt32BE(16) === 1080 && pic.readUInt32BE(20) === 1920, `${picture?.suggestedFilename()} ${pic.length}`);
    ok('3. and held still while it\'s shared', await page.evaluate(() => Recap.paused()));
    await tap('right');

    // Save as video: made from a canvas unseen while the story plays on.
    await page.click('#recapMake');
    await page.waitForTimeout(1200);
    const making = await page.evaluate(() => ({ status: document.getElementById('recapStatus').textContent, make: !document.getElementById('recapMake').hidden, playing: Recap.playing() && !Recap.paused() }));
    ok('3. Save as video: making it, the story playing on', /^Making your video… \d+%$/.test(making.status) && !making.make && making.playing, JSON.stringify(making));
    await page.waitForFunction(() => !document.getElementById('recapShare').hidden || /Couldn/.test(document.getElementById('recapStatus').textContent), null, { timeout: 30000 }).catch(() => {});
    const ready = await page.evaluate(() => ({ status: document.getElementById('recapStatus').textContent, share: !document.getElementById('recapShare').hidden, save: !document.getElementById('recapSave').hidden }));
    ok('3. made, and offered to share or save', ready.status === 'Your video is ready.' && ready.share && ready.save, JSON.stringify(ready));
    const [download] = await Promise.all([page.waitForEvent('download', { timeout: 5000 }).catch(() => null), page.click('#recapSave')]);
    const name = download?.suggestedFilename();
    const size = download ? fs.statSync(await download.path()).size : 0;
    ok('3. saved as a video of some size', /^sgbus-\d{4}\.(mp4|webm)$/.test(name || '') && size > 20000, `${name} ${size}`);
    let streams = '';
    try { streams = require('child_process').execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type', '-of', 'csv=p=0', await download.path()]).toString(); } catch { streams = 'no ffprobe'; }
    ok('3. the video has the song in it', streams === 'no ffprobe' || /audio/.test(streams), streams);
    if (streams !== 'no ffprobe') {
      const start = await page.evaluate(() => Recap.SONG_START_MS);
      const at = songAt(await download.path());
      ok('3. the song from the middle (SONG_START_MS), not its start', start > 0 && at != null && Math.abs(at - start) <= 250, `${at} ms, not ${start}`);
    }
    await page.evaluate(() => window.closeModal('recapModal'));
    ok('3. closed: the song stops', await page.evaluate(() => !Recap.playing()));
    await context.close();
  }

  // ---- 4: the window each December ----
  for (const [fixed, trips, y] of [['2026-12-01T10:00:00+08:00', TRIPS, 2026], ['2027-12-10T10:00:00+08:00', TRIPS.map((t) => ({ ...t, id: `${t.id}7`, startedAt: t.startedAt + 365 * 86400e3 })), 2027]]) {
    const { context, page } = await open({ fixed, trips, offered: String(y - 1) });
    await page.evaluate(() => document.querySelectorAll('.modal-backdrop:not(.hidden):not(.docked)').forEach((m) => window.closeModal(m.id)));
    await page.waitForFunction(() => !document.getElementById('recapNudgeModal').classList.contains('hidden'), null, { timeout: 15000 }).catch(() => {});
    const shown = await page.evaluate(() => ({ open: !document.getElementById('recapNudgeModal').classList.contains('hidden'), title: document.getElementById('recapNudgeTitle').textContent, go: document.getElementById('recapNudgeGo').textContent.trim(), kept: localStorage.getItem('sgbus_recap_offer') }));
    ok(`4. in December ${y}: the window, for the year, kept as offered`, shown.open && shown.title === `Your ${y} story` && shown.go === 'Watch my story' && shown.kept === String(y), JSON.stringify(shown));
    if (y === 2026) {
      await page.click('#recapNudgeGo');
      await page.waitForTimeout(1500);
      const going = await page.evaluate(() => ({ nudge: document.getElementById('recapNudgeModal').classList.contains('hidden'), recap: !document.getElementById('recapModal').classList.contains('hidden'), story: Recap.story(), status: document.getElementById('recapStatus').textContent }));
      ok('4. Watch my story opens the story, playing', going.nudge && going.recap && going.story > 300 && going.status === '', JSON.stringify(going));
    }
    await context.close();
  }
  for (const [fixed, offered, name] of [['2026-12-03T10:00:00+08:00', '2026', 'once a year'], ['2026-11-30T10:00:00+08:00', null, 'not before December']]) {
    const { context, page } = await open({ fixed, offered });
    await page.waitForTimeout(9000);
    ok(`4. ${name}`, await page.evaluate(() => document.getElementById('recapNudgeModal').classList.contains('hidden')));
    await context.close();
  }

  ok('5. no errors', errors.length === 0, errors.join(' | '));
  await browser.close();
  console.log(failures ? `${failures} failed` : 'All passed');
  process.exit(failures ? 1 : 0);
})();
