// Bus stops being skipped (docs/skipped-stops-spec.md): LTA's bus messages are read into the buses
// diverted and the stops they miss (busSkips, api/_push/alerts.js), and no way planned for now gets
// on or off one of those buses there (api/_nav/skips.js). Nothing is fetched.
//
//   node scripts/skipped-stops-test.mjs
import assert from "node:assert/strict";
import { busSkips } from "../main-site/api/_push/alerts.js";
import { notSkipped, skippedAt, withoutSkips } from "../main-site/api/_nav/skips.js";

let passed = 0;
let failed = 0;
const test = (name, fn) => {
  try { fn(); passed++; console.log(`PASS ${name}`); } catch (e) { failed++; console.log(`FAIL ${name}\n  ${e.stack}`); }
};
const msgs = (...c) => ({ Status: 1, AffectedSegments: [], Message: c.map((Content) => ({ Content, CreatedDate: "" })) });
const read = (text) => busSkips(msgs(text)).map(({ services, stops }) => ({ services, stops }));

const JURONG = "30/12/2026 18:45-Bus services 98, 99, 157, 185, 187, 198, 334, 502 and 657 have been diverted from Jurong Town Hall Road. 6 bus stops skipped: BS 28389, BS 28399, BS 28491, BS 28501, BS 28511 & BS 28521.";

test("reads LTA's own wording", () => {
  assert.deepEqual(read(JURONG), [{
    services: ["98", "99", "157", "185", "187", "198", "334", "502", "657"],
    stops: ["28389", "28399", "28491", "28501", "28511", "28521"],
  }]);
  assert.equal(busSkips(msgs(JURONG))[0].text, JURONG);
});

test("reads the other ways it's put", () => {
  assert.deepEqual(read("16/12/2026 11:00-Bus svc 36 diverted along Orchard Road. Bus stops skipped: 09047"), [{ services: ["36"], stops: ["09047"] }]);
  assert.deepEqual(read("Bus services 170 and 170X diverted. Skipped bus stops: BS 46021 and BS 46031"), [{ services: ["170", "170X"], stops: ["46021", "46031"] }]);
  assert.deepEqual(read("Bus service 10e diverted, skipping bus stops 02049/02089."), [{ services: ["10e"], stops: ["02049", "02089"] }]);
  assert.deepEqual(read("Bus services 98, 99, and NR5 diverted. 1 bus stop skipped: BS28389."), [{ services: ["98", "99", "NR5"], stops: ["28389"] }]);
});

test("reads nothing where there's nothing to skip", () => {
  assert.deepEqual(read("Bus services 98 and 99 have resumed their usual route. 1 bus stop skipped: BS 28389."), []);
  assert.deepEqual(read("Bus service 98 has been diverted from Jurong Town Hall Road."), []);
  assert.deepEqual(read("16/12/2026 09:00-NSL: Estimated 10 minutes additional travelling time between Yishun and Khatib."), []);
  assert.deepEqual(busSkips(null), []);
  assert.deepEqual(busSkips({}), []);
});

test("each message is on its own", () => {
  const both = busSkips(msgs(JURONG, "Bus svc 36 diverted. Bus stops skipped: 09047"));
  assert.equal(both.length, 2);
  const at = skippedAt(both);
  assert.equal(at.get("09047").has("98"), false);
  assert.equal(at.get("28389").has("98"), true);
});

// Five stops on a road, buses 98 and 5 along them all, and a train run that shares no code.
const nodes = ["1", "2", "3", "4", "5"].map((c) => ({ kind: "stop", code: `0000${c}` }));
const run = (route, more = {}) => ({ mode: "B", key: `B:${route}:1`, route, dir: 1, nodes: [0, 1, 2, 3, 4], cum: [0, 2, 4, 6, 8], cross: [], times: ["a", "b", "c", "d", "e"], ...more });
const network = (runs) => {
  const at = nodes.map(() => []);
  runs.forEach((r, k) => r.nodes.forEach((n, i) => at[n].push([k, i])));
  return { nodes, runs, at, walks: "kept" };
};
const skips = [{ text: "", services: ["98"], stops: ["00002", "00003"] }];

test("the network loses only the skipped stops of the buses that skip them", () => {
  const graph = network([run("98", { cross: [[2, "out"], [4, "in"]] }), run("5"), { ...run("98"), mode: "T" }]);
  const before = JSON.stringify(graph);
  const out = withoutSkips(graph, skips);
  assert.deepEqual(out.runs[0].nodes, [0, 3, 4]);
  assert.deepEqual(out.runs[0].cum, [0, 6, 8]);
  assert.deepEqual(out.runs[0].times, ["a", "d", "e"]);
  assert.deepEqual(out.runs[0].cross, [[1, "out"], [2, "in"]]);
  assert.equal(out.runs[1], graph.runs[1]);
  assert.equal(out.runs[2], graph.runs[2]);
  // Every stop's calls match the runs again.
  const calls = network(out.runs).at.map((c) => c.map(String).sort());
  assert.deepEqual(out.at.map((c) => c.map(String).sort()), calls);
  assert.equal(out.walks, "kept");
  assert.equal(JSON.stringify(graph), before, "the network given is untouched");
});

test("a bus's letters match in either case, and nothing to skip changes nothing", () => {
  const graph = network([run("10e")]);
  assert.deepEqual(withoutSkips(graph, [{ services: ["10E"], stops: ["00005"] }]).runs[0].nodes, [0, 1, 2, 3]);
  assert.equal(withoutSkips(graph, []), graph);
  assert.equal(withoutSkips(graph, skips), graph, "a bus not on it");
});

test("a OneMap way on a skipped stop goes", () => {
  const way = (route, from, to) => ({ legs: [{ mode: "walk" }, { mode: "bus", route, from: { code: from }, to: { code: to } }] });
  const ways = [way("98", "00001", "00005"), way("98", "00002", "00005"), way("98", "00001", "00003"), way("5", "00002", "00003")];
  assert.deepEqual(notSkipped(ways, skips), [ways[0], ways[3]]);
  assert.equal(notSkipped(ways, []), ways);
});

console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
