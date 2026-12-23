import math
import re
import sqlite3
from typing import Optional

from . import spelling
from .contractions import matcher
from .db import db
from .journeys import invalidate_network
from .lta import fetch_all_bus_stops
from .stations import (
    STATIONS, combine_stops, find_station, fixed_name, in_lang, match_stations, named_stations, station_points,
    stops_named,
)


def _haversine_meters(lat1, lon1, lat2, lon2) -> Optional[float]:
    if any(v is None for v in (lat1, lon1, lat2, lon2)):
        return None
    r = 6371000
    d_lat = math.radians(lat2 - lat1)
    d_lon = math.radians(lon2 - lon1)
    a = (
        math.sin(d_lat / 2) ** 2
        + math.cos(math.radians(lat1)) * math.cos(math.radians(lat2)) * math.sin(d_lon / 2) ** 2
    )
    return round(r * 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a)))


async def refresh_bus_stops() -> int:
    """Downloads the latest bus stop list from LTA DataMall and refreshes the local cache."""
    stops = await fetch_all_bus_stops()
    with db:
        db.executemany(
            """
            INSERT INTO bus_stops (code, name, road, lat, lng)
            VALUES (:code, :name, :road, :lat, :lng)
            ON CONFLICT(code) DO UPDATE SET
                name = excluded.name,
                road = excluded.road,
                lat = excluded.lat,
                lng = excluded.lng
            """,
            stops,
        )
    _words.clear()
    invalidate_network()
    return len(stops)


def bus_stops_count() -> int:
    return db.execute("SELECT COUNT(*) AS n FROM bus_stops").fetchone()["n"]


def get_bus_stop_by_code(code: str) -> Optional[sqlite3.Row]:
    return db.execute("SELECT * FROM bus_stops WHERE code = ?", (code,)).fetchone()


# A stop with the same name as another this close is the same place under two codes: an
# interchange split in two, each with buses of its own (Woodlands Int is 46008 and 46009).
# The same as SAME_PLACE_M in main-site/script.js.
SAME_PLACE_M = 250


def same_place_stops(code: str) -> list:
    """The other stops named the same as this one and within SAME_PLACE_M of it."""
    stop = get_bus_stop_by_code(code)
    if not stop or stop["lat"] is None or stop["lng"] is None:
        return []
    rows = db.execute(
        "SELECT * FROM bus_stops WHERE name = ? COLLATE NOCASE AND code != ? AND lat IS NOT NULL AND lng IS NOT NULL",
        (stop["name"], code),
    ).fetchall()
    return [
        r for r in rows if _haversine_meters(stop["lat"], stop["lng"], r["lat"], r["lng"]) <= SAME_PLACE_M
    ]


# LTA's stop names always shorten a station to "Stn" ("Bedok Stn Exit B"), so a search
# saying "station", "MRT" or "LRT" is also tried that way. Whole words only: the one stop
# name with "station" spelled out is in "Substation", at Lim Chu Kang.
_STN_WORDS_RE = re.compile(r"\b(?:(?:mrt|lrt)\s+(?:station|stn)|mrt|lrt|station)\b")


def _plain_match(q: str, stop) -> bool:
    """Whether a stop matches a search as typed, as the query below does: the search in its
    name or road, or in its name with MRT or station as LTA's "Stn"."""
    name, road = (stop["name"] or "").lower(), (stop["road"] or "").lower()
    return q in name or q in road or _STN_WORDS_RE.sub("stn", q) in name


# The words a search is spelled with (spelling.py), kept with how many stops they were made from:
# made again after a refresh, here or by refresh_stops.py.
_words: dict = {}


def _vocab() -> dict:
    n = bus_stops_count()
    if _words.get("n") != n:
        stops = db.execute("SELECT name, road FROM bus_stops ORDER BY code").fetchall()
        _words.update(n=n, vocab=spelling.make_vocab(stops, STATIONS))
    return _words["vocab"]


def find_bus_stops(query: str, limit: int = 10, lang: str = "en", guess: bool = True) -> tuple:
    """The stops a search matches (search_bus_stops), as (stops, fixed). When nothing matches,
    what was probably meant is searched for instead, "bedko" as "Bedok" (spelling.py) and Chinese
    by its sound (stations.by_sound), and `fixed` is what that was, for spelling.fixed_note to
    say; otherwise "". `guess` False finds only what matches as typed. In step with the site's
    matchStops (script.js) and the app's StopSearch."""
    stops = search_bus_stops(query, limit, lang)
    if stops:
        # Only a stop found through a station's name can have been found by its sound.
        heard = fixed_name(match_stations(query, lang)[:3]) if "via" in stops[0] else ""
        return ([], "") if heard and not guess else (stops, heard)
    if not guess or not query.strip() or query.strip().isdigit():
        return [], ""
    fixed = spelling.fix(query, _vocab(), lambda text: bool(search_bus_stops(text, 1, lang)))
    return (search_bus_stops(fixed, limit, lang), fixed) if fixed else ([], "")


def search_bus_stops(query: str, limit: int = 10, lang: str = "en") -> list:
    """The stops a search matches (_search_by_name), and those named after a station found by
    its name in another language: Chinese or Tamil, pinyin or Tamil in Latin letters, as
    "勿洛" or "wuluo" for Bedok ("Bedok Stn Exit B", "Bedok Int"). Each of those has "via", the
    station. The user's language (`lang`, Telegram's code: en, ms, zh-hans, ta) first. In step
    with the site's searchStops (script.js). What someone typed goes to find_bus_stops, which
    tries again as what was probably meant."""
    base = [dict(r) for r in _search_by_name(query, limit)]
    q = query.strip()
    if (base and "distance" in base[0]) or q.isdigit() or not q:
        return base
    hits = named_stations(match_stations(q, lang), lang, len(base))[:3]
    if not hits:
        return base
    stops = [dict(r) for r in db.execute("SELECT code, name, road, lat, lng FROM bus_stops").fetchall()]
    by_code = {s["code"]: s for s in stops}
    through = [
        {"stop": by_code[code], "station": h["station"], "device": in_lang(h["via"], lang)}
        for h in hits for code in stops_named(h["station"], stops)
    ]
    return combine_stops(base, through, lang, limit)


def _search_by_name(query: str, limit: int = 10) -> list:
    """Search cached bus stops by exact code, code prefix, or a substring of the name/road.
    A station, as "Bedok MRT" or "Senja LRT", lists the stops at it instead, nearest first
    and with their distance from the closest exit. A word LTA shortens matches all its forms,
    so "Bukit Batok" finds "Bt Batok Int", and a search of several words matches them in any
    order across name and road, so "blk 109 bedok" finds Blk 109 on Bedok Nth Rd
    (contractions.py)."""
    q = query.strip().lower()
    if not q:
        return []

    station = find_station(q)
    if station:
        at_station = bus_stops_at_station(station, limit)
        if at_station:
            return at_station

    if q.isdigit():
        return db.execute(
            "SELECT * FROM bus_stops WHERE code LIKE ? ORDER BY code LIMIT ?",
            (f"{q}%", limit),
        ).fetchall()

    as_stn = _STN_WORDS_RE.sub("stn", q)
    swaps = matcher(q)
    if swaps.widens:
        # Checked here rather than in SQL, which has no regular expressions. Matches in one
        # piece come first, in the query's order below, then those word by word, so a road
        # typed in full still lists its own stops first.
        found = []
        for row in db.execute("SELECT * FROM bus_stops").fetchall():
            name, road = (row["name"] or "").lower(), (row["road"] or "").lower()
            if _plain_match(q, row) or swaps.test(name) or swaps.test(road):
                found.append((0, row))
            elif swaps.words(f"{name}\n{road}"):
                found.append((1, row))
        found.sort(key=lambda f: (f[0], 0 if f[1]["name"].lower().startswith((q, as_stn)) else 1, f[1]["name"]))
        return [row for _, row in found[:limit]]
    return db.execute(
        """
        SELECT * FROM bus_stops
        WHERE LOWER(name) LIKE ? OR LOWER(road) LIKE ? OR LOWER(name) LIKE ?
        ORDER BY
            CASE WHEN LOWER(name) LIKE ? OR LOWER(name) LIKE ? THEN 0 ELSE 1 END,
            name
        LIMIT ?
        """,
        (f"%{q}%", f"%{q}%", f"%{as_stn}%", f"{q}%", f"{as_stn}%", limit),
    ).fetchall()


def search_note(query: str, matches: list) -> str:
    """ "Also searched Bt for Bukit", when some of a search's matches were only found by
    swapping a word for another of its forms; otherwise ""."""
    q = query.strip().lower()
    swaps = matcher(q) if q and not q.isdigit() else None
    if not swaps or not swaps.widens:
        return ""
    swapped_only = [
        text for stop in matches if not _plain_match(q, stop)
        for text in ((stop["name"] or "").lower(), (stop["road"] or "").lower())
    ]
    return swaps.note(swapped_only) if swapped_only else ""


# How far from a station exit a stop can be and still count as at the station: across the
# road and a little way along it.
STATION_RADIUS_M = 250


def bus_stops_at_station(station: dict, limit: int = 10) -> list[dict]:
    """The stops within STATION_RADIUS_M of any of a station's exits, nearest first, each
    with its distance from the closest exit."""
    points = station_points(station)
    found = []
    for row in db.execute("SELECT * FROM bus_stops").fetchall():
        distances = [_haversine_meters(lat, lng, row["lat"], row["lng"]) for lat, lng in points]
        distances = [d for d in distances if d is not None]
        if distances and min(distances) <= STATION_RADIUS_M:
            found.append({**dict(row), "distance": min(distances)})
    found.sort(key=lambda s: s["distance"])
    return found[:limit]


def nearest_bus_stops(lat: float, lng: float, limit: int = 8) -> list[dict]:
    """Returns the closest cached bus stops to a given coordinate, nearest first."""
    rows = db.execute("SELECT * FROM bus_stops").fetchall()
    with_distance = []
    for row in rows:
        distance = _haversine_meters(lat, lng, row["lat"], row["lng"])
        if distance is not None:
            item = dict(row)
            item["distance"] = distance
            with_distance.append(item)
    with_distance.sort(key=lambda s: s["distance"])
    return with_distance[:limit]
