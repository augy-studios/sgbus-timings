// Point-to-point journeys by bus and train: GET /api/nav?from=lat,lng&to=lat,lng, and
// optionally &when=leave|arrive&at=2026-10-09T08:30 (Singapore time) to leave at or arrive by
// a time rather than now, &restricted=1 for Settings' Restricted areas, and &customs=15|30|45|60
// for Settings' Immigration time (otherwise by the time of day, _nav/when.js). A bus leg across
// the Causeway lists where to get off for immigration and the minutes counted, as `customs`.
//
// Setting off now (or within LIVE_MIN), buses are timed by the traffic right now, each bus leg
// says if it's near its last bus or slowed by traffic (and why), and walking and cycling the
// whole way are given where they might compete, cycling only with &bike=1, and driving it
// always (_nav/live.js). No bus is boarded or left at a stop LTA says it's skipping
// (_nav/skips.js). Each train leg says when its last train leaves, if the one you'd catch is one
// of the day's last three that reach where you get off (_nav/last-trains.js).
//
// Answers { options: [...], alerts: { lines }, when: { mode, ms }, traffic: { at } | null,
// others: { walk?, cycle?, drive? } }, each option { minutes, mix, routes, legs, onemapMinutes?,
// source? }, quickest first. The router is
// _nav/router.js, riding only what's running at the time (_nav/when.js), planned for the time
// by js/nav-core/plan.js, which the phone plans offline with too; OneMap checks its
// options (_nav/onemap-check.js), and any it adds with a bus that won't be running are dropped
// (_nav/live.js, running); train legs on a line LTA reports as disrupted are flagged.
//
// &via=lat,lng adds one stop on the way (Navigate's Add a stop, _nav/via.js): each option then
// rides both halves in turn, with `via` { leg, minutes } saying where the stop comes, and the
// answer has `via` { lat, lng } and no `others`. Without it, the answer is as it always was.
//
// The Telegram bot's /nav calls this too, with BOT_API_TOKEN, so the two always agree.

import { fetchTrainAlerts } from "./_push/lta.js";
import { rateLimited, storeConfigured } from "./_push/store.js";
import { getGraph, originOf } from "./_nav/network.js";
import { GUESS_MIN, planFor, planViaFor } from "../js/nav-core/plan.js";
import { checkWithOneMap } from "./_nav/onemap-check.js";
import { readWhen } from "./_nav/when.js";
import { annotate, othersFor, running, withTraffic } from "./_nav/live.js";
import { joinWays } from "./_nav/via.js";
import { notSkipped, withoutSkips } from "./_nav/skips.js";
import { busSkips } from "./_push/alerts.js";
import { lastTrains } from "./_nav/last-trains.js";
import { getTimetable } from "./trains.js";
import { getTraffic } from "./_lib/traffic.js";
import { crowdNow } from "./_crowd/lta.js";
import { inNavArea, AREA_WORDS } from "./_nav/area.js";

const RATE_LIMIT = 30; // navs per IP per minute
// A time can be picked up to a week ahead (the pickers offer seven days), and a minute or
// two behind, for one picked just before the clock ticked over.
const AHEAD_MS = 8 * 86400000;
const BEHIND_MS = 2 * 60000;
// Setting off within this many minutes counts as now, for the live traffic and walking,
// cycling or driving instead.
const LIVE_MIN = 30;
// How long a plan waits, once made, for LTA's train timetable (for the last trains), which a
// newly started function fetches while it plans. Past this, the plan goes without them.
const TIMETABLE_WAIT_MS = 3000;
// How long a plan waits for LTA's crowd levels, for where the Circle Line's loop changes to the
// Dhoby Ghaut shuttle (js/nav-core/crowd.js). Kept for a minute once had; past this, the plan
// goes without them, changing at the first station in order.
const CROWD_WAIT_MS = 1500;
const crowdSoon = () => (process.env.LTA_ACCOUNT_KEY
  ? Promise.race([crowdNow().then((c) => c?.stations ?? null).catch(() => null), new Promise((r) => setTimeout(() => r(null), CROWD_WAIT_MS))])
  : Promise.resolve(null));

// The ways with a stop on the way: OneMap checks each half from when it sets off, three calls
// a half, and the best of each are joined.
async function viaWays(graph, from, via, to, when, own, shuttles, crowd, prefer) {
  const { first, second, fits } = planViaFor(graph, from, via, to, when, own, shuttles, crowd, prefer);
  const [one, two] = await Promise.all([
    checkWithOneMap(first.options, from, via, new Date(first.setOff)),
    checkWithOneMap(second.options, via, to, new Date(second.setOff)),
  ]);
  const options = joinWays(one.options, two.options, via, { fits });
  const setOff = when.mode === "arrive" ? when.ms - (options[0]?.minutes ?? GUESS_MIN) * 60000 : when.ms;
  return { options, checked: one.checked || two.checked, setOff };
}

// LTA's line codes in TrainServiceAlerts, to the router's. The Changi Airport branch is
// part of the East-West Line, so trouble on one is flagged on both.
const LTA_LINES = {
  EWL: ["EW", "CG"], CGL: ["CG"], NSL: ["NS"], NEL: ["NE"], CCL: ["CC"], DTL: ["DT"], TEL: ["TE"],
  BPL: ["BP"], STL: ["SK"], SKL: ["SK"], PTL: ["PG"], PGL: ["PG"],
};

// &pfrom= and &pto=: the preferred stops of the saved places at each end, as bus stop codes
// with commas (js/ways.js, preferredStopsFor). Up to MAX_PREFER; anything else is ignored.
const MAX_PREFER = 20;
const stopCodes = (text) => [...new Set(String(text || "").split(",").filter((c) => /^\d{5}$/.test(c)))].slice(0, MAX_PREFER);

function point(text) {
  const [lat, lng] = String(text || "").split(",").map(Number);
  return Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null;
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  const from = point(req.query.from);
  const to = point(req.query.to);
  if (!from || !to) return res.status(400).json({ error: "from and to must be lat,lng" });
  if (!inNavArea(from) || !inNavArea(to)) return res.status(400).json({ error: `Both ends have to be in ${AREA_WORDS}` });
  const when = readWhen(req.query.when, req.query.at);
  if (!when) return res.status(400).json({ error: "at must be a time like 2026-10-09T08:30" });
  if (when.ms < Date.now() - BEHIND_MS) return res.status(400).json({ error: "That time has already passed. Pick a later one, or Leave now." });
  if (when.ms > Date.now() + AHEAD_MS) return res.status(400).json({ error: "Pick a time within the next week." });
  // A stop on the way, if there's one.
  const via = req.query.via ? point(req.query.via) : null;
  if (req.query.via && !via) return res.status(400).json({ error: "via must be lat,lng" });
  if (via && !inNavArea(via)) return res.status(400).json({ error: `The stop has to be in ${AREA_WORDS}` });

  const bot = process.env.BOT_API_TOKEN && req.headers.authorization === `Bearer ${process.env.BOT_API_TOKEN}`;
  if (!bot && storeConfigured()) {
    const ip = req.headers["x-real-ip"] || String(req.headers["x-forwarded-for"] || "").split(",")[0].trim() || "unknown";
    try {
      if (await rateLimited(`nav:${ip}`, RATE_LIMIT)) return res.status(429).json({ error: "Too many requests. Try again in a minute." });
    } catch {}
  }

  try {
    const live = when.mode !== "arrive" && Math.abs(when.ms - Date.now()) <= LIVE_MIN * 60000;
    // Fetched alongside the plan, kept for six hours (api/trains.js); none without the key.
    const timetable = process.env.LTA_ACCOUNT_KEY ? getTimetable().catch(() => null) : Promise.resolve(null);
    const [graph, alerts, traffic, crowd] = await Promise.all([
      // &restricted=1: Settings' Restricted areas, riding to and through the stops behind a
      // checkpoint (_nav/network.js).
      getGraph(originOf(req), { open: req.query.restricted === "1" }),
      process.env.LTA_ACCOUNT_KEY ? fetchTrainAlerts(process.env.LTA_ACCOUNT_KEY).catch(() => null) : null,
      live ? getTraffic() : null,
      // Only for setting off about now: crowds later are anyone's guess.
      live ? crowdSoon() : null,
    ]);
    const own = ["15", "30", "45", "60"].includes(req.query.customs) ? Number(req.query.customs) : null;
    // &shuttles=paid: Settings' Shuttle buses on Free and paid; otherwise free ones only
    // (js/nav-core/campus.js, rideable).
    const shuttles = { paid: req.query.shuttles === "paid" };
    const prefer = { from: stopCodes(req.query.pfrom), to: stopCodes(req.query.pto) };
    // The stops buses are skipping now, by LTA's bus messages: no way gets on or off there. Only for
    // setting off about now, as a diversion rarely lasts.
    const skips = live ? busSkips(alerts) : [];
    const planned = withoutSkips(traffic ? withTraffic(graph, traffic) : graph, skips);
    let options, checked, others, setOff;
    if (via) {
      // Walking, cycling or driving the whole way would skip the stop, so none is offered.
      ({ options, checked, setOff } = await viaWays(planned, from, via, to, when, own, shuttles, crowd, prefer));
      others = {};
    } else {
      const ours = planFor(planned, from, to, when, own, shuttles, crowd, prefer);
      const best = ours.options.find((o) => !o.walkOnly)?.minutes ?? GUESS_MIN;
      setOff = ours.setOff;
      [{ options, checked }, others] = await Promise.all([
        checkWithOneMap(ours.options, from, to, new Date(setOff)),
        live ? othersFor(from, to, best, { bike: req.query.bike === "1" }).catch(() => ({})) : {},
      ]);
    }
    options = notSkipped(running(options, { graph, setOff }), skips);
    annotate(options, { graph, traffic, setOff });
    let waited;
    const index = await Promise.race([timetable, new Promise((r) => { waited = setTimeout(r, TIMETABLE_WAIT_MS, null); })]);
    clearTimeout(waited);
    if (index) {
      try {
        lastTrains(options, { index, setOff });
      } catch (err) {
        // The plan goes without them rather than not at all.
        console.error("nav last trains:", err);
      }
    }

    // Lines LTA reports trouble on, as the router's line codes.
    const disrupted = new Set((alerts?.AffectedSegments || []).flatMap((s) => LTA_LINES[s.Line] || []));
    for (const o of options) {
      for (const leg of o.legs) if (leg.mode === "train" && disrupted.has(leg.route)) leg.disrupted = true;
      o.disrupted = o.legs.some((l) => l.disrupted);
    }

    return res.status(200).json({
      options, onemap: checked, alerts: { lines: [...disrupted] }, when: { mode: when.mode, ms: when.ms },
      traffic: traffic ? { at: traffic.at } : null, others, ...(via && { via }),
    });
  } catch (err) {
    console.error("nav failed:", err);
    return res.status(502).json({ error: "Couldn't plan that right now. Please try again." });
  }
}
