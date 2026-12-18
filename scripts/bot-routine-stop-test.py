# The Telegram bot's routine stop step (telegram-bot/src/handlers/addroutine.py), as the apps' stop
# picker (flutter/lib/features/reminders/stop_picker.dart, main-site/js/reminders.js):
# /addroutine and a routine's Edit offer your favourites, 📍 Nearby, and any stop by code or part of
# its name from the shared stop search. A shared location lists the stops near it, nearest first
# with their distance, each picking the stop; a stop picked on an edit keeps the buses that also
# call there. The bot keeps no recent stops, so none are offered. A shared location in the stop
# step must reach the routine before /nearme's own handler does (main.py's order).
#
#   python3 scripts/bot-routine-stop-test.py
#
# With the bot's requirements installed. Its own throwaway database; nothing is fetched.
import asyncio, os, re, sys, tempfile, time
from types import SimpleNamespace

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
os.environ.update(DB_PATH=os.path.join(tempfile.mkdtemp(), 'bot.db'), BOT_TOKEN='1:a', API_ID='1', API_HASH='x',
                  LTA_ACCOUNT_KEY='x', NAV_API_URL='https://sgbus.test/', WEBAPP_URL='https://sgbus.test/')
sys.path.insert(0, os.path.join(ROOT, 'telegram-bot'))
from telethon import events
from src.db import db
from src.flows import get_flow
from src.handlers import addroutine as A
from src.routine_drafts import get_draft, start_draft
from src.routines import add_routine, get_routine

fails = 0
def ok(name, cond, extra=''):
    global fails
    print(('PASS ' if cond else 'FAIL ') + name + (f' :: {extra}' if extra and not cond else '')); fails += 0 if cond else 1

CHAT = 42
STOPS = [('17179', 'Clementi Stn Exit B', 'Commonwealth Ave West', 1.31509, 103.76516),
         ('17009', 'Clementi Int', 'Clementi Ave 3', 1.31560, 103.76460),
         ('16009', 'Kent Ridge Ter', 'Kent Ridge Cres', 1.29452, 103.76918),
         ('84009', 'Bedok Int', 'Bedok Rd', 1.3236, 103.93)]
BUSES = {'96': ['17179', '17009'], '183': ['17179', '16009'], '33': ['16009']}
with db:
    for s in STOPS:
        db.execute('INSERT INTO bus_stops (code, name, road, lat, lng) VALUES (?, ?, ?, ?, ?)', s)
    for no, codes in BUSES.items():
        for i, code in enumerate(codes):
            db.execute('INSERT INTO bus_routes (service_no, direction, stop_sequence, stop_code) VALUES (?, 1, ?, ?)', (no, i, code))
    db.execute('INSERT INTO favourites (chat_id, stop_code, stop_name, created_at) VALUES (?, ?, ?, ?)', (CHAT, '16009', 'Kent Ridge Ter', int(time.time())))


class Client:
    """Telegram, as far as the routine needs it: what's sent, and the handlers registered."""
    def __init__(self):
        self.sent = []
        self.handlers = []
    async def send_message(self, chat_id, text, buttons=None, **kw):
        self.sent.append(SimpleNamespace(chat_id=chat_id, text=text, buttons=buttons))
    def build_reply_markup(self, buttons):
        return buttons
    async def __call__(self, request):
        raise RuntimeError('no Telegram here: the plain message goes instead')
    def on(self, builder):
        def deco(fn):
            self.handlers.append((builder, fn))
            return fn
        return deco

def labels(buttons):
    if buttons is None: return []
    rows = buttons if isinstance(buttons, list) else [buttons]
    return [getattr(b, 'button', b).text for row in rows for b in (row if isinstance(row, list) else [row])]

async def main():
    client = Client()

    # ---- the stop step ----
    start_draft(CHAT, step='stop', hour=8, minute=0, days='1,2,3,4,5')
    await A._prompt_for_stop(client, CHAT)
    shown = labels(client.sent[-1].buttons)
    ok('the stop step offers the favourites', any('Kent Ridge Ter (16009)' in l for l in shown), shown)
    ok('and 📍 Nearby, after them', shown[-1] == '📍 Nearby', shown)
    ok('and says any code or name works', 'any bus stop code or part of its name' in client.sent[-1].text, client.sent[-1].text)

    # ---- 📍 Nearby asks for a location, with Telegram's own button ----
    ok('Nearby asks to share a location', await A.ask_nearby(client, CHAT) and 'share' in labels(client.sent[-1].buttons)[0].lower(), labels(client.sent[-1].buttons))
    start_draft(CHAT, step='time', hour=None, minute=None)
    n = len(client.sent)
    ok('and does nothing once the step has moved on', not await A.ask_nearby(client, CHAT) and len(client.sent) == n)

    # ---- a location lists the stops near it, nearest first, with distance ----
    await A.offer_nearby(client, CHAT, 1.31509, 103.76516)
    listed = labels(client.sent[-1].buttons)
    ok('near stops, nearest first', [re.search(r'\((\d{5})\)', l).group(1) for l in listed][:3] == ['17179', '17009', '16009'], listed)
    ok('each with its distance', all(re.search(r'· \d+(\.\d)? (m|km)$', l) for l in listed), listed)
    ok('the reply keyboard goes', 'Looking for bus stops near you' in client.sent[-2].text)

    # ---- the location handler: only in the routine's stop step, and before /nearme's ----
    reg = Client()
    A.register_addroutine(reg)
    geo = [fn for b, fn in reg.handlers if getattr(b, 'func', None) and fn.__name__ == 'collect_location'][0]
    geo_event = lambda: SimpleNamespace(chat_id=CHAT, message=SimpleNamespace(geo=SimpleNamespace(lat=1.29452, long=103.76918)))
    A.clear_flow(CHAT) if hasattr(A, 'clear_flow') else None
    n = len(client.sent)
    await geo(geo_event())
    ok('a location outside the routine flow is left to /nearme', len(client.sent) == n)
    from src.flows import set_flow
    start_draft(CHAT, step='stop', hour=8, minute=0, days='1,2,3,4,5')
    set_flow(CHAT, A.FLOW)
    # Its own client: the handler sends through the one given to register_addroutine.
    stopped = False
    try:
        await geo(geo_event())
    except events.StopPropagation:
        stopped = True
    ok('in the stop step, a location lists the stops and stops /nearme answering too', stopped and any('nearest first' in m.text for m in reg.sent), [m.text for m in reg.sent])
    ok('with the stop it is at first', re.search(r'\(16009\)', labels(reg.sent[-1].buttons)[0]) is not None, labels(reg.sent[-1].buttons))

    # ---- main.py: the routine's interceptors are registered before /nearme's ----
    main_py = open(os.path.join(ROOT, 'telegram-bot/src/main.py'), encoding='utf8').read()
    ok('register_addroutine comes before register_nearme', main_py.index('register_addroutine(client)') < main_py.index('register_nearme(client)'))

    # ---- search by code or name is the shared search ----
    from src.bus_stops import search_bus_stops
    ok('a name finds a stop that is not a favourite', [s['code'] for s in search_bus_stops('bedok')][:1] == ['84009'])
    ok('and a code', [s['code'] for s in search_bus_stops('84009')][:1] == ['84009'])

    # ---- editing the stop keeps the buses that also call at the new one ----
    add_routine(CHAT, 8, 0, '1,2,3,4,5', '17179', 'Clementi Stn Exit B', '96,183')
    rid = db.execute('SELECT id FROM routines WHERE chat_id = ?', (CHAT,)).fetchone()['id']
    r = get_routine(rid)
    start_draft(CHAT, step='stop', routine_id=rid, hour=r['hour'], minute=r['minute'], days=r['days'], stop_code=r['stop_code'], stop_name=r['stop_name'], services=r['services'])
    set_flow(CHAT, A.FLOW)
    client.sent.clear()
    await A.finalize_stop(client, CHAT, '16009', 'Kent Ridge Ter')
    ok('the new stop keeps 183, which calls there, and drops 96', get_draft(CHAT)['services'] == '183', get_draft(CHAT)['services'])

asyncio.run(main())
print(f'{fails} FAILED' if fails else 'all passed')
sys.exit(1 if fails else 0)
