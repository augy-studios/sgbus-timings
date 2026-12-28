// Settings (the site's settings window): its groups, each a screen of its own, as the site has
// them. You (language, name, birthday, confetti, places, calendar); Pages and Edge Tray (custom
// home, the tray's side and buttons, favourites first or last, bus times); Trips and alerts (the
// Get Off Alert and its sound, shaking, screenshots, picture-in-picture, new versions of the
// app, reminders); Navigate (restricted areas, immigration time, cycling, shuttle buses); Help
// and extras (tours, the terminal, uwuCoins); Achievements; and Sync. Every setting is kept under
// the site's own key, or the app's own for what only the app has (screenshots).
import '../../widgets/fireworks.dart';
import '../../widgets/season_icon.dart';
import 'dart:async';

import 'package:material_ui/material_ui.dart';

import '../../app/edge_tray.dart';
import '../../app/nav.dart';
import '../alerts/alerts.dart';
import '../nav/ways.dart';
import '../trips/live_updates.dart';
import '../trips/trip.dart';
import '../../app/pages.dart';
import '../../data/favs.dart';
import '../../data/network.dart';
import '../../data/store.dart';
import '../../desktop/adaptive.dart';
import '../../i18n/i18n.dart';
import '../../native/native_bridge.dart';
import '../../desktop/desk_theme.dart';
import '../../theme/theme.dart';
import '../../widgets/common.dart';
import 'settings_find.dart';
import '../misc/magic_cup.dart';

class SettingsScreen extends StatefulWidget {
  const SettingsScreen({super.key});

  static void open([String? group, String? setting]) {
    if (group == null) {
      AppNav.push(const SettingsScreen(), name: 'settings');
    } else {
      AppNav.push(SettingsGroup(group: group, setting: setting), name: 'settings/$group');
    }
  }

  @override
  State<SettingsScreen> createState() => _SettingsScreenState();
}

class _SettingsScreenState extends State<SettingsScreen> {
  String _typed = '';

  String _groupName(String id) => switch (id) {
        'theme' => tr('theme.title', 'Theme'),
        'you' => tr('settings.you', 'You'),
        'pages' => tr('settings.pages_and_edge_tray', 'Pages and Edge Tray'),
        'trips' => tr('settings.trips_and_alerts', 'Trips and alerts'),
        'navigate' => tr('settings.navigate', 'Navigate'),
        'help' => tr('settings.help_and_extras', 'Help and extras'),
        'achievements' => tr('settings.achievements', 'Achievements'),
        _ => tr('settings.sync', 'Sync'),
      };

  void _openFound(FoundSetting s) {
    switch (s.group) {
      case 'theme':
        AppNav.open('theme');
      case 'achievements':
        AppNav.open('achievements');
      case 'sync':
        AppNav.open('sync');
      default:
        SettingsScreen.open(s.group, s.label());
    }
  }

  @override
  Widget build(BuildContext context) {
    final found = SettingsFind.find(_typed, _groupName);
    final groups = [
      ('you', Icons.person_outline, tr('settings.you', 'You'), tr('settings.name_birthday_confetti_places_calendar', 'Language · Name · Birthday · Confetti · Snow · Places · Calendar')),
      ('pages', Icons.view_sidebar_outlined, tr('settings.pages_and_edge_tray', 'Pages and Edge Tray'),
          tr('settings.custom_home_edge_tray_side', 'Custom home · Edge Tray side · Edge Tray buttons · Favourites first or last')),
      ('trips', Icons.notifications_outlined, tr('settings.trips_and_alerts', 'Trips and alerts'), tr('settings.get_off_alert', 'Get Off Alert')),
      ('navigate', Icons.directions, tr('settings.navigate', 'Navigate'),
          tr('settings.restricted_areas_immigration_time_cycling_shuttles', 'Restricted areas · Immigration time · Cycling · Shuttle buses')),
      ('help', Icons.help_outline, tr('settings.help_and_extras', 'Help and extras'), tr('settings.show_me_around_sgbus_terminal_coins', 'Show me around · sgbus terminal · uwuCoins')),
      ('achievements', Icons.emoji_events_outlined, tr('settings.achievements', 'Achievements'), tr('settings.feats_and_eggs', 'Feats · Easter eggs')),
      ('sync', Icons.sync, tr('settings.sync', 'Sync'), tr('settings.with_another_device_or_the', 'With another device or the Telegram bot')),
    ];
    return SgScaffold(
      title: tr('settings.settings', 'Settings'),
      body: ListView(padding: const EdgeInsets.fromLTRB(12, 0, 12, 24), children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(4, 4, 4, 8),
          child: TextField(
            onChanged: (v) => setState(() => _typed = v),
            decoration: InputDecoration(prefixIcon: const Icon(Icons.search), hintText: tr('settings.find_a_setting', 'Find a setting')),
          ),
        ),
        if (_typed.trim().isNotEmpty) ...[
          for (final s in found)
            ListTile(title: Text(s.label()), subtitle: Text(_groupName(s.group)), trailing: const Icon(Icons.chevron_right), onTap: () => _openFound(s)),
          if (found.isEmpty) EmptyNote(tr('settings.findNone', 'No setting by that name. Try a word such as tray, alert or sync.')),
        ] else ...[
        ListTile(
          leading: const Icon(Icons.palette_outlined),
          title: Text(tr('theme.title', 'Theme')),
          subtitle: Text(AppLook.I.desk != null
              ? DeskTheme.styleName(AppLook.I.desk!)
              : AppLook.I.materialYou
                  ? tr('theme.materialYou', 'Material You')
                  : tr('theme.usualLook', 'UwU Apps theme')),
          onTap: () => AppNav.open('theme'),
        ),
        for (final g in groups)
          ListTile(
            leading: Icon(g.$2),
            title: Text(g.$3),
            subtitle: Text(g.$4),
            onTap: () {
              if (g.$1 == 'achievements') {
                AppNav.open('achievements');
              } else if (g.$1 == 'sync') {
                AppNav.open('sync');
              } else {
                SettingsScreen.open(g.$1);
              }
            },
          ),
        ],
      ]),
    );
  }
}

/// One of a setting's choices, as the site's mode-toggle buttons.
class Choice<T> extends StatelessWidget {
  const Choice({super.key, required this.label, required this.value, required this.options, required this.onChanged, this.note});
  final String label;
  final T value;
  final List<(T, String)> options;
  final void Function(T) onChanged;
  final String? note;

  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 10),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(label, style: Theme.of(context).textTheme.titleSmall),
          const SizedBox(height: 8),
          SizedBox(
            width: double.infinity,
            child: FitSegments<T>(options: options, selected: value, onChanged: onChanged),
          ),
          if (note != null) Padding(padding: const EdgeInsets.only(top: 6), child: Text(note!, style: TextStyle(color: context.sg.muted, fontSize: 13))),
        ]),
      );
}

class SettingsGroup extends StatefulWidget {
  const SettingsGroup({super.key, required this.group, this.setting});
  final String group;

  /// The setting found with Find a setting, by its name: scrolled to.
  final String? setting;

  @override
  State<SettingsGroup> createState() => _SettingsGroupState();
}

class _SettingsGroupState extends State<SettingsGroup> {
  late final _name = TextEditingController(text: Store.I.get('sgbus_name') ?? '');
  late final _prefBuses = TextEditingController(text: NavWays.preferred.join(', '));
  // Preferred buses and the fare type taken from another device by sync, shown while Settings is
  // open; what's being typed is left be when it says the same.
  late final StreamSubscription<String> _prefBusesSub = Store.I.changes.where((k) => k == NavWays.prefKey || k == NavWays.fareKey).listen((k) {
    if (k == NavWays.fareKey) {
      if (mounted) setState(() {});
    } else if (NavWays.parseBuses(_prefBuses.text).join(' ') != NavWays.preferred.join(' ')) {
      _prefBuses.text = NavWays.preferred.join(', ');
    }
  });

  // "New versions of the app", null where the app has no such switch; asked of the phone's updater.
  bool? _releases;
  String? _releasesProblem;

  @override
  void dispose() {
    _prefBusesSub.cancel();
    _name.dispose();
    _prefBuses.dispose();
    super.dispose();
  }

  @override
  void initState() {
    super.initState();
    _prefBusesSub;
    if (widget.group == 'trips') {
      Alerts.releases().then((on) {
        if (mounted && on != null) setState(() => _releases = on);
      });
    }
    if (widget.setting != null) WidgetsBinding.instance.addPostFrameCallback((_) => _showSetting());
  }

  // Scrolls to the words that name the setting found, wherever in the group they are.
  void _showSetting() {
    if (!mounted) return;
    BuildContext? at;
    void look(Element e) {
      if (at != null) return;
      final w = e.widget;
      final words = w is Text ? w.data : (w is InputDecorator ? w.decoration.labelText : null);
      if (words == widget.setting) {
        at = e;
        return;
      }
      e.visitChildren(look);
    }

    context.visitChildElements(look);
    final found = at;
    if (found != null) Scrollable.ensureVisible(found, alignment: 0.1, duration: const Duration(milliseconds: 250));
  }

  void _set(String key, String? v) => setState(() => Store.I.put(key, v));

  // In the site's order, each with its flag: the United Kingdom for English, China for Chinese,
  // Malaysia for Malay and India for Tamil.
  static final _listed = [
    (I18n.langs.firstWhere((l) => l.code == 'en'), 'gb'),
    (I18n.langs.firstWhere((l) => l.code == 'zh-SG'), 'cn'),
    (I18n.langs.firstWhere((l) => l.code == 'ms'), 'my'),
    (I18n.langs.firstWhere((l) => l.code == 'ta'), 'in'),
  ];

  static Widget _flag(String code) => ClipRRect(
        borderRadius: BorderRadius.circular(4),
        child: Image.asset('assets/images/flags/$code.png', width: 32, height: 24, fit: BoxFit.cover, excludeFromSemantics: true),
      );
  String _onOff(String key, {String off = 'off'}) => Store.I.get(key) == off ? 'off' : 'on';

  List<(String, String)> get _onOffOptions => [('on', tr('settings.on', 'On')), ('off', tr('settings.off', 'Off'))];

  /// Settings, You, Language: the four languages in a sheet (a dialog on the desktop), and a way to
  /// say a translation reads wrong. The app changes language behind the magic cup.
  Future<void> _pickLanguage() async {
    // As tall as it needs, and scrolling past that: on a phone on its side, four languages don't fit.
    final pick = await AppSheet.show<String>(
      context: context,
      isScrollControlled: true,
      builder: (ctx) => SafeArea(
        child: SingleChildScrollView(child: Column(mainAxisSize: MainAxisSize.min, children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 4, 16, 8),
            child: Align(alignment: Alignment.centerLeft, child: Text(tr('lang.title', 'Choose a language'), style: Theme.of(ctx).textTheme.titleMedium)),
          ),
          for (final l in _listed)
            ListTile(
              leading: _flag(l.$2),
              title: Text(l.$1.name),
              trailing: I18n.I.lang == l.$1.code ? const Icon(Icons.check) : null,
              onTap: () => Navigator.pop(ctx, l.$1.code),
            ),
          // Not English: a way to say a translation reads wrong, as an email to Augy.
          if (I18n.I.lang != 'en')
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 4, 16, 8),
              child: Row(children: [
                Flexible(child: Text(tr('lang.feedback.ask', 'Think a translation looks wrong?'), style: TextStyle(color: context.sg.muted, fontSize: 13))),
                TextButton(
                  onPressed: () => Native.call('SgBus', 'openLink', {
                    'url': 'mailto:augy@augystudios.com?subject=${Uri.encodeComponent('SG Bus Timings translation (${I18n.I.current.name})')}',
                  }).catchError((_) => null),
                  child: Text(tr('lang.feedback.tell', 'Tell us.')),
                ),
              ]),
            ),
        ])),
      ),
    );
    if (pick == null) return;
    // Behind the magic cup, which takes under a second.
    await MagicCup.run(name: [for (final l in I18n.langs) if (l.code == pick) l.name].firstOrNull, change: () => I18n.I.use(pick));
    if (!mounted) return;
    // The app's own language follows (Android's per-app languages, SgBusPlugin.setLanguage).
    if (Native.has('applang')) Native.call('SgBus', 'setLanguage', {'lang': pick}).catchError((_) => null);
    setState(() {});
  }

  List<Widget> _you() {
    final birthday = Store.I.get('sgbus_birthday') ?? '';
    return [
      ListTile(
        contentPadding: EdgeInsets.zero,
        title: Text(tr('settings.language', 'Language')),
        subtitle: Text(I18n.I.current.name),
        leading: _flag(_listed.firstWhere((l) => l.$1.code == I18n.I.lang, orElse: () => _listed.first).$2),
        trailing: const Icon(Icons.chevron_right),
        onTap: _pickLanguage,
      ),
      const SizedBox(height: 8),
      TextField(
        controller: _name,
        decoration: InputDecoration(labelText: tr('settings.your_name_for_the_greeting', 'Your name, for the greeting')),
        onChanged: (v) => Store.I.put('sgbus_name', v.trim().isEmpty ? null : v.trim()),
      ),
      const SizedBox(height: 12),
      Row(children: [
        Expanded(
          child: Text(tr('settings.birthday', 'Birthday'), style: Theme.of(context).textTheme.titleSmall),
        ),
        if (birthday.isNotEmpty) TextButton(onPressed: () => _set('sgbus_birthday', null), child: Text(tr('settings.clear', 'Clear'))),
      ]),
      const SizedBox(height: 4),
      FilledButton.tonalIcon(
        onPressed: () async {
          final now = DateTime.now();
          final initial = DateTime.tryParse(birthday) ?? DateTime(now.year - 20, now.month, now.day);
          final d = await showDatePicker(context: context, initialDate: initial, firstDate: DateTime(now.year - 130), lastDate: now);
          if (d != null) {
            _set('sgbus_birthday', '${d.year}-${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')}');
          }
        },
        icon: const Icon(Icons.cake_outlined),
        label: Text(birthday.isEmpty ? tr('settings.birthday_pick', 'Choose your birthday') : birthday),
      ),
      const SizedBox(height: 6),
      Text(tr('settings.on_your_birthday_the_greeting', "On your birthday, the greeting wishes you a happy one, with your age if the year's set."),
          style: TextStyle(color: context.sg.muted, fontSize: 13)),
      Choice(
        label: tr('settings.birthday_confetti', 'Birthday confetti'),
        value: _onOff('sgbus_confetti'),
        options: _onOffOptions,
        onChanged: (v) => _set('sgbus_confetti', v == 'on' ? null : 'off'),
        note: tr('settings.confetti_each_time_you_open', 'Confetti each time you open the app on your birthday.'),
      ),
      Choice(
        label: tr('settings.snow', 'Snow'),
        value: _onOff('sgbus_snow'),
        options: _onOffOptions,
        onChanged: (v) => _set('sgbus_snow', v == 'on' ? null : 'off'),
        note: tr('settings.snow_note', "Snowflakes fall over the app from 1 December to New Year's Day."),
      ),
      Choice(
        label: tr('settings.christmas', 'Christmas'),
        value: _onOff('sgbus_christmas'),
        options: _onOffOptions,
        onChanged: (v) => _set('sgbus_christmas', v == 'on' ? null : 'off'),
        note: tr('settings.christmas_note', 'A Christmas icon and greeting on 24 and 25 December.'),
      ),
      Choice(
        label: tr('settings.fireworks', 'New Year fireworks'),
        value: _onOff('sgbus_fireworks'),
        options: _onOffOptions,
        onChanged: (v) => _set('sgbus_fireworks', v == 'on' ? null : 'off'),
        note: tr('settings.fireworks_note', "Fireworks each time you open the app on New Year's Day."),
      ),
      // Lunar New Year's own switch, only in English and Chinese, where it plays.
      if (Fireworks.langOk())
        Choice(
          label: tr('settings.fireworks_lny', 'Lunar New Year fireworks'),
          value: _onOff('sgbus_fireworks_lny'),
          options: _onOffOptions,
          onChanged: (v) => _set('sgbus_fireworks_lny', v == 'on' ? null : 'off'),
          note: tr('settings.fireworks_lny_note', 'Red and gold fireworks each time you open the app on the first two days of Lunar New Year.'),
        ),
      Choice(
        label: tr('settings.fireworks_ndp', 'National Day fireworks'),
        value: _onOff('sgbus_fireworks_ndp'),
        options: _onOffOptions,
        onChanged: (v) => _set('sgbus_fireworks_ndp', v == 'on' ? null : 'off'),
        note: tr('settings.fireworks_ndp_note', 'Red and white fireworks each time you open the app on National Day, 9 August.'),
      ),
      // Diwali's own switch, only in English and Tamil, where it plays.
      if (Fireworks.diwaliLangOk())
        Choice(
          label: tr('settings.fireworks_diwali', 'Diwali fireworks'),
          value: _onOff('sgbus_fireworks_diwali'),
          options: _onOffOptions,
          onChanged: (v) => _set('sgbus_fireworks_diwali', v == 'on' ? null : 'off'),
          note: tr('settings.fireworks_diwali_note', 'Gold and saffron fireworks each time you open the app on Deepavali and its eve.'),
        ),
      // The app's own icon, kept on this device (never synced).
      Choice(
        label: tr('settings.season_icon', 'Seasonal app icon'),
        value: _onOff(SeasonIcon.settingKey),
        options: _onOffOptions,
        onChanged: (v) => _set(SeasonIcon.settingKey, v == 'on' ? null : 'off'),
        note: tr('settings.season_icon_note', "The app's icon wears snowflakes while it snows, and fireworks on a fireworks day.") +
            (Native.has('seasonicon') ? ' ${tr('settings.season_icon_android', 'The first time it changes, some phones move the icon on the home screen.')}' : ''),
      ),
      ListTile(
        contentPadding: EdgeInsets.zero,
        title: Text(tr('settings.home_work_and_your_places', 'Home, Work and your places')),
        trailing: TextButton(onPressed: () => AppNav.showPage('places'), child: Text(tr('settings.open_places', 'Open Places'))),
      ),
      ListTile(
        contentPadding: EdgeInsets.zero,
        title: Text(tr('settings.calendar', 'Calendar')),
        subtitle: Text(tr('settings.your_events_with_a_location', "Your events with a location show under Calendar in Navigate's From, To and Add a stop.")),
        trailing: TextButton(onPressed: () => AppNav.open('calendarSettings'), child: Text(tr('settings.calendar_settings', 'Calendar settings'))),
      ),
    ];
  }

  /// Settings, Pages and Edge Tray: Custom home, the tray's side and buttons, where favourites
  /// pin, and bus times as minutes or the clock.
  List<Widget> _pages() {
    final labels = {
      'glance': tr('settings.glance', 'Glance'),
      'timings': tr('settings.bus_timings', 'Bus timings'),
      'favs': tr('settings.favourites', 'Favourites'),
      'nav': tr('settings.navigate', 'Navigate'),
      'alerts': tr('settings.service_alerts', 'Service alerts'),
      'trips': tr('settings.your_trips', 'Your trips'),
      'places': tr('settings.places', 'Places'),
    };
    final names = {
      'explorer': tr('settings.explorer', 'Explorer'),
      'simplygo': tr('settings.simplygo', 'SimplyGo'),
      'telegram': tr('settings.telegram_bot', 'Telegram bot'),
      'coffee': tr('settings.buy_augy_a_coffee', 'Buy Augy a Coffee'),
      'guide': tr('settings.guide', 'Guide'),
      'coins': tr('settings.coins', 'uwuCoins'),
      'nearstops': tr('settings.timings_near_a_stop', 'Timings near a stop'),
      'routines': tr('settings.routines', 'Routines'),
      'card': tr('settings.card_value', 'Card value'),
      'receive': tr('settings.receive_nearby', 'Receive nearby'),
      // Only the app has it: Simple's first run used to leave it off with no way back on.
      'update': tr('tray.appUpdate', 'Check for app updates'),
    };
    // On the desktop, not SimplyGo nor the phone's own extras: they never show there.
    final extras = {for (final e in names.entries) if (EdgeTray.offered(e.key)) e.key: e.value};
    final hidden = EdgeTray.hidden();
    return [
      Text(tr('settings.custom_home', 'Custom home'), style: Theme.of(context).textTheme.titleSmall),
      const SizedBox(height: 6),
      Wrap(spacing: 8, runSpacing: 8, children: [
        for (final id in Pages.ids)
          if (Pages.shows(id)) Pill(label: labels[id]!, on: Pages.home() == id, onTap: () => _set(Pages.homeKey, id)),
      ]),
      const SizedBox(height: 6),
      Text(
          tr('settings.the_page_the_app_opens',
              'The page the app opens on, first in the Edge Tray. Each of these is a page of its own: tap its button at the top of the tray to switch to it. A link to a stop, a bus or a journey still opens that. Pages turned off in Edge Tray buttons, below, aren’t here.'),
          style: TextStyle(color: context.sg.muted, fontSize: 13)),
      Choice(
        label: tr('settings.edge_tray_side', 'Edge Tray side'),
        value: EdgeTray.left() ? 'left' : 'right',
        options: [('left', tr('settings.left', 'Left')), ('right', tr('settings.right', 'Right'))],
        onChanged: (v) => _set(EdgeTray.sideKey, v == 'left' ? 'left' : null),
        note: tr('settings.the_edge_tray_is_the', 'The Edge Tray is the column of buttons at the top of the screen. Its arrow tucks it away at the edge.'),
      ),
      Text(tr('settings.edge_tray_buttons', 'Edge Tray buttons'), style: Theme.of(context).textTheme.titleSmall),
      const SizedBox(height: 6),
      Wrap(spacing: 8, runSpacing: 8, children: [
        for (final id in Pages.canHide) Pill(label: labels[id]!, on: Pages.shows(id), onTap: () => setState(() => Pages.setOn(id, !Pages.shows(id)))),
        for (final e in extras.entries) Pill(label: e.value, on: !hidden.contains(e.key), onTap: () => setState(() => EdgeTray.setExtra(e.key, hidden.contains(e.key)))),
      ]),
      const SizedBox(height: 6),
      Text(
          tr('settings.turn_off_the_buttons_you',
              'Turn off the buttons you don’t use, for a tidier tray. Glance, Service alerts and Your trips are pages: off, each leaves the tray and Custom home too, and if it was home, the app opens on Bus timings. The trips you take are still kept with Your trips off. The guide is also at guide.sgbus.uwuapps.org.'),
          style: TextStyle(color: context.sg.muted, fontSize: 13)),
      Choice(
        label: tr('settings.pin_favourite_stops_in_lists', 'Pin favourite stops in lists'),
        value: Favs.I.pin('stop'),
        options: [('top', tr('settings.top', 'Top')), ('bottom', tr('settings.bottom', 'Bottom'))],
        onChanged: (v) => setState(() => Favs.I.setPin('stop', v)),
      ),
      Choice(
        label: tr('settings.pin_favourite_buses_in_timings', 'Pin favourite buses in timings'),
        value: Favs.I.pin('bus'),
        options: [('top', tr('settings.top', 'Top')), ('bottom', tr('settings.bottom', 'Bottom'))],
        onChanged: (v) => setState(() => Favs.I.setPin('bus', v)),
      ),
      Choice(
        label: tr('settings.bus_times', 'Bus times'),
        value: Store.I.get('sgbus_times') == 'clock' ? 'clock' : 'mins',
        options: [('mins', tr('settings.minutes_and_seconds', 'Minutes and seconds')), ('clock', tr('settings.clock_time', 'Clock time'))],
        onChanged: (v) => _set('sgbus_times', v == 'clock' ? 'clock' : null),
        note: tr('settings.bus_times_note', 'How long till each bus comes, such as 3 mins 20s, or the time it comes, such as 14:32. Every bus timing in the app follows it.'),
      ),
    ];
  }

  List<Widget> _trips() => [
        // Android 16's Live Updates for the trip's notification (live_updates.dart): on or off,
        // and the way to its setting.
        if (Native.has('trip'))
          FutureBuilder<bool?>(
            future: LiveUpdates.allowed(),
            builder: (context, snap) => snap.data == null
                ? const SizedBox.shrink()
                : ListTile(
                    contentPadding: EdgeInsets.zero,
                    title: Text(tr('liveUpdates.setting', 'Live Updates')),
                    subtitle: Text(snap.data!
                        ? tr('liveUpdates.on', 'On: your trip stays at the top of your notifications and on the lock screen.')
                        : tr('liveUpdates.off', 'Off: turn it on in App info, then Notifications, then Live Updates.')),
                    trailing: TextButton(onPressed: LiveUpdates.open, child: Text(tr('liveUpdates.open', 'Open settings'))),
                  ),
          ),
        Choice(
          label: tr('settings.get_off_alert_on_a', 'Get Off Alert on a trip'),
          value: _onOff('sgbus.getOffAlert'),
          options: _onOffOptions,
          onChanged: (v) => _set('sgbus.getOffAlert', v == 'on' ? null : 'off'),
          note: '${tr('settings.get_off_note_app', 'Two stops before you get off or change, the phone buzzes "OFF" in Morse code, beeps and shows a notification, even with the screen off.')} '
              '${tr('settings.lastCallNote', 'A stop before, it buzzes "NOW": ring the bell on a bus, or get off at the next station. As the trip ends, it buzzes "END".')}',
        ),
        if (Native.has('earphones'))
          Choice(
            label: tr('settings.get_off_alerts_sound', "Get Off Alert's sound"),
            value: const ['true', 'on'].contains(Store.I.get('sgbus_getoff_earphones')) ? 'ear' : 'loud',
            options: [('loud', tr('settings.out_loud', 'Out loud')), ('ear', tr('settings.earphones_only', 'Earphones only'))],
            onChanged: (v) => _set('sgbus_getoff_earphones', v == 'ear' ? 'true' : 'false'),
            note: tr('settings.earphones_only_with_earphones_in',
                'Earphones only: with earphones in, the beeps play just in them; without, the phone only buzzes. Never out loud on a quiet bus.'),
          ),
        // Spoken stops: Android says them in earphones only (StopSpeaker.java, trip.dart).
        if (Native.has('trip'))
          Choice(
            label: tr('settings.spoken_stops', 'Spoken stops'),
            value: Trip.speaking ? 'on' : 'off',
            options: _onOffOptions,
            onChanged: (v) {
              _set(Trip.speakKey, v == 'on' ? 'true' : 'false');
              if (v == 'on') Trip.sampleSpeech(context);
            },
            note: tr('settings.spoken_stops_note_app',
                "On a trip, each stop is said as it comes, and the Get Off Alert too, in the phone's voice. In earphones or hearing aids only: never out loud."),
          ),
        // Shake to refresh needs a phone's accelerometer: a computer has none (extras.dart's
        // Shake.start does nothing there), so the switch isn't offered on the desktop.
        if (!Native.has('desktop'))
          Choice(
            label: tr('settings.shake_to_refresh', 'Shake to refresh'),
            value: _onOff('sgbus_shake'),
            options: _onOffOptions,
            onChanged: (v) => _set('sgbus_shake', v),
            note: tr('settings.give_the_phone_a_firm', 'Give the phone a firm shake to refresh the timings on screen.'),
          ),
        if (!Native.has('desktop'))
          Choice(
            label: tr('settings.shake_to_report_a_bug', 'Shake to report a bug'),
            value: _onOff('sgbus_shake_bug'),
            options: _onOffOptions,
            onChanged: (v) => _set('sgbus_shake_bug', v),
            note: tr('settings.shake_bug_note', 'Shake the phone hard for a moment, anywhere, to report a bug. It asks first.'),
          ),
        // Android 14 and later say when a screenshot's taken (misc/screenshot_ask.dart).
        if (Native.has('screenshot'))
          Choice(
            label: tr('settings.screenshot_ask', 'When you take a screenshot'),
            value: _onOff('sgbus_screenshot_ask'),
            options: _onOffOptions,
            onChanged: (v) => _set('sgbus_screenshot_ask', v == 'on' ? null : 'off'),
            note: tr('settings.screenshot_ask_note', 'Offers to share the page, with a picture of it and its link, or to report a bug with the picture.'),
          ),
        if (Native.has('pip'))
          Choice(
            label: tr('settings.pictureinpicture', 'Picture-in-picture'),
            value: _onOff('sgbus_pip'),
            options: _onOffOptions,
            onChanged: (v) => _set('sgbus_pip', v == 'on' ? null : 'off'),
            note: tr('settings.on_a_trip_or_with',
                'On a trip or with the live map open, leaving the app shrinks it into a small window over your other apps. Off, it goes to the background like any other app, and the Get Off Alert still comes as a notification.'),
          ),
        // New versions of the app: the same switch as Service alerts' (Alerts.releases and
        // setReleases), kept by the phone's updater or the desktop's own.
        if (_releases != null)
          Choice(
            label: tr('html.new_versions_of_the_app', 'New versions of the app'),
            value: _releases! ? 'on' : 'off',
            options: _onOffOptions,
            onChanged: _setReleases,
            note: _releasesProblem ?? _releasesNote(),
          ),
        ?RemindersSettings.build?.call(context),
      ];

  String _releasesNote() {
    final desktop = Native.has('desktop');
    if (!_releases!) {
      return desktop
          ? tr('appUpdate.desktopOff', "Off. The tray's menu still says when a new version is out.")
          : tr('appUpdate.appOff', 'Off. While the app is open, the bar at the top still says when a new version is out.');
    }
    if (playBuild) return tr('alerts.releasesPlay', 'Once Google Play has it for your phone. It checks once a day.');
    return desktop
        ? tr('appUpdate.desktopOn', "A notification says when a new version is out. The app looks every hour while it's running, open or in the tray.")
        : tr('appUpdate.appOn', "You'll get a notification the moment a new version is out, even with the app closed. Tap it to update.");
  }

  Future<void> _setReleases(String v) async {
    try {
      final now = await Alerts.setReleases(v == 'on');
      if (!mounted) return;
      setState(() {
        _releasesProblem = now == null ? Alerts.deniedText() : null;
        if (now != null) _releases = now;
      });
    } on NativeError catch (e) {
      if (mounted) setState(() => _releasesProblem = e.message);
    }
  }

  List<Widget> _navigate() => [
        Choice(
          label: tr('settings.restricted_areas', 'Restricted areas'),
          value: Store.I.get('sgbus_restricted') == 'on' ? 'pass' : 'out',
          options: [('out', tr('settings.keep_out', 'Keep out')), ('pass', tr('settings.i_have_a_pass', 'I have a pass'))],
          onChanged: (v) {
            _set('sgbus_restricted', v == 'pass' ? 'on' : null);
            BusNet.setOpenAccess(v == 'pass');
          },
          note: tr('settings.for_people_who_work_there',
              "For people who work there: with a pass, Navigate can get on and off inside Changi Airport's cargo area and at MINDEF's stops, which it otherwise keeps away from."),
        ),
        Choice(
          label: tr('settings.immigration_time', 'Immigration time'),
          value: ['15', '30', '45', '60'].contains(Store.I.get('sgbus_customs')) ? Store.I.get('sgbus_customs')! : 'auto',
          options: [
            ('auto', tr('settings.by_the_time', 'By the time')),
            ('15', tr('settings.15_min', '15 min')),
            ('30', tr('settings.30_min', '30 min')),
            ('45', tr('settings.45_min', '45 min')),
            ('60', tr('settings.1_hr', '1 hr')),
          ],
          onChanged: (v) => _set('sgbus_customs', v == 'auto' ? null : v),
          note: tr('settings.journeys_across_the_causeway_count',
              "Journeys across the Causeway count this for getting off, clearing both checkpoints and getting on again. By the time: about 15 min when it's quiet, up to an hour at the rush (weekday mornings into Singapore, evenings and Friday nights out to JB, Sunday nights back)."),
        ),
        Choice(
          label: tr('settings.cycling', 'Cycling'),
          value: Store.I.get('sgbus_bike') == 'on' ? 'bike' : 'none',
          options: [('none', tr('settings.no_bike', 'No bike')), ('bike', tr('settings.i_have_a_bike', 'I have a bike'))],
          onChanged: (v) => _set('sgbus_bike', v == 'bike' ? 'on' : null),
          note: tr('settings.with_a_bike_navigate_also', 'With a bike, Navigate also says how long cycling there takes, and a trip tells you when cycling the rest of the way is quicker.'),
        ),
        Choice(
          label: tr('settings.shuttle_buses', 'Shuttle buses'),
          value: Store.I.get('sgbus_shuttles') == 'paid' ? 'paid' : 'free',
          options: [('free', tr('settings.shuttles_free', 'Free only')), ('paid', tr('settings.shuttles_paid', 'Free and paid'))],
          onChanged: (v) => _set('sgbus_shuttles', v == 'paid' ? 'paid' : null),
          note: tr('settings.shuttles_note',
              "Shuttle buses, such as NUS's and NTU's, IKEA's and Changi Airport's, in Navigate and on Explorer's map. Paid ones, such as Mandai's and the TS1 to Johor Bahru, only with Free and paid. A hotel's shuttle is only used to or from that hotel."),
        ),
        // Navigate's fares (ways.dart): the card fare of this type, by distance.
        Choice(
          label: tr('settings.fare_type', 'Fare type'),
          value: NavWays.fareType,
          options: [
            ('adult', tr('fare.adult', 'Adult')),
            ('student', tr('fare.student', 'Student')),
            ('senior', tr('fare.seniorShort', 'Senior or PwD')),
            ('workfare', tr('fare.workfare', 'Workfare')),
          ],
          onChanged: (v) => setState(() => NavWays.fareType = v),
          note: tr('settings.fare_note', "Navigate shows what each way should cost by card, from the distance ridden, for this fare type. It's an estimate: your card's own fare can differ a little."),
        ),
        // Buses you'd rather take, going anywhere: marked Your bus and first in Best.
        const SizedBox(height: 8),
        TextField(
          controller: _prefBuses,
          textCapitalization: TextCapitalization.characters,
          decoration: InputDecoration(labelText: tr('settings.preferred_buses', 'Preferred buses'), hintText: '228, 69'),
          onChanged: (v) => NavWays.preferred = NavWays.parseBuses(v),
        ),
        Padding(
          padding: const EdgeInsets.only(top: 4, bottom: 8),
          child: Text(
            tr('settings.preferred_note',
                "Bus numbers, with commas between. A way that rides one is marked Your bus and comes first when Navigate sorts by Best. For buses you'd rather take only to one place, such as home, add them to that place in Places."),
            style: TextStyle(color: context.sg.muted, fontSize: 13),
          ),
        ),
      ];

  List<Widget> _help() => [
        ListTile(
          contentPadding: EdgeInsets.zero,
          title: Text(tr('settings.show_me_around', 'Show me around')),
          subtitle: Text(tr('settings.each_page_shows_you_around', 'Each page shows you around the first time you open it. Pick one to see its tour again.')),
          onTap: () => AppNav.open('tours'),
        ),
        ListTile(
          contentPadding: EdgeInsets.zero,
          title: Text(tr('setup.again', 'Set up the app again')),
          subtitle: Text(tr('setup.againNote', 'Language, theme, how much of the app, permissions, Home and Work, and you, one step at a time.')),
          onTap: () => AppNav.open('setup'),
        ),
        ListTile(
          contentPadding: EdgeInsets.zero,
          title: Text(tr('settings.sgbus_terminal', 'sgbus terminal')),
          trailing: TextButton(onPressed: () => AppNav.open('terminal'), child: Text(tr('settings.open_the_sgbus_terminal', 'Open the sgbus terminal'))),
        ),
        ListTile(
          contentPadding: EdgeInsets.zero,
          title: Text(tr('settings.coins', 'uwuCoins')),
          trailing: const Icon(Icons.chevron_right),
          onTap: () => AppNav.open('coins'),
        ),
        ListTile(
          contentPadding: EdgeInsets.zero,
          title: Text(tr('settings.games', 'Mini games')),
          subtitle: Text(tr('games.note', 'Eleven short games. Every round pays uwuCoins.')),
          trailing: const Icon(Icons.chevron_right),
          onTap: () => AppNav.open('games'),
        ),
        ListTile(
          contentPadding: EdgeInsets.zero,
          title: Text(tr('settings.guide', 'Guide')),
          subtitle: const Text('guide.sgbus.uwuapps.org'),
          onTap: () => Native.call('SgBus', 'openLink', {'url': EdgeTray.guideUrl}).catchError((_) => null),
        ),
        ?BugReportEntry.build?.call(context),
        // Android only (SgBusPlugin.playStore): the app's page in the Play Store. On the Play copy,
        // to rate it; on GitHub's, to get it there. Never Play's in-app review card, which Play's
        // guidelines keep off buttons (data/review_ask.dart asks for it after trips instead).
        if (Native.has('rate'))
          ListTile(
            key: const ValueKey('settings.rate'),
            contentPadding: EdgeInsets.zero,
            leading: Icon(playBuild ? Icons.favorite_outline : Icons.shop_outlined),
            title: Text(playBuild ? tr('settings.rate', 'Love SG Bus Timings?') : tr('settings.getPlay', 'Get it on Google Play')),
            subtitle: Text(playBuild
                ? tr('settings.rate_note', 'Rate it on Google Play.')
                : tr('settings.getPlay_note', 'Google Play keeps the app up to date for you. It installs over this copy, and keeps your favourites and settings.')),
            trailing: const Icon(Icons.open_in_new),
            onTap: () => Native.call('SgBus', 'playStore').catchError((_) => null),
          ),
        // The privacy policy, as Google Play links it (the site's #settingsPrivacy), drawn in the
        // app (privacy_screen.dart): Android hands the site's links back to the app.
        ListTile(
          key: const ValueKey('settings.privacy'),
          contentPadding: EdgeInsets.zero,
          leading: const Icon(Icons.lock_outline),
          title: Text(tr('settings.privacy', 'Privacy policy')),
          subtitle: Text(tr('settings.privacy_note', 'What SG Bus Timings keeps about you, where, and how to have it deleted.')),
          onTap: () => AppNav.open('privacy'),
        ),
      ];

  @override
  Widget build(BuildContext context) {
    final (title, body) = switch (widget.group) {
      'you' => (tr('settings.you', 'You'), _you()),
      'pages' => (tr('settings.pages_and_edge_tray', 'Pages and Edge Tray'), _pages()),
      'trips' => (tr('settings.trips_and_alerts', 'Trips and alerts'), _trips()),
      'navigate' => (tr('settings.navigate', 'Navigate'), _navigate()),
      _ => (tr('settings.help_and_extras', 'Help and extras'), _help()),
    };
    // All built at once, so that Find a setting can scroll to any of it.
    return SgScaffold(
      title: title,
      body: SingleChildScrollView(
        padding: const EdgeInsets.fromLTRB(16, 8, 16, 32),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: body),
      ),
    );
  }
}

/// The reminders' settings (features/reminders/), when the app has them.
class RemindersSettings {
  RemindersSettings._();
  static Widget Function(BuildContext context)? build;
}

/// Report a problem (features/misc/bug_report.dart).
class BugReportEntry {
  BugReportEntry._();
  static Widget Function(BuildContext context)? build;
}
