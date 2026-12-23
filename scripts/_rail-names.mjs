// Shared by scripts/vendor-rail.mjs and scripts/vendor-rail-names.mjs: the stations' names in
// other languages (main-site/data/rail-names.json, made by vendor-rail-names.mjs), put onto
// each station of the rail files by its first station code.
//
// zh = Chinese name, ta = Tamil name, ms = Malay name (only where it isn't the English one),
// py = Hanyu Pinyin without tones, spaced ("wu luo"), tr = the Tamil name in Latin letters
// without diacritics ("petok"). The searches (main-site/js/station-search.js, the app's
// lib/data/stations.dart, the bot's stations.py) ignore spaces, so "wuluo" finds it too,
// and fold the Tamil letters people write two ways when they compare tr.
//
// The names file also has `say`, for Chinese typed with the wrong characters of the right sound
// (欲狼 for 裕廊): each syllable in any station's pinyin, with the common characters said that way.
// It goes onto rail-stations.json and the bot's copy (docs/search-typos-spec.md).
import { existsSync, readFileSync } from "node:fs";

export const NAMES_PATH = "main-site/data/rail-names.json";

export function readNames() {
  return existsSync(NAMES_PATH) ? JSON.parse(readFileSync(NAMES_PATH, "utf8")).names : {};
}

export function readSay() {
  return existsSync(NAMES_PATH) ? JSON.parse(readFileSync(NAMES_PATH, "utf8")).say || {} : {};
}

// A Chinese name as it's said and shown: the sources have stray spaces in a few ("兀 兰 北")
// and end some with the word station ("大 士 西 路站"), which the labels add themselves.
export const cleanZh = (zh) => zh.replace(/\s+/g, "").replace(/站$/, "");

// `say`, from the names and pinyin-pro's `pinyin`: the characters of GB 2312 (simplified) and Big5's
// common ones (traditional), and any in a station's name, by every reading that's a station's syllable.
export function makeSay(names, pinyin) {
  const wanted = new Set(Object.values(names).flatMap((n) => (n.py ? n.py.split(" ") : [])));
  const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
  const table = (encoding, highs, lows) => highs.flatMap((h) => lows.map((l) => {
    try { return new TextDecoder(encoding, { fatal: true }).decode(Uint8Array.of(h, l)); } catch { return ""; }
  })).filter((c) => /^[\u4e00-\u9fff]$/.test(c));
  const chars = new Set([
    ...table("gb2312", range(0xb0, 0xf7), range(0xa1, 0xfe)),
    ...table("big5", range(0xa4, 0xc6), [...range(0x40, 0x7e), ...range(0xa1, 0xfe)]),
  ]);
  const by = new Map([...wanted].sort().map((s) => [s, new Set()]));
  for (const c of chars) for (const s of pinyin(c, { multiple: true, toneType: "none", type: "array" })) by.get(s)?.add(c);
  for (const n of Object.values(names)) if (n.py) n.py.split(" ").forEach((s, i) => by.get(s).add([...n.zh][i]));
  return Object.fromEntries([...by].map(([s, set]) => [s, [...set].join("")]));
}

// A copy of `station` with its names, the keys in a fixed order. A station with none is as it was.
export function withNames(station, names) {
  const n = names[station.codes[0]];
  if (!n) return station;
  const out = { ...station };
  for (const k of ["zh", "py", "ta", "tr", "ms"]) if (n[k]) out[k] = n[k];
  return out;
}
