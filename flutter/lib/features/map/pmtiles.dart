// A PMTiles v3 reader, just enough for a vector map pack (the site's js/pmtiles-lite.js, in step):
// the header, its directories (gzip or none), and one tile by its zoom, x and y, from a file. For
// the bigger offline map (uwuMaps' Malaysia, Singapore and Brunei pack, map_save.dart), read by the
// desktop map's local server (web/map_server.dart) when the network can't give a tile. Android's
// MapLibre reads the pack itself (pmtiles://file://), so it needn't.
import 'dart:io';
import 'dart:math' as math;
import 'dart:typed_data';

class PmtilesHeader {
  PmtilesHeader._(ByteData v)
      : rootOffset = _u64(v, 8),
        rootLength = _u64(v, 16),
        leafOffset = _u64(v, 40),
        dataOffset = _u64(v, 56),
        internalCompression = v.getUint8(97),
        tileCompression = v.getUint8(98),
        tileType = v.getUint8(99),
        minZoom = v.getUint8(100),
        maxZoom = v.getUint8(101),
        bounds = [v.getInt32(102, Endian.little) / 1e7, v.getInt32(106, Endian.little) / 1e7, v.getInt32(110, Endian.little) / 1e7, v.getInt32(114, Endian.little) / 1e7];

  final int rootOffset, rootLength, leafOffset, dataOffset;
  final int internalCompression, tileCompression, tileType, minZoom, maxZoom;

  /// [west, south, east, north].
  final List<double> bounds;

  static int _u64(ByteData v, int o) => v.getUint32(o, Endian.little) + v.getUint32(o + 4, Endian.little) * 4294967296;

  /// The header of an archive's first [bytes]; throws if it isn't PMTiles v3.
  static PmtilesHeader parse(Uint8List bytes) {
    if (bytes.length < 127 || String.fromCharCodes(bytes.sublist(0, 7)) != 'PMTiles' || bytes[7] != 3) throw const FormatException('not a PMTiles v3 archive');
    return PmtilesHeader._(ByteData.sublistView(bytes, 0, 127));
  }
}

class PmtilesEntry {
  PmtilesEntry(this.tileId);
  final int tileId;
  int offset = 0, length = 0, runLength = 0;
}

/// A tile's ID: every tile of the zooms before it, then its place along the zoom's Hilbert curve.
int pmtilesTileId(int z, int x, int y) {
  var acc = (math.pow(4, z).toInt() - 1) ~/ 3;
  var tx = x, ty = y;
  for (var s = z == 0 ? 0 : 1 << (z - 1); s >= 1; s >>= 1) {
    final rx = (tx & s) > 0 ? 1 : 0;
    final ry = (ty & s) > 0 ? 1 : 0;
    acc += s * s * ((3 * rx) ^ ry);
    if (ry == 0) {
      if (rx == 1) {
        tx = s - 1 - tx;
        ty = s - 1 - ty;
      }
      final t = tx;
      tx = ty;
      ty = t;
    }
  }
  return acc;
}

/// A directory's entries, from its bytes once inflated.
List<PmtilesEntry> pmtilesDirectory(Uint8List bytes) {
  var at = 0;
  int next() {
    var value = 0, scale = 1;
    while (true) {
      final b = bytes[at++];
      value += (b & 0x7f) * scale;
      if (b < 0x80) return value;
      scale *= 128;
    }
  }

  final n = next();
  final entries = <PmtilesEntry>[];
  var id = 0;
  for (var i = 0; i < n; i++) {
    id += next();
    entries.add(PmtilesEntry(id));
  }
  for (final e in entries) {
    e.runLength = next();
  }
  for (final e in entries) {
    e.length = next();
  }
  for (var i = 0; i < n; i++) {
    final v = next();
    entries[i].offset = v == 0 && i > 0 ? entries[i - 1].offset + entries[i - 1].length : v - 1;
  }
  return entries;
}

/// The entry for a tile: one whose run covers it, or a leaf directory's to look in; null for none.
PmtilesEntry? pmtilesFind(List<PmtilesEntry> entries, int tileId) {
  var lo = 0, hi = entries.length - 1;
  while (lo <= hi) {
    final mid = (lo + hi) >> 1;
    final d = tileId - entries[mid].tileId;
    if (d > 0) {
      lo = mid + 1;
    } else if (d < 0) {
      hi = mid - 1;
    } else {
      return entries[mid];
    }
  }
  if (hi >= 0) {
    final e = entries[hi];
    if (e.runLength == 0 || tileId - e.tileId < e.runLength) return e;
  }
  return null;
}

/// A pack on disk, opened once and read tile by tile.
class Pmtiles {
  Pmtiles._(this._file, this.header, this._root);
  final RandomAccessFile _file;
  final PmtilesHeader header;
  final List<PmtilesEntry> _root;
  final Map<int, List<PmtilesEntry>> _leaves = {};
  Future<void> _reading = Future.value();

  static Future<Pmtiles> open(File file) async {
    final raf = await file.open();
    final first = await raf.read(16384);
    final h = PmtilesHeader.parse(first);
    final rootBytes = h.rootOffset + h.rootLength <= first.length
        ? Uint8List.sublistView(first, h.rootOffset, h.rootOffset + h.rootLength)
        : await (raf..setPositionSync(h.rootOffset)).read(h.rootLength);
    return Pmtiles._(raf, h, pmtilesDirectory(_inflate(rootBytes, h.internalCompression)));
  }

  static Uint8List _inflate(Uint8List bytes, int compression) {
    if (compression == 0 || compression == 1) return bytes;
    if (compression != 2) throw FormatException('compression $compression isn\'t read here');
    return Uint8List.fromList(gzip.decode(bytes));
  }

  // One read at a time: the file's position is shared.
  Future<Uint8List> _bytes(int offset, int length) {
    final done = _reading.then((_) async {
      await _file.setPosition(offset);
      return _file.read(length);
    });
    _reading = done.then((_) {}, onError: (_) {});
    return done;
  }

  /// A tile's bytes as stored (gzip for these packs, header.tileCompression 2), or null.
  Future<Uint8List?> tile(int z, int x, int y) async {
    if (z < header.minZoom || z > header.maxZoom) return null;
    final id = pmtilesTileId(z, x, y);
    var entries = _root;
    for (var depth = 0; depth < 4; depth++) {
      final e = pmtilesFind(entries, id);
      if (e == null) return null;
      if (e.runLength > 0) return _bytes(header.dataOffset + e.offset, e.length);
      final key = e.offset;
      entries = _leaves[key] ??= pmtilesDirectory(_inflate(await _bytes(header.leafOffset + e.offset, e.length), header.internalCompression));
      if (_leaves.length > 64) _leaves.remove(_leaves.keys.first);
    }
    return null;
  }

  /// The tile as a vector tile's protobuf, unzipped where it was zipped.
  Future<Uint8List?> plainTile(int z, int x, int y) async {
    final t = await tile(z, x, y);
    if (t == null) return null;
    return header.tileCompression == 2 ? Uint8List.fromList(gzip.decode(t)) : t;
  }

  Future<void> close() => _file.close();
}
