// The icons a saved place or a favourites list can wear (the site's js/place-icons.js, Lucide's,
// from scripts/vendor-place-icons.mjs): drawn here from the same path data, so they look the
// same as on the website, in the colour and size an Icon would have.
//
// LucideIcon(name) draws one; PlaceIcon.of(picked, fallback) is the icon picked, or a Material
// icon where none is (a place's pin, a list's star), as the site's Places.iconOf. The path reader
// knows SVG's M L H V C S Q T A Z, upper and lower case, which is all Lucide uses. Most are
// strokes on a 24 grid; the Pixel animals (placeIconFilled) are filled on a 32 grid, each path
// on its own with the even-odd rule, as the site draws them.
import 'dart:math' as math;

import 'package:material_ui/material_ui.dart';

import '../data/place_icons_data.dart';

class PlaceIcon {
  PlaceIcon._();

  /// Whether [name] is one of the icons a place or list can wear.
  static bool has(Object? name) => name is String && placeIconPaths.containsKey(name);

  /// The name if it's one, else null: what's kept, and what sync sends.
  static String? clean(Object? name) => has(name) ? name as String : null;

  /// The icon picked, or [fallback] where none is.
  static Widget of(String? picked, IconData fallback, {double? size, Color? color}) =>
      has(picked) ? LucideIcon(picked!, size: size, color: color) : Icon(fallback, size: size, color: color);
}

/// One of Lucide's icons, sized and coloured as an [Icon] would be by the [IconTheme] around it.
class LucideIcon extends StatelessWidget {
  const LucideIcon(this.name, {super.key, this.size, this.color, this.semanticLabel});
  final String name;
  final double? size;
  final Color? color;
  final String? semanticLabel;

  @override
  Widget build(BuildContext context) {
    final theme = IconTheme.of(context);
    final s = size ?? theme.size ?? 24;
    final c = color ?? theme.color ?? DefaultTextStyle.of(context).style.color ?? Colors.black;
    final paint = SizedBox(width: s, height: s, child: CustomPaint(painter: _LucidePainter(name, c)));
    return semanticLabel == null ? ExcludeSemantics(child: paint) : Semantics(label: semanticLabel, child: paint);
  }
}

class _LucidePainter extends CustomPainter {
  _LucidePainter(this.name, this.color);
  final String name;
  final Color color;

  static final _cache = <String, Path>{};
  static final _parts = <String, List<Path>>{};

  static Path pathOf(String name) => _cache.putIfAbsent(name, () {
        final out = Path();
        for (final p in partsOf(name)) {
          out.addPath(p, Offset.zero);
        }
        return out;
      });

  /// Each of its paths on its own: a filled icon's are filled one by one, so where two meet the
  /// even-odd rule doesn't cut a hole.
  static List<Path> partsOf(String name) => _parts.putIfAbsent(name,
      () => [for (final d in placeIconPaths[name] ?? const <String>[]) SvgPath.parse(d)..fillType = PathFillType.evenOdd]);

  @override
  void paint(Canvas canvas, Size size) {
    if (placeIconFilled.contains(name)) {
      canvas.save();
      canvas.scale(size.width / 32);
      // Clipped to the grid, as the site's <svg> is: the coral and the sponge run off it.
      canvas.clipRect(const Rect.fromLTWH(0, 0, 32, 32));
      final fill = Paint()..color = color;
      for (final p in partsOf(name)) {
        canvas.drawPath(p, fill);
      }
      canvas.restore();
      return;
    }
    final scale = size.width / 24;
    canvas.save();
    canvas.scale(scale);
    // The site's stroke, 1.8 on the 24 grid (js/place-icons.js).
    canvas.drawPath(
      pathOf(name),
      Paint()
        ..color = color
        ..style = PaintingStyle.stroke
        ..strokeWidth = 1.8
        ..strokeCap = StrokeCap.round
        ..strokeJoin = StrokeJoin.round,
    );
    canvas.restore();
  }

  @override
  bool shouldRepaint(_LucidePainter old) => old.name != name || old.color != color;
}

/// SVG path data as a [Path].
class SvgPath {
  SvgPath._();

  static final _token = RegExp(r'[MmLlHhVvCcSsQqTtAaZz]|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?');

  static Path parse(String d) {
    final path = Path();
    final tokens = _token.allMatches(d).map((m) => m[0]!).toList();
    var i = 0;
    var cmd = '';
    var x = 0.0, y = 0.0; // where the pen is
    var sx = 0.0, sy = 0.0; // where the subpath started
    var cx = 0.0, cy = 0.0; // the last control point, for S and T
    var lastCmd = '';
    bool isCmd(String t) => RegExp(r'^[A-Za-z]$').hasMatch(t);
    double num() => double.parse(tokens[i++]);
    // Arc flags can run together with each other and the next number ("001.5" is 0, 0, 1.5),
    // which the token pattern reads as one number. A flag is only ever 0 or 1, one character.
    double flag() {
      final t = tokens[i];
      if (t.length > 1 && (t[0] == '0' || t[0] == '1')) {
        tokens[i] = t.substring(1);
        return t[0] == '1' ? 1 : 0;
      }
      i++;
      return double.parse(t);
    }

    while (i < tokens.length) {
      if (isCmd(tokens[i])) {
        cmd = tokens[i++];
      } else if (cmd == 'M') {
        cmd = 'L';
      } else if (cmd == 'm') {
        cmd = 'l';
      }
      final rel = cmd == cmd.toLowerCase();
      final ox = rel ? x : 0.0, oy = rel ? y : 0.0;
      switch (cmd.toUpperCase()) {
        case 'M':
          x = ox + num();
          y = oy + num();
          path.moveTo(x, y);
          sx = x;
          sy = y;
          cx = x;
          cy = y;
        case 'L':
          x = ox + num();
          y = oy + num();
          path.lineTo(x, y);
          cx = x;
          cy = y;
        case 'H':
          x = ox + num();
          path.lineTo(x, y);
          cx = x;
          cy = y;
        case 'V':
          y = (rel ? y : 0.0) + num();
          path.lineTo(x, y);
          cx = x;
          cy = y;
        case 'C':
          final x1 = ox + num(), y1 = oy + num(), x2 = ox + num(), y2 = oy + num();
          x = ox + num();
          y = oy + num();
          path.cubicTo(x1, y1, x2, y2, x, y);
          cx = x2;
          cy = y2;
        case 'S':
          final smooth = 'CcSs'.contains(lastCmd);
          final x1 = smooth ? 2 * x - cx : x, y1 = smooth ? 2 * y - cy : y;
          final x2 = ox + num(), y2 = oy + num();
          x = ox + num();
          y = oy + num();
          path.cubicTo(x1, y1, x2, y2, x, y);
          cx = x2;
          cy = y2;
        case 'Q':
          final x1 = ox + num(), y1 = oy + num();
          x = ox + num();
          y = oy + num();
          path.quadraticBezierTo(x1, y1, x, y);
          cx = x1;
          cy = y1;
        case 'T':
          final smooth = 'QqTt'.contains(lastCmd);
          final x1 = smooth ? 2 * x - cx : x, y1 = smooth ? 2 * y - cy : y;
          x = ox + num();
          y = oy + num();
          path.quadraticBezierTo(x1, y1, x, y);
          cx = x1;
          cy = y1;
        case 'A':
          final rx = num().abs(), ry = num().abs(), rot = num();
          final large = flag() != 0, sweep = flag() != 0;
          x = ox + num();
          y = oy + num();
          if (rx == 0 || ry == 0) {
            path.lineTo(x, y);
          } else {
            path.arcToPoint(Offset(x, y), radius: Radius.elliptical(rx, ry), rotation: rot, largeArc: large, clockwise: sweep);
          }
          cx = x;
          cy = y;
        case 'Z':
          path.close();
          x = sx;
          y = sy;
          cx = x;
          cy = y;
        default:
          i++; // not SVG path data: skipped
      }
      lastCmd = cmd;
    }
    return path;
  }

  /// For tests: whether every icon's data reads to a drawing inside its grid (24, or 32 for a
  /// filled one, which may run a little off it, clipped), measured along the lines drawn (a path's
  /// own bounds take in curves' control points, outside them).
  static bool allInGrid() => placeIconPaths.keys.every((n) {
        final grid = placeIconFilled.contains(n) ? 32 : 24;
        final over = placeIconFilled.contains(n) ? 4.5 : 0.5;
        var minX = double.infinity, minY = double.infinity, maxX = -double.infinity, maxY = -double.infinity;
        for (final m in _LucidePainter.pathOf(n).computeMetrics()) {
          for (var d = 0.0; d <= m.length; d += 0.25) {
            final p = m.getTangentForOffset(d)!.position;
            minX = math.min(minX, p.dx);
            minY = math.min(minY, p.dy);
            maxX = math.max(maxX, p.dx);
            maxY = math.max(maxY, p.dy);
          }
        }
        return minX >= -0.5 && minY >= -0.5 && maxX <= grid + over && maxY <= grid + over && math.max(maxX - minX, maxY - minY) > 4;
      });
}
