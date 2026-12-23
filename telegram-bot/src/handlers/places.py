"""/places: Home, Work and the chat's own places, as the web app's Places has them. Each one
plans the way there (/nav, from wherever you send), shares it as a "How to get to" link,
or is renamed, moved or deleted; /addplace (or the button) saves a new one, with a name of
your own if you like. Every place is also a button on the /nav and /route panels.

A place can have stops you'd rather use there, ticked from those within STOPS_NEAR_M of it, as
the web app's place form has them: /nav plans a way through one and tags it Your stop, and the
place's card shows each one's next buses."""

import asyncio
from urllib.parse import quote

from telethon import Button, events

from ..bus_stops import get_bus_stop_by_code, nearest_bus_stops
from ..buttons import make_button
from ..flows import Flow, clear_flow, get_flow, register_flow, set_flow
from ..format import escape_md
from ..nav_api import NavError, places, share_place
from ..lta import fetch_arrivals
from ..nav_view import NO_MATCH, _eta_text, place_button_text, places_title
from ..reply import edit_rich_message, send_rich_message
from ..saved_places import (
    KINDS,
    MAX_CUSTOM,
    MAX_STOPS,
    add_place,
    clear_place,
    get_place,
    is_kind,
    list_places,
    nav_end,
    rename_place,
    set_place,
    set_place_buses,
    set_place_stops,
)
from ..user_settings import get_clock_times
from ..ways import parse_buses
from .nav import send_nav_panel
from .settings import start_edit_place

# The stops a place offers to tick (as js/places.js): those this near it, at most this many.
STOPS_NEAR_M = 400
STOPS_OFFERED = 12
SHARE_NOTE = "Anyone with this link can see where this place is. Place links don't expire."
WHERE_PROMPT = (
    "Send the place: an address, a building, a postal code, an MRT station, a bus stop, a Google Maps "
    "link, GPS coordinates, a plus code, or your location. Or /cancel to stop."
)


def _finish(chat_id: int) -> str:
    """/done while being asked for a name keeps the place as it's called; before that,
    nothing has been saved."""
    step = (get_flow(chat_id) or "").split(":")[1:2]
    return "Saved." if step == ["name"] else "Nothing was saved."


# The step and the place's kind ride along after the name: "places_edit:where:p:3",
# "places_edit:where:new", "places_edit:name:p:3".
FLOW = register_flow(Flow(name="places_edit", description="saving a place", finish=_finish))


def _step(chat_id: int):
    """(step, kind) while the chat is being asked something for a place; (None, None) otherwise."""
    flow = get_flow(chat_id) or ""
    if not flow.startswith(FLOW + ":"):
        return None, None
    step, _, kind = flow[len(FLOW) + 1 :].partition(":")
    return step, kind


# ---------- views ----------


def build_places_view(chat_id: int):
    saved = {p["kind"]: p for p in list_places(chat_id)}
    lines = ["# 📍 Places", "Tap a place for the way there, to share it, or to change it.", ""]
    rows = []
    for kind, (icon, name) in KINDS.items():
        p = saved.get(kind)
        lines.append(f"- {icon} **{name}**: {escape_md(p['label']) if p else '_not set_'}")
        rows.append([Button.inline(f"{icon} {name}" if p else f"{icon} Set {name.lower()}", make_button("places_open", {"kind": kind}))])
    own = [p for p in saved.values() if p["kind"] not in KINDS]
    for p in own:
        lines.append(f"- {p['icon']} **{escape_md(p['name'])}**" + (f": {escape_md(p['label'])}" if p["name"] != p["label"] else ""))
        rows.append([Button.inline(f"{p['icon']} {p['name']}"[:64], make_button("places_open", {"kind": p["kind"]}))])
    if len(own) < MAX_CUSTOM:
        rows.append([Button.inline("➕ Save a new place", make_button("places_new", {}))])
    markdown = "\n".join(lines)
    return {"markdown": markdown, "fallback": markdown.replace("#", "").replace("*", "").replace("_", "")}, rows


def _stop_name(code: str) -> str:
    row = get_bus_stop_by_code(code)
    return row["name"] if row and row["name"] else "Bus stop"


def live_text(arrivals, clock_times: bool = False) -> str:
    """A stop's next few buses, soonest first ("96 Arr · 151 3 min"), as the web app's place row
    has them; None for arrivals that couldn't be got."""
    if arrivals is None:
        return "Couldn't get its next buses."
    buses = []
    for svc in arrivals.get("services") or []:
        first = next((b for b in (svc.get(k) for k in ("next", "next2", "next3")) if b and b.get("etaMs") is not None), None)
        if first:
            buses.append((first["etaMs"], svc.get("serviceNo")))
    if not buses:
        return "No buses coming"
    buses.sort(key=lambda b: b[0])
    return " · ".join(f"{no} {_eta_text(ms, clock_times)}" for ms, no in buses[:3])


def build_place_view(place: dict, live: "dict | None" = None, clock_times: bool = False):
    """A place's card. `live` maps each of its preferred stops' codes to their arrivals
    (lta.fetch_arrivals, or None when they couldn't be got), as place_view fetches them."""
    own = place["kind"] not in KINDS
    buses = place.get("buses") or []
    stops = place.get("stops") or []
    live = live or {}
    lines = [f"# {place['icon']} {escape_md(place['name'])}", escape_md(place["label"]),
             *([f"🚌 Buses you like to take here: {escape_md(', '.join(buses))}"] if buses else [])]
    if stops:
        lines += ["", "🚏 Stops you like to use here:"]
        for code in stops:
            times = live_text(live[code], clock_times) if code in live else "Getting its next buses…"
            lines.append(f"- **{escape_md(_stop_name(code))}** {code}: {escape_md(times)}")
    word = place["name"] if not own else "it"
    rows = [
        [Button.inline("🧭 Get me there", make_button("places_go", {"kind": place["kind"]}))],
        [Button.inline(f"🔗 Share {word if not own else ''}".strip(), make_button("places_share", {"kind": place["kind"]}))],
        [
            *([Button.inline("✏️ Rename", make_button("places_rename", {"kind": place["kind"]}))] if own else []),
            Button.inline("📌 Move", make_button("places_move", {"kind": place["kind"]})),
        ],
        # The buses to take here (ways.py): going here, /nav tags a way on one ⭐ Your bus.
        [
            Button.inline("🚌 Buses to take here", make_button("places_buses", {"kind": place["kind"]})),
            *([Button.inline("🗑 Clear buses", make_button("places_buses_clear", {"kind": place["kind"]}))] if buses else []),
        ],
        # The stops to use here (ways.py): /nav plans a way through one, ★ Your stop.
        [
            Button.inline("🚏 Stops to use here", make_button("places_stops", {"kind": place["kind"]})),
            *([Button.inline("🗑 Clear stops", make_button("places_stops_clear", {"kind": place["kind"]}))] if stops else []),
        ],
        # Each one's timings.
        *([Button.inline(f"🚏 {_stop_name(code)}"[:64], make_button("stop", {"code": code}))] for code in stops),
        [Button.inline("🗑 Delete" if own else f"🗑 Clear {place['name'].lower()}", make_button("places_delete", {"kind": place["kind"]}))],
        [Button.inline("🔙 All places", make_button("places_list", {}))],
    ]
    markdown = "\n".join(lines)
    return {"markdown": markdown, "fallback": markdown.replace("#", "").replace("*", "")}, rows


async def _arrivals(code: str):
    try:
        return await fetch_arrivals(code)
    except Exception:
        return None


async def place_view(chat_id: int, place: dict):
    """build_place_view with its stops' next buses, fetched now."""
    codes = place.get("stops") or []
    found = await asyncio.gather(*(_arrivals(c) for c in codes))
    return build_place_view(place, dict(zip(codes, found)), get_clock_times(chat_id))


def stops_offered(place: dict) -> list:
    """The stops to tick for a place: those within STOPS_NEAR_M, nearest first, then any ticked
    further off (kept from before), as (code, name, metres or None)."""
    near = [s for s in nearest_bus_stops(place["lat"], place["lng"], STOPS_OFFERED) if s["distance"] <= STOPS_NEAR_M]
    shown = [(s["code"], s["name"], s["distance"]) for s in near]
    shown += [(c, _stop_name(c), None) for c in place.get("stops") or [] if c not in {s["code"] for s in near}]
    return shown


def build_stops_pick(place: dict):
    """The tick list of a place's stops: tapping one ticks or unticks it, saved at once."""
    ticked = place.get("stops") or []
    shown = stops_offered(place)
    lines = [f"# 🚏 Stops you like to use at {escape_md(place['name'])}"]
    if not shown:
        lines.append(f"There are no bus stops within {STOPS_NEAR_M} m of it.")
    else:
        lines.append(f"Tick up to {MAX_STOPS}. Going from or to here, /nav offers a way through one, marks it ★ Your stop and puts it "
                     "near the top in Best. Their next buses show on the place's card.")
    rows = [
        [Button.inline(f"{'✅' if code in ticked else '⬜'} {name} · {code}{f' · {round(m)} m' if m is not None else ''}"[:64],
                       make_button("places_stops_tick", {"kind": place["kind"], "code": code}))]
        for code, name, m in shown
    ]
    rows.append([Button.inline("✔️ Done", make_button("places_open", {"kind": place["kind"]}))])
    markdown = "\n".join(lines)
    return {"markdown": markdown, "fallback": markdown.replace("#", "").replace("*", "")}, rows


# ---------- asking ----------


async def ask_where(client, chat_id: int, kind: str, intro: str = ""):
    set_flow(chat_id, f"{FLOW}:where:{kind}")
    await client.send_message(
        chat_id,
        f"{intro}{WHERE_PROMPT}",
        buttons=[Button.request_location("📍 Send my location", single_use=True, resize=True)],
    )


async def save_where(client, chat_id: int, kind: str, place: dict):
    """Where a place is, from /api/places' shape or a sent location. A new one is then asked
    for a name; Home, Work or a place moved are done."""
    stop = place.get("code") if place.get("kind") == "stop" else None
    if kind == "new":
        new_kind = add_place(chat_id, place["label"], place["lat"], place["lng"], stop)
        if not new_kind:
            clear_flow(chat_id)
            await client.send_message(chat_id, f"You have {MAX_CUSTOM} places already. Delete one in /places first.", buttons=Button.clear())
            return
        set_flow(chat_id, f"{FLOW}:name:{new_kind}")
        await client.send_message(
            chat_id,
            f"Saved {place['label']}. What should I call it? Send a name, like Gym or Mum's, or /done to keep calling it that.",
            parse_mode=None,
            buttons=Button.clear(),
        )
        return
    set_place(chat_id, kind, place["label"], place["lat"], place["lng"], stop)
    clear_flow(chat_id)
    saved = get_place(chat_id, kind)
    await client.send_message(chat_id, f"Got it, {saved['name']} is now {place['label']}.", parse_mode=None, buttons=Button.clear())
    rich, buttons = await place_view(chat_id, saved)
    await send_rich_message(client, chat_id, rich, buttons)


def pick_buttons(found: list, kind: str) -> list:
    return [
        [
            Button.inline(
                place_button_text(p),
                make_button("places_pick", {"kind": kind, "place": {k: p[k] for k in ("kind", "label", "lat", "lng", "code") if p.get(k) is not None}}),
            )
        ]
        for p in found[:8]
    ]


# ---------- buttons (from callbacks.py) ----------


async def handle_places_callback(client, event, action: str, payload: dict):
    chat_id = event.chat_id
    if action == "places_list":
        rich, buttons = build_places_view(chat_id)
        await edit_rich_message(client, event, rich, buttons)
        await event.answer()
        return
    if action == "places_new":
        await event.answer()
        await ask_where(client, chat_id, "new", "Where's the new place? ")
        return
    if action == "places_pick":
        step, kind = _step(chat_id)
        if step != "where" or kind != payload.get("kind"):
            await event.answer("That question has already been answered.")
            return
        await event.answer()
        await save_where(client, chat_id, kind, payload["place"])
        return

    kind = payload.get("kind")
    if not is_kind(kind):
        await event.answer()
        return
    place = get_place(chat_id, kind)
    if not place:
        if kind in KINDS:
            await event.answer()
            await start_edit_place(client, chat_id, kind)
        else:
            await event.answer("That place has been deleted.")
        return

    if action == "places_open":
        rich, buttons = await place_view(chat_id, place)
        await edit_rich_message(client, event, rich, buttons)
        await event.answer()
    elif action == "places_go":
        await event.answer()
        await send_nav_panel(client, chat_id, None, nav_end(place), awaiting="from")
    elif action == "places_share":
        label = place["label"] if kind in KINDS else place["name"]
        try:
            url = await share_place({**place, "label": label})
        except NavError as err:
            await event.answer(str(err), alert=True)
            return
        await event.answer()
        text = f"How to get to {label}"
        await client.send_message(
            chat_id,
            f"{text}:\n{url}\n\n{SHARE_NOTE}",
            parse_mode=None,
            link_preview=True,
            buttons=[[Button.url("📤 Send to a chat", f"https://t.me/share/url?url={quote(url)}&text={quote(text)}")]],
        )
    elif action == "places_buses":
        set_flow(chat_id, f"{FLOW}:buses:{kind}")
        await event.answer()
        await client.send_message(
            chat_id,
            f"Which buses would you rather take to {place['name']}? Send their numbers, such as 228. Going there, "
            "/nav tags a way on one as ⭐ Your bus and puts it first when sorting by Best. Or /cancel to keep them as they are.",
            parse_mode=None,
        )
    elif action == "places_buses_clear":
        set_place_buses(chat_id, kind, [])
        rich, buttons = await place_view(chat_id, get_place(chat_id, kind))
        await edit_rich_message(client, event, rich, buttons)
        await event.answer("Buses cleared")
    elif action == "places_stops":
        rich, buttons = build_stops_pick(place)
        await edit_rich_message(client, event, rich, buttons)
        await event.answer()
    elif action == "places_stops_tick":
        code = payload.get("code")
        ticked = set(place.get("stops") or [])
        if code in ticked:
            ticked.discard(code)
        elif len(ticked) >= MAX_STOPS:
            await event.answer(f"You can pick up to {MAX_STOPS}. Untick one first.", alert=True)
            return
        else:
            ticked.add(code)
        # In the order the list shows them.
        set_place_stops(chat_id, kind, [c for c, _, _ in stops_offered(place) if c in ticked])
        rich, buttons = build_stops_pick(get_place(chat_id, kind))
        await edit_rich_message(client, event, rich, buttons)
        await event.answer()
    elif action == "places_stops_clear":
        set_place_stops(chat_id, kind, [])
        rich, buttons = await place_view(chat_id, get_place(chat_id, kind))
        await edit_rich_message(client, event, rich, buttons)
        await event.answer("Stops cleared")
    elif action == "places_rename":
        set_flow(chat_id, f"{FLOW}:name:{kind}")
        await event.answer()
        await client.send_message(chat_id, f"What should I call {place['name']}? Send a name, or /cancel to keep it.", parse_mode=None)
    elif action == "places_move":
        await event.answer()
        if kind in KINDS:
            await start_edit_place(client, chat_id, kind)
        else:
            await ask_where(client, chat_id, kind, f"Where is {place['name']} now? ")
    elif action == "places_delete":
        clear_place(chat_id, kind)
        rich, buttons = build_places_view(chat_id)
        await edit_rich_message(client, event, rich, buttons)
        await event.answer(f"{place['name']} {'cleared' if kind in KINDS else 'deleted'}")
    else:
        await event.answer()


# ---------- messages ----------


def register_places(client):
    @client.on(events.NewMessage(pattern=r"^/places(@\w+)?(\s|$)"))
    async def show(event):
        rich, buttons = build_places_view(event.chat_id)
        await send_rich_message(client, event.chat_id, rich, buttons)

    @client.on(events.NewMessage(pattern=r"^/addplace(@\w+)?(\s|$)"))
    async def add(event):
        await ask_where(client, event.chat_id, "new", "Where's the new place? ")

    # Before /nearme's, which takes any location (main.py registers this first).
    @client.on(events.NewMessage(func=lambda e: e.message.geo is not None))
    async def collect_location(event):
        step, kind = _step(event.chat_id)
        if step != "where":
            return
        geo = event.message.geo
        await save_where(client, event.chat_id, kind, {"label": "Pinned place", "lat": geo.lat, "lng": geo.long})
        raise events.StopPropagation

    @client.on(events.NewMessage(func=lambda e: bool(e.message.text) and not e.message.text.startswith("/")))
    async def collect(event):
        step, kind = _step(event.chat_id)
        if not step:
            return
        chat_id = event.chat_id
        text = event.message.text.strip()

        if step == "buses":
            buses = parse_buses(text)
            if not buses:
                await event.respond("I couldn't find a bus number in that. Send them such as 228, 69, or /cancel.", parse_mode=None)
                raise events.StopPropagation
            set_place_buses(chat_id, kind, buses)
            clear_flow(chat_id)
            place = get_place(chat_id, kind)
            if place:
                await event.respond(f"Got it: {', '.join(buses)} to {place['name']}.", parse_mode=None)
                rich, buttons = await place_view(chat_id, place)
                await send_rich_message(client, chat_id, rich, buttons)
            raise events.StopPropagation

        if step == "name":
            rename_place(chat_id, kind, text)
            clear_flow(chat_id)
            place = get_place(chat_id, kind)
            if place:
                await event.respond(f"Got it, it's called {place['name']}.", parse_mode=None)
                rich, buttons = await place_view(chat_id, place)
                await send_rich_message(client, chat_id, rich, buttons)
            raise events.StopPropagation

        if len(text) < 2:
            await event.respond("Send at least two letters of a place, or your location.")
            raise events.StopPropagation
        try:
            found = await places(text, guess=True)
        except NavError as err:
            await event.respond(str(err))
            raise events.StopPropagation
        if not found:
            await event.respond(NO_MATCH)
            raise events.StopPropagation
        # A guess at what was meant is offered, never picked for you.
        if len(found) == 1 and not found[0].get("fixed"):
            await save_where(client, chat_id, kind, found[0])
            raise events.StopPropagation
        await event.respond(places_title(text, found), buttons=pick_buttons(found, kind), parse_mode=None)
        raise events.StopPropagation
