// Builds main-site/data/rail-names.json: every MRT and LRT station's Chinese and Tamil names,
// and the same names in Latin letters for typing, then puts them onto the rail files the site,
// the app and the bot read (data/rail.json, data/rail-stations.json, the bot's
// rail_stations.json). Vendored, never fetched at runtime. vendor-rail.mjs keeps them when it
// remakes those files.
//
// Sources:
//   Chinese  LTA DataMall's static "Train Station Codes and Chinese Names" (an .xls in a .zip),
//            by station code. Where LTA's file lacks a station (newer ones), the Chinese name on
//            Wikipedia's lists, which cite LTA's official Chinese system map.
//   Tamil    Wikipedia's "List of Singapore MRT stations" and "List of Singapore LRT stations",
//            whose Tamil columns cite the official Tamil system map. LTA publishes no file of
//            them. A station the lists show as "N/A" has no Tamil name here.
//   Malay    The English name, except the two the official Malay system map translates (Botanic
//            Gardens, Gardens by the Bay), as Wikipedia's note on that list records.
//   Pinyin   pinyin-pro, from the Chinese name, tones left off.
//   Tamil in Latin letters   transliterate() below, a simplified ISO 15919: ப->p, டோ->to, க்->k.
//
//   say      _rail-names.mjs's makeSay, from pinyin-pro: the characters said as each syllable.
//
// Dev-only tools, not shipped or in package.json. In an empty folder: npm i pinyin-pro xlsx adm-zip
// Run from the repo root: node scripts/vendor-rail-names.mjs <that folder>
// With --say, nothing's fetched: the names already in rail-names.json are cleaned, `say` is made
// again from them, and both go onto the rail files. It only needs pinyin-pro.

import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { cleanZh, makeSay, NAMES_PATH, readNames, withNames } from "./_rail-names.mjs";

const tools = resolve(process.argv[2] || ".");
const require = createRequire(join(tools, "x.js"));
const { pinyin } = require("pinyin-pro");
const SAY_ONLY = process.argv.includes("--say");

const LTA = "https://datamall.lta.gov.sg/content/dam/datamall/datasets/Geospatial/Train%20Station%20Codes%20and%20Chinese%20Names.zip";
const WIKI = (page) => `https://en.wikipedia.org/w/api.php?action=parse&page=${page}&prop=wikitext&format=json`;
const get = async (url) => {
  const r = await fetch(url, { headers: { "user-agent": "sgbus-vendor-rail-names" } });
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return Buffer.from(await r.arrayBuffer());
};

// ---- Tamil in Latin letters ----
const VOWELS = { அ: "a", ஆ: "a", இ: "i", ஈ: "i", உ: "u", ஊ: "u", எ: "e", ஏ: "e", ஐ: "ai", ஒ: "o", ஓ: "o", ஔ: "au" };
const SIGNS = { "ா": "a", "ி": "i", "ீ": "i", "ு": "u", "ூ": "u", "ெ": "e", "ே": "e", "ை": "ai", "ொ": "o", "ோ": "o", "ௌ": "au", "ௗ": "au" };
const CONS = {
  க: "k", ங: "ng", ச: "c", ஞ: "ny", ட: "t", ண: "n", த: "t", ந: "n", ப: "p", ம: "m", ய: "y", ர: "r", ல: "l", வ: "v",
  ழ: "zh", ள: "l", ற: "r", ன: "n", ஜ: "j", ஷ: "s", ஸ: "s", ஹ: "h",
};
const PULLI = "்";
export function transliterate(text) {
  const chars = [...text.normalize("NFC")];
  let out = "";
  for (let i = 0; i < chars.length; i++) {
    const c = chars[i];
    if (CONS[c]) {
      const next = chars[i + 1];
      if (next === PULLI) { out += CONS[c]; i++; }
      else if (SIGNS[next]) { out += CONS[c] + SIGNS[next]; i++; }
      else out += CONS[c] + "a";
    } else if (VOWELS[c]) out += VOWELS[c];
    else if (c === "ஃ") out += "h";
    else if (/\s/.test(c)) out += " ";
    else if (/[-'’.]/.test(c)) out += "";
    else if (/[a-z0-9]/i.test(c)) out += c.toLowerCase();
  }
  // A word's last "a" after a consonant is silent in a name written with a pulli: already
  // handled by the pulli. "ங்க" (ngk) reads as "nk" in most names: left as written.
  return out.replace(/\s+/g, " ").trim();
}

// ---- Wikipedia's lists ----
const clean = (s) => s.replace(/\{\{lang\|[a-z-]+\|([^}]*)\}\}/g, "$1").replace(/<[^>]*>/g, "").replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, "$1").trim();
function wikiRows(wikitext) {
  const out = [];
  for (const row of wikitext.split(/\n\|-\n/)) {
    if (!/^! scope="row"/.test(row.trim())) continue;
    const lines = row.split("\n");
    const head = lines[0].replace(/^!.*?\|\s*/, "").replace(/\*$/, "");
    // {{SMRT code|NS|17|CC|15}} is NS17 and CC15; {{SMRT code|PTC||NE|17}} is PTC and NE17.
    const codes = [...row.matchAll(/\{\{S[ML]RT code\|([^}]*)\}\}/g)].flatMap((m) => {
      const p = m[1].split("|").map((x) => x.trim());
      const out = [];
      for (let i = 0; i < p.length; i += 2) if (/^[A-Z]+$/.test(p[i] || "")) out.push(p[i] + (p[i + 1] || ""));
      return out;
    });
    if (!codes.length) continue;
    let zh = "", ta = "";
    const z = row.match(/\{\{lang\|zh\|([^}]*)\}\}/);
    const t = row.match(/\{\{lang\|ta\|([^}]*)\}\}/);
    if (z) zh = clean(z[1]);
    if (t) ta = clean(t[1]);
    if (!z || !t) {
      // The LRT list writes both names bare on one line: "|码高||பக்காவ்".
      const bare = lines.find((l) => /^\|[^|{][^|]*\|\|/.test(l));
      if (bare) { const [a, b] = bare.slice(1).split("||"); zh ||= clean(a); ta ||= clean(b); }
    }
    out.push({ name: clean(head), codes, zh, ta });
  }
  return out;
}

const { stations } = JSON.parse(readFileSync("main-site/data/rail-stations.json", "utf8"));

// Every name from its source.
async function fetchNames() {
  const wikiText = async (page) => JSON.parse((await get(WIKI(page))).toString("utf8")).parse.wikitext["*"];
  const [mrt, lrt] = [wikiRows(await wikiText("List_of_Singapore_MRT_stations")), wikiRows(await wikiText("List_of_Singapore_LRT_stations"))];
  const wiki = new Map();
  for (const r of [...mrt, ...lrt]) for (const c of r.codes) wiki.set(c, r);

  // ---- LTA's Chinese names ----
  const XLSX = require("xlsx");
  const AdmZip = require("adm-zip");
  const zip = new AdmZip(await get(LTA));
  const entry = zip.getEntries().find((e) => /\.xls/i.test(e.entryName));
  const sheet = XLSX.read(entry.getData(), { type: "buffer" });
  const ltaZh = new Map();
  for (const row of XLSX.utils.sheet_to_json(sheet.Sheets[sheet.SheetNames[0]], { header: 1 }).slice(1)) {
    if (row[0] && row[2]) ltaZh.set(String(row[0]).trim(), String(row[2]).trim());
  }

  // ---- Put them together ----
  const MALAY = { "Botanic Gardens": "Kebun Bunga", "Gardens by the Bay": "Taman Di Persisiran" };
  const names = {};
  const missing = { zh: [], ta: [] };
  const from = { zhLta: 0, zhWiki: 0, ta: 0 };
  for (const s of stations) {
    const fromLta = s.codes.map((c) => ltaZh.get(c)).find(Boolean);
    const w = s.codes.map((c) => wiki.get(c)).find((r) => r && (r.zh || r.ta));
    const zh = cleanZh(fromLta || w?.zh || "");
    const ta = w?.ta && !/^N\/A/i.test(w.ta) ? w.ta : "";
    const n = {};
    if (zh) { n.zh = zh; n.py = pinyin(zh, { toneType: "none", type: "array", nonZh: "consecutive" }).join(" ").replace(/\s+/g, " ").trim(); (fromLta ? from.zhLta++ : from.zhWiki++); }
    else missing.zh.push(`${s.name} (${s.codes.join("/")})`);
    if (ta) { n.ta = ta; n.tr = transliterate(ta); from.ta++; }
    else missing.ta.push(`${s.name} (${s.codes.join("/")})`);
    if (MALAY[s.name.trim()]) n.ms = MALAY[s.name.trim()];
    if (Object.keys(n).length) names[s.codes[0]] = n;
  }
  console.log(`${stations.length} stations: Chinese ${from.zhLta} from LTA + ${from.zhWiki} from Wikipedia, Tamil ${from.ta}`);
  console.log("no Chinese name:", missing.zh.join(", ") || "none");
  console.log("no Tamil name:", missing.ta.join(", ") || "none");
  return names;
}

// The names already here, cleaned, their pinyin following.
function keptNames() {
  const names = readNames();
  for (const n of Object.values(names)) {
    if (!n.zh || n.zh === cleanZh(n.zh)) continue;
    n.zh = cleanZh(n.zh);
    n.py = pinyin(n.zh, { toneType: "none", type: "array", nonZh: "consecutive" }).join(" ").replace(/\s+/g, " ").trim();
  }
  return names;
}

const names = SAY_ONLY ? keptNames() : await fetchNames();
const say = makeSay(names, pinyin);
writeFileSync(NAMES_PATH, JSON.stringify({
  source: "Chinese: LTA DataMall, Train Station Codes and Chinese Names (Wikipedia's lists where LTA's file lacks a station); Tamil and Malay: the official system maps, as Wikipedia's lists of MRT and LRT stations give them; pinyin: pinyin-pro",
  say,
  names,
}, null, 1));

// Onto the rail files: the stations' own entries, and `say` for the two the searches read.
for (const [path, searched] of [
  ["main-site/data/rail.json", false],
  ["main-site/data/rail-stations.json", true],
  ["telegram-bot/src/rail_stations.json", true],
]) {
  const data = JSON.parse(readFileSync(path, "utf8"));
  data.stations = data.stations.map((s) => withNames(s, names));
  const { source, stations: list, ...rest } = data;
  writeFileSync(path, JSON.stringify(searched ? { source, say, stations: list } : { source, stations: list, ...rest }));
}
