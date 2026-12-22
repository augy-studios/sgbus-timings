// 2048, the mini game (docs/mini-games-spec.md): slide tiles on a 4 by 4 board; two of the same
// number that meet join into one of twice the number. Swipe the field, or the arrow keys (or
// W A S D). Each move that shifts anything adds a new tile, a 2 (nine times in ten) or a 4.
// Points are the original's: the value of every tile made by a join, added up (joining two 8s
// is 16 points). Making a 512 ends the round as a win, after a short celebration, so a round is
// two or three minutes. With no move left (the board full and nothing to join) it ends too,
// and Quit (games.js) ends it wherever it is, paid for its points.
// One difficulty. Not real time: no Pause.
// The look follows the original's (2048-game: js/boardview.js, and style.css's tile tokens): flat
// rounded tiles, the one fixed palette by value (cream 2 and 4, orange 8 to 64, yellow 128 and up,
// deep violet past 2048) with the dark ink #2b2118 on all of them (white on the violet), the
// board's empty cells the theme's ink at 8% with no backdrop, a gap of 3% of the board, corners of
// a tenth of a tile. A move slides the tiles in 150 ms ease-in-out (a tile that joins slides into
// the other, then both give way to the new one); after the slide the joined tile pops in (0 to
// 1.12 to 1, 180 ms) and a new tile grows in (0 to 1, 180 ms). Reduced motion: none of it.
// In step with the app's features/games/game_2048.dart. Plain script: MiniGames.define('2048', …).
(function () {
  const N = 4;
  const WIN_TILE = 512;
  const SLIDE_MS = 150;
  const POP_MS = 180;
  const WIN_PAUSE_MS = 1300;

  // ---------- the rules (pure; the same as game_2048.dart's Board) ----------

  // dir: 0 left, 1 right, 2 up, 3 down. Returns { grid, gained, moved, moves, made } where moves
  // are { v, fr, fc, tr, tc, join } for the animation and made is the biggest tile a join made.
  function slide(grid, dir) {
    const out = grid.map((r) => r.map(() => 0));
    const moves = [];
    let gained = 0, made = 0, moved = false;
    const at = (i, k) => (dir === 0 ? [i, k] : dir === 1 ? [i, N - 1 - k] : dir === 2 ? [k, i] : [N - 1 - k, i]);
    for (let i = 0; i < N; i++) {
      let w = 0; // next slot to fill, along the line
      let last = null; // { slot, v, joined }
      for (let k = 0; k < N; k++) {
        const [r, c] = at(i, k);
        const v = grid[r][c];
        if (!v) continue;
        if (last && last.v === v && !last.joined) {
          const [tr, tc] = at(i, last.slot);
          out[tr][tc] = v * 2;
          last.joined = true;
          last.v = v * 2;
          gained += v * 2;
          made = Math.max(made, v * 2);
          moves.push({ v, fr: r, fc: c, tr, tc, join: true });
          moved = true;
        } else {
          const [tr, tc] = at(i, w);
          out[tr][tc] = v;
          last = { slot: w, v, joined: false };
          w++;
          if (tr !== r || tc !== c) moved = true;
          moves.push({ v, fr: r, fc: c, tr, tc, join: false });
        }
      }
    }
    return { grid: out, gained, moved, moves, made };
  }

  function canMove(grid) {
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
      if (!grid[r][c]) return true;
      if (c + 1 < N && grid[r][c + 1] === grid[r][c]) return true;
      if (r + 1 < N && grid[r + 1][c] === grid[r][c]) return true;
    }
    return false;
  }

  // ---------- colour ----------

  function parse(s) {
    s = String(s || '').trim();
    let m = /^#([0-9a-f]{3})$/i.exec(s);
    if (m) return [...m[1]].map((h) => parseInt(h + h, 16));
    m = /^#([0-9a-f]{6})/i.exec(s);
    if (m) return [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16));
    m = /^rgba?\(\s*(\d+)[ ,]+(\d+)[ ,]+(\d+)/i.exec(s);
    if (m) return [+m[1], +m[2], +m[3]];
    return null;
  }
  const mix = (a, b, t) => a.map((x, i) => Math.round(x + (b[i] - x) * t));
  const rgb = (c) => `rgb(${c[0]},${c[1]},${c[2]})`;
  const lum = (c) => {
    const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]);
  };
  const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  // The original's tokens (style.css): one palette in every theme, dark ink on the tiles.
  const TILE = { 2: '#eee4da', 4: '#ede0c8', 8: '#f2b179', 16: '#f59563', 32: '#f67c5f', 64: '#f65e3b', 128: '#edcf72', 256: '#edcc61', 512: '#edc850', 1024: '#edc53f', 2048: '#edc22e' };
  const TILE_INK = [0x2b, 0x21, 0x18];
  const tileFace = (v) => (TILE[v] ? { fill: parse(TILE[v]), ink: TILE_INK } : { fill: [0x5b, 0x3c, 0xc4], ink: [255, 255, 255] });
  const ease = (t) => t * t * (3 - 2 * t); // ease-in-out, near CSS's
  const easeOut = (t) => 1 - (1 - t) * (1 - t); // near CSS's ease

  // ---------- the round ----------

  MiniGames.define('2048', (ctx) => {
    const field = ctx.field;
    const canvas = document.createElement('canvas');
    field.appendChild(canvas);
    field.style.touchAction = 'none';
    field.setAttribute('role', 'img');
    field.setAttribute('aria-label', ctx.tr('games.2048.label', '2048 board. Swipe or use the arrow keys to slide the tiles.'));
    const g = canvas.getContext('2d');

    let grid = Array.from({ length: N }, () => Array(N).fill(0));
    let score = 0;
    let top = 0;
    let anim = null; // { start, moves, spawn: [r,c] }
    let won = false, done = false, winAt = 0, timer = 0, raf = 0, ro = null;
    let W = 0, H = 0;

    function spawn() {
      const free = [];
      for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) if (!grid[r][c]) free.push([r, c]);
      if (!free.length) return null;
      const [r, c] = free[Math.floor(ctx.random() * free.length)];
      grid[r][c] = ctx.random() < 0.9 ? 2 : 4;
      return [r, c];
    }
    const biggest = () => Math.max(...grid.flat());
    function report() { top = Math.max(top, biggest()); ctx.score(score); ctx.stat(String(top)); }

    spawn(); spawn(); report();

    function size() {
      const dpr = window.devicePixelRatio || 1;
      W = field.clientWidth || 300;
      H = field.clientHeight || W;
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      draw();
    }

    function roundRect(x, y, w, h, r) {
      g.beginPath();
      if (g.roundRect) g.roundRect(x, y, w, h, r); else g.rect(x, y, w, h);
    }

    function draw(now = performance.now()) {
      const s = Math.min(W, H);
      const bg = parse(ctx.css('bg')) || [238, 242, 240];
      const ink = parse(ctx.css('ink')) || [18, 24, 21];
      const game = parse(ctx.css('game')) || parse(getComputedStyle(field).getPropertyValue('--game')) || [245, 149, 99];
      g.clearRect(0, 0, W, H);
      const gap = s * 0.03, pad = gap;
      const cell = (s - pad * 2 - gap * (N - 1)) / N;
      const px = (c) => pad + c * (cell + gap);
      // Empty cells: the ink at 8% over the theme's background, no board behind them.
      g.fillStyle = rgb(mix(bg, ink, 0.08));
      for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
        roundRect(px(c), px(r), cell, cell, cell * 0.1);
        g.fill();
      }
      const tile = (x, y, v, scale = 1, alpha = 1) => {
        if (alpha <= 0 || scale <= 0) return;
        const { fill, ink: text } = tileFace(v);
        const w = cell * scale;
        g.globalAlpha = alpha;
        roundRect(x + (cell - w) / 2, y + (cell - w) / 2, w, w, cell * 0.1 * scale);
        g.fillStyle = rgb(fill);
        g.fill();
        g.fillStyle = rgb(text);
        const digits = String(v).length;
        g.font = `600 ${Math.round(cell * (digits <= 2 ? 0.46 : digits === 3 ? 0.4 : digits === 4 ? 0.32 : 0.26) * scale)}px "Jua", "Segoe UI", sans-serif`;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(String(v), x + cell / 2, y + cell / 2 + cell * 0.02);
        g.globalAlpha = 1;
      };
      const el = anim ? now - anim.start : Infinity;
      if (anim && el < SLIDE_MS) {
        // The slide: every tile, those that join too, to its place.
        const k = ease(Math.max(0, el) / SLIDE_MS);
        for (const m of anim.moves) tile(px(m.fc) + (px(m.tc) - px(m.fc)) * k, px(m.fr) + (px(m.tr) - px(m.fr)) * k, m.v);
      } else {
        const p = anim ? Math.min(1, (el - SLIDE_MS) / POP_MS) : 1;
        for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
          if (!grid[r][c]) continue;
          let scale = 1, alpha = 1;
          if (p < 1 && anim.spawn && anim.spawn[0] === r && anim.spawn[1] === c) { scale = easeOut(p); alpha = scale; }
          else if (p < 1 && anim.joins.some((j) => j[0] === r && j[1] === c)) {
            // The pop: 0 to 1.12 over the first 60%, then back to 1.
            scale = p < 0.6 ? 1.12 * easeOut(p / 0.6) : 1.12 - 0.12 * easeOut((p - 0.6) / 0.4);
            alpha = Math.min(1, p / 0.6);
          }
          tile(px(c), px(r), grid[r][c], scale, alpha);
        }
      }
      if (won) {
        g.globalAlpha = 0.86;
        roundRect(0, 0, s, s, s * 0.04);
        g.fillStyle = rgb(bg);
        g.fill();
        g.globalAlpha = 1;
        g.fillStyle = rgb(ink);
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        const pulse = ctx.reduced ? 1 : 1 + 0.06 * Math.sin((now - winAt) / 120);
        g.font = `800 ${Math.round(s * 0.2 * pulse)}px "Jua", "Segoe UI", sans-serif`;
        g.fillText(String(WIN_TILE), s / 2, s * 0.44);
        g.font = `600 ${Math.round(s * 0.065)}px "Jua", "Segoe UI", sans-serif`;
        g.fillText(ctx.tr('games.2048.win', 'You made 512!'), s / 2, s * 0.6);
        // A few dots of the game's colour rising, unless motion is reduced.
        if (!ctx.reduced) {
          g.fillStyle = rgb(game);
          for (let i = 0; i < 14; i++) {
            const a = (i / 14) * Math.PI * 2, d = ((now - winAt) / WIN_PAUSE_MS) * s * (0.25 + (i % 3) * 0.08);
            g.beginPath();
            g.arc(s / 2 + Math.cos(a) * d, s * 0.5 + Math.sin(a) * d, s * 0.012, 0, Math.PI * 2);
            g.fill();
          }
        }
      }
    }

    function loop(now) {
      raf = 0;
      draw(now);
      const busy = (anim && now - anim.start < SLIDE_MS + POP_MS) || (won && !ctx.reduced);
      if (busy && !done) raf = requestAnimationFrame(loop);
      else if (anim) { anim = null; draw(now); }
    }
    const kick = () => { if (!raf) raf = requestAnimationFrame(loop); };

    function finishRound() {
      if (done) return;
      done = true;
      clearTimeout(timer);
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      anim = null; // a move cut short by Quit: the tiles where they land
      draw();
      ctx.over();
    }

    function move(dir) {
      if (done || won) return;
      const res = slide(grid, dir);
      if (!res.moved) return;
      grid = res.grid;
      score += res.gained;
      const added = spawn();
      anim = {
        start: ctx.reduced ? -1e9 : performance.now(),
        moves: res.moves,
        spawn: added,
        joins: res.moves.filter((m) => m.join).map((m) => [m.tr, m.tc]),
      };
      report();
      ctx.haptic('tap');
      if (res.made >= WIN_TILE) {
        won = true;
        winAt = performance.now();
        ctx.haptic('win');
        timer = setTimeout(finishRound, ctx.reduced ? 700 : WIN_PAUSE_MS);
      } else if (!canMove(grid)) {
        timer = setTimeout(finishRound, ctx.reduced ? 300 : 500);
      }
      if (ctx.reduced) { anim = null; draw(); if (won) draw(); } else kick();
    }

    const KEYS = { ArrowLeft: 0, ArrowRight: 1, ArrowUp: 2, ArrowDown: 3, a: 0, d: 1, w: 2, s: 3, A: 0, D: 1, W: 2, S: 3 };
    function onKey(e) {
      if (!(e.key in KEYS) || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.target.closest?.('input, textarea')) return;
      e.preventDefault();
      move(KEYS[e.key]);
    }
    document.addEventListener('keydown', onKey);

    let down = null;
    const onDown = (e) => { down = { x: e.clientX, y: e.clientY, id: e.pointerId }; try { field.setPointerCapture(e.pointerId); } catch { /* fine */ } };
    const onUp = (e) => {
      if (!down || down.id !== e.pointerId) return;
      const dx = e.clientX - down.x, dy = e.clientY - down.y;
      down = null;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 20) return;
      move(Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 0 : 1) : (dy < 0 ? 2 : 3));
    };
    const onCancel = () => { down = null; };
    field.addEventListener('pointerdown', onDown);
    field.addEventListener('pointerup', onUp);
    field.addEventListener('pointercancel', onCancel);

    if (window.ResizeObserver) { ro = new ResizeObserver(size); ro.observe(field); }
    window.addEventListener('resize', size);
    size();

    return {
      pause() {},
      resume() { draw(); },
      destroy() {
        done = true;
        clearTimeout(timer);
        if (raf) cancelAnimationFrame(raf);
        document.removeEventListener('keydown', onKey);
        field.removeEventListener('pointerdown', onDown);
        field.removeEventListener('pointerup', onUp);
        field.removeEventListener('pointercancel', onCancel);
        window.removeEventListener('resize', size);
        ro?.disconnect();
        field.removeAttribute('role');
        field.removeAttribute('aria-label');
        field.style.touchAction = '';
        canvas.remove();
      },
      finish() { finishRound(); },
      // For tests: the rules and the board.
      _test: { slide, canMove, get grid() { return grid; }, set grid(v) { grid = v; }, move },
    };
  });
})();
