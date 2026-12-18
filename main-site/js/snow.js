// Snow, from 1 December to New Year's Day by Singapore's clock (docs/snow-spec.md): flakes that
// drift down over everything on a canvas that taps go through. On unless turned off in Settings
// (sgbus_snow). The Android and desktop apps do the same (flutter/lib/widgets/snow.dart), in step.
// Kept light for old phones: each flake shape is drawn once to a small sprite and copied with
// drawImage, one requestAnimationFrame loop paces itself (60 frames a second, 20 with reduced
// motion), nothing runs while the page is hidden, and if the first 3 seconds are slow the flakes
// are halved. Under automation (navigator.webdriver) it only snows when sgbus_snow is 'on', so the
// browser tests aren't snowed on in December. Plain script: exports go on window.Snow:
// start() / refresh() (snow if it should, stop if not), stop(), inSeason(ms), count(), running().
// Christmas (docs/christmas-spec.md) lives here too, as it falls in the snow's season: 24 and 25
// December by the device's own date, with its own switch (sgbus_christmas, missing is on, and under
// automation it needs 'on'): isChristmas(ms), christmasOn(), christmasToday(ms). It adds a greeting
// and the seasonal icon; the snow carries on as usual.
(function () {
  const KEY = "sgbus_snow";
  const CHRISTMAS_KEY = "sgbus_christmas";
  const SG_OFFSET_MS = 8 * 3600 * 1000;
  const AREA_PER_FLAKE = 9000;
  const MIN_FLAKES = 12;
  const MAX_FLAKES = 80;
  const REDUCED_SHARE = 1 / 3;
  const REDUCED_SPEED = 0.4;
  const FRAME_MS = 1000 / 60;
  const REDUCED_FRAME_MS = 1000 / 20;
  const MAX_DT_MS = 50;
  const WATCH_MS = 3000;
  const SLOW_AVG_MS = 28;
  const DOT_SIZES = [3, 4, 5, 6, 7];
  const FLAKE_SIZES = [9, 10, 12, 14, 16];
  const COLOUR_LIGHT = "#9fd8f5";
  const COLOUR_DARK = "#ffffff";

  let canvas = null;
  let ctx = null;
  let raf = 0;
  let w = 0;
  let h = 0;
  let dpr = 1;
  let flakes = [];
  let sprites = null;
  let halved = false;
  let reduced = false;
  let last = 0;
  let sinceDraw = 0;
  let watchStart = 0;
  let watchFrames = 0;
  let watched = false;
  let timer = 0;
  let watching = false;

  const motion = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;
  const rand = (a, b) => a + Math.random() * (b - a);

  // Singapore's date, as js/when.js reads it: December, or 1 January.
  function inSeason(ms = Date.now()) {
    const d = new Date(ms + SG_OFFSET_MS);
    const month = d.getUTCMonth();
    return month === 11 || (month === 0 && d.getUTCDate() === 1);
  }

  function setting() {
    try { return localStorage.getItem(KEY); } catch { return null; }
  }

  // 24 or 25 December, by the device's own date, not Singapore's.
  function isChristmas(ms = Date.now()) {
    const d = new Date(ms);
    return d.getMonth() === 11 && (d.getDate() === 24 || d.getDate() === 25);
  }

  // Christmas's own switch: missing is on, and under automation it needs 'on' itself.
  function christmasOn() {
    let v = null;
    try { v = localStorage.getItem(CHRISTMAS_KEY); } catch { /* none */ }
    if (v === "off") return false;
    if (v === "on") return true;
    return !navigator.webdriver;
  }

  const christmasToday = (ms = Date.now()) => isChristmas(ms) && christmasOn();

  function wanted() {
    if (!inSeason()) return false;
    // On the fireworks' day (the device's 1 January) the fireworks take over, if they're allowed.
    // Looked up when asked, as the scripts may load in either order.
    if (window.Fireworks?.isDay() && window.Fireworks.allowed()) return false;
    const v = setting();
    if (v === "off") return false;
    if (v === "on") return true;
    return !navigator.webdriver;
  }

  const dark = () => document.documentElement.getAttribute("data-mode") === "dark";

  // One small canvas for each size of dot and of six-armed flake, in the colour of the look.
  function makeSprites() {
    const colour = dark() ? COLOUR_DARK : COLOUR_LIGHT;
    const make = (size, draw) => {
      const pad = 2;
      const c = document.createElement("canvas");
      c.width = c.height = Math.ceil((size + pad * 2) * dpr);
      const g = c.getContext("2d");
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.translate(size / 2 + pad, size / 2 + pad);
      g.fillStyle = g.strokeStyle = colour;
      draw(g, size);
      return { c, half: c.width / dpr / 2 };
    };
    const dot = (g, s) => { g.beginPath(); g.arc(0, 0, s / 2, 0, Math.PI * 2); g.fill(); };
    const flake = (g, s) => {
      const r = s / 2;
      g.lineWidth = Math.max(0.8, s / 8);
      g.lineCap = "round";
      g.beginPath();
      for (let i = 0; i < 6; i++) {
        g.save();
        g.rotate((i * Math.PI) / 3);
        g.moveTo(0, 0);
        g.lineTo(0, -r);
        // A short branch each side, near the tip.
        g.moveTo(0, -r * 0.62);
        g.lineTo(-r * 0.3, -r * 0.88);
        g.moveTo(0, -r * 0.62);
        g.lineTo(r * 0.3, -r * 0.88);
        g.restore();
      }
      g.stroke();
    };
    return { dots: DOT_SIZES.map((s) => make(s, dot)), flakes: FLAKE_SIZES.map((s) => make(s, flake)) };
  }

  function newFlake(fromTop) {
    const arms = Math.random() >= 0.75;
    const t = Math.random();
    const size = arms ? FLAKE_SIZES[Math.floor(t * FLAKE_SIZES.length)] : DOT_SIZES[Math.floor(t * DOT_SIZES.length)];
    const near = arms ? 0.5 + 0.5 * ((size - 9) / 7) : (size - 3) / 4;
    return {
      arms,
      sprite: Math.floor(t * (arms ? FLAKE_SIZES.length : DOT_SIZES.length)),
      x: rand(0, w),
      y: fromTop ? -size - rand(0, 40) : rand(-size, h),
      speed: 18 + near * 37,
      alpha: 0.55 + near * 0.15 + Math.random() * 0.2,
      swayAmp: rand(6, 18),
      swayRate: (Math.PI * 2) / rand(3, 7),
      swayAt: rand(0, Math.PI * 2),
      spin: arms ? rand(-20, 20) * (Math.PI / 180) : 0,
      angle: rand(0, Math.PI * 2),
    };
  }

  function target() {
    let n = Math.max(MIN_FLAKES, Math.min(MAX_FLAKES, Math.round((w * h) / AREA_PER_FLAKE)));
    if (reduced) n = Math.max(4, Math.round(n * REDUCED_SHARE));
    if (halved) n = Math.max(4, Math.floor(n / 2));
    return n;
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
    const n = target();
    while (flakes.length < n) flakes.push(newFlake(false));
    flakes.length = Math.min(flakes.length, n);
    for (const f of flakes) if (f.x > w) f.x = rand(0, w);
  }

  function draw(dt) {
    ctx.clearRect(0, 0, w, h);
    const fall = reduced ? REDUCED_SPEED : 1;
    for (const f of flakes) {
      f.y += f.speed * fall * dt;
      let x = f.x;
      if (!reduced) {
        f.swayAt += f.swayRate * dt;
        f.angle += f.spin * dt;
        x += Math.sin(f.swayAt) * f.swayAmp;
      }
      const s = (f.arms ? sprites.flakes : sprites.dots)[f.sprite];
      if (f.y - s.half > h) {
        f.y = -s.half * 2;
        f.x = rand(0, w);
        continue;
      }
      ctx.globalAlpha = f.alpha;
      if (f.arms && !reduced) {
        ctx.save();
        ctx.translate(x, f.y);
        ctx.rotate(f.angle);
        ctx.drawImage(s.c, -s.half, -s.half, s.half * 2, s.half * 2);
        ctx.restore();
      } else {
        ctx.drawImage(s.c, x - s.half, f.y - s.half, s.half * 2, s.half * 2);
      }
    }
    ctx.globalAlpha = 1;
  }

  function frame(now) {
    raf = requestAnimationFrame(frame);
    sinceDraw = now - last;
    if (sinceDraw < (reduced ? REDUCED_FRAME_MS : FRAME_MS) - 2) return;
    const dt = Math.min(sinceDraw, MAX_DT_MS) / 1000;
    last = now;
    draw(dt);
    // The first seconds decide it: slow frames mean an old device, so half the flakes, for good.
    if (!watched && !reduced) {
      if (!watchStart) { watchStart = now; watchFrames = 0; return; }
      watchFrames++;
      if (now - watchStart >= WATCH_MS) {
        watched = true;
        if ((now - watchStart) / watchFrames > SLOW_AVG_MS) {
          halved = true;
          flakes.length = Math.min(flakes.length, target());
        }
      }
    }
  }

  function loop() {
    if (raf || !canvas || document.hidden) return;
    last = performance.now();
    watchStart = 0;
    raf = requestAnimationFrame(frame);
  }

  function pause() {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
  }

  function onMotion() {
    const now = !!(motion && motion.matches);
    if (now === reduced) return;
    reduced = now;
    if (!canvas) return;
    const n = target();
    while (flakes.length < n) flakes.push(newFlake(false));
    flakes.length = n;
  }

  function begin() {
    if (canvas) return;
    reduced = !!(motion && motion.matches);
    canvas = document.createElement("canvas");
    canvas.className = "snow";
    canvas.setAttribute("aria-hidden", "true");
    document.body.appendChild(canvas);
    ctx = canvas.getContext("2d");
    flakes = [];
    fit();
    if (motion?.addEventListener) motion.addEventListener("change", onMotion);
    window.addEventListener("resize", fit);
    if (!watching) {
      watching = true;
      // The look follows light and dark.
      new MutationObserver(() => { if (canvas) sprites = makeSprites(); })
        .observe(document.documentElement, { attributes: true, attributeFilter: ["data-mode"] });
    }
    loop();
  }

  function stop() {
    pause();
    if (!canvas) return;
    window.removeEventListener("resize", fit);
    motion?.removeEventListener?.("change", onMotion);
    canvas.remove();
    canvas = ctx = sprites = null;
    flakes = [];
  }

  // Snows if it should and stops if not: when the app opens, comes back to the front, the setting
  // changes and once a minute.
  function refresh() {
    if (wanted()) {
      if (!canvas) begin();
      else loop();
    } else {
      stop();
    }
  }

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) pause();
    else refresh();
  });
  timer = setInterval(refresh, 60000);
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", refresh);
  else refresh();

  window.Snow = {
    start: refresh,
    refresh,
    stop,
    inSeason,
    isChristmas,
    christmasOn,
    christmasToday,
    count: () => flakes.length,
    running: () => !!raf,
    reduced: () => reduced,
  };
})();
