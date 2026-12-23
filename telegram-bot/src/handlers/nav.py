import asyncio

from telethon import events

from .. import bot_trips
from ..crowd import fetch_now as fetch_crowd
from ..lifts import fetch_lifts
from ..flows import Flow, end_flow, get_flow, register_flow, set_flow
from ..journeys import direct_services
from ..lta import fetch_arrivals
from ..nav_api import NavError, places, plan
from ..nav_view import MAX_OPTIONS, NO_MATCH, build_mynavs_view, build_nav_option, build_nav_panel, first_bus, nav_place_buttons, option_is_live, places_title
from ..navs import note_nav_stations
from ..navs import clear_nav_draft, draft_place, draft_via, draft_when, get_favourite_nav, get_nav_draft, row_via, start_nav_draft
from ..reply import edit_rich_message, send_rich_message
from ..saved_places import list_places
from ..user_settings import get_clock_times, get_fare_type, get_has_bike
from ..when import parse_typed, problem
from ..when_view import TYPED_HINT, build_when_prompt
from ..ways import preferred_stops_for

# No `finish`: a nav is only worth anything once both ends are set.
FLOW = register_flow(Flow(name="nav_wizard", description="planning a nav", cleanup=clear_nav_draft))

# Where the time picker goes back to: the panel as it was (handled in callbacks.py).
WHEN_BACK = ("nav_back", "🔙 Back to Navigate")


def _armed_draft(chat_id, fields=("from", "to")):
    """The nav the chat is planning, when it really is waiting for one of `fields` to be
    typed or pointed at; None otherwise, so other handlers keep the message."""
    if get_flow(chat_id) != FLOW:
        return None
    draft = get_nav_draft(chat_id)
    return draft if draft and draft["field"] in fields else None


def _direct(from_code: str, to_code: "str | None") -> list:
    """The buses straight from one stop to another, or none where the routes can't say."""
    if not to_code:
        return []
    try:
        return direct_services(from_code, to_code)
    except Exception:
        return []


async def _arrivals(code: str) -> "dict | None":
    try:
        return await fetch_arrivals(code)
    except Exception:
        return None


async def _live(chat_id, result: dict, when) -> dict:
    """The arrivals at each way's first stop, where its first ride is a bus leaving soon, and
    the buses straight from there to where it's left, as build_nav_panel takes them."""
    legs = [leg for o in (result.get("options") or [])[:MAX_OPTIONS] if (leg := first_bus(o, when))]
    codes = sorted({leg["from"]["code"] for leg in legs})
    found = await asyncio.gather(*(_arrivals(c) for c in codes))
    direct = {(leg["from"]["code"], (leg.get("to") or {}).get("code")): _direct(leg["from"]["code"], (leg.get("to") or {}).get("code")) for leg in legs}
    return {"live": dict(zip(codes, found)), "direct": direct, "clock_times": bool(chat_id) and get_clock_times(chat_id)}


async def _ways(start, end, when, chat_id=None, via=None) -> dict:
    """The ways between two ends at a time, by way of `via` if there's a stop on the way, as
    build_nav_panel takes them: {"result": ...} from the API with the buses you'd catch, live,
    or {"error": ...} saying why there are none."""
    late = problem(when)
    if late:
        return {"error": late}
    try:
        prefer = preferred_stops_for(start, end, list_places(chat_id)) if chat_id else None
        result = await plan(start, end, when, bike=bool(chat_id) and get_has_bike(chat_id), via=via, prefer=prefer)
    except NavError as err:
        return {"error": str(err)}
    # A favourite nav's stations, for Station lifts' "My navs' stations" (navs.py).
    if chat_id:
        note_nav_stations(chat_id, start, end, via, (result or {}).get("options") or [])
    return {"result": result, **await _live(chat_id, result, when)}


async def send_nav_panel(client, chat_id, start, end, awaiting=None, when=None, via=None):
    """Posts the panel: with both ends set, the ways between them; otherwise a prompt for
    the end still missing, armed so the next message answers it. `via`, a starred nav's stop
    on the way, is kept as the ends change."""
    if awaiting is None and not (start and end):
        awaiting = "from" if not start else "to"
    start_nav_draft(chat_id, awaiting, start, end, when, via)
    if awaiting:
        set_flow(chat_id, FLOW)
        rich, buttons = build_nav_panel(chat_id, start, end, awaiting=awaiting, when=when, via=via)
        await send_rich_message(client, chat_id, rich, buttons)
        return
    end_flow(chat_id)
    rich, buttons = build_nav_panel(chat_id, start, end, when=when, via=via, **await _ways(start, end, when, chat_id, via))
    await send_rich_message(client, chat_id, rich, buttons)


async def set_end(client, chat_id, field, place):
    """Puts a place into whichever end the draft is waiting for, then posts the next panel."""
    draft = get_nav_draft(chat_id)
    start = draft_place(draft, "from")
    end = draft_place(draft, "to")
    if field == "from":
        start = place
    else:
        end = place
    await send_nav_panel(client, chat_id, start, end, when=draft_when(draft), via=draft_via(draft))


async def show_nav(client, event, start, end, when=None, via=None):
    """Redraws a panel in place with the ways between two ends, by `via` if given."""
    rich, buttons = build_nav_panel(event.chat_id, start, end, when=when, via=via, **await _ways(start, end, when, event.chat_id, via))
    await edit_rich_message(client, event, rich, buttons)


async def redraw_panel(client, event, chat_id, payload, when):
    """The panel a time was picked on, redrawn in place at that time: the ways, with both
    ends set, or else armed again for the end still missing."""
    start, end, via = payload.get("from"), payload.get("to"), payload.get("via")
    if start and end:
        end_flow(chat_id)
        await show_nav(client, event, start, end, when, via)
        return
    awaiting = "from" if not start else "to"
    start_nav_draft(chat_id, awaiting, start, end, when, via)
    set_flow(chat_id, FLOW)
    rich, buttons = build_nav_panel(chat_id, start, end, awaiting=awaiting, when=when, via=via)
    await edit_rich_message(client, event, rich, buttons)


async def arm_when(client, event, chat_id, payload):
    """Leave at or Arrive by tapped: waits for the time to be typed, keeping both ends."""
    mode = payload["mode"]
    start_nav_draft(chat_id, f"when:{mode}", payload.get("from"), payload.get("to"), payload.get("when"), payload.get("via"))
    set_flow(chat_id, FLOW)
    ends = {k: payload[k] for k in ("from", "to", "when", "via") if k in payload}
    rich, buttons = build_when_prompt("nav", ends, mode, WHEN_BACK)
    await edit_rich_message(client, event, rich, buttons)


async def show_option(client, event, start, end, option, when=None, via=None):
    """One way, leg by leg, with the live timings at the stop each bus is boarded, every bus
    that goes straight to where it's left, when it sets off soon enough for those to matter."""
    buses = [(k, leg) for k, leg in enumerate(option["legs"] if option_is_live(option, when) else ())
             if leg["mode"] == "bus" and not leg.get("campus") and (leg.get("from") or {}).get("code")]
    trains = option_is_live(option, when) and any(leg["mode"] == "train" for leg in option["legs"])
    any_train = any(leg["mode"] == "train" for leg in option["legs"])
    found, crowd, lifts = await asyncio.gather(asyncio.gather(*(_arrivals(leg["from"]["code"]) for _, leg in buses)),
                                               fetch_crowd() if trains else asyncio.sleep(0, None),
                                               fetch_lifts() if any_train else asyncio.sleep(0, None))
    timings = {k: a if a and a.get("services") else None for (k, _), a in zip(buses, found)}
    direct = {k: _direct(leg["from"]["code"], (leg.get("to") or {}).get("code")) for k, leg in buses}
    # Opened by a trip's 📍 Change destination: Go this way, for that trip (bot_trips.py).
    changing = bot_trips.changing_trip(event.chat_id)
    rich, buttons = build_nav_option(start, end, option, timings, when, clock_times=get_clock_times(event.sender_id), via=via,
                                     direct=direct, fare_type=get_fare_type(event.chat_id), crowd=crowd, lifts=lifts,
                                     trip_eta=changing["eta_id"] if changing else None)
    await edit_rich_message(client, event, rich, buttons)


async def arm_nav_field(client, event, chat_id, payload):
    """A Set start / Set end tap: waits for that end, keeping the other and the time."""
    start, end, when, via = payload.get("from"), payload.get("to"), payload.get("when"), payload.get("via")
    start_nav_draft(chat_id, payload["field"], start, end, when, via)
    set_flow(chat_id, FLOW)
    rich, buttons = build_nav_panel(chat_id, start, end, awaiting=payload["field"], when=when, via=via)
    await send_rich_message(client, chat_id, rich, buttons)


async def open_favourite_nav(client, chat_id, nav_id):
    """A starred nav, at Leave now: a time picked before isn't kept. With its stop on the way,
    if it was starred with one."""
    row = get_favourite_nav(chat_id, nav_id)
    if not row:
        return False
    bot_trips.stop_changing(chat_id)
    start = {"label": row["from_label"], "lat": row["from_lat"], "lng": row["from_lng"]}
    end = {"label": row["to_label"], "lat": row["to_lat"], "lng": row["to_lng"]}
    await send_nav_panel(client, chat_id, start, end, via=row_via(row))
    return True


def register_nav(client):
    @client.on(events.NewMessage(pattern=r"^/nav(@\w+)?(\s|$)"))
    async def start_nav(event):
        # A nav of its own: no longer changing a trip's destination (bot_trips.py).
        bot_trips.stop_changing(event.chat_id)
        await send_nav_panel(client, event.chat_id, None, None, awaiting="from")

    @client.on(events.NewMessage(pattern=r"^/mynavs(@\w+)?(\s|$)"))
    async def my_navs(event):
        rich, buttons, navs = build_mynavs_view(event.chat_id, 0)
        if not navs:
            await event.respond("You have no favourite navs yet. Use /nav to plan one, then star it.")
            return
        await send_rich_message(client, event.chat_id, rich, buttons)

    @client.on(events.NewMessage(func=lambda e: e.message.geo is not None))
    async def collect_location(event):
        draft = _armed_draft(event.chat_id)
        if not draft:
            return
        geo = event.message.geo
        await set_end(client, event.chat_id, draft["field"], {"label": "Your location", "lat": geo.lat, "lng": geo.long})
        raise events.StopPropagation

    @client.on(events.NewMessage(func=lambda e: bool(e.message.text) and not e.message.text.startswith("/")))
    async def collect_when(event):
        """A time typed after Leave at or Arrive by: the panel again, posted at that time."""
        draft = _armed_draft(event.chat_id, ("when:leave", "when:arrive"))
        if not draft:
            return
        when = parse_typed(event.message.text, draft["field"].split(":", 1)[1])
        late = problem(when) if when else None
        if not when or late:
            await event.respond(late or TYPED_HINT)
            raise events.StopPropagation
        await send_nav_panel(client, event.chat_id, draft_place(draft, "from"), draft_place(draft, "to"), when=when, via=draft_via(draft))
        raise events.StopPropagation

    @client.on(events.NewMessage(func=lambda e: bool(e.message.text) and not e.message.text.startswith("/")))
    async def collect(event):
        draft = _armed_draft(event.chat_id)
        if not draft:
            return
        text = event.message.text.strip()
        if len(text) < 2:
            await event.respond("Send at least two letters of a place, or share your location.")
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
            p = found[0]
            await set_end(client, event.chat_id, draft["field"], {"label": p["label"], "lat": p["lat"], "lng": p["lng"]})
            raise events.StopPropagation
        await event.respond(places_title(text, found), buttons=nav_place_buttons(found, draft["field"]), parse_mode=None)
        raise events.StopPropagation
