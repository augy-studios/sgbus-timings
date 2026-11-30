// How crowded each MRT and LRT station is, from LTA DataMall's platform crowd density: now
// (PCDRealTime, a reading every 10 minutes) and today's forecast (PCDForecast, every half hour).
// LTA has a crowd level for each line's platforms at a station, by that line's code ("CC6",
// "NE16", "STC"), as l (low), m (moderate) or h (high). The same feeds as the owner's MRT Alerts
// (sgmrt-alerts, main-site/api/crowd-*.js), for every line at once.
//
// For api/crowd.js and api/crowd-forecast.js, and api/nav.js, which picks the Circle Line
// shuttle's change by them (js/nav-core/crowd.js). Kept in each warm function: the readings for
// a minute, a forecast for its day.

const LINES = ["CCL", "CEL", "CGL", "DTL", "EWL", "NEL", "NSL", "BPL", "SLRT", "PLRT", "TEL"];
// The line a station code is on, for its forecast.
const LINE_OF = { CC: "CCL", CE: "CEL", CG: "CGL", DT: "DTL", EW: "EWL", NE: "NEL", NS: "NSL", BP: "BPL", SE: "SLRT", SW: "SLRT", STC: "SLRT", PE: "PLRT", PW: "PLRT", PTC: "PLRT", TE: "TEL" };
export const lineOf = (code) => LINE_OF[String(code).toUpperCase().replace(/\d+[A-Z]?$/, "")] || null;

const LEVELS = new Set(["l", "m", "h"]);
// A reading older than this is LTA's feed stuck, not now: the Circle Line Extension's stopped
// in July 2026, when its two stations became the Circle Line's CC33 and CC34.
const STALE_MS = 30 * 60 * 1000;
const NOW_MS = 60 * 1000;
const SLOTS = 48; // half hours in a day
const SG_MS = 8 * 3600 * 1000;

const RETRIES = 2;
const RETRY_MS = 400;
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function dm(path) {
  for (let attempt = 0; ; attempt++) {
    try {
      const r = await fetch(`https://datamall2.mytransport.sg/ltaodataservice/${path}`, {
        headers: { AccountKey: process.env.LTA_ACCOUNT_KEY, accept: "application/json" },
        cache: "no-store",
      });
      if (!r.ok) throw new Error(`${path} failed: ${r.status}`);
      return await r.json();
    } catch (err) {
      if (attempt >= RETRIES) throw err;
      await wait(RETRY_MS * 2 ** attempt);
    }
  }
}

// Every station's crowd level now, as { at, stations: { CC6: "l", ... } }: `at` the newest
// reading's time. A line LTA didn't answer for is left out; null when none answered.
let now = null; // { fetchedAt, data }
let asking = null;
export function normaliseNow(records, ms = Date.now()) {
  const stations = {};
  let at = 0;
  for (const r of records) {
    const level = String(r?.CrowdLevel || "").toLowerCase();
    const end = Date.parse(r?.EndTime || r?.StartTime || "");
    if (!r?.Station || !LEVELS.has(level) || !(end > ms - STALE_MS)) continue;
    stations[String(r.Station).toUpperCase()] = level;
    at = Math.max(at, Date.parse(r.StartTime) || 0);
  }
  return { at: at || null, stations };
}
export async function crowdNow() {
  if (now && Date.now() - now.fetchedAt < NOW_MS) return now.data;
  if (asking) return asking;
  asking = Promise.allSettled(LINES.map((line) => dm(`PCDRealTime?TrainLine=${line}`)))
    .then((got) => {
      const records = got.flatMap((g) => (g.status === "fulfilled" ? g.value?.value || [] : []));
      got.forEach((g, i) => g.status === "rejected" && console.error(`PCDRealTime ${LINES[i]}:`, g.reason));
      if (got.every((g) => g.status === "rejected")) return null;
      const data = normaliseNow(records);
      now = { fetchedAt: Date.now(), data };
      return data;
    })
    .finally(() => { asking = null; });
  return asking;
}

// A line's forecast for today, as { day: "2026-11-29", stations: { CC6: "lllm…" } }: each
// station's 48 half hours from midnight, one letter each, "-" where LTA has none.
const forecasts = new Map(); // line -> { day, data }
const forecastAsking = new Map();
const today = (ms = Date.now()) => new Date(ms + SG_MS).toISOString().slice(0, 10);
export function normaliseForecast(entries, day) {
  const stations = {};
  const start = Date.parse(`${day}T00:00:00+08:00`);
  for (const d of entries) {
    for (const s of d?.Stations || []) {
      const slots = (stations[String(s.Station).toUpperCase()] ||= Array(SLOTS).fill("-"));
      for (const iv of s.Interval || []) {
        const i = Math.floor((Date.parse(iv.Start) - start) / (30 * 60000));
        const level = String(iv.CrowdLevel || "").toLowerCase();
        if (i >= 0 && i < SLOTS && LEVELS.has(level)) slots[i] = level;
      }
    }
  }
  for (const k of Object.keys(stations)) stations[k] = stations[k].join("");
  return { day, stations };
}
async function lineForecast(line) {
  const day = today();
  const kept = forecasts.get(line);
  if (kept?.day === day) return kept.data;
  if (forecastAsking.has(line)) return forecastAsking.get(line);
  const p = (async () => {
    // Up to 500 records a page; a line is 30-odd stations, so most come in one.
    const entries = [];
    for (let skip = 0; ; skip += 500) {
      const page = (await dm(`PCDForecast?TrainLine=${line}&$skip=${skip}`))?.value || [];
      entries.push(...page);
      if (page.length < 500) break;
      await wait(200);
    }
    const data = normaliseForecast(entries, day);
    forecasts.set(line, { day, data });
    return data;
  })().finally(() => forecastAsking.delete(line));
  forecastAsking.set(line, p);
  return p;
}
// Today's forecast for these stations, as { day, stations }: those on a line LTA didn't answer
// for left out.
export async function crowdForecast(codes) {
  const want = [...new Set(codes.map((c) => String(c).trim().toUpperCase()).filter((c) => lineOf(c)))];
  const lines = [...new Set(want.map(lineOf))];
  const got = await Promise.allSettled(lines.map(lineForecast));
  const stations = {};
  got.forEach((g, i) => {
    if (g.status === "rejected") return console.error(`PCDForecast ${lines[i]}:`, g.reason);
    for (const c of want) if (lineOf(c) === lines[i] && g.value.stations[c]) stations[c] = g.value.stations[c];
  });
  return { day: today(), stations };
}
