// What was probably meant, for a search that found nothing: "bedko" for Bedok, "tampnies st 81" for
// Tampines St 81, "angmokio" for Ang Mo Kio (docs/search-typos-spec.md). The words are those in the
// stops' names and roads and the stations' names, without any with a number in them, and the long and
// short forms LTA's names swap (contractions.dart). Nothing's stored: it's all made from the stop
// list, the first time it's needed. Chinese is by its sound instead (Stations.bySound).
//
//   final words = Spelling.vocab(Stops.all, Stations.all);
//   Spelling.fix('bedko', words, (text) => finds(text));  // 'Bedok', or '' if nothing's found
//   Spelling.guess('bedko', words);                       // the likeliest, whether or not it's found
//
// Ported from the site's js/spelling.js, and in step with it and the bot's spelling.py.
import 'dart:math' as math;

import 'contractions.dart';
import 'stations.dart';
import 'stops.dart';

/// A word or a station's name: [text] as it's first spelled, and [n] how often it's there.
class SpellingWord {
  SpellingWord(this.text, this.n);
  final String text;
  int n;
}

/// The words to correct with, by their letters: [names] are the stations' whole names, their spaces
/// left out, and [forms] the long and short forms.
class SpellingWords {
  SpellingWords._(this.stations, this.words, this.names, this.forms);
  final List<Station>? stations;
  final Map<String, SpellingWord> words;
  final Map<String, SpellingWord> names;
  final Map<String, String> forms;
}

typedef _Choice = ({String text, double cost});
typedef _Try = ({String text, double cost, int tie});

class Spelling {
  Spelling._();

  // How many of the likeliest are tried, and how many are kept for one word.
  static const _tries = 8;
  static const _perWord = 5;
  // A search longer than this is an address or a sentence, not a stop's name.
  static const _maxWords = 8;
  static const _maxLength = 100;
  // Half a step: a word cut short, still being typed, or its space left out or put in.
  static const _half = 0.5;

  // How many letters may be wrong in a word this long: none in a short one.
  static int _allowed(int length) => length < 4 ? 0 : length < 8 ? 1 : 2;

  static final _marks = RegExp("['\u2019.]");
  static final _lettersOnly = RegExp(r'^[a-z]+$');
  static final _notWord = RegExp("[^A-Za-z0-9'\u2019]+");
  static final _notLetterOrDigit = RegExp('[^a-z0-9]');
  static final _spaces = RegExp(r'\s+');

  static String _letters(String s) => s.toLowerCase().replaceAll(_marks, '');

  /// The letters added, left out, changed or swapped with the next to turn [a] into [b]: `whole`
  /// into all of it, `start` into the nearest start of it.
  static ({int whole, int start}) distance(String a, String b) {
    var before = const <int>[];
    var last = List<int>.generate(b.length + 1, (j) => j);
    for (var i = 1; i <= a.length; i++) {
      final row = List<int>.filled(b.length + 1, i);
      final ca = a.codeUnitAt(i - 1);
      for (var j = 1; j <= b.length; j++) {
        final cb = b.codeUnitAt(j - 1);
        var d = math.min(math.min(last[j] + 1, row[j - 1] + 1), last[j - 1] + (ca == cb ? 0 : 1));
        if (i > 1 && j > 1 && ca == b.codeUnitAt(j - 2) && a.codeUnitAt(i - 2) == cb) d = math.min(d, before[j - 2] + 1);
        row[j] = d;
      }
      before = last;
      last = row;
    }
    return (whole: last[b.length], start: last.reduce(math.min));
  }

  static final Expando<SpellingWords> _made = Expando(); // the stop list -> its words

  /// The words of these stops and stations, kept for as long as the list of stops is.
  static SpellingWords vocab(List<Stop> stops, List<Station>? stations) {
    final have = _made[stops];
    if (have != null && identical(have.stations, stations)) return have;
    final words = <String, SpellingWord>{};
    void add(Map<String, SpellingWord> map, String key, String text) {
      if (key.length < 3 || !_lettersOnly.hasMatch(key)) return;
      final w = map[key];
      if (w != null) {
        w.n++;
      } else {
        map[key] = SpellingWord(text, 1);
      }
    }

    void addAll(String text) {
      for (final w in text.split(_notWord)) {
        if (w.isNotEmpty) add(words, _letters(w), w);
      }
    }

    final names = <String, SpellingWord>{};
    for (final s in stops) {
      addAll(s.name);
      addAll(s.road);
    }
    for (final s in stations ?? const <Station>[]) {
      for (final name in [s.name, s.ms]) {
        if (name.isEmpty) continue;
        addAll(name);
        add(names, _letters(name).replaceAll(_notLetterOrDigit, ''), name.trim());
      }
    }
    final forms = {'mrt': 'MRT', 'lrt': 'LRT'}; // capitals for the short ones: St, Rd
    // Bukit is Bt in LTA's names: its long form is a word too, as common as the commonest of its forms.
    for (final group in Contractions.groups) {
      for (final f in group) {
        forms[_letters(f)] = f;
      }
      final n = [for (final f in group) words[_letters(f)]?.n ?? 0].reduce(math.max);
      if (n == 0) continue;
      for (final f in group) {
        final key = _letters(f);
        if (key.length >= 3 && _lettersOnly.hasMatch(key) && !words.containsKey(key)) words[key] = SpellingWord(f, n);
      }
    }
    return _made[stops] = SpellingWords._(stations, words, names, forms);
  }

  // Whether a word starts as another does, or with its first two letters swapped or its first left
  // out. People rarely get the first letter wrong, and "hawker" isn't Baker.
  static bool _startsAlike(String a, String b) => a[0] == b[0] || (a[0] == b[1] && (a[1] == b[0] || a[1] == b[2]));

  // The nearest of `map` to a word, the likeliest first. `start` counts a match with the start of a
  // longer word too. Never a word of three letters: too many are near one.
  static List<_Choice> _nearest(Map<String, SpellingWord> map, String word, bool start) {
    final most = _allowed(word.length);
    if (most == 0) return const [];
    final out = <({String text, String key, double cost, int n, int same})>[];
    map.forEach((key, w) {
      if (key.length < 4 || !_startsAlike(word, key)) return;
      if (key.length < word.length - most || (!start && key.length > word.length + most)) return;
      final d = distance(word, key);
      final cost = start && key.length > word.length ? math.min(d.whole.toDouble(), d.start + _half) : d.whole.toDouble();
      if (cost <= most) out.add((text: w.text, key: key, cost: cost, n: w.n, same: key[0] == word[0] ? 0 : 1));
    });
    out.sort((a, b) {
      if (a.cost != b.cost) return a.cost.compareTo(b.cost);
      if (a.same != b.same) return a.same - b.same;
      if (a.n != b.n) return b.n - a.n;
      return a.key.compareTo(b.key);
    });
    return [for (final o in out.take(_perWord)) (text: o.text, cost: o.cost)];
  }

  // Whether a word's spelled right: one of the words, or, for the one still being typed, the start of one.
  static bool _known(Map<String, SpellingWord> words, String key, bool last) =>
      words.containsKey(key) || (last && words.keys.any((w) => w.startsWith(key)));

  // What each word could be: a word as typed (but in the names' own capitals) where it's right,
  // short, or has a number in it, or nothing is near.
  static List<List<_Choice>> _choices(SpellingWords v, List<String> typed) => [
        for (final (i, t) in typed.indexed)
          () {
            final key = _letters(t);
            final last = i == typed.length - 1;
            final asTyped = [(text: v.words[key]?.text ?? v.forms[key] ?? t, cost: 0.0)];
            if (!_lettersOnly.hasMatch(key) || _known(v.words, key, last)) return asTyped;
            final near = _nearest(v.words, key, last);
            return near.isNotEmpty ? near : asTyped;
          }(),
      ];

  // Every way of picking one from each. `tie` is 1: see _likely.
  static List<_Try> _combine(List<List<_Choice>> lists, double extra) {
    var out = <_Choice>[(text: '', cost: extra)];
    for (final list in lists) {
      out = [
        for (final o in out)
          for (final c in list) (text: o.text.isEmpty ? c.text : '${o.text} ${c.text}', cost: o.cost + c.cost)
      ];
      // Never more than are worth looking at, however many words.
      if (out.length > 200) out = _sorted(out, (a, b) => a.cost.compareTo(b.cost)).take(200).toList();
    }
    return [for (final o in out) (text: o.text, cost: o.cost, tie: 1)];
  }

  // Sorted, those that are equal kept in their order, which List.sort doesn't promise.
  static List<T> _sorted<T>(List<T> list, int Function(T, T) compare) {
    final order = [for (final (i, x) in list.indexed) (i, x)]
      ..sort((a, b) {
        final c = compare(a.$2, b.$2);
        return c != 0 ? c : a.$1 - b.$1;
      });
    return [for (final o in order) o.$2];
  }

  static final _kind = RegExp(r'\s+((?:(?:mrt|lrt)(?:\s+(?:station|stn))?|station|stn)\.?)$', caseSensitive: false);
  static final _anyLetter = RegExp('[a-z]', caseSensitive: false);
  static final _notLatin = RegExp('[^\u0000-\u007f\u2019]');

  /// The likeliest searches, the nearest first, never the one typed.
  static List<String> likely(String query, SpellingWords v) {
    final q = query.trim().replaceAll(_spaces, ' ');
    final typed = q.split(' ');
    if (q.isEmpty || q.length > _maxLength || typed.length > _maxWords || !_anyLetter.hasMatch(q) || _notLatin.hasMatch(q)) return const [];
    // Word by word. `tie` settles two as near: a station's name of as many words, then word by word,
    // then a station's name that puts words together, or drops one.
    final out = _combine(_choices(v, typed), 0);
    // A whole station name, its spaces wherever they were put ("angmokio", "dhobi gaut mrt").
    final kind = _kind.firstMatch(q);
    final name = _letters(kind != null ? q.substring(0, kind.start) : q).replaceAll(RegExp(r'[\s-]+'), '');
    if (_lettersOnly.hasMatch(name)) {
      final after = kind == null ? '' : ' ${kind[1]!.replaceFirstMapped(RegExp('mrt|lrt', caseSensitive: false), (m) => m[0]!.toUpperCase())}';
      final afterWords = kind == null ? 0 : kind[1]!.split(' ').length;
      for (final n in _nearest(v.names, name, kind == null)) {
        out.add((text: '${n.text}$after', cost: n.cost, tie: n.text.split(_spaces).length + afterWords == typed.length ? 0 : 2));
      }
    }
    // Two words that are one ("wood lands"), and one that's two ("bedokint").
    for (final (i, t) in typed.indexed) {
      final key = _letters(t);
      final joined = i + 1 < typed.length ? v.words[key + _letters(typed[i + 1])] : null;
      if (joined != null) {
        out.addAll(_combine(_choices(v, [...typed.take(i), joined.text, ...typed.skip(i + 2)]), _half));
      }
      if (!_lettersOnly.hasMatch(key) || v.words.containsKey(key)) continue;
      for (var at = 3; at <= key.length - 3; at++) {
        final a = v.words[key.substring(0, at)];
        final b = v.words[key.substring(at)];
        if (a != null && b != null) {
          out.addAll(_combine(_choices(v, [...typed.take(i), a.text, b.text, ...typed.skip(i + 1)]), _half));
        }
      }
    }
    final seen = {q.toLowerCase()};
    return _sorted(out, (a, b) => a.cost != b.cost ? a.cost.compareTo(b.cost) : a.tie - b.tie)
        .map((o) => o.text)
        .where((t) => seen.add(t.toLowerCase()))
        .take(_tries)
        .toList();
  }

  /// The likeliest that [finds] says something is found for, or ''.
  static String fix(String query, SpellingWords v, bool Function(String text) finds) =>
      likely(query, v).where(finds).firstOrNull ?? '';

  static String guess(String query, SpellingWords v) => likely(query, v).firstOrNull ?? '';
}
