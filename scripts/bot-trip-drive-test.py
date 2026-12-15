# The Telegram bot's Drive the rest button (telegram-bot/src/bot_trips.py, handlers/trips.py): the
# owner's live trip card has 🚗 Drive the rest, and a follower's doesn't. Tapping it says what a
# drive from where they are to the trip's end comes to (minutes from the site's /api/walk by car,
# or the straight line at the site's pace), with Switch to driving, Open in Waze and Cancel. Switch
# turns the rest of the trip into one drive part, redraws the card and stops the dropped rides'
# Get Off Alerts; Cancel changes nothing. In step with the site's js/trip.js (goBy) and the app's
# trip_change.dart.
#
#   python3 scripts/bot-trip-drive-test.py
#
# With the bot's requirements installed. Its own throwaway database; the site and Telegram are
# stand-ins, nothing is fetched.
import asyncio, json, math, os, sys, tempfile, time

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
os.environ.update(DB_PATH=os.path.join(tempfile.mkdtemp(), 'bot.db'), BOT_TOKEN='1:a', API_ID='1', API_HASH='x', LTA_ACCOUNT_KEY='x',
                  BOT_API_TOKEN='s', WEBAPP_URL='https://sgbus.test/', NAV_API_URL='https://sgbus.test/')
sys.path.insert(0, os.path.join(ROOT, 'telegram-bot'))
import httpx
from src import bot_trips
from src.db import db
from src.buttons import resolve_button
from src.handlers import trips as handlers

fails = 0
def ok(name, cond, extra=''):
    global fails
    print(('PASS ' if cond else 'FAIL ') + name + (f' :: {extra}' if extra and not cond else '')); fails += 0 if cond else 1

NOW = int(time.time() * 1000)
END = {'label': 'One Raffles Place', 'lat': 1.2842, 'lng': 103.8513}
bus = {'kind': 'bus', 'label': 'Bus 28', 'to': 'Paya Lebar', 'points': [[1.3247, 103.9290], [1.3220, 103.9100], [1.3180, 103.8930]],
       'minutes': 18, 'wait': 0, 'walkAfter': 0, 'service': '28', 'board': '84031', 'alight': '81111'}
train = {'kind': 'train', 'label': 'EW Line', 'to': 'Raffles Place', 'points': [[1.3180, 103.8930], [1.3008, 103.8559], [1.2840, 103.8515]],
         'minutes': 14, 'wait': 0, 'walkAfter': 0}
walk = {'kind': 'walk', 'label': 'Walk', 'to': 'Bedok Int', 'points': [[1.3248, 103.9294], [1.3247, 103.9290]], 'minutes': 3, 'wait': 0, 'walkAfter': 0}


def add(eta, owner, legs, last=None, share=True, follower=None):
    trip = {'legs': legs, 'leg': 0, **({'share': {'id': eta, 'name': 'Sam', 'to': END}} if share else {})}
    with db:
        db.execute("INSERT INTO trip_widgets (eta_id, owner_chat, device_id, secret, trip_json, last_json, parts_json, created_at, updated_at) VALUES (?, ?, ?, 's', ?, ?, ?, ?, ?)",
                   (eta, owner, 'tg-' + eta, json.dumps(trip), json.dumps(last or {'legIndex': 0, 'at': legs[0]['points'][0]}),
                    json.dumps([{'kind': l['kind'], 'label': l['label'], 'to': l['to']} for l in legs]), NOW, NOW))
        if follower:
            db.execute("INSERT INTO trip_widget_messages (eta_id, chat_id, message_id, own) VALUES (?, ?, 1, 0)", (eta, follower))


add('drivetrip0', 10, [walk, bus, train], {'legIndex': 1, 'at': [1.3220, 103.9100], 'leg': {'stopsLeft': 1}}, follower=20)
add('fromtheweb', None, [walk], share=False)
labels = lambda rows: [b[0] for row in rows for b in row]

# ---------- the button ----------
rows = bot_trips.owner_buttons('drivetrip0', END['label'])
ok('1. the owner\'s card has Drive the rest', '🚗 Drive the rest' in labels(rows), labels(rows))
ok('1. the follower\'s doesn\'t', '🚗 Drive the rest' not in labels(bot_trips.follower_buttons('drivetrip0')))
ok('1. a trip with no known end doesn\'t', '🚗 Drive the rest' not in labels(bot_trips.owner_buttons('fromtheweb', 'X')))
ok('1. the other buttons are all still there', all(x in labels(rows) for x in ['📤 Share this trip', '🔄 Refresh', '🏁 End trip', '📍 Change destination']))
ok('1. the card stays four rows or fewer', len(rows) <= 4, len(rows))
btn = next(b for row in rows for b in row if b[0] == '🚗 Drive the rest')
ok('1. its callback is short and resolves to the trip', len(btn[1]) <= 64 and resolve_button(btn[1]) == {'action': 'trip_drive', 'payload': {'eta': 'drivetrip0'}}, btn[1])

# ---------- the stand-ins ----------
walk_answers = []   # what /api/walk answers: a dict, or None for an error
walk_asked = []
class Client:
    async def get(self, url, params=None, headers=None, timeout=None):
        walk_asked.append((url, params))
        a = walk_answers[0] if walk_answers else None
        return httpx.Response(200, json=a) if a else httpx.Response(500)
bot_trips.shared_client = lambda: Client()
puts = []
async def fake_call(method, path, **kw):
    puts.append((method, path, kw.get('json')))
    return httpx.Response(200, json={})
async def fake_patch(row, data): pass
async def fake_refresh(eta_id, client=None): return None
bot_trips._site_call, bot_trips._patch_eta, bot_trips.refresh = fake_call, fake_patch, fake_refresh
bot_trips._shape_later = lambda eta_id, coro: coro.close()


class Ev:
    def __init__(self, chat):
        self.chat_id = chat; self.answers = []; self.sent = []; self.edits = []
    async def answer(self, *a, **k): self.answers.append((a, k))
    async def respond(self, text, buttons=None, **kw): self.sent.append((text, buttons))
    async def edit(self, text): self.edits.append(text)


def tap(chat, action, payload):
    ev = Ev(chat)
    asyncio.run(handlers.handle_trip_callback(None, ev, action, payload))
    return ev


# ---------- the tap ----------
walk_answers[:] = [{'minutes': 17.6, 'source': 'osrm'}]
ev = tap(10, 'trip_drive', {'eta': 'drivetrip0'})
text, buttons = ev.sent[0] if ev.sent else ('', [])
flat = [b for row in buttons or [] for b in row]
ok('2. says the rest of the way, the site\'s minutes, to the end', text.endswith('Drive the rest of the way, about 18 min, to One Raffles Place.'), text)
ok('2. asked /api/walk by car, from where the trip has them to the end', walk_asked and walk_asked[0][0].endswith('/api/walk') and walk_asked[0][1]['mode'] == 'drive'
   and walk_asked[0][1]['from'] == '1.3220,103.9100' and walk_asked[0][1]['to'] == '1.2842,103.8513', walk_asked)
# Telethon's buttons: newer ones keep the link or data on the button, older ones in its type.
kind = lambda b: getattr(b, 'type', None) or b
ok('2. three buttons, Switch, Waze and Cancel', [b.text for b in flat] == ['🚗 Switch to driving', 'Open in Waze', 'Cancel'], [b.text for b in flat])
ok('2. the Waze link is the end\'s point', kind(flat[1]).url == 'https://waze.com/ul?ll=1.2842,103.8513&navigate=yes', kind(flat[1]).url)
ok('2. Switch carries the trip, where from and the minutes', resolve_button(kind(flat[0]).data)['payload'] == {'eta': 'drivetrip0', 'from': [1.322, 103.91], 'm': 18}, resolve_button(kind(flat[0]).data))
ok('2. Cancel is the trip carrying on', resolve_button(kind(flat[2]).data)['action'] == 'trip_keep')

# From their location, when the bot has a fresh one.
with db:
    db.execute("UPDATE trip_widgets SET fix_at = ?, last_json = ? WHERE eta_id = 'drivetrip0'", (NOW, json.dumps({'legIndex': 1, 'leg': {'stopsLeft': 1}, 'at': [1.322, 103.91], 'me': {'lat': 1.3200, 'lng': 103.9000}})))
walk_asked.clear()
ev = tap(10, 'trip_drive', {'eta': 'drivetrip0'})
ok('3. from their live location when there is one', walk_asked[0][1]['from'] == '1.3200,103.9000', walk_asked)
with db:
    db.execute("UPDATE trip_widgets SET fix_at = 0 WHERE eta_id = 'drivetrip0'")

# The fallback: the straight line at the site's pace.
walk_answers[:] = [None]
ev = tap(10, 'trip_drive', {'eta': 'drivetrip0'})
a, b = [1.3220, 103.9100], [END['lat'], END['lng']]
metres = math.hypot((b[1] - a[1]) * 111320 * math.cos(math.radians((a[0] + b[0]) / 2)), (b[0] - a[0]) * 110540)
want = max(1, math.floor(metres * 1.2 / (30 * 1000 / 60) + 0.5))
ok('4. with no answer from the site: the line, 1.2 detour at 30 km/h', f'about {want} min' in ev.sent[0][0], (want, ev.sent[0][0]))
ok('5. a follower can\'t', not tap(20, 'trip_drive', {'eta': 'drivetrip0'}).sent)
ok('5. nor a stranger', not tap(99, 'trip_drive', {'eta': 'drivetrip0'}).sent)

# ---------- Cancel ----------
before = dict(db.execute("SELECT trip_json, parts_json FROM trip_widgets WHERE eta_id = 'drivetrip0'").fetchone())
ev = tap(10, 'trip_keep', {'eta': 'drivetrip0'})
after = dict(db.execute("SELECT trip_json, parts_json FROM trip_widgets WHERE eta_id = 'drivetrip0'").fetchone())
ok('6. Cancel changes nothing', before == after and not puts and ev.edits == ['Your trip carries on.'], ev.edits)

# ---------- Switch ----------
with db:
    db.execute("UPDATE trip_widgets SET alerted_json = '[0]' WHERE eta_id = 'drivetrip0'")
ev = tap(20, 'trip_drive_go', {'eta': 'drivetrip0', 'from': [1.3220, 103.9100], 'm': 18})
ok('7. a follower can\'t switch', not puts and 'over' not in ''.join(ev.edits) and not ev.edits, (puts, ev.edits))
ev = tap(10, 'trip_drive_go', {'eta': 'drivetrip0', 'from': [1.3220, 103.9100], 'm': 18})
row = bot_trips.get_trip('drivetrip0')
body = json.loads(row['trip_json'])
kinds = [(l['kind'], bool(l.get('drive'))) for l in body['legs']]
ok('8. the rest becomes one drive part after the walk', kinds == [('walk', False), ('bus', False), ('walk', True)], kinds)
drive = body['legs'][-1]
ok('8. it goes from where they are to the end, 18 min', drive['points'] == [[1.322, 103.91], [END['lat'], END['lng']]] and drive['minutes'] == 18 and drive['to'] == END['label'], drive)
ok('8. its words: Drive, about 18 min, to the end', drive['label'] == 'Drive, about 18 min', drive['label'])
ok('8. the dropped ride is cut at the stop they\'re at, with no alert for it', [l['kind'] for l in body['legs']] == ['walk', 'bus', 'walk'] and len(body['legs'][1]['points']) == 2 and 'alight' not in body['legs'][1] and 1 in json.loads(row['alerted_json']), (body['legs'][1], row['alerted_json']))
ok('8. the trip still ends where it did', body['share']['to']['label'] == END['label'])
ok('8. the site was given the new trip', puts and puts[-1][0] == 'PUT' and puts[-1][2]['legs'][-1].get('drive') is True, puts[-1:])
parts = json.loads(row['parts_json'])
ok('8. the card\'s parts say Drive to the end', parts[-1] == {'kind': 'walk', 'label': 'Drive, about 18 min', 'to': END['label']}, parts)
ok('8. the reply says Switched to driving.', ev.edits == ['Switched to driving.'] or any(t == 'Switched to driving.' for t, _ in ev.sent), (ev.edits, ev.sent))
ok('8. the alerts: nothing left but the drive, which gives none', bot_trips.alert_text({'leg': {'kind': 'walk', 'stopsLeft': 1, 'to': END['label']}, 'legIndex': 2}, parts) is None)
ok('9. no Drive the rest on a trip already driving to its end', '🚗 Drive the rest' not in labels(bot_trips.owner_buttons('drivetrip0', END['label'])) or json.loads(row['last_json']).get('legIndex') != len(body['legs']) - 1)

# Switching from before any ride: the rest of the trip, nothing cut.
add('drivewalk00', 11, [walk, bus, train])
asyncio.run(bot_trips.drive_rest('drivewalk00', 11, [1.3248, 103.9294], 25))
b2 = json.loads(bot_trips.get_trip('drivewalk00')['trip_json'])
ok('10. from the first part: just the drive', [(l['kind'], bool(l.get('drive'))) for l in b2['legs']] == [('walk', True)], b2['legs'])
try:
    asyncio.run(bot_trips.drive_rest('drivewalk00', 99, [1.3, 103.9], 5)); other = False
except bot_trips.TripError:
    other = True
ok('10. someone else\'s trip is refused', other)

print('\nall passed' if not fails else f'\n{fails} failed')
sys.exit(1 if fails else 0)
