// The shared matcher behind stop and station search in other languages (main-site/js/station-search.js,
// which the site, /api/places and the command line all run): names in Chinese and Tamil, pinyin and
// Tamil in Latin letters, the stops named after a station, ranking by language, and the name to show.
// The page's own check is search-multilingual-test.cjs.
//
//   node scripts/search-multilingual-test.mjs
//
// No browser or network: the real data/rail-stations.json, and /api/places with its fetches refused.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
let fails = 0;
const ok = (name, cond, extra = '') => { console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${extra && !cond ? ` :: ${extra}` : ''}`); if (!cond) fails++; };

await import(join(ROOT, 'main-site/js/station-search.js').replace(/^/, 'file:///').replace('file:///C:', 'file:///C:'));
const SS = globalThis.StationSearch;
const data = JSON.parse(readFileSync(join(ROOT, 'main-site/data/rail-stations.json'), 'utf8'));
SS.use(data.stations);
const names = (q, lang) => SS.match(q, lang).map((h) => h.station.name);
const first = (q, lang) => names(q, lang)[0];

// 1. The names are in the data.
ok('1. every station has a Chinese and a Tamil name, pinyin and Tamil in Latin letters',
  data.stations.every((s) => s.zh && s.ta && /^[a-zü ]+$/.test(s.py) && /^[a-z ]+$/.test(s.tr)),
  data.stations.filter((s) => !(s.zh && s.ta && s.py && s.tr)).map((s) => s.name).join());
ok('1. Botanic Gardens and Gardens by the Bay have their Malay names', data.stations.find((s) => s.name === 'Botanic Gardens').ms === 'Kebun Bunga' && data.stations.find((s) => s.name === 'Gardens by the Bay').ms === 'Taman Di Persisiran');

// 2. Every way of typing Bedok.
for (const q of ['勿洛', 'wuluo', 'wu luo', 'Wu-Luo', 'WULUO', 'பிடோக்', 'pitok', 'pidok', 'bitok', 'bidok', 'Pi Tok', 'bedok', 'BEDOK', 'EW5', 'ew5']) {
  ok(`2. ${q} finds Bedok first`, first(q) === 'Bedok', names(q).slice(0, 3).join());
}
ok('2. pinyin of two letters is too short to count', names('wu').every((n) => true) && !SS.match('wu').some((h) => h.via.includes('zh') && h.station.name === 'Bedok'));
ok('2. spaces and hyphens are ignored (one-north, one north, ONENORTH)', first('one north') != null && first('one north') === first('one-north') && first('ONENORTH') === first('one-north'));
ok('2. accents are ignored (Bédok)', first('B\u00e9dok') === 'Bedok');
ok('2. ü is u: 绿洲 lü zhou / lu zhou finds Oasis', first('lu zhou') === 'Oasis' && first('lü zhou') === 'Oasis');
ok('2. Malay name: kebun bunga finds Botanic Gardens through ms', SS.match('kebun bunga')[0].station.name === 'Botanic Gardens' && SS.match('kebun bunga')[0].via.includes('ms'));
ok('2. a Tamil letter spelt another way: jurong kizhakku, jurong kilakku', first('jurong kilakku') === 'Jurong East' && first('jurong kizhakku') === 'Jurong East');

// 3. Through which languages.
const via = (q) => SS.match(q)[0].via.join();
ok('3. 勿洛 and wuluo are zh, பிடோக் and pitok ta, Bedok en', via('勿洛') === 'zh' && via('wuluo') === 'zh' && via('பிடோக்') === 'ta' && via('pitok') === 'ta' && via('bedok') === 'en');
ok('3. a whole name ranks before part of one (勿洛 before 勿洛北)', names('勿洛').slice(0, 2).join() === 'Bedok,Bedok North');

// 4. The stops named after a station.
const stops = [
  ['1', 'Bedok Stn Exit B'], ['2', 'Bedok Int'], ['3', 'Bedok Interchange'], ['4', 'Aft Bedok Ter'], ['5', 'BEDOK MRT'],
  ['6', 'Bedok North Stn'], ['7', 'Opp Bedok Mall'], ['8', 'Bedok Reservoir Stn'], ['9', 'Blk 1'], ['10', 'Bedoks Stn'],
].map(([code, name]) => ({ code, name }));
const bedok = data.stations.find((s) => s.name === 'Bedok');
ok('4. named after Bedok: Stn, Int, Interchange, Ter, MRT at a word boundary; no other station\u2019s, no Mall',
  SS.stopsNamed(bedok, stops).join() === '1,2,3,4,5', SS.stopsNamed(bedok, stops).join());
ok('4. a station of several words', SS.stopsNamed(data.stations.find((s) => s.name === 'Ang Mo Kio'), [{ code: 'a', name: 'Ang Mo Kio Int' }, { code: 'b', name: 'Ang Mo Kio Ave 6' }]).join() === 'a');

// 5. Ranking by language. A stop found both ways and one by its English road only.
const direct = [{ code: 'r', name: 'Blk 1' }, { code: 'i', name: 'Bishan Int' }];
const bishan = data.stations.find((s) => s.name === 'Bishan');
const through = (lang) => SS.named(SS.match('bishan', lang), lang, 2).slice(0, 1).flatMap((h) => SS.stopsNamed(bishan, direct).map((code) => ({ stop: direct.find((d) => d.code === code), station: h.station, device: SS.inLang(h.via, lang) })));
const order = (lang) => SS.combine(direct, through(lang), lang, 20).map((s) => s.code).join();
ok('5. English: the order stands', order('en') === 'r,i', order('en'));
ok('5. Malay: the order stands', order('ms') === 'r,i', order('ms'));
ok('5. Chinese: through Bishan\u2019s Chinese name first', order('zh-SG') === 'i,r', order('zh-SG'));
ok('5. Tamil: through its Tamil name first', order('ta') === 'i,r', order('ta'));
ok('5. the stop found both ways has the station as via, once', SS.combine(direct, through('zh-SG'), 'zh-SG', 20).filter((s) => s.code === 'i').length === 1 && SS.combine(direct, through('zh-SG'), 'zh-SG', 20)[0].via === bishan);
ok('5. match() puts the app\u2019s language first: wuluo, in Tamil or Chinese, vs a Tamil-only hit',
  SS.match('pi', 'ta')[0] != null && SS.inLang(['zh'], 'zh-SG') && !SS.inLang(['zh'], 'en') && SS.inLang(['ms'], 'ms') && SS.inLang(['en'], 'ms') && !SS.inLang(['ms'], 'en'));
const mixed = SS.match('jurong', 'ta');
ok('5. a station matched through the Tamil name ranks above one matched only in English, in Tamil', mixed[0].via.includes('ta'), JSON.stringify(mixed.slice(0, 2).map((h) => [h.station.name, h.via])));

// 6. Short Latin queries.
ok('6. pinyin and Tamil in Latin letters only count when nothing was found by name, or in their language',
  SS.named(SS.match('wuluo', 'en'), 'en', 0).length > 0 && SS.named(SS.match('wuluo', 'en'), 'en', 3).length === 0 && SS.named(SS.match('wuluo', 'zh-SG'), 'zh-SG', 3).length > 0
  && SS.named(SS.match('勿洛', 'en'), 'en', 3).length > 0);

// 7. What to show.
const d = (s, l) => JSON.stringify(SS.display(s, l));
ok('7. Chinese: 勿洛 with Bedok', d(bedok, 'zh-SG') === JSON.stringify({ name: '勿洛', lang: 'zh', other: 'Bedok' }), d(bedok, 'zh-SG'));
ok('7. Tamil: பிடோக் with Bedok', JSON.parse(d(bedok, 'ta')).lang === 'ta' && JSON.parse(d(bedok, 'ta')).other === 'Bedok');
ok('7. Chinese in a sentence: 勿洛地铁站 / Bedok, the MRT as 地铁', SS.shownText(bedok, 'zh-SG') === '勿洛地铁站 / Bedok', SS.shownText(bedok, 'zh-SG'));
ok('7. Tamil in a sentence: பிடோக் / Bedok MRT station', SS.shownText(bedok, 'ta') === 'பிடோக் / Bedok MRT station', SS.shownText(bedok, 'ta'));
ok('7. English in a sentence: Bedok MRT station', SS.shownText(bedok, 'en') === 'Bedok MRT station', SS.shownText(bedok, 'en'));
ok('7. English and Malay: the English name alone', JSON.parse(d(bedok, 'en')).lang === '' && JSON.parse(d(bedok, 'ms')).lang === '');

// 8. /api/places answers stations by their other names, with those names.
globalThis.fetch = async () => { throw new Error('offline'); };
const places = (await import('file:///' + join(ROOT, 'main-site/api/places.js').replace(/\\/g, '/'))).default;
const ask = (q, lang) => new Promise((resolve) => {
  const res = { setHeader() {}, status(c) { this.code = c; return this; }, json(b) { resolve(b); } };
  places({ query: { q, lang }, headers: { host: 'sgbus.test' } }, res);
});
const w = await ask('勿洛', 'zh-SG');
ok('8. /api/places 勿洛 lists Bedok first, with its Chinese and Tamil names', w[0]?.kind === 'station' && w[0].label === 'Bedok station' && w[0].zh === '勿洛' && w[0].ta === 'பிடோக்', JSON.stringify(w[0]));
const w2 = await ask('pitok', 'en');
ok('8. /api/places pitok lists Bedok', w2[0]?.label === 'Bedok station', JSON.stringify(w2[0]));
const w3 = await ask('bedok', 'en');
ok('8. /api/places bedok still lists Bedok, and Bedok North and Reservoir', w3.slice(0, 3).map((p) => p.label).join() === 'Bedok station,Bedok North station,Bedok Reservoir station', w3.map((p) => p.label).join());

console.log(fails ? `${fails} FAILED` : 'All passed');
process.exit(fails ? 1 : 0);
