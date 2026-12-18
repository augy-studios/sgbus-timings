// Shared by scripts/vendor-rail.mjs and scripts/vendor-rail-names.mjs: the stations' names in
// other languages (main-site/data/rail-names.json, made by vendor-rail-names.mjs), put onto
// each station of the rail files by its first station code.
//
// zh = Chinese name, ta = Tamil name, ms = Malay name (only where it isn't the English one),
// py = Hanyu Pinyin without tones, spaced ("wu luo"), tr = the Tamil name in Latin letters
// without diacritics ("petok"). The searches (main-site/js/name-search.js, the app's
// lib/data/name_search.dart, the bot's name_search.py) ignore spaces, so "wuluo" finds it too,
// and fold the Tamil letters people write two ways when they compare tr.
import { existsSync, readFileSync } from "node:fs";

export const NAMES_PATH = "main-site/data/rail-names.json";

export function readNames() {
  return existsSync(NAMES_PATH) ? JSON.parse(readFileSync(NAMES_PATH, "utf8")).names : {};
}

// A copy of `station` with its names, the keys in a fixed order. A station with none is as it was.
export function withNames(station, names) {
  const n = names[station.codes[0]];
  if (!n) return station;
  const out = { ...station };
  for (const k of ["zh", "py", "ta", "tr", "ms"]) if (n[k]) out[k] = n[k];
  return out;
}
