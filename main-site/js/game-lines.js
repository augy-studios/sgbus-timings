// Line order, the mini game (docs/mini-games-spec.md; from the MRT Navigator game, mrtroute-game): a
// quiz about the order of stations along an MRT line. Eight questions a round, four answers, one tap
// (or the keys 1 to 4). Every question is made from the station data (data/rail.json, through
// ctx.rail()) on the six MRT lines, so no round is the same:
//   next      "Towards Jurong East, which station comes right
//             after Bishan?"
//   before    the same, "right before"
//   between   "Which station is between Botanic Gardens and Farrer Road on the Circle Line?"
//   not on    "Which of these is NOT on the Downtown Line?"
//   which     "Which line is Bras Basah on?"
// The wrong answers get closer to the right one as the round goes (the original's three tiers, with
// no choice of them): the first three questions are easy (the wrong answers from other lines), the
// next three medium (the same line, far from the right one), the last two hard (the same line, two
// to four stops from it). Points are the original's, a right answer being worth 100, 200 or 300 by
// its tier, so a perfect round is 1,500. A wrong answer is worth nothing and loses nothing; the right
// one shows for a moment either way, then the next question comes. The round ends after the eighth.
// There's no clock and no Pause. Each line's badge is in its own colour (as the map's).
// The look follows the original's js/game.js and css/style.css, flat: a segmented progress bar on top
// (right in ok, wrong in error, now in brand), a line chip, the question as plain text, four answers
// on the surface with a 1px edge and a numbered key, the right one tinted ok with a check and a wrong
// pick tinted error with a cross, the rest dimmed, and the result in words beneath (ok, or warn).
// In step with the app's features/games/game_lines.dart.
(function () {
  const QUESTIONS = 8;
  const POINTS = [100, 100, 100, 200, 200, 200, 300, 300];
  const LINES = ['NS', 'EW', 'NE', 'CC', 'DT', 'TE'];
  const SHOW_MS = 1300;
  const SHOW_REDUCED_MS = 900;

  const num = (c) => Number(String(c).replace(/^\D+/, ''));
  const pre = (c) => String(c).replace(/\d+$/, '');

  // The six MRT lines as chains of station numbers (rail.json's `stations` indexes), the stations
  // that are on them, and every station's neighbours.
  function model(rail) {
    const lines = [];
    const on = new Map(); // station -> Set of line codes
    const adj = new Map(); // station -> Set of stations
    const link = (a, b) => {
      if (!adj.has(a)) adj.set(a, new Set());
      if (!adj.has(b)) adj.set(b, new Set());
      adj.get(a).add(b);
      adj.get(b).add(a);
    };
    for (const code of LINES) {
      const l = rail.lines.find((x) => x.code === code);
      if (!l) continue;
      const p = pre(l.codes[0]);
      const chain = l.codes
        .map((c, i) => ({ c, s: l.stops[i] }))
        .filter((x) => pre(x.c) === p)
        .sort((a, b) => num(a.c) - num(b.c))
        .map((x) => x.s);
      lines.push({ code, name: l.name, colour: l.color, chain });
      chain.forEach((s, i) => {
        if (!on.has(s)) on.set(s, new Set());
        on.get(s).add(code);
        if (i) link(chain[i - 1], s);
      });
    }
    return { names: rail.stations.map((s) => String(s.name).trim()), lines, on, adj, pool: [...on.keys()] };
  }

  const shuffle = (rand, a) => {
    const o = [...a];
    for (let i = o.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [o[i], o[j]] = [o[j], o[i]];
    }
    return o;
  };
  const pick = (rand, a) => a[Math.floor(rand() * a.length)];

  // Three wrong stations from the pools, the first pool first, none of them in `skip` or alike in
  // name. null if there aren't three.
  function wrongStations(m, rand, pools, skip) {
    const taken = new Set(skip.map((s) => m.names[s]));
    const out = [];
    for (const pool of pools) {
      for (const s of shuffle(rand, [...new Set(pool)])) {
        if (out.length === 3) break;
        if (taken.has(m.names[s])) continue;
        taken.add(m.names[s]);
        out.push(s);
      }
    }
    return out.length === 3 ? out : null;
  }

  // Wrong answers by tier (0 easy, 1 medium, 2 hard), around position `at` of a line's chain.
  function pools(m, line, at, tier) {
    const chain = line.chain;
    const off = m.pool.filter((s) => !m.on.get(s).has(line.code));
    const away = (lo, hi) => chain.filter((_, i) => Math.abs(i - at) >= lo && Math.abs(i - at) <= hi);
    if (tier === 0) return [off, away(4, 99)];
    if (tier === 1) return [away(4, 99), away(3, 3), off];
    return [away(2, 4), away(5, 99), off];
  }

  function make(m, rand, tier, template) {
    const options = (answers, right) => {
      const all = shuffle(rand, [right, ...answers]);
      return { options: all, answer: all.indexOf(right) };
    };
    if (template === 'next' || template === 'before' || template === 'between') {
      const line = pick(rand, m.lines);
      const chain = line.chain, n = chain.length;
      if (template === 'between') {
        const i = 1 + Math.floor(rand() * (n - 2));
        const a = chain[i - 1], c = chain[i + 1], mid = chain[i];
        // The only station next to both.
        const both = [...m.adj.get(a)].filter((s) => m.adj.get(c).has(s));
        if (both.length !== 1) return null;
        const wrong = wrongStations(m, rand, pools(m, line, i, tier), [a, mid, c]);
        if (!wrong) return null;
        return { template, line: line.code, args: { a: m.names[a], c: m.names[c], line: line.name }, ...options(wrong.map((s) => m.names[s]), m.names[mid]), right: m.names[mid] };
      }
      const toLast = rand() < 0.5;
      const i = Math.floor(rand() * n);
      // The way the train goes: the answer is a step on from i (next) or back (before).
      const step = (template === 'next') === toLast ? 1 : -1;
      const j = i + step;
      if (j < 0 || j >= n) return null;
      const wrong = wrongStations(m, rand, pools(m, line, j, tier), [chain[i], chain[j]]);
      if (!wrong) return null;
      const end = toLast ? chain[n - 1] : chain[0];
      if (chain[i] === end) return null;
      return { template, line: line.code, args: { here: m.names[chain[i]], end: m.names[end], line: line.name }, ...options(wrong.map((s) => m.names[s]), m.names[chain[j]]), right: m.names[chain[j]] };
    }
    if (template === 'noton') {
      const line = pick(rand, m.lines);
      const off = m.pool.filter((s) => !m.on.get(s).has(line.code));
      // Hard: the one that isn't, next to the line.
      const near = off.filter((s) => [...m.adj.get(s)].some((x) => m.on.get(x).has(line.code)));
      const answer = pick(rand, tier === 2 && near.length ? near : off);
      const wrong = wrongStations(m, rand, [line.chain], [answer]);
      if (!wrong) return null;
      return { template, line: line.code, args: { line: line.name }, ...options(wrong.map((s) => m.names[s]), m.names[answer]), right: m.names[answer] };
    }
    // which: a station on one line only.
    const singles = m.pool.filter((s) => m.on.get(s).size === 1);
    const s = pick(rand, singles);
    const code = [...m.on.get(s)][0];
    const line = m.lines.find((l) => l.code === code);
    const others = shuffle(rand, m.lines.filter((l) => l.code !== code)).slice(0, 3);
    return { template, line: null, args: { name: m.names[s] }, ...options(others.map((l) => l.name), line.name), right: line.name };
  }

  // A round's eight questions: no kind twice in a row, no station twice.
  function questions(m, rand) {
    const out = [];
    let last = null;
    const used = new Set();
    for (let k = 0; k < QUESTIONS; k++) {
      const tier = k < 3 ? 0 : k < 6 ? 1 : 2;
      let q = null;
      for (let tries = 0; tries < 200 && !q; tries++) {
        const kinds = ['next', 'before', 'between', 'noton', 'which'].filter((t) => t !== last);
        const t = pick(rand, kinds);
        const got = make(m, rand, tier, t);
        if (!got || used.has(`${got.template}:${got.right}:${JSON.stringify(got.args)}`)) continue;
        q = got;
      }
      if (!q) q = make(m, rand, tier, 'which');
      used.add(`${q.template}:${q.right}:${JSON.stringify(q.args)}`);
      last = q.template;
      q.points = POINTS[k];
      out.push(q);
    }
    return out;
  }

  // Black or white writing, whichever reads better on the line's colour.
  function inkOn(hex) {
    const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
    const n = parseInt(hex.slice(1), 16);
    const L = 0.2126 * f(n >> 16) + 0.7152 * f((n >> 8) & 255) + 0.0722 * f(n & 255);
    return (1.05) / (L + 0.05) >= (L + 0.05) / 0.05 ? '#ffffff' : '#000000';
  }

  const STYLE = `
.glq { position: absolute; inset: 0; display: flex; flex-direction: column; gap: 6px; padding: 10px 12px; box-sizing: border-box; color: var(--ink); touch-action: manipulation; }
.glq .glProg { flex: none; display: grid; grid-auto-flow: column; grid-auto-columns: 1fr; gap: 4px; margin: 0; padding: 0; list-style: none; }
.glq .glProg li { height: 6px; border-radius: 999px; background: var(--surface-strong); border: 1px solid color-mix(in srgb, var(--ink) 25%, transparent); transition: background 0.2s ease; }
.glq .glProg li.now { background: var(--brand-ink); border-color: var(--brand-ink); }
.glq .glProg li.right { background: var(--ok); border-color: var(--ok); }
.glq .glProg li.wrong { background: var(--error); border-color: var(--error); }
.glq .glTop { display: flex; align-items: center; gap: 8px; min-height: 24px; }
.glq .glBadge { flex: none; min-width: 34px; padding: 1px 10px; border-radius: 999px; font-weight: 700; font-size: 0.85rem; text-align: center; background: var(--surface-strong); color: var(--ink); border: 1px solid color-mix(in srgb, var(--ink) 25%, transparent); }
.glq .glLine { flex: 1; min-width: 0; font-size: 0.85rem; color: var(--muted-strong, var(--muted)); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.glq .glAsk { flex: 1 1 auto; display: flex; align-items: center; font-size: 1rem; line-height: 1.3; font-weight: 600; min-height: 0; overflow: auto; }
.glq .glGrid { flex: none; display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.glq .glOpt { display: flex; align-items: center; gap: 8px; min-height: 50px; padding: 6px 8px; border-radius: 14px; background: var(--surface-strong); border: 1px solid color-mix(in srgb, var(--ink) 25%, transparent); color: var(--ink); font: inherit; font-size: 0.92rem; text-align: left; cursor: pointer; box-sizing: border-box; transition: background 0.15s ease, border-color 0.15s ease, transform 0.15s ease; }
.glq .glOpt:hover:not(:disabled) { background: var(--brand-fill); color: var(--on-brand); transform: translateY(-1px); }
.glq .glOpt:disabled { cursor: default; }
.glq .glOpt:focus-visible { outline: 3px solid var(--game); outline-offset: 1px; }
.glq .glOpt .glKey { display: inline-flex; align-items: center; justify-content: center; flex: none; width: 22px; height: 22px; border-radius: 8px; border: 1px solid color-mix(in srgb, currentColor 40%, transparent); font-size: 0.78rem; }
.glq .glOpt .glName { flex: 1; min-width: 0; overflow-wrap: break-word; line-height: 1.15; }
.glq .glOpt .glMark { display: inline-flex; flex: none; }
.glq .glOpt .glMark:empty { display: none; }
.glq .glOpt .glMark svg { width: 20px; height: 20px; }
.glq .glOpt.right { background: color-mix(in srgb, var(--ok) 14%, var(--surface-strong)); border-color: var(--ok); color: var(--ink); transform: none; }
.glq .glOpt.right .glMark { color: var(--ok); }
.glq .glOpt.wrong { background: color-mix(in srgb, var(--error) 14%, var(--surface-strong)); border-color: var(--error); color: var(--ink); transform: none; }
.glq .glOpt.wrong .glMark { color: var(--error); }
.glq .glOpt.dim { color: var(--muted); }
.glq .glSay { flex: none; min-height: 1.3em; font-size: 0.95rem; color: var(--ink); }
.glq .glSay.right { color: var(--ok); }
.glq .glSay.miss { color: var(--warn); }
.glq.glRM .glOpt, .glq.glRM .glProg li { transition: none; }
.glq.glRM .glOpt:hover:not(:disabled) { transform: none; }
.glq.glWait { align-items: center; justify-content: center; text-align: center; color: var(--muted); }
`;

  MiniGames.define('lines', (ctx) => {
    const field = ctx.field;
    const style = document.createElement('style');
    style.textContent = STYLE;
    field.appendChild(style);
    const root = document.createElement('div');
    root.className = 'glq glWait';
    root.textContent = ctx.tr('games.lines.loading', 'Getting the stations…');
    field.appendChild(root);

    let dead = false, over = false, locked = true, timer = 0;
    let qs = [], at = 0, score = 0, marks = [], model_ = null;

    const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

    function ask() {
      const q = qs[at];
      ctx.stat(ctx.tr('games.lines.stat', '{n} of {total}', { n: at + 1, total: QUESTIONS }));
      root.className = ctx.reduced ? 'glq glRM' : 'glq';
      root.textContent = '';
      const top = el('div', 'glTop');
      const line = q.line && model_.lines.find((l) => l.code === q.line);
      const badge = el('span', 'glBadge', line ? line.code : '?');
      if (line) { badge.style.background = line.colour; badge.style.color = inkOn(line.colour); badge.style.borderColor = line.colour; }
      const name = el('span', 'glLine', line ? line.name : '');
      const prog = el('ul', 'glProg');
      for (let i = 0; i < QUESTIONS; i++) prog.appendChild(el('li', marks[i] || (i === at ? 'now' : '')));
      prog.setAttribute('aria-hidden', 'true');
      top.append(badge, name);
      // Each a whole call, so scripts/i18n-check.mjs finds its words.
      const a = q.args;
      const text = {
        next: () => ctx.tr('games.lines.q.next', 'Towards {end}, which station comes right after {here}?', a),
        before: () => ctx.tr('games.lines.q.before', 'Towards {end}, which station comes right before {here}?', a),
        between: () => ctx.tr('games.lines.q.between', 'Which station is between {a} and {c} on the {line}?', a),
        noton: () => ctx.tr('games.lines.q.notOn', 'Which of these is NOT on the {line}?', a),
        which: () => ctx.tr('games.lines.q.which', 'Which line is {name} on?', a),
      }[q.template];
      const ask_ = el('div', 'glAsk', text());
      ask_.setAttribute('role', 'heading');
      ask_.setAttribute('aria-level', '3');
      const grid = el('div', 'glGrid');
      q.options.forEach((o, i) => {
        const b = el('button', 'glOpt');
        b.type = 'button';
        b.dataset.i = String(i);
        b.append(el('span', 'glKey', String(i + 1)), el('span', 'glName', o), el('span', 'glMark'));
        b.addEventListener('click', () => answer(i));
        grid.appendChild(b);
      });
      const say = el('div', 'glSay');
      say.setAttribute('role', 'status');
      root.append(prog, top, ask_, grid, say);
      locked = false;
    }

    function answer(i) {
      if (locked || over || dead) return;
      locked = true;
      const q = qs[at];
      const good = i === q.answer;
      marks[at] = good ? 'right' : 'wrong';
      if (good) { score += q.points; ctx.score(score); }
      ctx.haptic(good ? 'tap' : 'hit');
      const btns = [...root.querySelectorAll('.glOpt')];
      const CHECK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>';
      const CROSS = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>';
      btns.forEach((b, k) => { b.disabled = true; if (k !== q.answer && k !== i) b.classList.add('dim'); });
      btns[q.answer].classList.add('right');
      btns[q.answer].querySelector('.glMark').innerHTML = CHECK;
      if (!good) {
        btns[i].classList.add('wrong');
        btns[i].querySelector('.glMark').innerHTML = CROSS;
      }
      root.querySelectorAll('.glProg li')[at].className = marks[at];
      const say = root.querySelector('.glSay');
      say.classList.add(good ? 'right' : 'miss');
      say.textContent = good
        ? ctx.tr('games.lines.right', 'Right! +{n}', { n: q.points })
        : ctx.tr('games.lines.wrong', 'Not quite. It was {name}.', { name: q.right });
      timer = setTimeout(() => {
        timer = 0;
        if (dead || over) return;
        at++;
        if (at >= QUESTIONS) { over = true; ctx.over(); } else ask();
      }, ctx.reduced ? SHOW_REDUCED_MS : SHOW_MS);
    }

    function onKey(e) {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const n = Number(e.key);
      if (n >= 1 && n <= 4 && !locked) { e.preventDefault(); answer(n - 1); }
    }
    document.addEventListener('keydown', onKey);

    ctx.rail().then((rail) => {
      if (dead) return;
      model_ = model(rail);
      qs = questions(model_, ctx.random);
      ask();
    }).catch(() => {
      if (dead) return;
      root.className = 'glq glWait';
      root.textContent = ctx.tr('games.lines.failed', 'The stations couldn’t load. Check your connection and try again.');
    });

    return {
      pause() {},
      resume() {},
      destroy() { dead = true; clearTimeout(timer); document.removeEventListener('keydown', onKey); },
      finish() { if (over) return; over = true; locked = true; clearTimeout(timer); ctx.over(); },
    };
  });
})();
