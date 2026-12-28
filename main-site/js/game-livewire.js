// Live Wire, a mini game (Augy, 22 December 2026; docs/mini-games-spec.md): join each pair of matching
// symbols with a wire, and never let two wires cross. After Netflix Puzzled's Neon, with our own
// puzzles, made as you play.
//
// Rules, as Neon's own help gives them ("make connections by drawing a line between each pair of
// symbols, remembering that lines can't cross"; "tap a symbol to remove a line connected to it"):
//   - Drag from a symbol, dot to dot along the grid, to its twin. Drag back to undo, or pick a wire
//     up part way along. A tap on a symbol takes its wire off. A wire drawn over another cuts it.
//   - Every pair joined, and the puzzle's done. Filling the grid isn't asked for, but in every puzzle
//     the one way to join them all does.
//   - Portals: a wire into one comes out of the other. Lift, and carry on from there. A board can have
//     two sets, each with rings of its own shape, or be in two parts with only portals between.
//   - Mixing: a lone red circle and a lone blue square both join at a shape that's half of each, as red
//     and blue make purple. Until both are there, purple is locked: then the shape turns into a purple
//     triangle, and joins its twin. Take red or blue off, and it locks again. So purple can't cut them.
//   - Hint: a wire that has gone wrong is cut back to where it was right; with none wrong, it shows
//     where to start, or carry on, the next one.
// Netflix's help gives only the plain rules. Portals, mixing, uneven edges, holes, boards in two parts
// and the diagonal grids are from pictures of 62 of its daily boards (September to December 2026).
//
// A round is three puzzles. The first is always a plain 5 by 5. The second (about 40 dots) and third
// (about 58) are squares, or 3 times in 10 a grid of triangles, in rows or in columns (about 26 and 34
// dots), each with a twist, or none for some second ones.
//
// How a puzzle is made: a random path through every dot is cut into wires, with a few dots left out
// between them (the holes and bites), so it can be solved. Then a solver looks for any other way to join
// the pairs, and takes out a stretch of grid it needs, until there's none. Six of Neon's own boards (one
// of them diagonal), put through the same solver, are the same: one solution, through every dot, a few
// stretches missing.
//
// Points: a puzzle pays 50, 100 or 150, and up to twice that again for speed (all of it within 6, 12
// or 20 seconds, then par / seconds of it); each hint takes a quarter off, down to a quarter. So a
// round is up to 900. perCoin 36 (games.js): the best round pays 25 coins, an unhurried one about 11.
// The clock is why it has Pause; Quit is there for a puzzle that won't come.
//
// Look: neon in every theme, as the original: glowing wires and symbols on a dark teal field. Each
// pair has a colour and a shape of its own, so colour is never the only sign. A symbol is an outline until
// its wire is joined, then filled. High contrast: black, no glow. Reduced motion: the portals keep still. Keys: arrows move, Space or Enter picks a wire up
// and puts it down, Backspace takes it off, H hints. On a diagonal board the arrows across its lines lean
// right (or down), or with Shift left (or up); where there's no way on that side, they take the other.
// In step with the app's features/games/game_livewire.dart. Plain script: MiniGames.define.
(function () {
  // ---------- the rules, without the drawing (the app's LiveWire* classes, the same) ----------

  // What each of a round's three puzzles pays, and the time (seconds) within which it pays its whole
  // speed bonus.
  const LEVELS = [{ base: 50, par: 6 }, { base: 100, par: 12 }, { base: 150, par: 20 }];
  // The boards a puzzle can be. Squares: columns and rows (a board in two parts has two lots of rows).
  // Diagonal: rows, the fewest and most dots in a row, and on the board. Then the wires, the most dots
  // left out, and the fewest dots in a wire, its symbols counted; sets of portals; mix, or not.
  const FIRST = { w: 5, h: [5], wires: 4, gaps: 1, least: 4, sets: 0, mix: false };
  const SQUARE = [null, {
    plain: { w: 6, h: [7], wires: 5, gaps: 5, least: 4, sets: 0, mix: false },
    portals: { w: 6, h: [7], wires: 5, gaps: 5, least: 4, sets: 1, mix: false },
    mix: { w: 6, h: [7], wires: 6, gaps: 5, least: 4, sets: 0, mix: true },
  }, {
    portals: { w: 7, h: [9], wires: 8, gaps: 7, least: 4, sets: 1, mix: false },
    two: { w: 7, h: [9], wires: 8, gaps: 5, least: 4, sets: 2, mix: false },
    parts: { w: 7, h: [4, 4], wires: 7, gaps: 3, least: 4, sets: 2, mix: false },
    mix: { w: 7, h: [9], wires: 8, gaps: 7, least: 4, sets: 0, mix: true },
  }];
  const DIAGONAL = [null, {
    plain: { rows: 6, row: [3, 6], dots: [25, 29], wires: 5, gaps: 2, least: 3, sets: 0, mix: false },
    portals: { rows: 6, row: [3, 6], dots: [25, 29], wires: 4, gaps: 2, least: 3, sets: 1, mix: false },
    mix: { rows: 6, row: [3, 6], dots: [25, 29], wires: 5, gaps: 2, least: 3, sets: 0, mix: true },
  }, {
    portals: { rows: 7, row: [3, 7], dots: [33, 39], wires: 6, gaps: 3, least: 3, sets: 1, mix: false },
    two: { rows: 7, row: [3, 7], dots: [33, 39], wires: 6, gaps: 2, least: 3, sets: 2, mix: false },
    mix: { rows: 7, row: [3, 7], dots: [33, 39], wires: 7, gaps: 3, least: 3, sets: 0, mix: true },
  }];
  // How often each comes: a diagonal board 3 times in 10, as Neon's do about 1 in 4; then the twist, by
  // these shares.
  const ODDS = 0.3;
  const SHARES = [null, { plain: 4, portals: 3, mix: 3 }, { portals: 7, two: 3, parts: 4, mix: 6 }];
  const ACROSS = 6; // a diagonal board's width at most, in steps, so its dots stay apart on a phone
  const PORTALS_APART = 4; // steps between a set's two portals, at least
  const SOLVE_CAP = 8000; // steps before the solver gives a puzzle up (the generator deals another)

  // The spec of a round's i-th puzzle. want, for tests and the guide's shots: { diagonal, twist }.
  let want = null;
  function specFor(i, random) {
    if (!i) return FIRST;
    const table = (want?.diagonal ?? random() < ODDS) ? DIAGONAL[i] : SQUARE[i];
    if (want?.twist && table[want.twist]) return table[want.twist];
    const names = Object.keys(table);
    let at = random() * names.reduce((n, x) => n + SHARES[i][x], 0);
    return table[names.find((x) => (at -= SHARES[i][x]) < 0) || names[0]];
  }

  // A board, before it's a puzzle: xy, where each dot is, a step apart (a diagonal one's rows are ROW
  // apart); near, each dot's neighbours; paths, for each of its parts a plain path through every dot.
  // A puzzle: xy; adj, each dot's neighbours along the grid (one left out has none); pairs, the two
  // symbols of each wire; portals, sets of two dots joined through the air; mix, or null: the wires
  // red, blue and purple, where red's and blue's second symbol is purple's first; wires, its one
  // solution; diagonal or not, and flip if a diagonal one goes in columns, not rows.
  const ROW = Math.sqrt(3) / 2;
  const edgeKey = (a, b) => (a < b ? a * 1000 + b : b * 1000 + a);

  // Whether a wire is a mix's red or blue, which ends at purple's first symbol, not at one of its own.
  const feeds = (p, k) => !!p.mix && (k === p.mix.red || k === p.mix.blue);

  // Every way to join all the pairs with no two wires on a dot, up to `limit`; null past SOLVE_CAP.
  function solve(p, limit) {
    const { adj, pairs, portals } = p;
    const n = adj.length, k = pairs.length;
    const used = new Uint8Array(n), seen = new Int32Array(n), stack = new Int32Array(n * 2);
    const jump = new Int32Array(n).fill(-1);
    for (const [a, b] of portals) { jump[a] = b; jump[b] = a; }
    for (const [a, b] of pairs) { used[a] = 1; used[b] = 1; }
    let stamp = 0, steps = 0;
    const found = [], wires = pairs.map(([a]) => [a]);
    // Whether every pair still open can be joined on its own, past what's drawn.
    function open(i) {
      for (let j = i; j < k; j++) {
        const from = j === i ? wires[i][wires[i].length - 1] : pairs[j][0];
        let top = 0, ok = false;
        stamp++;
        seen[from] = stamp; stack[top++] = from;
        while (top && !ok) {
          const c = stack[--top];
          for (const m of adj[c]) {
            if (m === pairs[j][1]) { ok = true; break; }
            if (used[m] || seen[m] === stamp) continue;
            seen[m] = stamp; stack[top++] = m;
          }
          const q = jump[c];
          if (!ok && q >= 0 && c !== from && !used[q] && seen[q] !== stamp) { seen[q] = stamp; stack[top++] = q; }
        }
        if (!ok) return false;
      }
      return true;
    }
    function go(i) {
      if (found.length >= limit || steps > SOLVE_CAP) return;
      steps++;
      if (!open(i)) return;
      const wire = wires[i], tip = wire[wire.length - 1];
      for (const m of adj[tip]) {
        if (m === pairs[i][1]) {
          wire.push(m);
          if (i + 1 === k) found.push(wires.map((x) => x.slice())); else go(i + 1);
          wire.pop();
        } else if (!used[m]) {
          const q = jump[m];
          if (q >= 0 && used[q]) continue;
          used[m] = 1; wire.push(m);
          if (q >= 0) { used[q] = 1; wire.push(q); }
          go(i);
          if (q >= 0) { used[q] = 0; wire.pop(); }
          used[m] = 0; wire.pop();
        }
      }
    }
    go(0);
    return steps > SOLVE_CAP ? null : found;
  }

  // A board of squares, w wide, in one part or in two with a row's gap between.
  function squares({ w, h }) {
    const xy = [], near = [], paths = [];
    let top = 0;
    for (const rows of h) {
      const first = xy.length, path = [];
      for (let y = 0; y < rows; y++) for (let x = 0; x < w; x++) {
        const c = first + y * w + x, out = [];
        if (y) out.push(c - w);
        if (x + 1 < w) out.push(c + 1);
        if (y + 1 < rows) out.push(c + w);
        if (x) out.push(c - 1);
        xy.push([x, top + y]);
        near.push(out);
        path.push(first + y * w + (y % 2 ? w - 1 - x : x));
      }
      paths.push(path);
      top += rows + 1;
    }
    return { xy, near, paths, diagonal: false, flip: false };
  }

  // A board of triangles with an uneven edge. Each row is half a step off the last. At one end, by
  // turns, it's only that half step, so a to and fro path can turn there; the other end goes where it
  // likes. So there's always a path through every dot. Half of them go in columns instead.
  function triangles({ rows, row: [few, many], dots: [low, high] }, random) {
    for (;;) {
      const spans = [[0, 2 * (few - 1 + Math.floor(random() * (many - few + 1)))]]; // in half steps
      const side = random() < 0.5 ? 0 : 1;
      for (let y = 1; y < rows; y++) {
        const turn = random() < 0.5 ? -1 : 1, free = [-3, -1, 1, 3][Math.floor(random() * 4)];
        const [l, r] = spans[y - 1];
        spans.push((y + side) % 2 ? [l + turn, r + free] : [l + free, r + turn]);
      }
      const left = Math.min(...spans.map((s) => s[0])), right = Math.max(...spans.map((s) => s[1]));
      const lens = spans.map(([l, r]) => (r - l) / 2 + 1), n = lens.reduce((a, b) => a + b, 0);
      if (right - left > ACROSS * 2 || n < low || n > high || lens.some((m) => m < few || m > many)) continue;
      const flip = random() < 0.5;
      const xy = [], path = [], at = new Map();
      spans.forEach(([l, r], y) => {
        const line = [];
        for (let x = l; x <= r; x += 2) {
          at.set(y * 100 + x - left, xy.length);
          line.push(xy.length);
          xy.push(flip ? [y * ROW, (x - left) / 2] : [(x - left) / 2, y * ROW]);
        }
        if ((y + 1 + side) % 2) line.reverse();
        path.push(...line);
      });
      const near = [];
      spans.forEach(([l, r], y) => {
        for (let x = l; x <= r; x += 2) {
          const out = [];
          for (const [a, b] of [[-1, -1], [1, -1], [2, 0], [1, 1], [-1, 1], [-2, 0]]) {
            const u = x + a - left, m = u < 0 ? undefined : at.get((y + b) * 100 + u);
            if (m !== undefined) out.push(m);
          }
          near.push(out);
        }
      });
      return { xy, near, paths: [path], diagonal: true, flip };
    }
  }

  // A random path through every dot of a part: the plain one, shuffled by "backbites" (an end reaches
  // to a neighbour, and the path from there turns round).
  function wander(near, plain, random) {
    const path = plain.slice(), n = path.length, last = n - 1;
    const at = new Map(path.map((c, i) => [c, i]));
    const flip = (i, j) => { for (; i < j; i++, j--) { const t = path[i]; path[i] = path[j]; path[j] = t; at.set(path[i], i); at.set(path[j], j); } };
    for (let i = 0; i < n * 12; i++) {
      const head = random() < 0.5;
      const opts = near[head ? path[0] : path[last]];
      const j = at.get(opts[Math.floor(random() * opts.length)]);
      if (head) { if (j > 1) flip(0, j - 1); } else if (j < last - 1) flip(j + 1, last);
    }
    return path;
  }
  // Whether b is fewer than `steps` steps from a.
  function within(near, a, b, steps) {
    let edge = [a];
    const seen = new Set(edge);
    for (let i = 0; i < steps; i++) {
      if (edge.includes(b)) return true;
      const next = [];
      for (const c of edge) for (const m of near[c]) if (!seen.has(m)) { seen.add(m); next.push(m); }
      edge = next;
    }
    return false;
  }
  const pick = (random, list) => list[Math.floor(random() * list.length)];

  // The paths cut into pieces at random, a few dots left out here and there between them (holes, and
  // bites out of the edge), then the pieces made into wires; or null if this cut won't do.
  function cut(spec, paths, near, random) {
    const { wires: count, sets, least, mix } = spec;
    const pieces = count + sets, all = paths.reduce((n, x) => n + x.length, 0);
    let parts = [];
    let left = Math.floor(random() * (spec.gaps + 1)), over = pieces;
    paths.forEach((path, i) => {
      const lastPath = i === paths.length - 1;
      const n = lastPath ? over : Math.round((pieces * path.length) / all);
      over -= n;
      // The dots left out, up to three together.
      const gaps = lastPath ? left : Math.floor(left / 2), skip = Array(n + 1).fill(0);
      left -= gaps;
      for (let g = gaps; g > 0;) { const run = Math.min(g, 1 + Math.floor(random() * 3)); skip[Math.floor(random() * (n + 1))] += run; g -= run; }
      const len = Array(n).fill(least);
      for (let spare = path.length - gaps - n * least; spare > 0; spare--) len[Math.floor(random() * n)]++;
      let at = 0;
      for (let j = 0; j < n; j++) {
        at += skip[j];
        parts.push({ part: i, dots: path.slice(at, at + len[j]) });
        at += len[j];
      }
    });
    const either = (x) => (random() < 0.5 ? x : x.slice().reverse());
    const take = (list) => { const x = pick(random, list); parts = parts.filter((y) => y !== x); return x; };
    // A set of portals makes two pieces one wire, across the gap where the board is in two parts.
    const portals = [], wires = [];
    for (let s = 0; s < sets; s++) {
      const a = take(parts), rest = parts.filter((x) => paths.length < 2 || x.part !== a.part);
      if (!rest.length) return null;
      const b = take(rest), A = either(a.dots), B = either(b.dots), gate = [A[A.length - 1], B[0]];
      if (within(near, gate[0], gate[1], PORTALS_APART)) return null;
      portals.push(gate);
      wires.push([...A, ...B]);
    }
    // A mix: a purple piece, and at one end of it the ends of two others, red and blue.
    let mixed = null;
    if (mix) {
      const ways = [];
      for (const x of parts) for (const purple of [x.dots, x.dots.slice().reverse()]) {
        const hub = purple[0], arms = [];
        for (const y of parts) if (y !== x) for (const arm of [y.dots, y.dots.slice().reverse()]) {
          if (near[hub].includes(arm[arm.length - 1]) && !near[hub].includes(arm[0])) arms.push({ y, arm });
        }
        for (const a of arms) for (const b of arms) if (a.y !== b.y) ways.push({ x, purple, a, b });
      }
      if (!ways.length) return null;
      const w = pick(random, ways), hub = w.purple[0];
      parts = parts.filter((y) => y !== w.x && y !== w.a.y && y !== w.b.y);
      mixed = { red: wires.length, blue: wires.length + 1, purple: wires.length + 2 };
      wires.push([...w.a.arm, hub], [...w.b.arm, hub], w.purple);
    }
    for (const x of parts) wires.push(x.dots);
    if (wires.some((x) => near[x[0]].includes(x[x.length - 1]))) return null;
    // The shortcuts inside a wire: each must lose its stretch of the grid, so the fewer the better.
    let shortcuts = 0;
    for (const x of wires) {
      const pos = new Map(x.map((c, k) => [c, k]));
      for (const [c, k] of pos) for (const m of near[c]) if (pos.get(m) > k + 1) shortcuts++;
    }
    return { wires, portals, mix: mixed, shortcuts };
  }

  // Makes a puzzle, a try at a time, so a slow phone never stops for long: step() until it says it's
  // done, then puzzle. Solvable, as its wires are laid first, and in one way only: while the solver
  // finds another way, a stretch of the grid that way needs, and the wires don't, is taken out. Of a
  // few tries, the one that lost the least. A diagonal one gets fewer tries, or its wires come out too
  // straight: there each bend needs a stretch taken out.
  class Maker {
    constructor(spec, random) {
      this.spec = spec;
      this.random = random;
      this.square = spec.rows ? null : squares(spec);
      this.most = spec.rows ? 6 : 12;
      this.cuts = spec.rows ? 12 : 40;
      this.puzzle = null;
      this.tries = 0;
    }
    get done() { return this.tries >= this.most && !!this.puzzle; }
    step() {
      if (this.done) return true;
      this.tries++;
      const { spec, random, puzzle: best } = this;
      const board = this.square || triangles(spec, random), { near } = board;
      let c = null, paths = null;
      for (let i = 0; i < this.cuts; i++) {
        if (i % 8 === 0) paths = board.paths.map((x) => wander(near, x, random));
        const x = cut(spec, paths, near, random);
        if (x && (!c || x.shortcuts < c.shortcuts)) c = x;
      }
      if (!c || (best && c.shortcuts >= best.lost)) return this.done;
      const on = new Set(c.wires.flat());
      const p = {
        xy: board.xy, diagonal: board.diagonal, flip: board.flip, portals: c.portals, mix: c.mix, wires: c.wires, lost: 0,
        adj: near.map((ms, a) => (on.has(a) ? ms.filter((m) => on.has(m)) : [])),
        pairs: c.wires.map((x) => [x[0], x[x.length - 1]]),
      };
      const mine = new Set();
      for (const x of c.wires) for (let i = 1; i < x.length; i++) mine.add(edgeKey(x[i - 1], x[i]));
      for (;;) {
        const ways = solve(p, 6);
        if (!ways) return this.done;
        const count = new Map();
        for (const way of ways) for (const x of way) for (let i = 1; i < x.length; i++) {
          const e = edgeKey(x[i - 1], x[i]);
          if (!mine.has(e) && p.adj[x[i - 1]].includes(x[i])) count.set(e, (count.get(e) || 0) + 1);
        }
        if (!count.size) {
          // Another way along the wires' own stretches: there's nothing to take out.
          if (ways.length !== 1) return this.done;
          break;
        }
        // The stretch most of the other ways need.
        const [e] = [...count].reduce((a, b) => (b[1] > a[1] ? b : a));
        const a = Math.floor(e / 1000), b = e % 1000;
        p.adj[a] = p.adj[a].filter((m) => m !== b);
        p.adj[b] = p.adj[b].filter((m) => m !== a);
        p.lost++;
        if (best && p.lost >= best.lost) return this.done;
      }
      this.puzzle = p;
      return this.done;
    }
    finish() { while (!this.step()); return this.puzzle; }
  }

  // What a puzzle pays: its base, and up to twice that again for speed, all of it within par and less
  // the longer it took. Each hint takes a quarter off, down to a quarter.
  const pointsFor = (level, seconds, hints) =>
    Math.round(level.base * (1 + 2 * Math.min(1, level.par / Math.max(1, seconds))) * Math.max(0.25, 1 - 0.25 * hints));

  // ---------- the look ----------

  // Shape, then colour: each at least 3:1 on the field. The first three are a mix's: red, blue, purple.
  const KINDS = [
    ['circle', '#ff5070'], ['square', '#5b9dff'], ['triangle', '#c07bff'], ['diamond', '#22e052'],
    ['pentagon', '#ffe100'], ['wedge', '#ff7a1f'], ['hexagon', '#ee4fe6'], ['octagon', '#22dcf2'],
  ];
  const FIELD = ['#164c46', '#0e2f2c', '#070d0d']; // the field, from its top middle outwards
  const PORTAL = ['#bff5ee', '#ffd7a3']; // a portal no wire has reached, in the first set and the second
  const GLOW = [4.6, 4, 3.4, 2.8, 2.3, 1.8, 1.4]; // the glow's lines, in a wire's widths
  const LOCK = '#a8b5b2'; // what's locked, in a mix
  const DONE_MS = 1100; // a solved puzzle on show before the next
  const TIP_MS = 3500; // a hint on show

  // A shape's outline round (0, 0), about r in size: points for a polygon, or null for the circle.
  function outline(kind, r) {
    const poly = (n, turn, k = 1) => Array.from({ length: n }, (_, i) => { const a = turn + (i * 2 * Math.PI) / n; return [Math.cos(a) * r * k, Math.sin(a) * r * k]; });
    if (kind === 'square') return poly(4, Math.PI / 4, 1.22);
    if (kind === 'triangle') return poly(3, -Math.PI / 2, 1.24).map(([x, y]) => [x, y + r * 0.2]);
    if (kind === 'wedge') return poly(3, Math.PI / 2, 1.24).map(([x, y]) => [x, y - r * 0.2]);
    if (kind === 'diamond') return poly(4, 0, 1.12);
    if (kind === 'pentagon') return poly(5, -Math.PI / 2, 1.1);
    if (kind === 'hexagon') return poly(6, -Math.PI / 2, 1.06);
    if (kind === 'octagon') return poly(8, Math.PI / 8, 1.04);
    return null;
  }

  // ---------- the round ----------

  MiniGames.define('livewire', (ctx) => {
    const field = ctx.field;
    const plain = document.documentElement.dataset.contrast === 'more';
    const style = document.createElement('style');
    style.textContent = `
      .lwWrap{position:absolute;inset:0;display:flex;flex-direction:column;background:${plain ? '#000' : `radial-gradient(120% 75% at 50% 0,${FIELD.join(',')})`};color:#eafffb}
      .lwBoard{flex:1;min-height:0;position:relative}
      .lwBoard canvas{position:absolute;inset:0;width:100%;height:100%;touch-action:none}
      .lwFoot{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:0 10px 10px 14px;min-height:40px}
      .lwAt{display:flex;flex-direction:column;white-space:nowrap;font-size:.85rem;line-height:1.25}
      .lwTime{font-weight:700;font-variant-numeric:tabular-nums}
      .lwNote{height:2.5em;margin:6px 12px 0;display:flex;align-items:center;justify-content:center;text-align:center;font-size:.85rem;line-height:1.2;overflow:hidden}
      .lwHint{font:inherit;font-size:.9rem;font-weight:700;color:#eafffb;background:rgba(255,255,255,.12);border:1px solid rgba(234,255,251,.55);border-radius:999px;min-height:40px;padding:0 16px;cursor:pointer;white-space:nowrap}
      .lwHint:focus-visible{outline:3px solid #eafffb;outline-offset:2px}`;
    const wrap = document.createElement('div');
    wrap.className = 'lwWrap';
    wrap.innerHTML = '<div class="lwNote" aria-live="polite"></div><div class="lwBoard"><canvas role="img"></canvas></div><div class="lwFoot"><span class="lwAt"><span class="lwNo"></span><span class="lwTime"></span></span><button class="lwHint" type="button"></button></div>';
    field.append(style, wrap);
    const canvas = wrap.querySelector('canvas');
    const [atEl, timeEl, noteEl, hintEl] = ['.lwNo', '.lwTime', '.lwNote', '.lwHint'].map((s) => wrap.querySelector(s));
    canvas.setAttribute('aria-label', ctx.tr('games.livewire.label', 'Live Wire board. Drag from a symbol to its twin, or use the arrow keys (with Shift to lean the other way on a diagonal board), and Space to pick a wire up.'));
    hintEl.textContent = ctx.tr('games.livewire.help', 'Hint');
    const g = canvas.getContext('2d');

    let level = 0, score = 0, hints = 0;
    let p = null, wires = [], sym = new Map(), kinds = [], jump = new Map();
    let maker = new Maker(specFor(0, ctx.random), ctx.random), making = 0;
    let clock = 0, last = 0, paused = false, dead = false;
    let raf = 0, dirty = true, doneAt = 0, timer = 0, pausedAt = 0;
    let drag = null; // { id, k, at, moved, x, y }
    let keyAt = 0, keyed = false, held = -1; // the keyboard's dot, and the wire it's drawing
    let tip = null; // a hint on show: { k, dots, until }
    let W = 1, H = 1, unit = 1, ox = 0, oy = 0;

    // Where the wire k ends, from where it starts; and whether it does.
    const end = (k, from) => p.pairs[k][from === p.pairs[k][0] ? 1 : 0];
    const joined = (k) => { const x = wires[k]; return x.length > 1 && end(k, x[0]) === x[x.length - 1]; };
    // Whether the wire k is a mix's purple, still waiting for red and blue; and its wire gone if it's there.
    const locked = (k) => k === p.mix?.purple && !(joined(p.mix.red) && joined(p.mix.blue));
    const relock = () => { if (p.mix && locked(p.mix.purple)) wires[p.mix.purple] = []; };
    const spot = (c) => [ox + p.xy[c][0] * unit, oy + p.xy[c][1] * unit];

    // The same words again are left alone, or a screen reader says them at every step.
    function say(text) { if (noteEl.textContent !== text) noteEl.textContent = text; }
    // A mix's rule stays up until purple is unlocked: a lone circle and square look like a mistake without it.
    const rule = () => (p.mix && locked(p.mix.purple) ? ctx.tr('games.livewire.mix', 'Join red and blue at the two-coloured shape to unlock purple.') : '');

    function deal() {
      p = maker.finish();
      wires = p.pairs.map(() => []);
      // Each symbol's wire: where a mix's three meet is purple's.
      sym = new Map(p.pairs.flatMap(([a, b], k) => [[a, k], ...(feeds(p, k) ? [] : [[b, k]])]));
      jump = new Map(p.portals.flatMap(([a, b]) => [[a, b], [b, a]]));
      const order = KINDS.map((_, i) => i);
      for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(ctx.random() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
      const free = p.mix ? order.filter((i) => i > 2) : order;
      const own = p.mix ? { [p.mix.red]: 0, [p.mix.blue]: 1, [p.mix.purple]: 2 } : {};
      let at = 0;
      kinds = p.pairs.map((_, k) => KINDS[own[k] ?? free[at++]]);
      hints = 0; clock = 0; last = 0; doneAt = 0; drag = null; held = -1; tip = null;
      keyAt = p.pairs[0][0];
      say(level === 0 ? ctx.tr('games.livewire.start', 'Join each pair. No crossing.') : p.mix ? rule() : p.portals.length ? ctx.tr('games.livewire.portals', 'Into one portal, out of the other.') : '');
      atEl.textContent = ctx.tr('games.livewire.stat', '{n} of {total}', { n: level + 1, total: LEVELS.length });
      // The next one is made while this one is played, a try at a time.
      maker = level + 1 < LEVELS.length ? new Maker(specFor(level + 1, ctx.random), ctx.random) : null;
      clearTimeout(making);
      const more = () => { if (!dead && maker && !maker.step()) making = setTimeout(more, 60); };
      if (maker) making = setTimeout(more, 400);
      size();
    }

    // ---------- the wires ----------

    // A wire kept up to its i-th dot: never left inside a portal, with its other side gone.
    function keep(k, i) {
      const x = wires[k];
      if (jump.has(x[i]) && x[i + 1] === jump.get(x[i])) i++;
      x.length = i + 1;
    }
    // Whatever wire is on this dot is cut just before it. A symbol's are left: a mix has three.
    function free(c, but) {
      if (sym.has(c)) return;
      wires.forEach((x, k) => {
        const i = k === but ? -1 : x.indexOf(c);
        if (i < 0) return;
        x.length = i;
        if (i && jump.has(x[i - 1]) && x[i - 2] !== jump.get(x[i - 1])) x.length = i - 1;
        if (x.length < 2) x.length = 0;
      });
    }
    // The wire k taken on (or back) to the next dot. True if it went.
    function reach(k, c) {
      const x = wires[k], tail = x[x.length - 1];
      if (!x.length || c === tail) return false;
      const i = x.indexOf(c);
      if (i >= 0) {
        const n = x.length;
        keep(k, i);
        relock();
        return x.length !== n;
      }
      if (joined(k) || !p.adj[tail].includes(c)) return false;
      if (sym.has(c) && end(k, x[0]) !== c) return false;
      // Purple can't cut red or blue: it would lock itself.
      if (k === p.mix?.purple && !sym.has(c) && wires.some((w, j) => feeds(p, j) && w.includes(c))) return false;
      const q = jump.get(c);
      free(c, k);
      x.push(c);
      if (q !== undefined) { free(q, k); x.push(q); }
      relock();
      return true;
    }
    // Something moved: the buzz, and whether the puzzle's done.
    function moved(k) {
      dirty = true;
      tip = null;
      say(rule());
      if (!joined(k)) { ctx.haptic('tap'); return; }
      held = -1;
      if (wires.every((_, j) => joined(j))) solved(); else ctx.haptic('hit');
    }
    function solved() {
      const seconds = clock / 1000;
      const got = pointsFor(LEVELS[level], seconds, hints);
      score += got;
      doneAt = performance.now();
      drag = null;
      ctx.score(score);
      ctx.haptic('win');
      say(ctx.tr('games.livewire.solved', 'Lit up! +{n}', { n: got }));
      timer = setTimeout(next, DONE_MS);
    }
    function next() {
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

    // How many of a wire's dots are right: along the solution, from whichever symbol it starts at.
    function right(k) {
      const x = wires[k], way = p.wires[k][0] === x[0] ? p.wires[k] : p.wires[k].slice().reverse();
      let i = 0;
      while (i < x.length && x[i] === way[i]) i++;
      return { i, way };
    }
    function hint() {
      if (dead || paused || doneAt) return;
      hints++;
      drag = null; held = -1;
      const off = wires.map((x, k) => k).filter((k) => wires[k].length && right(k).i < wires[k].length);
      if (off.length) {
        for (const k of off) { keep(k, right(k).i - 1); if (wires[k].length < 2) wires[k].length = 0; }
        relock();
        say(ctx.tr('games.livewire.wrong', 'A wire went wrong. Cut back to where it was right.'));
        tip = null;
      } else {
        const k = wires.findIndex((_, j) => !joined(j));
        const from = Math.max(0, wires[k].length - 1), way = right(k).way;
        // From where it is, on for three dots (and through a portal).
        const dots = (wires[k].length ? way : p.wires[k]).slice(from, from + 4);
        tip = { k, dots, until: performance.now() + TIP_MS };
        say(ctx.tr('games.livewire.next', 'Try this one next.'));
      }
      ctx.haptic('tap');
      dirty = true;
    }

    // ---------- touch, mouse and keys ----------

    // The nearest dot to a point, if the point is close enough to mean it.
    function dotAt(x, y, within) {
      let best = -1, least = unit * within;
      p.adj.forEach((ms, c) => {
        if (!ms.length) return;
        const [u, v] = spot(c), far = Math.hypot(x - u, y - v);
        if (far <= least) { best = c; least = far; }
      });
      return best;
    }
    const pointOf = (e) => { const q = canvas.getBoundingClientRect(); return [e.clientX - q.left, e.clientY - q.top]; };
    const apart = (a, b) => Math.hypot(p.xy[a][0] - p.xy[b][0], p.xy[a][1] - p.xy[b][1]);
    const live = () => !dead && !paused && !doneAt;

    function onDown(e) {
      if (drag || e.button > 0 || !live()) return;
      const [x, y] = pointOf(e), c = dotAt(x, y, 0.71);
      if (c < 0) return;
      const k = sym.has(c) ? sym.get(c) : wires.findIndex((w) => w.includes(c));
      if (k < 0) return;
      try { canvas.setPointerCapture(e.pointerId); } catch { /* still followed on the board */ }
      keyed = false; held = -1;
      drag = { id: e.pointerId, k, at: c, moved: false, x, y };
      dirty = true;
    }
    // The first step away from where it was picked up: a symbol starts its wire anew, a dot along a
    // wire takes the wire up from there.
    function pickUp(k, c) {
      if (sym.has(c)) wires[k] = [c]; else keep(k, wires[k].indexOf(c));
      relock();
    }
    function toward(c, x, y) {
      const d = drag;
      if (c < 0 || c === d.at) return;
      if (locked(d.k)) { d.moved = true; return; }
      if (!d.moved) { pickUp(d.k, d.at); d.moved = dirty = true; }
      const wire = wires[d.k], from = wire[wire.length - 1];
      let went = reach(d.k, c);
      if (!went && !wire.includes(c) && apart(from, c) > 1.1 && apart(from, c) < 1.8) {
        // A corner cut by the finger (across a square, or two triangles): round by the dot it passed nearer.
        const by = p.adj[from].filter((m) => p.adj[m].includes(c) && !jump.has(m) && (!sym.has(m) || sym.get(m) === d.k));
        by.sort((a, b) => { const [ax, ay] = spot(a), [bx, by_] = spot(b); return Math.hypot(ax - x, ay - y) - Math.hypot(bx - x, by_ - y); });
        if (by.length && reach(d.k, by[0])) went = reach(d.k, c) || true;
      }
      d.at = c;
      if (went) moved(d.k);
    }
    function onMove(e) {
      if (!drag || e.pointerId !== drag.id || !live()) return;
      const [x, y] = pointOf(e);
      // A quick finger skips dots: go along the line it took.
      const n = Math.max(1, Math.ceil(Math.hypot(x - drag.x, y - drag.y) / (unit * 0.25)));
      const x0 = drag.x, y0 = drag.y;
      for (let i = 1; i <= n && drag; i++) {
        const px = x0 + ((x - x0) * i) / n, py = y0 + ((y - y0) * i) / n;
        toward(dotAt(px, py, 0.45), px, py);
      }
      if (drag) { drag.x = x; drag.y = y; }
    }
    function onUp(e) {
      if (!drag || e.pointerId !== drag.id) return;
      const d = drag;
      drag = null;
      dirty = true;
      if (!live()) return;
      if (e.type === 'pointerup' && !d.moved && sym.has(d.at)) takeOff(d.k, d.at);
      else if (wires[d.k].length < 2) wires[d.k] = [];
    }
    // A symbol's wire taken off; where a mix's three meet, with none of purple's own, red's and blue's.
    function takeOff(k, c) {
      const off = wires[k].length > 1 ? [k] : wires.map((_, j) => j).filter((j) => wires[j].includes(c));
      if (!off.length) return;
      for (const j of off) wires[j] = [];
      relock();
      tip = null;
      say(rule());
    }
    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointercancel', onUp);
    // By pointer, the focus goes back: Space is for the wires.
    hintEl.addEventListener('click', (e) => { if (e.detail) hintEl.blur(); hint(); });

    // The next dot that way, over any gap: along its line, or in the nearest line across.
    function beside(c, by, lean) {
      const d = by[0] ? 0 : 1, way = by[d], here = p.xy[c];
      let best = c, least = Infinity;
      p.adj.forEach((ms, m) => {
        const far = (p.xy[m][d] - here[d]) * way, off = p.xy[m][1 - d] - here[1 - d];
        if (!ms.length || far < 0.1 || (!lean && Math.abs(off) > 0.1)) return;
        const n = far * 100 + Math.abs(off - lean / 2);
        if (n < least) { best = m; least = n; }
      });
      return best;
    }

    function onKey(e) {
      if (drag || !live() || e.ctrlKey || e.metaKey || e.altKey || e.target.closest?.('input, textarea')) return;
      const by = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
      if ((e.key === ' ' || e.key === 'Enter') && e.target.closest?.('button')) return;
      if (e.repeat && !by && e.key !== 'Backspace') { if (e.key === ' ') e.preventDefault(); return; }
      if (by) {
        e.preventDefault();
        keyed = true; dirty = true;
        // Across a diagonal board's lines, its dots lie between each other's, so the arrow leans.
        const across = p.diagonal && (p.flip ? by[0] : by[1]), leans = across ? (e.shiftKey ? [-1, 1] : [1, -1]) : [0];
        if (held >= 0) {
          const k = held, [x, y] = p.xy[keyAt];
          for (const lean of leans) {
            const u = x + by[0] * (across ? ROW : 1) + (by[0] ? 0 : lean / 2), v = y + by[1] * (across ? ROW : 1) + (by[1] ? 0 : lean / 2);
            const c = p.xy.findIndex((q) => Math.hypot(q[0] - u, q[1] - v) < 0.1);
            if (c >= 0 && reach(k, c)) { keyAt = wires[k][wires[k].length - 1]; moved(k); return; }
          }
          return;
        }
        keyAt = beside(keyAt, by, leans[0]);
      } else if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        keyed = true; dirty = true;
        if (held >= 0) { if (wires[held].length < 2) wires[held] = []; held = -1; return; }
        const k = sym.has(keyAt) ? sym.get(keyAt) : wires.findIndex((w) => w.includes(keyAt));
        if (k < 0 || locked(k)) return;
        pickUp(k, keyAt);
        keyAt = wires[k][wires[k].length - 1];
        held = k;
        tip = null;
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        const k = held >= 0 ? held : sym.has(keyAt) ? sym.get(keyAt) : wires.findIndex((w) => w.includes(keyAt));
        if (k >= 0) { takeOff(k, keyAt); held = -1; keyed = true; dirty = true; }
      } else if (e.key === 'h' || e.key === 'H') hint();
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
      const on = p.xy.filter((_, c) => p.adj[c].length), side = (d) => [Math.min(...on.map((q) => q[d])), Math.max(...on.map((q) => q[d]))];
      const [l, t, r2, b] = [side(0)[0], side(1)[0], side(0)[1], side(1)[1]];
      unit = Math.min(W / (r2 - l + 1.05), H / (b - t + 1.05), 72);
      ox = (W - unit * (l + r2)) / 2;
      oy = (H - unit * (t + b)) / 2;
      dirty = true;
      draw(performance.now());
    }
    // A line through dots, broken where a portal carries it.
    function trace(dots) {
      g.beginPath();
      dots.forEach((c, i) => {
        const [x, y] = spot(c);
        if (i && jump.get(c) !== dots[i - 1]) g.lineTo(x, y); else g.moveTo(x, y);
      });
    }
    function shape(kind, x, y, r) {
      g.beginPath();
      const pts = outline(kind, r);
      if (!pts) g.arc(x, y, r, 0, Math.PI * 2);
      else { pts.forEach(([a, b], i) => (i ? g.lineTo(x + a, y + b) : g.moveTo(x + a, y + b))); g.closePath(); }
    }
    // The path just made, as a neon tube.
    function tube(colour, thin, lit) {
      g.strokeStyle = colour;
      if (!plain) for (const m of GLOW) { g.globalAlpha = 0.07 * (1 + lit); g.lineWidth = thin * m * 1.8; g.stroke(); }
      g.globalAlpha = 1; g.lineWidth = thin; g.stroke();
    }
    // Where a mix's three meet, until red and blue are there: half red's circle, half blue's square, each
    // filled as its wire comes, and a grey triangle for what they'll make.
    function meeting(x, y, r, thin) {
      for (const k of [p.mix.red, p.mix.blue]) {
        g.beginPath();
        if (k === p.mix.red) g.arc(x, y, r, Math.PI, Math.PI * 2);
        else { g.moveTo(x - r, y); g.lineTo(x - r, y + r); g.lineTo(x + r, y + r); g.lineTo(x + r, y); }
        if (joined(k)) { g.fillStyle = kinds[k][1]; g.fill(); }
        tube(kinds[k][1], thin, 0);
      }
      shape('triangle', x, y, r * 0.55);
      g.fillStyle = LOCK; g.fill();
      g.strokeStyle = FIELD[2]; g.lineWidth = thin * 0.8; g.stroke();
    }
    // Purple's other symbol until then: a grey triangle with a padlock.
    function padlock(x, y, r, thin) {
      shape('triangle', x, y, r);
      g.fillStyle = plain ? '#000' : '#1b2827'; g.fill();
      g.strokeStyle = LOCK; g.lineWidth = thin; g.stroke();
      g.lineWidth = thin * 0.8;
      g.beginPath(); g.rect(x - r * 0.28, y, r * 0.56, r * 0.42);
      g.moveTo(x - r * 0.17, y); g.lineTo(x - r * 0.17, y - r * 0.16); g.arc(x, y - r * 0.16, r * 0.17, Math.PI, Math.PI * 2); g.lineTo(x + r * 0.17, y);
      g.moveTo(x, y + r * 0.15); g.lineTo(x, y + r * 0.27);
      g.stroke();
    }
    function pip(x, y, r) { g.beginPath(); g.moveTo(x, y - r); g.lineTo(x + r, y); g.lineTo(x, y + r); g.lineTo(x - r, y); g.closePath(); g.fill(); }

    function draw(now) {
      g.clearRect(0, 0, W, H);
      g.lineCap = 'round'; g.lineJoin = 'round';
      const lit = doneAt ? (ctx.reduced ? 1 : 0.5 - 0.5 * Math.cos(((now - doneAt) / DONE_MS) * Math.PI * 4)) : 0;
      const wide = Math.max(3, unit * 0.11), r = unit * 0.31;
      // The grid.
      g.strokeStyle = plain ? '#8a8a8a' : 'rgba(191,245,238,0.3)';
      g.lineWidth = Math.max(1.5, unit * 0.045);
      g.beginPath();
      p.adj.forEach((ms, a) => { for (const b of ms) if (b > a) { const [x, y] = spot(a), [u, v] = spot(b); g.moveTo(x, y); g.lineTo(u, v); } });
      g.stroke();
      g.fillStyle = plain ? '#ffffff' : 'rgba(191,245,238,0.75)';
      p.adj.forEach((ms, a) => { if (ms.length) pip(...spot(a), unit * 0.07); });
      // The portals: rings that waver, in the colour of the wire through them. The second set's are
      // three-cornered, so it's plain which goes with which.
      p.portals.forEach((gates, set) => gates.forEach((c) => {
        const k = wires.findIndex((w) => w.includes(c)), [x, y] = spot(c);
        g.strokeStyle = k < 0 ? (plain ? '#ffffff' : PORTAL[set]) : kinds[k][1];
        for (let i = 0; i < 3; i++) {
          g.globalAlpha = plain ? 1 : 0.95 - i * 0.25;
          g.lineWidth = Math.max(1.25, unit * 0.04);
          g.beginPath();
          const t = ctx.reduced ? 0 : now / 900;
          for (let a = 0; a <= 32; a++) {
            const th = (a / 32) * Math.PI * 2;
            const q = unit * (0.24 + i * 0.08) * (1 + (set ? 0.16 * Math.sin(th * 3 + Math.sin(t) * 0.5) : 0.05 * Math.sin(th * 8 + t * (i % 2 ? -2 : 2) + i)));
            const u = x + Math.cos(th) * q, v = y + Math.sin(th) * q;
            if (a) g.lineTo(u, v); else g.moveTo(u, v);
          }
          g.stroke();
        }
        g.globalAlpha = 1;
      }));
      // A hint: the way on, dashed.
      if (tip) {
        trace(tip.dots);
        g.setLineDash([unit * 0.14, unit * 0.2]);
        g.strokeStyle = kinds[tip.k][1]; g.lineWidth = wide; g.stroke();
        g.setLineDash([]);
      }
      // The wires, over their glow: faint lines, each narrower, which costs a phone less than a blur.
      wires.forEach((wire, k) => {
        if (wire.length < 2) return;
        g.strokeStyle = kinds[k][1];
        trace(wire);
        if (!plain) for (const m of GLOW) { g.globalAlpha = 0.075 * (1 + lit); g.lineWidth = wide * m; g.stroke(); }
        g.globalAlpha = 1; g.lineWidth = wide * (1 + 0.25 * lit); g.stroke();
        g.fillStyle = kinds[k][1];
        for (const c of wire) pip(...spot(c), wide * 1.15);
      });
      // The symbols: an outline, then filled once joined.
      const thin = Math.max(2, unit * 0.045);
      sym.forEach((k, c) => {
        const [kind, colour] = kinds[k];
        const grown = (drag?.k === k || held === k ? 1.12 : 1) * (tip?.k === k && !ctx.reduced ? 1.1 + 0.08 * Math.sin(now / 130) : 1) * (1 + 0.06 * lit);
        const [x, y] = spot(c);
        if (locked(k)) return c === p.pairs[k][0] ? meeting(x, y, r, thin) : padlock(x, y, r, thin);
        if (!joined(k)) { shape(kind, x, y, r * grown); return tube(colour, thin, 0); }
        g.fillStyle = colour;
        if (!plain) for (const m of [1.5, 1.4, 1.3, 1.2, 1.1]) { g.globalAlpha = 0.085 * (1 + lit); shape(kind, x, y, r * grown * m); g.fill(); }
        g.globalAlpha = 1; shape(kind, x, y, r * grown); g.fill();
        g.fillStyle = '#ffffff'; pip(x, y, unit * 0.1);
      });
      // The keyboard's place.
      if (keyed && !dead) {
        const [x, y] = spot(keyAt);
        g.strokeStyle = '#ffffff'; g.lineWidth = 2.5;
        if (held < 0) g.setLineDash([5, 4]);
        g.beginPath(); g.arc(x, y, unit * 0.46, 0, Math.PI * 2); g.stroke();
        g.setLineDash([]);
      }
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
      // Still but for the portals, a hint and the end's glow, those at 30 a second.
      if (dirty || (now - drawnAt > 32 && !ctx.reduced && (p.portals.length || tip || doneAt))) { dirty = false; drawnAt = now; draw(now); }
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
        if (drag) { if (wires[drag.k].length < 2) wires[drag.k] = []; drag = null; }
      },
      resume() {
        paused = false;
        dirty = true;
        // The hint on show, and the wait after a puzzle, carry on from where they were.
        const now = performance.now(), away = now - pausedAt;
        if (tip) tip.until += away;
        if (doneAt && !dead) { doneAt += away; timer = setTimeout(next, Math.max(0, DONE_MS - (now - doneAt))); }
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
      // For tests and the guide's shots: the rules, the puzzle and its wires, and where a dot is.
      _test: { LEVELS, FIRST, SQUARE, DIAGONAL, Maker, specFor, solve, pointsFor, hint, spot, get puzzle() { return p; }, get wires() { return wires; }, get level() { return level; }, get hints() { return hints; }, get done() { return !!doneAt; }, get kinds() { return kinds; }, set clock(ms) { clock = ms; }, set want(w) { want = w; } },
    };
  });
})();
