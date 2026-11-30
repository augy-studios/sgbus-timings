// Explorer's arrows round a stop's or station's card (js/map-card.js): one for each stop or
// station next to it, placed round the card at the way it really lies on the map, in its line's
// or bus's colour, to hop the card there (Augy, 30 November 2026).
//
//   A station   every station next to it on every line through it, from data/rail.json's links:
//               so at an interchange every line's both ways, at a branch (Tanah Merah, Promenade)
//               all three, and on a loop round it.
//   A bus stop  every different stop a bus goes to next from here, or came from, whatever the bus,
//               its buses named; or, once a bus is followed (the card's "Arrows follow"), only
//               that bus's. Shuttle routes through it too (js/campus.js).
//   A shuttle   the stops next to it on each shuttle route through it.
//   stop
//
// neighbours(pick, { follow }) answers [{ pick, lat, lng, name, colour, colours, label, way }], `way`
// 'next', 'prev' or 'both'. Where one arrow leads somewhere on more than one line or route (City
// Hall to Raffles Place on the East-West and North-South lines, Promenade to Bayfront on the Circle
// and Downtown, a stop next on two shuttle routes), `colours` has each, in the order the map's
// interchange pills have them (js/map.js, COLOUR_ORDER), and the card splits the arrow's circle on
// the pills' slant. Keep in step with flutter/lib/features/map/map_hop.dart.
// Plain script: exports go on window.
(function () {
  const LINE_COLOURS = { EW: '#009645', CG: '#009645', NS: '#d42e12', NE: '#9900aa', CC: '#fa9e0d', CE: '#fa9e0d', DT: '#005ec4', TE: '#9d5b25' };
  const LRT = '#748477';
  const BUS = '#1f9d55';
  const lineCode = (c) => String(c).toUpperCase().match(/^[A-Z]+/)?.[0] || '';
  const colourOf = (c) => LINE_COLOURS[lineCode(c).slice(0, 2)] || LRT;
  // A line's name as its riders read it: "CC" for the Circle Line, "SE"/"SW" for Sengkang's LRT.
  const lineLabel = (code) => lineCode(code);
  // The pills' order (js/map.js): green, red, purple, orange, blue, brown, then anything else.
  const ORDER = ['#009645', '#d42e12', '#9900aa', '#fa9e0d', '#005ec4', '#9d5b25', LRT];
  const rank = (c) => { const i = ORDER.indexOf(String(c).toLowerCase()); return i === -1 ? ORDER.length : i; };
  // Another colour for an arrow, kept in the pills' order.
  function addColour(n, c) {
    if (!c || n.colours.includes(c)) return;
    n.colours = [...n.colours, c].sort((a, b) => rank(a) - rank(b));
    n.colour = n.colours[0];
  }

  // ---------- stations ----------
  let rail = null;
  let railAsking = null;
  function loadRail() {
    if (rail) return Promise.resolve(rail);
    railAsking ??= fetch('/data/rail.json').then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d) => (rail = d)).catch((e) => { railAsking = null; throw e; });
    return railAsking;
  }
  const stationPick = (s) => ({ kind: 'station', name: s.name.trim(), codes: s.codes, lat: s.lat, lng: s.lng });
  function stationNeighbours(codes) {
    if (!rail) return [];
    const want = new Set(codes);
    const i = rail.stations.findIndex((s) => s.codes.some((c) => want.has(c)));
    if (i === -1) return [];
    const byStation = new Map();
    for (const line of rail.lines) {
      const at = line.stops.indexOf(i);
      if (at === -1) continue;
      for (const [a, b] of line.links) {
        if (a !== at && b !== at) continue;
        const other = line.stops[a === at ? b : a];
        const s = rail.stations[other];
        const code = line.codes[a === at ? b : a];
        const had = byStation.get(other);
        if (had) {
          // Its lines named in the order its colours are drawn: "EW · NS", green then red.
          const names = [...new Set([...had.label.split(' · '), lineLabel(code)])];
          had.label = names.sort((x, y) => rank(colourOf(x)) - rank(colourOf(y))).join(' · ');
          addColour(had, colourOf(code));
          continue;
        }
        byStation.set(other, { pick: stationPick(s), lat: s.lat, lng: s.lng, name: s.name.trim(), colour: colourOf(code), colours: [colourOf(code)], label: lineLabel(code), way: 'both' });
      }
    }
    return [...byStation.values()];
  }

  // ---------- bus stops ----------
  function stopNeighbours(code, index, follow) {
    const out = new Map(); // neighbour code -> { buses: Set, ways: Set }
    const add = (n, bus, way) => {
      if (!n || n === code) return;
      const e = out.get(n) || { buses: new Set(), ways: new Set() };
      e.buses.add(bus);
      e.ways.add(way);
      out.set(n, e);
    };
    if (window.BusNet?.isReady()) {
      const services = follow ? [follow] : BusNet.servicesAtStop(code);
      for (const svc of services) {
        for (const dir of BusNet.directions(svc)) {
          const stops = BusNet.runStops(svc, dir);
          stops.forEach((s, i) => {
            if (s !== code) return;
            add(stops[i - 1], svc, 'prev');
            add(stops[i + 1], svc, 'next');
          });
        }
      }
    }
    const list = [];
    for (const [n, e] of out) {
      const s = index?.[n];
      if (!s || s.lat == null) continue;
      const buses = [...e.buses].sort((a, b) => parseInt(a, 10) - parseInt(b, 10) || String(a).localeCompare(b));
      list.push({
        pick: { kind: 'stop', code: n }, lat: s.lat, lng: s.lng, name: s.n || n,
        colour: BUS, colours: [BUS], label: buses.length > 4 ? `${buses.slice(0, 4).join(', ')} +${buses.length - 4}` : buses.join(', '),
        way: e.ways.size > 1 ? 'both' : [...e.ways][0],
      });
    }
    return list;
  }

  // ---------- shuttle routes ----------
  function shuttleNeighbours(key, follow) {
    if (!window.Campus?.isReady()) return [];
    return Campus.neighbours(key, follow?.startsWith?.('campus:') ? follow.slice(7) : null).map((n) => ({
      pick: n.lta ? { kind: 'stop', code: n.key } : { kind: 'campus', key: n.key },
      lat: n.lat, lng: n.lng, name: n.name, colour: n.route.colour || '#7a4fd6', colours: [n.route.colour || '#7a4fd6'], label: n.route.code, way: n.way,
    }));
  }

  // Every neighbour of a pick, one arrow each: two that lead to the same place become one.
  async function neighbours(pick, { follow = null } = {}) {
    if (!pick) return [];
    let list = [];
    if (pick.kind === 'station') {
      await loadRail().catch(() => null);
      list = stationNeighbours(pick.codes || []);
    } else if (pick.kind === 'stop') {
      const index = typeof window.ensureStopsIndex === 'function' ? await window.ensureStopsIndex().catch(() => null) : null;
      if (window.BusNet && !BusNet.isReady()) await BusNet.load().catch(() => {});
      const shuttleOnly = follow?.startsWith?.('campus:');
      list = [...(shuttleOnly ? [] : stopNeighbours(pick.code, index, follow)), ...(follow && !shuttleOnly ? [] : shuttleNeighbours(pick.code, follow))];
    } else if (pick.kind === 'campus') {
      list = shuttleNeighbours(pick.key, follow);
    }
    const seen = new Map();
    for (const n of list) {
      const k = n.pick.kind === 'station' ? n.pick.codes.join('/') : n.pick.code || n.pick.key;
      const had = seen.get(k);
      if (had) {
        if (!had.label.split(', ').includes(n.label)) had.label += `, ${n.label}`;
        // A stop next on a bus and a shuttle stays the bus's green; two shuttle routes, both colours.
        if (!had.colours.includes(BUS)) for (const c of n.colours) if (c !== BUS) addColour(had, c);
        if (had.way !== n.way) had.way = 'both';
        continue;
      }
      seen.set(k, { ...n, colours: [...n.colours] });
    }
    return [...seen.values()];
  }

  // The arrow at screen angle `deg` (0 right, 90 down) nearest the way an arrow key points, within
  // 80 degrees, for the keyboard.
  function nearestTo(arrows, keyDeg) {
    let best = null;
    let bestDiff = 80;
    for (const a of arrows) {
      const d = Math.abs(((a.deg - keyDeg + 540) % 360) - 180);
      if (d < bestDiff) [best, bestDiff] = [a, d];
    }
    return best;
  }

  // Spreads arrows whose angles are closer than `gap` degrees, so none sits on another.
  function spread(degs, gap = 26) {
    const order = degs.map((d, i) => [((d % 360) + 360) % 360, i]).sort((a, b) => a[0] - b[0]);
    for (let pass = 0; pass < 4; pass++) {
      for (let k = 0; k < order.length; k++) {
        const a = order[k];
        const b = order[(k + 1) % order.length];
        if (order.length < 2) break;
        const diff = ((b[0] - a[0]) + 360) % 360;
        if (diff < gap) {
          const push = (gap - diff) / 2;
          a[0] = (a[0] - push + 360) % 360;
          b[0] = (b[0] + push) % 360;
        }
      }
    }
    const out = [];
    for (const [d, i] of order) out[i] = d;
    return out;
  }

  window.MapHop = { neighbours, nearestTo, spread, loadRail };
})();
