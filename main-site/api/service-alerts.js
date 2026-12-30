// Service Alerts right now: LTA's train service alerts and traffic incidents,
// for the card in js/alerts.js. Either is null when LTA couldn't be reached for
// it, so one feed being down doesn't blank the other. With them, the lifts out of
// service at stations (api/_lifts/lta.js, as api/lifts.js has them), null likewise. And `skips`, the
// stops that LTA's bus messages say buses are skipping now (busSkips, api/_push/alerts.js), null with
// no train alerts to read them from.
import { liftsOut } from "./_lifts/lta.js";
import { busSkips } from "./_push/alerts.js";

// LTA turns away the odd request, TrainServiceAlerts more than most, so each feed gets this
// many more tries, the waits growing between them (as in api/bus-routes.js).
const RETRIES = 2;
const RETRY_MS = 400;

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

async function dm(path) {
    for (let attempt = 0; ; attempt++) {
        try {
            const r = await fetch(`https://datamall2.mytransport.sg/ltaodataservice/${path}`, {
                headers: {
                    AccountKey: process.env.LTA_ACCOUNT_KEY,
                    accept: "application/json"
                },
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

export default async function handler(req, res) {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
    if (req.method === "OPTIONS") return res.status(204).end();

    const [train, traffic, lifts] = await Promise.allSettled([dm("TrainServiceAlerts"), dm("TrafficIncidents"), liftsOut()]);

    const trainValue = train.status === "fulfilled" ? (train.value?.value ?? train.value) : null;
    const incidents = traffic.status === "fulfilled"
        ? (traffic.value?.value || [])
            .map((i) => ({ type: String(i.Type || "Incident").trim(), message: String(i.Message || "").trim() }))
            .filter((i) => i.message)
        : null;

    if (train.status === "rejected") console.error("TrainServiceAlerts:", train.reason);
    if (traffic.status === "rejected") console.error("TrafficIncidents:", traffic.reason);

    // Both down: an error, so the card says so rather than showing nothing.
    if (!trainValue && !incidents) return res.status(502).json({ error: "Could not reach LTA" });

    // One feed down: not kept at the edge, so the next look asks LTA again.
    res.setHeader("Cache-Control", trainValue && incidents ? "s-maxage=30, stale-while-revalidate=60" : "no-store");
    const liftList = lifts.status === "fulfilled" ? lifts.value?.lifts ?? null : null;
    return res.status(200).json({ train: trainValue, traffic: incidents, lifts: liftList, skips: trainValue ? busSkips(trainValue) : null, fetchedAt: Date.now() });
}
