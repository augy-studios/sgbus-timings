// Tests the guide's JPEG XL screenshots (docs-site/jxl.mjs, build.mjs): every screenshot has its
// .jxl, made from the PNG as it is now; the built pages put each in a <picture> with the .jxl
// first; a PNG changed since its .jxl was made is served alone; and in Chromium, the .jxl shown
// where it has JPEG XL (from Chrome 158 or so), and the PNG with it turned off
// (--disable-features=JXLImageFormat), as a browser without it would.
//
//   node scripts/guide-jxl-test.cjs
//
// Builds docs-site/dist (as npm run build does). Needs Playwright, as scripts/ride-check-test.cjs
// does (PLAYWRIGHT=, CHROME= the same). With libjxl's djxl (DJXL=, or on the PATH) and Python's
// Pillow, it also checks a few decode to exactly the PNG's pixels.
const path = require('path');
const fs = require('fs');
const { execFileSync, spawnSync } = require('child_process');

let playwright;
try {
  playwright = require(process.env.PLAYWRIGHT || 'playwright');
} catch {
  try { playwright = require('playwright-core'); } catch {
    playwright = require(path.join(execFileSync('npm', ['root', '-g']).toString().trim(), 'playwright'));
  }
}

const GUIDE = path.resolve(__dirname, '../docs-site');
const DIST = path.join(GUIDE, 'dist');
const SHOTS = path.join(GUIDE, 'public', 'screenshots');
const MANIFEST = path.join(GUIDE, 'screenshots', 'jxl.json');

let failures = 0;
function ok(name, cond, extra = '') {
  console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${extra && !cond ? ` :: ${extra}` : ''}`);
  if (!cond) failures++;
}

// The build, and what it said, warnings (stderr) included.
const build = () => {
  const r = spawnSync(process.execPath, ['build.mjs'], { cwd: GUIDE });
  if (r.status !== 0) throw new Error(r.stderr.toString());
  return r.stdout.toString() + r.stderr.toString();
};
const pages = () => {
  const out = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const abs = path.join(dir, e.name);
      if (e.isDirectory()) walk(abs);
      else if (e.name.endsWith('.html')) out.push(abs);
    }
  };
  walk(DIST);
  return out;
};
// Every screenshot in the built pages: its src, and the <picture>'s .jxl if it's in one.
function shotsInPages() {
  const found = [];
  for (const file of pages()) {
    const html = fs.readFileSync(file, 'utf8');
    for (const m of html.matchAll(/(<picture><source srcset="([^"]+)" type="image\/jxl">)?<img [^>]*?src="(\/screenshots\/[^"]+\.png)"/g)) {
      found.push({ page: path.relative(DIST, file), jxl: m[2] || null, png: m[3] });
    }
  }
  return found;
}

(async () => {
  // ---------- 1. every screenshot has its .jxl, as it is now ----------
  const check = spawnSync(process.execPath, ['jxl.mjs', '--check'], { cwd: GUIDE });
  ok('1. every screenshot has its JPEG XL, made from it as it is now', check.status === 0, check.stdout.toString().trim().split('\n').slice(-3).join(' | '));
  const manifest = JSON.parse(fs.readFileSync(MANIFEST, 'utf8'));
  const jxls = Object.keys(manifest).map((k) => path.join(SHOTS, ...k.replace(/\.png$/, '.jxl').split('/')));
  const signed = jxls.filter((f) => {
    const b = fs.readFileSync(f).subarray(0, 12);
    // A bare codestream (FF 0A), or the container (00 00 00 0C 'JXL ').
    return (b[0] === 0xff && b[1] === 0x0a) || b.subarray(4, 8).toString('latin1') === 'JXL ';
  });
  ok('1. each is a JPEG XL', jxls.length > 0 && signed.length === jxls.length, `${signed.length} of ${jxls.length}`);
  const pngBytes = Object.keys(manifest).reduce((n, k) => n + fs.statSync(path.join(SHOTS, ...k.split('/'))).size, 0);
  const jxlBytes = jxls.reduce((n, f) => n + fs.statSync(f).size, 0);
  ok('1. smaller than the PNGs', jxlBytes < pngBytes, `${jxlBytes} vs ${pngBytes}`);
  console.log(`     ${jxls.length} screenshots: ${(pngBytes / 1e6).toFixed(1)} MB of PNG, ${(jxlBytes / 1e6).toFixed(1)} MB of JPEG XL`);

  // ---------- 2. the built pages ----------
  const said = build();
  ok('2. the build says how many', /\d+ screenshots with JPEG XL/.test(said), said.trim());
  const shots = shotsInPages();
  const bare = shots.filter((s) => !s.jxl);
  ok('2. every screenshot in the pages is in a <picture> with its .jxl first', shots.length > 300 && !bare.length, bare.slice(0, 3).map((s) => `${s.page}: ${s.png}`).join(', '));
  const wrong = shots.filter((s) => s.jxl && (s.jxl !== s.png.replace(/\.png$/, '.jxl') || !fs.existsSync(path.join(DIST, s.jxl))));
  ok('2. each .jxl is the PNG\'s, and in dist', !wrong.length, wrong.slice(0, 3).map((s) => s.jxl).join(', '));

  // ---------- 3. a PNG changed since its .jxl: the PNG alone ----------
  const [key] = Object.keys(manifest);
  const kept = fs.readFileSync(MANIFEST, 'utf8');
  try {
    fs.writeFileSync(MANIFEST, JSON.stringify({ ...manifest, [key]: '0'.repeat(32) }, null, 2) + '\n');
    const out = build();
    const one = shotsInPages().filter((s) => s.png === `/screenshots/${key}`);
    ok('3. changed since: served as its PNG alone', one.length > 0 && one.every((s) => !s.jxl), JSON.stringify(one.slice(0, 2)));
    ok('3. and the build says so', /1 screenshots have changed since their JPEG XL was made/.test(out), out.trim());
    ok('3. jxl.mjs --check says it\'s out of date', spawnSync(process.execPath, ['jxl.mjs', '--check'], { cwd: GUIDE }).stdout.toString().includes(`out of date: ${key}`));
  } finally {
    fs.writeFileSync(MANIFEST, kept);
    build();
  }

  // ---------- 4. lossless: a few decode to the PNG's pixels ----------
  const djxl = process.env.DJXL || 'djxl';
  const tmp = fs.mkdtempSync(path.join(require('os').tmpdir(), 'jxl-'));
  if (spawnSync(djxl, ['--version']).status === 0 && spawnSync('python3', ['-c', 'import PIL']).status === 0) {
    const sample = Object.keys(manifest).filter((_, i, a) => i % Math.ceil(a.length / 6) === 0);
    const same = sample.filter((k) => {
      const png = path.join(SHOTS, ...k.split('/'));
      const back = path.join(tmp, 'back.png');
      execFileSync(djxl, [png.replace(/\.png$/, '.jxl'), back], { stdio: 'ignore' });
      const r = spawnSync('python3', ['-c', 'import sys; from PIL import Image\na, b = (Image.open(p).convert("RGBA") for p in sys.argv[1:])\nsys.exit(0 if a.size == b.size and a.tobytes() == b.tobytes() else 1)', png, back]);
      return r.status === 0;
    });
    ok(`4. lossless: ${sample.length} decode to exactly their PNG's pixels`, same.length === sample.length, `${same.length} of ${sample.length}`);
  } else {
    console.log('SKIP 4. no djxl or Pillow to decode with');
  }

  // ---------- 5. in a browser: the .jxl where it has JPEG XL, else the PNG ----------
  const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jxl': 'image/jxl', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };
  for (const [name, args] of [['as it is', []], ['JPEG XL turned off', ['--disable-features=JXLImageFormat']]]) {
    const browser = await playwright.chromium.launch({ headless: true, args, ...(process.env.CHROME && { executablePath: process.env.CHROME }) });
    const page = await browser.newPage({ viewport: { width: 1000, height: 900 } });
    await page.route('https://guide.test/**', (route) => {
      const u = new URL(route.request().url());
      let file = path.join(DIST, decodeURIComponent(u.pathname));
      if (!path.extname(file)) file += '.html';
      if (!fs.existsSync(file)) return route.fulfill({ status: 404, body: '' });
      return route.fulfill({ status: 200, contentType: TYPES[path.extname(file)] || 'application/octet-stream', body: fs.readFileSync(file) });
    });
    await page.route(/^(?!https:\/\/guide\.test\/)/, (route) => route.fulfill({ status: 404, body: '' }));
    await page.goto('https://guide.test/web/get-off-alert');
    // Whether this browser shows JPEG XL: one of the guide's own, as a data: URL.
    const one = fs.readFileSync(path.join(SHOTS, 'web', 'trip-strip.jxl')).toString('base64');
    const hasJxl = await page.evaluate((d) => new Promise((r) => { const i = new Image(); i.onload = () => r(i.naturalWidth > 0); i.onerror = () => r(false); i.src = `data:image/jxl;base64,${d}`; }), one);
    const want = hasJxl ? '.jxl' : '.png';
    const imgs = await page.evaluate(async () => {
      const all = [...document.querySelectorAll('.prose figure img')].slice(0, 4);
      for (const img of all) { img.loading = 'eager'; img.scrollIntoView(); await img.decode().catch(() => {}); }
      return all.map((img) => ({ src: img.currentSrc, w: img.naturalWidth, h: img.naturalHeight, attr: [Number(img.getAttribute('width')), Number(img.getAttribute('height'))], shown: img.getBoundingClientRect().width, inPicture: img.parentElement.tagName }));
    });
    ok(`5. Chromium, ${name} (JPEG XL: ${hasJxl ? 'yes' : 'no'}): the ${want}, drawn`, imgs.length > 0 && imgs.every((i) => i.src.endsWith(want) && i.w > 0 && i.shown > 0 && i.inPicture === 'PICTURE'), JSON.stringify(imgs));
    // The same shape as the page says: width over height as its width and height attributes.
    ok(`5. ${name}: each the shape its page gives it`, imgs.every((i) => Math.abs(i.w / i.h - i.attr[0] / i.attr[1]) < 0.02), JSON.stringify(imgs.map((i) => [i.w, i.h, ...i.attr])));
    const fit = await page.evaluate(() => {
      const img = document.querySelector('.prose figure img');
      const fig = img.closest('figure').getBoundingClientRect();
      const r = img.getBoundingClientRect();
      return r.width <= fig.width + 1 && Math.abs((r.left - fig.left) - (fig.right - r.right)) < 2;
    });
    ok(`5. ${name}: laid out as the img alone, within its figure and centred`, fit);
    await browser.close();
  }

  console.log(failures ? `${failures} failed` : 'All passed');
  process.exit(failures ? 1 : 0);
})();
