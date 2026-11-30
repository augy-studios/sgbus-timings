"""How crowded MRT and LRT stations are, from the site's /api/crowd and /api/crowd-forecast: LTA's
platform crowd density now, read every 10 minutes, and today's forecast by the half hour
(main-site/api/_crowd/lta.js), each line's platforms at a station by that line's code ("CC6").

A station's train times (trains.py) start with each line's crowd now and when today's forecast has
it busiest, and Navigate's train rides (nav_view.py) say the crowd where they're boarded, and why a
change to the Circle Line's Dhoby Ghaut shuttle is where it is (the site's /api/nav picks it).

Keep in step with main-site/js/crowd.js."""

import re
import time
from datetime import datetime, timedelta, timezone

import httpx

from .config import config
from .http_client import shared_client

SGT = timezone(timedelta(hours=8))
FRESH_S = 60  # asked again after this
KEEP_MS = 20 * 60 * 1000  # no longer "now" after this
WORD = {"l": "Low", "m": "Moderate", "h": "High"}
DOT = {"l": "🟢", "m": "🟡", "h": "🔴"}
RANK = {"l": 0, "m": 1, "h": 2}
# LTA's lines, and the codes of a ride's route (the site's js/nav-core/network.js) on each.
LINE_OF = {"CC": "CCL", "CE": "CCL", "CG": "CGL", "DT": "DTL", "EW": "EWL", "NE": "NEL", "NS": "NSL", "BP": "BPL",
           "SE": "SLRT", "SW": "SLRT", "STC": "SLRT", "SK": "SLRT", "SKE": "SLRT", "SKW": "SLRT",
           "PE": "PLRT", "PW": "PLRT", "PTC": "PLRT", "PG": "PLRT", "PGE": "PLRT", "PGW": "PLRT", "TE": "TEL"}

_now = {"at": 0.0, "data": None}  # fetched at (s), the answer
_forecast = {"day": None, "stations": {}}


def line_of(code: str) -> "str | None":
    return LINE_OF.get(re.sub(r"\d+[A-Z]?$", "", str(code).upper()))


def codes_of(codes) -> list:
    items = codes if isinstance(codes, (list, tuple)) else str(codes or "").split("/")
    return [str(c).strip().upper() for c in items if str(c).strip()]


def _base() -> str:
    return config.nav_api_url.rstrip("/")


async def fetch_now() -> "dict | None":
    """Every station's level now, {"at", "stations"}, kept for a minute; None when it can't be had
    or it's too old to be now."""
    if _now["data"] is None or time.time() - _now["at"] >= FRESH_S:
        try:
            res = await shared_client().get(_base() + "/api/crowd", timeout=15)
            res.raise_for_status()
            data = res.json()
            if isinstance(data.get("stations"), dict):
                _now.update(at=time.time(), data=data)
        except (httpx.HTTPError, ValueError) as err:
            print(f"[crowd] {err}")
    return fresh(_now["data"])


def fresh(data: "dict | None", now_ms: "float | None" = None) -> "dict | None":
    """`data` if its reading is recent enough to be now."""
    now_ms = now_ms if now_ms is not None else time.time() * 1000
    if not data or not data.get("stations"):
        return None
    at = data.get("at") or now_ms
    return data if now_ms - at < KEEP_MS else None


def _today() -> str:
    return datetime.now(SGT).strftime("%Y-%m-%d")


async def fetch_forecast(codes) -> dict:
    """Today's forecast for these codes, {"CC6": "lllm…"}: 48 half hours from midnight, kept for
    the day."""
    want = [c for c in codes_of(codes) if line_of(c)]
    if _forecast["day"] != _today():
        _forecast.update(day=_today(), stations={})
    missing = [c for c in want if c not in _forecast["stations"]]
    if missing:
        try:
            res = await shared_client().get(_base() + "/api/crowd-forecast", params={"codes": ",".join(missing)}, timeout=20)
            res.raise_for_status()
            got = res.json()
            if got.get("day") == _forecast["day"]:
                _forecast["stations"].update(got.get("stations") or {})
        except (httpx.HTTPError, ValueError) as err:
            print(f"[crowd] {err}")
    return {c: _forecast["stations"][c] for c in want if c in _forecast["stations"]}


def _clock(ms: float) -> str:
    return datetime.fromtimestamp(ms / 1000, SGT).strftime("%H:%M")


def busiest_times(slots: str) -> list:
    """When today's forecast has it High, as the start of each run of high half hours: ["08:00"]."""
    out = []
    for i, level in enumerate(slots):
        if level == "h" and (i == 0 or slots[i - 1] != "h"):
            out.append(f"{i // 2:02d}:{'30' if i % 2 else '00'}")
    return out


def station_lines(codes, now: "dict | None", forecast: dict) -> list:
    """A station's crowd, a line each of its lines: "CC10 🟢 Low now · busiest today around 08:00",
    then LTA's time. [] with nothing to say."""
    stations = (now or {}).get("stations") or {}
    # An interchange's lines that match, now and in the forecast, share one line: LTA lists each
    # line's crowd at a station, but they're the same (the site's groups, main-site/js/crowd.js).
    groups = []
    for c in codes_of(codes):
        if not line_of(c):
            continue
        level, slots = stations.get(c), forecast.get(c)
        if not level and not slots:
            continue
        same = next((g for g in groups if g["level"] == level and g["slots"] == slots), None)
        if same:
            same["codes"].append(c)
        else:
            groups.append({"codes": [c], "level": level, "slots": slots})
    lines = []
    for g in groups:
        c, level, slots = ", ".join(g["codes"]), g["level"], g["slots"]
        parts = [f"{c} {DOT[level]} {WORD[level]} now" if level else f"{c}: no reading now"]
        if slots:
            busy = busiest_times(slots)
            parts.append(f"busiest today around {' and '.join(busy[:3])}" if busy else "not crowded at any time today")
        lines.append(" · ".join(parts))
    if not lines:
        return []
    at = (now or {}).get("at")
    note = (f"LTA's crowd levels at {_clock(at)}, read every 10 minutes." if at
            else "No crowd levels now; that's LTA's forecast for today.")
    return ["How crowded", *lines, note]


def code_on(station: "dict | None", route: str) -> "str | None":
    """A station on a ride, its code on the ride's line: "CC10/DT26" on the CC Line is CC10."""
    line = line_of(route)
    return next((c for c in codes_of((station or {}).get("code")) if line_of(c) == line), None)


def leg_lines(leg: dict, prev: "dict | None", now: "dict | None") -> list:
    """Navigate's train ride: the crowd now where it's boarded, and, getting on the Dhoby Ghaut
    shuttle off the loop, why there. [] with no reading."""
    stations = (now or {}).get("stations") or {}
    code = code_on(leg.get("from"), leg.get("route", ""))
    level = stations.get(code) if code else None
    if not level:
        return []
    name = str((leg.get("from") or {}).get("name") or code).strip()
    out = [f"   👥 Crowd at {name} now: {DOT[level]} {WORD[level]}"]
    if leg.get("dhobyShuttle") and (prev or {}).get("mode") == "train" and prev.get("route") == "CC" and not prev.get("dhobyShuttle"):
        out.append(f"   Change to the Dhoby Ghaut shuttle at {name}: the least crowded of Stadium, Nicoll Highway and Promenade now.")
    return out
