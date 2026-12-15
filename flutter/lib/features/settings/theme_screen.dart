// Theme (the site's theme window): Material You first, the Android app's own (on by default,
// 2.4.0: no longer an Easter egg's secret), then light, dark, by the clock or the phone's, the
// UwU Apps theme's brand colour, High contrast, Your colours (still a secret an egg unlocks, as on
// the site: one colour on the colour wheel, or a preset an egg brought, and the whole theme made
// from it), and the Easter eggs found. In the desktop app, also Use system accent colour: the
// computer's own accent for buttons and highlights (desktop/desk_theme.dart), and in Material
// You's place the computer's own look: Fluent 2 on Windows, macOS Tahoe, or Deepin's and COSMIC's
// frosted glass on Linux, with its colours as Material You has them.
import 'dart:math' as math;

import 'package:material_ui/material_ui.dart';

import '../../app/nav.dart';
import '../../data/eggs_data.dart';
import '../../data/gta6.dart';
import '../../data/rewards.dart';
import '../../data/store.dart';
import '../../desktop/desk_theme.dart';
import '../../i18n/i18n.dart';
import '../../native/native_bridge.dart';
import '../../theme/colours.dart';
import '../../theme/theme.dart';
import '../../widgets/common.dart';
import 'settings_screen.dart';

class ThemeScreen extends StatefulWidget {
  const ThemeScreen({super.key});

  static void open() => AppNav.push(const ThemeScreen(), name: 'theme');

  @override
  State<ThemeScreen> createState() => _ThemeScreenState();
}

class _ThemeScreenState extends State<ThemeScreen> {
  String? _draft; // a colour picked but not kept yet
  String? _draftPreset;

  AppLook get look => AppLook.I;

  /// Theme: Material You, its colours, light or dark, the brand colour, High contrast, Your colours
  /// and the eggs found; on the desktop, also Use system accent colour.
  @override
  Widget build(BuildContext context) {
    final sg = context.sg;
    final yc = look.yourColours;
    final unlocked = EggsData.coloursUnlocked();
    final found = EggsData.everFound(); // across Prestige rounds
    final modeNote = look.modePreference == 'time'
        ? (AppLook.daylight() ? tr('theme.note.light', 'Following the clock. Currently light.') : tr('theme.note.dark', 'Following the clock. Currently dark.'))
        : null;
    return SgScaffold(
      title: tr('theme.title', 'Theme'),
      body: ListView(padding: const EdgeInsets.fromLTRB(16, 0, 16, 32), children: [
        // ---- Material You, or on the desktop the computer's own look ----
        if (look.deskStyle case final style?)
          SgCard(
            child: ValueListenableBuilder<bool>(
              valueListenable: DeskTheme.look,
              builder: (context, on, _) => SwitchListTile(
                contentPadding: EdgeInsets.zero,
                value: on,
                onChanged: (on) => DeskTheme.setLook(on).then((_) => setState(() {})),
                title: Text(DeskTheme.styleName(style), style: Theme.of(context).textTheme.titleMedium),
                subtitle: Text(tr('desktop.theme.lookNote', "Your computer's own look, in see-through glass. Turn off for the UwU Apps theme.")),
              ),
            ),
          )
        else
          SgCard(
            child: SwitchListTile(
              contentPadding: EdgeInsets.zero,
              value: look.materialYou,
              onChanged: (on) => setState(() => look.materialYou = on),
              title: Text(tr('theme.materialYou', 'Material You'), style: Theme.of(context).textTheme.titleMedium),
              subtitle: Text(tr('theme.materialYouNote', 'Turn off for the UwU Apps theme.')),
            ),
          ),
        // ---- the desktop's: the computer's own accent colour, which its own look always has ----
        if (Native.has('desktop') && !look.deskLook) ...[
          const SizedBox(height: 10),
          SgCard(
            child: ValueListenableBuilder<bool>(
              valueListenable: DeskTheme.systemAccent,
              builder: (context, on, _) => SwitchListTile(
                contentPadding: EdgeInsets.zero,
                value: on,
                onChanged: DeskTheme.setSystemAccent,
                title: Text(tr('desktop.theme.accent', 'Use system accent colour'), style: Theme.of(context).textTheme.titleMedium),
                subtitle: Text(tr('desktop.theme.accentNote', "Your computer's accent colour for buttons and highlights, with the app's own backgrounds and fonts.")),
              ),
            ),
          ),
        ],
        // ---- Material You's colours: the wallpaper's (the computer's accent colour in its own
        // look), unless an event's or Your colours are picked ----
        if (look.materialYou || look.deskLook)
          Choice(
            label: tr('theme.youColours', 'Colours'),
            value: look.youColours,
            options: [
              ('phone', look.deskLook ? tr('desktop.theme.computerColours', "Your computer's") : tr('theme.dynamicColour', 'Dynamic Colour')),
              // Just "GTA VI" here, so the three choices fit on one line on a phone; the swatch and
              // the notes keep its whole name.
              if (Gta6.canPick) (AppLook.gta6, 'GTA VI'),
              if (Ikea.canPick) (AppLook.ikea, tr('theme.ikea', 'IKEA')),
              if (yc != null) ('yours', tr('theme.youColours.yours', 'Your colours')),
            ],
            onChanged: (v) => setState(() => look.youColours = v),
          ),
        if (look.materialYou || look.deskLook) ..._eventNotes(sg),
        // ---- light or dark ----
        Choice(
          label: tr('theme.mode', 'Mode'),
          value: look.modePreference,
          options: [
            ('light', tr('theme.light', 'Light')),
            ('dark', tr('theme.dark', 'Dark')),
            ('time', tr('theme.time', 'Time-based')),
            ('phone', tr('theme.contrast.auto', 'Phone’s setting')),
          ],
          onChanged: (v) => setState(() => look.modePreference = v),
          note: modeNote,
        ),
        // ---- the UwU Apps theme's brand colour ----
        if (!look.materialYou && !look.deskLook) ...[
          Text(tr('theme.brand', 'Brand colour'), style: Theme.of(context).textTheme.titleSmall),
          const SizedBox(height: 8),
          if (yc != null)
            Text(tr('theme.brandAway', 'Your colours are on. The brand colours come back with Back to the usual colours.'), style: TextStyle(color: sg.muted, fontSize: 13))
          else
            Wrap(spacing: 10, runSpacing: 10, children: [
              for (final s in AppLook.swatches)
                if ((EventColours.byTheme(s.id)?.canPick ?? true) || Coins.shown)
                Tooltip(
                  message: s.id == 'classic'
                      ? tr('theme.classic', 'Classic')
                      : s.id == 'really-light-green'
                          ? tr('theme.reallyLight', 'Really really light green')
                          : s.id == AppLook.gta6
                              ? tr('theme.gta6', 'GTA VI - Vice City')
                              : s.id == AppLook.ikea
                                  ? tr('theme.ikea', 'IKEA')
                                  : tr('theme.notGreen', 'Not green {n}', {'n': s.id.split('-').last}),
                  child: InkWell(
                    customBorder: const CircleBorder(),
                    onTap: () => _locked(s.id) ? AppNav.open('coins') : setState(() => look.swatchId = s.id),
                    child: Container(
                      width: 44,
                      height: 44,
                      decoration: BoxDecoration(
                        color: Color(s.hex),
                        gradient: s.dot == null ? null : LinearGradient(begin: Alignment.topCenter, end: Alignment.bottomCenter, colors: s.dot!),
                        shape: BoxShape.circle,
                        border: Border.all(color: look.swatchId == s.id ? sg.ink : sg.border, width: look.swatchId == s.id ? 3 : 1),
                      ),
                      child: _locked(s.id) ? Icon(Icons.lock_outline, color: s.id == AppLook.ikea ? const Color(0xFF00264D) : Colors.white, size: 20) : null,
                    ),
                  ),
                ),
            ]),
          if (yc == null) ..._eventNotes(sg),
          const SizedBox(height: 8),
        ],
        // ---- High contrast ----
        Choice(
          label: tr('theme.contrast', 'High contrast'),
          value: look.contrast,
          options: [('auto', tr('theme.contrast.auto', 'Phone’s setting')), ('on', tr('theme.contrast.on', 'On')), ('off', tr('theme.contrast.off', 'Off'))],
          onChanged: (v) => setState(() => look.contrast = v),
          note: tr('theme.contrast.note', 'Darker text, solid cards and clear edges, for reading in bright light or with low vision.'),
        ),
        // ---- Your colours ----
        if (unlocked) ...[
          SectionLabel(tr('colours.title', 'Your colours')),
          SgCard(child: _yourColours(yc)),
        ],
        // ---- the eggs found ----
        if (found.isNotEmpty) ...[
          SectionLabel(tr('eggs.title', 'Easter eggs')),
          SgCard(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(tr('eggs.count', '{n} of {all} Easter eggs found', {'n': found.length, 'all': EggsData.all.length}), style: TextStyle(color: sg.muted)),
              const SizedBox(height: 6),
              for (final id in found) Text('• ${EggsData.byId(id)!.name()}'),
            ]),
          ),
        ],
      ]),
    );
  }

  // An event's brand colour that's only the wheel's to give now.
  static bool _locked(String id) => !(EventColours.byTheme(id)?.canPick ?? true);

  // How to keep each event's colours, or where to win them. Nothing for one once it's theirs.
  List<Widget> _eventNotes(SgColors sg) => [
        for (final ev in EventColours.list) ..._eventNote(sg, ev),
      ];

  List<Widget> _eventNote(SgColors sg, EventColour ev) {
    if (ev.owned) return const [];
    final ikea = ev.id == 'ikea';
    if (ev.open) {
      return [
        Padding(
          padding: const EdgeInsets.only(top: 8, bottom: 8),
          child: Text(
              ikea ? tr('ikea.setNote', 'Set IKEA by 31 December 2026 to keep it forever.') : tr('gta6.setNote', 'Set GTA VI - Vice City by 14 December to keep it for good.'),
              style: TextStyle(color: sg.muted, fontSize: 13)),
        ),
      ];
    }
    if (!Coins.shown) return const [];
    return [
      Row(children: [
        Expanded(
            child: Text(ikea ? tr('ikea.locked', 'Win IKEA on the uwuCoins wheel.') : tr('gta6.locked', 'Win GTA VI - Vice City on the uwuCoins wheel.'),
                style: TextStyle(color: sg.muted, fontSize: 13))),
        TextButton(onPressed: () => AppNav.open('coins'), child: Text(tr('coins.spinGo', 'Spin the wheel'))),
      ]),
    ];
  }

  Widget _yourColours(Map<String, dynamic>? yc) {
    final sg = context.sg;
    final base = _draft ?? (yc?['base'] as String?) ?? Colours.classic;
    final dark = Theme.of(context).brightness == Brightness.dark;
    final t = Colours.derive(base, dark ? 'dark' : 'light');
    final button = hexColor(t['--brand']!);
    final adjusted = t['--brand']!.toLowerCase() != base.toLowerCase();
    final presets = [EggPreset('classic', Colours.classic, () => tr('theme.classic', 'Classic')), ...EggsData.presets()];
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Center(
        child: _Wheel(
          colour: hexColor(base),
          onChanged: (c) => setState(() {
            _draft = Colours.toHex((c.r * 255), (c.g * 255), (c.b * 255));
            _draftPreset = null;
          }),
        ),
      ),
      const SizedBox(height: 12),
      // The sample: a card, its text, its softer text and a button, as the theme would have them.
      Container(
        padding: const EdgeInsets.all(14),
        decoration: BoxDecoration(color: hexColor(t['--bg']!), borderRadius: BorderRadius.circular(16)),
        child: Container(
          padding: const EdgeInsets.all(12),
          decoration: BoxDecoration(
            color: hexColor(t['--surface']!),
            borderRadius: BorderRadius.circular(14),
            border: Border.all(color: hexColor(t['--surface-border']!)),
          ),
          child: Row(children: [
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(tr('colours.sampleCard', 'A card'), style: TextStyle(color: hexColor(t['--brand-ink']!), fontWeight: FontWeight.w700)),
                Text(tr('colours.sample', 'Sample text'), style: TextStyle(color: hexColor(t['--ink']!))),
                Text(tr('colours.sampleSoft', 'and its softer text'), style: TextStyle(color: hexColor(t['--muted']!))),
              ]),
            ),
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
              decoration: BoxDecoration(color: button, borderRadius: BorderRadius.circular(12)),
              child: Text(tr('colours.sampleButton', 'A button'), style: TextStyle(color: hexColor(t['--on-brand']!))),
            ),
          ]),
        ),
      ),
      if (adjusted)
        Padding(
          padding: const EdgeInsets.only(top: 8),
          child: Text(
            tr('colours.adjusted', 'The buttons are a little {way} than the colour picked, so their text is easy to read.', {
              'way': Colours.luminance(t['--brand']!) > Colours.luminance(base) ? tr('colours.lighter', 'lighter') : tr('colours.darker', 'darker'),
            }),
            style: TextStyle(color: sg.muted, fontSize: 13),
          ),
        ),
      // Hue and intensity (from Android 17's custom hues), as the site's: the colour's hue turned,
      // keeping how strong it is; or one of four strengths at its hue.
      Row(children: [
        Text(tr('colours.hue', 'Hue')),
        Expanded(
          child: Slider(
            key: const Key('colours.hue'),
            value: Colours.hsl(base).h.clamp(0, 359).toDouble(),
            max: 359,
            onChanged: (h) => setState(() {
              _draft = Colours.withHue(base, h);
              _draftPreset = null;
            }),
          ),
        ),
      ]),
      // The exact colour as a hex code, as the site's: taken as it's typed, once it's a whole one.
      _HexField(
        colour: base,
        onChanged: (hex) => setState(() {
          _draft = hex;
          _draftPreset = null;
        }),
      ),
      SectionLabel(tr('colours.intensity', 'Intensity')),
      Wrap(spacing: 8, runSpacing: 8, children: [
        for (final (id, label) in [
          ('soft', tr('colours.intensity.soft', 'Soft')),
          ('natural', tr('colours.intensity.natural', 'Natural')),
          ('bright', tr('colours.intensity.bright', 'Bright')),
          ('bold', tr('colours.intensity.bold', 'Bold')),
        ])
          Pill(
            key: Key('colours.intensity.$id'),
            label: label,
            on: Colours.intensityOf(base) == id,
            onTap: () => setState(() {
              _draft = Colours.withIntensity(base, id);
              _draftPreset = null;
            }),
          ),
      ]),
      SectionLabel(tr('colours.presets', 'Presets')),
      Wrap(spacing: 8, runSpacing: 8, children: [
        for (final p in presets)
          Pill(
            label: p.name(),
            on: (_draftPreset ?? yc?['preset']) == p.id,
            onTap: () => setState(() {
              _draft = p.base;
              _draftPreset = p.id;
            }),
          ),
      ]),
      const SizedBox(height: 12),
      Wrap(spacing: 8, runSpacing: 8, children: [
        FilledButton(
          onPressed: () {
            Store.I.putJson(AppLook.coloursKey, Colours.keep(base, _draftPreset));
            setState(() => _draft = null);
            look.changed();
          },
          child: Text(tr('colours.keepOne', 'Use this colour')),
        ),
        if (yc != null)
          OutlinedButton(
            onPressed: () {
              Store.I.remove(AppLook.coloursKey);
              setState(() => _draft = null);
              look.changed();
            },
            child: Text(tr('colours.reset', 'Back to the usual colours')),
          ),
      ]),
      // Only once every line's really been ridden, not for the egg alone.
      if (Feats.done().contains('lines'))
        Padding(
          padding: const EdgeInsets.only(top: 4),
          child: Center(
            child: TextButton.icon(
              onPressed: () => AppNav.open('celebrationAgain'),
              icon: const Icon(Icons.celebration_outlined),
              label: Text(tr('colours.replay', 'Watch the celebration again')),
            ),
          ),
        ),
    ]);
  }
}

// The colour as a hex code (the site's #colourHex): taken as it's typed once it's a whole one
// (Colours.parseHex), following the colour while it isn't being typed in, and put back to the
// colour picked when left half typed.
class _HexField extends StatefulWidget {
  const _HexField({required this.colour, required this.onChanged});
  final String colour;
  final void Function(String hex) onChanged;

  @override
  State<_HexField> createState() => _HexFieldState();
}

class _HexFieldState extends State<_HexField> {
  late final _text = TextEditingController(text: widget.colour);
  final _focus = FocusNode();

  @override
  void initState() {
    super.initState();
    _focus.addListener(() {
      if (!_focus.hasFocus) _text.text = widget.colour;
    });
  }

  @override
  void didUpdateWidget(covariant _HexField old) {
    super.didUpdateWidget(old);
    if (!_focus.hasFocus && _text.text != widget.colour) _text.text = widget.colour;
  }

  @override
  void dispose() {
    _text.dispose();
    _focus.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(top: 4),
      child: Align(
        alignment: Alignment.centerLeft,
        child: SizedBox(
          width: 200,
          child: TextField(
            key: const Key('colours.hex'),
            controller: _text,
            focusNode: _focus,
            maxLength: 7,
            autocorrect: false,
            enableSuggestions: false,
            textInputAction: TextInputAction.done,
            style: const TextStyle(fontFamily: 'monospace', fontFamilyFallback: ['Consolas', 'Menlo']),
            decoration: InputDecoration(labelText: tr('colours.hex', 'Hex code'), hintText: '#ccffcc', counterText: '', isDense: true),
            onChanged: (v) {
              final hex = Colours.parseHex(v);
              if (hex != null && hex != widget.colour) widget.onChanged(hex);
            },
            onSubmitted: (_) => _text.text = widget.colour,
          ),
        ),
      ),
    );
  }
}

// The colour wheel (the site's js/wheel.js): hue round it, saturation out from the middle, and
// brightness on the slider under it.
class _Wheel extends StatefulWidget {
  const _Wheel({required this.colour, required this.onChanged});
  final Color colour;
  final void Function(Color) onChanged;

  @override
  State<_Wheel> createState() => _WheelState();
}

class _WheelState extends State<_Wheel> {
  late HSVColor _hsv = HSVColor.fromColor(widget.colour);

  @override
  void didUpdateWidget(covariant _Wheel old) {
    super.didUpdateWidget(old);
    if (old.colour != widget.colour && widget.colour != _hsv.toColor()) _hsv = HSVColor.fromColor(widget.colour);
  }

  void _at(Offset p, double size) {
    final c = Offset(size / 2, size / 2);
    final d = p - c;
    final s = (d.distance / (size / 2)).clamp(0.0, 1.0);
    final h = (math.atan2(d.dy, d.dx) * 180 / math.pi + 360) % 360;
    setState(() => _hsv = _hsv.withHue(h).withSaturation(s));
    widget.onChanged(_hsv.toColor());
  }

  @override
  Widget build(BuildContext context) {
    const size = 220.0;
    return Column(children: [
      Semantics(
        label: tr('colours.wheel', 'Colour wheel. Left and right arrows turn the hue, up and down change the saturation.'),
        value: tr('colours.wheel.value', 'Hue {h} degrees, saturation {s} percent, brightness {v} percent',
            {'h': _hsv.hue.round(), 's': (_hsv.saturation * 100).round(), 'v': (_hsv.value * 100).round()}),
        child: GestureDetector(
          onPanDown: (d) => _at(d.localPosition, size),
          onPanUpdate: (d) => _at(d.localPosition, size),
          child: CustomPaint(size: const Size(size, size), painter: _WheelPainter(_hsv)),
        ),
      ),
      Row(children: [
        Text(tr('colours.brightness', 'Brightness')),
        Expanded(
          child: Slider(
            value: _hsv.value,
            min: 0.15,
            onChanged: (v) {
              setState(() => _hsv = _hsv.withValue(v));
              widget.onChanged(_hsv.toColor());
            },
          ),
        ),
      ]),
    ]);
  }
}

class _WheelPainter extends CustomPainter {
  _WheelPainter(this.hsv);
  final HSVColor hsv;

  @override
  void paint(Canvas canvas, Size size) {
    final c = size.center(Offset.zero);
    final r = size.width / 2;
    final sweep = SweepGradient(colors: [for (var h = 0; h <= 360; h += 30) HSVColor.fromAHSV(1, h % 360.0, 1, hsv.value).toColor()]);
    canvas.drawCircle(c, r, Paint()..shader = sweep.createShader(Rect.fromCircle(center: c, radius: r)));
    final grey = HSVColor.fromAHSV(1, 0, 0, hsv.value).toColor();
    canvas.drawCircle(
        c, r, Paint()..shader = RadialGradient(colors: [grey, grey.withValues(alpha: 0)]).createShader(Rect.fromCircle(center: c, radius: r)));
    final a = hsv.hue * math.pi / 180;
    final p = c + Offset(math.cos(a), math.sin(a)) * hsv.saturation * r;
    canvas.drawCircle(p, 11, Paint()..color = Colors.white);
    canvas.drawCircle(p, 8, Paint()..color = hsv.toColor());
  }

  @override
  bool shouldRepaint(covariant _WheelPainter old) => old.hsv != hsv;
}
