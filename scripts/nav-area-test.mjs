// Tests where Navigate plans (main-site/api/_nav/area.js): Singapore and Johor Bahru, Malaysia,
// and the words the API refuses a journey with. Nothing is fetched.
//
//   node scripts/nav-area-test.mjs
import assert from "node:assert/strict";
import { inNavArea, AREA_WORDS } from "../main-site/api/_nav/area.js";
import { inSingapore } from "../main-site/api/_lib/gmaps.js";
import { findPoint } from "../main-site/api/_lib/points.js";
import nav from "../main-site/api/nav.js";

let passed = 0;
const test = (name, fn) => { fn(); passed++; console.log(`ok - ${name}`); };

const places = {
  "Raffles Place": [1.2840, 103.8515], "Tuas": [1.2976, 103.6366], "Changi Airport": [1.3644, 103.9915],
  "Woodlands Checkpoint": [1.4457, 103.7692], "JB Sentral": [1.4623, 103.7640], "Larkin Terminal": [1.4955, 103.7430],
  "Johor Bahru, Taman Molek": [1.5430, 103.7960], "Pasir Gudang": [1.4710, 103.9040], "Gelang Patah": [1.4600, 103.5900],
};
const outside = {
  "Kuala Lumpur": [3.1390, 101.6869], "Batam Centre": [1.1300, 104.0530], "Malacca": [2.1896, 102.2501], "Kluang": [2.0300, 103.3180],
};

test("Singapore and Johor Bahru are in", () => {
  for (const [name, [lat, lng]] of Object.entries(places)) assert.ok(inNavArea({ lat, lng }), name);
});
test("anywhere else is out", () => {
  for (const [name, [lat, lng]] of Object.entries(outside)) assert.ok(!inNavArea({ lat, lng }), name);
  assert.ok(!inNavArea({ lat: NaN, lng: 103.8 }));
});
test("typed coordinates and Google Maps links are held to the same area", () => {
  assert.ok(inSingapore(1.4623, 103.764));
  assert.ok(!inSingapore(3.139, 101.6869));
  assert.equal(findPoint("1.4623, 103.7640").sub, "Coordinates");
  assert.throws(() => findPoint("3.1390, 101.6869"), /outside Singapore and Johor Bahru, Malaysia/);
});
test("the words", () => assert.equal(AREA_WORDS, "Singapore or Johor Bahru, Malaysia"));

// The handler's own check comes first, before anything is fetched.
const ask = async (from, to) => {
  const out = {};
  const res = { setHeader() {}, status(c) { out.status = c; return this; }, json(b) { out.body = b; return this; } };
  await nav({ query: { from: from.join(","), to: to.join(","), at: "x" }, headers: {} }, res);
  return out;
};
console.error = () => {}; // the planner has no network here, and says so
const sg = places["Raffles Place"];
for (const [name, p] of Object.entries(outside)) {
  const r = await ask(sg, p);
  test(`${name} as an end is refused`, () => {
    assert.equal(r.status, 400);
    assert.equal(r.body.error, "Both ends have to be in Singapore or Johor Bahru, Malaysia");
  });
}
for (const [from, to] of [["Raffles Place", "Larkin Terminal"], ["Johor Bahru, Taman Molek", "Changi Airport"], ["JB Sentral", "Larkin Terminal"]]) {
  const r = await ask(places[from], places[to]);
  test(`${from} to ${to} passes the check`, () => assert.ok(!/Both ends/.test(r.body?.error || ""), r.body?.error));
}
console.log(`${passed} passed`);
