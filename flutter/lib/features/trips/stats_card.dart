// Your trip stats as a picture (the site's statsImage, js/history.js): one portrait card, 1080 by
// 1350, of Total Stats, Trip Mix and Trip Modes, in the app's colours. Drawn on the phone, so
// nothing about your trips leaves it unless you share it.
//
// StatsCard.png(...) draws it; StatsCard.share(...) sends it: Android's share sheet
// (SgBusPlugin.shareImage), or on the desktop, copied and saved in Downloads, as a screenshot is.
//
// On some Android phones the GPU can hand back memory it used before instead of the card: what was
// on screen, such as Your year in a video's window over Your trips, smeared sideways (Augy,
// 3 December 2026). So the card is read back as plain pixels and checked where its colours are
// known, drawn again if they're not there, and made into a PNG here (package:image), never sent
// as anything but the card.
import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';
import 'dart:ui' as ui;

import 'package:image/image.dart' as img;
import 'package:material_ui/material_ui.dart';
import 'package:pasteboard/pasteboard.dart';

import '../../app/nav.dart';
import '../../desktop/desktop.dart';
import '../../i18n/i18n.dart';
import '../../native/native_bridge.dart';
import '../../theme/theme.dart';

/// The numbers on the card, as the stats on Your trips show them.
class StatsNumbers {
  const StatsNumbers({required this.trips, required this.rides, required this.walk, required this.wait, required this.ride, required this.since, required this.modes});
  final int trips;
  final int rides;
  final double walk;
  final double wait;
  final double ride;
  final String since; // "Mon 3 Nov", as Your trips says it
  final List<MapEntry<String, int>> modes; // most ridden first
  double get all => walk + wait + ride;
}

class StatsCard {
  StatsCard._();

  static const width = 1080.0;
  static const height = 1350.0;
  static const _maxModes = 5;
  // Trip Mix's three, the same whatever the colours: told apart at a glance (js/history.js).
  static const _walk = Color(0xFF2F9E44);
  static const _wait = Color(0xFFF08C00);
  static const _ride = Color(0xFF1C7ED6);

  /// Whether this app can send the picture somewhere: Android's share sheet, or the desktop.
  static bool get canShare => Native.has('shareimage') || Native.has('desktop');

  static String _pct(double part, double whole) => '${whole > 0 ? (part / whole * 100).round() : 0}%';

  // Tries at drawing the card before giving up on a GPU that keeps answering with something else.
  static const _tries = 4;

  /// The card as a PNG, in [font] (the look's own: Jua, or the phone's in Material You), with
  /// [fallback] for what it hasn't got, as the theme has them. Throws a StateError if the card
  /// couldn't be drawn as it is (see the top of this file).
  static Future<Uint8List> png(StatsNumbers d, SgColors sg, String Function(double min) dur, String Function(int n) ridesText,
      {String? font, List<String>? fallback}) async {
    final bg = sg.surface.a < 1 ? Color.alphaBlend(sg.surface, sg.bg.withValues(alpha: 1)) : sg.surface;
    // Where the card's colours are known: the banner's top edge, and the page's bottom corners.
    final known = [
      (const Offset(width / 2, 6), Color.alphaBlend(sg.brand, bg.withValues(alpha: 1))),
      (const Offset(8, height - 8), bg.withValues(alpha: 1)),
      (const Offset(width - 8, height - 8), bg.withValues(alpha: 1)),
    ];
    for (var i = 0; i < _tries; i++) {
      final image = await _picture(d, sg, dur, ridesText, font: font, fallback: fallback).toImage(width.toInt(), height.toInt());
      final ByteData? raw;
      try {
        raw = await image.toByteData(format: ui.ImageByteFormat.rawStraightRgba);
      } finally {
        image.dispose();
      }
      if (raw != null && raw.lengthInBytes == width * height * 4 && looksDrawn(raw, width.toInt(), known)) {
        final out = img.Image.fromBytes(width: width.toInt(), height: height.toInt(), bytes: raw.buffer, bytesOffset: raw.offsetInBytes, numChannels: 4, order: img.ChannelOrder.rgba);
        return img.encodePng(out, level: 6);
      }
      // Again once the screen's drawn its next frame, when the GPU's settled.
      await Future<void>.delayed(const Duration(milliseconds: 120));
    }
    throw StateError('the stats card didn\'t draw');
  }

  /// Whether the RGBA pixels [raw], [w] wide, have each colour in [known] where it's meant to be
  /// (give or take a little, for the GPU's rounding).
  @visibleForTesting
  static bool looksDrawn(ByteData raw, int w, List<(Offset, Color)> known) {
    int ch(double v) => (v * 255).round();
    for (final (at, colour) in known) {
      final o = (at.dy.toInt() * w + at.dx.toInt()) * 4;
      if (o < 0 || o + 3 >= raw.lengthInBytes) return false;
      final want = [ch(colour.r), ch(colour.g), ch(colour.b)];
      for (var k = 0; k < 3; k++) {
        if ((raw.getUint8(o + k) - want[k]).abs() > 8) return false;
      }
    }
    return true;
  }

  static ui.Picture _picture(StatsNumbers d, SgColors sg, String Function(double min) dur, String Function(int n) ridesText, {String? font, List<String>? fallback}) {
    final rec = ui.PictureRecorder();
    final c = Canvas(rec, const Rect.fromLTWH(0, 0, width, height));
    const pad = 72.0;
    const inner = width - pad * 2;
    final ink = sg.ink;
    final muted = sg.muted;
    final tile = ink.withValues(alpha: 0.07);
    final track = ink.withValues(alpha: 0.12);
    final bg = sg.surface.a < 1 ? Color.alphaBlend(sg.surface, sg.bg.withValues(alpha: 1)) : sg.surface;

    // Text at (x, y), y its baseline, cut short with an ellipsis to fit `max`.
    void text(String s, double x, double y, double size, FontWeight weight, Color colour, {double? max, TextAlign align = TextAlign.left}) {
      final p = TextPainter(
        text: TextSpan(text: s, style: TextStyle(fontFamily: font, fontFamilyFallback: fallback, fontSize: size, fontWeight: weight, color: colour, height: 1)),
        textDirection: TextDirection.ltr,
        maxLines: 1,
        ellipsis: '…',
      )..layout(maxWidth: max ?? inner);
      final dx = align == TextAlign.right ? x - p.width : align == TextAlign.center ? x - p.width / 2 : x;
      p.paint(c, Offset(dx, y - p.computeDistanceToActualBaseline(TextBaseline.alphabetic)));
    }

    RRect r(double x, double y, double w, double h, double rad) => RRect.fromRectAndRadius(Rect.fromLTWH(x, y, w, h), Radius.circular(rad));

    // The page behind, and the banner.
    c.drawRect(const Rect.fromLTWH(0, 0, width, height), Paint()..color = bg.withValues(alpha: 1));
    c.drawRRect(r(0, -40, width, 330, 48), Paint()..color = sg.brand);
    text('SG Bus Timings', pad, 110, 36, FontWeight.w600, sg.onBrand);
    text(tr('history.myStats', 'My trip stats'), pad, 196, 76, FontWeight.w800, sg.onBrand);
    text(tr('history.sinceDate', 'Since {date}', {'date': d.since}), pad, 250, 34, FontWeight.w500, sg.onBrand);

    // Total Stats: three tiles.
    var y = 340.0;
    text(tr('history.totalStats', 'Total Stats'), pad, y, 40, FontWeight.w700, ink);
    y += 28;
    final tiles = [
      ('${d.trips}', d.trips == 1 ? tr('history.tripWord', 'trip') : tr('history.tripsWord', 'trips')),
      ('${d.rides}', d.rides == 1 ? tr('history.rideWord', 'ride') : tr('history.ridesWord', 'rides')),
      (dur(d.all), tr('history.onTheMove', 'on the move')),
    ];
    const gap = 24.0;
    const tileW = (inner - gap * 2) / 3;
    for (final (i, (big, small)) in tiles.indexed) {
      final x = pad + i * (tileW + gap);
      c.drawRRect(r(x, y, tileW, 190, 28), Paint()..color = tile);
      // As big as fits the tile.
      var size = 76.0;
      while (size > 34) {
        final p = TextPainter(text: TextSpan(text: big, style: TextStyle(fontFamily: font, fontFamilyFallback: fallback, fontSize: size, fontWeight: FontWeight.w800)), textDirection: TextDirection.ltr)..layout();
        if (p.width <= tileW - 40) break;
        size -= 4;
      }
      text(big, x + 24, y + 104, size, FontWeight.w800, ink, max: tileW - 40);
      text(small, x + 24, y + 158, 30, FontWeight.w500, muted, max: tileW - 48);
    }

    // Trip Mix: one bar in three parts, and what each part is.
    y += 190 + 80;
    text(tr('history.mix', 'Trip Mix'), pad, y, 40, FontWeight.w700, ink);
    y += 30;
    final parts = [
      (tr('history.walkingWord', 'Walking'), d.walk, _walk),
      (tr('history.waitingWord', 'Waiting'), d.wait, _wait),
      (tr('history.ridingWord', 'Riding'), d.ride, _ride),
    ];
    c.save();
    c.clipRRect(r(pad, y, inner, 56, 28));
    c.drawRect(Rect.fromLTWH(pad, y, inner, 56), Paint()..color = track);
    var x = pad;
    for (final (_, min, colour) in parts) {
      final w = d.all > 0 ? min / d.all * inner : 0.0;
      c.drawRect(Rect.fromLTWH(x, y, w, 56), Paint()..color = colour);
      x += w;
    }
    c.restore();
    y += 56 + 54;
    for (final (label, min, colour) in parts) {
      c.drawCircle(Offset(pad + 14, y - 11), 14, Paint()..color = colour);
      text('$label · ${dur(min)}', pad + 44, y, 34, FontWeight.w600, ink, max: inner - 180);
      text(_pct(min, d.all), pad + inner, y, 34, FontWeight.w700, ink, align: TextAlign.right);
      y += 54;
    }

    // Trip Modes: a bar each, the most ridden first, the rest as Others.
    y += 36;
    text(tr('history.modes', 'Trip Modes'), pad, y, 40, FontWeight.w700, ink);
    y += 22;
    final shown = d.modes.take(_maxModes).map((m) => (m.key, m.value)).toList();
    final rest = d.modes.skip(_maxModes).fold<int>(0, (n, m) => n + m.value);
    if (rest > 0) shown[_maxModes - 1] = (tr('history.others', 'Others'), shown[_maxModes - 1].$2 + rest);
    final rowH = ((height - 110 - y) / (shown.isEmpty ? 1 : shown.length)).clamp(0.0, 84.0);
    for (final (mode, n) in shown) {
      y += rowH;
      text('$mode (${ridesText(n)})', pad, y - 26, 32, FontWeight.w600, ink, max: inner - 140);
      text(_pct(n.toDouble(), d.rides.toDouble()), pad + inner, y - 26, 32, FontWeight.w700, ink, align: TextAlign.right);
      c.drawRRect(r(pad, y - 14, inner, 14, 7), Paint()..color = track);
      c.drawRRect(r(pad, y - 14, (d.rides > 0 ? n / d.rides * inner : 0.0).clamp(14.0, inner), 14, 7), Paint()..color = sg.brandInk);
    }

    // Where it's from.
    text('sgbus.uwuapps.org', width / 2, height - 56, 30, FontWeight.w600, muted, align: TextAlign.center);

    return rec.endRecording();
  }

  /// Sends the card: Android's share sheet, or on the desktop copied and saved in Downloads.
  static Future<void> share(Uint8List png) async {
    try {
      if (Native.has('shareimage')) {
        await Native.call('SgBus', 'shareImage', {
          'data': base64Encode(png),
          'name': 'sgbus-stats.png',
          'title': tr('history.myStats', 'My trip stats'),
          'text': tr('history.shareText', 'My trip stats from SG Bus Timings: sgbus.uwuapps.org'),
        });
        return;
      }
      await Pasteboard.writeImage(png);
      final file = File('${Desktop.downloads}${Platform.pathSeparator}sgbus-stats.png');
      file.parent.createSync(recursive: true);
      await file.writeAsBytes(png);
      AppNav.say(tr('history.imageSaved', 'Copied, and saved in Downloads.'));
    } catch (_) {
      AppNav.say(tr('history.imageFailed', 'Couldn’t make the picture. Please try again.'));
    }
  }
}
