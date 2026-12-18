// Mini game: Word Rain (docs/mini-games-spec.md), a mini version of uwuapps' Word Rain. Short words
// fall; type each one before it lands in the water. A word that lands raises the water, a word you
// type lowers it, and the round ends when the water reaches the top. In step with the site's
// js/game-wordrain.js: the rules, the points and the words are the same.
//
// Rules: a word falls about 13 seconds at first (wordrainFallSeconds), faster by 10% a level and a
// little more as the time goes; a level is 20 seconds. A new word comes every 3 seconds at first,
// down to 1.1; the first after 0.6. Words are 3 to 6 letters: up to 4 at first, up to 5 from 20
// seconds, up to 6 from 50. A double (10% of words, rising to 30%) is a bigger word worth twice.
// Typing: a letter goes to the lowest word the typed letters are the start of. If they are the
// start of none, a letter that starts a word begins again, and any other is ignored. Backspace
// clears a letter.
// Points: floor(letters x (2 if a double) x (1 + 0.2 x (level - 1))).
// Water: a word landing raises it 0.10 (0.13 for a double), a word popped lowers it 0.04 (0.05).
// Full water (as shown, it eases) ends the round.
// Look: follows uwuapps' Word Rain (wordrain-game's js/game.js draw code and css/style.css), in
// flat 2D: each word is a teardrop in the brand's fill (a double is bigger, with a "2" badge) with
// its word on a pill under it; the word being typed gets a ring round its drop, a brand pill, and
// its typed letters underlined; flat water with a waving lighter surface line, rising as words
// land and sinking as they pop; splash particles that fall under gravity (none with reduced
// motion); a typing box and an on-screen keyboard of flat keys that turn brand-coloured when
// pressed. Colours come from the theme by the original's recipes. Drops drift sideways a little as
// they fall. Sizes are the original's scaled down (a drop 14 wide, a double 20).
// Keys: a letter keyboard is drawn under the rain (a phone's own would hide the rain), and a
// computer's keyboard types too.
import 'dart:math' as math;

import 'package:flutter/scheduler.dart';
import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';

import '../../i18n/i18n.dart';
import '../../theme/theme.dart';
import 'games.dart';

const int wordrainLevelSeconds = 20;
const double wordrainWaterMiss = 0.1;
const double wordrainWaterHit = 0.04;
const double wordrainDoubleMissWeight = 1.3;
const double wordrainDoubleHitWeight = 1.25;
const int wordrainFirstSpawnMs = 600;
const double wordrainWaterFull = 0.99;

int wordrainLevelAt(double seconds) =>
    1 + (seconds / wordrainLevelSeconds).floor();
double wordrainSpeedMultiplier(double seconds, int level) =>
    1 + (level - 1) * 0.1 + math.min(0.5, seconds * 0.008);
double wordrainFallSeconds(double seconds, int level) =>
    13 / wordrainSpeedMultiplier(seconds, level);
double wordrainSpawnMs(double seconds, int level) =>
    math.max(1100, 3000 - seconds * 10 - level * 40);
double wordrainDoubleChance(double seconds) =>
    (0.1 + seconds * 0.002).clamp(0.1, 0.3);
int wordrainLongestAt(double seconds) =>
    seconds < 20 ? 4 : (seconds < 50 ? 5 : 6);
int wordrainWordScore(int length, bool isDouble, int level) =>
    (length * (isDouble ? 2 : 1) * (1 + (level - 1) * 0.2)).floor();
double wordrainWaterAfter(double water, bool hit, bool isDouble) =>
    (water +
            (hit
                ? -wordrainWaterHit * (isDouble ? wordrainDoubleHitWeight : 1)
                : wordrainWaterMiss *
                      (isDouble ? wordrainDoubleMissWeight : 1)))
        .clamp(0.0, 1.0);

final List<String> wordrainWords =
    ('bus stop train fare tap card ride seat door exit gate line map walk wait queue lift '
            'road lane turn left right back next last first early late soon fast slow quick tram rail track '
            'metro depot hub yard bay dock port pier bridge tunnel hill park mall shop cafe food rice noodle tea '
            'milk bread egg fish duck swan bird tree leaf rain wind sun moon star cloud storm mist haze warm cool '
            'hot cold dry wet day night week month year hour time clock watch bell horn lamp sign light green red '
            'blue pink gold grey white black brown north south east west near far here there home work school '
            'class book pen bag box coat hat shoe sock belt ring bike cab van car jeep truck ship boat ferry sail '
            'wave sea sand salt sweet sour spicy mild big small tall short wide thin long deep high low flat round '
            'sharp soft hard loud calm busy quiet happy kind safe clean fresh new old free open shut full empty '
            'ready move stay go come give take make find keep pick drop push pull hold jump skip stand sit sleep '
            'wake dream plan trip tour visit guide pass pay save earn coin cent dollar price cost cheap deal '
            'sale gift prize win play game fun joy smile laugh')
        .split(RegExp(r'\s+'))
        .where((w) => w.length >= 3 && w.length <= 6)
        .toSet()
        .toList();

const double wordrainDropR = 14,
    wordrainDoubleR = 20,
    wordrainPillH = 22,
    wordrainPillGap = 4,
    wordrainPillPad = 8;

class WordrainPart {
  WordrainPart(this.x, this.y, this.vx, this.vy, this.r, this.life, this.miss);
  double x, y, vx, vy;
  final double r, life;
  final bool miss;
  double t = 0;
}

class WordrainDrop {
  WordrainDrop(
    this.word,
    this.isDouble,
    this.x,
    this.y,
    this.born, {
    this.drift = 0,
    this.id = 0,
  }) : r = isDouble ? wordrainDoubleR : wordrainDropR;
  final String word;
  final bool isDouble;
  double x; // the centre, in pixels
  double y; // the drop's centre, in pixels
  final double r, born, drift;
  final int id;
  double get w => word.length * 8.6 + wordrainPillPad * 2;
  double get half => math.max(r * 1.1, w / 2) + 6;

  /// The lowest point of the drop and its word, which is what meets the water.
  double get bottom => y + r + wordrainPillGap + wordrainPillH;
}

/// The rules, with no widgets: time goes by [step], letters go in by [press].
class WordrainRules {
  WordrainRules(this.random);
  final math.Random random;
  final List<WordrainDrop> drops = [];
  final List<WordrainPart> parts = [];
  double width = 360, rainH = 320;
  double seconds = 0, target = 0, shown = 0, phase = 0, _since = 0;
  int score = 0, spawned = 0, popped = 0, landed = 0, _nextId = 1;
  String typed = '';
  bool over = false;
  bool reduced = false; // no waves, no particles

  int get level => wordrainLevelAt(seconds);
  double get surfaceY => rainH * (1 - shown);

  /// Time passes by [dt] seconds. [snap]: the water moves at once (reduced motion).
  void step(double dt, {bool snap = false}) {
    if (over) return;
    seconds += dt;
    phase += 80 * (1 + level * 0.05) * dt;
    _since += dt * 1000;
    if ((spawned == 0 && _since >= wordrainFirstSpawnMs) ||
        (spawned > 0 && _since >= wordrainSpawnMs(seconds, level))) {
      _since = 0;
      _spawn();
    }
    for (final d in List.of(drops)) {
      d.y += rainH / wordrainFallSeconds(d.born, wordrainLevelAt(d.born)) * dt;
      d.x += math.sin((seconds + d.id) * 0.6) * 10 * dt + d.drift * dt * 0.15;
      d.x = width > d.half * 2 ? d.x.clamp(d.half, width - d.half) : width / 2;
      if (d.bottom >= surfaceY) _land(d);
    }
    shown = snap
        ? target
        : shown + (target - shown) * (1 - math.exp(-dt / 0.8));
    for (final p in parts) {
      p.t += dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 320 * dt;
    }
    parts.removeWhere((p) => p.t > p.life);
    if (target >= 1 && shown >= wordrainWaterFull) over = true;
  }

  void _splash(double x, double y, bool miss) {
    if (reduced) return;
    for (var i = 0; i < (miss ? 16 : 12); i++) {
      parts.add(
        WordrainPart(
          x,
          y,
          (random.nextDouble() - 0.5) * 160,
          -40 - random.nextDouble() * 120,
          1 + random.nextDouble() * (miss ? 2.2 : 1),
          0.3 + random.nextDouble() * 0.4,
          miss,
        ),
      );
    }
  }

  void _spawn() {
    final pool = wordrainWords
        .where((w) => w.length <= wordrainLongestAt(seconds))
        .toList();
    final word = pool[random.nextInt(pool.length)];
    final dbl = random.nextDouble() < wordrainDoubleChance(seconds);
    final r = dbl ? wordrainDoubleR : wordrainDropR;
    final d = WordrainDrop(
      word,
      dbl,
      0,
      r * 1.2 + 1,
      seconds,
      drift: (random.nextDouble() - 0.5) * 20,
      id: _nextId++,
    ); // the tip fully inside the top
    d.x = width > d.half * 2
        ? d.half + random.nextDouble() * (width - d.half * 2)
        : width / 2;
    drops.add(d);
    spawned++;
  }

  void _land(WordrainDrop d) {
    drops.remove(d);
    landed++;
    target = wordrainWaterAfter(target, false, d.isDouble);
    _splash(d.x, surfaceY, true);
    if (typed.isNotEmpty && !drops.any((o) => o.word.startsWith(typed))) {
      typed = '';
    }
  }

  WordrainDrop? lowest(String prefix) {
    WordrainDrop? best;
    for (final d in drops) {
      if (d.word.startsWith(prefix) && (best == null || d.y > best.y)) best = d;
    }
    return best;
  }

  /// A letter 'a'..'z', or '<' for Backspace, '!' to clear. Returns 'pop' for a popped word,
  /// 'miss' for a letter that goes nowhere, else ''.
  String press(String ch) {
    if (over) return '';
    if (ch == '<') {
      if (typed.isNotEmpty) typed = typed.substring(0, typed.length - 1);
      return '';
    }
    if (ch == '!') {
      typed = '';
      return '';
    }
    var next = typed + ch;
    var hit = lowest(next);
    if (hit == null && typed.isNotEmpty) {
      next = ch;
      hit = lowest(next);
    }
    if (hit == null) return 'miss';
    typed = next;
    if (hit.word == typed) {
      drops.remove(hit);
      _splash(hit.x, hit.y, false);
      popped++;
      score += wordrainWordScore(hit.word.length, hit.isDouble, level);
      target = wordrainWaterAfter(target, true, hit.isDouble);
      typed = '';
      return 'pop';
    }
    return '';
  }
}

Widget buildWordrainGame(MiniGameHost host) => _WordrainGame(host);

class _WordrainGame extends StatefulWidget {
  const _WordrainGame(this.host);
  final MiniGameHost host;

  @override
  State<_WordrainGame> createState() => _WordrainGameState();
}

/// The original's palette recipes, from the theme.
class _Pal {
  _Pal(SgColors sg, Brightness b) {
    page = Color.alphaBlend(sg.brand.withValues(alpha: 0.1), sg.bg);
    strong = Color.alphaBlend(sg.surfaceStrong, page);
    fill = Color.lerp(strong, sg.brand, 0.55)!;
    fillStrong = Color.lerp(strong, sg.brand, 0.75)!;
    ink = sg.ink;
    muted = sg.muted;
    brandInk = sg.brandInk;
    onBrand = sg.onBrand;
    error = sg.error;
    final dark = b == Brightness.dark;
    water = Color(dark ? 0xFF2A6FD6 : 0xFF2F7FE0);
    waterLine = Color(dark ? 0xFF6AA8F2 : 0xFF9CC9FF);
  }
  late final Color page,
      strong,
      fill,
      fillStrong,
      ink,
      muted,
      brandInk,
      onBrand,
      error,
      water,
      waterLine;
}

class _WordrainGameState extends State<_WordrainGame>
    with SingleTickerProviderStateMixin {
  late final WordrainRules _r = WordrainRules(widget.host.random);
  late final Ticker _ticker = createTicker(_onTick);
  final _focus = FocusNode();
  final _repaint = ValueNotifier<int>(0);
  final _downN = ValueNotifier<String?>(null);
  Duration _last = Duration.zero;
  int _lastLevel = 1;
  double _shake = 0;
  bool _ended = false;
  bool _reduced = false;
  MiniGameHost get _h => widget.host;

  @override
  void initState() {
    super.initState();
    _h.paused.addListener(_syncPause);
    _h.score(0);
    _h.stat(tr('games.wordrain.level', 'Level {n}', {'n': 1}));
    _syncPause();
  }

  @override
  void dispose() {
    _h.paused.removeListener(_syncPause);
    _ticker.dispose();
    _focus.dispose();
    _repaint.dispose();
    super.dispose();
  }

  void _syncPause() {
    if (_ended) return;
    if (_h.paused.value) {
      if (_ticker.isActive) _ticker.stop();
    } else if (!_ticker.isActive) {
      _last = Duration.zero;
      _ticker.start();
    }
  }

  void _onTick(Duration t) {
    final dt = math.min(100, (t - _last).inMilliseconds) / 1000;
    _last = t;
    if (dt <= 0) return;
    final landed = _r.landed;
    _r.step(dt, snap: _reduced);
    if (_shake > 0) {
      _shake = math.max(0, _shake - dt);
      setState(() {});
    }
    if (_r.landed != landed) _h.haptic('hit');
    if (_r.level != _lastLevel) {
      _lastLevel = _r.level;
      _h.stat(tr('games.wordrain.level', 'Level {n}', {'n': _lastLevel}));
    }
    if (_r.over) {
      _end();
      return;
    }
    _repaint.value++;
  }

  void _end() {
    if (_ended) return;
    _ended = true;
    _ticker.stop();
    _h.score(_r.score);
    _repaint.value++;
    _h.over();
  }

  void _press(String ch) {
    if (_ended || _h.paused.value) return;
    final res = _r.press(ch);
    if (res == 'pop') {
      _h.score(_r.score);
      _h.haptic('tap');
    } else if (res == 'miss') {
      _shake = 0.3;
    }
    _repaint.value++;
    setState(() {});
  }

  KeyEventResult _onKey(FocusNode _, KeyEvent e) {
    if (e is KeyUpEvent) return KeyEventResult.ignored;
    final k = e.logicalKey;
    final label = k.keyLabel;
    if (k == LogicalKeyboardKey.backspace) {
      _press('<');
    } else if (k == LogicalKeyboardKey.escape) {
      _press('!');
    } else if (label.length == 1 && RegExp(r'[A-Za-z]').hasMatch(label)) {
      _press(label.toLowerCase());
    } else {
      return KeyEventResult.ignored;
    }
    return KeyEventResult.handled;
  }

  @override
  Widget build(BuildContext context) {
    _reduced = MediaQuery.disableAnimationsOf(context);
    _r.reduced = _reduced;
    final pal = _Pal(context.sg, Theme.of(context).brightness);
    final bad = _shake > 0;
    return Focus(
      focusNode: _focus,
      autofocus: true,
      onKeyEvent: _onKey,
      child: Column(
        children: [
          Expanded(
            child: ClipRect(
              child: LayoutBuilder(
                builder: (context, c) {
                  _r.width = c.maxWidth;
                  _r.rainH = c.maxHeight;
                  return CustomPaint(
                    size: Size(c.maxWidth, c.maxHeight),
                    painter: _RainPainter(_r, _repaint, pal),
                    child: const SizedBox.expand(),
                  );
                },
              ),
            ),
          ),
          // The typing box: a wrong letter shakes it and turns it red for a moment, as the original's.
          Transform.translate(
            offset: Offset(
              bad ? math.sin(_shake * 60) * 5 * (_shake / 0.3) : 0,
              0,
            ),
            child: Container(
              key: const ValueKey('wordrain.typed'),
              height: 34,
              margin: const EdgeInsets.fromLTRB(10, 6, 10, 6),
              alignment: Alignment.center,
              decoration: BoxDecoration(
                color: pal.strong,
                borderRadius: BorderRadius.circular(12),
                border: Border.all(
                  color: (bad ? pal.error : pal.ink).withValues(alpha: 0.45),
                ),
              ),
              child: _r.typed.isEmpty
                  ? Text(
                      tr('games.wordrain.type', 'Start typing!').toUpperCase(),
                      style: TextStyle(
                        color: pal.muted,
                        fontWeight: FontWeight.w600,
                        fontSize: 13,
                        letterSpacing: 0.8,
                      ),
                    )
                  : Text(
                      _r.typed,
                      style: TextStyle(
                        color: bad ? pal.error : pal.brandInk,
                        fontWeight: FontWeight.w700,
                        fontSize: 18,
                        letterSpacing: 1,
                      ),
                    ),
            ),
          ),
          _Keys(onKey: _press, pal: pal, down: _downN),
          const SizedBox(height: 4),
        ],
      ),
    );
  }
}

class _Keys extends StatelessWidget {
  const _Keys({required this.onKey, required this.pal, required this.down});
  final void Function(String) onKey;
  final _Pal pal;
  final ValueNotifier<String?> down;

  @override
  Widget build(BuildContext context) {
    Widget key(String ch) => Expanded(
      flex: ch == '<' || ch == '!' ? 4 : 2,
      child: Padding(
        padding: const EdgeInsets.all(2.5),
        child: Listener(
          onPointerDown: (_) {
            down.value = ch;
            Future.delayed(
              const Duration(milliseconds: 120),
              () => down.value = null,
            );
            onKey(ch);
          },
          child: Semantics(
            button: true,
            label: ch == '<'
                ? tr('games.wordrain.back', 'Backspace')
                : ch == '!'
                ? tr('games.wordrain.clear', 'Clear typing')
                : ch.toUpperCase(),
            excludeSemantics: true,
            child: ValueListenableBuilder<String?>(
              valueListenable: down,
              builder: (context, d, _) {
                final dn = d == ch;
                final fg = dn ? pal.onBrand : pal.ink;
                return Container(
                  key: ValueKey('wordrain.key.$ch'),
                  height: 38,
                  alignment: Alignment.center,
                  transform: Matrix4.translationValues(0, dn ? 1 : 0, 0),
                  decoration: BoxDecoration(
                    color: dn ? pal.fill : pal.strong,
                    borderRadius: BorderRadius.circular(10),
                    border: Border.all(color: pal.ink.withValues(alpha: 0.18)),
                  ),
                  child: ch == '<'
                      ? Icon(Icons.backspace_outlined, size: 20, color: fg)
                      : ch == '!'
                      ? Icon(Icons.undo, size: 20, color: fg)
                      : Text(
                          ch.toUpperCase(),
                          style: TextStyle(
                            color: fg,
                            fontWeight: FontWeight.w600,
                            fontSize: 17,
                          ),
                        ),
                );
              },
            ),
          ),
        ),
      ),
    );
    Widget row(List<String> letters) => Padding(
      padding: const EdgeInsets.symmetric(horizontal: 6),
      child: Row(children: [for (final ch in letters) key(ch)]),
    );
    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        row('qwertyuiop'.split('')),
        row('asdfghjkl'.split('')),
        row(['!', ...'zxcvbnm'.split(''), '<']),
      ],
    );
  }
}

class _RainPainter extends CustomPainter {
  _RainPainter(this.r, Listenable repaint, this.pal) : super(repaint: repaint);
  final WordrainRules r;
  final _Pal pal;

  static TextPainter _tp(
    String s,
    Color c,
    double sz, [
    FontWeight w = FontWeight.w600,
  ]) => TextPainter(
    text: TextSpan(
      text: s,
      style: gameText(TextStyle(color: c, fontWeight: w, fontSize: sz)),
    ),
    textDirection: TextDirection.ltr,
  )..layout();

  Path _teardrop(double x, double y, double rad) => Path()
    ..moveTo(x, y - rad * 1.2)
    ..cubicTo(x + rad, y - rad, x + rad * 0.9, y + rad * 0.2, x, y + rad)
    ..cubicTo(x - rad * 0.9, y + rad * 0.2, x - rad, y - rad, x, y - rad * 1.2)
    ..close();

  @override
  void paint(Canvas canvas, Size size) {
    canvas.clipRect(Offset.zero & size);
    // The water: flat, with a waving lighter line on top.
    final top = r.surfaceY, depth = size.height - top;
    if (depth > 0.5) {
      final amp = (depth * 0.04).clamp(1.0, 8.0);
      const len = 120.0;
      final pts = <Offset>[];
      for (var x = 0.0; x <= size.width + 6; x += 6) {
        final wave = r.reduced
            ? 0.0
            : math.sin((x + r.phase) / len) * amp * 0.5 +
                  math.cos((x * 0.6 + r.phase * 0.6) / (len * 0.85)) *
                      amp *
                      0.25;
        pts.add(Offset(x, math.min(size.height, top + wave)));
      }
      final fillP = Path()..moveTo(0, size.height);
      final lineP = Path();
      for (var i = 0; i < pts.length; i++) {
        fillP.lineTo(pts[i].dx, pts[i].dy);
        i == 0
            ? lineP.moveTo(pts[i].dx, pts[i].dy)
            : lineP.lineTo(pts[i].dx, pts[i].dy);
      }
      fillP
        ..lineTo(size.width, size.height)
        ..close();
      canvas.drawPath(fillP, Paint()..color = pal.water);
      canvas.drawPath(
        lineP,
        Paint()
          ..style = PaintingStyle.stroke
          ..strokeWidth = 3
          ..color = pal.waterLine,
      );
    }
    final tgt = r.typed.isEmpty ? null : r.lowest(r.typed);
    for (final d in r.drops) {
      final isTarget = identical(d, tgt);
      final tear = _teardrop(d.x, d.y, d.r);
      canvas.drawPath(
        tear,
        Paint()..color = d.isDouble ? pal.fillStrong : pal.fill,
      );
      canvas.drawPath(
        tear,
        Paint()
          ..style = PaintingStyle.stroke
          ..strokeWidth = 1.5
          ..color = pal.brandInk.withValues(alpha: 0.55),
      );
      if (d.isDouble) {
        final b = Offset(d.x + d.r * 0.62, d.y - d.r * 0.62);
        canvas.drawCircle(b, 9, Paint()..color = pal.brandInk);
        final t = _tp('2', pal.page, 12, FontWeight.w700);
        t.paint(canvas, b - Offset(t.width / 2, t.height / 2));
      }
      if (isTarget) {
        canvas.drawCircle(
          Offset(d.x, d.y),
          d.r + 6,
          Paint()
            ..style = PaintingStyle.stroke
            ..strokeWidth = 2
            ..color = pal.brandInk,
        );
      }
      final word = _tp(d.word, isTarget ? pal.onBrand : pal.ink, 15);
      final w = word.width + wordrainPillPad * 2;
      final px = d.x - w / 2, py = d.y + d.r + wordrainPillGap;
      final pill = RRect.fromRectAndRadius(
        Rect.fromLTWH(px, py, w, wordrainPillH),
        const Radius.circular(wordrainPillH / 2),
      );
      canvas.drawRRect(
        pill,
        Paint()..color = isTarget ? pal.fillStrong : pal.strong,
      );
      canvas.drawRRect(
        pill,
        Paint()
          ..style = PaintingStyle.stroke
          ..strokeWidth = 1
          ..color = pal.ink.withValues(alpha: 0.18),
      );
      word.paint(
        canvas,
        Offset(px + wordrainPillPad, py + (wordrainPillH - word.height) / 2),
      );
      if (isTarget) {
        final tw = _tp(r.typed, pal.ink, 15).width;
        canvas.drawRect(
          Rect.fromLTWH(px + wordrainPillPad, py + wordrainPillH - 5, tw, 2),
          Paint()..color = pal.onBrand,
        );
      }
    }
    for (final p in r.parts) {
      canvas.drawCircle(
        Offset(p.x, p.y),
        p.r,
        Paint()
          ..color = (p.miss ? pal.waterLine : pal.brandInk).withValues(
            alpha: 1 - p.t / p.life,
          ),
      );
    }
  }

  @override
  bool shouldRepaint(_RainPainter old) => true;
}
