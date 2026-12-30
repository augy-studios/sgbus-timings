// Service Alerts: the card showing train service alerts and traffic incidents
// right now (/api/service-alerts), and notifications for them while the app is
// closed. The page subscribes to Web Push and tells /api/push which updates it
// wants; a cron function (api/push/poll.js) polls LTA every minute and pushes.
// The subscribing follows alarm-clock's main-site/js/push.js.
//
// In the Android app (2.0.0 and later), whose WebView has no Web Push, the app registers with
// Firebase Cloud Messaging instead (Capacitor's PushNotifications plugin, js/app-bridge.js),
// and the "subscription" sent to the server is { fcm: token }, which it pushes to through FCM
// (api/_push/fcm.js). FCM shows the notification itself while the app's in the background; in
// front, the app hands it here and it's shown through the app (AppBridge.notify).
//
// In the Electron desktop app (2.0.0 to 2.4.8; from 2.5.0 the app checks by itself, in
// flutter/lib/desktop/alerts_poll.dart), which has no Web Push either but stays open in the tray, the
// page checks /api/service-alerts itself every DESKTOP_POLL_MS, by the same rules as
// api/_push/alerts.js, and the app shows what's new as a notification (window.sgbusDesktop).
// The Newsfeed (/api/notices): what LTA and the bus and train operators announce ahead of time,
// a run's closed roads and the stops skipped, a new service, a line closing early. Its own
// part of the card, today's and coming notices first, those naming your favourite stops and
// buses marked; the operators' news under them; and a note on a stop's timings when buses
// skip it today or tomorrow (stopNotes). Notifications for it are a third kind, `newsfeed`.
//
// Plain script: this project does not use ES modules, so exports go on window.
(function () {
  const API_BASE = "/api/push";
  const MODES_KEY = "sgbus.alertModes";
  const MODE_KEY = "sgbus.alertMode"; // the single mode from before train and traffic were split
  const DEVICE_KEY = "sgbus.pushDeviceId";
  const MODES = ["all", "disruptions", "off"];
  // Bus alerts (api/_push/alerts.js, BUS_MODES): every new bus message, or none.
  const BUS_MODES = ["all", "off"];
  // Station lifts (api/_push/alerts.js, LIFT_MODES): every lift going out of service or back, only
  // those at the stations of your favourite navs ("mine"), or none.
  const LIFT_MODES = ["all", "mine", "off"];
  // Each favourite nav's stations, by its two ends (and stop): the codes of the stations its best
  // way boards, changes at and gets off at, noted whenever its ways come in (noteNavStations). Only
  // these codes are sent, and only for "mine".
  const NAV_STATIONS_KEY = "sgbus.navStations";
  const MAX_LIFT_STATIONS = 80;
  const STATION_CODE = /^[A-Z]{1,3}\d{0,2}[A-Z]?$/;

  // Keep in step with BLOCKING_TYPES in api/_push/alerts.js and
  // telegram-bot/src/service_alerts.py.
  const BLOCKING_TYPES = new Set([
    "accident", "vehicle breakdown", "road block", "diversion", "obstacle", "fire", "plant failure",
  ]);

  const $ = (sel) => document.querySelector(sel);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[c]);
  const ico = (name) => `<span class="ico" aria-hidden="true">${window.icon(name)}</span>`;
  const split = (v) => (v ? String(v).split(",").map((s) => s.trim()).filter(Boolean) : []);
  const stationLabel = (code) => window.MRT.stationName(code) || code;
  const isBlocking = (i) => BLOCKING_TYPES.has(i.type.trim().toLowerCase());

  // LTA's train alerts also carry bus messages (diversions, skipped stops). One is a bus message
  // when it matches BUS_RE and not RAIL_RE. In step with isBusMessage in api/_push/alerts.js,
  // Alerts.isBusMessage in flutter/lib/features/alerts/alerts.dart and is_bus_message in
  // telegram-bot/src/service_alerts.py (docs/alerts-buses-spec.md, section 1).
  const BUS_RE = /\b(bus(es)?\s+services?|bus\s+svcs?|svcs?\s+\d|bus\s+stops?|BS\s?\d{5})\b/i;
  const RAIL_RE = /\b(MRT|LRT|trains?|lines?|stations?|platforms?|shuttles?)\b/i;
  const isBusMessage = (text) => BUS_RE.test(String(text ?? "")) && !RAIL_RE.test(String(text ?? ""));
  const messageTexts = (value) => (Array.isArray(value?.Message) ? value.Message : []).map((n) => String(n?.Content || "").trim()).filter(Boolean);
  const busMessages = (value) => messageTexts(value).filter(isBusMessage);
  // The train value without its bus messages: what Trains shows and what train alerts follow.
  const railValue = (value) => (value && Array.isArray(value.Message)
    ? { ...value, Message: value.Message.filter((n) => !isBusMessage(String(n?.Content || "").trim())) } : value);

  let loadToken = 0;

  // ---------- the card ----------

  // Its tabs: All (every alert), Trains, Buses, Station lifts, Roads, Newsfeed, and Notifications (what
  // to be notified of). The one on show is kept for next time. In step with the app's alerts.dart.
  const TAB_KEY = "sgbus.alertsTab";
  const TABS = ["all", "trains", "buses", "lifts", "roads", "newsfeed", "notifications"];
  const savedTab = () => { try { const t = localStorage.getItem(TAB_KEY); return TABS.includes(t) ? t : "all"; } catch { return "all"; } };
  let tab = savedTab();

  // Shows the tab's part of the card: its alerts (each a [data-alerts-part] in #alertsBody), or
  // the notifications' choices. The time it's from shows under every tab of alerts.
  function showTab(next = tab) {
    tab = TABS.includes(next) ? next : "all";
    try { localStorage.setItem(TAB_KEY, tab); } catch { /* this visit only */ }
    document.querySelectorAll("#alertsTabs [data-alerts-tab]").forEach((b) => {
      const on = b.dataset.alertsTab === tab;
      b.classList.toggle("active", on);
      b.setAttribute("aria-selected", String(on));
    });
    $("#alertsNotify").hidden = tab !== "notifications";
    $("#alertsBody").hidden = tab === "notifications";
    document.querySelectorAll("#alertsBody [data-alerts-part]").forEach((part) => {
      // data-alerts-only: a part for that tab alone (Buses' incidents), not under All.
      const only = part.dataset.alertsOnly;
      part.hidden = only ? tab !== only : tab !== "all" && part.dataset.alertsPart !== tab;
    });
  }

  // Over the page, as a .panelModal (js/ui.js). Offline, Service alerts is gone till it's back
  // (js/offline.js): a link or notification to it brings the offline bar back to say so.
  function open() {
    if (window.Offline?.blocked()) return;
    window.showPanel("alertsSection", true);
    showTab();
    load();
  }

  function close() {
    window.showPanel("alertsSection", false);
    loadToken++;
    if (location.hash === "#alerts") history.replaceState(null, "", location.pathname);
  }

  async function load() {
    const token = ++loadToken;
    const body = $("#alertsBody");
    if (!body.innerHTML) body.innerHTML = `<p class="plannerStatus">${esc(I18n.t("alerts.loading", "Loading service alerts…"))}</p>`;
    $("#alertsRefresh").classList.add("busy");
    try {
      const [res, news] = await Promise.all([fetch("/api/service-alerts", { cache: "no-store" }), notices(true).catch(() => null)]);
      if (!res.ok) throw new Error(String(res.status));
      const data = await res.json();
      if (data.train) showBar(disruptionText(railValue(data.train)));
      window.Skips?.take(data.skips);
      if (token === loadToken) {
        body.innerHTML = render(data) + part("newsfeed", renderNewsfeed(news));
        showTab();
      }
    } catch {
      if (token === loadToken) {
        body.innerHTML = `<p class="plannerStatus">${esc(I18n.t("alerts.loadFailed", "Couldn’t reach LTA for service alerts. Check your connection, then tap Refresh."))}</p>`;
      }
    } finally {
      if (token === loadToken) $("#alertsRefresh").classList.remove("busy");
    }
  }

  function render({ train, traffic, lifts, skips, fetchedAt }) {
    const time = new Date(fetchedAt || Date.now()).toLocaleTimeString(LOCALE, { timeZone: "Asia/Singapore" });
    // Lifts out of service at stations (js/lifts.js), under the trains: none from a server
    // from before them (`lifts` undefined), rather than saying LTA couldn't be reached.
    return part("trains", renderTrain(railValue(train))) + part("buses", renderBuses(train, skips)) + part("buses", renderBusIncidents(traffic), "buses") + part("lifts", lifts !== undefined && window.Lifts ? Lifts.alertsHtml(lifts) : "") + part("roads", renderTraffic(traffic)) +
      `<p class="estimateNote">${esc(I18n.t("alerts.updated", "From LTA, updated {time}", { time }))}</p>`;
  }

  // One kind of alert, for its tab (showTab).
  const part = (id, html, only) => `<div class="alertsPart" data-alerts-part="${id}"${only ? ` data-alerts-only="${only}"` : ""}>${html}</div>`;

  // Buses: the bus messages in LTA's train alerts. No train value (LTA down) says so. One that lists
  // stops being skipped (`skips`, js/skips.js) has Show in Explorer, for all of them on the map.
  function renderBuses(value, skips) {
    const onMap = (text) => {
      const stops = (skips || []).find((s) => s.text === text)?.stops;
      return stops?.length ? `<br><button type="button" class="iconBtn skipsMap" data-skips-map="${esc(stops.join(","))}">${ico("map")} ${esc(I18n.t("stop.tool.explorer", "Show in Explorer"))}</button>` : "";
    };
    let html = `<h3 class="alertsHead">${ico("bus")} ${esc(I18n.t("alerts.buses", "Buses"))}</h3>`;
    if (!value) return html + `<p class="alertsLine">${esc(I18n.t("alerts.busesFailed", "Couldn’t reach LTA for bus alerts."))}</p>`;
    const msgs = busMessages(value);
    if (!msgs.length) return html + `<p class="alertsLine"><span class="statusDot ok" aria-hidden="true"></span>${esc(I18n.t("alerts.busesOk", "No bus diversions or skipped stops reported."))}</p>`;
    return html + `<ul class="alertsList">${msgs.map((c) => `<li>${esc(c)}${onMap(c)}</li>`).join("")}</ul>`;
  }

  // Buses' second part: the traffic incidents that can stop or reroute a bus, drawn as Roads does.
  function renderBusIncidents(incidents) {
    let html = `<h3 class="alertsHead">${ico("cone")} ${esc(I18n.t("alerts.busesBlocking", "Incidents that can stop or reroute a bus"))}</h3>`;
    if (!incidents) return html + `<p class="alertsLine">${esc(I18n.t("alerts.roadsFailed", "Couldn’t reach LTA for traffic incidents."))}</p>`;
    const blocking = incidents.filter(isBlocking);
    if (!blocking.length) return html + `<p class="alertsLine"><span class="statusDot ok" aria-hidden="true"></span>${esc(I18n.t("alerts.busesBlockingNone", "No incidents that can stop or reroute a bus."))}</p>`;
    return html + list(blocking);
  }

  function renderTrain(value) {
    let html = `<h3 class="alertsHead">${ico("train")} ${esc(I18n.t("alerts.trains", "Trains"))}</h3>`;
    if (!value) return html + `<p class="alertsLine">${esc(I18n.t("alerts.trainsFailed", "Couldn’t reach LTA for train alerts."))}</p>`;

    const status = Number(value.Status) || 1;
    const segments = Array.isArray(value.AffectedSegments) ? value.AffectedSegments : [];
    const notices = Array.isArray(value.Message) ? value.Message : [];

    if (status <= 1 && !segments.length) {
      html += `<p class="alertsLine"><span class="statusDot ok" aria-hidden="true"></span>${esc(I18n.t("alerts.trainsOk", "All train services are running normally."))}</p>`;
    } else {
      html += segments.map((seg) => {
        const disrupted = (Number(seg.Status ?? status) || status) > 1;
        const stations = split(seg.Stations).map(stationLabel);
        const extras = [];
        const bus = split(seg.FreePublicBus).map(stationLabel);
        const shuttle = split(seg.FreeMRTShuttle).map(stationLabel);
        if (bus.length) extras.push(I18n.t("alerts.freeBuses", "Free buses at {list}", { list: bus.join(", ") }));
        if (shuttle.length) extras.push(`${I18n.t("alerts.freeShuttle", "Free shuttle at {list}", { list: shuttle.join(", ") })}${seg.MRTShuttleDirection ? ` (${seg.MRTShuttleDirection})` : ""}`);
        return `<div class="alertItem ${disrupted ? "error" : "warn"}">` +
          `<p class="alertsLine"><span class="statusDot ${disrupted ? "error" : "warn"}" aria-hidden="true"></span>` +
          `<strong>${esc(window.MRT.lineLabel(seg.Line || "?"))}</strong> ${esc(disrupted ? I18n.t("alerts.disrupted", "disrupted") : I18n.t("alerts.minorDelay", "minor delay"))}` +
          // LTA's Direction is "Both", or the terminus the affected trains head to.
          `${seg.Direction ? esc(/both/i.test(seg.Direction) ? I18n.t("alerts.bothWays", ", both directions") : I18n.t("alerts.towards", ", towards {to}", { to: seg.Direction })) : ""}</p>` +
          (stations.length ? `<p class="alertsDetail">${esc(I18n.t("alerts.affects", "Affects {list}", { list: stations.join(", ") }))}</p>` : "") +
          extras.map((e) => `<p class="alertsDetail">${esc(e)}</p>`).join("") +
          `</div>`;
      }).join("");
    }

    const contents = notices.map((n) => String(n.Content || "").trim()).filter(Boolean);
    if (contents.length) {
      html += `<ul class="alertsList">${contents.map((c) => `<li>${esc(c)}</li>`).join("")}</ul>`;
    }
    return html;
  }

  function renderTraffic(incidents) {
    let html = `<h3 class="alertsHead">${ico("cone")} ${esc(I18n.t("alerts.roads", "Roads"))}</h3>`;
    if (!incidents) return html + `<p class="alertsLine">${esc(I18n.t("alerts.roadsFailed", "Couldn’t reach LTA for traffic incidents."))}</p>`;
    if (!incidents.length) {
      return html + `<p class="alertsLine"><span class="statusDot ok" aria-hidden="true"></span>${esc(I18n.t("alerts.roadsOk", "No traffic incidents reported."))}</p>`;
    }

    const blocking = incidents.filter(isBlocking);
    const others = incidents.filter((i) => !isBlocking(i));
    html += `<p class="alertsLine">${esc(incidents.length === 1
      ? I18n.t("alerts.incidentsOne", "1 incident across Singapore, {b} of them able to block or reroute a bus.", { b: blocking.length })
      : I18n.t("alerts.incidentsMany", "{n} incidents across Singapore, {b} of them able to block or reroute a bus.", { n: incidents.length, b: blocking.length }))}</p>`;
    if (blocking.length) html += list(blocking);
    if (others.length) {
      const counts = {};
      others.forEach((i) => { counts[i.type] = (counts[i.type] || 0) + 1; });
      const summary = Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([t, n]) => `${n} ${t.toLowerCase()}`).join(", ");
      html += `<p class="alertsDetail">${esc(I18n.t("alerts.alsoReported", "Also reported: {list}.", { list: summary }))}</p>` +
        `<button type="button" class="iconBtn alertsMore" aria-expanded="false" aria-controls="alertsOthers">${esc(I18n.t("alerts.showOthers", "Show the other {n}", { n: others.length }))}</button>` +
        `<div id="alertsOthers" class="alertsOthers" hidden>${list(others)}</div>`;
    }
    return html;
  }

  const list = (items) => `<ul class="alertsList">${items.map((i) => `<li>${esc(i.message)}</li>`).join("")}</ul>`;

  // ---------- the newsfeed ----------

  const NOTICES_FOR_MS = 15 * 60 * 1000;
  // Coming notices shown this far ahead, and the operators' news this many.
  const AHEAD_DAYS = 14;
  const NEWS_SHOWN = 8;
  let noticesHad = null; // { at, data }

  // /api/notices, kept a while; `fresh` asks again.
  async function notices(fresh = false) {
    if (!fresh && noticesHad && Date.now() - noticesHad.at < NOTICES_FOR_MS) return noticesHad.data;
    const res = await fetch("/api/notices");
    if (!res.ok) throw new Error(String(res.status));
    noticesHad = { at: Date.now(), data: await res.json() };
    return noticesHad.data;
  }

  const sgDate = (offset = 0) => new Date(Date.now() + 8 * 3600e3 + offset * 86400e3).toISOString().slice(0, 10);
  const onDate = (n, date) => (n.days ? n.days.includes(date) : !!n.from && n.from <= date && (n.to == null || date <= n.to));
  // When a notice is, by today: "Today", "Tomorrow", "From Sun 1 Nov", or its own words.
  function whenText(n) {
    const today = sgDate();
    if (onDate(n, today)) return n.to && n.to !== today ? I18n.t("alerts.todayTill", "Today, till {day}", { day: dayText(n.to) }) : I18n.t("alerts.today", "Today");
    if (onDate(n, sgDate(1))) return I18n.t("alerts.tomorrow", "Tomorrow");
    return n.dates || (n.from ? dayText(n.from) : "");
  }
  const LOCALE = I18n.lang() === "en" ? "en-GB" : I18n.lang();
  const dayText = (date) => new Date(`${date}T12:00:00+08:00`).toLocaleDateString(LOCALE, { weekday: "short", day: "numeric", month: "short", timeZone: "Asia/Singapore" });

  // Your favourite stops and buses a notice names.
  function yours(n) {
    // script.js's LS, a top-level const rather than a property of window.
    const ls = typeof LS === "undefined" ? null : LS; // eslint-disable-line no-undef
    // A bus starred at a stop (help desk #6) counts as both.
    const atStops = ls?.getFavStopBuses?.() || [];
    const stops = new Set([...(ls?.getFavs() || []).map((s) => s.code), ...atStops.map((b) => b.code)]);
    const buses = new Set([...(ls?.getFavBuses() || []), ...atStops.map((b) => b.service)].map((b) => String(b).toUpperCase()));
    const myStops = [...new Set([...(n.codes || []), ...Object.keys(n.stops || {})])].filter((c) => stops.has(c));
    const myBuses = (n.services || []).filter((s) => buses.has(s));
    return { myStops, myBuses };
  }

  function noticeItem(n, sources) {
    const { myStops, myBuses } = yours(n);
    const services = (n.services || []).slice(0, 14);
    const mine = [
      myStops.length && (myStops.length > 1 ? I18n.t("alerts.yourStops", "your stops {list}", { list: myStops.map((c) => (window.nameOf?.(c) || c)).join(", ") }) : I18n.t("alerts.yourStop", "your stop {list}", { list: myStops.map((c) => (window.nameOf?.(c) || c)).join(", ") })),
      myBuses.length && (myBuses.length > 1 ? I18n.t("alerts.yourBuses", "your buses {list}", { list: myBuses.join(", ") }) : I18n.t("alerts.yourBus", "your bus {list}", { list: myBuses.join(", ") })),
    ].filter(Boolean);
    return `<li class="noticeItem${mine.length ? " mine" : ""}">` +
      `<a href="${esc(n.url)}" target="_blank" rel="noopener noreferrer"><strong>${esc(n.title)}</strong></a>` +
      `<span class="noticeMeta">${esc(whenText(n))} · ${esc(n.source === "lta" ? "LTA" : sources[n.source] || n.source)}</span>` +
      (services.length ? `<span class="noticeBuses">${services.map((s) => `<span class="busChip">${esc(s)}</span>`).join("")}${n.services.length > services.length ? ` +${n.services.length - services.length}` : ""}</span>` : "") +
      (mine.length ? `<span class="noticeMine">${ico("star")} ${esc(I18n.t("alerts.affects", "Affects {list}", { list: mine.join(I18n.t("trip.and", " and ")) }))}</span>` : "") +
      `</li>`;
  }

  function renderNewsfeed(data) {
    let html = `<h3 class="alertsHead">${ico("chart")} ${esc(I18n.t("alerts.newsfeed", "Newsfeed"))}</h3>`;
    // Nothing read yet (`at` null) isn't nothing announced.
    if (!data || !data.at) return html + `<p class="alertsLine">${esc(I18n.t("alerts.newsFailed", "Couldn’t get the newsfeed just now. Tap Refresh in a minute."))}</p>`;
    const today = sgDate();
    const ahead = sgDate(AHEAD_DAYS);
    const items = data.items || [];
    // LTA's notices on now or soon, soonest first; yours first of all.
    const coming = items
      .filter((n) => n.source === "lta" && (n.days ? n.days.some((d) => d >= today && d <= ahead) : n.from && n.from <= ahead && (n.to == null ? n.from >= sgDate(-7) : n.to >= today)))
      .sort((a, b) => (yours(b).myStops.length + yours(b).myBuses.length > 0) - (yours(a).myStops.length + yours(a).myBuses.length > 0) || (a.from || "").localeCompare(b.from || ""));
    const news = items.filter((n) => n.kind === "news").sort((a, b) => (b.published || "").localeCompare(a.published || "")).slice(0, NEWS_SHOWN);
    html += coming.length
      ? `<p class="alertsSub">${esc(I18n.t("alerts.nextTwoWeeks", "Today and the next two weeks"))}</p><ul class="noticeList">${coming.map((n) => noticeItem(n, data.sources || {})).join("")}</ul>`
      : `<p class="alertsLine"><span class="statusDot ok" aria-hidden="true"></span>${esc(I18n.t("alerts.noChanges", "No bus or train changes announced for the next two weeks."))}</p>`;
    if (news.length) {
      html += `<p class="alertsSub">${esc(I18n.t("alerts.fromOperators", "From the operators"))}</p><ul class="noticeList news">` +
        news.map((n) => `<li class="noticeItem"><a href="${esc(n.url)}" target="_blank" rel="noopener noreferrer">${esc(n.title)}</a>` +
          `<span class="noticeMeta">${esc(n.published ? dayText(n.published) : "")} · ${esc((data.sources || {})[n.source] || n.source)}</span></li>`).join("") + `</ul>`;
    }
    return html;
  }

  // A stop's notes from the newsfeed: its buses skipping it, or a notice naming it, today or
  // tomorrow. [{ html }], for its timings (script.js renderStopAside); empty till the newsfeed's in.
  function stopNotes(code) {
    const data = noticesHad?.data;
    if (!data) return [];
    const notes = [];
    for (const [offset, word] of [[0, I18n.t("alerts.today", "Today")], [1, I18n.t("alerts.tomorrow", "Tomorrow")]]) {
      const date = sgDate(offset);
      for (const n of data.items || []) {
        if (n.source !== "lta" || !onDate(n, date) || !(n.stops?.[code] || n.codes?.includes(code))) continue;
        const here = n.stops?.[code];
        const what = here
          ? `${here.services.length === 1 ? I18n.t("alerts.skipsOne", "{list} skips this stop", { list: here.services.join(", ") }) : I18n.t("alerts.skipsMany", "{list} skip this stop", { list: here.services.join(", ") })}${here.when ? `, ${here.when.replace(/^first bus/i, "first bus")}` : ""}`
          : I18n.t("alerts.stopAffected", "this stop is affected");
        notes.push({ html: `<p class="stopAsideNote noticeNote">${ico("alert")} <span><strong>${word}:</strong> ${esc(what)}. ${esc(n.title)}. ` +
          `<a href="${esc(n.url)}" target="_blank" rel="noopener noreferrer">${esc(I18n.t("alerts.details", "Details"))}</a></span></p>` });
      }
      if (notes.length) break;
    }
    return notes;
  }

  // ---------- the disruptions bar ----------
  // Along the top, under the update bar, only while a train line is disrupted or delayed: what's
  // affected, and Details for the card. Hide puts it away for this page view, until the
  // disruption changes. Traffic incidents don't count: there's nearly always one somewhere.

  const BAR_REFRESH_MS = 2 * 60 * 1000;
  let barPutAway = null; // the text of the disruption last hidden

  function disruptionText(train) {
    const status = Number(train.Status) || 1;
    const segments = Array.isArray(train.AffectedSegments) ? train.AffectedSegments : [];
    if (status <= 1 && !segments.length) return null;
    const parts = segments.map((seg) => {
      const stations = split(seg.Stations).map(stationLabel);
      const where = stations.length > 1 ? I18n.t("alerts.fromTo", ", {from} to {to}", { from: stations[0], to: stations[stations.length - 1] })
        : stations.length ? I18n.t("alerts.atStation", ", at {station}", { station: stations[0] }) : "";
      const towards = seg.Direction && !/both/i.test(seg.Direction) ? I18n.t("alerts.towards", ", towards {to}", { to: seg.Direction }) : "";
      return `${window.MRT.lineLabel(seg.Line || "?")}${where}${towards}`;
    });
    const what = status > 1 ? I18n.t("alerts.trainDisruption", "Train disruption") : I18n.t("alerts.trainDelay", "Train delay");
    if (parts.length) return `${what}: ${parts.join("; ")}`;
    const notice = (Array.isArray(train.Message) ? train.Message : []).map((n) => String(n.Content || "").trim()).find(Boolean);
    return notice || I18n.t("alerts.onMrtLrt", "{what} on the MRT or LRT", { what });
  }

  function showBar(text) {
    const bar = $("#disruptionBar");
    bar.hidden = !text || text === barPutAway;
    if (bar.hidden || bar.dataset.text === text) return;
    bar.dataset.text = text;
    bar.innerHTML = `<div class="disruption-inner">${ico("alert")}<p>${esc(text)}</p>` +
      `<button type="button" class="btn" data-disruption="details">${esc(I18n.t("alerts.details", "Details"))}</button>` +
      `<button type="button" class="iconBtn" data-disruption="hide">${esc(I18n.t("alerts.hide", "Hide"))}</button></div>`;
  }

  // Only while the page is on screen; coming back to it checks straight away.
  async function refreshBar() {
    if (document.visibilityState !== "visible") return;
    try {
      const res = await fetch("/api/service-alerts", { cache: "no-store" });
      if (!res.ok) return;
      const { train, skips } = await res.json();
      window.Skips?.take(skips);
      // LTA's train feed down: whatever's shown stays.
      if (train) showBar(disruptionText(railValue(train)));
    } catch {}
  }

  // ---------- notifications ----------

  const inApp = () => Boolean(window.AppBridge?.native);
  const inDesktop = () => Boolean(window.sgbusDesktop);

  function pushSupported() {
    if (inDesktop()) return true;
    if (inApp()) return AppBridge.has("push");
    return "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  }

  // "granted", "denied" or "default", as Notification.permission says it.
  async function permission({ ask = false } = {}) {
    if (inDesktop()) return "granted";
    if (!inApp()) {
      if (Notification.permission !== "default" || !ask) return Notification.permission;
      return Notification.requestPermission();
    }
    const now = (await AppBridge.call("PushNotifications", "checkPermissions")).receive;
    const state = now === "granted" || !ask ? now : (await AppBridge.call("PushNotifications", "requestPermissions")).receive;
    return state === "granted" ? "granted" : state === "denied" ? "denied" : "default";
  }

  // The choice, { train, buses, traffic, ... }: train and traffic "all", "disruptions" or "off",
  // buses "all" or "off". Before the two were split, one mode under MODE_KEY covered both; that
  // carries over as the same for each. A choice from before buses is "all" if trains weren't off.
  const busDefault = (train) => (train === "off" ? "off" : "all");
  function storedModes() {
    try {
      const saved = JSON.parse(localStorage.getItem(MODES_KEY) || "null");
      if (saved && MODES.includes(saved.train) && MODES.includes(saved.traffic)) {
        return { ...saved, buses: BUS_MODES.includes(saved.buses) ? saved.buses : busDefault(saved.train), newsfeed: MODES.includes(saved.newsfeed) ? saved.newsfeed : "off", lifts: LIFT_MODES.includes(saved.lifts) ? saved.lifts : "off" };
      }
      const old = localStorage.getItem(MODE_KEY);
      if (old === "all" || old === "disruptions") return { train: old, buses: "all", traffic: old, newsfeed: "off", lifts: "off" };
    } catch {}
    return { train: "off", buses: "off", traffic: "off", newsfeed: "off", lifts: "off" };
  }

  function storeModes(modes) {
    try {
      localStorage.removeItem(MODE_KEY);
      if (!anyOn(modes)) localStorage.removeItem(MODES_KEY);
      else localStorage.setItem(MODES_KEY, JSON.stringify(modes));
    } catch {}
  }

  const anyOn = (modes) => modes.train !== "off" || (modes.buses || "off") !== "off" || modes.traffic !== "off" || (modes.newsfeed || "off") !== "off" || (modes.lifts || "off") !== "off";

  // ---------- favourite navs' stations, for Station lifts' "mine" ----------
  const navPoint = (p) => `${Number(p.lat).toFixed(5)},${Number(p.lng).toFixed(5)}`;
  // As js/sync.js keys a nav.
  const navKey = (n) => `${navPoint(n.from)}>${navPoint(n.to)}${n.via?.lat != null ? `/via/${navPoint(n.via)}` : ""}`;
  function readNavStations() {
    try { return JSON.parse(localStorage.getItem(NAV_STATIONS_KEY) || "{}") || {}; } catch { return {}; }
  }
  // Every station of every favourite nav, at most MAX_LIFT_STATIONS.
  function liftStations() {
    const kept = readNavStations();
    const all = new Set();
    for (const n of LS.getFavNavs()) for (const c of kept[navKey(n)] || []) all.add(c);
    return [...all].slice(0, MAX_LIFT_STATIONS);
  }
  // A nav's ways are in (js/nav.js): if it's a favourite, its best way's stations are kept, and
  // with Station lifts on "mine", the server's told if they've changed. Navs no longer saved go.
  function noteNavStations(from, to, via, options) {
    if (!from || !to) return;
    const key = navKey({ from, to, via });
    const favs = new Set(LS.getFavNavs().map(navKey));
    const kept = readNavStations();
    for (const k of Object.keys(kept)) if (!favs.has(k)) delete kept[k];
    if (favs.has(key)) {
      const best = (options || []).find((o) => !o.walkOnly && o.legs?.some((l) => l.mode === "train"));
      const codes = best ? [...new Set(best.legs.filter((l) => l.mode === "train").flatMap((l) => [l.from?.code, l.to?.code])
        .flatMap((c) => String(c || "").split("/")).map((c) => c.trim().toUpperCase()).filter((c) => STATION_CODE.test(c)))] : [];
      if (codes.length) kept[key] = codes;
    }
    const before = localStorage.getItem(NAV_STATIONS_KEY) || "{}";
    const after = JSON.stringify(kept);
    if (after === before) return;
    try { localStorage.setItem(NAV_STATIONS_KEY, after); } catch {}
    if (storedModes().lifts === "mine") resync();
  }

  function deviceId() {
    let id = null;
    try {
      id = localStorage.getItem(DEVICE_KEY);
      if (!id) {
        id = crypto.randomUUID();
        localStorage.setItem(DEVICE_KEY, id);
      }
    } catch {}
    return id || crypto.randomUUID();
  }

  const TRAIN_NOTES = {
    all: I18n.t("alerts.note.trainAll", "every change to MRT and LRT services, including service notices"),
    disruptions: I18n.t("alerts.note.trainDis", "train disruptions starting, changing or clearing"),
  };
  const BUS_NOTES = {
    all: I18n.t("alerts.note.busesAll", "every bus diversion and skipped stop LTA announces"),
  };
  const TRAFFIC_NOTES = {
    all: I18n.t("alerts.note.trafficAll", "every new traffic incident in Singapore"),
    disruptions: I18n.t("alerts.note.trafficDis", "accidents, breakdowns, road blocks and diversions"),
  };
  const LIFT_NOTES = {
    all: I18n.t("alerts.note.liftsAll", "every station lift going out of service or working again"),
    mine: I18n.t("alerts.note.liftsMine", "lifts going out of service or working again at your favourite navs' stations"),
  };
  const NEWSFEED_NOTES = {
    all: I18n.t("alerts.note.newsAll", "every new notice and piece of news from LTA and the bus and train operators"),
    disruptions: I18n.t("alerts.note.newsDis", "new notices that change a bus or train service"),
  };
  const PROBLEMS = {
    unsupported: I18n.t("alerts.problem.unsupported", "This browser can't receive notifications. On iPhone or iPad, add the app to your Home Screen, open it from there, and try again."),
    denied: I18n.t("alerts.problem.denied", "Notifications are blocked for this site. Allow them in your browser's site settings, then pick again."),
    failed: I18n.t("alerts.problem.failed", "Couldn't reach the alerts server. Try again in a minute."),
    appUnsupported: I18n.t("alerts.problem.appUnsupported", "This copy of the app can't get notifications from the server yet. Update it when an update's offered, or use the website."),
    appDenied: I18n.t("alerts.problem.appDenied", "Notifications are off for SG Bus Timings. Turn them on in Android's settings for the app, then pick again."),
  };

  function noteFor(modes) {
    const parts = [TRAIN_NOTES[modes.train], BUS_NOTES[modes.buses], TRAFFIC_NOTES[modes.traffic], NEWSFEED_NOTES[modes.newsfeed], LIFT_NOTES[modes.lifts]].filter(Boolean);
    if (!parts.length) return I18n.t("alerts.notesOff", "Notifications are off. This window still shows what's happening now.");
    return I18n.t("alerts.notesOn", "You'll be notified of {list}.", { list: parts.join(I18n.t("alerts.andOf", ", and of ")) });
  }

  function showModes(modes, problem) {
    for (const kind of ["train", "buses", "traffic", "newsfeed", "lifts"]) {
      document.querySelectorAll(`[data-alert-kind="${kind}"] [data-alert-mode]`).forEach((btn) => {
        const on = btn.dataset.alertMode === modes[kind];
        btn.classList.toggle("active", on);
        btn.setAttribute("aria-pressed", String(on));
      });
    }
    $("#alertsNote").textContent = problem ? PROBLEMS[problem] : noteFor(modes);
  }

  // navigator.serviceWorker.ready never settles if registration failed, so it
  // gets a time limit.
  function readyRegistration() {
    return Promise.race([
      navigator.serviceWorker.ready,
      new Promise((_, reject) => setTimeout(() => reject(new Error("service worker not ready")), 10_000)),
    ]);
  }

  async function fetchPublicKey() {
    const res = await fetch(`${API_BASE}/vapid-key`);
    if (!res.ok) throw new Error(`alerts server replied ${res.status}`);
    const { publicKey } = await res.json();
    const b64 = (publicKey + "=".repeat((4 - (publicKey.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
    return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  }

  // The app's FCM token, from PushNotifications.register(): its answer comes as an event.
  let fcmToken = null;
  function appToken() {
    if (fcmToken) return Promise.resolve(fcmToken);
    return new Promise((resolve, reject) => {
      const ok = AppBridge.on("PushNotifications", "registration", (t) => {
        ok.remove();
        bad.remove();
        fcmToken = t.value;
        resolve(fcmToken);
      });
      const bad = AppBridge.on("PushNotifications", "registrationError", (e) => {
        ok.remove();
        bad.remove();
        reject(new Error(e?.error || "FCM registration failed"));
      });
      AppBridge.call("PushNotifications", "register").catch(reject);
      setTimeout(() => reject(new Error("FCM registration timed out")), 20_000);
    });
  }

  // What the server pushes to: a Web Push subscription, or in the app { fcm: token }. Either
  // way it has toJSON(), as a PushSubscription does.
  async function subscription() {
    if (inApp()) {
      const fcm = await appToken();
      return { toJSON: () => ({ fcm }) };
    }
    const reg = await readyRegistration();
    return (await reg.pushManager.getSubscription()) ?? await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: await fetchPublicKey(),
    });
  }

  // This device's id and push subscription, for the Get Off Alert's background half
  // (js/trip.js), which pushes to the same subscription. Null without permission.
  async function pushTarget() {
    if (!pushSupported() || (await permission()) !== "granted") return null;
    return { deviceId: deviceId(), subscription: (await subscription()).toJSON() };
  }

  async function subscribe(modes) {
    if (inDesktop()) return desktopWatch(modes);
    const sub = await subscription();
    const res = await fetch(`${API_BASE}/devices/${deviceId()}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        subscription: sub.toJSON(), train: modes.train, buses: modes.buses || busDefault(modes.train), traffic: modes.traffic,
        // This page gets one notification per kind (service worker: tag service-alert-<kind>).
        split: true,
        newsfeed: modes.newsfeed || "off", lifts: modes.lifts || "off",
        // Only for "mine", and only the stations' codes.
        ...(modes.lifts === "mine" && { liftStations: liftStations() }),
      }),
    });
    if (!res.ok) throw new Error(`alerts server replied ${res.status}`);
  }

  // Unsubscribe and have the server forget this device. Browsers don't let a
  // page revoke notification permission itself; this is the closest it gets.
  async function unsubscribe() {
    if (inDesktop()) return desktopWatch(null);
    try {
      // A trip still running needs the subscription for its Get Off Alert. The app's FCM
      // token stays: it's the app's, not this choice's, and the server forgets the device.
      if (!inApp()) {
        const reg = await navigator.serviceWorker.getRegistration();
        const sub = await reg?.pushManager.getSubscription();
        if (!window.Trip?.active()) await sub?.unsubscribe();
      }
    } catch (err) {
      console.warn("unsubscribe failed:", err);
    }
    try {
      await fetch(`${API_BASE}/devices/${deviceId()}`, { method: "DELETE" });
    } catch (err) {
      // The subscription is already gone, so the server drops the device the
      // first time a push to it fails.
      console.warn("device delete failed:", err);
    }
  }

  async function setMode(kind, mode) {
    const previous = storedModes();
    const modes = { ...previous, [kind]: mode };
    if (!anyOn(modes)) {
      storeModes(modes);
      showModes(modes);
      if (pushSupported()) await unsubscribe();
      return;
    }
    if (!pushSupported()) return showModes(previous, inApp() ? "appUnsupported" : "unsupported");

    let perm;
    try {
      perm = await permission({ ask: true });
    } catch {
      perm = "denied";
    }
    if (perm !== "granted") return showModes(previous, inApp() ? "appDenied" : "denied");

    showModes(modes);
    try {
      await subscribe(modes);
      storeModes(modes);
    } catch (err) {
      console.warn("service alerts unavailable:", err);
      showModes(previous, "failed");
    }
  }

  // Re-sends the choice on every load, which also refreshes the subscription. A
  // permission revoked in the browser's settings turns both off here too.
  async function resync() {
    const modes = storedModes();
    if (!anyOn(modes)) return;
    // The app's features are known once it's answered.
    if (inApp()) await AppBridge.ready(5000);
    let perm = "default";
    try {
      if (pushSupported()) perm = await permission();
    } catch {}
    if (perm !== "granted") {
      const off = { train: "off", buses: "off", traffic: "off", newsfeed: "off", lifts: "off" };
      storeModes(off);
      showModes(off);
      return;
    }
    // Saved again, so a single pre-split mode moves to the new key.
    storeModes(modes);
    // The server's told again only when the choice or the subscription has changed, or once a
    // day to keep it fresh, rather than on every load: each telling is a write to its store.
    // The desktop app watches by itself, every load.
    if (!inDesktop()) {
      let key = JSON.stringify(modes) + (modes.lifts === "mine" ? liftStations().join(",") : "");
      try {
        key += (await subscription()).endpoint;
        const last = JSON.parse(localStorage.getItem(SYNCED_KEY) || "null");
        if (last?.key === key && Date.now() - last.at < RESYNC_MS) return;
      } catch {}
      subscribe(modes)
        .then(() => {
          try { localStorage.setItem(SYNCED_KEY, JSON.stringify({ key, at: Date.now() })); } catch {}
        })
        .catch((err) => console.warn("service alerts resync failed:", err));
      return;
    }
    subscribe(modes).catch((err) => console.warn("service alerts resync failed:", err));
  }
  const SYNCED_KEY = "sgbus.alertSynced";
  const RESYNC_MS = 24 * 60 * 60 * 1000;

  // ---------- the desktop app ----------
  // The same rules as api/_push/alerts.js (diffTrain, diffTraffic, updateFor): the first look
  // only notes how things are; after that, a train update when anything about the trains
  // changes ("disruptions": only while one's on, and as it clears), and each traffic incident
  // not seen in the last SEEN_FOR_MS ("disruptions": only those that can block a bus).

  const DESKTOP_POLL_MS = 60 * 1000;
  const SEEN_FOR_MS = 6 * 60 * 60 * 1000;
  let desktop = null; // { modes, timer, train, buses, seen }

  function desktopWatch(modes) {
    clearInterval(desktop?.timer);
    desktop = null;
    if (!modes || !anyOn(modes)) return;
    desktop = { modes, train: null, buses: null, seen: null, timer: setInterval(desktopPoll, DESKTOP_POLL_MS) };
    desktopPoll();
  }

  async function desktopPoll() {
    const d = desktop;
    if (!d) return;
    let data;
    try {
      const res = await fetch("/api/service-alerts", { cache: "no-store" });
      if (!res.ok) return;
      data = await res.json();
    } catch {
      return;
    }
    if (desktop !== d) return;
    // One notification per kind (docs/alerts-buses-spec.md, section 4), as the server's split pushes.
    const notes = [];

    if (data.train) {
      // The trains follow the value without its bus messages (railValue); buses, only new ones.
      const rail = railValue(data.train);
      const status = Number(rail.Status) || 1;
      const segments = Array.isArray(rail.AffectedSegments) ? rail.AffectedSegments : [];
      const now = JSON.stringify([status, segments, rail.Message || []]);
      const disrupted = status > 1 || segments.length > 0;
      if (d.train && d.train.key !== now && (d.modes.train === "all" || (d.modes.train === "disruptions" && (disrupted || d.train.disrupted)))) {
        notes.push({
          title: disrupted ? I18n.t("alerts.trainDisruption", "Train disruption") : I18n.t("alerts.trainUpdate", "Train service update"),
          body: disruptionText(rail) || I18n.t("alerts.trainsOkAgain", "All train services are running normally again."),
        });
      }
      d.train = { key: now, disrupted };

      const buses = busMessages(data.train);
      const freshBuses = d.buses ? buses.filter((m) => !d.buses.has(m)) : [];
      d.buses = new Set(buses);
      if (freshBuses.length && (d.modes.buses || busDefault(d.modes.train)) === "all") {
        notes.push({
          title: freshBuses.length === 1 ? I18n.t("alerts.busDiversion", "Bus diversion") : I18n.t("alerts.busUpdates", "{n} bus updates", { n: freshBuses.length }),
          body: freshBuses.slice(0, 3).join("\n") + (freshBuses.length === 4 ? `\n${I18n.t("alerts.moreBusUpdate", "And 1 more bus update.")}` : freshBuses.length > 4 ? `\n${I18n.t("alerts.moreBusUpdates", "And {n} more bus updates.", { n: freshBuses.length - 3 })}` : ""),
        });
      }
    }

    if (Array.isArray(data.traffic)) {
      const t = Date.now();
      const first = !d.seen;
      const seen = Object.fromEntries(Object.entries(d.seen || {}).filter(([, at]) => t - at < SEEN_FOR_MS));
      const fresh = [];
      for (const i of data.traffic) {
        const k = `${i.type}|${i.message}`;
        if (!first && !(k in seen)) fresh.push(i);
        seen[k] = t;
      }
      d.seen = seen;
      const heard = d.modes.traffic === "all" ? fresh : d.modes.traffic === "disruptions" ? fresh.filter(isBlocking) : [];
      if (heard.length) {
        notes.push({
          title: heard.length === 1 ? I18n.t("alerts.newIncident", "New {type}", { type: heard[0].type.toLowerCase() }) : I18n.t("alerts.newIncidents", "{n} new traffic incidents", { n: heard.length }),
          body: heard[0].message + (heard.length > 2 ? `\n${I18n.t("alerts.moreIncidents", "And {n} more traffic incidents.", { n: heard.length - 1 })}` : heard.length > 1 ? `\n${I18n.t("alerts.oneMoreIncident", "And 1 more traffic incident.")}` : ""),
        });
      }
    }

    for (const n of notes) window.sgbusDesktop.notify({ title: n.title, body: n.body, url: "/#alerts" });
    if (data.train) showBar(disruptionText(railValue(data.train)));
    desktopNews(d);
  }

  // The newsfeed in the desktop app: what's new since the last look, as api/notices.js pushes it.
  const CHANGES_RE = /divers|clos|skip|servic|stop|route|berth|shuttle|disrupt|extend|extension|operating hours|last (bus|train)|relocat|amend|adjust|new (bus|short|peak|service)|interchange|terminal/i;
  const NOT_CHANGES_RE = /fare|award|recruit|career|contract|campaign|trial|winner|appoint/i;
  async function desktopNews(d) {
    if ((d.modes.newsfeed || "off") === "off") return;
    let data;
    try {
      data = await notices(true);
    } catch {
      return;
    }
    if (desktop !== d) return;
    const ids = new Set((data.items || []).map((n) => n.id));
    const fresh = d.news ? (data.items || []).filter((n) => !d.news.has(n.id)) : [];
    d.news = ids;
    const heard = d.modes.newsfeed === "all" ? fresh : fresh.filter((n) => n.source === "lta" || (CHANGES_RE.test(n.title) && !NOT_CHANGES_RE.test(n.title)));
    if (!heard.length) return;
    const from = (n) => (n.source === "lta" ? "LTA" : (data.sources || {})[n.source] || n.source);
    window.sgbusDesktop.notify({
      title: heard.length === 1 ? I18n.t("alerts.newsFrom", "Newsfeed: {from}", { from: from(heard[0]) }) : I18n.t("alerts.newsMany", "Newsfeed: {n} new notices", { n: heard.length }),
      body: heard.slice(0, 3).map((n) => (heard.length === 1 ? n.title : `${from(n)}: ${n.title}`)).join("\n"),
      url: "/#alerts",
    });
  }

  // ---------- wiring ----------

  function init() {
    $("#alertsBtn").addEventListener("click", () => {
      if ($("#alertsSection").hidden) open();
      else close();
    });
    window.wirePanel("alertsSection", close);
    $("#alertsClose").addEventListener("click", close);
    $("#alertsRefresh").addEventListener("click", load);
    $("#alertModes").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-alert-mode]");
      if (btn) setMode(btn.closest("[data-alert-kind]").dataset.alertKind, btn.dataset.alertMode);
    });
    $("#alertsTabs").addEventListener("click", (e) => {
      const t = e.target.closest("[data-alerts-tab]");
      if (t) showTab(t.dataset.alertsTab);
    });
    // Arrow keys move along the tabs, as Favourites' do.
    $("#alertsTabs").addEventListener("keydown", (e) => {
      const tabs = [...document.querySelectorAll("#alertsTabs [role=tab]")];
      const i = tabs.indexOf(document.activeElement);
      const next = { ArrowLeft: i - 1, ArrowRight: i + 1, Home: 0, End: tabs.length - 1 }[e.key];
      if (i === -1 || next == null) return;
      e.preventDefault();
      const to = tabs[(next + tabs.length) % tabs.length];
      to.focus();
      to.click();
    });
    $("#alertsBody").addEventListener("click", (e) => {
      const skipped = e.target.closest("[data-skips-map]");
      if (skipped) {
        close();
        window.LiveMap?.exploreAt({ kind: "stops", codes: skipped.dataset.skipsMap.split(",") });
        return;
      }
      const more = e.target.closest(".alertsMore");
      if (!more) return;
      const others = $("#alertsOthers");
      others.hidden = !others.hidden;
      more.setAttribute("aria-expanded", String(!others.hidden));
      more.textContent = others.hidden ? I18n.t("alerts.showOthers", "Show the other {n}", { n: others.querySelectorAll("li").length }) : I18n.t("alerts.hideThem", "Hide them");
    });

    // In the app: a push that came while it was in front, which FCM leaves to the app to
    // show, and a tapped one. The Get Off Alert's, its last call's, the trip's end and Get ready
    // to board's go to js/trip.js.
    if (inApp()) {
      const fromPush = (n) => ({ ...(n?.data || {}), title: n?.title ?? n?.data?.title, body: n?.body ?? n?.data?.body });
      AppBridge.on("PushNotifications", "pushNotificationReceived", (n) => {
        const d = fromPush(n);
        if (d.type === "get-off" || d.type === "get-off-now" || d.type === "trip-end") {
          window.dispatchEvent(new CustomEvent(`push:${d.type}`, { detail: { tripId: d.tripId, leg: Number(d.leg), text: d.body } }));
        } else if (d.type === "board") {
          window.dispatchEvent(new CustomEvent("push:board", { detail: { tripId: d.tripId, leg: Number(d.leg), text: d.body } }));
        } else if (d.type === "service-alert") {
          AppBridge.notify({ channel: "alerts", tag: "service-alert", title: d.title || I18n.t("alerts.title", "Service Alerts"), body: d.body || "", url: d.url || "/#alerts" });
          if (!$("#alertsSection").hidden) load();
        }
      });
      AppBridge.on("PushNotifications", "pushNotificationActionPerformed", (a) => {
        if (fromPush(a?.notification).type === "service-alert") open();
      });
    }

    // A tapped notification on a page that's already open: the service worker
    // asks it to show the card rather than opening a second window.
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.addEventListener("message", (event) => {
        if (event.data?.type === "open-alerts") open();
      });
    }

    $("#disruptionBar").addEventListener("click", (e) => {
      const action = e.target.closest("[data-disruption]")?.dataset.disruption;
      if (action === "details") {
        open();
      } else if (action === "hide") {
        barPutAway = $("#disruptionBar").dataset.text;
        $("#disruptionBar").hidden = true;
      }
    });
    refreshBar();
    setInterval(refreshBar, BAR_REFRESH_MS);
    document.addEventListener("visibilitychange", refreshBar);

    showModes(storedModes());
    resync();
  }

  window.Alerts = { open, close, pushTarget, notices, stopNotes, noteNavStations, liftStations };
  init();
})();
