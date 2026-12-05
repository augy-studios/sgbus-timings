// Your year in a video (the site's js/recap.js, in step): 18 seconds of your year from Your trips,
// upright for stories, to a song. Made on the phone, from what's kept on it; nothing
// leaves it unless you share it.
//
// The scenes, each so many steps (stepMs) long (scenes): intro (Your 2026), totals, Trip Mix, Trip Modes,
// your tops (bus, line, busiest month, longest trip) and the end (uwu). paintRecap draws a frame
// in 1080 by 1920 points; RecapMaker draws each one at 720 by 1280 and hands it to Android's
// encoder (RecapVideo.java, through SgBusPlugin.recap*), at its own time, so the video keeps time
// however long a frame takes.
//
// The song: assets/recap/song.m4a, from Recap.songStartMs (0:56.1, the hit that opens its middle
// part), then on to its end and round again from its start, not cut to the scenes, named
// in a pill at the top with five bars that move to it (song-bars.txt, RecapBars), the site's own
// files. The story on screen plays the whole song from its start (Augy, 4 December 2026: the video
// saved keeps it from Recap.songStartMs), looping (SgBusPlugin.recapPlay).
//
// The window is a story, full screen on black, as Spotify Wrapped's (4 December 2026): it plays as
// it opens, no video made first, each page on its own and staying Recap.holdMs to be read before the
// next comes on, the end page staying while the song plays on (Recap.storyAt). Tap the right of it
// for the next page and the left for the one before, hold to pause, swipe down or ✕ to close. Share
// this page shares the one showing as a picture; Save as video is a thing apart: made then, kept
// (RecapMaker.keptKey) with the numbers and colours it was made from, and sent to the share sheet,
// or the one kept, if it was made from the same.
//
// Offered in Your trips' stats, a button a year (RecapData.yearsFor): each year before this one
// with a trip, and this one from December; and once a year from each December (RecapNudge,
// offerKey), as ShareTip's window is. Android only
// (Native.has('recapvideo')).
import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:math' as math;
import 'dart:ui' as ui;

import 'package:flutter/scheduler.dart';
import 'package:flutter/services.dart';
import 'package:image/image.dart' as img;
import 'package:material_ui/material_ui.dart';
import 'package:path_provider/path_provider.dart';

import '../../app/nav.dart';
import '../../app/pages.dart';
import '../../data/places.dart';
import '../../data/store.dart';
import '../../data/when.dart';
import '../../i18n/i18n.dart';
import '../../native/native_bridge.dart';
import '../../theme/theme.dart';
import 'trip.dart';
import 'trips_page.dart';

/// The year's numbers, as the video shows them: in step with the site's Recap.data.
class RecapData {
  RecapData({
    required this.year,
    required this.trips,
    required this.rides,
    required this.walk,
    required this.wait,
    required this.ride,
    required this.modes,
    this.bus,
    this.line,
    this.month,
    this.longest,
  });

  final int year;
  final int trips;
  final int rides;
  final double walk;
  final double wait;
  final double ride;
  final List<MapEntry<String, int>> modes;
  final ({String no, int n})? bus;
  final ({String name, int n, String? colour})? line;
  final ({int month, int n})? month; // 0 for January, as the site's
  final ({double min, String to})? longest;
  double get all => walk + wait + ride;

  /// As kept with the video made from it (RecapMaker.keep), and read back by [fromJson].
  Map<String, dynamic> toJson() => {
        'year': year,
        'trips': trips,
        'rides': rides,
        'walk': walk,
        'wait': wait,
        'ride': ride,
        'modes': [for (final m in modes) [m.key, m.value]],
        if (bus case final b?) 'bus': {'no': b.no, 'n': b.n},
        if (line case final l?) 'line': {'name': l.name, 'n': l.n, 'colour': l.colour},
        if (month case final m?) 'month': {'month': m.month, 'n': m.n},
        if (longest case final l?) 'longest': {'min': l.min, 'to': l.to},
      };

  /// Throws if [j] isn't what [toJson] wrote.
  factory RecapData.fromJson(Map j) {
    int i(Object? v) => (v as num).toInt();
    double d(Object? v) => (v as num).toDouble();
    final bus = j['bus'] as Map?, line = j['line'] as Map?, month = j['month'] as Map?, longest = j['longest'] as Map?;
    return RecapData(
      year: i(j['year']),
      trips: i(j['trips']),
      rides: i(j['rides']),
      walk: d(j['walk']),
      wait: d(j['wait']),
      ride: d(j['ride']),
      modes: [for (final m in j['modes'] as List) MapEntry((m as List)[0] as String, i(m[1]))],
      bus: bus == null ? null : (no: bus['no'] as String, n: i(bus['n'])),
      line: line == null ? null : (name: line['name'] as String, n: i(line['n']), colour: line['colour'] as String?),
      month: month == null ? null : (month: i(month['month']), n: i(month['n'])),
      longest: longest == null ? null : (min: d(longest['min']), to: longest['to'] as String),
    );
  }

  static const maxModes = 4;
  static const _sgOffsetMs = 8 * 3600 * 1000;
  static DateTime _sg(int ms) => DateTime.fromMillisecondsSinceEpoch(ms + _sgOffsetMs, isUtc: true);
  static double _num(Object? v) => (v as num?)?.toDouble() ?? 0;
  static int _start(Map t) => _num(t['startedAt']).toInt();

  /// This year's story is offered from December, button and window both (Augy, 4 December
  /// 2026), so the year's nearly done.
  static const fromMonth = 12;

  /// The years with a story (Augy, 4 December 2026), oldest first: every year before this one
  /// with a trip, the whole of it to 31 December, and this one from December ([fromMonth]).
  /// [RecapData.of] only counts the year's own trips, so a year's story is the same whenever it's
  /// watched. In step with the site's Recap.years.
  static List<int> yearsFor(List<Map> trips, int nowMs) {
    final now = _sg(nowMs);
    final all = {
      for (final t in trips)
        if (_sg(_start(t)).year case final y when y < now.year || (y == now.year && now.month >= fromMonth)) y,
    };
    return all.toList()..sort();
  }

  /// The newest of them, null with none.
  static int? yearFor(List<Map> trips, int nowMs) {
    final all = yearsFor(trips, nowMs);
    return all.isEmpty ? null : all.last;
  }

  // The most of them, ties to the first by [order], as the site's.
  static MapEntry<K, int>? _top<K>(Map<K, int> m, int Function(K a, K b) order) {
    if (m.isEmpty) return null;
    final list = m.entries.toList()..sort((a, b) => b.value != a.value ? b.value.compareTo(a.value) : order(a.key, b.key));
    return list.first;
  }

  factory RecapData.of(List<Map> trips, int year) {
    final mine = trips.where((t) => _sg(_start(t)).year == year).toList();
    double walk = 0, wait = 0, ride = 0;
    var rides = 0;
    final modes = <String, int>{}, buses = <String, int>{}, lines = <String, int>{}, months = <int, int>{};
    final colours = <String, String>{};
    ({double min, String to})? longest;
    for (final t in mine) {
      final w = _num(t['walkMin']);
      walk += w;
      var total = w;
      months.update(_sg(_start(t)).month - 1, (n) => n + 1, ifAbsent: () => 1);
      for (final l in ((t['legs'] as List?) ?? const []).whereType<Map>()) {
        wait += _num(l['waitMin']);
        ride += _num(l['rideMin']);
        total += _num(l['waitMin']) + _num(l['rideMin']);
        rides++;
        modes.update(TripsPage.modeOf(l), (n) => n + 1, ifAbsent: () => 1);
        final route = '${l['route'] ?? ''}';
        if (l['kind'] == 'train') {
          lines.update(route, (n) => n + 1, ifAbsent: () => 1);
          final c = '${l['color'] ?? ''}';
          if (c.isNotEmpty) colours[route] = c;
        } else {
          buses.update(route, (n) => n + 1, ifAbsent: () => 1);
        }
      }
      if (longest == null || total > longest.min) {
        final to = Places.nameNear(t['to']) ?? '${(t['to'] as Map?)?['label'] ?? ''}';
        longest = (min: total, to: to);
      }
    }
    final bus = _top(buses, (a, b) => a.compareTo(b)), line = _top(lines, (a, b) => a.compareTo(b)), month = _top(months, (a, b) => '$a'.compareTo('$b'));
    return RecapData(
      year: year,
      trips: mine.length,
      rides: rides,
      walk: walk,
      wait: wait,
      ride: ride,
      modes: (modes.entries.toList()..sort((a, b) => b.value.compareTo(a.value))).take(maxModes).toList(),
      bus: bus == null ? null : (no: bus.key, n: bus.value),
      line: line == null ? null : (name: line.key, n: line.value, colour: colours[line.key]),
      month: month == null ? null : (month: month.key, n: month.value),
      longest: longest,
    );
  }
}

/// The look a video's drawn in: the app's colours and font, as the stats picture takes them.
class RecapLook {
  const RecapLook({
    required this.brand,
    required this.onBrand,
    required this.bg,
    required this.ink,
    required this.muted,
    required this.bar,
    this.font,
    this.fallback,
  });

  factory RecapLook.of(BuildContext context) {
    final sg = context.sg;
    final body = Theme.of(context).textTheme.bodyMedium;
    final bg = sg.surface.a < 1 ? Color.alphaBlend(sg.surface, sg.bg.withValues(alpha: 1)) : sg.surface;
    return RecapLook(brand: sg.brand, onBrand: sg.onBrand, bg: bg.withValues(alpha: 1), ink: sg.ink, muted: sg.muted, bar: sg.brandInk, font: body?.fontFamily, fallback: body?.fontFamilyFallback);
  }

  final Color brand, onBrand, bg, ink, muted, bar;
  final String? font;

  /// The page's background [ms] into the video: the brand's on the first and last pages.
  Color backgroundAt(double ms) {
    final id = Recap.sceneAt(ms).id;
    return id == 'intro' || id == 'end' ? brand : bg;
  }
  final List<String>? fallback;

  /// As kept with the video made in it (RecapMaker.keep), and read back by [fromJson].
  Map<String, dynamic> toJson() => {
        'brand': brand.toARGB32(),
        'onBrand': onBrand.toARGB32(),
        'bg': bg.toARGB32(),
        'ink': ink.toARGB32(),
        'muted': muted.toARGB32(),
        'bar': bar.toARGB32(),
        'font': ?font,
        'fallback': ?fallback,
      };

  /// Throws if [j] isn't what [toJson] wrote.
  factory RecapLook.fromJson(Map j) {
    Color c(String k) => Color((j[k] as num).toInt());
    return RecapLook(
      brand: c('brand'),
      onBrand: c('onBrand'),
      bg: c('bg'),
      ink: c('ink'),
      muted: c('muted'),
      bar: c('bar'),
      font: j['font'] as String?,
      fallback: (j['fallback'] as List?)?.cast<String>(),
    );
  }
  static const walk = Color(0xFF2F9E44);
  static const wait = Color(0xFFF08C00);
  static const ride = Color(0xFF1C7ED6);
}

/// Who the words speak to. On screen, [RecapWords.shown], to you ("Your 2026", "You took"); in
/// the video and pictures that leave the phone, [RecapWords.sharing], as the one sharing them: by
/// their name where they've set one (Settings, sgbus_name) in the titles ("Augy's 2026", "Augy's
/// tops"), else "My", and "I took", "That's my 2026" (Augy, 3 December 2026, after Spotify
/// Wrapped's). The site's words(), in step.
class RecapWords {
  const RecapWords.shown()
      : shared = false,
        name = null;
  const RecapWords.shared(this.name) : shared = true;

  /// Shared, with the name set in Settings, if there is one.
  factory RecapWords.sharing() {
    final name = (Store.I.get('sgbus_name') ?? '').trim();
    return RecapWords.shared(name.isEmpty ? null : name);
  }

  final bool shared;
  final String? name;

  String year(int y) => !shared
      ? tr('recap.your', 'Your {year}', {'year': y})
      : name != null
          ? tr('recap.namedYear', "{name}'s {year}", {'name': name!, 'year': y})
          : tr('recap.my', 'My {year}', {'year': y});
  String get took => shared ? tr('recap.iTook', 'I took') : tr('recap.youTook', 'You took');
  String get tops => !shared
      ? tr('recap.tops', 'Your tops')
      : name != null
          ? tr('recap.namedTops', "{name}'s tops", {'name': name!})
          : tr('recap.myTops', 'My tops');
  String thatsYear(int y) => shared ? tr('recap.thatsMy', "That's my {year}", {'year': y}) : tr('recap.thatsYour', "That's your {year}", {'year': y});
}

/// The scenes and the song, as the site's.
class Recap {
  Recap._();
  static const width = 1080.0;
  static const height = 1920.0;
  static const stepMs = 650.0;
  static const scenes = [('intro', 4), ('totals', 5), ('mix', 5), ('modes', 4), ('tops', 6), ('end', 4)];
  static final durationMs = scenes.fold<int>(0, (n, s) => n + s.$2) * stepMs;
  static const track = 'assets/recap/song.m4a';
  static const song = (title: 'Dazzling', artist: 'Kei Morimoto');

  /// Where the video starts in the song: the site's SONG_START_MS.
  static const songStartMs = 56100;

  /// Which scene [ms] falls in, how far through it (0 to 1), and which step of it.
  /// Where each scene starts, in ms.
  static final List<double> starts = [
    for (var i = 0, at = 0.0; i < scenes.length; at += scenes[i].$2 * stepMs, i++) at,
  ];

  /// The scene [ms] is in, by its place in [scenes] (the last one from its start on).
  static int indexAt(double ms) => starts.lastIndexWhere((at) => ms >= at).clamp(0, scenes.length - 1);

  /// The moment to share of the page [ms] is on: its last, all of it shown (the end page's own
  /// [durationMs], drawn still).
  static double stillAt(double ms) {
    final i = indexAt(ms);
    return i == scenes.length - 1 ? durationMs : starts[i] + scenes[i].$2 * stepMs - 1;
  }

  /// The story on screen, as Spotify Wrapped's: each page plays, then stays [holdMs] more to be read
  /// before the next comes on by itself; the end page stays. Where each page starts in story time.
  static const holdMs = 2500.0;
  static final List<double> storyStarts = [
    for (var i = 0, at = 0.0; i < scenes.length; at += scenes[i].$2 * stepMs + holdMs, i++) at,
  ];

  /// Story time [t] (from 0, as the song plays from its start): the page, the moment of the video it
  /// shows, and how far through the page, for the bar along the top. The site's storyAt.
  static ({int i, double v, double share}) storyAt(double t) {
    final i = storyStarts.lastIndexWhere((at) => t >= at).clamp(0, scenes.length - 1);
    final len = scenes[i].$2 * stepMs;
    final within = t - storyStarts[i];
    if (i == scenes.length - 1) return (i: i, v: starts[i] + within, share: (within / len).clamp(0.0, 1.0));
    return (i: i, v: starts[i] + math.min(within, len - 1), share: (within / (len + holdMs)).clamp(0.0, 1.0));
  }

  static ({String id, double p, double step}) sceneAt(double ms) {
    var at = 0.0;
    for (final (id, steps) in scenes) {
      final len = steps * stepMs;
      if (ms < at + len || id == 'end') return (id: id, p: ((ms - at) / len).clamp(0, 1).toDouble(), step: (ms - at) / stepMs);
      at += len;
    }
    throw StateError('no scene');
  }
}

/// The song's bars (song-bars.txt, the site's BARS): a line "5 30", then a digit 0 to z for each
/// bar in each frame, worked out from the song once.
class RecapBars {
  RecapBars._(this.n, this.fps, this.data);
  final int n;
  final int fps;
  final String data;
  static const asset = 'assets/recap/song-bars.txt';
  static RecapBars? loaded;

  int get frames => data.length ~/ n;

  /// How long the song is.
  double get songMs => frames * 1000 / fps;

  static Future<RecapBars?> load() async {
    if (loaded != null) return loaded;
    try {
      final lines = (await rootBundle.loadString(asset)).split('\n');
      final head = lines.first.split(' ').map(int.parse).toList();
      if (head[0] > 0 && head[1] > 0) loaded = RecapBars._(head[0], head[1], lines.length > 1 ? lines[1] : '');
    } catch (_) {/* no bars */}
    return loaded;
  }

  /// Bar [i] (0, the lowest, to 4), [ms] into the song, 0 to 1, from the start again as the song
  /// loops; 0 without them.
  static double at(double ms, int i) {
    final b = loaded;
    if (b == null || b.frames == 0) return 0;
    final f = math.max(0, (ms / 1000 * b.fps).floor()) % b.frames;
    final ch = f * b.n + i < b.data.length ? b.data[f * b.n + i] : '0';
    return (int.tryParse(ch, radix: 36) ?? 0) / 35;
  }
}

double _clamp(double x, [double a = 0, double b = 1]) => x < a ? a : (x > b ? b : x);
double _easeOut(double x) => 1 - math.pow(1 - _clamp(x), 3).toDouble();
double _pop(double x) {
  final p = _clamp(x);
  return 1 + 2.2 * math.pow(p - 1, 3) + 1.2 * math.pow(p - 1, 2);
}

String _dur(double min) {
  final m = min.round();
  if (m < 60) return tr('time.min', '{m} min', {'m': m});
  final h = (m / 60).round();
  return h == 1 ? tr('history.oneHour', '1 hour') : tr('history.hours', '{h} hours', {'h': h});
}

String _ridesText(int n) => n == 1 ? tr('history.oneRide', '1 ride') : tr('history.rides', '{n} rides', {'n': n});
String _tripsText(int n) => n == 1 ? tr('history.oneTrip', '1 trip') : tr('history.trips', '{n} trips', {'n': n});
String _pct(double part, double whole) => '${whole > 0 ? (part / whole * 100).round() : 0}%';

// The month's name in the app's language (the site's from Intl).
String _monthName(int m) => [
      tr('recap.january', 'January'), tr('recap.february', 'February'), tr('recap.march', 'March'), tr('recap.april', 'April'),
      tr('recap.may', 'May'), tr('recap.june', 'June'), tr('recap.july', 'July'), tr('recap.august', 'August'),
      tr('recap.september', 'September'), tr('recap.october', 'October'), tr('recap.november', 'November'), tr('recap.december', 'December'),
    ][m];

Color _hex(String? s, Color fallback) {
  final m = RegExp(r'^#([0-9a-fA-F]{6})$').firstMatch(s ?? '');
  return m == null ? fallback : Color(0xFF000000 | int.parse(m[1]!, radix: 16));
}

/// One frame, [ms] into the video (and [songFrom], Recap.songStartMs for the video, plus that into
/// the song, for its bars), in 1080 by 1920
/// points: in step with the site's Recap.frame. [music]: the song's playing, so the pill's drawn;
/// [still]: the last page alone, as shared, without the pill or the bar along the top.
/// [story]: on screen, Recap.storyAt and its time: the song, the bubbles and the bar along the top
/// by the story's own time, as its pages stay on after playing.
void paintRecap(Canvas c, double ms, RecapData d, RecapLook l,
    {bool music = false, bool still = false, RecapWords words = const RecapWords.shown(), int songFrom = Recap.songStartMs, ({double t, int i, double share})? story}) {
  final s = Recap.sceneAt(ms);
  final song = story?.t ?? ms + songFrom;
  final drift = story?.t ?? ms;
  const w = Recap.width, h = Recap.height;
  const pad = 96.0;
  const inner = w - pad * 2;
  final brandScene = s.id == 'intro' || s.id == 'end';
  final bg = brandScene ? l.brand : l.bg;
  final ink = brandScene ? l.onBrand : l.ink;
  final muted = brandScene ? l.onBrand.withValues(alpha: 0.75) : l.muted;
  var fade = _clamp(s.step / 0.25);

  TextPainter painter(String text, double size, FontWeight weight, Color colour) => TextPainter(
        text: TextSpan(text: text, style: TextStyle(fontFamily: l.font, fontFamilyFallback: l.fallback, fontSize: size, fontWeight: weight, color: colour, height: 1)),
        textDirection: TextDirection.ltr,
        maxLines: 1,
      )..layout();

  // Text with its baseline at (x, y), as big as [size] or smaller to fit [max].
  void text(String t, double x, double y, double size, FontWeight weight, Color colour, {double max = inner, TextAlign align = TextAlign.left, double alpha = 1}) {
    var sz = size;
    var p = painter(t, sz, weight, colour.withValues(alpha: colour.a * alpha * fade));
    while (sz > 24 && p.width > max) {
      sz -= 4;
      p = painter(t, sz, weight, colour.withValues(alpha: colour.a * alpha * fade));
    }
    final dx = align == TextAlign.center ? x - p.width / 2 : (align == TextAlign.right ? x - p.width : x);
    p.paint(c, Offset(dx, y - p.computeDistanceToActualBaseline(TextBaseline.alphabetic)));
  }

  RRect rr(double x, double y, double bw, double bh, double r) => RRect.fromRectAndRadius(Rect.fromLTWH(x, y, bw, bh), Radius.circular(math.min(r, math.min(bw, bh) / 2)));
  Paint fill(Color colour, [double alpha = 1]) => Paint()..color = colour.withValues(alpha: colour.a * alpha * fade);

  c.drawRect(const Rect.fromLTWH(0, 0, w, h), Paint()..color = bg);
  // Bubbles drifting up, swelling with the song's low notes.
  final kick = music ? RecapBars.at(song, 0) : 0.0;
  final bubble = brandScene ? l.onBrand : l.brand;
  for (var i = 0; i < 9; i++) {
    final seed = (i * 7919) % 97;
    final x = ((seed * 37) % 100) / 100 * w;
    final speed = 0.04 + (seed % 5) * 0.012;
    final y = h + 200 - ((drift * speed + seed * 53) % (h + 400));
    final r = 40 + (seed % 7) * 22 + kick * 10;
    c.drawCircle(Offset(x, y), r, Paint()..color = bubble.withValues(alpha: 0.08 + (seed % 3) * 0.03));
  }

  void heading(String t, double y) => text(t, pad, y, 84, FontWeight.w800, ink);

  switch (s.id) {
    case 'intro':
      text('SG Bus Timings', w / 2, 700, 48, FontWeight.w600, ink, align: TextAlign.center);
      final k = _pop(s.step / 0.8) * (1 + 0.04 * (music ? RecapBars.at(song, 0) : 0));
      c.save();
      c.translate(w / 2, 980);
      c.scale(k, k);
      text(words.year(d.year), 0, 0, 200, FontWeight.w800, ink, align: TextAlign.center);
      c.restore();
      text(tr('recap.onTheBuses', 'on the buses and trains'), w / 2, 1110, 52, FontWeight.w500, muted, align: TextAlign.center, alpha: _easeOut((s.step - 1.5) / 1));
    case 'totals':
      heading(words.took, 420);
      final rows = [
        (d.trips.toDouble(), d.trips == 1 ? tr('history.tripWord', 'trip') : tr('history.tripsWord', 'trips'), (double n) => '${n.round()}'),
        (d.rides.toDouble(), d.rides == 1 ? tr('history.rideWord', 'ride') : tr('history.ridesWord', 'rides'), (double n) => '${n.round()}'),
        (d.all, tr('history.onTheMove', 'on the move'), _dur),
      ];
      for (final (i, (n, word, fmt)) in rows.indexed) {
        final p = (s.step - i) / 1.2;
        if (p <= 0) continue;
        final y = 720 + i * 360.0;
        final a = _clamp(p * 2);
        c.save();
        c.translate(0, (1 - _easeOut(p)) * 60);
        c.drawRRect(rr(pad, y - 220, inner, 300, 48), fill(l.brand, 0.16 * a));
        text(fmt(n * _easeOut(p)), pad + 48, y - 40, 150, FontWeight.w800, l.bar, max: inner - 96, alpha: a);
        text(word, pad + 48, y + 36, 48, FontWeight.w600, muted, alpha: a);
        c.restore();
      }
    case 'mix':
      heading(tr('history.mix', 'Trip Mix'), 420);
      final parts = [
        (tr('history.walkingWord', 'Walking'), d.walk, RecapLook.walk),
        (tr('history.waitingWord', 'Waiting'), d.wait, RecapLook.wait),
        (tr('history.ridingWord', 'Riding'), d.ride, RecapLook.ride),
      ];
      final most = [1.0, d.walk, d.wait, d.ride].reduce(math.max);
      for (final (i, (label, min, colour)) in parts.indexed) {
        final p = _easeOut((s.step - i) / 1.5);
        final y = 640 + i * 380.0;
        text(label, pad, y, 56, FontWeight.w700, ink);
        text(_pct(min * p, d.all), pad + inner, y, 56, FontWeight.w700, ink, align: TextAlign.right);
        c.drawRRect(rr(pad, y + 40, inner, 90, 45), fill(ink, 0.1));
        c.drawRRect(rr(pad, y + 40, math.max(90, min / most * inner * p), 90, 45), fill(colour));
        text(_dur(min), pad, y + 210, 44, FontWeight.w500, muted);
      }
    case 'modes':
      heading(tr('history.modes', 'Trip Modes'), 420);
      for (final (i, m) in d.modes.indexed) {
        final p = _easeOut((s.step - i * 0.5) / 1.2);
        final y = 640 + i * 300.0;
        text(m.key, pad, y, 60, FontWeight.w700, ink, max: inner - 220);
        text(_ridesText((m.value * p).round()), pad + inner, y, 48, FontWeight.w600, muted, align: TextAlign.right);
        c.drawRRect(rr(pad, y + 40, inner, 56, 28), fill(ink, 0.1));
        c.drawRRect(rr(pad, y + 40, math.max(56, m.value / math.max(1, d.rides) * inner * p), 56, 28), fill(l.bar));
      }
    case 'tops':
      heading(words.tops, 420);
      final cards = [
        if (d.bus != null) (tr('recap.topBus', 'Most-ridden bus'), tr('favs.bus', 'Bus {no}', {'no': d.bus!.no}), _ridesText(d.bus!.n), l.brand),
        if (d.line != null) (tr('recap.topLine', 'Most-ridden line'), d.line!.name, _ridesText(d.line!.n), _hex(d.line!.colour, RecapLook.ride)),
        if (d.month != null) (tr('recap.busiestMonth', 'Busiest month'), _monthName(d.month!.month), _tripsText(d.month!.n), RecapLook.wait),
        if (d.longest != null) (tr('recap.longest', 'Longest trip'), d.longest!.to, _dur(d.longest!.min), RecapLook.walk),
      ];
      for (final (i, (label, big, small, colour)) in cards.indexed) {
        final p = (s.step - i) / 0.9;
        if (p <= 0) continue;
        final y = 560 + i * 300.0;
        final a = _clamp(p * 2);
        final k = _pop(p);
        c.save();
        c.translate(pad + inner / 2, y + 120);
        c.scale(k, k);
        c.translate(-(pad + inner / 2), -(y + 120));
        c.drawRRect(rr(pad, y, inner, 250, 44), fill(ink, 0.07 * a));
        c.drawRRect(rr(pad, y, 24, 250, 12), fill(colour, a));
        text(label, pad + 64, y + 70, 40, FontWeight.w600, muted, alpha: a);
        text(big, pad + 64, y + 160, 72, FontWeight.w800, ink, max: inner - 120, alpha: a);
        text(small, pad + 64, y + 220, 40, FontWeight.w500, muted, alpha: a);
        c.restore();
      }
    default:
      // The year on one page.
      if (still) fade = 1;
      final t = still ? 9.0 : s.step;
      text('SG Bus Timings', w / 2, 300, 44, FontWeight.w600, muted, align: TextAlign.center);
      final k = _pop(t / 0.8);
      c.save();
      c.translate(w / 2, 420);
      c.scale(k, k);
      text(words.thatsYear(d.year), 0, 0, 104, FontWeight.w800, ink, align: TextAlign.center);
      c.restore();
      final tiles = [
        (tr('recap.trips', 'Trips'), '${d.trips}', _ridesText(d.rides)),
        (tr('recap.onTheMove', 'On the move'), _dur(d.all), tr('recap.riding', '{p} riding', {'p': _pct(d.ride, d.all)})),
        if (d.bus != null) (tr('recap.topBus', 'Most-ridden bus'), tr('favs.bus', 'Bus {no}', {'no': d.bus!.no}), _ridesText(d.bus!.n)),
        if (d.line != null) (tr('recap.topLine', 'Most-ridden line'), d.line!.name, _ridesText(d.line!.n)),
        if (d.month != null) (tr('recap.busiestMonth', 'Busiest month'), _monthName(d.month!.month), _tripsText(d.month!.n)),
        if (d.longest != null) (tr('recap.longest', 'Longest trip'), _dur(d.longest!.min), d.longest!.to),
      ];
      const gap = 32.0;
      const tw = (inner - gap) / 2;
      for (final (i, (label, big, small)) in tiles.indexed) {
        final p = (t - 0.6 - i * 0.3) / 0.8;
        if (p <= 0) continue;
        final x = pad + (i % 2) * (tw + gap);
        final y = 540 + (i ~/ 2) * 290.0;
        final a = _clamp(p * 2);
        final kk = _pop(p);
        c.save();
        c.translate(x + tw / 2, y + 130);
        c.scale(kk, kk);
        c.translate(-(x + tw / 2), -(y + 130));
        c.drawRRect(rr(x, y, tw, 260, 40), fill(l.onBrand, 0.1 * a));
        text(label, x + 40, y + 64, 34, FontWeight.w600, muted, max: tw - 80, alpha: a);
        text(big, x + 40, y + 156, 76, FontWeight.w800, ink, max: tw - 80, alpha: a);
        text(small, x + 40, y + 216, 34, FontWeight.w500, muted, max: tw - 80, alpha: a);
        c.restore();
      }
      final later = still ? 1.0 : _easeOut((t - 2) / 1);
      text('uwu', w / 2, 1520, 150, FontWeight.w800, ink, align: TextAlign.center, max: 2000, alpha: later);
      text(tr('recap.seeYou', 'See you on the next bus.'), w / 2, 1620, 44, FontWeight.w500, muted, align: TextAlign.center, alpha: later);
      text('sgbus.uwuapps.org', w / 2, 1740, 44, FontWeight.w700, ink, align: TextAlign.center, alpha: later);
  }

  fade = 1;
  // Now playing: a pill at the top with the song's name and its five bars.
  if (music && !still) {
    final label = '${Recap.song.title} · ${Recap.song.artist}';
    final lp = painter(label, 36, FontWeight.w600, ink);
    final tw = math.min(w - 400, lp.width);
    const bw = 5 * 10 + 4 * 6.0;
    final pw = 40 + bw + 22 + tw + 40;
    final px = (w - pw) / 2;
    const py = 112.0, ph = 76.0;
    c.drawRRect(rr(px, py, pw, ph, ph / 2), Paint()..color = ink.withValues(alpha: 0.12));
    for (var i = 0; i < 5; i++) {
      final bh = 8 + RecapBars.at(song, i) * 40;
      c.drawRRect(rr(px + 40 + i * 16, py + (ph - bh) / 2, 10, bh, 5), Paint()..color = ink);
    }
    final shown = TextPainter(
      text: TextSpan(text: label, style: TextStyle(fontFamily: l.font, fontFamilyFallback: l.fallback, fontSize: 36, fontWeight: FontWeight.w600, color: ink, height: 1)),
      textDirection: TextDirection.ltr,
      maxLines: 1,
      ellipsis: '…',
    )..layout(maxWidth: tw + 1);
    shown.paint(c, Offset(px + 40 + bw + 22, py + (ph - shown.height) / 2 + 2));
  }
  if (still) return;

  // A thin bar along the top, as stories have, one part for each scene.
  const gap = 14.0;
  final part = (inner - gap * (Recap.scenes.length - 1)) / Recap.scenes.length;
  var x = pad;
  var at = 0.0;
  for (final (k, (_, steps)) in Recap.scenes.indexed) {
    final len = steps * Recap.stepMs;
    c.drawRRect(rr(x, 72, part, 10, 5), Paint()..color = (brandScene ? l.onBrand : l.ink).withValues(alpha: 0.2));
    final done = story == null ? _clamp((ms - at) / len) : (k < story.i ? 1.0 : k > story.i ? 0.0 : story.share);
    if (done > 0) c.drawRRect(rr(x, 72, part * done, 10, 5), Paint()..color = brandScene ? l.onBrand : l.brand);
    x += part + gap;
    at += len;
  }
}

/// Draws every frame and has Android encode them (RecapVideo.java): the video's file name in the
/// cache's shared/ folder, for [share].
class RecapMaker {
  RecapMaker._();
  static const outWidth = 720;
  static const outHeight = 1280;
  static const fps = 30;
  static bool _cancelled = false;

  /// Where the frames and the song are written for the encoder (a test's own folder).
  static Future<Directory> Function() folder = getTemporaryDirectory;

  /// Stops it, and tells the encoder at once (the next frame then fails, and nothing's kept).
  static void cancel() {
    _cancelled = true;
    Native.call('SgBus', 'recapCancel').catchError((_) => null);
  }

  /// The song as last written out, for the encoder and for playing it back (recapPlay).
  static String? songPath;

  /// The song written out, for playing it back with a video kept from before; null if the app
  /// hasn't one.
  static Future<String?> song() async {
    final kept = songPath;
    if (kept != null && File(kept).existsSync()) return kept;
    return _track(await folder());
  }

  /// The videos made and kept, by year: { name, data, look, at }, the numbers and colours each was
  /// made from (RecapData and RecapLook's toJson), so the window plays it back as it was made.
  static const keptKey = 'sgbus_recap_kept';

  /// The encoder's folder for the video (SgBusPlugin: the cache's shared/), under [folder].
  static Future<File> _videoFile(String name) async => File('${(await folder()).path}${Platform.pathSeparator}shared${Platform.pathSeparator}$name');

  /// The video kept for [year], if it's still there (the phone can clear its cache), with the
  /// numbers and look it was made from.
  static Future<({String name, RecapData data, RecapLook look})?> kept(int year) async {
    final m = Store.I.map(keptKey)['$year'];
    if (m is! Map || m['name'] is! String) return null;
    try {
      final name = m['name'] as String;
      if (!(await _videoFile(name)).existsSync()) return null;
      return (name: name, data: RecapData.fromJson(m['data'] as Map), look: RecapLook.fromJson(m['look'] as Map));
    } catch (_) {
      return null;
    }
  }

  /// Keeps the video [name] just made for [d]'s year, with what it was made from.
  static void keep(String name, RecapData d, RecapLook look) =>
      Store.I.putJson(keptKey, {...Store.I.map(keptKey), '${d.year}': {'name': name, 'data': d.toJson(), 'look': look.toJson(), 'at': When.nowMs()}});

  /// Forgets [year]'s video, as it's made again (the file's written over).
  static void forget(int year) {
    final all = Store.I.map(keptKey)..remove('$year');
    Store.I.putJson(keptKey, all.isEmpty ? null : all);
  }

  /// The song, copied out of the app for Android to read; null if the app hasn't one.
  static Future<String?> _track(Directory dir) async {
    try {
      final file = File('${dir.path}/recap-song.m4a');
      if (!file.existsSync()) {
        final data = await rootBundle.load(Recap.track);
        await file.writeAsBytes(data.buffer.asUint8List(data.offsetInBytes, data.lengthInBytes), flush: true);
      }
      return songPath = file.path;
    } catch (_) {
      return null;
    }
  }

  /// Makes the video, in the words of the one sharing it ([words], RecapWords.sharing's by
  /// default), telling [onFrame] the moment each frame shows: null if cancelled.
  static Future<String?> make(RecapData d, RecapLook look, {void Function(double ms)? onFrame, RecapWords? words}) async {
    final said = words ?? RecapWords.sharing();
    _cancelled = false;
    final dir = await folder();
    final name = 'sgbus-${d.year}.mp4';
    final frames = (Recap.durationMs / 1000 * fps).round();
    final audio = await _track(dir);
    final music = audio != null && await RecapBars.load() != null;
    await Native.call('SgBus', 'recapStart', {
      'width': outWidth,
      'height': outHeight,
      'fps': fps,
      'durationMs': Recap.durationMs.round(),
      'name': name,
      'audio': audio,
      'audioStartMs': Recap.songStartMs,
    });
    final raw = File('${dir.path}/recap-frame.rgba');
    try {
      for (var i = 0; i < frames; i++) {
        if (_cancelled) return null;
        final ms = i * 1000 / fps;
        ui.Picture draw() {
          final rec = ui.PictureRecorder();
          final c = Canvas(rec, Rect.fromLTWH(0, 0, outWidth.toDouble(), outHeight.toDouble()));
          c.scale(outWidth / Recap.width);
          paintRecap(c, ms, d, look, music: music, words: said);
          return rec.endRecording();
        }

        // A frame the GPU wouldn't give back as drawn, after every try, goes in as it came.
        final got = await pixels(draw, outWidth, outHeight, look.backgroundAt(ms), ui.ImageByteFormat.rawRgba);
        if (got.bytes == null) throw StateError('no frame');
        await raw.writeAsBytes(got.bytes!.buffer.asUint8List(), flush: true);
        await Native.call('SgBus', 'recapFrame', {'path': raw.path, 'index': i});
        onFrame?.call(ms);
      }
      final done = await Native.call('SgBus', 'recapFinish');
      return '${done?['name'] ?? name}';
    } finally {
      if (raw.existsSync()) raw.deleteSync();
    }
  }

  /// The page [ms] is on (the last, by default), all of it shown and still, as a 1080 by 1920 PNG,
  /// in the words of the one sharing it ([words], RecapWords.sharing's by default).
  ///
  /// Read back as plain pixels and checked, as StatsCard's is: on some Android phones the GPU hands
  /// back memory it used before in place of the picture, which went out as a page of coloured noise
  /// (4 December 2026). Made into a PNG here (package:image). Throws a StateError if it couldn't be
  /// drawn as it is.
  static Future<Uint8List> page(RecapData d, RecapLook look, {double? ms, RecapWords? words}) async {
    final at = Recap.stillAt(ms ?? Recap.durationMs);
    ui.Picture draw() {
      final rec = ui.PictureRecorder();
      paintRecap(Canvas(rec, const Rect.fromLTWH(0, 0, Recap.width, Recap.height)), at, d, look, still: true, words: words ?? RecapWords.sharing());
      return rec.endRecording();
    }

    const w = 1080, h = 1920;
    final got = await pixels(draw, w, h, look.backgroundAt(at), ui.ImageByteFormat.rawStraightRgba);
    if (!got.drawn || got.bytes == null) throw StateError('the page didn\'t draw');
    final raw = got.bytes!;
    final out = img.Image.fromBytes(width: w, height: h, bytes: raw.buffer, bytesOffset: raw.offsetInBytes, numChannels: 4, order: img.ChannelOrder.rgba);
    return img.encodePng(out, level: 6);
  }

  // Tries at reading a picture back before taking what came.
  static const _tries = 4;

  /// [draw]'s picture as [w] by [h] pixels in [format], drawn again (up to [_tries] times, once the
  /// GPU's settled) while it doesn't look drawn ([looksDrawn], with [bg] its background): the last
  /// pixels got, and whether they looked drawn.
  @visibleForTesting
  static Future<({ByteData? bytes, bool drawn})> pixels(ui.Picture Function() draw, int w, int h, Color bg, ui.ImageByteFormat format) async {
    ByteData? last;
    for (var i = 0; i < _tries; i++) {
      final picture = draw();
      final image = await picture.toImage(w, h);
      picture.dispose();
      try {
        last = await image.toByteData(format: format);
      } finally {
        image.dispose();
      }
      if (last != null && last.lengthInBytes == w * h * 4 && looksDrawn(last, w, h, bg)) return (bytes: last, drawn: true);
      await Future<void>.delayed(const Duration(milliseconds: 120));
    }
    return (bytes: last != null && last.lengthInBytes == w * h * 4 ? last : null, drawn: false);
  }

  /// Whether RGBA pixels [raw], [w] by [h], show the page's background [bg] where it's sure to be:
  /// along the edges, 4 px in, every 40 px, at least half of them (bubbles cross a few). A
  /// background that isn't opaque isn't checked.
  @visibleForTesting
  static bool looksDrawn(ByteData raw, int w, int h, Color bg) {
    if (bg.a < 1) return true;
    int ch(double v) => (v * 255).round();
    final want = [ch(bg.r), ch(bg.g), ch(bg.b)];
    var n = 0, hits = 0;
    void at(int x, int y) {
      n++;
      final o = (y * w + x) * 4;
      for (var k = 0; k < 3; k++) {
        if ((raw.getUint8(o + k) - want[k]).abs() > 10) return;
      }
      hits++;
    }

    for (var x = 4; x < w - 4; x += 40) {
      at(x, 4);
      at(x, h - 5);
    }
    for (var y = 4; y < h - 4; y += 40) {
      at(4, y);
      at(w - 5, y);
    }
    return hits * 2 >= n;
  }

  /// The page [ms] is on, through Android's share sheet, as Spotify Wrapped's cards are shared.
  static Future<void> sharePage(RecapData d, RecapLook look, {double? ms}) async {
    final png = await page(d, look, ms: ms);
    await Native.call('SgBus', 'shareImage', {
      'data': base64Encode(png),
      'name': 'sgbus-${d.year}.png',
      'title': tr('recap.storyTitle', 'Your {year} story', {'year': d.year}),
      'text': tr('recap.shareText', 'My {year} on SG Bus Timings: sgbus.uwuapps.org', {'year': d.year}),
    });
  }

  static Future<void> share(String name, int year) => Native.call('SgBus', 'recapShare', {
        'name': name,
        'title': tr('recap.title', 'Your {year} in a video', {'year': year}),
        'text': tr('recap.shareText', 'My {year} on SG Bus Timings: sgbus.uwuapps.org', {'year': year}),
      });
}

/// Your year as a story, full screen, as Spotify Wrapped's (4 December 2026): it plays as it
/// opens, with the song from its start, each page on its own and staying Recap.holdMs to be read
/// before the next comes on, the end page staying while the song plays on, looping. Tap right or
/// left for the next or last page, hold to pause, pull down or ✕ to close. Share this page shares
/// the one showing; Save as video is a thing apart, made then and sent to the share sheet, or the
/// one kept, if it was made from the same numbers and look.
class RecapWindow extends StatefulWidget {
  const RecapWindow({super.key, required this.year});
  final int year;

  /// Whether this app can show it: the song's player and the encoder, Android's.
  static bool get can => Native.has('recapvideo');

  /// Opens it full screen, on black, as a story.
  static Future<void> open(int year) async {
    final context = AppNav.context;
    if (context == null) return;
    await showGeneralDialog<void>(
      context: context,
      barrierDismissible: false,
      barrierColor: Colors.black,
      transitionDuration: const Duration(milliseconds: 200),
      pageBuilder: (_, _, _) => RecapWindow(year: year),
      transitionBuilder: (_, a, _, child) => FadeTransition(opacity: a, child: child),
    );
  }

  @override
  State<RecapWindow> createState() => _RecapWindowState();
}

class _RecapWindowState extends State<RecapWindow> with SingleTickerProviderStateMixin {
  late RecapData _data;
  RecapLook? _look; // the app's look as the window opened
  late final Ticker _ticker = createTicker(_tick);
  double _t = 0; // where the story is, in story time (Recap.storyAt)
  double _base = 0; // where it was when the ticker last started
  String? _file; // the video, once made (or kept from before, made the same)
  bool _failed = false;
  bool _making = false;
  double _made = 0; // how far the video's got, 0 to 1
  bool _playing = false; // playing (with the song, if there is one): taps and holds work
  bool _music = false;
  bool _paused = false;
  double _drag = 0; // pulled down this far, to close

  static List<Map> _trips() => Store.I.list(Trip.tripsKey).whereType<Map>().toList();

  @override
  void initState() {
    super.initState();
    _data = RecapData.of(_trips(), widget.year);
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      setState(() => _look = RecapLook.of(context));
      unawaited(_play());
    });
  }

  // Played from story time [from], with the song from its start, [from] into it, looping, until
  // the window closes.
  Future<void> _play({double from = 0}) async {
    if (!mounted) return;
    if (_ticker.isActive) _ticker.stop();
    final path = await RecapMaker.song();
    final bars = await RecapBars.load();
    if (!mounted) return;
    var music = false;
    if (path != null && bars != null) {
      try {
        await Native.call('SgBus', 'recapPlay', {'path': path, 'startMs': from.round()});
        music = true;
      } catch (_) {
        // Silent, then.
      }
    }
    if (!mounted) {
      if (music) Native.call('SgBus', 'recapStop').catchError((_) => null);
      return;
    }
    _base = from;
    setState(() {
      _playing = true;
      _music = music;
      _paused = false;
      _t = from;
    });
    _ticker.start();
  }

  void _tick(Duration t) => setState(() => _t = _base + t.inMicroseconds / 1000);

  // Held: it stops where it is, the song too.
  void _pause() {
    if (!_playing || _paused) return;
    if (_ticker.isActive) _ticker.stop();
    if (_music) Native.call('SgBus', 'recapStop').catchError((_) => null);
    setState(() => _paused = true);
  }

  void _resume() {
    if (_paused && !_making) unawaited(_play(from: _t));
  }

  // A tap: the next page ([by] 1), or back ([by] -1) to the start of this one, or the one before
  // if this one's only just begun.
  void _skip(int by) {
    if (!_playing || _making) return;
    final i = Recap.storyAt(_t).i;
    final last = Recap.scenes.length - 1;
    if (by > 0) {
      if (i < last) unawaited(_play(from: Recap.storyStarts[i + 1]));
      return;
    }
    final back = i > 0 && _t - Recap.storyStarts[i] < 1000 ? i - 1 : i;
    unawaited(_play(from: Recap.storyStarts[back]));
  }

  // Stops the song and the story; [closing], from dispose, without a rebuild.
  void _stop({bool closing = false}) {
    if (_ticker.isActive) _ticker.stop();
    if (_playing && _music) Native.call('SgBus', 'recapStop').catchError((_) => null);
    if (!closing && mounted && _playing) setState(() => _playing = false);
    _playing = false;
    _paused = false;
  }

  static String _same(RecapData d, RecapLook l) => jsonEncode({'data': d.toJson(), 'look': l.toJson()});

  // Save as video: the one kept, if it was made from the same numbers and look; else made now, the
  // story held meanwhile (the frames are drawn here), then kept. Either way, to the share sheet.
  Future<void> _video() async {
    final look = _look;
    if (_making || look == null) return;
    final kept = await RecapMaker.kept(widget.year);
    if (!mounted) return;
    if (kept != null && _same(kept.data, kept.look) == _same(_data, look)) {
      setState(() => _file = kept.name);
      return _shareVideo();
    }
    _pause();
    RecapMaker.forget(widget.year);
    setState(() {
      _making = true;
      _failed = false;
      _file = null;
      _made = 0;
    });
    try {
      final file = await RecapMaker.make(_data, look, onFrame: (ms) {
        if (mounted) setState(() => _made = (ms / Recap.durationMs).clamp(0.0, 1.0));
      });
      if (file != null) RecapMaker.keep(file, _data, look);
      if (!mounted) return;
      setState(() {
        _file = file;
        _making = false;
      });
      if (file != null) await _shareVideo();
    } catch (_) {
      if (mounted) setState(() => _failed = true);
    } finally {
      if (mounted) {
        setState(() => _making = false);
        _resume();
      }
    }
  }

  Future<void> _shareVideo() async {
    final f = _file;
    if (f == null) return;
    await RecapMaker.share(f, widget.year).catchError((_) => AppNav.say(tr('recap.failed', "Couldn't make the video. Please try again.")));
  }

  void _cancelVideo() {
    if (!_making) return;
    RecapMaker.cancel();
  }

  @override
  void dispose() {
    if (_making) RecapMaker.cancel();
    _stop(closing: true);
    _ticker.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final look = _look ?? RecapLook.of(context);
    final st = Recap.storyAt(_t);
    final status = _failed
        ? tr('recap.failed', "Couldn't make the video. Please try again.")
        : _making
            ? tr('recap.making', 'Making your video… {p}%', {'p': (_made * 100).round()})
            : _file != null
                ? tr('recap.ready', 'Your video is ready.')
                : '';
    const white = Colors.white;
    final light = TextButton.styleFrom(foregroundColor: white);
    // Whether the page showing is on the brand's colour (the ✕ follows).
    final scene = Recap.scenes[st.i].$1;
    final brandScene = scene == 'intro' || scene == 'end';

    // The story: tap its right for the next page, its left for the one before; hold to pause;
    // pull it down to close.
    final story = LayoutBuilder(
      builder: (context, box) => GestureDetector(
        behavior: HitTestBehavior.opaque,
        onTapUp: (e) => _skip(e.localPosition.dx < box.maxWidth / 3 ? -1 : 1),
        onLongPressStart: (_) => _pause(),
        onLongPressEnd: (_) => _resume(),
        onVerticalDragUpdate: (e) => setState(() => _drag = math.max(0, _drag + e.delta.dy)),
        onVerticalDragEnd: (e) {
          if (_drag > 120 || (e.primaryVelocity ?? 0) > 700) {
            Navigator.pop(context);
          } else {
            setState(() => _drag = 0);
          }
        },
        child: ClipRRect(
          borderRadius: BorderRadius.circular(16),
          child: CustomPaint(
            key: const ValueKey('recap.preview'),
            size: Size.infinite,
            painter: _RecapPainter(_t, _data, look, music: _playing && _music),
          ),
        ),
      ),
    );

    return Material(
      color: Colors.black,
      child: SafeArea(
        child: Transform.translate(
          offset: Offset(0, _drag),
          child: Column(children: [
            Expanded(
              child: Center(
                child: Padding(
                  padding: const EdgeInsets.fromLTRB(8, 8, 8, 4),
                  child: AspectRatio(
                    aspectRatio: Recap.width / Recap.height,
                    child: Stack(fit: StackFit.expand, children: [
                      Semantics(label: tr('recap.storyTitle', 'Your {year} story', {'year': widget.year}), child: story),
                      Positioned(
                        top: 28,
                        right: 4,
                        child: IconButton(
                          key: const ValueKey('recap.close'),
                          tooltip: tr('donate.close', 'Close'),
                          color: brandScene ? look.onBrand : look.ink,
                          icon: const Icon(Icons.close),
                          onPressed: () => Navigator.pop(context),
                        ),
                      ),
                    ]),
                  ),
                ),
              ),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 4, 16, 12),
              child: Column(mainAxisSize: MainAxisSize.min, children: [
                if (status.isNotEmpty) Text(status, key: const ValueKey('recap.status'), textAlign: TextAlign.center, style: const TextStyle(color: white, fontWeight: FontWeight.w600)),
                if (_making) ...[
                  const SizedBox(height: 8),
                  LinearProgressIndicator(value: _made, color: white, backgroundColor: white.withValues(alpha: 0.2)),
                ],
                const SizedBox(height: 4),
                Text(tr('recap.note', 'Made on this device from Your trips. Nothing leaves it unless you share it.'), textAlign: TextAlign.center, style: TextStyle(color: white.withValues(alpha: 0.7), fontSize: 12)),
                const SizedBox(height: 8),
                Wrap(alignment: WrapAlignment.center, spacing: 8, runSpacing: 4, children: [
                  if (!_making && Native.has('shareimage'))
                    TextButton(
                      key: const ValueKey('recap.sharePage'),
                      style: light,
                      onPressed: () {
                        // The page showing, held still while it's shared.
                        _pause();
                        RecapMaker.sharePage(_data, look, ms: st.v).catchError((_) => AppNav.say(tr('history.imageFailed', 'Couldn’t make the picture. Please try again.')));
                      },
                      child: Text(tr('recap.sharePage', 'Share this page')),
                    ),
                  if (_making)
                    TextButton(key: const ValueKey('recap.cancel'), style: light, onPressed: _cancelVideo, child: Text(tr('common.cancel', 'Cancel')))
                  else if (_file != null)
                    FilledButton.icon(
                      key: const ValueKey('recap.share'),
                      style: FilledButton.styleFrom(backgroundColor: white, foregroundColor: Colors.black),
                      icon: const Icon(Icons.share_outlined),
                      label: Text(tr('recap.share', 'Share video')),
                      onPressed: _shareVideo,
                    )
                  else
                    FilledButton.icon(
                      key: const ValueKey('recap.video'),
                      style: FilledButton.styleFrom(backgroundColor: white, foregroundColor: Colors.black),
                      icon: const Icon(Icons.movie_outlined),
                      label: Text(tr('recap.saveAs', 'Save as video')),
                      onPressed: _video,
                    ),
                ]),
              ]),
            ),
          ]),
        ),
      ),
    );
  }
}

class _RecapPainter extends CustomPainter {
  _RecapPainter(this.t, this.data, this.look, {this.music = false});
  final double t;
  final RecapData data;
  final RecapLook look;
  final bool music;

  // [t] is story time (Recap.storyAt): the story plays the song from its start (the video, from
  // Recap.songStartMs), its bars too, and each page stays on after it's played.
  @override
  void paint(Canvas canvas, Size size) {
    canvas.scale(size.width / Recap.width);
    final st = Recap.storyAt(t);
    paintRecap(canvas, st.v, data, look, music: music, songFrom: 0, story: (t: t, i: st.i, share: st.share));
  }

  @override
  bool shouldRepaint(_RecapPainter old) => old.t != t || old.data != data || old.music != music;
}

/// Once a year from each December, a window offering the year's story (the site's js/recap.js), for
/// a year of at least [minTrips] trips, never over anything else, as ShareTip's is: 2027's in
/// December 2027, and so on, every year (4 December 2026).
class RecapNudge {
  RecapNudge._();
  static const offerKey = 'sgbus_recap_offer';
  static const minTrips = 3;
  static const waitMs = 5000;
  static const tryMs = 3000;
  static bool offeredNow = false;

  /// The year, in its December, if it's full enough.
  static int? get year {
    final now = DateTime.fromMillisecondsSinceEpoch(When.nowMs() + 8 * 3600 * 1000, isUtc: true);
    if (now.month < RecapData.fromMonth) return null;
    final trips = Store.I.list(Trip.tripsKey).whereType<Map>().where((t) => DateTime.fromMillisecondsSinceEpoch(((t['startedAt'] as num?) ?? 0).toInt() + 8 * 3600 * 1000, isUtc: true).year == now.year);
    return trips.length >= minTrips ? now.year : null;
  }

  static bool get due {
    final y = year;
    return y != null && RecapWindow.can && Store.I.get(offerKey) != '$y' && Pages.shows('trips');
  }

  /// Starts trying, with [quiet] saying when nothing else is on screen.
  static void start(bool Function() quiet) {
    if (!due) return;
    Timer(const Duration(milliseconds: waitMs), () {
      if (!due || (quiet() && show())) return;
      Timer.periodic(const Duration(milliseconds: tryMs), (timer) {
        if (!due || (quiet() && show())) timer.cancel();
      });
    });
  }

  static bool show() {
    final context = AppNav.context;
    final y = year;
    if (context == null || y == null) return false;
    offeredNow = true;
    Store.I.put(offerKey, '$y');
    showDialog<void>(context: context, builder: (_) => RecapNudgeWindow(year: y));
    return true;
  }
}

class RecapNudgeWindow extends StatelessWidget {
  const RecapNudgeWindow({super.key, required this.year});
  final int year;

  @override
  Widget build(BuildContext context) => AlertDialog(
        title: Text(tr('recap.storyTitle', 'Your {year} story', {'year': year})),
        content: Text(tr('recap.storyNudge',
            'Your year on the buses and trains, as a story made from Your trips: your totals, Trip Mix, your most-ridden bus and line, and more. Watch it, share a page, or save it as a video.')),
        actions: [
          TextButton(key: const ValueKey('recapNudge.close'), onPressed: () => Navigator.pop(context), child: Text(tr('donate.close', 'Close'))),
          FilledButton(
            key: const ValueKey('recapNudge.go'),
            onPressed: () {
              Navigator.pop(context);
              AppNav.page.value = 'trips';
              Timer(const Duration(milliseconds: 300), () => RecapWindow.open(year));
            },
            child: Text(tr('recap.watch', 'Watch my story')),
          ),
        ],
      );
}
