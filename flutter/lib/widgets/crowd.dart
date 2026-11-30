// How crowded a station is, drawn (data/crowd.dart): a pill with the level's word, today's forecast
// as a strip of half hours with now outlined, Explorer's station card's section of both, and
// Navigate's note on a train ride. The site's js/crowd.js and style.css (.crowd*); keep in step.
// And its lifts out of service (data/lifts.dart), on the card and the ride, as js/lifts.js.
import 'package:material_ui/material_ui.dart';

import '../data/crowd.dart';
import '../data/lifts.dart';
import '../data/when.dart';
import '../i18n/i18n.dart';
import '../theme/theme.dart';

/// The level's word on its colour, or "No reading" in grey. Each fill meets WCAG AA with its word.
class CrowdPill extends StatelessWidget {
  const CrowdPill(this.level, {super.key});
  final String? level;

  @override
  Widget build(BuildContext context) {
    final fill = Crowd.pillFill[level];
    final ink = Crowd.pillInk[level];
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 1),
      decoration: BoxDecoration(
        color: fill == null ? context.sg.surfaceStrong : Color(fill),
        borderRadius: BorderRadius.circular(999),
        border: AppLook.I.highContrast(context) ? Border.all(color: ink == null ? context.sg.muted : Color(ink)) : null,
      ),
      child: Text(Crowd.levelText(level), style: TextStyle(color: ink == null ? context.sg.muted : Color(ink), fontSize: 12, fontWeight: FontWeight.w600)),
    );
  }
}

/// Today's forecast from 05:00 to 01:00, when trains run: 40 half hours, now outlined, with its
/// words for a screen reader.
class CrowdStrip extends StatelessWidget {
  const CrowdStrip(this.slots, {super.key});
  final String slots;
  static const _from = 10, _to = 50;

  @override
  Widget build(BuildContext context) {
    final sg = context.sg;
    final now = Crowd.nowSlot();
    final empty = sg.muted.withValues(alpha: 0.25);
    return Semantics(
      label: Crowd.forecastLabel(slots),
      excludeSemantics: true,
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        const SizedBox(height: 4),
        SizedBox(
          height: 12,
          child: Row(children: [
            for (var i = _from; i < _to; i++)
              Expanded(
                child: Container(
                  margin: const EdgeInsets.symmetric(horizontal: 0.5),
                  decoration: BoxDecoration(
                    color: Crowd.cell[i % 48 < slots.length ? slots[i % 48] : '-'] != null ? Color(Crowd.cell[slots[i % 48]]!) : empty,
                    borderRadius: BorderRadius.circular(2),
                    border: i % 48 == now ? Border.all(color: sg.ink, width: 2) : (AppLook.I.highContrast(context) ? Border.all(color: sg.ink, width: 0.5) : null),
                  ),
                ),
              ),
          ]),
        ),
        Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [
          for (final t in const ['05:00', '12:00', '19:00', '01:00']) Text(t, style: TextStyle(color: sg.muted, fontSize: 11)),
        ]),
      ]),
    );
  }
}

/// Explorer's station card: each line's crowd now and today's forecast, with LTA's time. Nothing
/// at all when there's neither. `code` draws a line's chip, as the card does.
class CrowdBox extends StatefulWidget {
  const CrowdBox({super.key, required this.codes, required this.code});
  final String codes;
  final Widget Function(String code) code;

  @override
  State<CrowdBox> createState() => _CrowdBoxState();
}

class _CrowdBoxState extends State<CrowdBox> {
  Map<String, String> _forecast = const {};

  @override
  void initState() {
    super.initState();
    Crowd.changes.addListener(_changed);
    Crowd.load();
    Crowd.forecast(widget.codes).then((f) => mounted ? setState(() => _forecast = f) : null);
  }

  @override
  void dispose() {
    Crowd.changes.removeListener(_changed);
    super.dispose();
  }

  void _changed() => mounted ? setState(() {}) : null;

  @override
  Widget build(BuildContext context) {
    final sg = context.sg;
    // An interchange's lines in rows of one reading each: they're the same, now and in the forecast,
    // so lines that match share one row, every chip on it, and only one that differs gets its own (the
    // site's groups, js/crowd.js).
    final groups = <({List<String> codes, String? level, String? slots})>[];
    for (final c in Crowd.codesOf(widget.codes)) {
      if (Crowd.lineOf(c) == null) continue;
      final l = Crowd.level(c);
      final f = _forecast[c];
      if (l == null && f == null) continue;
      final same = groups.where((g) => g.level == l && g.slots == f).firstOrNull;
      if (same != null) {
        same.codes.add(c);
      } else {
        groups.add((codes: [c], level: l, slots: f));
      }
    }
    // The station's codes are at the card's top already, so a row names its lines only when there's
    // more than one row: a line whose reading differs from the others'.
    final rows = <Widget>[];
    for (final g in groups) {
      rows.add(Padding(
        padding: const EdgeInsets.only(top: 6),
        child: Row(children: [
          if (groups.length > 1) ...[
            Flexible(child: Wrap(spacing: 4, runSpacing: 4, children: [for (final c in g.codes) widget.code(c)])),
            const SizedBox(width: 8),
          ],
          CrowdPill(g.level),
        ]),
      ));
      if (g.slots != null) rows.add(CrowdStrip(g.slots!));
    }
    if (rows.isEmpty) return const SizedBox.shrink();
    final at = Crowd.at;
    return Padding(
      padding: const EdgeInsets.only(bottom: 8),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [
          Icon(Icons.groups_outlined, size: 18, color: sg.ink),
          const SizedBox(width: 6),
          Flexible(child: Text(tr('crowd.title', 'How crowded'), style: const TextStyle(fontWeight: FontWeight.w600))),
        ]),
        ...rows,
        const SizedBox(height: 4),
        Text(
          at != null
              ? tr('crowd.note', 'LTA’s crowd levels at {time}, read every 10 minutes. The strip is today’s forecast.', {'time': When.clock(at)})
              : tr('crowd.noteForecast', 'No crowd levels now. The strip is LTA’s forecast for today.'),
          style: TextStyle(color: sg.muted, fontSize: 13),
        ),
      ]),
    );
  }
}

/// Navigate's train ride: the crowd now where it's boarded, and, getting on the Dhoby Ghaut shuttle
/// off the loop (`prev` the ride before), why there. Nothing with no reading.
class CrowdLegNote extends StatefulWidget {
  const CrowdLegNote({super.key, required this.leg, this.prev});
  final Map leg;
  final Map? prev;

  @override
  State<CrowdLegNote> createState() => _CrowdLegNoteState();
}

class _CrowdLegNoteState extends State<CrowdLegNote> {
  @override
  void initState() {
    super.initState();
    Crowd.changes.addListener(_changed);
    Crowd.load();
  }

  @override
  void dispose() {
    Crowd.changes.removeListener(_changed);
    super.dispose();
  }

  void _changed() => mounted ? setState(() {}) : null;

  @override
  Widget build(BuildContext context) {
    final leg = widget.leg;
    final from = leg['from'] as Map?;
    final code = Crowd.codeOn('${from?['code'] ?? ''}', '${leg['route'] ?? ''}');
    final l = code == null ? null : Crowd.level(code);
    if (l == null) return const SizedBox.shrink();
    final name = '${from?['name'] ?? code}'.trim();
    final prev = widget.prev;
    final why = leg['dhobyShuttle'] == true && prev?['mode'] == 'train' && prev?['route'] == 'CC' && prev?['dhobyShuttle'] != true;
    final sg = context.sg;
    return Padding(
      padding: const EdgeInsets.only(top: 4),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Wrap(crossAxisAlignment: WrapCrossAlignment.center, spacing: 6, runSpacing: 4, children: [
          Icon(Icons.groups_outlined, size: 18, color: sg.muted),
          Text(tr('crowd.atStation', 'Crowd at {stn} now:', {'stn': name}), style: TextStyle(color: sg.muted)),
          CrowdPill(l),
        ]),
        if (why)
          Padding(
            padding: const EdgeInsets.only(top: 2),
            child: Text(
              tr('crowd.shuttleChange', 'Change to the Dhoby Ghaut shuttle at {stn}: the least crowded of Stadium, Nicoll Highway and Promenade now.', {'stn': name}),
              style: TextStyle(color: sg.muted),
            ),
          ),
      ]),
    );
  }
}

/// Explorer's station card: its lifts out of service, each with what it serves. Nothing with none.
class LiftsBox extends StatefulWidget {
  const LiftsBox({super.key, required this.codes});
  final String codes;

  @override
  State<LiftsBox> createState() => _LiftsBoxState();
}

class _LiftsBoxState extends State<LiftsBox> {
  @override
  void initState() {
    super.initState();
    Lifts.changes.addListener(_changed);
    Lifts.load();
  }

  @override
  void dispose() {
    Lifts.changes.removeListener(_changed);
    super.dispose();
  }

  void _changed() => mounted ? setState(() {}) : null;

  @override
  Widget build(BuildContext context) {
    final out = Lifts.at(widget.codes);
    if (out.isEmpty) return const SizedBox.shrink();
    final sg = context.sg;
    return Padding(
      padding: const EdgeInsets.only(bottom: 8),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [
          Icon(Icons.elevator_outlined, size: 18, color: sg.warn),
          const SizedBox(width: 6),
          Flexible(child: Text(Lifts.countText(out.length), style: TextStyle(fontWeight: FontWeight.w600, color: sg.warn))),
        ]),
        for (final l in out) Padding(padding: const EdgeInsets.only(left: 8, top: 2), child: Text('• ${l.text}')),
        const SizedBox(height: 4),
        Text(tr('lifts.note', 'From LTA. Use another exit or the station’s other lifts, or ask the station staff.'), style: TextStyle(color: sg.muted, fontSize: 13)),
      ]),
    );
  }
}

/// Navigate's train ride: a warning for each station it's boarded or left at with a lift out. A
/// change between two trains (`prev` the ride before) is said once, on the first.
class LiftsLegNote extends StatefulWidget {
  const LiftsLegNote({super.key, required this.leg, this.prev});
  final Map leg;
  final Map? prev;

  @override
  State<LiftsLegNote> createState() => _LiftsLegNoteState();
}

class _LiftsLegNoteState extends State<LiftsLegNote> {
  @override
  void initState() {
    super.initState();
    Lifts.changes.addListener(_changed);
    Lifts.load();
  }

  @override
  void dispose() {
    Lifts.changes.removeListener(_changed);
    super.dispose();
  }

  void _changed() => mounted ? setState(() {}) : null;

  @override
  Widget build(BuildContext context) {
    final leg = widget.leg;
    final from = leg['from'] as Map?, to = leg['to'] as Map?;
    final prev = widget.prev;
    final changedHere = prev?['mode'] == 'train' && (prev?['to'] as Map?)?['code'] == from?['code'];
    final sg = context.sg;
    final notes = <Widget>[];
    for (final s in [if (!changedHere) from, to]) {
      final out = s?['code'] == null ? const <Lift>[] : Lifts.at('${s!['code']}');
      if (out.isEmpty) continue;
      notes.add(Padding(
        padding: const EdgeInsets.only(top: 4),
        child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Icon(Icons.elevator_outlined, size: 18, color: sg.warn),
          const SizedBox(width: 6),
          Expanded(
            child: Text(
              tr('lifts.atStation', 'Lift out of service at {stn}: {lifts}.', {'stn': '${s?['name'] ?? ''}'.trim(), 'lifts': out.map((l) => l.text).join('; ')}),
              style: TextStyle(color: sg.warn),
            ),
          ),
        ]),
      ));
    }
    return notes.isEmpty ? const SizedBox.shrink() : Column(crossAxisAlignment: CrossAxisAlignment.start, children: notes);
  }
}
