// Tests a saved place's preferred stops in Navigate (main-site/js/nav-core/router.js,
// withPreferred, and plan.js, planFor's `prefer`): when no way gets on or off at one, the
// quickest way that does is planned too and added, marked `preferredStop`; when one already
// does, or none is any good, the ways are as they were. Nothing fetched.
//
//   node scripts/nav-preferred-stops-test.mjs
import assert from "node:assert/strict";
import { buildGraph } from "../main-site/js/nav-core/network.js";
import { endStops, plan, withPreferred } from "../main-site/js/nav-core/router.js";
import { planFor } from "../main-site/js/nav-core/plan.js";

let passed = 0;
const test = (name, fn) => {
  fn();
  passed++;
  console.log(`ok - ${name}`);
};

const north = (m) => m / 111195;

// A start with two stops on one bus: Near Stop 100 m south, Far Stop 350 m north. The bus
// calls at Far Stop first, then Near Stop, then goes 3 km south to End Stop.
const from = { lat: 1.35, lng: 103.8 };
const stops = [
  { c: "20001", n: "Far Stop", r: "Test Rd", la: 1.35 + north(350), lo: 103.8 },
  { c: "20002", n: "Near Stop", r: "Test Rd", la: 1.35 - north(100), lo: 103.8 },
  { c: "20003", n: "End Stop", r: "Test Rd", la: 1.35 - north(3000), lo: 103.8 },
  { c: "20004", n: "Other End", r: "Test Rd", la: 1.35 - north(3200), lo: 103.8 },
];
const routes = {
  runs: { 7: { 1: { stops: ["20001", "20002", "20003", "20004"], times: ["", "", "", ""] } } },
  services: { 7: { dirs: { 1: ["20001", "20004"] } } },
};
const graph = buildGraph({ stations: [], lines: [] }, stops, routes);
const to = { lat: 1.35 - north(3100), lng: 103.8 };
const leave = { mode: "leave", ms: Date.UTC(2026, 11, 7, 2, 0) };
const rides = (options) => options.filter((o) => !o.walkOnly);

test("without preferred stops, the way gets on at the nearer stop", () => {
  const options = rides(planFor(graph, from, to, leave, null).options);
  assert.equal(options.length, 1);
  assert.equal(endStops(options[0]).on, "20002");
});

test("a preferred stop at the start adds the way getting on there", () => {
  const options = rides(planFor(graph, from, to, leave, null, {}, null, { from: ["20001"], to: [] }).options);
  assert.equal(options.length, 2);
  const added = options.find((o) => o.preferredStop);
  assert.ok(added, "a way marked preferredStop");
  assert.equal(endStops(added).on, "20001");
  assert.ok(added.legs[0].mode === "walk" && Math.abs(added.legs[0].metres - 350) < 5);
});

test("a preferred stop at the end adds the way getting off there", () => {
  const options = rides(planFor(graph, from, to, leave, null, {}, null, { from: [], to: ["20004"] }).options);
  const added = options.find((o) => o.preferredStop);
  assert.ok(added, "a way marked preferredStop");
  assert.equal(endStops(added).off, "20004");
});

test("a preferred stop the ways already use adds nothing", () => {
  const plain = rides(planFor(graph, from, to, leave, null).options);
  const options = rides(planFor(graph, from, to, leave, null, {}, null, { from: ["20002"], to: [] }).options);
  assert.equal(options.length, plain.length);
  assert.ok(!options.some((o) => o.preferredStop));
});

test("a preferred stop out of reach adds nothing", () => {
  const options = rides(planFor(graph, from, to, leave, null, {}, null, { from: ["99999"], to: [] }).options);
  assert.equal(options.length, 1);
});

test("Arrive by adds it too", () => {
  const options = rides(planFor(graph, from, to, { mode: "arrive", ms: leave.ms + 3600000 }, null, {}, null, { from: ["20001"], to: [] }).options);
  assert.ok(options.some((o) => o.preferredStop && endStops(o).on === "20001"));
});

test("only the stops given are walked to, and walking all the way isn't offered", () => {
  const options = plan(graph, from, to, { fromStops: new Set(["20001"]) });
  assert.ok(options.length >= 1);
  for (const o of options) {
    assert.ok(!o.walkOnly);
    assert.equal(endStops(o).on, "20001");
  }
});

test("withPreferred leaves out a way much slower than the quickest", () => {
  const quick = { minutes: 10, legs: [{ mode: "bus", from: { code: "1" }, to: { code: "2" } }] };
  const slow = { minutes: 60, legs: [{ mode: "bus", from: { code: "3" }, to: { code: "2" } }] };
  assert.deepEqual(withPreferred([quick], [slow], { from: ["3"] }), [quick]);
  const fine = { minutes: 15, legs: [{ mode: "bus", from: { code: "3" }, to: { code: "2" } }] };
  assert.deepEqual(withPreferred([quick], [fine], { from: ["3"] }), [quick, fine]);
  assert.equal(fine.preferredStop, true);
});

console.log(`\n${passed} passed`);
