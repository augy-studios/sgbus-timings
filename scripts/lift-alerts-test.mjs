// Service Alerts' Station lifts (api/_push/alerts.js, validate.js): a lift going out of service or
// back is found by the minute's poll, and told to a device by its lifts mode: 'all', 'mine' (only
// those at its favourite navs' stations, `liftStations`) or 'off'. In step with the bot's
// service_alerts.py. Nothing is fetched or sent.
//
//   node scripts/lift-alerts-test.mjs
import assert from "node:assert/strict";
import { diffLifts, modesOf, notificationFor, updateFor } from "../main-site/api/_push/alerts.js";
import { parseDevice, ValidationError } from "../main-site/api/_push/validate.js";

let passed = 0;
const test = (name, fn) => { fn(); passed++; console.log(`ok - ${name}`); };

const BOON = { codes: ["NE9"], station: "Boon Keng", id: "B2L01", desc: "Platform – concourse" };
const MAC = { codes: ["DT26"], station: "MacPherson", id: "", desc: "Exit A street level – concourse" };
const HOU = { codes: ["NE14"], station: "Hougang", id: "", desc: "Exit A street level – concourse" };

test("the first poll only notes what's out", () => {
  const state = {};
  assert.deepEqual(diffLifts(state, [BOON]), { out: [], back: [] });
  assert.deepEqual(state.lifts.keys, ["NE9|B2L01|Platform – concourse"]);
});

test("then a lift out of service, and one back in it", () => {
  const state = {};
  diffLifts(state, [BOON]);
  assert.deepEqual(diffLifts(state, [BOON]), { out: [], back: [] }, "nothing changed");
  const change = diffLifts(state, [MAC]);
  assert.deepEqual(change.out, [MAC]);
  assert.deepEqual(change.back, [BOON]);
});

const change = { out: [MAC, HOU], back: [BOON] };
test("'all' hears every lift; 'mine' only its stations'; 'off' none", () => {
  const all = updateFor({ ...modesOf({ train: "off", traffic: "off" }), lifts: "all" }, null, [], change);
  assert.equal(all.lifts.out.length + all.lifts.back.length, 3);
  const mine = updateFor({ ...modesOf({}), lifts: "mine" }, null, [], change, ["DT26", "CC10"]);
  assert.deepEqual(mine.lifts, { out: [MAC], back: [] });
  const off = updateFor(modesOf({ train: "all", traffic: "all" }), null, [], change);
  assert.deepEqual(off.lifts, { out: [], back: [] }, "a device from before lifts has them off");
});

test("what it says: one lift out", () => {
  const n = notificationFor(null, [], { out: [MAC], back: [] });
  assert.equal(n.title, "Lift out of service");
  assert.equal(n.body, "Lift out of service at MacPherson: Exit A street level – concourse.");
});

test("what it says: one working again, and its lift ID", () => {
  const n = notificationFor(null, [], { out: [], back: [BOON] });
  assert.equal(n.title, "Lift working again");
  assert.equal(n.body, "Lift working again at Boon Keng: Platform – concourse (lift B2L01).");
});

test("what it says: several, three told and the rest counted; with a train update, Service Alerts", () => {
  const many = { out: [MAC, HOU, BOON, { ...HOU, station: "Kovan", codes: ["NE13"] }], back: [BOON] };
  const n = notificationFor(null, [], many);
  assert.equal(n.title, "Station lifts");
  assert.equal(n.body.split("\n").length, 4);
  assert.match(n.body, /And 2 more lift changes\.$/);
  const both = notificationFor({ value: { Status: 1, AffectedSegments: [], Message: [] } }, [], { out: [MAC], back: [] });
  assert.equal(both.title, "Service Alerts");
});

const subscription = { endpoint: "https://fcm.googleapis.com/fcm/send/x", keys: { p256dh: "BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM", auth: "tBHItJI5svbpez7KI4CCXg" } };
const base = { subscription, train: "off", traffic: "off" };
test("signing up: lifts on its own is enough; 'mine' keeps its station codes", () => {
  const d = parseDevice({ ...base, lifts: "mine", liftStations: ["DT26", "CC10", "DT26"] });
  assert.equal(d.lifts, "mine");
  assert.deepEqual(d.liftStations, ["DT26", "CC10"]);
  assert.equal(parseDevice({ ...base, lifts: "all", liftStations: ["DT26"] }).liftStations, undefined, "kept only for 'mine'");
});

test("signing up: an older page sends no lifts; bad codes and modes are turned away", () => {
  assert.equal(parseDevice({ ...base, train: "all" }).lifts, "off");
  assert.throws(() => parseDevice(base), ValidationError, "nothing on at all");
  assert.throws(() => parseDevice({ ...base, lifts: "some" }), ValidationError);
  assert.throws(() => parseDevice({ ...base, lifts: "mine", liftStations: ["Boon Keng"] }), ValidationError);
  assert.throws(() => parseDevice({ ...base, lifts: "mine", liftStations: Array(81).fill("CC1") }), ValidationError);
});

console.log(`\n${passed} passed`);
