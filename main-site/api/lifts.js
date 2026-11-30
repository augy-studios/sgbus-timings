// Lifts out of service at MRT and LRT stations now (api/_lifts/lta.js): { at, lifts: [{ codes,
// station, id, desc }] }. For Explorer, Navigate and the Service Alerts card (js/lifts.js), the
// app and the Telegram bot.
import { liftsOut } from "./_lifts/lta.js";

export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  if (req.method === "OPTIONS") return res.status(204).end();
  const data = await liftsOut();
  if (!data) return res.status(502).json({ error: "Could not reach LTA" });
  res.setHeader("Cache-Control", "s-maxage=60, stale-while-revalidate=120");
  return res.status(200).json(data);
}
