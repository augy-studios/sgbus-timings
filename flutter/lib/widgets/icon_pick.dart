// The icon picker (the site's js/icon-pick.js): the icons a saved place or a favourites list can
// wear, by category, with Default first (a place's pin, a list's star). In a sheet, or a dialog
// on the desktop.
//
// pickIcon(context, title:, current:, fallback:) answers the name picked ("utensils"), '' for
// Default, or null when it's closed unpicked. Its search box finds icons as the site's does
// (iconSearch).
import 'package:material_ui/material_ui.dart';

import '../data/place_icons_data.dart';
import '../desktop/adaptive.dart';
import '../i18n/i18n.dart';
import '../theme/theme.dart';
import 'place_icon.dart';

/// A category's name. In step with js/icon-pick.js and scripts/vendor-place-icons.mjs.
String iconCategoryLabel(String id) => switch (id) {
      'general' => tr('icons.cat.general', 'General'),
      'food' => tr('icons.cat.food', 'Food and drink'),
      'shopping' => tr('icons.cat.shopping', 'Shopping'),
      'health' => tr('icons.cat.health', 'Health'),
      'study' => tr('icons.cat.study', 'School and work'),
      'fun' => tr('icons.cat.fun', 'Sport and fun'),
      'outdoors' => tr('icons.cat.outdoors', 'Outdoors and pets'),
      'pets' => tr('icons.cat.pets', 'Pets and farm'),
      'wild' => tr('icons.cat.wild', 'Wild animals'),
      'birds' => tr('icons.cat.birds', 'Birds'),
      'sea' => tr('icons.cat.sea', 'Sea life'),
      'bugs' => tr('icons.cat.bugs', 'Bugs and reptiles'),
      'pixel' => tr('icons.cat.pixel', 'Pixel animals'),
      'pixplants' => tr('icons.cat.pixplants', 'Pixel plants'),
      'love' => tr('icons.cat.love', 'Love and dates'),
      'worship' => tr('icons.cat.worship', 'Places of worship'),
      'travel' => tr('icons.cat.travel', 'Travel'),
      'home' => tr('icons.cat.home', 'Home and errands'),
      _ => id,
    };

/// An icon's name read out, from its set's name for it: "tb-building-church" is "church",
/// "lb-cow-head" is "cow". In step with js/icon-pick.js's iconName.
String _spoken(String name) => name
    .replaceFirst(RegExp(r'^(tb|ov|lb|ux|wi)-'), '')
    .replaceFirst(RegExp(r'^(building|pest)-(?=.)'), '')
    .replaceAll(RegExp(r'-(\d+|head|face|animal)$'), '')
    .replaceAll('-', ' ');

/// The icons a search finds, each once: every word typed is in its name, starts one of its tags,
/// or is in the name of a tab it's in. Sorted by how the first word matched, then in the tabs'
/// order: a word of its name starting with it ("fish"), a tag ("pet" for a dog), inside its name
/// ("goldfish"), then only a tab's name. In step with js/icon-pick.js's search.
List<String> iconSearch(String query) {
  final words = query.toLowerCase().trim().split(RegExp(r'\s+')).where((w) => w.isNotEmpty).toList();
  if (words.isEmpty) return const [];
  final cats = [for (final (id, names) in placeIconCategories) (iconCategoryLabel(id).toLowerCase(), names)];
  final seen = <String>{};
  final ranks = [<String>[], <String>[], <String>[], <String>[]];
  for (final (_, names) in cats) {
    for (final name in names) {
      if (!seen.add(name)) continue;
      final spoken = _spoken(name).toLowerCase();
      final tags = ' ${placeIconTags[name] ?? ''}';
      final tabs = [for (final (label, list) in cats) if (list.contains(name)) label].join(' | ');
      int how(String w) {
        if (' $spoken'.contains(' $w')) return 0;
        if (tags.contains(' $w')) return 1;
        if (spoken.contains(w)) return 2;
        return tabs.contains(w) ? 3 : -1;
      }

      if (words.any((w) => how(w) < 0)) continue;
      ranks[how(words.first)].add(name);
    }
  }
  return [for (final r in ranks) ...r];
}

Future<String?> pickIcon(BuildContext context, {String? title, String? current, IconData fallback = Icons.place_outlined}) =>
    AppSheet.show<String>(
      context: context,
      isScrollControlled: true,
      builder: (ctx) => _IconPick(title: title ?? tr('icons.pick', 'Pick an icon'), current: PlaceIcon.clean(current), fallback: fallback),
    );

class _IconPick extends StatefulWidget {
  const _IconPick({required this.title, required this.current, required this.fallback});
  final String title;
  final String? current;
  final IconData fallback;

  @override
  State<_IconPick> createState() => _IconPickState();
}

class _IconPickState extends State<_IconPick> {
  String _cat = 'all';
  String _query = '';

  @override
  Widget build(BuildContext context) {
    final sg = context.sg;
    final cats = [('all', tr('icons.cat.all', 'All')), for (final (id, _) in placeIconCategories) (id, iconCategoryLabel(id))];
    final shown = _cat == 'all' ? placeIconCategories : placeIconCategories.where((c) => c.$1 == _cat).toList();
    Widget tile(String name) {
      final on = name == widget.current;
      return Tooltip(
        message: _spoken(name),
        child: Material(
          color: on ? sg.brand.withValues(alpha: 0.3) : sg.surfaceStrong,
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12), side: BorderSide(color: on ? sg.brandInk : sg.border, width: on ? 2 : 1)),
          child: InkWell(
            key: ValueKey('icon:$name'),
            borderRadius: BorderRadius.circular(12),
            onTap: () => Navigator.pop(context, name),
            child: Center(child: LucideIcon(name, size: 24, color: sg.ink, semanticLabel: _spoken(name))),
          ),
        ),
      );
    }

    Widget head(String words) => Padding(
          padding: const EdgeInsets.fromLTRB(2, 10, 0, 6),
          child: Text(words, style: TextStyle(color: sg.muted, fontWeight: FontWeight.w700, fontSize: 13)),
        );
    Widget grid(List<String> names) => GridView.extent(
          maxCrossAxisExtent: 56,
          mainAxisSpacing: 6,
          crossAxisSpacing: 6,
          shrinkWrap: true,
          physics: const NeverScrollableScrollPhysics(),
          children: [for (final n in names) tile(n)],
        );
    final searching = _query.trim().isNotEmpty;
    final found = searching ? iconSearch(_query) : const <String>[];

    return SizedBox(
      height: MediaQuery.sizeOf(context).height * 0.8,
      child: Padding(
        padding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Text(widget.title, style: Theme.of(context).textTheme.titleLarge),
          const SizedBox(height: 10),
          TextField(
            key: const ValueKey('icon:search'),
            onChanged: (v) => setState(() => _query = v),
            textInputAction: TextInputAction.search,
            autocorrect: false,
            decoration: InputDecoration(
              isDense: true,
              prefixIcon: const Icon(Icons.search),
              hintText: tr('icons.search', 'Search icons'),
              border: OutlineInputBorder(borderRadius: BorderRadius.circular(12)),
            ),
          ),
          const SizedBox(height: 8),
          if (!searching)
            SizedBox(
              height: 40,
              child: ListView(scrollDirection: Axis.horizontal, children: [
                for (final (id, label) in cats)
                  Padding(
                    padding: const EdgeInsets.only(right: 6),
                    child: ChoiceChip(key: ValueKey('cat:$id'), label: Text(label), selected: _cat == id, onSelected: (_) => setState(() => _cat = id)),
                  ),
              ]),
            ),
          const SizedBox(height: 8),
          Align(
            alignment: Alignment.centerLeft,
            child: OutlinedButton.icon(
              key: const ValueKey('icon:default'),
              style: widget.current == null ? OutlinedButton.styleFrom(side: BorderSide(color: sg.brandInk, width: 2), backgroundColor: sg.brand.withValues(alpha: 0.3)) : null,
              onPressed: () => Navigator.pop(context, ''),
              icon: Icon(widget.fallback),
              label: Text(tr('icons.default', 'Default')),
            ),
          ),
          const SizedBox(height: 4),
          Expanded(
            child: ListView(children: [
              if (searching && found.isEmpty)
                Padding(
                  padding: const EdgeInsets.fromLTRB(2, 12, 2, 0),
                  child: Text(tr('icons.none', 'No icon matches that. Try another word, such as a food or an animal.'), style: TextStyle(color: sg.muted)),
                )
              else if (searching) ...[
                head(tr('icons.results', 'Results')),
                grid(found),
              ] else
                for (final (id, names) in shown) ...[head(iconCategoryLabel(id)), grid(names)],
            ]),
          ),
        ]),
      ),
    );
  }
}
