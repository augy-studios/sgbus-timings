// The bus and rail network the nav router rides on, as a graph: built here from the bus stops
// and routes (/api/bus-stops and /api/bus-routes) and rail.json (data/rail.json, a vendored
// sgraildata snapshot, scripts/vendor-rail.mjs), with nothing read or fetched, so the same
// code builds it on the server (api/_nav/network.js, which loads the three and keeps the
// graph) and on the phone for planning offline (js/nav-core/offline.js).
//
// Nodes are bus stops and stations. A run is one vehicle's path, a bus service's direction
// or a train's way along a line, with the minutes ridden to each node. Walks link nodes a
// short way apart: stop to stop, and stop to station measured to the nearest exit.
//
// LTA publishes no journey or train times, so every time is an estimate: buses at the
// planner's ~15 km/h, trains from straight-line distance between stations, plus a wait to
// board and the walk from an exit to the platform. Good for comparing options; OneMap's
// timetable-based router checks the best of them (see router.js).
//
// The campus shuttles ride on it too, from data/campus/ (campus.js), when they're given.
//
// An ES module, unlike the rest of js/: served as it is to the browser's nav worker
// (js/nav-worker.js) and imported by the server's functions.

import { campusRuns } from "./campus.js";

// Straight-line metres per minute.
export const WALK_M_PER_MIN = 60;
const BUS_M_PER_MIN = 250; // the bus planner's ~15 km/h, stops and bends included
// Set so Jurong East to Tanah Merah, 24 stops on the East-West Line, comes to about the 52
// minutes it takes.
const MRT_M_PER_MIN = 650; // ~39 km/h between stations, after the track's bends
const LRT_M_PER_MIN = 375; // ~22 km/h
const TRAIN_DWELL_MIN = 0.4; // stood at each station on the way
const TRACK_FACTOR = 1.1; // track is longer than the straight line between stations

// Walks between nodes, at most this far.
const STOP_WALK_M = 200;
const STATION_WALK_M = 300;
// A change at a hub - an interchange, a terminal or a station - can be between any two of
// its stops, or a stop and its station, this far apart: Tampines Int is 300 m from Tampines
// Stn/Int, and HarbourFront Int nearly 400 m from HarbourFront Stn. Walks are timed like any
// other, so a long one only wins when it's worth it. The same as HUB_WALK_M in js/network.js
// and the Telegram bot's journeys.py.
const HUB_WALK_M = 400;

// The hub a stop belongs to, from its name: what comes before "Int", "Ter" or "Stn", with
// which side of the road it's on dropped, so "Tampines Int", "Opp Tampines Stn/Int" and
// "Tampines Stn Exit D" are all "tampines", as is Tampines station. Stations that aren't rail
// stations ("Police Stn", "Caltex Stn") belong to none. Keep in step with hubOf in
// js/network.js and hub_of in the bot's journeys.py.
const HUB_RE = /^(.*?)\s*\b(?:bus\s+)?(?:int|ter|stn)\b/i;
const NOT_A_STATION_RE =
  /\b(?:police|fire|pumping|power|petrol|radio|coast\s*guard|civil\s*defence|bus|caltex|shell|esso|spc|sinopec|mobil)\s+stn\b/gi;
const SIDE_PREFIX_RE = /^(?:opp|aft|bef|bet|opposite)\s+/i;

function hubOf(node) {
  if (node.kind === "station") return node.name.trim().toLowerCase();
  const m = node.name.replace(NOT_A_STATION_RE, "").replace(SIDE_PREFIX_RE, "").trim().match(HUB_RE);
  return (m && m[1].trim().toLowerCase()) || null;
}
// From a station's exit to its platform, or back.
export const STATION_ACCESS_MIN = 2;
// A change on foot from one bus stop to another, over staying at the same stop: finding the
// stop and crossing to it, so riding on into the interchange the next bus leaves from wins
// unless walking is clearly quicker. A walk to a station has STATION_ACCESS_MIN instead. The
// same as CHANGE_WALK_MIN in js/journeys.js and the bot's journeys.py.
const CHANGE_WALK_MIN = 1;

export const LRT_LINES = new Set(["BP", "SK", "PG"]);

export function haversine(lat1, lng1, lat2, lng2) {
  const rad = (d) => (d * Math.PI) / 180;
  const dLat = rad(lat2 - lat1);
  const dLng = rad(lng2 - lng1);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 6371000 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

// Metres from a point to a node: the nearest exit for a station.
export function metresTo(node, lat, lng) {
  if (node.kind === "station" && node.exits.length) {
    let best = Infinity;
    for (const [elat, elng] of node.exits) best = Math.min(best, haversine(lat, lng, elat, elng));
    return best;
  }
  return haversine(lat, lng, node.lat, node.lng);
}

// The order each line's trains really run in. The station codes give most of it; what they
// can't show is listed here: the Changi Airport shuttle off Tanah Merah, the Circle Line, and
// the LRTs, which loop round from their hub. Each comes back as both directions. A line whose
// codes change in a new snapshot fails loudly in `railRuns` rather than routing through a
// station that isn't there.
//
// The Circle Line has run as a closed loop since its stage 6 opened: Promenade, Paya Lebar,
// HarbourFront, Keppel, Bayfront and back to Promenade. Dhoby Ghaut, Bras Basah and Esplanade
// are off it, on a shuttle to Stadium, so MacPherson to Esplanade is a change at Stadium or
// Promenade (LTA's timetable, api/_trains/: barely a train a day runs through). The loop has no
// ends, so it comes twice, cut at Promenade and at Farrer Road, across from it: any ride along
// it is within one of the two. Both have the one key, so a way rides at most one of them.
//
// Each comes back as { key, label, codes, loop }: `key` tells the services apart (riding one
// into the other is a change of train), `label` is the code a person reads, and `loop` marks
// a loop with no end to be towards (railRuns).
function railSequences(line) {
  const num = (c) => Number(c.replace(/^\D+/, ""));
  const pre = (c) => c.replace(/\d+$/, "");
  const sorted = (p) => line.codes.filter((c) => pre(c) === p).sort((a, b) => num(a) - num(b));
  const one = (key, codes, label = line.code, loop = false) => ({ key, label, codes, loop });
  switch (line.code) {
    case "EW":
      return [one("EW", sorted("EW")), one("CG", [...sorted("CG").reverse(), "EW4"], "CG")];
    case "CC": {
      // Keep in step with _railSequences in flutter/lib/data/nav_core.dart.
      const cc = sorted("CC");
      const ring = cc.filter((c) => num(c) >= 4);
      const cut = ring.indexOf("CC20");
      return [
        one("CC", [...ring, ring[0]], line.code, true),
        one("CC", [...ring.slice(cut), ...ring.slice(0, cut + 1)], line.code, true),
        one("CC1", cc.filter((c) => num(c) <= 6)),
      ];
    }
    case "BP":
      return [one("BP", [...sorted("BP"), "BP6"])];
    case "SK":
      return [one("SKE", ["STC", ...sorted("SE"), "STC"]), one("SKW", ["STC", ...sorted("SW"), "STC"])];
    case "PG":
      return [one("PGE", ["PTC", ...sorted("PE"), "PTC"]), one("PGW", ["PTC", ...sorted("PW"), "PTC"])];
    default:
      return [one(line.code, sorted(pre(line.codes[0])))];
  }
}

function railRuns(rail, nodes, stationNode) {
  const runs = [];
  for (const line of rail.lines) {
    const speed = LRT_LINES.has(line.code) ? LRT_M_PER_MIN : MRT_M_PER_MIN;
    for (const { key, label, codes: seq, loop } of railSequences(line)) {
      const ids = seq.map((code) => {
        const i = line.codes.indexOf(code);
        if (i === -1) throw new Error(`rail.json: ${line.code} has no station ${code}; update railSequences`);
        return stationNode[line.stops[i]];
      });
      for (const path of [ids, [...ids].reverse()]) {
        const cum = [0];
        for (let i = 1; i < path.length; i++) {
          const a = nodes[path[i - 1]];
          const b = nodes[path[i]];
          cum.push(cum[i - 1] + (haversine(a.lat, a.lng, b.lat, b.lng) * TRACK_FACTOR) / speed + TRAIN_DWELL_MIN);
        }
        runs.push({
          mode: "T",
          key: `T:${key}`,
          route: label,
          name: label === "CG" ? "East-West Line (Changi Airport branch)" : key === "CC1" ? "Circle Line (Dhoby Ghaut shuttle)" : line.name,
          color: line.color,
          lrt: LRT_LINES.has(line.code),
          towards: nodes[path[path.length - 1]].name,
          // A loop's far end is only where it's cut: a ride on it is towards its next station
          // (router.js, toOption), as the station signs' facilities have it (js/mrt-doors.js).
          ...(loop && { loop: true }),
          nodes: path,
          cum,
        });
      }
    }
  }
  return runs;
}

// Stops behind a checkpoint, for authorised people only: no way gets on or off at these, and
// where `through` is false, none rides through them either; a run through one is cut in two.
// Unless Restricted areas is on (`open`, getGraph).
// The same as RESTRICTED in js/network.js and the Telegram bot's restricted.py.
const CARGO_AREA = { through: false }; // Changi Airport's cargo area
const MINDEF = { through: true };
const RESTRICTED = {
  95141: CARGO_AREA, 95061: CARGO_AREA, 95051: CARGO_AREA, 95041: CARGO_AREA,
  95039: CARGO_AREA, 95049: CARGO_AREA, 95069: CARGO_AREA, 95149: CARGO_AREA,
  43721: MINDEF, 43719: MINDEF,
};

// The two hops across the Causeway, where everyone gets off to clear immigration and on again:
// Woodlands to the Johor Bahru checkpoint ("out"), and back ("in"). Each bus run lists them as
// `cross`, [index, way] for the hop to its index-th node, for router.js to add the time. The
// same as CROSSINGS in js/network.js and the Telegram bot's journeys.py.
const CROSSINGS = { "46101>46211": "out", "46219>46109": "in" };

// `open`: Settings' Restricted areas on (?restricted=1, api/nav.js), for people with a pass,
// so every stop is used as any other.
function busRuns(nodes, busNode, payload, open) {
  const runs = [];
  for (const [serviceNo, dirs] of Object.entries(payload.runs || {})) {
    const info = payload.services?.[serviceNo];
    const firstDir = info ? Object.keys(info.dirs).sort()[0] : null;
    const [origin, dest] = (firstDir && info.dirs[firstDir]) || [];
    const loopOrigin = origin && (info.loop || origin === dest) ? origin : null;
    for (const [dir, run] of Object.entries(dirs)) {
      const codes = [...run.stops];
      // A loop ends where it started, but the route list keeps one row per stop.
      if (loopOrigin && codes[0] === loopOrigin && codes[codes.length - 1] !== loopOrigin) codes.push(loopOrigin);
      // Each stop's first and last bus (see when.js), kept beside it; the loop's end, never
      // boarded at, borrows its start's. Split into the parts the public can ride.
      const parts = [[]];
      codes.forEach((c, k) => {
        const r = open ? null : RESTRICTED[c];
        if (r) {
          if (!r.through && parts[parts.length - 1].length) parts.push([]);
          return;
        }
        const id = busNode.get(c);
        if (id != null) parts[parts.length - 1].push([id, run.times?.[k] ?? run.times?.[0] ?? ""]);
      });
      // Where the bus is going, even on the part before a cut.
      const end = busNode.get(codes[codes.length - 1]);
      for (const kept of parts) {
        const path = kept.map(([id]) => id);
        const times = kept.map(([, t]) => t);
        if (path.length < 2) continue;
        const cum = [0];
        for (let i = 1; i < path.length; i++) {
          const a = nodes[path[i - 1]];
          const b = nodes[path[i]];
          cum.push(cum[i - 1] + haversine(a.lat, a.lng, b.lat, b.lng) / BUS_M_PER_MIN);
        }
        const cross = [];
        for (let i = 1; i < path.length; i++) {
          const way = CROSSINGS[`${nodes[path[i - 1]].code}>${nodes[path[i]].code}`];
          if (way) cross.push([i, way]);
        }
        runs.push({ mode: "B", key: `B:${serviceNo}`, route: serviceNo, dir: Number(dir), towards: nodes[end ?? path[path.length - 1]].name, nodes: path, cum, cross, times });
      }
    }
  }
  return runs;
}

// Grid cells of about 330 m, so everything within a walk is in the 3x3 block around a node.
const CELL_DEG = 0.003;
const cellOf = (lat, lng) => `${Math.floor(lat / CELL_DEG)},${Math.floor(lng / CELL_DEG)}`;

// `rail` is rail.json's content; `campus`, data/campus/'s files as { nus, ntu, config, shuttles }.
export function buildGraph(rail, stopsPayload, routesPayload, { open = false, campus = null } = {}) {
  const nodes = [];
  const busNode = new Map();
  for (const s of stopsPayload) {
    if (s.la == null || s.lo == null) continue;
    busNode.set(s.c, nodes.length);
    nodes.push({ kind: "stop", code: s.c, name: s.n, road: s.r || "", lat: s.la, lng: s.lo });
  }
  const stationNode = rail.stations.map((s) => {
    nodes.push({ kind: "station", code: s.codes.join("/"), codes: s.codes, name: s.name, lat: s.lat, lng: s.lng, exits: s.exits, exitNames: s.exitNames || [] });
    return nodes.length - 1;
  });

  const shuttles = campusRuns(campus, nodes, busNode, CROSSINGS);
  const runs = [...railRuns(rail, nodes, stationNode), ...busRuns(nodes, busNode, routesPayload, open), ...shuttles];
  const at = nodes.map(() => []);
  runs.forEach((run, r) => run.nodes.forEach((n, i) => at[n].push([r, i])));

  const grid = new Map();
  nodes.forEach((n, i) => {
    const key = cellOf(n.lat, n.lng);
    if (!grid.has(key)) grid.set(key, []);
    grid.get(key).push(i);
  });

  // Walks: [node, minutes, metres], from every node to those a short way off.
  const walks = nodes.map(() => []);
  // The metres between two nodes, and the walk to add if it's within `limit`.
  const walkBetween = (i, j, limit) => {
    const a = nodes[i];
    const b = nodes[j];
    if (a.kind === "station" && b.kind === "station") return null; // changes inside the network ride on
    const station = a.kind === "station" ? a : b.kind === "station" ? b : null;
    const metres = station ? metresTo(station, ...(station === a ? [b.lat, b.lng] : [a.lat, a.lng])) : haversine(a.lat, a.lng, b.lat, b.lng);
    if (metres > (limit ?? (station ? STATION_WALK_M : STOP_WALK_M))) return null;
    return [j, metres / WALK_M_PER_MIN + (station ? STATION_ACCESS_MIN : CHANGE_WALK_MIN), metres];
  };
  nodes.forEach((a, i) => {
    const cx = Math.floor(a.lat / CELL_DEG);
    const cy = Math.floor(a.lng / CELL_DEG);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        for (const j of grid.get(`${cx + dx},${cy + dy}`) || []) {
          if (j === i) continue;
          const walk = walkBetween(i, j);
          if (walk) walks[i].push(walk);
        }
      }
    }
  });

  // Across a hub, further than an ordinary walk (HUB_WALK_M). Walks only follow a ride, so
  // this lengthens changes and never the walk to the first stop or from the last.
  const hubs = new Map();
  nodes.forEach((n, i) => {
    const hub = hubOf(n);
    if (hub) (hubs.get(hub) || hubs.set(hub, []).get(hub)).push(i);
  });
  for (const members of hubs.values()) {
    for (const i of members) {
      const already = new Set(walks[i].map(([j]) => j));
      for (const j of members) {
        if (j === i || already.has(j)) continue;
        const walk = walkBetween(i, j, HUB_WALK_M);
        if (walk) walks[i].push(walk);
      }
    }
  }

  return { nodes, runs, at, walks, grid, busNode, stationNode, campusConfig: shuttles.config || null };
}

// Every node within `metres` of a point, nearest first, as [node, metres].
export function nodesNear(graph, lat, lng, metres) {
  const reach = Math.ceil(metres / 330) + 1;
  const cx = Math.floor(lat / CELL_DEG);
  const cy = Math.floor(lng / CELL_DEG);
  const found = [];
  for (let dx = -reach; dx <= reach; dx++) {
    for (let dy = -reach; dy <= reach; dy++) {
      for (const i of graph.grid.get(`${cx + dx},${cy + dy}`) || []) {
        const d = metresTo(graph.nodes[i], lat, lng);
        if (d <= metres) found.push([i, d]);
      }
    }
  }
  return found.sort((a, b) => a[1] - b[1]);
}
