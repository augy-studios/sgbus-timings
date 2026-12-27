// The command line's preferred stops on a place (main-site/js/sgbus-core.js, `sgbus place
// stops`), as the web app has them: the stops within 400 m to pick from, kept by their codes and
// cleared with none, shown on `sgbus places`, and sent to /api/nav as pfrom and pto, a way
// through one tagged ★ Your stop. Against a stand-in for the site on this machine
// (SGBUS_SITE); nothing is fetched from outside.
//
//   node scripts/cli-place-stops-test.mjs
import { createServer } from "node:http";
import { execFile } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";

const run = promisify(execFile);
let fails = 0;
const ok = (name, cond, extra = "") => { console.log(`${cond ? "PASS" : "FAIL"} ${name}${!cond && extra ? ` :: ${extra}` : ""}`); if (!cond) fails++; };

const north = (m) => m / 111195;
const STOPS = [
  { c: "11111", n: "Near Home", r: "Home St", la: 1.3 + north(100), lo: 103.77 },
  { c: "22222", n: "Mid Home", r: "Home St", la: 1.3 - north(250), lo: 103.77 },
  { c: "44444", n: "Far Home", r: "Home St", la: 1.3 - north(600), lo: 103.77 },
  { c: "55555", n: "Gym Stop", r: "Gym Rd", la: 1.34, lo: 103.8 },
];
const leg = (route, from, to) => ({ mode: "bus", route, from: { kind: "stop", code: from, name: from }, to: { kind: "stop", code: to, name: to }, stops: 5, minutes: 15, wait: 5, board: 3, path: [[1.3, 103.77], [1.34, 103.8]], names: [from, to], codes: [from, to] });
const walk = (m) => ({ mode: "walk", metres: m, minutes: Math.round(m / 60), to: { kind: "place" } });
const asked = [];
const server = createServer((req, res) => {
  const url = new URL(req.url, "http://x");
  let body = null;
  if (url.pathname === "/api/bus-stops") body = STOPS;
  if (url.pathname === "/api/nav") {
    asked.push(url.searchParams);
    body = {
      options: [
        { minutes: 25, mix: "B", routes: ["10"], legs: [walk(100), leg("10", "11111", "55555"), walk(50)] },
        { minutes: 30, mix: "B", routes: ["20"], legs: [walk(250), leg("20", "22222", "55555"), walk(50)] },
      ],
      onemap: false, alerts: { lines: [] }, when: { mode: "leave", ms: Date.now() }, traffic: null, others: {},
    };
  }
  res.writeHead(body ? 200 : 404, { "content-type": "application/json" });
  res.end(JSON.stringify(body ?? {}));
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const site = `http://127.0.0.1:${server.address().port}`;
const home = mkdtempSync(join(tmpdir(), "sgbus-cli-"));
const sgbus = (...args) => run(process.execPath, [fileURLToPath(new URL("../cli/sgbus.js", import.meta.url)), ...args], {
  env: { ...process.env, SGBUS_SITE: site, HOME: home, XDG_CONFIG_HOME: join(home, "c"), XDG_CACHE_HOME: join(home, "k"), USERPROFILE: home, APPDATA: join(home, "a"), LOCALAPPDATA: join(home, "l"), NO_COLOR: "1" },
}).then((r) => r.stdout, (e) => `${e.stdout}${e.stderr}`);

try {
  await sgbus("place", "set", "home", "1.3,103.77");
  await sgbus("place", "set", "gym", "1.3401,103.8001");
  const list = await sgbus("place", "stops", "home");
  ok("place stops: the stops within 400 m, nearest first", /1\.\s+11111\s+Near Home/.test(list) && /2\.\s+22222\s+Mid Home/.test(list) && !/44444/.test(list), list);
  ok("place stops: how to keep some", /sgbus place stops home 11111 22222/.test(list), list);
  const kept = await sgbus("place", "stops", "home", "22222");
  ok("place stops: kept by code", /Stops at Home: 22222/.test(kept), kept);
  const again = await sgbus("place", "stops", "home");
  ok("place stops: those kept marked", /◆22222/.test(again), again);
  const bad = await sgbus("place", "stops", "home", "123");
  ok("place stops: a code that isn't one is refused", /123 isn't a bus stop code/.test(bad), bad);
  const places = await sgbus("places");
  ok("places: shows them", /Home\s+.*◆ 22222/.test(places), places);
  await sgbus("place", "stops", "gym", "55555");
  const nav = await sgbus("nav", "home", "gym");
  const q = asked.at(-1);
  ok("nav: pfrom and pto sent", q?.get("pfrom") === "22222" && q?.get("pto") === "55555", String(q));
  ok("nav: a way through one tagged Your stop", /★ Your stop/.test(nav), nav);
  const cleared = await sgbus("place", "stops", "home", "none");
  ok("place stops: none clears them", /No stops kept for Home/.test(cleared), cleared);
  await sgbus("place", "set", "gym", "1.35,103.81");
  const moved = await sgbus("places");
  ok("place set: moved, its stops go", /gym\s+1\.35,103\.81\n/.test(moved), moved);
} finally {
  server.close();
}
console.log(fails ? `${fails} failed` : "all passed");
process.exit(fails ? 1 : 0);
