// A walking route, for the live map (js/map.js): GET /api/walk?from=lat,lng&to=lat,lng, or a
// cycling one with &mode=cycle, or a driving one with &mode=drive (a trip switched to it,
// js/trip.js). A drive under way adds &heading=degrees, the way it's going, to start on that road.
//
// Answers { distance (metres), minutes, path: [[lat, lng], ...], steps: [{ text, at: [lat,
// lng], distance }], source, roadside?, expressway?, shortcut? }, from OneMap's router, or OSRM's, or a
// straight line, source "line", so the map still points the way. `roadside` is the metres of
// it along a road with no footpath, `expressway` that it stops short of an expressway, and
// `shortcut` that it's OSM's way across a road OneMap went the long way round (api/_lib/foot.js).
//
// The ends are rounded to about 10 m, so routes from much the same place share Vercel's cache.

import { footRoute } from "./_lib/foot.js";
import { inNavArea } from "./_nav/area.js";
import { rateLimited, storeConfigured } from "./_push/store.js";

const RATE_LIMIT = 60; // routes per IP per minute

function parsePoint(v) {
  const m = /^(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)$/.exec(String(v || ""));
  if (!m) return null;
  const lat = Math.round(Number(m[1]) * 1e4) / 1e4;
  const lng = Math.round(Number(m[2]) * 1e4) / 1e4;
  // Singapore or Johor Bahru, where the nav plans (_nav/area.js).
  return inNavArea({ lat, lng }) ? { lat, lng } : null;
}

export default async function handler(req, res) {
  const from = parsePoint(req.query.from);
  const to = parsePoint(req.query.to);
  if (!from || !to) return res.status(400).json({ error: "from and to must be lat,lng in Singapore or Johor Bahru, Malaysia" });

  // Not the Telegram bot's, which draws each live trip's map along the walks from its one address
  // (telegram-bot/src/route_shapes.py).
  const bot = Boolean(process.env.BOT_API_TOKEN) && req.headers.authorization === `Bearer ${process.env.BOT_API_TOKEN}`;
  if (!bot && storeConfigured()) {
    const ip = req.headers["x-real-ip"] || String(req.headers["x-forwarded-for"] || "").split(",")[0].trim() || "unknown";
    try {
      if (await rateLimited(`walk:${ip}`, RATE_LIMIT)) return res.status(429).json({ error: "Too many requests. Try again in a minute." });
    } catch { /* the limit's a nicety; the route still goes */ }
  }

  const mode = ["cycle", "drive"].includes(req.query.mode) ? req.query.mode : "walk";
  const h = Number(req.query.heading);
  const heading = req.query.heading != null && Number.isFinite(h) && h >= 0 && h <= 360 ? Math.round(h) % 360 : null;
  const out = await footRoute(from, to, { mode, heading });
  // A real route is the same tomorrow; a straight line is only kept a minute, to try again.
  res.setHeader("Cache-Control", out.source === "line" ? "public, s-maxage=60" : "public, s-maxage=86400, stale-while-revalidate=604800");
  return res.status(200).json(out);
}
