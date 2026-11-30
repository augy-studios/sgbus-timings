// Crowd levels at stations (api/_crowd/lta.js) and where the Circle Line's loop changes to the
// Dhoby Ghaut shuttle by them (main-site/js/nav-core/crowd.js): LTA's readings and forecast made
// compact, a stale line's left out, and the change at the least crowded of Stadium, Nicoll
// Highway and Promenade, in the order you reach them. Nothing fetched.
//
//   node scripts/crowd-test.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { normaliseNow, normaliseForecast, lineOf } from "../main-site/api/_crowd/lta.js";
import { pickChange, shuttleChange } from "../main-site/js/nav-core/crowd.js";
import { buildGraph } from "../main-site/js/nav-core/network.js";
import { plan } from "../main-site/js/nav-core/router.js";

let passed = 0;
const test = (name, fn) => { fn(); passed++; console.log(`ok - ${name}`); };

const at = (t) => `2026-11-29T${t}:00+08:00`;
const reading = (Station, CrowdLevel, start = "16:50", end = "17:00") => ({ Station, StartTime: at(start), EndTime: at(end), CrowdLevel });

test("readings now: each station's level by its code, the newest time", () => {
  const n = normaliseNow([reading("CC6", "l"), reading("NE16", "m"), reading("STC", "h"), reading("TE10", "na")], Date.parse(at("17:01")));
  assert.deepEqual(n.stations, { CC6: "l", NE16: "m", STC: "h" });
  assert.equal(n.at, Date.parse(at("16:50")));
});

test("a line LTA's stopped reading is left out, not taken for now", () => {
  const stale = { Station: "CE1", StartTime: "2026-07-11T23:40:00+08:00", EndTime: "2026-07-11T23:50:00+08:00", CrowdLevel: "l" };
  assert.deepEqual(normaliseNow([stale, reading("CC34", "m")], Date.parse(at("17:01"))).stations, { CC34: "m" });
});

test("the forecast: 48 half hours from midnight, one letter each", () => {
  const f = normaliseForecast([{ Date: at("00:00"), Stations: [{ Station: "CC6", Interval: [{ Start: at("00:00"), CrowdLevel: "l" }, { Start: at("08:00"), CrowdLevel: "h" }, { Start: at("08:30"), CrowdLevel: "m" }] }] }], "2026-11-29");
  assert.equal(f.stations.CC6.length, 48);
  assert.equal(f.stations.CC6[0], "l");
  assert.equal(f.stations.CC6.slice(16, 18), "hm");
  assert.equal(f.stations.CC6[1], "-");
});

test("each code's line, LRTs and their hubs too", () => {
  assert.deepEqual(["CC6", "STC", "SW4", "PTC", "TE22A", "BP6", "XX1"].map(lineOf), ["CCL", "SLRT", "SLRT", "PLRT", "TEL", "BPL", null]);
});

const VIA_PL = ["CC6", "CC5", "CC4"];
test("the change: the first at Low, else the least crowded, the earlier on a tie", () => {
  assert.equal(pickChange(VIA_PL, null), "CC6");
  assert.equal(pickChange(VIA_PL, { CC6: "l", CC5: "l" }), "CC6");
  assert.equal(pickChange(VIA_PL, { CC6: "m", CC5: "l", CC4: "l" }), "CC5");
  assert.equal(pickChange(VIA_PL, { CC6: "h", CC5: "h", CC4: "m" }), "CC4");
  assert.equal(pickChange(VIA_PL, { CC6: "m", CC5: "m", CC4: "h" }), "CC6");
  assert.equal(pickChange(VIA_PL, { CC6: "h", CC4: "m" }), "CC5", "no reading counts as moderate, and comes first");
});

const rail = JSON.parse(readFileSync(new URL("../main-site/data/rail.json", import.meta.url), "utf8"));
const graph = buildGraph(rail, [], { runs: {}, services: {} });
const station = (name) => rail.stations.find((s) => s.name.trim() === name);
// The first way with the shuttle in it: where it's got on.
const changeAt = (from, to, crowd) => {
  const way = plan(graph, station(from), station(to), { change: shuttleChange(graph, crowd) }).find((o) => o.legs.some((l) => l.dhobyShuttle));
  return way?.legs.find((l) => l.dhobyShuttle).from.name.trim();
};

test("via Paya Lebar: Stadium first, on to Nicoll Highway and Promenade as they're crowded", () => {
  assert.equal(changeAt("MacPherson", "Esplanade", null), "Stadium");
  assert.equal(changeAt("MacPherson", "Esplanade", { CC6: "l", CC5: "l", CC4: "l" }), "Stadium");
  assert.equal(changeAt("MacPherson", "Esplanade", { CC6: "m", CC5: "l" }), "Nicoll Highway");
  assert.equal(changeAt("MacPherson", "Esplanade", { CC6: "h", CC5: "h", CC4: "m" }), "Promenade");
});

// Every change off the loop onto the shuttle in the ways found: where each is.
const loopChanges = (from, to, crowd) => plan(graph, station(from), station(to), { change: shuttleChange(graph, crowd) })
  .flatMap((o) => o.legs.filter((l) => l.mode !== "walk").map((l, i, rides) => (l.dhobyShuttle && rides[i - 1]?.route === "CC" && !rides[i - 1].dhobyShuttle ? l.from.name.trim() : null)))
  .filter(Boolean);

test("via Bayfront: Promenade first, the order it's reached", () => {
  assert.equal(changeAt("Marina Bay", "Bras Basah", null), "Promenade");
  const at = loopChanges("Marina Bay", "Bras Basah", { CC4: "m", CC5: "l" });
  assert.ok(at.every((n) => n === "Nicoll Highway"), at.join(", "));
});

test("the Downtown Line still changes at Promenade, crowd or not", () => {
  assert.equal(changeAt("Bugis", "Esplanade", { CC4: "h", CC5: "l", CC6: "l" }), "Promenade");
});

test("the shuttle ride says it's the shuttle", () => {
  const way = plan(graph, station("MacPherson"), station("Esplanade"), { change: shuttleChange(graph, null) })[0];
  const shuttle = way.legs.find((l) => l.dhobyShuttle);
  assert.equal(shuttle.name, "Circle Line (Dhoby Ghaut shuttle)");
});

console.log(`\n${passed} passed`);
