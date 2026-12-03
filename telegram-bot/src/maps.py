from urllib.parse import quote

from telethon import Button

from .buttons import make_button
from .config import config
from .mini_app import mini_app_link

# The choices a tapped Directions button offers, in the order they appear on the row: the
# web app's own live map first, walking there turn by turn, then Citymapper and Google Maps. In
# step with the site's MAP_APPS (main-site/script.js).
MAP_APPS = [
    {"id": "live", "button": "🧭 Live map"},
    {"id": "citymapper", "button": "🚇 Citymapper"},
    {"id": "google", "button": "🗺️ Google Maps"},
]


def directions_url(stop, app: str) -> "str | None":
    """A link to directions to `stop`: the web app's live map (main-site/js/map.js, opened by
    its #map/<code> address), which opens in SG Bus Timings' Android app where that's installed
    and in the browser otherwise, or as the bot's Mini App inside Telegram with MINI_APP_LINKS
    on; or Citymapper or Google Maps, the app itself where it's installed, its
    website otherwise. None for a stop with no coordinates cached."""
    lat, lng = stop["lat"], stop["lng"]
    if lat is None or lng is None:
        return None

    if app == "google":
        # Walking, to the point itself: a name alone could find somewhere else of that name.
        return f"https://www.google.com/maps/dir/?api=1&destination={lat}%2C{lng}&travelmode=walking"

    if app == "citymapper":
        query = f"endcoord={lat}%2C{lng}&endname={quote(stop['name'] or '')}"
        if stop["road"]:
            query += f"&endaddress={quote(stop['road'])}"
        return f"https://citymapper.com/directions?{query}"

    return mini_app_link(f"map-{stop['code']}") or f"{config.webapp_url.rstrip('/')}/#map/{stop['code']}"


def navigate_buttons(stop, origin: dict, opened: bool) -> list:
    """The navigation controls every bus stop's timings carry: a single Directions button
    until it's tapped, at which point it gives way to one button per map app, each a link
    to directions there. `origin` is the payload that reopens this exact view, so the
    swap can rebuild it with the choice unfolded. Empty for a stop with no coordinates."""
    if stop["lat"] is None or stop["lng"] is None:
        return []
    if not opened:
        return [Button.inline("🧭 Directions", make_button("navigate", origin))]
    return [Button.url(app["button"], directions_url(stop, app["id"])) for app in MAP_APPS]
