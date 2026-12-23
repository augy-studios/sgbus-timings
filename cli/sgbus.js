#!/usr/bin/env node
// SG Bus Timings in the terminal: the command-line edition for Linux and Windows (README.md). Everything the
// site and the Telegram bot do that needs no screen: a stop's timings, search, a bus's route,
// the route planner, Navigate, favourites, places, routines, service alerts, the weather and
// your calendar.
//
// The commands themselves are main-site/js/sgbus-core.js, the same file the web app's terminal
// runs (js/terminal.js), so both say the same thing. This file is what only a terminal has: the
// config file, the cache on disk, colours, the sgbus> prompt with its history, updating itself,
// and routines sent as desktop notifications.
//
// The data is the site's own, from its public /api/* (no keys). The route planner, the stop
// search with LTA's short forms, the stations, train line names and the calendar's reading are
// the site's own code too (main-site/js/*.js, SITE_FILES below), run here unchanged in a
// sandbox standing in for a browser, so the terminal finds what the web app finds. In this
// repository they're read from main-site/js; build.mjs puts them inside the one file it ships.
//
// What you save (favourites, places, routines, settings, your calendar's link) is kept in
// $XDG_CONFIG_HOME/sgbus/config.json, and the stop and route lists in $XDG_CACHE_HOME/sgbus/
// for a day; on Windows, %APPDATA%\sgbus\config.json and %LOCALAPPDATA%\sgbus\Cache\.
// Node.js 18 or newer, and nothing else; or sgbus.exe on Windows, Node and this file in one
// (build-exe.mjs, Node's single executable applications), which winget installs.
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const { spawnSync } = require('child_process');

// Node 18 calls fetch experimental, once, on stderr.
const emitWarning = process.emitWarning;
process.emitWarning = (warning, ...rest) => (/fetch/i.test(String(warning)) ? undefined : emitWarning.call(process, warning, ...rest));

/* global SITE_SCRIPTS, BUILT_VERSION */
const VERSION = typeof BUILT_VERSION !== 'undefined' ? BUILT_VERSION : require('./package.json').version;
const SITE = (process.env.SGBUS_SITE || 'https://sgbus.uwuapps.org').replace(/\/+$/, '');
const REPO = 'augy-studios/sgbus-timings';
const SITE_FILES = ['when.js', 'network.js', 'journeys.js', 'contractions.js', 'spelling.js', 'station-search.js', 'mrt-stations.js', 'calendar.js', 'ways.js'];
const CORE_FILE = 'sgbus-core.js';

const HOME = os.homedir();
const WINDOWS = process.platform === 'win32';
// sgbus.exe: Node with this file inside it (build-exe.mjs), rather than a script Node runs.
const SEA = (() => { try { return require('node:sea').isSea(); } catch { return false; } })();
// The winget package (cli/windows/WINGET.md), for update to point at.
const WINGET_ID = 'UwuApps.SGBus';
const CONFIG_DIR = WINDOWS
  ? path.join(process.env.APPDATA || path.join(HOME, 'AppData', 'Roaming'), 'sgbus')
  : path.join(process.env.XDG_CONFIG_HOME || path.join(HOME, '.config'), 'sgbus');
const CACHE_DIR = WINDOWS
  ? path.join(process.env.LOCALAPPDATA || path.join(HOME, 'AppData', 'Local'), 'sgbus', 'Cache')
  : path.join(process.env.XDG_CACHE_HOME || path.join(HOME, '.cache'), 'sgbus');
const CONFIG_FILE = path.join(CONFIG_DIR, 'config.json');
// The stop list, every route and the stations: refreshed after this long, kept when offline.
const LIST_TTL_MS = 12 * 3600 * 1000;
const SG_OFFSET_MS = 8 * 3600 * 1000;

const colour = process.env.FORCE_COLOR ? process.env.FORCE_COLOR !== '0' : !process.env.NO_COLOR && process.stdout.isTTY;

// ---------- the site's scripts ----------

function siteScripts() {
  if (typeof SITE_SCRIPTS !== 'undefined') return SITE_SCRIPTS;
  const dir = path.join(__dirname, '..', 'main-site', 'js');
  return Object.fromEntries([...SITE_FILES, CORE_FILE].map((f) => [f, fs.readFileSync(path.join(dir, f), 'utf8')]));
}

// The site's own scripts, run in a sandbox with what they'd find in a browser: window, fetch
// for the site's paths, and a localStorage that keeps nothing.
let site = null;
function loadSite() {
  if (site) return site;
  const ok = (data) => ({ ok: true, status: 200, json: async () => data });
  const siteFetch = async (where) => {
    const p = String(where);
    if (p === '/api/bus-routes') return ok(await cachedList('bus-routes.json', p));
    if (p === '/data/rail-stations.json') return ok(await cachedList('rail-stations.json', p));
    return ok(await core.get(p));
  };
  const store = new Map();
  const ctx = {
    console, setTimeout, clearTimeout, fetch: siteFetch,
    localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) },
    location: { origin: SITE },
    navigator: { userAgent: `sgbus-cli/${VERSION}` },
    // The site's words, in English: its scripts ask js/i18n.js for them (network.js as it
    // loads), which isn't run here.
    I18n: { lang: () => 'en', t: (key, en, vars) => String(en ?? key).replace(/\{(\w+)\}/g, (m, k) => (vars?.[k] != null ? vars[k] : m)) },
  };
  ctx.window = ctx;
  ctx.self = ctx;
  vm.createContext(ctx);
  const scripts = siteScripts();
  for (const f of SITE_FILES) vm.runInContext(scripts[f], ctx, { filename: f });
  site = ctx;
  return site;
}

// ---------- the cache on disk ----------

// A list that hardly changes, kept on disk for LIST_TTL_MS, and kept past it while offline.
async function cachedList(name, where) {
  const file = path.join(CACHE_DIR, name);
  let age = Infinity;
  try { age = Date.now() - fs.statSync(file).mtimeMs; } catch { /* not kept yet */ }
  const kept = () => JSON.parse(fs.readFileSync(file, 'utf8'));
  if (age < LIST_TTL_MS) {
    try { return kept(); } catch { /* fetched again below */ }
  }
  try {
    const data = await core.get(where, { timeout: 60000 });
    fs.mkdirSync(CACHE_DIR, { recursive: true });
    fs.writeFileSync(file, JSON.stringify(data));
    return data;
  } catch (e) {
    if (age < Infinity) return kept();
    throw e;
  }
}

// The stop list as the site keeps it: code -> { n, road, lat, lng }.
let stopsIndex = null;
async function stops() {
  if (stopsIndex) return stopsIndex;
  const list = await cachedList('bus-stops.json', '/api/bus-stops');
  stopsIndex = {};
  for (const s of list) if (s.c) stopsIndex[s.c] = { n: s.n, road: s.r || '', lat: s.la, lng: s.lo };
  return stopsIndex;
}

// ---------- what you've saved ----------

const store = {
  load() {
    try {
      return JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
    } catch (e) {
      if (e.code !== 'ENOENT') throw new core.Fail(`${CONFIG_FILE} isn't readable JSON: ${e.message}`);
      return {};
    }
  },
  save(config) {
    fs.mkdirSync(CONFIG_DIR, { recursive: true });
    const tmp = `${CONFIG_FILE}.${process.pid}`;
    fs.writeFileSync(tmp, `${JSON.stringify(config, null, 2)}\n`);
    fs.renameSync(tmp, CONFIG_FILE);
  },
};

// ---------- routines, as notifications ----------

// The scheduled task that runs routines on Windows, every minute, as the systemd timer does on
// Linux. conhost --headless runs it without a window flashing up each time.
const TASK_NAME = 'SG Bus Timings routines';
function selfCommand() {
  if (SEA) return `"${process.execPath}"`;
  const script = fs.realpathSync(process.argv[1] || __filename);
  const cmd = path.join(path.dirname(script), 'sgbus.cmd');
  return fs.existsSync(cmd) ? `"${cmd}"` : `"${process.execPath}" "${script}"`;
}

function timerHint() {
  if (WINDOWS) {
    const on = spawnSync('schtasks', ['/query', '/tn', TASK_NAME], { encoding: 'utf8' });
    if (on.status === 0) return;
    const run = `conhost.exe --headless ${selfCommand()} routine run --notify`;
    console.error(core.ansi(core.dim(`For routines to arrive as notifications, schedule them once:\n  schtasks /create /tn "${TASK_NAME}" /sc minute /tr "${run.replace(/"/g, '\\"')}"`)));
    return;
  }
  const on = spawnSync('systemctl', ['--user', 'is-enabled', 'sgbus-routines.timer'], { encoding: 'utf8' });
  if (on.stdout?.trim() === 'enabled') return;
  console.error(core.ansi(core.dim('For routines to arrive as notifications, turn on their timer once:\n  systemctl --user enable --now sgbus-routines.timer\nor run `sgbus routine run --notify` from cron every minute.')));
}

// A Windows toast, through PowerShell, which every Windows 10 and 11 has: shown as from
// PowerShell, the one app any script may send them as. The words go in through the environment,
// never into the script, so nothing in a stop's name can run as PowerShell.
const TOAST = [
  '[Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] | Out-Null',
  '$xml = [Windows.UI.Notifications.ToastNotificationManager]::GetTemplateContent([Windows.UI.Notifications.ToastTemplateType]::ToastText02)',
  '$text = $xml.GetElementsByTagName("text")',
  '$text.Item(0).AppendChild($xml.CreateTextNode($env:SGBUS_TITLE)) | Out-Null',
  '$text.Item(1).AppendChild($xml.CreateTextNode($env:SGBUS_BODY)) | Out-Null',
  "$app = '{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\\WindowsPowerShell\\v1.0\\powershell.exe'",
  '[Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier($app).Show([Windows.UI.Notifications.ToastNotification]::new($xml))',
].join('; ');

// Sends one: Windows' toast, or notify-send on Linux. Says whether it went.
function notify(title, body) {
  if (WINDOWS) {
    const sent = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', TOAST], {
      env: { ...process.env, SGBUS_TITLE: title, SGBUS_BODY: body }, windowsHide: true,
    });
    return !sent.error && sent.status === 0;
  }
  return !spawnSync('notify-send', ['--app-name=SG Bus Timings', title, body]).error;
}

// The routines due now, each once a day: from its time to five minutes after, so a minute the
// timer missed still sends it. What was sent is kept beside the stop list.
async function routinesRun(opts) {
  const c = core.config();
  const firedFile = path.join(CACHE_DIR, 'routines-sent.json');
  let fired = {};
  try { fired = JSON.parse(fs.readFileSync(firedFile, 'utf8')); } catch { /* none yet */ }
  const sg = new Date(Date.now() + SG_OFFSET_MS);
  const today = sg.toISOString().slice(0, 10);
  const minute = sg.getUTCHours() * 60 + sg.getUTCMinutes();
  const dow = ((sg.getUTCDay() + 6) % 7) + 1;
  const due = c.routines.filter((r) => {
    const at = Number(r.time.slice(0, 2)) * 60 + Number(r.time.slice(2));
    return r.days.includes(dow) && minute >= at && minute - at <= 5 && fired[r.id] !== today;
  });
  for (const r of due) {
    const filter = r.buses.length ? r.buses.join(',') : null;
    let body;
    try {
      const lines = await core.stopTimings(r.code, filter, { details: false });
      body = lines.slice(1).map(core.plain).join('\n');
    } catch (e) {
      body = core.plain(`Couldn't get the timings just now: ${e.message}`);
    }
    const title = core.plain(`${r.name} (${r.code})`);
    console.log(core.ansi([core.bold(title), body].join('\n')));
    if (opts.notify && !notify(title, body)) {
      console.error(core.ansi(core.dim(WINDOWS ? "Windows wouldn't show the notification, so it's only printed here." : 'notify-send isn\'t installed (libnotify-bin), so it\'s only printed here.')));
    }
    fired[r.id] = today;
  }
  if (due.length) {
    fs.mkdirSync(CACHE_DIR, { recursive: true });
    fs.writeFileSync(firedFile, JSON.stringify(fired));
  }
}

// ---------- picking from a list ----------

// The last list shown, for a one-off `sgbus pick 2` after it (the core's host.picks).
const PICKS_FILE = path.join(CACHE_DIR, 'picks.json');
const picks = {
  load: () => JSON.parse(fs.readFileSync(PICKS_FILE, 'utf8')),
  save(items) {
    fs.mkdirSync(CACHE_DIR, { recursive: true });
    fs.writeFileSync(PICKS_FILE, JSON.stringify(items));
  },
};

const interactive = () => !!(process.stdin.isTTY && process.stdout.isTTY);

// Under a list, one line to pick from it: "› 3. Bedok Int (84009)". Up and Down (or Tab) go
// through the options, round from the last to the first; a number goes to it (two digits typed
// quickly make 12); Enter picks; Esc or Ctrl+C leaves it. It has the keyboard to itself while it's
// up: the prompt's own key handling (readline's) is set aside and put back after. At the prompt,
// a letter leaves it and starts the next command, so typing never goes astray; on its own, q
// leaves it too. Answers the option picked, null for none, or 'quit' for Ctrl+C outside the prompt.
function choose(items, rl = null) {
  const readline = require('readline');
  const input = process.stdin;
  readline.emitKeypressEvents(input);
  return new Promise((resolve) => {
    const theirs = input.listeners('keypress');
    input.removeAllListeners('keypress');
    const wasRaw = !!input.isRaw;
    rl?.pause();
    input.setRawMode(true);
    input.resume();
    let at = 0;
    let typed = '';
    let typedAt = 0;
    const hint = '  ↑↓ then Enter, or its number · Esc';
    const draw = () => {
      const room = Math.max(20, (process.stdout.columns || 80) - 1 - hint.length);
      let text = `› ${at + 1}. ${core.plain(items[at].label)}`;
      if (text.length > room) text = `${text.slice(0, room - 1)}…`;
      process.stdout.write(`\r\x1b[2K${core.ansi(`${core.green(text)}${core.dim(hint)}`)}`);
    };
    const finish = (picked, typeOn = '') => {
      input.off('keypress', onKey);
      for (const l of theirs) input.on('keypress', l);
      input.setRawMode(wasRaw);
      process.stdout.write('\r\x1b[2K');
      if (rl) rl.resume();
      else input.pause();
      // The letter that left it, for the prompt to start its next command with.
      resolve(typeOn ? { typeOn } : picked);
    };
    function onKey(str, key = {}) {
      if (key.ctrl && key.name === 'c') return finish(rl ? null : 'quit');
      if (key.name === 'escape' || (!rl && str === 'q')) return finish(null);
      if (key.name === 'return' || key.name === 'enter') return finish(items[at]);
      if (rl && str && !key.ctrl && !key.meta && /^[^\d\s]$/.test(str)) return finish(null, str);
      if (key.name === 'down' || key.name === 'tab') at = (at + 1) % items.length;
      else if (key.name === 'up') at = (at + items.length - 1) % items.length;
      else if (key.name === 'home') at = 0;
      else if (key.name === 'end') at = items.length - 1;
      else if (/^\d$/.test(str || '')) {
        typed = Date.now() - typedAt < 1200 ? typed + str : str;
        typedAt = Date.now();
        let n = Number(typed);
        if (!(n >= 1 && n <= items.length)) [typed, n] = [str, Number(str)];
        if (n >= 1 && n <= items.length) at = n - 1;
      } else return;
      draw();
    }
    input.on('keypress', onKey);
    draw();
  });
}

// A command, then, in a terminal, the selector under any list it shows, and what's picked from
// it, as long as each pick shows another list. Elsewhere (a pipe, cron, --json), a list says how
// to pick from it instead. Answers a letter typed to leave the selector, for the prompt.
async function runPicking(words, rl = null) {
  await core.run(words);
  let items = core.offered();
  if (!items || words.includes('--json') || words.includes('-j')) return;
  if (!interactive()) {
    if (!rl) console.error(core.ansi(core.dim('sgbus pick N picks one.')));
    return;
  }
  while (items) {
    const picked = await choose(items, rl);
    if (picked === 'quit') {
      process.exitCode = 130;
      return;
    }
    if (!picked) return;
    if (picked.typeOn) return picked.typeOn;
    console.log(core.ansi(core.dim(`› ${items.indexOf(picked) + 1}. ${core.plain(picked.label)}`)));
    await core.run(picked.words);
    items = core.offered();
  }
}

// ---------- updating itself ----------

const newer = (a, b) => {
  const x = String(a).split('.').map((n) => parseInt(n, 10) || 0);
  const y = String(b).split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  return false;
};

// The single file updates itself in place; the .deb's is apt's to replace, and winget's is
// winget's. sgbus.exe on its own swaps itself: Windows lets a running .exe be renamed, not
// overwritten, so the old one steps aside as sgbus.exe.old, cleared up the next time it runs.
async function update() {
  const out = (...lines) => console.log(core.ansi(lines.join('\n')));
  const latest = (await core.get('/api/app-release'))?.version;
  if (!latest || !newer(latest, VERSION)) return out(`sgbus ${VERSION} is the newest.`);
  const deb = `https://github.com/${REPO}/releases/latest/download/sg-bus-timings-cli-${latest}-all.deb`;
  const self = fs.realpathSync(SEA ? process.execPath : process.argv[1] || __filename);
  if (WINDOWS && /[\\/]Microsoft[\\/]WinGet[\\/]/i.test(self)) {
    return out(`sgbus ${latest} is out (you have ${VERSION}). Installed with winget, so update it the same way:`, `  winget upgrade ${WINGET_ID}`);
  }
  if (SEA && WINDOWS) {
    const res = await fetch(`https://github.com/${REPO}/releases/latest/download/sgbus.exe`, { headers: { 'user-agent': `sgbus-cli/${VERSION}` }, signal: AbortSignal.timeout(300000) });
    const exe = res.ok ? Buffer.from(await res.arrayBuffer()) : null;
    if (!exe || exe.length < 1e6 || exe.subarray(0, 2).toString() !== 'MZ') throw new core.Fail("The download wasn't sgbus.exe. Try again later.");
    fs.writeFileSync(`${self}.new`, exe);
    try { fs.unlinkSync(`${self}.old`); } catch { /* none left */ }
    fs.renameSync(self, `${self}.old`);
    fs.renameSync(`${self}.new`, self);
    return out(`Updated sgbus to ${latest}.`);
  }
  if (self.startsWith('/usr/')) {
    return out(`sgbus ${latest} is out (you have ${VERSION}). Installed from the .deb, so update it the same way:`,
      `  curl -LO ${deb}`, `  sudo apt install ./sg-bus-timings-cli-${latest}-all.deb`);
  }
  const code = await core.get(`https://github.com/${REPO}/releases/latest/download/sgbus`, { text: true, timeout: 60000 });
  if (!code.startsWith('#!/usr/bin/env node')) throw new core.Fail("The download wasn't the sgbus script. Try again later.");
  const tmp = `${self}.new`;
  fs.writeFileSync(tmp, code, { mode: 0o755 });
  fs.renameSync(tmp, self);
  out(`Updated sgbus to ${latest}.`);
}

// The old sgbus.exe a Windows update left beside the new one.
if (SEA && WINDOWS) {
  try { fs.unlinkSync(`${process.execPath}.old`); } catch { /* none */ }
}

// ---------- the commands ----------

vm.runInThisContext(siteScripts()[CORE_FILE], { filename: CORE_FILE });
const core = globalThis.SgbusCore.create({
  version: VERSION,
  site: SITE,
  colour,
  fetch: (url, { timeout, headers, ...init }) => fetch(url, {
    ...init,
    headers: { 'user-agent': `sgbus-cli/${VERSION}`, ...headers },
    signal: AbortSignal.timeout(timeout),
  }),
  stops,
  scripts: loadSite,
  store,
  out: (text) => console.log(text),
  err: (text) => console.error(text),
  clear: () => process.stdout.write('\x1b[2J\x1b[H'),
  savedIn: CONFIG_FILE,
  stopKey: 'Ctrl+C',
  linux: true,
  update,
  routinesRun,
  afterRoutineAdd: timerHint,
  picks,
});

// ---------- the prompt ----------

// `sgbus` on its own, in a terminal: a prompt of its own, so each command is typed without
// "sgbus" in front, like a chat with the bot. Up and down go through what you've typed before
// (kept beside the stop list, the last HISTORY_MAX), Tab finishes a command or a place's name,
// and Ctrl+C stops a -w, or clears what's typed. exit, quit or Ctrl+D leaves.
const HISTORY_MAX = 500;

async function repl() {
  const readline = require('readline');
  const historyFile = path.join(CACHE_DIR, 'history');
  let history = [];
  try { history = fs.readFileSync(historyFile, 'utf8').split('\n').filter(Boolean).slice(-HISTORY_MAX).reverse(); } catch { /* none yet */ }
  const rl = readline.createInterface({
    input: process.stdin, output: process.stdout, completer: core.complete, history, historySize: HISTORY_MAX,
    prompt: core.ansi(`${core.green('sgbus')}${core.dim('>')} `),
  });
  let busy = false;
  rl.on('SIGINT', () => {
    if (core.watching()) return core.stopWatching();
    if (busy) return;
    if (rl.line) {
      rl.write(null, { ctrl: true, name: 'u' });
      return;
    }
    console.log(core.ansi(`\n${core.dim('exit, or Ctrl+D, to leave.')}`));
    rl.prompt();
  });
  console.log([...core.intro(), ''].join('\n'));
  rl.prompt();
  for await (const line of rl) {
    let words = core.wordsOf(line.trim());
    if (words[0] === 'sgbus') words = words.slice(1);
    const [first] = words;
    if (first === 'exit' || first === 'quit' || first === 'q') break;
    // Your calendar's private link isn't kept, on disk or for Up.
    if (!core.remembered(line)) rl.history = rl.history.filter(core.remembered);
    else if (words.length) {
      try { fs.mkdirSync(CACHE_DIR, { recursive: true }); fs.appendFileSync(historyFile, `${line.trim()}\n`); } catch { /* this session only */ }
    }
    if (first === 'clear') process.stdout.write('\x1b[2J\x1b[H');
    else if (first === 'help' && words.length === 1) console.log(`${core.promptHelp()}\n`);
    else if (words.length) {
      busy = true;
      let typeOn = '';
      try {
        typeOn = (await runPicking(words, rl)) || '';
      } catch (e) {
        core.report(e);
      } finally {
        busy = false;
      }
      console.log('');
      rl.prompt();
      if (typeOn) rl.write(typeOn);
      continue;
    }
    rl.prompt();
  }
  rl.close();
}

// In a terminal with nothing after it, or as `sgbus shell` (which also reads commands piped in,
// a line each), the prompt; otherwise the one command, as cron and the routines' timer run it.
const argv = process.argv.slice(2);
if ((!argv.length && process.stdin.isTTY && process.stdout.isTTY) || (argv.length === 1 && argv[0] === 'shell')) {
  repl().catch((e) => { core.report(e); process.exitCode = 1; });
} else {
  runPicking(argv).catch((e) => { core.report(e); process.exitCode = 1; });
}
