// Word Rain, a mini game (Augy, 18 December 2026; docs/mini-games-spec.md): a mini version of
// uwuapps' Word Rain (wordrain-game, js/rules.js). Short words fall; type each one before it
// lands in the water. A word that lands raises the water, a word you type lowers it, and the round
// ends when the water reaches the top. One standard difficulty, no choices.
//
// Rules (as the full game's, with a gentler start and a shorter round):
//   - A word falls about 13 seconds at first (fallSeconds), faster by 10% a level and a little
//     more as the time goes (speedMultiplier); a level is 20 seconds. A new word comes every
//     3 seconds at first, down to 1.1 (spawnIntervalMs). The first comes after 0.6 seconds.
//   - Words are 3 to 6 letters from a list of buses, trains and the places that go with them:
//     up to 4 letters at first, up to 5 from 20 seconds, up to 6 from 50 (longestAt).
//   - A double (chance 10% rising to 30%) is a bigger word worth twice the points.
//   - Typing: a letter goes to the lowest word the typed letters so far are the start of. If they
//     are the start of none, a letter that starts a word begins again, and any other is ignored.
//     Backspace clears what's typed.
//   - Points: a popped word is worth floor(letters × (2 if a double) × (1 + 0.2 × (level - 1))).
//   - Water: a word that lands raises it 0.10 (0.13 for a double), a word popped lowers it 0.04
//     (0.05 for a double). Full water (shown water too, it eases) ends the round.
//   - Keys: a letter keyboard is drawn under the rain, for phones (it plays better than the
//     phone's own keyboard, which would hide the rain); on a computer, type on the keyboard.
//     Backspace or Escape clears the typing. P is a letter here, not Pause.
//
// Look: follows uwuapps' Word Rain (wordrain-game's js/game.js draw code and css/style.css), in
// flat 2D: each word is a teardrop in the brand's fill (a double is bigger, with a "2" badge)
// with its word on a pill under it; the word being typed gets a ring round its drop, a brand
// pill, and its typed letters underlined; flat water with a waving lighter surface line, rising
// as words land and sinking as they pop; splash particles that fall under gravity (none with
// reduced motion); a typing box and an on-screen keyboard of flat keys that turn brand-coloured
// when pressed. Colours come from the theme tokens by the original's recipes, so they hold in
// light, dark and High contrast. Drops drift sideways a little as they fall, as the original's do.
// Sizes are the original's scaled down (a drop 14 wide, a double 20) to fit the mini field.
//
// In step with the app's features/games/game_wordrain.dart: the rules (the constants and the
// functions down to WORDS) and the words are the same in both.
(() => {
  const LEVEL_SECONDS = 20;
  const WATER_MISS = 0.1;
  const WATER_HIT = 0.04;
  const DOUBLE_MISS_WEIGHT = 1.3;
  const DOUBLE_HIT_WEIGHT = 1.25;
  const FIRST_SPAWN_MS = 600;
  const WATER_FULL = 0.99;

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const levelAt = (seconds) => 1 + Math.floor(seconds / LEVEL_SECONDS);
  const speedMultiplier = (seconds, level) => 1 + (level - 1) * 0.1 + Math.min(0.5, seconds * 0.008);
  const fallSeconds = (seconds, level) => 13 / speedMultiplier(seconds, level);
  const spawnIntervalMs = (seconds, level) => Math.max(1100, 3000 - seconds * 10 - level * 40);
  const doubleChance = (seconds) => clamp(0.1 + seconds * 0.002, 0.1, 0.3);
  const longestAt = (seconds) => (seconds < 20 ? 4 : seconds < 50 ? 5 : 6);
  const wordScore = (length, isDouble, level) => Math.floor(length * (isDouble ? 2 : 1) * (1 + (level - 1) * 0.2));
  const waterAfter = (water, hit, isDouble) =>
    clamp(water + (hit ? -WATER_HIT * (isDouble ? DOUBLE_HIT_WEIGHT : 1) : WATER_MISS * (isDouble ? DOUBLE_MISS_WEIGHT : 1)), 0, 1);

  const WORDS = ('bus stop train fare tap card ride seat door exit gate line map walk wait queue lift ' +
    'road lane turn left right back next last first early late soon fast slow quick tram rail track ' +
    'metro depot hub yard bay dock port pier bridge tunnel hill park mall shop cafe food rice noodle tea ' +
    'milk bread egg fish duck swan bird tree leaf rain wind sun moon star cloud storm mist haze warm cool ' +
    'hot cold dry wet day night week month year hour time clock watch bell horn lamp sign light green red ' +
    'blue pink gold grey white black brown north south east west near far here there home work school ' +
    'class book pen bag box coat hat shoe sock belt ring bike cab van car jeep truck ship boat ferry sail ' +
    'wave sea sand salt sweet sour spicy mild big small tall short wide thin long deep high low flat round ' +
    'sharp soft hard loud calm busy quiet happy kind safe clean fresh new old free open shut full empty ' +
    'ready move stay go come give take make find keep pick drop push pull hold jump skip stand sit sleep ' +
    'wake dream plan trip tour visit map guide pass pay save earn coin cent dollar price cost cheap deal ' +
    'sale gift prize win play game fun joy smile laugh').split(/\s+/).filter((w, i, a) => w.length >= 3 && w.length <= 6 && a.indexOf(w) === i);

  const ROWS = [[...'qwertyuiop'], [...'asdfghjkl'], ['!', ...'zxcvbnm', '<']];
  const DROP_R = 14, DOUBLE_R = 20, PILL_H = 22, PILL_GAP = 4, PILL_PAD = 8;
  const WORD_FONT = '600 15px "Jua", "Segoe UI", sans-serif';
  const DARK_WATER = ['#2a6fd6', '#6aa8f2'], LIGHT_WATER = ['#2f7fe0', '#9cc9ff'];

  function parseColor(value) {
    const t = (value || '').trim();
    if (t.startsWith('#')) {
      let hex = t.slice(1);
      if (hex.length === 3) hex = [...hex].map((c) => c + c).join('');
      const n = parseInt(hex.slice(0, 6), 16);
      return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255, a: 1 };
    }
    const m = t.match(/rgba?\(([^)]+)\)/);
    if (m) {
      const [r, g, b, a = 1] = m[1].split(/[\s,/]+/).filter(Boolean).map(Number);
      return { r, g, b, a };
    }
    return { r: 0, g: 0, b: 0, a: 1 };
  }
  const mix = (a, b, t) => ({ r: a.r * t + b.r * (1 - t), g: a.g * t + b.g * (1 - t), b: a.b * t + b.b * (1 - t), a: 1 });
  const over = (fg, bg) => mix(fg, bg, fg.a);
  const rgba = (c, alpha = 1) => `rgba(${Math.round(c.r)}, ${Math.round(c.g)}, ${Math.round(c.b)}, ${alpha})`;

  MiniGames.define('wordrain', (ctx) => {
    const field = ctx.field;
    const canvas = document.createElement('canvas');
    field.appendChild(canvas);
    const g = canvas.getContext('2d');

    // The original's palette recipes, from our tokens.
    function palette() {
      const tok = (n) => parseColor(ctx.css(n));
      const brand = tok('brand');
      const page = mix(brand, tok('bg'), 0.1);
      const strong = over(tok('surface-strong'), page);
      const [w, wl] = document.documentElement.dataset.mode === 'dark' ? DARK_WATER : LIGHT_WATER;
      return {
        strong, fill: mix(brand, strong, 0.55), fillStrong: mix(brand, strong, 0.75), page,
        ink: tok('ink'), brandInk: tok('brand-ink'), onBrand: tok('on-brand'), muted: tok('muted'),
        error: parseColor(ctx.css('error') || '#c62828'), water: parseColor(w), waterLine: parseColor(wl),
      };
    }

    let W = 0, H = 0, dpr = 1;
    let drops = []; // { word, x, y (the drop's centre), r, w (the pill), double, drift, born, id }
    let parts = []; // splash particles
    let typed = '';
    let score = 0;
    let target = 0; // where the misses and hits put the water, 0..1
    let shown = 0; // the water as drawn, easing to target
    let seconds = 0, phase = 0, sinceSpawn = 0, spawned = 0, nextId = 1;
    let running = true, ended = false, raf = 0, last = 0, shakeT = 0, lastLevel = 1;
    let keys = [];
    let down = null; // the key pressed, and when
    let lay = { rainH: 0, stripY: 0, stripH: 0 };
    let pal = palette();

    function resize() {
      const r = field.getBoundingClientRect();
      if (!r.width || !r.height) return;
      const oldRain = lay.rainH;
      dpr = window.devicePixelRatio || 1;
      W = r.width; H = r.height;
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
      canvas.style.width = '100%'; canvas.style.height = '100%';
      const keyH = clamp(H * 0.08, 32, 44);
      const gap = 5;
      const kbH = keyH * 3 + gap * 2 + 8;
      const stripH = 34;
      lay = { rainH: H - kbH - stripH - 12, stripY: H - kbH - stripH - 6, stripH };
      if (oldRain) for (const d of drops) d.y *= lay.rainH / oldRain;
      keys = [];
      ROWS.forEach((row, ri) => {
        // As the original's rows: equal columns across the whole width, Clear and Backspace two wide.
        const cols = row.reduce((n, ch) => n + (ch === '!' || ch === '<' ? 2 : 1), 0);
        const unit = (W - 12 - gap * (row.length - 1)) / cols;
        let x = 6;
        const y = H - kbH + 4 + ri * (keyH + gap);
        for (const ch of row) {
          const w = unit * (ch === '!' || ch === '<' ? 2 : 1) + (ch === '!' || ch === '<' ? 0 : 0);
          keys.push({ ch, x, y, w, h: keyH });
          x += w + gap;
        }
      });
      draw();
    }

    g.font = WORD_FONT;
    const measure = (d) => {
      g.font = WORD_FONT;
      d.w = g.measureText(d.word).width + PILL_PAD * 2;
    };
    const bottomOf = (d) => d.y + d.r + PILL_GAP + PILL_H;

    function spawn() {
      const maxLen = longestAt(seconds);
      const pool = WORDS.filter((w) => w.length <= maxLen);
      const word = pool[Math.floor(ctx.random() * pool.length)];
      const dbl = ctx.random() < doubleChance(seconds);
      const r = dbl ? DOUBLE_R : DROP_R;
      const d = { word, double: dbl, r, x: 0, y: r * 1.2 + 1, w: 0, drift: (ctx.random() - 0.5) * 20, born: seconds, id: nextId++ }; // the tip fully inside the top
      measure(d);
      const half = Math.max(r * 1.1, d.w / 2) + 6;
      d.x = W > half * 2 ? half + ctx.random() * (W - half * 2) : W / 2;
      drops.push(d);
      spawned++;
    }

    const level = () => levelAt(seconds);
    const surfaceY = () => lay.rainH * (1 - shown);

    function splash(x, y, miss) {
      if (ctx.reduced) return;
      const col = miss ? pal.waterLine : pal.brandInk;
      for (let i = 0; i < (miss ? 16 : 12); i++) {
        parts.push({ x, y, r: 1 + ctx.random() * (miss ? 2.2 : 1), vx: (ctx.random() - 0.5) * 160, vy: -40 - ctx.random() * 120, life: 0.3 + ctx.random() * 0.4, t: 0, col });
      }
    }

    function pop(d) {
      drops = drops.filter((o) => o !== d);
      score += wordScore(d.word.length, d.double, level());
      ctx.score(score);
      target = waterAfter(target, true, d.double);
      splash(d.x, d.y, false);
      ctx.haptic('tap');
    }

    function land(d) {
      drops = drops.filter((o) => o !== d);
      target = waterAfter(target, false, d.double);
      splash(d.x, surfaceY(), true);
      if (typed && !drops.some((o) => o.word.startsWith(typed))) typed = '';
      ctx.haptic('hit');
    }

    const lowest = (prefix) => {
      let best = null;
      for (const d of drops) if (d.word.startsWith(prefix) && (!best || d.y > best.y)) best = d;
      return best;
    };
    const targetDrop = () => (typed ? lowest(typed) : null);

    function press(ch) {
      if (!running || ended) return;
      if (ch === '<') { typed = typed.slice(0, -1); draw(); return; }
      if (ch === '!') { typed = ''; draw(); return; }
      let next = typed + ch;
      let hit = lowest(next);
      if (!hit && typed) { next = ch; hit = lowest(next); } // start again on this letter
      if (!hit) { shakeT = 0.3; draw(); return; }
      typed = next;
      if (hit.word === typed) { pop(hit); typed = ''; }
      draw();
    }

    function step(dt) {
      seconds += dt;
      const lv = level();
      phase += 80 * (1 + lv * 0.05) * dt;
      if (lv !== lastLevel) { lastLevel = lv; ctx.stat(ctx.tr('games.wordrain.level', 'Level {n}', { n: lv })); }
      sinceSpawn += dt * 1000;
      if ((spawned === 0 && sinceSpawn >= FIRST_SPAWN_MS) || (spawned > 0 && sinceSpawn >= spawnIntervalMs(seconds, lv))) {
        sinceSpawn = 0;
        spawn();
      }
      for (const d of [...drops]) {
        d.y += (lay.rainH / fallSeconds(d.born, levelAt(d.born))) * dt;
        d.x += Math.sin((seconds + d.id) * 0.6) * 10 * dt + d.drift * dt * 0.15;
        const half = Math.max(d.r * 1.1, d.w / 2) + 6;
        d.x = W > half * 2 ? clamp(d.x, half, W - half) : W / 2;
        if (bottomOf(d) >= surfaceY()) land(d);
      }
      shown = ctx.reduced ? target : shown + (target - shown) * (1 - Math.exp(-dt / 0.8));
      for (const p of parts) { p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 320 * dt; }
      parts = parts.filter((p) => p.t <= p.life);
      shakeT = Math.max(0, shakeT - dt);
      if (target >= 1 && shown >= WATER_FULL) end();
    }

    function end() {
      if (ended) return;
      ended = true; running = false;
      cancelAnimationFrame(raf);
      draw();
      ctx.score(score);
      ctx.over();
    }

    function frame(now) {
      if (!running) return;
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      step(dt);
      if (!ended) { draw(); raf = requestAnimationFrame(frame); }
    }

    function rr(x, y, w, h, r) {
      g.beginPath();
      g.moveTo(x + r, y);
      g.arcTo(x + w, y, x + w, y + h, r);
      g.arcTo(x + w, y + h, x, y + h, r);
      g.arcTo(x, y + h, x, y, r);
      g.arcTo(x, y, x + w, y, r);
      g.closePath();
    }

    function teardrop(x, y, r) {
      g.beginPath();
      g.moveTo(x, y - r * 1.2);
      g.bezierCurveTo(x + r, y - r, x + r * 0.9, y + r * 0.2, x, y + r);
      g.bezierCurveTo(x - r * 0.9, y + r * 0.2, x - r, y - r, x, y - r * 1.2);
      g.closePath();
    }

    function drawWater(top, bottom) {
      const depth = bottom - top;
      if (depth <= 0.5) return;
      const amp = clamp(depth * 0.04, 1, 8), len = 120, surf = [];
      for (let x = 0; x <= W + 6; x += 6) {
        const wave = ctx.reduced ? 0 : Math.sin((x + phase) / len) * amp * 0.5 + Math.cos((x * 0.6 + phase * 0.6) / (len * 0.85)) * amp * 0.25;
        surf.push([x, Math.min(bottom, top + wave)]);
      }
      g.beginPath(); g.moveTo(0, bottom);
      for (const [x, y] of surf) g.lineTo(x, y);
      g.lineTo(W, bottom); g.closePath();
      g.fillStyle = rgba(pal.water); g.fill();
      g.beginPath();
      surf.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
      g.lineWidth = 3; g.strokeStyle = rgba(pal.waterLine); g.stroke();
    }

    function drawDrop(d, isTarget) {
      const { x, y, r } = d;
      teardrop(x, y, r);
      g.fillStyle = rgba(d.double ? pal.fillStrong : pal.fill); g.fill();
      g.lineWidth = 1.5; g.strokeStyle = rgba(pal.brandInk, 0.55); g.stroke();
      if (d.double) {
        const bx = x + r * 0.62, by = y - r * 0.62;
        g.beginPath(); g.arc(bx, by, 9, 0, Math.PI * 2); g.fillStyle = rgba(pal.brandInk); g.fill();
        g.font = '700 12px "Jua", "Segoe UI", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillStyle = rgba(pal.page); g.fillText('2', bx, by + 1);
      }
      if (isTarget) {
        g.beginPath(); g.arc(x, y, r + 6, 0, Math.PI * 2); g.lineWidth = 2; g.strokeStyle = rgba(pal.brandInk); g.stroke();
      }
      const px = x - d.w / 2, py = y + r + PILL_GAP;
      rr(px, py, d.w, PILL_H, PILL_H / 2);
      g.fillStyle = rgba(isTarget ? pal.fillStrong : pal.strong); g.fill();
      g.lineWidth = 1; g.strokeStyle = rgba(pal.ink, 0.18); g.stroke();
      g.font = WORD_FONT; g.textAlign = 'left'; g.textBaseline = 'middle';
      g.fillStyle = rgba(isTarget ? pal.onBrand : pal.ink);
      g.fillText(d.word, px + PILL_PAD, py + PILL_H / 2 + 1);
      if (isTarget && typed) {
        g.fillRect(px + PILL_PAD, py + PILL_H - 5, g.measureText(typed).width, 2);
      }
    }

    function draw() {
      if (!W) return;
      pal = palette();
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, W, H);
      g.save();
      g.beginPath(); g.rect(0, 0, W, lay.rainH); g.clip();
      drawWater(surfaceY(), lay.rainH);
      const tgt = targetDrop();
      for (const d of drops) drawDrop(d, d === tgt);
      for (const p of parts) {
        g.fillStyle = rgba(p.col, 1 - p.t / p.life);
        g.beginPath(); g.arc(p.x, p.y, p.r, 0, Math.PI * 2); g.fill();
      }
      g.restore();

      // The typing box: a wrong letter shakes it and turns it red for a moment, as the original's.
      const bad = shakeT > 0;
      const sx = bad ? Math.sin(shakeT * 60) * 5 * (shakeT / 0.3) : 0;
      rr(10 + sx, lay.stripY, W - 20, lay.stripH, 12);
      g.fillStyle = rgba(pal.strong); g.fill();
      g.lineWidth = 1; g.strokeStyle = rgba(bad ? pal.error : pal.ink, 0.45); g.stroke();
      g.textAlign = 'center'; g.textBaseline = 'middle';
      if (typed) { g.font = '700 18px "Jua", "Segoe UI", sans-serif'; g.fillStyle = rgba(bad ? pal.error : pal.brandInk); g.fillText([...typed].join('\u200a'), W / 2 + sx, lay.stripY + lay.stripH / 2 + 1); }
      else { g.font = '600 13px "Jua", "Segoe UI", sans-serif'; g.fillStyle = rgba(pal.muted); g.fillText(ctx.tr('games.wordrain.type', 'Start typing!').toUpperCase(), W / 2, lay.stripY + lay.stripH / 2 + 1); }

      // The keys: flat, brand-coloured while pressed.
      const now = performance.now();
      for (const k of keys) {
        const dn = down && down.ch === k.ch && now - down.at < 120;
        rr(k.x, k.y + (dn ? 1 : 0), k.w, k.h, 10);
        g.fillStyle = rgba(dn ? pal.fill : pal.strong); g.fill();
        g.lineWidth = 1; g.strokeStyle = rgba(pal.ink, 0.18); g.stroke();
        const cx = k.x + k.w / 2, cy = k.y + (dn ? 1 : 0) + k.h / 2;
        g.fillStyle = rgba(dn ? pal.onBrand : pal.ink); g.strokeStyle = rgba(dn ? pal.onBrand : pal.ink);
        if (k.ch === '<') {
          g.lineWidth = 2; g.lineCap = 'round'; g.lineJoin = 'round';
          g.beginPath(); g.moveTo(cx - 9, cy); g.lineTo(cx - 3, cy - 7); g.lineTo(cx + 9, cy - 7); g.lineTo(cx + 9, cy + 7); g.lineTo(cx - 3, cy + 7); g.closePath(); g.stroke();
          g.beginPath(); g.moveTo(cx, cy - 3); g.lineTo(cx + 5, cy + 3); g.moveTo(cx + 5, cy - 3); g.lineTo(cx, cy + 3); g.stroke();
        } else if (k.ch === '!') {
          g.lineWidth = 2; g.lineCap = 'round'; g.lineJoin = 'round'; // undo: Clear typing
          g.beginPath(); g.moveTo(cx - 6, cy - 5); g.lineTo(cx - 6, cy + 1); g.lineTo(cx, cy + 1); g.moveTo(cx - 6, cy + 1); g.bezierCurveTo(cx - 3, cy - 7, cx + 8, cy - 6, cx + 8, cy + 3); g.stroke();
        } else { g.font = '600 17px "Jua", "Segoe UI", sans-serif'; g.fillText(k.ch.toUpperCase(), cx, cy + 1); }
      }
    }

    function onPointer(e) {
      const r = canvas.getBoundingClientRect();
      const x = e.clientX - r.left, y = e.clientY - r.top;
      const k = keys.find((q) => x >= q.x - 2 && x <= q.x + q.w + 2 && y >= q.y - 3 && y <= q.y + q.h + 3);
      if (k) { e.preventDefault(); down = { ch: k.ch, at: performance.now() }; press(k.ch); setTimeout(() => { if (!running && !ended) draw(); }, 125); }
    }

    function onKey(e) {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.target.closest?.('input, textarea, select, [contenteditable]')) return;
      const k = e.key;
      let ch = null;
      if (k.length === 1 && /[a-z]/i.test(k)) ch = k.toLowerCase();
      else if (k === 'Backspace') ch = '<';
      else if (k === 'Escape') ch = '!';
      if (!ch) return;
      // Before games.js's own listener, which would take P for Pause.
      e.stopPropagation();
      e.preventDefault();
      press(ch);
    }

    canvas.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey, true);
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(resize) : null;
    ro?.observe(field);
    resize();
    ctx.stat(ctx.tr('games.wordrain.level', 'Level {n}', { n: 1 }));
    last = performance.now();
    raf = requestAnimationFrame(frame);

    return {
      pause() { running = false; cancelAnimationFrame(raf); draw(); },
      resume() { if (ended || running) return; running = true; last = performance.now(); raf = requestAnimationFrame(frame); },
      destroy() {
        running = false; ended = true;
        cancelAnimationFrame(raf);
        ro?.disconnect();
        canvas.removeEventListener('pointerdown', onPointer);
        document.removeEventListener('keydown', onKey, true);
        canvas.remove();
      },
      finish() { ctx.score(score); end(); },
    };
  });
})();
