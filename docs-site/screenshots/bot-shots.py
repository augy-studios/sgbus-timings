# What bot-shots.cjs draws: the bot's own messages and buttons, as its code writes them
# (telegram-bot/src/handlers/trips.py, trains.py), for a made-up trip, as JSON on stdout. Telegram,
# the site and LTA are stand-ins, with a throwaway database, as in scripts/bot-trip-stations-test.py.
import asyncio, json, os, sys, tempfile, time

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
os.environ.update(DB_PATH=os.path.join(tempfile.mkdtemp(), 'bot.db'), BOT_TOKEN='1:a', API_ID='1', API_HASH='x', LTA_ACCOUNT_KEY='x',
                  BOT_API_TOKEN='s', WEBAPP_URL='https://sgbus.test/', NAV_API_URL='https://sgbus.test/')
sys.path.insert(0, os.path.join(ROOT, 'telegram-bot'))
sys.stdout.reconfigure(encoding='utf-8')
from src import bot_trips, trains, crowd, lifts, mrt_doors
from src import service_alerts_view as sav
from src.db import db
from src.handlers import trips as handlers
from src.stations import STATIONS

by_code = {c: s for s in STATIONS for c in s['codes']}
ew = [by_code[f'EW{n}'] for n in range(8, 15)]  # Paya Lebar to Raffles Place
NOW = int(time.time() * 1000)
legs = [{'kind': 'walk', 'label': 'Walk', 'to': 'Paya Lebar', 'points': [[1.3185, 103.8935], [ew[0]['lat'], ew[0]['lng']]]},
        {'kind': 'train', 'label': 'EW Line', 'to': 'Raffles Place', 'points': [[s['lat'], s['lng']] for s in ew]}]
trip = {'legs': legs, 'share': {'to': {'label': 'One Raffles Place', 'lat': 1.28435, 'lng': 103.851073}}}
with db:
    db.execute("INSERT INTO trip_widgets (eta_id, owner_chat, trip_json, last_json, created_at, updated_at) VALUES ('guide00000', 10, ?, ?, ?, ?)",
               (json.dumps(trip), json.dumps({'legIndex': 0, 'at': [1.3185, 103.8935]}), NOW, NOW))


class Ev:
    chat_id = 10
    def __init__(self): self.sent = []
    async def answer(self, *a, **k): pass
    async def respond(self, text, buttons=None, **kw): self.sent.append((text, buttons))


def rows(buttons): return [[b.text for b in row] for row in buttons or []]


def tap(action):
    ev = Ev()
    asyncio.run(handlers.handle_trip_callback(None, ev, action, {'eta': 'guide00000'}))
    text, buttons = ev.sent[0]
    return {'text': text, 'buttons': rows(buttons)}


async def minutes(_a, _b): return 18
bot_trips.drive_minutes = minutes

# Paya Lebar's card, at 8:30 on a Friday morning: made-up trains, crowds and lift.
START = 1793289600000
CARD_NOW = START + (8 * 3600 + 30 * 60) * 1000
at = lambda m: 8 * 3600 + 30 * 60 + m * 60
every = lambda first: [[at(first + i * 3), 0, 0, 0] for i in range((23 * 60 + 50 - 8 * 60 - 30 - first) // 3)]
plat = lambda i, code, line, p, head, way, first: {'id': i, 'code': code, 'name': 'Paya Lebar', 'line': line, 'colour': '', 'platform': p, 'heads': [head], 'ways': [[way]], 'trains': every(first), 'first': [19000, 0]}
async def fake_trains(_c): return {'day': '2026-10-30', 'start': START, 'now': at(0), 'live': False, 'feedAt': None,
                                   'platforms': [plat('a', 'EW8', 'EW', 'A', 'Pasir Ris', 'EW7', 2), plat('b', 'EW8', 'EW', 'B', 'Tuas Link', 'EW9', 1)]}
async def fake_now(): return {'at': CARD_NOW, 'stations': {'EW8': 'h'}}
async def fake_forecast(_c): return {'EW8': 'l' * 16 + 'hh' + 'l' * 30}
async def fake_lifts(fresh=False): return []
async def fake_load(): return True
trains.fetch_trains, crowd.fetch_now, crowd.fetch_forecast, lifts.fetch_lifts, mrt_doors.load = fake_trains, fake_now, fake_forecast, fake_lifts, fake_load
platforms = json.load(open(os.path.join(ROOT, 'scripts', 'fixtures', 'mrt-doors-2026-11-10.json'), encoding='utf-8'))['platforms']
mrt_doors._platforms, mrt_doors._dirs = platforms, {p['d'] for p in platforms}
trains.time = type('T', (), {'time': staticmethod(lambda: CARD_NOW / 1000)})
rich, buttons = asyncio.run(trains.build_trains_view(['EW8'], 'Paya Lebar'))

# Service Alerts (telegram-bot/src/service_alerts_view.py): /sub's confirmation with its buttons, and
# /alerts from made-up feeds, as scripts/bot-alerts-buses-test.py makes them.
modes = {'train': 'all', 'buses': 'all', 'traffic': 'disruptions', 'newsfeed': 'off', 'lifts': 'off'}
BUS = 'Bus services 25 and 38 will skip the bus stop at Bedok North Ave 3 (BS 84339) this weekend for road works. Please board at the stop before or after it.'
feed = {'Status': 1, 'AffectedSegments': [], 'Message': [{'Content': BUS, 'CreatedDate': ''}]}
incidents = [{'type': 'Accident', 'message': '(17/12)09:42 Accident on PIE (towards Tuas) after Jalan Eunos Exit.'}]
now_view = sav.format_alerts_now(feed, incidents, {'at': 1, 'items': [], 'sources': {}}, [])
now_view['markdown'] = '\n'.join(l for l in now_view['markdown'].split('\n') if not l.startswith('_Updated'))  # no clock in a guide picture

print(json.dumps({
    'trip-stations': [tap('trip_stations')],
    'trip-station-card': [{'text': rich['markdown'], 'md': True, 'buttons': rows(buttons)}],
    'trip-drive': [tap('trip_drive')],
    'alerts-sub': [{'text': sav.format_subscription(modes), 'buttons': rows(sav.sub_mode_buttons(modes))}],
    'alerts-now': [{'text': now_view['markdown'], 'md': True, 'buttons': rows(sav.alerts_buttons())}],
}, ensure_ascii=False))
