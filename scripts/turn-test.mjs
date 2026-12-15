// Sync's relay (docs/CFTURN-p2p-spec.md): api/turn.js against a stand-in for Cloudflare, and
// js/p2p.js's relay fetch against stand-ins for the function, with no network or browser.
//
//   node scripts/turn-test.mjs
//
// What it checks:
//   1. api/turn.js answers the same site (its custom domain, a preview, localhost) with
//      Cloudflare's iceServers and the TTL, and asks Cloudflare with the key's token and a TTL.
//   2. Another website, no Origin, and an origin only like the site's get 403; a GET gets 405.
//   3. TURN_ALLOWED_ORIGINS: a listed origin gets CORS and its preflight 204; an unlisted one 403.
//   4. Switched off (TURN_DISABLED) or not set up: 503, without asking Cloudflare. Cloudflare
//      failing or unreachable: 502. Never the API token in an answer.
//   5. js/p2p.js's getRelayIceServers: STUN first then the relay's, kept until 10 minutes before
//      they expire, and null for a 403, 429, 503, a bad answer, no relay URL, or a timeout.
//   6. Nothing the site serves holds a relay URL (turn: or turns:) or the variables' values.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import vm from 'node:vm';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const site = join(root, 'main-site');

let failed = 0;
function check(ok, what) {
  if (ok) console.log(`ok   ${what}`);
  else { failed++; console.log(`FAIL ${what}`); }
}

// ---- api/turn.js ----

const KEY_ID = 'test-key-id';
const TOKEN = 'test-api-token-not-real';
const ICE = [
  { urls: ['stun:stun.cloudflare.com:3478', 'stun:stun.cloudflare.com:53'] },
  {
    urls: ['turn:turn.cloudflare.com:3478?transport=udp', 'turns:turn.cloudflare.com:443?transport=tcp'],
    username: 'made-up-user',
    credential: 'made-up-credential',
  },
];

let cloudflare = 'ok'; // 'ok' | 'fail' | 'throw'
const asked = [];
globalThis.fetch = async (url, opts = {}) => {
  asked.push({ url: String(url), opts });
  if (cloudflare === 'throw') throw new Error('offline');
  if (cloudflare === 'fail') return { ok: false, status: 401, json: async () => ({ errors: ['bad token'] }) };
  return { ok: true, status: 201, json: async () => ({ iceServers: ICE }) };
};

const { default: handler } = await import(pathToFileURL(join(site, 'api', 'turn.js')).href);

async function call({ method = 'POST', origin, host = 'sgbus.uwuapps.org', forwarded } = {}) {
  const headers = {};
  if (origin !== undefined) headers.origin = origin;
  if (host) headers.host = host;
  if (forwarded) headers['x-forwarded-host'] = forwarded;
  const res = {
    statusCode: 200, headers: {}, body: undefined,
    setHeader(k, v) { this.headers[k.toLowerCase()] = v; },
    status(c) { this.statusCode = c; return this; },
    json(b) { this.body = b; return this; },
    end() { return this; },
  };
  await handler({ method, headers, body: {} }, res);
  return res;
}

const env = (vars) => {
  for (const k of ['CF_TURN_KEY_ID', 'CF_TURN_API_TOKEN', 'TURN_ALLOWED_ORIGINS', 'TURN_DISABLED']) delete process.env[k];
  Object.assign(process.env, vars);
};

env({ CF_TURN_KEY_ID: KEY_ID, CF_TURN_API_TOKEN: TOKEN });

// 1. The same site.
{
  asked.length = 0;
  const r = await call({ origin: 'https://sgbus.uwuapps.org' });
  check(r.statusCode === 200, 'same site: 200');
  check(JSON.stringify(r.body.iceServers) === JSON.stringify(ICE) && r.body.ttl === 4 * 60 * 60, 'same site: Cloudflare\'s iceServers and a 4-hour TTL');
  check(r.headers['cache-control'] === 'no-store' && r.headers.vary === 'Origin', 'never cached, and varies by Origin');
  check(!('access-control-allow-origin' in r.headers), 'no CORS header for the same site');
  const a = asked[0];
  check(asked.length === 1 && a.url === `https://rtc.live.cloudflare.com/v1/turn/keys/${KEY_ID}/credentials/generate-ice-servers`, 'asks Cloudflare\'s generate-ice-servers for the key');
  check(a?.opts.method === 'POST' && a.opts.headers.Authorization === `Bearer ${TOKEN}` && JSON.parse(a.opts.body).ttl === 14400, 'with the key\'s token and the TTL');
  check(!JSON.stringify(r.body).includes(TOKEN), 'the API token never leaves the function');

  const preview = await call({ origin: 'https://sgbus-git-branch-augy.vercel.app', host: 'sgbus-git-branch-augy.vercel.app' });
  check(preview.statusCode === 200, 'a preview deployment on its own .vercel.app address: 200');
  const local = await call({ origin: 'http://localhost:3000', host: 'localhost:3000' });
  check(local.statusCode === 200, 'vercel dev on localhost: 200');
  const proxied = await call({ origin: 'https://sgbus.uwuapps.org', host: 'internal.vercel', forwarded: 'sgbus.uwuapps.org' });
  check(proxied.statusCode === 200, 'x-forwarded-host is the host when there is one');
}

// 2. Anyone else.
{
  asked.length = 0;
  check((await call({ origin: 'https://evil.example' })).statusCode === 403, 'another website: 403');
  check((await call({})).statusCode === 403, 'no Origin: 403');
  check((await call({ origin: 'https://sgbus.uwuapps.org.evil.example' })).statusCode === 403, 'an origin that only starts like the site\'s: 403');
  check((await call({ origin: 'null' })).statusCode === 403, 'Origin null: 403');
  check((await call({ method: 'GET', origin: 'https://sgbus.uwuapps.org' })).statusCode === 405, 'a GET from the site: 405');
  check(asked.length === 0, 'none of those reached Cloudflare');
}

// 3. Extra origins.
{
  env({ CF_TURN_KEY_ID: KEY_ID, CF_TURN_API_TOKEN: TOKEN, TURN_ALLOWED_ORIGINS: ' https://app.example , https://game.example' });
  const pre = await call({ method: 'OPTIONS', origin: 'https://game.example' });
  check(pre.statusCode === 204 && pre.headers['access-control-allow-origin'] === 'https://game.example' && pre.headers['access-control-allow-methods'] === 'POST', 'a listed origin\'s preflight: 204 with CORS');
  const r = await call({ origin: 'https://app.example' });
  check(r.statusCode === 200 && r.headers['access-control-allow-origin'] === 'https://app.example', 'a listed origin: 200 with CORS');
  check((await call({ origin: 'https://app.example/' })).statusCode === 403, 'a listed origin with a trailing slash isn\'t the same: 403');
  check((await call({ origin: 'https://other.example' })).statusCode === 403, 'an unlisted origin: 403');
  check((await call({ method: 'OPTIONS', origin: 'https://other.example' })).statusCode === 403, 'an unlisted origin\'s preflight: 403');
}

// 4. Off, not set up, Cloudflare failing.
{
  asked.length = 0;
  env({ CF_TURN_KEY_ID: KEY_ID, CF_TURN_API_TOKEN: TOKEN, TURN_DISABLED: '1' });
  check((await call({ origin: 'https://sgbus.uwuapps.org' })).statusCode === 503, 'TURN_DISABLED: 503');
  env({ CF_TURN_KEY_ID: KEY_ID });
  check((await call({ origin: 'https://sgbus.uwuapps.org' })).statusCode === 503, 'no API token: 503');
  env({ CF_TURN_API_TOKEN: TOKEN });
  check((await call({ origin: 'https://sgbus.uwuapps.org' })).statusCode === 503, 'no key ID: 503');
  check(asked.length === 0, 'switched off or not set up, Cloudflare isn\'t asked');

  env({ CF_TURN_KEY_ID: KEY_ID, CF_TURN_API_TOKEN: TOKEN });
  cloudflare = 'fail';
  const fail = await call({ origin: 'https://sgbus.uwuapps.org' });
  check(fail.statusCode === 502 && !JSON.stringify(fail.body).includes(TOKEN), 'Cloudflare refusing (a deleted key): 502');
  cloudflare = 'throw';
  check((await call({ origin: 'https://sgbus.uwuapps.org' })).statusCode === 502, 'Cloudflare unreachable: 502');
  cloudflare = 'ok';
}

// ---- js/p2p.js's getRelayIceServers ----

const STUN = [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun.cloudflare.com:3478' }];

// A fresh copy of p2p.js each time, so its in-memory cache starts empty, with `answer` standing
// in for /api/turn.
function loadP2P(answer) {
  const sent = [];
  let clock = 1_000_000;
  const sandbox = {
    window: {},
    I18n: { t: (k, en) => en },
    crypto: globalThis.crypto,
    AbortController, setTimeout, clearTimeout,
    Date: { now: () => clock },
    fetch: async (url, opts) => { sent.push({ url, opts }); return answer(opts); },
    EventTarget, CustomEvent: class extends Event { constructor(t, o) { super(t); this.detail = o?.detail; } },
    document: { createElement: () => ({}), head: { appendChild() {} } },
  };
  vm.createContext(sandbox);
  vm.runInContext(readFileSync(join(site, 'js', 'p2p.js'), 'utf8'), sandbox);
  return { P2P: sandbox.window.P2P, sent, tick: (ms) => { clock += ms; } };
}
const ok = (body) => async () => ({ ok: true, status: 200, json: async () => body });
const status = (code) => async () => ({ ok: false, status: code, json: async () => ({ error: 'x' }) });

{
  const { P2P, sent, tick } = loadP2P(ok({ iceServers: ICE, ttl: 14400 }));
  const list = await P2P.getRelayIceServers();
  check(JSON.stringify(list) === JSON.stringify([...STUN, ...ICE]), 'the relay list is the STUN list, then the relay\'s');
  check(sent.length === 1 && sent[0].url === '/api/turn' && sent[0].opts.method === 'POST' && sent[0].opts.body === '{}', 'a POST of {} to the same site\'s /api/turn');
  await P2P.getRelayIceServers();
  check(sent.length === 1, 'kept in memory and reused');
  tick((14400 - 600) * 1000 + 1);
  await P2P.getRelayIceServers();
  check(sent.length === 2, 'fetched again 10 minutes before the keys expire');
  check(P2P.RELAY_TIMEOUT_MS === 20000, 'the relay attempt waits 20 seconds');
}

for (const [what, answer] of [
  ['403', status(403)], ['429', status(429)], ['503', status(503)], ['502', status(502)],
  ['no relay URL in the answer', ok({ iceServers: [{ urls: 'stun:stun.cloudflare.com:3478' }], ttl: 14400 })],
  ['an answer without a list', ok({ ttl: 14400 })],
  ['JSON that won\'t parse', async () => ({ ok: true, status: 200, json: async () => { throw new SyntaxError('x'); } })],
  ['the network failing', async () => { throw new TypeError('Failed to fetch'); }],
]) {
  const { P2P } = loadP2P(answer);
  check(await P2P.getRelayIceServers() === null, `no relay for ${what}`);
}

{
  // Slower than the 5-second limit: aborted.
  const { P2P } = loadP2P((opts) => new Promise((_, reject) => {
    opts.signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
  }));
  const started = Date.now();
  check(await P2P.getRelayIceServers() === null && Date.now() - started < 6500, 'no relay when /api/turn takes longer than 5 seconds');
}

// ---- 6. Nothing served holds a relay URL ----

const served = [];
(function walk(dir) {
  for (const name of readdirSync(dir)) {
    if (['node_modules', '.vercel', 'api'].includes(name) || name.startsWith('.env')) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.(js|mjs|html|json|css|webmanifest)$/.test(name)) served.push(p);
  }
})(site);
const holding = served.filter((p) => /\bturns?:\/?\/?[\w.[\]-]+(:\d+)?/i.test(readFileSync(p, 'utf8').replace(/\/\^turns\?:\//g, '')));
check(holding.length === 0, `no relay URL in what the site serves${holding.length ? `: ${holding.map((p) => p.slice(site.length + 1)).join(', ')}` : ''}`);
const p2p = readFileSync(join(site, 'js', 'p2p.js'), 'utf8');
check(!/CF_TURN|rtc\.live\.cloudflare\.com/.test(p2p + readFileSync(join(site, 'js', 'sync.js'), 'utf8')), 'the page never names the key, its token or Cloudflare\'s API');

console.log(failed ? `\n${failed} failed` : '\nAll passed');
process.exit(failed ? 1 : 0);
