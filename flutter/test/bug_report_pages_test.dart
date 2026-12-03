// Report a bug's page (features/misc/misc.dart; the site's js/bug-report.js, checked by
// scripts/bug-report-test.cjs, 12): once a page's been screenshotted with Screenshot a page, the
// pages said are those screenshotted, not the one it was opened from; and a screenshot's page is
// the screen actually on show, a stop's or the map's, not only the tab under it.
import 'package:material_ui/material_ui.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sgbus_timings/app/nav.dart';
import 'package:sgbus_timings/data/store.dart';
import 'package:sgbus_timings/features/misc/misc.dart';
import 'package:sgbus_timings/theme/theme.dart';

const _jpeg = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAACAAIDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwD2iiiivPPLP//Z';

void main() {
  setUp(() {
    Store.memory({});
    BugReport.clearPictures();
    AppNav.page.value = 'glance';
  });
  tearDown(BugReport.clearPictures);

  Future<void> app(WidgetTester t) async {
    t.view.physicalSize = const Size(412, 1400);
    t.view.devicePixelRatio = 1;
    addTearDown(t.view.reset);
    await t.pumpWidget(MaterialApp(navigatorKey: AppNav.navigatorKey, theme: AppLook.I.theme(Brightness.light), home: const Scaffold(body: Text('page'))));
  }

  String said(WidgetTester t) => t.widget<Text>(find.textContaining('Sent with it')).data!;

  testWidgets('the page on show: the tab, and a screen over it by its name and address', (t) async {
    await app(t);
    expect(pageNow(), 'glance');
    AppNav.page.value = 'timings';
    AppNav.push(const Scaffold(body: Text('a stop')), name: 'stop', address: '#84009');
    await t.pumpAndSettle();
    expect(pageNow(), 'timings, stop 84009');
    AppNav.push(const Scaffold(body: Text('a bus')), name: 'bus', address: '#bus/22');
    await t.pumpAndSettle();
    expect(pageNow(), 'timings, bus 22');
    AppNav.push(const Scaffold(body: Text('Explorer')), name: 'map');
    await t.pumpAndSettle();
    expect(pageNow(), 'timings, map');
    AppNav.nav!.popUntil((r) => r.isFirst);
    await t.pumpAndSettle();
    expect(pageNow(), 'timings');
  });

  testWidgets('no screenshot: the page it was opened on', (t) async {
    await app(t);
    AppNav.push(const BugReport(), name: 'bug');
    await t.pumpAndSettle();
    expect(said(t), endsWith('· glance.'));
  });

  testWidgets('screenshots: their pages, each once, in order; one from the phone adds none', (t) async {
    await app(t);
    BugReport.addPicture(_jpeg, page: 'timings, stop 84009');
    BugReport.addPicture(_jpeg); // from the phone
    BugReport.addPicture(_jpeg, page: 'glance, map');
    BugReport.addPicture(_jpeg, page: 'timings, stop 84009');
    AppNav.page.value = 'favs';
    AppNav.push(const BugReport(), name: 'bug');
    await t.pumpAndSettle();
    expect(said(t), endsWith('· timings, stop 84009; glance, map.'));
    expect(said(t), isNot(contains('favs')), reason: 'not the page it was opened from');
  });
}
