# The Telegram bot's Station lifts notifications (telegram-bot/src/service_alerts.py,
# handlers/servicealerts.py, navs.py), as the site's (main-site/api/_push/alerts.js): /sub has a
# Station lifts row (Every lift, My navs' stations, Off); a favourite nav keeps its best way's
# stations when it's planned; the minute's poll finds each lift gone out of service or back, and
# each chat hears it by its choice.
#
#   python3 scripts/bot-lift-alerts-test.py
#
# With the bot's requirements installed. Its own throwaway database; Telegram and the site faked.
import asyncio, os, sys, tempfile

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
os.environ.update(DB_PATH=os.path.join(tempfile.mkdtemp(), 'bot.db'), BOT_TOKEN='1:a', API_ID='1', API_HASH='x', LTA_ACCOUNT_KEY='x')
sys.path.insert(0, os.path.join(ROOT, 'telegram-bot'))
from src import navs, service_alerts as sa
from src.service_alerts_view import format_subscription, sub_mode_buttons, format_alert_update
from src.handlers import servicealerts as handler

fails = 0
def ok(name, cond, extra=''):
    global fails
    print(('PASS ' if cond else 'FAIL ') + name + (f' :: {extra}' if extra and not cond else '')); fails += 0 if cond else 1

EVERY, MINE = 101, 102
BOON = {'codes': ['NE9'], 'station': 'Boon Keng', 'id': 'B2L01', 'desc': 'Platform – concourse'}
MAC = {'codes': ['DT26'], 'station': 'MacPherson', 'id': '', 'desc': 'Exit A street level – concourse'}

# ---- the choice ----
sa.subscribe(EVERY)
ok('1. a new subscriber has station lifts off', sa.get_modes(EVERY)['lifts'] == 'off')
sa.set_mode(EVERY, 'lifts', 'all')
for kind in ('train', 'buses', 'traffic'):
    sa.set_mode(EVERY, kind, 'off')
ok('1. lifts on their own keep the subscription', sa.get_modes(EVERY) == {'train': 'off', 'buses': 'off', 'traffic': 'off', 'newsfeed': 'off', 'lifts': 'all'}, sa.get_modes(EVERY))
try:
    sa.set_mode(EVERY, 'lifts', 'disruptions')
    ok('1. a choice lifts haven\'t got is turned away', False)
except ValueError:
    ok('1. a choice lifts haven\'t got is turned away', True)
text = format_subscription(sa.get_modes(EVERY))
ok('1. /sub says it', '🛗 Station lifts: Every lift' in text and 'every station lift going out of service or working again' in text, text)
rows = sub_mode_buttons(sa.get_modes(EVERY))
ok('1. /sub has a fifth row, Every lift ticked', len(rows) == 5 and rows[4][0].text == '✅🛗 Every lift' and rows[4][1].text == '🛗 My navs', [b.text for b in rows[4]])

# ---- a favourite nav's stations ----
for kind in ('train', 'buses', 'traffic'):
    sa.set_mode(MINE, kind, 'off')
sa.set_mode(MINE, 'lifts', 'mine')
a, b = {'label': 'MacPherson', 'lat': 1.32667, 'lng': 103.89}, {'label': 'Esplanade', 'lat': 1.29345, 'lng': 103.85546}
way = {'minutes': 27, 'legs': [{'mode': 'walk'}, {'mode': 'train', 'route': 'CC', 'from': {'code': 'CC10/DT26'}, 'to': {'code': 'CC5'}},
                               {'mode': 'train', 'route': 'CC', 'from': {'code': 'CC5'}, 'to': {'code': 'CC3'}}]}
navs.note_nav_stations(MINE, a, b, None, [way])
ok('2. not a favourite: nothing kept', navs.lift_stations(MINE) == [])
navs.toggle_favourite_nav(MINE, a, b)
navs.note_nav_stations(MINE, a, b, None, [{'walkOnly': True, 'legs': []}, way])
ok('2. a favourite nav keeps its best way\'s stations, codes only', navs.lift_stations(MINE) == ['CC10', 'DT26', 'CC5', 'CC3'], navs.lift_stations(MINE))

# ---- what changed ----
ok('3. the first poll only notes the lifts out', sa.diff_lifts([BOON]) == {'out': [], 'back': []})
ok('3. nothing changed: nothing', sa.diff_lifts([BOON]) == {'out': [], 'back': []})
change = sa.diff_lifts([MAC])
ok('3. one out of service, one back', change == {'out': [MAC], 'back': [BOON]}, change)
ok('3. My navs\' stations hears only its own', sa.lifts_for('mine', change, ['DT26']) == {'out': [MAC], 'back': []})
ok('3. off hears none', sa.lifts_for('off', change, []) == {'out': [], 'back': []})
msg = format_alert_update(None, [], change)['fallback']
ok('3. what it says', 'Station lifts' in msg and 'Lift out of service at MacPherson: Exit A street level – concourse.' in msg
   and 'Lift working again at Boon Keng: Platform – concourse (lift B2L01).' in msg, msg)

# ---- the broadcast ----
sent = {}
async def fake_send(client, chat_id, rich, *a, **k):
    sent[chat_id] = rich['fallback']
handler.send_rich_message = fake_send
handler._SEND_GAP_SECONDS = 0
asyncio.run(handler._broadcast(None, None, [], change))
ok('4. Every lift hears both', 'MacPherson' in sent.get(EVERY, '') and 'Boon Keng' in sent.get(EVERY, ''), sent)
ok('4. My navs\' stations hears MacPherson only', 'MacPherson' in sent.get(MINE, '') and 'Boon Keng' not in sent.get(MINE, ''), sent)
navs.toggle_favourite_nav(MINE, a, b)
sent.clear()
asyncio.run(handler._broadcast(None, None, [], change))
ok('4. its nav unstarred, its stations go with it', MINE not in sent and navs.lift_stations(MINE) == [], sent)

print('All passed' if not fails else f'{fails} failed')
sys.exit(1 if fails else 0)
