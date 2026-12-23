import re

import httpx
from telethon import events

from ..bus_route_view import build_bus_stops_view
from ..bus_services import spelled_service
from ..bus_stops import find_bus_stops, get_bus_stop_by_code, nearest_bus_stops, search_note
from ..list_view import build_stop_list_view
from ..postal import POSTAL_CODE_RE, lookup_postal_code
from ..reply import send_rich_message
from ..routines import bus_filter
from ..spelling import fixed_note
from ..stations import find_station, match_stations, named_stations, station_label, station_label_in
from ..stop_view import build_stop_view
from ..trains import trains_button

async def _lang(event) -> str:
    """The user's Telegram language code (en, ms, zh-hans, ta), for the language a station's
    name is searched and shown in first (stations.py); English where Telegram doesn't say."""
    try:
        sender = await event.get_sender()
        return getattr(sender, "lang_code", None) or "en"
    except Exception:
        return "en"


# Bus stop codes are always 5 digits and postal codes 6; bus service numbers are
# shorter and may carry letters (e.g. 22, 971E, NR7), so none of them collide.
_STOP_CODE_RE = re.compile(r"^\d{5}$")
_SERVICE_RE = re.compile(r"^[0-9A-Z]{1,4}$")
# A stop's code and the buses to narrow it to, "84009 174, 175" or "84009 22*", as the web
# app and the Linux CLI take them.
_STOP_BUSES_RE = re.compile(r"^(\d{5})[\s,]+(.+)$")
BUSES_HINT = "174, or 174, 175, or 22* for every bus starting 22"


def stop_and_buses(text: str):
    """A stop's code with buses after it, as (stop, buses, error): the stop and the buses
    when both are good, an error to say when either isn't, or (None, None, None) when the
    text isn't a code with something after it at all."""
    m = _STOP_BUSES_RE.match(text)
    if not m:
        return None, None, None
    stop = get_bus_stop_by_code(m[1])
    if not stop:
        return None, None, f"There's no bus stop {m[1]}."
    buses = bus_filter(m[2])
    if not buses:
        return None, None, f'"{m[2]}" isn\'t a list of buses: {BUSES_HINT}.'
    return stop, buses, None

# Said to a bot as chat or in place of a command, not as a stop's name. Many are a letter or two
# from a word in one ("night" from Light, "late" from Lane), so a message of nothing else is only
# ever searched as typed, never as what was probably meant.
_CHAT = set("""
a afternoon alright am and angry anyone are ass awesome back bad bah birthday bot boss bro broken bug bus buses but bye
can cancel cannot chat coffee congrats continue cool correct could cute damn day dear delete did dinner do does done dont
down dude early end error evening everyone excuse exit fare feedback find fine fix food fool for friend friends from fun
funny go good goodbye got great guys had haha hahaha happy hate have hello help helo here hey hi hiya home hope how hows
hungry i idiot idk if im in info is isnt it its just know kthx language late later leave lets like live lol long lost lot
love lunch man many map maybe me mean menu merry mind mine money more morning move much my name nandri near nearby need
never new next nice night no nope not nothing noted now of off ok okay on oops open options or our out people perfect
please pls plz previous problem quit rain really refresh remove report resend right route routes sad same save says search
see send settings share should show sleep smart so some something soon sorry start still stop stops stupid subscribe sup
sure taxi test testing thank thankyou thanks that thats then there these they thing think this those thx time tired to
today tolong tomorrow tonight tq traffic train trains try tks ty u undo update very wait waiting walao want was we weather
welcome well were what whats when where which who why will with work working world wow wrong ya yay yeah year yep yes
yesterday yo you your youre yup
apa boleh kabar kasih khabar malam pagi petang selamat terima tidak vanakkam
早安 午安 晚安 你好 您好 谢谢 謝謝 多谢 多謝 再见 再見 早上好 晚上好
""".split())


def is_chat(text: str) -> bool:
    """Whether a message is only greetings, thanks and other small talk: "good morning"."""
    return all(w in _CHAT for w in re.findall(r"\w+", re.sub(r"['\u2019]", "", text.lower())))


# As many stops as /nearme lists, so an address means the same thing as a location.
NEARBY_LIMIT = 8


async def find_postal_stops(event, code):
    """The stops nearest the address with this postal code, and the address, as
    (stops, address). Says what went wrong and returns None when there's nothing to list."""
    try:
        place = await lookup_postal_code(code)
    except httpx.HTTPError:
        await event.respond("Couldn't look up that postal code right now. Please try again shortly.")
        return None
    if not place:
        await event.respond(f"No address has the postal code {code}.")
        return None
    nearby = nearest_bus_stops(place["lat"], place["lng"], NEARBY_LIMIT)
    if not nearby:
        await event.respond(
            "No bus stops found nearby. The bus stop cache may still be loading, please try again shortly."
        )
        return None
    return nearby, f"{place['address']} ({code})"


def register_search(client):
    @client.on(events.NewMessage(func=lambda e: bool(e.message.text) and not e.message.text.startswith("/")))
    async def handler(event):
        text = event.message.text.strip()

        if POSTAL_CODE_RE.match(text):
            found = await find_postal_stops(event, text)
            if found:
                nearby, address = found
                rich, buttons = build_stop_list_view(event.chat_id, f"Bus stops near {address}", nearby)
                await send_rich_message(client, event.chat_id, rich, buttons)
            return

        stop, buses, error = stop_and_buses(text)
        if error:
            await event.respond(error, parse_mode=None)
            return
        if stop:
            view = await build_stop_view(stop["code"], event.chat_id, services=buses)
            await send_rich_message(client, event.chat_id, view["rich"], view["buttons"])
            return

        exact = get_bus_stop_by_code(text) if _STOP_CODE_RE.match(text) else None
        if exact:
            view = await build_stop_view(exact["code"], event.chat_id)
            await send_rich_message(client, event.chat_id, view["rich"], view["buttons"])
            return

        service_no = spelled_service(text) if _SERVICE_RE.match(text.upper()) else None
        if service_no:
            rich, buttons, stops = build_bus_stops_view(event.chat_id, service_no, 0)
            if stops:
                await send_rich_message(client, event.chat_id, rich, buttons)
                return

        lang = await _lang(event)
        matches, fixed = find_bus_stops(text, 10, lang, guess=not is_chat(text))
        if not matches:
            await event.respond("No bus stops matched that. Try a bus stop number, part of its name, or a postal code.")
            return
        # A guess at what was meant is listed even when it finds one stop, with the note above it.
        if len(matches) == 1 and not fixed:
            view = await build_stop_view(matches[0]["code"], event.chat_id)
            await send_rich_message(client, event.chat_id, view["rich"], view["buttons"])
            return

        station = find_station(fixed or text)
        at_station = station and "distance" in matches[0].keys()
        # Found through a station's name in another language: "勿洛", "wuluo".
        named = [] if at_station else named_stations(match_stations(text, lang), lang, sum(1 for m in matches if "via" not in m))[:1]
        through = named and all("via" in m for m in matches)
        if fixed:
            title = fixed_note(text, fixed)
        elif at_station:
            title = f"Bus stops at {station_label(station)}"
        elif through:
            title = f"Bus stops at {station_label_in(named[0]['station'], lang)}"
        else:
            # Saying which shortened forms were searched too, as LTA's names use them.
            note = search_note(text, matches)
            title = f"Did you mean ({note[0].lower()}{note[1:]})" if note else "Did you mean"
        rich, buttons = build_stop_list_view(event.chat_id, title, matches)
        # A station's train times, above its bus stops (trains.py).
        if at_station:
            buttons = [[trains_button(station)], *buttons]
        elif through:
            buttons = [[trains_button(named[0]["station"])], *buttons]
        await send_rich_message(client, event.chat_id, rich, buttons)
