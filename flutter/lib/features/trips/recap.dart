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
// files. Once the video's made, the window plays it back with the song, and the last page stays
// while the song plays on, looping (SgBusPlugin.recapPlay), and can be shared as a picture.
//
// Offered in Your trips' stats, for the year (the one before, in January, until a trip this year),
// and once each December (RecapNudge, offerKey), as ShareTip's window is. Android only
// (Native.has('recapvideo')).
import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:math' as math;
import 'dart:ui' as ui;

import 'package:flutter/scheduler.dart';
import 'package:flutter/services.dart';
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

  static const maxModes = 4;
  static const _sgOffsetMs = 8 * 3600 * 1000;
  static DateTime _sg(int ms) => DateTime.fromMillisecondsSinceEpoch(ms + _sgOffsetMs, isUtc: true);
  static double _num(Object? v) => (v as num?)?.toDouble() ?? 0;
  static int _start(Map t) => _num(t['startedAt']).toInt();

  /// The year to show: this one, or in January, last year's until a trip this year. Null with
  /// no trip in either.
  static int? yearFor(List<Map> trips, int nowMs) {
    final now = _sg(nowMs);
    if (trips.any((t) => _sg(_start(t)).year == now.year)) return now.year;
    if (now.month == 1 && trips.any((t) => _sg(_start(t)).year == now.year - 1)) return now.year - 1;
    return null;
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
  final List<String>? fallback;
  static const walk = Color(0xFF2F9E44);
  static const wait = Color(0xFFF08C00);
  static const ride = Color(0xFF1C7ED6);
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

/// One frame, [ms] into the video (and Recap.songStartMs plus that into the song), in 1080 by 1920
/// points: in step with the site's Recap.frame. [music]: the song's playing, so the pill's drawn;
/// [still]: the last page alone, as shared, without the pill or the bar along the top.
void paintRecap(Canvas c, double ms, RecapData d, RecapLook l, {bool music = false, bool still = false}) {
  final s = Recap.sceneAt(ms);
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
  final kick = music ? RecapBars.at(ms + Recap.songStartMs, 0) : 0.0;
  final bubble = brandScene ? l.onBrand : l.brand;
  for (var i = 0; i < 9; i++) {
    final seed = (i * 7919) % 97;
    final x = ((seed * 37) % 100) / 100 * w;
    final speed = 0.04 + (seed % 5) * 0.012;
    final y = h + 200 - ((ms * speed + seed * 53) % (h + 400));
    final r = 40 + (seed % 7) * 22 + kick * 10;
    c.drawCircle(Offset(x, y), r, Paint()..color = bubble.withValues(alpha: 0.08 + (seed % 3) * 0.03));
  }

  void heading(String t, double y) => text(t, pad, y, 84, FontWeight.w800, ink);

  switch (s.id) {
    case 'intro':
      text('SG Bus Timings', w / 2, 700, 48, FontWeight.w600, ink, align: TextAlign.center);
      final k = _pop(s.step / 0.8) * (1 + 0.04 * (music ? RecapBars.at(ms + Recap.songStartMs, 0) : 0));
      c.save();
      c.translate(w / 2, 980);
      c.scale(k, k);
      text(tr('recap.your', 'Your {year}', {'year': d.year}), 0, 0, 200, FontWeight.w800, ink, align: TextAlign.center);
      c.restore();
      text(tr('recap.onTheBuses', 'on the buses and trains'), w / 2, 1110, 52, FontWeight.w500, muted, align: TextAlign.center, alpha: _easeOut((s.step - 1.5) / 1));
    case 'totals':
      heading(tr('recap.youTook', 'You took'), 420);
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
      heading(tr('recap.tops', 'Your tops'), 420);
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
      text(tr('recap.thatsYour', "That's your {year}", {'year': d.year}), 0, 0, 104, FontWeight.w800, ink, align: TextAlign.center);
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
      final bh = 8 + RecapBars.at(ms + Recap.songStartMs, i) * 40;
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
  for (final (_, steps) in Recap.scenes) {
    final len = steps * Recap.stepMs;
    c.drawRRect(rr(x, 72, part, 10, 5), Paint()..color = (brandScene ? l.onBrand : l.ink).withValues(alpha: 0.2));
    final done = _clamp((ms - at) / len);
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

  /// Makes the video, telling [onFrame] the moment each frame shows: null if cancelled.
  static Future<String?> make(RecapData d, RecapLook look, {void Function(double ms)? onFrame}) async {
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
        final rec = ui.PictureRecorder();
        final c = Canvas(rec, Rect.fromLTWH(0, 0, outWidth.toDouble(), outHeight.toDouble()));
        c.scale(outWidth / Recap.width);
        paintRecap(c, ms, d, look, music: music);
        final picture = rec.endRecording();
        final image = await picture.toImage(outWidth, outHeight);
        picture.dispose();
        final bytes = await image.toByteData(format: ui.ImageByteFormat.rawRgba);
        image.dispose();
        await raw.writeAsBytes(bytes!.buffer.asUint8List(), flush: true);
        await Native.call('SgBus', 'recapFrame', {'path': raw.path, 'index': i});
        onFrame?.call(ms);
      }
      final done = await Native.call('SgBus', 'recapFinish');
      return '${done?['name'] ?? name}';
    } finally {
      if (raw.existsSync()) raw.deleteSync();
    }
  }

  /// The last page alone, as a 1080 by 1920 PNG.
  static Future<Uint8List> page(RecapData d, RecapLook look) async {
    final rec = ui.PictureRecorder();
    paintRecap(Canvas(rec, const Rect.fromLTWH(0, 0, Recap.width, Recap.height)), Recap.durationMs, d, look, still: true);
    final image = await rec.endRecording().toImage(Recap.width.toInt(), Recap.height.toInt());
    final bytes = await image.toByteData(format: ui.ImageByteFormat.png);
    image.dispose();
    return bytes!.buffer.asUint8List();
  }

  /// The last page, through Android's share sheet, as Spotify Wrapped's last card is shared.
  static Future<void> sharePage(RecapData d, RecapLook look) async {
    final png = await page(d, look);
    await Native.call('SgBus', 'shareImage', {
      'data': base64Encode(png),
      'name': 'sgbus-${d.year}.png',
      'title': tr('recap.title', 'Your {year} in a video', {'year': d.year}),
      'text': tr('recap.shareText', 'My {year} on SG Bus Timings: sgbus.uwuapps.org', {'year': d.year}),
    });
  }

  static Future<void> share(String name, int year) => Native.call('SgBus', 'recapShare', {
        'name': name,
        'title': tr('recap.title', 'Your {year} in a video', {'year': year}),
        'text': tr('recap.shareText', 'My {year} on SG Bus Timings: sgbus.uwuapps.org', {'year': year}),
      });
}

/// The window the video's made in: the frames as they're drawn and how far it's got; then it
/// plays back with the song, and the last page stays while the song plays on, looping. Share
/// video, or Share this page.
class RecapWindow extends StatefulWidget {
  const RecapWindow({super.key, required this.year});
  final int year;

  /// Whether this app can make one: Android's encoder.
  static bool get can => Native.has('recapvideo');

  static Future<void> open(int year) async {
    final context = AppNav.context;
    if (context == null) return;
    await showDialog<void>(context: context, barrierDismissible: false, builder: (_) => RecapWindow(year: year));
  }

  @override
  State<RecapWindow> createState() => _RecapWindowState();
}

class _RecapWindowState extends State<RecapWindow> with SingleTickerProviderStateMixin {
  late RecapData _data;
  late final Ticker _ticker = createTicker(_tick);
  double _ms = 0;
  String? _file;
  bool _failed = false;
  bool _making = false;
  bool _playing = false;

  @override
  void initState() {
    super.initState();
    _data = RecapData.of(Store.I.list(Trip.tripsKey).whereType<Map>().toList(), widget.year);
    WidgetsBinding.instance.addPostFrameCallback((_) => _make());
  }

  // Back from the start, with the song from Recap.songStartMs; the last page stays while it plays
  // on, looping, until the window closes.
  Future<void> _play() async {
    final path = RecapMaker.songPath;
    final bars = RecapBars.loaded;
    if (path == null || bars == null || !mounted) return;
    try {
      await Native.call('SgBus', 'recapPlay', {'path': path, 'startMs': Recap.songStartMs});
    } catch (_) {
      return;
    }
    if (!mounted || _file == null) {
      _stop();
      return;
    }
    setState(() {
      _playing = true;
      _ms = 0;
    });
    _ticker.start();
  }

  void _tick(Duration t) => setState(() => _ms = t.inMicroseconds / 1000);

  // Stops the song and the page drawn to it; [closing], from dispose, without a rebuild.
  void _stop({bool closing = false}) {
    if (_ticker.isActive) _ticker.stop();
    if (_playing) Native.call('SgBus', 'recapStop').catchError((_) => null);
    if (!closing && mounted && _playing) setState(() => _playing = false);
    _playing = false;
  }

  Future<void> _make() async {
    if (!mounted) return;
    _stop();
    final look = RecapLook.of(context);
    setState(() {
      _making = true;
      _failed = false;
      _file = null;
      _ms = 0;
    });
    try {
      final file = await RecapMaker.make(_data, look, onFrame: (ms) {
        if (mounted) setState(() => _ms = ms);
      });
      if (mounted) setState(() => _file = file);
      if (file != null) unawaited(_play());
    } catch (_) {
      if (mounted) setState(() => _failed = true);
    } finally {
      if (mounted) setState(() => _making = false);
    }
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
    final sg = context.sg;
    final look = RecapLook.of(context);
    final p = (_ms / Recap.durationMs).clamp(0, 1);
    final status = _failed
        ? tr('recap.failed', "Couldn't make the video. Please try again.")
        : _file != null
            ? tr('recap.ready', 'Your video is ready.')
            : tr('recap.making', 'Making your video… {p}%', {'p': (p * 100).round()});
    return AlertDialog(
      title: Text(tr('recap.title', 'Your {year} in a video', {'year': widget.year})),
      content: SingleChildScrollView(
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          Center(
            child: ClipRRect(
              borderRadius: BorderRadius.circular(18),
              child: SizedBox(
                width: 180,
                height: 320,
                child: CustomPaint(key: const ValueKey('recap.preview'), painter: _RecapPainter(_playing || _file == null ? _ms : Recap.durationMs, _data, look, music: _playing)),
              ),
            ),
          ),
          const SizedBox(height: 12),
          Text(status, key: const ValueKey('recap.status'), textAlign: TextAlign.center, style: const TextStyle(fontWeight: FontWeight.w600)),
          const SizedBox(height: 6),
          Text(tr('recap.note', 'Made on this device from Your trips. Nothing leaves it unless you share it.'), textAlign: TextAlign.center, style: TextStyle(color: sg.muted, fontSize: 13)),
        ]),
      ),
      actions: [
        TextButton(key: const ValueKey('recap.close'), onPressed: () => Navigator.pop(context), child: Text(tr('donate.close', 'Close'))),
        if (_failed || _file != null) TextButton(key: const ValueKey('recap.again'), onPressed: _make, child: Text(tr('recap.again', 'Make it again'))),
        if (!_making && Native.has('shareimage'))
          TextButton(
            key: const ValueKey('recap.sharePage'),
            onPressed: () => RecapMaker.sharePage(_data, look).catchError((_) => AppNav.say(tr('history.imageFailed', 'Couldn’t make the picture. Please try again.'))),
            child: Text(tr('recap.sharePage', 'Share this page')),
          ),
        if (_file != null)
          FilledButton.icon(
            key: const ValueKey('recap.share'),
            icon: const Icon(Icons.share_outlined),
            label: Text(tr('recap.share', 'Share video')),
            onPressed: () => RecapMaker.share(_file!, widget.year).catchError((_) => AppNav.say(tr('recap.failed', "Couldn't make the video. Please try again."))),
          ),
      ],
    );
  }
}

class _RecapPainter extends CustomPainter {
  _RecapPainter(this.ms, this.data, this.look, {this.music = false});
  final double ms;
  final RecapData data;
  final RecapLook look;
  final bool music;

  @override
  void paint(Canvas canvas, Size size) {
    canvas.scale(size.width / Recap.width);
    paintRecap(canvas, ms, data, look, music: music);
  }

  @override
  bool shouldRepaint(_RecapPainter old) => old.ms != ms || old.data != data || old.music != music;
}

/// Once each December, a window offering the year's video (the site's js/recap.js), for a year of
/// at least [minTrips] trips, never over anything else, as ShareTip's is.
class RecapNudge {
  RecapNudge._();
  static const offerKey = 'sgbus_recap_offer';
  static const minTrips = 3;
  static const waitMs = 5000;
  static const tryMs = 3000;
  static bool offeredNow = false;

  /// December's year, if it's December and the year's full enough.
  static int? get year {
    final now = DateTime.fromMillisecondsSinceEpoch(When.nowMs() + 8 * 3600 * 1000, isUtc: true);
    if (now.month != 12) return null;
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
        title: Text(tr('recap.title', 'Your {year} in a video', {'year': year})),
        content: Text(tr('recap.nudge',
            'Your year on the buses and trains, as an 18-second video made from Your trips: your totals, Trip Mix, your most-ridden bus and line, and more. Ready for your stories.')),
        actions: [
          TextButton(key: const ValueKey('recapNudge.close'), onPressed: () => Navigator.pop(context), child: Text(tr('donate.close', 'Close'))),
          FilledButton(
            key: const ValueKey('recapNudge.go'),
            onPressed: () {
              Navigator.pop(context);
              AppNav.page.value = 'trips';
              Timer(const Duration(milliseconds: 300), () => RecapWindow.open(year));
            },
            child: Text(tr('recap.go', 'Make my video')),
          ),
        ],
      );
}
