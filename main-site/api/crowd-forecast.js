// Today's crowd forecast at stations, from LTA's platform crowd density forecast
// (api/_crowd/lta.js): ?codes=CC6,DT26 gives { day, stations: { CC6: "lllm…" } }, each station's
// 48 half hours from midnight, one letter each (l, m, h, or "-" where LTA has none). For
// Explorer's station cards (js/crowd.js), the app and the Telegram bot. It doesn't change in the
// day, so it's kept at the edge for an hour.
import { crowdForecast } from "./_crowd/lta.js";

const MAX_CODES = 12;

export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  if (req.method === "OPTIONS") return res.status(204).end();
  const codes = String(req.query.codes || "").split(",").map((c) => c.trim()).filter(Boolean).slice(0, MAX_CODES);
  if (!codes.length) return res.status(400).json({ error: "codes is required, e.g. ?codes=CC6,DT26" });
  try {
    const data = await crowdForecast(codes);
    res.setHeader("Cache-Control", Object.keys(data.stations).length ? "s-maxage=3600, stale-while-revalidate=3600" : "no-store");
    return res.status(200).json(data);
  } catch (err) {
    console.error("crowd-forecast:", err);
    return res.status(502).json({ error: "Could not reach LTA" });
  }
}
