// Places to start or end a nav at: GET /api/places?q=... answers up to 10 of
// { kind: "station" | "stop" | "place", label, sub, code?, lat, lng, fixed? }.
//
// MRT/LRT stations and bus stops are matched here by name or code, stops as the stop search
// matches them, LTA's short forms and all (api/_lib/stop-search.js); anything else, an
// address, a building, a postal code, is OneMap's search. A Google Maps link answers the one
// place it points at (api/_lib/gmaps.js), and typed coordinates or a plus code the one point
// they are (api/_lib/points.js), or a 422 with { error } saying why it can't.
//
// With fix=1, when nothing at all matches, what was probably meant is searched for instead
// (js/spelling.js, and Chinese by its sound, js/station-search.js), and `fixed` on each answer says
// what that was. Only something that shows `fixed` asks for it: a calendar event's place, or
// `sgbus nav`, takes the first answer, and nobody would see that it was a guess.

import { readFileSync } from "node:fs";
import { findMapsLink, MapsLinkError, placeFromMapsLink } from "./_lib/gmaps.js";
import { addressOf, search, titleCase } from "./_lib/onemap.js";
import { findPoint, PointError } from "./_lib/points.js";
import { matchStops } from "./_lib/stop-search.js";
import "../js/spelling.js";
import "../js/station-search.js";
import { getGraph, originOf, rail } from "./_nav/network.js";

const { Spelling, StationSearch } = globalThis;
const { say } = JSON.parse(readFileSync(new URL("../data/rail-names.json", import.meta.url), "utf8"));
StationSearch.use(rail.stations, say);

const LIMIT = 10;
const STOP_LIMIT = 4;

export default async function handler(req, res) {
  const q = String(req.query.q || "").trim();
  if (q.length < 2) return res.status(400).json({ error: "q must be at least 2 characters" });

  const link = findMapsLink(q);
  if (link) {
    try {
      const place = await placeFromMapsLink(link);
      res.setHeader("Cache-Control", "s-maxage=86400");
      return res.status(200).json([place]);
    } catch (err) {
      if (!(err instanceof MapsLinkError)) throw err;
      return res.status(422).json({ error: err.message });
    }
  }

  let point;
  try {
    point = findPoint(q);
  } catch (err) {
    if (!(err instanceof PointError)) throw err;
    return res.status(422).json({ error: err.message });
  }
  if (point) {
    res.setHeader("Cache-Control", "s-maxage=86400");
    return res.status(200).json([point]);
  }

  // The app's language (en, zh-SG, ms, ta): a station found through its name in that language
  // ranks first, and its Chinese or Tamil name goes with it to show (js/station-search.js).
  const lang = ["en", "zh-SG", "ms", "ta"].find((l) => l.toLowerCase() === String(req.query.lang || "").toLowerCase()) || "en";

  const [graph, hits] = await Promise.all([
    getGraph(originOf(req)).catch(() => null),
    search(q).catch(() => null),
  ]);
  const stopNodes = stopsOf(graph);

  let whole = !!hits; // whether OneMap answered each time it was asked
  let answer = answers(q, lang, graph, stopNodes, hits || []);
  const guessing = req.query.fix === "1";
  if (!answer.length && guessing) answer = answers(q, lang, graph, stopNodes, [], true);
  if (!answer.length && guessing && stopNodes.length) {
    const words = Spelling.vocab(stopNodes, StationSearch.all());
    // What a stop or a station is found for, or else OneMap's word on the likeliest, unless OneMap
    // couldn't be asked: what was typed may be right after all.
    const fixed = Spelling.fix(q, words, (text) => answers(text, lang, graph, stopNodes, []).length > 0) || (hits && Spelling.guess(q, words));
    if (fixed) {
      const again = await search(fixed).catch(() => null);
      whole &&= !!again;
      answer = answers(fixed, lang, graph, stopNodes, again || []).map((p) => ({ ...p, fixed }));
    }
  }

  res.setHeader("Cache-Control", whole ? "s-maxage=3600, stale-while-revalidate=86400" : "s-maxage=60");
  return res.status(200).json(answer);
}

// The graph's stops, the same list for as long as the graph is, which the words are kept by.
const stopLists = new WeakMap();
function stopsOf(graph) {
  if (!graph) return [];
  if (!stopLists.has(graph)) stopLists.set(graph, graph.nodes.filter((n) => n.kind === "stop"));
  return stopLists.get(graph);
}

// The answers to one search: `hits` are OneMap's for it. `bySound` takes a station whose Chinese name
// only sounds like it too, with `fixed` on each answer.
function answers(q, lang, graph, stopNodes, hits, bySound = false) {
  const lower = q.toLowerCase();
  const found = graph ? matchStops(graph.nodes, q, STOP_LIMIT) : [];
  const stationHits = StationSearch.match(q, lang).filter((h) => bySound || !h.fixed);
  // A station by its English name or code, or another language's (not pinyin or Tamil in Latin
  // letters for a few letters that already found stops: StationSearch.named).
  const stations = stationHits
    .filter((h) => h.via.includes("en") || StationSearch.named([h], lang, found.length).length)
    .slice(0, 4)
    .map(({ station: s }) => ({ kind: "station", label: `${s.name} station`, sub: s.codes.join(" / "), code: s.codes.join("/"), lat: s.lat, lng: s.lng, ...(s.zh && { zh: s.zh }), ...(s.ta && { ta: s.ta }) }));

  // Stops named after a station that was found by another language's name ("Bedok Stn Exit B").
  const byCode = new Map(stopNodes.map((n) => [n.code, n]));
  const through = StationSearch.named(stationHits, lang, found.length).slice(0, 3).flatMap((h) =>
    StationSearch.stopsNamed(h.station, stopNodes).map((code) => ({ stop: byCode.get(code), station: h.station, device: StationSearch.inLang(h.via, lang) })));
  const stops = StationSearch.combine(found, through, lang, STOP_LIMIT)
    .map((n) => ({ kind: "stop", label: n.name, sub: `Bus stop ${n.code}${n.road ? ` · ${n.road}` : ""}`, code: n.code, lat: n.lat, lng: n.lng, ...(n.via?.zh && { zh: n.via.zh }), ...(n.via?.ta && { ta: n.via.ta }) }));

  const places = hits
    .filter((h) => h.LATITUDE && h.LONGITUDE)
    .slice(0, 6)
    .map((h) => {
      const building = h.BUILDING && h.BUILDING !== "NIL" ? titleCase(h.BUILDING) : "";
      const address = addressOf(h);
      return {
        kind: "place",
        label: building || address,
        sub: [building ? address : "", h.POSTAL && h.POSTAL !== "NIL" ? `Singapore ${h.POSTAL}` : ""].filter(Boolean).join(", "),
        lat: Number(h.LATITUDE),
        lng: Number(h.LONGITUDE),
      };
    });

  // An exact stop code first, then stations, then OneMap's places, then stops by name. The
  // places are what's cut to fit, so the stops keep their room: four stations and six places
  // would otherwise leave none for "blk 29 bahagia", or a stop typed by its own name.
  const exact = stops.filter((s) => s.code === q);
  const heard = StationSearch.fixedName(stationHits);
  const rest = stops.filter((s) => s.code !== q);
  const room = Math.max(0, LIMIT - exact.length - stations.length - rest.length);
  const seen = new Set();
  const out = [...exact, ...stations, ...places.slice(0, room), ...rest].filter((p) => {
    const key = `${p.label}|${p.lat.toFixed(4)}|${p.lng.toFixed(4)}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return out.slice(0, LIMIT).map((p) => (heard ? { ...p, fixed: heard } : p));
}
