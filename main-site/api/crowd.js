// How crowded every MRT and LRT station is now, from LTA's platform crowd density
// (api/_crowd/lta.js): { at, stations: { CC6: "l", NE16: "m", ... } }, l low, m moderate, h high,
// each line's platforms by its own code. For Explorer's stations (js/crowd.js), Navigate's train
// rides, the app and the Telegram bot. LTA reads it every 10 minutes.
import { crowdNow } from "./_crowd/lta.js";

export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  if (req.method === "OPTIONS") return res.status(204).end();
  try {
    const data = await crowdNow();
    if (!data) return res.status(502).json({ error: "Could not reach LTA" });
    res.setHeader("Cache-Control", "s-maxage=60, stale-while-revalidate=120");
    return res.status(200).json(data);
  } catch (err) {
    console.error("crowd:", err);
    return res.status(502).json({ error: "Could not reach LTA" });
  }
}
