// Builds the command-line edition for Linux and Windows (README.md), from cli/: `node build.mjs`.
//
//   dist/sgbus                                the one file: sgbus.js with the site's scripts
//                                             it runs (main-site/js) put inside it
//   dist/sg-bus-timings-cli-<version>-all.deb  that file as /usr/bin/sgbus, with the routines'
//                                             systemd timer and bash completion, for any
//                                             architecture: it needs only Node.js 18 or newer
//   dist/sgbus-<version>-windows.zip          that file as sgbus.js, with sgbus.cmd to run it
//                                             (windows/sgbus.cmd), for Windows with Node.js 18
//
// sgbus.exe, Node and the one file together for Windows and winget, is build-exe.mjs's: it
// needs Node's own node.exe, downloaded, so it isn't built here.
//
// Both are copied to release/<version>/ beside the apps of the same version. The .deb is
// written here, an ar archive of two gzipped tarballs as dpkg-deb makes them, so it builds on
// any computer with Node, Windows included, and in GitHub Actions. With what Debian's policy
// asks of a package beside the files: md5sums, the changelog and the copyright.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.dirname(here);
const { version, description, homepage } = JSON.parse(fs.readFileSync(path.join(here, 'package.json'), 'utf8'));
// The apps' version: the Android and desktop app's, pubspec.yaml's `version: 2.5.0+42` line without
// the build number after the +.
const appVersion = fs.readFileSync(path.join(root, 'flutter', 'pubspec.yaml'), 'utf8').match(/^version:\s*([0-9.]+)/m)?.[1];
if (appVersion !== version) throw new Error(`cli/package.json says ${version}, flutter/pubspec.yaml ${appVersion}: the apps share one version number.`);

// ---------- the one file ----------

// LF throughout, as it's checked out with CRLF on Windows (core.autocrlf) and the marker below
// is looked for with \n.
const source = fs.readFileSync(path.join(here, 'sgbus.js'), 'utf8').replace(/\r\n/g, '\n');
// The site's scripts it runs in its sandbox, and the commands themselves (sgbus-core.js, shared
// with the web app's terminal).
const files = [
  ...[...source.matchAll(/const SITE_FILES = \[([^\]]+)\]/g)][0][1].match(/'([^']+)'/g).map((s) => s.slice(1, -1)),
  source.match(/const CORE_FILE = '([^']+)'/)[1],
];
const scripts = Object.fromEntries(files.map((f) => [f, fs.readFileSync(path.join(root, 'main-site', 'js', f), 'utf8')]));
const marker = "'use strict';\n";
if (!source.includes(marker)) throw new Error("sgbus.js lost its 'use strict': the build puts the site's scripts after it.");
// A function, not a string, to put them in: the scripts are full of "$'" and "$`", which a
// replacement string reads as the text either side of the match.
const bundled = source.replace(marker, () => `${marker}const BUILT_VERSION = ${JSON.stringify(version)};\nconst SITE_SCRIPTS = ${JSON.stringify(scripts)};\n`);

const dist = path.join(here, 'dist');
fs.mkdirSync(dist, { recursive: true });
fs.writeFileSync(path.join(dist, 'sgbus'), bundled, { mode: 0o755 });

// ---------- the .deb ----------

const now = Math.floor(Date.now() / 1000);

// One ustar entry: a 512-byte header, then the file padded to 512.
function tarEntry(name, body, mode, dir = false) {
  const h = Buffer.alloc(512);
  const put = (text, at, len) => h.write(text, at, len, 'utf8');
  const octal = (n, len) => n.toString(8).padStart(len - 1, '0') + '\0';
  put(name, 0, 100);
  put(octal(mode, 8), 100, 8);
  put(octal(0, 8), 108, 8);
  put(octal(0, 8), 116, 8);
  put(octal(dir ? 0 : body.length, 12), 124, 12);
  put(octal(now, 12), 136, 12);
  put('        ', 148, 8);
  put(dir ? '5' : '0', 156, 1);
  put('ustar\0', 257, 6);
  put('00', 263, 2);
  put('root', 265, 32);
  put('root', 297, 32);
  let sum = 0;
  for (const b of h) sum += b;
  put(`${sum.toString(8).padStart(6, '0')}\0 `, 148, 8);
  const padded = dir ? Buffer.alloc(0) : Buffer.concat([body, Buffer.alloc((512 - (body.length % 512)) % 512)]);
  return Buffer.concat([h, padded]);
}

// A gzipped tarball of { path: { body, mode } }, with every folder on the way.
function tarball(entries) {
  const dirs = new Set(['./']);
  for (const p of Object.keys(entries)) {
    const parts = p.split('/').slice(1, -1);
    for (let i = 1; i <= parts.length; i++) dirs.add(`./${parts.slice(0, i).join('/')}/`);
  }
  const blocks = [...dirs].sort().map((d) => tarEntry(d, null, 0o755, true));
  for (const [p, { body, mode }] of Object.entries(entries)) blocks.push(tarEntry(p, body, mode));
  return zlib.gzipSync(Buffer.concat([...blocks, Buffer.alloc(1024)]), { level: 9 });
}

// An ar archive, as .deb files are.
function ar(members) {
  const parts = [Buffer.from('!<arch>\n')];
  for (const [name, body] of members) {
    const head = name.padEnd(16) + String(now).padEnd(12) + '0'.padEnd(6) + '0'.padEnd(6) + '100644'.padEnd(8) + String(body.length).padEnd(10) + '`\n';
    parts.push(Buffer.from(head), body);
    if (body.length % 2) parts.push(Buffer.from('\n'));
  }
  return Buffer.concat(parts);
}

const read = (p) => Buffer.from(fs.readFileSync(path.join(here, p), 'utf8').replace(/\r\n/g, '\n'));
const copyright = `Format: https://www.debian.org/doc/packaging-manuals/copyright-format/1.0/
Upstream-Name: SG Bus Timings
Source: https://github.com/augy-studios/sgbus-timings

Files: *
Copyright: UwU Apps
License: MIT
 ${fs.readFileSync(path.join(root, 'LICENSE'), 'utf8').replace(/\r\n/g, '\n').trim().split('\n').map((l) => l.trim() || '.').join('\n ')}
`;
// Debian policy's changelog (12.7): one entry, for this version, pointing at its release notes.
// gzipped as gzip -9n would (zlib keeps no file name or time), dated as the build.
const changelog = `sgbus-timings-cli (${version}) stable; urgency=medium

  * SG Bus Timings ${version}. What's new is in its release notes:
    https://github.com/augy-studios/sgbus-timings/releases/tag/android-v${version}

 -- UwU Apps <augybiz@gmail.com>  ${new Date(now * 1000).toUTCString().replace('GMT', '+0000')}
`;
const data = {
  './usr/bin/sgbus': { body: Buffer.from(bundled), mode: 0o755 },
  './usr/lib/systemd/user/sgbus-routines.service': { body: read('linux/sgbus-routines.service'), mode: 0o644 },
  './usr/lib/systemd/user/sgbus-routines.timer': { body: read('linux/sgbus-routines.timer'), mode: 0o644 },
  './usr/share/bash-completion/completions/sgbus': { body: read('linux/sgbus.bash-completion'), mode: 0o644 },
  './usr/share/doc/sgbus-timings-cli/README.md': { body: read('README.md'), mode: 0o644 },
  './usr/share/doc/sgbus-timings-cli/changelog.Debian.gz': { body: zlib.gzipSync(changelog, { level: 9 }), mode: 0o644 },
  './usr/share/doc/sgbus-timings-cli/copyright': { body: Buffer.from(copyright), mode: 0o644 },
};
// Each installed file's MD5, as dpkg-deb's builders write it, for debsums and dpkg --verify.
const md5sums = Object.entries(data)
  .sort(([a], [b]) => (a < b ? -1 : 1))
  .map(([p, { body }]) => `${crypto.createHash('md5').update(body).digest('hex')}  ${p.slice(2)}\n`)
  .join('');
const installedKb = Math.ceil(Object.values(data).reduce((sum, f) => sum + f.body.length, 0) / 1024);
const control = `Package: sgbus-timings-cli
Version: ${version}
Architecture: all
Maintainer: UwU Apps <augybiz@gmail.com>
Installed-Size: ${installedKb}
Depends: nodejs (>= 18)
Recommends: libnotify-bin
Section: utils
Priority: optional
Homepage: ${homepage}
Description: Live Singapore bus timings in the terminal
 ${description}
 .
 The command is sgbus: sgbus 84009 for a stop's timings, sgbus help for the rest.
`;
const deb = ar([
  ['debian-binary', Buffer.from('2.0\n')],
  ['control.tar.gz', tarball({
    './control': { body: Buffer.from(control), mode: 0o644 },
    './md5sums': { body: Buffer.from(md5sums), mode: 0o644 },
  })],
  ['data.tar.gz', tarball(data)],
]);
const debName = `sg-bus-timings-cli-${version}-all.deb`;
fs.writeFileSync(path.join(dist, debName), deb);

// ---------- the Windows zip ----------

// CRC-32, as zip wants it for each file.
const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

// A zip of [name, body], each deflated, dated as the build (in DOS time, as zip keeps it).
function zip(members) {
  const d = new Date(now * 1000);
  const time = (d.getHours() << 11) | (d.getMinutes() << 5) | Math.floor(d.getSeconds() / 2);
  const date = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  const locals = [];
  const centrals = [];
  let at = 0;
  for (const [name, body] of members) {
    const packed = zlib.deflateRawSync(body, { level: 9 });
    const crc = crc32(body);
    const fileName = Buffer.from(name, 'utf8');
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4); // version needed: 2.0
    local.writeUInt16LE(0x0800, 6); // names in UTF-8
    local.writeUInt16LE(8, 8); // deflate
    local.writeUInt16LE(time, 10);
    local.writeUInt16LE(date, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(packed.length, 18);
    local.writeUInt32LE(body.length, 22);
    local.writeUInt16LE(fileName.length, 26);
    locals.push(local, fileName, packed);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(8, 10);
    central.writeUInt16LE(time, 12);
    central.writeUInt16LE(date, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(packed.length, 20);
    central.writeUInt32LE(body.length, 24);
    central.writeUInt16LE(fileName.length, 28);
    central.writeUInt32LE(at, 42);
    centrals.push(central, fileName);
    at += local.length + fileName.length + packed.length;
  }
  const dir = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(members.length, 8);
  end.writeUInt16LE(members.length, 10);
  end.writeUInt32LE(dir.length, 12);
  end.writeUInt32LE(at, 16);
  return Buffer.concat([...locals, dir, end]);
}

// Windows' own line ends for what people open in Notepad and cmd runs.
const crlf = (p) => Buffer.from(fs.readFileSync(path.join(here, p), 'utf8').replace(/\r?\n/g, '\r\n'));
const zipName = `sgbus-${version}-windows.zip`;
fs.writeFileSync(path.join(dist, zipName), zip([
  ['sgbus/sgbus.js', Buffer.from(bundled)],
  ['sgbus/sgbus.cmd', crlf('windows/sgbus.cmd')],
  ['sgbus/README.txt', crlf('windows/README.txt')],
  ['sgbus/LICENSE.txt', Buffer.from(fs.readFileSync(path.join(root, 'LICENSE'), 'utf8').replace(/\r?\n/g, '\r\n'))],
]));

// ---------- beside the apps ----------

const release = path.join(root, 'release', version);
fs.mkdirSync(release, { recursive: true });
const built = ['sgbus', debName, zipName];
for (const f of built) fs.copyFileSync(path.join(dist, f), path.join(release, f));
console.log(`Built sgbus ${version}:`);
for (const f of built) console.log(`  release/${version}/${f}  ${Math.round(fs.statSync(path.join(release, f)).size / 1024)} KB`);
