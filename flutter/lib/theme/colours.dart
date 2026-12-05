// Your colours (the site's js/colours.js): one colour, and the whole theme made from it for light
// and dark (derive), every pair held to WCAG AA's 4.5:1: the buttons lighter or darker than the
// colour picked until their text reads, and the softer text darker or lighter. Kept under
// sgbus_colours as { kind: "base", base, preset, light: tokens, dark: tokens }, the tokens as
// the site's CSS custom properties, so the site and the app read each other's.
import 'dart:math' as math;

/// Your colours' maths: contrast, mixing and the theme made from one colour. Everything is
/// static, on "#rrggbb" strings as the site keeps them.
class Colours {
  Colours._();
  static const aa = 4.5;
  static const darkText = '#121815';
  static const classic = '#ccffcc';

  /// A colour's red, green and blue, 0 to 255.
  static List<int> rgb(String hex) {
    final n = int.parse(hex.replaceAll('#', ''), radix: 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  /// Red, green and blue as "#rrggbb".
  static String toHex(num r, num g, num b) =>
      '#${[r, g, b].map((v) => v.round().clamp(0, 255).toRadixString(16).padLeft(2, '0')).join()}';

  /// A hex code as typed, as "#rrggbb": 6 or 3 digits (#1a3 is #11aa33), with or without #, any
  /// case; null if it isn't a whole one. In step with the site's Colours.parseHex.
  static String? parseHex(String text) {
    final t = text.trim().replaceFirst(RegExp('^#'), '').toLowerCase();
    if (RegExp(r'^[0-9a-f]{6}$').hasMatch(t)) return '#$t';
    if (RegExp(r'^[0-9a-f]{3}$').hasMatch(t)) return '#${t.split('').map((c) => '$c$c').join()}';
    return null;
  }

  /// How light a colour looks, 0 to 1 (WCAG's relative luminance).
  static double luminance(String hex) {
    final c = rgb(hex).map((v) {
      final x = v / 255;
      return x <= 0.03928 ? x / 12.92 : math.pow((x + 0.055) / 1.055, 2.4).toDouble();
    }).toList();
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  }

  /// The contrast between two colours, 1 to 21 (WCAG's ratio).
  static double contrast(String a, String b) {
    final la = luminance(a), lb = luminance(b);
    final hi = math.max(la, lb), lo = math.min(la, lb);
    return (hi + 0.05) / (lo + 0.05);
  }

  /// Two colours mixed, [share] of the first.
  static String mix(String a, String b, double share) {
    final x = rgb(a), y = rgb(b);
    return toHex(x[0] * share + y[0] * (1 - share), x[1] * share + y[1] * (1 - share), x[2] * share + y[2] * (1 - share));
  }

  /// The writing that reads best on a colour: the dark one or white.
  static String onColour(String bg) => contrast(darkText, bg) >= contrast('#ffffff', bg) ? darkText : '#ffffff';

  /// A colour's hue (0 to 360), saturation and lightness (0 to 1).
  static ({double h, double s, double l}) hsl(String hex) {
    final c = rgb(hex).map((v) => v / 255).toList();
    final r = c[0], g = c[1], b = c[2];
    final mx = math.max(r, math.max(g, b)), mn = math.min(r, math.min(g, b));
    final l = (mx + mn) / 2;
    final d = mx - mn;
    var h = 0.0;
    if (d != 0) {
      if (mx == r) {
        h = ((g - b) / d) % 6;
      } else if (mx == g) {
        h = (b - r) / d + 2;
      } else {
        h = (r - g) / d + 4;
      }
      h = (h * 60 + 360) % 360;
    }
    return (h: h, s: d != 0 ? d / (1 - (2 * l - 1).abs()) : 0, l: l);
  }

  /// Hue, saturation and lightness as "#rrggbb".
  static String fromHsl(double h, double s, double l) {
    final c = (1 - (2 * l - 1).abs()) * s;
    final x = c * (1 - ((h / 60) % 2 - 1).abs());
    final m = l - c / 2;
    final (r, g, b) = h < 60
        ? (c, x, 0.0)
        : h < 120
            ? (x, c, 0.0)
            : h < 180
                ? (0.0, c, x)
                : h < 240
                    ? (0.0, x, c)
                    : h < 300
                        ? (x, 0.0, c)
                        : (c, 0.0, x);
    return toHex((r + m) * 255, (g + m) * 255, (b + m) * 255);
  }

  /// Four strengths of a colour, as saturation and lightness (from Android 17's custom hues). The
  /// app's own green is about Soft. In step with the site's INTENSITIES (js/colours.js).
  static const intensities = {'soft': (0.6, 0.88), 'natural': (0.7, 0.78), 'bright': (0.85, 0.62), 'bold': (0.95, 0.45)};

  /// [base] turned to hue [h], as strong as it was; a grey given colour (Natural's), so the slider
  /// always shows.
  static String withHue(String base, double h) {
    final c = hsl(base);
    final (ns, nl) = intensities['natural']!;
    return c.s < 0.05 ? fromHsl(h, ns, c.l > 0.95 || c.l < 0.05 ? nl : c.l) : fromHsl(h, c.s, c.l);
  }

  /// [base]'s hue at intensity [id].
  static String withIntensity(String base, String id) {
    final (s, l) = intensities[id]!;
    return fromHsl(hsl(base).h, s, l);
  }

  /// Which intensity [base] is, or null for none.
  static String? intensityOf(String base) {
    final c = hsl(base);
    for (final MapEntry(:key, :value) in intensities.entries) {
      if ((value.$1 - c.s).abs() < 0.03 && (value.$2 - c.l).abs() < 0.03) return key;
    }
    return null;
  }

  /// A button in [base] whose writing reads on it (and on it faded over a card): the colour
  /// made lighter or darker only as far as it must, with dark or white writing.
  static ({String fill, String text}) buttonFor(String base, String card) {
    final c = hsl(base);
    bool reads(String fill, String text) => [fill, mix(fill, card, 0.55), mix(fill, card, 0.75)].every((x) => contrast(text, x) >= aa);
    ({String fill, String text, double off})? best;
    for (final (text, step) in [(darkText, 0.01), ('#ffffff', -0.01)]) {
      for (var l = c.l; l >= 0 && l <= 1; l += step) {
        final fill = fromHsl(c.h, c.s, l);
        if (reads(fill, text)) {
          if (best == null || (l - c.l).abs() < best.off) best = (fill: l == c.l ? base : fill, text: text, off: (l - c.l).abs());
          break;
        }
      }
    }
    return best == null ? (fill: base, text: onColour(base)) : (fill: best.fill, text: best.text);
  }

  /// Writing in [hue]'s colour that reads on the background and the cards, for a mode.
  static String inkOf(String hue, String bg, String card, String mode) {
    final c = hsl(hue);
    final sat = c.s < 0.05 ? 0.0 : c.s.clamp(0.35, 0.8);
    final step = mode == 'dark' ? 0.01 : -0.01;
    for (var l = mode == 'dark' ? 0.7 : 0.42; l >= 0 && l <= 1; l += step) {
      final x = fromHsl(c.h, sat, l);
      if (contrast(x, bg) >= aa && contrast(x, card) >= aa) return x;
    }
    return mode == 'dark' ? '#ffffff' : '#000000';
  }

  /// A softer tone of the writing (for the muted text) that still reads on both.
  static String softer(String ink, String bg, String card, [double from = 0.55]) {
    for (var share = from; share < 1; share += 0.05) {
      final c = mix(ink, card, share);
      if (contrast(c, card) >= aa && contrast(c, bg) >= aa) return c;
    }
    return ink;
  }

  /// The site's CSS colour tokens from each part.
  static Map<String, String> tokens({required String bg, required String card, required String ink, required String brand, required String onBrand,
          required String brandInk, required String muted, required String mutedStrong, required String border}) =>
      {
        '--bg': bg,
        '--surface': card,
        '--surface-strong': card,
        '--surface-border': border,
        '--ink': ink,
        '--muted': muted,
        '--muted-strong': mutedStrong,
        '--brand': brand,
        '--brand-rgb': rgb(brand).join(', '),
        '--on-brand': onBrand,
        '--brand-ink': brandInk,
      };

  /// The whole theme from one colour, for a mode.
  static Map<String, String> derive(String base, String mode) {
    final c = hsl(base);
    final dark = mode == 'dark';
    final bg = dark ? fromHsl(c.h, math.min(c.s, 0.25), 0.07) : fromHsl(c.h, math.min(c.s, 0.3), 0.94);
    final card = dark ? fromHsl(c.h, math.min(c.s, 0.2), 0.13) : fromHsl(c.h, math.min(c.s, 0.4), 0.985);
    final ink = dark ? fromHsl(c.h, math.min(c.s, 0.15), 0.94) : fromHsl(c.h, math.min(c.s, 0.25), 0.1);
    final button = buttonFor(base, card);
    return tokens(
      bg: bg,
      card: card,
      ink: ink,
      muted: softer(ink, bg, card),
      mutedStrong: softer(ink, bg, card, 0.7),
      border: mix(ink, card, 0.18),
      brand: button.fill,
      onBrand: button.text,
      brandInk: inkOf(base, bg, card, mode),
    );
  }

  /// The brand's three colours from a computer's accent colour, for the desktop app's "Use
  /// system accent colour" (desktop/desk_theme.dart), over the site's own neutral background
  /// and cards in [mode] ("light" or "dark"): the colour for bars and buttons (made lighter or
  /// darker only as far as its writing needs to read), that writing, and a tone of it for
  /// writing on the page. Everything else stays the site's.
  static Map<String, String> accentTokens(String accent, String mode) {
    final dark = mode == 'dark';
    final bg = dark ? '#0c100e' : '#eef2f0';
    final card = dark ? '#1a1e1c' : '#f8faf9';
    final button = buttonFor(accent, card);
    return {'--brand': button.fill, '--on-brand': button.text, '--brand-ink': inkOf(accent, bg, card, mode)};
  }

  /// Your colours for both modes, as kept.
  static Map<String, Object?> keep(String base, String? preset) =>
      {'kind': 'base', 'base': base, 'preset': preset, 'light': derive(base, 'light'), 'dark': derive(base, 'dark')};
}
