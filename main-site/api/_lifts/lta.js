// Lifts out of service at MRT and LRT stations, from LTA DataMall's FacilitiesMaintenance (v2),
// the same feed as the owner's MRT Alerts (sgmrt-alerts, main-site/api/facilities.js). LTA lists
// each lift under maintenance: the station's code and name, the lift's ID and the part of the
// station it serves ("Exit A street level - Concourse").
//
// For api/lifts.js, and so for Explorer's station cards and dots, Navigate's train rides and the
// Service Alerts card (js/lifts.js), the app and the Telegram bot. Kept a minute in a warm
// function.

const KEEP_MS = 60 * 1000;
let kept = null; // { fetchedAt, data }
let asking = null;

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

// LTA's words in sentence case, as the rest of the app writes them: "EXIT A1 STREET LEVEL -
// CONCOURSE" is "Exit A1 street level – concourse". Exit letters and lift IDs keep their capitals.
export function tidy(desc) {
  const s = String(desc || "").replace(/\s+/g, " ").trim().replace(/\s-\s/g, " – ");
  if (!s) return "";
  const lower = s.toLowerCase().replace(/\bexit ([a-z]\d*)\b/g, (_, x) => `exit ${x.toUpperCase()}`)
    // A lift's ID ("01L03", "B1"), and the short names LTA writes in capitals.
    .replace(/\b[a-z]*\d[a-z\d]*\b/g, (x) => (/^\d+$/.test(x) ? x : x.toUpperCase()))
    .replace(/\b(pob|mrt|lrt|lta)\b/g, (x) => x.toUpperCase());
  return lower.charAt(0).toUpperCase() + lower.slice(1);
}

// Each lift out of service as { codes, station, id, desc }: `codes` the station's codes as LTA
// gives them ("DT1"; split where it gives more than one), sorted by station then lift.
export function normalise(records) {
  return (Array.isArray(records) ? records : [])
    .map((r) => ({
      codes: String(r?.StationCode || "").toUpperCase().split(/[\s/,]+/).filter(Boolean),
      station: String(r?.StationName || "").trim(),
      id: String(r?.LiftID || "").trim(),
      desc: tidy(r?.LiftDesc),
    }))
    .filter((l) => l.codes.length)
    .sort((a, b) => a.station.localeCompare(b.station) || a.id.localeCompare(b.id));
}

// { at, lifts }; null when LTA can't be reached and nothing's kept.
export async function liftsOut() {
  if (kept && Date.now() - kept.fetchedAt < KEEP_MS) return kept.data;
  if (asking) return asking;
  asking = dm("v2/FacilitiesMaintenance")
    .then((d) => {
      const data = { at: Date.now(), lifts: normalise(d?.value ?? d) };
      kept = { fetchedAt: Date.now(), data };
      return data;
    })
    .catch((err) => {
      console.error("FacilitiesMaintenance:", err);
      return kept?.data ?? null;
    })
    .finally(() => { asking = null; });
  return asking;
}
