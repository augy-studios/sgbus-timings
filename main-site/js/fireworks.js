// New Year fireworks (docs/fireworks-spec.md): on 1 January by the device's own clock, a show of
// rockets and bursts over everything for about 9 seconds each time the app opens. On unless turned
// off in Settings (sgbus_fireworks). The Android and desktop apps do the same
// (flutter/lib/widgets/fireworks.dart), in step. Built like js/snow.js: one canvas that taps go
// through, made for the show and taken away after it, a glow sprite for each colour drawn once and
// copied with drawImage, sparks in a pool of typed arrays (nothing is made during a show), one
// requestAnimationFrame loop with its frame time capped, and nothing runs while the page is hidden.
// Any tap, click, scroll, wheel or key press ends the show with a short fade. Under automation
// (navigator.webdriver) it only plays when sgbus_fireworks is 'on', so the browser tests aren't
// fired on every 1 January. Plain script: exports go on window.Fireworks:
// show(force) / stop(), isDay(ms), allowed(), check(), settingChanged(), running(), sparks()
// (alive now), bursts() (so far this show), rockets() (launched so far this show), reduced().
// One engine serves every occasion, each with its own days, palette, switch and languages (the
// OCCASIONS table): New Year's Day ("ny"), the first two days of Lunar New Year ("lny", English
// and Chinese only, red and gold), National Day, 9 August ("ndp", red and white) and Deepavali and
// its eve ("diwali", English and Tamil only, saffron and gold). Also:
// isLunarDay(ms), isNationalDay(ms), isDiwaliDay(ms), lunarAllowed(), nationalAllowed(),
// diwaliAllowed(), kindToday(ms), kind() (the show playing), colours().
(function () {
  const KEY = "sgbus_fireworks";
  const KEY_LNY = "sgbus_fireworks_lny";
  const KEY_NDP = "sgbus_fireworks_ndp";
  const KEY_DIWALI = "sgbus_fireworks_diwali";
  // Deepavali itself, 2026 to 2040, in step with flutter/lib/widgets/fireworks.dart and
  // SeasonIcon.java. The show is on that day and the day before (the eve). 2026 and 2027 are MOM's;
  // later years are calendar-based (Singapore follows the Tamil observance, which is sometimes a day
  // before North India's Lakshmi Puja): check each against MOM's list when it's published, and add
  // the years after these before 2040 ends.
  const DIWALI = [
    "2026-11-08", "2027-10-28", "2028-10-17", "2029-11-05", "2030-10-26",
    "2031-11-14", "2032-11-02", "2033-10-22", "2034-11-11", "2035-10-31",
    "2036-10-19", "2037-11-07", "2038-10-27", "2039-10-17", "2040-11-04",
  ];
  // The first day of Lunar New Year, 2026 to 2040, in step with flutter/lib/widgets/fireworks.dart.
  // The show is on that day and the next, as Singapore's two public holidays. Add the years
  // after these before 2040 ends.
  const LNY_FIRST = [
    "2026-02-17", "2027-02-06", "2028-01-26", "2029-02-13", "2030-02-03",
    "2031-01-23", "2032-02-11", "2033-01-31", "2034-02-19", "2035-02-08",
    "2036-01-28", "2037-02-15", "2038-02-04", "2039-01-24", "2040-02-12",
  ];
  const AWAY_MS = 10 * 60 * 1000; // as birthday confetti (script.js CONFETTI_AWAY_MS)
  const MAX_SPARKS = 500;
  const MAX_ROCKETS = 12;
  const LAUNCH_MS = 7000;
  const FADE_OUT_MS = 300;
  const MAX_DT_MS = 50;
  const FRAME_MS = 1000 / 60;
  const REDUCED_FRAME_MS = 1000 / 20;
  const WATCH_MS = 1000;
  const SLOW_AVG_MS = 28;
  const MAX_ALPHA = 0.9;
  const GRAVITY = 60;
  const DRAG = 1.2;
  const NY_COLOURS = ["#ffd166", "#ff5d8f", "#4cc9f0", "#06d6a0", "#9b5de5", "#ffffff"];
  // Red and gold: red, bright red, gold, amber, and pink now and then.
  const LNY_COLOURS = ["#e63946", "#ff4d4d", "#ffd166", "#ffb703", "#ff5d8f"];
  // Red and white, the flag's: red and bright red in about half the bursts, white in the rest.
  const NDP_COLOURS = ["#ef3340", "#ff4d4d", "#ffffff"];
  // Warm lamp colours: saffron, gold and marigold, and magenta in about one burst in eight.
  const DIWALI_COLOURS = ["#ff9933", "#ffd166", "#ffb703", "#e0218a"];
  const REDUCED_BURSTS = 4;
  const REDUCED_GAP = 1.6;
  const REDUCED_SPARKS = 24;
  const REDUCED_LIFE = 2.2;
  const REDUCED_SPEED = 1 / 3;
  const GLOW = 16; // a glow sprite's size in CSS pixels

  // The sparks, in parallel arrays.
  const sx = new Float32Array(MAX_SPARKS);
  const sy = new Float32Array(MAX_SPARKS);
  const svx = new Float32Array(MAX_SPARKS);
  const svy = new Float32Array(MAX_SPARKS);
  const sage = new Float32Array(MAX_SPARKS);
  const slife = new Float32Array(MAX_SPARKS);
  const ssize = new Float32Array(MAX_SPARKS);
  const sphase = new Float32Array(MAX_SPARKS);
  const scol = new Uint8Array(MAX_SPARKS);
  const salive = new Uint8Array(MAX_SPARKS);
  // The rockets.
  const rx = new Float32Array(MAX_ROCKETS);
  const ry0 = new Float32Array(MAX_ROCKETS);
  const ry1 = new Float32Array(MAX_ROCKETS);
  const rage = new Float32Array(MAX_ROCKETS);
  const rdur = new Float32Array(MAX_ROCKETS);
  const rcol = new Uint8Array(MAX_ROCKETS);
  const ralive = new Uint8Array(MAX_ROCKETS);

  let canvas = null;
  let ctx = null;
  let raf = 0;
  let w = 0;
  let h = 0;
  let dpr = 1;
  let sprites = null;
  let reduced = false;
  let COLOURS = NY_COLOURS; // the palette of the show playing
  let showKind = null; // the occasion of the canvas up: "ny", "lny", "ndp" or "diwali"
  let halved = false;
  let alive = 0;
  let burstCount = 0;
  let rocketCount = 0;
  let t = 0; // seconds into the show
  let nextLaunch = 0;
  let ending = false;
  let endAt = 0;
  let last = 0;
  let watchStart = 0;
  let watchFrames = 0;
  let watched = false;
  let hiddenAt = null;
  let wasKind = null;

  const motion = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;
  const rand = (a, b) => a + Math.random() * (b - a);

  // The device's own date, not Singapore's: someone abroad gets their own midnight.
  function isDay(ms = Date.now()) {
    const d = new Date(ms);
    return d.getMonth() === 0 && d.getDate() === 1;
  }

  function setting() {
    try { return localStorage.getItem(KEY); } catch { return null; }
  }

  const lang = () => { try { return window.I18n ? window.I18n.lang() : "en"; } catch { return "en"; } };
  const lunarLang = () => lang() === "en" || lang() === "zh-SG";
  const pad = (n) => String(n).padStart(2, "0");
  const dateKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

  // The first or second day of Lunar New Year, by the device's own date.
  function isLunarDay(ms = Date.now()) {
    const d = new Date(ms);
    const yesterday = new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1, 12);
    return LNY_FIRST.includes(dateKey(d)) || LNY_FIRST.includes(dateKey(yesterday));
  }

  const diwaliLang = () => lang() === "en" || lang() === "ta";

  // Deepavali or its eve, by the device's own date.
  function isDiwaliDay(ms = Date.now()) {
    const d = new Date(ms);
    const tomorrow = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, 12);
    return DIWALI.includes(dateKey(d)) || DIWALI.includes(dateKey(tomorrow));
  }

  // National Day, 9 August, by the device's own date.
  function isNationalDay(ms = Date.now()) {
    const d = new Date(ms);
    return d.getMonth() === 7 && d.getDate() === 9;
  }

  // A switch's stored value: missing is on, and under automation it needs 'on' itself.
  function switchOn(key) {
    let v = null;
    try { v = localStorage.getItem(key); } catch { /* none */ }
    if (v === "off") return false;
    if (v === "on") return true;
    return !navigator.webdriver;
  }

  // Each occasion: its day, switch, languages, palette, and how a burst and its inner ring pick
  // their colours (an index into the palette).
  const OCCASIONS = {
    ny: {
      day: isDay, key: KEY, lang: () => true, colours: NY_COLOURS,
      pick: () => Math.floor(Math.random() * NY_COLOURS.length),
      inner: () => (Math.random() < 0.5 ? 5 : 0),
    },
    lny: {
      day: isLunarDay, key: KEY_LNY, lang: lunarLang, colours: LNY_COLOURS,
      pick: () => (Math.random() < 0.125 ? 4 : Math.floor(Math.random() * 4)),
      inner: () => 2,
    },
    ndp: {
      day: isNationalDay, key: KEY_NDP, lang: () => true, colours: NDP_COLOURS,
      pick: () => (Math.random() < 0.5 ? 2 : Math.floor(Math.random() * 2)),
      inner: () => 2,
    },
    diwali: {
      day: isDiwaliDay, key: KEY_DIWALI, lang: diwaliLang, colours: DIWALI_COLOURS,
      pick: () => (Math.random() < 0.125 ? 3 : Math.floor(Math.random() * 3)),
      inner: () => 1,
    },
  };

  function allowed() { return switchOn(KEY); }
  const lunarAllowed = () => lunarLang() && switchOn(KEY_LNY);
  const nationalAllowed = () => switchOn(KEY_NDP);
  const diwaliAllowed = () => diwaliLang() && switchOn(KEY_DIWALI);

  // The occasion today calls for, if its day, language and switch all say so.
  function kindToday(ms = Date.now()) {
    for (const k of Object.keys(OCCASIONS)) {
      const o = OCCASIONS[k];
      if (o.day(ms) && o.lang() && switchOn(o.key)) return k;
    }
    return null;
  }

  function makeSprites() {
    return COLOURS.map((colour) => {
      const c = document.createElement("canvas");
      c.width = c.height = Math.ceil(GLOW * dpr);
      const g = c.getContext("2d");
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      const r = GLOW / 2;
      const grad = g.createRadialGradient(r, r, 0, r, r, r);
      // A solid core in the colour itself, so it reads on a light page as well as a dark one,
      // and a short soft glow round it.
      grad.addColorStop(0, colour);
      grad.addColorStop(0.3, colour);
      grad.addColorStop(0.5, colour + "66");
      grad.addColorStop(1, colour + "00");
      g.fillStyle = grad;
      g.fillRect(0, 0, GLOW, GLOW);
      return c;
    });
  }

  function addSpark(x, y, vx, vy, life, size, col) {
    for (let i = 0; i < MAX_SPARKS; i++) {
      if (salive[i]) continue;
      salive[i] = 1;
      sx[i] = x; sy[i] = y; svx[i] = vx; svy[i] = vy;
      sage[i] = 0; slife[i] = life; ssize[i] = size; scol[i] = col;
      sphase[i] = rand(0, Math.PI * 2);
      alive++;
      return true;
    }
    return false; // the pool's full: a burst takes what's free
  }

  // A ring of sparks, each a little different in speed. No ring is wider than 40% of the width.
  function ring(x, y, n, speed, col) {
    const turn = rand(0, Math.PI * 2);
    for (let i = 0; i < n; i++) {
      const a = turn + (i / n) * Math.PI * 2;
      const v = speed * rand(0.8, 1);
      const life = reduced ? REDUCED_LIFE : rand(1.1, 1.6);
      if (!addSpark(x, y, Math.cos(a) * v, Math.sin(a) * v, life, rand(2, 3), col)) return;
    }
  }

  function burst(x, y) {
    burstCount++;
    const occ = OCCASIONS[showKind] || OCCASIONS.ny;
    const col = occ.pick();
    // Over 1.6 s with drag a spark goes about 0.71 of its speed in seconds, so this keeps the
    // ring's radius within 19% of the width.
    let speed = Math.min(150, (0.19 * w) / 0.71);
    let n = reduced ? REDUCED_SPARKS : Math.round(rand(40, 70));
    if (reduced) speed *= REDUCED_SPEED * 1.4; // 0.19 of the width over 2.2 s at a third of the pace
    if (halved) n = Math.max(8, Math.floor(n / 2));
    ring(x, y, n, speed, col);
    if (!reduced && Math.random() < 0.4) {
      ring(x, y, Math.max(8, Math.round(n * 0.4)), speed * 0.5, occ.inner());
    }
  }

  function launch() {
    for (let i = 0; i < MAX_ROCKETS; i++) {
      if (ralive[i]) continue;
      ralive[i] = 1;
      rocketCount++;
      rx[i] = rand(0.1, 0.9) * w;
      ry0[i] = h;
      ry1[i] = h * rand(0.06, 0.24);
      rage[i] = 0;
      rdur[i] = rand(0.7, 1.1);
      rcol[i] = (OCCASIONS[showKind] || OCCASIONS.ny).pick();
      return;
    }
  }

  const rocketY = (i) => {
    const p = Math.min(1, rage[i] / rdur[i]);
    return ry0[i] + (ry1[i] - ry0[i]) * (1 - (1 - p) * (1 - p)); // slows as it climbs
  };

  function update(dt) {
    t += dt;
    if (!ending) {
      if (reduced) {
        // Four gentle bursts in place, one every 1.6 seconds, no rockets.
        while (!ending && burstCount < REDUCED_BURSTS && t >= 0.2 + burstCount * REDUCED_GAP) {
          burst(rand(0.25, 0.75) * w, h * rand(0.06, 0.24));
        }
      } else {
        while (t < LAUNCH_MS / 1000 && t >= nextLaunch) {
          launch();
          nextLaunch = t + rand(0.35, 0.8);
        }
      }
    }
    for (let i = 0; i < MAX_ROCKETS; i++) {
      if (!ralive[i]) continue;
      rage[i] += dt;
      if (rage[i] >= rdur[i]) {
        ralive[i] = 0;
        if (!ending) burst(rx[i], ry1[i]);
      }
    }
    const fall = reduced ? 0 : GRAVITY;
    const keep = Math.exp(-DRAG * dt);
    for (let i = 0; i < MAX_SPARKS; i++) {
      if (!salive[i]) continue;
      sage[i] += dt;
      if (sage[i] >= slife[i]) { salive[i] = 0; alive--; continue; }
      svx[i] *= keep;
      svy[i] = svy[i] * keep + fall * dt;
      sx[i] += svx[i] * dt;
      sy[i] += svy[i] * dt;
    }
  }

  function done() {
    if (alive > 0) return false;
    for (let i = 0; i < MAX_ROCKETS; i++) if (ralive[i]) return false;
    if (reduced) return burstCount >= REDUCED_BURSTS;
    return t >= LAUNCH_MS / 1000;
  }

  function draw() {
    ctx.clearRect(0, 0, w, h);
    let fade = 1;
    if (ending) fade = Math.max(0, 1 - (t - endAt) / (FADE_OUT_MS / 1000));
    // Rockets: a bright point with a short fading trail.
    for (let i = 0; i < MAX_ROCKETS; i++) {
      if (!ralive[i]) continue;
      const y = rocketY(i);
      const sprite = sprites[rcol[i]];
      for (let k = 0; k < 5; k++) {
        const ty = y + k * 6;
        if (ty > h) break;
        ctx.globalAlpha = MAX_ALPHA * fade * (1 - k / 5);
        const s = 7 - k;
        ctx.drawImage(sprite, rx[i] - s, ty - s, s * 2, s * 2);
      }
    }
    // Sparks, a colour at a time.
    for (let c = 0; c < COLOURS.length; c++) {
      const sprite = sprites[c];
      for (let i = 0; i < MAX_SPARKS; i++) {
        if (!salive[i] || scol[i] !== c) continue;
        const p = sage[i] / slife[i];
        // Bright for most of its life, then fading fast.
        let a = MAX_ALPHA * (1 - p * p);
        if (!reduced && p > 0.66) a *= 0.65 + 0.35 * Math.sin(sage[i] * 40 + sphase[i]);
        a *= fade;
        if (a <= 0.01) continue;
        ctx.globalAlpha = Math.min(MAX_ALPHA, a);
        const s = ssize[i] * 2.4;
        // A short streak behind it, where it was a moment ago, fainter and smaller.
        if (!reduced) {
          ctx.globalAlpha = Math.min(MAX_ALPHA, a) * 0.45;
          const t2 = s * 0.75;
          ctx.drawImage(sprite, sx[i] - svx[i] * 0.045 - t2, sy[i] - svy[i] * 0.045 - t2, t2 * 2, t2 * 2);
          ctx.globalAlpha = Math.min(MAX_ALPHA, a);
        }
        ctx.drawImage(sprite, sx[i] - s, sy[i] - s, s * 2, s * 2);
      }
    }
    ctx.globalAlpha = 1;
  }

  function frame(now) {
    raf = requestAnimationFrame(frame);
    const since = now - last;
    if (since < (reduced ? REDUCED_FRAME_MS : FRAME_MS) - 2) return;
    last = now;
    update(Math.min(since, MAX_DT_MS) / 1000);
    if (ending && t - endAt >= FADE_OUT_MS / 1000) { stop(); return; }
    if (done()) { stop(); return; }
    draw();
    // The first second decides it: slow frames mean an old device, so later bursts are halved.
    if (!watched && !reduced) {
      if (!watchStart) { watchStart = now; watchFrames = 0; return; }
      watchFrames++;
      if (now - watchStart >= WATCH_MS) {
        watched = true;
        if ((now - watchStart) / watchFrames > SLOW_AVG_MS) halved = true;
      }
    }
  }

  function loop() {
    if (raf || !canvas || document.hidden) return;
    last = performance.now();
    raf = requestAnimationFrame(frame);
  }

  function pause() {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
  }

  function fit() {
    if (!canvas) return;
    w = window.innerWidth;
    h = window.innerHeight;
    dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    sprites = makeSprites();
  }

  // Using the app is the way to stop it: no more launches, and the sparks fade out.
  const startedAt = () => performance.now();
  let openedAt = 0;
  function interrupt(e) {
    if (!canvas || ending) return;
    // A scroll the page makes by itself as it opens isn't the user's.
    if (e && e.type === "scroll" && startedAt() - openedAt < 400) return;
    ending = true;
    endAt = t;
  }
  const EVENTS = ["pointerdown", "wheel", "keydown", "scroll"];

  function stop() {
    pause();
    for (const ev of EVENTS) {
      window.removeEventListener(ev, interrupt, true);
      document.removeEventListener(ev, interrupt, true);
    }
    window.removeEventListener("resize", fit);
    if (canvas) canvas.remove();
    canvas = ctx = sprites = null;
    showKind = null;
    salive.fill(0);
    ralive.fill(0);
    alive = 0;
    ending = false;
  }

  function begin(kind) {
    stop();
    showKind = kind;
    COLOURS = OCCASIONS[kind].colours;
    reduced = !!(motion && motion.matches);
    halved = false;
    watched = false;
    watchStart = 0;
    burstCount = 0;
    rocketCount = 0;
    t = 0;
    nextLaunch = 0;
    openedAt = startedAt();
    canvas = document.createElement("canvas");
    canvas.className = "fireworks";
    canvas.setAttribute("aria-hidden", "true");
    document.body.appendChild(canvas);
    ctx = canvas.getContext("2d");
    fit();
    for (const ev of EVENTS) {
      window.addEventListener(ev, interrupt, { capture: true, passive: true });
      document.addEventListener(ev, interrupt, { capture: true, passive: true });
    }
    window.addEventListener("resize", fit);
    window.Snow?.refresh();
    loop();
  }

  // A show now, if today's an occasion and its switch is on (`force` skips the day, for tests, and
  // plays 1 January's unless today is another occasion's).
  function show(force) {
    let kind = kindToday();
    if (!kind && force) {
      kind = Object.keys(OCCASIONS).find((k) => OCCASIONS[k].day(Date.now()) && switchOn(OCCASIONS[k].key)) || (allowed() ? "ny" : null);
    }
    if (!kind) return false;
    begin(kind);
    return true;
  }

  // Once a minute: a show when midnight brings a fireworks day while the app's open.
  function check() {
    const kind = kindToday();
    if (kind && kind !== wasKind) show();
    if (!kind && canvas) stop();
    wasKind = kind;
    window.Snow?.refresh();
  }

  // A setting changed: off stops a show at once, on during its day starts one.
  function settingChanged() {
    if (canvas && kindToday() !== showKind) stop();
    const kind = kindToday();
    if (kind && !canvas) show();
    wasKind = kind;
    window.Snow?.refresh();
  }

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      hiddenAt = Date.now();
      pause();
      return;
    }
    const away = hiddenAt != null && Date.now() - hiddenAt >= AWAY_MS;
    hiddenAt = null;
    if (away) { wasKind = kindToday(); show(); window.Snow?.refresh(); }
    else loop();
  });
  setInterval(check, 60000);
  const first = () => { wasKind = null; check(); if (typeof updateGreeting === "function") updateGreeting(); };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", first);
  else first();

  window.Fireworks = {
    show,
    stop,
    isDay,
    isLunarDay,
    isNationalDay,
    isDiwaliDay,
    diwaliAllowed,
    lunarAllowed,
    nationalAllowed,
    kindToday,
    kind: () => showKind,
    colours: () => COLOURS.slice(),
    allowed,
    check,
    settingChanged,
    running: () => !!raf,
    active: () => !!canvas,
    sparks: () => alive,
    bursts: () => burstCount,
    rockets: () => rocketCount,
    reduced: () => reduced,
  };
})();
