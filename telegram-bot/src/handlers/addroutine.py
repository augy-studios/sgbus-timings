import re

from telethon import Button, events

from ..bus_routes import services_for_stop
from ..bus_stops import find_bus_stops, get_bus_stop_by_code, nearest_bus_stops
from ..buttons import make_button
from ..favourite_buses import list_favourite_buses
from ..favourite_prefs import get_pref, pin_favourites
from ..favourites import list_favourites
from ..flows import Flow, clear_flow, get_flow, register_flow, set_flow
from ..format import bus_button_label, escape_md, stop_label
from ..frequency import format_frequency, parse_frequency
from ..pagination import nav_row, paginate
from ..planning_areas import tell_apart
from ..reply import send_rich_message
from ..routine_drafts import clear_draft, get_draft, start_draft, update_draft
from ..routines import (
    add_routine,
    format_services,
    join_services,
    service_wanted,
    split_services,
    update_routine_days,
    update_routine_stop,
    update_routine_time,
)
from ..spelling import fixed_note
from ..stop_buses_view import GRID_COLUMNS, GRID_PAGE_SIZE
from ..time_of_day import parse_time_of_day

# No `finish`: a routine needs every answer before it can be saved, so there's nothing
# for /done to wrap up early. The half-built draft goes when the flow does.
FLOW = register_flow(
    Flow(name="routine_wizard", description="setting up a routine", cleanup=clear_draft)
)
_CODE_RE = re.compile(r"^\d{3,5}$")
_BUS_SPLIT_RE = re.compile(r"[\s,/]+")
# A bus number, or a wildcard, "96*" for 96, 96A and every other bus starting 96, as the web
# app takes them (sync_bot._ROUTINE_BUS_RE).
_BUS_RE = re.compile(r"^[0-9A-Z]{1,5}$|^[0-9A-Z]{1,3}\*$")
_ALL_BUSES = {"all", "every", "any"}


def _ordered(at_stop: list, picked) -> list:
    """Picked buses in the stop's order, then any wildcards."""
    return [s for s in at_stop if s in picked] + sorted(w for w in picked if w.endswith("*"))

TIME_PROMPT = (
    "What time should this routine run? (GMT+8)\ne.g. `9 AM`, `10 PM`, `0830`, `20:00`\n\nUse /cancel to stop."
)
FREQUENCY_PROMPT = (
    "How often? Reply `daily`, `weekdays`, `weekends`, or a comma-separated list of days (e.g. `Mon, Wed, Fri`)."
)


def _stop_label(stop) -> str:
    label = f"⭐ {stop['name']} ({stop['code']})"
    return label if len(label) <= 64 else f"{label[:61]}..."


# How many stops 📍 Nearby lists.
NEARBY_LIMIT = 5


async def _prompt_for_stop(client, chat_id):
    """Asks which stop: any, by code or part of its name (the shared stop search, as everywhere in
    the bot), 📍 Nearby, or one of the favourites. The bot keeps no list of recent stops, so
    there are none to offer here."""
    favs = list_favourites(chat_id)
    if favs:
        text = (
            "Which bus stop? Pick one of your favourites, tap 📍 Nearby, or send any bus stop code "
            "or part of its name."
        )
    else:
        text = "Which bus stop? Tap 📍 Nearby, or send any bus stop code or part of its name."
    buttons = [
        [Button.inline(_stop_label(f), make_button("routine_stop_pick", {"code": f["code"], "name": f["name"]}))]
        for f in favs
    ]
    buttons.append([Button.inline("📍 Nearby", make_button("routine_stop_nearby"))])
    await client.send_message(chat_id, text, buttons=buttons)


async def ask_nearby(client, chat_id):
    """Asks for a location, with Telegram's own share button. A location sent in the stop step is
    listed by offer_nearby, whether or not this was tapped."""
    draft = get_draft(chat_id)
    if not draft or draft["step"] != "stop":
        return False
    await client.send_message(
        chat_id,
        "Tap the button below to share your location, and I'll list the bus stops near you.",
        buttons=[Button.request_location("📍 Share my location", single_use=True, resize=True)],
    )
    return True


def _distance_text(metres) -> str:
    metres = round(metres)
    return f"{metres / 1000:.1f} km" if metres >= 1000 else f"{metres} m"


async def offer_nearby(client, chat_id, lat, lng):
    """The stops nearest a shared location, nearest first with their distance, each a button that
    picks it as the routine's stop."""
    await client.send_message(chat_id, "Looking for bus stops near you...", buttons=Button.clear())
    nearby = nearest_bus_stops(lat, lng, NEARBY_LIMIT)
    if not nearby:
        await client.send_message(
            chat_id,
            "No bus stops found nearby. The bus stop cache may still be loading, please try again shortly. "
            "You can still send a bus stop code or part of its name.",
        )
        return
    buttons = [
        [
            Button.inline(
                f"{stop['name']} ({stop['code']}) · {_distance_text(stop['distance'])}"[:64],
                make_button("routine_stop_pick", {"code": stop["code"], "name": stop["name"]}),
            )
        ]
        for stop in nearby
    ]
    await client.send_message(chat_id, "Bus stops near you, nearest first:", buttons=buttons)


def build_bus_picker(chat_id: int, page: int = 0):
    """The grid of buses at the draft's stop, each one a toggle, for picking which of them
    the routine sends. Favourite buses are starred and pinned as they are everywhere else,
    and the ones picked so far are ticked, by number or by a wildcard. Returns (rich,
    buttons), or None once the draft has moved on or gone."""
    draft = get_draft(chat_id)
    if not draft or draft["step"] != "buses":
        return None

    services = services_for_stop(draft["stop_code"])
    fav_bus_nos = {row["service_no"] for row in list_favourite_buses(chat_id)}
    services = pin_favourites(services, fav_bus_nos, get_pref(chat_id, "bus"))
    picked = split_services(draft["services"])
    page_items, page, total_pages = paginate(services, page, GRID_PAGE_SIZE)

    heading = f"Buses at {draft['stop_name']} ({draft['stop_code']})"
    detail = (
        "Tap the buses this routine should send, then Done. Leave them all unticked for every bus, "
        "or type the numbers instead, e.g. 15, 25, or 96* for 96, 96A and the rest."
    )
    summary = f"Sending: {format_services(draft['services'])}"
    rich = {
        "markdown": f"# {escape_md(heading)}\n\n{escape_md(detail)}\n\n{escape_md(summary)}",
        "fallback": f"{heading}\n{detail}\n\n{summary}",
    }

    buttons = [
        [
            Button.inline(
                f"✅ {service_no}" if service_wanted(picked, service_no) else bus_button_label(service_no, service_no in fav_bus_nos),
                make_button("routine_bus_toggle", {"service_no": service_no, "page": page}),
            )
            for service_no in page_items[row : row + GRID_COLUMNS]
        ]
        for row in range(0, len(page_items), GRID_COLUMNS)
    ]
    buttons += nav_row("routine_bus_page", {}, page, total_pages)
    last = [Button.inline("✔️ Done", make_button("routine_bus_done"))]
    if picked:
        last.insert(0, Button.inline("↩️ Clear", make_button("routine_bus_clear", {"page": page})))
    buttons.append(last)
    return rich, buttons


def toggle_bus(chat_id: int, service_no: str) -> bool:
    """Ticks or unticks a bus in the draft, keeping the picks in bus-number order.
    Unticking one a wildcard covers swaps the wildcard for the rest of its buses here, so
    96* less 96A is 96. Returns False if the draft isn't picking buses any more."""
    draft = get_draft(chat_id)
    if not draft or draft["step"] != "buses":
        return False
    at_stop = services_for_stop(draft["stop_code"])
    picked = set(split_services(draft["services"]))
    covering = {w for w in picked if w.endswith("*") and service_wanted([w], service_no)}
    if covering:
        picked = (picked - covering) | {s for s in at_stop if service_wanted(list(covering), s)}
        picked.discard(service_no)
    else:
        picked ^= {service_no}
    update_draft(chat_id, services=join_services(_ordered(at_stop, picked)))
    return True


def clear_buses(chat_id: int) -> bool:
    draft = get_draft(chat_id)
    if not draft or draft["step"] != "buses":
        return False
    update_draft(chat_id, services=None)
    return True


async def prompt_for_buses(client, chat_id) -> bool:
    """Sends the bus picker for the draft's stop. Returns False, sending nothing, if no
    buses are cached for the stop, since there'd be nothing to pick from."""
    draft = get_draft(chat_id)
    if not services_for_stop(draft["stop_code"]):
        return False
    update_draft(chat_id, step="buses")
    rich, buttons = build_bus_picker(chat_id)
    await send_rich_message(client, chat_id, rich, buttons)
    return True


async def finalize_stop(client, chat_id, code, name):
    """Moves the routine wizard (or a stop edit) on to picking buses once a bus stop has
    been chosen, either by typed search or by tapping a favourite. Buses picked for the
    stop being replaced stay picked where they also call at the new one, and a wildcard
    where it covers a bus there."""
    draft = get_draft(chat_id)
    if not draft:
        return

    at_stop = services_for_stop(code)
    kept = {s for s in split_services(draft["services"]) if any(service_wanted([s], a) for a in at_stop)}
    update_draft(chat_id, stop_code=code, stop_name=name, services=join_services(_ordered(at_stop, kept)))
    if not await prompt_for_buses(client, chat_id):
        await save_draft(client, chat_id)


async def save_draft(client, chat_id):
    """Completes the routine wizard, or a stop or bus edit, once the buses are picked."""
    draft = get_draft(chat_id)
    if not draft:
        return

    code, name, services = draft["stop_code"], draft["stop_name"], draft["services"]
    if draft["routine_id"]:
        update_routine_stop(draft["routine_id"], code, name, services)
        message = f"Updated! This routine now sends {format_services(services)} at {name} ({code})."
    else:
        add_routine(chat_id, draft["hour"], draft["minute"], draft["days"], code, name, services)
        message = (
            f"Routine saved! {draft['hour']:02d}:{draft['minute']:02d} · {format_frequency(draft['days'])} "
            f"· {name} ({code}) · {format_services(services)}\n\nUse /routines to view or manage your routines."
        )

    clear_draft(chat_id)
    clear_flow(chat_id)
    await client.send_message(chat_id, message, parse_mode=None)


def register_addroutine(client):
    @client.on(events.NewMessage(pattern=r"^/addroutine(@\w+)?(\s|$)"))
    async def start(event):
        clear_draft(event.chat_id)
        start_draft(event.chat_id, step="time")
        set_flow(event.chat_id, FLOW)
        await event.respond("Let's set up a new routine! " + TIME_PROMPT)

    @client.on(events.NewMessage(func=lambda e: e.message.geo is not None))
    async def collect_location(event):
        # A location sent while the routine asks for its stop (registered before /nearme's, which
        # would list the stops without picking one).
        if get_flow(event.chat_id) != FLOW:
            return
        draft = get_draft(event.chat_id)
        if not draft or draft["step"] != "stop":
            return
        geo = event.message.geo
        await offer_nearby(client, event.chat_id, geo.lat, geo.long)
        raise events.StopPropagation

    @client.on(events.NewMessage(func=lambda e: bool(e.message.text) and not e.message.text.startswith("/")))
    async def collect(event):
        if get_flow(event.chat_id) != FLOW:
            return
        chat_id = event.chat_id
        draft = get_draft(chat_id)
        if not draft:
            return

        text = event.message.text.strip()

        if draft["step"] == "time":
            parsed = parse_time_of_day(text)
            if not parsed:
                await event.respond("I couldn't understand that time. " + TIME_PROMPT)
                raise events.StopPropagation
            hour, minute = parsed
            if draft["routine_id"]:
                update_routine_time(draft["routine_id"], hour, minute)
                clear_draft(chat_id)
                clear_flow(chat_id)
                await event.respond(f"Updated! This routine now runs at {hour:02d}:{minute:02d}.")
            else:
                update_draft(chat_id, hour=hour, minute=minute, step="frequency")
                await event.respond(FREQUENCY_PROMPT)
            raise events.StopPropagation

        if draft["step"] == "frequency":
            days = parse_frequency(text)
            if not days:
                await event.respond("I couldn't understand that. " + FREQUENCY_PROMPT)
                raise events.StopPropagation
            if draft["routine_id"]:
                update_routine_days(draft["routine_id"], days)
                clear_draft(chat_id)
                clear_flow(chat_id)
                await event.respond(f"Updated! This routine now runs {format_frequency(days)}.")
            else:
                update_draft(chat_id, days=days, step="stop")
                await _prompt_for_stop(client, chat_id)
            raise events.StopPropagation

        if draft["step"] == "stop":
            exact = get_bus_stop_by_code(text) if _CODE_RE.match(text) else None
            if exact:
                await finalize_stop(client, chat_id, exact["code"], exact["name"])
                raise events.StopPropagation

            matches, fixed = find_bus_stops(text, 10)
            if not matches:
                await event.respond("No bus stops matched that. Try a bus stop code or part of its name.")
                raise events.StopPropagation
            # A guess at what was meant is offered, never picked for you.
            if len(matches) == 1 and not fixed:
                await finalize_stop(client, chat_id, matches[0]["code"], matches[0]["name"])
                raise events.StopPropagation

            places = tell_apart(matches)
            buttons = [
                [
                    Button.inline(
                        stop_label(stop, places.get(stop["code"]))[:64],
                        make_button("routine_stop_pick", {"code": stop["code"], "name": stop["name"]}),
                    )
                ]
                for stop in matches
            ]
            await event.respond(fixed_note(text, fixed) if fixed else "Did you mean:", buttons=buttons, parse_mode=None)
            raise events.StopPropagation

        if draft["step"] == "buses":
            if text.lower() in _ALL_BUSES:
                picked = []
            else:
                at_stop = services_for_stop(draft["stop_code"])
                wanted = {t.upper() for t in _BUS_SPLIT_RE.split(text) if t}
                # A wildcard has to cover at least one bus here, as a number has to be one.
                unknown = sorted(
                    t for t in wanted if not _BUS_RE.match(t) or not any(service_wanted([t], s.upper()) for s in at_stop)
                )
                if unknown:
                    await event.respond(
                        f"{', '.join(unknown)} {'doesn' if len(unknown) == 1 else 'don'}'t stop at "
                        f"{draft['stop_name']} ({draft['stop_code']}). Tap the buses above, type ones "
                        "that do, or send all for every bus.",
                        parse_mode=None,
                    )
                    raise events.StopPropagation
                picked = _ordered(at_stop, {s for s in at_stop if s.upper() in wanted} | {w for w in wanted if w.endswith("*")})
            update_draft(chat_id, services=join_services(picked))
            await save_draft(client, chat_id)
            raise events.StopPropagation
