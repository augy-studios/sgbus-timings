// The bigger offline map (the site's js/map-save.js and api/mappack.js, in step): uwuMaps' "Malaysia,
// Singapore and Brunei" pack, rebuilt monthly on the augy-studios/uwuMaps repository's
// `offline-packs` release. The whole pack, as uwuMaps keeps it, in its parts (archives): the
// basemap, a PMTiles file of the same OpenMapTiles vector tiles as OpenFreeMap's, then Overture's
// buildings and uwuMaps' routing and search data. Explorer's Save the map sheet (map_save.dart)
// offers it beside Singapore's own download. Kept as sgbus_map_pack: { id, build, size, built, at,
// ids }, as the site keeps it (size: every part's together; ids: Android's).
//
// The app fetches each part from the release itself (the site can't: no CORS), in one stream that
// a stopped download carries on from (an HTTP Range from what came), into a file of its own in the
// app's folder. Online the map is OpenFreeMap's weekly one as ever; the basemap is drawn only with
// no connection:
//   - Android: MapLibre reads the file itself (pmtiles://file://), from a copy of the light or dark
//     style whose OpenFreeMap source points at it (styleFor). The style's sprites and label fonts
//     come from a tiny offline region of each style (zoom 0 over Singapore), as Singapore's
//     download keeps them.
//   - Desktop: the map's local server (web/map_server.dart) answers a vector tile it can't fetch
//     or find kept from the file (pmtiles.dart), and the styles, TileJSON, sprites and label
//     fonts from copies kept beside it (extras/).
import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;
import 'package:maplibre_gl/maplibre_gl.dart';
import 'package:path_provider/path_provider.dart';

import '../../data/store.dart';
import '../../data/when.dart';
import '../../i18n/i18n.dart';
import 'live_map.dart';
import 'map_save.dart';
import 'pmtiles.dart';
import 'sg_map.dart';
import 'web/map_prefetch.dart';
import 'web/map_server.dart';
import 'web/tile_cache.dart';

/// One part of the pack (the basemap, "base", or another archive): its size, and its files on the
/// release, in order (one, until it passes 1 GiB).
typedef MapPackArchive = ({String name, int size, List<({String name, int size})> files});

/// What uwuMaps' release says of the pack now: its build, when, and its parts.
class MapPackInfo {
  const MapPackInfo({required this.build, required this.built, required this.archives});
  final String build;
  final String? built;

  /// Every part of the pack, the basemap first, then the rest as the manifest lists them.
  final List<MapPackArchive> archives;

  /// Every part's size together: what the download comes to.
  int get size => archives.fold(0, (a, x) => a + x.size);

  /// The basemap: the vector tiles the map draws.
  MapPackArchive get base => archives.first;

  static final _archiveName = RegExp(r'^[a-z]{1,16}$');

  /// From the release's `<id>.json`; throws a FormatException if it isn't a pack's manifest. Another
  /// part that isn't as it should be is left out; the basemap has to be. In step with archivesOf in
  /// the site's api/mappack.js.
  static MapPackInfo parse(Object? json) {
    final m = json is Map ? json : const {};
    final build = '${m['build']}';
    final archives = m['archives'];
    if (!RegExp(r'^\d{1,20}$').hasMatch(build) || archives is! Map) throw const FormatException('not a pack manifest');
    final base = _archive('base', archives['base']);
    if (base == null) throw const FormatException('the pack\'s basemap isn\'t there, or its parts don\'t add up');
    return MapPackInfo(build: build, built: m['built'] is String ? m['built'] as String : null, archives: [
      base,
      for (final MapEntry(:key, :value) in archives.entries)
        if (key != 'base' && key is String && _archiveName.hasMatch(key)) ?_archive(key, value),
    ]);
  }

  static MapPackArchive? _archive(String name, Object? a) {
    if (a is! Map || a['size'] is! num || a['files'] is! List) return null;
    final files = [
      for (final f in a['files'] as List)
        if (f is Map && f['name'] is String && f['size'] is num && RegExp(r'^[\w.-]+$').hasMatch(f['name'] as String)) (name: f['name'] as String, size: (f['size'] as num).toInt()),
    ];
    final size = (a['size'] as num).toInt();
    if (size <= 0 || files.isEmpty || files.fold<int>(0, (t, f) => t + f.size) != size) return null;
    return (name: name, size: size, files: files);
  }
}

/// A download that couldn't finish, with words for the sheet.
class MapPackException implements Exception {
  const MapPackException(this.message);
  final String message;
  @override
  String toString() => message;
}

class MapPack {
  MapPack._();
  static const metaKey = 'sgbus_map_pack';
  static const id = 'malaysia';
  static const release = 'https://github.com/augy-studios/uwuMaps/releases/download/offline-packs';
  static const userAgent = 'SGBusTimings/1.0 (+https://sgbus.uwuapps.org)';

  static Map<String, dynamic> get meta => Store.I.map(metaKey);
  static bool get saved => meta['build'] is String && meta['at'] is num;

  /// The folder the pack is kept in: the app's own on Android, beside the map's saved folder on
  /// the desktop. Tests set it.
  static Future<Directory> Function() folder = _folder;
  static Future<Directory> _folder() async {
    if (SgMap.inWebView) {
      final saved = Directory(MapServer.instance.cache.savedDir);
      return Directory('${saved.parent.path}${Platform.pathSeparator}${Platform.isWindows ? 'pack' : 'Map pack'}');
    }
    return Directory('${(await getApplicationSupportDirectory()).path}${Platform.pathSeparator}map-pack');
  }

  static String _join(Directory d, String name) => '${d.path}${Platform.pathSeparator}$name';
  static String fileName(String build) => '$id-$build.pmtiles';

  /// The file a part of the pack is kept in: the basemap's is [fileName], which the map reads.
  static String archiveFile(String build, String archive) => archive == 'base' ? fileName(build) : '$id-$build.$archive';

  /// The release's manifest of the pack now.
  static Future<MapPackInfo> catalogue({http.Client? client}) async {
    try {
      final uri = Uri.parse('$release/$id.json');
      final headers = {'User-Agent': userAgent};
      final r = await (client == null ? http.get(uri, headers: headers) : client.get(uri, headers: headers)).timeout(const Duration(seconds: 15));
      if (r.statusCode != 200) throw const FormatException();
      return MapPackInfo.parse(jsonDecode(r.body));
    } catch (_) {
      throw MapPackException(tr('mapSave.packDown', "uwuMaps' map isn't answering right now"));
    }
  }

  // ---------- drawing it ----------

  static String? _lightStyle, _darkStyle;
  static Pmtiles? _reader;
  static Future<Pmtiles?>? _opening;
  static TileCache? _extras;

  /// The style to draw with [dark] on Android with no connection: OpenFreeMap's, its tiles from
  /// the pack. Null when the pack isn't saved, or online (OpenFreeMap's weekly map, as ever).
  static String? styleFor(bool dark, {required bool offline}) => !offline || !saved ? null : (dark ? _darkStyle : _lightStyle);

  /// Reads what drawing the pack needs, once it's saved (at the map's start, and after a
  /// download): the two styles on Android; the server's fallback on the desktop.
  static Future<void> load() async {
    if (!saved) return _unload();
    try {
      final dir = await folder();
      if (SgMap.inWebView) {
        _extras = TileCache(seenDir: _join(dir, 'extras'), savedDir: _join(dir, 'extras'));
        MapServer.fromPack = _fromPack;
      } else {
        _lightStyle = await File(_join(dir, 'style-light.json')).readAsString();
        _darkStyle = await File(_join(dir, 'style-dark.json')).readAsString();
      }
    } catch (_) {
      // Not there (removed by hand): drawn from OpenFreeMap, as without it.
    }
  }

  static Future<void> _unload() async {
    _lightStyle = _darkStyle = null;
    _extras = null;
    if (MapServer.fromPack == _fromPack) MapServer.fromPack = null;
    final r = _reader;
    _reader = null;
    _opening = null;
    await r?.close().catchError((_) {});
  }

  /// The desktop server's fallback: a vector tile from the pack (unzipped), or a style, TileJSON,
  /// sprite or label font from the copies kept with it.
  static Future<Uint8List?> _fromPack(List<String> segments) async {
    if (!saved) return null;
    final tile = TileCache.tileOf(segments);
    if (tile == null) return _extras?.read(segments);
    final reader = await (_opening ??= () async {
      try {
        return _reader = await Pmtiles.open(File(_join(await folder(), fileName(meta['build'] as String))));
      } catch (_) {
        _opening = null;
        return null;
      }
    }());
    try {
      return await reader?.plainTile(tile.z, tile.x, tile.y);
    } catch (_) {
      return null;
    }
  }

  // ---------- downloading it ----------

  /// The download under way, if one is, and how far it's got (null when none is).
  static MapPackDownload? active;
  static final progress = ValueNotifier<({int got, int size, bool starting})?>(null);

  /// Bumped when the pack's saved or removed: the live map's edges follow (LiveMap.edges).
  static final changed = ValueNotifier<int>(0);

  /// What the last download or removal came to, for the sheet.
  static String message = '';

  /// Downloads the pack (only one at a time), keeping what came if it's stopped.
  static Future<void> download({MapPackInfo? info, MapPackDownload? using}) async {
    if (active != null) return;
    final run = active = using ?? MapPackDownload();
    message = '';
    progress.value = (got: 0, size: info?.size ?? 0, starting: true);
    try {
      final done = await run.run(info: info, onProgress: (got, size) => progress.value = (got: got, size: size, starting: false));
      if (done) changed.value++;
      message = done ? '' : tr('mapSave.packStopped', 'Stopped. What came is kept: download it again to carry on from there.');
    } on MapPackException catch (e) {
      message = e.message;
    } finally {
      active = null;
      progress.value = null;
    }
  }

  // ---------- removing it ----------

  /// Takes the pack away: its file, styles and extras, and Android's offline regions for them.
  static Future<void> remove() async {
    final ids = (meta['ids'] as List? ?? const []).whereType<num>().map((n) => n.toInt()).toList();
    Store.I.put(metaKey, null);
    changed.value++;
    await _unload();
    if (!SgMap.inWebView) {
      for (final id in ids) {
        await deleteOfflineRegion(id).catchError((_) {});
      }
    }
    try {
      final dir = await folder();
      if (await dir.exists()) await dir.delete(recursive: true);
    } catch (_) {}
  }
}

/// One download of the pack: [run] fetches what isn't already in, [cancel] stops it and keeps
/// what came.
class MapPackDownload {
  /// A download fetching with clients from [newClient] (the tests' pretend release), and on
  /// Android keeping the styles' sprites and fonts as offline regions unless [regions] is false
  /// (the tests', which have no MapLibre).
  MapPackDownload({http.Client Function()? newClient, this.regions = true})
      : _newClient = newClient ?? http.Client.new,
        _client = (newClient ?? http.Client.new)();
  final http.Client Function() _newClient;
  final bool regions;
  http.Client _client;
  bool _cancelled = false;
  bool get cancelled => _cancelled;
  MapPackInfo? _info;

  /// Android's offline regions for the styles' sprites and fonts, while one downloads.
  Completer<void>? _region;

  /// Stops at once, keeping what came for next time.
  void cancel() {
    _cancelled = true;
    _client.close();
    if (_region?.isCompleted == false) _region!.complete();
  }

  /// Fetches the pack, calling [onProgress] with the bytes in and the whole size as it goes.
  /// True once it's saved; false if cancelled (what came is kept). Throws a MapPackException
  /// with words for the sheet.
  Future<bool> run({MapPackInfo? info, void Function(int got, int size)? onProgress}) async {
    try {
      final got = _info = info ?? await MapPack.catalogue(client: _client);
      return await _run(got, onProgress);
    } on MapPackException {
      if (_cancelled) return false;
      rethrow;
    } on FileSystemException catch (e) {
      if (_cancelled) return false;
      // ENOSPC on Android, macOS and Linux; ERROR_DISK_FULL and ERROR_HANDLE_DISK_FULL on Windows.
      if (const [28, 112, 39].contains(e.osError?.errorCode)) {
        throw MapPackException(tr('mapSave.failed', "Couldn't save the map: {why}", {'why': tr('mapSave.noRoom', "there isn't room for it on this device: it needs about {mb}", {'mb': '${((_info?.size ?? 0) / 1048576).round()} MB'})}));
      }
      throw MapPackException(tr('mapSave.failed', "Couldn't save the map: {why}", {'why': e.message}));
    } catch (e) {
      if (_cancelled) return false;
      throw MapPackException(tr('mapSave.failed', "Couldn't save the map: {why}", {'why': '$e'}));
    } finally {
      _client.close();
    }
  }

  Future<bool> _run(MapPackInfo info, void Function(int got, int size)? onProgress) async {
    final dir = await MapPack.folder();
    await dir.create(recursive: true);
    // Each part into a file of its own, the basemap first, carrying on from what came of each.
    var before = 0, fileNo = 0;
    final fileCount = info.archives.fold<int>(0, (a, x) => a + x.files.length);
    final kept = <String>{};
    for (final archive in info.archives) {
      final done = File(MapPack._join(dir, MapPack.archiveFile(info.build, archive.name)));
      kept.add(done.path);
      if (!(await done.exists() && await done.length() == archive.size)) {
        final part = File('${done.path}.part');
        if (!await _fetch(archive, part, (got) => onProgress?.call(before + got, info.size), fileNo, fileCount)) return false;
        await part.rename(done.path);
      }
      before += archive.size;
      fileNo += archive.files.length;
    }
    onProgress?.call(info.size, info.size);
    final whole = File(MapPack._join(dir, MapPack.fileName(info.build)));
    // A file that isn't a pack (a captive Wi-Fi page saved as one) isn't kept.
    try {
      await (await Pmtiles.open(whole)).close();
    } catch (_) {
      await whole.delete().catchError((_) => whole);
      throw MapPackException(tr('mapSave.rebuilt', 'the map was rebuilt as it came. Download it again.'));
    }
    if (_cancelled) return false;
    final ids = SgMap.inWebView ? const <int>[] : await _androidExtras(dir, whole);
    if (_cancelled) {
      for (final id in ids) {
        await deleteOfflineRegion(id).catchError((_) {});
      }
      return false;
    }
    if (SgMap.inWebView) await _desktopExtras(dir);
    // The build before's file and regions, and any other build's part, once this one's in.
    final keep = {...kept, MapPack._join(dir, 'style-light.json'), MapPack._join(dir, 'style-dark.json'), MapPack._join(dir, 'extras')};
    for (final e in await dir.list().toList()) {
      if (!keep.contains(e.path)) await e.delete(recursive: true).catchError((_) => e);
    }
    for (final old in (MapPack.meta['ids'] as List? ?? const []).whereType<num>()) {
      if (!ids.contains(old.toInt())) await deleteOfflineRegion(old.toInt()).catchError((_) {});
    }
    Store.I.putJson(MapPack.metaKey, {'id': MapPack.id, 'build': info.build, 'size': info.size, 'built': info.built, 'at': When.nowMs(), if (ids.isNotEmpty) 'ids': ids});
    await MapPack.load();
    return true;
  }

  /// Fetches one part of the pack, [archive], into [part], from what's already in it, calling
  /// [onProgress] with its bytes in. Its files are [fileNo] on of the pack's [fileCount], for the
  /// words when one doesn't come. False if cancelled.
  Future<bool> _fetch(MapPackArchive archive, File part, void Function(int got) onProgress, int fileNo, int fileCount) async {
    var have = await part.exists() ? await part.length() : 0;
    if (have > archive.size) {
      await part.delete();
      have = 0;
    }
    final out = await part.open(mode: FileMode.append);
    var shown = DateTime.fromMillisecondsSinceEpoch(0);
    onProgress(have);
    try {
      var start = 0;
      for (final (i, f) in archive.files.indexed) {
        final end = start + f.size;
        if (have < end) {
          final from = have - start;
          final req = http.Request('GET', Uri.parse('${MapPack.release}/${f.name}'))..headers['User-Agent'] = MapPack.userAgent;
          if (from > 0) req.headers['Range'] = 'bytes=$from-';
          final res = await _client.send(req).timeout(const Duration(seconds: 30));
          if (res.statusCode == 404) {
            // That build has been taken down since: start again on the new one.
            await out.close();
            await part.delete().catchError((_) => part);
            throw MapPackException(tr('mapSave.failed', "Couldn't save the map: {why}", {'why': tr('mapSave.rebuilt', 'the map was rebuilt as it came. Download it again.')}));
          }
          if (res.statusCode == 200 && from > 0) {
            // It sent the whole file, not the rest: written again from this file's start.
            await out.truncate(start);
            await out.setPosition(start);
            have = start;
          } else if (res.statusCode != 200 && res.statusCode != 206) {
            throw MapPackException(tr('mapSave.packDown', "uwuMaps' map isn't answering right now"));
          }
          await for (final chunk in res.stream.timeout(const Duration(seconds: 30))) {
            if (_cancelled) break;
            final take = have + chunk.length > end ? end - have : chunk.length;
            await out.writeFrom(chunk, 0, take);
            have += take;
            final now = DateTime.now();
            if (now.difference(shown).inMilliseconds > 200) {
              shown = now;
              onProgress(have);
            }
            if (have >= end) break;
          }
          if (_cancelled) return false;
          if (have < end) throw MapPackException(tr('mapSave.failed', "Couldn't save the map: {why}", {'why': tr('mapSave.pieceFailed', "part {n} of {total} didn't come", {'n': fileNo + i + 1, 'total': fileCount})}));
        }
        start = end;
      }
      onProgress(have);
      return true;
    } on http.ClientException {
      if (_cancelled) return false;
      rethrow;
    } finally {
      await out.close().catchError((_) => out);
    }
  }

  /// Android: the two styles drawing from the file, and a tiny offline region of each for their
  /// sprites and label fonts. Answers the regions' ids.
  Future<List<int>> _androidExtras(Directory dir, File whole) async {
    final ids = <int>[];
    for (final (name, url) in [('style-light.json', LiveMap.styleLight), ('style-dark.json', LiveMap.styleDark)]) {
      final r = await _freshClient().get(Uri.parse(url), headers: {'User-Agent': MapPack.userAgent}).timeout(const Duration(seconds: 20));
      if (r.statusCode != 200) throw MapPackException(tr('mapSave.failed', "Couldn't save the map: {why}", {'why': 'OpenFreeMap ${r.statusCode}'}));
      await File(MapPack._join(dir, name)).writeAsString(packStyle(r.body, whole.path));
      if (_cancelled || !regions) continue;
      final done = _region = Completer<void>();
      final region = await downloadOfflineRegion(
        OfflineRegionDefinition(
          bounds: LatLngBounds(southwest: LatLng(MapSave.box[0], MapSave.box[1]), northeast: LatLng(MapSave.box[2], MapSave.box[3])),
          mapStyleUrl: url,
          minZoom: 0,
          maxZoom: 0,
        ),
        metadata: {'name': 'Map pack extras', 'style': url},
        onEvent: (e) {
          if (e is Success && !done.isCompleted) done.complete();
          // Best-effort: without them, labels may be missing offline, but the streets are there.
          if (e is Error && !done.isCompleted) done.complete();
        },
      );
      ids.add(region.id);
      await done.future;
    }
    return ids;
  }

  /// The desktop: the styles, TileJSON, sprites and label fonts, kept beside the file for the
  /// map's server. Best-effort: the map's cache usually has them too.
  Future<void> _desktopExtras(Directory dir) async {
    final extras = TileCache(seenDir: MapPack._join(dir, 'extras'), savedDir: MapPack._join(dir, 'extras'));
    final client = _freshClient();
    Future<Uint8List?> keep(String url) async {
      final segments = TileCache.segmentsOf(url);
      if (segments == null || _cancelled) return null;
      try {
        final r = await client.get(TileCache.remoteUri(segments), headers: {'User-Agent': TileCache.userAgent}).timeout(const Duration(seconds: 20));
        if (r.statusCode != 200) return null;
        await extras.write(segments, r.bodyBytes, saved: true);
        return r.bodyBytes;
      } catch (_) {
        return null;
      }
    }

    try {
      final styles = <Map<String, dynamic>>[];
      for (final url in [LiveMap.styleLight, LiveMap.styleDark]) {
        final body = await keep(url);
        if (body != null) styles.add(jsonDecode(utf8.decode(body)) as Map<String, dynamic>);
      }
      await keep(MapPrefetch.tileJson);
      final files = MapPrefetch.extrasFor(styles, MapSave.box).files;
      var next = 0;
      Future<void> worker() async {
        while (!_cancelled && next < files.length) {
          await keep(files[next++]);
        }
      }

      await Future.wait([for (var i = 0; i < MapPrefetch.parallel; i++) worker()]);
    } finally {
      client.close();
    }
  }

  // The main client may be closed by a cancel; the extras get their own.
  http.Client _freshClient() {
    if (_cancelled) throw MapPackException(tr('mapSave.packStopped', 'Stopped. What came is kept: download it again to carry on from there.'));
    _client.close();
    return _client = _newClient();
  }
}

/// OpenFreeMap's style [json] with its vector tiles from the pack at [path] (MapLibre's
/// pmtiles://file://), its sprites and fonts as they were.
String packStyle(String json, String path) {
  final style = jsonDecode(json) as Map<String, dynamic>;
  for (final src in ((style['sources'] as Map?) ?? const {}).values) {
    if (src is Map && src['type'] == 'vector' && '${src['url']}'.startsWith('${TileCache.origin}planet')) {
      src.remove('tiles');
      src['url'] = 'pmtiles://${Uri.file(path)}';
    }
  }
  return jsonEncode(style);
}
