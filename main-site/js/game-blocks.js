// Blocks, a mini game (docs/mini-games-spec.md): the uwuapps falling-blocks game, shortened. A
// well 10 wide and 20 tall; the seven usual shapes fall one at a time, dealt from a shuffled bag
// of seven so none runs dry. Move them, turn them, drop them, and a full row clears. The round
// ends when a new shape has no room to come in. One standard speed: a shape falls a row each
// 800 ms, a little quicker every 10 lines (50 ms less, down to 150 ms). A ghost shows where the
// shape will land. Beside the well, a Next box shows the next five shapes and a Hold box the shape put
// away: hold swaps the falling shape with it (the first hold brings the next shape instead), once
// a drop, until that shape locks.
//
// Points as the full game's: a clear scores 100, 300, 500 or 800 for 1, 2, 3 or 4 rows, times the
// level (1 + lines / 10); each row of soft drop is 1, each row of hard drop 2. Holding scores nothing.
// perCoin 150 (js/games.js): about 800 points, a few clears, pays 5 coins.
//
// Keys: left and right move, up turns, down drops softly, space drops hard, C or Shift holds.
// Touch, the original's strokes: tap to turn, drag sideways to move, drag down slowly to drop softly,
// flick down to drop hard, flick up to hold (or tap the Hold box). One direction a stroke.
// Look and feel follow the original's (tetris-game: script.js's paintCell, paintGhost, drawMini and
// lock delay, and style.css's board tokens): rounded squares with a pale band across their top
// third, touching; the ghost a faint fill and a hairline outline; the well a pale (dark: shaded)
// panel with a faint grid; Hold and Next cards of 4 by 2 cell shapes (five Next, Hold dimmed once
// used); a clear is instant; a shape resting on something waits 500 ms before it locks, restarted by
// a move up to 15 times. Each shape wears a Singapore MRT line's colour (the map's, data/rail.json): I Circle, O
// Thomson-East Coast, T North East, S East-West, Z North-South, J Downtown, L the LRT grey. The ghost
// is an outline in the shape's colour. A colour under 3:1 against the well is lightened (dark) or
// darkened (light) until it holds. The field is 14 cells wide (the well and a 4 cell side panel)
// by 20 tall: aspect 0.7. Drawn in 2D, cheap on old phones.
// In step with the app's features/games/game_blocks.dart.
(function () {
  const COLS = 10;
  const ROWS = 20;
  const LINE_SCORES = [0, 100, 300, 500, 800];
  const START_MS = 800;
  const STEP_MS = 50;
  const MIN_MS = 150;
  // Each shape's cells in its box, turned clockwise inside it.
  const SHAPES = {
    I: { n: 4, cells: [[0, 1], [1, 1], [2, 1], [3, 1]] },
    O: { n: 2, cells: [[0, 0], [1, 0], [0, 1], [1, 1]] },
    T: { n: 3, cells: [[1, 0], [0, 1], [1, 1], [2, 1]] },
    S: { n: 3, cells: [[1, 0], [2, 0], [0, 1], [1, 1]] },
    Z: { n: 3, cells: [[0, 0], [1, 0], [1, 1], [2, 1]] },
    J: { n: 3, cells: [[0, 0], [0, 1], [1, 1], [2, 1]] },
    L: { n: 3, cells: [[2, 0], [0, 1], [1, 1], [2, 1]] },
  };
  const TYPES = Object.keys(SHAPES);
  const KICKS = [0, -1, 1, -2, 2];
  const NEXT_COUNT = 5; // shapes shown in the Next box, as the original
  const LOCK_DELAY = 500; // ms a landed shape can still slide before it locks
  const MAX_LOCK_RESETS = 15; // moves that can restart that wait
  const PANEL = 4; // side panel width in cells (Hold and Next)
  // The strokes, as the original's.
  const SLOP = 10; // px of travel before a touch counts as a drag
  const TAP_MS = 250; // the longest tap
  const FLICK_SPEED = 0.6; // px per ms over the stroke's last FLICK_WINDOW_MS; a slow drag is about 0.2
  const FLICK_WINDOW_MS = 100;
  // MRT line colours, as data/rail.json.
  const COLOURS = { I: '#fa9e0d', O: '#9d5b25', T: '#9900aa', S: '#009645', Z: '#d42e12', J: '#005ec4', L: '#748477' };

  // The rules, without the drawing (the app's BlocksRules, the same).
  class Rules {
    constructor(random) {
      this.random = random;
      this.board = Array.from({ length: ROWS }, () => Array(COLS).fill(0));
      this.bag = [];
      this.score = 0;
      this.lines = 0;
      this.over = false;
      this.cur = null;
      this.fullRows = [];
      this.held = null;
      this.canHold = true;
      this.queue = Array.from({ length: NEXT_COUNT }, () => this.next());
      this.spawn();
    }
    get upcoming() { return this.queue[0]; }
    // Resting on something: gravity can't take it down.
    grounded() { return !this.fits({ ...this.cur, y: this.cur.y + 1 }); }
    get level() { return 1 + Math.floor(this.lines / 10); }
    get interval() { return Math.max(MIN_MS, START_MS - (this.level - 1) * STEP_MS); }
    next() {
      if (!this.bag.length) {
        const b = TYPES.slice();
        for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(this.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; }
        this.bag = b;
      }
      return this.bag.pop();
    }
    // The cells a shape occupies at x, y, turned r times.
    static cells(type, r, x, y) {
      const { n, cells } = SHAPES[type];
      return cells.map(([cx, cy]) => {
        let px = cx, py = cy;
        for (let i = 0; i < ((r % 4) + 4) % 4; i++) { const t = px; px = n - 1 - py; py = t; }
        return [x + px, y + py];
      });
    }
    fits(p) {
      return Rules.cells(p.type, p.r, p.x, p.y).every(([x, y]) => x >= 0 && x < COLS && y < ROWS && (y < 0 || !this.board[y][x]));
    }
    spawn(forced) {
      let type = forced;
      if (!type) { type = this.queue.shift(); this.queue.push(this.next()); }
      const p = { type, r: 0, x: Math.floor((COLS - SHAPES[type].n) / 2), y: type === 'I' ? -1 : 0 };
      this.cur = p;
      if (!this.fits(p)) { this.over = true; }
    }
    // Put the falling shape away, taking the held one (or the next). Once a drop.
    hold() {
      if (this.over || !this.canHold) return false;
      const t = this.cur.type, had = this.held;
      this.held = t;
      this.canHold = false;
      this.spawn(had || undefined);
      return true;
    }
    move(dx) {
      if (this.over) return false;
      const p = { ...this.cur, x: this.cur.x + dx };
      if (!this.fits(p)) return false;
      this.cur = p;
      return true;
    }
    rotate() {
      if (this.over || this.cur.type === 'O') return false;
      for (const k of KICKS) {
        const p = { ...this.cur, r: (this.cur.r + 1) % 4, x: this.cur.x + k };
        if (this.fits(p)) { this.cur = p; return true; }
      }
      return false;
    }
    // One row down by the player's hand: a point. False when it can't.
    soft() {
      if (this.over) return false;
      const p = { ...this.cur, y: this.cur.y + 1 };
      if (!this.fits(p)) return false;
      this.cur = p;
      this.score += 1;
      return true;
    }
    // One row down by gravity; the shape locks when it can't go. Returns the rows cleared or -1 when it only fell.
    fall() {
      if (this.over) return -1;
      const p = { ...this.cur, y: this.cur.y + 1 };
      if (this.fits(p)) { this.cur = p; return -1; }
      return this.lock();
    }
    hard() {
      if (this.over) return -1;
      let d = 0;
      for (;;) {
        const p = { ...this.cur, y: this.cur.y + 1 };
        if (!this.fits(p)) break;
        this.cur = p; d++;
      }
      this.score += d * 2;
      return this.lock();
    }
    ghostY() {
      let y = this.cur.y;
      while (this.fits({ ...this.cur, y: y + 1 })) y++;
      return y;
    }
    lock() {
      const idx = TYPES.indexOf(this.cur.type) + 1;
      let above = false;
      for (const [x, y] of Rules.cells(this.cur.type, this.cur.r, this.cur.x, this.cur.y)) {
        if (y < 0) above = true; else this.board[y][x] = idx;
      }
      this.fullRows = this.board.map((r, y) => (r.every((c) => c) ? y : -1)).filter((y) => y >= 0);
      const keep = this.board.filter((row) => row.some((c) => !c));
      const cleared = ROWS - keep.length;
      if (cleared) {
        while (keep.length < ROWS) keep.unshift(Array(COLS).fill(0));
        this.board = keep;
        this.score += LINE_SCORES[cleared] * this.level;
        this.lines += cleared;
      }
      if (above) { this.over = true; return cleared; }
      this.canHold = true;
      this.spawn();
      return cleared;
    }
  }

  MiniGames.define('blocks', (ctx) => {
    const rules = new Rules(ctx.random);
    const box = ctx.field;
    const cv = document.createElement('canvas');
    cv.style.touchAction = 'none';
    box.appendChild(cv);
    const g2 = cv.getContext('2d');
    let W = 0, H = 0, cell = 1;
    let raf = 0, last = 0, acc = 0, paused = false, done = false;
    let landedMs = 0, resets = 0; // the lock delay, and the moves that restarted it
    const accent = () => getComputedStyle(box).getPropertyValue('--game').trim() || '#7E57C2';

    function size() {
      const r = box.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      W = Math.max(1, r.width); H = Math.max(1, r.height);
      cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
      g2.setTransform(dpr, 0, 0, dpr, 0, 0);
      cell = Math.min(W / (COLS + PANEL), H / ROWS);
    }
    // The boxes in the side panel, in cells from its left edge (the well's right).
    const BOX_W = 3.5;
    const holdBox = () => ({ x: COLS * cell + cell * 0.25, y: cell * 0.2, w: BOX_W * cell, h: 3.4 * cell });
    const nextBox = () => ({ x: COLS * cell + cell * 0.25, y: cell * 4.2, w: BOX_W * cell, h: 1.3 * cell + NEXT_COUNT * 1.9 * cell });
    const mix = (hex, t) => {
      const n = parseInt(hex.replace('#', '').padEnd(6, '0').slice(0, 6), 16);
      const to = t < 0 ? 0 : 255, k = Math.abs(t);
      const ch = (v) => Math.round(v + (to - v) * k);
      return `#${((1 << 24) | (ch(n >> 16) << 16) | (ch((n >> 8) & 255) << 8) | ch(n & 255)).toString(16).slice(1)}`;
    };
    // WCAG contrast, and a colour nudged (lighter on a dark well, darker on a light one) until it
    // is at least 3:1 against the well. The MRT colours stand as they are where they already hold.
    const lum = (hex) => {
      const n = parseInt(hex.slice(1, 7), 16);
      const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
      return 0.2126 * f(n >> 16) + 0.7152 * f((n >> 8) & 255) + 0.0722 * f(n & 255);
    };
    const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
    function fit(base, well) {
      const t = lum(well) < 0.4 ? 1 : -1;
      for (let k = 0; k <= 0.8; k += 0.05) { const c = mix(base, t * k); if (contrast(c, well) >= 3) return c; }
      return mix(base, t * 0.8);
    }
    let wellColour = '#eeeeee', pal = COLOURS;
    // The colour as r, g, b, a (the canvas writes any CSS colour as #rrggbb or rgba(...)).
    function rgba(str) {
      g2.fillStyle = '#000'; g2.fillStyle = str;
      const v = g2.fillStyle;
      if (v[0] === '#') { const n = parseInt(v.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255, 1]; }
      const m = v.match(/[\d.]+/g) || [0, 0, 0, 1];
      return [+m[0], +m[1], +m[2], m[3] == null ? 1 : +m[3]];
    }
    function palette(bg) {
      // The well is the original's board-bg over the field: judged as it ends up.
      const f = rgba(bg), under = rgba(ctx.css('bg') || '#ffffff');
      const base = f.slice(0, 3).map((v, i) => v * f[3] + under[i] * (1 - f[3]));
      const hex = (c) => `#${((1 << 24) | (Math.round(c[0]) << 16) | (Math.round(c[1]) << 8) | Math.round(c[2])).toString(16).slice(1)}`;
      dark = lum(hex(base)) < 0.4;
      shine = dark ? 'rgba(255,255,255,0.16)' : 'rgba(255,255,255,0.22)';
      const [o, a] = dark ? [0, 0.28] : [255, 0.7];
      wellColour = hex(base.map((v) => v * (1 - a) + o * a));
      pal = {};
      for (const k of Object.keys(COLOURS)) pal[k] = fit(COLOURS[k], wellColour);
    }
    // Cells as the original's paintCell: a rounded square in the shape's colour with a pale band
    // across its top third (the shine); touching, no gap. The ghost as paintGhost: a faint fill
    // and a hairline outline. Hold and Next as the original's mini canvases, 4 by 2 cells, in a card.
    let dark = false, shine = 'rgba(255,255,255,0.22)';
    function round(px, py, w, h, r) {
      g2.beginPath();
      g2.roundRect ? g2.roundRect(px, py, w, h, r) : g2.rect(px, py, w, h);
    }
    function tile(px, py, s, base) {
      const r = Math.max(1.5, s * 0.12);
      g2.fillStyle = base; round(px, py, s, s, r); g2.fill();
      g2.fillStyle = shine; round(px, py, s, Math.max(2, s * 0.3), r); g2.fill();
    }
    function ghost(x, y, base) {
      const s = cell, r = Math.max(1.5, s * 0.12);
      g2.fillStyle = dark ? 'rgba(255,255,255,0.08)' : 'rgba(18,24,21,0.08)';
      round(x * s, y * s, s, s, r); g2.fill();
      g2.strokeStyle = base; g2.lineWidth = 1.5;
      round(x * s + 0.75, y * s + 0.75, s - 1.5, s - 1.5, r); g2.stroke();
    }
    // A shape centred in a 4 by 2 slot at (x, y) of width w, by its own bounding box.
    function mini(type, x, y, w, alpha) {
      const pts = Rules.cells(type, 0, 0, 0);
      const k = w / 4;
      const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
      const ox = x + (w - (Math.max(...xs) - Math.min(...xs) + 1) * k) / 2 - Math.min(...xs) * k;
      const oy = y + (k * 2 - (Math.max(...ys) - Math.min(...ys) + 1) * k) / 2 - Math.min(...ys) * k;
      g2.globalAlpha = alpha;
      for (const [cx, cy] of pts) tile(ox + cx * k, oy + cy * k, k, pal[type]);
      g2.globalAlpha = 1;
    }
    function card(b, title) {
      g2.fillStyle = dark ? 'rgba(255,255,255,0.06)' : 'rgba(18,24,21,0.06)';
      round(b.x, b.y, b.w, b.h, cell * 0.5); g2.fill();
      g2.fillStyle = ctx.css('muted') || '#666';
      g2.font = `600 ${Math.round(cell * 0.5)}px "Jua", "Segoe UI", sans-serif`;
      g2.textAlign = 'center'; g2.textBaseline = 'middle';
      g2.fillText(title, b.x + b.w / 2, b.y + cell * 0.65);
    }
    function draw() {
      const ink = ctx.css('ink') || '#222';
      const bg = ctx.css('surface-strong') || ctx.css('bg') || '#eee';
      palette(bg);
      g2.clearRect(0, 0, W, H);
      g2.fillStyle = bg; g2.fillRect(0, 0, W, H);
      // The well, as the original's --board-bg and --board-grid.
      g2.fillStyle = dark ? 'rgba(0,0,0,0.28)' : 'rgba(255,255,255,0.7)';
      round(0, 0, COLS * cell, ROWS * cell, 0); g2.fill();
      g2.fillStyle = dark ? 'rgba(255,255,255,0.06)' : 'rgba(18,24,21,0.07)';
      for (let x = 1; x < COLS; x++) g2.fillRect(x * cell, 0, 1, ROWS * cell);
      for (let y = 1; y < ROWS; y++) g2.fillRect(0, y * cell, COLS * cell, 1);
      for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
        const v = rules.board[y][x];
        if (v) tile(x * cell, y * cell, cell, pal[TYPES[v - 1]]);
      }
      if (!rules.over || !done) {
        const gy = rules.ghostY(), base = pal[rules.cur.type];
        if (gy !== rules.cur.y) for (const [x, y] of Rules.cells(rules.cur.type, rules.cur.r, rules.cur.x, gy)) if (y >= 0) ghost(x, y, base);
        for (const [x, y] of Rules.cells(rules.cur.type, rules.cur.r, rules.cur.x, rules.cur.y)) if (y >= 0) tile(x * cell, y * cell, cell, base);
      }
      const hb = holdBox(), nb = nextBox();
      card(hb, ctx.tr('games.blocks.hold', 'Hold'));
      if (rules.held) mini(rules.held, hb.x + cell * 0.25, hb.y + cell * 1.1, hb.w - cell * 0.5, rules.canHold ? 1 : 0.4);
      card(nb, ctx.tr('games.blocks.next', 'Next'));
      for (let i = 0; i < NEXT_COUNT; i++) mini(rules.queue[i], nb.x + cell * 0.25, nb.y + cell * 1.1 + i * cell * 1.9, nb.w - cell * 0.5, 1);
      void ink;
    }
    function report() {
      ctx.score(rules.score);
      ctx.stat(ctx.tr('games.blocks.level', 'Level {n}', { n: rules.level }));
    }
    function end() {
      if (done) return;
      done = true;
      cancelAnimationFrame(raf);
      report();
      draw();
      ctx.haptic('hit');
      ctx.over();
    }
    // Run a move that may lock the shape: say so, end if there's no room. A clear is instant, as the original.
    function lockWith(fn) {
      const res = fn();
      if (res >= 0) {
        landedMs = 0; resets = 0;
        report();
        if (res > 0) ctx.haptic('tap');
        if (rules.over) end();
      }
      return res;
    }

    function frame(t) {
      raf = 0;
      if (paused || done) return;
      const dt = Math.min(100, t - (last || t));
      last = t;
      // Gravity takes a row each interval; a shape resting on something waits LOCK_DELAY, and a move
      // restarts that wait (up to MAX_LOCK_RESETS times), as the original.
      if (rules.grounded()) {
        landedMs += dt;
        if (landedMs >= LOCK_DELAY) { lockWith(() => rules.lock()); acc = 0; }
      } else {
        landedMs = 0;
        acc += dt;
        while (acc >= rules.interval && !done && !rules.grounded()) { acc -= rules.interval; rules.fall(); }
      }
      if (!done) { draw(); raf = requestAnimationFrame(frame); }
    }
    function run() { last = 0; if (!raf && !done) raf = requestAnimationFrame(frame); }

    function nudge(ok) { if (ok && landedMs > 0 && resets < MAX_LOCK_RESETS) { landedMs = 0; resets++; } return ok; }
    const act = {
      left: () => nudge(rules.move(-1)),
      right: () => nudge(rules.move(1)),
      turn: () => nudge(rules.rotate()),
      soft: () => { const ok = rules.soft(); if (ok) { acc = 0; report(); } return ok; },
      hard: () => { lockWith(() => rules.hard()); acc = 0; },
      hold: () => { if (rules.hold()) { acc = 0; landedMs = 0; resets = 0; ctx.haptic('tap'); if (rules.over) end(); } },
    };
    function doAct(name) {
      if (paused || done) return;
      act[name]();
      if (!done) draw();
    }
    function onKey(e) {
      if (paused || done || e.target.closest?.('input, textarea')) return;
      const map = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'turn', ArrowDown: 'soft', ' ': 'hard', c: 'hold', C: 'hold', Shift: 'hold' };
      const a = map[e.key];
      if (!a) return;
      e.preventDefault();
      doAct(a);
    }
    document.addEventListener('keydown', onKey);

    // Touch, the original's strokes (tetris-game: script.js, "Touch gestures on the board"): tap to
    // turn, drag sideways to move, one cell per cell of drag, drag down slowly to drop softly, flick
    // down to drop hard, flick up to hold. A tap on the Hold box holds too. One finger at a time.
    let gesture = null;
    const inHold = (e) => {
      const q = cv.getBoundingClientRect(), b = holdBox();
      const x = e.clientX - q.left, y = e.clientY - q.top;
      return x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h;
    };
    cv.addEventListener('pointerdown', (e) => {
      if (gesture || e.button > 0) return;
      try { cv.setPointerCapture(e.pointerId); } catch { /* still followed while it stays on the field */ }
      gesture = { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp, onHold: inHold(e), axis: null, movedX: 0, droppedY: 0, samples: [{ y: e.clientY, t: e.timeStamp }] };
    });
    cv.addEventListener('pointermove', (e) => {
      const g = gesture;
      if (!g || e.pointerId !== g.id) return;
      const dx = e.clientX - g.x, dy = e.clientY - g.y;
      g.samples.push({ y: e.clientY, t: e.timeStamp });
      while (g.samples.length > 2 && e.timeStamp - g.samples[1].t > FLICK_WINDOW_MS) g.samples.shift();
      // One axis a stroke, so a sideways drag never drops by accident.
      if (!g.axis && Math.max(Math.abs(dx), Math.abs(dy)) >= SLOP) g.axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
      if (g.axis === 'x') {
        const target = Math.trunc(dx / cell);
        while (g.movedX < target) { doAct('right'); g.movedX++; }
        while (g.movedX > target) { doAct('left'); g.movedX--; }
      } else if (g.axis === 'y' && dy > 0) {
        const rows = Math.trunc(dy / cell);
        while (g.droppedY < rows) { doAct('soft'); g.droppedY++; }
      }
    });
    cv.addEventListener('pointerup', (e) => {
      const g = gesture;
      if (!g || e.pointerId !== g.id) return;
      gesture = null;
      const dy = e.clientY - g.y, from = g.samples[0];
      const speed = (e.clientY - from.y) / Math.max(1, e.timeStamp - from.t);
      if (!g.axis) {
        if (g.onHold) doAct('hold');
        else if (e.timeStamp - g.t <= TAP_MS) doAct('turn');
      } else if (g.axis === 'y') {
        if (speed >= FLICK_SPEED && dy >= cell) doAct('hard');
        else if (speed <= -FLICK_SPEED && dy <= -cell) doAct('hold');
      }
    });
    cv.addEventListener('pointercancel', (e) => { if (gesture?.id === e.pointerId) gesture = null; });

    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => { size(); draw(); }) : null;
    ro?.observe(box);
    size();
    report();
    draw();
    run();

    return {
      pause() { paused = true; cancelAnimationFrame(raf); raf = 0; },
      resume() { paused = false; run(); },
      destroy() {
        done = true; paused = true;
        cancelAnimationFrame(raf);
        document.removeEventListener('keydown', onKey);
        ro?.disconnect();
        cv.remove();
      },
      finish() { end(); },
      // For tests: the rules.
      rules,
    };
  });
})();
