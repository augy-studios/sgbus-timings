// Tests a walk that OneMap sends the long way round (bug report 20261217-6Q85): up one side of a
// road to a junction, across and back down the other, where OSM's walk crosses near the start.
// main-site/api/_lib/foot.js asks OSRM's walk too when OneMap's is LONG_WAY times the straight
// line and LONG_WAY_M more, and takes OSM's if it's SHORTER times OneMap's or less, marked
// `shortcut` for the live map's take-care note (map.shortcut). An everyday walk isn't asked twice. The routers are faked; the places are made up.
//
//   node scripts/walk-detour-test.mjs

// Dummy values, so onemap.js asks for a token (from the fake below) and routes with OneMap.
process.env.ONEMAP_EMAIL = "test@example.invalid";
process.env.ONEMAP_PASSWORD = "not-a-password";

const { footRoute, longWay, shorterWalk, metres } = await import("../main-site/api/_lib/foot.js");

let failures = 0;
function ok(name, cond, extra = "") {
  console.log(`${cond ? "PASS" : "FAIL"} ${name}${extra && !cond ? ` :: ${extra}` : ""}`);
  if (!cond) failures++;
}

// Google's encoded polyline, precision 5, as OneMap sends route_geometry.
function encode(points) {
  let out = "", pl = 0, pg = 0;
  const one = (v) => {
    let n = v < 0 ? ~(v << 1) : v << 1;
    let s = "";
    while (n >= 0x20) { s += String.fromCharCode((0x20 | (n & 0x1f)) + 63); n >>= 5; }
    return s + String.fromCharCode(n + 63);
  };
  for (const [lat, lng] of points) {
    const a = Math.round(lat * 1e5), b = Math.round(lng * 1e5);
    out += one(a - pl) + one(b - pg);
    pl = a; pg = b;
  }
  return out;
}
const length = (path) => path.slice(1).reduce((sum, p, i) => sum + metres(path[i], p), 0);

// From a start to a place about 220 m north, across a road from it.
const from = { lat: 1.324, lng: 103.93 };
const to = { lat: 1.326, lng: 103.93 };
const line = metres([from.lat, from.lng], [to.lat, to.lng]);

// OneMap's long way round: 550 m north on this side, across at the junction, 550 m back down the
// other side and across to the place. And its everyday walk, nearly straight.
const longPath = [[1.324, 103.93], [1.324, 103.9298], [1.329, 103.9298], [1.329, 103.9296], [1.3245, 103.9296], [1.326, 103.93]];
const shortPath = [[1.324, 103.93], [1.325, 103.9301], [1.326, 103.93]];
const onemapAnswer = (path) => ({
  route_geometry: encode(path),
  route_instructions: [["Head", "", Math.round(length(path)), `${path[0][0]},${path[0][1]}`, 60, "", "North", 0, "walking", "Head North"]],
  route_summary: { total_distance: Math.round(length(path)), total_time: Math.round(length(path) / 1.3) },
});
// OSM's walk, crossing near the start, and one about as long as OneMap's.
const osrmAnswer = (path) => ({
  routes: [{
    distance: Math.round(length(path)),
    geometry: { coordinates: path.map(([lat, lng]) => [lng, lat]) },
    legs: [{ steps: [
      { maneuver: { type: "depart", location: [path[0][1], path[0][0]] }, name: "", distance: Math.round(length(path)) },
      { maneuver: { type: "arrive", location: [path.at(-1)[1], path.at(-1)[0]] }, name: "", distance: 0 },
    ] }],
  }],
});
const osmShort = [[1.324, 103.93], [1.3241, 103.9301], [1.326, 103.93]];
const osmLong = [[1.324, 103.93], [1.324, 103.9302], [1.3292, 103.9302], [1.3292, 103.93], [1.326, 103.93]]; // about 0.75 of it

// The fake routers, counting who was asked.
let asked;
function fake({ onemap, osrm }) {
  asked = { onemap: 0, foot: 0, car: 0 };
  globalThis.fetch = async (url) => {
    const u = String(url);
    const json = (body, status = 200) => ({ ok: status < 400, status, json: async () => body });
    if (u.includes("getToken")) return json({ access_token: "fake", expiry_timestamp: Date.now() / 1000 + 86400 });
    if (u.includes("onemap.gov.sg")) { asked.onemap++; return json(onemapAnswer(onemap)); }
    if (u.includes("routed-foot")) { asked.foot++; return osrm ? json(osrmAnswer(osrm)) : json({}, 500); }
    if (u.includes("routed-car")) { asked.car++; return json({}, 500); }
    throw new Error(`unexpected fetch ${u}`);
  };
}
console.warn = () => {}; // the fallbacks' notes

// 1. The thresholds.
ok("1. a walk five times the straight line is the long way", longWay({ distance: line * 5 }, from, to));
ok("1. nor one 1.5 times it", !longWay({ distance: line * 1.5 }, from, to));
ok("1. nor twice a short one, under LONG_WAY_M more", !longWay({ distance: 100 }, { lat: 1.324, lng: 103.93 }, { lat: 1.3243, lng: 103.93 }));
ok("1. OSM's taken at 0.7 of OneMap's", shorterWalk({ distance: 1000 }, { distance: 700 }).distance === 700);
ok("1. not at 0.8", shorterWalk({ distance: 1000 }, { distance: 800 }).distance === 1000);
ok("1. not with none", shorterWalk({ distance: 1000 }, null).distance === 1000);

// 2. The long way round: OSM's walk, which crosses near the start.
fake({ onemap: longPath, osrm: osmShort });
let r = await footRoute(from, to);
ok("2. OneMap asked first", asked.onemap === 1);
ok("2. OSM's walk asked too", asked.foot === 1);
ok("2. and taken: source osm, the short distance", r.source === "osm" && r.distance < line * 1.5, JSON.stringify({ source: r.source, distance: r.distance }));
ok("2. marked shortcut, for the map's take-care note", r.shortcut === true);
ok("2. its own minutes, at walking pace", r.minutes === Math.max(1, Math.round(r.distance / 80)), String(r.minutes));

// 3. An everyday walk: OneMap's, and OSM not asked.
fake({ onemap: shortPath, osrm: osmShort });
r = await footRoute(from, to);
ok("3. OneMap's kept", r.source === "onemap");
ok("3. OSM not asked", asked.foot === 0);
ok("3. no shortcut note", !("shortcut" in r));

// 4. The long way, and OSM's no shorter: OneMap's kept.
fake({ onemap: longPath, osrm: osmLong });
r = await footRoute(from, to);
ok("4. OSM asked, OneMap's kept", asked.foot === 1 && r.source === "onemap" && !r.shortcut, JSON.stringify({ source: r.source, distance: r.distance }));

// 5. The long way, and OSM down: OneMap's still.
fake({ onemap: longPath, osrm: null });
r = await footRoute(from, to);
ok("5. OneMap's, without an error", r.source === "onemap" && r.distance > 1000);

// 6. A cycle or a drive is never swapped for a walk.
fake({ onemap: longPath, osrm: osmShort });
r = await footRoute(from, to, { mode: "cycle" });
ok("6. a cycle: OneMap's, OSM's walk not asked", r.source === "onemap" && asked.foot === 0);

console.log(failures ? `${failures} failed` : "All passed");
process.exit(failures ? 1 : 0);
