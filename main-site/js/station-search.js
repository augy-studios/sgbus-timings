// MRT and LRT stations and their exits, so a search for "Bedok MRT" or "Senja LRT" lists the
// bus stops at the station. LTA names those stops "Bedok Stn", or after a block or a road,
// never "MRT", so they're found by how close they are to an exit instead. The same as the
// Telegram bot's stations.py and bus_stops_at_station.
//
// The stations are /data/rail-stations.json, from sgraildata (scripts/vendor-rail.mjs),
// fetched with the stop list (StationSearch.load). Until it's in, a search for a station is
// a search of stop names like any other.
//
// Stations are found by their names in other languages too (each station has `zh` Chinese, `ta`
// Tamil, `py` the Chinese in pinyin, `tr` the Tamil in Latin letters, and `ms` where Malay has
// its own: scripts/vendor-rail-names.mjs): match(), stopsNamed(), display(). Chinese typed with the
// wrong characters of the right sound finds them too (欲狼 for 裕廊: bySound). In step with the
// app's lib/data/stations.dart and the bot's stations.py.
// Plain script: this project does not use ES modules, so it goes on the global object, which is
// window in the browser and in the CLI's sandbox. /api/places imports it as it is
// (api/_lib/stop-search.js), where there's no window; load() is for pages.
(function () {
  // How far from an exit a stop can be and still count as at the station: across the road
  // and a little way along it.
  const RADIUS_M = 250;
  // "Bedok MRT", "Bedok MRT station", "Senja LRT", "Bedok station". Not "Bedok Stn": that's
  // how LTA names stops, so it stays a search of their names.
  const QUERY_RE = /^(.+?)\s+(?:(?:mrt|lrt)(?:\s+(?:station|stn))?|station)\.?$/i;
  // Line code prefixes of the LRT lines: Bukit Panjang, Sengkang and Punggol.
  const LRT_PREFIXES = ['BP', 'SW', 'SE', 'STC', 'PW', 'PE', 'PTC'];

  let stations = null;
  let say = {}; // each syllable in a station's name, with the characters said that way
  let loading = null;

  function load() {
    loading ??= fetch('/data/rail-stations.json')
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((data) => use(data.stations, data.say))
      .catch(() => { loading = null; });
    return loading;
  }

  const nameKey = (s) => s.toLowerCase().replace(/'/g, '').split(/\s+/).filter(Boolean).join(' ');

  // The station a search like "Bedok MRT" asks for: the one of that name, or else the only
  // one whose name starts with it ("Botanic MRT"). Null for any other search, one that could
  // be several stations, or before the stations are in.
  function find(query) {
    const m = stations && query.trim().match(QUERY_RE);
    if (!m) return null;
    const wanted = nameKey(m[1]);
    const exact = stations.find((s) => nameKey(s.name) === wanted);
    if (exact) return exact;
    const starts = stations.filter((s) => nameKey(s.name).startsWith(wanted));
    return starts.length === 1 ? starts[0] : null;
  }

  // Whether a station is on the LRT, the MRT or both.
  function kinds(station) {
    const lrt = station.codes.some((c) => LRT_PREFIXES.some((p) => c.startsWith(p)));
    const mrt = station.codes.some((c) => !LRT_PREFIXES.some((p) => c.startsWith(p)));
    return { lrt, mrt };
  }

  // "Bedok MRT station", "Senja LRT station", or both for an interchange like Choa Chu Kang.
  function label(station) {
    const { lrt, mrt } = kinds(station);
    return `${station.name} ${lrt && mrt ? 'MRT/LRT' : lrt ? 'LRT' : 'MRT'} station`;
  }

  // A station in a sentence or a list in this language, as { local, lang, rest }: in Chinese its
  // Chinese name and kind as Singapore says them, with the English name after ("勿洛地铁站" and
  // "Bedok"; the MRT is 地铁, the LRT 轻轨); in Tamil its Tamil name with the English label after;
  // otherwise the English label alone. `local` is marked with `lang`. In step with the app's
  // Stations.shown (flutter/lib/data/stations.dart).
  function shown(station, lang) {
    const d = display(station, lang);
    if (d.lang === 'zh') {
      const { lrt, mrt } = kinds(station);
      return { local: `${d.name}${lrt && mrt ? '地铁/轻轨' : lrt ? '轻轨' : '地铁'}站`, lang: 'zh', rest: station.name };
    }
    return d.lang ? { local: d.name, lang: d.lang, rest: label(station) } : { local: '', lang: '', rest: label(station) };
  }

  // The plain text of shown(): "勿洛地铁站 / Bedok", "பிடோக் / Bedok MRT station", "Bedok MRT station".
  function shownText(station, lang) {
    const s = shown(station, lang);
    return s.local ? `${s.local} / ${s.rest}` : s.rest;
  }

  // Each station's stops, worked out once per stop list rather than on every keystroke.
  let made = new WeakMap();
  let madeFor = null;

  // The stops within RADIUS_M of any of the station's exits (or the station itself, where
  // none are known), nearest first, as { code, distance } from the closest exit.
  function stopsAt(station, stopsIndex, distance) {
    if (madeFor !== stopsIndex) { made = new WeakMap(); madeFor = stopsIndex; }
    if (!made.has(station)) made.set(station, work(station, stopsIndex, distance));
    return made.get(station);
  }

  function work(station, stopsIndex, distance) {
    const points = station.exits.length ? station.exits : [[station.lat, station.lng]];
    const out = [];
    for (const [code, s] of Object.entries(stopsIndex || {})) {
      const ds = points.map(([lat, lng]) => distance(lat, lng, s.lat, s.lng)).filter((d) => d != null);
      const d = ds.length ? Math.min(...ds) : null;
      if (d != null && d <= RADIUS_M) out.push({ code, distance: d });
    }
    return out.sort((a, b) => a.distance - b.distance);
  }

  // Every station, once they're in (null before): Navigate's places offline (js/nav.js).
  const all = () => stations;

  // ---- Names in other languages ----

  // Typed text and names compared alike: lower case, no spaces, hyphens, apostrophes or other
  // punctuation, and no accents on Latin letters (ü is u). Not NFD on everything: Tamil's vowel
  // signs are combining marks too, and the app and the bot can't normalise, so only Latin
  // letters lose theirs.
  const norm = (s) => String(s ?? '').toLowerCase()
    .replace(/[\u00c0-\u024f]/g, (c) => c.normalize('NFD').replace(/[\u0300-\u036f]/g, ''))
    .replace(/[\s\-'\u2019\u2018`.,/()\u00b7_]+/g, '');

  // Tamil in Latin letters is written more than one way, so both sides are folded to one: the
  // voiced and unvoiced stops (g/k, d/t, b/p), c/s/ch/sh/j, zh as l, th as t, w as v, and a
  // doubled letter as one. Used on the Tamil romanisation (`tr`) only. In step with the app's
  // and the bot's.
  const fold = (n) => n
    .replace(/zh/g, 'l').replace(/ch|sh/g, 'c').replace(/th|dh/g, 't').replace(/kh|gh/g, 'k').replace(/ph|bh/g, 'p')
    .replace(/[szj]/g, 'c').replace(/g/g, 'k').replace(/d/g, 't').replace(/b/g, 'p').replace(/w/g, 'v')
    .replace(/(.)\1+/g, '$1');

  const CJK = /[\u3400-\u9fff]/;
  const TAMIL = /[\u0b80-\u0bff]/;
  const LATIN = /^[a-z0-9]+$/;
  // Latin-letter names (pinyin, Tamil romanisation) need a few letters, or "an" finds half the map.
  const MIN_LATIN = 3;

  const made_keys = new WeakMap();
  function keys(s) {
    let k = made_keys.get(s);
    if (!k) {
      k = { en: norm(s.name), ms: norm(s.ms), zh: norm(s.zh), py: norm(s.py), ta: norm(s.ta), tr: fold(norm(s.tr)), codes: s.codes.map((c) => c.toLowerCase()) };
      made_keys.set(s, k);
    }
    return k;
  }

  // ---- Chinese by its sound (docs/search-typos-spec.md) ----

  // The word for a station after its name, left off: 裕廊地铁站, 裕廊站.
  const STATION_WORD = /(?:地铁|地鐵|轻轨|輕軌)?(?:站|车站|車站)$|(?:地铁|地鐵|轻轨|輕軌)$/;
  // Sounds many people don't tell apart, as one: zh, ch and sh with z, c and s, n with l at the
  // start, ng with n at the end.
  const alike = (s) => s.replace(/^([zcs])h/, '$1').replace(/^n/, 'l').replace(/ng$/, 'n');

  let said = null; // character -> its syllables, from `say`
  function sounds() {
    if (!said) {
      said = new Map();
      for (const [s, chars] of Object.entries(say)) for (const c of chars) said.set(c, [...(said.get(c) || []), s]);
    }
    return said;
  }

  // The stations whose names have a run said as the characters typed, as match()'s hits, each with
  // `fixed`, its own characters there ("裕廊"), or '' if they're the ones typed (裕廊站). None for one character, which too many names have.
  // By exact syllables, or if none, with the sounds alike.
  function bySound(q) {
    const typed = [...q.replace(STATION_WORD, '')];
    if (typed.length < 2 || !typed.every((c) => CJK.test(c))) return [];
    const said = sounds();
    for (const same of [(s) => s, alike]) {
      const ways = typed.map((c) => new Set((said.get(c) || []).map(same)));
      const out = [];
      for (const station of stations) {
        const zh = [...(station.zh || '')];
        const py = (station.py || '').split(' ');
        if (zh.length !== py.length) continue;
        for (let at = 0; at + typed.length <= zh.length; at++) {
          if (!typed.every((c, i) => c === zh[at + i] || ways[i].has(same(py[at + i])))) continue;
          const own = zh.slice(at, at + typed.length).join('');
          out.push({ station, via: ['zh'], latin: false, exact: typed.length === zh.length, fixed: own === typed.join('') ? '' : own });
          break;
        }
      }
      if (out.length) return out;
    }
    return [];
  }

  // What the stations found by sound are really called, for "Showing 裕廊": '' if none were.
  const fixedName = (hits) => [...new Set(hits.map((h) => h.fixed).filter(Boolean))].join(' / ');

  // Which languages' names a search is in, from the app's language. A name in one of these
  // ranks above a match through another language's. Malay has the English names but for two.
  const DEVICE = { en: ['en'], ms: ['en', 'ms'], 'zh-sg': ['zh'], zh: ['zh'], ta: ['ta'] };
  const inLang = (via, lang) => via.some((v) => (DEVICE[String(lang || 'en').toLowerCase()] || DEVICE.en).includes(v));

  // The stations a search names, as [{ station, via }], via being the languages it matched
  // through ('en': name or code, 'ms', 'zh': Chinese or pinyin, 'ta': Tamil or its Latin
  // letters). The device language's first, then the order of the stations. Chinese that's in no
  // station's name is matched by its sound, with `fixed` on each.
  function match(query, lang) {
    if (!stations) return [];
    const q = norm(query);
    if (!q) return [];
    const latin = LATIN.test(q);
    const out = [];
    for (const station of stations) {
      const k = keys(station);
      const via = [];
      if (k.en.includes(q) || k.codes.includes(q)) via.push('en');
      if (k.ms && k.ms.includes(q)) via.push('ms');
      if ((CJK.test(q) && k.zh.includes(q)) || (latin && q.length >= MIN_LATIN && k.py.includes(q))) via.push('zh');
      if ((TAMIL.test(q) && k.ta.includes(q)) || (latin && q.length >= MIN_LATIN && k.tr.includes(fold(q)))) via.push('ta');
      if (via.length) out.push({ station, via, latin, exact: q === k.en || q === k.ms || q === k.zh || q === k.py || q === k.ta || fold(q) === k.tr || k.codes.includes(q) });
    }
    if (CJK.test(q) && !out.length) out.push(...bySound(q));
    // The device language's first, and a whole name before part of one ("勿洛" before "勿洛北").
    const rank = (h) => (lang !== undefined && !inLang(h.via, lang) ? 2 : 0) + (h.exact ? 0 : 1);
    return out.map((h, i) => [rank(h), i, h]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map((x) => x[2]);
  }

  // Of match()'s stations, the ones found by a name in another language: not those found by the
  // English name alone. Pinyin and Tamil in Latin letters are short and common, so for
  // English and Malay, and any language but their own, they only count when the stop search
  // found nothing by itself (`directCount` stops): "ban" is a stop in English before it is
  // Pasir Ris in pinyin.
  function named(hits, lang, directCount) {
    return hits.filter((h) => h.via.some((v) => v !== 'en') && (!h.latin || h.via.includes('ms') || inLang(h.via, lang) || directCount === 0));
  }

  const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const made_named = new WeakMap();

  // The stops of `list` ([{ code, name }]) named after the station: its English name at a word
  // boundary, then Stn, Station, Int, Interchange, Ter, Terminal, MRT or LRT ("Bedok Stn Exit B",
  // "Bedok Int"), as stop codes.
  function stopsNamed(station, list) {
    const done = made_named.get(station);
    if (done && done.list === list) return done.codes;
    const re = new RegExp(`(?:^|[^a-z0-9])${station.name.trim().split(/\s+/).map(escapeRe).join('\\s+')}\\s+(?:stn|station|int|interchange|ter|terminal|mrt|lrt)(?![a-z0-9])`, 'i');
    const codes = list.filter((s) => re.test(s.name || '')).map((s) => s.code);
    made_named.set(station, { list, codes });
    return codes;
  }

  // Stops found by their own name (`direct`) and through a station's name (`through`, as
  // { stop, station, device }, `device` for a match through a name in the device language),
  // merged into one list, at most `limit`: the ones in the device language first (the English
  // names are the device language for English and Malay), then the rest in the order they came,
  // direct before through. A stop found both ways is listed once, with `via` the station.
  function combine(direct, through, lang, limit) {
    const directRank = inLang(['en'], lang) ? 0 : 1;
    const seen = new Map();
    const items = [];
    const add = (stop, rank, via) => {
      const have = seen.get(stop.code);
      if (!have) {
        const item = via ? { ...stop, via } : { ...stop };
        seen.set(stop.code, { item, rank });
        items.push(item);
        return;
      }
      if (rank < have.rank) have.rank = rank;
      if (via && !have.item.via) have.item.via = via;
    };
    for (const d of direct) add(d, directRank);
    for (const t of through) add(t.stop, t.device ? 0 : 1, t.station);
    return items.map((it, i) => [seen.get(it.code).rank, i, it]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map((x) => x[2]).slice(0, limit);
  }

  // How to show a station in this language: its name in Chinese or Tamil with the English name
  // beside it ({ name: '勿洛', lang: 'zh', other: 'Bedok' }), or just the English one. A page
  // marks `name` with its lang attribute.
  function display(station, lang) {
    const l = String(lang || 'en').toLowerCase();
    if ((l === 'zh-sg' || l === 'zh') && station.zh) return { name: station.zh, lang: 'zh', other: station.name };
    if (l === 'ta' && station.ta) return { name: station.ta, lang: 'ta', other: station.name };
    return { name: station.name, lang: '', other: '' };
  }

  // For where there's no page to fetch from: the API and the checks give the stations they have.
  function use(list, syllables = {}) { stations = list; say = syllables; said = null; }

  globalThis.StationSearch = { load, use, find, label, shown, shownText, stopsAt, all, match, inLang, stopsNamed, named, combine, display, fixedName, norm, fold };
})();
