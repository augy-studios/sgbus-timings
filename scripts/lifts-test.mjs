// Lifts out of service at stations (main-site/api/_lifts/lta.js): LTA's FacilitiesMaintenance
// made plain, its capitals in sentence case, lift IDs and exit letters kept, sorted by station.
// Nothing fetched.
//
//   node scripts/lifts-test.mjs
import assert from "node:assert/strict";
import { normalise, tidy } from "../main-site/api/_lifts/lta.js";

let passed = 0;
const test = (name, fn) => { fn(); passed++; console.log(`ok - ${name}`); };

test("LTA's capitals in sentence case, exits and lift IDs kept", () => {
  assert.equal(tidy("EXIT A1 STREET LEVEL - CONCOURSE"), "Exit A1 street level – concourse");
  assert.equal(tidy("Platform - Concourse"), "Platform – concourse");
  assert.equal(tidy("Lift 01L03 (connecting concourse to platform)"), "Lift 01L03 (connecting concourse to platform)");
  assert.equal(tidy("POB Lift 1 (Exit B)"), "POB lift 1 (exit B)");
  assert.equal(tidy(""), "");
});

test("each lift by its station's codes, sorted by station then lift", () => {
  const got = normalise([
    { Line: "NEL", StationCode: "NE9", StationName: "Boon Keng", LiftID: "B2L01", LiftDesc: "Platform - Concourse" },
    { Line: "DTL", StationCode: "DT1", StationName: "Bukit Panjang", LiftID: "B2L01", LiftDesc: "EXIT A1 STREET LEVEL - CONCOURSE" },
    { Line: "BP", StationCode: "BP6", StationName: "Bukit Panjang", LiftID: "", LiftDesc: "Lift 1 (connecting concourse to platform 1)" },
    { Line: "X", StationCode: "", StationName: "Nowhere" },
  ]);
  assert.deepEqual(got.map((l) => `${l.station} ${l.codes.join("/")} ${l.id}`), ["Boon Keng NE9 B2L01", "Bukit Panjang BP6 ", "Bukit Panjang DT1 B2L01"]);
});

test("no list from LTA: none", () => {
  assert.deepEqual(normalise(null), []);
});

console.log(`\n${passed} passed`);
