// Mini game: Stack (Augy, 18 December 2026; docs/mini-games-spec.md), a flat, side-on version of
// uwuStack (stack-game). A slab slides to and fro over the tower. Tap, click or press Space to drop it.
// Whatever hangs over the edge is cut off and falls. The field scrolls up as the tower grows.
// In step with the app's features/games/game_stack.dart.
//
// Rules (one difficulty, as the full game's Medium without its water, limits or modes):
//   - The tower starts on one slab, 400 wide in a field 1000 wide. The new slab slides at 380 a
//     second, 6 faster for every slab, up to 900.
//   - A drop within 20 of the slab below is perfect: it snaps into line and keeps the whole slab.
//     From the third perfect in a row, each perfect also grows the slab back towards 400, by 12,
//     then 24, then 36 at most. Any other drop keeps only the overlap. A slab that overlaps by
//     under 8 misses, and the round is over.
// Points, as the full game: a drop's points are (10 + the slab's number) x how well it landed x
// how soon it came.
//   - How well: a perfect 200% plus 10% for every perfect in the run (the run counted to 10), else
//     the share that stayed on, never under 25%.
//   - How soon: 125% on the slab's first pass over the tower, 110% on its second, then 100%.
// perCoin 40 (games.js): about 200 points for an ordinary round, 600 for a very good one.
//
// The look is flat 2D with a soft shadow: each slab is a plain rounded rectangle as tall as the step
// between slabs (no gaps), with a faint light line along its top and a small offset shadow under it.
// No blur, no libraries. As in the full game, the colour steps round the hue wheel as the tower
// climbs: a random start hue, 6 degrees less for every slab, saturation 52%, lightness 64% (the full
// game's pastel), the lightness moved only as far as a slab needs to stand 3:1 from the field's
// background in the light, dark and High contrast looks. A slab keeps its colour once placed, the
// moving slab has the next one, and a cut-off piece keeps its slab's.
// Following the full game (stack-game's js/scene.js, view.js, fall.js), in 2D: the sky behind the
// tower is its sky's three colours (top, horizon, bottom) taken from the top slab's hue, in the
// light and dark looks, and eased as the tower climbs (none in High contrast); the view follows the
// top, easing at 1 - e^(-4 dt); a perfect drop leaves a white frame and a tinted plate that spread
// and fade over 650 ms (wider when a run grew the slab); a cut-off piece tips at 2.4 rad/s,
// out over the edge it hung from at 260 units a second, and falls under gravity 9800 (all scaled
// to this tower, 0.4 of the full game's size). Left out: the water, island and weather.
//
// Plain script, window.MiniGames.define('stack', factory).
(function () {
  const W = 1000;          // the field's width in units; its height follows its shape
  const SLAB_H = 56;
  const START = 400;
  const SWING_PAD = 150;   // how far past the edge a slab's centre may swing
  const PERFECT = 20;
  const SPEED0 = 380, SPEED_STEP = 6, SPEED_MAX = 900;
  const COMBO_FROM = 3, GROW = 12, GROW_MAX = 36;
  const MIN_KEEP = 8;
  const FIRST_PASS = 125, SECOND_PASS = 110;
  const RING_S = 0.65;     // a perfect's ring, seconds (the full game's RING_MS 650)
  const GROUND = 70;       // space under the first slab

  const speedFor = (n) => Math.min(SPEED_MAX, SPEED0 + SPEED_STEP * (n - 1));
  // Where the slab's centre is `ms` after it appeared, swinging between lo and hi from lo.
  function swingAt(speed, ms, lo, hi) {
    const range = hi - lo;
    const phase = ((speed * ms) / 1000) % (2 * range);
    return lo + (phase < range ? phase : 2 * range - phase);
  }
  const accuracyPercent = (perfect, combo, kept, size) => (perfect ? 200 + 10 * Math.min(combo, 10) : Math.max(25, Math.floor((kept * 100) / size)));
  function speedPercent(ms, range, speed) {
    const pass = (range * 1000) / speed;
    return ms <= pass ? FIRST_PASS : ms <= 2 * pass ? SECOND_PASS : 100;
  }
  const dropPoints = (n, accuracy, speed) => Math.floor(((10 + n) * accuracy * speed) / 10000);

  function hexRgb(h) {
    const m = /^#?([0-9a-f]{6})$/i.exec(h || '');
    const n = m ? parseInt(m[1], 16) : 0xec407a;
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  MiniGames.define('stack', (ctx) => {
    const field = ctx.field;
    const canvas = document.createElement('canvas');
    field.appendChild(canvas);
    const g = canvas.getContext('2d');
    const rnd = ctx.random;

    let cw = 1, ch = 1, scale = 1, H = 1333; // css px, px per unit, the field's height in units
    function size() {
      cw = Math.max(1, field.clientWidth);
      ch = Math.max(1, field.clientHeight || Math.round(cw / 0.75));
      const dpr = window.devicePixelRatio || 1;
      canvas.width = Math.round(cw * dpr);
      canvas.height = Math.round(ch * dpr);
      scale = cw / W;
      H = ch / scale;
      g.setTransform(dpr * scale, 0, 0, dpr * scale, 0, 0);
    }
    size();
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => size()) : null;
    ro?.observe(field);

    // The tower: slabs[0] is the base. Each { c: centre, w: width }.
    const slabs = [{ c: W / 2, w: START }];
    let n = 1;               // the number of the slab swinging
    let combo = 0;
    let points = 0;
    let t = 0;               // ms since the swinging slab appeared
    let cam = 0;             // units the view has scrolled up
    let ended = false, overAt = 0, paused = false, raf = 0, last = 0;
    let tapped = false;
    const pieces = [];       // falling bits: { x, y, w, vy, vx, rot, vr, age, col }
    const pulses = [];       // perfect rings: { c, w, y, age }

    const top = () => slabs[slabs.length - 1];
    const bounds = () => { const w = top().w; return [w / 2 - SWING_PAD, W - w / 2 + SWING_PAD]; };
    const slabX = () => { const [lo, hi] = bounds(); return swingAt(speedFor(n), t, lo, hi); };

    function stat() {
      const h = ctx.tr('games.stack.height', '{n} high', { n: slabs.length - 1 });
      ctx.stat(combo >= 2 ? `${h} · ${ctx.tr('games.stack.run', 'Perfect ×{n}', { n: combo })}` : h);
    }
    stat();

    function drop() {
      if (ended || paused) return;
      tapped = true;
      const below = top();
      const w = below.w;
      const x = slabX();
      const [lo, hi] = bounds();
      const sp = speedFor(n);
      const d = x - below.c;
      const yTop = slabs.length * SLAB_H;
      if (Math.abs(d) <= PERFECT) {
        combo += 1;
        let nw = w;
        if (combo >= COMBO_FROM) nw = Math.min(START, w + Math.min(GROW * (combo - COMBO_FROM + 1), GROW_MAX));
        points += dropPoints(n, accuracyPercent(true, combo, w, w), speedPercent(t, hi - lo, sp));
        slabs.push({ c: below.c, w: nw });
        pulses.push({ c: below.c, w: nw, y: yTop, age: 0, n, big: nw > w });
        ctx.haptic('tap');
      } else {
        combo = 0;
        const left = Math.max(x - w / 2, below.c - below.w / 2);
        const right = Math.min(x + w / 2, below.c + below.w / 2);
        const kept = right - left;
        if (kept < MIN_KEEP) {
          pieces.push({ x, y: yTop, w, vy: 0, vx: d > 0 ? 104 : -104, rot: 0, vr: d > 0 ? 2.4 : -2.4, age: 0, n });
          ended = true;
          overAt = 0;
          ctx.haptic('hit');
          if (ctx.reduced) overAt = 1; // a short wait only
          ctx.score(points);
          stat();
          return;
        }
        points += dropPoints(n, accuracyPercent(false, 0, kept, w), speedPercent(t, hi - lo, sp));
        slabs.push({ c: (left + right) / 2, w: kept });
        // The cut-off part falls from the side that hangs over.
        const l0 = x - w / 2, r0 = x + w / 2;
        if (l0 < left) pieces.push({ x: (l0 + left) / 2, y: yTop, w: left - l0, vy: 0, vx: -104, rot: 0, vr: -2.4, age: 0, n });
        if (r0 > right) pieces.push({ x: (right + r0) / 2, y: yTop, w: r0 - right, vy: 0, vx: 104, rot: 0, vr: 2.4, age: 0, n });
        ctx.haptic('tap');
      }
      n += 1;
      t = 0;
      ctx.score(points);
      stat();
    }

    function finishNow() {
      if (ended && overAt < 0) return;
      ended = true;
      overAt = -1;
      ctx.score(points);
      ctx.over();
    }

    function step(dt) {
      if (!ended) t += dt * 1000;
      const target = Math.max(0, slabs.length * SLAB_H - H * 0.45);
      cam += (target - cam) * (ctx.reduced ? 1 : 1 - Math.exp(-dt * 4));
      easeSky(ctx.reduced ? 1 : 1 - Math.exp(-dt * 3));
      for (const p of pieces) {
        p.age += dt;
        p.vy += 3920 * dt;
        p.y -= p.vy * dt;
        p.x += p.vx * dt;
        p.rot += p.vr * dt;
      }
      for (let i = pieces.length - 1; i >= 0; i--) if (pieces[i].y < cam - H * 0.5 - 400) pieces.splice(i, 1);
      for (const p of pulses) p.age += dt;
      for (let i = pulses.length - 1; i >= 0; i--) if (pulses[i].age > RING_S) pulses.splice(i, 1);
      if (ended && overAt >= 0) {
        overAt += dt;
        if (overAt >= (ctx.reduced ? 0.3 : 0.9)) finishNow();
      }
    }

    // The slab colours: hue (start - 6 a slab), lightness from 64% moved until 3:1 from the field.
    const hue0 = rnd() * 360;
    const lum = ([r, g2, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g2) + 0.0722 * f(b); };
    const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
    function hsl(h, sat, l) {
      const k = (n) => (n + h / 30) % 12, a = sat * Math.min(l, 1 - l);
      const f = (n) => Math.round(255 * (l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1))));
      return [f(0), f(8), f(4)];
    }
    // Light or dark look: from the ink (rgba surfaces say nothing), read as a colour.
    function inkRgb() {
      const v = ctx.css('ink') || '';
      const m = /(\d+)[ ,]+(\d+)[ ,]+(\d+)/.exec(v);
      return m ? [+m[1], +m[2], +m[3]] : /^#([0-9a-f]{6})$/i.test(v) ? hexRgb(v) : [18, 24, 21];
    }
    const isLight = () => lum(inkRgb()) < 0.4;
    const plain = () => document.documentElement.getAttribute('data-contrast') === 'more';
    // What a slab must stand out from: the pale sky (about 75% bright), the dark sky, or the plain surface.
    function fieldBg() { return isLight() ? (plain() ? [255, 255, 255] : [225, 225, 225]) : plain() ? [0, 0, 0] : [40, 40, 40]; }
    let colourKey = '', colours = [];
    const colourOf = (i) => {
      const key = ctx.css('ink') + plain();
      if (key !== colourKey) { colourKey = key; colours = []; }
      if (!colours[i]) {
        const bg = fieldBg();
        const h = (((hue0 - 6 * i) % 360) + 360) % 360;
        const dir = lum(bg) > 0.4 ? -0.02 : 0.02;
        let l = 0.64, rgb = hsl(h, 0.52, l);
        for (let k = 0; k < 40 && ratio(rgb, bg) < 3; k++) { l = Math.min(0.95, Math.max(0.05, l + dir)); rgb = hsl(h, 0.52, l); }
        colours[i] = `rgb(${rgb.join(',')})`;
      }
      return [colours[i]];
    };
    // The sky: top, horizon and bottom colours from the top slab's hue (scene.js's skyTargets), eased.
    const mixc = (a, b, k) => a.map((v, i) => Math.round(v + (b[i] - v) * k));
    const sky = { top: null, horizon: null, bottom: null, key: '' };
    function skyTargets() {
      const h = (((hue0 - 6 * (slabs.length - 1)) % 360) + 360) % 360;
      const light = isLight();
      const hh = (x) => (h + x + 360) % 360;
      const brandV = ctx.css('brand');
      const brand = /^#([0-9a-f]{6})$/i.test(brandV) ? hexRgb(brandV) : light ? [204, 255, 204] : [120, 200, 120];
      return light
        ? { top: hsl(hh(55), 0.55, 0.72), horizon: mixc(hsl(hh(20), 0.7, 0.86), brand, 0.2), bottom: hsl(hh(0), 0.55, 0.8) }
        : { top: hsl(hh(50), 0.5, 0.08), horizon: mixc(hsl(hh(15), 0.38, 0.2), brand, 0.08), bottom: hsl(hh(0), 0.32, 0.13) };
    }
    function easeSky(k) {
      const want = skyTargets();
      const key = String(isLight());
      for (const n of ['top', 'horizon', 'bottom']) sky[n] = sky[n] && key === sky.key ? mixc(sky[n], want[n], k) : want[n];
      sky.key = key;
    }
    easeSky(1);
    const FH = SLAB_H; // a slab is as tall as the step, so there is no gap
    const sy = (h) => H - GROUND - (h - cam); // screen y (units) of a height

    function rr(x, y, w, h, r) {
      g.beginPath();
      if (g.roundRect) g.roundRect(x, y, w, h, r); else g.rect(x, y, w, h);
    }

    // One slab: its top-left corner (x, y) and width, its colour, an alpha, and an outline colour or null.
    function box(x, y, w, [col], alpha, line) {
      g.globalAlpha = alpha;
      g.fillStyle = 'rgba(0,0,0,0.25)';
      rr(x + 3, y + 3, w, FH, 3);
      g.fill();
      g.fillStyle = col;
      rr(x, y, w, FH, 3);
      g.fill();
      g.fillStyle = 'rgba(255,255,255,0.25)';
      g.fillRect(x + 2, y, Math.max(0, w - 4), 2);
      if (line) {
        g.strokeStyle = line;
        g.lineWidth = 3;
        rr(x, y, w, FH, 3);
        g.stroke();
      }
      g.globalAlpha = 1;
    }

    function draw() {
      g.clearRect(0, 0, W, H);
      const ink = ctx.css('ink') || '#111';
      if (!plain()) {
        const gr = g.createLinearGradient(0, 0, 0, H);
        gr.addColorStop(0, `rgb(${sky.top})`);
        gr.addColorStop(0.7, `rgb(${sky.horizon})`);
        gr.addColorStop(1, `rgb(${sky.bottom})`);
        g.fillStyle = gr;
        g.fillRect(0, 0, W, H);
      }
      // The ground.
      g.fillStyle = ink;
      g.globalAlpha = 0.35;
      rr(-20, sy(0) + 2, W + 40, 200, 0);
      g.fill();
      g.globalAlpha = 1;
      for (let i = 0; i < slabs.length; i++) {
        const s = slabs[i];
        const y = sy((i + 1) * SLAB_H);
        if (y > H + SLAB_H || y < -SLAB_H) continue;
        box(s.c - s.w / 2, y + SLAB_H - FH, s.w, colourOf(i), 1, null);
      }
      // A perfect: a white frame and a tinted plate that spread and fade (scene.js's rings).
      for (const p of pulses) {
        const k = p.age / RING_S;
        const grow = ctx.reduced ? 1.08 : 1.08 + k * (p.big ? 0.55 : 0.35);
        const y = sy(p.y + SLAB_H);
        const padX = (p.w * (grow - 1)) / 2, padY = (FH * (grow - 1)) / 2;
        g.fillStyle = colourOf(p.n)[0];
        g.globalAlpha = 0.32 * (1 - k);
        g.fillRect(p.c - p.w / 2 - padX - 6, y - padY - 6, p.w + padX * 2 + 12, FH + padY * 2 + 12);
        g.globalAlpha = 0.95 * (1 - k);
        g.strokeStyle = '#fff';
        g.lineWidth = 5;
        g.strokeRect(p.c - p.w / 2 - padX, y - padY, p.w + padX * 2, FH + padY * 2);
        g.globalAlpha = 1;
      }
      for (const p of pieces) {
        g.save();
        g.translate(p.x, sy(p.y + SLAB_H) + FH / 2);
        g.rotate(p.rot);
        box(-p.w / 2, -FH / 2, p.w, colourOf(p.n), Math.min(1, Math.max(0, (1.4 - p.age) / 0.8)), null);
        g.restore();
      }
      g.globalAlpha = 1;
      if (!ended) {
        const w = top().w;
        const x = slabX();
        const y = sy((slabs.length + 1) * SLAB_H) - (ctx.reduced ? 0 : 0);
        box(x - w / 2, y + SLAB_H - FH, w, colourOf(slabs.length), 1, ink);
      }
      if (!tapped && !ended) {
        g.fillStyle = ink;
        g.font = '700 44px "Jua", "Segoe UI", sans-serif';
        g.textAlign = 'center';
        g.fillText(ctx.tr('games.stack.tap', 'Tap to drop'), W / 2, H * 0.22);
      }
    }

    function frame(now) {
      raf = 0;
      if (paused) return;
      const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
      last = now;
      step(dt);
      draw();
      if (overAt >= 0 || !ended) raf = requestAnimationFrame(frame);
    }
    function startLoop() {
      if (raf) return;
      last = performance.now();
      raf = requestAnimationFrame(frame);
    }
    draw();
    startLoop();

    const onDown = (e) => { e.preventDefault(); drop(); };
    field.addEventListener('pointerdown', onDown);
    const onKey = (e) => {
      if (e.target?.closest?.('input, textarea') && e.target !== field) return;
      if (e.key === ' ' || e.key === 'Enter' || e.key === 'ArrowDown') {
        e.preventDefault();
        if (!e.repeat) drop();
      }
    };
    document.addEventListener('keydown', onKey);

    return {
      pause() { paused = true; if (raf) cancelAnimationFrame(raf); raf = 0; },
      resume() { if (!paused) return; paused = false; startLoop(); },
      destroy() {
        paused = true;
        if (raf) cancelAnimationFrame(raf);
        raf = 0;
        field.removeEventListener('pointerdown', onDown);
        document.removeEventListener('keydown', onKey);
        ro?.disconnect();
        canvas.remove();
      },
      finish() { finishNow(); },
    };
  });
})();
