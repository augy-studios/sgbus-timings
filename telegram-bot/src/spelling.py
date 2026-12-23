"""What was probably meant, for a search that found nothing: "bedko" for Bedok, "tampnies st 81"
for Tampines St 81, "angmokio" for Ang Mo Kio (docs/search-typos-spec.md). The words are those in
the stops' names and roads and the stations' names, without any with a number in them, and the long
and short forms LTA's names swap (contractions.py). Nothing's stored: it's all made from the stop
list, the first time it's needed. Chinese is by its sound instead (stations.py).

    words = make_vocab(stops, stations)         # stops: [{"name", "road"}]
    fix("bedko", words, lambda text: finds(text))  # "Bedok", or "" if nothing's found
    likely("bedko", words)                      # the likeliest, whether or not they're found

In step with the site's js/spelling.js and the app's lib/data/spelling.dart."""

import re

from .contractions import GROUPS

# How many of the likeliest are tried, and how many are kept for one word.
TRIES = 8
PER_WORD = 5
# A search longer than this is an address or a sentence, not a stop's name.
MAX_WORDS = 8
MAX_LENGTH = 100
# Half a step: a word cut short, still being typed, or its space left out or put in.
HALF = 0.5

_LETTERS_ONLY = re.compile(r"[a-z]+")
_APART = re.compile(r"[^A-Za-z0-9'\u2019]+")
_KIND = re.compile(r"\s+((?:(?:mrt|lrt)(?:\s+(?:station|stn))?|station|stn)\.?)$", re.I)


def _allowed(length: int) -> int:
    """How many letters may be wrong in a word this long: none in a short one."""
    return 0 if length < 4 else 1 if length < 8 else 2


def letters(s: str) -> str:
    return re.sub(r"['\u2019.]", "", s.lower())


def _plain(key: str) -> bool:
    return bool(_LETTERS_ONLY.fullmatch(key))


def distance(a: str, b: str) -> tuple:
    """The letters added, left out, changed or swapped with the next to turn `a` into `b`, as
    (whole, start): into all of it, and into the nearest start of it."""
    before: list = []
    last = list(range(len(b) + 1))
    for i, ca in enumerate(a, 1):
        row = [i]
        for j, cb in enumerate(b, 1):
            d = min(last[j] + 1, row[j - 1] + 1, last[j - 1] + (ca != cb))
            if i > 1 and j > 1 and ca == b[j - 2] and a[i - 2] == cb:
                d = min(d, before[j - 2] + 1)
            row.append(d)
        before, last = last, row
    return last[-1], min(last)


def make_vocab(stops: list, stations: list) -> dict:
    """{"words": {letters: [text, n]}, "names": {letters, no spaces: [text, n]}, "forms":
    {letters: text}}: `text` as it's first spelled, and `n` how often it's there. The caller keeps
    it for as long as the stops are the same (bus_stops.py)."""
    words: dict = {}
    names: dict = {}

    def add(into, key, text):
        if len(key) < 3 or not _plain(key):
            return
        have = into.get(key)
        if have:
            have[1] += 1
        else:
            into[key] = [text, 1]

    def add_all(text):
        for w in _APART.split(text or ""):
            if w:
                add(words, letters(w), w)

    for s in stops:
        add_all(s["name"])
        add_all(s["road"])
    for s in stations:
        for name in (s["name"], s.get("ms")):
            if not name:
                continue
            add_all(name)
            add(names, re.sub(r"[^a-z0-9]", "", letters(name)), name.strip())

    forms = {"mrt": "MRT", "lrt": "LRT"}  # capitals for the short ones: St, Rd
    # Bukit is Bt in LTA's names: its long form is a word too, as common as the commonest of its forms.
    for group in GROUPS:
        for f in group:
            forms[letters(f)] = f
        n = max(words[letters(f)][1] if letters(f) in words else 0 for f in group)
        if not n:
            continue
        for f in group:
            key = letters(f)
            if len(key) >= 3 and _plain(key) and key not in words:
                words[key] = [f, n]
    return {"words": words, "names": names, "forms": forms}


def _starts_alike(a: str, b: str) -> bool:
    """Whether a word starts as another does, or with its first two letters swapped or its first
    left out. People rarely get the first letter wrong, and "hawker" isn't Baker."""
    return a[0] == b[0] or (a[0] == b[1] and a[1] in (b[0], b[2]))


def _nearest(near: dict, word: str, start: bool) -> list:
    """The nearest of `near` to a word, as (text, cost), the likeliest first. `start` counts a
    match with the start of a longer word too. Never a word of three letters: too many are near
    one."""
    most = _allowed(len(word))
    if not most:
        return []
    out = []
    for key, (text, n) in near.items():
        if len(key) < 4 or not _starts_alike(word, key):
            continue
        if len(key) < len(word) - most or (not start and len(key) > len(word) + most):
            continue
        whole, begun = distance(word, key)
        cost = min(whole, begun + HALF) if start and len(key) > len(word) else whole
        if cost <= most:
            out.append((cost, 0 if key[0] == word[0] else 1, -n, key, text))
    return [(text, cost) for cost, _, _, _, text in sorted(out)[:PER_WORD]]


def _known(words: dict, key: str, last: bool) -> bool:
    """Whether a word's spelled right: one of the words, or, for the one still being typed, the
    start of one."""
    return key in words or (last and any(w.startswith(key) for w in words))


def _combine(lists: list, extra: float) -> list:
    """Every way of picking one from each, as (text, cost)."""
    out = [("", extra)]
    for choices in lists:
        out = [(f"{o} {c}" if o else c, cost + more) for o, cost in out for c, more in choices]
        # Never more than are worth looking at, however many words.
        if len(out) > 200:
            out = sorted(out, key=lambda o: o[1])[:200]
    return out


def likely(query: str, v: dict) -> list:
    """The likeliest searches, the nearest first, never the one typed."""
    typed = query.split()
    q = " ".join(typed)
    if not typed or len(q) > MAX_LENGTH or len(typed) > MAX_WORDS or not re.search(r"[a-z]", q, re.I) or re.search(r"[^\x00-\x7f\u2019]", q):
        return []
    words = v["words"]
    done: dict = {}

    def choices(parts: list) -> list:
        """What each word could be: [[(text, cost)]], a word as typed (but in the names' own
        capitals) where it's right, short, or has a number in it, or nothing is near."""
        out = []
        for i, t in enumerate(parts):
            last = i == len(parts) - 1
            if (t, last) not in done:
                key = letters(t)
                as_typed = [(words[key][0] if key in words else v["forms"].get(key) or t, 0)]
                right = not _plain(key) or _known(words, key, last)
                done[t, last] = as_typed if right else _nearest(words, key, last) or as_typed
            out.append(done[t, last])
        return out

    # Word by word, as (cost, tie, text). `tie` settles two as near: a station's name of as many
    # words, then word by word, then a station's name that puts words together, or drops one.
    out = [(cost, 1, text) for text, cost in _combine(choices(typed), 0)]
    # A whole station name, its spaces wherever they were put ("angmokio", "dhobi gaut mrt").
    kind = _KIND.search(q)
    name = re.sub(r"[\s-]+", "", letters(q[: kind.start()] if kind else q))
    if _plain(name):
        after = " " + re.sub("mrt|lrt", lambda k: k[0].upper(), kind[1], count=1, flags=re.I) if kind else ""
        for text, cost in _nearest(v["names"], name, not kind):
            out.append((cost, 0 if len((text + after).split()) == len(typed) else 2, text + after))
    # Two words that are one ("wood lands"), and one that's two ("bedokint").
    for i, t in enumerate(typed):
        key = letters(t)
        joined = key + letters(typed[i + 1]) if i + 1 < len(typed) else ""
        if joined in words:
            out += [(cost, 1, text) for text, cost in _combine(choices([*typed[:i], words[joined][0], *typed[i + 2:]]), HALF)]
        if not _plain(key) or key in words:
            continue
        for at in range(3, len(key) - 2):
            a, b = words.get(key[:at]), words.get(key[at:])
            if a and b:
                out += [(cost, 1, text) for text, cost in _combine(choices([*typed[:i], a[0], b[0], *typed[i + 1:]]), HALF)]
    seen = {q.lower()}
    found = []
    for _, _, text in sorted(out, key=lambda o: o[:2]):  # stable: the order made settles the rest
        if text.lower() not in seen:
            seen.add(text.lower())
            found.append(text)
    return found[:TRIES]


def fix(query: str, v: dict, finds) -> str:
    """The likeliest that `finds` says something is found for, or ""."""
    return next((text for text in likely(query, v) if finds(text)), "")


def guess(query: str, v: dict) -> str:
    return next(iter(likely(query, v)), "")


def fixed_note(typed: str, fixed: str) -> str:
    """The line saying what was searched for instead, as the site's search.fixed."""
    return f'Nothing for "{typed.strip()}". Showing "{fixed}".'
