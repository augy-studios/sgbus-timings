// Tests a walk's turns in your language (bug report 20261202-4E5C): the routers' steps carry
// `turn`, `road` and a roundabout's `exit` (main-site/api/_lib/foot.js), and the live map words
// them in the language set (main-site/js/map.js, stepText), or, for an older answer without
// them, the usual English forms of `text`. The app's walkStepText (live_map.dart) is checked by
// flutter/test/walk_steps_test.dart.
//
//   node scripts/walk-steps-test.mjs
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { fromOneMap, fromOsrm, turnOf } from "../main-site/api/_lib/foot.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
let failures = 0;
function ok(name, cond, extra = "") {
  console.log(`${cond ? "PASS" : "FAIL"} ${name}${extra && !cond ? ` :: ${extra}` : ""}`);
  if (!cond) failures++;
}

// The live map's stepText, with a language's words.
function stepTextIn(lang) {
  const words = JSON.parse(fs.readFileSync(path.join(ROOT, "main-site/i18n", `${lang}.json`), "utf8"));
  const I18n = { t: (k, d, v = {}) => String(words[k] ?? d).replace(/\{(\w+)\}/g, (_, x) => v[x] ?? `{${x}}`) };
  const src = fs.readFileSync(path.join(ROOT, "main-site/js/map.js"), "utf8");
  const from = src.indexOf("  function stepWords");
  const to = src.indexOf("  // ---------- a trip ----------", from);
  return new Function("I18n", `${src.slice(from, to)}\nreturn stepText;`)(I18n);
}

// 1. OneMap: its direction as the turn, its road as the road.
const line = "_p~iF~ps|U_ulLnnqC_mqNvxq`@";
const onemap = fromOneMap({
  route_geometry: line,
  route_instructions: [
    ["Head", "BEDOK NORTH ROAD", 50, "1.3240,103.9300", 40, "50m", "North", 0, "walking", "Head North On Bedok North Road"],
    ["Right", "", 60, "1.3245,103.9302", 45, "60m", "East", 90, "walking", "Right"],
    ["Slight Left", "NEW UPPER CHANGI ROAD", 80, "1.3250,103.9310", 60, "80m", "East", 90, "walking", "Slight Left"],
    ["Wiggle", "", 10, "1.3251,103.9311", 8, "10m", "East", 90, "walking", "Wiggle about"],
  ],
  route_summary: { total_distance: 200, total_time: 150 },
}, "walk");
ok("1. OneMap: Head is depart, with its road", onemap.steps[0].turn === "depart" && onemap.steps[0].road === "Bedok North Road", JSON.stringify(onemap.steps[0]));
ok("1. OneMap: a bare Right is right, with no road", onemap.steps[1].turn === "right" && !("road" in onemap.steps[1]), JSON.stringify(onemap.steps[1]));
ok("1. OneMap: Slight Left is slight-left", onemap.steps[2].turn === "slight-left" && onemap.steps[2].road === "New Upper Changi Road");
ok("1. OneMap: a word it doesn't know has no turn, only its text", !("turn" in onemap.steps[3]) && onemap.steps[3].text);

// 2. OSRM: its manoeuvre's type and modifier.
const osrm = fromOsrm({
  routes: [{
    distance: 300,
    geometry: { coordinates: [[103.93, 1.324], [103.931, 1.325]] },
    legs: [{ steps: [
      { maneuver: { type: "depart", location: [103.93, 1.324] }, name: "Bedok Road", distance: 40 },
      { maneuver: { type: "turn", modifier: "sharp right", location: [103.9301, 1.3241] }, name: "", distance: 50 },
      { maneuver: { type: "roundabout", exit: 2, location: [103.9302, 1.3242] }, name: "Upper Changi Road", distance: 60 },
      { maneuver: { type: "arrive", location: [103.931, 1.325] }, name: "Bedok Road", distance: 0 },
    ] }],
  }],
}, "walk");
ok("2. OSRM: depart, sharp-right, roundabout with its exit, arrive",
  osrm.steps.map((s) => s.turn).join() === "depart,sharp-right,roundabout,arrive" && osrm.steps[2].exit === 2 && osrm.steps[2].road === "Upper Changi Road" && !("road" in osrm.steps[3]),
  JSON.stringify(osrm.steps));
ok("2. turnOf ignores case and spaces", turnOf("  Bear   RIGHT ") === "slight-right" && turnOf("nope") === null);

// 3. In English, and in Malay: the reported "Dalam 60 m: Right".
const en = stepTextIn("en");
const ms = stepTextIn("ms");
ok("3. English from the turn", en({ text: "x", turn: "right" }) === "Turn right" && en({ text: "x", turn: "left", road: "Bedok Road" }) === "Turn left onto Bedok Road");
ok("3. Malay from the turn", ms({ text: "Right", turn: "right" }) === "Belok kanan" && ms({ text: "x", turn: "roundabout", exit: 2, road: "Upper Changi Road" }) === "Di bulatan, ambil susur keluar 2 ke Upper Changi Road", ms({ text: "Right", turn: "right" }));
ok("3. an unknown turn: its text", ms({ text: "Wiggle about", turn: "wiggle" }) === "Wiggle about");

// 4. An older answer, with only English text.
const cases = [
  ["Right", "Belok kanan"],
  ["Turn Left onto Bedok North Road", "Belok kiri ke Bedok North Road"],
  ["Head North on Bedok Road", "Mula di sepanjang Bedok Road"],
  ["Bear right onto New Upper Changi Road", "Condong ke kanan ke New Upper Changi Road"],
  ["Keep left", "Condong ke kiri"],
  ["Sharp Left On Jalan Bahar", "Belok tajam ke kiri ke Jalan Bahar"],
  ["Continue along Bedok Road", "Jalan terus di sepanjang Bedok Road"],
  ["U-turn", "Pusing balik"],
  ["You've arrived", "Anda sudah tiba"],
  ["At the roundabout, take exit 3", "Di bulatan, ambil susur keluar 3"],
  ["Walk through the void deck", "Walk through the void deck"],
];
for (const [text, want] of cases) ok(`4. "${text}" in Malay`, ms({ text }) === want, ms({ text }));

// 5. Every step word is in every language, keeping its placeholders.
const enWords = JSON.parse(fs.readFileSync(path.join(ROOT, "main-site/i18n/en.json"), "utf8"));
const keys = Object.keys(enWords).filter((k) => k.startsWith("map.step."));
for (const lang of ["ms", "ta", "zh-SG"]) {
  const words = JSON.parse(fs.readFileSync(path.join(ROOT, "main-site/i18n", `${lang}.json`), "utf8"));
  const bad = keys.filter((k) => !words[k] || (enWords[k].match(/\{\w+\}/g) || []).some((p) => !words[k].includes(p)));
  ok(`5. ${lang} has all ${keys.length} step words`, keys.length === 20 && !bad.length, bad.join(", "));
}

console.log(failures ? `${failures} failed` : "all passed");
process.exit(failures ? 1 : 0);
