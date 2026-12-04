// Singapore's map saved for offline, from Explorer's Save the map button (the site's
// js/map-save.js): every OpenFreeMap vector tile over Singapore, from the zoom the live map opens
// out to (9) to the closest OpenFreeMap goes (14, drawn closer in from those), with the style,
// sprites and label fonts, so the live map shows the streets with no connection, on a trip or a
// walk. MapLibre keeps it as an offline region (its own database, never trimmed), in the light
// and the dark style; Remove deletes both. Kept as sgbus_map_saved: { at, ids, bytes, week, capped }.
//
// Within OpenFreeMap's terms for an app's offline download: one that comes to maxBytes stops there
// and keeps what it has. Its tiles are at a new address every week (its TileJSON names them): the one
// used is kept with the download, and once a newer one's out, the sheet says so and Update map fetches
// that week's, keeping the old until the new one's in.
//
// On the desktop, whose map is MapLibre GL JS in a WebView (sg_map.dart), there are no MapLibre
// offline regions: the same download (the same box, zooms and limits, as the site's
// js/map-save.js counts them) goes into the map's own disk cache instead (web/map_prefetch.dart),
// where its local server finds it with no connection. The sheet is the same.
//
// Below it, the sheet offers the bigger download, uwuMaps' whole Malaysia, Singapore and Brunei pack
// (map_pack.dart), as the site's does.
import 'dart:async';
import 'dart:convert';

import 'package:material_ui/material_ui.dart';
import 'package:http/http.dart' as http;
import 'package:maplibre_gl/maplibre_gl.dart';

import '../../api/net.dart';
import '../../data/store.dart';
import '../../data/when.dart';
import '../../i18n/i18n.dart';
import '../../theme/theme.dart';
import 'live_map.dart';
import 'map_pack.dart';
import 'sg_map.dart';
import 'web/map_prefetch.dart';
import 'web/map_server.dart';

class MapSave {
  MapSave._();
  static const metaKey = 'sgbus_map_saved';
  // Singapore and the Johor Bahru stops its buses cross to: [south, west, north, east].
  static const box = [1.15, 103.55, 1.5, 104.1];
  static const minZoom = 9.0;
  static const maxZoom = 14.0;
  static const tileJson = 'https://tiles.openfreemap.org/planet';

  // OpenFreeMap's limit for one download, stopped this far short of it, as tiles already asked for
  // are still coming in.
  static const maxBytes = 50 * 1024 * 1024;
  static const bytesMargin = 1024 * 1024;

  static Map<String, dynamic> get meta => Store.I.map(metaKey);
  static bool get saved => meta['at'] is num;

  /// Whether either map is kept for offline: Singapore's, or the bigger pack.
  static bool get anySaved => saved || MapPack.saved;

  static Future<void> open(BuildContext context) => showModalBottomSheet<void>(
        context: context,
        isScrollControlled: true,
        builder: (_) => const _SaveSheet(),
      );
}

class _SaveSheet extends StatefulWidget {
  const _SaveSheet();

  @override
  State<_SaveSheet> createState() => _SaveSheetState();
}

class _SaveSheetState extends State<_SaveSheet> {
  double? _progress; // while downloading
  int _bytes = 0;
  String _message = '';
  bool _cancelled = false;
  bool _updating = false;
  bool _capped = false;
  String? _week; // this week's tiles, as OpenFreeMap names them
  bool _newer = false;
  final List<int> _ids = [];
  Completer<void>? _current;
  MapPrefetch? _prefetch; // the desktop's download, while it runs

  // The bigger pack's download: the app's, not the sheet's, so it keeps going with the sheet shut
  // and shows again when it's opened (MapPack.active and its progress).
  MapPackDownload? get _pack => MapPack.active;
  bool get _packStarting => MapPack.progress.value?.starting ?? false;
  int get _packGot => MapPack.progress.value?.got ?? 0;
  int get _packSize => MapPack.progress.value?.size ?? 0;
  String get _packMessage => MapPack.message;
  MapPackInfo? _packInfo; // the release's now, for its size and whether it's been rebuilt

  @override
  void initState() {
    super.initState();
    MapPack.progress.addListener(_packChanged);
    if (_pack == null) MapPack.message = '';
    _checkWeek();
    _checkPack();
    _mendSize();
  }

  /// The most the offline regions [ids] keep, as MapLibre counts them. The light and dark styles
  /// share their tiles, so the biggest, not their sum.
  static Future<int> _regionsSize(Iterable<int> ids) async {
    var most = 0;
    for (final id in ids) {
      try {
        final s = await getOfflineRegionStatus(id);
        if (s.completedResourceSize > most) most = s.completedResourceSize;
      } catch (_) {
        // Gone, or not answering: the others say.
      }
    }
    return most;
  }

  /// A map saved on Android before its size was kept right shows 0 MB: asked of its regions again.
  Future<void> _mendSize() async {
    final m = MapSave.meta;
    final ids = (m['ids'] as List? ?? const []).whereType<num>().map((n) => n.toInt()).toList();
    if (!MapSave.saved || SgMap.inWebView || ids.isEmpty || ((m['bytes'] as num?) ?? 0) > 0) return;
    final bytes = await _regionsSize(ids);
    if (bytes <= 0) return;
    Store.I.putJson(MapSave.metaKey, {...m, 'bytes': bytes});
    if (mounted) setState(() {});
  }

  @override
  void dispose() {
    MapPack.progress.removeListener(_packChanged);
    super.dispose();
  }

  void _packChanged() {
    if (mounted) setState(() {});
  }

  Future<void> _checkPack() async {
    if (Net.off.value) return;
    try {
      final info = await MapPack.catalogue();
      if (mounted) setState(() => _packInfo = info);
    } catch (_) {
      // Its size is guessed, and whether it's been rebuilt isn't known.
    }
  }

  /// Whether the release has more than the pack saved: a newer build, or the same one with parts
  /// that weren't saved (before the whole pack was downloaded). The site's packHtml, in step.
  bool _packNewer(Map<String, dynamic> m) => _packInfo != null && (_packInfo!.build != m['build'] || _packInfo!.size != m['size']);

  Future<void> _downloadPack() async {
    if (Net.off.value) {
      setState(() => MapPack.message = tr('mapSave.offline', 'Saving the map needs a connection.'));
      return;
    }
    await MapPack.download(info: _packInfo);
  }

  Future<void> _removePack() async {
    await MapPack.remove();
    if (mounted) setState(() => MapPack.message = tr('mapSave.removed', 'Removed. The map keeps what you look at, as before.'));
  }

  static Future<String?> _thisWeek() async {
    try {
      final r = await http.get(Uri.parse(MapSave.tileJson)).timeout(const Duration(seconds: 15));
      if (r.statusCode != 200) return null;
      final tiles = (jsonDecode(r.body) as Map)['tiles'] as List?;
      return tiles == null || tiles.isEmpty ? null : '${tiles.first}';
    } catch (_) {
      return null; // Offline: the map saved still works.
    }
  }

  Future<void> _checkWeek() async {
    if (!MapSave.saved || Net.off.value) return;
    final week = await _thisWeek();
    if (!mounted || week == null) return;
    setState(() {
      _week = week;
      _newer = MapSave.meta['week'] != week;
    });
  }

  // Stops what's under way at once, rather than when it would have finished.
  Future<void> _cancel() async {
    setState(() => _cancelled = true);
    if (_current?.isCompleted == false) _current!.complete();
    _prefetch?.cancel();
  }

  String _mb(num bytes) => '${(bytes / (1024 * 1024)).toStringAsFixed(bytes < 10 * 1024 * 1024 ? 1 : 0)} MB';

  Future<void> _download() async {
    if (Net.off.value) {
      setState(() => _message = tr('mapSave.offline', 'Saving the map needs a connection.'));
      return;
    }
    setState(() {
      _progress = 0;
      _message = '';
      _cancelled = false;
      _capped = false;
      _updating = MapSave.saved;
      _bytes = 0;
    });
    if (SgMap.inWebView) return _downloadOnDesktop();
    final ids = _ids..clear();
    try {
      final week = _week ?? await _thisWeek();
      // Light and dark, one after the other: the second's tiles are the first's, so it's mostly
      // its style and sprites.
      for (final (k, style) in [LiveMap.styleLight, LiveMap.styleDark].indexed) {
        final done = _current = Completer<void>();
        int? regionId;
        final region = await downloadOfflineRegion(
          OfflineRegionDefinition(
            bounds: LatLngBounds(southwest: LatLng(MapSave.box[0], MapSave.box[1]), northeast: LatLng(MapSave.box[2], MapSave.box[3])),
            mapStyleUrl: style,
            minZoom: MapSave.minZoom,
            maxZoom: MapSave.maxZoom,
          ),
          metadata: {'name': 'Singapore', 'style': style},
          onEvent: (e) {
            if (!mounted) return;
            if (e is InProgress) {
              setState(() {
                _progress = (k + e.progress / 100) / 2;
                // The dark style's count starts again from 0 (its start says 0, and its tiles,
                // the light one's, are mostly kept already): the most either has come to.
                if (e.completedResourceSize > _bytes) _bytes = e.completedResourceSize;
              });
              // At OpenFreeMap's limit: stopped there, keeping what it has.
              if (e.completedResourceSize >= MapSave.maxBytes - MapSave.bytesMargin && !done.isCompleted) {
                _capped = true;
                if (regionId != null) pauseOfflineRegionDownload(regionId).catchError((_) {});
                done.complete();
              }
            } else if (e is Success) {
              if (!done.isCompleted) done.complete();
            } else if (e is Error) {
              if (!done.isCompleted) done.completeError(e.cause);
            }
          },
        );
        regionId = region.id;
        ids.add(region.id);
        await done.future;
        if (_cancelled || _capped) break;
      }
      if (_cancelled) {
        for (final id in ids) {
          await deleteOfflineRegion(id).catchError((_) {});
        }
        _message = _updating ? tr('mapSave.updateCancelled', 'Update cancelled. The map saved before is still there.') : tr('mapSave.cancelled', 'Cancelled. Nothing was kept.');
      } else {
        // What MapLibre kept, asked once it's done: its last progress can come before the end, or
        // not at all for a style whose tiles were all kept already.
        final kept = await _regionsSize(ids);
        if (kept > _bytes) _bytes = kept;
        // The old download's regions, once the new one's in.
        for (final id in (MapSave.meta['ids'] as List? ?? const [])) {
          if (!ids.contains(id)) await deleteOfflineRegion((id as num).toInt()).catchError((_) {});
        }
        Store.I.putJson(MapSave.metaKey, {'at': When.nowMs(), 'ids': ids, 'bytes': _bytes, 'week': week, if (_capped) 'capped': true});
        _newer = false;
        if (_capped) {
          _message = tr('mapSave.capped', "The map came near {mb}, OpenFreeMap's limit for one download, so it stopped there: the closest-in view of some places isn't saved.", {'mb': _mb(MapSave.maxBytes)});
        }
      }
    } catch (e) {
      _message = tr('mapSave.failed', "Couldn't save the map: {why}", {'why': '$e'});
    }
    if (mounted) setState(() => _progress = null);
  }

  /// The desktop's download (web/map_prefetch.dart): the same box, zooms and limits as Android's,
  /// into the map's own cache, with the same messages. A first download cancelled or failed keeps
  /// nothing; an update cancelled keeps the map saved before.
  Future<void> _downloadOnDesktop() async {
    final cache = MapServer.instance.cache;
    final fetch = _prefetch = MapPrefetch(
      cache: cache,
      styles: const [LiveMap.styleLight, LiveMap.styleDark],
      box: MapSave.box,
      minZoom: MapSave.minZoom.toInt(),
      maxZoom: MapSave.maxZoom.toInt(),
      maxBytes: MapSave.maxBytes,
      bytesMargin: MapSave.bytesMargin,
    );
    try {
      final r = await fetch.run(onProgress: (done, total, bytes) {
        if (!mounted) return;
        setState(() {
          _progress = total == 0 ? 0 : done / total;
          _bytes = bytes;
        });
      });
      if (r.cancelled) {
        if (!_updating) await cache.clearSaved();
        _message = _updating ? tr('mapSave.updateCancelled', 'Update cancelled. The map saved before is still there.') : tr('mapSave.cancelled', 'Cancelled. Nothing was kept.');
      } else {
        await _keepDesktopDownload(r);
      }
    } on TooManyTiles catch (e) {
      if (!_updating) await cache.clearSaved();
      _message = tr('mapSave.tooMany', "That's {n} tiles, more than the {max} OpenFreeMap allows in one download.", {'n': e.count, 'max': e.max});
    } catch (e) {
      if (!_updating) await cache.clearSaved();
      _message = tr('mapSave.failed', "Couldn't save the map: {why}", {'why': '$e'});
    }
    _prefetch = null;
    if (mounted) setState(() => _progress = null);
  }

  /// Records a finished desktop download as saved. An older week's tiles are deleted once the
  /// new week's are all in; after a download stopped at the limit or with parts missing they're
  /// kept, as the map's server fills in a tile missing this week from any week it has.
  Future<void> _keepDesktopDownload(PrefetchResult r) async {
    final week = r.weekFolder;
    if (week != null && !r.capped && r.failed == 0) await MapServer.instance.cache.keepSavedWeek(week);
    _capped = r.capped;
    Store.I.putJson(MapSave.metaKey, {'at': When.nowMs(), 'ids': const <int>[], 'bytes': r.bytes, 'week': r.week, if (r.capped) 'capped': true});
    _newer = false;
    if (r.capped) {
      _message = tr('mapSave.capped', "The map came near {mb}, OpenFreeMap's limit for one download, so it stopped there: the closest-in view of some places isn't saved.", {'mb': _mb(MapSave.maxBytes)});
    } else if (r.failed > 0) {
      _message = tr('mapSave.someFailed', "{n} of its {total} parts couldn't be saved. Try again to fill them in.", {'n': r.failed, 'total': r.total});
    }
  }

  Future<void> _remove() async {
    if (SgMap.inWebView) {
      await MapServer.instance.cache.clearSaved();
    } else {
      for (final id in (MapSave.meta['ids'] as List? ?? const [])) {
        await deleteOfflineRegion((id as num).toInt()).catchError((_) {});
      }
    }
    Store.I.put(MapSave.metaKey, null);
    setState(() => _message = tr('mapSave.removed', 'Removed. The map keeps what you look at, as before.'));
  }

  /// The bigger pack's part of the sheet, as the site's packHtml (js/map-save.js).
  List<Widget> _packPart(SgColors sg) {
    final m = MapPack.meta;
    final note = _packMessage.isEmpty ? null : Padding(padding: const EdgeInsets.only(top: 8), child: Text(_packMessage, style: TextStyle(color: sg.muted)));
    return [
      Text(tr('mapSave.packTitle', 'Malaysia, Singapore and Brunei'), key: const Key('mapSave.pack'), style: const TextStyle(fontWeight: FontWeight.w700)),
      const SizedBox(height: 6),
      if (_pack != null) ...[
        Text(_packStarting ? tr('mapSave.packStarting', 'Getting ready…') : tr('mapSave.packSaving', 'Saving the map… {got} of {mb}', {'got': _mb(_packGot), 'mb': _mb(_packSize)})),
        const SizedBox(height: 10),
        LinearProgressIndicator(value: _packStarting || _packSize == 0 ? null : _packGot / _packSize),
        const SizedBox(height: 10),
        TextButton.icon(
          onPressed: _pack!.cancelled ? null : () => setState(() => _pack!.cancel()),
          icon: const Icon(Icons.close),
          label: Text(tr('mapSave.packStop', 'Stop')),
        ),
      ] else if (MapPack.saved) ...[
        Row(children: [
          Icon(Icons.download_done, color: sg.ok),
          const SizedBox(width: 8),
          Expanded(
            child: Text.rich(TextSpan(children: [
              TextSpan(text: tr('mapSave.saved', 'Map saved for offline'), style: const TextStyle(fontWeight: FontWeight.w700)),
              TextSpan(text: ' (${When.clockDay((m['at'] as num).toInt())}, ${_mb((m['size'] as num?) ?? 0)})'),
            ])),
          ),
        ]),
        ?note,
        if (_packNewer(m))
          Padding(padding: const EdgeInsets.only(top: 8), child: Text(tr('mapSave.packNewer', 'uwuMaps has rebuilt it since. Update to get the newer one; the one saved still works offline meanwhile.'), style: TextStyle(color: sg.muted))),
        const SizedBox(height: 12),
        Wrap(spacing: 8, children: [
          if (_packNewer(m))
            FilledButton.tonalIcon(onPressed: _downloadPack, icon: const Icon(Icons.sync), label: Text(tr('mapSave.update', 'Update map'))),
          TextButton.icon(key: const Key('mapSave.packRemove'), onPressed: _removePack, icon: const Icon(Icons.close), label: Text(tr('mapSave.remove', 'Remove'))),
        ]),
      ] else ...[
        Text(tr('mapSave.packIntro', "Or the whole of Malaysia, Singapore and Brunei, from uwuMaps' map, rebuilt each month: for a trip across the Causeway or further.")),
        const SizedBox(height: 6),
        Text(tr('mapSave.packSize', 'About {mb}. Best on Wi-Fi.', {'mb': _packInfo == null ? '540 MB' : _mb(_packInfo!.size)}), style: TextStyle(color: sg.muted)),
        ?note,
        const SizedBox(height: 12),
        FilledButton.icon(key: const Key('mapSave.packDownload'), onPressed: _downloadPack, icon: const Icon(Icons.download), label: Text(tr('mapSave.packDownload', 'Download Malaysia, Singapore and Brunei'))),
      ],
    ];
  }

  @override
  Widget build(BuildContext context) {
    final sg = context.sg;
    final m = MapSave.meta;
    return SafeArea(
      child: SingleChildScrollView(
        padding: const EdgeInsets.fromLTRB(20, 0, 20, 20),
        child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(tr('html.the_map_offline', 'The map, offline'), style: Theme.of(context).textTheme.titleLarge),
          const SizedBox(height: 12),
          Text(tr('mapSave.sgTitle', 'Just Singapore'), key: const Key('mapSave.sg'), style: const TextStyle(fontWeight: FontWeight.w700)),
          const SizedBox(height: 6),
          if (_progress != null) ...[
            Text('${_updating ? tr('mapSave.updating', 'Updating the map… {done} of {total}', {'done': (_progress! * 100).round(), 'total': 100}) : tr('mapSave.saving', 'Saving the map… {done} of {total}', {'done': (_progress! * 100).round(), 'total': 100})} · ${_mb(_bytes)}'),
            const SizedBox(height: 10),
            LinearProgressIndicator(value: _progress),
            const SizedBox(height: 10),
            TextButton(onPressed: _cancelled ? null : _cancel, child: Text(tr('common.cancel', 'Cancel'))),
          ] else if (MapSave.saved) ...[
            Row(children: [
              Icon(Icons.download_done, color: sg.ok),
              const SizedBox(width: 8),
              Expanded(
                child: Text.rich(TextSpan(children: [
                  TextSpan(text: tr('mapSave.saved', 'Map saved for offline'), style: const TextStyle(fontWeight: FontWeight.w700)),
                  TextSpan(text: ' (${When.clockDay((m['at'] as num).toInt())}, ${_mb((m['bytes'] as num?) ?? 0)})'),
                ])),
              ),
            ]),
            if (m['capped'] == true && _message.isEmpty)
              Padding(padding: const EdgeInsets.only(top: 8), child: Text(tr('mapSave.cappedNote', "It stopped at OpenFreeMap's {mb} limit, so the closest-in view of some places isn't saved.", {'mb': _mb(MapSave.maxBytes)}), style: TextStyle(color: sg.muted))),
            if (_newer) Padding(padding: const EdgeInsets.only(top: 8), child: Text(tr('mapSave.newer', 'OpenFreeMap has a newer map out. Update to get it; the one saved still works offline meanwhile.'), style: TextStyle(color: sg.muted))),
            if (_message.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 8), child: Text(_message, style: TextStyle(color: sg.muted))),
            const SizedBox(height: 12),
            Wrap(spacing: 8, children: [
              FilledButton.tonalIcon(onPressed: _download, icon: const Icon(Icons.sync), label: Text(tr('mapSave.update', 'Update map'))),
              TextButton.icon(onPressed: _remove, icon: const Icon(Icons.close), label: Text(tr('mapSave.remove', 'Remove'))),
            ]),
          ] else ...[
            Text(SgMap.inWebView
                ? tr('desktop.mapSaveIntro', "Keep Singapore's map on this computer, so the live map shows the streets with no connection.")
                : tr('mapSave.intro', "Keep Singapore's map on this phone, so the live map shows the streets with no connection, on a trip or a walk.")),
            const SizedBox(height: 6),
            Text(tr('mapSave.size', '{n} tiles from OpenFreeMap, about {mb}. Best on Wi-Fi.', {'n': '616', 'mb': '15 MB'}), style: TextStyle(color: sg.muted)),
            if (_message.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 8), child: Text(_message, style: TextStyle(color: sg.muted))),
            const SizedBox(height: 12),
            FilledButton.icon(onPressed: _download, icon: const Icon(Icons.download), label: Text(tr('mapSave.download', 'Download the Singapore map'))),
          ],
          const Padding(padding: EdgeInsets.symmetric(vertical: 16), child: Divider(height: 1)),
          ..._packPart(sg),
        ]),
      ),
    );
  }
}
