# The Telegram bot's button for a bus's route on the map (telegram-bot/src/bus_route_view.py;
# docs/explorer-bus-route-spec.md): the site's /#busmap/<bus>/<direction>, for the direction
# showing, and an address the site's own script.js opens.
#
#   python3 scripts/bot-route-map-test.py
#
# With the bot's requirements installed. Its database is a throwaway one. Nothing is fetched.
import os, re, sys, tempfile

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
os.environ.update(DB_PATH=os.path.join(tempfile.mkdtemp(), 'bot.db'), BOT_TOKEN='1:a', API_ID='1', API_HASH='x', LTA_ACCOUNT_KEY='x',
                  WEBAPP_URL='https://site.example/')
sys.path.insert(0, os.path.join(ROOT, 'telegram-bot'))
from src.bus_route_view import build_bus_stops_view
from src.db import db

fails = 0
def ok(name, cond, extra=''):
    global fails
    print(('PASS ' if cond else 'FAIL ') + name + (f' :: {extra}' if extra and not cond else '')); fails += 0 if cond else 1

STOPS = [f'{n:05d}' for n in range(10001, 10021)]
with db:
    db.executemany('INSERT INTO bus_stops (code, name, road, lat, lng) VALUES (?, ?, ?, 1.3, 103.8)', [(c, f'Stop {c}', 'A Rd') for c in STOPS])
    run = lambda no, direction, codes: db.executemany('INSERT INTO bus_routes (service_no, direction, stop_sequence, stop_code) VALUES (?, ?, ?, ?)',
                                                      [(no, direction, i + 1, c) for i, c in enumerate(codes)])
    run('14', 1, STOPS)
    run('14', 2, STOPS[::-1])
    run('10e', 1, STOPS[:4])  # one way, and written with a small letter
    run('9', 2, STOPS[:4])    # one way, and LTA numbers it 2

# A button's own kind, which newer Telethons keep inside it.
url_of = lambda b: getattr(getattr(b, 'type', b), 'url', None)
def maps(no, page=0, reverse=False):
    _, rows, _ = build_bus_stops_view(1, no, page, reverse)
    return [(b.text, url_of(b)) for row in rows for b in row if url_of(b)]

ok('the way out', maps('14') == [("🗺 14's route on the map", 'https://site.example/#busmap/14/1')], maps('14'))
ok('the way back once swapped', [u for _, u in maps('14', 0, True)] == ['https://site.example/#busmap/14/2'], maps('14', 0, True))
ok('on every page', maps('14', 1) == maps('14'), maps('14', 1))
ok('a bus with one way, spelled as LTA has it', [u for _, u in maps('10e')] == ['https://site.example/#busmap/10e/1'], maps('10e'))
ok('the number LTA gives its one way', [u for _, u in maps('9')] == ['https://site.example/#busmap/9/2'], maps('9'))
ok('none for a bus with no route', maps('999') == [], maps('999'))

from src.bus_services import spelled_service
with db:
    db.executemany('INSERT INTO bus_services (service_no, operator) VALUES (?, ?)', [('10e', 'SBST'), ('14', 'SBST')])
ok('a bus is found however it is typed: 10e, 10E, 14', [spelled_service(t) for t in ('10e', '10E', ' 14 ', '10', 'zoo')] == ['10e', '10e', '14', None, None])

script = open(os.path.join(ROOT, 'main-site', 'script.js'), encoding='utf-8').read()
found = re.search(r'hash\.match\(/(\^busmap.+?\$)/\)', script)
links = [u for no in ('14', '10e', '9') for _, u in maps(no)]
ok('the site opens each of them', bool(found) and len(links) == 3 and all(re.match(found[1].replace('\\/', '/'), u.split('#')[1]) for u in links), links)

print('\nall passed' if not fails else f'\n{fails} failed')
sys.exit(1 if fails else 0)
