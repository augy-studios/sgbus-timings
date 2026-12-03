// Builds sgbus.exe, the command line for Windows with Node inside it, and its winget manifests
// (windows/WINGET.md), from cli/: `node build-exe.mjs`, after `node build.mjs`.
//
//   dist/sgbus.exe          Node's own node.exe for Windows x64 with dist/sgbus put inside it, as
//                           Node's single executable applications do (nodejs.org/api/single-
//                           executable-applications.html). About 80 MB, and needs nothing else.
//   dist/winget/            UwuApps.SGBus's three manifests for this version, its sgbus.exe's
//                           link on the GitHub release and SHA-256 filled in, for winget-pkgs
//
// It downloads node.exe for this Node's own version (the blob below has to come from the same
// version as the node.exe it goes into), checked against nodejs.org's SHASUMS256.txt, and runs
// postject to put the blob in, so it needs the network; it builds on Linux, macOS or Windows.
// sgbus.exe goes on the GitHub release, not into git (.gitignore): at 80 MB a version, the
// repository would soon be gigabytes. The manifests go beside the release's files.
//
// node.exe comes signed by the OpenJS Foundation; putting the blob in breaks that signature, so
// it's taken off first (unsign below), and sgbus.exe is unsigned unless signed afterwards.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.dirname(here);
const { version, description, homepage } = JSON.parse(fs.readFileSync(path.join(here, 'package.json'), 'utf8'));
const dist = path.join(here, 'dist');
const cache = path.join(dist, '.node');
const REPO = 'augy-studios/sgbus-timings';
const WINGET_ID = 'UwuApps.SGBus';
// The postject that puts the blob in, pinned: it rewrites an .exe.
const POSTJECT = 'postject@1.0.0-alpha.6';
const FUSE = 'NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2';

const bundle = path.join(dist, 'sgbus');
if (!fs.existsSync(bundle)) execFileSync(process.execPath, [path.join(here, 'build.mjs')], { stdio: 'inherit' });
const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

// ---------- node.exe ----------

async function download(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}

const nodeVersion = process.version;
fs.mkdirSync(cache, { recursive: true });
const nodeExe = path.join(cache, `node-${nodeVersion}-win-x64.exe`);
const sums = (await download(`https://nodejs.org/dist/${nodeVersion}/SHASUMS256.txt`)).toString();
const wanted = sums.match(/^([0-9a-f]{64})\s+win-x64\/node\.exe$/m)?.[1];
if (!wanted) throw new Error(`nodejs.org lists no win-x64/node.exe for ${nodeVersion}.`);
if (!fs.existsSync(nodeExe) || sha256(fs.readFileSync(nodeExe)) !== wanted) {
  console.log(`Downloading node.exe ${nodeVersion}…`);
  const exe = await download(`https://nodejs.org/dist/${nodeVersion}/win-x64/node.exe`);
  if (sha256(exe) !== wanted) throw new Error("node.exe doesn't match nodejs.org's SHASUMS256.txt.");
  fs.writeFileSync(nodeExe, exe);
}

// Takes an .exe's Authenticode signature off: the PE's certificate table, at the file's end, cut
// away and its entry in the data directories zeroed, as signtool remove /s does.
function unsign(buf) {
  const pe = buf.readUInt32LE(0x3c);
  if (buf.toString('latin1', pe, pe + 4) !== 'PE\0\0') throw new Error('node.exe is not a PE file.');
  const opt = pe + 24;
  const magic = buf.readUInt16LE(opt);
  const dirs = opt + (magic === 0x20b ? 112 : 96);
  const at = buf.readUInt32LE(dirs + 4 * 8);
  const size = buf.readUInt32LE(dirs + 4 * 8 + 4);
  if (!at || !size) return buf;
  if (at + size < buf.length - 8) throw new Error("node.exe's signature isn't at its end.");
  const out = Buffer.from(buf.subarray(0, at));
  out.writeUInt32LE(0, dirs + 4 * 8);
  out.writeUInt32LE(0, dirs + 4 * 8 + 4);
  return out;
}

// ---------- the blob, and sgbus.exe ----------

// The bundle as the program Node runs; no code cache or snapshot, which would tie the blob to
// the computer it was made on rather than to Node's version.
const main = path.join(dist, 'sgbus-sea.cjs');
fs.writeFileSync(main, fs.readFileSync(bundle));
const blob = path.join(dist, 'sgbus.blob');
const config = path.join(dist, 'sea-config.json');
fs.writeFileSync(config, JSON.stringify({ main, output: blob, disableExperimentalSEAWarning: true, useCodeCache: false, useSnapshot: false }, null, 2));
execFileSync(process.execPath, ['--experimental-sea-config', config], { stdio: 'inherit' });

const exe = path.join(dist, 'sgbus.exe');
fs.writeFileSync(exe, unsign(fs.readFileSync(nodeExe)));
const npx = process.platform === 'win32' ? 'npx.cmd' : 'npx';
execFileSync(npx, ['--yes', POSTJECT, exe, 'NODE_SEA_BLOB', blob, '--sentinel-fuse', FUSE, '--overwrite'], { stdio: 'inherit', shell: process.platform === 'win32' });
const exeBytes = fs.readFileSync(exe);
const exeSha = sha256(exeBytes).toUpperCase();

// ---------- winget's manifests ----------

// Manifest schema 1.9.0, as winget-pkgs takes; one folder a version, as it's laid out there:
// manifests/u/UwuApps/SGBus/<version>/.
const MANIFEST = '1.9.0';
const head = (type) => `# Created by cli/build-exe.mjs (cli/windows/WINGET.md).\n# yaml-language-server: $schema=https://aka.ms/winget-manifest.${type}.${MANIFEST}.schema.json\n\n`;
const tag = `android-v${version}`;
const files = {
  [`${WINGET_ID}.yaml`]: `${head('version')}PackageIdentifier: ${WINGET_ID}
PackageVersion: ${version}
DefaultLocale: en-US
ManifestType: version
ManifestVersion: ${MANIFEST}
`,
  [`${WINGET_ID}.installer.yaml`]: `${head('installer')}PackageIdentifier: ${WINGET_ID}
PackageVersion: ${version}
InstallerType: portable
Commands:
- sgbus
ReleaseDate: ${new Date().toISOString().slice(0, 10)}
Installers:
- Architecture: x64
  InstallerUrl: https://github.com/${REPO}/releases/download/${tag}/sgbus.exe
  InstallerSha256: ${exeSha}
ManifestType: installer
ManifestVersion: ${MANIFEST}
`,
  [`${WINGET_ID}.locale.en-US.yaml`]: `${head('defaultLocale')}PackageIdentifier: ${WINGET_ID}
PackageVersion: ${version}
PackageLocale: en-US
Publisher: UwU Apps
PublisherUrl: ${homepage}
PublisherSupportUrl: https://github.com/${REPO}/issues
Author: UwU Apps
PackageName: SG Bus Timings (sgbus)
PackageUrl: ${homepage}
License: MIT
LicenseUrl: https://github.com/${REPO}/blob/main/LICENSE
Copyright: Copyright (c) UwU Apps
ShortDescription: Live Singapore bus timings in the terminal.
Description: ${description} The command is sgbus, the same as the web app's terminal and the Linux command line.
Moniker: sgbus
Tags:
- bus
- cli
- public-transport
- sgbus
- singapore
- transit
ReleaseNotesUrl: https://github.com/${REPO}/releases/tag/${tag}
Documentations:
- DocumentLabel: Guide
  DocumentUrl: https://guide.sgbus.uwuapps.org
ManifestType: defaultLocale
ManifestVersion: ${MANIFEST}
`,
};
const wingetDir = path.join(dist, 'winget');
fs.rmSync(wingetDir, { recursive: true, force: true });
fs.mkdirSync(wingetDir, { recursive: true });
for (const [name, body] of Object.entries(files)) fs.writeFileSync(path.join(wingetDir, name), body);

// ---------- beside the apps ----------

const release = path.join(root, 'release', version);
fs.mkdirSync(path.join(release, 'winget'), { recursive: true });
fs.copyFileSync(exe, path.join(release, 'sgbus.exe'));
for (const name of Object.keys(files)) fs.copyFileSync(path.join(wingetDir, name), path.join(release, 'winget', name));
console.log(`Built sgbus.exe ${version} (Node ${nodeVersion}): ${Math.round(exeBytes.length / 1048576)} MB, SHA-256 ${exeSha}`);
console.log(`  release/${version}/sgbus.exe (for the GitHub release, not git)`);
console.log(`  release/${version}/winget/ (${Object.keys(files).join(', ')})`);
