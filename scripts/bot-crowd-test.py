# The Telegram bot's crowd levels and lifts out of service (telegram-bot/src/crowd.py, lifts.py), as
# the web app's js/crowd.js and js/lifts.js have them. Crowds: a station's train times start with each line's crowd now and when today's forecast has it
# busiest, a reading too old isn't now, and Navigate's train rides say the crowd where they're
# boarded, and why a change to the Circle Line's Dhoby Ghaut shuttle is where it is. Lifts: /alerts
# lists every station's, a station's train times its own, and Navigate's train rides warn where
# they're boarded or left, a change said once.
#
#   python3 scripts/bot-crowd-test.py
#
# With the bot's requirements installed. Its own throwaway database; nothing is fetched.
import os, sys, tempfile, time

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
os.environ.update(DB_PATH=os.path.join(tempfile.mkdtemp(), 'bot.db'), BOT_TOKEN='1:a', API_ID='1', API_HASH='x', LTA_ACCOUNT_KEY='x')
sys.path.insert(0, os.path.join(ROOT, 'telegram-bot'))
from src import crowd, lifts as lift_list, trains
from src.service_alerts_view import format_alerts_now
from src.nav_view import build_nav_option
from src.when import parse_typed

fails = 0
def ok(name, cond, extra=''):
    global fails
    print(('PASS ' if cond else 'FAIL ') + name + (f' :: {extra}' if extra and not cond else '')); fails += 0 if cond else 1

NOW_MS = time.time() * 1000
now = {'at': NOW_MS - 5 * 60000, 'stations': {'CC10': 'l', 'DT26': 'm', 'CC5': 'l'}}
forecast = {'CC10': 'l' * 16 + 'hh' + 'l' * 18 + 'hh' + 'l' * 10, 'DT26': 'l' * 48}

lines = crowd.station_lines(['CC10', 'DT26'], now, forecast)
ok('1. each line\'s crowd now, and when today\'s forecast has it busiest', lines[1] == 'CC10 🟢 Low now · busiest today around 08:00 and 18:00' and lines[2] == 'DT26 🟡 Moderate now · not crowded at any time today', lines)
ok('1. with LTA\'s time', lines[0] == 'How crowded' and lines[-1].startswith("LTA's crowd levels at ") and lines[-1].endswith('read every 10 minutes.'), lines)
ok('1. nothing to say: no lines', crowd.station_lines(['NS1'], now, {}) == [])
outram = {'at': NOW_MS, 'stations': {'EW16': 'l', 'NE3': 'l', 'TE17': 'l'}}
same = 'l' * 48
ol = crowd.station_lines(['EW16', 'NE3', 'TE17'], outram, {'EW16': same, 'NE3': same, 'TE17': same})
ok('1. an interchange whose lines match: one line for them all', ol[1:-1] == ['EW16, NE3, TE17 🟢 Low now · not crowded at any time today'], ol)
outram['stations']['NE3'] = 'h'
ol = crowd.station_lines(['EW16', 'NE3', 'TE17'], outram, {'EW16': same, 'NE3': same, 'TE17': same})
ok('1. one that differs gets its own', ol[1:-1] == ['EW16, TE17 🟢 Low now · not crowded at any time today', 'NE3 🔴 High now · not crowded at any time today'], ol)
ok('2. a reading too old isn\'t now', crowd.fresh({'at': NOW_MS - 25 * 60000, 'stations': {'CC10': 'l'}}, NOW_MS) is None and crowd.fresh(now, NOW_MS) is now)
no_now = crowd.station_lines(['CC10'], None, forecast)
ok('2. with no levels now, the forecast still', no_now[1] == 'CC10: no reading now · busiest today around 08:00 and 18:00' and 'forecast' in no_now[-1], no_now)
ok('3. each code\'s line, LRTs and their hubs too', [crowd.line_of(c) for c in ['CC6', 'STC', 'PW7', 'TE22A', 'XX1']] == ['CCL', 'SLRT', 'PLRT', 'TEL', None])

data = {'day': '2026-11-29', 'start': NOW_MS - 3600000, 'now': 3600, 'live': False, 'platforms': []}
text = trains.trains_text(data, 'MacPherson', NOW_MS, crowd=lines)['fallback']
ok('4. the station\'s train times start with its crowd', text.split('\n')[:3] == ['Trains at MacPherson', '', 'How crowded'] and 'CC10 🟢 Low now' in text, text)

legs = [
    {'mode': 'walk', 'metres': 50, 'minutes': 1, 'to': {'kind': 'station', 'code': 'CC10/DT26', 'name': 'MacPherson'}},
    {'mode': 'train', 'route': 'CC', 'name': 'Circle Line', 'towards': 'Paya Lebar', 'stops': 5, 'minutes': 11, 'board': 4, 'wait': 3,
     'from': {'kind': 'station', 'code': 'CC10/DT26', 'name': 'MacPherson'}, 'to': {'kind': 'station', 'code': 'CC5', 'name': 'Nicoll Highway'}},
    {'mode': 'train', 'route': 'CC', 'name': 'Circle Line (Dhoby Ghaut shuttle)', 'dhobyShuttle': True, 'towards': 'Dhoby Ghaut', 'stops': 2, 'minutes': 3, 'board': 18, 'wait': 3,
     'from': {'kind': 'station', 'code': 'CC5', 'name': 'Nicoll Highway'}, 'to': {'kind': 'station', 'code': 'CC3', 'name': 'Esplanade'}},
    {'mode': 'walk', 'metres': 40, 'minutes': 1, 'from': {'kind': 'station', 'code': 'CC3', 'name': 'Esplanade'}, 'to': {'kind': 'place'}},
]
option = {'minutes': 27, 'mix': 'TT', 'routes': ['CC', 'CC'], 'legs': legs}
start, end = {'label': 'MacPherson', 'lat': 1.3267, 'lng': 103.89}, {'label': 'Esplanade', 'lat': 1.2934, 'lng': 103.8555}
nav = build_nav_option(start, end, option, {}, None, crowd=now)[0]['fallback']
ok('5. Navigate: the crowd where each train ride\'s boarded', '👥 Crowd at MacPherson now: 🟢 Low' in nav and '👥 Crowd at Nicoll Highway now: 🟢 Low' in nav, nav)
ok('5. and why the shuttle\'s changed to there', 'Change to the Dhoby Ghaut shuttle at Nicoll Highway: the least crowded of Stadium, Nicoll Highway and Promenade now.' in nav, nav)
later = build_nav_option(start, end, option, {}, parse_typed('tmr 8am', 'leave'), crowd=now)[0]['fallback']
ok('5. setting off later: no crowd now', '👥' not in later, later)

LIFTS = [
    {'codes': ['DT26'], 'station': 'MacPherson', 'id': 'B2L01', 'desc': 'Exit A street level – concourse'},
    {'codes': ['CC5'], 'station': 'Nicoll Highway', 'id': '', 'desc': 'Platform – concourse'},
]
st = lift_list.station_lines(LIFTS, ['CC10', 'DT26'])
ok('6. a station\'s lifts out of service', st == ['🛗 1 lift out of service', '• Exit A street level – concourse (lift B2L01)'], st)
ok('6. none at a station without: nothing', lift_list.station_lines(LIFTS, 'NS1') == [])
text = trains.trains_text(data, 'MacPherson', NOW_MS, crowd=lines, lifts=st)['fallback']
ok('6. with its train times, after its crowd', text.index('🛗 1 lift out of service') > text.index('How crowded'), text)
nav = build_nav_option(start, end, option, {}, None, crowd=now, lifts=LIFTS)[0]['fallback']
ok('7. Navigate warns where it\'s boarded and changed at, the change once',
   nav.count('🛗 Lift out of service at MacPherson: Exit A street level – concourse (lift B2L01).') == 1 and nav.count('🛗 Lift out of service at Nicoll Highway: Platform – concourse.') == 1, nav)
alerts = format_alerts_now({'Status': 1, 'AffectedSegments': [], 'Message': []}, [], None, LIFTS)['fallback']
ok('8. /alerts: Station lifts, between trains and roads, with each',
   alerts.index('Station lifts') < alerts.index('Roads') and '2 lifts out of service:' in alerts and 'Nicoll Highway CC5: Platform – concourse' in alerts, alerts)
ok('8. LTA down: says so', "Couldn't reach LTA for lift maintenance" in format_alerts_now(None, [], None, None)['fallback'])
ok('8. a caller that doesn\'t ask: no section', 'Station lifts' not in format_alerts_now(None, [], None)['fallback'])

print('all passed' if not fails else f'{fails} failed')
sys.exit(1 if fails else 0)
