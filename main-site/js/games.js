// Mini games (Augy, 18 December 2026; docs/mini-games-spec.md): eleven short games that pay
// uwuCoins, most of them a mini version of one of the uwuapps games, on a page after Morphe Manager's: a
// plain picker of cards, and the game in its place.
//
// The page is Settings' view `games`, under Help and extras (data-settings-parent="help"), opened
// from there (#settingsGames) and from the uwuCoins wheel (#coinGames). A game open is the step
// `games/<id>` (script.js's settingsView), so Back goes to the picker first.
//
// Each game is a script of its own, js/game-<id>.js, loaded the first time it opens, that calls
// MiniGames.define(id, factory). The factory makes one round (ctx below) and gives back
// { pause, resume, destroy, finish }. Restart and Play again destroy the round and make a new one;
// Quit (2048, Live Wire, Flow, Queens) calls finish, which ends the round as any other end does, coins and all.
//
// A round over pays coins(points) (Coins.add, why 'game'), and keeps the best. The bests are kept
// under KEY as { best: { id: points }, played: { id: rounds } }, and synced (js/sync.js, kind
// games): taking another device's keeps the higher of each, nothing taken away.
//
// In step with the app's data/mini_games.dart and features/games/games.dart.
//
// window.MiniGames = { list, define, open(id?), close(), coins(id, points), best(id), roundOver(id, points),
//   syncList(), syncKey(item), syncClean(raw), merge(raw), seed(n) }.
(function () {
  const KEY = 'sgbus_games';
  const MAX_ROUND_COINS = 25;
  const $ = (id) => document.getElementById(id);
  const tr = (k, en, v) => (window.I18n ? I18n.t(k, en, v) : en);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

  // Small line icons (24 by 24, currentColor), one a game.
  const svg = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const ICONS = {
    '2048': svg('<path d="M4 9h16M4 15h16M9 4v16M15 4v16"/>'),
    snake: svg('<path d="M4 17c0-3 3-3 5-3s4-1 4-3-2-3-4-3-3-1-3-2.5S7.5 3 10 3h7"/><circle cx="18.5" cy="3" r="1"/><path d="M13 17c0 2 1.5 4 4 4s3-1.5 3-3"/>'),
    stack: svg('<rect x="6" y="15" width="12" height="5" rx="1"/><rect x="5" y="9.5" width="12" height="5" rx="1"/><rect x="8" y="4" width="11" height="5" rx="1"/>'),
    blocks: svg('<rect x="3.5" y="3.5" width="7" height="9" rx="1.2"/><rect x="13.5" y="3.5" width="7" height="5" rx="1.2"/><rect x="13.5" y="11.5" width="7" height="9" rx="1.2"/><rect x="3.5" y="15.5" width="7" height="5" rx="1.2"/>'),
    pairs: svg('<rect x="9" y="3.5" width="10" height="14" rx="2" transform="rotate(12 14 10.5)"/><path d="M6.5 6.5 4.6 8.4a1.5 1.5 0 0 0 0 2.1l6.8 9.4a1.5 1.5 0 0 0 2 .4l1.6-1"/>'),
    station: svg('<rect x="6" y="3" width="12" height="13" rx="3"/><path d="M6 10h12M9 19l-2 2M15 19l2 2M9.5 13.2h.01M14.5 13.2h.01"/><path d="M9 6h6"/>'),
    lines: svg('<path d="M3 12h18"/><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2" fill="currentColor"/>'),
    wordrain: svg('<path d="M7 3v4M12 6v4M17 3v4"/><path d="M3 17c2 0 2-1.5 4.5-1.5S10 17 12 17s2.5-1.5 4.5-1.5S19 17 21 17"/><path d="M3 21c2 0 2-1.5 4.5-1.5S10 21 12 21s2.5-1.5 4.5-1.5S19 21 21 21"/>'),
    livewire: svg('<circle cx="5.5" cy="5.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/><path d="M8 5.5h6v7h4.5V16"/><path d="M5.5 12v6.5H12"/>'),
    flow: svg('<circle cx="5" cy="18.5" r="2.3"/><circle cx="19" cy="5.5" r="2.3" fill="currentColor"/><path d="M5 16.2V7.5a2.5 2.5 0 0 1 2.5-2.5h2A2.5 2.5 0 0 1 12 7.5v9a2.5 2.5 0 0 0 2.5 2.5h2a2.5 2.5 0 0 0 2.5-2.5V7.8"/>'),
    queens: svg('<path d="M11.562 3.266a.5.5 0 0 1 .876 0L15.39 8.87a1 1 0 0 0 1.516.294L21.183 5.5a.5.5 0 0 1 .798.519l-2.834 10.246a1 1 0 0 1-.956.734H5.81a1 1 0 0 1-.957-.734L2.02 6.02a.5.5 0 0 1 .798-.519l4.276 3.664a1 1 0 0 0 1.516-.294z"/><path d="M5 21h14"/>'),
  };

  // The games, in the picker's order (docs/mini-games-spec.md's table). perCoin: points for a
  // coin, so an ordinary round pays about 5 to 10 and the best one MAX_ROUND_COINS. aspect: the
  // field's width to its height. realTime: runs on its own between moves, so it has Pause. quit: a
  // round can go on for long, so it has Quit, which ends it there and pays for its points.
  const LIST = [
    { id: '2048', name: () => '2048', hint: () => tr('games.2048.hint', 'Slide tiles to merge'), colour: '#F59563', realTime: false, quit: true, aspect: 1, perCoin: 170 },
    { id: 'snake', name: () => tr('games.snake', 'Snake'), hint: () => tr('games.snake.hint', 'Eat, grow, don’t bite yourself'), colour: '#26A69A', realTime: true, aspect: 1, perCoin: 25 },
    { id: 'stack', name: () => tr('games.stack', 'Stack'), hint: () => tr('games.stack.hint', 'Drop each slab right on top'), colour: '#EC407A', realTime: true, aspect: 0.75, perCoin: 40 },
    { id: 'blocks', name: () => tr('games.blocks', 'Blocks'), hint: () => tr('games.blocks.hint', 'Fit the shapes, clear lines'), colour: '#7E57C2', realTime: true, aspect: 0.7, perCoin: 150 },
    { id: 'pairs', name: () => tr('games.pairs', 'Pairs'), hint: () => tr('games.pairs.hint', 'Flip cards, find the match'), colour: '#42A5F5', realTime: false, aspect: 1, perCoin: 29 },
    { id: 'station', name: () => tr('games.station', 'Station guess'), hint: () => tr('games.station.hint', 'Name the station, letter by letter'), colour: '#D42E12', realTime: true, aspect: 1.2, perCoin: 26 },
    { id: 'lines', name: () => tr('games.lines', 'Line order'), hint: () => tr('games.lines.hint', 'Which station comes next?'), colour: '#009645', realTime: false, aspect: 1.2, perCoin: 60 },
    { id: 'wordrain', name: () => tr('games.wordrain', 'Word Rain'), hint: () => tr('games.wordrain.hint', 'Type the words before they land'), colour: '#29B6F6', realTime: true, aspect: 0.75, perCoin: 25 },
    { id: 'livewire', name: () => tr('games.livewire', 'Live Wire'), hint: () => tr('games.livewire.hint', 'Join each pair, never cross'), colour: '#14A3A8', realTime: true, quit: true, aspect: 0.68, perCoin: 36 },
    { id: 'flow', name: () => tr('games.flow', 'Flow'), hint: () => tr('games.flow.hint', 'One line, every number in order'), colour: '#6A6CF6', realTime: true, quit: true, aspect: 0.8, perCoin: 36 },
    { id: 'queens', name: () => tr('games.queens', 'Queens'), hint: () => tr('games.queens.hint', 'One a row, column and colour'), colour: '#C2527A', realTime: true, quit: true, aspect: 0.74, perCoin: 36 },
  ];
  const byId = (id) => LIST.find((g) => g.id === id);
  const PLAY = svg('<path d="M7 4.5v15l12-7.5z"/>');
  const PAUSE = svg('<path d="M8 5v14M16 5v14"/>');
  const RESTART = svg('<path d="M3.5 12a8.5 8.5 0 1 0 2.5-6"/><path d="M3.5 4v4.5H8"/>');

  // ---------- bests, and the coins a round pays ----------

  function read() {
    try {
      const v = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (v && typeof v === 'object') return { best: clean(v.best), played: clean(v.played) };
    } catch { /* none yet */ }
    return { best: {}, played: {} };
  }
  function write(v) {
    try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* this visit only */ }
    window.dispatchEvent(new CustomEvent('games:change'));
  }
  // Only the games there are, each a whole number of points.
  function clean(m) {
    const out = {};
    if (m && typeof m === 'object') for (const g of LIST) {
      const n = Math.floor(Number(m[g.id]));
      if (n > 0 && Number.isFinite(n)) out[g.id] = n;
    }
    return out;
  }
  const best = (id) => read().best[id] || 0;

  function coins(id, points) {
    const g = byId(id);
    if (!g || !(points > 0)) return 0;
    return Math.max(1, Math.min(MAX_ROUND_COINS, Math.round(points / g.perCoin)));
  }

  // A round over: its coins paid, its best kept. { coins, newBest }.
  function roundOver(id, points) {
    points = Math.max(0, Math.floor(Number(points) || 0));
    const v = read();
    v.played[id] = (v.played[id] || 0) + 1;
    const newBest = points > 0 && points > (v.best[id] || 0);
    if (newBest) v.best[id] = points;
    write(v);
    const n = coins(id, points);
    if (n) window.Coins?.add(n, { why: 'game', game: id, points });
    return { coins: n, newBest };
  }

  // ---------- sync (js/sync.js, kind games) ----------

  const syncKey = (item) => `games:${Object.entries(item.best).sort(([a], [b]) => a.localeCompare(b)).map(([k, n]) => `${k}=${n}`).join(',')}`;
  function syncList() {
    const b = read().best;
    return Object.keys(b).length ? [{ best: b }] : [];
  }
  function syncClean(raw) {
    const b = clean(raw?.best);
    return Object.keys(b).length ? { best: b } : null;
  }
  // The higher of each game's best. True when anything changed.
  function merge(raw) {
    const item = syncClean(raw);
    if (!item) return false;
    const v = read();
    let changed = false;
    for (const [id, n] of Object.entries(item.best)) if (n > (v.best[id] || 0)) { v.best[id] = n; changed = true; }
    if (changed) write(v);
    return changed;
  }

  // ---------- the games' scripts ----------

  const factories = {};
  const loading = {};
  function define(id, factory) { factories[id] = factory; }
  function load(id) {
    if (factories[id]) return Promise.resolve();
    loading[id] ??= new Promise((ok, fail) => {
      const s = document.createElement('script');
      s.src = `/js/game-${id}.js`;
      s.onload = () => ok();
      s.onerror = () => { delete loading[id]; fail(new Error(`game ${id}`)); };
      document.head.appendChild(s);
    });
    return loading[id];
  }

  let railAsking = null;
  const rail = () => (railAsking ??= fetch('/data/rail.json').then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status))))).catch((e) => { railAsking = null; throw e; }));

  // A seeded random under a test (MiniGames.seed(n)): mulberry32.
  let seeded = null;
  function seed(n) {
    if (n == null) { seeded = null; return; }
    let a = n >>> 0;
    seeded = () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }

  // ---------- the page ----------

  let current = null; // { g, round, score, stat, over, paused, token }

  function renderPicker() {
    const box = $('gamesPicker');
    if (!box) return;
    const bests = read().best;
    box.innerHTML = LIST.map((g) => `<button class="gameCard" type="button" data-game="${g.id}" style="--game:${g.colour}">` +
      `<span class="gameIcon">${ICONS[g.id]}</span>` +
      `<strong>${esc(g.name())}</strong>` +
      `<span class="gameHint">${esc(g.hint())}</span>` +
      (bests[g.id] ? `<span class="gameBest">${esc(tr('games.bestN', 'Best: {n}', { n: bests[g.id].toLocaleString() }))}</span>` : '') +
      `</button>`).join('');
  }

  function showBar() {
    if (!current) return;
    $('gameScore').textContent = current.score.toLocaleString();
    $('gameBest').textContent = best(current.g.id).toLocaleString();
    $('gameStat').textContent = current.stat || '';
    $('gameStat').hidden = !current.stat;
    $('gameQuit').hidden = !current.g.quit || !current.round || current.over;
    $('gamePause').hidden = !current.g.realTime || current.over;
    $('gamePause').innerHTML = current.paused ? PLAY : PAUSE;
    const label = current.paused ? tr('games.resume', 'Carry on') : tr('games.pause', 'Pause');
    $('gamePause').setAttribute('aria-label', label);
    $('gamePause').title = label;
  }

  function veil(kind, info = {}) {
    const v = $('gameVeil');
    if (!kind) { v.hidden = true; v.innerHTML = ''; return; }
    v.hidden = false;
    v.dataset.kind = kind;
    if (kind === 'paused') {
      v.innerHTML = `<button class="gameVeilTap" type="button"><strong>${esc(tr('games.paused', 'Paused'))}</strong><span>${esc(tr('games.tapToResume', 'Tap to carry on'))}</span></button>`;
    } else if (kind === 'loading') {
      v.innerHTML = `<p class="mode-note">${esc(tr('games.loading', 'Getting the game…'))}</p>`;
    } else if (kind === 'failed') {
      v.innerHTML = `<p class="mode-note">${esc(tr('games.failed', 'This game couldn’t load. Check your connection and try again.'))}</p>` +
        `<button class="btn" type="button" data-game-again>${esc(tr('games.tryAgain', 'Try again'))}</button>`;
    } else {
      v.innerHTML = `<strong class="gameOverTitle">${esc(tr('games.over', 'Round over'))}</strong>` +
        `<span class="gameOverPoints">${esc(tr('games.points', '{n} points', { n: info.points.toLocaleString() }))}</span>` +
        (info.newBest ? `<span class="gameNewBest">${esc(tr('games.newBest', 'New best!'))}</span>` : '') +
        (info.coins ? `<span class="gameCoins coinsOnly">${window.icon?.('coin') || ''} ${esc(tr('games.coinsWon', '+{n} uwuCoins', { n: info.coins }))}</span>` : '') +
        `<button class="btn" type="button" data-game-again>${esc(tr('games.again', 'Play again'))}</button>`;
      v.querySelector('[data-game-again]')?.focus({ preventScroll: true });
    }
  }

  function ctxFor(token, g, field) {
    const live = () => current && current.token === token;
    return {
      field,
      score(n) { if (!live() || current.over) return; current.score = Math.max(0, Math.floor(n) || 0); showBar(); },
      stat(s) { if (!live()) return; current.stat = String(s || ''); showBar(); },
      over() {
        if (!live() || current.over) return;
        current.over = true;
        current.paused = false; // Quit from a pause: Enter is Play again's now
        try { current.round?.pause?.(); } catch { /* already stopped */ }
        const got = roundOver(g.id, current.score);
        showBar();
        veil('over', { points: current.score, ...got });
        if (got.newBest) haptic('win');
      },
      haptic,
      tr,
      css: (name) => getComputedStyle(document.documentElement).getPropertyValue(`--${name}`).trim(),
      reduced: !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
      rail,
      random: seeded || Math.random,
    };
  }

  // A short buzz where the device has one: 'tick' the tiniest (every tap on a button or tile, see
  // onTouch), 'tap' a move, 'hit' a bump, 'win' a good thing. One tap buzzes once: a 'tick' or 'tap'
  // within 60 ms of the last buzz is left out; 'hit' and 'win' always come.
  let lastBuzz = 0;
  function haptic(kind) {
    const now = performance.now();
    if ((kind === 'tick' || kind === 'tap') && now - lastBuzz < 60) return;
    lastBuzz = now;
    try {
      if (window.AppBridge?.native && window.AppBridge.has?.('haptic')) return window.AppBridge.call?.('haptic', { kind });
      navigator.vibrate?.(kind === 'hit' ? 40 : kind === 'win' ? [20, 40, 30] : kind === 'tick' ? 6 : 10);
    } catch { /* no buzz here */ }
  }

  // Every tap on a button or a tile on the page (a card, the bar's buttons, a game's own buttons
  // and keys, and the field itself, where the tiles are drawn): the tiniest buzz, at the touch.
  function onTouch(e) {
    if (e.button > 0) return;
    const t = e.target;
    if (!(t instanceof Element)) return;
    if (t.closest('button, [role="button"], #gameField, #gameVeil')) haptic('tick');
  }

  function destroyRound() {
    if (!current) return;
    try { current.round?.destroy?.(); } catch (e) { console.warn('mini game', e); }
    current.round = null;
  }

  async function startRound() {
    if (!current) return;
    destroyRound();
    const g = current.g;
    const token = {};
    Object.assign(current, { token, score: 0, stat: '', over: false, paused: false });
    const field = $('gameField');
    field.innerHTML = '';
    field.style.aspectRatio = String(g.aspect);
    // Narrow enough that the whole field fits under Settings' title and the score row: a tall
    // field (Blocks, 0.5) would go past the bottom of a phone's screen.
    field.parentElement.style.maxWidth = `min(480px, max(220px, calc((100dvh - 270px) * ${g.aspect})))`;
    field.style.removeProperty('height');
    showBar();
    veil('loading');
    try { await load(g.id); } catch { if (current?.token === token) veil('failed'); return; }
    if (current?.token !== token) return;
    veil(null);
    try {
      current.round = factories[g.id](ctxFor(token, g, field)) || {};
      showBar(); // Quit, now there's a round to end
    } catch (e) {
      console.warn('mini game', e);
      veil('failed');
    }
    field.focus({ preventScroll: true });
  }

  function pause() {
    if (!current || current.over || current.paused || !current.round) return;
    if (!current.g.realTime) return;
    current.paused = true;
    try { current.round.pause?.(); } catch { /* fine */ }
    showBar();
    veil('paused');
  }
  function resume() {
    if (!current || current.over || !current.paused) return;
    current.paused = false;
    veil(null);
    try { current.round?.resume?.(); } catch { /* fine */ }
    showBar();
    $('gameField').focus({ preventScroll: true });
  }

  // The view: the picker (id null) or a game. From script.js's settingsView, as the step changes.
  function show(id) {
    const g = id && byId(id);
    if (!g) {
      destroyRound();
      current = null;
      $('gameView').hidden = true;
      $('gamesPicker').hidden = false;
      $('gamesNote').hidden = false;
      renderPicker();
      return;
    }
    if (current?.g === g) return;
    destroyRound();
    current = { g, round: null, score: 0, stat: '', over: false, paused: false, token: null };
    $('gamesPicker').hidden = true;
    $('gamesNote').hidden = true;
    $('gameView').hidden = false;
    $('gameView').style.setProperty('--game', g.colour);
    $('gameName').textContent = g.name();
    startRound();
  }

  // Settings' title says the game's name while one is open.
  function title() {
    const t = $('settingsTitle');
    if (t && current) t.textContent = current.g.name();
  }

  function open(id) {
    window.openSettings?.('help');
    setTimeout(() => {
      window.openSettingsGroup?.('games');
      if (id && byId(id)) window.openSettingsGroup?.(`games/${id}`);
    }, 0);
  }
  const close = () => window.closeSettingsGroup?.();

  function onKey(e) {
    if (!current || $('gameView').hidden) return;
    const k = e.key;
    if ((k === 'p' || k === 'P') && current.g.realTime && !e.target.closest?.('input, textarea')) {
      e.preventDefault();
      return current.paused ? resume() : pause();
    }
    // On another button (Quit, Restart, Back), the key is that button's.
    const own = e.target.closest?.('button');
    if (current.paused && (k === ' ' || k === 'Enter') && (!own || own.closest('#gameVeil') || own.id === 'gamePause')) {
      // Only the pause's: the game listens for keys too, and would take it as a move.
      e.preventDefault(); e.stopImmediatePropagation();
      resume();
    }
  }

  function init() {
    if (!$('gamesPicker')) return;
    renderPicker();
    $('gameRestart').innerHTML = RESTART;
    $('settingsGames')?.addEventListener('click', () => window.openSettingsGroup?.('games'));
    $('coinGames')?.addEventListener('click', () => window.openSettingsGroup?.('games'));
    $('gamesPicker').addEventListener('click', (e) => {
      const b = e.target.closest('[data-game]');
      if (b) window.openSettingsGroup?.(`games/${b.dataset.game}`);
    });
    $('gamePause').addEventListener('click', () => (current?.paused ? resume() : pause()));
    $('gameRestart').addEventListener('click', () => startRound());
    $('gameQuit').addEventListener('click', () => { if (current && !current.over) current.round?.finish?.(); });
    $('gameVeil').addEventListener('click', (e) => {
      if (e.target.closest('[data-game-again]')) return startRound();
      if (current?.paused) resume();
    });
    window.addEventListener('settings:view', (e) => {
      const { group, inner } = e.detail || {};
      if (group !== 'games') { if (current) show(null); return; }
      show(inner || null);
      title();
    });
    // Settings closed, or the tab hidden: a game waits.
    document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
    window.addEventListener('blur', pause);
    $('settingsModal')?.addEventListener('modalclose', () => show(null));
    document.addEventListener('keydown', onKey);
    document.querySelector('[data-settings-group="games"]')?.addEventListener('pointerdown', onTouch, { capture: true, passive: true });
    window.addEventListener('games:change', renderPicker);
    window.addEventListener('i18n:updated', () => { renderPicker(); if (current) { $('gameName').textContent = current.g.name(); title(); } });
  }

  // round(): the round on show's { pause, resume, destroy, finish }, for scripts/games-test.cjs.
  const round = () => current?.round || null;
  if (window.__gameSeed != null) seed(window.__gameSeed);
  window.MiniGames = { list: LIST, define, open, close, coins, best, roundOver, syncList, syncKey, syncClean, merge, seed, show, pause, resume, round, MAX_ROUND_COINS };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
