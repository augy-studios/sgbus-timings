// The bigger offline map in the app (features/map/map_pack.dart): uwuMaps' manifest read, a
// download from a pretend release that's stopped partway, kept, and carried on with only the rest
// fetched, the styles drawing from the file (pmtiles://file://), the desktop server's fallback
// answering a tile from it, and Remove taking it all away.
import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:sgbus_timings/data/store.dart';
import 'package:sgbus_timings/features/map/live_map.dart';
import 'package:sgbus_timings/features/map/map_pack.dart';
import 'package:sgbus_timings/features/map/pmtiles.dart';
import 'package:maplibre_gl/maplibre_gl.dart';
import 'package:sgbus_timings/features/map/web/map_commands.dart';
import 'package:sgbus_timings/features/map/web/map_server.dart';

List<int> varint(int v) {
  final out = <int>[];
  while (v >= 0x80) {
    out.add((v & 0x7f) | 0x80);
    v ~/= 128;
  }
  return out..add(v);
}

/// A PMTiles v3 file with one gzipped tile at 14/12918/8132 (Raffles Place), padded to [size].
Uint8List tinyPack(List<int> tile, int size) {
  final gz = gzip.encode(tile);
  final dir = [...varint(1), ...varint(pmtilesTileId(14, 12918, 8132)), ...varint(1), ...varint(gz.length), ...varint(1)];
  final h = ByteData(127);
  for (final (i, c) in 'PMTiles'.codeUnits.indexed) {
    h.setUint8(i, c);
  }
  h.setUint8(7, 3);
  void u64(int o, int v) => h.setUint32(o, v, Endian.little);
  u64(8, 127);
  u64(16, dir.length);
  u64(56, 127 + dir.length);
  h.setUint8(97, 1);
  h.setUint8(98, 2);
  h.setUint8(99, 1);
  h.setUint8(101, 14);
  final bytes = Uint8List(size)..setAll(0, h.buffer.asUint8List());
  bytes.setAll(127, dir);
  bytes.setAll(127 + dir.length, gz);
  return bytes;
}

void main() {
  const style = '{"version":8,"sprite":"https://tiles.openfreemap.org/sprites/ofm_f384/ofm","glyphs":"https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",'
      '"sources":{"openmaptiles":{"type":"vector","url":"https://tiles.openfreemap.org/planet"},"ne2_shaded":{"type":"raster","tiles":["https://tiles.openfreemap.org/natural_earth/ne2sr/{z}/{x}/{y}.png"]}},"layers":[]}';
  final tile = [0x1a, 0x05, 0x0a, 0x03, 0x72, 0x6f, 0x61];
  const size = 300000;
  final file = tinyPack(tile, size);
  const build = '47024976063';
  final manifest = {
    'id': 'malaysia',
    'build': build,
    'built': '2026-12-01T00:00:00Z',
    'archives': {
      'base': {
        'size': size,
        'files': [
          {'name': 'malaysia-$build.base.000', 'size': size},
        ],
      },
    },
  };

  late Directory dir;
  var fetched = 0; // bytes of the file sent
  final ranges = <String?>[];

  // The release: the manifest, the file in chunks of 10,000 (honouring Range), and the styles.
  MockClient release() => MockClient.streaming((req, _) async {
        final url = req.url.toString();
        if (url == '${MapPack.release}/malaysia.json') return http.StreamedResponse(Stream.value(utf8.encode(jsonEncode(manifest))), 200);
        if (url == '${MapPack.release}/malaysia-$build.base.000') {
          final range = req.headers['Range'];
          ranges.add(range);
          final from = range == null ? 0 : int.parse(RegExp(r'bytes=(\d+)-').firstMatch(range)![1]!);
          Stream<List<int>> chunks() async* {
            for (var at = from; at < size; at += 10000) {
              final piece = file.sublist(at, at + 10000 > size ? size : at + 10000);
              fetched += piece.length;
              yield piece;
              await Future<void>.delayed(Duration.zero);
            }
          }

          return http.StreamedResponse(chunks(), range == null ? 200 : 206);
        }
        if (url == LiveMap.styleLight || url == LiveMap.styleDark) return http.StreamedResponse(Stream.value(utf8.encode(style)), 200);
        return http.StreamedResponse(const Stream.empty(), 404);
      });

  setUp(() async {
    Store.memory({});
    dir = await Directory.systemTemp.createTemp('sgbus-pack');
    MapPack.folder = () async => dir;
    fetched = 0;
    ranges.clear();
  });
  tearDown(() async {
    MapServer.fromPack = null;
    if (await dir.exists()) await dir.delete(recursive: true);
  });

  test('the manifest: its build, size and parts; not one that doesn\'t add up', () {
    final info = MapPackInfo.parse(manifest);
    expect(info.build, build);
    expect(info.size, size);
    expect(info.files.single.name, 'malaysia-$build.base.000');
    expect(() => MapPackInfo.parse({'build': 'x'}), throwsFormatException);
    expect(() => MapPackInfo.parse({...manifest, 'archives': {'base': {'size': 5, 'files': [{'name': 'a', 'size': 4}]}}}), throwsFormatException);
  });

  test('the style draws its vector tiles from the file, the rest as it was', () {
    final s = jsonDecode(packStyle(style, '/data/map-pack/malaysia-1.pmtiles')) as Map;
    expect(s['sources']['openmaptiles']['url'], 'pmtiles://file:///data/map-pack/malaysia-1.pmtiles');
    expect(s['sources']['ne2_shaded']['tiles'], isNotEmpty);
    expect(s['glyphs'], contains('tiles.openfreemap.org/fonts'));
  });

  test('stopped partway, kept; carried on, only the rest fetched; saved, drawn from; removed', () async {
    // Stopped once some has come.
    final first = MapPackDownload(newClient: release, regions: false);
    final stopped = await first.run(onProgress: (got, _) {
      if (got > 0) first.cancel();
    });
    expect(stopped, isFalse);
    expect(MapPack.saved, isFalse);
    final part = File('${dir.path}/malaysia-$build.pmtiles.part');
    final kept = await part.length();
    expect(kept, inInclusiveRange(10000, size - 1));

    // Again: from where it was.
    fetched = 0;
    expect(LiveMap.edges.minZoom, 9, reason: 'not saved: Singapore\'s edges');
    final bumps = MapPack.changed.value;
    await MapPack.download(using: MapPackDownload(newClient: release, regions: false));
    expect(MapPack.message, isEmpty);
    expect(ranges.last, 'bytes=$kept-');
    expect(fetched, size - kept);
    expect(MapPack.saved, isTrue);
    expect(MapPack.meta['build'], build);
    expect(MapPack.meta['size'], size);
    // The live map's edges widen to the pack's, and it's told.
    expect(MapPack.changed.value, bumps + 1);
    expect(LiveMap.edges.minZoom, 4);
    expect(LiveMap.edges.bounds.southwest, const LatLng(0.7, 99));
    expect(LiveMap.edges.bounds.northeast, const LatLng(7.6, 119.5));
    expect(await part.exists(), isFalse);
    expect(await File('${dir.path}/malaysia-$build.pmtiles').readAsBytes(), file);

    // Offline on Android: the style from the file; online: OpenFreeMap's, as ever.
    expect(MapPack.styleFor(false, offline: true), contains('pmtiles://file://'));
    expect(MapPack.styleFor(true, offline: true), contains('/malaysia-$build.pmtiles'));
    expect(MapPack.styleFor(false, offline: false), isNull);

    // The desktop server's fallback: the tile, unzipped; none outside it.
    expect(MapServer.fromPack, isNull, reason: 'only on the desktop');
    // Removed: the file, the styles and the record.
    await MapPack.remove();
    expect(MapPack.saved, isFalse);
    expect(await dir.exists(), isFalse);
    expect(MapPack.styleFor(false, offline: true), isNull);
    expect(LiveMap.edges.minZoom, 9, reason: 'Singapore\'s edges again');
    expect(LiveMap.edges.bounds.northeast, const LatLng(1.8, 104.5));
  });

  test('the desktop map is sent its new edges as one command', () {
    expect(MapCommands.limits(minZoom: 4, bounds: LatLngBounds(southwest: const LatLng(0.7, 99), northeast: const LatLng(7.6, 119.5))), {
      'cmd': 'limits',
      'minZoom': 4.0,
      'bounds': [
        [0.7, 99.0],
        [7.6, 119.5],
      ],
    });
  });

  test('a build taken down as it came: started again, nothing half kept', () async {
    final gone = MockClient((req) async => req.url.path.endsWith('.json') ? http.Response(jsonEncode(manifest), 200) : http.Response('', 404));
    await MapPack.download(using: MapPackDownload(newClient: () => gone, regions: false));
    expect(MapPack.message, contains('rebuilt'));
    expect(MapPack.saved, isFalse);
    expect(await File('${dir.path}/malaysia-$build.pmtiles.part').exists(), isFalse);
  });
}
