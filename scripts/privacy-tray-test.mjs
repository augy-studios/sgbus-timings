// Checks the privacy policy page (main-site/privacy.html, at /privacy for Google Play's listing)
// and the Edge Tray's icons (3 December 2026), without a browser:
//
//   1. /privacy serves privacy.html; the page loads nothing from anywhere else, says when it was
//      last updated and who to contact, and every link within it goes somewhere on it.
//   2. Every permission the Android app asks for (AndroidManifest.xml, less those taken out) is
//      one the policy explains, so a new one fails here until the policy says what it's for.
//   2b. Every app has a way to it: the website's and apps' Settings, the terminals' sgbus privacy,
//      the bot's /privacy and /settings, and the watch.
//   3. The Edge Tray's icons, on the website and in the app, in step: Timings near a stop an
//      alarm clock, Routines a clock, Receive nearby Android's share symbol, Check for app updates
//      Receive nearby's old icon, the Telegram bot Tabler's brand-telegram, Buy Augy a Coffee
//      Lucide's coffee, the website's drawn with the same strokes the app's vendored icons are.
//
//   node scripts/privacy-tray-test.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8').replace(/\r\n/g, '\n');
let failures = 0;
function ok(name, cond, extra = '') {
  console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${extra && !cond ? ` :: ${extra}` : ''}`);
  if (!cond) failures++;
}

// ---------- 1. the page ----------
const vercel = JSON.parse(read('main-site/vercel.json'));
ok('1. /privacy serves privacy.html', vercel.rewrites.some((r) => r.source === '/privacy' && r.destination === '/privacy.html'));
const html = read('main-site/privacy.html');
ok('1. loads no script, and nothing from elsewhere but links', !/<script\b/i.test(html) && !/<link[^>]+href="https?:/i.test(html.replace(/<link rel="canonical"[^>]*>/, '')) && !/<img[^>]+src="https?:/i.test(html));
ok('1. says when it was last updated', /Last updated: \d{1,2} [A-Z][a-z]+ 20\d\d/.test(html));
ok('1. says who to contact', html.includes('mailto:augy@augystudios.com') && /Augy Studios, Singapore/.test(html));
const ids = new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
const anchors = [...html.matchAll(/href="#([^"]+)"/g)].map((m) => m[1]);
const lost = anchors.filter((a) => !ids.has(a));
ok('1. every link within the page goes somewhere on it', anchors.length > 10 && !lost.length, lost.join(', '));
ok('1. links Augy Studios\' policy, over it', html.includes('https://augystudios.com/privacy'));

// ---------- 2. every Android permission explained ----------
const manifest = read('flutter/android/app/src/main/AndroidManifest.xml');
const asked = [...new Set([...manifest.matchAll(/<uses-permission\s+android:name="([^"]+)"([^>]*)>/g)]
  .filter((m) => !/tools:node="remove"/.test(m[2])).map((m) => m[1].replace(/^.*\.permission\./, '')))];
// Each permission, and the words in the policy's table that explain it. Those Android grants
// without asking and that touch nothing of yours are in QUIET.
const EXPLAINED = {
  ACCESS_FINE_LOCATION: 'Location, including in the background', ACCESS_COARSE_LOCATION: 'Location, including in the background',
  ACCESS_BACKGROUND_LOCATION: 'Location, including in the background', FOREGROUND_SERVICE_LOCATION: 'following a trip with the screen off',
  ACTIVITY_RECOGNITION: 'Physical activity', POST_NOTIFICATIONS: 'Notifications', POST_PROMOTED_NOTIFICATIONS: 'Notifications',
  CAMERA: 'Camera', READ_CALENDAR: 'Calendar', NFC: 'NFC',
  BLUETOOTH: 'Nearby devices (Bluetooth and Wi-Fi)', BLUETOOTH_ADMIN: 'Nearby devices (Bluetooth and Wi-Fi)', BLUETOOTH_ADVERTISE: 'Nearby devices (Bluetooth and Wi-Fi)',
  BLUETOOTH_CONNECT: 'Nearby devices (Bluetooth and Wi-Fi)', BLUETOOTH_SCAN: 'Nearby devices (Bluetooth and Wi-Fi)', NEARBY_WIFI_DEVICES: 'Nearby devices (Bluetooth and Wi-Fi)',
  ACCESS_WIFI_STATE: 'Nearby devices (Bluetooth and Wi-Fi)', CHANGE_WIFI_STATE: 'Nearby devices (Bluetooth and Wi-Fi)',
  USE_EXACT_ALARM: 'Alarms and reminders, run at start-up', SCHEDULE_EXACT_ALARM: 'Alarms and reminders, run at start-up', RECEIVE_BOOT_COMPLETED: 'Alarms and reminders, run at start-up',
  INTERNET: 'Internet and network state', ACCESS_NETWORK_STATE: 'Internet and network state',
  REQUEST_INSTALL_PACKAGES: 'can also install its own updates',
  DETECT_SCREEN_CAPTURE: 'Knowing when you take a screenshot',
};
const QUIET = ['FOREGROUND_SERVICE', 'WAKE_LOCK', 'VIBRATE', 'MODIFY_AUDIO_SETTINGS', 'REQUEST_IGNORE_BATTERY_OPTIMIZATIONS'];
const unexplained = asked.filter((p) => !QUIET.includes(p) && !(EXPLAINED[p] && html.includes(EXPLAINED[p])));
ok(`2. each of the app's ${asked.length} permissions is explained in the policy`, asked.length > 15 && !unexplained.length, unexplained.join(', '));
ok('2. the microphone isn\'t asked for, and the policy says voice goes through Android\'s own speech screen', !asked.includes('RECORD_AUDIO') && html.includes("Android's own speech screen"));

// ---------- 2b. a way to it from every app ----------
const PRIVACY = 'https://sgbus.uwuapps.org/privacy';
ok('2b. website: Settings, Help and extras links it', /id="settingsPrivacy"[^>]*href="https:\/\/sgbus\.uwuapps\.org\/privacy"/.test(read('main-site/index.html')));
// The app draws its own copy (privacy_screen.dart, from assets/privacy.html), as Android hands the
// site's links back to it: the same page, and /privacy links open it.
ok('2b. app (Android, desktop): Settings, Help and extras opens it', /ValueKey\('settings\.privacy'\)/.test(read('flutter/lib/features/settings/settings_screen.dart'))
  && read('flutter/lib/features/settings/settings_screen.dart').includes("AppNav.open('privacy')")
  && read('flutter/assets/privacy.html') === html && /\^\/privacy/.test(read('flutter/lib/app/links.dart')));
ok('2b. command line and web terminal: sgbus privacy', /case 'privacy':/.test(read('main-site/js/sgbus-core.js')) && read('main-site/js/sgbus-core.js').includes(PRIVACY));
ok('2b. the app\'s terminal: sgbus privacy, in step', /case 'privacy':/.test(read('flutter/lib/features/terminal/core.dart')) && read('flutter/lib/features/terminal/core.dart').includes(PRIVACY));
ok('2b. the Telegram bot: /privacy, and a button under /settings', /\^\/privacy/.test(read('telegram-bot/src/handlers/settings.py')) && read('telegram-bot/src/handlers/settings.py').includes(PRIVACY) && /Button\.url\("🔒 Privacy policy", PRIVACY_URL\)\],\n    \]\n    return rich, buttons/.test(read('telegram-bot/src/handlers/settings.py')));
ok('2b. Wear OS: a Privacy policy button, opening it on the phone', read('flutter/android/wear/src/main/java/org/uwuapps/sgbus/wear/MainActivity.java').includes(PRIVACY) && /RemoteActivityHelper/.test(read('flutter/android/wear/src/main/java/org/uwuapps/sgbus/wear/MainActivity.java')));

// ---------- 3. the Edge Tray's icons ----------
const index = read('main-site/index.html');
const iconOf = (id) => {
  const at = index.indexOf(id);
  const end = index.indexOf('</', at);
  return at < 0 ? null : (/data-icon="([a-z-]+)"/.exec(index.slice(at, index.indexOf('</a>', at) > 0 ? Math.min(index.indexOf('</a>', at), index.indexOf('</button>', at) > 0 ? index.indexOf('</button>', at) : Infinity) : end)) || [])[1];
};
const site = {
  'id="nearStopsTrayBtn"': 'alarm', 'id="routinesTrayBtn"': 'clock', 'id="receiveBtn"': 'share', 'id="appUpdateBtn"': 'nearby',
  'data-tray-extra="telegram"': 'telegram', 'data-tray-extra="coffee"': 'coffee',
};
for (const [id, want] of Object.entries(site)) ok(`3. website ${id}: ${want}`, iconOf(id) === want, iconOf(id));
ok('3. website: no Font Awesome drawings left in the tray\'s Telegram and coffee', !/data-tray-extra="(telegram|coffee)"[^]*?<svg[^]*?viewBox="0 0 (496|640) 512"/.test(index.slice(index.indexOf('data-tray-extra="telegram"'), index.indexOf('data-tray-extra="guide"'))));
const icons = read('main-site/js/icons.js');
const places = read('main-site/js/place-icons.js');
const paths = (src, name) => {
  const m = new RegExp(`\\s${name}: \`<svg[^\`]*\``).exec(src);
  return m ? [...m[0].matchAll(/<path d="([^"]+)"/g)].map((x) => x[1]) : null;
};
const vendored = (name) => JSON.parse(new RegExp(`"${name}":(\\[[^\\]]*\\])`).exec(places)?.[1] || 'null');
ok('3. website telegram: Tabler\'s brand-telegram, as vendored', JSON.stringify(paths(icons, 'telegram')) === JSON.stringify(vendored('tb-brand-telegram')), JSON.stringify(paths(icons, 'telegram')));
ok('3. website coffee: Lucide\'s coffee, as vendored', JSON.stringify(paths(icons, 'coffee')) === JSON.stringify(vendored('coffee')), JSON.stringify(paths(icons, 'coffee')));
// Material's share: three dots, at (18, 5), (6, 12) and (18, 19), joined from the left one.
const share = /\sshare: `([^`]*)`/.exec(icons)?.[1] || '';
ok('3. website share: Android\'s share symbol\'s three dots', ['cx="18" cy="5"', 'cx="6" cy="12"', 'cx="18" cy="19"'].every((c) => share.includes(c)), share);

const tray = read('flutter/lib/app/edge_tray.dart');
const extra = (id) => (new RegExp(`TrayExtra\\('${id}', (Icons\\.[a-z_]+)[^]*?\\)\\),?\\n`).exec(tray) || [])[0] || '';
const app = { nearstops: 'Icons.alarm,', routines: 'Icons.schedule,', receive: 'Icons.share_outlined,', update: 'Icons.download_for_offline_outlined,' };
for (const [id, want] of Object.entries(app)) ok(`3. app ${id}: ${want.slice(0, -1)}`, extra(id).includes(`'${id}', ${want}`), extra(id).slice(0, 80));
ok('3. app telegram: Tabler\'s brand-telegram', /TrayExtra\('telegram'[^]*?glyph: 'tb-brand-telegram'\)/.test(tray));
ok('3. app coffee: Lucide\'s coffee', /TrayExtra\('coffee'[^]*?glyph: 'coffee'\)/.test(tray));
ok('3. app: both drawn from the vendored icons', /'tb-brand-telegram': \[/.test(read('flutter/lib/data/place_icons_data.dart')) && /'coffee': \[/.test(read('flutter/lib/data/place_icons_data.dart')));

console.log(failures ? `${failures} failed` : 'all passed');
process.exit(failures ? 1 : 0);
