// The PMTiles reader (features/map/pmtiles.dart): tile IDs as the spec's own tests have them, and
// with PMTILES=<a pack's base file> (uwuMaps' singapore-<build>.base.000), tiles read from a
// real pack, each a vector tile once unzipped, and none outside it.
import 'dart:io';
import 'dart:typed_data';

import 'package:flutter_test/flutter_test.dart';
import 'package:sgbus_timings/features/map/pmtiles.dart';

void main() {
  test('tile IDs, as the spec\'s tests have them', () {
    expect(pmtilesTileId(0, 0, 0), 0);
    expect(pmtilesTileId(1, 0, 0), 1);
    expect(pmtilesTileId(1, 0, 1), 2);
    expect(pmtilesTileId(1, 1, 1), 3);
    expect(pmtilesTileId(1, 1, 0), 4);
    expect(pmtilesTileId(2, 0, 0), 5);
    expect(pmtilesTileId(12, 3423, 1763), 19078479);
  });

  test('a directory: deltas, runs, lengths and offsets one after the other', () {
    // Two entries, IDs 5 and 6, runs 1 and 1, lengths 10 and 20, offsets 0 and "after the last".
    final e = pmtilesDirectory(Uint8List.fromList([2, 5, 1, 1, 1, 10, 20, 1, 0]));
    expect([for (final x in e) x.tileId], [5, 6]);
    expect([for (final x in e) x.offset], [0, 10]);
    expect(pmtilesFind(e, 6)?.length, 20);
    expect(pmtilesFind(e, 7), isNull);
  });

  final pack = Platform.environment['PMTILES'];
  test('a real pack: Singapore\'s tiles, and none outside it', () async {
    final p = await Pmtiles.open(File(pack!));
    expect(p.header.maxZoom, 14);
    for (final (z, x, y) in [(0, 0, 0), (9, 403, 254), (14, 12918, 8132)]) {
      final t = await p.plainTile(z, x, y);
      expect(t, isNotNull, reason: '$z/$x/$y');
      expect(t![0], 0x1a, reason: 'a vector tile\'s first layer');
    }
    expect(await p.tile(14, 14552, 6451), isNull, reason: 'Tokyo');
    await p.close();
  }, skip: pack == null ? 'set PMTILES to a pack' : false);
}
