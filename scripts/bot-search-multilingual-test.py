# The Telegram bot's stop and station search in other languages (telegram-bot/src/stations.py,
# bus_stops.py, handlers/search.py), as the site's (scripts/search-multilingual-test.mjs): a station
# is found by its Chinese or Tamil name, its pinyin or its Tamil in Latin letters, and so are the
# stops named after it ("Bedok Stn Exit B"), the user's Telegram language first, and its name shown
# in that language with the English beside it.
#
#   python3 scripts/bot-search-multilingual-test.py
#
# With the bot's requirements installed. Its own throwaway database; nothing is fetched.
import os, sys, tempfile

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
os.environ.update(DB_PATH=os.path.join(tempfile.mkdtemp(), 'bot.db'), BOT_TOKEN='1:a', API_ID='1', API_HASH='x', LTA_ACCOUNT_KEY='x')
sys.path.insert(0, os.path.join(ROOT, 'telegram-bot'))
if hasattr(sys.stdout, 'reconfigure'):
    sys.stdout.reconfigure(encoding='utf-8')
from src import stations as S
from src.bus_stops import search_bus_stops
from src.db import db

fails = 0
def ok(name, cond, extra=''):
    global fails
    print(('PASS ' if cond else 'FAIL ') + name + (f' :: {extra}' if extra and not cond else '')); fails += 0 if cond else 1

STOPS = [
    ('84009', 'Bedok Int', 'Bedok Central', 1.3240, 103.9300),
    ('84031', 'Bedok Stn Exit A', 'New Upp Changi Rd', 1.3200, 103.9300),
    ('84041', 'Bedok Stn Exit B', 'New Upp Changi Rd', 1.3201, 103.9301),
    ('84349', 'Opp Bedok Mall', 'Bedok North Ave 4', 1.3250, 103.9290),
    ('84111', 'Bedok North Stn', 'Bedok North St 3', 1.3350, 103.9180),
    ('75009', 'Tampines Int', 'Tampines Central', 1.3540, 103.9450),
    ('53001', 'Blk 1', 'Bishan St 11', 1.3500, 103.8480),
    ('53009', 'Bishan Int', 'Bishan Rd', 1.3510, 103.8490),
    ('53010', 'Opp Bishan Stn', 'Bishan Rd', 1.3512, 103.8492),
    ('28010', 'Opp Jurong East Stn', 'Jurong Gateway Rd', 1.3341, 103.7431),
    ('28001', 'Blk 2', 'Jurong East St 13', 1.3330, 103.7420),
    ('28009', 'Jurong East Int', 'Jurong Gateway Rd', 1.3340, 103.7430),
]
with db:
    db.executemany('INSERT INTO bus_stops (code, name, road, lat, lng) VALUES (?, ?, ?, ?, ?)', STOPS)

codes = lambda q, lang='en', limit=20: [s['code'] for s in search_bus_stops(q, limit, lang)]
first = lambda q, lang=None: S.match_stations(q, lang)[0]['station']['name']

ok('1. every station has a Chinese and a Tamil name, pinyin and Tamil in Latin letters',
   all(s.get('zh') and s.get('ta') and s.get('py') and s.get('tr') for s in S.STATIONS),
   ', '.join(s['name'] for s in S.STATIONS if not (s.get('zh') and s.get('ta'))))
ok('1. Botanic Gardens has its Malay name', next(s for s in S.STATIONS if s['name'] == 'Botanic Gardens').get('ms') == 'Kebun Bunga')

for q in ['勿洛', 'wuluo', 'wu luo', 'Wu-Luo', 'பிடோக்', 'pitok', 'pidok', 'bitok', 'bidok', 'bedok', 'EW5']:
    ok(f'2. {q} finds Bedok first', first(q) == 'Bedok', first(q))
ok('2. lü zhou finds Oasis', first('lü zhou') == 'Oasis' and first('lu zhou') == 'Oasis')
ok('2. a whole name before part of one (勿洛 before 勿洛北)', [h['station']['name'] for h in S.match_stations('勿洛')[:2]] == ['Bedok', 'Bedok North'])
ok('2. through zh, ta, en', S.match_stations('勿洛')[0]['via'] == {'zh'} and S.match_stations('pitok')[0]['via'] == {'ta'} and S.match_stations('bedok')[0]['via'] == {'en'})

NAMED = {'84009', '84031', '84041', '84111'}
for q in ['勿洛', 'wuluo', 'wu luo', 'பிடோக்', 'pitok', 'bitok']:
    found = search_bus_stops(q, 20, 'en')
    ok(f'3. {q}: the stops named after Bedok and Bedok North stations, and no others', {s['code'] for s in found} == NAMED, str(codes(q)))
    ok(f'3. {q}: each has its station', all('via' in s for s in found))
ok('3. English still finds its stops, with no station', '84349' in codes('bedok') and all('via' not in s for s in search_bus_stops('bedok', 20, 'en')))

bedok = next(s for s in S.STATIONS if s['name'] == 'Bedok')
named = [{'code': str(i), 'name': n} for i, n in enumerate(['Bedok Stn Exit B', 'Bedok Int', 'Bedok Interchange', 'Aft Bedok Ter', 'BEDOK MRT', 'Bedok North Stn', 'Opp Bedok Mall', 'Bedoks Stn'])]
ok('4. named after Bedok: Stn, Int, Interchange, Ter, MRT at a word boundary; not another station, not a Mall',
   S.stops_named(bedok, named) == ['0', '1', '2', '3', '4'], str(S.stops_named(bedok, named)))

# Ranking, in each language. "bishan" is Bishan in English, in pinyin (bi shan) and in Tamil letters
# (pisan). The search lists a name starting with it first, then "Blk 1" (on Bishan St 11) and "Opp
# Bishan Stn" by name; the stops named after the station come first in Chinese and in Tamil.
for lang, want in [('en', ['53009', '53001', '53010']), ('ms', ['53009', '53001', '53010']), ('zh-hans', ['53009', '53010', '53001']), ('ta', ['53009', '53010', '53001'])]:
    ok(f'5. bishan in {lang}', codes('bishan', lang) == want, str(codes('bishan', lang)))
ok('5. jurong in zh-hans: no Chinese match, the order stands', codes('jurong', 'zh-hans') == ['28009', '28001', '28010'], str(codes('jurong', 'zh-hans')))
ok('5. jurong in ta: through the Tamil name first', codes('jurong', 'ta') == ['28009', '28010', '28001'], str(codes('jurong', 'ta')))
ok('5. in_lang', S.in_lang({'zh'}, 'zh-hans') and S.in_lang({'zh'}, 'zh-sg') and not S.in_lang({'zh'}, 'en') and S.in_lang({'ms'}, 'ms') and S.in_lang({'en'}, 'ms') and not S.in_lang({'ms'}, 'en'))

ok('6. pinyin and Tamil in Latin letters only count when nothing was found by name, or in their language',
   S.named_stations(S.match_stations('wuluo', 'en'), 'en', 0) and not S.named_stations(S.match_stations('wuluo', 'en'), 'en', 3)
   and S.named_stations(S.match_stations('wuluo', 'zh-hans'), 'zh-hans', 3) and S.named_stations(S.match_stations('勿洛', 'en'), 'en', 3))
ok('6. tampines: its own stops, no station named', codes('tampines') == ['75009'] and 'via' not in search_bus_stops('tampines', 20, 'en')[0])

ok('7. the name to show: Chinese', S.display_name(bedok, 'zh-hans') == {'name': '勿洛', 'lang': 'zh', 'other': 'Bedok'}, str(S.display_name(bedok, 'zh-hans')))
ok('7. Tamil', S.display_name(bedok, 'ta')['lang'] == 'ta' and S.display_name(bedok, 'ta')['other'] == 'Bedok')
ok('7. English and Malay: the English name alone', S.display_name(bedok, 'en')['lang'] == '' and S.display_name(bedok, 'ms')['lang'] == '')
ok('7. a heading: 勿洛 / Bedok MRT station', S.station_label_in(bedok, 'zh-hans') == '勿洛 / Bedok MRT station' and S.station_label_in(bedok, 'en') == 'Bedok MRT station', S.station_label_in(bedok, 'zh-hans'))

print(f'{fails} FAILED' if fails else 'All passed')
sys.exit(1 if fails else 0)
