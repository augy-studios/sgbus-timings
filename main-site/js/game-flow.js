// Flow, a mini game (Augy, 28 December 2026; docs/mini-games-spec.md): one line from 1 through every
// number in order and over every square on the way. After Netflix Puzzled's Currents, with our own
// puzzles, made as you play.
//
// Rules:
//   - Drag from 1, square to square, up, down or sideways. The numbers come in order, the last one last,
//     and every square is called at once. A line can't go through a wall, or over itself.
//   - Drag back to undo, or touch the line anywhere to carry on from there. A touch on an empty square in
//     line with the end goes straight to it. Undo takes the last stroke back.
//   - Every square filled, and the puzzle's done.
//   - Hint: a line that has gone wrong is cut back to where it was right; otherwise it shows the way on.
//
// A round is three puzzles: 5 by 5, 6 by 6 and 7 by 7, with more numbers on the bigger ones.
//
// How a puzzle is made: a random path through every square is numbered, both its ends and a few squares
// between. Then a solver looks for any other way, and a wall is put across it, until there's none. Of a
// few tries, the one with the fewest walls. So every one can be solved, in one way only.
//
// Points, as Live Wire's: a puzzle pays 50, 100 or 150, and up to twice that again for speed (all of it
// within par, then par / seconds of it); each hint takes a quarter off, down to a quarter. So a round is
// up to 900. perCoin 36 (games.js). The clock is why it has Pause; Quit is for a puzzle that won't come.
//
// Look: a dark board in every theme, as the original, the line a chain of drops from violet to blue. The
// next number wears a thick ring. High contrast: black and white, the line one colour. Keys: arrows move
// the line's end (back over itself to undo), Backspace undoes a stroke, H hints.
// In step with the app's features/games/game_flow.dart. Plain script: MiniGames.define.
(function () {
  // ---------- the rules, without the drawing (the app's Flow* classes, the same) ----------

  // Each of a round's three puzzles: squares a side, the fewest and most numbers, what it pays, and the
  // time (seconds) within which it pays its whole speed bonus.
  const LEVELS = [
    { n: 5, numbers: [5, 6], base: 50, par: 8 },
    { n: 6, numbers: [6, 8], base: 100, par: 14 },
    { n: 7, numbers: [8, 10], base: 150, par: 22 },
  ];
  const TRIES = 8; // puzzles made for each one played
  const APART = 2; // squares from a number to the next, at least
  const SOLVE_CAP = 6000; // steps before the solver gives a puzzle up (the maker deals another)

  // A puzzle: n, squares a side; adj, each square's neighbours with no wall between; stops, the numbers'
  // squares in order; walls, pairs of squares; way, its one solution.
  function squares(n) {
    return Array.from({ length: n * n }, (_, c) => {
      const out = [];
      if (c >= n) out.push(c - n);
      if (c % n < n - 1) out.push(c + 1);
      if (c + n < n * n) out.push(c + n);
      if (c % n) out.push(c - 1);
      return out;
    });
  }

  // Every way from the first number through the rest in order and over every square, up to `limit`; null
  // past SOLVE_CAP.
  function solve({ adj, stops }, limit) {
    const n = adj.length, last = stops[stops.length - 1];
    const number = new Int32Array(n).fill(-1);
    stops.forEach((c, i) => { number[c] = i; });
    const used = new Uint8Array(n), seen = new Int32Array(n), stack = new Int32Array(n);
    const path = [stops[0]], found = [];
    let steps = 0, stamp = 0;
    used[stops[0]] = 1;
    // Whether the squares left are all in reach, and none but the last is a dead end.
    function open(tip) {
      let top = 0, left = n - path.length;
      stamp++;
      stack[top++] = tip;
      while (top) for (const m of adj[stack[--top]]) if (!used[m] && seen[m] !== stamp) { seen[m] = stamp; stack[top++] = m; left--; }
      if (left) return false;
      for (let c = 0; c < n; c++) {
        if (used[c] || c === last) continue;
        let ways = 0;
        for (const m of adj[c]) if (!used[m] || m === tip) ways++;
        if (ways < 2) return false;
      }
      return true;
    }
    function go(next) {
      if (found.length >= limit || steps > SOLVE_CAP) return;
      steps++;
      const tip = path[path.length - 1];
      if (path.length === n) { found.push(path.slice()); return; }
      if (tip === last || !open(tip)) return;
      for (const m of adj[tip]) {
        if (used[m] || (number[m] >= 0 && number[m] !== next)) continue;
        used[m] = 1; path.push(m);
        go(number[m] >= 0 ? next + 1 : next);
        used[m] = 0; path.pop();
      }
    }
    go(1);
    return steps > SOLVE_CAP ? null : found;
  }

  // A random path through every square: a to and fro one, shuffled by "backbites" (an end reaches to a
  // neighbour, and the path from there turns round).
  function wander(near, n, random) {
    const path = near.map((_, i) => { const y = Math.floor(i / n), x = i % n; return y * n + (y % 2 ? n - 1 - x : x); });
    const at = [], last = path.length - 1;
    path.forEach((c, i) => { at[c] = i; });
    const flip = (i, j) => { for (; i < j; i++, j--) { const t = path[i]; path[i] = path[j]; path[j] = t; at[path[i]] = i; at[path[j]] = j; } };
    for (let i = 0; i < path.length * 12; i++) {
      const head = random() < 0.5, opts = near[head ? path[0] : path[last]];
      const j = at[opts[Math.floor(random() * opts.length)]];
      if (head) { if (j > 1) flip(0, j - 1); } else if (j < last - 1) flip(j + 1, last);
    }
    return path;
  }

  const edgeKey = (a, b) => (a < b ? a * 1000 + b : b * 1000 + a);

  // Makes a puzzle, a try at a time, so a slow phone never stops for long: step() until it says it's
  // done, then puzzle.
  class Maker {
    constructor(level, random) { this.level = level; this.random = random; this.near = squares(level.n); this.puzzle = null; this.tries = 0; }
    get done() { return this.tries >= TRIES && !!this.puzzle; }
    step() {
      if (this.done) return true;
      this.tries++;
      const { level: { n, numbers: [few, many] }, random, near, puzzle: best } = this;
      const way = wander(near, n, random), count = few + Math.floor(random() * (many - few + 1));
      // The numbers along it: at least APART from each to the next.
      const gaps = Array(count - 1).fill(APART);
      for (let spare = way.length - 1 - APART * (count - 1); spare > 0; spare--) gaps[Math.floor(random() * gaps.length)]++;
      let at = 0;
      const stops = [way[0], ...gaps.map((g) => way[(at += g)])];
      const p = { n, adj: near.map((ms) => ms.slice()), stops, walls: [], way };
      const mine = new Set(way.slice(1).map((c, i) => edgeKey(way[i], c)));
      for (;;) {
        const ways = solve(p, 8);
        if (!ways) return this.done;
        if (ways.length === 1) break;
        if (best && p.walls.length + 1 >= best.walls.length) return this.done;
        // A wall where most of the other ways go, and this one doesn't.
        const tally = new Map();
        for (const x of ways) for (let i = 1; i < x.length; i++) { const e = edgeKey(x[i - 1], x[i]); if (!mine.has(e)) tally.set(e, (tally.get(e) || 0) + 1); }
        const [e] = [...tally].reduce((a, b) => (b[1] > a[1] ? b : a));
        const a = Math.floor(e / 1000), b = e % 1000;
        p.adj[a] = p.adj[a].filter((m) => m !== b);
        p.adj[b] = p.adj[b].filter((m) => m !== a);
        p.walls.push([a, b]);
      }
      this.puzzle = p;
      return this.done;
    }
    finish() { while (!this.step()); return this.puzzle; }
  }

  // What a puzzle pays: its base, and up to twice that again for speed. Each hint takes a quarter off.
  const pointsFor = (level, seconds, hints) =>
    Math.round(level.base * (1 + 2 * Math.min(1, level.par / Math.max(1, seconds))) * Math.max(0.25, 1 - 0.25 * hints));

  // ---------- the look ----------

  const FIELD = '#10151d', CELL = '#171820', INK = '#eef0ff';
  const LINE = ['#6a5cff', '#2f7fe0', '#0a8ca8']; // the line, from the board's left to its right
  const MARK = '#aeb6ff'; // numbers still to come, and walls
  const BUMP = '#ff4d5e'; // a square the line can't leave that way
  const DROP = 0.4, NECK = 0.19; // a square's drop, and the line between two at its thinnest, in squares
  const DONE_MS = 1100; // a solved puzzle on show before the next
  const TIP_MS = 3500; // a hint on show
  const BUMP_MS = 350;

  // ---------- the round ----------

  MiniGames.define('flow', (ctx) => {
    const field = ctx.field;
    const plain = document.documentElement.dataset.contrast === 'more';
    const mark = plain ? '#ffffff' : MARK;
    const style = document.createElement('style');
    style.textContent = `
      .flWrap{position:absolute;inset:0;display:flex;flex-direction:column;background:${plain ? '#000' : FIELD};color:${INK}}
      .flBoard{flex:1;min-height:0;position:relative}
      .flBoard canvas{position:absolute;inset:0;width:100%;height:100%;touch-action:none}
      .flFoot{display:flex;align-items:center;gap:8px;padding:0 10px 10px 14px;min-height:40px}
      .flAt{display:flex;flex-direction:column;white-space:nowrap;font-size:.85rem;line-height:1.25;margin-right:auto}
      .flTime{font-weight:700;font-variant-numeric:tabular-nums}
      .flNote{height:2.5em;margin:6px 12px 0;display:flex;align-items:center;justify-content:center;text-align:center;font-size:.85rem;line-height:1.2;overflow:hidden}
      .flFoot button{font:inherit;font-size:.9rem;font-weight:700;color:${INK};background:rgba(255,255,255,.12);border:1px solid rgba(238,240,255,.55);border-radius:999px;min-height:40px;padding:0 16px;cursor:pointer;white-space:nowrap}
      .flFoot .flUndo{display:grid;place-items:center;width:44px;padding:0}
      .flFoot button:disabled{opacity:.45;cursor:default}
      .flFoot button:focus-visible{outline:3px solid ${INK};outline-offset:2px}`;
    const wrap = document.createElement('div');
    wrap.className = 'flWrap';
    wrap.innerHTML = '<div class="flNote" aria-live="polite"></div><div class="flBoard"><canvas role="img"></canvas></div><div class="flFoot"><span class="flAt"><span class="flNo"></span><span class="flTime"></span></span><button class="flUndo" type="button"></button><button class="flHint" type="button"></button></div>';
    field.append(style, wrap);
    const canvas = wrap.querySelector('canvas');
    const [atEl, timeEl, noteEl, undoEl, hintEl] = ['.flNo', '.flTime', '.flNote', '.flUndo', '.flHint'].map((s) => wrap.querySelector(s));
    canvas.setAttribute('aria-label', ctx.tr('games.flow.label', 'Flow board. Drag from 1 through the numbers in order and over every square, or use the arrow keys. Backspace undoes.'));
    undoEl.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8.5 14 4 9.5 8.5 5"/><path d="M4 9.5h10a5 5 0 0 1 0 10h-3"/></svg>';
    undoEl.title = ctx.tr('games.flow.undo', 'Undo');
    undoEl.setAttribute('aria-label', undoEl.title);
    hintEl.textContent = ctx.tr('games.flow.help', 'Hint');
    const g = canvas.getContext('2d');

    let level = 0, score = 0, hints = 0;
    let p = null, path = [], number = new Map(), before = [];
    let maker = new Maker(LEVELS[0], ctx.random), making = 0;
    let clock = 0, last = 0, paused = false, dead = false;
    let raf = 0, dirty = true, doneAt = 0, timer = 0, pausedAt = 0;
    let drag = null; // { id, was, at, x, y }: the line before it, and the square the finger's on
    let tip = null, bump = null; // a hint on show: { dots, until }; a square bumped from: { c, until }
    let W = 1, H = 1, unit = 1, ox = 0, oy = 0;

    const end = () => path[path.length - 1];
    const spot = (c) => [ox + (c % p.n + 0.5) * unit, oy + (Math.floor(c / p.n) + 0.5) * unit];
    // The next number the line is to call at: its place in stops.
    const next = () => path.reduce((k, c) => (number.has(c) ? k + 1 : k), 0);

    function say(text) { if (noteEl.textContent !== text) noteEl.textContent = text; }

    function deal() {
      p = maker.finish();
      path = [p.stops[0]];
      number = new Map(p.stops.map((c, i) => [c, i]));
      before = [];
      hints = 0; clock = 0; last = 0; doneAt = 0; drag = null; tip = null; bump = null;
      say(level === 0 ? ctx.tr('games.flow.start', 'Go from 1 in order, and fill every square.') : '');
      atEl.textContent = ctx.tr('games.flow.stat', '{n} of {total}', { n: level + 1, total: LEVELS.length });
      undoEl.disabled = true;
      // The next one is made while this one is played, a try at a time.
      maker = level + 1 < LEVELS.length ? new Maker(LEVELS[level + 1], ctx.random) : null;
      clearTimeout(making);
      const more = () => { if (!dead && maker && !maker.step()) making = setTimeout(more, 60); };
      if (maker) making = setTimeout(more, 400);
      size();
    }

    // ---------- the line ----------

    // Whether the line can go on to this square from its end.
    function can(c) {
      if (!p.adj[end()].includes(c) || path.includes(c) || end() === p.stops[p.stops.length - 1]) return false;
      return !number.has(c) || number.get(c) === next();
    }
    // On to the next square, or back to one the line's been over. True if it went.
    function reach(c) {
      const i = path.indexOf(c);
      if (i >= 0) { if (i === path.length - 1) return false; path.length = i + 1; return true; }
      if (!can(c)) return false;
      path.push(c);
      return true;
    }
    // The squares from the end straight to this one, or null if there's something in the way.
    function straight(c) {
      const n = p.n, d = c - end(), row = Math.floor(c / n) === Math.floor(end() / n);
      if (!d || (!row && d % n)) return null;
      const step = row ? Math.sign(d) : Math.sign(d) * n, was = path.slice();
      let ok = true;
      while (ok && end() !== c) ok = reach(end() + step);
      const went = path.slice(was.length);
      path = was;
      return ok && went.length ? went : null;
    }
    // Something moved: the buzz, and whether the puzzle's done.
    function moved() {
      dirty = true;
      tip = null; bump = null;
      const stuck = end() === p.stops[p.stops.length - 1] && path.length < p.adj.length;
      say(stuck ? ctx.tr('games.flow.early', 'Some squares are still empty. {n} comes last.', { n: p.stops.length }) : '');
      if (path.length === p.adj.length) return solved();
      ctx.haptic(number.has(end()) && path.length > 1 ? 'hit' : 'tap');
    }
    // A stroke's over: undo goes back to the line before it.
    function keep(was) {
      if (was.length === path.length && was.every((c, i) => c === path[i])) return;
      before.push(was);
      undoEl.disabled = !!doneAt;
    }
    function undo() {
      if (!live() || drag || !before.length) return;
      path = before.pop();
      undoEl.disabled = !before.length;
      moved();
    }
    function solved() {
      const got = pointsFor(LEVELS[level], clock / 1000, hints);
      score += got;
      doneAt = performance.now();
      drag = null;
      undoEl.disabled = true;
      ctx.score(score);
      ctx.haptic('win');
      say(ctx.tr('games.flow.solved', 'Every square filled! +{n}', { n: got }));
      timer = setTimeout(onward, DONE_MS);
    }
    function onward() {
      timer = 0;
      if (dead) return;
      if (level + 1 >= LEVELS.length) return finish();
      level++;
      deal();
    }
    function finish() {
      if (dead) return;
      dead = true;
      clearTimeout(timer); clearTimeout(making);
      cancelAnimationFrame(raf);
      draw(performance.now());
      ctx.over();
    }
    function hint() {
      if (!live()) return;
      hints++;
      if (drag) { keep(drag.was); drag = null; }
      let i = 0;
      while (i < path.length && path[i] === p.way[i]) i++;
      if (i < path.length) {
        const was = path.slice();
        path.length = i;
        keep(was);
        tip = null;
        say(ctx.tr('games.flow.wrong', 'That way won’t work. Cut back to where it was right.'));
      } else {
        tip = { dots: p.way.slice(i - 1, i + 3), until: performance.now() + TIP_MS };
        say(ctx.tr('games.flow.next', 'Go this way next.'));
      }
      ctx.haptic('tap');
      dirty = true;
    }

    // ---------- touch, mouse and keys ----------

    // The square a point is in, if it's far enough in to mean it.
    function squareAt(x, y, within) {
      const u = (x - ox) / unit, v = (y - oy) / unit, i = Math.floor(u), j = Math.floor(v);
      if (i < 0 || j < 0 || i >= p.n || j >= p.n || Math.max(Math.abs(u - i - 0.5), Math.abs(v - j - 0.5)) > within) return -1;
      return j * p.n + i;
    }
    const pointOf = (e) => { const q = canvas.getBoundingClientRect(); return [e.clientX - q.left, e.clientY - q.top]; };
    const live = () => !dead && !paused && !doneAt;

    function onDown(e) {
      if (drag || e.button > 0 || !live()) return;
      const [x, y] = pointOf(e), c = squareAt(x, y, 0.5);
      if (c < 0) return;
      const was = path.slice(), on = path.includes(c), way = on ? null : straight(c);
      if (!on && !way) return;
      try { canvas.setPointerCapture(e.pointerId); } catch { /* still followed on the board */ }
      drag = { id: e.pointerId, was, at: c, x, y };
      if (way) path.push(...way); else if (!reach(c)) return;
      moved();
      if (doneAt) keep(was);
    }
    function toward(c, x, y) {
      if (c < 0 || c === drag.at) return;
      drag.at = c;
      const i = path.indexOf(c);
      // Back over the line's last steps undoes them; over an older part of it does nothing.
      if (i >= 0) { if (i >= path.length - 3 && reach(c)) moved(); return; }
      if (reach(c)) return moved();
      const n = p.n, from = end(), dx = (c % n) - (from % n), dy = Math.floor(c / n) - Math.floor(from / n);
      if (Math.abs(dx) === 1 && Math.abs(dy) === 1) {
        // A corner cut by the finger: round by the square it passed nearer.
        const by = [from + dx, from + dy * n].sort((a, b) => { const [ax, ay] = spot(a), [bx, by_] = spot(b); return Math.hypot(ax - x, ay - y) - Math.hypot(bx - x, by_ - y); });
        for (const m of by) if (can(m)) { path.push(m); if (reach(c)) return moved(); path.pop(); }
      } else if (Math.abs(dx) + Math.abs(dy) === 1) { bump = { c: from, until: performance.now() + BUMP_MS }; dirty = true; }
    }
    function onMove(e) {
      if (!drag || e.pointerId !== drag.id || !live()) return;
      const [x, y] = pointOf(e), { x: x0, y: y0 } = drag;
      // A quick finger skips squares: go along the line it took.
      const n = Math.max(1, Math.ceil(Math.hypot(x - x0, y - y0) / (unit * 0.25)));
      const was = drag.was;
      for (let i = 1; i <= n && drag; i++) {
        const px = x0 + ((x - x0) * i) / n, py = y0 + ((y - y0) * i) / n;
        toward(squareAt(px, py, 0.42), px, py);
      }
      if (drag) { drag.x = x; drag.y = y; } else keep(was);
    }
    function onUp(e) {
      if (!drag || e.pointerId !== drag.id) return;
      const { was } = drag;
      drag = null;
      dirty = true;
      keep(was);
    }
    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointercancel', onUp);
    // By pointer, the focus goes back: the keys are for the line.
    hintEl.addEventListener('click', (e) => { if (e.detail) hintEl.blur(); hint(); });
    undoEl.addEventListener('click', (e) => { if (e.detail) undoEl.blur(); undo(); });

    function onKey(e) {
      if (drag || !live() || e.ctrlKey || e.metaKey || e.altKey || e.target.closest?.('input, textarea')) return;
      const by = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -p.n, ArrowDown: p.n }[e.key];
      if (by) {
        e.preventDefault();
        const from = end(), c = from + by, was = path.slice();
        if (c < 0 || c >= p.n * p.n || (Math.abs(by) === 1 && Math.floor(c / p.n) !== Math.floor(from / p.n))) return;
        // Back over itself is only ever one step: the arrows can't jump along the line.
        if (path.includes(c) ? path[path.length - 2] === c && reach(c) : reach(c)) { keep(was); moved(); } else { bump = { c: from, until: performance.now() + BUMP_MS }; dirty = true; }
      } else if (e.key === 'Backspace') { e.preventDefault(); undo(); } else if ((e.key === 'h' || e.key === 'H') && !e.repeat) hint();
    }
    document.addEventListener('keydown', onKey);

    // ---------- drawing ----------

    function size() {
      const r = canvas.parentElement.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      W = Math.max(1, r.width); H = Math.max(1, r.height);
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (!p) return;
      unit = Math.min((W - 20) / p.n, (H - 12) / p.n, 96);
      ox = (W - unit * p.n) / 2;
      oy = (H - unit * p.n) / 2;
      dirty = true;
      draw(performance.now());
    }
    const disc = (x, y, r) => { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); };
    // The line between two drops: from one to the other, thinnest in the middle.
    function neck(a, b) {
      const [x, y] = spot(a), [u, v] = spot(b), dx = (u - x) / unit, dy = (v - y) / unit;
      const turn = 0.87, cos = Math.cos(turn), sin = Math.sin(turn);
      const [ax, ay] = [DROP * cos, DROP * sin], bx = ax + ((ay - NECK) / cos) * sin;
      const to = (s, t) => [x + (dx * s - dy * t) * unit, y + (dy * s + dx * t) * unit];
      g.beginPath();
      g.moveTo(...to(ax, ay));
      g.quadraticCurveTo(...to(bx, NECK), ...to(0.5, NECK));
      g.quadraticCurveTo(...to(1 - bx, NECK), ...to(1 - ax, ay));
      g.lineTo(...to(1 - ax, -ay));
      g.quadraticCurveTo(...to(1 - bx, -NECK), ...to(0.5, -NECK));
      g.quadraticCurveTo(...to(bx, -NECK), ...to(ax, -ay));
      g.closePath();
      g.fill();
    }

    function draw(now) {
      g.clearRect(0, 0, W, H);
      g.lineCap = 'round'; g.lineJoin = 'round';
      const side = unit * p.n, n = p.n, on = new Set(path), to = next();
      const lit = doneAt ? (ctx.reduced ? 0 : 0.5 - 0.5 * Math.cos(((now - doneAt) / DONE_MS) * Math.PI * 4)) : 0;
      // The board and its squares; gone once it's done, to leave the line.
      if (!doneAt) {
        g.beginPath(); g.roundRect(ox, oy, side, side, unit * 0.14);
        g.fillStyle = plain ? '#000' : CELL; g.fill();
        if (bump) { g.save(); g.clip(); const [x, y] = spot(bump.c); g.globalAlpha = plain ? 0.6 : 0.3; g.fillStyle = BUMP; g.fillRect(x - unit / 2, y - unit / 2, unit, unit); g.restore(); }
        g.beginPath(); g.roundRect(ox, oy, side, side, unit * 0.14);
        for (let i = 1; i < n; i++) { g.moveTo(ox + i * unit, oy); g.lineTo(ox + i * unit, oy + side); g.moveTo(ox, oy + i * unit); g.lineTo(ox + side, oy + i * unit); }
        g.strokeStyle = plain ? '#8a8a8a' : 'rgba(255,255,255,.28)'; g.lineWidth = 1; g.stroke();
        g.strokeStyle = plain ? '#c8c8c8' : 'rgba(255,255,255,.5)'; g.lineWidth = Math.max(1, unit * 0.02);
        p.adj.forEach((_, c) => { if (!on.has(c) && !number.has(c)) { disc(...spot(c), unit * 0.15); g.stroke(); } });
      }
      // The line.
      let paint = LINE[1];
      if (!plain) { paint = g.createLinearGradient(ox, 0, ox + side, 0); LINE.forEach((c, i) => paint.addColorStop(i / (LINE.length - 1), c)); }
      g.fillStyle = paint;
      path.forEach((c, i) => { if (i) neck(path[i - 1], c); });
      for (const c of path) { disc(...spot(c), unit * (DROP + (number.has(c) ? 0.03 : 0) + 0.02 * lit)); g.fill(); }
      // A hint: the way on, dashed.
      if (tip) {
        g.beginPath();
        tip.dots.forEach((c, i) => (i ? g.lineTo(...spot(c)) : g.moveTo(...spot(c))));
        g.setLineDash([unit * 0.12, unit * 0.18]); g.strokeStyle = INK; g.lineWidth = Math.max(3, unit * 0.07); g.stroke(); g.setLineDash([]);
      }
      // The walls.
      if (!doneAt) {
        g.strokeStyle = mark; g.lineWidth = Math.max(4, unit * 0.075);
        g.beginPath();
        for (const [a, b] of p.walls) {
          const [x, y] = spot(a), [u, v] = spot(b), mx = (x + u) / 2, my = (y + v) / 2, h = unit * 0.5;
          if (y === v) { g.moveTo(mx, my - h); g.lineTo(mx, my + h); } else { g.moveTo(mx - h, my); g.lineTo(mx + h, my); }
        }
        g.stroke();
      }
      // The numbers: the next one in a thick ring.
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.font = `800 ${Math.round(unit * 0.32)}px ${getComputedStyle(field).fontFamily}`;
      p.stops.forEach((c, i) => {
        const [x, y] = spot(c), here = on.has(c);
        if (!here) {
          disc(x, y, unit * 0.28);
          g.fillStyle = plain ? '#000' : CELL; g.fill();
          if (i === to) { g.globalAlpha = 0.28; g.fillStyle = mark; g.fill(); g.globalAlpha = 1; }
          g.strokeStyle = mark; g.lineWidth = Math.max(1.25, unit * (i === to ? 0.05 : 0.018)); g.stroke();
        }
        g.fillStyle = here || i === to ? '#ffffff' : mark;
        g.fillText(String(i + 1), x, y + unit * 0.015);
      });
    }
    let shown = -1, drawnAt = 0;
    function frame(now) {
      raf = 0;
      if (dead || paused) return;
      if (!doneAt) clock += Math.min(1000, now - (last || now));
      last = now;
      const s = Math.floor(clock / 1000);
      if (s !== shown) { shown = s; timeEl.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; }
      if (tip && now > tip.until) { tip = null; dirty = true; }
      if (bump && now > bump.until) { bump = null; dirty = true; }
      // Still but for the end's pulse, that at 30 a second.
      if (dirty || (doneAt && !ctx.reduced && now - drawnAt > 32)) { dirty = false; drawnAt = now; draw(now); }
      raf = requestAnimationFrame(frame);
    }
    function run() { last = 0; if (!raf && !dead) raf = requestAnimationFrame(frame); }

    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(size) : null;
    ctx.score(0);
    deal();
    ro?.observe(canvas.parentElement);
    run();

    return {
      pause() {
        paused = true;
        pausedAt = performance.now();
        cancelAnimationFrame(raf); raf = 0;
        if (timer) { clearTimeout(timer); timer = 0; }
        if (drag) { keep(drag.was); drag = null; }
      },
      resume() {
        paused = false;
        dirty = true;
        // The hint on show, and the wait after a puzzle, carry on from where they were.
        const now = performance.now(), away = now - pausedAt;
        if (tip) tip.until += away;
        if (doneAt && !dead) { doneAt += away; timer = setTimeout(onward, Math.max(0, DONE_MS - (now - doneAt))); }
        run();
      },
      destroy() {
        dead = true;
        clearTimeout(timer); clearTimeout(making);
        cancelAnimationFrame(raf);
        document.removeEventListener('keydown', onKey);
        ro?.disconnect();
        field.innerHTML = '';
      },
      finish,
      // For tests and the guide's shots: the rules, the puzzle and its line, and where a square is.
      _test: { LEVELS, Maker, solve, squares, pointsFor, spot, get puzzle() { return p; }, get path() { return path; }, get level() { return level; }, get hints() { return hints; }, get done() { return !!doneAt; } },
    };
  });
})();
