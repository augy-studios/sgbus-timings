// Your year in a video (Augy, 3 December 2026, after Android's year in review): 18 seconds of
// your year from Your trips (js/history.js), upright at 1080 by 1920 for stories, to a song. Made
// on this device, from what's kept here; nothing leaves it unless you share it.
//
// The scenes, each so many steps (STEP_MS) long (SCENES):
//   intro    Your 2026, on SG Bus Timings.
//   totals   trips, rides and time on the move, counting up.
//   mix      Trip Mix: walking, waiting and riding, as bars that grow.
//   modes    Trip Modes: the operators and MRT and LRT you rode most.
//   tops     your most-ridden bus and line, your busiest month and your longest trip.
//   end      That's your 2026: the year on one page, which stays while the song plays on, looping
//            until the window closes, and can be shared as a picture (sharePage), as Spotify
//            Wrapped's last card can.
//
// The song: TRACK, in the video saved from SONG_START_MS (0:56.1, the hit that opens its middle
// part) as it starts, then on to its end; in the story on screen, the whole song from its start,
// round and round (Augy, 4 December 2026). It isn't cut to the scenes. A pill
// at the top names it (SONG), with five bars that move to it: BARS holds each bar's height for
// every frame (a line "5 30", then a digit 0 to z per bar per frame), worked out from the song
// once, so the video and the page show the same. If either is missing, the video is silent and
// the pill isn't drawn. The app has the same files (assets/recap/).
//
// Drawn with frame(g, ms, data, look) on a canvas, recorded as it plays (canvas.captureStream,
// MediaRecorder: MP4 where the browser makes it, WebM otherwise). The Android app draws the same
// frames and encodes them itself (recap.dart, RecapVideo.java), in step.
//
// Who the words speak to (words(), Augy, 3 December 2026, after Spotify Wrapped's): on screen, to
// you ("Your 2026", "You took"); in the video and pages shared, as the one sharing them, by the
// name set in Settings in the titles ("Augy's 2026", "Augy's tops"), else "My", and "I took",
// "That's my 2026". So each frame's drawn twice as it's made: on screen, and on a canvas unseen
// that's recorded.
//
// The window is a story, full screen on black, as Spotify Wrapped's (4 December 2026): it plays as
// it opens, with the song from its start, each page on its own and staying HOLD_MS to be read
// before the next comes on, the end page staying while the song plays on (storyAt). Tap the right
// of it for the next page and the left for the one before, hold to pause. Share this page shares
// the page showing, all of it shown and still. Save as video is a thing apart: the video's
// recorded unseen while the story plays on, then Share video and Save video.
//
// Offered in Your trips' stats, a button a year (years()): each year before this one with a trip,
// and this one from December; and once a year from each December (KEY), in a window like
// js/share-tip.js's.
//
// window.Recap = { years(trips, now), year(trips, now), data(trips, year), frame, open(year), KEY, DURATION_MS,
// SONG_START_MS }.
// Plain script: exports go on window.
(function () {
  const KEY = 'sgbus_recap_offer';
  const W = 1080;
  const H = 1920;
  const FPS = 30;
  const TRACK = '/audio/recap-song.m4a';
  const BARS = '/audio/recap-song-bars.txt';
  const SONG = { title: 'Dazzling', artist: 'Kei Morimoto' };
  // Where the video starts in the song (in step with Recap.songStartMs in recap.dart).
  const SONG_START_MS = 56100;
  const STEP_MS = 650;
  const SCENES = [['intro', 4], ['totals', 5], ['mix', 5], ['modes', 4], ['tops', 6], ['end', 4]];
  const DURATION_MS = SCENES.reduce((n, [, b]) => n + b, 0) * STEP_MS;
  // The window each December: tried until it's quiet, as js/share-tip.js's is, for a year this full.
  const NUDGE_MIN_TRIPS = 3;
  const WAIT_MS = 5000;
  const TRY_MS = 3000;
  const SG_OFFSET_MS = 8 * 3600 * 1000;
  const MAX_MODES = 4;
  // This year's story is offered from December (0 is January), button and window both (Augy,
  // 4 December 2026), so the year's nearly done.
  const FROM_MONTH = 11;

  const get = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
  const put = (k, v) => { try { localStorage.setItem(k, v); } catch { /* this visit only */ } };
  const $ = (id) => document.getElementById(id);
  const sgDate = (ms) => new Date(ms + SG_OFFSET_MS);
  const yearOf = (ms) => sgDate(ms).getUTCFullYear();

  // ---------- the year's numbers ----------

  // The years with a story (Augy, 4 December 2026), oldest first: every year before this one with
  // a trip, the whole of it to 31 December, and this one from December (FROM_MONTH, when the
  // window offers it). data() only counts the year's own trips, so a year's story is the same
  // whenever it's watched. In step with RecapData.yearsFor in recap.dart.
  function years(trips, now = Date.now()) {
    const y = yearOf(now);
    const from = sgDate(now).getUTCMonth() >= FROM_MONTH;
    const all = new Set(trips.map((x) => yearOf(x.startedAt)).filter((n) => n < y || (n === y && from)));
    return [...all].sort((a, b) => a - b);
  }

  // The newest of them, null with none.
  function year(trips, now = Date.now()) {
    const all = years(trips, now);
    return all.length ? all[all.length - 1] : null;
  }

  function modeOf(leg) {
    if (leg.kind === 'train') return leg.lrt ? 'LRT' : 'MRT';
    const ops = { SBST: 'SBS Transit', SMRT: 'SMRT', TTS: 'Tower Transit', GAS: 'Go-Ahead Singapore' };
    return ops[leg.op] || leg.op || I18n.t('history.bus', 'Bus');
  }

  const top = (map) => [...map].sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0])))[0] || null;
  const tally = (map, key, by = 1) => map.set(key, (map.get(key) || 0) + by);

  // Everything the video shows, from the year's trips: in step with recap.dart's RecapData.
  function data(trips, y) {
    const mine = trips.filter((x) => yearOf(x.startedAt) === y);
    let walk = 0, wait = 0, ride = 0, rides = 0;
    const modes = new Map(), buses = new Map(), lines = new Map(), months = new Map();
    const colours = {};
    let longest = null;
    for (const trip of mine) {
      walk += trip.walkMin;
      let total = trip.walkMin;
      tally(months, sgDate(trip.startedAt).getUTCMonth());
      for (const leg of trip.legs) {
        wait += leg.waitMin;
        ride += leg.rideMin;
        total += leg.waitMin + leg.rideMin;
        rides++;
        tally(modes, modeOf(leg));
        if (leg.kind === 'bus') tally(buses, leg.route);
        else {
          tally(lines, leg.route);
          if (leg.color) colours[leg.route] = leg.color;
        }
      }
      if (!longest || total > longest.min) longest = { min: total, to: window.TripHistory?.toName(trip) || trip.to.label };
    }
    const bus = top(buses), line = top(lines), month = top(months);
    return {
      year: y,
      trips: mine.length,
      rides,
      walk, wait, ride,
      all: walk + wait + ride,
      modes: [...modes].sort((a, b) => b[1] - a[1]).slice(0, MAX_MODES),
      bus: bus && { no: bus[0], n: bus[1] },
      line: line && { name: line[0], n: line[1], colour: colours[line[0]] || null },
      month: month && { month: month[0], n: month[1] },
      longest,
    };
  }

  // ---------- the words ----------

  const LOCALE = () => (I18n.lang() === 'en' ? 'en-GB' : I18n.lang());
  const monthName = (m) => new Intl.DateTimeFormat(LOCALE(), { month: 'long', timeZone: 'UTC' }).format(Date.UTC(2026, m, 1));
  const ridesText = (n) => (n === 1 ? I18n.t('history.oneRide', '1 ride') : I18n.t('history.rides', '{n} rides', { n }));
  const tripsText = (n) => (n === 1 ? I18n.t('history.oneTrip', '1 trip') : I18n.t('history.trips', '{n} trips', { n }));
  const pct = (part, whole) => `${whole ? Math.round((part / whole) * 100) : 0}%`;

  function duration(min) {
    const m = Math.round(min);
    if (m < 60) return I18n.t('time.min', '{m} min', { m });
    const h = Math.round(m / 60);
    return h === 1 ? I18n.t('history.oneHour', '1 hour') : I18n.t('history.hours', '{h} hours', { h });
  }

  // ---------- drawing ----------

  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const easeOut = (x) => 1 - (1 - clamp(x)) ** 3;
  // A little overshoot, for things that pop in.
  const pop = (x) => {
    const p = clamp(x);
    return 1 + 2.2 * (p - 1) ** 3 + 1.2 * (p - 1) ** 2;
  };

  // Where each scene starts, in ms; the scene `ms` is in, by its place in SCENES; and the moment to
  // share of that page: its last, all of it shown (the end page's own DURATION_MS, drawn still).
  // In step with Recap.starts, indexAt and stillAt in recap.dart.
  const STARTS = SCENES.reduce((out, [, steps], i) => [...out, i ? out[i - 1] + SCENES[i - 1][1] * STEP_MS : 0], []);
  const indexAt = (ms) => Math.max(0, STARTS.findLastIndex((at) => ms >= at));
  const stillAt = (ms) => {
    const i = indexAt(ms);
    return i === SCENES.length - 1 ? DURATION_MS : STARTS[i] + SCENES[i][1] * STEP_MS - 1;
  };

  // The story on screen, as Spotify Wrapped's: each page plays, then stays HOLD_MS more to be
  // read before the next comes on by itself; the end page stays. Story time `t` (from 0, as the
  // song plays from its start) as { i: the page, v: the moment of the video it shows, share: how
  // far through the page, for the bar along the top }. In step with Recap.storyAt in recap.dart.
  const HOLD_MS = 2500;
  const STORY_STARTS = SCENES.reduce((out, [, steps], i) => [...out, i ? out[i - 1] + SCENES[i - 1][1] * STEP_MS + HOLD_MS : 0], []);
  function storyAt(t) {
    const i = Math.max(0, STORY_STARTS.findLastIndex((at) => t >= at));
    const len = SCENES[i][1] * STEP_MS;
    const within = t - STORY_STARTS[i];
    if (i === SCENES.length - 1) return { i, v: STARTS[i] + within, share: clamp(within / len) };
    return { i, v: STARTS[i] + Math.min(within, len - 1), share: clamp(within / (len + HOLD_MS)) };
  }

  // The words that speak to someone: to you on screen; shared, as the one sharing (the name set in
  // Settings, else "My"). In step with RecapWords in recap.dart.
  function words(shared) {
    const name = shared ? (get('sgbus_name') || '').trim() : '';
    return {
      year: (y) => (!shared ? I18n.t('recap.your', 'Your {year}', { year: y })
        : name ? I18n.t('recap.namedYear', "{name}'s {year}", { name, year: y }) : I18n.t('recap.my', 'My {year}', { year: y })),
      took: () => (shared ? I18n.t('recap.iTook', 'I took') : I18n.t('recap.youTook', 'You took')),
      tops: () => (!shared ? I18n.t('recap.tops', 'Your tops')
        : name ? I18n.t('recap.namedTops', "{name}'s tops", { name }) : I18n.t('recap.myTops', 'My tops')),
      thatsYear: (y) => (shared ? I18n.t('recap.thatsMy', "That's my {year}", { year: y }) : I18n.t('recap.thatsYour', "That's your {year}", { year: y })),
    };
  }

  // Which scene `ms` falls in, how far through it (0 to 1) and which step of it (fractional).
  function sceneAt(ms) {
    let at = 0;
    for (const [id, steps] of SCENES) {
      const len = steps * STEP_MS;
      if (ms < at + len || id === 'end') return { id, p: clamp((ms - at) / len), step: (ms - at) / STEP_MS, steps };
      at += len;
    }
    return null;
  }

  // The look the video's drawn in: the page's colours (as js/history.js's picture takes them),
  // and its font.
  function look() {
    const css = (v, fb) => {
      const el = document.createElement('span');
      el.style.color = fb;
      el.style.color = v;
      el.style.display = 'none';
      document.body.appendChild(el);
      const out = getComputedStyle(el).color || fb;
      el.remove();
      return out;
    };
    const ink = css('var(--ink)', '#121815');
    let bg = css('var(--surface)', '#ffffff');
    if (/rgba\(.*,\s*0(\.\d+)?\)$/.test(bg)) bg = /^rgba?\(\s*(\d+)/.exec(ink)?.[1] > 128 ? '#15191a' : '#ffffff';
    return {
      brand: css('var(--brand)', '#2bb673'),
      onBrand: css('var(--on-brand)', '#121815'),
      bg,
      ink,
      muted: css('var(--muted-strong)', '#5b625f'),
      bar: css('var(--brand-ink)', '#0f7234'),
      walk: '#2f9e44',
      wait: '#f08c00',
      ride: '#1c7ed6',
      font: window.TripHistory?.statsFont() || 'system-ui, sans-serif',
    };
  }

  function alpha(colour, a) {
    const m = String(colour).match(/rgba?\(([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/);
    if (m) return `rgba(${m[1]}, ${m[2]}, ${m[3]}, ${a})`;
    const h = String(colour).match(/^#([\da-f]{6})$/i);
    if (!h) return colour;
    const n = parseInt(h[1], 16);
    return `rgba(${n >> 16}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
  }

  function roundRect(g, x, y, w, h, r) {
    g.beginPath();
    if (g.roundRect) g.roundRect(x, y, w, h, Math.min(r, h / 2, w / 2));
    else g.rect(x, y, w, h);
  }

  // `text` at `size` or smaller, to fit `max`.
  function sized(g, text, size, weight, max, font) {
    let s = size;
    g.font = `${weight} ${s}px ${font}`;
    while (s > 24 && g.measureText(text).width > max) g.font = `${weight} ${(s -= 4)}px ${font}`;
    return s;
  }

  // The song's bars: bar `i` (0, the lowest, to 4) `ms` into the video, the video's 0 `from` into
  // the song (SONG_START_MS for the video saved; 0 for the story, which plays the song from its
  // start), 0 to 1, from the song's start again as it loops; 0 without them.
  let bars = null;
  function bar(ms, i, from = SONG_START_MS) {
    if (!bars || !bars.frames) return 0;
    const f = Math.max(0, Math.floor(((ms + from) / 1000) * bars.fps)) % bars.frames;
    return parseInt(bars.data[f * bars.n + i] || '0', 36) / 35;
  }
  async function loadBars() {
    if (bars) return bars;
    try {
      const res = await fetch(BARS);
      if (!res.ok) return null;
      const [head, data = ''] = (await res.text()).split('\n');
      const [n, fps] = head.split(' ').map(Number);
      if (n > 0 && fps > 0) bars = { n, fps, data, frames: Math.floor(data.length / n) };
    } catch { /* no bars */ }
    return bars;
  }

  // Now playing: a pill at the top with the song's name and its five bars.
  function nowPlaying(g, ms, c, ink, from) {
    const label = `${SONG.title} · ${SONG.artist}`;
    g.font = `600 36px ${c.font}`;
    const tw = Math.min(W - 400, g.measureText(label).width);
    const bw = 5 * 10 + 4 * 6;
    const w = 40 + bw + 22 + tw + 40;
    const x = (W - w) / 2;
    const y = 112;
    const h = 76;
    g.fillStyle = alpha(ink, 0.12);
    roundRect(g, x, y, w, h, h / 2);
    g.fill();
    g.fillStyle = ink;
    for (let i = 0; i < 5; i++) {
      const bh = 8 + bar(ms, i, from) * 40;
      roundRect(g, x + 40 + i * 16, y + (h - bh) / 2, 10, bh, 5);
      g.fill();
    }
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    g.fillText(label, x + 40 + bw + 22, y + h / 2 + 2, tw);
    g.textBaseline = 'alphabetic';
  }

  // Bubbles drifting up behind every scene, swelling with the song's low notes.
  function bubbles(g, ms, colour, music, song) {
    const kick = music ? bar(song, 0, 0) : 0;
    for (let i = 0; i < 9; i++) {
      const seed = (i * 7919) % 97;
      const x = ((seed * 37) % 100) / 100 * W;
      const speed = 0.04 + (seed % 5) * 0.012;
      const y = H + 200 - ((ms * speed + seed * 53) % (H + 400));
      const r = 40 + (seed % 7) * 22 + kick * 10;
      g.fillStyle = alpha(colour, 0.08 + (seed % 3) * 0.03);
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
    }
  }

  // One frame, `ms` into the video (and SONG_START_MS plus that into the song). opts.music: the song's playing, so the pill's
  // drawn; opts.still: a page alone, as shared, without the pill or the bar along the top;
  // opts.words: words(true) for the video and pages shared, words(false) (to you) otherwise;
  // opts.songFrom: where in the song the video's 0 is, for the bars (SONG_START_MS, the video
  // saved's, by default; 0 on screen, as the story plays the song from its start).
  // opts.story: storyAt(t) and t, on screen: the song, the bubbles and the bar along the top by
  // the story's own time, as its pages stay on after playing.
  function frame(g, ms, d, c, opts = {}) {
    const s = sceneAt(ms);
    const story = opts.story || null;
    const song = story ? story.t : ms + (opts.songFrom ?? SONG_START_MS);
    const said = opts.words || words(false);
    const f = (size, weight = 700) => `${weight} ${size}px ${c.font}`;
    const pad = 96;
    const inner = W - pad * 2;
    const brandScene = s.id === 'intro' || s.id === 'end';
    const bg = brandScene ? c.brand : c.bg;
    const ink = brandScene ? c.onBrand : c.ink;
    const muted = brandScene ? alpha(c.onBrand, 0.75) : c.muted;
    g.save();
    g.fillStyle = bg;
    g.fillRect(0, 0, W, H);
    bubbles(g, story ? story.t : ms, brandScene ? c.onBrand : c.brand, opts.music, song);
    g.textBaseline = 'alphabetic';
    g.textAlign = 'left';
    // Each scene fades in over its first quarter step.
    g.globalAlpha = clamp(s.step / 0.25);
    const heading = (text, y) => {
      g.fillStyle = ink;
      sized(g, text, 84, 800, inner, c.font);
      g.fillText(text, pad, y);
    };

    if (s.id === 'intro') {
      const k = pop(s.step / 0.8);
      g.textAlign = 'center';
      g.fillStyle = ink;
      g.font = f(48, 600);
      g.fillText('SG Bus Timings', W / 2, 700);
      g.save();
      g.translate(W / 2, 980);
      const pulse = 1 + 0.04 * (opts.music ? bar(song, 0, 0) : 0);
      g.scale(k * pulse, k * pulse);
      const your = said.year(d.year);
      sized(g, your, 200, 800, inner, c.font);
      g.fillText(your, 0, 0);
      g.restore();
      g.globalAlpha *= easeOut((s.step - 1.5) / 1);
      g.font = f(52, 500);
      g.fillStyle = muted;
      g.fillText(I18n.t('recap.onTheBuses', 'on the buses and trains'), W / 2, 1110);
    } else if (s.id === 'totals') {
      heading(said.took(), 420);
      const rows = [
        [d.trips, d.trips === 1 ? I18n.t('history.tripWord', 'trip') : I18n.t('history.tripsWord', 'trips'), (n) => String(Math.round(n))],
        [d.rides, d.rides === 1 ? I18n.t('history.rideWord', 'ride') : I18n.t('history.ridesWord', 'rides'), (n) => String(Math.round(n))],
        [d.all, I18n.t('history.onTheMove', 'on the move'), (n) => duration(n)],
      ];
      rows.forEach(([n, word, fmt], i) => {
        const p = (s.step - i) / 1.2;
        if (p <= 0) return;
        const y = 720 + i * 360;
        g.save();
        g.globalAlpha *= clamp(p * 2);
        g.translate(0, (1 - easeOut(p)) * 60);
        g.fillStyle = alpha(c.brand, 0.16);
        roundRect(g, pad, y - 220, inner, 300, 48);
        g.fill();
        g.fillStyle = c.bar;
        const big = fmt(n * easeOut(p));
        sized(g, big, 150, 800, inner - 96, c.font);
        g.fillText(big, pad + 48, y - 40);
        g.fillStyle = muted;
        g.font = f(48, 600);
        g.fillText(word, pad + 48, y + 36);
        g.restore();
      });
    } else if (s.id === 'mix') {
      heading(I18n.t('history.mix', 'Trip Mix'), 420);
      const parts = [
        [I18n.t('history.walkingWord', 'Walking'), d.walk, c.walk],
        [I18n.t('history.waitingWord', 'Waiting'), d.wait, c.wait],
        [I18n.t('history.ridingWord', 'Riding'), d.ride, c.ride],
      ];
      const most = Math.max(1, d.walk, d.wait, d.ride);
      parts.forEach(([label, min, colour], i) => {
        const p = easeOut((s.step - i) / 1.5);
        const y = 640 + i * 380;
        g.fillStyle = ink;
        g.font = f(56, 700);
        g.fillText(label, pad, y);
        g.textAlign = 'right';
        g.fillText(pct(min * p, d.all), pad + inner, y);
        g.textAlign = 'left';
        g.fillStyle = alpha(ink, 0.1);
        roundRect(g, pad, y + 40, inner, 90, 45);
        g.fill();
        g.fillStyle = colour;
        roundRect(g, pad, y + 40, Math.max(90, (min / most) * inner * p), 90, 45);
        g.fill();
        g.fillStyle = muted;
        g.font = f(44, 500);
        g.fillText(duration(min), pad, y + 210);
      });
    } else if (s.id === 'modes') {
      heading(I18n.t('history.modes', 'Trip Modes'), 420);
      d.modes.forEach(([mode, n], i) => {
        const p = easeOut((s.step - i * 0.5) / 1.2);
        const y = 640 + i * 300;
        g.fillStyle = ink;
        sized(g, mode, 60, 700, inner - 220, c.font);
        g.fillText(mode, pad, y);
        g.font = f(48, 600);
        g.fillStyle = muted;
        g.textAlign = 'right';
        g.fillText(ridesText(Math.round(n * p)), pad + inner, y);
        g.textAlign = 'left';
        g.fillStyle = alpha(ink, 0.1);
        roundRect(g, pad, y + 40, inner, 56, 28);
        g.fill();
        g.fillStyle = c.bar;
        roundRect(g, pad, y + 40, Math.max(56, (n / Math.max(1, d.rides)) * inner * p), 56, 28);
        g.fill();
      });
    } else if (s.id === 'tops') {
      heading(said.tops(), 420);
      const cards = [
        d.bus && [I18n.t('recap.topBus', 'Most-ridden bus'), I18n.t('favs.bus', 'Bus {no}', { no: d.bus.no }), ridesText(d.bus.n), c.brand],
        d.line && [I18n.t('recap.topLine', 'Most-ridden line'), d.line.name, ridesText(d.line.n), d.line.colour || c.ride],
        d.month && [I18n.t('recap.busiestMonth', 'Busiest month'), monthName(d.month.month), tripsText(d.month.n), c.wait],
        d.longest && [I18n.t('recap.longest', 'Longest trip'), d.longest.to, duration(d.longest.min), c.walk],
      ].filter(Boolean);
      cards.forEach(([label, big, small, colour], i) => {
        const p = (s.step - i) / 0.9;
        if (p <= 0) return;
        const y = 560 + i * 300;
        g.save();
        g.globalAlpha *= clamp(p * 2);
        const k = pop(p);
        g.translate(pad + inner / 2, y + 120);
        g.scale(k, k);
        g.translate(-(pad + inner / 2), -(y + 120));
        g.fillStyle = alpha(ink, 0.07);
        roundRect(g, pad, y, inner, 250, 44);
        g.fill();
        g.fillStyle = colour;
        roundRect(g, pad, y, 24, 250, 12);
        g.fill();
        g.fillStyle = muted;
        g.font = f(40, 600);
        g.fillText(label, pad + 64, y + 70);
        g.fillStyle = ink;
        sized(g, big, 72, 800, inner - 120, c.font);
        g.fillText(big, pad + 64, y + 160);
        g.fillStyle = muted;
        g.font = f(40, 500);
        g.fillText(small, pad + 64, y + 220);
        g.restore();
      });
    } else {
      // The year on one page.
      if (opts.still) g.globalAlpha = 1;
      const t = opts.still ? 9 : s.step;
      g.textAlign = 'center';
      g.fillStyle = muted;
      g.font = f(44, 600);
      g.fillText('SG Bus Timings', W / 2, 300);
      g.fillStyle = ink;
      const end = said.thatsYear(d.year);
      g.save();
      const k = pop(t / 0.8);
      g.translate(W / 2, 420);
      g.scale(k, k);
      sized(g, end, 104, 800, inner, c.font);
      g.fillText(end, 0, 0);
      g.restore();
      g.textAlign = 'left';
      const tiles = [
        [I18n.t('recap.trips', 'Trips'), String(d.trips), ridesText(d.rides)],
        [I18n.t('recap.onTheMove', 'On the move'), duration(d.all), I18n.t('recap.riding', '{p} riding', { p: pct(d.ride, d.all) })],
        d.bus && [I18n.t('recap.topBus', 'Most-ridden bus'), I18n.t('favs.bus', 'Bus {no}', { no: d.bus.no }), ridesText(d.bus.n)],
        d.line && [I18n.t('recap.topLine', 'Most-ridden line'), d.line.name, ridesText(d.line.n)],
        d.month && [I18n.t('recap.busiestMonth', 'Busiest month'), monthName(d.month.month), tripsText(d.month.n)],
        d.longest && [I18n.t('recap.longest', 'Longest trip'), duration(d.longest.min), d.longest.to],
      ].filter(Boolean);
      const gap = 32;
      const tw = (inner - gap) / 2;
      tiles.forEach(([label, big, small], i) => {
        const p = (t - 0.6 - i * 0.3) / 0.8;
        if (p <= 0) return;
        const x = pad + (i % 2) * (tw + gap);
        const y = 540 + Math.floor(i / 2) * 290;
        g.save();
        g.globalAlpha *= clamp(p * 2);
        const kk = pop(p);
        g.translate(x + tw / 2, y + 130);
        g.scale(kk, kk);
        g.translate(-(x + tw / 2), -(y + 130));
        g.fillStyle = alpha(c.onBrand, 0.1);
        roundRect(g, x, y, tw, 260, 40);
        g.fill();
        g.fillStyle = muted;
        g.font = f(34, 600);
        g.fillText(label, x + 40, y + 64, tw - 80);
        g.fillStyle = ink;
        sized(g, big, 76, 800, tw - 80, c.font);
        g.fillText(big, x + 40, y + 156);
        g.fillStyle = muted;
        g.font = f(34, 500);
        g.fillText(small, x + 40, y + 216, tw - 80);
        g.restore();
      });
      g.globalAlpha *= opts.still ? 1 : easeOut((t - 2) / 1);
      g.textAlign = 'center';
      g.fillStyle = ink;
      g.font = f(150, 800);
      g.fillText('uwu', W / 2, 1520);
      g.fillStyle = muted;
      g.font = f(44, 500);
      g.fillText(I18n.t('recap.seeYou', 'See you on the next bus.'), W / 2, 1620);
      g.fillStyle = ink;
      g.font = f(44, 700);
      g.fillText('sgbus.uwuapps.org', W / 2, 1740);
    }
    g.restore();
    if (opts.music && !opts.still) nowPlaying(g, song, c, ink, 0);
    if (opts.still) return;
    // A thin bar along the top, as stories have, one part for each scene.
    let x = pad;
    const gap = 14;
    const part = (inner - gap * (SCENES.length - 1)) / SCENES.length;
    let at = 0;
    SCENES.forEach(([, steps], k) => {
      const len = steps * STEP_MS;
      const done = story ? (k < story.i ? 1 : k > story.i ? 0 : story.share) : clamp((ms - at) / len);
      g.fillStyle = alpha(brandScene ? c.onBrand : c.ink, 0.2);
      roundRect(g, x, 72, part, 10, 5);
      g.fill();
      g.fillStyle = brandScene ? c.onBrand : c.brand;
      roundRect(g, x, 72, part * done, 10, 5);
      g.fill();
      x += part + gap;
      at += len;
    });
  }

  // ---------- recording ----------

  const mimeType = () => ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm']
    .find((m) => window.MediaRecorder?.isTypeSupported?.(m)) || null;
  const can = () => typeof window.MediaRecorder === 'function' && !!HTMLCanvasElement.prototype.captureStream && !!mimeType();

  // The song, decoded, or null if it isn't there.
  let trackBuffer;
  async function track(ctx) {
    if (trackBuffer !== undefined) return trackBuffer;
    try {
      const res = await fetch(TRACK);
      trackBuffer = res.ok ? await ctx.decodeAudioData(await res.arrayBuffer()) : null;
    } catch {
      trackBuffer = null;
    }
    return trackBuffer;
  }

  let making = null;
  // The story on screen, with the song round and round from its start, until the window closes;
  // tapped or held, it moves a page or stops (playFrom, pause). { ctx, source, g, d, c, start, at,
  // paused, music, stopped, raf, ready }, `at` and `start` in story time (storyAt).
  let live = null;
  function stopLive() {
    if (!live) return;
    live.stopped = true;
    cancelAnimationFrame(live.raf);
    try { live.source?.stop(); } catch { /* done */ }
    live.ctx?.close().catch(() => {});
    live = null;
  }

  // The story straight away, as the window opens (4 December 2026, after Spotify Wrapped's):
  // each page plays on its own, with the song from its start, no video made first. The
  // AudioContext is made at once, in the tap that opened it, so the song may play.
  async function startStory(d) {
    stopLive();
    let ctx = null;
    try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch { /* silent */ }
    const me = { ctx, source: null, g: $('recapCanvas').getContext('2d'), d, c: look(), music: false, stopped: false, raf: 0, start: 0, at: 0, paused: false, ready: false };
    live = me;
    frame(me.g, 0, d, me.c, { story: { ...storyAt(0), t: 0 } });
    const [, , buffer] = await Promise.all([window.TripHistory?.fontsReady(), loadBars(), ctx ? track(ctx) : null]);
    if (me.stopped) return;
    me.music = !!buffer && !!bars;
    me.ready = true;
    playFrom(0);
  }

  // Played from story time `from`, the song `from` into it, looping.
  function playFrom(from) {
    const me = live;
    if (!me?.ready || me.stopped) return;
    cancelAnimationFrame(me.raf);
    try { me.source?.stop(); } catch { /* done */ }
    me.source = null;
    if (me.music && trackBuffer && me.ctx) {
      me.ctx.resume?.().catch(() => {});
      const source = me.ctx.createBufferSource();
      source.buffer = trackBuffer;
      source.loop = true;
      source.connect(me.ctx.destination);
      source.start(0, (from / 1000) % trackBuffer.duration);
      me.source = source;
    }
    me.paused = false;
    me.start = performance.now() - from;
    const on = () => {
      if (me.stopped || me.paused) return;
      me.at = performance.now() - me.start;
      draw(me);
      me.raf = requestAnimationFrame(on);
    };
    me.raf = requestAnimationFrame(on);
  }

  // The story's page at `me.at`, in words to you.
  function draw(me) {
    const st = storyAt(me.at);
    frame(me.g, st.v, me.d, me.c, { music: me.music, story: { ...st, t: me.at } });
  }

  // Held: it stops where it is, the song too.
  function pause() {
    const me = live;
    if (!me?.ready || me.paused) return;
    me.paused = true;
    cancelAnimationFrame(me.raf);
    me.at = performance.now() - me.start;
    try { me.source?.stop(); } catch { /* done */ }
    me.source = null;
    draw(me);
  }
  const resume = () => live?.paused && playFrom(live.at);

  // A tap: the next page (`by` 1), or back (-1) to the start of this one, or the one before if
  // this one's only just begun.
  function skip(by) {
    const me = live;
    if (!me?.ready) return;
    const now = me.paused ? me.at : performance.now() - me.start;
    const i = storyAt(now).i;
    if (by > 0) {
      if (i < SCENES.length - 1) playFrom(STORY_STARTS[i + 1]);
      return;
    }
    playFrom(STORY_STARTS[i > 0 && now - STORY_STARTS[i] < 1000 ? i - 1 : i]);
  }

  // Where the story is now, in story time; and the moment of the video that is.
  const storyNow = () => (!live ? STORY_STARTS[SCENES.length - 1] : live.paused || !live.ready ? live.at : performance.now() - live.start);
  const nowAt = () => storyAt(storyNow()).v;

  // Save as video, on its own: the video recorded from a canvas unseen, in the words of the one
  // sharing it, with the song from SONG_START_MS, as it plays in real time; the story on screen
  // carries on meanwhile. Resolves with the file.
  async function make(d, onProgress) {
    const c = live?.c || look();
    await Promise.all([window.TripHistory?.fontsReady(), loadBars()]);
    const recCanvas = document.createElement('canvas');
    recCanvas.width = W;
    recCanvas.height = H;
    const rg = recCanvas.getContext('2d');
    const shared = words(true);
    const stream = recCanvas.captureStream(FPS);
    let ctx = null;
    let recorded = null;
    let dest = null;
    try {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      const buffer = await track(ctx);
      if (buffer) {
        dest = ctx.createMediaStreamDestination();
        recorded = ctx.createBufferSource();
        recorded.buffer = buffer;
        recorded.connect(dest);
        dest.stream.getAudioTracks().forEach((tr) => stream.addTrack(tr));
      }
    } catch { /* silent */ }
    const music = !!recorded && !!bars;
    const type = mimeType();
    const recorder = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 8e6 });
    const chunks = [];
    recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    const done = new Promise((resolve) => { recorder.onstop = resolve; });
    frame(rg, 0, d, c, { music, words: shared });
    recorder.start(250);
    recorded?.start(0, Math.min(SONG_START_MS / 1000, recorded.buffer.duration));
    const start = performance.now();
    const me = making;
    let raf = 0;
    await new Promise((resolve) => {
      const step = () => {
        const ms = performance.now() - start;
        frame(rg, Math.min(ms, DURATION_MS - 1), d, c, { music, words: shared });
        onProgress?.(clamp(ms / DURATION_MS));
        if (ms >= DURATION_MS || me?.cancelled) return resolve();
        raf = requestAnimationFrame(step);
      };
      raf = requestAnimationFrame(step);
    });
    cancelAnimationFrame(raf);
    recorder.stop();
    try { recorded?.stop(); recorded?.disconnect(dest); } catch { /* not started */ }
    await done;
    stream.getTracks().forEach((tr) => tr.stop());
    ctx?.close().catch(() => {});
    const mp4 = type.startsWith('video/mp4');
    return new File(chunks, `sgbus-${d.year}.${mp4 ? 'mp4' : 'webm'}`, { type: mp4 ? 'video/mp4' : 'video/webm' });
  }

  // ---------- the window ----------

  let file = null;

  // What's under the story: Share this page and Save as video; while the video's made, how far
  // it's got; then Share video and Save video.
  function show(state, p = 0) {
    $('recapStatus').textContent = state === 'making'
      ? I18n.t('recap.making', 'Making your video… {p}%', { p: Math.round(p * 100) })
      : state === 'ready' ? I18n.t('recap.ready', 'Your video is ready.')
        : state === 'failed' ? I18n.t('recap.failed', "Couldn't make the video. Please try again.") : '';
    $('recapMake').hidden = !can() || state === 'making' || state === 'ready';
    $('recapShare').hidden = state !== 'ready';
    $('recapSave').hidden = state !== 'ready';
  }

  async function run(y) {
    if (making || !can()) return;
    const d = live?.d || data(window.TripHistory?.list() || [], y);
    file = null;
    making = { cancelled: false };
    const mine = making;
    show('making', 0);
    try {
      const made = await make(d, (p) => mine === making && show('making', p));
      if (mine !== making || mine.cancelled) return;
      file = made;
      show('ready');
    } catch {
      if (mine === making) show('failed');
    } finally {
      if (mine === making) making = null;
    }
  }

  function open(y) {
    const yr = y || year(window.TripHistory?.list() || []);
    if (!yr) return;
    $('recapTitle').textContent = I18n.t('recap.storyTitle', 'Your {year} story', { year: yr });
    $('recapModal').dataset.year = String(yr);
    if (making) making.cancelled = true;
    making = null;
    file = null;
    window.openModal('recapModal');
    show('story');
    startStory(data(window.TripHistory?.list() || [], yr));
  }

  // The video: shared, or saved with `save`.
  const share = (save) => file && send(file, $('recapModal').dataset.year, save);

  // The page showing (`ms`, or where the story is), as a picture, all of it shown and still, in the
  // words of the one sharing it, as Spotify Wrapped's cards are shared.
  async function sharePage(ms) {
    const at = typeof ms === 'number' ? ms : nowAt();
    pause();
    const y = Number($('recapModal').dataset.year);
    const d = live?.d || data(window.TripHistory?.list() || [], y);
    const cv = document.createElement('canvas');
    cv.width = W;
    cv.height = H;
    await window.TripHistory?.fontsReady();
    frame(cv.getContext('2d'), stillAt(at), d, live?.c || look(), { still: true, words: words(true) });
    const blob = await new Promise((resolve) => cv.toBlob(resolve, 'image/png'));
    if (blob) await send(new File([blob], `sgbus-${y}.png`, { type: 'image/png' }), y, false);
  }

  async function send(file, y, save) {
    if (!save && navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: I18n.t('recap.title', 'Your {year} in a video', { year: y }), text: I18n.t('recap.shareText', 'My {year} on SG Bus Timings: sgbus.uwuapps.org', { year: y }) });
        return;
      } catch (err) {
        if (err?.name === 'AbortError') return;
      }
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(file);
    a.download = file.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  }

  // ---------- the window each December ----------

  let offeredNow = false;
  const nudgeYear = () => {
    const now = Date.now();
    // December: the year's story, offered once a year, every year (4 December 2026).
    if (sgDate(now).getUTCMonth() < FROM_MONTH) return null;
    const y = yearOf(now);
    const trips = window.TripHistory?.list() || [];
    return trips.filter((x) => yearOf(x.startedAt) === y).length >= NUDGE_MIN_TRIPS ? y : null;
  };
  const due = () => {
    const y = nudgeYear();
    return !!y && get(KEY) !== String(y) && !!window.MainScreen?.shows('trips');
  };

  function quiet() {
    // Nor over setup's pages, Set up the app again's included, once the first run's done.
    if (get('sgbus_first_run') === 'ask' || window.Setup?.active()) return false;
    if (window.Trip?.active() || window.LiveMap?.isOpen()) return false;
    if (document.body.classList.contains('touring') || document.body.classList.contains('modal-open')) return false;
    if (window.EventColours?.offeredNow() || window.ShareTip?.offeredNow()) return false;
    return document.visibilityState === 'visible';
  }

  function offer() {
    if (!quiet()) return false;
    const y = nudgeYear();
    offeredNow = true;
    put(KEY, String(y));
    $('recapNudgeTitle').textContent = I18n.t('recap.storyTitle', 'Your {year} story', { year: y });
    window.openModal('recapNudgeModal');
    return true;
  }

  function init() {
    if (!$('recapModal')) return;
    $('recapShare').addEventListener('click', () => share(false));
    $('recapSave').addEventListener('click', () => share(true));
    $('recapSharePage').addEventListener('click', () => sharePage());
    // The story: tap its right for the next scene, its left for the one before; hold to pause.
    const cv = $('recapCanvas');
    let held = null;
    let wasHeld = false;
    cv.addEventListener('pointerdown', () => {
      wasHeld = false;
      clearTimeout(held);
      held = setTimeout(() => { wasHeld = true; pause(); }, 300);
    });
    const letGo = () => {
      clearTimeout(held);
      if (wasHeld) resume();
    };
    cv.addEventListener('pointerup', letGo);
    cv.addEventListener('pointercancel', letGo);
    cv.addEventListener('pointerleave', letGo);
    cv.addEventListener('click', (e) => {
      if (wasHeld) { wasHeld = false; return; }
      const box = cv.getBoundingClientRect();
      skip(e.clientX - box.left < box.width / 3 ? -1 : 1);
    });
    cv.addEventListener('contextmenu', (e) => e.preventDefault());
    $('recapMake').addEventListener('click', () => run(Number($('recapModal').dataset.year)));
    $('recapModal').addEventListener('modalclose', () => { if (making) making.cancelled = true; making = null; stopLive(); });
    $('recapNudgeClose').addEventListener('click', () => window.closeModal('recapNudgeModal'));
    $('recapNudgeGo').addEventListener('click', () => {
      window.closeModal('recapNudgeModal');
      window.MainScreen?.open('trips');
      setTimeout(() => open(nudgeYear()), 300);
    });
    document.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-recap]');
      if (btn) open(Number(btn.dataset.recap) || undefined);
    });
    if (!due()) return;
    setTimeout(() => {
      if (!due() || offer()) return;
      const timer = setInterval(() => {
        if (!due() || offer()) clearInterval(timer);
      }, TRY_MS);
    }, WAIT_MS);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
  window.Recap = { years, year, data, frame, sceneAt, open, can, sharePage, words, stillAt, indexAt, STARTS, storyAt, STORY_STARTS, HOLD_MS, story: storyNow, skip, pause, resume, at: nowAt, paused: () => !!live?.paused, playing: () => !!live, looping: () => !!live?.source?.loop, KEY, DURATION_MS, STEP_MS, SCENES, SONG, SONG_START_MS, W, H, offeredNow: () => offeredNow };
})();
