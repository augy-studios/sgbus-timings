// Run by Vercel Cron every minute (vercel.json): polls LTA's train alerts, traffic incidents and
// lifts out of service at stations, and pushes what changed to every device with Service Alerts
// on, filtered by its train, buses, traffic and lifts modes (the bus messages are in the train
// alerts, taken out of the train state: api/_push/alerts.js). A device that sent `split` is sent
// one push per kind, with its kind; the others one combined push (lifts 'mine' by its stations). The rules are api/_push/alerts.js, the same as the Telegram bot's
// (telegram-bot/src/service_alerts.py), which polls for its own subscribers.

import webpush from 'web-push';
import { sendPush } from '../_push/send.js';
import { diffBuses, diffLifts, diffTraffic, diffTrain, modesOf, notificationFor, notificationsByKind, updateFor } from '../_push/alerts.js';
import { liftsOut } from '../_lifts/lta.js';
import { fetchTrafficIncidents, fetchTrainAlerts } from '../_push/lta.js';
import { devices, getStates, setState, storeConfigured, takeLock } from '../_push/store.js';

// A push the device can't receive within this many seconds is dropped: an alert about a
// jam from yesterday is worse than none.
const PUSH_TTL = 30 * 60;
// Sends in flight at once, so a long device list doesn't open thousands of connections.
const SEND_BATCH = 50;
// Longer than a poll ever takes, shorter than the minute between them.
const LOCK_SECONDS = 55;

export default async function handler(req, res) {
  // Vercel Cron sends CRON_SECRET as a bearer token; nobody else can make the server poll.
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.authorization !== `Bearer ${secret}`) {
    return res.status(401).json({ error: 'unauthorized' });
  }

  const { VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT, LTA_ACCOUNT_KEY } = process.env;
  if (!storeConfigured() || !VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY || !VAPID_SUBJECT || !LTA_ACCOUNT_KEY) {
    return res.status(503).json({ error: 'Service Alerts are not set up: see SERVICE-ALERTS-SETUP.md' });
  }
  webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);

  // A poll that overran is still sending; this one would announce the same changes again. The
  // lock lapses by itself before the next minute's poll.
  if (!(await takeLock('poll', LOCK_SECONDS))) return res.status(200).json({ skipped: 'a poll is already running' });
  try {
    return res.status(200).json(await poll(LTA_ACCOUNT_KEY));
  } catch (err) {
    console.error('poll failed:', err);
    return res.status(500).json({ error: 'poll failed' });
  }
}

async function poll(accountKey) {
  // Lifts: a failed fetch (null) is a rejection, so it's never taken for every lift working again.
  const liftsNow = liftsOut().then((d) => (d ? d.lifts : Promise.reject(new Error('lifts unavailable'))));
  const [train, traffic, lifts] = await Promise.allSettled([fetchTrainAlerts(accountKey), fetchTrafficIncidents(accountKey), liftsNow]);

  // Every state in one read, and each written back only if it changed: most minutes, nothing does.
  const states = await getStates(['train', 'buses', 'traffic', 'lifts', 'error:train', 'error:traffic', 'error:lifts']);
  const feeds = { train: states.train, buses: states.buses, traffic: states.traffic, lifts: states.lifts };
  const before = { train: JSON.stringify(feeds.train), buses: JSON.stringify(feeds.buses), traffic: JSON.stringify(feeds.traffic), lifts: JSON.stringify(feeds.lifts) };
  // Each feed is diffed on its own, so one being down doesn't hold the others back.
  const trainFed = await noteFeed('train', train, states['error:train']);
  const trainUpdate = trainFed ? diffTrain(feeds, train.value) : null;
  const newBuses = train.status === 'fulfilled' && trainFed ? diffBuses(feeds, train.value) : [];
  const newIncidents = (await noteFeed('traffic', traffic, states['error:traffic'])) ? diffTraffic(feeds, traffic.value) : [];
  const liftChange = (await noteFeed('lifts', lifts, states['error:lifts'])) ? diffLifts(feeds, lifts.value) : { out: [], back: [] };
  await Promise.all(['train', 'buses', 'traffic', 'lifts'].map((f) => feeds[f] && JSON.stringify(feeds[f]) !== before[f] && setState(f, feeds[f])));

  if (!trainUpdate && !newBuses.length && !newIncidents.length && !liftChange.out.length && !liftChange.back.length) return { changed: false };

  const payloads = {};
  const sends = [];
  for (const [deviceId, device] of await devices.all()) {
    if (!device) continue;
    const modes = modesOf(device);
    const stations = modes.lifts === 'mine' ? (device.liftStations || []) : [];
    // Devices that hear the same share one payload; lifts 'mine' goes by the stations too.
    const key = `${modes.train}|${modes.buses}|${device.split ? 'split' : 'one'}|${modes.traffic}|${modes.lifts}|${stations.slice().sort().join(',')}`;
    if (!(key in payloads)) {
      const { train: t, incidents, lifts: l, buses } = updateFor(modes, trainUpdate, newIncidents, liftChange, stations, newBuses);
      const any = t || buses.length || incidents.length || l.out.length || l.back.length;
      // A list of payloads: one per kind for a split device, else the one combined push.
      payloads[key] = !any ? [] : device.split
        ? notificationsByKind(t, incidents, l, buses).map((n) => JSON.stringify({ type: 'service-alert', ...n, url: '/#alerts' }))
        : [JSON.stringify({ type: 'service-alert', ...notificationFor(t, incidents, l, buses), url: '/#alerts' })];
    }
    for (const payload of payloads[key]) sends.push([deviceId, device, payload]);
  }

  let sent = 0;
  let dropped = 0;
  for (let i = 0; i < sends.length; i += SEND_BATCH) {
    const results = await Promise.all(sends.slice(i, i + SEND_BATCH).map(([id, device, payload]) => send(id, device, payload)));
    sent += results.filter((r) => r === 'sent').length;
    dropped += results.filter((r) => r === 'dropped').length;
  }
  return { changed: true, train: Boolean(trainUpdate), buses: newBuses.length, incidents: newIncidents.length, lifts: liftChange.out.length + liftChange.back.length, sent, dropped };
}

async function send(deviceId, device, payload) {
  try {
    await sendPush(device.subscription, payload, { ttl: PUSH_TTL, urgency: 'normal' });
    return 'sent';
  } catch (err) {
    // 404 and 410 mean the subscription is gone for good: permission revoked, app
    // uninstalled, or site data cleared. FCM's "unregistered" comes as 410 too.
    if (err.statusCode === 404 || err.statusCode === 410) {
      await devices.delete(deviceId).catch(() => {});
      console.info(`dropped expired subscription ${deviceId}`);
      return 'dropped';
    }
    console.error(`push to ${deviceId} failed:`, err.statusCode ?? '', err.body ?? err.message);
    return 'failed';
  }
}

// An LTA outage is logged once when it starts and once when it clears, rather than every
// minute. Functions don't keep memory between runs, so the last error is kept in Redis, and
// read with the feeds' states (`last`).
async function noteFeed(feed, result, last) {
  if (result.status === 'rejected') {
    const message = result.reason?.message ?? String(result.reason);
    if (message !== last) {
      console.error(`${feed} fetch failed (will keep retrying quietly): ${message}`);
      await setState(`error:${feed}`, message);
    }
    return false;
  }
  if (last) {
    console.info(`${feed} fetch recovered`);
    await setState(`error:${feed}`, null);
  }
  return true;
}
