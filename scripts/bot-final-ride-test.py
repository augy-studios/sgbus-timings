# The bot's rides (telegram-bot/src/rides.py) on a trip's last ride, as the site's
# scripts/trip-final-ride-test.cjs has it (bug report 2VEY: the end fired early, and the last ride
# was marked false): a fix at the stop (atEnd) is what a trip waits for (hold_end), and a ride seen
# aboard and along it that the trip ended on is kept all the same (judge's `arrived`).
#
#   python3 scripts/bot-final-ride-test.py
#
# With the bot's requirements installed. No database is written.
import os, sys, tempfile

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
os.environ.update(DB_PATH=os.path.join(tempfile.mkdtemp(), 'bot.db'), BOT_TOKEN='123:abc', API_ID='1', API_HASH='x',
                  LTA_ACCOUNT_KEY='x', BOT_API_TOKEN='x', WEBAPP_URL='https://sgbus.test/', NAV_API_URL='https://sgbus.test/')
sys.path.insert(0, os.path.join(ROOT, 'telegram-bot'))
from src import rides

fails = 0
def ok(name, cond, extra=''):
    global fails
    print(('PASS ' if cond else 'FAIL ') + name + (f' :: {extra}' if extra and not cond else '')); fails += 0 if cond else 1

pts = [[1.30 + i * 0.0063, 103.85] for i in range(6)]
leg = {'kind': 'bus', 'label': 'Bus 56', 'service': '56', 'points': pts, 'minutes': 15, 'wait': 0}
MIN = 60000
T0 = 1_800_000_000_000

def ride_to(k):
    seen = []
    rides.see(seen, [leg], 0, pts[0], 20, T0)
    for i in range(1, k + 1):
        rides.see(seen, [leg], 0, pts[i], 20, T0 + i * 3 * MIN)
    return seen

seen = ride_to(4)
s = seen[0]
ok('aboard and along, not yet at the stop: held', rides.hold_end(leg, s, 13 * MIN))
rides.see(seen, [leg], 0, [pts[5][0] - 0.0016, pts[5][1]], 20, T0 + 14 * MIN)
ok('180 m short of the last stop: still held', rides.hold_end(leg, s, 14 * MIN) and not s.get('atEnd'))
ok('(but within the 300 m the ride counts its end by)', s['endAt'] is not None)
rides.see(seen, [leg], 0, pts[5], 20, T0 + 15 * MIN)
ok('at the stop: not held', not rides.hold_end(leg, s, 15 * MIN) and s.get('atEnd'))
ok('overdue: not held', not rides.hold_end(leg, ride_to(4)[0], 60 * MIN))
ok('never seen boarding: not held', not rides.hold_end(leg, {'startAt': None}, 10 * MIN))

# Ended early on the clock, never seen at the end: counted with `arrived`, not without.
early = ride_to(4)
ok('ended by hand, never seen at the end: false', rides.judge(early, [leg], 0) is False)
early = ride_to(4)
early[0]['startAt'] = int(__import__('time').time() * 1000) - 15 * MIN
ok('ran to its end, seen aboard and along it: real', rides.judge(early, [leg], 0, arrived=True) is True, str(early[0]))
none = [None]
ok('ran to its end, never seen: false', rides.judge(none, [leg], 0, arrived=True) is False)

print('\nall passed' if not fails else f'\n{fails} FAILED')
sys.exit(1 if fails else 0)
