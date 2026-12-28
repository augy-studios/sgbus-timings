// Queens, a mini game (Augy, 29 December 2026; docs/mini-games-spec.md): one crown in every row, column
// and colour, and none touching, not even at a corner. After Netflix Puzzled's Starstruck and LinkedIn's
// Queens, with our own puzzles, made as you play.
//
// Rules:
//   - Tap a square for an X (no crown here), again for a crown, and a third time to clear it. A quick double
//     tap always leaves a crown, on a square with an X too.
//   - A crown draws the X's it rules out by itself: its row, column, colour and the squares round it. They go
//     with the crown. A tap on one of those puts a crown there all the same, and crowns that clash turn red.
//   - Drag from an empty square to draw X's along the way, or from an X to rub them out.
//   - Every crown in place, and the puzzle's done. Undo takes the last tap or drag back.
//   - Hint: crowns and X's that can't be right are taken off; otherwise it rings where a crown goes.
//
// A round is three puzzles: 6 by 6, 7 by 7 and 8 by 8, with as many colours.
//
// How a puzzle is made: crowns are put down at random, then a colour grows from each until the board's full.
// While a solver finds another answer, a square of it changes colour, which rules it out. Then the puzzle has
// to be solved by reasoning alone (Logic, below), so none needs a guess, and each has one answer.
//
// Points, as Live Wire's: a puzzle pays 50, 100 or 150, and up to twice that again for speed (all of it
// within par, then par / seconds of it); each hint takes a quarter off, down to a quarter. So a round is
// up to 900. perCoin 36 (games.js). The clock is why it has Pause; Quit is for a puzzle that won't come.
//
// Look: a dark board in every theme, as the original, with thick lines round each colour, so it never rests
// on colour alone. High contrast: black, with white lines. Keys: arrows move a ring, Space taps, Backspace
// undoes, H hints.
// In step with the app's features/games/game_queens.dart. Plain script: MiniGames.define.
(function () {
  // ---------- the rules, without the drawing (the app's Queens* classes, the same) ----------

  // Each of a round's three puzzles: squares a side, what it pays, and the time (seconds) within which it
  // pays its whole speed bonus.
  const LEVELS = [
    { n: 6, base: 50, par: 12 },
    { n: 7, base: 100, par: 20 },
    { n: 8, base: 150, par: 32 },
  ];
  const MENDS = 60; // squares changed before a board's given up, and another dealt

  // A puzzle: n, squares a side; colour, each square's; crowns, the one answer, each row's column.

  // Every answer to a board, up to `limit`: each row's column.
  function solve({ n, colour }, limit) {
    const out = [], at = [];
    let cols = 0, used = 0;
    (function row(r) {
      if (r === n) { out.push(at.slice()); return; }
      for (let c = 0; c < n && out.length < limit; c++) {
        const k = colour[r * n + c];
        if ((cols >> c) & 1 || (used >> k) & 1 || (r && Math.abs(at[r - 1] - c) < 2)) continue;
        cols |= 1 << c; used |= 1 << k; at[r] = c;
        row(r + 1);
        cols ^= 1 << c; used ^= 1 << k;
      }
      at.length = r;
    })(0);
    return out;
  }

  // The squares a crown at each square rules out: its row, column, colour, and all round it.
  function shuts({ n, colour }) {
    return colour.map((k, a) => colour.reduce((out, j, b) => {
      const dr = Math.abs(Math.floor(a / n) - Math.floor(b / n)), dc = Math.abs((a % n) - (b % n));
      if (a !== b && (!dr || !dc || j === k || (dr === 1 && dc === 1))) out.push(b);
      return out;
    }, []));
  }

  // Whether reasoning alone solves it, as a player would: a square goes if a crown there leaves some row,
  // column or colour with nowhere for its own; and where two or three colours fit only in as many rows or
  // columns (or the other way round), those hold no others.
  function logic(p) {
    const { n, colour } = p, shut = shuts(p).map((s) => new Set(s)), open = new Array(n * n).fill(true);
    const kinds = [(c) => Math.floor(c / n), (c) => c % n, (c) => colour[c]];
    const units = kinds.map((of) => Array.from({ length: n }, (_, i) => colour.map((_, c) => c).filter((c) => of(c) === i)));
    const all = units.flat();
    for (let went = true; went;) {
      went = false;
      for (let c = 0; c < n * n; c++) {
        if (!open[c] || !all.some((u) => !u.includes(c) && u.every((m) => !open[m] || shut[c].has(m)))) continue;
        open[c] = false;
        went = true;
      }
      if (went) continue;
      for (const [a, b] of [[2, 0], [2, 1], [0, 2], [1, 2]]) {
        const where = units[a].map((u) => u.reduce((m, c) => (open[c] ? m | (1 << kinds[b](c)) : m), 0));
        for (let set = 1; set < 1 << n; set++) {
          const size = bits(set);
          if (size < 2 || size > 3) continue;
          const span = where.reduce((m, w, i) => ((set >> i) & 1 ? m | w : m), 0);
          if (bits(span) !== size) continue;
          for (let c = 0; c < n * n; c++) if (open[c] && (span >> kinds[b](c)) & 1 && !((set >> kinds[a](c)) & 1)) { open[c] = false; went = true; }
        }
      }
    }
    return open.filter(Boolean).length === n && all.every((u) => u.some((c) => open[c]));
  }
  const bits = (m) => { let k = 0; for (; m; m &= m - 1) k++; return k; };

  const beside = (n, c) => [c >= n ? c - n : -1, c % n < n - 1 ? c + 1 : -1, c + n < n * n ? c + n : -1, c % n ? c - 1 : -1].filter((m) => m >= 0);

  // Whether a colour still holds together without this square.
  function holds(n, colour, c) {
    const rest = colour.map((_, m) => m).filter((m) => m !== c && colour[m] === colour[c]);
    const seen = new Set(rest.slice(0, 1)), todo = rest.slice(0, 1);
    while (todo.length) for (const m of beside(n, todo.pop())) if (m !== c && colour[m] === colour[c] && !seen.has(m)) { seen.add(m); todo.push(m); }
    return rest.length > 0 && seen.size === rest.length;
  }

  // Makes a puzzle, a try at a time, so a slow phone never stops for long: step() until it says it's done,
  // then puzzle.
  class Maker {
    constructor(level, random) { this.n = level.n; this.random = random; this.puzzle = null; this.tries = 0; }
    get done() { return !!this.puzzle; }
    pick(list) { return list[Math.floor(this.random() * list.length)]; }

    // Crowns down the rows, no two in a column or touching.
    crowns() {
      const { n } = this;
      for (;;) {
        const left = Array.from({ length: n }, (_, c) => c), at = [];
        while (left.length) {
          const fits = left.filter((c) => !at.length || Math.abs(at[at.length - 1] - c) > 1);
          if (!fits.length) break;
          const c = this.pick(fits);
          at.push(c);
          left.splice(left.indexOf(c), 1);
        }
        if (!left.length) return at;
      }
    }
    // A colour grown from each crown, some keener than others, so they come in all sizes.
    grow(crowns) {
      const { n } = this, colour = new Array(n * n).fill(-1), keen = crowns.map(() => 0.1 + this.random() ** 2);
      crowns.forEach((c, r) => { colour[r * n + c] = r; });
      for (let left = n * n - n; left; left--) {
        const edge = crowns.map(() => []);
        colour.forEach((k, c) => { if (k < 0) for (const m of beside(n, c)) if (colour[m] >= 0) edge[colour[m]].push(c); });
        let at = this.random() * keen.reduce((t, w, k) => (edge[k].length ? t + w : t), 0), k = -1;
        edge.forEach((e, i) => { if (e.length && at >= 0) { k = i; at -= keen[i]; } });
        colour[this.pick(edge[k])] = k;
      }
      return colour;
    }
    // One try. True once there's a puzzle to play.
    step() {
      if (this.done) return true;
      this.tries++;
      const { n } = this, crowns = this.crowns(), p = { n, colour: this.grow(crowns), crowns };
      for (let i = 0; ; i++) {
        const other = solve(p, 2).find((w) => w.some((c, r) => c !== crowns[r]));
        if (!other) break;
        // Another answer: one of its squares goes to a colour next door, which then has two of its crowns.
        const moves = [];
        other.forEach((x, r) => {
          const c = r * n + x;
          if (x === crowns[r] || !holds(n, p.colour, c)) return;
          for (const m of beside(n, c)) if (p.colour[m] !== p.colour[c]) moves.push([c, p.colour[m]]);
        });
        if (!moves.length || i >= MENDS) return false;
        const [c, k] = this.pick(moves);
        p.colour[c] = k;
      }
      // More than two colours of one square give too much away.
      if (p.colour.filter((k, c) => p.colour.indexOf(k) === c && p.colour.lastIndexOf(k) === c).length > 2 || !logic(p)) return false;
      // The colours shuffled, as they'd say which row each crown is in.
      const shuffled = crowns.map((_, k) => k);
      for (let i = n - 1; i > 0; i--) { const j = Math.floor(this.random() * (i + 1)); [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]]; }
      p.colour = p.colour.map((k) => shuffled[k]);
      this.puzzle = p;
      return true;
    }
    finish() { while (!this.step()); return this.puzzle; }
  }

  // What a puzzle pays: its base, and up to twice that again for speed. Each hint takes a quarter off.
  function pointsFor(level, seconds, hints) {
    return Math.round(level.base * (1 + 2 * Math.min(1, level.par / Math.max(1, seconds))) * Math.max(0.25, 1 - 0.25 * hints));
  }

  const FIELD = '#10151d', INK = '#eef0ff', EDGE = '#0b1226';
  // The colours: white marks read on every one (3:1 or more), and thick lines part them besides.
  const COLOURS = ['#7a78cc', '#85694f', '#64883f', '#b9713a', '#9c7f1e', '#4f7fc9', '#bd6373', '#2f8f8a'];
  const BAD = '#c4162a'; // crowns that clash
  const DONE_MS = 1300; // a solved puzzle on show before the next
  const TIP_MS = 3500; // a hint on show
  const TWICE_MS = 320; // a double tap, at its slowest
  // The crown's corners, about its middle.
  const CROWN_AT = [[-0.78, 0.72], [-1, -0.42], [-0.46, 0.04], [0, -0.8], [0.46, 0.04], [1, -0.42], [0.78, 0.72]];
  const NONE = 0, X = 1, CROWN = 2;

  // ---------- the round ----------

  MiniGames.define('queens', (ctx) => {
    const field = ctx.field;
    const plain = document.documentElement.dataset.contrast === 'more';
    const style = document.createElement('style');
    style.textContent = `
      .qnWrap{position:absolute;inset:0;display:flex;flex-direction:column;background:${plain ? '#000' : FIELD};color:${INK}}
      .qnBoard{flex:1;min-height:0;position:relative}
      .qnBoard canvas{position:absolute;inset:0;width:100%;height:100%;touch-action:none}
      .qnFoot{display:flex;align-items:center;gap:8px;padding:0 10px 10px 14px;min-height:40px}
      .qnAt{display:flex;flex-direction:column;white-space:nowrap;font-size:.85rem;line-height:1.25;margin-right:auto}
      .qnTime{font-weight:700;font-variant-numeric:tabular-nums}
      .qnNote{height:3.7em;margin:6px 10px 0;display:flex;align-items:center;justify-content:center;text-align:center;font-size:.85rem;line-height:1.2;overflow:hidden}
      .qnFoot button{font:inherit;font-size:.9rem;font-weight:700;color:${INK};background:rgba(255,255,255,.12);border:1px solid rgba(238,240,255,.55);border-radius:999px;min-height:40px;padding:0 16px;cursor:pointer;white-space:nowrap}
      .qnFoot .qnUndo{display:grid;place-items:center;width:44px;padding:0}
      .qnFoot button:disabled{opacity:.45;cursor:default}
      .qnFoot button:focus-visible{outline:3px solid ${INK};outline-offset:2px}`;
    const wrap = document.createElement('div');
    wrap.className = 'qnWrap';
    wrap.innerHTML = '<div class="qnNote" aria-live="polite"></div><div class="qnBoard"><canvas role="img"></canvas></div><div class="qnFoot"><span class="qnAt"><span class="qnNo"></span><span class="qnTime"></span></span><button class="qnUndo" type="button"></button><button class="qnHint" type="button"></button></div>';
    field.append(style, wrap);
    const canvas = wrap.querySelector('canvas');
    const [atEl, timeEl, noteEl, undoEl, hintEl] = ['.qnNo', '.qnTime', '.qnNote', '.qnUndo', '.qnHint'].map((s) => wrap.querySelector(s));
    canvas.setAttribute('aria-label', ctx.tr('games.queens.label', 'Queens board. Tap a square for an X, twice for a crown, or use the arrow keys and Space. Backspace undoes.'));
    undoEl.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8.5 14 4 9.5 8.5 5"/><path d="M4 9.5h10a5 5 0 0 1 0 10h-3"/></svg>';
    undoEl.title = ctx.tr('games.queens.undo', 'Undo');
    undoEl.setAttribute('aria-label', undoEl.title);
    hintEl.textContent = ctx.tr('games.queens.help', 'Hint');
    const g = canvas.getContext('2d');

    let level = 0, score = 0, hints = 0;
    let p = null, shut = [], marks = [], before = []; // marks: what's been put on each square
    let maker = new Maker(LEVELS[0], ctx.random), making = 0;
    let clock = 0, last = 0, paused = false, dead = false;
    let raf = 0, dirty = true, doneAt = 0, timer = 0, pausedAt = 0;
    let drag = null; // { id, was, from, at, x, y, draws }: draws, what a drag puts down, once it's one
    let tapped = null; // the last tap: { c, had, at }
    let tip = null; // a hint on show: { c, until }
    let keyAt = 0, keyed = false; // the keyboard's ring
    let W = 1, H = 1, unit = 1, ox = 0, oy = 0;

    const spot = (c) => [ox + (c % p.n + 0.5) * unit, oy + (Math.floor(c / p.n) + 0.5) * unit];
    const crowned = () => marks.map((m, c) => (m === CROWN ? c : -1)).filter((c) => c >= 0);
    const ruled = (c) => shut[c].some((m) => marks[m] === CROWN); // a crown's own X
    const shows = (c) => (marks[c] === NONE && ruled(c) ? X : marks[c]);

    function say(text) { if (noteEl.textContent !== text) noteEl.textContent = text; }
    const rules = () => ctx.tr('games.queens.start', 'One crown in each row, column and colour, and none may touch. Tap for an X, twice for a crown.');

    function deal() {
      p = maker.finish();
      shut = shuts(p);
      marks = new Array(p.n * p.n).fill(NONE);
      before = [];
      hints = 0; clock = 0; last = 0; doneAt = 0; drag = null; tapped = null; tip = null; keyAt = 0;
      say(rules());
      atEl.textContent = ctx.tr('games.queens.stat', '{n} of {total}', { n: level + 1, total: LEVELS.length });
      undoEl.disabled = true;
      // The next one is made while this one is played, a try at a time.
      maker = level + 1 < LEVELS.length ? new Maker(LEVELS[level + 1], ctx.random) : null;
      clearTimeout(making);
      const more = () => { if (!dead && maker && !maker.step()) making = setTimeout(more, 60); };
      if (maker) making = setTimeout(more, 400);
      size();
    }

    // ---------- the marks ----------

    // Something changed: the note, the buzz, and whether the puzzle's done.
    function changed(c) {
      dirty = true;
      tip = null;
      const on = crowned(), clash = on.some(ruled);
      if (on.length === p.n && !clash) return solved();
      say(clash ? ctx.tr('games.queens.clash', 'The red crowns clash: they touch, or share a row, column or colour.') : rules());
      ctx.haptic(marks[c] === CROWN ? 'hit' : 'tap');
    }
    function keep(was) {
      if (was.every((m, c) => m === marks[c])) return;
      before.push(was);
      undoEl.disabled = !!doneAt;
    }
    // X, crown, clear. A quick second tap on a square that had an X leaves its crown.
    function tap(c, quick) {
      const was = marks.slice(), had = shows(c), now = performance.now();
      const twice = quick && tapped?.c === c && now - tapped.at < TWICE_MS, kept = twice && tapped.had === X;
      tapped = twice ? null : { c, had, at: now };
      if (kept) return;
      marks[c] = had === NONE ? X : had === X ? CROWN : NONE;
      keep(was);
      changed(c);
    }
    function undo() {
      if (!live() || drag || !before.length) return;
      marks = before.pop();
      tapped = null;
      undoEl.disabled = !before.length;
      changed(-1);
    }
    function solved() {
      const got = pointsFor(LEVELS[level], clock / 1000, hints);
      score += got;
      doneAt = performance.now();
      drag = null;
      undoEl.disabled = true;
      ctx.score(score);
      ctx.haptic('win');
      say(ctx.tr('games.queens.solved', 'Every crown in its place! +{n}', { n: got }));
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
    // Where the answer's crowns are still to go, the one with the least room first.
    function nextCrown() {
      const n = p.n, free = marks.map((_, c) => shows(c) === NONE);
      const room = (c) => Math.min(...[(m) => Math.floor(m / n) === Math.floor(c / n), (m) => m % n === c % n, (m) => p.colour[m] === p.colour[c]].map((same) => free.filter((f, m) => f && same(m)).length));
      const left = p.crowns.map((x, r) => r * n + x).filter((c) => marks[c] !== CROWN);
      return left.reduce((a, b) => (room(b) < room(a) ? b : a));
    }
    function hint() {
      if (!live()) return;
      hints++;
      if (drag) { keep(drag.was); drag = null; }
      tapped = null;
      const was = marks.slice(), right = (c) => p.crowns[Math.floor(c / p.n)] === c % p.n;
      marks = marks.map((m, c) => (m !== NONE && (m === CROWN) !== right(c) ? NONE : m));
      if (was.some((m, c) => m !== marks[c])) {
        keep(was);
        tip = null;
        say(ctx.tr('games.queens.wrong', 'What couldn’t be right has been taken off.'));
      } else {
        tip = { c: nextCrown(), until: performance.now() + TIP_MS };
        say(ctx.tr('games.queens.next', 'A crown goes in the ringed square.'));
      }
      ctx.haptic('tap');
      dirty = true;
    }

    // ---------- touch, mouse and keys ----------

    function squareAt(x, y) {
      const i = Math.floor((x - ox) / unit), j = Math.floor((y - oy) / unit);
      return i < 0 || j < 0 || i >= p.n || j >= p.n ? -1 : j * p.n + i;
    }
    const pointOf = (e) => { const q = canvas.getBoundingClientRect(); return [e.clientX - q.left, e.clientY - q.top]; };
    const live = () => !dead && !paused && !doneAt;

    function onDown(e) {
      if (drag || e.button > 0 || !live()) return;
      const [x, y] = pointOf(e), c = squareAt(x, y);
      if (c < 0) return;
      try { canvas.setPointerCapture(e.pointerId); } catch { /* still followed on the board */ }
      drag = { id: e.pointerId, was: marks.slice(), from: c, at: c, x, y, draws: -1 };
      if (keyed) { keyed = false; dirty = true; }
    }
    // A drag puts X's on empty squares, or rubs out the player's own if it began on one.
    function over(c) {
      if (c < 0 || c === drag.at) return;
      drag.at = c;
      const first = drag.draws < 0;
      if (first) drag.draws = marks[drag.from] === X ? NONE : X;
      for (const m of first ? [drag.from, c] : [c]) {
        if (drag.draws === X ? shows(m) !== NONE : marks[m] !== X) continue;
        marks[m] = drag.draws;
        changed(m);
      }
    }
    function onMove(e) {
      if (!drag || e.pointerId !== drag.id || !live()) return;
      const [x, y] = pointOf(e), { x: x0, y: y0 } = drag;
      // A tap that wobbles over a line is still a tap.
      if (drag.draws < 0) { const [u, v] = spot(drag.from); if (Math.max(Math.abs(x - u), Math.abs(y - v)) < unit * 0.7) return; }
      const n = Math.max(1, Math.ceil(Math.hypot(x - x0, y - y0) / (unit * 0.25)));
      for (let i = 1; i <= n; i++) over(squareAt(x0 + ((x - x0) * i) / n, y0 + ((y - y0) * i) / n));
      drag.x = x; drag.y = y;
    }
    function onUp(e) {
      if (!drag || e.pointerId !== drag.id) return;
      const { was, from, draws } = drag;
      drag = null;
      if (draws >= 0) { tapped = null; keep(was); } else if (e.type === 'pointerup' && live()) tap(from, true);
    }
    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointercancel', onUp);
    // By pointer, the focus goes back: the keys are for the board.
    hintEl.addEventListener('click', (e) => { if (e.detail) hintEl.blur(); hint(); });
    undoEl.addEventListener('click', (e) => { if (e.detail) undoEl.blur(); undo(); });

    function onKey(e) {
      if (drag || !live() || e.ctrlKey || e.metaKey || e.altKey || e.target.closest?.('input, textarea')) return;
      const by = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key], n = p.n;
      if ((e.key === ' ' || e.key === 'Enter') && e.target.closest?.('button')) return;
      if (by) {
        e.preventDefault();
        const x = (keyAt % n) + by[0], y = Math.floor(keyAt / n) + by[1];
        // The first arrow only shows the ring.
        if (keyed && x >= 0 && y >= 0 && x < n && y < n) keyAt = y * n + x;
        keyed = true; dirty = true;
      } else if (e.key === ' ') {
        e.preventDefault();
        if (e.repeat) return;
        if (keyed) tap(keyAt, false); else { keyed = true; dirty = true; }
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
    // Three points over a band, its corners rounded by the stroke round it.
    function crown(x, y, r) {
      g.beginPath();
      for (const [u, v] of CROWN_AT) g.lineTo(x + u * r, y + v * r);
      g.closePath();
    }
    function draw(now) {
      g.clearRect(0, 0, W, H);
      g.lineCap = 'round'; g.lineJoin = 'round';
      const n = p.n, side = unit * n, thick = Math.max(2.5, unit * 0.06);
      const lit = doneAt && !ctx.reduced ? 0.5 - 0.5 * Math.cos(((now - doneAt) / DONE_MS) * Math.PI * 4) : 0;
      const box = (c, by) => { const [x, y] = spot(c); return [x - unit / 2 + by, y - unit / 2 + by, unit - by * 2, unit - by * 2]; };
      g.save();
      g.beginPath(); g.roundRect(ox, oy, side, side, unit * 0.12); g.clip();
      p.colour.forEach((k, c) => { g.fillStyle = plain ? '#000' : COLOURS[k]; g.fillRect(...box(c, -0.5)); });
      // Thin lines between squares, thick ones between colours.
      const lines = (thin) => {
        g.beginPath();
        p.colour.forEach((k, c) => {
          const [x, y] = spot(c), h = unit / 2;
          if (c % n < n - 1 && (p.colour[c + 1] === k) === thin) { g.moveTo(x + h, y - h); g.lineTo(x + h, y + h); }
          if (c + n < n * n && (p.colour[c + n] === k) === thin) { g.moveTo(x - h, y + h); g.lineTo(x + h, y + h); }
        });
        g.stroke();
      };
      g.strokeStyle = plain ? '#6a6a6a' : 'rgba(11,18,38,.35)'; g.lineWidth = 1; lines(true);
      g.strokeStyle = plain ? '#fff' : EDGE; g.lineWidth = thick; lines(false);
      g.restore();
      if (plain) { g.beginPath(); g.roundRect(ox, oy, side, side, unit * 0.12); g.stroke(); }

      marks.forEach((_, c) => {
        const m = shows(c), [x, y] = spot(c);
        if (m === X) {
          const h = unit * 0.075;
          g.beginPath(); g.moveTo(x - h, y - h); g.lineTo(x + h, y + h); g.moveTo(x + h, y - h); g.lineTo(x - h, y + h);
          g.strokeStyle = '#fff'; g.lineWidth = Math.max(1.75, unit * 0.045); g.stroke();
        } else if (m === CROWN) {
          const bad = ruled(c);
          if (bad) { g.fillStyle = BAD; g.fillRect(...box(c, thick / 2)); g.strokeStyle = '#fff'; g.lineWidth = 1.5; g.strokeRect(...box(c, thick / 2 + 1.5)); }
          crown(x, y + unit * 0.015, unit * (0.27 + 0.04 * lit));
          g.strokeStyle = plain ? '#000' : EDGE; g.lineWidth = unit * 0.15; g.stroke();
          g.strokeStyle = g.fillStyle = '#fff'; g.lineWidth = unit * 0.08; g.stroke(); g.fill();
        }
      });
      const ring = (c, dash) => {
        g.beginPath(); g.roundRect(...box(c, unit * 0.12), unit * 0.14);
        g.strokeStyle = '#000'; g.lineWidth = Math.max(5, unit * 0.11); g.stroke();
        if (dash) g.setLineDash([unit * 0.14, unit * 0.12]);
        g.strokeStyle = '#fff'; g.lineWidth = Math.max(2.5, unit * 0.055); g.stroke(); g.setLineDash([]);
      };
      if (keyed && !doneAt) ring(keyAt, false);
      if (tip) ring(tip.c, true);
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
      // For tests and the guide's shots: the rules, the puzzle and what's on it, and where a square is.
      _test: { LEVELS, COLOURS, Maker, solve, logic, shuts, pointsFor, spot, shows, ruled, get puzzle() { return p; }, get marks() { return marks; }, get tip() { return tip?.c; }, get keyAt() { return keyAt; }, get level() { return level; }, get hints() { return hints; }, get done() { return !!doneAt; } },
    };
  });
})();
