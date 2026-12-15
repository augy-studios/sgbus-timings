// Sync's relay fallback on the joining device (js/sync.js's joinSync and joinAttempt, js/p2p.js's
// getRelayIceServers; docs/CFTURN-p2p-spec.md), with a stand-in for P2P.Guest so no WebRTC runs,
// and /api/turn answered from below.
//
//   node scripts/sync-relay-test.cjs
//
// Needs Playwright as scripts/bus-times-test.cjs does (PLAYWRIGHT=, CHROME= the same). No server:
// the page is served from main-site/ by Playwright itself.
//
// What it checks:
//   1. A direct attempt that's unreachable is followed by one relay attempt, with STUN and the
//      relay's servers and 20 seconds; Trying another route… shows, never Could not reach, in
//      between; connected through the relay it says so.
//   2. That code is remembered for the tab: after a drop, joining again goes straight to the
//      relay, with the servers kept from before. Stop forgets it.
//   3. A relay attempt whose channel turns out direct says plainly Connected.
//   4. A direct attempt that connects asks /api/turn nothing.
//   5. A wrong code (peer-unavailable) says so, and asks /api/turn nothing.
//   6. The relay attempt unreachable too: Could not reach, and no third attempt.
//   7. The relay unavailable (503, 429): Could not reach, as before there was one.
//   8. Cancel while the relay's servers are being fetched: no relay attempt after.
//   9. joinSync(code, { forceRelay: true }) skips the direct attempt.
//  10. No errors on the page.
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
const CODE = 'BX7K2P';
const RELAY = [{ urls: ['turn:relay.test:3478?transport=udp', 'turns:relay.test:443?transport=tcp'], username: 'made-up', credential: 'made-up' }];
const CONNECTING = 'Connecting to the other device…';
const ANOTHER = 'Trying another route…';
const UNREACHABLE = 'Could not reach the other device. Try joining the same wifi';
const CONNECTED = 'Connected to the other device.';
const RELAYED = 'Connected to the other device, through a relay.';

let fails = 0;
function ok(what, cond, detail = '') {
  if (cond) console.log(`ok   ${what}`);
  else { fails++; console.log(`FAIL ${what}${detail ? `: ${detail}` : ''}`); }
}

// The stand-in for P2P.Guest: each attempt takes the next of window.__plan ('unreachable',
// 'connected', 'error', or nothing to stay connecting), and is written down in window.__attempts.
function fakeGuest() {
  window.__attempts = [];
  window.__plan = [];
  window.__relayed = true;
  window.__statuses = [];
  window.__guests = [];
  new MutationObserver(() => {
    const t = document.querySelector('#syncStatusText').textContent;
    if (t && window.__statuses[window.__statuses.length - 1] !== t) window.__statuses.push(t);
  }).observe(document.querySelector('#syncStatus'), { subtree: true, childList: true, characterData: true });
  P2P.isRelayed = async () => window.__relayed;
  P2P.Guest = class extends EventTarget {
    constructor() { super(); this.status = 'idle'; this.link = { peerConnection: {} }; window.__guests.push(this); }
    setStatus(status, detail = {}) {
      this.status = status;
      this.dispatchEvent(new CustomEvent('status', { detail: { status, ...detail } }));
    }
    async connect(code, metadata, opts = {}) {
      const what = window.__plan.shift();
      window.__attempts.push({ code, iceServers: opts.iceServers, timeoutMs: opts.timeoutMs });
      this.setStatus('connecting');
      await new Promise((r) => setTimeout(r, 300));
      if (this.closed || !what) return;
      if (what === 'error') this.setStatus('error', { message: 'Nobody is showing that code. Check it and try again.' });
      else this.setStatus(what);
    }
    send() {}
    close() { this.closed = true; this.setStatus('idle'); }
    leave() { this.close(); }
  };
}

(async () => {
  const browser = await playwright.chromium.launch({ headless: true, ...(process.env.CHROME && { executablePath: process.env.CHROME }) });
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
  await context.addInitScript(() => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.clear();
    const set = (k, v) => localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v));
    set('sgbus_first_run', 'done'); set('sgbus_first_run_again', '1'); set('sgbus_setup', 'done');
    set('sgbus_tour', 'done');
    set('sgbus_tours', ['glance', 'timings', 'favs', 'nav', 'alerts', 'trips', 'places', 'explorer']);
    set('sgbus_start', 'glance');
    set('sgbus_gta6_offer', '1');
    set('sgbus_ikea_offer', '1');
    set('sgbus_share_tip', '1');
  });

  const turn = { calls: 0, status: 200, delay: 0, origins: [] };
  await context.route(`${ORIGIN}/**`, async (route) => {
    const url = new URL(route.request().url());
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    if (url.pathname === '/api/turn') {
      turn.calls++;
      turn.origins.push(`${route.request().method()} ${route.request().headers().origin || ''}`);
      if (turn.delay) await new Promise((r) => setTimeout(r, turn.delay));
      return turn.status === 200 ? json({ iceServers: RELAY, ttl: 14400 }) : json({ error: 'x' }, turn.status);
    }
    if (url.pathname === '/api/bus-stops') return json([]);
    if (url.pathname === '/api/service-alerts') return json({ train: { Status: 1, AffectedSegments: [], Message: [] }, traffic: [], lifts: [], fetchedAt: Date.now() });
    if (url.pathname === '/api/notices') return json({ at: Date.now(), items: [] });
    if (url.pathname.startsWith('/api/')) return route.fulfill({ status: 404, contentType: 'application/json', body: '{}' });
    const file = path.join(SITE, url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname));
    if (!file.startsWith(SITE) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return route.fulfill({ status: 404, body: '' });
    return route.fulfill({ status: 200, contentType: TYPES[path.extname(file)] || 'application/octet-stream', body: fs.readFileSync(file) });
  });
  await context.route(/^(?!https:\/\/sgbus\.test\/)/, (route) => route.fulfill({ status: 404, body: '' }));
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e.message)));

  // A fresh page: p2p.js's kept servers gone, Settings open on Sync, the stand-in in place.
  const fresh = async () => {
    await page.goto(`${ORIGIN}/`);
    await page.waitForFunction(() => window.P2P && window.joinSync && document.documentElement.hasAttribute('data-view'));
    await page.evaluate(() => document.querySelectorAll('.modal-backdrop:not(.hidden):not(.docked)').forEach((m) => window.closeModal?.(m.id)));
    await page.evaluate(() => openSettings('sync'));
    await page.waitForTimeout(300);
    await page.evaluate(fakeGuest);
  };
  const run = async (plan, { force = false, wait = 1500 } = {}) => {
    await page.evaluate(([p, c, f]) => {
      window.__plan = p;
      window.__attempts = [];
      window.__statuses = [];
      joinSync(c, { forceRelay: f });
    }, [plan, CODE, force]);
    await page.waitForTimeout(wait);
    return page.evaluate(() => ({
      attempts: window.__attempts,
      statuses: window.__statuses,
      text: document.querySelector('#syncStatusText').textContent,
      role: sync.role,
      remembered: sessionStorage.getItem('sgbus_sync_relay_code'),
    }));
  };
  const hasTurn = (a) => JSON.stringify(a?.iceServers || []).includes('turn:relay.test');
  const hasStun = (a) => JSON.stringify(a?.iceServers || []).includes('stun:stun.l.google.com');

  // ---------- 1. direct, then the relay ----------
  await fresh();
  let r = await run(['unreachable', 'connected']);
  ok('1. two attempts', r.attempts.length === 2, JSON.stringify(r.attempts));
  ok('1. the first STUN only, as before', r.attempts[0] && r.attempts[0].iceServers === undefined && r.attempts[0].timeoutMs === undefined);
  ok('1. the second with STUN and the relay, for 20 seconds', hasTurn(r.attempts[1]) && hasStun(r.attempts[1]) && r.attempts[1].timeoutMs === 20000, JSON.stringify(r.attempts[1]));
  ok('1. one POST to /api/turn from the page itself', turn.calls === 1 && turn.origins[0] === `POST ${ORIGIN}`, turn.origins.join());
  ok('1. Connecting, then Trying another route…, then through a relay', r.statuses.join(' > ') === [CONNECTING, ANOTHER, RELAYED].join(' > '), r.statuses.join(' > '));
  ok('1. never Could not reach in between', !r.statuses.some((s) => s.startsWith(UNREACHABLE)));
  ok('1. the code remembered for the tab', r.remembered === CODE, r.remembered);

  // ---------- 2. back after a drop: straight to the relay ----------
  await page.evaluate(() => window.__guests[window.__guests.length - 1].setStatus('dropped'));
  ok('2. a drop keeps the code', await page.evaluate(() => sessionStorage.getItem('sgbus_sync_relay_code')) === CODE);
  r = await run(['connected']);
  ok('2. joining again goes straight to the relay', r.attempts.length === 1 && hasTurn(r.attempts[0]) && r.attempts[0].timeoutMs === 20000, JSON.stringify(r.attempts));
  ok('2. with the servers kept from before', turn.calls === 1, `${turn.calls} calls`);
  ok('2. Trying another route… straight away', r.statuses[0] === ANOTHER && r.text === RELAYED, r.statuses.join(' > '));
  await page.click('#syncEnd');
  ok('2. Disconnect forgets the code', await page.evaluate(() => sessionStorage.getItem('sgbus_sync_relay_code')) === null);

  // ---------- 3. a relay attempt that's direct after all ----------
  await page.evaluate(() => { window.__relayed = false; });
  r = await run(['unreachable', 'connected']);
  ok('3. a relay attempt whose channel is direct says plainly Connected', r.text === CONNECTED && r.attempts.length === 2, r.text);
  await page.click('#syncEnd');
  await page.evaluate(() => { window.__relayed = true; });

  // ---------- 4. direct works ----------
  await fresh();
  turn.calls = 0;
  r = await run(['connected']);
  ok('4. connected directly in one attempt', r.attempts.length === 1 && r.text === CONNECTED && r.attempts[0].iceServers === undefined, r.text);
  ok('4. /api/turn never asked', turn.calls === 0, `${turn.calls} calls`);
  ok('4. nothing remembered', r.remembered === null);
  await page.click('#syncEnd');

  // ---------- 5. a wrong code ----------
  r = await run(['error']);
  ok('5. a wrong code says so', r.text.startsWith('Nobody is showing that code') && r.role === null, r.text);
  ok('5. one attempt, and /api/turn never asked', r.attempts.length === 1 && turn.calls === 0, `${r.attempts.length} attempts, ${turn.calls} calls`);

  // ---------- 6. the relay unreachable too ----------
  r = await run(['unreachable', 'unreachable', 'connected'], { wait: 2000 });
  ok('6. both unreachable: Could not reach', r.text.startsWith(UNREACHABLE) && r.role === null, r.text);
  ok('6. no third attempt', r.attempts.length === 2, `${r.attempts.length} attempts`);
  ok('6. Could not reach only at the end', r.statuses.filter((s) => s.startsWith(UNREACHABLE)).length === 1 && r.statuses[r.statuses.length - 1].startsWith(UNREACHABLE), r.statuses.join(' > '));

  // ---------- 7. the relay unavailable ----------
  for (const status of [503, 429, 403]) {
    await fresh();
    turn.calls = 0;
    turn.status = status;
    r = await run(['unreachable', 'connected']);
    ok(`7. /api/turn ${status}: Could not reach, as before there was one`, r.text.startsWith(UNREACHABLE) && r.role === null && r.attempts.length === 1 && turn.calls === 1, `${r.text} / ${r.attempts.length} attempts`);
  }
  turn.status = 200;

  // ---------- 8. cancelled while fetching ----------
  await fresh();
  turn.delay = 1500;
  r = await run(['unreachable', 'connected'], { wait: 700 });
  ok('8. fetching the relay: Trying another route…', r.text === ANOTHER, r.text);
  await page.click('#syncEnd');
  await page.waitForTimeout(2000);
  r = await page.evaluate(() => ({ attempts: window.__attempts.length, role: sync.role, conn: !!sync.conn }));
  ok('8. Cancel: no relay attempt after', r.attempts === 1 && r.role === null && !r.conn, JSON.stringify(r));
  turn.delay = 0;

  // ---------- 9. forced ----------
  r = await run(['connected'], { force: true });
  ok('9. forceRelay skips the direct attempt', r.attempts.length === 1 && hasTurn(r.attempts[0]) && r.text === RELAYED, JSON.stringify(r.attempts));
  await page.click('#syncEnd');

  ok('10. no errors on the page', !errors.length, errors.join(' | '));
  await browser.close();
  console.log(fails ? `\n${fails} failed` : '\nall passed');
  process.exit(fails ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
