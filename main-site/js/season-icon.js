// The seasonal app icon (docs/season-icon-spec.md): the tab's icon and the logo beside the
// greeting wear snowflakes while it snows, and fireworks on a fireworks day. Static, never
// animated. The Android app does the same for its launcher icon and the app's own logo
// (flutter/lib/widgets/season_icon.dart, SeasonIcon.java), in step. Which one is picked by the
// same rules as the snow and the fireworks, read from js/snow.js and js/fireworks.js (their dates,
// switches and the language gate), not copied. Switch: sgbus_season_icon in Settings (missing is
// on, 'off' is off), kept on this device and not synced. Under automation (navigator.webdriver)
// the snow and fireworks switches count as off unless 'on', so this follows. The pictures are in
// images/season/ (drawn by scripts/season-icons.py, never by hand). An installed web app's own
// icon is the browser's and can't change. Plain script: exports go on window.SeasonIcon:
// kind(ms) ('snow', 'newyear', 'lunar', 'national', 'diwali', 'christmas' or null), apply(), enabled(), key.
(function () {
  const KEY = "sgbus_season_icon";
  const SNOW_KEY = "sgbus_snow";
  const DIR = "/images/season/";
  const USUAL_TAB = "/favicon.ico";
  const USUAL_LOGO = "/sgbusicon1.png";
  const CHECK_MS = 60000;
  // Fireworks' own names for each occasion, and the picture each wears.
  const FROM_FIREWORKS = { ny: "newyear", lny: "lunar", ndp: "national", diwali: "diwali" };

  function stored(key) {
    try { return localStorage.getItem(key); } catch { return null; }
  }

  // A switch's stored value: missing is on, and under automation it needs 'on' itself.
  function switchOn(key) {
    const v = stored(key);
    if (v === "off") return false;
    if (v === "on") return true;
    return !navigator.webdriver;
  }

  // This icon's own switch: missing is on. It isn't one of the automation-gated ones, so the tests
  // see it as on, but snow and fireworks themselves still need their 'on'.
  const enabled = () => stored(KEY) !== "off";

  // The picture today calls for, or null for the usual icon. Looked up when asked, as the scripts
  // may load in either order.
  function kind(ms = Date.now()) {
    if (!enabled()) return null;
    const fw = window.Fireworks?.kindToday?.(ms);
    if (fw && FROM_FIREWORKS[fw]) return FROM_FIREWORKS[fw];
    // Then Christmas, 24 and 25 December, with its own switch.
    if (window.Snow?.christmasToday?.(ms)) return "christmas";
    // On New Year's Day with its fireworks off it's still snowing.
    if (window.Snow?.inSeason?.(ms) && switchOn(SNOW_KEY)) return "snow";
    return null;
  }

  function setIcons(tab, logo, type) {
    for (const link of document.querySelectorAll('link[rel="icon"], link[rel="shortcut icon"]')) {
      if (link.getAttribute("href") !== tab) link.setAttribute("href", tab);
      if (type) link.setAttribute("type", type);
      else link.removeAttribute("type");
    }
    for (const img of document.querySelectorAll("img.logo")) {
      if (img.getAttribute("src") !== logo) img.setAttribute("src", logo);
    }
  }

  // Sets the tab's icon and the greeting's logo to match, now.
  function apply() {
    const k = kind();
    if (k) setIcons(`${DIR}${k}-64.png`, `${DIR}${k}.png`, "image/png");
    else setIcons(USUAL_TAB, USUAL_LOGO, null);
    return k;
  }

  // The settings, the language and the date all change it: apply when the app opens, when a
  // setting or the language changes, when the page comes back to the front, and once a minute
  // while it's showing (which also catches the next midnight, local or Singapore's).
  window.addEventListener("storage", apply);
  window.addEventListener("i18n:updated", apply);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) apply(); });
  setInterval(() => { if (!document.hidden) apply(); }, CHECK_MS);
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", apply);
  else apply();

  window.SeasonIcon = { kind, apply, enabled, key: KEY };
})();
