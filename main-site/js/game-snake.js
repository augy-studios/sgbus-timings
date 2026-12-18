// Mini game: Snake (docs/mini-games-spec.md), after the full game's Classic edition (snake-game):
// a small grid, edges that wrap around, and a snake that grows by one at each fruit. A round ends
// when the snake bites itself (or fills the field).
//
// Rules: a 15 by 15 grid. The snake starts three long, heading right. Every 5 fruits is a level, and
// each level makes it a little quicker (a move every 150 ms, 0.965 times as long each level, never
// under 85 ms). One standard speed, no choice of difficulty.
// Points, as Classic scores a fruit at Normal: 10 x (1 + 0.1 x level) x quickness, rounded. Quickness
// is 2 for a fruit reached in the fewest moves round the wrapped grid, dropping to 1 by 10 moves
// more than that. A fruit at level 0 pays 10 to 20; a level 3 fruit 13 to 26.
// Coins: perCoin 25 (js/games.js), so about 125 points pays 5 coins and about 375 pays 15.
// Controls: swipe on the field, arrow keys or WASD, or tap beside the snake's head: a tap on its
// left turns it left, a tap on its right turns it right (as it faces). Pause is P or the button.
// Look and movement follow the full game's render.js and game.js (motionFor): a checkerboard field with
// rounded corners and a dashed rim, the body one stroke through pieces that run edge to edge of each cell
// (straight, or a quarter circle at a turn), a head disc with eyes looking ahead (crossed when out),
// and a fruit ringed in the page colour with a leaf. The rules run on the grid; the drawing slides the head
// across its cell to the move it will make next (a turn bends it at once) and the tail out of its cell, unless
// the snake is growing. Reduced motion: no sliding, it steps cell by cell.
// In step with the app's features/games/game_snake.dart.
(function () {
  const GRID = 15;
  const START_LEN = 3;
  const FRUITS_PER_LEVEL = 5;
  const BASE_MS = 150;
  const STEP = 0.965;
  const MIN_MS = 85;
  const FIRST_MS = 700;
  const BASE_POINTS = 10;
  const QUICK_SLACK = 10;
  const wrap = (v, n) => ((v % n) + n) % n;

  // The rules, no drawing. Cells are [x, y]; snake[0] is the head.
  function Rules(random) {
    const s = {
      n: GRID, snake: [], dir: [1, 0], queue: [], food: null, eaten: 0, score: 0, moves: 0, par: 1, alive: true, full: false,
    };
    const mid = Math.floor(GRID / 2);
    for (let i = 0; i < START_LEN; i++) s.snake.push([mid - i, mid]);
    s.level = () => Math.floor(s.eaten / FRUITS_PER_LEVEL);
    s.tickMs = () => Math.max(MIN_MS, Math.round(BASE_MS * Math.pow(STEP, s.level())));
    s.heading = () => (s.queue.length ? s.queue[s.queue.length - 1] : s.dir);
    // A turn: sideways to where it's heading (a reverse or the same way does nothing).
    s.turn = (d) => {
      const h = s.heading();
      if (d[0] === h[0] && d[1] === h[1]) return false;
      if (d[0] === -h[0] && d[1] === -h[1]) return false;
      if (s.queue.length >= 2) return false;
      s.queue.push(d);
      return true;
    };
    const distance = (a, b) => {
      const dx = Math.abs(a[0] - b[0]), dy = Math.abs(a[1] - b[1]);
      return Math.min(dx, GRID - dx) + Math.min(dy, GRID - dy);
    };
    s.place = () => {
      const taken = new Set(s.snake.map((c) => c[0] + GRID * c[1]));
      const free = [];
      for (let i = 0; i < GRID * GRID; i++) if (!taken.has(i)) free.push(i);
      if (!free.length) { s.food = null; s.full = true; s.alive = false; return; }
      const i = free[Math.floor(random() * free.length) % free.length];
      s.food = [i % GRID, Math.floor(i / GRID)];
      s.par = Math.max(1, distance(s.snake[0], s.food));
      s.moves = 0;
    };
    s.fruitPoints = () => {
      const extra = Math.max(0, s.moves - s.par);
      const quick = 1 + Math.max(0, 1 - extra / (s.par + QUICK_SLACK));
      return Math.round(BASE_POINTS * (1 + 0.1 * s.level()) * quick);
    };
    // One move. Returns 'move', 'eat' or 'dead'.
    s.step = () => {
      if (!s.alive) return 'dead';
      if (s.queue.length) s.dir = s.queue.shift();
      const h = s.snake[0];
      const next = [wrap(h[0] + s.dir[0], GRID), wrap(h[1] + s.dir[1], GRID)];
      s.moves++;
      const eating = s.food && next[0] === s.food[0] && next[1] === s.food[1];
      // The tail steps away this move unless a fruit is eaten, so it's safe to move into.
      const body = eating ? s.snake : s.snake.slice(0, -1);
      if (body.some((c) => c[0] === next[0] && c[1] === next[1])) { s.alive = false; return 'dead'; }
      s.snake.unshift(next);
      if (eating) {
        s.score += s.fruitPoints();
        s.eaten++;
        s.place();
        return 'eat';
      }
      s.snake.pop();
      return 'move';
    };
    s.place();
    return s;
  }

  // A colour as [r, g, b, a], from '#rgb', '#rrggbb' or 'rgb(a)(…)'.
  function rgb(c) {
    c = String(c || '').trim();
    let m = /^#([0-9a-f]{3})$/i.exec(c);
    if (m) return [...m[1]].map((h) => parseInt(h + h, 16)).concat(1);
    m = /^#([0-9a-f]{6})/i.exec(c);
    if (m) return [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16)).concat(1);
    m = /rgba?\(\s*([\d.]+)[ ,]+([\d.]+)[ ,]+([\d.]+)(?:\s*[,/]\s*([\d.]+))?/i.exec(c);
    if (m) return [+m[1], +m[2], +m[3], m[4] == null ? 1 : +m[4]];
    return null;
  }
  // A colour laid over another, as [r, g, b].
  function over(top, base) {
    const t = rgb(top), b = rgb(base) || [255, 255, 255, 1];
    if (!t) return b.slice(0, 3);
    return [0, 1, 2].map((i) => Math.round(t[i] * t[3] + b[i] * (1 - t[3])));
  }
  const lum = (c) => {
    const f = c.slice(0, 3).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
    return 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2];
  };
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  // The accent, kept as it is if it stands out (3:1) from the field; else lightened on a dark field,
  // darkened on a light one, so it stays the game's colour. [r, g, b] in, [r, g, b] out.
  function accentOn(accent, bgs) {
    const a = rgb(accent);
    if (!a) return [38, 166, 154];
    const to = Math.min(...bgs.map(lum)) < 0.4 ? 255 : 0;
    for (let t = 0; t <= 1.001; t += 0.04) {
      const c = a.slice(0, 3).map((v) => Math.round(v + (to - v) * t));
      if (bgs.every((b) => ratio(c, b) >= 3)) return c;
    }
    return [to, to, to];
  }
  const css3 = (c) => `rgb(${c[0]},${c[1]},${c[2]})`;
  // ---- The body as a path (from the full game's render.js) ----
  // Each cell is a piece from the middle of the edge the snake came in by to the middle of the edge it
  // leaves by: straight across, or at a turn a quarter circle round the cell's corner. The head crosses
  // its own cell from t = 0 to t = 1 towards the move it will make next, and the tail leaves its cell
  // the same way unless the snake is growing.
  const sameDir = (a, b) => a[0] === b[0] && a[1] === b[1];
  const towards = (from, to) => [Math.sign(to[0] - from[0]), Math.sign(to[1] - from[1])];
  const mixc = (a, b, t) => a.map((v, i) => v * t + b[i] * (1 - t)); // t of a, the rest of b

  function piece(c, din, dout) {
    const from = [c[0] - din[0] / 2, c[1] - din[1] / 2];
    const to = [c[0] + dout[0] / 2, c[1] + dout[1] / 2];
    if (sameDir(din, dout)) return { from, to, dir: dout };
    const corner = [c[0] + (dout[0] - din[0]) / 2, c[1] + (dout[1] - din[1]) / 2];
    const a0 = Math.atan2(from[1] - corner[1], from[0] - corner[0]);
    let turn = Math.atan2(to[1] - corner[1], to[0] - corner[0]) - a0;
    if (turn > Math.PI) turn -= Math.PI * 2;
    if (turn < -Math.PI) turn += Math.PI * 2;
    return { from, to, corner, a0, turn };
  }
  function along(p, f) {
    if (!p.corner) return { x: p.from[0] + (p.to[0] - p.from[0]) * f, y: p.from[1] + (p.to[1] - p.from[1]) * f, dx: p.dir[0], dy: p.dir[1] };
    const a = p.a0 + p.turn * f;
    const k = Math.sign(p.turn);
    return { x: p.corner[0] + Math.cos(a) / 2, y: p.corner[1] + Math.sin(a) / 2, dx: -Math.sin(a) * k, dy: Math.cos(a) * k };
  }
  function trace(g, p, f0, f1, ox, oy, cell) {
    if (f1 <= f0) return;
    if (!p.corner) {
      const b = along(p, f1);
      g.lineTo((b.x + ox) * cell, (b.y + oy) * cell);
      return;
    }
    g.arc((p.corner[0] + ox) * cell, (p.corner[1] + oy) * cell, cell / 2, p.a0 + p.turn * f0, p.a0 + p.turn * f1, p.turn < 0);
  }
  // The cell centres with wrapping undone: each moved by whole boards to sit next to the one before.
  function centres(body) {
    const pts = [];
    let px = 0, py = 0;
    body.forEach(([x, y], i) => {
      let ux = x + 0.5, uy = y + 0.5;
      if (i > 0) { ux += Math.round((px - ux) / GRID) * GRID; uy += Math.round((py - uy) / GRID) * GRID; }
      pts.push([ux, uy]);
      px = ux; py = uy;
    });
    return pts;
  }

  MiniGames.define('snake', (ctx) => {
    const s = Rules(ctx.random);
    const canvas = document.createElement('canvas');
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', ctx.tr('games.snake.label', 'Snake field. Swipe or use the arrow keys to steer.'));
    canvas.style.cssText = 'display:block;width:100%;height:100%;touch-action:none;border-radius:12px';
    ctx.field.appendChild(canvas);
    const g = canvas.getContext('2d');
    let size = 0;
    let raf = 0, last = 0, acc = -FIRST_MS + s.tickMs(), running = true, ended = false;
    
    function fit() {
      const w = ctx.field.clientWidth || 300;
      const h = ctx.field.clientHeight || w;
      const d = window.devicePixelRatio || 1;
      size = Math.min(w, h);
      canvas.width = Math.round(w * d);
      canvas.height = Math.round(h * d);
      g.setTransform(d, 0, 0, d, 0, 0);
      draw();
    }

    function rrect(x, y, w, h, r) {
      g.beginPath();
      if (g.roundRect) g.roundRect(x, y, w, h, r); else g.rect(x, y, w, h);
      g.fill();
    }

    // The snake's cells before the last move, so the drawing can slide from them to where it is now.
    // The board under everything (render.js's boardBackdrop): checks, rounded corners and a dashed rim,
    // drawn once into a canvas of its own, and again only when the size or the colours change.
    let backdrop = null;
    function boardBackdrop(pal, dpr) {
      const key = `${size}|${dpr}|${pal.board}|${pal.cellAlt}|${pal.ink}`;
      if (backdrop && backdrop.key === key) return backdrop.canvas;
      const c = backdrop?.canvas || document.createElement('canvas');
      c.width = Math.max(1, Math.round(size * dpr));
      c.height = c.width;
      const b = c.getContext('2d');
      b.setTransform(dpr, 0, 0, dpr, 0, 0);
      const cell = size / GRID, radius = Math.min(14, cell * 1.5);
      const round = (x, y, w, h) => { b.beginPath(); if (b.roundRect) b.roundRect(x, y, w, h, radius); else b.rect(x, y, w, h); };
      round(0, 0, size, size);
      b.fillStyle = pal.board;
      b.fill();
      b.save();
      b.clip();
      b.fillStyle = pal.cellAlt;
      for (let y = 0; y < GRID; y++) for (let x = y & 1; x < GRID; x += 2) b.fillRect(x * cell, y * cell, cell, cell);
      b.restore();
      b.setLineDash([cell * 0.6, cell * 0.6]);
      b.lineWidth = 2;
      b.strokeStyle = pal.rim;
      round(1, 1, size - 2, size - 2);
      b.stroke();
      backdrop = { key, canvas: c };
      return c;
    }

    // The theme's colours as the full game's readPalette makes them: the page, the field over it, the
    // checks (ink mixed in 4% and 7%), and the snake in the game's colour, moved only as far as it
    // needs to stand out (3:1) from both.
    function palette() {
      const page = over(ctx.css('bg') || '#fff', '#fff');
      const strong = over(ctx.css('surface-strong') || ctx.css('bg'), css3(page));
      const ink = rgb(ctx.css('ink') || '#111').slice(0, 3);
      const dark = (ink[0] * 299 + ink[1] * 587 + ink[2] * 114) / 1000 > 128; // light words: a dark theme
      const board = mixc(ink, strong, 0.04).map(Math.round), alt = mixc(ink, strong, 0.07).map(Math.round);
      const snake = accentOn(getComputedStyle(ctx.field).getPropertyValue('--game').trim() || '#26A69A', [board, alt]);
      return {
        page: css3(page), ink: css3(ink), inkAt: (a) => `rgba(${ink[0]},${ink[1]},${ink[2]},${a})`,
        board: css3(board), cellAlt: css3(alt), rim: `rgba(${ink[0]},${ink[1]},${ink[2]},0.28)`,
        snake: css3(snake), snakeDead: css3(mixc(snake, board, 0.5)),
        // The full game's fruit and leaf (its style.css --fruit, --fruit-leaf), lighter on a dark theme.
        fruit: dark ? '#ff6b63' : '#d83a34', leaf: dark ? '#5fd27a' : '#2f8a3a',
      };
    }

    // Which way each of the snake's tail cells came in (render.js's tailEntry): the body no longer holds
    // the cell the tail left, so it is remembered from the frame before.
    let seen = null;
    function tailEntry() {
      const b = s.snake, n = b.length, tail = b[n - 1], next = b[n - 2];
      const same = (a, c) => a && c && a[0] === c[0] && a[1] === c[1];
      let from = null;
      if (seen && same(seen.tail, tail)) from = seen.from;
      else if (seen && same(seen.next, tail)) from = seen.tail;
      seen = { tail, next, from };
      if (!from) return null;
      const step = (a, c) => { const d = (((c - a) % GRID) + GRID) % GRID; return d === 1 ? 1 : d === GRID - 1 ? -1 : 0; };
      const dir = [step(from[0], tail[0]), step(from[1], tail[1])];
      const out = [step(tail[0], next[0]), step(tail[1], next[1])];
      if (Math.abs(dir[0]) + Math.abs(dir[1]) !== 1 || (dir[0] === -out[0] && dir[1] === -out[1])) return null;
      return dir;
    }

    function draw() {
      const pal = palette();
      const dpr = window.devicePixelRatio || 1;
      const cell = size / GRID;
      g.clearRect(0, 0, canvas.width, canvas.height);
      g.drawImage(boardBackdrop(pal, dpr), 0, 0, size, size);
      const rounded = () => { g.beginPath(); if (g.roundRect) g.roundRect(0, 0, size, size, Math.min(14, cell * 1.5)); else g.rect(0, 0, size, size); };
      // The fruit: a disc ringed in the page colour, with a leaf. Before the clip, so a corner one isn't cut.
      if (s.food) {
        const u = Math.max(cell, 11);
        const keep = (v) => Math.min(Math.max(v, u / 2), size - u / 2);
        const cx = keep((s.food[0] + 0.5) * cell), cy = keep((s.food[1] + 0.5) * cell), r = u * 0.4;
        g.beginPath();
        g.arc(cx, cy + u * 0.04, r, 0, Math.PI * 2);
        g.fillStyle = pal.fruit;
        g.lineWidth = Math.max(1.5, u * 0.12);
        g.strokeStyle = pal.page;
        g.globalAlpha = 1;
        g.stroke();
        g.fill();
        g.beginPath();
        g.ellipse(cx + u * 0.12, cy - r * 0.95, u * 0.14, u * 0.07, -0.6, 0, Math.PI * 2);
        g.fillStyle = pal.leaf;
        g.fill();
      }
      g.save();
      rounded();
      g.clip();
      // Time through the step, the next move (the first queued turn, else on as it goes), and whether the
      // snake grows into it. Over, it stays as it was when it bit. Reduced motion: always 0.
      const alive = s.alive && !ended;
      const t = !alive ? 1 : ctx.reduced || acc < 0 ? 0 : Math.max(0, Math.min(1, acc / s.tickMs()));
      const out = s.queue.length ? s.queue[0] : s.dir;
      const h0 = s.snake[0];
      const into = [wrap(h0[0] + out[0], GRID), wrap(h0[1] + out[1], GRID)];
      const grows = !!s.food && into[0] === s.food[0] && into[1] === s.food[1];
      const pts = centres(s.snake), n = pts.length;
      const tailIn = tailEntry();
      const din = pts.map((c, i) => (i < n - 1 ? towards(pts[i + 1], c) : null));
      let headOut = out;
      if (sameDir(headOut, [-din[0][0], -din[0][1]])) headOut = din[0];
      din[n - 1] = tailIn || towards(pts[n - 1], pts[n - 2]);
      const pieces = pts.map((c, i) => piece(c, din[i], i > 0 ? towards(c, pts[i - 1]) : headOut));
      const tailFrom = grows && alive ? 0 : t, headTo = t;
      const head = along(pieces[0], headTo);
      const xs = pts.map((q) => q[0]), ys = pts.map((q) => q[1]);
      const shifts = (lo, hi) => { const a = []; for (let k = Math.floor((lo - 1) / GRID); k <= Math.floor((hi + 1) / GRID); k++) a.push(-k * GRID); return a; };
      const width = cell * 0.78;
      g.lineCap = 'round';
      g.lineJoin = 'round';
      g.lineWidth = width;
      g.strokeStyle = g.fillStyle = alive ? pal.snake : pal.snakeDead;
      for (const ox of shifts(Math.min(...xs), Math.max(...xs))) for (const oy of shifts(Math.min(...ys), Math.max(...ys))) {
        const start = along(pieces[n - 1], tailFrom);
        g.beginPath();
        g.moveTo((start.x + ox) * cell, (start.y + oy) * cell);
        trace(g, pieces[n - 1], tailFrom, 1, ox, oy, cell);
        for (let i = n - 2; i >= 1; i--) trace(g, pieces[i], 0, 1, ox, oy, cell);
        trace(g, pieces[0], 0, headTo, ox, oy, cell);
        g.stroke();
        g.beginPath();
        g.arc((head.x + ox) * cell, (head.y + oy) * cell, width / 2, 0, Math.PI * 2);
        g.fill();
        eyes((head.x + ox) * cell, (head.y + oy) * cell, head.dx, head.dy, cell, pal, alive);
      }
      g.restore();
    }

    // Eyes on the head, looking the way it goes; crossed once it is out.
    function eyes(hx, hy, dx, dy, cell, pal, alive) {
      const cx = hx + dx * cell * 0.1, cy = hy + dy * cell * 0.1, side = cell * 0.19;
      for (const k of [-1, 1]) {
        const ex = cx - dy * side * k, ey = cy + dx * side * k;
        g.beginPath();
        g.arc(ex, ey, cell * 0.13, 0, Math.PI * 2);
        g.fillStyle = pal.page;
        g.fill();
        if (alive) {
          g.beginPath();
          g.arc(ex + dx * cell * 0.04, ey + dy * cell * 0.04, cell * 0.065, 0, Math.PI * 2);
          g.fillStyle = pal.ink;
          g.fill();
        } else {
          const d = cell * 0.06;
          g.strokeStyle = pal.inkAt(0.8);
          g.lineWidth = Math.max(1, cell * 0.05);
          g.beginPath();
          g.moveTo(ex - d, ey - d); g.lineTo(ex + d, ey + d);
          g.moveTo(ex + d, ey - d); g.lineTo(ex - d, ey + d);
          g.stroke();
        }
      }
    }

    function finish() {
      if (ended) return;
      ended = true;
      running = false;
      cancelAnimationFrame(raf);
      ctx.haptic('hit');
      ctx.score(s.score);
      draw();
      ctx.over();
    }

    function move() {
      const r = s.step();
      if (r === 'eat') {
        ctx.score(s.score);
        ctx.stat(ctx.tr('games.snake.level', 'Level {n}', { n: s.level() + 1 }));
        ctx.haptic('tap');
      }
      if (r === 'dead') finish();
    }

    function frame(t) {
      if (!running) return;
      const dt = Math.min(100, t - (last || t));
      last = t;
      acc += dt;
      let guard = 3;
      while (acc >= s.tickMs() && guard-- > 0 && !ended) { acc -= s.tickMs(); move(); }
      if (!ended) { draw(); raf = requestAnimationFrame(frame); }
    }

    function start() { last = 0; raf = requestAnimationFrame(frame); }

    const DIRS = { ArrowUp: [0, -1], w: [0, -1], W: [0, -1], ArrowDown: [0, 1], s: [0, 1], S: [0, 1], ArrowLeft: [-1, 0], a: [-1, 0], A: [-1, 0], ArrowRight: [1, 0], d: [1, 0], D: [1, 0] };
    function onKey(e) {
      if (!running || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.target.closest?.('input, textarea')) return;
      const d = DIRS[e.key];
      if (d) { e.preventDefault(); s.turn(d); }
    }

    // Swipes (a drag of 16 px or more, which can go on to a second turn) and taps (beside the head).
    let from = null;
    const SWIPE = 16;
    function onDown(e) { from = { x: e.clientX, y: e.clientY, moved: false }; try { canvas.setPointerCapture(e.pointerId); } catch { /* fine */ } }
    function onMove(e) {
      if (!from || !running) return;
      const dx = e.clientX - from.x, dy = e.clientY - from.y;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < SWIPE) return;
      from.moved = true;
      s.turn(Math.abs(dx) > Math.abs(dy) ? [Math.sign(dx), 0] : [0, Math.sign(dy)]);
      from.x = e.clientX; from.y = e.clientY;
    }
    function onUp(e) {
      if (!from) return;
      const f = from;
      from = null;
      if (f.moved || !running) return;
      const box = canvas.getBoundingClientRect();
      const cell = size / GRID;
      const hx = box.left + (s.snake[0][0] + 0.5) * cell, hy = box.top + (s.snake[0][1] + 0.5) * cell;
      const vx = e.clientX - hx, vy = e.clientY - hy;
      const h = s.heading();
      const cross = h[0] * vy - h[1] * vx;
      if (Math.abs(cross) < cell * 0.3) return;
      s.turn(cross > 0 ? [-h[1], h[0]] : [h[1], -h[0]]);
    }
    const onCancel = () => { from = null; };

    document.addEventListener('keydown', onKey);
    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointercancel', onCancel);
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(fit) : null;
    ro?.observe(ctx.field);
    ctx.score(0);
    ctx.stat(ctx.tr('games.snake.level', 'Level {n}', { n: 1 }));
    fit();
    start();

    return {
      pause() { running = false; cancelAnimationFrame(raf); },
      resume() { if (ended || running) return; running = true; start(); },
      destroy() {
        running = false;
        cancelAnimationFrame(raf);
        document.removeEventListener('keydown', onKey);
        canvas.removeEventListener('pointerdown', onDown);
        canvas.removeEventListener('pointermove', onMove);
        canvas.removeEventListener('pointerup', onUp);
        canvas.removeEventListener('pointercancel', onCancel);
        ro?.disconnect();
        canvas.remove();
      },
      finish,
      // For tests: the rules' state.
      state: s,
    };
  });
  window.SnakeRules = Rules;
})();
