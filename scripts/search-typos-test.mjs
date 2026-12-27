// A search that finds nothing, tried again as what was probably meant (docs/search-typos-spec.md):
// English and Malay by their spelling (main-site/js/spelling.js) and Chinese by its sound (`say` in
// data/rail-stations.json, js/station-search.js), then /api/places and the command line with both.
// The page's own check is search-typos-test.cjs.
//
//   node scripts/search-typos-test.mjs
//
// No browser, and nothing fetched from outside: the real stations, and a few stops from below.
import { createServer } from 'node:http';
import { execFile } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { promisify } from 'node:util';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const load = (f) => import(pathToFileURL(join(ROOT, f)).href);
let fails = 0;
const ok = (name, cond, extra = '') => { console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${extra && !cond ? ` :: ${extra}` : ''}`); if (!cond) fails++; };

const STOPS = [
  ['84009', 'Bedok Int', 'Bedok Nth Dr', 1.3240, 103.9300], ['84031', 'Bedok Stn Exit A', 'New Upp Changi Rd', 1.3200, 103.9300],
  ['84501', 'Blk 109', 'Bedok Nth Rd', 1.3310, 103.9360], ['75009', 'Tampines Int', 'Tampines Ctrl 1', 1.3540, 103.9450],
  ['76051', 'Blk 897', 'Tampines St 81', 1.3490, 103.9330], ['28009', 'Jurong East Int', 'Jurong Gateway Rd', 1.3340, 103.7430],
  ['54009', 'Ang Mo Kio Int', 'Ang Mo Kio Ave 8', 1.3690, 103.8480], ['46009', 'Woodlands Int', 'Woodlands Sq', 1.4370, 103.7860],
  ['43009', 'Bt Batok Int', 'Bt Batok Ctrl', 1.3490, 103.7500], ['08057', 'Dhoby Ghaut Stn Exit B', 'Penang Rd', 1.2990, 103.8450],
  ['09047', 'Orchard Stn/Lucky Plaza', 'Orchard Rd', 1.3040, 103.8330], ['11401', 'Holland Village', 'Holland Rd', 1.3110, 103.7960],
];
const list = STOPS.map(([code, name, road]) => ({ code, name, road }));

await load('main-site/js/contractions.js');
await load('main-site/js/spelling.js');
await load('main-site/js/station-search.js');
const { StationSearch: SS, Spelling } = globalThis;
const data = JSON.parse(readFileSync(join(ROOT, 'main-site/data/rail-stations.json'), 'utf8'));
SS.use(data.stations, data.say);

// 1. Chinese by its sound.
const heard = (q) => { const h = SS.match(q, 'zh-SG'); return `${h.map((x) => x.station.name)[0] || ''}:${SS.fixedName(h)}`; };
for (const [typed, name, fixed] of [
  ['欲狼', 'Jurong East', '裕廊'], ['欲狼地铁站', 'Jurong East', '裕廊'], ['玉郎東', 'Jurong East', '裕廊东'], ['红毛桥', 'Ang Mo Kio', '宏茂桥'],
  ['今文泰', 'Clementi', '金文泰'], ['無落', 'Bedok', '勿洛'], ['中巴鲁', 'Tiong Bahru', '中峇鲁'], ['张宜机场', 'Changi Airport', '樟宜机场'],
]) ok(`1. ${typed} finds ${name}, as ${fixed}`, heard(typed) === `${name}:${fixed}`, heard(typed));
ok('1. sounds alike count when nothing sounds the same: 山巴旺 (shan) finds 三巴旺 (san)', heard('山巴旺') === 'Sembawang:三巴旺', heard('山巴旺'));
ok('1. the right characters aren’t called wrong, with 站 after them or not', heard('裕廊') === 'Jurong East:' && heard('裕廊站') === 'Jurong East:', heard('裕廊站'));
ok('1. one character, or a place that’s no station, finds nothing', !SS.match('椰', 'zh-SG').length && !SS.match('万里长城', 'zh-SG').length);
ok('1. every station is found by its own name and by the pinyin table',
  data.stations.every((s) => [...s.zh].length === s.py.split(' ').length && s.py.split(' ').every((p, i) => data.say[p]?.includes([...s.zh][i]))),
  data.stations.filter((s) => [...s.zh].length !== s.py.split(' ').length).map((s) => s.name).join());
ok('1. the bot has the same file', readFileSync(join(ROOT, 'main-site/data/rail-stations.json')).equals(readFileSync(join(ROOT, 'telegram-bot/src/rail_stations.json'))));

// 2. English and Malay by their spelling.
const { matchStops } = await load('main-site/api/_lib/stop-search.js');
const nodes = list.map((s) => ({ kind: 'stop', ...s }));
const words = Spelling.vocab(list, SS.all());
const finds = (t) => !!SS.find(t) || matchStops(nodes, t, 1).length > 0;
const fix = (q) => Spelling.fix(q, words, finds);
const fix2 = (q) => Spelling.fix(q, more, (t) => finds(t) || others.some((s) => s.name.toLowerCase().includes(t.toLowerCase())));
for (const [typed, fixed] of [
  ['bedko', 'Bedok'], ['tampnies', 'Tampines'], ['tampenis st 81', 'Tampines St 81'], ['blk 109 bedko', 'Blk 109 Bedok'], ['bedko mrt', 'Bedok MRT'],
  ['angmokio', 'Ang Mo Kio'], ['ang mo koi', 'Ang Mo Kio'], ['dhobi gaut', 'Dhoby Ghaut'], ['wood lands', 'Woodlands'], ['bedokint', 'Bedok Int'],
  ['bukti batok', 'Bukit Batok'], ['orchad rd', 'Orchard Rd'], ['jurnog', 'Jurong'], ['holand v', 'Holland v'],
]) ok(`2. ${typed} is ${fixed}`, fix(typed) === fixed, fix(typed));
for (const typed of ['asdfgh', 'xyz', 'mcdonalds', 'abc', '99999', '', '欲狼', 'a very long sentence about nothing that anyone would call a stop'])
  ok(`2. "${typed.slice(0, 30)}" is left alone`, fix(typed) === '', fix(typed));
ok('2. numbers stay as they were typed', fix('tampenis st 82') === '' && Spelling.guess('tampenis st 82', words) === 'Tampines St 82');
// Words that are right, near ones that are something else: real names, from the real stops.
const others = ['Opp Southpoint', 'Kentish Lodge', 'Aft Baker St', 'Bef Hypermarket', 'Petrochem', 'Water', 'Cath', 'Wen', 'Cube', 'Kassim', 'Galmon', 'Mountbatten Stn', 'Stevens Stn', 'Tanah Merah', 'Siglap Ctr', 'Basin', 'Light Ctr', 'Southaven', "S'pore Zoo", 'Rochor Stn'].map((name) => ({ name, road: '' }));
const more = Spelling.vocab([...list, ...others], SS.all());
for (const typed of ['northpoint', 'dentist', 'hawker', 'petrol', 'weather', 'watten', 'cathay', 'when', 'jcube', 'nassim', 'gallop', 'mount e', 'stesen', 'takash', 'singap', 'badmin', 'tampines mall', 'zoom', 'doctor'])
  ok(`2. ${typed} isn’t another place`, fix2(typed) === '', fix2(typed));
ok('2. the first letter left out, or swapped with the next', fix('edok') === 'Bedok' && fix('ebdok') === 'Bedok' && fix('vedok') === '', `${fix('edok')} ${fix('ebdok')} ${fix('vedok')}`);
ok('2. far too long to be a stop: left alone, at once', Spelling.likely('bedko'.repeat(5000), words).length === 0 && Spelling.likely(`bedko ${'x'.repeat(100)}`, words).length === 0);
ok('2. distance: a swap of two letters next to each other is one', Spelling.distance('bedko', 'bedok').whole === 1 && Spelling.distance('bedk', 'bedok').whole === 1 && Spelling.distance('tampn', 'tampines').start === 0 + 1);

// 3. /api/places, and the command line, against a stand-in for the site.
const stopsBody = STOPS.map(([c, n, r, la, lo]) => ({ c, n, r, la, lo }));
const server = createServer((req, res) => {
  const { pathname } = new URL(req.url, 'http://x');
  const body = pathname === '/api/bus-stops' ? stopsBody : pathname === '/data/rail-stations.json' ? data : null;
  res.writeHead(body ? 200 : 404, { 'content-type': 'application/json' });
  res.end(JSON.stringify(body ?? {}));
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const site = `http://127.0.0.1:${server.address().port}`;
const home = mkdtempSync(join(tmpdir(), 'sgbus-cli-'));
const sgbus = (...args) => promisify(execFile)(process.execPath, [join(ROOT, 'cli/sgbus.js'), ...args], {
  env: { ...process.env, SGBUS_SITE: site, HOME: home, XDG_CONFIG_HOME: join(home, 'c'), XDG_CACHE_HOME: join(home, 'k'), USERPROFILE: home, APPDATA: join(home, 'a'), LOCALAPPDATA: join(home, 'l'), NO_COLOR: '1' },
}).then((r) => `${r.stdout}${r.stderr}`, (e) => `${e.stdout}${e.stderr}`);
const typo = await sgbus('search', 'tampnies');
ok('3. the command line: sgbus search tampnies lists Tampines’ stops, and says so', /Nothing for "tampnies"\. Showing "Tampines"\./.test(typo) && /75009/.test(typo) && !/84009/.test(typo), typo);
const zh = await sgbus('search', '欲狼');
ok('3. the command line: 欲狼 lists Jurong East’s', /Showing "裕廊"\./.test(zh) && /28009/.test(zh), zh);
const plain = await sgbus('search', 'tampines');
ok('3. the command line: nothing said for a search that found stops', /75009/.test(plain) && !/Nothing for/.test(plain), plain);
const none = await sgbus('search', 'asdfgh');
ok('3. the command line: still nothing for nonsense', /No bus stops matched/.test(none), none);
for (const args of [['holand village'], ['stop', 'holand village']]) {
  const one = await sgbus(...args);
  ok(`3. the command line: sgbus ${args.join(' ')} says its one stop is a guess`, /Nothing for "holand village"\. Showing "Holland Village"\./.test(one), one);
}
ok('3. the command line: and not when it was typed right', !/Nothing for/.test(await sgbus('stop', 'holland village')));
server.close();

const asked = [];
let down = ''; // a search OneMap doesn't answer
globalThis.fetch = async (url) => {
  const u = new URL(String(url));
  const json = (body) => new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } });
  if (/onemap/.test(u.hostname)) {
    const q = u.searchParams.get('searchVal');
    if (q) asked.push(q);
    if (q && q === down) throw new Error('offline');
    return json({ found: 0, results: /^Tampines St 82$/.test(q || '') ? [{ BUILDING: 'NIL', BLK_NO: '801', ROAD_NAME: 'TAMPINES STREET 82', ADDRESS: '801 TAMPINES STREET 82 SINGAPORE 520801', POSTAL: '520801', LATITUDE: '1.35', LONGITUDE: '103.93' }] : [] });
  }
  if (u.pathname === '/api/bus-stops') return json(stopsBody);
  if (u.pathname === '/api/bus-routes') return json({});
  throw new Error('offline');
};
const places = (await load('main-site/api/places.js')).default;
let kept = ''; // the last answer's Cache-Control
const ask = (q, lang, fix = '1') => new Promise((resolve) => {
  const res = { setHeader(name, value) { if (name === 'Cache-Control') kept = value; }, status() { return this; }, json: resolve };
  places({ query: { q, lang, ...(fix && { fix }) }, headers: { host: 'sgbus.test' } }, res);
});
const said = (r) => JSON.stringify(r?.slice?.(0, 3));
const jurong = await ask('欲狼', 'zh-SG');
ok('4. /api/places 欲狼: Jurong East station, fixed 裕廊', jurong[0]?.label === 'Jurong East station' && jurong.every((p) => p.fixed === '裕廊'), said(jurong));
const right = await ask('bedok', 'en');
ok('4. /api/places bedok: no `fixed` on a search that found something', right.length > 0 && right.every((p) => !('fixed' in p)), said(right));
const bedok = await ask('bedko', 'en');
ok('4. /api/places bedko: Bedok station first, fixed Bedok on each', bedok[0]?.label === 'Bedok station' && bedok.every((p) => p.fixed === 'Bedok'), said(bedok));
const address = await ask('tampenis st 82', 'en');
ok('4. /api/places tampenis st 82: OneMap’s answer for the likeliest spelling', address[0]?.kind === 'place' && address[0].fixed === 'Tampines St 82' && asked.includes('Tampines St 82'), `${said(address)} ${asked}`);
ok('4. and it’s kept for an hour', /s-maxage=3600/.test(kept), kept);
down = 'Tampines St 82';
await ask('tampenis st 82', 'en');
ok('4. but not when OneMap didn’t answer for the likeliest spelling', kept === 's-maxage=60', kept);
down = '';
for (const [q, lang] of [['bedko', 'en'], ['欲狼', 'zh-SG'], ['tampenis st 82', 'en']]) {
  const r = await ask(q, lang, '');
  ok(`4. /api/places ${q} without fix=1: no guess, as for a calendar event’s place`, r.length === 0, said(r));
}
ok('4. /api/places 裕廊 without fix=1: found by its name', (await ask('裕廊', 'zh-SG', ''))[0]?.label === 'Jurong East station');
ok('4. /api/places asdfgh: nothing', (await ask('asdfgh', 'en')).length === 0);

console.log(fails ? `${fails} FAILED` : 'All passed');
process.exit(fails ? 1 : 0);
