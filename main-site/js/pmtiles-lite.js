// A PMTiles v3 reader, just enough for a vector map pack (github.com/protomaps/PMTiles, spec v3):
// the header, its directories (gzip or none), and one tile by its zoom, x and y, from any
// getBytes(offset, length) that answers an ArrayBuffer. For the bigger offline map (uwuMaps'
// Malaysia, Singapore and Brunei pack, js/map-save.js), read by sw.js when the network can't give a
// tile. The same reading as the app's lib/features/map/pmtiles.dart, in step.
//
// PmtilesLite.open(getBytes) answers { header, tile(z, x, y) }, tile answering the tile's bytes as
// stored (gzip for these packs, header.tileCompression 2) or null where the pack has none.
// Usable from a page or a worker (importScripts): exports go on self.
(function () {
  const HEADER_BYTES = 127;
  const ROOT_FETCH = 16384;

  const u64 = (v, o) => v.getUint32(o, true) + v.getUint32(o + 4, true) * 2 ** 32;

  function header(buf) {
    const v = new DataView(buf);
    const magic = String.fromCharCode(...new Uint8Array(buf, 0, 7));
    if (magic !== 'PMTiles' || v.getUint8(7) !== 3) throw new Error('not a PMTiles v3 archive');
    return {
      rootOffset: u64(v, 8), rootLength: u64(v, 16),
      leafOffset: u64(v, 40), dataOffset: u64(v, 56),
      internalCompression: v.getUint8(97), tileCompression: v.getUint8(98), tileType: v.getUint8(99),
      minZoom: v.getUint8(100), maxZoom: v.getUint8(101),
      bounds: [v.getInt32(102, true) / 1e7, v.getInt32(106, true) / 1e7, v.getInt32(110, true) / 1e7, v.getInt32(114, true) / 1e7],
    };
  }

  // gzip (2) or none (1): the directories' compression.
  async function inflate(buf, compression) {
    if (compression === 1 || compression === 0) return buf;
    if (compression !== 2) throw new Error(`compression ${compression} isn't read here`);
    const stream = new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'));
    return new Response(stream).arrayBuffer();
  }

  // Unsigned varints, read with multiplication: offsets pass 2^32.
  function reader(bytes) {
    let at = 0;
    return () => {
      let value = 0;
      let scale = 1;
      for (;;) {
        const b = bytes[at++];
        value += (b & 0x7f) * scale;
        if (b < 0x80) return value;
        scale *= 128;
      }
    };
  }

  function directory(buf) {
    const next = reader(new Uint8Array(buf));
    const n = next();
    const entries = new Array(n);
    let id = 0;
    for (let i = 0; i < n; i++) { id += next(); entries[i] = { tileId: id, offset: 0, length: 0, runLength: 0 }; }
    for (let i = 0; i < n; i++) entries[i].runLength = next();
    for (let i = 0; i < n; i++) entries[i].length = next();
    for (let i = 0; i < n; i++) {
      const v = next();
      entries[i].offset = v === 0 && i > 0 ? entries[i - 1].offset + entries[i - 1].length : v - 1;
    }
    return entries;
  }

  // The entry for a tile: one whose run covers it, or a leaf directory's to look in; null for none.
  function find(entries, tileId) {
    let lo = 0;
    let hi = entries.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      const d = tileId - entries[mid].tileId;
      if (d > 0) lo = mid + 1;
      else if (d < 0) hi = mid - 1;
      else return entries[mid];
    }
    if (hi >= 0) {
      const e = entries[hi];
      if (e.runLength === 0) return e;
      if (tileId - e.tileId < e.runLength) return e;
    }
    return null;
  }

  // A tile's ID: every tile of the zooms before it, then its place along the zoom's Hilbert curve.
  function tileId(z, x, y) {
    if (z > 26) throw new Error('zoom too deep');
    let acc = (4 ** z - 1) / 3;
    let tx = x;
    let ty = y;
    for (let s = 2 ** (z - 1); s >= 1; s /= 2) {
      const rx = (tx & s) > 0 ? 1 : 0;
      const ry = (ty & s) > 0 ? 1 : 0;
      acc += s * s * ((3 * rx) ^ ry);
      if (ry === 0) {
        if (rx === 1) { tx = s - 1 - tx; ty = s - 1 - ty; }
        const t = tx; tx = ty; ty = t;
      }
    }
    return acc;
  }

  async function open(getBytes) {
    const first = await getBytes(0, ROOT_FETCH);
    const h = header(first.slice(0, HEADER_BYTES));
    const rootBuf = h.rootOffset + h.rootLength <= first.byteLength
      ? first.slice(h.rootOffset, h.rootOffset + h.rootLength)
      : await getBytes(h.rootOffset, h.rootLength);
    const root = directory(await inflate(rootBuf, h.internalCompression));
    const leaves = new Map(); // a few leaf directories read, kept
    async function leaf(offset, length) {
      const key = `${offset}:${length}`;
      if (!leaves.has(key)) {
        if (leaves.size > 64) leaves.delete(leaves.keys().next().value);
        leaves.set(key, getBytes(h.leafOffset + offset, length).then((b) => inflate(b, h.internalCompression)).then(directory));
      }
      return leaves.get(key);
    }
    async function tile(z, x, y) {
      if (z < h.minZoom || z > h.maxZoom) return null;
      const id = tileId(z, x, y);
      let entries = root;
      for (let depth = 0; depth < 4; depth++) {
        const e = find(entries, id);
        if (!e) return null;
        if (e.runLength > 0) return getBytes(h.dataOffset + e.offset, e.length);
        entries = await leaf(e.offset, e.length);
      }
      return null;
    }
    return { header: h, tile };
  }

  self.PmtilesLite = { open, tileId, header, directory, find };
})();
