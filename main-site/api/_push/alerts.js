// Service Alerts rules for the web app's notifications. The same rules as
// telegram-bot/src/service_alerts.py (a port of sgmrt-alerts' /sub feature);
// keep the two in step.

import { createHash } from 'node:crypto';
import { lineLabel, stationName } from './mrt-stations.js';

// Train service alerts and traffic alerts are chosen separately, each one of:
// 'all': every train status change / every new traffic incident.
// 'disruptions': train updates only while a disruption is active (plus the one
// when it clears) / only the incidents that can stop or reroute a bus.
// 'off': none of that kind.
export const MODES = ['all', 'disruptions', 'off'];

// Station lifts (Augy, 29 November 2026): 'all', every lift that goes out of service or comes
// back; 'mine', only those at the stations of the device's favourite navs (`liftStations`, the
// codes of the stations each one's best way boards, changes at and gets off at, js/favs); 'off'.
export const LIFT_MODES = ['all', 'mine', 'off'];
// A station code as LTA and the rail data write them: "CC6", "NE16", "STC", "TE22A".
export const STATION_CODE_RE = /^[A-Z]{1,3}\d{0,2}[A-Z]?$/;
export const MAX_LIFT_STATIONS = 80;

// A device or chat's choice: { train, traffic, newsfeed, lifts }. Older ones stored one mode for
// train and traffic both, and none for the newsfeed (api/_lib/notices.js): 'all' is every new
// notice and piece of news, 'disruptions' only those that change a bus or train service.
export function modesOf(record) {
  const fallback = MODES.includes(record?.mode) ? record.mode : 'off';
  return {
    train: MODES.includes(record?.train) ? record.train : fallback,
    traffic: MODES.includes(record?.traffic) ? record.traffic : fallback,
    newsfeed: MODES.includes(record?.newsfeed) ? record.newsfeed : 'off',
    lifts: LIFT_MODES.includes(record?.lifts) ? record.lifts : 'off',
  };
}

// LTA incident types, lowercased, that can stop or reroute a bus.
export const BLOCKING_TYPES = new Set([
  'accident',
  'vehicle breakdown',
  'road block',
  'diversion',
  'obstacle',
  'fire',
  'plant failure',
]);

// An incident LTA drops and lists again inside this window is not announced twice.
const SEEN_FOR_MS = 6 * 60 * 60 * 1000;
// An incident still listed has its time noted again only this often, so the state (and its
// write to the store) changes when incidents come and go, not every minute.
const RESEEN_MS = 60 * 60 * 1000;

const hash = (value) => createHash('sha1').update(JSON.stringify(value)).digest('hex');
const EMPTY_HASH = hash([]);

export const isBlocking = (incident) => BLOCKING_TYPES.has(incident.type.trim().toLowerCase());
export const isDisrupted = (status, segments) => status > 1 || segments.length > 0;

export function trainParts(value) {
  const v = value ?? {};
  const status = Number(v.Status) || 1;
  const segments = Array.isArray(v.AffectedSegments) ? v.AffectedSegments : [];
  const notices = Array.isArray(v.Message) ? v.Message : [];
  return { status, segments, notices };
}

const incidentKey = (i) => `${i.type}|${i.message}`;

// Records the train alerts in `state` and returns the update to announce, or
// null when nothing changed. The first poll only records a baseline, so a
// restart doesn't re-announce whatever the status happens to be.
export function diffTrain(state, value) {
  const { status, segments, notices } = trainParts(value);
  const next = { status, segmentsHash: hash(segments), noticesHash: hash(notices) };
  const prev = state.train;
  if (prev && prev.status === next.status && prev.segmentsHash === next.segmentsHash && prev.noticesHash === next.noticesHash) {
    return null;
  }
  state.train = next;
  if (!prev) return null;
  // "Disruptions only" hears it if a disruption is active either side of the
  // change, so it also hears when one clears.
  const wasDisrupted = prev.status > 1 || prev.segmentsHash !== EMPTY_HASH;
  return { value, disruption: wasDisrupted || isDisrupted(status, segments) };
}

// Records the incidents in `state` and returns the ones not seen in the last
// few hours. Empty on the first poll, which only records a baseline.
export function diffTraffic(state, incidents, now = Date.now()) {
  const first = !state.traffic;
  const seen = Object.fromEntries(
    Object.entries(state.traffic?.seen ?? {}).filter(([, t]) => now - t < SEEN_FOR_MS)
  );
  const fresh = [];
  for (const incident of incidents) {
    const key = incidentKey(incident);
    if (!first && !(key in seen)) fresh.push(incident);
    if (!(key in seen) || now - seen[key] >= RESEEN_MS) seen[key] = now;
  }
  state.traffic = { seen };
  return fresh;
}

// A lift as LTA lists it (api/_lifts/lta.js): one key for it while it's out.
const liftKey = (l) => `${l.codes.join('/')}|${l.id}|${l.desc}`;

// Records the lifts out in `state` and returns those gone out of service since the last poll and
// those back in it: { out, back }. Nothing on the first poll, which only records a baseline.
export function diffLifts(state, lifts) {
  const keys = lifts.map(liftKey);
  const prev = state.lifts;
  state.lifts = { keys: [...keys].sort(), lifts };
  if (!prev) return { out: [], back: [] };
  const was = new Set(prev.keys);
  const now = new Set(keys);
  return {
    out: lifts.filter((l) => !was.has(liftKey(l))),
    back: (prev.lifts || []).filter((l) => !now.has(liftKey(l))),
  };
}

// What one device hears of this poll, given its modes, and for lifts 'mine' its stations.
export function updateFor(modes, trainUpdate, newIncidents, liftChange = null, liftStations = []) {
  const train =
    trainUpdate && (modes.train === 'all' || (modes.train === 'disruptions' && trainUpdate.disruption)) ? trainUpdate : null;
  const incidents =
    modes.traffic === 'all' ? newIncidents : modes.traffic === 'disruptions' ? newIncidents.filter(isBlocking) : [];
  const mine = new Set(liftStations);
  const keep = (l) => modes.lifts === 'all' || (modes.lifts === 'mine' && l.codes.some((c) => mine.has(c)));
  const lifts = { out: (liftChange?.out || []).filter(keep), back: (liftChange?.back || []).filter(keep) };
  return { train, incidents, lifts };
}

// "Exit A street level – concourse (lift B2L01)", as js/lifts.js says it.
const liftText = (l) => (l.id ? `${l.desc || 'A lift'} (lift ${l.id})` : l.desc || 'A lift');

// ---------- notification text ----------
// A notification has a title and a few lines of body, so this says what
// happened in a sentence and leaves the detail to the app's Service Alerts card.

const split = (v) => (v ? String(v).split(',').map((s) => s.trim()).filter(Boolean) : []);

function stationRange(codes) {
  const names = codes.map((c) => stationName(c) ?? c);
  if (names.length <= 2) return names.join(' and ');
  return `${names[0]} and ${names[names.length - 1]}`;
}

function trainSentence(value) {
  const { status, segments, notices } = trainParts(value);
  if (!isDisrupted(status, segments)) {
    return notices.length
      ? `Trains running normally. ${String(notices[0].Content ?? '').trim()}`
      : 'All train services are running normally again.';
  }
  return segments
    .map((seg) => {
      const stations = split(seg.Stations);
      const where = stations.length ? ` between ${stationRange(stations)}` : '';
      const bus = split(seg.FreePublicBus).length ? ', free buses running' : '';
      return `${lineLabel(seg.Line ?? '?')} disrupted${where}${bus}.`;
    })
    .join(' ');
}

export function notificationFor(train, incidents, lifts = { out: [], back: [] }) {
  const parts = [];
  if (train) parts.push(trainSentence(train.value));
  // Lifts: up to three said, the rest counted.
  const liftLines = [
    ...lifts.out.map((l) => `Lift out of service at ${l.station}: ${liftText(l)}.`),
    ...lifts.back.map((l) => `Lift working again at ${l.station}: ${liftText(l)}.`),
  ];
  parts.push(...liftLines.slice(0, 3));
  if (liftLines.length > 3) parts.push(`And ${liftLines.length - 3} more lift change${liftLines.length > 4 ? 's' : ''}.`);
  if (incidents.length) {
    parts.push(incidents[0].message);
    if (incidents.length > 1) parts.push(`And ${incidents.length - 1} more traffic incident${incidents.length > 2 ? 's' : ''}.`);
  }

  let title = 'Service Alerts';
  const kinds = [train, incidents.length, liftLines.length].filter(Boolean).length;
  if (kinds === 1 && train) {
    const { status, segments } = trainParts(train.value);
    title = isDisrupted(status, segments) ? 'Train disruption' : 'Train service update';
  } else if (kinds === 1 && incidents.length) {
    title = incidents.length === 1 ? `New ${incidents[0].type.toLowerCase()}` : `${incidents.length} new traffic incidents`;
  } else if (kinds === 1) {
    title = !lifts.back.length ? (lifts.out.length === 1 ? 'Lift out of service' : `${lifts.out.length} lifts out of service`)
      : !lifts.out.length ? (lifts.back.length === 1 ? 'Lift working again' : `${lifts.back.length} lifts working again`)
      : 'Station lifts';
  }

  return { title, body: parts.join('\n') };
}
