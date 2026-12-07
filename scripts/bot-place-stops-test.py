# The Telegram bot's preferred stops for a saved place (telegram-bot/src/saved_places.py, ways.py,
# handlers/places.py, nav_api.py, nav_view.py, sync_bot.py), as the web app's: the stops at each
# end, Your stop and its place in Best way for way as main-site/js/ways.js has them (run in Node);
# kept on the place, cleared when it moves, ticked from those within 400 m, their next buses on its
# card, sent to /api/nav as pfrom and pto, and synced as the "stops" arrangement in the site's shape;
# and a place's buses and /settings' preferred buses synced too.
#
#   python3 scripts/bot-place-stops-test.py
#
# With the bot's requirements installed and Node on the PATH. Its own throwaway database; nothing
# is fetched.
import asyncio, json, os, subprocess, sys, tempfile

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
os.environ.update(DB_PATH=os.path.join(tempfile.mkdtemp(), 'bot.db'), BOT_TOKEN='1:a', API_ID='1', API_HASH='x',
                  LTA_ACCOUNT_KEY='x', NAV_API_URL='https://sgbus.test/', WEBAPP_URL='https://sgbus.test/')
sys.path.insert(0, os.path.join(ROOT, 'telegram-bot'))
from src import nav_api, sync_bot
from src import ways as W
from src.db import db
from src.handlers import places as P
from src.nav_view import build_nav_panel
from src.saved_places import add_place, get_place, set_place, set_place_stops, stops_value, apply_stops

fails = 0
def ok(name, cond, extra=''):
    global fails
    print(('PASS ' if cond else 'FAIL ') + name + (f' :: {extra}' if extra and not cond else '')); fails += 0 if cond else 1

# ---------- the same as the site's ----------

NORTH = 1 / 111195  # a metre north, in degrees
walk = lambda m: {'mode': 'walk', 'metres': m, 'minutes': m / 60}
def bus(route, a, b, minutes=15):
    return {'mode': 'bus', 'route': route, 'from': {'kind': 'stop', 'code': a}, 'to': {'kind': 'stop', 'code': b}, 'minutes': minutes}
train = {'mode': 'train', 'route': 'EW', 'from': {'kind': 'station', 'name': 'Bedok'}, 'to': {'kind': 'station', 'name': 'Raffles Place'}, 'minutes': 20}
WAYS = [
    {'minutes': 30, 'mix': 'B', 'routes': ['14'], 'legs': [walk(100), bus('14', '84009', '03011'), walk(50)]},
    {'minutes': 34, 'mix': 'B', 'routes': ['228'], 'legs': [walk(300), bus('228', '84031', '03011'), walk(50)]},
    {'minutes': 36, 'mix': 'TB', 'routes': ['EW', '10'], 'legs': [walk(400), train, walk(80), bus('10', '03019', '03222'), walk(20)]},
    {'minutes': 33, 'mix': 'T', 'routes': ['EW'], 'legs': [walk(200), train, walk(300)]},
    {'minutes': 90, 'mix': '', 'routes': [], 'walkOnly': True, 'legs': [walk(6000)]},
]
HOME = {'lat': 1.3240, 'lng': 103.9300, 'stops': ['84031', '84039']}
OFFICE = {'lat': 1.2840, 'lng': 103.8510, 'stops': ['03222']}
FAR = {'lat': 1.4000, 'lng': 103.8000, 'stops': ['99999']}
ENDS = [
    ({'lat': 1.3240 + 200 * NORTH, 'lng': 103.93}, {'lat': 1.2840, 'lng': 103.851}),
    ({'lat': 1.3240 + 450 * NORTH, 'lng': 103.93}, {'lat': 1.2840 - 390 * NORTH, 'lng': 103.851}),
    (None, {'lat': 1.30, 'lng': 103.80}),
]
BUSES = [[], ['14']]
res = subprocess.run(['node', '-e', '''
const fs = require("node:fs"), vm = require("node:vm");
const { ways, places, ends, buses } = JSON.parse(fs.readFileSync(0, "utf8"));
const store = {};
const ctx = { window: {}, localStorage: { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } }, console };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync("main-site/js/ways.js", "utf8"), ctx);
const Ways = ctx.window.Ways;
for (const p of places) Ways.setPlaceStops(p, p.stops);
const out = [];
for (const [from, to] of ends) {
  const stops = Ways.preferredStopsFor(from, to, places);
  for (const list of buses) {
    const set = new Set(list);
    out.push({ stops, buses: list,
      order: Object.fromEntries(Ways.SORTS.map((s) => [s, Ways.order(ways, s, set, stops).map((o) => ways.indexOf(o))])),
      tags: [...Ways.tags(ways, set, stops).values()] });
  }
}
console.log(JSON.stringify({ out, ends: ways.map((o) => Ways.endStops(o)), clean: Ways.cleanStops(["84031", 84039, "84031", "8403", "x", "123456", "03222"]), max: Ways.MAX_STOPS }));
'''], input=json.dumps({'ways': WAYS, 'places': [HOME, OFFICE, FAR], 'ends': ENDS, 'buses': BUSES}), capture_output=True, text=True, cwd=ROOT, timeout=120)
if res.returncode:
    print(res.stderr[-1200:])
site = json.loads(res.stdout or '{"out": [], "ends": [], "clean": [], "max": 0}')

ok('the site ran', len(site['out']) == len(ENDS) * len(BUSES), res.stderr[-300:])
ok('as many stops a place keeps as the site', W.MAX_STOPS == site['max'] == P.MAX_STOPS)
ok('where each way gets on and off, as the site has it', [W.end_stops(o) for o in WAYS] == site['ends'], [W.end_stops(o) for o in WAYS])
from src.saved_places import clean_stops
ok('stop codes kept as the site keeps them', clean_stops(["84031", 84039, "84031", "8403", "x", "123456", "03222"]) == site['clean'], site['clean'])
i = 0
for from_, to in ENDS:
    stops = W.preferred_stops_for(from_, to, [HOME, OFFICE, FAR])
    for buses in BUSES:
        case = site['out'][i] if i < len(site['out']) else {'stops': None, 'order': {}, 'tags': None}
        i += 1
        label = f'ends {i}, buses {buses or "none"}'
        ok(f'{label}: the stops at each end, the site\'s', stops == case['stops'], f'{stops} vs {case["stops"]}')
        for sort in W.SORTS:
            ours = [WAYS.index(o) for o in W.order(WAYS, sort, set(buses), stops)]
            ok(f'{label}: in the site\'s order by {sort}', ours == case['order'].get(sort), f'{ours} vs {case["order"].get(sort)}')
        ok(f'{label}: the site\'s tags', W.tags(WAYS, set(buses), stops) == case['tags'], f'{W.tags(WAYS, set(buses), stops)} vs {case["tags"]}')
near = W.preferred_stops_for(*ENDS[0], [HOME, OFFICE, FAR])
ok('near Home and the office: Home\'s stops to get on at, the office\'s to get off at', near == {'from': ['84031', '84039'], 'to': ['03222']}, near)
ok('Your stop: next in Best after Your bus', [WAYS.index(o) for o in W.order(WAYS, 'best', {'14'}, near)][:3] == [0, 1, 2])
ok('…and named as the site names it', W.TAG_NAMES['stop'] == '★ Your stop')

# ---------- kept on the place ----------

CHAT = 31
with db:
    db.executemany('INSERT OR REPLACE INTO bus_stops (code, name, road, lat, lng) VALUES (?, ?, ?, ?, ?)', [
        ('11111', 'Near Home', 'Home St', 1.3 + 100 * NORTH, 103.77),
        ('22222', 'Mid Home', 'Home St', 1.3 - 250 * NORTH, 103.77),
        ('33333', 'Edge Home', 'Home St', 1.3 + 380 * NORTH, 103.77),
        ('44444', 'Far Home', 'Home St', 1.3 - 600 * NORTH, 103.77),
    ])
set_place(CHAT, 'home', 'Blk 1 Home St', 1.3, 103.77)
set_place_stops(CHAT, 'home', ['22222', '33333', '22222', 'x'])
ok('kept on the place, checked', get_place(CHAT, 'home')['stops'] == ['22222', '33333'], get_place(CHAT, 'home'))
set_place(CHAT, 'home', 'Blk 1 Home St', 1.3, 103.77, None)
ok('saved again at the same point: kept', get_place(CHAT, 'home')['stops'] == ['22222', '33333'])

# The tick list: within 400 m, nearest first; ticking saves at once, in the list's order.
offered = P.stops_offered(get_place(CHAT, 'home'))
ok('offers the stops within 400 m, nearest first', [c for c, _, _ in offered] == ['11111', '22222', '33333'], offered)
rich, rows = P.build_stops_pick(get_place(CHAT, 'home'))
labels = [b.text for row in rows for b in row]
ok('each with its name, code and walk, ticked or not', labels[:3] == ['⬜ Near Home · 11111 · 100 m', '✅ Mid Home · 22222 · 250 m', '✅ Edge Home · 33333 · 380 m'], labels)
ok('and Done, back to the place', labels[-1] == '✔️ Done')

edited = []
async def fake_edit(client, event, rich, buttons):
    edited.append((rich, buttons))
P.edit_rich_message = fake_edit
async def fake_arrivals(code):
    if code == '22222':
        return {'busStopCode': code, 'services': []}
    if code == '11111':
        raise RuntimeError('LTA is down')
    return {'busStopCode': code, 'services': [
        {'serviceNo': '151', 'next': {'etaMs': 185000}, 'next2': {'etaMs': 605000}, 'next3': None},
        {'serviceNo': '96', 'next': {'etaMs': 30000}, 'next2': None, 'next3': None},
        {'serviceNo': '7', 'next': None, 'next2': None, 'next3': None}]}
P.fetch_arrivals = fake_arrivals
class Event:
    chat_id = CHAT
    def __init__(self): self.answers = []
    async def answer(self, text=None, alert=False): self.answers.append(text)
def tap(action, **payload):
    e = Event()
    asyncio.run(P.handle_places_callback(None, e, action, {'kind': 'home', **payload}))
    return e
tap('places_stops_tick', code='11111')
ok('ticking one saves it, in the list\'s order', get_place(CHAT, 'home')['stops'] == ['11111', '22222', '33333'], get_place(CHAT, 'home')['stops'])
tap('places_stops_tick', code='22222')
ok('unticking takes it off', get_place(CHAT, 'home')['stops'] == ['11111', '33333'])
set_place_stops(CHAT, 'home', [f'{n:05d}' for n in range(70001, 70011)])
e = tap('places_stops_tick', code='11111')
ok(f'no more than {W.MAX_STOPS}: says so, and saves nothing', len(get_place(CHAT, 'home')['stops']) == 10 and '11111' not in get_place(CHAT, 'home')['stops'] and 'up to 10' in (e.answers[0] or ''), e.answers)
set_place_stops(CHAT, 'home', ['22222', '33333', '11111'])
offered = P.stops_offered({**get_place(CHAT, 'home'), 'stops': ['22222', '44444']})
ok('one ticked further off (kept from before) still listed, after them', [c for c, _, _ in offered] == ['11111', '22222', '33333', '44444'] and offered[-1][2] is None, offered)

# The card: each stop's next buses, soonest first.
edited.clear()
tap('places_open')
text = edited[-1][0]['fallback'] if edited else ''
labels = [b.text for row in edited[-1][1] for b in row] if edited else []
ok('the card lists the stops you like to use there', 'Stops you like to use here:' in text, text)
ok('…each with its next buses, soonest first', 'Edge Home 33333: 96 Arr · 151 3 min' in text, text)
ok('…none coming, says so', 'Mid Home 22222: No buses coming' in text, text)
ok('…couldn\'t get them, says so', "Near Home 11111: Couldn't get its next buses." in text, text)
ok('a button to pick them, one to clear them, and one to each stop\'s timings',
   '🚏 Stops to use here' in labels and '🗑 Clear stops' in labels and '🚏 Mid Home' in labels and '🚏 Edge Home' in labels, labels)
tap('places_stops_clear')
ok('Clear stops clears them', get_place(CHAT, 'home')['stops'] == [])
rich, rows = P.build_place_view(get_place(CHAT, 'home'))
ok('with none, no list and no Clear', 'Stops you like' not in rich['fallback'] and '🗑 Clear stops' not in [b.text for row in rows for b in row])

set_place_stops(CHAT, 'home', ['22222'])
set_place(CHAT, 'home', 'Blk 9 Elsewhere', 1.35, 103.9)
ok('moved: its stops go, as they were near where it was', get_place(CHAT, 'home')['stops'] == [])

# ---------- /nav ----------

sent = []
class Client:
    async def get(self, url, params=None, headers=None, timeout=None):
        sent.append(params)
        class R:
            status_code = 200
            def json(self): return {'options': []}
        return R()
nav_api.shared_client = lambda: Client()
asyncio.run(nav_api.plan({'lat': 1.3, 'lng': 103.77}, {'lat': 1.28, 'lng': 103.85}, prefer={'from': ['11111', '22222'], 'to': []}))
ok('the stops go to /api/nav as the site sends them', sent[-1].get('pfrom') == '11111,22222' and 'pto' not in sent[-1], sent[-1])
asyncio.run(nav_api.plan({'lat': 1.3, 'lng': 103.77}, {'lat': 1.28, 'lng': 103.85}))
ok('…and nothing without', 'pfrom' not in sent[-1] and 'pto' not in sent[-1], sent[-1])

set_place(CHAT, 'home', 'Blk 1 Home St', 1.3, 103.77)
set_place_stops(CHAT, 'home', ['84031'])
start = {'label': 'Home', 'lat': 1.3, 'lng': 103.77}
office = {'label': 'Office', 'lat': 1.284, 'lng': 103.851}
quick = {'minutes': 30, 'mix': 'B', 'routes': ['14'], 'legs': [walk(100), bus('14', '84009', '03011'), walk(50)]}
mine = {'minutes': 34, 'mix': 'B', 'routes': ['228'], 'legs': [walk(300), bus('228', '84031', '03011'), walk(50)]}
rich, _ = build_nav_panel(CHAT, start, office, result={'options': [quick, mine], 'others': {}})
lines = rich['fallback'].splitlines()
first = next(i for i, l in enumerate(lines) if l.startswith('1.'))
ok('from Home: the way from its stop first in Best, tagged ★ Your stop', '228' in lines[first] and '★ Your stop' in lines[first + 1], rich['fallback'])
rich, _ = build_nav_panel(CHAT, {'label': 'Far', 'lat': 1.42, 'lng': 103.75}, office, result={'options': [quick, mine], 'others': {}})
ok('not near Home: just another way', '★ Your stop' not in rich['fallback'])

# ---------- /sync ----------

set_place_stops(CHAT, 'home', ['22222', '33333'])
gym = add_place(CHAT, 'Gym Road', 1.34, 103.8, None, 'Gym')
value = stops_value(CHAT)
ok('sent in the site\'s shape: [where, codes], by where', value == '[["1.30000,103.77000",["22222","33333"]]]', value)
out = sync_bot.own_favs(CHAT)
arrange = (out or {}).get('arrange') or []
ok('…as the "stops" arrangement', {'field': 'stops', 'value': value} in arrange, arrange)
ok('the bot keeps them', 'arrange:stops' in sync_bot.KINDS)
saved = sync_bot.merge(CHAT, {'arrange': [{'field': 'stops', 'value': '[["1.34000,103.80000",["55555"]],["1.30000,103.77000",["22222","33333"]],["9.99999,1.00000",["12345"]]]'}]})
ok('taken onto each place here at a point it names', get_place(CHAT, gym)['stops'] == ['55555'] and get_place(CHAT, 'home')['stops'] == ['22222', '33333'], get_place(CHAT, gym))
ok('…and counted once', saved.get('your places’ preferred stops') == 1, saved)
ok('nothing new: nothing changed', not apply_stops(CHAT, '[["1.34000,103.80000",["55555"]]]'))
ok('a bad value: nothing changed', not apply_stops(CHAT, 'nope') and not apply_stops(CHAT, '[]') and not apply_stops(CHAT, '[["x",["11111"]]]'))

# ---------- /sync: preferred buses too ----------

from src.saved_places import set_place_buses, buses_value
from src.user_settings import get_preferred_buses, set_preferred_buses
set_place_buses(CHAT, 'home', ['228', '69'])
set_preferred_buses(CHAT, ['14'])
out = sync_bot.own_favs(CHAT)
ok('a place\'s buses sent in the site\'s shape, as the "buses" arrangement', {'field': 'buses', 'value': '[["1.30000,103.77000",["228","69"]]]'} in out['arrange'], out['arrange'])
ok('/settings\' preferred buses sent as the site\'s setting', {'field': 'nav.buses', 'value': '14'} in out['settings'], out['settings'])
ok('the bot keeps both', 'arrange:buses' in sync_bot.KINDS and 'setting:nav.buses' in sync_bot.KINDS)
saved = sync_bot.merge(CHAT, {
    'arrange': [{'field': 'buses', 'value': '[["1.30000,103.77000",["5","5","not a bus!"]],["1.34000,103.80000",["21"]]]'}],
    'settings': [{'field': 'nav.buses', 'value': 'way too long!'}, {'field': 'nav.buses', 'value': '222 225G'}],
})
ok('each place takes the other side\'s buses, checked one by one', get_place(CHAT, 'home')['buses'] == ['5'] and get_place(CHAT, gym)['buses'] == ['21'], (get_place(CHAT, 'home')['buses'], get_place(CHAT, gym)['buses']))
ok('the preferred buses replaced, the bad value left out', get_preferred_buses(CHAT) == ['222', '225G'], get_preferred_buses(CHAT))
ok('…each counted once', saved.get('your places’ buses') == 1 and saved.get('your preferred buses') == 1, saved)
ok('the same again: nothing changed', sync_bot.merge(CHAT, {'arrange': [{'field': 'buses', 'value': buses_value(CHAT)}], 'settings': [{'field': 'nav.buses', 'value': '222 225G'}]}) == {})

# ---------- /sync: /nav's sort and the fare type ----------

from src.user_settings import get_fare_type, get_nav_sort, set_fare_type, set_nav_sort
set_nav_sort(CHAT, 'walk')
set_fare_type(CHAT, 'student')
out = sync_bot.own_favs(CHAT)
ok('/nav\'s sort and the fare type sent as the site\'s settings', {'field': 'nav.sort', 'value': 'walk'} in out['settings'] and {'field': 'nav.fare', 'value': 'student'} in out['settings'], out['settings'])
ok('the bot keeps them', 'setting:nav.sort' in sync_bot.KINDS and 'setting:nav.fare' in sync_bot.KINDS)
saved = sync_bot.merge(CHAT, {'settings': [{'field': 'nav.sort', 'value': 'sideways'}, {'field': 'nav.sort', 'value': 'changes'}, {'field': 'nav.fare', 'value': 'senior'}]})
ok('taken, the bad one left out', get_nav_sort(CHAT) == 'changes' and get_fare_type(CHAT) == 'senior' and saved.get('setting') == 2, (get_nav_sort(CHAT), get_fare_type(CHAT), saved))
set_nav_sort(CHAT, 'best')
set_fare_type(CHAT, 'adult')
out = sync_bot.own_favs(CHAT)
ok('as they start, not sent', not any(s['field'] in ('nav.sort', 'nav.fare') for s in out['settings']), out['settings'])

print('\nAll passed' if not fails else f'\n{fails} failed')
sys.exit(1 if fails else 0)
