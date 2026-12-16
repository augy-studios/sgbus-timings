# The Telegram bot's bus messages in Service Alerts (telegram-bot/src/service_alerts.py,
# service_alerts_view.py, handlers/servicealerts.py, db.py), as docs/alerts-buses-spec.md: LTA's
# train alerts also carry bus messages; the bot sorts them out, polls them as their own kind
# ('buses', all or off), and /sub has a Buses row.
#
#   python3 scripts/bot-alerts-buses-test.py
#
# With the bot's requirements installed. Its own throwaway database; Telegram and LTA faked.
import asyncio, os, sqlite3, sys, tempfile

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
DB = os.path.join(tempfile.mkdtemp(), 'bot.db')
os.environ.update(DB_PATH=DB, BOT_TOKEN='1:a', API_ID='1', API_HASH='x', LTA_ACCOUNT_KEY='x')

# An old database: a subscriber with the train alerts on, one with them off, from before 'buses'.
old = sqlite3.connect(DB)
old.executescript("""
CREATE TABLE service_alert_subs (chat_id INTEGER PRIMARY KEY, train_mode TEXT NOT NULL DEFAULT 'all',
  traffic_mode TEXT NOT NULL DEFAULT 'all', newsfeed_mode TEXT NOT NULL DEFAULT 'off',
  lifts_mode TEXT NOT NULL DEFAULT 'off', created_at INTEGER NOT NULL);
INSERT INTO service_alert_subs VALUES (11, 'all', 'off', 'off', 'off', 1), (12, 'disruptions', 'off', 'off', 'off', 1),
  (13, 'off', 'all', 'off', 'off', 1);
""")
old.commit(); old.close()

sys.path.insert(0, os.path.join(ROOT, 'telegram-bot'))
from src import service_alerts as sa
from src.service_alerts_view import format_alerts_now, format_alert_update, format_subscription, sub_mode_buttons
from src.handlers import servicealerts as handler

fails = 0
def ok(name, cond, extra=''):
    global fails
    print(('PASS ' if cond else 'FAIL ') + name + (f' :: {extra}' if extra and not cond else '')); fails += 0 if cond else 1

DIVERT = '16/12/2026 10:06-Bus services 170 and 170X have been diverted from Woodlands Road. 4 bus stops skipped: BS 46021, BS 46031.'
FREE = 'Free regular bus services are available between Bedok and Tanah Merah MRT stations.'
SKIP = 'Bus svc 961 will skip BS 12345 until further notice.'
TRAIN = '16/12/2026 09:00-NSL: Expect 10 minutes of additional travel time.'
def val(*contents, status=1):
    return {'Status': status, 'AffectedSegments': [], 'Message': [{'Content': c, 'CreatedDate': ''} for c in contents]}

# ---- 1. the classifier ----
ok('1. a diversion is a bus message', sa.is_bus_message(DIVERT))
ok('1. free bus services between MRT stations stay with the trains', not sa.is_bus_message(FREE))
ok('1. bus svc and a stop code', sa.is_bus_message(SKIP))
ok('1. a train message is not', not sa.is_bus_message(TRAIN))
ok('1. empty and None are not', not sa.is_bus_message('') and not sa.is_bus_message(None))
v = val(TRAIN, DIVERT, FREE)
ok('1. bus_messages picks the bus ones', [m['Content'] for m in sa.bus_messages(v)] == [DIVERT])
ok('1. rail_value takes them out and leaves the rest', [m['Content'] for m in sa.rail_value(v)['Message']] == [TRAIN, FREE] and len(v['Message']) == 3)

# ---- 2. the database ----
ok('2. an old row with trains on gets buses all', sa.get_modes(11)['buses'] == 'all' and sa.get_modes(12)['buses'] == 'all', sa.get_modes(11))
ok('2. an old row with trains off gets buses off', sa.get_modes(13)['buses'] == 'off', sa.get_modes(13))
sa.subscribe(21)
ok('2. a new subscriber has buses all', sa.get_modes(21)['buses'] == 'all')
sa.set_mode(21, 'buses', 'off')
ok('2. buses can be turned off', sa.get_modes(21)['buses'] == 'off')
try:
    sa.set_mode(21, 'buses', 'disruptions'); ok('2. disruptions is turned away for buses', False)
except ValueError:
    ok('2. disruptions is turned away for buses', True)
for kind in ('train', 'traffic'):
    sa.set_mode(21, kind, 'off')
ok('2. all five off unsubscribes', sa.get_modes(21) is None)
sa.set_mode(21, 'buses', 'all')
for kind in ('train', 'traffic'):
    sa.set_mode(21, kind, 'off')
ok('2. buses alone keep the subscription', sa.get_modes(21) is not None and sa.get_modes(21)['buses'] == 'all')

# ---- 3. the poll's diffs ----
first = val(TRAIN, DIVERT)
ok('3. the first look only notes', sa.diff_train(sa.rail_value(first)) is None and sa.diff_buses(sa.bus_messages(first)) == [])
ok('3. nothing changed: nothing', sa.diff_train(sa.rail_value(first)) is None and sa.diff_buses(sa.bus_messages(first)) == [])
both = val(TRAIN, DIVERT, SKIP)
ok('3. a bus-only change gives no train update', sa.diff_train(sa.rail_value(both)) is None)
new = sa.diff_buses(sa.bus_messages(both))
ok('3. only the new bus message', [m['Content'] for m in new] == [SKIP], new)
ok('3. then none again', sa.diff_buses(sa.bus_messages(both)) == [])
more = val(TRAIN, FREE, DIVERT, SKIP)
update = sa.diff_train(sa.rail_value(more))
ok('3. a train message change gives a train update without bus messages',
   update and [m['Content'] for m in update['value']['Message']] == [TRAIN, FREE], update)
ok('3. bus_for: all hears, off does not', sa.bus_for('all', new) == new and sa.bus_for('off', new) == [])

# ---- 4. /sub ----
modes = sa.get_modes(11)
rows = sub_mode_buttons(modes)
ok('4. /sub has five rows, Buses second', len(rows) == 5 and [b.text for b in rows[1]] == ['✅🚌 All', '🚌 Off'], [[b.text for b in r] for r in rows])
rows = sub_mode_buttons({**modes, 'buses': 'off'})
ok('4. Off ticked', [b.text for b in rows[1]] == ['🚌 All', '✅🚌 Off'])
text = format_subscription(modes)
ok('4. the text says it', '🚌 Buses: All' in text and 'every bus diversion and skipped stop' in text, text)
import json
from src.buttons import make_button
src = open(os.path.join(ROOT, 'telegram-bot/src/handlers/callbacks.py')).read()
ok('4. the callback names buses', '("buses",): "Bus alerts"' in src)
ok('4. buses is a kind the callback takes', 'buses' in sa.KINDS and sa.modes_for('buses') == ('all', 'off'))

# ---- 5. the view ----
now = format_alerts_now(val(TRAIN, DIVERT, FREE), [], None)['fallback']
ok('5. /alerts: Trains lack the bus message, Buses has it', now.index('Buses') > now.index('Trains') and now.count(DIVERT) == 1
   and now.index(DIVERT) > now.index('Buses') and FREE in now and now.index(FREE) < now.index('Buses'), now)
none = format_alerts_now(val(TRAIN), [], None)['fallback']
ok('5. /alerts: no bus messages', 'No bus diversions or skipped stops reported.' in none, none)
one = format_alert_update(None, [], None, [{'Content': DIVERT}])['fallback']
ok('5. one update: "Bus diversion"', 'Bus diversion' in one and DIVERT in one, one)
many = format_alert_update(None, [], None, [{'Content': f'Bus services {i} diverted'} for i in range(5)])['fallback']
ok('5. five: "5 bus updates", three then "And 2 more bus updates."', '5 bus updates' in many and 'diverted' in many and many.count('•') == 3 and 'And 2 more bus updates.' in many, many)
four = format_alert_update(None, [], None, [{'Content': f'Bus services {i} diverted'} for i in range(4)])['fallback']
ok('5. four: "And 1 more bus update."', 'And 1 more bus update.' in four, four)

# ---- 6. the broadcast ----
sent = {}
async def fake_send(client, chat_id, rich, *a, **k):
    sent[chat_id] = rich['fallback']
handler.send_rich_message = fake_send
handler._SEND_GAP_SECONDS = 0
sa.set_mode(11, 'buses', 'off')
asyncio.run(handler._broadcast(None, None, [], None, [{'Content': SKIP}]))
ok('6. buses all hears the new bus message, buses off does not', SKIP in sent.get(12, '') and 11 not in sent, sent)
ok('6. a train-only chat with buses off hears nothing of buses', 13 not in sent)
sent.clear()
asyncio.run(handler._broadcast(None, {'value': sa.rail_value(more), 'disruption': True}, [], None, [{'Content': SKIP}]))
ok('6. one message holds both, buses under their own heading', sent[12].index('Train service update') < sent[12].index('🚌 Bus diversion') and 11 in sent and 'Bus diversion' not in sent[11], sent)

print('All passed' if not fails else f'{fails} failed')
sys.exit(1 if fails else 0)
