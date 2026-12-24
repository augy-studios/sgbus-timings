// sgbus's commands, one copy for both the command line on Linux and Windows (cli/sgbus.js) and the web app's
// terminal (js/terminal.js): a stop's timings, search, a bus's route, the route planner,
// Navigate, favourites, places, routines, service alerts, the weather, your calendar and
// settings, read from the words typed and printed as lines of text, so both say the same thing.
//
// SgbusCore.create(host) gives the commands for one host, which supplies what differs between
// a terminal and a browser:
//
//   version, site, colour   the version shown, the site's address (https://...), whether to colour
//   fetch(url, init)        fetch, with init.timeout in ms; the host adds what it needs
//   stops()                 the stop list as the site keeps it: code -> { n, road, lat, lng }
//   scripts()               the site's scripts (BusNet, Journeys, When, Contractions,
//                           StationSearch, MRT, Calendar, Ways): window in the browser
//   store                   { load(), save(config) }: what's saved, in the shape EMPTY has
//   out(text), err(text), clear()
//   savedIn                 where that is, for help and settings
//   stopKey                 how to stop -w ("Ctrl+C")
//   linux                   true for the command line (Linux or Windows): help lists shell,
//                           update, routine run
//   reload                  true to read the store afresh for each command (the browser's can
//                           change under it, from the app's own buttons)
//   calendar?               { linked(), events(), set(url), rm() }, instead of a link in the store
//   routinesNote?           why routines can't be set here, in a browser without the Android app
//   update?(), routinesRun?(opts), afterRoutineAdd?()   what only the command line does
//   picks?                  { load(), save(items) }: the last list shown, kept for a one-off
//                           `sgbus pick N` (the command line's, on disk)
//
// Every list is numbered, and what each number runs is kept (offer): right after a list, its
// number on its own picks from it, and `pick N` from the last list shown. core.offered() is the
// list the last command showed, for the host's own way to pick: the command line's selector, the
// web and app terminals' clickable lines.
//
// out() and err() get ANSI colour escapes and nothing else (see paint): the terminal shows them
// as they are, and js/terminal.js draws them as styled text. Plain script: exports go on
// globalThis.
(function () {
  'use strict';

  const BOT = '@sgbus_app';
  const SG_OFFSET_MS = 8 * 3600 * 1000;
  const MAX_ROUTINES = 20;
  const NEARBY = 8;

  const EMPTY = {
    favs: [], buses: [], routes: [], navs: [],
    places: { home: null, work: null, others: [] },
    routines: [], calendar: null,
    // sort, fare and buses: Navigate's (js/ways.js): how nav sorts its ways, the fare type its
    // fares are for, and the buses you'd rather take, going anywhere. A place's own are its `buses`.
    settings: { pinStop: 'top', pinBus: 'top', restricted: false, customs: 'auto', sort: 'best', fare: 'adult', buses: [] },
  };

  // Words, as a shell splits a line: "Bedok Mall" and 'Bedok Mall' are one. No globbing, so
  // 22* needs no quotes.
  const wordsOf = (line) => [...String(line).matchAll(/"([^"]*)"|'([^']*)'|(\S+)/g)].map((m) => m[1] ?? m[2] ?? m[3]);

  function create(host) {
    const VERSION = host.version;
    const SITE = host.site.replace(/\/+$/, '');

    class Fail extends Error {}

    // ---------- the terminal ----------

    // Colours are marked with two private-use characters while lines are put together, and made
    // escapes only as they're printed (ansi), after every control character has been taken out:
    // so a stop's name, an alert, a calendar event's title or a place synced from elsewhere can't
    // send a terminal escapes of its own (to move the cursor, retitle the window, or worse).
    // Text can at most fake a colour, which is all the marks become.
    const paint = (code) => (s) => (host.colour ? `${code}${s}0` : String(s));
    const bold = paint('1');
    const dim = paint('2');
    const green = paint('32');
    const yellow = paint('33');
    const red = paint('31');
    const blue = paint('34');
    const magenta = paint('35');
    const cyan = paint('36');
    // Lengths as they show, without the colours.
    const visible = (s) => String(s).replace(/[0-9;]*/g, '');
    const pad = (s, n) => s + ' '.repeat(Math.max(0, n - visible(s).length));
    // Every control character but a new line and a tab, and the ones that turn text around
    // (U+202A to U+202E, U+2066 to U+2069), which could make a line read as something else.
    const CONTROLS = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f‪-‮⁦-⁩]/g;
    // A line as it's printed: the controls out, then the colours as escapes.
    const ansi = (text) => String(text).replace(CONTROLS, '').replace(/([0-9;]*)/g, '\x1b[$1m');
    // And without its colours, for a notification.
    const plain = (text) => visible(String(text).replace(CONTROLS, ''));
    const out = (...lines) => host.out(ansi(lines.join('\n')));
    const note = (text) => host.err(ansi(text));
    const plural = (n, word, many = `${word}s`) => `${n} ${n === 1 ? word : many}`;
    const listText = (items) => (items.length > 1 ? `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}` : items[0] || '');

    // ---------- what you've saved ----------

    let configCache = null;
    function config() {
      if (configCache) return configCache;
      const raw = host.store.load() || {};
      configCache = {
        ...EMPTY, ...raw,
        places: { ...EMPTY.places, ...raw.places },
        settings: { ...EMPTY.settings, ...raw.settings },
      };
      return configCache;
    }
    const saveConfig = () => host.store.save(configCache);

    // ---------- the site ----------

    async function get(where, { method = 'GET', body = null, text = false, timeout = 20000 } = {}) {
      const url = /^https?:/.test(where) ? where : SITE + where;
      let res;
      try {
        res = await host.fetch(url, {
          method,
          body: body ? JSON.stringify(body) : undefined,
          headers: body ? { 'content-type': 'application/json' } : {},
          timeout,
        });
      } catch {
        throw new Fail(`Couldn't reach ${new URL(url).host}. Check your connection, then try again.`);
      }
      const raw = await res.text();
      let data = null;
      try { data = JSON.parse(raw); } catch { /* text, or nothing */ }
      if (!res.ok) throw new Fail(data?.error || `${new URL(url).pathname} answered ${res.status}.`);
      return text ? raw : data;
    }

    let stopsIndex = null;
    async function stops() {
      stopsIndex = await host.stops();
      return stopsIndex;
    }
    const nameOf = (code) => stopsIndex?.[code]?.n || null;
    const stopText = (code) => (nameOf(code) ? `${nameOf(code)} (${code})` : code);

    // The bus network, for routes, the planner and first and last buses, with Settings'
    // Restricted areas.
    async function network() {
      const s = host.scripts();
      await stops();
      await s.BusNet.load(stopsIndex);
      s.BusNet.setOpenAccess(config().settings.restricted);
      return s;
    }

    function haversine(lat1, lng1, lat2, lng2) {
      const rad = (d) => (d * Math.PI) / 180;
      const h = Math.sin(rad(lat2 - lat1) / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lng2 - lng1) / 2) ** 2;
      return 6371000 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
    }

    // ---------- favourites pinned, as the site pins them ----------

    function pinned(items, favs, where, key = (x) => x) {
      const yes = items.filter((x) => favs.has(key(x)));
      const no = items.filter((x) => !favs.has(key(x)));
      return where === 'bottom' ? [...no, ...yes] : [...yes, ...no];
    }

    // ---------- a stop's timings ----------

    // The buses a stop is narrowed to: one ("174"), several ("174,175" or "174 175"), or every
    // bus starting with something ("22*"). The same as busFilter in main-site/script.js.
    function busFilter(text) {
      const parts = String(text || '').toUpperCase().split(/[\s,]+/).filter(Boolean);
      if (!parts.length || !parts.every((p) => /^[0-9A-Z]{1,4}$|^[0-9A-Z]{1,3}\*$/.test(p))) return null;
      return [...new Set(parts)].join(',');
    }
    const busFilterHas = (filter, no) => filter.split(',').some((p) => (p.endsWith('*') ? no.startsWith(p.slice(0, -1)) : no === p));
    const oneBus = (filter) => (filter && /^[0-9A-Z]{1,4}$/.test(filter) ? filter : null);

    // A bus listed twice at a stop, once each way, or a loop passing twice, told apart as the
    // site does (busWays in main-site/script.js): Map of entry -> { short, tone }.
    function busWays(services, net) {
      const destOf = (s) => [s.next, s.next2, s.next3].find((b) => b?.dest)?.dest || null;
      const byNo = new Map();
      for (const s of services) (byNo.get(s.serviceNo) || byNo.set(s.serviceNo, []).get(s.serviceNo)).push(s);
      const headings = new Map();
      for (const group of byNo.values()) {
        if (group.length < 2) continue;
        const dests = group.map(destOf);
        if (dests.some((d) => !d) || new Set(dests).size < group.length) continue;
        const order = [...dests].sort();
        group.forEach((s, i) => headings.set(s, { to: dests[i], tone: order.indexOf(dests[i]) % 3 }));
      }
      const list = [];
      const ways = new Map();
      for (const s of services) {
        const h = headings.get(s);
        if (h) {
          ways.set(s, { short: `→ ${nameOf(h.to) || h.to}`, tone: h.tone });
          list.push(s);
          continue;
        }
        const buses = [s.next, s.next2, s.next3].filter(Boolean);
        if (!buses.some((b) => b.visit === 2)) { list.push(s); continue; }
        for (const visit of [1, 2]) {
          const these = buses.filter((b) => (b.visit === 2 ? 2 : 1) === visit);
          if (!these.length) continue;
          const entry = { ...s, next: these[0] || null, next2: these[1] || null, next3: these[2] || null };
          const loop = net?.BusNet.serviceInfo(s.serviceNo)?.loop || '';
          const home = nameOf(these[0].dest) || these[0].dest || '';
          ways.set(entry, visit === 2 ? { short: `↩ ${home}`, tone: 1 } : { short: `→ ${loop || 'Out'}`, tone: 0 });
          list.push(entry);
        }
      }
      return { list, ways };
    }

    const TONES = [blue, magenta, cyan];

    function etaCell(bus) {
      if (!bus || bus.eta_ms == null) return dim(pad('-', 7));
      const min = Math.floor(bus.eta_ms / 60000);
      const text = pad(min < 1 ? 'Arr' : `${min} min`, 7);
      // How full: seats, standing, or little room to stand.
      const load = (bus.load || '').toUpperCase();
      return load === 'LSD' ? red(text) : load === 'SDA' ? yellow(text) : green(text);
    }

    function firstLastText(net, no, code) {
      const fl = net?.BusNet.firstLast(no, code);
      if (!fl) return '';
      if (fl.first === '-' && fl.last === '-') return `no ${fl.label === 'Weekday' ? 'weekday' : fl.label === 'Sat' ? 'Saturday' : 'Sunday'} service`;
      return `${fl.label}: first ${fl.first} · last ${fl.last}`;
    }

    const DECKS = { Single: 'single', Double: 'double', Bendy: 'bendy' };

    // The stop's lines, ready to print, or its data with --json.
    async function stopTimings(code, filter, opts) {
      await stops();
      const data = await get(`/api/bus-arrivals?stop=${code}`);
      let net = null;
      try { net = await network(); } catch { /* first and last buses are left out */ }
      const { list, ways } = busWays(data.services || [], net);
      const favBuses = new Set(config().buses);
      let services = list.sort((a, b) => a.serviceNo.localeCompare(b.serviceNo, undefined, { numeric: true }));
      if (filter) services = services.filter((s) => busFilterHas(filter, s.serviceNo));
      services = pinned(services, favBuses, config().settings.pinBus, (s) => s.serviceNo);
      if (opts.json) return { stop: code, name: nameOf(code), road: stopsIndex[code]?.road || '', services };

      const lines = [];
      const where = stopsIndex[code];
      lines.push(`${bold(where?.n || 'Bus stop')} ${dim(`(${code})`)}${where?.road ? `  ${dim(where.road)}` : ''}${filter ? `  ${cyan(filter.split(',').join(', '))}` : ''}`);
      const restricted = net?.BusNet.restricted(code);
      if (restricted) lines.push(yellow(`Authorised personnel only: ${restricted.through ? `at ${restricted.place}, the public can't get on or off here` : `inside ${restricted.place}, the public can't get on, off or ride through`}.`));
      const border = net?.BusNet.crossBorder(code);
      if (border) lines.push(yellow(`${border.label}. ${border.note}`));
      if (!services.length) {
        lines.push(dim(filter ? `No live arrivals for ${filter.includes(',') || filter.includes('*') ? `buses ${filter}` : `bus ${filter}`} right now.` : 'No live buses right now.'));
        if (oneBus(filter)) {
          const fl = firstLastText(net, filter, code);
          if (fl) lines.push(dim(fl));
        }
        return lines;
      }
      const width = Math.max(...services.map((s) => s.serviceNo.length)) + 2;
      for (const s of services) {
        const way = ways.get(s);
        const no = `${favBuses.has(s.serviceNo) ? yellow('*') : ' '}${bold(pad(s.serviceNo, width))}`;
        const etas = [s.next, s.next2, s.next3].map(etaCell).join(' ');
        lines.push(`${no}${etas}${way ? `  ${TONES[way.tone](way.short)}` : ''}`);
        if (opts.details) {
          const decks = [s.next, s.next2, s.next3].filter(Boolean).map((b) => DECKS[b.deck] || b.deck || '?');
          const fl = firstLastText(net, s.serviceNo, code);
          lines.push(dim(`${' '.repeat(width + 1)}${[s.operator, decks.join(', '), fl].filter(Boolean).join(' · ')}`));
        }
      }
      return lines;
    }

    async function showStop(code, filter, opts) {
      const once = async () => {
        const lines = await stopTimings(code, filter, opts);
        if (opts.json) return out(JSON.stringify(lines, null, 2));
        out(...lines);
      };
      if (!opts.watch) return once();
      return watch(() => stopTimings(code, filter, opts), opts.watch);
    }

    const clockNow = () => new Date(Date.now() + SG_OFFSET_MS).toISOString().slice(11, 16);

    // -w: lines drawn afresh every so often, until stopped: Ctrl+C on the command line, and at
    // a prompt (the command line's or the browser's) Ctrl+C ends just this, through
    // stopWatching, and the prompt comes back.
    let stopWatching = null;
    async function watch(draw, seconds) {
      const every = Math.max(10, Number(seconds) || 30) * 1000;
      let stopped = false;
      let wake = () => {};
      stopWatching = () => { stopped = true; wake(); };
      try {
        while (!stopped) {
          const lines = await draw().catch((e) => [red(e.message)]);
          if (stopped) break;
          host.clear();
          out(...lines, '', dim(`Updated ${clockNow()}. Every ${every / 1000}s; ${host.stopKey} to stop.`));
          await new Promise((resolve) => { wake = resolve; setTimeout(resolve, every); });
        }
      } finally {
        stopWatching = null;
      }
    }

    // ---------- finding stops ----------

    // The site's stop search (matchStops in main-site/script.js): a station's stops, or stops
    // by name and road with LTA's short forms. [{ code, name, road, distance? }], and a note.
    let findIndex = null;
    let findFor = null;
    // A station's name in Chinese or Tamil, in pinyin or Tamil in Latin letters, finds it and the
    // stops named after it too, the app's language first (StationSearch.match, in step with the
    // site's matchStops). Each stop found that way has `via`, the station. When nothing matches, what
    // was probably meant is searched for instead, and the note says so (js/spelling.js; Chinese by its
    // sound, StationSearch.bySound), with `fixed` what that was.
    async function matchStops(q, limit = 20) {
      const s = host.scripts();
      const said = (fixed) => `Nothing for "${q.trim()}". Showing "${fixed}".`;
      const as = await searchStops(q, limit);
      if (as.heard) return { ...as, fixed: as.heard, note: said(as.heard) };
      if (as.stops.length || !s.Spelling) return as;
      const likely = s.Spelling.likely(q, s.Spelling.vocab(findIndex || [], s.StationSearch.all()));
      for (const fixed of likely) {
        const found = await searchStops(fixed, limit);
        if (found.stops.length) return { ...found, fixed, note: said(fixed) };
      }
      return as;
    }

    async function searchStops(q, limit = 20) {
      const base = await matchStopsByName(q, limit);
      const s = host.scripts();
      const SS = s.StationSearch;
      if (base.via || !SS.all() || /^\d+$/.test(q.trim())) return base;
      const lang = s.I18n?.lang?.() || 'en';
      const hits = SS.named(SS.match(q, lang), lang, base.stops.length).slice(0, 3);
      if (!hits.length) return base;
      const list = Object.entries(stopsIndex).map(([code, v]) => ({ code, name: v.n, road: v.road }));
      const byCode = new Map(list.map((x) => [x.code, x]));
      const through = hits.flatMap((h) => SS.stopsNamed(h.station, list).map((code) => ({ stop: byCode.get(code), station: h.station, device: SS.inLang(h.via, lang) })));
      // `via` is the station's English name, and `viaName` its name in your language when that's
      // Chinese or Tamil.
      const merged = SS.combine(base.stops, through, lang, limit).map(({ via, ...x }) => (via ? { ...x, via: via.name, ...(SS.display(via, lang).lang && { viaName: SS.display(via, lang).name }) } : x));
      return { stops: merged, heard: SS.fixedName(hits), note: base.note || (merged.length && (hits.length === 1 || hits[0].exact) ? `Bus stops at ${stationName(hits[0].station)}` : '') };
    }

    // "勿洛 / Bedok MRT station" in Chinese or Tamil, "Bedok MRT station" otherwise.
    function stationName(st) {
      const SS = host.scripts().StationSearch;
      const d = SS.display(st, host.scripts().I18n?.lang?.() || 'en');
      return d.lang ? `${d.name} / ${SS.label(st)}` : SS.label(st);
    }

    async function matchStopsByName(q, limit = 20) {
      const s = host.scripts();
      await stops();
      await s.StationSearch.load();
      q = q.trim().toLowerCase();
      const station = s.StationSearch.find(q);
      if (station) {
        const at = s.StationSearch.stopsAt(station, stopsIndex, haversine).slice(0, limit);
        if (at.length) return { via: station, stops: at.map((x) => ({ code: x.code, name: nameOf(x.code), road: stopsIndex[x.code].road, distance: x.distance })), note: `Bus stops at ${s.StationSearch.label(station)}` };
      }
      if (findFor !== stopsIndex) {
        findIndex = Object.entries(stopsIndex).map(([code, v]) => ({ code, name: v.n, road: v.road, find: `${v.n}\n${v.road}`.toLowerCase() }));
        findFor = stopsIndex;
      }
      const isCode = /^\d+$/.test(q);
      const swaps = isCode ? null : s.Contractions.matcher(q);
      const found = [];
      const loose = [];
      const swappedOnly = [];
      for (const it of findIndex) {
        const plain = isCode ? it.code.startsWith(q) : it.find.includes(q);
        if (plain || swaps?.test(it.find)) {
          found.push(it);
          if (!plain) swappedOnly.push(it.find);
          if (found.length >= limit) break;
        } else if (loose.length < limit && swaps?.words(it.find)) {
          loose.push(it);
        }
      }
      const extra = loose.slice(0, limit - found.length);
      swappedOnly.push(...extra.map((it) => it.find));
      return { stops: [...found, ...extra], note: swappedOnly.length ? swaps.note(swappedOnly) : '' };
    }

    function nearestStops(lat, lng, limit = NEARBY) {
      return Object.entries(stopsIndex)
        .filter(([, s]) => s.lat != null)
        .map(([code, s]) => ({ code, name: s.n, road: s.road, distance: haversine(lat, lng, s.lat, s.lng) }))
        .sort((a, b) => a.distance - b.distance)
        .slice(0, limit);
    }

    // A list of stops, numbered, each picked for its timings.
    function stopListLines(title, list, extra = '') {
      const favs = new Set(config().favs.map((f) => f.code));
      const ordered = list.some((s) => s.distance != null) ? list : pinned(list, favs, config().settings.pinStop, (s) => s.code);
      offer(ordered.map((s) => ({ label: `${s.name} (${s.code})`, words: [s.code] })));
      return [
        bold(title),
        ...(extra ? [dim(extra)] : []),
        ...ordered.map((s, i) => `${numbered(i, ordered.length)} ${favs.has(s.code) ? yellow('*') : ' '}${cyan(s.code)}  ${pad(s.name, 28)} ${dim(s.road)}${s.viaName ? dim(`  ${s.viaName}`) : ''}${s.distance != null ? dim(`  ${Math.round(s.distance)} m`) : ''}`),
      ];
    }

    // ---------- picking from a list ----------

    // What the list the last command showed offers, and the last list shown: [{ label, words }],
    // `words` the command a pick runs. A bare number right after a list picks from it (run).
    let fresh = null;
    let last = null;
    function offer(items) {
      const list = items.filter((x) => x && Array.isArray(x.words) && x.words.length);
      fresh = list.length ? list : null;
      if (!fresh) return;
      last = fresh;
      try { host.picks?.save(fresh); } catch { /* this session's only */ }
    }
    const offered = () => fresh;
    // "1." to "12.", lined up.
    const numbered = (i, n) => dim(`${String(i + 1).padStart(String(n).length)}.`);
    // The time options a command was given, to run it again for one of its picks.
    const whenArgs = (opts) => ['leave', 'arrive', 'day'].flatMap((k) => (opts[k] != null && opts[k] !== true ? [`--${k}`, String(opts[k])] : []));
    // A list kept by the host, checked: it's read from a file.
    function keptPicks() {
      let v = null;
      try { v = host.picks?.load(); } catch { return null; }
      return Array.isArray(v) ? v.filter((x) => x && typeof x.label === 'string' && Array.isArray(x.words) && x.words.length && x.words.every((w) => typeof w === 'string')) : null;
    }

    // ---------- train times ----------

    // A station's next trains (main-site/api/trains.js): LTA's timetable, with a disruption's
    // changes over it when LTA's feed has any. Asked for by name ("Tampines", "Tampines MRT",
    // "Senja LRT") or code ("EW2"); a station gives every line through it. In step with
    // js/trains.js, which the web app reads the same answer with.
    async function trains(words, opts) {
      const s = host.scripts();
      const q = words.join(' ').trim();
      if (!q) throw new Fail('sgbus trains <station>: sgbus trains tampines, sgbus trains EW2');
      await s.StationSearch.load();
      const code = /^[a-z]{1,3}\d{1,2}[a-z]?$/i.test(q) ? q.toUpperCase() : null;
      const station = code
        ? (s.StationSearch.all() || []).find((st) => st.codes.includes(code)) || { name: s.MRT?.stationName(code) || code, codes: [code] }
        : s.StationSearch.find(q) || s.StationSearch.find(`${q} MRT`) || s.StationSearch.match(q, s.I18n?.lang?.() || 'en')[0]?.station;
      if (!station) throw new Fail(`No MRT or LRT station matched "${q}". Try its name, such as Tampines, or its code, such as EW2.`);
      const codes = encodeURIComponent(station.codes.join(','));
      // With how crowded each line is (api/crowd.js, api/crowd-forecast.js) and its lifts out of
      // service (api/lifts.js), as the web app's station card has them (js/crowd.js, js/lifts.js).
      const [data, crowd, forecast, lifts] = await Promise.all([
        get(`/api/trains?codes=${codes}`),
        get('/api/crowd').catch(() => null),
        get(`/api/crowd-forecast?codes=${codes}`).catch(() => null),
        get('/api/lifts').catch(() => null),
      ]);
      if (opts.json) return out(JSON.stringify({ ...data, crowd, forecast, lifts }, null, 2));
      const now = Date.now();
      const at = (t) => data.start + t * 1000;
      const lines = [bold(`Trains at ${station.name}`)];
      lines.push(...crowdLines(station.codes, crowd, forecast), ...liftLines(station.codes, lifts?.lifts));
      if (lines.length > 1) lines.push('');
      lines.push(dim(data.live
        ? 'Live: LTA reports a disruption here. Changed and cancelled trains are marked.'
        : 'Timetable times from LTA. LTA gives live train times only during a disruption.'));
      for (const p of data.platforms) {
        const next = p.trains.filter((x) => at(x[0]) >= now - 30000).slice(0, 4);
        const heads = [...new Set(next.map((x) => p.heads[x[1]]))];
        lines.push('', `${bold(p.line || p.code)} towards ${(heads.length ? heads : p.heads).join(' · ')}${p.platform ? dim(`  platform ${p.platform}`) : ''}`);
        // Its last train today, red once only its last three are left; those three marked.
        const runs = p.trains.filter((x) => x[3] !== 2);
        const ranks = new Map(runs.slice(-3).reverse().map((x, i) => [x[0], i + 1]));
        const left = runs.filter((x) => at(x[0]) >= now - 30000).length;
        if (runs.length) lines.push(`  ${(left && left <= 3 ? red : dim)(`Last train today at ${sgClock(at(runs[runs.length - 1][0]))}`)}`);
        if (!next.length) {
          lines.push(dim(p.first ? `  No more trains today. First train tomorrow at ${sgClock(at(p.first[0] + 86400))}.` : '  No more trains today.'));
          continue;
        }
        for (const [t, h, , state] of next) {
          const s2 = (at(t) - now) / 1000;
          const when = state === 2 ? red('Cancelled') : s2 <= 30 ? green('Now') : s2 >= 3600 ? sgClock(at(t)) : `${Math.round(s2 / 60)} min`;
          const rank = ranks.get(t);
          lines.push(`  ${pad(when, 10)} ${dim(sgClock(at(t)))}${state === 1 ? yellow('  changed') : ''}${heads.length > 1 ? `  ${p.heads[h]}` : ''}${rank ? red(`  ${['', 'last train', '2nd last', '3rd last'][rank]}`) : ''}`);
        }
      }
      return out(...lines);
    }
    // "08:31", by Singapore's clock.
    const sgClock = (ms) => new Date(ms + SG_OFFSET_MS).toISOString().slice(11, 16);

    // A station's crowd, a line each of its lines: "CC10  Low now · busiest today around 08:00",
    // then LTA's time. [] with nothing to say. In step with js/crowd.js (a reading over 20 minutes
    // old isn't now) and the bot's crowd.py.
    const CROWD_WORD = { l: 'Low', m: 'Moderate', h: 'High' };
    function crowdLines(codes, crowd, forecast) {
      const fresh = crowd?.stations && crowd.at && Date.now() - crowd.at < 20 * 60000 ? crowd.stations : {};
      // An interchange's lines that match, now and in the forecast, share one line (js/crowd.js, groups).
      const groups = [];
      for (const code of codes) {
        const level = fresh[code];
        const slots = forecast?.stations?.[code];
        if (!level && !slots) continue;
        const same = groups.find((g) => g.level === level && g.slots === slots);
        if (same) same.codes.push(code);
        else groups.push({ codes: [code], level, slots });
      }
      const out2 = [];
      for (const { codes: cs, level, slots } of groups) {
        const c = cs.join(', ');
        const busy = slots ? [...slots].map((l, i) => (l === 'h' && slots[i - 1] !== 'h' ? `${String(Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}` : null)).filter(Boolean) : [];
        const now2 = level ? ({ l: green, m: yellow, h: red }[level])(`${CROWD_WORD[level]} now`) : dim('no reading now');
        const later = slots ? (busy.length ? ` · busiest today around ${busy.slice(0, 3).join(' and ')}` : ' · not crowded at any time today') : '';
        out2.push(`  ${pad(c, 6)} ${now2}${later}`);
      }
      if (!out2.length) return [];
      const note = crowd?.at && Object.keys(fresh).length ? `LTA's crowd levels at ${sgClock(crowd.at)}, read every 10 minutes.` : "No crowd levels now; that's LTA's forecast for today.";
      return [bold('How crowded'), ...out2, dim(`  ${note}`)];
    }

    // A station's lifts out of service, each by the part it serves (js/lifts.js). [] with none.
    const liftText = (l) => (l.id ? `${l.desc || 'A lift'} (lift ${l.id})` : l.desc || 'A lift');
    function liftLines(codes, lifts) {
      const here = (lifts || []).filter((l) => l.codes.some((c) => codes.includes(c)));
      if (!here.length) return [];
      return [yellow(here.length === 1 ? '1 lift out of service' : `${here.length} lifts out of service`), ...here.map((l) => `  ${liftText(l)}`)];
    }

    async function postalPlace(code) {
      const p = await get(`/api/postal-code?code=${code}`);
      if (!p) throw new Fail(`No address has the postal code ${code}.`);
      return p;
    }

    const LATLNG_RE = /^(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)$/;

    // A saved place by its name: Home, Work, or one of your own.
    function savedPlace(text) {
      const t = text.trim().toLowerCase();
      const { places } = config();
      if (t === 'home' || t === 'work') return places[t] ? { ...places[t], label: places[t].label || t } : null;
      return places.others.find((p) => p.name.toLowerCase() === t) || null;
    }

    // One stop for the route planner's ends: a code, a saved place's stop (or the nearest), the
    // stop nearest a postal code, or the best match for what's typed. Says which it picked.
    async function resolveStop(text, field) {
      await stops();
      const t = String(text).trim();
      if (/^\d{5}$/.test(t)) {
        if (!stopsIndex[t]) throw new Fail(`There's no bus stop ${t}.`);
        return t;
      }
      const saved = savedPlace(t);
      if (saved) return saved.stop || nearestStops(saved.lat, saved.lng, 1)[0].code;
      if (/^\d{6}$/.test(t)) {
        const p = await postalPlace(t);
        const near = nearestStops(p.lat, p.lng, 1)[0];
        note(dim(`${field}: ${stopText(near.code)}, the nearest stop to ${p.address}`));
        return near.code;
      }
      const { stops: found, note: extra, fixed } = await matchStops(t, 5);
      if (!found.length) throw new Fail(`No stop matched "${t}" for the ${field.toLowerCase()}.`);
      if (fixed) note(dim(extra));
      if (found.length > 1) note(dim(`${field}: ${stopText(found[0].code)}. Others: ${found.slice(1).map((s) => stopText(s.code)).join(', ')}`));
      return found[0].code;
    }

    // ---------- a bus's route ----------

    async function showBus(no, opts) {
      const net = await network();
      const B = net.BusNet;
      no = B.spelled(no) || no.toUpperCase();
      if (!B.hasService(no)) throw new Fail(`No route found for bus ${no}.`);
      const dirs = B.directions(no);
      const from = opts.from ? await resolveStop(opts.from, 'From') : null;
      const dir = opts.dir ? Number(opts.dir) : from ? B.directionAt(no, from) : dirs[0];
      if (!dirs.includes(dir)) throw new Fail(`Bus ${no} runs ${dirs.length === 1 ? 'one way' : `directions ${dirs.join(' and ')}`}.`);
      let codes = B.runStops(no, dir);
      if (from) codes = B.onwardFrom(no, from, dir).stops;
      const info = B.serviceInfo(no) || {};
      const t = B.terminals(no, dir);
      if (opts.json) return out(JSON.stringify({ bus: no, dir, operator: info.op, stops: codes.map((c) => ({ code: c, name: nameOf(c) })) }, null, 2));
      const ends = t.loop || t.origin === t.dest
        ? `Loop from ${nameOf(t.origin) || t.origin}${t.loop ? `, round ${t.loop}` : ''}`
        : `${nameOf(t.origin) || t.origin} → ${nameOf(t.dest) || t.dest}`;
      const lines = [`${bold(`Bus ${no}`)} ${dim(info.op || '')}  ${ends}${dirs.length > 1 ? dim(`  (direction ${dir} of ${dirs.length}; --dir to switch)`) : ''}`];
      const marks = B.landmarks(codes);
      if (marks.length) lines.push(dim(`Via ${marks.join(' · ')}`));
      if (from) lines.push(dim(`From ${stopText(from)} on, ${plural(codes.length - 1, 'stop')}:`));
      codes.forEach((c, i) => {
        const r = B.restricted(c);
        const b = B.crossBorder(c);
        lines.push(`${dim(`${String(i + 1).padStart(3)}.`)} ${cyan(c)}  ${pad(nameOf(c) || '?', 28)} ${dim(stopsIndex[c]?.road || '')}${r ? yellow('  authorised only') : b ? yellow(`  ${b.label.toLowerCase()}`) : ''}`);
      });
      // A stop picked: this bus's timings there.
      offer(codes.map((c) => ({ label: `${nameOf(c) || c} (${c}), bus ${no}`, words: [c, no] })));
      out(...lines);
    }

    // ---------- times ----------

    // Leave at or arrive by a time, as the site has it: { mode, at: "2026-10-09T08:30" } in
    // Singapore's time, or null for now. --day is today, tomorrow, a weekday or a date; without
    // one, a time already gone today means tomorrow.
    const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
    function parseWhen(opts) {
      const mode = opts.arrive ? 'arrive' : opts.leave ? 'leave' : null;
      if (!mode) return null;
      const m = String(opts[mode]).trim().toLowerCase().match(/^(\d{1,2})(?:[:.]?(\d{2}))?\s*(am|pm)?$/);
      if (!m) throw new Fail(`--${mode} wants a time, like 08:30 or 6:45pm.`);
      let h = Number(m[1]);
      const min = Number(m[2] || 0);
      if (m[3] === 'pm' && h < 12) h += 12;
      if (m[3] === 'am' && h === 12) h = 0;
      if (h > 23 || min > 59) throw new Fail(`${opts[mode]} isn't a time.`);
      const sgNow = new Date(Date.now() + SG_OFFSET_MS);
      const day = new Date(Date.UTC(sgNow.getUTCFullYear(), sgNow.getUTCMonth(), sgNow.getUTCDate()));
      const d = String(opts.day || '').toLowerCase();
      if (d === 'tomorrow') day.setUTCDate(day.getUTCDate() + 1);
      else if (/^\d{4}-\d{2}-\d{2}$/.test(d)) day.setTime(Date.parse(`${d}T00:00:00Z`));
      else if (WEEKDAYS.includes(d.slice(0, 3)) && d) {
        const ahead = (WEEKDAYS.indexOf(d.slice(0, 3)) - day.getUTCDay() + 7) % 7;
        day.setUTCDate(day.getUTCDate() + ahead);
      } else if (d && d !== 'today') throw new Fail('--day wants today, tomorrow, a weekday or a date like 2026-10-24.');
      const at = `${day.toISOString().slice(0, 10)}T${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
      // A time gone today, with no day given: tomorrow's.
      if (!d && Date.parse(`${at}:00Z`) - SG_OFFSET_MS < Date.now() - 2 * 60000) {
        day.setUTCDate(day.getUTCDate() + 1);
        return { mode, at: `${day.toISOString().slice(0, 10)}${at.slice(10)}` };
      }
      return { mode, at };
    }

    // ---------- the route planner: bus only, stop to stop ----------

    async function routePlan(a, b, opts) {
      const net = await network();
      const { Journeys: J, When: W } = net;
      const start = await resolveStop(a, 'Start');
      const end = await resolveStop(b, 'End');
      if (start === end) throw new Fail('A route needs two different bus stops.');
      const when = parseWhen(opts);
      const late = W.problem(when);
      if (late) throw new Fail(late);
      const timing = { mode: when?.mode || 'leave', ms: when ? W.atToMs(when.at) : Date.now() };
      const then = when ? 'at that time' : 'right now';
      // Immigration across the Causeway, as customsFor in main-site/js/planner.js: your setting,
      // or by when you'd cross, about 45 minutes after setting off (or before arriving by).
      const own = config().settings.customs;
      const crossMs = timing.ms + (timing.mode === 'arrive' ? -1 : 1) * 45 * 60000;
      net.BusNet.setCustoms({ out: own === 'auto' ? W.customsMin('out', crossMs) : Number(own), in: own === 'auto' ? W.customsMin('in', crossMs) : Number(own) });
      const abroad = (code) => !!net.BusNet.crossBorder(code)?.abroad;
      const customsLine = abroad(start) === abroad(end) ? []
        : [dim(`Counts ~${net.BusNet.customs[abroad(end) ? 'out' : 'in']} min to clear immigration at both checkpoints${own === 'auto' ? ', by the time of day' : ''} (sgbus settings customs).`)];

      if (opts.save) {
        const routes = config().routes;
        if (!routes.some((r) => r.start === start && r.end === end)) {
          routes.push({ start, startName: nameOf(start) || start, end, endName: nameOf(end) || end });
          saveConfig();
        }
        note(dim('Saved: sgbus routes lists it.'));
      }

      const head = `${bold(stopText(start))} → ${bold(stopText(end))}  ${dim(W.describe(when))}`;
      const rides = J.directRides(start, end, timing);
      const running = rides.filter((r) => r.running);
      const idle = rides.filter((r) => !r.running).map((r) => r.bus);
      const idleLine = idle.length ? [dim(`Not running ${then}: ${listText(idle)}.`)] : [];

      if (running.length) {
        if (opts.json) return out(JSON.stringify({ start, end, when, direct: running }, null, 2));
        const lines = [head, `${plural(running.length, 'bus', 'buses')} ${running.length === 1 ? 'runs' : 'run'} straight between these stops${when ? ' at that time' : ''}:`];
        // Leave now: each one's next buses at the start.
        let live = null;
        if (!when) live = await get(`/api/bus-arrivals?stop=${start}`).catch(() => null);
        const favs = new Set(config().buses);
        const ordered = pinned(running, favs, config().settings.pinBus, (x) => x.bus);
        ordered.forEach((r, i) => {
          const svc = live?.services?.find((s) => s.serviceNo === r.bus);
          const etas = svc ? [svc.next, svc.next2, svc.next3].map(etaCell).join(' ') : '';
          lines.push(`${numbered(i, ordered.length)} ${bold(pad(r.bus, 5))} ~${Math.round(r.minutes)} min ride  ${etas}`);
        });
        // A bus picked: its timings at the start.
        offer(ordered.map((r) => ({ label: `Bus ${r.bus} at ${stopText(start)}`, words: [start, r.bus] })));
        if (when) {
          const ms = W.atToMs(when.at);
          const totals = running.map((r) => (r.minutes + W.BUS_WAIT_MIN) * 60000);
          const [fast, slow] = [Math.min(...totals), Math.max(...totals)];
          lines.push(when.mode === 'leave'
            ? `Leave at ${W.clockDay(ms)} and you'd get in around ${W.clock(ms + fast)}${fast !== slow ? ` to ${W.clock(ms + slow)}` : ''}, counting an average wait.`
            : `To arrive by ${W.clockDay(ms)}, leave around ${W.clock(ms - slow)}${fast !== slow ? ` to ${W.clock(ms - fast)}` : ''}, counting an average wait.`);
        }
        return out(...lines, ...idleLine, ...customsLine);
      }

      const none = idle.length ? `No bus runs straight between these stops ${then}.` : 'No single bus links these two stops.';
      const journeys = J.findJourneys(start, end, undefined, timing);
      if (opts.json) return out(JSON.stringify({ start, end, when, journeys }, null, 2));
      if (!journeys.length) return out(head, `${none} No journey with up to three changes runs ${then} either. Try another time, or other stops.`, ...idleLine);
      const lines = [head];
      const fixes = J.wrongSideEnds(start, end);
      for (const [field, verb] of [['start', 'leave from'], ['end', 'stop at']]) {
        const f = fixes[field];
        if (f) lines.push(yellow(`Wrong side of the road? The quickest buses ${verb} ${stopText(f.code)}, across the road from your ${field}, ~${Math.round(f.metres)} m away.`));
      }
      lines.push(`${none.replace(/\.$/, '')}, but these get there with a short walk or a change:`);
      journeys.forEach((legs, i) => {
        const changes = legs.length - 1;
        const clock = J.journeyClock(legs, start, end);
        let time = `~${Math.round(J.journeyMinutes(legs, start, end))} min`;
        if (when && clock) {
          const span = W.span(when, clock.total);
          time = `${W.clock(span.leave)} → ${W.clock(span.arrive)}`;
        }
        lines.push(`${dim(`${i + 1}.`)} ${legs.map((l) => bold(l.bus)).join(dim(' → '))}  ${time} · ${plural(changes, 'change')}`);
        lines.push(dim(`   ${journeyDetail(legs, start, end)}`));
      });
      lines.push(...idleLine, ...customsLine, dim(when ? 'Times are rough estimates from distance, counting an average wait for each bus.' : J.ESTIMATE_NOTE));
      const show = Number(opts.show || 0);
      if (show) lines.push('', ...(await journeySteps(net, journeys[show - 1], start, end, when)));
      else lines.push(dim('--show N for a journey step by step.'));
      // A journey picked: it step by step.
      offer(journeys.map((legs, i) => ({ label: `${legs.map((l) => l.bus).join(' → ')}, step by step`, words: ['route', start, end, '--show', String(i + 1), ...whenArgs(opts)] })));
      out(...lines);
    }

    function journeyDetail(legs, start, end) {
      const parts = [];
      if (legs[0].from !== start) parts.push(`From ${nameOf(legs[0].from) || legs[0].from}`);
      const changes = legs.slice(0, -1).map((l) => nameOf(l.to) || l.to);
      if (changes.length) parts.push(`change${changes.length > 1 ? 's' : ''} at ${listText(changes)}`);
      const last = legs[legs.length - 1];
      if (last.to !== end) parts.push(`off at ${nameOf(last.to) || last.to}`);
      const text = parts.join(', ');
      return text ? text[0].toUpperCase() + text.slice(1) : 'Walk to a stop nearby';
    }

    // A crossing of the Causeway on a ride, { way, from, to, minutes }: off, through both
    // checkpoints, and on again, as the web app's steps say it.
    function crossingLine(c) {
      const [first, second] = c.way === 'out' ? ["Singapore's", "Malaysia's"] : ["Malaysia's", "Singapore's"];
      return yellow(`  Get off at ${stopText(c.from)} and clear ${first} immigration, ride any bus across to ${stopText(c.to)} and clear ${second}, then get on again: ~${c.minutes} min for both`);
    }

    // One journey leg by leg, with each bus's live timings where you set off now.
    async function journeySteps(net, legs, start, end, when) {
      if (!legs) throw new Fail('There is no journey with that number.');
      const { Journeys: J, When: W } = net;
      const clock = J.journeyClock(legs, start, end);
      const leaveMs = when ? W.span(when, clock.total).leave : Date.now();
      const live = !when || W.liveLead(leaveMs) != null;
      const arrivals = live ? await Promise.all(legs.map((l) => get(`/api/bus-arrivals?stop=${l.from}`).catch(() => null))) : [];
      const lines = [];
      if (when) lines.push(`Set off around ${W.clockDay(leaveMs)}${when.mode === 'arrive' ? ` to arrive by ${W.clock(W.atToMs(when.at))}` : ''}.`);
      let here = start;
      legs.forEach((leg, k) => {
        const walk = J.walkDetails(here, leg.from);
        if (walk) lines.push(`  Walk ~${Math.round(walk.metres)} m to ${stopText(leg.from)}, ~${Math.round(walk.minutes)} min`);
        const d = J.legDetails(leg);
        lines.push(`  ${bold(`Bus ${leg.bus}`)} from ${stopText(leg.from)} to ${stopText(leg.to)}, ${plural(d.stops, 'stop')}, ~${Math.round(d.minutes)} min`);
        if (live) {
          const svc = arrivals[k]?.services?.find((s) => s.serviceNo === leg.bus);
          lines.push(svc ? `    Next: ${[svc.next, svc.next2, svc.next3].map(etaCell).join(' ')}` : dim('    No live timings for this bus right now.'));
        } else {
          lines.push(dim(`    Board around ${W.clock(leaveMs + clock.boards[k] * 60000)}, after an average wait.`));
        }
        lines.push(...J.legCrossings(leg).map(crossingLine));
        here = leg.to;
      });
      const last = J.walkDetails(here, end);
      if (last) lines.push(`  Walk ~${Math.round(last.metres)} m to ${stopText(end)}, ~${Math.round(last.minutes)} min`);
      lines.push(`  Arrive around ${bold(W.clockDay(leaveMs + clock.total * 60000))}, counting an average wait for each bus.`);
      return lines;
    }

    // ---------- Navigate: anywhere to anywhere, by bus and train ----------

    // A place for Navigate's ends: a saved place, a point, a stop's code, a postal code, or the
    // best of /api/places for what's typed, which also reads Google Maps links, coordinates and
    // plus codes. { label, lat, lng }.
    async function resolvePlace(text, field) {
      const t = String(text).trim();
      const saved = savedPlace(t);
      if (saved) return { label: saved.name || saved.label, lat: saved.lat, lng: saved.lng };
      const ll = t.match(LATLNG_RE);
      if (ll) return { label: `${ll[1]},${ll[2]}`, lat: Number(ll[1]), lng: Number(ll[2]) };
      if (/^\d{5}$/.test(t)) {
        await stops();
        const s = stopsIndex[t];
        if (!s) throw new Fail(`There's no bus stop ${t}.`);
        return { label: s.n, lat: s.lat, lng: s.lng, stop: t };
      }
      if (/^\d{6}$/.test(t)) {
        const p = await postalPlace(t);
        return { label: p.address, lat: p.lat, lng: p.lng };
      }
      const found = await get(`/api/places?q=${encodeURIComponent(t)}`);
      if (!found?.length) throw new Fail(`Nothing matched "${t}" for ${field.toLowerCase()}. Try an address, a building, a postal code, a station, a stop, coordinates or a plus code.`);
      if (found.length > 1) note(dim(`${field}: ${found[0].label}${found[0].sub ? `, ${found[0].sub}` : ''}`));
      return { label: found[0].label, lat: found[0].lat, lng: found[0].lng, ...(found[0].kind === 'stop' && { stop: found[0].code }) };
    }

    const coord = (p) => `${p.lat.toFixed(6)},${p.lng.toFixed(6)}`;

    async function navPlan(fromText, toText, opts) {
      // --via: a stop on the way, as Navigate's Add a stop.
      const [from, to, via] = await Promise.all([resolvePlace(fromText, 'From'), resolvePlace(toText, 'To'), opts.via ? resolvePlace(opts.via, 'Via') : null]);
      const when = parseWhen(opts);
      const W = host.scripts().When;
      const late = W.problem(when);
      if (late) throw new Fail(late);
      if (opts.save) {
        const navs = config().navs;
        const same = (a, b) => (a && b ? coord(a) === coord(b) : !a && !b);
        const end = (p) => ({ label: p.label, lat: p.lat, lng: p.lng });
        if (!navs.some((n) => same(n.from, from) && same(n.to, to) && same(n.via, via))) {
          navs.push({ from: end(from), to: end(to), ...(via && { via: end(via) }) });
          saveConfig();
        }
        note(dim('Saved: sgbus navs lists it.'));
      }
      const at = when ? `&when=${when.mode}&at=${encodeURIComponent(when.at)}` : '';
      const open = config().settings.restricted ? '&restricted=1' : '';
      const own = config().settings.customs;
      const customs = own === 'auto' ? '' : `&customs=${own}`;
      const stop = via ? `&via=${coord(via)}` : '';
      // The preferred stops of the places at each end, for the planner to offer a way through.
      const prefer = preferredStopsFor(from, to);
      const pref = `${prefer.from.length ? `&pfrom=${prefer.from.join(',')}` : ''}${prefer.to.length ? `&pto=${prefer.to.join(',')}` : ''}`;
      const data = await get(`/api/nav?from=${coord(from)}&to=${coord(to)}${stop}${at}${open}${customs}${pref}`, { timeout: 60000 });
      if (opts.json) return out(JSON.stringify({ from, to, ...(via && { via }), ...data }, null, 2));
      // Sorted as Navigate sorts them, by --sort or the kept setting, each with its tags and fare
      // (js/ways.js, the site's own).
      const Ways = host.scripts().Ways;
      const sort = opts.sort || config().settings.sort;
      if (!Ways.SORTS.includes(sort)) throw new Fail(`--sort wants ${Ways.SORTS.join(', ')}.`);
      const buses = preferredFor(to);
      const options = Ways.order(data.options || [], sort, buses, prefer);
      const tags = Ways.tags(options, buses, prefer);
      const fareType = config().settings.fare;
      const net = host.scripts().BusNet;
      const category = (no) => (net?.isReady?.() ? net.serviceInfo(no)?.cat || null : null);
      const lines = [`${bold(from.label)} → ${via ? `${bold(via.label)} → ` : ''}${bold(to.label)}  ${dim(W.describe(when))}`];
      if (!options.length) return out(...lines, 'No way by bus or train found between those two. Try a time when buses are running, or somewhere nearer a stop.');
      if (data.alerts?.lines?.length) lines.push(red(`Train trouble now on ${data.alerts.lines.join(', ')}: see sgbus alerts.`));
      lines.push(`${plural(options.length, 'way')} to get there, by ${SORT_NAMES[sort].toLowerCase()}:`);
      const whenMs = data.when?.ms ?? Date.now();
      options.forEach((o, i) => {
        const rides = o.legs.filter((l) => l.mode !== 'walk');
        const walked = o.legs.filter((l) => l.mode === 'walk').reduce((sum, l) => sum + (l.metres || 0), 0);
        const chips = o.walkOnly ? 'Walk' : rides.map((l) => (l.mode === 'train' ? lineChip(l) : bold(l.route))).join(dim(' → '));
        const time = when
          ? (() => { const leave = when.mode === 'arrive' ? whenMs - o.minutes * 60000 : whenMs; return `${W.clock(leave)} → ${W.clock(leave + o.minutes * 60000)}`; })()
          : `~${o.minutes} min`;
        const changes = Math.max(0, rides.length - 1);
        const fare = Ways.fare(o, fareType, category);
        const tagged = (tags.get(o) || []).map((t) => (t === 'mine' || t === 'stop' ? yellow(TAG_NAMES[t]) : green(TAG_NAMES[t]))).join(dim(', '));
        lines.push(`${dim(`${i + 1}.`)} ${chips}  ${time} · ${o.walkOnly ? `${Math.round(walked)} m` : `${changes ? plural(changes, 'change') : 'No change'} · ${Math.round(walked)} m walk`}${fare ? ` · ~${Ways.fareText(fare.cents)}` : ''}${o.disrupted ? red('  disrupted') : ''}${o.onemapMinutes ? dim(`  OneMap ~${o.onemapMinutes} min`) : ''}${tagged ? `  ${tagged}` : ''}`);
        // A shuttle on it that's ending, then its last buses and last trains, as the web app's
        // way cards say them.
        lines.push(...endingLines(o).map((t) => `   ${yellow(t)}`));
        for (const l of o.legs) {
          if (l.lastBus) lines.push(`   ${red(`Last ${l.route} from ${placeLabel(l.from)} at ${l.lastBus}`)}`);
          if (l.lastTrain) lines.push(`   ${red(lastTrainLine(l))}`);
        }
      });
      if (options.some((o) => Ways.fare(o, fareType))) lines.push(dim(`Fares: ${FARE_NAMES[fareType].toLowerCase()} card fares by distance, roughly (sgbus settings fare). --sort best|fastest|walk|changes to sort another way.`));
      // A way picked: it step by step, the same ends, time, sort and stop on the way.
      offer(options.map((o, i) => ({
        label: `Way ${i + 1}: ${o.walkOnly ? 'Walk' : o.legs.filter((l) => l.mode !== 'walk').map((l) => l.route).join(' → ')}`,
        words: ['nav', fromText, toText, '--way', String(i + 1), ...whenArgs(opts), ...(opts.via ? ['--via', String(opts.via)] : []), ...(opts.sort ? ['--sort', String(opts.sort)] : [])],
      })));
      const pick = Math.min(options.length, Math.max(1, Number(opts.way) || 1));
      lines.push('', bold(`Way ${pick}:`), ...(await waySteps(options[pick - 1], when, to.label, via?.label)));
      if (options.length > 1) lines.push(dim('--way N for another one step by step.'));
      out(...lines);
    }

    // A shuttle bus service on a way that's ending (help desk #22: shuttles.json's `ends`, which
    // /api/nav puts on a shuttle leg's `campus`), a line each, as the web app says it at the top of
    // a way (js/campus.js, endsNotice; keep in step): "IKEA's shuttle bus service ends on 31 Dec
    // 2026." None once the day's past, by Singapore's date, as Navigate no longer rides it then.
    function endingLines(o) {
      const today = new Date(Date.now() + SG_OFFSET_MS).toISOString().slice(0, 10);
      const seen = new Set();
      const out = [];
      for (const l of o?.legs || []) {
        const c = l.campus;
        if (!c?.ends || today > c.ends || seen.has(`${c.name}|${c.ends}`)) continue;
        seen.add(`${c.name}|${c.ends}`);
        const date = new Date(`${c.ends}T12:00:00+08:00`).toLocaleDateString('en-GB', { timeZone: 'Asia/Singapore', day: 'numeric', month: 'short', year: 'numeric' });
        out.push(`${c.name}'s shuttle bus service ends on ${date}.`);
      }
      return out;
    }

    // A train ride whose train is one of the day's last three there (api/_nav/last-trains.js), as
    // the web app's way card words it (js/nav.js, lastTrainText).
    function lastTrainLine(l) {
      const words = `train to ${placeLabel(l.to)} from ${placeLabel(l.from)}`;
      return l.lastTrainRank === 3 ? `3rd last ${words}. The last is at ${l.lastTrain}`
        : l.lastTrainRank === 2 ? `2nd last ${words}. The last is at ${l.lastTrain}`
        : `Last ${words} at ${l.lastTrain}`;
    }

    // The stops `sgbus place stops` offers: those within this of the place, the nearest few.
    const PLACE_STOPS_M = 400;
    const PLACE_STOPS_OFFERED = 12;

    // Navigate's sorts, tags and fare types, as the site words them.
    const SORT_NAMES = { best: 'Best', fastest: 'Fastest', walk: 'Least walking', changes: 'Fewest changes' };
    const TAG_NAMES = { fastest: 'Fastest', walk: 'Least walking', changes: 'Fewest changes', mine: '★ Your bus', stop: '★ Your stop' };
    const FARE_NAMES = { adult: 'Adult', student: 'Student', senior: 'Senior citizen or PwD', workfare: 'Workfare' };

    // The buses you'd rather take going to `to`: your own, and those of each place within the
    // site's NEAR_PLACE_M of it (js/ways.js, preferredFor).
    function preferredFor(to) {
      const c = config();
      const Ways = host.scripts().Ways;
      const found = new Set(c.settings.buses || []);
      for (const p of [c.places.home, c.places.work, ...c.places.others]) {
        if (p?.buses?.length && haversine(p.lat, p.lng, to.lat, to.lng) <= Ways.NEAR_PLACE_M) for (const b of p.buses) found.add(b);
      }
      return found;
    }

    // The stops you'd rather use from `from` to `to`: { from, to }, those of each place within
    // NEAR_PLACE_M of each end (js/ways.js, preferredStopsFor).
    function preferredStopsFor(from, to) {
      const c = config();
      const Ways = host.scripts().Ways;
      const near = (end) => {
        const found = new Set();
        for (const p of [c.places.home, c.places.work, ...c.places.others]) {
          if (p?.stops?.length && haversine(p.lat, p.lng, end.lat, end.lng) <= Ways.NEAR_PLACE_M) for (const code of Ways.cleanStops(p.stops)) found.add(code);
        }
        return [...found].slice(0, Ways.MAX_STOPS * 2);
      };
      return { from: near(from), to: near(to) };
    }

    const LINE_COLOURS = { EW: green, CG: green, NS: red, NE: magenta, CC: yellow, DT: blue, TE: paint('33;2') };
    const lineChip = (l) => (LINE_COLOURS[l.route] || cyan)(bold(l.route));

    // OneMap's ways name things in capitals: "PASIR RIS MRT STATION".
    const tidyName = (name) => (/[a-z]/.test(name || '') ? name || '' : String(name || '').toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase()).replace(/\b(Mrt|Lrt)\b/g, (w) => w.toUpperCase()));

    // A stop by the stop list's name where its code is known, a station with its code.
    function placeLabel(p) {
      if (!p) return '';
      if (p.code && stopsIndex?.[p.code]) return stopText(p.code);
      const name = tidyName(p.name);
      return p.code && p.kind !== 'place' ? `${name} (${p.code})` : name;
    }

    // `viaLabel`: the stop on the way's name, for the walks to and from it (api/_nav/via.js).
    async function waySteps(o, when, endLabel, viaLabel = null) {
      await stops().catch(() => {});
      // A shuttle on it that's ending, first.
      const lines = endingLines(o).map((t) => `  ${yellow(t)}`);
      // Leave now: the live timings of each bus where it's boarded.
      const buses = o.legs.filter((l) => l.mode === 'bus' && l.from?.code);
      const live = when ? [] : await Promise.all(buses.map((l) => get(`/api/bus-arrivals?stop=${l.from.code}`).catch(() => null)));
      o.legs.forEach((l, i) => {
        if (l.mode === 'walk') {
          if (l.metres < 20) return;
          // A walk's end is a place: the end of the way, or where the next ride starts.
          const next = o.legs[i + 1];
          const to = l.to?.via ? viaLabel || 'your stop' : l.to?.kind !== 'place' ? placeLabel(l.to) : next ? placeLabel(next.from) : endLabel;
          // To and from a station by its exit nearest the walk's other end (nav-core/router.js).
          if (l.fromExit?.name) lines.push(`  Leave ${placeLabel(l.from || o.legs[i - 1]?.to) || 'the station'} by Exit ${l.fromExit.name}`);
          lines.push(`  Walk ${Math.round(l.metres)} m to ${to}${l.toExit?.name && l.to?.kind === 'station' ? `, Exit ${l.toExit.name}` : ''}, ~${Math.round(l.minutes)} min`);
        } else if (l.mode === 'train') {
          lines.push(`  ${lineChip(l)} ${l.name || ''}${l.towards ? ` towards ${l.towards}` : ''}: ${placeLabel(l.from)} to ${placeLabel(l.to)}, ${plural(l.stops, 'stop')}, ~${Math.round(l.minutes)} min${l.disrupted ? red('  disrupted') : ''}`);
          if (l.lastTrain) lines.push(`    ${red(lastTrainLine(l))}`);
        } else {
          lines.push(`  ${bold(`Bus ${l.route}`)}${l.towards ? dim(` towards ${l.towards}`) : ''}: ${placeLabel(l.from)} to ${placeLabel(l.to)}, ${plural(l.stops, 'stop')}, ~${Math.round(l.minutes)} min`);
          const k = buses.indexOf(l);
          const svc = live[k]?.services?.find((s) => s.serviceNo === l.route);
          if (!when) lines.push(svc ? `    Next: ${[svc.next, svc.next2, svc.next3].map(etaCell).join(' ')}` : dim('    No live timings for this bus right now.'));
          if (l.lastBus) lines.push(`    ${red(`Last ${l.route} from here today is at ${l.lastBus}. Don't miss it.`)}`);
          lines.push(...(l.customs || []).map(crossingLine));
        }
      });
      return lines;
    }

    // ---------- favourites ----------

    async function favCommand(args) {
      const [what, ...rest] = args;
      const c = config();
      if (!what || what === 'list') return favList();
      if (what === 'bus' || what === 'buses') {
        const [op, ...nos] = rest;
        if (!['add', 'rm'].includes(op) || !nos.length) throw new Fail('sgbus fav bus add|rm <bus> [...]');
        // Kept as LTA spells it (10e), as a bus starred on the site is; in capitals if that can't be loaded.
        const net = await network().catch(() => null);
        for (const raw of nos.join(' ').split(/[\s,]+/).filter(Boolean)) {
          const typed = raw.toUpperCase();
          const no = net?.BusNet.spelled(raw) || typed;
          if (op === 'add' && c.buses.includes(no)) continue;
          c.buses = c.buses.filter((b) => b.toUpperCase() !== typed);
          if (op === 'add') c.buses.push(no);
        }
        saveConfig();
        return out(`Favourite buses: ${c.buses.join(', ') || 'none'}`);
      }
      if (what === 'add' || what === 'rm') {
        if (!rest.length) throw new Fail(`sgbus fav ${what} <stop> [...]`);
        for (const t of rest) {
          const code = await resolveStop(t, 'Stop');
          if (what === 'add' && !c.favs.some((f) => f.code === code)) c.favs.push({ code, name: nameOf(code) || code });
          if (what === 'rm') c.favs = c.favs.filter((f) => f.code !== code);
          out(`${what === 'add' ? 'Saved' : 'Removed'} ${stopText(code)}`);
        }
        return saveConfig();
      }
      throw new Fail(`Unknown: sgbus fav ${what}. See sgbus help.`);
    }

    // Everything saved, numbered right through: a stop picked for its timings, a route or a nav
    // planned.
    function favList() {
      const c = config();
      const n = c.favs.length + c.routes.length + c.navs.length;
      const routeText = (r) => `${r.startName} (${r.start}) → ${r.endName} (${r.end})`;
      const navText = (x) => `${x.from.label} → ${x.via ? `${x.via.label} → ` : ''}${x.to.label}`;
      offer([
        ...c.favs.map((f) => ({ label: `${f.name || nameOf(f.code) || f.code} (${f.code})`, words: [f.code] })),
        ...c.routes.map((r, i) => ({ label: routeText(r), words: ['routes', String(i + 1)] })),
        ...c.navs.map((x, i) => ({ label: navText(x), words: ['navs', String(i + 1)] })),
      ]);
      let k = 0;
      const num = () => numbered(k++, n);
      out(
        bold('Favourite stops'), ...(c.favs.length ? c.favs.map((f) => `${num()} ${cyan(f.code)}  ${f.name || nameOf(f.code) || ''}`) : [dim('  none: sgbus fav add <stop>')]),
        bold('Favourite buses'), `  ${c.buses.join(', ') || dim('none: sgbus fav bus add <bus>')}`,
        bold('Routes'), ...(c.routes.length ? c.routes.map((r) => `${num()} ${routeText(r)}`) : [dim('  none: sgbus route <start> <end> --save')]),
        bold('Navs'), ...(c.navs.length ? c.navs.map((x) => `${num()} ${navText(x)}`) : [dim('  none: sgbus nav <from> <to> --save')]),
      );
    }

    // Every favourite stop's timings, as the bot's /favs does.
    async function favsTimings(opts) {
      const favs = config().favs;
      if (!favs.length) throw new Fail('No favourite stops yet: sgbus fav add <stop>.');
      const once = async () => {
        const blocks = await Promise.all(favs.map((f) => stopTimings(f.code, null, opts).catch((e) => [red(`${f.name || f.code} (${f.code}): ${e.message}`)])));
        return opts.json ? [JSON.stringify(blocks, null, 2)] : blocks.flatMap((b, i) => (i ? ['', ...b] : b));
      };
      if (!opts.watch) return out(...(await once()));
      return watch(once, opts.watch);
    }

    // `sgbus routes` / `sgbus navs`: the saved ones, one run by its number, or removed.
    async function savedCommand(kind, args, opts) {
      const c = config();
      const list = c[kind];
      const [first, second] = args;
      if (!first) {
        if (!list.length) return out(dim(kind === 'routes' ? 'No saved routes: sgbus route <start> <end> --save' : 'No saved navs: sgbus nav <from> <to> --save'));
        const text = (x) => (kind === 'routes' ? `${x.startName} (${x.start}) → ${x.endName} (${x.end})` : `${x.from.label} → ${x.via ? `${x.via.label} → ` : ''}${x.to.label}`);
        offer(list.map((x, i) => ({ label: text(x), words: [kind, String(i + 1)] })));
        return out(...list.map((x, i) => `${numbered(i, list.length)} ${text(x)}`));
      }
      if (first === 'rm') {
        const i = Number(second) - 1;
        if (!list[i]) throw new Fail(`There's no ${kind.slice(0, -1)} ${second}.`);
        list.splice(i, 1);
        saveConfig();
        return out('Removed.');
      }
      const x = list[Number(first) - 1];
      if (!x) throw new Fail(`There's no ${kind.slice(0, -1)} ${first}.`);
      if (kind === 'routes') return routePlan(x.start, x.end, opts);
      return navPlan(`${x.from.lat},${x.from.lng}`, `${x.to.lat},${x.to.lng}`, { ...opts, ...(x.via && { via: `${x.via.lat},${x.via.lng}` }) });
    }

    // ---------- places ----------

    async function placeCommand(args) {
      const c = config();
      const [op, name, ...rest] = args;
      if (!op || op === 'list') {
        // Each place that's set, numbered, picked for the stops near it.
        const all = [['Home', c.places.home], ['Work', c.places.work], ...c.places.others.map((p) => [p.name || p.label, p])];
        const set = all.filter(([, p]) => p);
        offer(set.map(([label, p]) => ({ label: `Stops near ${label}`, words: [p.stop || 'near', ...(p.stop ? [] : [`${p.lat},${p.lng}`])] })));
        const row = (label, p) => `${p ? numbered(set.findIndex(([, q]) => q === p), set.length) : ' '.repeat(String(set.length).length + 1)} ${pad(bold(label), 12)} ${p ? `${p.label}${p.stop ? dim(` (${p.stop})`) : ''}${p.buses?.length ? yellow(`  ★ ${p.buses.join(', ')}`) : ''}${p.stops?.length ? cyan(`  ◆ ${p.stops.join(', ')}`) : ''}` : dim('not set')}`;
        return out(bold('Places'), ...all.map(([label, p]) => row(label, p)), dim('Use one by its name in nav and route: sgbus nav home work'), dim('★ the buses you like to take there: sgbus place buses home 228'), dim('◆ the stops you like to use there: sgbus place stops home'));
      }
      if (op === 'set') {
        if (!name || !rest.length) throw new Fail('sgbus place set <home|work|name> <address, postal code, stop, station, lat,lng or plus code>');
        const where = await resolvePlace(rest.join(' '), 'Place');
        const p = { label: where.label, lat: where.lat, lng: where.lng, ...(where.stop && { stop: where.stop }) };
        const key = name.toLowerCase();
        // Moved, a place keeps its buses; its stops were near where it was, so they go.
        if (key === 'home' || key === 'work') c.places[key] = { ...p, ...(c.places[key]?.buses && { buses: c.places[key].buses }) };
        else {
          // Moved, it keeps what the host knows it by (the web app's id), its icon and its place
          // in your order; a new one goes last.
          const was = c.places.others.find((o) => o.name.toLowerCase() === key);
          const place = { ...(was?.id && { id: was.id }), name, ...p, ...(was?.icon && { icon: was.icon }), ...(was?.buses && { buses: was.buses }) };
          if (was) c.places.others = c.places.others.map((o) => (o === was ? place : o));
          else c.places.others.push(place);
        }
        saveConfig();
        return out(`${name}: ${p.label}`);
      }
      // The buses you'd rather take to a place: nav tags a way on one Your bus, first in Best.
      if (op === 'buses') {
        const key = String(name || '').toLowerCase();
        const p = key === 'home' || key === 'work' ? c.places[key] : c.places.others.find((o) => o.name.toLowerCase() === key);
        if (!p) throw new Fail(name ? `There's no place ${name}: sgbus places lists them.` : 'sgbus place buses <home|work|name> [bus ...]');
        p.buses = host.scripts().Ways.parseBuses(rest.join(' '));
        if (!p.buses.length) delete p.buses;
        saveConfig();
        return out(p.buses ? `Buses to ${p.name || name}: ${p.buses.join(', ')}` : `No buses kept for ${p.name || name}.`);
      }
      // The stops you'd rather use there: nav offers a way through one, tags it Your stop and
      // puts it next in Best; Glance and Places show their next buses. With none given, the
      // stops within 400 m to pick from, ◆ those kept; `none` clears them.
      if (op === 'stops') {
        const key = String(name || '').toLowerCase();
        const p = key === 'home' || key === 'work' ? c.places[key] : c.places.others.find((o) => o.name.toLowerCase() === key);
        if (!p) throw new Fail(name ? `There's no place ${name}: sgbus places lists them.` : 'sgbus place stops <home|work|name> [stop code ... | none]');
        const label = key === 'home' ? 'Home' : key === 'work' ? 'Work' : p.name || name;
        if (!rest.length) {
          await stops();
          const kept = new Set(p.stops || []);
          const near = nearestStops(p.lat, p.lng, PLACE_STOPS_OFFERED).filter((x) => x.distance <= PLACE_STOPS_M);
          const shown = [...near, ...[...kept].filter((code) => !near.some((x) => x.code === code)).map((code) => ({ code, name: stopsIndex?.[code]?.n || code, road: stopsIndex?.[code]?.road || '', distance: null }))];
          if (!shown.length) return out(`No bus stops within ${PLACE_STOPS_M} m of ${label}.`);
          offer(shown.map((x) => ({ label: `${x.name} (${x.code})`, words: [x.code] })));
          return out(bold(`Stops near ${label}`), ...shown.map((x, i) => `${numbered(i, shown.length)} ${kept.has(x.code) ? cyan('◆') : ' '}${cyan(x.code)}  ${pad(x.name, 28)} ${dim(x.road)}${x.distance != null ? dim(`  ${Math.round(x.distance)} m`) : ''}`),
            dim(`Keep some: sgbus place stops ${key} ${shown.slice(0, 2).map((x) => x.code).join(' ')}   Clear them: sgbus place stops ${key} none`));
        }
        const codes = rest.join(' ').toLowerCase() === 'none' ? [] : rest.join(' ').split(/[\s,]+/).filter(Boolean);
        const bad = codes.find((code) => !/^\d{5}$/.test(code));
        if (bad) throw new Fail(`${bad} isn't a bus stop code: five digits, such as 84009.`);
        p.stops = host.scripts().Ways.cleanStops(codes);
        if (!p.stops.length) delete p.stops;
        saveConfig();
        return out(p.stops ? `Stops at ${label}: ${p.stops.join(', ')}` : `No stops kept for ${label}.`);
      }
      if (op === 'rm') {
        const key = String(name || '').toLowerCase();
        if (key === 'home' || key === 'work') c.places[key] = null;
        else c.places.others = c.places.others.filter((o) => o.name.toLowerCase() !== key);
        saveConfig();
        return out('Removed.');
      }
      throw new Fail(`Unknown: sgbus place ${op}. See sgbus help.`);
    }

    // ---------- routines ----------

    const DAY_NAMES = ['', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    function parseDays(text) {
      const t = String(text || 'weekdays').toLowerCase();
      if (t === 'weekdays') return [1, 2, 3, 4, 5];
      if (t === 'weekends') return [6, 7];
      if (t === 'daily' || t === 'every' || t === 'everyday') return [1, 2, 3, 4, 5, 6, 7];
      const days = t.split(/[\s,]+/).filter(Boolean).map((d) => DAY_NAMES.findIndex((n) => n && n.toLowerCase() === d.slice(0, 3)));
      if (!days.length || days.some((d) => d < 1)) throw new Fail('--days wants weekdays, weekends, daily, or days like mon,wed,fri.');
      return [...new Set(days)].sort((a, b) => a - b);
    }
    function daysText(days) {
      const set = [...days].sort((a, b) => a - b).join(',');
      if (set === '1,2,3,4,5,6,7') return 'every day';
      if (set === '1,2,3,4,5') return 'weekdays';
      if (set === '6,7') return 'weekends';
      return days.map((d) => DAY_NAMES[d]).join(', ');
    }
    function parseHHMM(text) {
      const m = String(text || '').match(/^(\d{1,2})[:.]?(\d{2})$/);
      if (!m || Number(m[1]) > 23 || Number(m[2]) > 59) throw new Fail('A routine wants a time like 07:45.');
      return `${m[1].padStart(2, '0')}${m[2]}`;
    }
    const busesOf = (text) => [...new Set(String(text || '').toUpperCase().split(/[\s,]+/).filter((b) => /^[0-9A-Z]{1,5}$|^[0-9A-Z]{1,3}[*]$/.test(b)))];

    async function routineCommand(args, opts) {
      if (host.routinesNote) throw new Fail(host.routinesNote);
      const c = config();
      const [op, ...rest] = args;
      // A routine picked: its stop's timings, for its buses.
      const show = () => {
        offer(c.routines.map((r) => ({ label: `${r.name} (${r.code})${r.buses.length ? `, ${r.buses.join(', ')}` : ''}`, words: [r.code, ...(r.buses.length ? [r.buses.join(',')] : [])] })));
        return out(...(c.routines.length
          ? c.routines.map((r, i) => `${numbered(i, c.routines.length)} ${bold(`${r.time.slice(0, 2)}:${r.time.slice(2)}`)} ${daysText(r.days)} · ${r.name} ${dim(r.code)}${r.buses.length ? ` · ${r.buses.join(', ')}` : ''}`)
          : [dim('No routines yet: sgbus routine add <stop> <HH:MM> [--days weekdays] [--buses 14,60]')]));
      };
      if (!op || op === 'list') return show();
      if (op === 'add') {
        const [stop, time] = rest;
        if (!stop || !time) throw new Fail('sgbus routine add <stop> <HH:MM> [--days weekdays] [--buses 14,60]');
        if (c.routines.length >= MAX_ROUTINES) throw new Fail(`Up to ${MAX_ROUTINES} routines.`);
        const code = await resolveStop(stop, 'Stop');
        c.routines.push({ id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, code, name: nameOf(code) || code, buses: busesOf(opts.buses), time: parseHHMM(time), days: parseDays(opts.days) });
        saveConfig();
        show();
        return host.afterRoutineAdd?.();
      }
      if (op === 'edit') {
        const r = c.routines[Number(rest[0]) - 1];
        if (!r) throw new Fail(`There's no routine ${rest[0] ?? ''}. sgbus routines lists them.`);
        if (opts.stop) {
          r.code = await resolveStop(opts.stop, 'Stop');
          r.name = nameOf(r.code) || r.code;
          // Its buses stay where they also call at the new stop: a number it has, or a wildcard
          // (22*) that covers one (the app's stop picker and the bot's Edit do the same).
          if (opts.buses == null) {
            try {
              const at = (await network()).BusNet.servicesAtStop(r.code).map((x) => x.toUpperCase());
              if (at.length) r.buses = r.buses.filter((b) => (b.endsWith('*') ? at.some((x) => x.startsWith(b.slice(0, -1))) : at.includes(b)));
            } catch { /* no bus list: they stay */ }
          }
        }
        if (opts.time) r.time = parseHHMM(opts.time);
        if (opts.days) r.days = parseDays(opts.days);
        if (opts.buses != null) r.buses = busesOf(opts.buses === true ? '' : opts.buses);
        saveConfig();
        return show();
      }
      if (op === 'rm') {
        const i = Number(rest[0]) - 1;
        if (!c.routines[i]) throw new Fail(`There's no routine ${rest[0] ?? ''}.`);
        c.routines.splice(i, 1);
        saveConfig();
        return show();
      }
      if (op === 'run') {
        if (!host.routinesRun) throw new Fail('The Android app sends your routines by itself, at their times.');
        return host.routinesRun(opts);
      }
      throw new Fail(`Unknown: sgbus routine ${op}. See sgbus help.`);
    }

    // ---------- service alerts ----------

    // A bus message in LTA's train alerts: matches BUS_RE and not RAIL_RE. In step with
    // isBusMessage in js/alerts.js, api/_push/alerts.js, the app's alerts.dart and the bot's
    // service_alerts.py (docs/alerts-buses-spec.md).
    const isBusMessage = (text) => /\b(bus(es)?\s+services?|bus\s+svcs?|svcs?\s+\d|bus\s+stops?|BS\s?\d{5})\b/i.test(String(text ?? '')) &&
      !/\b(MRT|LRT|trains?|lines?|stations?|platforms?|shuttles?)\b/i.test(String(text ?? ''));

    async function alerts(opts) {
      const data = await get('/api/service-alerts');
      if (opts.json) return out(JSON.stringify(data, null, 2));
      const s = host.scripts();
      const split = (v) => (v ? String(v).split(',').map((x) => x.trim()).filter(Boolean) : []);
      const station = (code) => s.MRT.stationName(code) || code;
      const lines = [bold('Trains')];
      const train = data.train;
      if (!train) lines.push(dim("Couldn't reach LTA for train alerts."));
      else {
        const status = Number(train.Status) || 1;
        const segments = Array.isArray(train.AffectedSegments) ? train.AffectedSegments : [];
        if (status <= 1 && !segments.length) lines.push(green('All train services are running normally.'));
        for (const seg of segments) {
          const disrupted = (Number(seg.Status ?? status) || status) > 1;
          const dir = seg.Direction ? (/both/i.test(seg.Direction) ? ', both directions' : `, towards ${seg.Direction}`) : '';
          lines.push((disrupted ? red : yellow)(`${s.MRT.lineLabel(seg.Line || '?')} ${disrupted ? 'disrupted' : 'minor delay'}${dir}`));
          const at = split(seg.Stations).map(station);
          if (at.length) lines.push(`  Affects ${at.join(', ')}`);
          const bus = split(seg.FreePublicBus).map(station);
          if (bus.length) lines.push(`  Free buses at ${bus.join(', ')}`);
          const shuttle = split(seg.FreeMRTShuttle).map(station);
          if (shuttle.length) lines.push(`  Free shuttle at ${shuttle.join(', ')}${seg.MRTShuttleDirection ? ` (${seg.MRTShuttleDirection})` : ''}`);
        }
        // Bus messages (diversions, skipped stops) go under Buses, not here.
        for (const m of train.Message || []) if (m.Content?.trim() && !isBusMessage(m.Content)) lines.push(dim(`  ${m.Content.trim()}`));
      }
      lines.push('', bold('Buses'));
      if (!train) lines.push(dim("Couldn't reach LTA for bus alerts."));
      else {
        const busMsgs = (train.Message || []).map((m) => String(m.Content || '').trim()).filter((c) => c && isBusMessage(c));
        if (!busMsgs.length) lines.push(green('No bus diversions or skipped stops reported.'));
        for (const c of busMsgs) lines.push(dim(`  ${c}`));
      }
      // Lifts out of service at stations (api/_lifts/lta.js), as the web app's Station lifts;
      // none from a server from before them.
      if (data.lifts !== undefined) {
        lines.push('', bold('Station lifts'));
        if (!data.lifts) lines.push(dim("Couldn't reach LTA for lift maintenance."));
        else if (!data.lifts.length) lines.push(green('Every station lift is working.'));
        else {
          lines.push(yellow(data.lifts.length === 1 ? '1 lift out of service' : `${data.lifts.length} lifts out of service`));
          const shownLifts = opts.all ? data.lifts : data.lifts.slice(0, 15);
          for (const l of shownLifts) lines.push(`  ${l.station} ${dim(l.codes.join(' '))}  ${liftText(l)}`);
          if (shownLifts.length < data.lifts.length) lines.push(dim(`  and ${data.lifts.length - shownLifts.length} more: --all for every one.`));
        }
      }
      lines.push('', bold('Traffic'));
      const traffic = data.traffic;
      if (!traffic) lines.push(dim("Couldn't reach LTA for traffic alerts."));
      else if (!traffic.length) lines.push(green('No traffic incidents reported.'));
      else {
        const shown = opts.all ? traffic : traffic.slice(0, 15);
        for (const i of shown) lines.push(`  ${yellow(i.type)}  ${i.message}`);
        if (shown.length < traffic.length) lines.push(dim(`  and ${traffic.length - shown.length} more: --all for every one.`));
      }
      out(...lines);
    }

    // ---------- weather ----------

    const WMO_TEXT = {
      0: 'Clear', 1: 'Mainly clear', 2: 'Partly cloudy', 3: 'Overcast', 45: 'Fog', 48: 'Depositing rime fog',
      51: 'Light drizzle', 53: 'Drizzle', 55: 'Heavy drizzle', 56: 'Freezing drizzle', 57: 'Freezing drizzle',
      61: 'Light rain', 63: 'Rain', 65: 'Heavy rain', 66: 'Freezing rain', 67: 'Freezing rain',
      71: 'Light snow', 73: 'Snow', 75: 'Heavy snow', 77: 'Snow grains', 80: 'Rain showers', 81: 'Rain showers',
      82: 'Violent rain showers', 85: 'Snow showers', 86: 'Snow showers', 95: 'Thunderstorm',
      96: 'Thunderstorm with hail', 99: 'Thunderstorm with heavy hail',
    };
    // NEA's PSI bands.
    const psiBand = (v) => (v <= 50 ? green('good') : v <= 100 ? yellow('moderate') : v <= 200 ? red('unhealthy') : v <= 300 ? red('very unhealthy') : red('hazardous'));

    async function weather(opts) {
      const w = await get('/api/weather');
      if (opts.json) return out(JSON.stringify(w, null, 2));
      const lines = [bold('Today in Singapore')];
      if (w.temp) lines.push(`  ${w.temp.min}° to ${w.temp.max}° across the island`);
      if (w.now) lines.push(`  Now ${w.now.temp}°, feels like ${w.now.feels}° · ${WMO_TEXT[w.now.code] || 'Not reported'} · humidity ${w.now.humidity}%`);
      if (w.today) lines.push(`  Today: ${WMO_TEXT[w.today.code] || 'Not reported'}, ${w.today.rainChance}% chance of rain${w.today.rain ? `, ${w.today.rain} mm` : ''}`);
      if (w.psi) lines.push(`  PSI ${w.psi.min} to ${w.psi.max}, ${psiBand(w.psi.max)}  ${dim(Object.entries(w.psi.regions || {}).map(([r, v]) => `${r} ${v}`).join(' · '))}`);
      if (w.pm25) lines.push(`  PM2.5 ${w.pm25.min} to ${w.pm25.max} µg/m³  ${dim(Object.entries(w.pm25.regions || {}).map(([r, v]) => `${r} ${v}`).join(' · '))}`);
      const next = (w.hours || []).filter((h) => h.time >= (w.now?.time || '').slice(0, 13)).slice(0, 6);
      if (next.length) lines.push(dim(`  Next hours: ${next.map((h) => `${h.time.slice(11, 16)} ${Math.round(h.temp)}° ${h.pop}%`).join(' · ')}`));
      out(...lines);
    }

    // ---------- calendar ----------

    // A private iCal link in what's saved, read through the site's /api/calendar as the web app
    // reads it; or the host's own calendar (the web app's, which may also be a file or the
    // phone's).
    const calendar = host.calendar || {
      linked: () => !!config().calendar?.url,
      set(url) { config().calendar = { url }; saveConfig(); },
      rm() { config().calendar = null; saveConfig(); },
      async events() {
        const s = host.scripts();
        const url = config().calendar.url.replace(/^webcals?:\/\//i, 'https://');
        const ics = await get('/api/calendar', { method: 'POST', body: { url }, text: true, timeout: 30000 });
        return s.Calendar.upcoming(s.Calendar.parseIcs(ics));
      },
    };

    async function calendarCommand(args, opts) {
      const c = config();
      const [op, ...rest] = args;
      if (op === 'set') {
        const url = rest[0];
        if (!/^(https|webcals?):\/\/\S+$/i.test(url || '')) throw new Fail('sgbus calendar set <your calendar\'s private iCal link>');
        await calendar.set(url);
        return out('Calendar linked. sgbus calendar lists your events with a location.');
      }
      if (op === 'rm') {
        await calendar.rm();
        return out('Calendar unlinked.');
      }
      if (!calendar.linked()) throw new Fail('No calendar linked: sgbus calendar set <private iCal link>. Google calls it "Secret address in iCal format".');
      const events = await calendar.events();
      const W = host.scripts().When;
      if (op === 'nav') {
        const ev = events[Number(rest[0]) - 1];
        if (!ev) throw new Fail(`There's no event ${rest[0] ?? ''}. sgbus calendar lists them.`);
        const postal = ev.location.match(/\b\d{6}\b/)?.[0];
        const to = postal || ev.location;
        const from = opts.from || (c.places.home ? 'home' : null);
        if (!from) throw new Fail('Where from? --from <place>, or set Home: sgbus place set home <address>.');
        note(dim(`${ev.title}, ${W.clockDay(ev.start)}`));
        // Arrive by its start when that's a time Navigate plans for; otherwise leave now.
        const at = W.msToAt(ev.start);
        const timed = !ev.allDay && !W.problem({ mode: 'arrive', at });
        return navPlan(from, to, { ...opts, ...(timed && { arrive: at.slice(11), day: at.slice(0, 10) }) });
      }
      if (opts.json) return out(JSON.stringify(events, null, 2));
      if (!events.length) return out(dim('No events with a location in the next two weeks.'));
      // An event picked: the way there.
      offer(events.map((ev, i) => ({ label: `The way to ${ev.title}`, words: ['calendar', 'nav', String(i + 1), ...(opts.from ? ['--from', String(opts.from)] : [])] })));
      out(...events.map((ev, i) => `${numbered(i, events.length)} ${pad(ev.allDay ? 'all day' : W.clockDay(ev.start), 18)} ${bold(ev.title)} ${dim(`@ ${ev.location}`)}`), dim('sgbus calendar nav N for the way there.'));
    }

    // ---------- settings ----------

    function settingsCommand(args) {
      const c = config();
      const [field, value] = args;
      const show = () => out(
        `  pin.stop    ${pad(c.settings.pinStop, 9)}${dim('favourite stops, top or bottom of lists')}`,
        `  pin.bus     ${pad(c.settings.pinBus, 9)}${dim("favourite buses, top or bottom of a stop's timings")}`,
        `  restricted  ${pad(c.settings.restricted ? 'on' : 'off', 9)}${dim("on if you have a pass: Changi Airport's cargo area and MINDEF's stops")}`,
        `  customs     ${pad(c.settings.customs === 'auto' ? 'auto' : `${c.settings.customs} min`, 9)}${dim('immigration across the Causeway: auto by the time of day, or 15, 30, 45, 60')}`,
        `  sort        ${pad(c.settings.sort, 9)}${dim("how nav sorts its ways: best (walking counts 1.5), fastest, walk, changes")}`,
        `  fare        ${pad(c.settings.fare, 9)}${dim("nav's fares: adult, student, senior (or PwD), workfare")}`,
        `  buses       ${pad(c.settings.buses.join(',') || 'none', 9)}${dim('buses you would rather take: nav tags them Your bus, first in Best')}`,
        dim(`Kept in ${host.savedIn}. Privacy policy: sgbus privacy`),
      );
      if (!field) return show();
      if (field === 'customs') {
        if (!['auto', '15', '30', '45', '60'].includes(value)) throw new Fail('sgbus settings customs auto|15|30|45|60');
        c.settings.customs = value;
        saveConfig();
        return show();
      }
      const Ways = host.scripts().Ways;
      if (field === 'sort') {
        if (!Ways.SORTS.includes(value)) throw new Fail(`sgbus settings sort ${Ways.SORTS.join('|')}`);
        c.settings.sort = value;
      } else if (field === 'fare') {
        if (!Ways.FARE_TYPES.includes(value)) throw new Fail(`sgbus settings fare ${Ways.FARE_TYPES.join('|')}`);
        c.settings.fare = value;
      } else if (field === 'buses') {
        c.settings.buses = value === 'none' ? [] : Ways.parseBuses(args.slice(1).join(' '));
      } else if (field === 'pin.stop' || field === 'pin.bus') {
        if (!['top', 'bottom'].includes(value)) throw new Fail(`sgbus settings ${field} top|bottom`);
        c.settings[field === 'pin.stop' ? 'pinStop' : 'pinBus'] = value;
      } else if (field === 'restricted') {
        if (!['on', 'off'].includes(value)) throw new Fail('sgbus settings restricted on|off');
        c.settings.restricted = value === 'on';
      } else throw new Fail(`There's no setting ${field}.`);
      saveConfig();
      show();
    }

    // ---------- reading the command line ----------

    const VALUE_FLAGS = new Set(['leave', 'arrive', 'day', 'days', 'buses', 'stop', 'time', 'dir', 'from', 'way', 'show', 'via', 'sort']);
    const SWITCHES = new Set(['watch', 'details', 'json', 'help', 'version', 'save', 'all', 'notify']);
    const SHORT = { w: 'watch', d: 'details', j: 'json', h: 'help', v: 'version' };

    function parseArgs(argv) {
      const args = [];
      const opts = {};
      for (let i = 0; i < argv.length; i++) {
        const a = argv[i];
        if (a === '--') { args.push(...argv.slice(i + 1)); break; }
        const long = a.match(/^--([a-z-]+)(?:=(.*))?$/);
        const short = a.match(/^-([a-z])$/);
        if (!long && !short) { args.push(a); continue; }
        const name = long ? long[1] : SHORT[short[1]];
        if (!name || !(VALUE_FLAGS.has(name) || SWITCHES.has(name))) throw new Fail(`Unknown option ${a}. See sgbus help.`);
        if (long?.[2] != null) opts[name] = long[2];
        else if (VALUE_FLAGS.has(name)) {
          if (argv[i + 1] == null) throw new Fail(`--${name} wants a value.`);
          opts[name] = argv[++i];
        } else if (name === 'watch' && /^\d+$/.test(argv[i + 1] || '')) opts.watch = argv[++i];
        else opts[name] = true;
      }
      return { args, opts };
    }

    // ---------- help ----------

    const PRIVACY = 'https://sgbus.uwuapps.org/privacy';
    const HELP_TITLE = `sgbus ${VERSION}: Singapore's live bus timings in the terminal, from ${SITE.replace(/^https?:\/\//, '')}`;
    const HELP_PROMPT = `
  sgbus                           on its own, a prompt of its own: type each command without
                                  "sgbus" (84009, nav home work, favs), and exit to leave`;
    // Each line, with what it needs: "linux" only on the command line, "routines" only where
    // routines can be set.
    const HELP_LINES = [
      'Timings and search',
      "  sgbus <stop> [buses]            a stop's timings: sgbus 84009, sgbus 84009 174,175, sgbus 84009 '22*'",
      '    -w, --watch [seconds]         keep them on screen, refreshed (every 30s)',
      '    -d, --details                 operator, decks, first and last bus',
      "  sgbus <name, road or station>   find stops: sgbus bedok int, sgbus 'Bedok MRT'",
      '  sgbus <postal code>             the stops nearest an address: sgbus 519599',
      '  sgbus near <postal | lat,lng>   the same, or from a point',
      '  sgbus trains <station>          the next trains, how crowded, lifts out: sgbus trains tampines',
      "  sgbus bus <bus> [--dir 2] [--from <stop>]   a bus's route; just sgbus 22 works too",
      '',
      'Getting somewhere',
      '  sgbus route <start> <end>       by bus only, stop to stop (the route planner)',
      '    --show N                      journey N step by step, with live timings',
      '  sgbus nav <from> <to>           by bus and train, from anywhere to anywhere (Navigate)',
      '    --way N                       way N step by step (the first, unless picked)',
      '    --sort best|fastest|walk|changes   as Navigate sorts (best: walking counts 1.5, your buses first)',
      '    --via <place>                 by way of a stop on the way, kept with --save too',
      '  Either takes --leave 08:30 or --arrive 6pm, with --day tomorrow, a weekday or a date,',
      '  and --save to keep it. Ends can be stops, places, postal codes, stations, lat,lng or',
      '  plus codes, and your places by name: sgbus nav home work.',
      '',
      'Saved',
      "  sgbus favs [-w]                 every favourite stop's timings",
      '  sgbus fav add|rm <stop>...      favourite stops; sgbus fav bus add|rm <bus>... for buses',
      '  sgbus fav                       everything saved',
      '  sgbus routes [N | rm N]         saved routes: list, plan one, or remove it; sgbus navs the same',
      '  sgbus places                    Home, Work and your own',
      '  sgbus place set <name> <where>  sgbus place set home 519599; sgbus place rm <name>',
      '  sgbus place buses <name> <bus>  the buses you like to take there: sgbus place buses home 228',
      '  sgbus place stops <name> [stop] the stops you like to use there, or none: sgbus place stops home',
      ['  sgbus routine add <stop> <HH:MM> [--days weekdays|weekends|daily|mon,wed] [--buses 14,60,22*]', 'routines'],
      ['  sgbus routines                  list them; sgbus routine edit N [--time --days --buses --stop],', 'routines'],
      ['                                  sgbus routine rm N', 'routines'],
      ['  sgbus routine run [--notify]    send the ones due now (the routines\' timer or scheduled task does this)', 'linux'],
      '',
      'Around Singapore',
      '  sgbus alerts [--all]            train disruptions, bus diversions, station lifts out and traffic incidents',
      "  sgbus weather                   today's weather, PSI and PM2.5",
      '  sgbus calendar                  your events with a location, the next two weeks',
      '  sgbus calendar set <iCal link>  link your calendar; calendar rm unlinks it',
      '  sgbus calendar nav N [--from <place>]   the way to event N, arriving by its start',
      '',
      '  sgbus settings [pin.stop|pin.bus top|bottom | restricted on|off | customs auto|15|30|45|60]',
      '  sgbus settings [sort best|fastest|walk|changes | fare adult|student|senior|workfare | buses <bus ...>|none]',
      '  sgbus privacy                   the privacy policy, what\'s kept about you and how to delete it',
      ['  sgbus update                    get the newest version', 'linux'],
      '  sgbus pick N                    one from the last list; right after a list, just its number',
      '  --json                          the data rather than the text, for scripts',
      '',
      `Saved in ${host.savedIn}. Also on Telegram: ${BOT}. Guide: guide.sgbus.uwuapps.org`,
    ];
    const HELP_BODY = HELP_LINES
      .filter((l) => !Array.isArray(l) || (l[1] === 'linux' ? host.linux : !host.routinesNote))
      .map((l) => (Array.isArray(l) ? l[0] : l))
      .join('\n');
    const HELP = `${HELP_TITLE}\n${host.linux ? `${HELP_PROMPT}\n` : ''}\n${HELP_BODY}`;

    // The same at the prompt, with "sgbus" left out of each command and the columns kept.
    function promptHelp() {
      const drop = (s) => s.replace(/\bsgbus (?=[a-z<'\d[])/g, '');
      const body = HELP_BODY.split('\n').map((l) => {
        const m = l.match(/^  sgbus (\S.*?)( {2,})(.*)$/);
        return m ? `  ${m[1]}${m[2]}      ${drop(m[3])}` : drop(l);
      });
      return `${HELP_TITLE}\n\n${body.join('\n')}`;
    }

    // What a prompt opens with.
    const intro = () => [
      `${bold('sgbus')} ${VERSION}  Singapore's live bus timings.`,
      dim('Type a stop (84009), a stop\'s name, a bus, or a command, without "sgbus": favs, nav home work, alerts.'),
      dim('help lists them all, Tab finishes a word, exit leaves.'),
    ].map(ansi);

    // ---------- one command ----------

    // One command, as its words: from the command line, or a line typed at a prompt.
    async function run(argv) {
      if (host.reload) configCache = null;
      // The list the command before showed, for a bare number to pick from; this one's own, if
      // it shows one, is offered afresh.
      const shown = fresh;
      fresh = null;
      const { args, opts } = parseArgs(argv);
      const [cmd, ...rest] = args;
      if (shown && args.length === 1 && /^\d{1,3}$/.test(cmd) && !Object.keys(opts).length) {
        const n = Number(cmd);
        if (n >= 1 && n <= shown.length) return run(shown[n - 1].words);
      }
      if (opts.version || cmd === 'version') return out(`sgbus ${VERSION}`);
      if (!cmd || opts.help || cmd === 'help') return out(HELP);
      switch (cmd) {
        case 'stop': {
          const code = await resolveStop(rest[0] || '', 'Stop');
          return showStop(code, busFilter(rest.slice(1).join(',')), opts);
        }
        case 'search': case 'find': {
          const { stops: found, note: extra, fixed } = await matchStops(rest.join(' '));
          if (fixed && opts.json) note(dim(extra));
          if (opts.json) return out(JSON.stringify(found, null, 2));
          if (!found.length) throw new Fail('No bus stops matched that. Try a stop code, part of its name or road, a station, or a postal code.');
          return out(...stopListLines(extra || 'Bus stops', found));
        }
        case 'near': {
          await stops();
          const t = rest.join(' ');
          const ll = t.match(LATLNG_RE);
          const p = ll ? { lat: Number(ll[1]), lng: Number(ll[2]), address: t } : /^\d{6}$/.test(t) ? await postalPlace(t) : null;
          if (!p) throw new Fail('sgbus near <postal code | lat,lng>');
          const near = nearestStops(p.lat, p.lng);
          if (opts.json) return out(JSON.stringify(near, null, 2));
          return out(...stopListLines(`Bus stops near ${p.address}`, near));
        }
        case 'bus': return showBus(rest[0] || '', opts);
        case 'trains': case 'train': return trains(rest, opts);
        case 'route': case 'routeplan':
          if (rest.length < 2) throw new Fail('sgbus route <start> <end>');
          return routePlan(rest[0], rest.slice(1).join(' '), opts);
        case 'nav': case 'navigate':
          if (rest.length < 2) throw new Fail('sgbus nav <from> <to>: quote an end with spaces, sgbus nav "Bedok Mall" home');
          return navPlan(rest[0], rest.slice(1).join(' '), opts);
        case 'favs': return favsTimings(opts);
        case 'fav': return favCommand(rest);
        case 'routes': return savedCommand('routes', rest, opts);
        case 'navs': return savedCommand('navs', rest, opts);
        case 'places': return placeCommand([]);
        case 'place': return placeCommand(rest);
        case 'routines': return routineCommand([], opts);
        case 'routine': return routineCommand(rest, opts);
        case 'alerts': return alerts(opts);
        case 'weather': return weather(opts);
        case 'calendar': return calendarCommand(rest, opts);
        case 'settings': return settingsCommand(rest);
        // The privacy policy (main-site/privacy.html), as Settings' Help and extras links it.
        case 'privacy': return out(`${bold("SG Bus Timings' privacy policy")}: ${PRIVACY}`, dim('What it keeps about you, where, and how to have it deleted.'));
        case 'pick': {
          const list = shown || last || keptPicks();
          if (!list?.length) throw new Fail('Nothing to pick from yet: show a list first, such as sgbus bedok int.');
          const n = Number(rest[0]);
          if (!Number.isInteger(n) || n < 1 || n > list.length) throw new Fail(`sgbus pick <1 to ${list.length}>: one from the last list.`);
          return run(list[n - 1].words);
        }
        case 'update':
          if (!host.update) throw new Fail('The web app updates itself: when there\'s a new version, a bar at the bottom offers it.');
          return host.update();
        default: break;
      }
      // As the bot reads a message: a stop's code (and buses), a postal code, a bus, or a search.
      const text = args.join(' ').trim();
      const stop = text.match(/^(\d{5})(?:[\s,]+(.+))?$/);
      if (stop) {
        await stops();
        if (!stopsIndex[stop[1]]) throw new Fail(`There's no bus stop ${stop[1]}.`);
        const filter = stop[2] ? busFilter(stop[2]) : null;
        if (stop[2] && !filter) throw new Fail(`"${stop[2]}" isn't a list of buses: 174, or 174,175, or 22*.`);
        return showStop(stop[1], filter, opts);
      }
      if (/^\d{6}$/.test(text)) return run(['near', text, ...Object.entries(opts).map(([k, v]) => (v === true ? `--${k}` : `--${k}=${v}`))]);
      if (/^[0-9A-Za-z]{1,4}$/.test(text)) {
        const net = await network().catch(() => null);
        if (net?.BusNet.spelled(text)) return showBus(text, opts);
      }
      const { stops: found, note: extra, fixed } = await matchStops(text);
      if (!found.length) throw new Fail('No bus stops matched that. Try a stop code, part of its name or road, a station, a postal code or a bus. sgbus help lists the rest.');
      // A guess says so, where no list will.
      if (fixed && (found.length === 1 || opts.json)) note(dim(extra));
      if (found.length === 1) return showStop(found[0].code, null, opts);
      if (opts.json) return out(JSON.stringify(found, null, 2));
      out(...stopListLines(extra || 'Did you mean', found));
    }

    // Words as they'd be typed, quoted where they have spaces: what a pick runs, echoed.
    const commandText = (words) => words.map((w) => (/[\s'"]/.test(w) ? `"${w.replace(/"/g, "'")}"` : w)).join(' ');

    function report(e) {
      if (e instanceof Fail) note(red(e.message));
      else note(red(`Something went wrong: ${e.stack || e}`));
    }

    // ---------- the prompt ----------

    // What Tab finishes, at either prompt: a command, home, work or one of your places.
    const COMMANDS = ['stop', 'search', 'near', 'bus', 'route', 'nav', 'favs', 'fav', 'routes', 'navs', 'places', 'place',
      'routines', 'routine', 'alerts', 'weather', 'calendar', 'settings', 'privacy', 'pick', ...(host.linux ? ['update'] : []), 'help', 'clear', 'exit'];
    function complete(line) {
      if (host.reload) configCache = null;
      const word = line.split(/\s+/).pop().toLowerCase();
      const { places } = config();
      const all = [...COMMANDS, 'home', 'work', ...places.others.map((p) => p.name.toLowerCase())];
      return [[...new Set(all)].filter((w) => w && w.startsWith(word)), word];
    }

    // Whether a line typed at a prompt goes in its history: not one with your calendar's private
    // link, which is a password in all but name.
    const remembered = (line) => !/^\s*(sgbus\s+)?calendar\s+set\b/i.test(line);

    return {
      Fail, run, report, complete, wordsOf, intro, promptHelp, HELP, offered, commandText,
      get, config, stopTimings, visible, ansi, plain, remembered, bold, dim, red, green,
      stopWatching: () => stopWatching?.(),
      watching: () => !!stopWatching,
    };
  }

  globalThis.SgbusCore = { create, wordsOf };
})();
