// Pairs (Augy, 18 December 2026; docs/mini-games-spec.md): a mini version of uwuMemy's match game
// (memory-game's rules.js). A 4 by 4 board, eight pairs of little transport pictures, face down.
// Turn two cards a go: a pair stays up, anything else turns back after a moment. The round is over
// when every pair is found. No difficulty to pick, and no clock to race: it isn't real time, so
// there is no Pause.
//
// Points, as the full game's, scaled to eight pairs (the full game's are x5 for the same play):
//   - A match: 20 points, +20% for each match in a row after the first (up to +100%), and up to +50%
//     for a quick turn (full at 1.5 seconds or less, none at 10 seconds or more).
//   - A slip, a miss on a card whose partner you'd already seen: -5 points (never below 0).
//   - Done: + 12 x 8 x 8 / turns (the fewer the turns, the more; 8 turns is the best, 96), then
//     up to +50% for time to spare out of 96 seconds. The clock only counts the time between taps
//     (each gap at most 15 seconds), so a page left alone doesn't spend it.
// Look: follows memory-game's flat board (js/board.js, css/style.css .mcard): a "?" back in the brand
// fill, a light face with a brand border, green-edged quiet matches, a 0.22 s flip, a pop on a match,
// a shake on a miss (shown 0.9 s). The pictures are ours. Keys: arrows move, space or Enter turns the card. Reduced motion: no flip, the card just changes.
// In step with the app's features/games/game_pairs.dart. perCoin 29 (games.js): the best round, about 730, pays 25.
(function () {
  const PAIRS = 8;
  const MATCH_POINTS = 20;
  const STREAK_STEP = 20;
  const STREAK_MAX = 100;
  const QUICK_MS = 1500;
  const SLOW_MS = 10000;
  const SPEED_MAX = 50;
  const SLIP_POINTS = 5;
  const EFFICIENCY_POINTS = 12;
  const TIME_BONUS_MAX = 50;
  const WINDOW_MS = PAIRS * 12000;
  const MAX_GAP_MS = 15000;
  const BACK_MS = 900; // a miss stays face up this long

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  // The rules, no page in them. cards: eight kinds, each twice, shuffled.
  function newRules(random) {
    const cards = [];
    for (let k = 0; k < PAIRS; k++) cards.push(k, k);
    for (let i = cards.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [cards[i], cards[j]] = [cards[j], cards[i]];
    }
    return { cards, status: cards.map(() => 0), seen: cards.map(() => false), up: [], streak: 0, raw: 0, turns: 0, matched: 0, turnStart: 0, done: false, bonus: 0 };
  }
  function matchPoints(streak, turnTime) {
    const streakPct = 100 + Math.min(STREAK_MAX, STREAK_STEP * (streak - 1));
    const used = clamp(turnTime, QUICK_MS, SLOW_MS);
    const speedPct = 100 + Math.floor((SPEED_MAX * (SLOW_MS - used)) / (SLOW_MS - QUICK_MS));
    return Math.floor((MATCH_POINTS * streakPct * speedPct) / 10000);
  }
  // Turn card i over at t ms of play. Returns null if it can't be, else { first } or
  // { match, slip, a, b, points }.
  function flip(s, i, t) {
    if (s.done || s.status[i] !== 0 || s.up.length >= 2) return null;
    s.status[i] = 1;
    s.up.push(i);
    if (s.up.length === 1) { s.seen[i] = true; return { first: true }; }
    const a = s.up[0];
    const b = i;
    const knew = s.seen[s.cards.findIndex((k, n) => k === s.cards[a] && n !== a)];
    const turnTime = t - s.turnStart;
    s.turnStart = t;
    s.seen[b] = true;
    s.turns += 1;
    if (s.cards[a] === s.cards[b]) {
      s.status[a] = s.status[b] = 2;
      s.up = [];
      s.matched += 1;
      s.streak += 1;
      const points = matchPoints(s.streak, turnTime);
      s.raw += points;
      if (s.matched === PAIRS) {
        s.done = true;
        const completion = Math.floor((EFFICIENCY_POINTS * PAIRS * PAIRS) / s.turns);
        const bonus = Math.floor((TIME_BONUS_MAX * Math.max(0, WINDOW_MS - t)) / WINDOW_MS);
        s.raw = Math.floor(((s.raw + completion) * (100 + bonus)) / 100);
        s.bonus = bonus;
      }
      return { match: true, a, b, points, done: s.done };
    }
    s.streak = 0;
    if (knew) s.raw = Math.max(0, s.raw - SLIP_POINTS);
    return { match: false, slip: !!knew, a, b };
  }
  // The two face-up cards of a miss, turned back.
  function hide(s) {
    for (const i of s.up) s.status[i] = 0;
    s.up = [];
  }

  // The eight pictures: 24 by 24 line drawings in currentColor.
  const P = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const PICS = [
    P('<rect x="4" y="3" width="16" height="15" rx="3"/><path d="M4 11h16M8 18v3M16 18v3"/><circle cx="8" cy="14.5" r=".8"/><circle cx="16" cy="14.5" r=".8"/>'),
    P('<rect x="5" y="3" width="14" height="14" rx="3"/><path d="M5 11h14M9 21l1.5-4M15 21l-1.5-4"/><circle cx="9" cy="14" r=".8"/><circle cx="15" cy="14" r=".8"/>'),
    P('<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5.5"/><path d="M12 9.5v5M10.2 11.2h3.6"/>'),
    P('<path d="M12 21V9"/><path d="M8.5 3h7l3.5 3.5v0L15.5 10h-7L5 6.5z"/><path d="M10 21h4"/>'),
    P('<rect x="3" y="6" width="18" height="12" rx="2.5"/><path d="M3 10h18M7 15h4"/>'),
    P('<path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>'),
    P('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 3"/>'),
    P('<path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3l-5.6 2.9 1.1-6.2L3 9.6l6.2-.9z"/>'),
  ];
  // The pictures' names, for screen readers, in the same order as the pictures.
  const tr = (k, en) => (window.I18n ? I18n.t(k, en) : en);
  const NAMES = [
    () => tr('games.pairs.pic.bus', 'Bus'), () => tr('games.pairs.pic.train', 'Train'), () => tr('games.pairs.pic.coin', 'Coin'), () => tr('games.pairs.pic.stop', 'Stop sign'),
    () => tr('games.pairs.pic.card', 'Ticket card'), () => tr('games.pairs.pic.pin', 'Map pin'), () => tr('games.pairs.pic.clock', 'Clock'), () => tr('games.pairs.pic.star', 'Star'),
  ];

  MiniGames.define('pairs', (ctx) => {
    const field = ctx.field;
    const s = newRules(ctx.random);
    const ms = ctx.reduced ? 0 : 240;
    let clock = 0;
    let last = performance.now();
    let hideTimer = 0;
    let cursor = 0;
    // The keyboard's highlight shows only once the keys are used, not for taps.
    let keyed = false;
    let dead = false;

    // The look of the original's flat board (memory-game's css/style.css, .mcard): a back in the
    // brand fill (the game's colour 55% over the surface, 75% under a hover) with a "?" in
    // --on-brand, and a face that's light in every look, as a real card is, with a 2px border in the
    // brand mixed toward --on-brand. A match goes green-edged and quiet; a flip is 0.22 s at
    // perspective 700px, a match pops 0.32 s, a miss shakes 0.3 s and shows 0.9 s.
    const rgb = (c) => {
      c = String(c || '').trim();
      let m = /^#([0-9a-f]{6})$/i.exec(c);
      if (m) return [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16));
      m = /^#([0-9a-f]{3})$/i.exec(c);
      if (m) return [...m[1]].map((h) => parseInt(h + h, 16));
      m = /^rgba?\(([^)]+)\)/.exec(c);
      return m ? m[1].split(/[ ,/]+/).slice(0, 3).map(Number) : null;
    };
    const lum = (v) => v.map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }).reduce((a, x, i) => a + x * [0.2126, 0.7152, 0.0722][i], 0);
    const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
    const mix = (a, b, t) => a.map((x, i) => Math.round(x * t + b[i] * (1 - t)));
    const game = rgb(getComputedStyle(field).getPropertyValue('--game')) || [66, 165, 245];
    const surface = rgb(ctx.css('surface-strong')) || [238, 238, 238];
    const dark = rgb('#121815');
    const fills = [mix(game, surface, 0.55), mix(game, surface, 0.75)];
    // The "?": --on-brand, or white where that reads better on both fills.
    const markDark = Math.min(...fills.map((f) => ratio(f, dark)));
    const markWhite = Math.min(...fills.map((f) => ratio(f, [255, 255, 255])));
    const mark3 = markDark >= markWhite ? '#121815' : '#ffffff';
    const isDark = lum(surface) < 0.3;
    const ok = rgb(ctx.css('ok')) ? ctx.css('ok') : (isDark ? '#4ade80' : '#0f7234');
    const rm = ctx.reduced;
    const style = document.createElement('style');
    style.textContent = `
      .prWrap{width:100%;height:100%;container-type:size}
      .prGrid{display:grid;grid-template-columns:repeat(4,1fr);grid-template-rows:repeat(4,1fr);gap:clamp(4px,1.6cqmin,10px);width:100%;height:100%}
      .prCard{position:relative;padding:0;border:0;background:none;perspective:700px;cursor:pointer;border-radius:12px;min-width:0;min-height:0;font:inherit;container-type:size;touch-action:manipulation}
      .prIn{position:absolute;inset:0;border-radius:inherit;transform-style:preserve-3d;transition:transform ${rm ? 0 : 0.22}s ease}
      .prCard.up .prIn,.prCard.ok .prIn{transform:rotateY(180deg)}
      .prFace,.prBack{position:absolute;inset:0;border-radius:inherit;display:flex;align-items:center;justify-content:center;backface-visibility:hidden;-webkit-backface-visibility:hidden;box-sizing:border-box;box-shadow:0 4px 12px rgba(0,0,0,.14)}
      .prBack{background:var(--pr-fill);border:1px solid color-mix(in srgb,${mark3} 40%,transparent);color:${mark3};transition:background .15s ease}
      .prCard:hover .prBack{background:var(--pr-fill2)}
      .prMark{font-size:46cqmin;line-height:1;font-weight:700}
      .prFace{transform:rotateY(180deg);background:var(--pr-card);border:2px solid color-mix(in srgb,var(--game) 55%,#121815);color:#121815}
      .prFace svg{width:62%;height:62%}
      .prCard.ok .prFace{border-color:${ok};box-shadow:none}
      .prCard.ok .prFace svg{opacity:.6}
      ${rm ? '' : `.prCard.popM .prIn{animation:prPop .32s ease}.prCard.popX .prIn{animation:prShake .3s ease}
      @keyframes prPop{50%{transform:rotateY(180deg) scale(1.08)}}
      @keyframes prShake{25%{transform:rotateY(180deg) translateX(-4px)}75%{transform:rotateY(180deg) translateX(4px)}}`}
      .prCard.at{outline:3px solid var(--pr-ink);outline-offset:2px}
      .prCard:focus{outline:none}`;
    field.appendChild(style);
    const css = (f) => `rgb(${f.join(',')})`;
    field.style.setProperty('--pr-ink', ctx.css('ink') || '#111');
    field.style.setProperty('--pr-fill', css(fills[0]));
    field.style.setProperty('--pr-fill2', css(fills[1]));
    field.style.setProperty('--pr-card', isDark ? '#e4ebe7' : '#ffffff');

    const wrap = document.createElement('div');
    wrap.className = 'prWrap';
    const grid = document.createElement('div');
    grid.className = 'prGrid';
    grid.setAttribute('role', 'grid');
    wrap.appendChild(grid);
    const els = s.cards.map((k, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'prCard';
      b.tabIndex = -1;
      b.innerHTML = `<div class="prIn"><div class="prBack" aria-hidden="true"><span class="prMark">?</span></div><div class="prFace" aria-hidden="true">${PICS[k]}</div></div>`;
      b.addEventListener('click', (e) => { if (e.detail) keyed = false; tap(i); });
      grid.appendChild(b);
      return b;
    });
    field.appendChild(wrap);
    // A short pop for a match and shake for a miss, on the two cards.
    const pulse = (cards, kind) => {
      if (rm) return;
      for (const i of cards) {
        els[i].classList.remove('popM', 'popX');
        void els[i].offsetWidth;
        els[i].classList.add(kind);
      }
    };
    setLabels();
    mark();
    ctx.score(0);
    ctx.stat(ctx.tr('games.pairs.found', '{n} of 8 pairs', { n: 0 }));

    function setLabels() {
      els.forEach((b, i) => {
        const shown = s.status[i] !== 0;
        b.setAttribute('aria-label', shown ? ctx.tr('games.pairs.card.up', 'Card {n}: {name}', { n: i + 1, name: NAMES[s.cards[i]]() }) : ctx.tr('games.pairs.card.down', 'Card {n}, face down', { n: i + 1 }));
      });
    }
    function paint() {
      els.forEach((b, i) => {
        b.classList.toggle('up', s.status[i] === 1);
        b.classList.toggle('ok', s.status[i] === 2);
      });
      setLabels();
    }
    function mark() { els.forEach((b, i) => b.classList.toggle('at', keyed && i === cursor)); }

    function unhide() {
      if (!hideTimer) return;
      clearTimeout(hideTimer);
      hideTimer = 0;
      hide(s);
      paint();
    }

    function tap(i) {
      if (dead || s.done) return;
      unhide();
      const now = performance.now();
      clock += Math.min(now - last, MAX_GAP_MS);
      last = now;
      cursor = i;
      mark();
      const r = flip(s, i, clock);
      if (!r) return;
      paint();
      ctx.haptic('tap');
      if (r.first) return;
      ctx.score(s.raw);
      ctx.stat(ctx.tr('games.pairs.found', '{n} of 8 pairs', { n: s.matched }));
      if (r.match) {
        ctx.haptic('win');
        pulse([r.a, r.b], 'popM');
        if (s.done) setTimeout(() => { if (!dead) ctx.over(); }, ctx.reduced ? 200 : ms + 450);
      } else {
        ctx.haptic('hit');
        pulse([r.a, r.b], 'popX');
        hideTimer = setTimeout(() => { hideTimer = 0; hide(s); paint(); }, BACK_MS);
      }
    }

    function onKey(e) {
      if (dead || s.done) return;
      const k = e.key;
      const c = cursor;
      let n = c;
      if (k === 'ArrowLeft') n = c % 4 ? c - 1 : c;
      else if (k === 'ArrowRight') n = c % 4 < 3 ? c + 1 : c;
      else if (k === 'ArrowUp') n = c >= 4 ? c - 4 : c;
      else if (k === 'ArrowDown') n = c < 12 ? c + 4 : c;
      else if (k === ' ' || k === 'Enter') { e.preventDefault(); keyed = true; return tap(c); }
      else return;
      e.preventDefault();
      keyed = true;
      cursor = n;
      mark();
    }
    document.addEventListener('keydown', onKey);

    return {
      pause() {},
      resume() { last = performance.now(); },
      destroy() {
        dead = true;
        clearTimeout(hideTimer);
        document.removeEventListener('keydown', onKey);
        field.innerHTML = '';
        for (const p of ['--pr-ink', '--pr-fill', '--pr-fill2', '--pr-card']) field.style.removeProperty(p);
      },
      finish() {
        if (dead) return;
        dead = true;
        clearTimeout(hideTimer);
        ctx.over();
      },
      // For the test: the rules' state.
      _state: s,
    };
  });
})();
