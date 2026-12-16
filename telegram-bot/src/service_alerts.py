"""Service Alerts: train service alerts and traffic incidents, sent to subscribers as they
change. A port of sgmrt-alerts' /sub feature (telegram-bot/src/subscriptions.js and
scheduler.js), with LTA's traffic incidents alongside the train alerts.

main-site/api/_push/alerts.js applies the same rules for the web app's notifications; keep the
two in step.
"""

import hashlib
import json
import re
import time

from .db import db

# Train service alerts and traffic alerts are chosen separately, each one of:
# 'all': every train status change / every new traffic incident.
# 'disruptions': train updates only while a disruption is active (plus the one when it
# clears) / only the incidents that can stop or reroute a bus.
# 'off': none of that kind.
# The newsfeed (notices.py) is a third kind: 'all' every new notice and piece of news,
# 'disruptions' only those that change a service. Off unless chosen.
MODES = ("all", "disruptions", "off")
KINDS = ("train", "buses", "traffic", "newsfeed", "lifts")
# Bus messages (diversions, skipped stops) that LTA's train alerts also carry are a fifth kind:
# 'all' every new one, or 'off'. See docs/alerts-buses-spec.md.
BUS_MODES = ("all", "off")
# Station lifts (lifts.py) are a fourth: 'all' every lift going out of service or back, 'mine' only
# those at the stations of the chat's favourite navs (navs.lift_stations), 'off'. Off unless
# chosen. As the site's LIFT_MODES (main-site/api/_push/alerts.js); keep in step.
LIFT_MODES = ("all", "mine", "off")


def modes_for(kind: str) -> tuple:
    """The choices a kind has."""
    return LIFT_MODES if kind == "lifts" else BUS_MODES if kind == "buses" else MODES


# A bus message is one LTA's TrainServiceAlerts carries about buses. In step with `BUS_RE`,
# `RAIL_RE` and `isBusMessage` in main-site/api/_push/alerts.js, main-site/js/alerts.js and
# `Alerts.isBusMessage` in flutter/lib/features/alerts/alerts.dart.
BUS_RE = re.compile(r"\b(bus(es)?\s+services?|bus\s+svcs?|svcs?\s+\d|bus\s+stops?|BS\s?\d{5})\b", re.I)
RAIL_RE = re.compile(r"\b(MRT|LRT|trains?|lines?|stations?|platforms?|shuttles?)\b", re.I)


def is_bus_message(text) -> bool:
    text = str(text or "")
    return bool(BUS_RE.search(text)) and not RAIL_RE.search(text)


def _messages(value) -> list:
    messages = (value or {}).get("Message") if isinstance(value, dict) else None
    return [m for m in messages if isinstance(m, dict)] if isinstance(messages, list) else []


def bus_messages(value) -> list:
    """The bus messages out of a TrainServiceAlerts value."""
    return [m for m in _messages(value) if is_bus_message(m.get("Content"))]


def rail_value(value) -> dict:
    """The value with the bus messages taken out of `Message`."""
    value = dict(value or {})
    if isinstance(value.get("Message"), list):
        value["Message"] = [m for m in value["Message"] if not (isinstance(m, dict) and is_bus_message(m.get("Content")))]
    return value

# LTA incident types, lowercased, that can stop or reroute a bus. The rest (heavy
# traffic, roadworks, weather, unattended vehicles and so on) are "All updates" only.
BLOCKING_TYPES = {
    "accident",
    "vehicle breakdown",
    "road block",
    "diversion",
    "obstacle",
    "fire",
    "plant failure",
}

# An incident LTA drops and lists again inside this window is not announced twice.
_SEEN_FOR_MS = 6 * 60 * 60 * 1000


def _now_ms() -> int:
    return int(time.time() * 1000)


def _int(value, default=1) -> int:
    try:
        return int(value)
    except (TypeError, ValueError):
        return default


def _hash(value) -> str:
    return hashlib.sha1(json.dumps(value, sort_keys=True, ensure_ascii=False).encode()).hexdigest()


# ---------- the rules ----------


def is_blocking(incident: dict) -> bool:
    return incident["type"].strip().lower() in BLOCKING_TYPES


def is_disrupted(status: int, segments: list) -> bool:
    return status > 1 or len(segments) > 0


def train_parts(value: dict) -> tuple[int, list, list]:
    """(status, affected segments, service notices) out of a TrainServiceAlerts value."""
    value = value or {}
    status = _int(value.get("Status")) or 1
    segments = value.get("AffectedSegments") if isinstance(value.get("AffectedSegments"), list) else []
    notices = value.get("Message") if isinstance(value.get("Message"), list) else []
    return status, segments, notices


def incident_key(incident: dict) -> str:
    return f"{incident['type']}|{incident['message']}"


def update_for(modes: dict, train_update: "dict | None", new_incidents: list) -> tuple["dict | None", list]:
    """What one subscriber hears of this poll, given their {"train", "traffic"} modes: the
    train update if their train mode wants it, and the new incidents their traffic mode covers."""
    train_mode, traffic_mode = modes["train"], modes["traffic"]
    train = (
        train_update
        if train_update and (train_mode == "all" or (train_mode == "disruptions" and train_update["disruption"]))
        else None
    )
    if traffic_mode == "all":
        incidents = new_incidents
    elif traffic_mode == "disruptions":
        incidents = [i for i in new_incidents if is_blocking(i)]
    else:
        incidents = []
    return train, incidents


# ---------- subscriptions ----------


def get_modes(chat_id: int) -> "dict | None":
    """The chat's {"train", "buses", "traffic", "newsfeed", "lifts"} modes, or None if it isn't subscribed."""
    row = db.execute(
        "SELECT train_mode, buses_mode, traffic_mode, newsfeed_mode, lifts_mode FROM service_alert_subs WHERE chat_id = ?", (chat_id,)
    ).fetchone()
    return (
        {"train": row["train_mode"], "buses": row["buses_mode"], "traffic": row["traffic_mode"], "newsfeed": row["newsfeed_mode"], "lifts": row["lifts_mode"]}
        if row
        else None
    )


def subscribe(chat_id: int) -> None:
    """Subscribes if needed, to all of both kinds, keeping an existing subscriber's modes."""
    with db:
        db.execute(
            "INSERT INTO service_alert_subs (chat_id, created_at) VALUES (?, ?) ON CONFLICT(chat_id) DO NOTHING",
            (chat_id, _now_ms()),
        )


def set_mode(chat_id: int, kind: str, mode: str) -> "dict | None":
    """Subscribes if needed and sets one kind's mode. Turning the last kind off
    unsubscribes. Returns the modes now in force, or None once unsubscribed."""
    if kind not in KINDS or mode not in modes_for(kind):
        raise ValueError(f"unknown Service Alerts choice: {kind} {mode}")
    subscribe(chat_id)
    with db:
        db.execute(f"UPDATE service_alert_subs SET {kind}_mode = ? WHERE chat_id = ?", (mode, chat_id))
    modes = get_modes(chat_id)
    if modes and all(modes[k] == "off" for k in KINDS):
        unsubscribe(chat_id)
        return None
    return modes


def unsubscribe(chat_id: int) -> None:
    with db:
        db.execute("DELETE FROM service_alert_subs WHERE chat_id = ?", (chat_id,))


def list_subscribers() -> list:
    return db.execute("SELECT chat_id, train_mode, buses_mode, traffic_mode, newsfeed_mode, lifts_mode FROM service_alert_subs").fetchall()


# ---------- what changed since the last poll ----------


def _get_state(feed: str) -> "dict | None":
    row = db.execute("SELECT state FROM service_alert_state WHERE feed = ?", (feed,)).fetchone()
    return json.loads(row["state"]) if row else None


def _set_state(feed: str, state: dict) -> None:
    with db:
        db.execute(
            """
            INSERT INTO service_alert_state (feed, state, updated_at) VALUES (?, ?, ?)
            ON CONFLICT(feed) DO UPDATE SET state = excluded.state, updated_at = excluded.updated_at
            """,
            (feed, json.dumps(state), _now_ms()),
        )


def _lift_key(lift: dict) -> str:
    return f"{'/'.join(lift.get('codes') or [])}|{lift.get('id') or ''}|{lift.get('desc') or ''}"


def diff_lifts(lifts: list) -> dict:
    """Records the lifts out and returns {"out", "back"}: those gone out of service and those back
    since the last poll. Nothing on the first poll, which only records. As the site's diffLifts."""
    prev = _get_state("lifts")
    keys = sorted(_lift_key(l) for l in lifts)
    if not prev or prev.get("keys") != keys:
        _set_state("lifts", {"keys": keys, "lifts": lifts})
    if not prev:
        return {"out": [], "back": []}
    was = set(prev.get("keys") or [])
    now = set(keys)
    return {
        "out": [l for l in lifts if _lift_key(l) not in was],
        "back": [l for l in prev.get("lifts") or [] if _lift_key(l) not in now],
    }


def lifts_for(mode: str, change: dict, stations: list) -> dict:
    """What one chat hears of the lifts' change, by its lifts mode and, for 'mine', its stations."""
    mine = set(stations)
    keep = lambda l: mode == "all" or (mode == "mine" and any(c in mine for c in l.get("codes") or []))  # noqa: E731
    return {"out": [l for l in change.get("out") or [] if keep(l)], "back": [l for l in change.get("back") or [] if keep(l)]}


def diff_newsfeed(items: list) -> list:
    """Records the newsfeed's notices and returns the new ones. The first poll only records,
    so a restart doesn't announce everything as new."""
    prev = _get_state("newsfeed")
    ids = [n["id"] for n in items]
    _set_state("newsfeed", {"ids": ids})
    if prev is None:
        return []
    seen = set(prev.get("ids") or [])
    return [n for n in items if n["id"] not in seen]


def bus_for(mode: str, new_messages: list) -> list:
    """The new bus messages a chat with this buses mode hears."""
    return list(new_messages) if mode == "all" else []


def diff_buses(messages: list) -> list:
    """Records the bus messages' content and returns the new ones (content not in the feed at
    the last look). Empty on the first look, which only records."""
    prev = _get_state("buses")
    contents = [str(m.get("Content") or "").strip() for m in messages]
    _set_state("buses", {"contents": sorted(set(contents))})
    if prev is None:
        return []
    seen = set(prev.get("contents") or [])
    return [m for m, c in zip(messages, contents) if c and c not in seen]


def diff_train(value: dict) -> "dict | None":
    """Records the train alerts and returns the update to announce, or None when nothing
    changed. Pass it the value without bus messages (rail_value). The first poll after a fresh install only records a baseline: otherwise
    every restart would re-announce whatever the status happens to be."""
    status, segments, notices = train_parts(value)
    state = {"status": status, "segments_hash": _hash(segments), "notices_hash": _hash(notices), "rail": True}
    prev = _get_state("train")
    if prev == state:
        return None
    _set_state("train", state)
    # No state, or one taken over every message (before bus messages were split off): only record.
    if prev is None or not prev.get("rail"):
        return None
    # "Disruptions only" hears the update if a disruption is active either side of the
    # change, so it also hears when one clears, but skips notice-only changes while
    # service is normal.
    was_disrupted = prev["status"] > 1 or prev["segments_hash"] != _hash([])
    return {"value": value, "disruption": was_disrupted or is_disrupted(status, segments)}


def diff_traffic(incidents: list) -> list:
    """Records the incidents and returns the ones not seen in the last few hours. Empty on
    the first poll, which only records a baseline."""
    now = _now_ms()
    prev = _get_state("traffic")
    seen = {k: t for k, t in (prev or {}).get("seen", {}).items() if now - t < _SEEN_FOR_MS}

    new = []
    for incident in incidents:
        key = incident_key(incident)
        if prev is not None and key not in seen:
            new.append(incident)
        seen[key] = now

    _set_state("traffic", {"seen": seen})
    return new
