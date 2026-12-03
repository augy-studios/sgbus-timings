// Spoken stops (Settings, Trips and alerts): on a trip, each stop as it comes ("Next stop: …") and
// the Get Off Alert, said in the phone's own voice (speechSynthesis), for earphones or hearing
// aids. A browser can't tell where its sound goes, so the setting says to put earphones in. Off
// until turned on. js/trip.js calls Speak.say; the Android app has its own (trip.dart, which says
// them in earphones only), in step.
//
// Kept as sgbus_speak_stops: true or false, as JSON.
(function () {
  const KEY = 'sgbus_speak_stops';
  // A beep first (js/trip.js): spoken once it's done.
  const AFTER_BEEP_MS = 800;
  // The voice's language for the app's: Chinese, Malay and Tamil as a phone most likely has them.
  const LANGS = { en: 'en-SG', 'zh-SG': 'zh-CN', ms: 'ms-MY', ta: 'ta-IN' };

  const can = () => 'speechSynthesis' in window && typeof window.SpeechSynthesisUtterance === 'function';

  function on() {
    try {
      return JSON.parse(localStorage.getItem(KEY) || 'false') === true;
    } catch {
      return false;
    }
  }

  function set(value) {
    try { localStorage.setItem(KEY, JSON.stringify(Boolean(value))); } catch { /* not kept */ }
    sync();
    // Heard once as it's turned on, so you know it works and how loud it is.
    if (value) say(I18n.t('speak.sample', 'Stops will be said like this. Next stop: Orchard Station.'), { now: true });
  }

  // A voice for the app's language, or none: then the browser's default, which reads English.
  function voiceFor(lang) {
    const want = (LANGS[lang] || 'en-SG').toLowerCase();
    const voices = speechSynthesis.getVoices();
    return voices.find((v) => v.lang.toLowerCase() === want)
      || voices.find((v) => v.lang.toLowerCase().startsWith(want.slice(0, 2)))
      || null;
  }

  // Says `text` if it's turned on (or `force`), after a beep unless `now`. Answers whether it was
  // said.
  function say(text, { now = false, force = false } = {}) {
    if (!text || !can() || (!on() && !force)) return false;
    const lang = I18n.lang();
    const voice = voiceFor(lang);
    // No voice for Chinese, Malay or Tamil: an English voice can't read them, so nothing's said.
    if (!voice && lang !== 'en') return false;
    const go = () => {
      const u = new SpeechSynthesisUtterance(text);
      u.lang = voice?.lang || LANGS[lang] || 'en-SG';
      if (voice) u.voice = voice;
      u.rate = 0.95;
      speechSynthesis.speak(u);
    };
    if (now) go();
    else setTimeout(go, AFTER_BEEP_MS);
    return true;
  }

  function sync() {
    const box = document.getElementById('speakSetting');
    if (box) box.hidden = !can();
    document.querySelectorAll('[data-speak]').forEach((btn) => {
      const active = (btn.dataset.speak === 'on') === on();
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
  }

  document.addEventListener('DOMContentLoaded', () => {
    document.querySelectorAll('[data-speak]').forEach((btn) => btn.addEventListener('click', () => set(btn.dataset.speak === 'on')));
    sync();
  });
  // Chrome lists its voices a moment after the page loads: asked once now, so they're in by then.
  if (can()) speechSynthesis.getVoices();

  window.Speak = { on, set, say, can, key: KEY };
})();
