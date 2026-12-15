// The privacy policy, in the app: the site's own page (main-site/privacy.html, at /privacy),
// bundled as assets/privacy.html and drawn here, so it reads the same as the site's, word for
// word. The app can't simply open the site's page: Android hands the app every
// sgbus.uwuapps.org link, so /privacy came straight back to an app with no page for it.
//
// tool/sync_i18n.dart copies the page in with the site's words, and test/privacy_test.dart fails
// when the copy and the site's differ. Only what the page uses is drawn: its header, headings,
// paragraphs, lists, tables, the In short box and the contents, with bold, code, line breaks and
// links. A link to a heading (#location) scrolls to it; one to the site opens in the app; any
// other (email, Telegram, the guide) opens outside it.
import 'package:flutter/gestures.dart';
import 'package:flutter/services.dart' show rootBundle;
import 'package:material_ui/material_ui.dart';

import '../../app/links.dart';
import '../../app/nav.dart';
import '../../i18n/i18n.dart';
import '../../native/native_bridge.dart';
import '../../theme/theme.dart';
import '../../widgets/common.dart';

/// The bundled copy of the site's privacy policy.
const privacyAsset = 'assets/privacy.html';

// ---------- reading the page ----------

/// A piece of the page: an element (with its tag, attributes and what's in it) or some text.
class HtmlNode {
  HtmlNode.element(this.tag, this.attrs) : text = '';
  HtmlNode.text(this.text)
      : tag = '',
        attrs = const {};

  final String tag;
  final Map<String, String> attrs;
  final String text;
  final List<HtmlNode> children = [];

  bool get isText => tag.isEmpty;

  /// Its class names.
  Set<String> get classes => (attrs['class'] ?? '').split(RegExp(r'\s+')).where((c) => c.isNotEmpty).toSet();

  /// The first element in it (or itself) with this tag, depth first.
  HtmlNode? find(String t) {
    if (tag == t) return this;
    for (final c in children) {
      final f = c.find(t);
      if (f != null) return f;
    }
    return null;
  }

  /// Every element in it (itself included) with this tag, in the page's order.
  Iterable<HtmlNode> all(String t) sync* {
    if (tag == t) yield this;
    for (final c in children) {
      yield* c.all(t);
    }
  }

  /// Its text, spaces run together, as it reads.
  String get plain => (isText ? text : children.map((c) => c.tag == 'br' ? ' ' : c.plain).join()).replaceAll(RegExp(r'\s+'), ' ');
}

const _void = {'br', 'img', 'meta', 'link', 'hr', 'input', 'source'};
const _entities = {
  'amp': '&', 'lt': '<', 'gt': '>', 'quot': '"', 'apos': "'", 'nbsp': ' ', 'rsquo': '’', 'lsquo': '‘',
  'rdquo': '”', 'ldquo': '“', 'hellip': '…', 'mdash': '—', 'ndash': '–', 'middot': '·', 'copy': '©',
};

String _decode(String s) => s.replaceAllMapped(RegExp(r'&(#x[0-9a-fA-F]+|#\d+|\w+);'), (m) {
      final e = m[1]!;
      if (e.startsWith('#x')) return String.fromCharCode(int.parse(e.substring(2), radix: 16));
      if (e.startsWith('#')) return String.fromCharCode(int.parse(e.substring(1)));
      return _entities[e] ?? m[0]!;
    });

/// Reads the page's `<body>` into a tree. Enough HTML for the site's own page, which is written by
/// hand and well formed: no scripts, and every element closed but the void ones.
HtmlNode parsePrivacyHtml(String html) {
  final root = HtmlNode.element('#root', const {});
  final stack = [root];
  final token = RegExp(r'<!--[\s\S]*?-->|<!doctype[^>]*>|<(/?)([a-zA-Z][a-zA-Z0-9]*)([^>]*)>|[^<]+', caseSensitive: false);
  var skip = 0; // inside <head>, <style> or <script>
  for (final m in token.allMatches(html)) {
    final whole = m[0]!;
    if (whole.startsWith('<!')) continue;
    final name = m[2]?.toLowerCase();
    if (name == null) {
      if (skip == 0) stack.last.children.add(HtmlNode.text(_decode(whole)));
      continue;
    }
    final closing = m[1] == '/';
    if (const {'head', 'style', 'script', 'title'}.contains(name)) {
      skip += closing ? -1 : 1;
      continue;
    }
    if (skip > 0 || name == 'html' || name == 'body') continue;
    if (closing) {
      // Back up to the element it closes, if it's open.
      final at = stack.lastIndexWhere((n) => n.tag == name);
      if (at > 0) stack.removeRange(at, stack.length);
      continue;
    }
    final attrs = {for (final a in RegExp(r'([\w-]+)\s*=\s*"([^"]*)"').allMatches(m[3] ?? '')) a[1]!.toLowerCase(): _decode(a[2]!)};
    final node = HtmlNode.element(name, attrs);
    stack.last.children.add(node);
    if (!_void.contains(name) && !(m[3] ?? '').trimRight().endsWith('/')) stack.add(node);
  }
  return root;
}

// ---------- the screen ----------

class PrivacyScreen extends StatefulWidget {
  const PrivacyScreen({super.key});

  static void register() => AppNav.register('privacy', (_) => AppNav.push(const PrivacyScreen(), name: 'privacy', address: '/privacy'));

  @override
  State<PrivacyScreen> createState() => _PrivacyScreenState();
}

class _PrivacyScreenState extends State<PrivacyScreen> {
  late final Future<HtmlNode> _page = rootBundle.loadString(privacyAsset, cache: false).then(parsePrivacyHtml);
  final _headings = <String, GlobalKey>{};
  final _taps = <TapGestureRecognizer>[];

  @override
  void dispose() {
    for (final t in _taps) {
      t.dispose();
    }
    super.dispose();
  }

  GlobalKey _keyFor(String id) => _headings.putIfAbsent(id, GlobalKey.new);

  void _follow(String href) {
    if (href.startsWith('#')) {
      final at = _headings[href.substring(1)]?.currentContext;
      if (at != null) Scrollable.ensureVisible(at, duration: const Duration(milliseconds: 350), curve: Curves.easeOut, alignment: 0.05);
      return;
    }
    final u = Uri.tryParse(href);
    if (u != null && u.host == 'sgbus.uwuapps.org') {
      if (u.path == '/privacy' || u.path == '/privacy.html') {
        if (u.fragment.isNotEmpty) _follow('#${u.fragment}');
        return;
      }
      if (Links.open(href)) return;
    }
    Native.call('SgBus', 'openLink', {'url': href}).catchError((_) => null);
  }

  @override
  Widget build(BuildContext context) => SgScaffold(
        title: tr('settings.privacy', 'Privacy policy'),
        body: FutureBuilder<HtmlNode>(
          future: _page,
          builder: (context, got) {
            final page = got.data;
            if (page == null) return const SizedBox.shrink();
            for (final t in _taps) {
              t.dispose();
            }
            _taps.clear();
            final header = page.find('header');
            final main = page.find('main');
            final footer = page.find('footer');
            // Built whole, not lazily as a ListView would, so a heading far down is there for a
            // link in the contents to scroll to.
            return SelectionArea(
              child: SingleChildScrollView(
                key: const ValueKey('privacy.list'),
                padding: const EdgeInsets.fromLTRB(16, 4, 16, 32),
                child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                  if (header != null) ..._header(context, header),
                  if (main != null) ..._blocks(context, main.children),
                  if (footer != null) ...[
                    const SizedBox(height: 24),
                    Divider(color: context.sg.border),
                    const SizedBox(height: 8),
                    _para(context, footer.children, muted: true, small: true),
                  ],
                ]),
              ),
            );
          },
        ),
      );

  TextStyle _body(BuildContext context) => (Theme.of(context).textTheme.bodyLarge ?? const TextStyle()).copyWith(height: 1.5, color: context.sg.ink);

  List<Widget> _header(BuildContext context, HtmlNode header) {
    final h1 = header.find('h1');
    final p = header.find('p');
    return [
      if (h1 != null) Text(h1.plain.trim(), style: Theme.of(context).textTheme.headlineSmall?.copyWith(color: context.sg.ink)),
      if (p != null) ...[const SizedBox(height: 4), _para(context, p.children, muted: true, small: true)],
      const SizedBox(height: 8),
    ];
  }

  List<Widget> _blocks(BuildContext context, List<HtmlNode> nodes) {
    final out = <Widget>[];
    for (final n in nodes) {
      if (n.isText) {
        if (n.text.trim().isNotEmpty) out.add(_para(context, [n]));
        continue;
      }
      switch (n.tag) {
        case 'h2':
        case 'h3':
          final id = n.attrs['id'];
          out.add(Padding(
            key: id == null ? null : _keyFor(id),
            padding: EdgeInsets.only(top: n.tag == 'h2' ? 24 : 16, bottom: 6),
            child: Semantics(
              header: true,
              child: Text(n.plain.trim(),
                  style: (n.tag == 'h2' ? Theme.of(context).textTheme.titleLarge : Theme.of(context).textTheme.titleMedium)?.copyWith(color: context.sg.brandInk)),
            ),
          ));
        case 'p':
          out.add(Padding(
            padding: const EdgeInsets.symmetric(vertical: 6),
            child: _para(context, n.children, muted: n.classes.contains('meta'), small: n.classes.contains('meta')),
          ));
        case 'ul':
        case 'ol':
          out.add(_list(context, n));
        case 'table':
          out.add(_table(context, n));
        case 'nav':
          final list = n.find('ol') ?? n.find('ul');
          if (list != null) {
            out.add(Padding(
              padding: const EdgeInsets.only(top: 8),
              child: Text(n.attrs['aria-label'] ?? '', style: Theme.of(context).textTheme.titleMedium?.copyWith(color: context.sg.ink)),
            ));
            out.add(_list(context, list));
          }
        case 'div':
          final inner = _blocks(context, n.children);
          if (n.classes.contains('summary')) {
            out.add(Container(
              margin: const EdgeInsets.symmetric(vertical: 12),
              padding: const EdgeInsets.fromLTRB(16, 0, 16, 8),
              decoration: BoxDecoration(color: context.sg.surface, border: Border.all(color: context.sg.border), borderRadius: BorderRadius.circular(16)),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: inner),
            ));
          } else {
            out.addAll(inner);
          }
        default:
          out.addAll(_blocks(context, n.children));
      }
    }
    return out;
  }

  Widget _list(BuildContext context, HtmlNode list) {
    final items = list.children.where((c) => c.tag == 'li').toList();
    final style = _body(context);
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 4),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        for (var i = 0; i < items.length; i++)
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 3),
            child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
              SizedBox(width: 26, child: Text(list.tag == 'ol' ? '${i + 1}.' : '•', style: style)),
              Expanded(child: _para(context, items[i].children)),
            ]),
          ),
      ]),
    );
  }

  Widget _table(BuildContext context, HtmlNode table) {
    final rows = table.all('tr').toList();
    if (rows.isEmpty) return const SizedBox.shrink();
    final cols = rows.map((r) => r.children.where((c) => c.tag == 'td' || c.tag == 'th').length).reduce((a, b) => a > b ? a : b);
    final line = BorderSide(color: context.sg.border);
    return Container(
      margin: const EdgeInsets.symmetric(vertical: 10),
      decoration: BoxDecoration(color: context.sg.surface, border: Border.fromBorderSide(line), borderRadius: BorderRadius.circular(12)),
      clipBehavior: Clip.antiAlias,
      child: Table(
        // The first column is a name; the last, in a two-column table, its longer reason.
        columnWidths: {for (var i = 0; i < cols; i++) i: FlexColumnWidth(cols == 2 && i == 1 ? 2 : 1)},
        border: TableBorder(horizontalInside: line),
        children: [
          for (final r in rows)
            TableRow(children: [
              for (final c in r.children.where((c) => c.tag == 'td' || c.tag == 'th'))
                Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
                  child: _para(context, c.children, bold: c.tag == 'th', small: true),
                ),
              // A short row filled out, as a Table needs every row the same length.
              for (var i = r.children.where((c) => c.tag == 'td' || c.tag == 'th').length; i < cols; i++) const SizedBox.shrink(),
            ]),
        ],
      ),
    );
  }

  /// A run of text with its bold, code, line breaks and links.
  Widget _para(BuildContext context, List<HtmlNode> nodes, {bool muted = false, bool small = false, bool bold = false}) {
    var style = _body(context);
    if (small) style = style.copyWith(fontSize: (style.fontSize ?? 16) * 0.9);
    if (muted) style = style.copyWith(color: context.sg.muted);
    if (bold) style = style.copyWith(fontWeight: FontWeight.w700);
    final spans = _spans(context, nodes, style);
    // The page's line breaks and indents are only its source's: trimmed at the ends.
    if (spans.isNotEmpty && spans.first is TextSpan) {
      final f = spans.first as TextSpan;
      if (f.children == null && f.text != null) spans[0] = TextSpan(text: f.text!.trimLeft(), style: f.style, recognizer: f.recognizer);
    }
    if (spans.isNotEmpty && spans.last is TextSpan) {
      final l = spans.last as TextSpan;
      if (l.children == null && l.text != null) spans[spans.length - 1] = TextSpan(text: l.text!.trimRight(), style: l.style, recognizer: l.recognizer);
    }
    return Text.rich(TextSpan(style: style, children: spans));
  }

  List<InlineSpan> _spans(BuildContext context, List<HtmlNode> nodes, TextStyle style, {String? href}) {
    final out = <InlineSpan>[];
    for (final n in nodes) {
      if (n.isText) {
        final text = n.text.replaceAll(RegExp(r'\s+'), ' ');
        if (text.isEmpty) continue;
        TapGestureRecognizer? tap;
        if (href != null) {
          tap = TapGestureRecognizer()..onTap = () => _follow(href);
          _taps.add(tap);
        }
        out.add(TextSpan(text: text, style: style, recognizer: tap));
        continue;
      }
      switch (n.tag) {
        case 'br':
          out.add(TextSpan(text: '\n', style: style));
        case 'strong':
        case 'b':
        case 'th':
          out.addAll(_spans(context, n.children, style.copyWith(fontWeight: FontWeight.w700), href: href));
        case 'em':
        case 'i':
          out.addAll(_spans(context, n.children, style.copyWith(fontStyle: FontStyle.italic), href: href));
        case 'code':
          out.addAll(_spans(context, n.children, style.copyWith(fontFamily: 'monospace', fontFamilyFallback: const ['Courier New', 'Menlo']), href: href));
        case 'a':
          final to = n.attrs['href'];
          out.addAll(_spans(context, n.children, style.copyWith(color: context.sg.brandInk, decoration: TextDecoration.underline, decorationColor: context.sg.brandInk), href: to ?? href));
        case 'img':
          break;
        default:
          out.addAll(_spans(context, n.children, style, href: href));
      }
    }
    return out;
  }
}
