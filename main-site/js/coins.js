// uwuCoins (Augy, 1 November 2026): coins for every trip taken with the Get Off Alert to the end,
// or ended by hand once off at its last ride's stop (Augy, 5 December 2026; js/trip.js,
// offLastRide), with a ride on it shown to be real (js/rides.js), and for each feat
// (js/eggs.js); spent on the
// wheel in Settings' Help and extras, where every spin wins something: an Easter egg not found
// yet, with what it unlocks, or coins.
//
// A trip ended before that earns for its rides so far, with nothing for getting there (forPart,
// Augy, 5 December 2026).
//
// A trip's coins (forTrip):
//   FINISH                        for getting there
//   + 1 for every KM_PER_COIN km ridden, up to KM_COINS_MAX
//   + PER_CHANGE for each change between rides
//   + PER_OPERATOR for each bus operator ridden with (SBS Transit, SMRT, Tower Transit, Go-Ahead)
//   + PER_OPERATOR for each train operator (SMRT Trains, SBS Transit's rail lines)
//   + PER_LINE for each MRT or LRT line
// A feat is worth Eggs.FEAT_COINS, once.
//
// The wheel: SPIN_COST a spin, and SLOTS, each as likely as the others. The egg slot gives an egg
// not found yet this round, at random (Eggs.found); once every egg's found, it's coins instead,
// and the page offers Prestige (Augy, 15 December 2026, docs/prestige-spec.md): the eggs go back
// on the wheel, a feat not done is done for you (js/eggs.js, Eggs.prestige). An egg won again,
// whose colours are already yours, gives EGG_AGAIN_COINS (Eggs.EGG_AGAIN_COINS), as why eggAgain.
// In step with the app (flutter/lib/data/rewards.dart, features/coins/coins.dart). While an
// event's colours are the wheel's to give (js/gta6.js: GTA VI's, then the IKEA shuttle's), it
// gives those first.
//
// Kept under KEY as { balance, log: [{ at, n, why, ... }] (the last LOG_MAX), spins }: this phone's,
// not synced, as the rides they're for are. The Edge Tray's coin button (#coinsBtn,
// data-tray-extra="coins") says the balance and opens the wheel.
//
// The log is History, under the wheel (renderHistory): every coin in and out and where it came
// from. why, and what comes with it:
//   trip      trip (its id), name, parts (forTrip's)   feat      feat, team?, past?
//   past      trips (how many)                         spin      a spin paid for
//   wheel     coins won on the wheel                   egg, gta6, ikea  a prize won there: n 0, egg
//   prestige  a prestige with every feat done already  eggAgain  an egg won again (its coins)
//   simulated from the console                       game      a mini game's round: game, points (js/games.js)
//
// Window.Coins = { balance(), add(n, { why }, { quiet }), tripDone(trip), tripPart(trip),
// forTrip(trip), forPart(trip), forPast(trip), tripsPaid(), spin(), open(), shown(), pops(), setShown(on), setPops(on), syncId(),
// syncList(), redeemEgg(id) }. syncId and syncList are for sync (js/sync.js), redeemEgg for the
// Telegram bot's Easter egg links (js/share.js). Trips from before uwuCoins get theirs once, by
// js/retrofit.js (forPast).
// The console's simulateCoins(n) gives coins for a look (below). Plain script: exports go on
// window.
(function () {
  const KEY = 'sgbus_coins';
  const LOG_MAX = 2000;
  const HISTORY_PAGE = 50;
  const FINISH = 5;
  const KM_PER_COIN = 2;
  const KM_COINS_MAX = 30;
  const PER_CHANGE = 3;
  const PER_OPERATOR = 4;
  const PER_LINE = 2;
  const SPIN_COST = 75;
  // Round the wheel, clockwise from the top.
  // One egg among them (Augy, 2 November 2026): an egg is one spin in eight.
  const SLOTS = [{ egg: true }, { coins: 20 }, { coins: 50 }, { coins: 30 }, { coins: 70 }, { coins: 40 }, { coins: 150 }, { coins: 60 }];
  // The egg slot once every egg's found.
  const EGG_GONE_COINS = 80;
  // A spin: SPIN_TURNS whole turns, quick to start and slowing gradually over SPIN_MS.
  const SPIN_MS = 5000;
  const SPIN_TURNS = 6;
  // The LRT loops' halves and the branches go by their line; SBS Transit runs these, SMRT the rest.
  const SAME_LINE = { CG: 'EW', CE: 'CC', SE: 'SK', SW: 'SK', PE: 'PG', PW: 'PG' };
  const SBS_LINES = ['NE', 'DT', 'SK', 'PG'];
  const $ = (id) => document.getElementById(id);
  const tr = (k, en, v) => (window.I18n ? I18n.t(k, en, v) : en);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

  function read() {
    try {
      const v = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (v && typeof v === 'object') return { balance: Math.max(0, Number(v.balance) || 0), log: Array.isArray(v.log) ? v.log : [], spins: Number(v.spins) || 0 };
    } catch { /* none yet */ }
    return { balance: 0, log: [], spins: 0 };
  }
  function write(v) {
    v.log = v.log.slice(0, LOG_MAX);
    try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* this visit only */ }
    window.dispatchEvent(new CustomEvent('coins:change', { detail: { balance: v.balance } }));
  }
  const balance = () => read().balance;

  // `quiet`: no coin floating up, for coins said another way (js/retrofit.js's window). Nor
  // with uwuCoins hidden or its pop-ups off (shown, pops): the coins still come in.
  function add(n, info = {}, { quiet = false } = {}) {
    if (!(n > 0)) return;
    const v = read();
    v.balance += n;
    v.log.unshift({ at: Date.now(), n, ...info });
    write(v);
    if (!quiet && shown() && pops()) toast(n);
  }

  // ---------- shown or hidden, and the pop-ups ----------

  // Help and extras' Show uwuCoins (SHOWN_KEY) and Coin pop-ups (POPS_KEY), "off" or not set.
  // Hidden, body.coins-hidden puts away everything marked .coinsOnly (the wheel, the Edge Tray's
  // coin and its switch, Achievements' word on coins) and the coin itself, and nothing pops up,
  // but trips and feats still earn their coins. Not synced, as the coins aren't. The first open's
  // Minimal and Standard start with the pop-ups off (js/first-run.js).
  const SHOWN_KEY = 'sgbus_coins_shown';
  const POPS_KEY = 'sgbus_coins_pops';
  const getFlag = (key) => { try { return localStorage.getItem(key) !== 'off'; } catch { return true; } };
  const setFlag = (key, on) => { try { if (on) localStorage.removeItem(key); else localStorage.setItem(key, 'off'); } catch { /* this visit only */ } };
  const shown = () => getFlag(SHOWN_KEY);
  const pops = () => getFlag(POPS_KEY);
  function setShown(on) { setFlag(SHOWN_KEY, on); applyShown(); }
  function setPops(on) { setFlag(POPS_KEY, on); applyShown(); }
  function applyShown() {
    document.body?.classList.toggle('coins-hidden', !shown());
    const mark = (b, on) => { b.classList.toggle('active', on); b.setAttribute('aria-pressed', String(on)); };
    document.querySelectorAll('[data-coins-show]').forEach((b) => mark(b, (b.dataset.coinsShow === 'on') === shown()));
    document.querySelectorAll('[data-coins-pops]').forEach((b) => mark(b, (b.dataset.coinsPops === 'on') === pops()));
    const row = $('coinsPopsSetting');
    if (row) row.hidden = !shown();
  }

  // ---------- a trip's coins ----------

  function metres([lat1, lng1], [lat2, lng2]) {
    const rad = (d) => (d * Math.PI) / 180;
    const h = Math.sin(rad(lat2 - lat1) / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lng2 - lng1) / 2) ** 2;
    return 6371000 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
  }
  const isRide = (leg) => leg && (leg.kind === 'bus' || leg.kind === 'train') && Array.isArray(leg.points) && leg.points.length >= 2;
  const lineOf = (leg) => {
    const code = String(leg.route || leg.label || '').toUpperCase().match(/^[A-Z]{2}/)?.[0] || '';
    return SAME_LINE[code] || code;
  };
  const busOperator = (leg) => {
    try { return (window.BusNet?.isReady?.() && BusNet.serviceInfo(leg.service || leg.route)?.op) || ''; } catch { return ''; }
  };

  // The coins a trip's worth, as { n, parts: { finish, km, changes, busOps, trainOps, lines } },
  // or null for one without a real ride.
  function forTrip(trip) {
    const rides = (trip?.legs || []).filter(isRide);
    if (!rides.length || !(trip.seen || []).some((s) => s?.ok)) return null;
    let m = 0;
    for (const leg of rides) for (let i = 1; i < leg.points.length; i++) m += metres(leg.points[i - 1], leg.points[i]);
    const lines = new Set(rides.filter((l) => l.kind === 'train').map(lineOf).filter(Boolean));
    const trainOps = new Set([...lines].map((l) => (SBS_LINES.includes(l) ? 'SBS' : 'SMRT')));
    const busOps = new Set(rides.filter((l) => l.kind === 'bus').map(busOperator).filter(Boolean));
    const parts = {
      finish: FINISH,
      km: Math.min(KM_COINS_MAX, Math.floor(m / 1000 / KM_PER_COIN)),
      changes: PER_CHANGE * (rides.length - 1),
      busOps: PER_OPERATOR * busOps.size,
      trainOps: PER_OPERATOR * trainOps.size,
      lines: PER_LINE * lines.size,
    };
    return { n: Object.values(parts).reduce((a, b) => a + b, 0), parts };
  }

  // A trip ended before getting there (Augy, 5 December 2026; js/trip.js): the rides so far, as
  // { n, parts } with no finish, or null for none. Each ride judged real (js/rides.js) counts in
  // full. The ride you're on, if it isn't, counts by its distance alone, to the furthest stop
  // the location saw you near on it once you were seen at its start, unless you got there
  // faster than it goes (RideCheck.soFar). In step with the app's Coins.forPart
  // (data/rewards.dart) and the bot's for_part (coins.py).
  function forPart(trip) {
    const legs = trip?.legs || [];
    const seen = trip?.seen || [];
    const rides = legs.filter((l, i) => isRide(l) && seen[i]?.ok);
    const upTo = (leg, k) => { let m = 0; for (let i = 1; i <= k; i++) m += metres(leg.points[i - 1], leg.points[i]); return m; };
    let m = rides.reduce((sum, l) => sum + upTo(l, l.points.length - 1), 0);
    const on = legs[trip?.leg];
    const s = seen[trip?.leg];
    if (isRide(on) && !s?.ok) m += upTo(on, window.RideCheck?.soFar(on, s) || 0);
    const lines = new Set(rides.filter((l) => l.kind === 'train').map(lineOf).filter(Boolean));
    const trainOps = new Set([...lines].map((l) => (SBS_LINES.includes(l) ? 'SBS' : 'SMRT')));
    const busOps = new Set(rides.filter((l) => l.kind === 'bus').map(busOperator).filter(Boolean));
    const parts = {
      km: Math.min(KM_COINS_MAX, Math.floor(m / 1000 / KM_PER_COIN)),
      changes: PER_CHANGE * Math.max(0, rides.length - 1),
      busOps: PER_OPERATOR * busOps.size,
      trainOps: PER_OPERATOR * trainOps.size,
      lines: PER_LINE * lines.size,
    };
    const n = Object.values(parts).reduce((a, b) => a + b, 0);
    return n > 0 ? { n, parts } : null;
  }

  // A trip from before uwuCoins, as Your trips keeps it (js/history.js, js/retrofit.js): the
  // same sums, from what's kept. Its rides' kilometres aren't kept, so they're from the time
  // each took at PAST_KMH, about a bus's and a train's average speed here, stops and all
  // (Augy's pick, 2 November 2026). Only the rides it got through (done) count, and only on a
  // trip that got there: { n, parts } as forTrip's, or null.
  const PAST_KMH = { bus: 19, train: 40 };
  function forPast(trip) {
    const rides = (trip?.legs || []).filter((l) => l && l.done && (l.kind === 'bus' || l.kind === 'train'));
    if (!trip?.arrived || !rides.length) return null;
    const km = rides.reduce((sum, l) => sum + ((Number(l.rideMin) || 0) / 60) * PAST_KMH[l.kind], 0);
    // A line by its code (EW), never a name's first letters.
    const known = window.RideCheck?.LINES || [];
    const lines = new Set(rides.filter((l) => l.kind === 'train').map(lineOf).filter((l) => known.includes(l)));
    const trainOps = new Set([...lines].map((l) => (SBS_LINES.includes(l) ? 'SBS' : 'SMRT')));
    const busOps = new Set(rides.filter((l) => l.kind === 'bus').map((l) => l.op || busOperator({ route: l.route })).filter(Boolean));
    const parts = {
      finish: FINISH,
      km: Math.min(KM_COINS_MAX, Math.floor(km / KM_PER_COIN)),
      changes: PER_CHANGE * (rides.length - 1),
      busOps: PER_OPERATOR * busOps.size,
      trainOps: PER_OPERATOR * trainOps.size,
      lines: PER_LINE * lines.size,
    };
    return { n: Object.values(parts).reduce((a, b) => a + b, 0), parts };
  }

  // The trips already given their coins, by the log (which keeps only its last LOG_MAX).
  const tripsPaid = () => new Set(read().log.map((e) => e.trip).filter(Boolean));

  // A trip arrived at, or ended once off at its last stop (js/trip.js): its coins, once.
  function tripDone(trip) {
    if (!trip?.tripId || read().log.some((e) => e.trip === trip.tripId)) return;
    const got = forTrip(trip);
    if (got) add(got.n, { why: 'trip', trip: trip.tripId, ...(trip.title && { name: trip.title }), parts: got.parts });
  }

  // A trip ended before getting there (js/trip.js): its rides so far (forPart), once. Kept as
  // `early`, and History shows it with no coins for getting there.
  function tripPart(trip) {
    if (!trip?.tripId || read().log.some((e) => e.trip === trip.tripId)) return;
    const got = forPart(trip);
    if (got) add(got.n, { why: 'trip', trip: trip.tripId, ...(trip.title && { name: trip.title }), parts: got.parts, early: true });
  }

  // ---------- the wheel ----------

  // The eggs not found this round (Eggs.list): after a prestige, all nine again.
  const eggsLeft = () => (window.Eggs ? Eggs.all.filter((id) => !Eggs.list().includes(id)) : []);
  // The event whose colours the egg slice gives now, or null.
  const eventDue = () => window.EventColours?.due() || null;
  const slotNow = (s) => (s.egg && !eggsLeft().length && !eventDue() ? { coins: EGG_GONE_COINS } : s);
  // What each event's colours are called when won, and its line under the wheel.
  const eventWords = (id) => ({
    gta6: { won: tr('coins.wonGta6', 'GTA VI’s colours!'), log: tr('coins.log.gta6', 'Won on the wheel: GTA VI’s colours'), due: tr('coins.gta6Due', 'The egg slice wins GTA VI’s colours first.') },
    ikea: { won: tr('coins.wonIkea', 'The IKEA shuttle’s colours!'), log: tr('coins.log.ikea', 'Won on the wheel: the IKEA shuttle’s colours'), due: tr('coins.ikeaDue', 'The egg slice wins the IKEA shuttle’s colours first.') },
  })[id];

  let spinning = false;
  let turned = 0;
  // A spin's winnings, kept off the balance shown until the wheel stops on them (doSpin), so the
  // count doesn't give the prize away while it turns.
  let holding = false;
  let held = 0;

  // A prize that isn't coins, for History: nothing in or out, but it's what the spin bought.
  function prize(info) {
    const v = read();
    v.log.unshift({ at: Date.now(), n: 0, ...info });
    write(v);
  }

  // A spin: the coins taken, a slot picked, and what it won given. Returns { slot, egg, got } or
  // null without enough coins.
  function spin() {
    const v = read();
    if (v.balance < SPIN_COST || spinning) return null;
    v.balance -= SPIN_COST;
    v.spins += 1;
    v.log.unshift({ at: Date.now(), n: -SPIN_COST, why: 'spin' });
    write(v);
    const index = Math.floor(Math.random() * SLOTS.length);
    const slot = slotNow(SLOTS[index]);
    let egg = null;
    let got = null;
    const ev = slot.egg && eventDue();
    if (ev) {
      ev.claim('wheel');
      prize({ why: ev.ID });
      return { index, slot, event: ev.ID, gta6: ev.ID === 'gta6', egg, got };
    }
    if (slot.egg) {
      const left = eggsLeft();
      egg = left[Math.floor(Math.random() * left.length)];
      got = Eggs.found(egg);
      eggPrize(egg, got);
    } else {
      const w = read();
      if (holding) held = slot.coins;
      w.balance += slot.coins;
      w.log.unshift({ at: Date.now(), n: slot.coins, why: 'wheel' });
      write(w);
    }
    return { index, slot, egg, got };
  }

  // An egg won: its entry in History, or for one already ever found (a prestige's second round) the
  // coins that come instead, as eggAgain.
  function eggPrize(egg, got) {
    if (got?.again) {
      if (holding) held = Eggs.EGG_AGAIN_COINS;
      add(Eggs.EGG_AGAIN_COINS, { why: 'eggAgain', egg }, { quiet: true });
    } else prize({ why: 'egg', egg });
  }

  // The wheel as an SVG: a slice a slot, an egg or the coins it gives.
  function wheelSvg() {
    const n = SLOTS.length;
    const r = 100;
    const pt = (a, d) => [r + d * Math.sin(a), r - d * Math.cos(a)];
    return `<svg viewBox="0 0 200 200" class="coinWheelSvg" aria-hidden="true">${SLOTS.map((s0, i) => {
      const s = slotNow(s0);
      const a0 = (i / n) * 2 * Math.PI - Math.PI / n;
      const a1 = ((i + 1) / n) * 2 * Math.PI - Math.PI / n;
      const [x0, y0] = pt(a0, r);
      const [x1, y1] = pt(a1, r);
      const [tx, ty] = pt((i / n) * 2 * Math.PI, r * 0.66);
      const label = s.egg ? (eventDue() ? '🎨' : '🥚') : String(s.coins);
      return `<path d="M${r},${r} L${x0.toFixed(2)},${y0.toFixed(2)} A${r},${r} 0 0 1 ${x1.toFixed(2)},${y1.toFixed(2)} Z" class="coinSlice ${s.egg ? 'egg' : i % 2 ? 'odd' : 'even'}"/>` +
        `<text x="${tx.toFixed(2)}" y="${ty.toFixed(2)}" transform="rotate(${(i * 360) / n} ${tx.toFixed(2)} ${ty.toFixed(2)})" class="coinSliceText">${label}</text>`;
    }).join('')}<circle cx="100" cy="100" r="16" class="coinHub"/></svg>`;
  }

  function render() {
    const v = read();
    showBalance(v.balance - held);
    const box = $('coinsBox');
    if (!box) return;
    if (!spinning) $('coinWheel').innerHTML = wheelSvg();
    const btn = $('coinSpin');
    btn.disabled = spinning || v.balance < SPIN_COST;
    btn.querySelector('.lbl').textContent = tr('coins.spin', 'Spin for {n}', { n: SPIN_COST });
    $('coinNeed').hidden = v.balance >= SPIN_COST || spinning;
    $('coinNeed').textContent = tr('coins.need', '{n} more uwuCoins for a spin.', { n: SPIN_COST - v.balance });
    const feats = window.Eggs?.feats() || [];
    const eggs = window.Eggs?.list() || [];
    const due = eventDue();
    const lvl = window.Eggs?.level() || 0;
    // Prestige, once all nine are found this round (Eggs.canPrestige).
    const canPrestige = !!window.Eggs?.canPrestige();
    $('coinPrestigeBtn').hidden = !canPrestige;
    $('coinPrestigeNote').hidden = !canPrestige;
    if (canPrestige) {
      $('coinPrestigeNote').textContent = tr('coins.prestigeNote', 'All nine found. Prestige to put them back on the wheel: you keep their colours, and a feat you haven’t done is done for you.');
      $('coinPrestigeBtn').querySelector('.lbl').textContent = tr('coins.prestige', 'Prestige');
    }
    $('coinGta6').hidden = !due;
    if (due) $('coinGta6').textContent = eventWords(due.ID).due;
    $('coinFeats').textContent = [
      lvl > 0 && `★ ${tr('coins.prestigeLevel', 'Prestige {n}', { n: lvl })}`,
      tr('eggs.featCount', '{n} of {all} feats done', { n: feats.length, all: window.Eggs?.all.length || 6 }),
      tr('eggs.count', '{n} of {all} Easter eggs found', { n: eggs.length, all: window.Eggs?.all.length || 6 }),
      window.EventColours && tr('eggs.eventCount', '{n} of {all} event colours found', { n: EventColours.found().length, all: EventColours.all.length }),
    ].filter(Boolean).join(' · ');
    // The egg slice's coins, once there's no egg or colours left for it to give (slotNow). In step
    // with features/coins/coins.dart.
    const gone = !!window.Eggs && !eggsLeft().length && !due;
    $('coinEggGone').hidden = !gone;
    if (gone) $('coinEggGone').textContent = tr('coins.eggGone', 'You’ve found every Easter egg, so the wheel has none left. Its egg slice gives {n} uwuCoins instead.', { n: EGG_GONE_COINS });
    renderHistory();
  }

  // ---------- History ----------

  // Where a trip's name is, if the log hasn't one: Your trips (js/history.js), while it's there.
  function tripName(e) {
    if (e.name) return e.name;
    try {
      const t = JSON.parse(localStorage.getItem('sgbus_trips') || '[]').find((x) => x.id === e.trip);
      return t?.title || t?.to?.label || '';
    } catch { return ''; }
  }

  function partsWords(parts) {
    const part = {
      finish: (n) => tr('coins.part.finish', '{n} for getting there', { n }),
      km: (n) => tr('coins.part.km', '{n} for the distance', { n }),
      changes: (n) => tr('coins.part.changes', '{n} for changes', { n }),
      busOps: (n) => tr('coins.part.busOps', '{n} for bus operators', { n }),
      trainOps: (n) => tr('coins.part.trainOps', '{n} for train operators', { n }),
      lines: (n) => tr('coins.part.lines', '{n} for lines', { n }),
    };
    return Object.entries(parts || {}).filter(([k, n]) => part[k] && n > 0).map(([k, n]) => part[k](n)).join(' · ');
  }

  // What an entry of the log was, and a line more on where it came from.
  function entryWords(e) {
    switch (e.why) {
      case 'trip': {
        const name = tripName(e);
        // A trip ended part-way (tripPart) says so first.
        const more = [e.early && tr('coins.log.early', 'Ended before getting there'), partsWords(e.parts)].filter(Boolean).join(' · ');
        return { what: name ? tr('coins.log.trip', 'Trip: {name}', { name }) : tr('coins.log.aTrip', 'A trip'), more };
      }
      case 'feat':
        return {
          what: tr('coins.log.feat', 'Feat: {name}', { name: window.Eggs?.name(e.feat) || e.feat }),
          more: e.team ? tr('achievements.withTeam', 'Done with your team run, {team}', { team: e.team }) : e.past ? tr('coins.log.pastTrip', 'From a trip before uwuCoins') : '',
        };
      case 'past':
        return { what: tr('coins.log.past', 'Trips from before uwuCoins'), more: e.trips ? tr('coins.log.pastN', '{n} trips', { n: e.trips }) : '' };
      case 'spin': return { what: tr('coins.log.spin', 'A spin of the wheel'), more: '' };
      case 'wheel': return { what: tr('coins.log.wheel', 'Won on the wheel'), more: '' };
      case 'egg': return { what: tr('coins.log.egg', 'Won on the wheel: {name}', { name: window.Eggs?.name(e.egg) || e.egg }), more: tr('coins.log.eggNote', 'An Easter egg') };
      case 'gta6': case 'ikea': return { what: eventWords(e.why).log, more: '' };
      case 'simulated': return { what: tr('coins.log.simulated', 'Added from the console'), more: '' };
      case 'sync': return { what: tr('coins.log.sync', 'Added by sync'), more: '' };
      case 'prestige': return { what: tr('coins.log.prestige', 'Prestige'), more: '' };
      case 'eggAgain': return { what: tr('coins.log.eggAgain', 'An Easter egg found again'), more: window.Eggs?.name(e.egg) || '' };
      case 'egglink': return { what: tr('coins.log.eggLink', 'From an Easter egg link'), more: '' };
      // A round of a mini game (js/games.js).
      case 'game': {
        const g = window.MiniGames?.list.find((x) => x.id === e.game);
        return { what: tr('coins.log.game', 'Mini game: {name}, {points} points', { name: g ? g.name() : e.game, points: Number(e.points || 0).toLocaleString() }), more: '' };
      }
      default: return { what: tr('coins.log.other', 'uwuCoins'), more: '' };
    }
  }

  let historyFilter = 'all';
  let historyShown = HISTORY_PAGE;
  const SG = 'Asia/Singapore';
  const locale = () => (window.I18n?.lang?.() === 'zh-SG' ? 'zh-SG' : window.I18n?.lang?.() === 'en' ? 'en-SG' : window.I18n?.lang?.() || 'en-SG');

  // Newest first, by the day in Singapore. Not while a spin's going: it'd give the prize away.
  function renderHistory() {
    const box = $('coinHistory');
    if (!box?.open || spinning || holding) return;
    const log = read().log.filter((e) => e && typeof e.n === 'number');
    const earned = log.reduce((sum, e) => sum + Math.max(0, e.n), 0);
    const spent = log.reduce((sum, e) => sum + Math.max(0, -e.n), 0);
    $('coinTotals').textContent = tr('coins.history.totals', 'Earned {earned} · Spent {spent}', { earned, spent });
    box.querySelectorAll('[data-coin-filter]').forEach((b) => {
      const on = b.dataset.coinFilter === historyFilter;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', String(on));
    });
    const wanted = log.filter((e) => (historyFilter === 'earned' ? e.n >= 0 : historyFilter === 'spent' ? e.n < 0 : true));
    const day = new Intl.DateTimeFormat(locale(), { timeZone: SG, weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
    const time = new Intl.DateTimeFormat('en-GB', { timeZone: SG, hour: '2-digit', minute: '2-digit' });
    let last = '';
    let html = '';
    for (const e of wanted.slice(0, historyShown)) {
      const on = day.format(e.at);
      if (on !== last) {
        html += `<p class="coinDay">${esc(on)}</p>`;
        last = on;
      }
      const { what, more } = entryWords(e);
      const amount = e.n > 0 ? `+${e.n}` : e.n < 0 ? `−${-e.n}` : eventWords(e.why) ? '🎨' : '🥚';
      html += `<div class="coinRow"><div class="coinRowWhat"><strong>${esc(what)}</strong>${more ? `<span>${esc(more)}</span>` : ''}</div>` +
        `<div class="coinRowSide"><strong class="${e.n > 0 ? 'coinIn' : e.n < 0 ? 'coinOut' : ''}">${esc(amount)}</strong><span>${esc(time.format(e.at))}</span></div></div>`;
    }
    $('coinLog').innerHTML = html || `<p class="mode-note">${esc(tr('coins.history.none', 'Nothing yet. A trip taken with the Get Off Alert to the end earns your first uwuCoins.'))}</p>`;
    $('coinMore').hidden = wanted.length <= historyShown;
  }

  // The balance, in the Edge Tray's coin and above the wheel: counting up to `n` when coins come
  // in, quick at first and slowing as it reaches it; straight to `n` when they go out (a spin
  // paid for), and as the page opens.
  const COUNT_MS = 1000;
  function showBalance(n) {
    const still = !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    for (const el of document.querySelectorAll('[data-coins-balance]')) {
      const first = el.dataset.shown == null;
      const from = Number(el.textContent) || 0;
      if (el.dataset.shown === String(n)) continue;
      el.dataset.shown = String(n);
      cancelAnimationFrame(Number(el.dataset.raf) || 0);
      if (first || still || n <= from) {
        el.textContent = String(n);
        el.classList.remove('coinsCounting');
        continue;
      }
      const start = performance.now();
      el.classList.add('coinsCounting');
      const step = (now) => {
        const t = Math.min(1, (now - start) / COUNT_MS);
        el.textContent = String(Math.round(from + (n - from) * (1 - (1 - t) ** 3)));
        if (t < 1) el.dataset.raf = String(requestAnimationFrame(step));
        else el.classList.remove('coinsCounting');
      };
      el.dataset.raf = String(requestAnimationFrame(step));
    }
  }

  function result(r) {
    const out = $('coinResult');
    out.hidden = false;
    if (r.event) {
      out.innerHTML = `<strong>${esc(eventWords(r.event).won)}</strong> ${esc(tr('coins.wonGta6More', 'They’re yours to keep. Pick them in Theme.'))}`;
      window.Confetti?.burst?.();
    } else if (r.slot.egg) {
      out.innerHTML = `<strong>${esc(tr('coins.wonEgg', 'An Easter egg: {name}!', { name: Eggs.name(r.egg) }))}</strong> ${esc(Eggs.prizeText(r.egg, r.got))}`;
      window.Confetti?.burst?.();
    } else {
      out.innerHTML = `<strong>${esc(tr('coins.wonCoins', '{n} uwuCoins!', { n: r.slot.coins }))}</strong>`;
    }
  }

  // Prestige's button: asks first, then does it (Eggs.prestige) and says what it did in the
  // wheel's result line.
  function doPrestige() {
    if (!window.Eggs?.canPrestige()) return;
    // Every feat done: no feat to grant, the coins instead (Eggs.prestige). In step with the app's
    // coins.dart.
    const allDone = Eggs.feats().length >= Eggs.all.length;
    const text = allDone
      ? tr('coins.prestigeAskAllDone', 'You’ll lose all 9 eggs but you get to keep their colours, so you get to earn the eggs again. Every feat’s done already, so you’ll get {coins} uwuCoins instead.', { coins: Eggs.FEAT_COINS })
      : tr('coins.prestigeAskText', 'You’ll lose all 9 eggs but you get to keep their colours, so you get to earn the eggs again. You’ll be granted completion on 1 random feat.');
    if (!confirm(`${tr('coins.prestigeAsk', 'Confirm prestige?')}\n\n${text}`)) return;
    const r = Eggs.prestige();
    if (!r) return;
    const out = $('coinResult');
    out.hidden = false;
    out.textContent = r.feat
      ? tr('coins.prestigeDone', 'Prestige {n}! {feat} is done for you.', { n: r.level, feat: Eggs.name(r.feat) })
      : tr('coins.prestigeAllDone', 'Prestige {n}! Every feat’s done already, so here’s {coins} uwuCoins.', { n: r.level, coins: r.coins });
    window.Confetti?.burst?.();
    render();
  }

  function doSpin() {
    holding = true;
    const r = spin();
    holding = false;
    if (!r) { held = 0; return; }
    spinning = true;
    $('coinResult').hidden = true;
    render();
    // spin()'s coins:change has just put a new wheel in (render, before `spinning`), drawn at no
    // angle yet: it's set where the last spin stopped and that's drawn (the layout read) before
    // the spin's transition starts, or the browser has no angle to turn from and it jumps
    // straight to the end.
    const svg = $('coinWheel').querySelector('svg');
    const still = !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    svg.style.transition = 'none';
    svg.style.transform = `rotate(${turned}deg)`;
    svg.getBoundingClientRect();
    // A few turns, then slot `index` under the pointer at the top, somewhere inside it rather
    // than dead on its middle, as a real wheel stops.
    const slice = 360 / SLOTS.length;
    const at = r.index * slice + (Math.random() - 0.5) * slice * 0.7;
    turned += (still ? 0 : SPIN_TURNS * 360) + ((((-turned - at) % 360) + 360) % 360);
    svg.style.transition = still ? 'none' : `transform ${SPIN_MS}ms cubic-bezier(0.2, 0.7, 0.1, 1)`;
    svg.style.transform = `rotate(${turned}deg)`;
    setTimeout(() => {
      spinning = false;
      held = 0;
      result(r);
      render();
      $('coinWheel').querySelector('svg').style.transform = `rotate(${turned}deg)`;
    }, still ? 50 : SPIN_MS + 100);
  }

  // A chip that floats up from the bottom for a moment: coins in.
  function toast(n) {
    const el = document.createElement('div');
    el.className = 'coinToast';
    el.setAttribute('role', 'status');
    el.innerHTML = `<span data-icon="coin"></span> ${esc(tr('coins.toast', '+{n} uwuCoins', { n }))}`;
    document.body.appendChild(el);
    window.hydrateIcons?.(el);
    setTimeout(() => el.remove(), 3200);
  }

  // Settings, Help and extras, at the wheel.
  function open() {
    if (typeof window.openSettings !== 'function') return;
    window.openSettings('help');
    render();
    setTimeout(() => $('coinsBox')?.scrollIntoView({ block: 'start', behavior: 'smooth' }), 150);
  }

  function init() {
    $('coinSpin')?.addEventListener('click', doSpin);
    $('coinPrestigeBtn')?.addEventListener('click', doPrestige);
    // Achievements, Settings' group of their own (js/eggs.js).
    $('coinAchievements')?.addEventListener('click', () => window.openSettingsGroup?.('achievements'));
    $('coinsBtn')?.addEventListener('click', open);
    $('coinHistory')?.addEventListener('toggle', renderHistory);
    $('coinHistory')?.addEventListener('click', (e) => {
      const b = e.target.closest('[data-coin-filter]');
      if (!b) return;
      historyFilter = b.dataset.coinFilter;
      historyShown = HISTORY_PAGE;
      renderHistory();
    });
    $('coinMore')?.addEventListener('click', () => {
      historyShown += HISTORY_PAGE;
      renderHistory();
    });
    document.querySelectorAll('[data-coins-show]').forEach((b) => b.addEventListener('click', () => setShown(b.dataset.coinsShow === 'on')));
    document.querySelectorAll('[data-coins-pops]').forEach((b) => b.addEventListener('click', () => setPops(b.dataset.coinsPops === 'on')));
    applyShown();
    for (const ev of ['coins:change', 'eggs:found', 'eggs:feat', 'eggs:prestige', 'eggs:synced', 'eventcolours:change']) window.addEventListener(ev, () => { if (!spinning) render(); });
    render();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();

  // In the browser's console (or chrome://inspect's, for the Android app), for a look at the
  // wheel without the trips:
  //   simulateCoins(500)            500 more, with the coin that floats up; a minus takes away
  //   simulateCoins('set', 1000)    exactly that many
  //   simulateCoins()               how many there are; 'help' says the rest
  // Kept in the log as why: 'simulated'. This browser's own storage and nothing else.
  const COIN_HELP = "simulateCoins(n) gives n uwuCoins, simulateCoins(-n) takes n away, simulateCoins('set', n) makes it exactly n, simulateCoins() says how many there are, simulateCoins('help') shows this.";
  window.simulateCoins = (n, to) => {
    const v = read();
    if (n === undefined) return `${v.balance} uwuCoins. ${COIN_HELP}`;
    const want = n === 'set' ? Number(to) : v.balance + Number(n);
    if ((n !== 'set' && typeof n !== 'number') || !Number.isFinite(want)) return COIN_HELP;
    const next = Math.max(0, Math.round(want));
    const diff = next - v.balance;
    if (diff > 0) add(diff, { why: 'simulated' });
    else if (diff < 0) {
      v.balance = next;
      v.log.unshift({ at: Date.now(), n: diff, why: 'simulated' });
      write(v);
    }
    if (!spinning) render();
    return `${next} uwuCoins`;
  };

  // ---------- sync, and Easter egg links ----------

  // This device's own id for sync (js/sync.js, kind coins), so it never takes its own balance.
  const ID_KEY = 'sgbus_coins_id';
  function syncId() {
    let id = null;
    try { id = localStorage.getItem(ID_KEY); } catch { /* new each visit */ }
    if (!id) {
      id = `w-${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`;
      try { localStorage.setItem(ID_KEY, id); } catch { /* new each visit */ }
    }
    return id;
  }
  const syncList = () => (balance() > 0 ? [{ id: syncId(), balance: balance() }] : []);

  // An Easter egg link from the Telegram bot's wheel (/egg/<id>, api/share.js kind egg), opened
  // here: used up on the server, once for everyone, then this device gets the egg slot's prize,
  // as a spin would give it (slotNow): an event's colours while they're due, else an egg not found
  // yet, else EGG_GONE_COINS. Shown in the wheel's result.
  async function redeemEgg(id) {
    const r = await fetch('/api/share', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'redeem', id }) });
    const body = await r.json().catch(() => ({}));
    if (!r.ok) return { error: body.error || tr('coins.egg.gone', 'This Easter egg link has been used, or doesn’t exist.') };
    let out;
    const ev = eventDue();
    if (ev) {
      ev.claim('egglink');
      prize({ why: ev.ID });
      out = { event: ev.ID, gta6: ev.ID === 'gta6', slot: { egg: true } };
    } else if (eggsLeft().length) {
      const left = eggsLeft();
      const egg = left[Math.floor(Math.random() * left.length)];
      const got = Eggs.found(egg);
      eggPrize(egg, got);
      out = { egg, got, slot: { egg: true } };
    } else {
      add(EGG_GONE_COINS, { why: 'egglink' }, { quiet: true });
      out = { slot: { coins: EGG_GONE_COINS } };
    }
    open();
    setTimeout(() => result(out), 300);
    return out;
  }

  window.Coins = { balance, add, tripDone, tripPart, forTrip, forPart, forPast, tripsPaid, spin, open, shown, pops, setShown, setPops, entryWords, syncId, syncList, redeemEgg, SPIN_COST };
})();
