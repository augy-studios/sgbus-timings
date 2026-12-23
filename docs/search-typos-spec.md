# Search that forgives typos

When nothing matches what was typed, the search tries what was probably meant, shows those results
straight away, and says so: *Nothing for "bedko". Showing "Bedok".* (help desk 20261223-8DQ3 and
20261223-ZWQG; Augy's pick, 23 December 2026). Anything that matches as typed is never touched.

In step: `js/station-search.js` and `js/spelling.js` (the site, `/api/places`, the command line, the web
terminal), the app's `lib/data/stations.dart` and `lib/data/spelling.dart`, the bot's `stations.py` and
`spelling.py`.

## Chinese, by its sound

欲狼 is said the same as 裕廊, yu lang, so it finds Jurong East.

- Each station has its name in pinyin already (`py`). `rail-stations.json` (and `rail-names.json`) also has `say`: each syllable
  in any station's name, with the common characters said that way, simplified and traditional, every
  reading of each. `scripts/vendor-rail-names.mjs` makes it with pinyin-pro. Being only the syllables
  stations use, it's small, and it travels with the stations. PinyinJS, which the report suggests, is 15 MB
  and only runs in JavaScript, so it couldn't be shared with the app and the bot.
- Tried only when no station's Chinese name has the text as typed. A 地铁站, 轻轨站, 地铁, 轻轨 or 站 at the
  end is left off first. Then, two characters or more, all Chinese: a station matches where each
  character in a row can be said as that syllable of its name.
- First by exact syllables. If none, with the sounds many people don't tell apart as one: zh, ch, sh
  with z, c, s; n with l at the start; and ng with n at the end.
- `fixed` on each hit is the station's own characters there: 裕廊.

## English and Malay, by spelling

- The words are those in every stop's name and road and every station's name (English, and Malay where
  it differs), without the ones with a number in them, plus the long and short forms LTA's names swap
  (`Contractions`). Nothing is stored: it's made from the stop list the first time it's needed. The
  `autocorrect` package the report suggests does the same lookup, without swapped letters, several
  words or checking that anything is found.
- Distance is the number of letters added, left out, changed or swapped with the next one. Up to 1 is
  allowed for a word of 4 to 7 letters, 2 for longer: more turned `hawker` into Baker and `tampines mall`
  into Tampines East. Shorter words and any with a number are left as typed, and a word of three letters
  is never the correction.
- The first letter must be the same, or left out (`edok`), or swapped with the second (`ebdok`). People
  rarely get it wrong, and `dentist` isn't Kentish.
- A search over 100 letters or 8 words isn't a stop's name, and is left alone.
- The word still being typed (the last) is compared with the starts of words too, at half a step more.
- The whole search is also compared, spaces aside, with whole station names: `angmokio`, `dhobi gaut`.
- Two words that are one (`wood lands`) and one that's two (`bedokint`) count as half a step.
- The nearest comes first, then one starting with the same letter, then the commoner word, then
  the alphabet. The first that finds anything is used, of at most 8 tried. It's
  shown in the names' own capitals: `orchad rd` is Orchard Rd.
- Navigate's search does the same only when stations, stops and OneMap's places all find nothing, and
  then asks OneMap for the corrected words too (if OneMap could be asked at all). `/api/places` puts `fixed`
  on each result. If OneMap doesn't answer for those, the answer is kept for a minute, not an hour.
- **`/api/places` guesses only when asked, with `fix=1`**, Chinese by its sound too. Only a list that shows
  the line asks: Navigate's and Places' boxes on the site and in the app, and the bot's `/nav`, Home, Work
  and `/addplace`. The calendars, `sgbus nav` and Ask Gemini take the first answer, where a guess would
  pass for the real place ("Zoom" as the zoo), so they never do. Nor do app versions from before it.
- The main search says nothing when a campus shuttle's stop or route matched, and Enter lists the stops
  found, even one, rather than opening it.
- The command line and the terminals say it wherever a guess is used, `sgbus stop` and `route` too, which
  take the first stop.
- A screen reader hears the line as it comes up, before how many there are.

Checks: `scripts/search-typos-test.mjs` and `.cjs`, `bot-search-typos-test.py`, the app's
`test/search_typos_test.dart`.
