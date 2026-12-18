// Mini game: Station guess (docs/mini-games-spec.md), after the uwuapps Station Guess game
// (mrtguess-game). Name the MRT or LRT station from its name with the letters hidden.
//
// Rules: five stations a round. Each shows its name with its letters hidden (spaces and dashes
// shown), and its line codes as badges. A letter shows every 4 seconds, at random places, until
// two thirds of them are showing; a further 4 seconds and the time is up. Pick the name from four
// choices (tap, or keys 1 to 4). A wrong pick is crossed out and shows a letter at once.
// Points: a station starts at 120 points; each letter the clock shows costs 12, each wrong pick
// 15 (the letter it shows is free); never under 10 for a right pick, 0 for a time up. All five
// right adds 50. So a round is 50 to 650 points (the full game: 1000 a station, 60 a letter, 20
// a wrong guess, scaled down). No difficulty to choose: it is always this one.
//
// Stations come from data/rail.json (ctx.rail()). The answers are mostly MRT, so LRT stations,
// which few know, are only the answer one time in five; any station may be a wrong choice.
//
// Look: follows the original's (mrtguess-game main-site/js/round-view.js maskMarkup and css/style.css
// .mask, .word, .tile, .tile.blank, .tile.fresh, tile-pop, .reveal-bar, .chip, .field.shake, .feedback.miss):
// flat tiles on --surface-strong with a thin border, 8px corners and 4px between a word's tiles; a
// hidden letter is a blank tile with a short line low down; a letter showing for the first time pops
// in (scale 0.6 to 1 in 0.22 s) in the brand fill with brand writing; a 6px pill bar of --brand-ink
// fills to the next letter (hidden under reduced motion, as the original's is); a wrong pick shakes
// the choices and says so in the warn colour; the line codes are pill chips with a dot in the
// line's colour. The choices stand in for the original's text field and take its look. Its map
// hint is left out.
//
// In step with the app's features/games/game_station.dart. Plain script: MiniGames.define.
(function () {
  const STATIONS = 5;
  const START = 120;
  const AUTO_COST = 12;
  const WRONG_COST = 15;
  const MIN_RIGHT = 10;
  const PERFECT_BONUS = 50;
  const EVERY_MS = 4000;
  const NEXT_MS = 1500;
  const LRT = /^(BP|SW|SE|STC|PW|PE|PTC|SK|PG)\d/;

  // Letters that can show at most: two thirds of them, at least two.
  const capOf = (letters) => Math.max(2, Math.floor((letters * 2) / 3));
  const pointsFor = (autos, wrongs) => Math.max(MIN_RIGHT, START - AUTO_COST * autos - WRONG_COST * wrongs);
  const isLetter = (ch) => /[A-Za-z]/.test(ch);

  MiniGames.define('station', (ctx) => {
    const tr = ctx.tr;
    const rnd = ctx.random;
    const root = ctx.field;
    root.innerHTML = '';
    root.tabIndex = 0;
    const W = Math.max(240, root.clientWidth || 340);
    const unit = Math.max(11, Math.round(W / 24));
    const ink = ctx.css('ink') || '#111';
    let tile = 28; // set per station, so its longest word fits
    const muted = ctx.css('muted-strong') || ctx.css('muted') || '#555';
    const bg = ctx.css('bg') || '#fff';
    const tok = (n, d) => ctx.css(n) || d;
    const surfaceStrong = tok('surface-strong', bg);
    const surfaceBorder = tok('surface-border', 'rgba(0,0,0,.2)');
    const brandInk = tok('brand-ink', '#a00');
    const fillStrong = tok('brand-fill-strong', '#fcc');
    const onBrand = tok('on-brand', '#000');
    const warn = tok('warn', '#a24b08');
    const edge = `color-mix(in srgb, ${ink} 45%, transparent)`;
    let drawn = new Set(); // letters already face up, so only a new one flips

    const wrap = document.createElement('div');
    wrap.style.cssText = `position:absolute;inset:0;display:flex;flex-direction:column;gap:${Math.round(unit * 0.6)}px;padding:${Math.round(unit * 0.8)}px;box-sizing:border-box;color:${ink};font-size:${unit}px;line-height:1.2`;
    root.appendChild(wrap);
    wrap.innerHTML = `<p style="margin:auto;text-align:center;color:${muted}">…</p>`;

    let stations = [];
    let round = []; // the five
    let idx = 0;
    let turn = null; // the current station's state
    let total = 0;
    let rights = 0;
    let paused = false;
    let dead = false;
    let ended = false;
    let raf = 0;
    let last = 0;
    let nextTimer = 0;
    let els = null;

    const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

    function lineColour(code) {
      const p = (/^[A-Z]+/.exec(code) || [''])[0];
      const L = lines.find((l) => l.code === p || l.codes.includes(code));
      return L?.color || '#748477';
    }
    let lines = [];
    function newTurn() {
      const s = round[idx];
      const slots = [];
      [...s.name].forEach((ch, i) => { if (isLetter(ch)) slots.push(i); });
      const others = shuffle(stations.filter((x) => x.name !== s.name)).slice(0, 3);
      return {
        s,
        order: shuffle(slots.slice()),
        cap: capOf(slots.length),
        shown: 0,
        autos: 0,
        wrongs: 0,
        ticks: 0,
        clock: 0,
        choices: shuffle([s, ...others]).map((x) => x.name),
        crossed: new Set(),
        done: false,
        gain: 0,
        right: -1,
      };
    }

    function shownSet() { return new Set(turn.order.slice(0, turn.shown)); }

    function build() {
      wrap.innerHTML = '';
      const longest = Math.max(...turn.s.name.split(' ').map((w) => w.length));
      tile = Math.max(14, Math.min(34, Math.floor((W - unit * 1.6) / longest) - 4));
      const top = document.createElement('div');
      top.style.cssText = `display:flex;align-items:center;gap:6px;flex-wrap:wrap;min-height:${Math.round(unit * 1.8)}px`;
      for (const c of turn.s.codes.slice(0, 4)) {
        const b = document.createElement('span');
        b.style.cssText = `display:inline-flex;align-items:center;gap:6px;padding:2px ${Math.round(unit * 0.6)}px;border-radius:999px;background:${bg};border:1px solid ${surfaceBorder};font-size:${Math.round(unit * 0.85)}px;color:${ink};letter-spacing:.03em`;
        const dot = document.createElement('span');
        dot.style.cssText = `width:${Math.round(unit * 0.8)}px;height:${Math.round(unit * 0.8)}px;border-radius:50%;background:${lineColour(c)};flex:none`;
        b.append(dot, c);
        top.appendChild(b);
      }
      const q = document.createElement('span');
      q.textContent = tr('games.station.prompt', 'Which station?');
      q.style.cssText = `margin-left:auto;color:${muted};font-size:${Math.round(unit * 0.85)}px`;
      top.appendChild(q);

      const mask = document.createElement('div');
      mask.style.cssText = `display:flex;flex-wrap:wrap;justify-content:center;align-content:center;column-gap:${Math.round(tile * 0.6)}px;row-gap:10px;flex:1;min-height:${Math.round(tile * 1.4)}px`;
      mask.setAttribute('role', 'img');

      const bar = document.createElement('div');
      bar.style.cssText = `height:6px;width:min(260px,80%);align-self:center;border-radius:999px;background:${surfaceStrong};overflow:hidden;flex:none;${ctx.reduced ? 'visibility:hidden;' : ''}`;
      const fill = document.createElement('div');
      fill.style.cssText = `height:100%;width:0;background:${brandInk};border-radius:999px`;
      bar.appendChild(fill);

      const note = document.createElement('div');
      note.style.cssText = `text-align:center;font-weight:700;min-height:${Math.round(unit * 1.4)}px;flex:none;color:${ink};font-size:${Math.round(unit * 0.9)}px`;
      note.setAttribute('aria-live', 'polite');

      const grid = document.createElement('div');
      grid.style.cssText = `display:grid;grid-template-columns:1fr 1fr;gap:${Math.round(unit * 0.5)}px;flex:none`;
      const btns = turn.choices.map((name, i) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.dataset.i = String(i);
        b.textContent = name;
        b.style.cssText = `font:inherit;font-size:${Math.round(unit * 0.95)}px;font-weight:600;min-height:${Math.round(unit * 2.8)}px;padding:4px 8px;border-radius:12px;border:1px solid ${edge};background:${surfaceStrong};color:${ink};cursor:pointer;touch-action:manipulation;line-height:1.15`;
        b.addEventListener('click', () => pick(i));
        grid.appendChild(b);
        return b;
      });
      wrap.append(top, mask, bar, note, grid);
      els = { mask, fill, note, btns, grid };
      drawMask();
    }

    function drawMask() {
      const shown = shownSet();
      const full = turn.done;
      els.mask.innerHTML = '';
      const name = turn.s.name;
      els.mask.setAttribute('aria-label', full ? name : tr('games.station.mask', '{n} letters', { n: turn.order.length }));
      let word = null;
      [...name].forEach((ch, i) => {
        if (ch === ' ') { word = null; return; }
        if (!word) {
          word = document.createElement('span');
          word.style.cssText = 'display:inline-flex;gap:4px;white-space:nowrap';
          els.mask.appendChild(word);
        }
        const cell = document.createElement('span');
        const letter = isLetter(ch);
        const show = letter && (full || shown.has(i));
        const h = Math.round(tile * 1.25);
        const base = `display:inline-flex;align-items:center;justify-content:center;height:${h}px;font-size:${Math.round(tile * 0.72)}px;font-weight:600;color:${ink};`;
        if (!letter) {
          cell.textContent = ch;
          cell.style.cssText = base;
        } else {
          const fresh = show && !drawn.has(i);
          cell.style.cssText = base + `width:${tile}px;border-radius:8px;position:relative;box-sizing:border-box;border:1px solid ${surfaceBorder};background:${fresh ? fillStrong : surfaceStrong};${fresh ? `color:${onBrand};` : ''}`;
          if (show) {
            cell.textContent = ch.toUpperCase();
            if (fresh && !ctx.reduced) cell.animate([{ transform: 'scale(.6)', opacity: 0 }, { transform: 'scale(1)', opacity: 1 }], { duration: 220, easing: 'ease' });
          } else {
            const line = document.createElement('span');
            line.style.cssText = `position:absolute;left:22%;right:22%;bottom:18%;height:2px;border-radius:2px;background:${muted}`;
            cell.appendChild(line);
          }
        }
        word.appendChild(cell);
      });
      drawn = new Set(shown);
    }

    function markBtns() {
      els.btns.forEach((b, i) => {
        const crossed = turn.crossed.has(i);
        b.disabled = turn.done || crossed;
        b.style.opacity = '1';
        if (turn.done && turn.choices[i] === turn.s.name) {
          b.style.background = fillStrong; b.style.color = onBrand; b.style.borderColor = fillStrong;
        } else if (crossed) {
          b.style.textDecoration = 'line-through'; b.style.color = muted; b.style.borderStyle = 'dashed';
        }
      });
    }

    function setNote(text, miss) { els.note.textContent = text; els.note.style.color = miss ? warn : ink; }

    function frame() {
      raf = 0;
      if (paused || dead || !turn || turn.done) return;
      const now = performance.now();
      const dt = Math.min(100, now - last);
      last = now;
      advance(dt);
      if (turn && !turn.done) raf = requestAnimationFrame(frame);
    }

    // The clock moves on by dt ms: the letters show, then the time is up.
    function advance(dt) {
      if (!turn || turn.done) return;
      turn.clock += dt;
      while (turn.clock >= EVERY_MS && !turn.done) {
        turn.clock -= EVERY_MS;
        if (turn.ticks >= turn.cap) { timeUp(); return; }
        turn.ticks++;
        if (turn.shown < turn.cap) { turn.shown++; turn.autos++; }
        drawMask();
      }
      if (els) els.fill.style.width = `${Math.min(100, (turn.clock / EVERY_MS) * 100)}%`;
    }

    function pick(i) {
      if (dead || paused || !turn || turn.done || turn.crossed.has(i)) return;
      if (turn.choices[i] === turn.s.name) {
        turn.done = true;
        turn.right = i;
        turn.gain = pointsFor(turn.autos, turn.wrongs);
        total += turn.gain;
        rights++;
        ctx.score(total);
        ctx.haptic('win');
        setNote(tr('games.station.right', '+{n} points', { n: turn.gain }));
        finishTurn();
      } else {
        turn.crossed.add(i);
        turn.wrongs++;
        if (turn.shown < turn.cap) turn.shown++;
        ctx.haptic('hit');
        setNote(tr('games.station.miss', 'Not {name}: {n} points off', { name: turn.choices[i], n: WRONG_COST }), true);
        if (!ctx.reduced) els.grid.animate([{ transform: 'none' }, { transform: 'translateX(-6px)', offset: .25 }, { transform: 'translateX(5px)', offset: .5 }, { transform: 'translateX(-3px)', offset: .75 }, { transform: 'none' }], { duration: 300, easing: 'ease' });
        drawMask();
        markBtns();
      }
    }

    function timeUp() {
      turn.done = true;
      turn.gain = 0;
      ctx.haptic('hit');
      setNote(tr('games.station.up', 'Time’s up'));
      finishTurn();
    }

    function finishTurn() {
      cancelAnimationFrame(raf); raf = 0;
      els.fill.style.width = '0';
      drawMask();
      markBtns();
      nextTimer = setTimeout(next, ctx.reduced ? NEXT_MS - 400 : NEXT_MS);
    }

    function next() {
      nextTimer = 0;
      if (dead || ended) return;
      if (paused) { nextTimer = setTimeout(next, 200); return; }
      idx++;
      if (idx >= STATIONS) return end();
      start();
    }

    function end() {
      if (rights === STATIONS) { total += PERFECT_BONUS; ctx.score(total); }
      ended = true;
      ctx.over();
    }

    function start() {
      turn = newTurn();
      ctx.stat(tr('games.station.progress', '{n} of {total}', { n: idx + 1, total: STATIONS }));
      build();
      markBtns();
      last = performance.now();
      raf = requestAnimationFrame(frame);
    }

    function onKey(e) {
      if (e.ctrlKey || e.metaKey || e.altKey || paused || dead) return;
      if (e.key >= '1' && e.key <= '4') { e.preventDefault(); pick(Number(e.key) - 1); }
      else if ((e.key === ' ' || e.key === 'Enter') && turn?.done && nextTimer && !e.target.closest?.('button')) { e.preventDefault(); clearTimeout(nextTimer); next(); }
    }
    document.addEventListener('keydown', onKey);

    ctx.stat('');
    ctx.rail().then((data) => {
      if (dead) return;
      lines = data.lines || [];
      stations = (data.stations || []).filter((s) => s.name && s.codes?.length);
      const mrt = stations.filter((s) => s.codes.some((c) => !LRT.test(c)));
      const lrt = stations.filter((s) => !mrt.includes(s));
      const pool = [];
      const a = shuffle(mrt.slice());
      const b = shuffle(lrt.slice());
      while (pool.length < STATIONS) pool.push(rnd() < 0.2 && b.length ? b.pop() : a.pop());
      round = pool;
      start();
    }).catch(() => {
      if (dead) return;
      wrap.innerHTML = `<p style="margin:auto;text-align:center">${tr('games.station.failed', 'Couldn’t load the stations.').replace(/[<&]/g, '')}</p>`;
    });

    return {
      pause() { paused = true; cancelAnimationFrame(raf); raf = 0; },
      resume() {
        if (!paused) return;
        paused = false;
        if (turn && !turn.done && !raf) { last = performance.now(); raf = requestAnimationFrame(frame); }
      },
      destroy() {
        dead = true;
        cancelAnimationFrame(raf);
        clearTimeout(nextTimer);
        document.removeEventListener('keydown', onKey);
        root.innerHTML = '';
      },
      finish() {
        if (ended) return;
        ended = true;
        dead = true;
        cancelAnimationFrame(raf);
        clearTimeout(nextTimer);
        ctx.over();
      },
      // For tests: the answer, and the clock moved on.
      _debug: { answer: () => turn?.s.name, advance },
    };
  });
})();
