"""MRT and LRT stations and their exits, so a search for "Bedok MRT" or "Senja LRT" can
list the bus stops at the station. LTA names those stops "Bedok Stn", or after a block or
a road, never "MRT", so they're found by how close they are to an exit instead.

The stations come from sgraildata, copied from main-site/data/rail.json into
rail_stations.json by scripts/vendor-rail.mjs. Each has its names in other languages
(scripts/vendor-rail-names.mjs): zh Chinese, ta Tamil, py the Chinese in pinyin, tr the Tamil
in Latin letters, ms Malay where it isn't the English one. match_stations() finds a station by
any of them, in step with the site's js/station-search.js. Chinese typed with the wrong characters
of the right sound finds them too (欲狼 for 裕廊: by_sound), from `say`, each syllable in a station's
name with the characters said that way."""

import json
import re
import unicodedata
from pathlib import Path

with open(Path(__file__).with_name("rail_stations.json"), encoding="utf-8") as f:
    _DATA = json.load(f)
STATIONS = _DATA["stations"]
SAY = _DATA["say"]

# "Bedok MRT", "Bedok MRT station", "Senja LRT", "Bedok station". Not "Bedok Stn": that's
# how LTA names stops, so it stays a search of their names.
_STATION_QUERY_RE = re.compile(r"^(?P<name>.+?)\s+(?:(?:mrt|lrt)(?:\s+(?:station|stn))?|station)\.?$", re.I)

# Line code prefixes of the LRT lines: Bukit Panjang, Sengkang and Punggol.
_LRT_PREFIXES = ("BP", "SW", "SE", "STC", "PW", "PE", "PTC")


def _key(name: str) -> str:
    return " ".join(name.casefold().replace("'", "").split())


def find_station(query: str) -> "dict | None":
    """The station a search like "Bedok MRT" asks for: the one of that name, or else the
    only one whose name starts with it ("Botanic MRT"). None for any other search, or one
    that could be several stations."""
    m = _STATION_QUERY_RE.match(query.strip())
    if not m:
        return None
    wanted = _key(m["name"])
    exact = [s for s in STATIONS if _key(s["name"]) == wanted]
    if exact:
        return exact[0]
    starts = [s for s in STATIONS if _key(s["name"]).startswith(wanted)]
    return starts[0] if len(starts) == 1 else None


def station_label(station: dict) -> str:
    """ "Bedok MRT station", "Senja LRT station", or both for an interchange like
    Choa Chu Kang."""
    lrt = any(code.startswith(_LRT_PREFIXES) for code in station["codes"])
    mrt = any(not code.startswith(_LRT_PREFIXES) for code in station["codes"])
    kind = "MRT/LRT" if lrt and mrt else "LRT" if lrt else "MRT"
    return f"{station['name']} {kind} station"


def station_points(station: dict) -> list:
    """Where to measure from: each exit, or the station itself where none are known."""
    return station["exits"] or [[station["lat"], station["lng"]]]


def station_near(lat: float, lng: float, route: str = "", within_m: float = 250) -> "dict | None":
    """The station at a point (a stop of a trip's train ride): the nearest one within `within_m`
    metres, a station on the ride's line (`route`, "EW") first. None where there's none."""
    import math
    cos = math.cos(math.radians(lat))
    best = None
    for st in STATIONS:
        d = math.hypot((st["lat"] - lat) * 111320, (st["lng"] - lng) * 111320 * cos)
        if d > within_m:
            continue
        on = bool(route) and any(c.startswith(route) and c[len(route):].isdigit() for c in st["codes"])
        key = (not on, d)
        if best is None or key < best[0]:
            best = (key, st)
    return best[1] if best else None


# ---- Names in other languages. In step with js/station-search.js ----

_PUNCT_RE = re.compile(r"[\s\-'\u2019\u2018`.,/()\u00b7_]+")
_CJK_RE = re.compile("[\u3400-\u9fff]")
_TAMIL_RE = re.compile("[\u0b80-\u0bff]")
_LATIN_RE = re.compile(r"^[a-z0-9]+$")
# Latin-letter names (pinyin, Tamil in Latin letters) need a few letters, or "an" finds half the map.
_MIN_LATIN = 3


def norm(s) -> str:
    """Typed text and names compared alike: lower case, no spaces, hyphens, apostrophes or other
    punctuation, and no accents on Latin letters (ü is u). Tamil's vowel signs are combining
    marks too, so only Latin letters lose theirs."""
    out = (s or "").lower()
    out = "".join(
        "".join(ch for ch in unicodedata.normalize("NFD", c) if not unicodedata.combining(ch)) if "\u00c0" <= c <= "\u024f" else c
        for c in out
    )
    return _PUNCT_RE.sub("", out)


def fold(n: str) -> str:
    """The Tamil in Latin letters is written more than one way, so both sides are folded to
    one: g/k, d/t, b/p, c/s/ch/sh/j, zh as l, th as t, w as v, a doubled letter as one."""
    n = n.replace("zh", "l")
    n = re.sub("ch|sh", "c", n)
    n = re.sub("th|dh", "t", n)
    n = re.sub("kh|gh", "k", n)
    n = re.sub("ph|bh", "p", n)
    n = re.sub("[szj]", "c", n)
    n = n.replace("g", "k").replace("d", "t").replace("b", "p").replace("w", "v")
    return re.sub(r"(.)\1+", r"\1", n)


_KEYS: dict = {}


def _keys(s: dict) -> tuple:
    k = _KEYS.get(s["codes"][0])
    if k is None:
        k = _KEYS[s["codes"][0]] = (
            norm(s["name"]), norm(s.get("ms")), norm(s.get("zh")), norm(s.get("py")), norm(s.get("ta")),
            fold(norm(s.get("tr"))), [c.lower() for c in s["codes"]],
        )
    return k


# ---- Chinese by its sound (docs/search-typos-spec.md) ----

# The word for a station after its name, left off: 裕廊地铁站, 裕廊站.
_STATION_WORD_RE = re.compile("(?:地铁|地鐵|轻轨|輕軌)?(?:站|车站|車站)$|(?:地铁|地鐵|轻轨|輕軌)$")

# Each character to its syllables, from SAY.
_SOUNDS: dict = {}
for _syllable, _chars in SAY.items():
    for _c in _chars:
        _SOUNDS.setdefault(_c, []).append(_syllable)


def _alike(s: str) -> str:
    """Sounds many people don't tell apart, as one: zh, ch and sh with z, c and s, n with l at
    the start, ng with n at the end."""
    return re.sub("ng$", "n", re.sub("^n", "l", re.sub("^([zcs])h", r"\1", s)))


def by_sound(q: str) -> list:
    """The stations whose names have a run said as the characters typed, as match_stations()'s
    hits, each with "fixed", its own characters there ("裕廊"), or "" if they're the ones typed
    (裕廊站). None for one character, which too many names have. By exact syllables, or if none,
    with the sounds alike."""
    typed = _STATION_WORD_RE.sub("", q)
    if len(typed) < 2 or not all(_CJK_RE.match(c) for c in typed):
        return []
    for same in (str, _alike):
        ways = [{same(s) for s in _SOUNDS.get(c, ())} for c in typed]
        out = []
        for station in STATIONS:
            zh, py = station.get("zh") or "", (station.get("py") or "").split(" ")
            if len(zh) != len(py):
                continue
            for at in range(len(zh) - len(typed) + 1):
                if all(c == zh[at + i] or same(py[at + i]) in ways[i] for i, c in enumerate(typed)):
                    own = zh[at:at + len(typed)]
                    out.append({"station": station, "via": {"zh"}, "latin": False,
                                "exact": len(typed) == len(zh), "fixed": "" if own == typed else own})
                    break
        if out:
            return out
    return []


def fixed_name(hits: list) -> str:
    """What the stations found by sound are really called, for 'Showing "裕廊"': "" if none were."""
    return " / ".join(dict.fromkeys(h["fixed"] for h in hits if h.get("fixed")))


_DEVICE = {"en": ("en",), "ms": ("en", "ms"), "zh-sg": ("zh",), "zh": ("zh",), "ta": ("ta",)}


def in_lang(via, lang: str) -> bool:
    """Whether a match is through a name in the user's language (Telegram's language code:
    "en", "ms", "zh-hans", "ta"). Malay has the English names but for two."""
    l = (lang or "en").lower()
    device = _DEVICE.get(l) or _DEVICE.get(l.split("-")[0]) or ("en",)
    return any(v in device for v in via)


def match_stations(query: str, lang: "str | None" = None) -> list:
    """The stations a search names, as [{"station", "via", "latin", "exact"}]: via the languages
    it matched through ("en" name or code, "ms", "zh" Chinese or pinyin, "ta" Tamil or its
    Latin letters). The user's language first, and a whole name before part of one. Chinese that's
    in no station's name is matched by its sound, with "fixed" on each (by_sound)."""
    q = norm(query)
    if not q:
        return []
    latin = bool(_LATIN_RE.match(q))
    out = []
    for s in STATIONS:
        en, ms, zh, py, ta, tr, codes = _keys(s)
        via = set()
        if q in en or q in codes:
            via.add("en")
        if ms and q in ms:
            via.add("ms")
        if (_CJK_RE.search(q) and q in zh) or (latin and len(q) >= _MIN_LATIN and q in py):
            via.add("zh")
        if (_TAMIL_RE.search(q) and q in ta) or (latin and len(q) >= _MIN_LATIN and fold(q) in tr):
            via.add("ta")
        if via:
            exact = q in (en, ms, zh, py, ta) or fold(q) == tr or q in codes
            out.append({"station": s, "via": via, "latin": latin, "exact": exact})
    if not out and _CJK_RE.search(q):
        out = by_sound(q)
    def rank(h):
        return (2 if lang is not None and not in_lang(h["via"], lang) else 0) + (0 if h["exact"] else 1)
    return sorted(out, key=rank)  # stable


def named_stations(hits: list, lang: str, direct_count: int) -> list:
    """Of match_stations()'s, those found by a name in another language: not by the English
    name alone. Pinyin and Tamil in Latin letters are short and common, so for any language but
    their own they only count when the stop search found nothing by itself (`direct_count`)."""
    return [
        h for h in hits
        if any(v != "en" for v in h["via"]) and (not h["latin"] or "ms" in h["via"] or in_lang(h["via"], lang) or direct_count == 0)
    ]


_NAMED: dict = {}


def stops_named(station: dict, stops: list) -> list:
    """The codes of the stops named after the station: its English name at a word boundary, then
    Stn, Station, Int, Interchange, Ter, Terminal, MRT or LRT ("Bedok Stn Exit B", "Bedok Int")."""
    key = station["codes"][0]
    done = _NAMED.get(key)
    if done and done[0] is stops:
        return done[1]
    words = r"\s+".join(re.escape(w) for w in station["name"].split())
    pattern = re.compile(rf"(?:^|[^a-z0-9])" + words + r"\s+(?:stn|station|int|interchange|ter|terminal|mrt|lrt)(?![a-z0-9])", re.I)
    codes = [s["code"] for s in stops if pattern.search(s["name"] or "")]
    _NAMED[key] = (stops, codes)
    return codes


def combine_stops(direct: list, through: list, lang: str, limit: int) -> list:
    """Stops found by their own name (`direct`) and through a station's name (`through`, as
    {"stop", "station", "device"}), merged: the user's language first, then the order they
    came, direct before through. A stop found both ways is listed once, with "via" the station."""
    direct_rank = 0 if in_lang(("en",), lang) else 1
    seen: dict = {}
    items: list = []

    def add(stop, rank, via=None):
        have = seen.get(stop["code"])
        if have is None:
            item = dict(stop)
            if via is not None:
                item["via"] = via
            seen[stop["code"]] = [item, rank]
            items.append(item)
            return
        have[1] = min(have[1], rank)
        if via is not None and "via" not in have[0]:
            have[0]["via"] = via

    for d in direct:
        add(d, direct_rank)
    for t in through:
        add(t["stop"], 0 if t["device"] else 1, t["station"])
    ranked = sorted(range(len(items)), key=lambda i: (seen[items[i]["code"]][1], i))
    return [items[i] for i in ranked][:limit]


def display_name(station: dict, lang: str) -> dict:
    """A station's name in this language: Chinese or Tamil with the English beside it
    ({"name": "勿洛", "lang": "zh", "other": "Bedok"}), or the English one."""
    l = (lang or "en").lower()
    if l.split("-")[0] == "zh" and station.get("zh"):
        return {"name": station["zh"], "lang": "zh", "other": station["name"]}
    if l.split("-")[0] == "ta" and station.get("ta"):
        return {"name": station["ta"], "lang": "ta", "other": station["name"]}
    return {"name": station["name"], "lang": "", "other": ""}


def station_label_in(station: dict, lang: str) -> str:
    """ "勿洛 / Bedok MRT station" in Chinese or Tamil, "Bedok MRT station" otherwise."""
    d = display_name(station, lang)
    return f"{d['name']} / {station_label(station)}" if d["lang"] else station_label(station)
