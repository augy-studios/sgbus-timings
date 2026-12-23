# The Telegram bot's search that forgives typos (docs/search-typos-spec.md), as the site's
# (scripts/search-typos-test.mjs, whose cases 1 and 2 are the same): Chinese by its sound
# (telegram-bot/src/stations.py), English and Malay by their spelling (src/spelling.py), then each
# place the bot takes a search: a message, a routine's stop, a route's, inline mode, and the places
# /nav gets from the site. A guess is listed under a line saying so, never picked, and small talk
# ("good morning") is never taken for a stop.
#
#   python3 scripts/bot-search-typos-test.py
#
# With the bot's requirements installed. Its own throwaway database; nothing is fetched.
import asyncio, os, sys, tempfile
from types import SimpleNamespace

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
os.environ.update(DB_PATH=os.path.join(tempfile.mkdtemp(), 'bot.db'), BOT_TOKEN='1:a', API_ID='1', API_HASH='x',
                  LTA_ACCOUNT_KEY='x', NAV_API_URL='https://sgbus.test/', WEBAPP_URL='https://sgbus.test/')
sys.path.insert(0, os.path.join(ROOT, 'telegram-bot'))
if hasattr(sys.stdout, 'reconfigure'):
    sys.stdout.reconfigure(encoding='utf-8')
from telethon import events
from src import bus_stops as B, calendar_events, nav_api, spelling, stations as S
from src.db import db
from src.flows import clear_flow, set_flow
from src.handlers import addroutine, inline, nav, newroute, places, search, settings
from src.navs import start_nav_draft
from src.route_drafts import start_route_draft
from src.routine_drafts import get_draft, start_draft

fails = 0
def ok(name, cond, extra=''):
    global fails
    print(('PASS ' if cond else 'FAIL ') + name + (f' :: {extra}' if extra and not cond else '')); fails += 0 if cond else 1

STOPS = [
    ('84009', 'Bedok Int', 'Bedok Nth Dr', 1.3240, 103.9300), ('84031', 'Bedok Stn Exit A', 'New Upp Changi Rd', 1.3200, 103.9300),
    ('84501', 'Blk 109', 'Bedok Nth Rd', 1.3310, 103.9360), ('75009', 'Tampines Int', 'Tampines Ctrl 1', 1.3540, 103.9450),
    ('76051', 'Blk 897', 'Tampines St 81', 1.3490, 103.9330), ('28009', 'Jurong East Int', 'Jurong Gateway Rd', 1.3340, 103.7430),
    ('54009', 'Ang Mo Kio Int', 'Ang Mo Kio Ave 8', 1.3690, 103.8480), ('46009', 'Woodlands Int', 'Woodlands Sq', 1.4370, 103.7860),
    ('43009', 'Bt Batok Int', 'Bt Batok Ctrl', 1.3490, 103.7500), ('08057', 'Dhoby Ghaut Stn Exit B', 'Penang Rd', 1.2990, 103.8450),
    ('09047', 'Orchard Stn/Lucky Plaza', 'Orchard Rd', 1.3040, 103.8330), ('11401', 'Holland Village', 'Holland Rd', 1.3110, 103.7960),
]
def add_stops(stops):
    with db:
        db.executemany('INSERT INTO bus_stops (code, name, road, lat, lng) VALUES (?, ?, ?, ?, ?)', stops)
add_stops(STOPS)

# 1. Chinese by its sound.
def heard(q):
    h = S.match_stations(q, 'zh-hans')
    return f"{h[0]['station']['name'] if h else ''}:{S.fixed_name(h)}"
for typed, name, fixed in [
    ('欲狼', 'Jurong East', '裕廊'), ('欲狼地铁站', 'Jurong East', '裕廊'), ('玉郎東', 'Jurong East', '裕廊东'), ('红毛桥', 'Ang Mo Kio', '宏茂桥'),
    ('今文泰', 'Clementi', '金文泰'), ('無落', 'Bedok', '勿洛'), ('中巴鲁', 'Tiong Bahru', '中峇鲁'), ('张宜机场', 'Changi Airport', '樟宜机场'),
]:
    ok(f'1. {typed} finds {name}, as {fixed}', heard(typed) == f'{name}:{fixed}', heard(typed))
ok('1. sounds alike count when nothing sounds the same: 山巴旺 (shan) finds 三巴旺 (san)', heard('山巴旺') == 'Sembawang:三巴旺', heard('山巴旺'))
ok('1. the right characters aren’t called wrong, with 站 after them or not', heard('裕廊') == 'Jurong East:' and heard('裕廊站') == 'Jurong East:', heard('裕廊站'))
ok('1. one character, or a place that’s no station, finds nothing', not S.match_stations('椰', 'zh-hans') and not S.match_stations('万里长城', 'zh-hans'))
ok('1. every station is found by its own name and by the pinyin table',
   all(len(s['zh']) == len(s['py'].split(' ')) and all(c in S.SAY.get(p, '') for c, p in zip(s['zh'], s['py'].split(' '))) for s in S.STATIONS))
read = lambda f: open(os.path.join(ROOT, f), 'rb').read()
ok('1. the site has the same file', read('main-site/data/rail-stations.json') == read('telegram-bot/src/rail_stations.json'))

# 2. English and Malay by their spelling.
words = B._vocab()
fix = lambda q: spelling.fix(q, words, lambda t: bool(S.find_station(t)) or bool(B.search_bus_stops(t, 1)))
for typed, fixed in [
    ('bedko', 'Bedok'), ('tampnies', 'Tampines'), ('tampenis st 81', 'Tampines St 81'), ('blk 109 bedko', 'Blk 109 Bedok'), ('bedko mrt', 'Bedok MRT'),
    ('angmokio', 'Ang Mo Kio'), ('ang mo koi', 'Ang Mo Kio'), ('dhobi gaut', 'Dhoby Ghaut'), ('wood lands', 'Woodlands'), ('bedokint', 'Bedok Int'),
    ('bukti batok', 'Bukit Batok'), ('orchad rd', 'Orchard Rd'), ('jurnog', 'Jurong'), ('holand v', 'Holland v'),
]:
    ok(f'2. {typed} is {fixed}', fix(typed) == fixed, fix(typed))
for typed in ['asdfgh', 'xyz', 'mcdonalds', 'abc', '99999', '', '欲狼', 'a very long sentence about nothing that anyone would call a stop']:
    ok(f'2. "{typed[:30]}" is left alone', fix(typed) == '', fix(typed))
ok('2. numbers stay as they were typed', fix('tampenis st 82') == '' and spelling.guess('tampenis st 82', words) == 'Tampines St 82')
# Words that are right, near ones that are something else: real names, from the real stops.
others = ['Opp Southpoint', 'Kentish Lodge', 'Aft Baker St', 'Bef Hypermarket', 'Petrochem', 'Water', 'Cath', 'Wen', 'Cube', 'Kassim', 'Galmon', 'Mountbatten Stn', 'Stevens Stn', 'Tanah Merah', 'Siglap Ctr', 'Basin', 'Light Ctr', 'Southaven', "S'pore Zoo", 'Rochor Stn']
more = spelling.make_vocab([{'name': s[1], 'road': s[2]} for s in STOPS] + [{'name': n, 'road': ''} for n in others], S.STATIONS)
fix2 = lambda q: spelling.fix(q, more, lambda t: bool(S.find_station(t)) or bool(B.search_bus_stops(t, 1)) or any(t.lower() in n.lower() for n in others))
for typed in ['northpoint', 'dentist', 'hawker', 'petrol', 'weather', 'watten', 'cathay', 'when', 'jcube', 'nassim', 'gallop', 'mount e', 'stesen', 'takash', 'singap', 'badmin', 'tampines mall', 'zoom', 'doctor']:
    ok(f'2. {typed} isn’t another place', fix2(typed) == '', fix2(typed))
ok('2. the first letter left out, or swapped with the next', (fix('edok'), fix('ebdok'), fix('vedok')) == ('Bedok', 'Bedok', ''), f"{fix('edok')} {fix('ebdok')} {fix('vedok')}")
ok('2. far too long to be a stop: left alone, at once', spelling.likely('bedko' * 5000, words) == [] and spelling.likely('bedko ' + 'x' * 100, words) == [])
ok('2. distance: a swap of two letters next to each other is one',
   spelling.distance('bedko', 'bedok')[0] == 1 and spelling.distance('bedk', 'bedok')[0] == 1 and spelling.distance('tampn', 'tampines')[1] == 1)

# 3. The shared stop search.
def found(q, **kw):
    stops, fixed = B.find_bus_stops(q, 20, **kw)
    return [s['code'] for s in stops], fixed
ok('3. tampnies lists Tampines’ stops', found('tampnies')[1] == 'Tampines' and set(found('tampnies')[0]) == {'75009', '76051'}, str(found('tampnies')))
ok('3. 欲狼 lists Jurong East’s, as 裕廊', found('欲狼') == (['28009'], '裕廊'), str(found('欲狼')))
ok('3. what matches as typed is never touched', found('tampines')[1] == '' and found('勿洛')[1] == '' and found('bukit batok') == (['43009'], ''), str(found('bukit batok')))
ok('3. nonsense and a code that’s no stop find nothing', found('asdfgh') == ([], '') and found('99999') == ([], '') and found('') == ([], ''))
ok('3. as typed only, when asked', found('tampnies', guess=False) == ([], '') and found('欲狼', guess=False) == ([], '') and len(found('勿洛', guess=False)[0]) > 0)
add_stops([('10009', 'Pasir Panjang Ter', 'Pasir Panjang Rd', 1.29, 103.76)])
ok('3. the words follow the stop list', found('pasir panjnag') == (['10009'], 'Pasir Panjang'), str(found('pasir panjnag')))

CHAT = 42
class Client:
    """Telegram, as far as a search needs it: the handlers registered, and what's sent."""
    def __init__(self): self.handlers, self.asked = {}, []
    def on(self, builder):
        def deco(fn): self.handlers[fn.__name__] = fn; return fn
        return deco
    def build_reply_markup(self, buttons): return None
    async def send_message(self, *a, **kw): pass
    async def __call__(self, request): self.asked.append(request)

sent = []
def labels(buttons): return [getattr(b, 'button', b).text for row in buttons or [] for b in row]
class Event:
    chat_id = CHAT
    def __init__(self, text): self.message = SimpleNamespace(text=text, geo=None)
    async def get_sender(self): return SimpleNamespace(lang_code='en')
    async def respond(self, text, buttons=None, **kw): sent.append((text, labels(buttons)))
async def rich(client, chat_id, view, buttons=None, *a, **kw): sent.append((view['fallback'], labels(buttons)))
async def stop_view(code, *a, **kw): return {'rich': {'fallback': f'timings {code}', 'markdown': code}, 'buttons': []}
search.send_rich_message = rich
search.build_stop_view = inline.build_stop_view = stop_view

async def send(handler, text):
    """What a message gets back: the text and the buttons' labels."""
    sent.clear()
    try: await handler(Event(text))
    except events.StopPropagation: pass
    return sent[-1] if sent else ('', [])

async def main():
    client = Client()
    search.register_search(client)
    say = lambda text: send(client.handlers['handler'], text)

    # 4. A message to the bot.
    text, buttons = await say('tampnies')
    ok('4. tampnies: Tampines’ stops under the note', text == 'Nothing for "tampnies". Showing "Tampines".' and any('75009' in b for b in buttons), f'{text} {buttons}')
    text, buttons = await say('bukti batok')
    ok('4. one stop found by a guess is listed, not opened', text == 'Nothing for "bukti batok". Showing "Bukit Batok".' and len(buttons) == 1, f'{text} {buttons}')
    ok('4. one found as typed still opens', (await say('bukit batok'))[0] == 'timings 43009')
    text, buttons = await say('bedko mrt')
    ok('4. bedko mrt: the station’s stops, its train times above them', 'Showing "Bedok MRT"' in text and 'Train times' in buttons[0] and '84009' in buttons[1], f'{text} {buttons}')
    text, buttons = await say('欲狼')
    ok('4. 欲狼: Jurong East’s, with its train times', text == 'Nothing for "欲狼". Showing "裕廊".' and 'Train times' in buttons[0] and '28009' in buttons[1], f'{text} {buttons}')
    ok('4. nothing said about a search that found something', (await say('tampines'))[0] == 'Did you mean')
    ok('4. nonsense: still nothing', (await say('asdfgh'))[0].startswith('No bus stops matched'))
    # Stops a letter or two, or a sound, from each of these, as real ones are (Light St, Peace Ctr, Kembangan).
    add_stops([('90001', 'Light Ctr', 'Cello Rd', 1.3, 103.8), ('90002', 'Peace Ctr', 'Tanah Rd', 1.3, 103.8), ('90003', 'Lane Shop', 'Mornington Cres', 1.3, 103.8),
               ('90004', 'Kembangan Stn', 'Bank Rd', 1.32, 103.91)])
    for chat in ['hello', 'Hello!', 'thanks', 'thank you', 'good morning', 'Good night 😊', 'please', 'stop', 'late', "that's great, thanks!", 'terima kasih', '晚安', '谢谢！', '🙏']:
        reply = (await say(chat))[0]
        ok(f'4. "{chat}" isn’t taken for a stop', reply.startswith('No bus stops matched'), reply)
    ok('4. though a typo of the same stop is: lihgt ctr', 'Showing "Light Ctr"' in (await say('lihgt ctr'))[0])

    # 5. A routine's stop, and a route's: offered, never picked.
    addroutine.register_addroutine(client)
    start_draft(CHAT, step='stop', hour=8, minute=0, days='1')
    set_flow(CHAT, addroutine.FLOW)
    text, buttons = await send(client.handlers['collect'], 'bukti batok')
    ok('5. a routine’s stop: bukti batok offers Bt Batok Int', text.endswith('Showing "Bukit Batok".') and '43009' in buttons[0] and get_draft(CHAT)['step'] == 'stop', f'{text} {buttons}')
    ok('5. as typed, the list is as it was', (await send(client.handlers['collect'], 'bedok'))[0] == 'Did you mean:')
    clear_flow(CHAT)
    client.handlers.clear()
    newroute.register_newroute(client)
    start_route_draft(CHAT, 'start')
    set_flow(CHAT, newroute.FLOW)
    text, buttons = await send(client.handlers['collect'], 'bukti batok')
    ok('5. a route’s end: the same', text.endswith('Showing "Bukit Batok".') and '43009' in buttons[0], f'{text} {buttons}')
    clear_flow(CHAT)

    # 6. Inline mode: the note above the results, within Telegram's 64 characters.
    inline.register_inline(client)
    async def ask(q):
        await client.handlers['handler'](SimpleNamespace(text=q, query=SimpleNamespace(user_id=CHAT, query_id=1)))
        return client.asked[-1]
    r = await ask('tampnies')
    ok('6. inline: tampnies', r.switch_pm.text == 'Nothing for "tampnies". Showing "Tampines".' and '75009' in ' '.join(x.title for x in r.results), str(r.switch_pm))
    r = await ask('tampines')
    ok('6. inline: no note as typed', r.switch_pm is None and len(r.results) == 2)
    r = await ask('dhobi gaut stn exit b penanng rd')
    ok('6. inline: never longer than Telegram takes', r.results and len(r.switch_pm.text) <= 64, str(r.switch_pm))

    # 7. /nav, Home and Work, and your places: the site's `fixed`.
    async def bedok(q, guess=False):
        if q == 'bedko' and not guess: return []
        return [{'kind': 'station', 'label': 'Bedok station', 'sub': 'EW5', 'lat': 1.32, 'lng': 103.93, **({'fixed': 'Bedok'} if q == 'bedko' else {})}]
    for name, module, register in [('/nav', nav, nav.register_nav), ('Home', settings, settings.register_settings), ('/addplace', places, places.register_places)]:
        module.places = bedok
        picked = []
        async def pick(*a): picked.append(a)
        for setter in ('set_end', 'save_place', 'save_where'):
            if hasattr(module, setter): setattr(module, setter, pick)
        client.handlers.clear()
        register(client)
        if module is nav:
            start_nav_draft(CHAT, 'from', None, None)
            set_flow(CHAT, nav.FLOW)
        elif module is settings:
            set_flow(CHAT, settings.FLOW_PREFIX + 'home')
        else:
            module._step = lambda chat_id: ('where', 'p:1')
        text, buttons = await send(client.handlers['collect'], 'bedko')
        ok(f'7. {name}: bedko offers Bedok station, saying so', text == 'Nothing for "bedko". Showing "Bedok".' and 'Bedok' in buttons[0] and not picked, f'{text} {buttons} {picked}')
        await send(client.handlers['collect'], 'bedok')
        ok(f'7. {name}: bedok is still taken as it is', len(picked) == 1)
    calendar_events.places = bedok
    ok('7. a calendar event’s place is never a guess', await calendar_events.place_for('bedko') is None and (await calendar_events.place_for('bedok'))['lat'] == 1.32)

    # The site guesses only when it's asked to.
    class Site:
        params = []
        async def get(self, url, params=None, **kw):
            self.params.append(params)
            return SimpleNamespace(status_code=200, json=lambda: [])
    nav_api.shared_client = lambda: Site
    Site.get = Site().get
    await nav_api.places('bedko')
    await nav_api.places('bedko', guess=True)
    ok('7. fix=1 goes to the site only for a guess', Site.params == [{'q': 'bedko'}, {'q': 'bedko', 'fix': '1'}], str(Site.params))

asyncio.run(main())
print(f'{fails} FAILED' if fails else 'All passed')
sys.exit(1 if fails else 0)
