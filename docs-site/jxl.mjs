// The guide's screenshots in JPEG XL (Augy, 2 December 2026): a lossless .jxl beside each PNG in
// public/screenshots/, for browsers that show JPEG XL (Safari now; Firefox and Chrome have said
// they'll ship it, hacks.mozilla.org/2026/08/intent-to-ship-jpeg-xl). build.mjs puts each in a
// <picture>, the .jxl first and the PNG as the fallback, but only where the .jxl was made from the
// PNG as it is now: screenshots/jxl.json keeps each PNG's hash at the time.
//
//   node jxl.mjs            make the missing and out-of-date ones, and drop any left without a PNG
//   node jxl.mjs --check    only say which are missing or out of date (exits 1 if any)
//
// Needs libjxl's cjxl (CJXL=<path>, or cjxl on the PATH): apt install libjxl-tools, brew install
// jpeg-xl, or the Windows build from github.com/libjxl/libjxl/releases. Lossless (-d 0), so a
// .jxl shows exactly the PNG's pixels, about a third of its size.
import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { readFile, readdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
export const SHOTS = path.join(ROOT, "public", "screenshots");
export const MANIFEST = path.join(ROOT, "screenshots", "jxl.json");
const CJXL = process.env.CJXL || "cjxl";
// Lossless, at libjxl's default effort: higher is a few per cent smaller for several times the time.
const ARGS = ["-d", "0", "-e", "7"];

/** A PNG's hash, as the manifest keeps it. */
export const hashOf = (buf) => createHash("sha256").update(buf).digest("hex").slice(0, 32);

/** The manifest: each PNG's path under public/screenshots/ ("web/trip.png") and its hash. */
export async function readManifest() {
  try {
    return JSON.parse(await readFile(MANIFEST, "utf8"));
  } catch {
    return {};
  }
}

async function walk(dir) {
  const out = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const abs = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...(await walk(abs)));
    else out.push(abs);
  }
  return out;
}

const rel = (abs) => path.relative(SHOTS, abs).split(path.sep).join("/");
const jxlOf = (png) => png.replace(/\.png$/i, ".jxl");

async function main() {
  const check = process.argv.includes("--check");
  const files = await walk(SHOTS);
  const pngs = files.filter((f) => /\.png$/i.test(f)).sort();
  const manifest = await readManifest();
  const kept = {};
  const todo = [];
  for (const png of pngs) {
    const hash = hashOf(await readFile(png));
    const key = rel(png);
    if (manifest[key] === hash && existsSync(jxlOf(png))) kept[key] = hash;
    else todo.push({ png, key, hash });
  }
  // A .jxl whose PNG has gone.
  const strays = files.filter((f) => /\.jxl$/i.test(f) && !existsSync(f.replace(/\.jxl$/i, ".png")));

  if (check) {
    for (const t of todo) console.log(`${existsSync(jxlOf(t.png)) ? "out of date" : "missing"}: ${t.key}`);
    for (const s of strays) console.log(`no PNG: ${rel(s)}`);
    console.log(todo.length || strays.length ? `${todo.length} to make, ${strays.length} to drop: run node jxl.mjs` : `All ${pngs.length} screenshots have their JPEG XL.`);
    process.exit(todo.length || strays.length ? 1 : 0);
  }

  const run = promisify(execFile);
  try {
    await run(CJXL, ["--version"]);
  } catch {
    console.error(`No cjxl (${CJXL}). Install libjxl's tools, or set CJXL to its path.`);
    process.exit(1);
  }
  let made = 0;
  let before = 0;
  let after = 0;
  // A few at a time: cjxl uses a few threads of its own.
  const queue = [...todo];
  const workers = Array.from({ length: Math.max(1, Math.floor(os.cpus().length / 2)) }, async () => {
    for (let t; (t = queue.shift()); ) {
      const out = jxlOf(t.png);
      await run(CJXL, [t.png, out, ...ARGS], { maxBuffer: 1 << 20 });
      const [a, b] = await Promise.all([readFile(t.png), readFile(out)]);
      before += a.length;
      after += b.length;
      kept[t.key] = t.hash;
      made++;
      if (made % 20 === 0 || made === todo.length) console.log(`${made} of ${todo.length}`);
    }
  });
  await Promise.all(workers);
  for (const s of strays) await rm(s);
  const sorted = Object.fromEntries(Object.entries(kept).sort(([a], [b]) => a.localeCompare(b)));
  await writeFile(MANIFEST, `${JSON.stringify(sorted, null, 2)}\n`);
  const kb = (n) => `${Math.round(n / 1024)} kB`;
  console.log(made ? `Made ${made} (${kb(before)} of PNG as ${kb(after)}), dropped ${strays.length}.` : `Nothing to make; dropped ${strays.length}.`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
