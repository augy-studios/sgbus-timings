// What was probably meant, for a search that found nothing: "bedko" for Bedok, "tampnies st 81" for
// Tampines St 81, "angmokio" for Ang Mo Kio (docs/search-typos-spec.md). The words are those in the
// stops' names and roads and the stations' names, without any with a number in them, and the long and
// short forms LTA's names swap (js/contractions.js). Nothing's stored: it's all made from the stop
// list, the first time it's needed. Chinese is by its sound instead (js/station-search.js).
//
//   const words = Spelling.vocab(stops, stations);        // stops: [{ name, road }]
//   Spelling.fix('bedko', words, (text) => finds(text));  // 'Bedok', or '' if nothing's found
//   Spelling.guess('bedko', words);                       // the likeliest, whether or not it's found
//
// In step with the app's lib/data/spelling.dart and the bot's spelling.py.
// Plain script: this project does not use ES modules, so it goes on the global object, which is window
// in the browser and in the CLI's sandbox. /api/places imports it as it is.
(function () {
  // How many of the likeliest are tried, and how many are kept for one word.
  const TRIES = 8;
  const PER_WORD = 5;
  // A search longer than this is an address or a sentence, not a stop's name.
  const MAX_WORDS = 8;
  const MAX_LENGTH = 100;
  // Half a step: a word cut short, still being typed, or its space left out or put in.
  const HALF = 0.5;

  // How many letters may be wrong in a word this long: none in a short one.
  const allowed = (length) => (length < 4 ? 0 : length < 8 ? 1 : 2);

  const letters = (s) => s.toLowerCase().replace(/['\u2019.]/g, '');
  const LETTERS_ONLY = /^[a-z]+$/;

  // The letters added, left out, changed or swapped with the next to turn `a` into `b`: `whole`
  // into all of it, `start` into the nearest start of it.
  function distance(a, b) {
    let before = null;
    let last = Array.from({ length: b.length + 1 }, (_, j) => j);
    for (let i = 1; i <= a.length; i++) {
      const row = [i];
      for (let j = 1; j <= b.length; j++) {
        let d = Math.min(last[j] + 1, row[j - 1] + 1, last[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d = Math.min(d, before[j - 2] + 1);
        row.push(d);
      }
      before = last;
      last = row;
    }
    return { whole: last[b.length], start: Math.min(...last) };
  }

  const made = new WeakMap(); // the stop list -> its words

  // { words: Map(letters -> { text, n }), names: Map(letters, no spaces -> { text, n }), forms:
  // Map(letters -> text) }: `text` as it's first spelled, and `n` how often it's there. Kept for as long as the list is.
  function vocab(stops, stations) {
    const have = made.get(stops);
    if (have && have.stations === stations) return have;
    const words = new Map();
    const add = (map, key, text) => {
      if (!LETTERS_ONLY.test(key) || key.length < 3) return;
      const w = map.get(key);
      if (w) w.n++;
      else map.set(key, { text, n: 1 });
    };
    const addAll = (text) => {
      for (const w of String(text || '').split(/[^A-Za-z0-9'\u2019]+/)) if (w) add(words, letters(w), w);
    };
    const names = new Map();
    for (const s of stops) { addAll(s.name); addAll(s.road); }
    for (const s of stations || []) {
      for (const name of [s.name, s.ms]) {
        if (!name) continue;
        addAll(name);
        add(names, letters(name).replace(/[^a-z0-9]/g, ''), name.trim());
      }
    }
    const forms = new Map([['mrt', 'MRT'], ['lrt', 'LRT']]); // capitals for the short ones: St, Rd
    // Bukit is Bt in LTA's names: its long form is a word too, as common as the commonest of its forms.
    for (const group of globalThis.Contractions.GROUPS) {
      for (const f of group) forms.set(letters(f), f);
      const n = Math.max(...group.map((f) => words.get(letters(f))?.n || 0));
      if (!n) continue;
      for (const f of group) {
        const key = letters(f);
        if (LETTERS_ONLY.test(key) && key.length >= 3 && !words.has(key)) words.set(key, { text: f, n });
      }
    }
    const v = { stations, words, names, forms };
    made.set(stops, v);
    return v;
  }

  // Whether a word starts as another does, or with its first two letters swapped or its first left
  // out. People rarely get the first letter wrong, and "hawker" isn't Baker.
  const startsAlike = (a, b) => a[0] === b[0] || (a[0] === b[1] && (a[1] === b[0] || a[1] === b[2]));

  // The nearest of `map` to a word: [{ text, cost, n, same }], the likeliest first. `start` counts a
  // match with the start of a longer word too. Never a word of three letters: too many are near one.
  function nearest(map, word, start) {
    const most = allowed(word.length);
    if (!most) return [];
    const out = [];
    for (const [key, w] of map) {
      if (key.length < 4 || !startsAlike(word, key)) continue;
      if (key.length < word.length - most || (!start && key.length > word.length + most)) continue;
      const d = distance(word, key);
      const cost = start && key.length > word.length ? Math.min(d.whole, d.start + HALF) : d.whole;
      if (cost <= most) out.push({ text: w.text, key, cost, n: w.n, same: key[0] === word[0] ? 0 : 1 });
    }
    return out.sort((a, b) => a.cost - b.cost || a.same - b.same || b.n - a.n || (a.key < b.key ? -1 : 1)).slice(0, PER_WORD);
  }

  // Whether a word's spelled right: one of the words, or, for the one still being typed, the start of one.
  function known(words, key, last) {
    if (words.has(key)) return true;
    if (last) for (const w of words.keys()) if (w.startsWith(key)) return true;
    return false;
  }

  // What each word could be: [[{ text, cost }]], a word as typed (but in the names' own capitals)
  // where it's right, short, or has a number in it, or nothing is near.
  function choices(v, typed) {
    return typed.map((t, i) => {
      const key = letters(t);
      const last = i === typed.length - 1;
      const asTyped = [{ text: v.words.get(key)?.text || v.forms.get(key) || t, cost: 0 }];
      if (!LETTERS_ONLY.test(key) || known(v.words, key, last)) return asTyped;
      const near = nearest(v.words, key, last);
      return near.length ? near : asTyped;
    });
  }

  // Every way of picking one from each, as { text, cost }.
  function combine(lists, extra) {
    let out = [{ text: '', cost: extra }];
    for (const list of lists) {
      out = out.flatMap((o) => list.map((c) => ({ text: o.text ? `${o.text} ${c.text}` : c.text, cost: o.cost + c.cost })));
      // Never more than are worth looking at, however many words.
      if (out.length > 200) out = out.sort((a, b) => a.cost - b.cost).slice(0, 200);
    }
    return out;
  }

  const KIND = /\s+((?:(?:mrt|lrt)(?:\s+(?:station|stn))?|station|stn)\.?)$/i;

  // The likeliest searches, the nearest first, never the one typed.
  function likely(query, v) {
    const q = query.trim().replace(/\s+/g, ' ');
    const typed = q.split(' ');
    if (!q || q.length > MAX_LENGTH || typed.length > MAX_WORDS || !/[a-z]/i.test(q) || /[^\x00-\x7f\u2019]/.test(q)) return [];
    // Word by word. `tie` settles two as near: a station's name of as many words, then word by word,
    // then a station's name that puts words together, or drops one.
    const out = combine(choices(v, typed), 0);
    // A whole station name, its spaces wherever they were put ("angmokio", "dhobi gaut mrt").
    const kind = q.match(KIND);
    const name = letters(kind ? q.slice(0, kind.index) : q).replace(/[\s-]+/g, '');
    if (LETTERS_ONLY.test(name)) {
      for (const n of nearest(v.names, name, !kind)) out.push({ text: n.text + (kind ? ` ${kind[1].replace(/mrt|lrt/i, (k) => k.toUpperCase())}` : ''), cost: n.cost, tie: n.text.split(/\s+/).length + (kind ? kind[1].split(' ').length : 0) === typed.length ? 0 : 2 });
    }
    // Two words that are one ("wood lands"), and one that's two ("bedokint").
    typed.forEach((t, i) => {
      const next = typed[i + 1];
      const joined = next && letters(t) + letters(next);
      if (joined && v.words.has(joined)) {
        out.push(...combine(choices(v, [...typed.slice(0, i), v.words.get(joined).text, ...typed.slice(i + 2)]), HALF));
      }
      const key = letters(t);
      if (!LETTERS_ONLY.test(key) || v.words.has(key)) return;
      for (let at = 3; at <= key.length - 3; at++) {
        const [a, b] = [v.words.get(key.slice(0, at)), v.words.get(key.slice(at))];
        if (a && b) out.push(...combine(choices(v, [...typed.slice(0, i), a.text, b.text, ...typed.slice(i + 1)]), HALF));
      }
    });
    const seen = new Set([q.toLowerCase()]);
    return out
      .map((o, i) => [o, i]).sort((a, b) => a[0].cost - b[0].cost || (a[0].tie ?? 1) - (b[0].tie ?? 1) || a[1] - b[1]).map(([o]) => o.text)
      .filter((t) => !seen.has(t.toLowerCase()) && seen.add(t.toLowerCase()))
      .slice(0, TRIES);
  }

  // The likeliest that `finds` says something is found for, or ''.
  const fix = (query, v, finds) => likely(query, v).find((t) => finds(t)) || '';
  const guess = (query, v) => likely(query, v)[0] || '';

  globalThis.Spelling = { vocab, fix, guess, likely, distance };
})();
