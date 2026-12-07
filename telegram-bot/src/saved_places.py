"""Home, Work and any other place saved, per chat. Home and Work are set in /settings (or
/sethome and /setwork) and /places; the rest, each with a name of its own if you like
("Gym", "Mum's"), only in /places. All of them are offered by the place buttons on the /nav
and /route panels. The web app has the same, kept in the browser.

They share one table: Home and Work under their own kind, the rest under "p:<n>".

The web app and the Android app can give the chat's own places an icon and an order. The bot
doesn't show them (its places keep 📍), but keeps both, from /sync, so they go back the same:
`app_icon` and the order list_places answers in."""

import re
import time

from .db import db

# The kinds, each with its icon and name.
KINDS = {"home": ("🏠", "Home"), "work": ("💼", "Work")}
CUSTOM_ICON = "📍"
# More than anybody saves, and it keeps the /nav and /route panels to a few rows.
MAX_CUSTOM = 30
_CUSTOM_RE = re.compile(r"^p:(\d+)$")
# An app icon's name, as main-site/js/place-icons.js has them ("utensils", "dice-5").
ICON_RE = re.compile(r"^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$")
_COLS = "kind, name, label, lat, lng, stop_code, buses, stops, icon, position"
# A place's preferred stops (ways.py): at most this many, each a five-digit code.
MAX_STOPS = 10
_STOP_RE = re.compile(r"^\d{5}$")
_BUS_RE = re.compile(r"^[A-Z0-9]{1,5}$")


def is_kind(kind) -> bool:
    """Home, Work, or one of the chat's own places' kinds."""
    return isinstance(kind, str) and (kind in KINDS or bool(_CUSTOM_RE.match(kind)))


def _row(row) -> dict:
    kind = row["kind"]
    fixed = KINDS.get(kind)
    return {
        "kind": kind,
        "name": fixed[1] if fixed else (row["name"] or row["label"]),
        "icon": fixed[0] if fixed else CUSTOM_ICON,
        "label": row["label"],
        "lat": row["lat"],
        "lng": row["lng"],
        **({"stop": row["stop_code"]} if row["stop_code"] else {}),
        "buses": [b for b in (row["buses"] or "").split(",") if b],
        "stops": clean_stops((row["stops"] or "").split(",")),
        **({"app_icon": row["icon"]} if not fixed and row["icon"] else {}),
    }


def get_place(chat_id: int, kind: str) -> "dict | None":
    """{kind, name, icon, label, lat, lng}, with `stop` the stop code when it's a bus stop;
    None while unset (or for a place deleted since)."""
    row = db.execute(
        f"SELECT {_COLS} FROM saved_places WHERE chat_id = ? AND kind = ?", (chat_id, kind)
    ).fetchone()
    return _row(row) if row else None


def list_places(chat_id: int) -> list:
    """Every place the chat has saved: Home and Work first, then the rest in the apps' order
    (arrange), then any saved since as they were saved."""
    rows = db.execute(
        f"SELECT {_COLS} FROM saved_places WHERE chat_id = ? ORDER BY position IS NULL, position, rowid", (chat_id,)
    ).fetchall()
    places = [_row(r) for r in rows]
    return sorted(places, key=lambda p: (0 if p["kind"] == "home" else 1 if p["kind"] == "work" else 2))


def custom_count(chat_id: int) -> int:
    return db.execute(
        "SELECT COUNT(*) AS n FROM saved_places WHERE chat_id = ? AND kind LIKE 'p:%'", (chat_id,)
    ).fetchone()["n"]


def set_place(chat_id: int, kind: str, label: str, lat: float, lng: float, stop_code: "str | None" = None) -> None:
    """Saves where a place is, keeping its name. Moved, its preferred stops go: they were near
    where it was (as the web app's form clears them for a new point)."""
    old = db.execute("SELECT lat, lng FROM saved_places WHERE chat_id = ? AND kind = ?", (chat_id, kind)).fetchone()
    if old and _point_key(old["lat"], old["lng"]) != _point_key(lat, lng):
        set_place_stops(chat_id, kind, [])
    with db:
        db.execute(
            """
            INSERT INTO saved_places (chat_id, kind, label, lat, lng, stop_code, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(chat_id, kind) DO UPDATE SET
                label = excluded.label, lat = excluded.lat, lng = excluded.lng,
                stop_code = excluded.stop_code, updated_at = excluded.updated_at
            """,
            (chat_id, kind, label[:120], lat, lng, stop_code, int(time.time() * 1000)),
        )


def add_place(chat_id: int, label: str, lat: float, lng: float, stop_code: "str | None" = None, name: str = "") -> "str | None":
    """Saves a new place of the chat's own, answering its kind, or None when it has as many as
    it can keep."""
    if custom_count(chat_id) >= MAX_CUSTOM:
        return None
    kinds = db.execute("SELECT kind FROM saved_places WHERE chat_id = ? AND kind LIKE 'p:%'", (chat_id,)).fetchall()
    n = max((int(_CUSTOM_RE.match(r["kind"]).group(1)) for r in kinds if _CUSTOM_RE.match(r["kind"])), default=0) + 1
    kind = f"p:{n}"
    set_place(chat_id, kind, label, lat, lng, stop_code)
    if name:
        rename_place(chat_id, kind, name)
    return kind


def rename_place(chat_id: int, kind: str, name: str) -> None:
    """A place of the chat's own named; empty goes back to being called what it is."""
    with db:
        db.execute(
            "UPDATE saved_places SET name = ?, updated_at = ? WHERE chat_id = ? AND kind = ?",
            (name.strip()[:40] or None, int(time.time() * 1000), chat_id, kind),
        )


def set_place_buses(chat_id: int, kind: str, buses: list) -> None:
    """The buses the chat would rather take to a place (ways.py): going there, /nav tags a way on
    one Your bus. They stay with the place when it moves."""
    with db:
        db.execute(
            "UPDATE saved_places SET buses = ?, updated_at = ? WHERE chat_id = ? AND kind = ?",
            (",".join(buses) or None, int(time.time() * 1000), chat_id, kind),
        )


def clean_stops(codes) -> list:
    """Stop codes as a place keeps them (js/ways.js cleanStops): five digits each, once, in
    order, at most MAX_STOPS."""
    out = []
    for c in codes if isinstance(codes, (list, tuple)) else []:
        c = str(c) if isinstance(c, (str, int)) and not isinstance(c, bool) else ""
        if _STOP_RE.match(c) and c not in out:
            out.append(c)
    return out[:MAX_STOPS]


def set_place_stops(chat_id: int, kind: str, codes: list) -> None:
    """The stops the chat would rather use at a place (ways.py): going from or to there, /nav
    plans a way through one and tags it Your stop."""
    with db:
        db.execute(
            "UPDATE saved_places SET stops = ?, updated_at = ? WHERE chat_id = ? AND kind = ?",
            (",".join(clean_stops(codes)) or None, int(time.time() * 1000), chat_id, kind),
        )


def set_app_icon(chat_id: int, kind: str, icon: "str | None") -> None:
    """One of the chat's own places' app icon (sync only); None or "" for the pin."""
    icon = icon if isinstance(icon, str) and ICON_RE.match(icon) and len(icon) <= 40 else None
    with db:
        db.execute("UPDATE saved_places SET icon = ? WHERE chat_id = ? AND kind = ? AND kind LIKE 'p:%'", (icon, chat_id, kind))


def _point_key(lat: float, lng: float) -> str:
    """Where a place is, as the apps key it in an arrangement (js/places.js pointKey)."""
    return f"{lat:.5f},{lng:.5f}"


def arrange_value(chat_id: int) -> str:
    """The chat's own places' order and icons as the apps send them (js/places.js arrangeValue):
    JSON of [where, icon] in order, '' for none."""
    import json

    own = [p for p in list_places(chat_id) if p["kind"].startswith("p:")]
    if not own:
        return ""
    return json.dumps([[_point_key(p["lat"], p["lng"]), p.get("app_icon", "")] for p in own], separators=(",", ":"), ensure_ascii=False)


def apply_arrange(chat_id: int, value) -> bool:
    """Takes an app's order and icons (js/places.js applyArrange): the chat's own places in
    that order, those it hasn't named after them, each one it names wearing its icon. Answers
    whether anything changed."""
    import json

    try:
        want = json.loads(value) if isinstance(value, str) and len(value) <= 20000 else None
    except ValueError:
        return False
    if not isinstance(want, list) or not want or len(want) > 100:
        return False
    key_re = re.compile(r"^-?\d{1,3}\.\d{5},-?\d{1,3}\.\d{5}$")
    want = [
        (e[0], e[1] if len(e) > 1 and isinstance(e[1], str) and ICON_RE.match(e[1]) and len(e[1]) <= 40 else None)
        for e in want
        if isinstance(e, list) and e and isinstance(e[0], str) and key_re.match(e[0])
    ]
    if not want:
        return False
    rank = {k: i for i, (k, _) in enumerate(want)}
    icons = dict(want)
    own = [p for p in list_places(chat_id) if p["kind"].startswith("p:")]
    ordered = sorted(enumerate(own), key=lambda t: rank.get(_point_key(t[1]["lat"], t[1]["lng"]), len(want) + t[0]))
    changed = False
    with db:
        for pos, (_, p) in enumerate(ordered):
            key = _point_key(p["lat"], p["lng"])
            icon = icons[key] if key in icons else p.get("app_icon")
            row = db.execute("SELECT icon, position FROM saved_places WHERE chat_id = ? AND kind = ?", (chat_id, p["kind"])).fetchone()
            if row["icon"] != (icon or None) or row["position"] != pos:
                db.execute("UPDATE saved_places SET icon = ?, position = ? WHERE chat_id = ? AND kind = ?", (icon or None, pos, chat_id, p["kind"]))
                changed = True
    return changed


def _clean_synced_buses(v) -> list:
    """A place's buses from another device, checked one by one: bus numbers, once, up to 20."""
    out = []
    for no in v if isinstance(v, list) else []:
        no = str(no).upper() if isinstance(no, (str, int)) and not isinstance(no, bool) else ""
        if _BUS_RE.match(no) and no not in out:
            out.append(no)
    return out[:20]


def _per_place_value(chat_id: int, field: str) -> str:
    """Every place's preferred stops or buses as the apps send them (js/places.js
    perPlaceValue): JSON of [where, [codes or numbers]] sorted by where, '' for none."""
    import json

    by_where = {}
    for p in list_places(chat_id):
        if p[field]:
            by_where.setdefault(_point_key(p["lat"], p["lng"]), p[field])
    if not by_where:
        return ""
    return json.dumps([[k, by_where[k]] for k in sorted(by_where)], separators=(",", ":"))


def _apply_per_place(chat_id: int, field: str, value, clean, put) -> bool:
    """Takes an app's preferred stops or buses (js/places.js applyPerPlace): each place here at a
    point the value names gets that point's. Answers whether anything changed."""
    import json

    try:
        want = json.loads(value) if isinstance(value, str) and len(value) <= 20000 else None
    except ValueError:
        return False
    # As many as the apps keep places, and Home and Work.
    if not isinstance(want, list) or not want or len(want) > 102:
        return False
    key_re = re.compile(r"^-?\d{1,3}\.\d{5},-?\d{1,3}\.\d{5}$")
    theirs = {e[0]: clean(e[1]) for e in want if isinstance(e, list) and len(e) == 2 and isinstance(e[0], str) and key_re.match(e[0]) and isinstance(e[1], list)}
    changed = False
    for p in list_places(chat_id):
        got = theirs.get(_point_key(p["lat"], p["lng"]))
        if got and got != p[field]:
            put(chat_id, p["kind"], got)
            changed = True
    return changed


def stops_value(chat_id: int) -> str:
    return _per_place_value(chat_id, "stops")


def apply_stops(chat_id: int, value) -> bool:
    return _apply_per_place(chat_id, "stops", value, clean_stops, set_place_stops)


def buses_value(chat_id: int) -> str:
    return _per_place_value(chat_id, "buses")


def apply_buses(chat_id: int, value) -> bool:
    return _apply_per_place(chat_id, "buses", value, _clean_synced_buses, set_place_buses)


def clear_place(chat_id: int, kind: str) -> None:
    with db:
        db.execute("DELETE FROM saved_places WHERE chat_id = ? AND kind = ?", (chat_id, kind))


def nav_end(place: dict) -> dict:
    """A saved place as one end of a nav: just its name and point. Your own places go by
    the name you gave them; Home and Work by where they are."""
    label = place["name"] if place.get("kind", "").startswith("p:") else place["label"]
    return {"label": label, "lat": place["lat"], "lng": place["lng"]}
