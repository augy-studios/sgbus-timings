// The bigger offline map (3 December 2026): uwuMaps' "Malaysia, Singapore and Brunei" pack, built
// monthly on the augy-studios/uwuMaps repository's `offline-packs` release (its .github/workflows/
// offline-packs.yml). The whole pack, as uwuMaps keeps it, in its parts: the basemap (the same
// OpenMapTiles vector tiles as OpenFreeMap's, one PMTiles file), Overture's buildings (PMTiles), and
// uwuMaps' routing and search data. The live map offline draws the basemap (js/map-save.js, read by
// sw.js): Singapore, Malaysia and Brunei, where the Singapore download keeps Singapore alone.
//
//   GET /api/mappack                             { id, name, build, built, size, part, archives }
//     size: every part's together; archives: [{ name, size }], the basemap ("base") first
//   GET /api/mappack?part=N&v=build[&a=archive]  bytes N*part to (N+1)*part-1 of that build's
//     archive (the basemap when a is left out)
//
// A page can't fetch the release itself: GitHub's downloads send no CORS headers. So it comes
// through here in pieces of 4 MiB, under Vercel's 4.5 MB response limit, which also lets a stopped
// download carry on where it was, as uwuMaps' own /api/mappack does. A piece's address names its
// build, and a build's files never change, so the CDN keeps a piece for good. The release keeps the
// build before the newest too, so a download under way can finish; once its build is gone, its
// pieces answer 409, and the page starts again.
//
// Not an open proxy: only this one pack's files, on that one release. The apps fetch the files
// from the release themselves (flutter/lib/features/map/map_pack.dart).

const RELEASE = process.env.MAP_RELEASE_URL || 'https://github.com/augy-studios/uwuMaps/releases/download/offline-packs';
export const PACK = { id: 'malaysia', name: 'Malaysia, Singapore and Brunei' };
export const PART_SIZE = 4 * 1024 * 1024;
// Each release file but the last: a multiple of PART_SIZE, so no piece spans two files.
const FILE_SIZE = 1024 * 1024 * 1024;
// An archive's name, as the release's files carry it: malaysia-<build>.<archive>.000.
const ARCHIVE = /^[a-z]{1,16}$/;
const USER_AGENT = 'SGBusTimings/1.0 (+https://sgbus.uwuapps.org)';

async function manifest() {
  const res = await fetch(`${RELEASE}/${PACK.id}.json`, { headers: { 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error(`${PACK.id}.json answered ${res.status}`);
  const m = await res.json();
  if (!/^\d+$/.test(String(m.build)) || !m.archives?.base?.size) throw new Error(`${PACK.id}.json is not a manifest`);
  return m;
}

// Every part of the pack, the basemap first, then the rest as the manifest lists them. In step with
// MapPackInfo.parse in flutter/lib/features/map/map_pack.dart.
export function archivesOf(m) {
  const names = Object.keys(m.archives).filter((name) => ARCHIVE.test(name) && Number.isSafeInteger(m.archives[name]?.size) && m.archives[name].size > 0);
  return ['base', ...names.filter((name) => name !== 'base')].map((name) => ({ name, size: m.archives[name].size }));
}

export default async function handler(req, res) {
  const { part: partText, v, a = 'base' } = req.query;
  try {
    if (partText == null) {
      const m = await manifest();
      // A few minutes, so a rebuild reaches phones the same day.
      res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=600');
      const archives = archivesOf(m);
      const size = archives.reduce((sum, x) => sum + x.size, 0);
      return res.status(200).json({ ...PACK, build: String(m.build), built: m.built || null, size, part: PART_SIZE, archives });
    }
    const part = Number(partText);
    if (!Number.isInteger(part) || part < 0 || part > 16384 || !/^\d{1,20}$/.test(String(v)) || !ARCHIVE.test(String(a))) {
      return res.status(400).json({ error: 'A whole part number is needed, with v the build and a the archive' });
    }
    const start = part * PART_SIZE;
    const file = `${PACK.id}-${v}.${a}.${String(Math.floor(start / FILE_SIZE)).padStart(3, '0')}`;
    const from = start % FILE_SIZE;
    const upstream = await fetch(`${RELEASE}/${file}`, {
      headers: { 'User-Agent': USER_AGENT, Range: `bytes=${from}-${from + PART_SIZE - 1}` },
      signal: AbortSignal.timeout(30000),
    });
    if (upstream.status === 416) return res.status(416).json({ error: 'That part is past the end of the file' });
    if (upstream.status === 404) {
      // That build has been taken down: start again.
      res.setHeader('Cache-Control', 'no-store');
      return res.status(409).json({ error: 'The map has been rebuilt since. Start again.' });
    }
    if (upstream.status !== 206 && upstream.status !== 200) {
      res.setHeader('Cache-Control', 'no-store');
      return res.status(502).json({ error: `The map file answered ${upstream.status}` });
    }
    let body = Buffer.from(await upstream.arrayBuffer());
    // A server that ignores Range sends the lot: cut out the piece.
    if (upstream.status === 200) body = body.subarray(from, from + PART_SIZE);
    if (!body.length) return res.status(416).json({ error: 'That part is past the end of the file' });
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    return res.status(200).send(body);
  } catch (err) {
    console.warn('mappack failed:', err.message);
    res.setHeader('Cache-Control', 'no-store');
    return res.status(502).json({ error: 'The map file is not answering right now' });
  }
}
