// The command line's crowd levels and lifts out of service (main-site/js/sgbus-core.js), as the
// web app has them: `sgbus trains` starts with how crowded each line is and the station's lifts out,
// and `sgbus alerts` has Station lifts between Trains and Traffic. Against a stand-in for the site
// on this machine (SGBUS_SITE); nothing is fetched from outside.
//
//   node scripts/cli-crowd-lifts-test.mjs
import { createServer } from "node:http";
import { execFile } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";

const run = promisify(execFile);
let fails = 0;
const ok = (name, cond, extra = "") => { console.log(`${cond ? "PASS" : "FAIL"} ${name}${!cond && extra ? ` :: ${extra}` : ""}`); if (!cond) fails++; };

const now = Date.now();
const day = new Date(now + 8 * 3600000).toISOString().slice(0, 10);
const start = Date.parse(`${day}T00:00:00+08:00`);
const sec = Math.floor((now - start) / 1000);
const LIFTS = [
  { codes: ["DT26"], station: "MacPherson", id: "B2L01", desc: "Exit A street level – concourse" },
  { codes: ["NE9"], station: "Boon Keng", id: "", desc: "Platform – concourse" },
];
const answers = {
  "/api/trains": { day, start, now: sec, live: false, platforms: [{ id: "CC10_A", code: "CC10", line: "CC", platform: "A", heads: ["Dhoby Ghaut"], ways: [["CC9"]], trains: [[sec + 120, 0, 0, 0], [sec + 600, 0, 0, 0]], first: null }] },
  "/api/crowd": { at: now - 5 * 60000, stations: { CC10: "l", DT26: "h" } },
  "/api/crowd-forecast": { day, stations: { CC10: `${"l".repeat(16)}hh${"l".repeat(30)}` } },
  "/api/lifts": { at: now, lifts: LIFTS },
  "/api/service-alerts": { train: { Status: 1, AffectedSegments: [], Message: [] }, traffic: [], lifts: LIFTS, fetchedAt: now },
};
// The stations, as the site serves them, so a code finds its whole station (CC10 is MacPherson,
// CC10 and DT26).
answers["/data/rail-stations.json"] = JSON.parse(readFileSync(new URL("../main-site/data/rail-stations.json", import.meta.url), "utf8"));
// Bus stops, for the search by a station's name in Chinese, Tamil or pinyin (js/station-search.js).
answers["/api/bus-stops"] = [
  { c: "84009", n: "Bedok Int", r: "Bedok Central", la: 1.324, lo: 103.93 },
  { c: "84031", n: "Bedok Stn Exit A", r: "New Upp Changi Rd", la: 1.32, lo: 103.93 },
  { c: "84349", n: "Opp Bedok Mall", r: "Bedok North Ave 4", la: 1.325, lo: 103.929 },
];
const server = createServer((req, res) => {
  const body = answers[new URL(req.url, "http://x").pathname];
  res.writeHead(body ? 200 : 404, { "content-type": "application/json" });
  res.end(JSON.stringify(body ?? {}));
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const site = `http://127.0.0.1:${server.address().port}`;
const home = mkdtempSync(join(tmpdir(), "sgbus-cli-"));
const sgbus = (...args) => run(process.execPath, [fileURLToPath(new URL("../cli/sgbus.js", import.meta.url)), ...args], {
  env: { ...process.env, SGBUS_SITE: site, HOME: home, XDG_CONFIG_HOME: join(home, "c"), XDG_CACHE_HOME: join(home, "k"), USERPROFILE: home, APPDATA: join(home, "a"), LOCALAPPDATA: join(home, "l"), NO_COLOR: "1" },
}).then((r) => r.stdout);

try {
  const t = await sgbus("trains", "CC10");
  ok("trains: how crowded each line is now, with today's busiest", /How crowded/.test(t) && /CC10\s+Low now · busiest today around 08:00/.test(t) && /DT26\s+High now/.test(t), t);
  ok("trains: LTA's time", /LTA's crowd levels at \d\d:\d\d, read every 10 minutes\./.test(t), t);
  ok("trains: the station's lift out, by what it serves", /1 lift out of service/.test(t) && /Exit A street level – concourse \(lift B2L01\)/.test(t) && !/Boon Keng/.test(t), t);
  ok("trains: then its trains", t.indexOf("How crowded") < t.indexOf("Timetable times from LTA") && /CC towards Dhoby Ghaut/.test(t), t);
  const a = await sgbus("alerts");
  ok("alerts: Station lifts between Trains and Traffic", a.indexOf("Trains") < a.indexOf("Station lifts") && a.indexOf("Station lifts") < a.indexOf("Traffic"), a);
  answers["/api/crowd"].stations = { ...answers["/api/crowd"].stations, EW16: "l", NE3: "l", TE17: "l" };
  answers["/api/crowd-forecast"].stations = { EW16: "l".repeat(48), NE3: "l".repeat(48), TE17: "l".repeat(48) };
  const o = await sgbus("trains", "EW16");
  ok("trains: an interchange whose lines match, one line for them all", /EW16, NE3, TE17\s+Low now · not crowded at any time today/.test(o) && (o.match(/Low now/g) || []).length === 1, o);
  ok("alerts: how many and each", /2 lifts out of service/.test(a) && /Boon Keng NE9\s+Platform – concourse/.test(a), a);
  // A station by its Chinese name, pinyin or Tamil in Latin letters: its trains, and the stops named after it.
  ok("trains 勿洛: Bedok, by its Chinese name", /Trains at Bedok/.test(await sgbus("trains", "勿洛")));
  ok("trains wuluo: by its pinyin", /Trains at Bedok/.test(await sgbus("trains", "wuluo")));
  const f = await sgbus("find", "勿洛");
  ok("find 勿洛: the stops named after Bedok station, numbered to pick from", /Bus stops at Bedok MRT station/.test(f) && /84009/.test(f) && /84031/.test(f) && !/84349/.test(f) && /1\./.test(f), f);
  ok("find pitok: Tamil in Latin letters, the same", /84031/.test(await sgbus("find", "pitok")));
} finally {
  server.close();
}
console.log(fails ? `${fails} failed` : "all passed");
process.exit(fails ? 1 : 0);
