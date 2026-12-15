// Short-lived keys for Cloudflare's relay, for Sync (docs/CFTURN-p2p-spec.md). A guest whose
// direct attempt couldn't reach the other device asks for them once (js/p2p.js, and the app's
// flutter/lib/sync/peer.dart), then tries again with the relay in its ICE servers.
//
//   POST {}  → 200 { iceServers, ttl }   Cloudflare's relay servers and their username and key
//            → 403 not this site, 405 not a POST, 503 switched off or not set up, 502 Cloudflare
//              failed. The page takes all of these as no relay, and stays STUN only.
//
// Only pages on the site this is deployed on (its custom domain, .vercel.app, previews and
// `vercel dev`), plus any origins in TURN_ALLOWED_ORIGINS. The origin check stops other websites,
// not scripts: a Vercel Firewall rate limit on this path is the guard (main-site/README.md).
//
// Environment: CF_TURN_KEY_ID and CF_TURN_API_TOKEN (Cloudflare, Realtime > TURN Server);
// optional TURN_ALLOWED_ORIGINS (comma separated, exact) and TURN_DISABLED (any value: off).
// The API token never leaves this function; only iceServers do.

const TTL_SECONDS = 4 * 60 * 60; // longer than the longest session
const CF_URL = (id) =>
  `https://rtc.live.cloudflare.com/v1/turn/keys/${id}/credentials/generate-ice-servers`;

function extraOrigins() {
  return (process.env.TURN_ALLOWED_ORIGINS || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

// Same site always; extra origins only if listed.
function checkOrigin(req) {
  const origin = req.headers.origin || "";
  const host = req.headers["x-forwarded-host"] || req.headers.host || "";
  let originHost = "";
  try { originHost = new URL(origin).host; } catch {}
  if (host && originHost === host) return { ok: true, cross: false, origin };
  if (extraOrigins().includes(origin)) return { ok: true, cross: true, origin };
  return { ok: false };
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Vary", "Origin");

  const check = checkOrigin(req);
  if (!check.ok) return res.status(403).json({ error: "forbidden" });

  // CORS only for listed extra origins
  if (check.cross) {
    res.setHeader("Access-Control-Allow-Origin", check.origin);
    if (req.method === "OPTIONS") {
      res.setHeader("Access-Control-Allow-Methods", "POST");
      res.setHeader("Access-Control-Allow-Headers", "Content-Type");
      res.setHeader("Access-Control-Max-Age", "86400");
      return res.status(204).end();
    }
  }
  if (req.method !== "POST") return res.status(405).json({ error: "method" });

  const { CF_TURN_KEY_ID, CF_TURN_API_TOKEN, TURN_DISABLED } = process.env;
  if (TURN_DISABLED || !CF_TURN_KEY_ID || !CF_TURN_API_TOKEN) {
    return res.status(503).json({ error: "unavailable" });
  }

  try {
    const r = await fetch(CF_URL(CF_TURN_KEY_ID), {
      method: "POST",
      headers: {
        Authorization: `Bearer ${CF_TURN_API_TOKEN}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ ttl: TTL_SECONDS }),
    });
    if (!r.ok) return res.status(502).json({ error: "upstream" });

    const data = await r.json();
    const iceServers = Array.isArray(data.iceServers) ? data.iceServers : [];
    return res.status(200).json({ iceServers, ttl: TTL_SECONDS });
  } catch {
    return res.status(502).json({ error: "upstream" });
  }
}
