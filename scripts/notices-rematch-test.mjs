// The newsfeed's notices (main-site/api/_lib/notices.js) matched again when LTA lists a new bus or
// stop: a poster for a new short trip (35A) or new stops comes out before LTA lists them, so its
// text is kept and matched again once they're listed, without fetching it again. A notice kept
// before its text was is fetched once more; at most 24 are fetched a run. Stand-ins for the site,
// LTA and Redis; nothing fetched.
//
//   node scripts/notices-rematch-test.mjs
import assert from "node:assert/strict";

process.env.KV_REST_API_URL = "https://redis.test";
process.env.KV_REST_API_TOKEN = "test";

const ORIGIN = "https://site.test";
const LTA_PAGE = "https://www.lta.gov.sg/content/ltagov/en/map/announcement.html";
const NOW = Date.parse("2026-12-07T04:00:00Z");

// The lists as the site gives them: 1,200 stops and 150 buses, so they don't look short.
const baseStops = Array.from({ length: 1200 }, (_, i) => String(10000 + i));
const baseBuses = Array.from({ length: 150 }, (_, i) => String(i + 1));
let stops = [...baseStops, "84009", "84031", "27211"];
let buses = [...baseBuses, "179", "179A", "179B"];

const store = new Map();
const docs = {
  "https://www.lta.gov.sg/x/35a.html": "<p>Introduction of new short trip Service 35A from Bedok Int 84009 to 84031. Services 35 and 35A will serve Bedok North.</p>",
  "https://www.lta.gov.sg/x/179.html": "<p>Services 179, 179A and 179B will call at 27111 School of Biological Science, after 27211.</p>",
  "https://www.lta.gov.sg/x/old.html": "<p>Services 10 &amp; 12 skip 10005.</p>",
};
for (let i = 0; i < 26; i++) docs[`https://www.lta.gov.sg/x/t${i}.html`] = `<p>Services 2 and 3 skip ${10100 + i}.</p>`;
const fetched = [];

globalThis.fetch = async (url, opts = {}) => {
  url = String(url);
  const json = (v) => new Response(JSON.stringify(v), { headers: { "content-type": "application/json" } });
  if (url === "https://redis.test") {
    const [cmd, key, value] = JSON.parse(opts.body);
    if (cmd === "GET") return json({ result: store.get(key) ?? null });
    if (cmd === "SET") { store.set(key, value); return json({ result: "OK" }); }
    return json({ result: null });
  }
  if (url === `${ORIGIN}/api/bus-stops`) return json(stops.map((c) => ({ c })));
  if (url === `${ORIGIN}/api/bus-routes`) return json({ services: Object.fromEntries(buses.map((b) => [b, {}])) });
  if (url === LTA_PAGE) {
    const row = (date, href, title) => `<tr><td>${date}</td><td><a href="${href}">${title}</a></td></tr>`;
    return new Response(`<h5>Bus service changes</h5><table>${row("13 Dec 2026", "/x/35a.html", "Introduction of New Short Trip Service 35A")}${row("27 Dec 2026", "/x/179.html", "Additional calling bus stop along Nanyang Drive")}${row("1 Dec 2026", "/x/old.html", "Changes to Services 10 and 12")}</table>` +
      `<h5>Temporary bus changes</h5><table>${Array.from({ length: 26 }, (_, i) => row("20 Dec 2026", `/x/t${i}.html`, `Temporary diversion ${i + 1}`)).join("")}</table>`, { headers: { "content-type": "text/html" } });
  }
  if (docs[url]) {
    fetched.push(url);
    return new Response(docs[url], { headers: { "content-type": "text/html" } });
  }
  return new Response("", { status: 503 });
};

const { refreshNotices, getNotices } = await import("../main-site/api/_lib/notices.js");
const { createHash } = await import("node:crypto");
const idOf = (s) => createHash("sha1").update(s).digest("hex").slice(0, 12);
const quiet = console.warn;
console.warn = () => {};

let passed = 0;
const test = async (name, fn) => { await fn(); passed++; console.log(`ok - ${name}`); };
const byTitle = async (title) => (await getNotices()).items.find((n) => n.title === title);
const T35A = "Introduction of New Short Trip Service 35A";
const T179 = "Additional calling bus stop along Nanyang Drive";
const TOLD = "Changes to Services 10 and 12";

// A notice read before its text was kept: only what was found in it, against older lists.
const oldId = idOf("https://www.lta.gov.sg/x/old.html" + TOLD);
store.set("sgbus:notices", JSON.stringify({ at: NOW - 3600000, items: [{ source: "lta", kind: "change", title: TOLD, url: "https://www.lta.gov.sg/x/old.html", from: "2026-12-01", to: null, modes: ["bus"], id: oldId, seen: NOW - 86400000, services: ["10"], stops: null, codes: [], read: true }] }));
store.set(`sgbus:notices:doc:${idOf("https://www.lta.gov.sg/x/old.html")}`, JSON.stringify({ services: ["10"], stops: null, codes: [] }));

await test("first run: at most 24 fetched; a poster's new bus and stop aren't matched while LTA doesn't list them", async () => {
  await refreshNotices(ORIGIN, NOW);
  assert.equal(fetched.length, 24);
  assert.ok(fetched.includes("https://www.lta.gov.sg/x/35a.html") && fetched.includes("https://www.lta.gov.sg/x/old.html"), "the newest first, and the one kept before its text was");
  const n35 = await byTitle(T35A);
  assert.ok(!n35.services.includes("35A"));
  assert.deepEqual(n35.codes, ["84009", "84031"]);
  const n179 = await byTitle(T179);
  assert.deepEqual(n179.codes, ["27211"]);
  assert.deepEqual(n179.services.sort(), ["179", "179A", "179B"]);
  const old = await byTitle(TOLD);
  assert.deepEqual(old.services.sort(), ["10", "12"], "read again from its text");
  assert.equal(typeof JSON.parse(store.get(`sgbus:notices:doc:${idOf("https://www.lta.gov.sg/x/35a.html")}`)).body, "string", "its text is kept");
});

await test("next run: the rest fetched, nothing read twice", async () => {
  fetched.length = 0;
  await refreshNotices(ORIGIN, NOW + 3600000);
  assert.equal(fetched.length, 5);
  fetched.length = 0;
  await refreshNotices(ORIGIN, NOW + 7200000);
  assert.equal(fetched.length, 0);
});

await test("LTA lists 35A and 27111: matched again from the kept text, nothing fetched", async () => {
  buses = [...buses, "35A"];
  stops = [...stops, "27111"];
  fetched.length = 0;
  await refreshNotices(ORIGIN, NOW + 10800000);
  assert.equal(fetched.length, 0);
  const n35 = await byTitle(T35A);
  assert.ok(n35.services.includes("35A"), "35A, from the title and the poster");
  assert.deepEqual((await byTitle(T179)).codes, ["27111", "27211"]);
  assert.ok((await byTitle("Temporary diversion 26")).read);
});

await test("lists that look short stop the run, so notices aren't matched against too little", async () => {
  const had = stops;
  stops = ["84009"];
  await assert.rejects(refreshNotices(ORIGIN, NOW + 14400000), /look short/);
  stops = had;
  assert.ok((await byTitle(T35A)).services.includes("35A"));
});

console.warn = quiet;
console.log(`\n${passed} passed`);
