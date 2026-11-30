"""Lifts out of service at MRT and LRT stations, from the site's /api/lifts (LTA's
FacilitiesMaintenance, main-site/api/_lifts/lta.js): each lift's station codes, its ID and the part
of the station it serves.

/alerts lists every station's (service_alerts_view.py), a station's train times list its own
(trains.py), and Navigate's train rides warn where they're boarded or left (nav_view.py). It only
warns: ways are planned as ever.

Keep in step with main-site/js/lifts.js."""

import time

import httpx

from .config import config
from .http_client import shared_client

FRESH_S = 60
_kept = {"at": 0.0, "lifts": None}


async def fetch_lifts(fresh: bool = False) -> "list | None":
    """Every lift out now, kept a minute; None when it can't be had. `fresh`: asked for now
    whatever's kept, and None if that fails, for the minute's Service Alerts poll, which mustn't
    diff an old list."""
    if fresh or _kept["lifts"] is None or time.time() - _kept["at"] >= FRESH_S:
        try:
            res = await shared_client().get(config.nav_api_url.rstrip("/") + "/api/lifts", timeout=15)
            res.raise_for_status()
            lifts = res.json().get("lifts")
            if not isinstance(lifts, list):
                raise ValueError("no lifts in the answer")
            _kept.update(at=time.time(), lifts=lifts)
        except (httpx.HTTPError, ValueError) as err:
            print(f"[lifts] {err}")
            if fresh:
                return None
    return _kept["lifts"]


def _codes(codes) -> set:
    items = codes if isinstance(codes, (list, tuple)) else str(codes or "").split("/")
    return {str(c).strip().upper() for c in items if str(c).strip()}


def at(lifts: "list | None", codes) -> list:
    """The lifts out at a station, by its codes ("NS24/NE6/CC1")."""
    want = _codes(codes)
    return [l for l in lifts or [] if any(c.upper() in want for c in l.get("codes") or [])]


def lift_text(lift: dict) -> str:
    """"Exit A street level – concourse (lift B2L01)"."""
    what = lift.get("desc") or "A lift"
    return f"{what} (lift {lift['id']})" if lift.get("id") else what


def count_text(n: int) -> str:
    return "1 lift out of service" if n == 1 else f"{n} lifts out of service"


def station_lines(lifts: "list | None", codes) -> list:
    """A station's lifts out of service: a heading, then each. [] with none."""
    out = at(lifts, codes)
    if not out:
        return []
    return [f"🛗 {count_text(len(out))}", *(f"• {lift_text(l)}" for l in out)]


def leg_lines(leg: dict, prev: "dict | None", lifts: "list | None") -> list:
    """Navigate's train ride: a warning for each station it's boarded or left at with a lift out. A
    change between two trains is said once, on the first ride."""
    changed_here = (prev or {}).get("mode") == "train" and ((prev.get("to") or {}).get("code") == (leg.get("from") or {}).get("code"))
    stations = ([] if changed_here else [leg.get("from")]) + [leg.get("to")]
    lines = []
    for s in stations:
        out = at(lifts, (s or {}).get("code"))
        if out:
            name = str((s or {}).get("name") or "").strip()
            lines.append(f"   🛗 Lift out of service at {name}: {'; '.join(lift_text(l) for l in out)}.")
    return lines


def alerts_lines(lifts: "list | None") -> list:
    """/alerts' Station lifts: how many are out and each, by station."""
    if lifts is None:
        return ["Couldn't reach LTA for lift maintenance. Try Refresh in a minute."]
    if not lifts:
        return ["Every station lift is working."]
    return [f"{count_text(len(lifts))}:", *(f"• {l.get('station', '')} {' '.join(l.get('codes') or [])}: {lift_text(l)}" for l in lifts)]
