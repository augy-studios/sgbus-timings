// The bot's message pictures (bot/trips.md): its real words and buttons, from its own code
// (bot-shots.py, for a made-up trip), drawn as a plain message and taken at 3x, as cli-shots.cjs
// draws the command line's. Not Telegram's own window: no chat, names or clock, so nothing here is
// a capture of a real conversation. From docs-site/: `node screenshots/bot-shots.cjs [name ...]`.
// Needs the bot's requirements in Python (PYTHON=<path>), and Playwright as shots.cjs does;
// CHROME=<path> uses Chrome. The card itself (trip-widget.png) isn't one of these.
const path = require('path');
const { execFileSync } = require('child_process');
let chromium;
try { ({ chromium } = require('playwright')); } catch { ({ chromium } = require(path.join(execFileSync('npm root -g', { shell: true }).toString().trim(), 'playwright'))); }

const OUT = path.resolve(__dirname, '../public/screenshots/bot') + '/';
const only = process.argv.slice(2);
const SHOTS = JSON.parse(execFileSync(process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3'), [path.join(__dirname, 'bot-shots.py')], { encoding: 'utf8' }));

const esc = (s) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
// The bot's Markdown: **bold**, _italic_ and its backslash escapes.
const md = (s) => esc(s).replace(/\\([\\`*_{}[\]()#+\-.!|~>])/g, (_, c) => `&#${c.charCodeAt(0)};`)
  .replace(/^(#{1,3}) (.+)$/gm, (_, h, t) => `<div class="h${h.length}">${t}</div>`).replace(/^- (.+)$/gm, '<div class="li">$1</div>')
  .replace(/(<\/div>)\n+/g, '$1').replace(/\n+(<div class="(?:h|li))/g, '$1')
  .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/(^|\s)_(.+?)_(?=\s|$)/gm, '$1<i>$2</i>');

(async () => {
  const browser = await chromium.launch({ headless: true, ...(process.env.CHROME && { executablePath: process.env.CHROME }) });
  const page = await browser.newPage({ viewport: { width: 400, height: 900 }, deviceScaleFactor: 3 });
  for (const [name, messages] of Object.entries(SHOTS)) {
    if (only.length && !only.includes(name)) continue;
    await page.setContent(`<!doctype html><meta charset="utf-8"><style>
      body { margin: 0; background: transparent; }
      .all { width: 372px; padding: 14px; background: #dfeee2; border-radius: 16px; font: 15px/1.42 'Segoe UI', Roboto, system-ui, 'Segoe UI Emoji', 'Noto Color Emoji', sans-serif; color: #121815; }
      .text { background: #fff; border-radius: 14px; padding: 10px 13px 11px; white-space: pre-wrap; overflow-wrap: anywhere; }
      .h1 { font-size: 17px; font-weight: 700; } .h2 { font-size: 15.5px; font-weight: 700; margin-top: 10px; } .h1 { margin-top: 0; } .h3 { margin-top: 4px; } .li { margin-top: 3px; } .h3 { font-weight: 700; }
      .li { padding-left: 16px; text-indent: -12px; } .li::before { content: '\\2022  '; }
      .text i { color: #55605a; }
      .row { display: flex; gap: 5px; margin-top: 5px; }
      .row span { flex: 1; min-width: 0; background: #4d7d5c; color: #fff; border-radius: 9px; padding: 9px 8px; text-align: center; font-weight: 600; font-size: 14px; }
    </style><div class="all">${messages.map((m) => `<div class="text">${m.md ? md(m.text) : esc(m.text)}</div>${m.buttons.map((r) => `<div class="row">${r.map((b) => `<span>${esc(b)}</span>`).join('')}</div>`).join('')}`).join('')}</div>`);
    await page.evaluate(() => document.fonts.ready);
    const all = page.locator('.all');
    const box = await all.boundingBox();
    await all.screenshot({ path: `${OUT}${name}.png`, omitBackground: true });
    console.log('wrote', `${name}.png`, Math.round(box.width), Math.round(box.height));
  }
  await browser.close();
})();
