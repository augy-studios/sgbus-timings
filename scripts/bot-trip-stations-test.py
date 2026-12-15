# The Telegram bot's trip stations (telegram-bot/src/bot_trips.py, handlers/trips.py, trains.py,
# mrt_doors.py): a live trip's card has a Stations button when the trip has a train ride ahead,
# and not when it has none; it lists the rides' stations, a button each, that open a station's
# card: its name and codes, the crowd now and today's forecast, the next trains per platform, the
# doors to stand at for the way out, and lifts out of service. In step with the site's js/trip.js
# (a station on the timeline opens its card).
#
#   python3 scripts/bot-trip-stations-test.py
#
# With the bot's requirements installed. Its own throwaway database; nothing is fetched.
import asyncio, json, os, sys, tempfile, time

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
os.environ.update(DB_PATH=os.path.join(tempfile.mkdtemp(), 'bot.db'), BOT_TOKEN='1:a', API_ID='1', API_HASH='x', LTA_ACCOUNT_KEY='x',
                  BOT_API_TOKEN='s', WEBAPP_URL='https://sgbus.test/', NAV_API_URL='https://sgbus.test/')
sys.path.insert(0, os.path.join(ROOT, 'telegram-bot'))
from src import bot_trips, trains, crowd, lifts, mrt_doors
from src.db import db
from src.buttons import resolve_button
from src.handlers import trips as handlers

fails = 0
def ok(name, cond, extra=''):
    global fails
    print(('PASS ' if cond else 'FAIL ') + name + (f' :: {extra}' if extra and not cond else '')); fails += 0 if cond else 1

from src.stations import STATIONS
by_code = {c: s for s in STATIONS for c in s['codes']}
ew = [by_code[f'EW{n}'] for n in range(8, 15)]  # Paya Lebar to Raffles Place
pts = lambda ss: [[s['lat'], s['lng']] for s in ss]
NOW = int(time.time() * 1000)


def add(eta, owner, legs, last=None, follower=None):
    trip = {'legs': legs}
    with db:
        db.execute("INSERT INTO trip_widgets (eta_id, owner_chat, trip_json, last_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
                   (eta, owner, json.dumps(trip), json.dumps(last or {'legIndex': 0}), NOW, NOW))
        if follower:
            db.execute("INSERT INTO trip_widget_messages (eta_id, chat_id, message_id, own) VALUES (?, ?, 1, 0)", (eta, follower))


walk = {'kind': 'walk', 'label': 'Walk', 'to': 'Paya Lebar', 'points': [[1.3, 103.9], [ew[0]['lat'], ew[0]['lng']]]}
bus = {'kind': 'bus', 'label': 'Bus 12', 'to': 'Somewhere', 'points': [[1.3, 103.9], [1.31, 103.91]]}
ride = {'kind': 'train', 'label': 'EW Line', 'to': 'Raffles Place', 'points': pts(ew)}
add('withtrain0', 10, [walk, ride], follower=20)
add('notrains00', 10, [walk, bus])
add('passedride', 10, [ride, walk], {'legIndex': 1})

labels = lambda rows: [b[0] for row in rows for b in row]
ok('1. the owner\'s card has Stations when a train ride is ahead', '🚉 Stations' in labels(bot_trips.owner_buttons('withtrain0', 'Raffles Place')))
ok('1. and a follower\'s', '🚉 Stations' in labels(bot_trips.follower_buttons('withtrain0')))
ok('2. not when the trip has no train ride', '🚉 Stations' not in labels(bot_trips.owner_buttons('notrains00', 'X')) and '🚉 Stations' not in labels(bot_trips.follower_buttons('notrains00')))
ok('2. nor once the ride is behind', '🚉 Stations' not in labels(bot_trips.owner_buttons('passedride', 'X')))
ok('2. the other buttons are all still there', labels(bot_trips.owner_buttons('withtrain0', 'X')) == ['📤 Share this trip', '🔄 Refresh', '🏁 End trip', '🚉 Stations', '📍 Change destination'])
btn = next(b for row in bot_trips.owner_buttons('withtrain0', 'X') for b in row if b[0] == '🚉 Stations')
ok('3. its callback is short and resolves to the trip', len(btn[1]) <= 64 and resolve_button(btn[1]) == {'action': 'trip_stations', 'payload': {'eta': 'withtrain0'}}, btn[1])

# A trip shared from the web has only its rides' stations (the ETA link's trains).
add('fromtheweb', None, [], None)
with db:
    db.execute("UPDATE trip_widgets SET trip_json = NULL, last_json = ? WHERE eta_id = 'fromtheweb'",
               (json.dumps({'legIndex': 0, 'trains': [{'leg': 0, 'route': 'EW', 'points': pts(ew)}]}),))
ok('4. a trip shared from the web has the button too', '🚉 Stations' in labels(bot_trips.follower_buttons('fromtheweb')))


class Ev:
    def __init__(self, chat):
        self.chat_id = chat; self.answers = []; self.sent = []
    async def answer(self, *a, **k):
        self.answers.append((a, k))
    async def respond(self, text, buttons=None):
        self.sent.append((text, buttons))


def tap(chat, eta):
    ev = Ev(chat)
    asyncio.run(handlers.handle_trip_callback(None, ev, 'trip_stations', {'eta': eta}))
    return ev

ev = tap(10, 'withtrain0')
rows = ev.sent[0][1] if ev.sent else []
flat = [b for row in rows for b in row]
ok('5. a message per ride, naming it', len(ev.sent) == 1 and ev.sent[0][0].startswith('🚉 EW Line'), ev.sent[:1])
ok('5. one button per station, in order', [b.text.split(' (')[0] for b in flat] == [s['name'] for s in ew], [b.text for b in flat])
datas = [getattr(b, 'data', None) or b.type.data for b in flat]
ok('5. each callback data is at most 64 bytes', all(len(d) <= 64 for d in datas), [len(d) for d in datas])
got = [resolve_button(d) for d in datas]
ok('5. each opens the station view with its name and codes', all(g['action'] == 'trains' and g['payload'] == {'codes': s['codes'], 'name': s['name']} for g, s in zip(got, ew)), got[:1])
ok('5. the button labels carry the codes', flat[0].text == 'Paya Lebar (EW8/CC9)' or '(EW8' in flat[0].text, flat[0].text)
ok('6. a follower can see it', len(tap(20, 'withtrain0').sent) == 1)
ok('6. a stranger can\'t', not tap(99, 'withtrain0').sent and tap(99, 'withtrain0').answers[0][1].get('alert'))
ok('6. a trip with no ride says so', not tap(10, 'notrains00').sent)

# Many rides and stations stay within Telegram's limits.
long = {'kind': 'train', 'label': 'NS Line', 'to': 'x', 'points': pts([s for s in STATIONS for _ in (0,)][:200])}
add('longtrip000', 10, [long, long, long, long, long, long])
lists = bot_trips.station_lists(bot_trips.get_trip('longtrip000'))
ok('7. at most 4 rides and 90 stations in all', len(lists) <= 4 and sum(len(r['stations']) for r in lists) <= 90, [len(r['stations']) for r in lists])

# ---------- a station's card ----------
START = 1793289600000
CARD_NOW = START + 8 * 3600 * 1000
at = lambda m: 8 * 3600 + m * 60
async def fake_trains(_c):
    return {'day': '2026-10-30', 'start': START, 'now': at(0), 'live': False, 'feedAt': None, 'platforms': [
        {'id': 'EW8_A', 'code': 'EW8', 'name': 'Paya Lebar', 'line': 'EW', 'colour': '#189E4A', 'platform': 'A', 'heads': ['Pasir Ris'], 'ways': [['EW7']], 'trains': [[at(2), 0, 0, 0]], 'first': [19000, 0]}]}
async def fake_now(): return {'at': CARD_NOW, 'stations': {'EW8': 'h'}}
async def fake_forecast(_c): return {'EW8': 'l' * 16 + 'hh' + 'l' * 30}
async def fake_lifts(fresh=False): return []
async def fake_load(): return True
trains.fetch_trains, crowd.fetch_now, crowd.fetch_forecast, lifts.fetch_lifts, mrt_doors.load = fake_trains, fake_now, fake_forecast, fake_lifts, fake_load
platforms = json.load(open(os.path.join(ROOT, 'scripts', 'fixtures', 'mrt-doors-2026-11-10.json'), encoding='utf-8'))['platforms']
mrt_doors._platforms, mrt_doors._dirs = platforms, {p['d'] for p in platforms}
trains.time = type('T', (), {'time': staticmethod(lambda: CARD_NOW / 1000)})
rich, buttons = asyncio.run(trains.build_trains_view(['EW8', 'CC9'], 'Paya Lebar'))
card = rich['fallback']
ok('8. the card has the station\'s name', card.startswith('Trains at Paya Lebar'), card[:80])
ok('8. the crowd now and today\'s forecast', 'EW8' in card and 'now' in card and 'busiest today around' in card, card)
ok('8. the next trains per platform', 'EW towards Pasir Ris · Platform A' in card and '• 2 min' in card, card)
ok('8. the doors to stand at', 'Doors to stand at for the way out' in card and 'EW8 towards' in card and 'door ' in card and 'escalators' in card, card)
ok('8. fits a message, and has Refresh', len(card) < 4096 and len(rich['markdown']) < 4096 and buttons[0][0].text == '🔄 Refresh')
ok('8. a station without door data has no doors lines', 'Doors to stand' not in trains.trains_text(None, 'X', NOW, doors=mrt_doors.station_lines(['ZZ1'], 'Nowhere') or None)['fallback'])

print('\nall passed' if not fails else f'\n{fails} failed')
sys.exit(1 if fails else 0)
