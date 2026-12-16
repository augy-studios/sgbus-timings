// Service Alerts' bus messages and one push per kind (docs/alerts-buses-spec.md; api/_push/alerts.js,
// validate.js, fcm.js): LTA's train alerts also carry bus messages, which are told apart by
// BUS_RE and RAIL_RE, taken out of the train state, and told on their own to a device whose
// buses mode is 'all'. A device that sends `split` gets one push per kind. In step with the
// bot's service_alerts.py. Nothing is fetched or sent.
//
//   node scripts/alerts-buses-test.mjs
import assert from "node:assert/strict";
import {
  BUS_MODES, busMessages, busNotification, diffBuses, diffTrain, isBusMessage, modesOf, notificationFor, notificationsByKind, railValue, updateFor,
} from "../main-site/api/_push/alerts.js";
import { alertChannel, alertTag } from "../main-site/api/_push/fcm.js";
import { parseDevice } from "../main-site/api/_push/validate.js";

let passed = 0;
let failed = 0;
const test = (name, fn) => {
  try { fn(); passed++; console.log(`PASS ${name}`); } catch (e) { failed++; console.log(`FAIL ${name}\n  ${e.message}`); }
};

const WOODLANDS = "16/12/2026 10:06-Bus services 170 and 170X have been diverted from Woodlands Road. 4 bus stops skipped: BS 46021, BS 46031, BS 46041, BS 46051";
const FREE = "Free regular bus services are available between Bedok and Tanah Merah MRT stations";
const DELAY = "16/12/2026 09:00-NSL: Estimated 10 minutes additional travelling time between Yishun and Khatib.";
const SECOND = "16/12/2026 11:00-Bus svc 36 diverted along Orchard Road. Bus stops skipped: 09047";
const msgs = (...c) => ({ Status: 1, AffectedSegments: [], Message: c.map((Content) => ({ Content, CreatedDate: "" })) });
const SUB = { endpoint: "https://fcm.googleapis.com/fcm/send/abc", keys: { p256dh: "AAAA", auth: "BBBB" } };

test("the classifier", () => {
  assert.equal(isBusMessage(WOODLANDS), true);
  assert.equal(isBusMessage(SECOND), true);
  assert.equal(isBusMessage(FREE), false, "MRT stations keeps it with the trains");
  assert.equal(isBusMessage(DELAY), false);
  assert.equal(isBusMessage(""), false);
  assert.equal(isBusMessage(undefined), false);
});

test("railValue drops only the bus messages", () => {
  const v = { ...msgs(WOODLANDS, FREE, DELAY), Status: 2 };
  const r = railValue(v);
  assert.deepEqual(r.Message.map((m) => m.Content), [FREE, DELAY]);
  assert.equal(r.Status, 2);
  assert.equal(v.Message.length, 3, "the original is untouched");
  assert.deepEqual(busMessages(v), [WOODLANDS]);
  assert.equal(railValue(null), null);
});

test("modesOf defaults buses from the train mode", () => {
  assert.deepEqual(BUS_MODES, ["all", "off"]);
  assert.equal(modesOf({ train: "all", traffic: "off" }).buses, "all");
  assert.equal(modesOf({ train: "disruptions", traffic: "off" }).buses, "all");
  assert.equal(modesOf({ train: "off", traffic: "all" }).buses, "off");
  assert.equal(modesOf({ mode: "all" }).buses, "all", "an older one-mode record");
  assert.equal(modesOf({ train: "all", buses: "off" }).buses, "off");
  assert.equal(modesOf({ train: "off", buses: "all" }).buses, "all");
  assert.equal(modesOf({ train: "all", buses: "nonsense" }).buses, "all");
});

test("diffBuses: the first look only notes, then only the new ones", () => {
  const state = {};
  assert.deepEqual(diffBuses(state, msgs(WOODLANDS, DELAY)), []);
  assert.equal(state.buses.hashes.length, 1);
  assert.deepEqual(diffBuses(state, msgs(WOODLANDS, DELAY)), [], "nothing changed");
  assert.deepEqual(diffBuses(state, msgs(WOODLANDS, SECOND)), [SECOND]);
  assert.deepEqual(diffBuses(state, msgs(SECOND)), [], "one going away is not news");
  assert.deepEqual(diffBuses(state, msgs()), []);
  assert.deepEqual(diffBuses(state, msgs(WOODLANDS)), [WOODLANDS], "listed again");
});

test("a bus message alone gives no train update", () => {
  const state = {};
  diffTrain(state, msgs(DELAY));
  assert.equal(diffTrain(state, msgs(DELAY, WOODLANDS)), null);
  assert.equal(diffTrain(state, msgs(DELAY)), null);
  const u = diffTrain(state, msgs(DELAY, FREE));
  assert.ok(u, "a train message does");
  assert.deepEqual(u.value.Message.map((m) => m.Content), [DELAY, FREE]);
});

test("updateFor gives buses only to a buses 'all' device", () => {
  assert.deepEqual(updateFor(modesOf({ train: "all", traffic: "off" }), null, [], null, [], [WOODLANDS]).buses, [WOODLANDS]);
  assert.deepEqual(updateFor(modesOf({ train: "all", traffic: "off", buses: "off" }), null, [], null, [], [WOODLANDS]).buses, []);
  assert.deepEqual(updateFor(modesOf({ train: "off", traffic: "all" }), null, [], null, [], [WOODLANDS]).buses, []);
});

test("busNotification and the combined push", () => {
  assert.deepEqual(busNotification([WOODLANDS]), { title: "Bus diversion", body: WOODLANDS });
  const five = [1, 2, 3, 4, 5].map((n) => `Bus services ${n} diverted`);
  const n = busNotification(five);
  assert.equal(n.title, "5 bus updates");
  assert.equal(n.body.split("\n").length, 4);
  assert.ok(n.body.endsWith("And 2 more bus updates."));
  assert.ok(busNotification([1, 2, 3, 4].map((x) => `Bus svc ${x}`)).body.endsWith("And 1 more bus update."));
  assert.equal(notificationFor(null, [], undefined, [WOODLANDS]).title, "Bus diversion");
  const both = notificationFor({ value: msgs() }, [], undefined, [WOODLANDS]);
  assert.equal(both.title, "Service Alerts");
  assert.ok(both.body.includes(WOODLANDS));
});

test("notificationsByKind: one per changed kind", () => {
  const train = { value: { Status: 2, AffectedSegments: [{ Line: "NSL", Stations: "NS9,NS10", FreePublicBus: "" }], Message: [] } };
  const incidents = [{ type: "Accident", message: "Accident on PIE" }];
  const lifts = { out: [{ codes: ["NE9"], station: "Boon Keng", id: "B2L01", desc: "Platform" }], back: [] };
  const all = notificationsByKind(train, incidents, lifts, [WOODLANDS]);
  assert.deepEqual(all.map((n) => n.kind), ["trains", "buses", "roads", "lifts"]);
  assert.equal(all[0].title, "Train disruption");
  assert.equal(all[1].title, "Bus diversion");
  assert.equal(all[2].title, "New accident");
  assert.equal(all[3].title, "Lift out of service");
  assert.ok(all[2].body.includes("Accident on PIE") && !all[2].body.includes("Boon Keng"));
  assert.deepEqual(notificationsByKind(null, [], undefined, [WOODLANDS]).map((n) => n.kind), ["buses"]);
  assert.deepEqual(notificationsByKind(null, [], undefined, []), []);
});

test("validate: buses and split", () => {
  const base = { subscription: SUB, train: "all", traffic: "off" };
  assert.equal(parseDevice(base).buses, "all", "defaults from train");
  assert.equal(parseDevice({ ...base, train: "off", traffic: "all" }).buses, "off");
  assert.equal(parseDevice({ ...base, buses: "off" }).buses, "off");
  assert.equal("split" in parseDevice(base), false);
  assert.equal("split" in parseDevice({ ...base, split: false }), false, "kept only when true");
  assert.equal(parseDevice({ ...base, split: true }).split, true);
  assert.throws(() => parseDevice({ ...base, buses: "disruptions" }), /buses must be/);
  assert.throws(() => parseDevice({ ...base, split: "yes" }), /split must be/);
  // Buses alone counts as a kind on.
  assert.equal(parseDevice({ ...base, train: "off", buses: "all" }).buses, "all");
  assert.throws(() => parseDevice({ ...base, train: "off", buses: "off" }), /at least one/);
});

test("fcm: channel and tag by kind", () => {
  assert.equal(alertChannel({ type: "service-alert", kind: "buses" }), "alerts_buses");
  assert.equal(alertTag({ type: "service-alert", kind: "buses" }), "service-alert-buses");
  assert.equal(alertChannel({ type: "service-alert" }), "alerts");
  assert.equal(alertTag({ type: "service-alert" }), "service-alert");
  assert.equal(alertChannel({ type: "get-off", kind: "x" }), "alerts");
});

console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
