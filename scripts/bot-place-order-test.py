# The Telegram bot keeping your places' icons and order from the apps (telegram-bot/src/
# saved_places.py, sync_bot.py): a place's icon comes in with it, the order and icons come in as
# js/sync.js's "arrange" item and replace the bot's, and both go back out in the web app's shapes.
#
#   python3 scripts/bot-place-order-test.py
#
# With the bot's requirements installed. The database is a throwaway one.
import json, os, sys, tempfile

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
TMP = tempfile.mkdtemp()
os.environ.update(DB_PATH=os.path.join(TMP, 'bot.db'), BOT_TOKEN='123:abc', API_ID='1', API_HASH='x',
                  LTA_ACCOUNT_KEY='x', BOT_API_TOKEN='bot-secret', WEBAPP_URL='https://sgbus.test/', NAV_API_URL='https://sgbus.test/')
sys.path.insert(0, os.path.join(ROOT, 'telegram-bot'))

from src import saved_places, sync_bot

fails = 0
def ok(name, cond, extra=''):
    global fails
    print(('PASS ' if cond else 'FAIL ') + name + (f' :: {extra}' if extra and not cond else '')); fails += 0 if cond else 1

CHAT = 4242
gym = {'key': 'place', 'name': 'Gym', 'label': 'Gym Road', 'lat': 1.30001, 'lng': 103.80001, 'icon': 'dumbbell'}
mum = {'key': 'place', 'name': 'Mum', 'label': 'Blk 1', 'lat': 1.31002, 'lng': 103.81002}
food = {'key': 'place', 'name': 'Food', 'label': 'Hawker', 'lat': 1.32003, 'lng': 103.82003, 'icon': 'utensils'}
home = {'key': 'home', 'name': '', 'label': 'Home', 'lat': 1.33, 'lng': 103.83, 'icon': 'castle'}

saved = sync_bot.merge(CHAT, {'places': [gym, mum, food, home]})
ok('four places saved', saved.get('place') == 4, saved)
places = saved_places.list_places(CHAT)
ok('Home first', places[0]['kind'] == 'home')
ok('Home keeps no app icon', 'app_icon' not in places[0])
ok('a place keeps the icon it came with', next(p for p in places if p['name'] == 'Gym').get('app_icon') == 'dumbbell')
ok('one sent without has none', 'app_icon' not in next(p for p in places if p['name'] == 'Mum'))

out = sync_bot.own_favs(CHAT)
sent = {p['label']: p for p in out['places']}
ok('icons go back out', sent['Hawker'].get('icon') == 'utensils' and 'icon' not in sent['Blk 1'])
arr = out['arrange'][0]
ok('the arrangement goes out as the web app makes it', arr['field'] == 'places'
   and json.loads(arr['value']) == [['1.30001,103.80001', 'dumbbell'], ['1.31002,103.81002', ''], ['1.32003,103.82003', 'utensils']], arr)

# The apps' order and icons: Food, Gym, Mum; Gym's icon taken off, Mum given one.
value = json.dumps([['1.32003,103.82003', 'utensils'], ['1.30001,103.80001', ''], ['1.31002,103.81002', 'heart']])
saved = sync_bot.merge(CHAT, {'arrange': [{'field': 'places', 'value': value}]})
ok('taking the order says so', saved.get('your places’ order and icons') == 1, saved)
own = [p for p in saved_places.list_places(CHAT) if p['kind'].startswith('p:')]
ok('listed in the apps\' order', [p['name'] for p in own] == ['Food', 'Gym', 'Mum'], [p['name'] for p in own])
ok('every icon replaced', [p.get('app_icon') for p in own] == ['utensils', None, 'heart'], [p.get('app_icon') for p in own])
ok('Home stays first', saved_places.list_places(CHAT)[0]['kind'] == 'home')

saved = sync_bot.merge(CHAT, {'arrange': [{'field': 'places', 'value': value}]})
ok('the same again changes nothing', not saved, saved)

# A place saved after keeps its place at the end, and junk is turned away.
sync_bot.merge(CHAT, {'places': [{'key': 'place', 'name': 'New', 'label': 'New', 'lat': 1.34, 'lng': 103.84}]})
own = [p for p in saved_places.list_places(CHAT) if p['kind'].startswith('p:')]
ok('a new place goes after the ordered ones', own[-1]['name'] == 'New')
ok('junk arrangements are left', not sync_bot.merge(CHAT, {'arrange': [{'field': 'places', 'value': 'nope'}, {'field': 'places', 'value': '[["x","<b>"]]'}]}))
bad = json.dumps([['1.30001,103.80001', '<script>']])
sync_bot.merge(CHAT, {'arrange': [{'field': 'places', 'value': bad}]})
ok('an icon name with markup is dropped', next(p for p in saved_places.list_places(CHAT) if p['name'] == 'Gym').get('app_icon') is None)
ok('the bot says it keeps the order', 'arrange:places' in sync_bot.KINDS)

print(f'\n{"all passed" if not fails else f"{fails} failed"}')
sys.exit(1 if fails else 0)
