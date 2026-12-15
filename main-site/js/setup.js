// Setup: the first open's pages (docs/setup-spec.md). A few full-screen pages that set the app up,
// one step at a time, in the place of the old first-run window (Simple, Normal or Advanced Super
// App, js/first-run.js): App language, Theme, How much of the app, Permissions, Home and Work and
// About you. Shown once to anyone with `sgbus_setup` not "done", before the welcome tour
// (js/tour.js), and again from Settings, Help and extras, Set up the app again.
//
// - js/first-run.js decides who's asked (and keeps `sgbus_first_run` as "ask" until setup's
//   done, so nothing else pops up meanwhile), and does what How much picks (apply). This draws.
// - Choices take effect as they're picked: the language (the page opens again, and setup comes
//   back at the same step, kept under sessionStorage's `sgbus_setup_step`, which goes as setup
//   ends), the theme and colour (js/theme.js), the places (js/places.js) and the name and
//   birthday (script.js's LS, as Settings, You has them).
// - How much is applied as setup moves on from it: Simple, Normal or Advanced Super App, or for
//   anyone who's used the app (or when it's set up again) Keep my setup, which changes nothing.
// - Skip ends it at once, keeping what's been picked. Back, and Esc, go to the step before.
// - No Dynamic Colour row on the website; the app has one (in step with the app's setup page,
//   `features/setup/setup.dart`: the same steps, words and storage keys).
// Plain script: exports go on window. Loaded before script.js; it needs nothing until it opens.
(function () {
  const STEP_KEY = 'sgbus_setup_step';
  const ID = 'setupRoot';
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const store = {
    get: (k) => { try { return sessionStorage.getItem(k); } catch { return null; } },
    set: (k, v) => { try { sessionStorage.setItem(k, v); } catch { /* the step isn't kept */ } },
    del: (k) => { try { sessionStorage.removeItem(k); } catch { /* none */ } },
  };

  // Lucide's (ISC licence, lucide.dev) layout-grid and shield-check, which place-icons.js hasn't.
  const lucide = (inner) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${inner}</svg>`;
  const GRID = lucide('<rect width="7" height="7" x="3" y="3" rx="1"/><rect width="7" height="7" x="14" y="3" rx="1"/><rect width="7" height="7" x="14" y="14" rx="1"/><rect width="7" height="7" x="3" y="14" rx="1"/>');
  const SHIELD = lucide('<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="m9 12 2 2 4-4"/>');
  // The app's Dynamic Colour row's note (the website has no such row): here so the words are in
  // i18n/*.json, which the app copies.
  const DYNAMIC_NOTE = () => I18n.t('setup.theme.dynamicNote', "The app's colours from your wallpaper, as Android's own apps have them.");
  void DYNAMIC_NOTE;
  const place = (name) => window.PlaceIcons?.svg(name) || '';

  let root = null;
  let steps = [];
  let at = 0;
  // The How much pick and what's been applied of it.
  let amount = 'standard';
  let applied = null;
  let amountTouched = false;
  let used = false;
  let opener = null;

  // ---------- the steps ----------

  // A radio row: its label, a note under it, and the choice's value.
  function radioRow(name, value, label, note, checked, attrs = '') {
    return `<label class="setupRow"><input type="radio" name="${name}" value="${esc(value)}"${checked ? ' checked' : ''}>` +
      `<span class="setupRowText"><strong${attrs}>${esc(label)}</strong>${note ? `<span class="setupNote">${esc(note)}</span>` : ''}</span>` +
      '<span class="setupRadio" aria-hidden="true"></span></label>';
  }

  function permissions() {
    const out = [];
    if (navigator.geolocation) out.push('location');
    if (typeof window.Notification === 'function') out.push('notifications');
    return out;
  }

  const STEPS = {
    lang: {
      icon: () => place('globe'),
      title: () => I18n.t('setup.lang.title', 'App language'),
      sub: () => I18n.t('setup.lang.sub', 'Use the app in your language. You can always change this later.'),
      body(panel) {
        const chosen = I18n.chosen();
        panel.innerHTML = `<div class="setupGroup" role="radiogroup" aria-label="${esc(I18n.t('setup.lang.title', 'App language'))}">` +
          radioRow('setupLang', 'system', I18n.t('setup.lang.system', 'System default'), '', !chosen || !I18n.languages[chosen]) +
          Object.entries(I18n.languages).map(([code, name]) =>
            radioRow('setupLang', code, name, '', chosen === code, ` lang="${code === 'zh-SG' ? 'zh-Hans-SG' : code}"`)).join('') + '</div>';
        panel.addEventListener('change', (e) => {
          const v = e.target.value;
          // The page opens again in it, and setup comes back here.
          store.set(STEP_KEY, String(at + 1));
          if (v === 'system') I18n.unset();
          else I18n.set(v);
        });
      },
    },

    theme: {
      icon: () => place('palette'),
      title: () => I18n.t('setup.theme.title', 'Theme'),
      sub: () => I18n.t('setup.theme.sub', 'You can always change this later.'),
      body(panel) {
        const now = window.getModePreference?.() || 'light';
        const rows = [
          ['phone', I18n.t('setup.theme.system', 'System default'), I18n.t('setup.theme.systemNote', 'Light or dark, as your device is set.')],
          ['dark', I18n.t('theme.dark', 'Dark'), I18n.t('setup.theme.darkNote', 'Easier on the eyes at night, and on the battery.')],
          ['light', I18n.t('theme.light', 'Light'), ''],
          ['time', I18n.t('theme.time', 'Time-based'), I18n.t('setup.theme.timeNote', 'Light by day, dark by night.')],
        ];
        const colours = (window.COLOR_THEMES || []).filter((c) => {
          const ev = window.EventColours?.byTheme(c.id);
          return !ev || ev.canPick();
        });
        const picked = window.getStoredColorTheme?.();
        panel.innerHTML = `<div class="setupGroup" role="radiogroup" aria-label="${esc(I18n.t('setup.theme.title', 'Theme'))}">` +
          rows.map(([v, label, note]) => radioRow('setupMode', v, label, note, v === now)).join('') + '</div>' +
          `<p class="setupLabel" id="setupBrandLabel">${esc(I18n.t('theme.brand', 'Brand colour'))}</p>` +
          `<div class="setupBrands" role="group" aria-labelledby="setupBrandLabel">` +
          colours.map((c) => `<button type="button" class="setupBrand" data-theme-id="${c.id}" aria-pressed="${c.id === picked}" style="--c:${c.hex}${c.dot ? `;--dot:${c.dot}` : ''}">` +
            `<span class="setupBrandDot"></span><span class="setupBrandName">${esc(c.label)}</span></button>`).join('') + '</div>';
        panel.addEventListener('change', (e) => {
          if (e.target.name !== 'setupMode') return;
          window.applyMode?.(e.target.value);
          window.refreshThemeModal?.();
        });
        panel.addEventListener('click', (e) => {
          const b = e.target.closest('[data-theme-id]');
          if (!b) return;
          window.applyColorTheme?.(b.dataset.themeId);
          window.refreshThemeModal?.();
          panel.querySelectorAll('[data-theme-id]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
        });
      },
    },

    amount: {
      icon: () => GRID,
      title: () => I18n.t('setup.amount.title', 'How much of the app?'),
      sub: () => I18n.t('setup.amount.sub', 'Everything, most of it, or just the essentials. You can change this later in Settings, Edge Tray buttons.'),
      body(panel) {
        panel.innerHTML = `<div class="setupGroup" role="radiogroup" aria-label="${esc(I18n.t('setup.amount.title', 'How much of the app?'))}">` +
          (used ? radioRow('setupAmount', 'keep', I18n.t('setup.amount.keep', 'Keep my setup'), I18n.t('setup.amount.keepNote', 'Your pages and Edge Tray buttons as they are now.'), amount === 'keep') : '') +
          radioRow('setupAmount', 'minimal', I18n.t('html.minimal', 'Simple (Lite)'), I18n.t('html.just_bus_timings_favourites_navigate', 'Just Glance, Bus timings, Favourites, Navigate, Places, Service alerts and Explorer. The rest is switched off.'), amount === 'minimal') +
          radioRow('setupAmount', 'standard', I18n.t('html.standard', 'Normal'), I18n.t('html.standard_what', 'Everything but a few extras: no uwuCoins, Buy Augy a Coffee, Receive nearby, Telegram bot or Card value buttons in the Edge Tray.'), amount === 'standard') +
          radioRow('setupAmount', 'full', I18n.t('html.full_2', 'Advanced Super App'), I18n.t('html.everything_on_glance_service_alerts', 'Everything on: Glance, Service alerts, Your trips and every Edge Tray button too.'), amount === 'full') + '</div>';
        panel.addEventListener('change', (e) => {
          amount = e.target.value;
          amountTouched = true;
        });
      },
      // Applied as setup moves on, once for each pick. Keep my setup, after another, puts back
      // what that changed (FirstRun.apply).
      leave() {
        if (amount === applied || (amount === 'keep' && !applied)) return;
        applied = amount;
        window.FirstRun?.apply(amount);
      },
    },

    perm: {
      icon: () => SHIELD,
      optional: true,
      title: () => I18n.t('setup.perm.title', 'Permissions'),
      sub: () => I18n.t('setup.perm.sub', "Allow what you'd like the app to use. You can change these later in your device's settings."),
      body(panel) {
        const rows = {
          location: [I18n.t('setup.perm.location', 'Location'), I18n.t('setup.perm.locationNote', 'Stops near you, Navigate from where you are, and following your trip for the Get Off Alert.')],
          notifications: [I18n.t('alerts.tab.notifications', 'Notifications'), I18n.t('setup.perm.notificationsNote', 'The Get Off Alert, Service alerts and reminders.')],
        };
        panel.innerHTML = '<div class="setupGroup">' + permissions().map((id) =>
          `<div class="setupRow setupPerm" data-perm="${id}"><span class="setupRowText"><strong>${esc(rows[id][0])}</strong><span class="setupNote">${esc(rows[id][1])}</span></span>` +
          `<span class="setupPermState"></span></div>`).join('') + '</div>';
        const show = (id, state) => {
          const row = panel.querySelector(`[data-perm="${id}"]`);
          if (!row) return;
          row.dataset.state = state;
          row.querySelector('.setupPermState').innerHTML = state === 'granted'
            ? `<span class="setupAllowed"><span class="ico" aria-hidden="true">${window.icon('check')}</span>${esc(I18n.t('setup.perm.allowed', 'Allowed'))}</span>`
            : `<button type="button" class="btn setupAllow" data-allow="${id}">${esc(I18n.t('setup.perm.allow', 'Allow'))}</button>`;
          row.querySelector('.setupNote').textContent = state === 'denied' ? I18n.t('setup.perm.denied', 'Not allowed. You can turn it on in your device\'s settings.') : rows[id][1];
        };
        permissions().forEach((id) => show(id, 'ask'));
        // What's already been answered.
        if (typeof window.Notification === 'function' && permissions().includes('notifications')) {
          show('notifications', Notification.permission === 'granted' ? 'granted' : Notification.permission === 'denied' ? 'denied' : 'ask');
        }
        if (permissions().includes('location') && navigator.permissions?.query) {
          navigator.permissions.query({ name: 'geolocation' }).then((p) => {
            if (!root || !panel.isConnected) return;
            show('location', p.state === 'granted' ? 'granted' : p.state === 'denied' ? 'denied' : 'ask');
          }).catch(() => { /* asked when pressed */ });
        }
        panel.addEventListener('click', (e) => {
          const b = e.target.closest('[data-allow]');
          if (!b) return;
          if (b.dataset.allow === 'location') {
            navigator.geolocation.getCurrentPosition(() => show('location', 'granted'), (err) => { if (err.code === 1) show('location', 'denied'); else show('location', 'ask'); },
              { timeout: 15000, maximumAge: 60000 });
          } else {
            const done = (p) => show('notifications', p === 'granted' ? 'granted' : p === 'denied' ? 'denied' : 'ask');
            try {
              const r = Notification.requestPermission(done);
              if (r && r.then) r.then(done);
            } catch { done(Notification.permission); }
          }
        });
      },
    },

    places: {
      icon: () => place('house'),
      optional: true,
      title: () => I18n.t('setup.places.title', 'Home and Work'),
      sub: () => I18n.t('setup.places.sub', 'For Bus home, Navigate and Glance. You can set them later in Places.'),
      body(panel) {
        const draw = () => {
          panel.innerHTML = '<div class="setupGroup">' + ['home', 'work'].map((kind) => {
            const p = window.LS?.getPlace?.(kind) || (typeof LS !== 'undefined' ? LS.getPlace(kind) : null);
            const name = kind === 'home' ? I18n.t('places.home', 'Home') : I18n.t('places.work', 'Work');
            return `<div class="setupRow" data-place="${kind}"><span class="setupRowText"><strong>${esc(name)}</strong>` +
              `<span class="setupNote">${esc(p ? p.label : I18n.t('setup.places.none', 'Not set'))}</span></span>` +
              `<button type="button" class="btn setupAllow" data-set="${kind}" aria-label="${esc(`${p ? I18n.t('setup.places.change', 'Change') : I18n.t('setup.places.set', 'Set')}: ${name}`)}">${esc(p ? I18n.t('setup.places.change', 'Change') : I18n.t('setup.places.set', 'Set'))}</button></div>`;
          }).join('') + '</div>';
        };
        draw();
        const redraw = () => { if (panel.isConnected) draw(); };
        window.addEventListener('places:change', redraw);
        panel._off = () => window.removeEventListener('places:change', redraw);
        panel.addEventListener('click', (e) => {
          const b = e.target.closest('[data-set]');
          if (b) window.Places?.edit(b.dataset.set);
        });
      },
    },

    you: {
      icon: () => place('cake'),
      optional: true,
      title: () => I18n.t('setup.you.title', 'About you'),
      sub: () => I18n.t('setup.you.sub', 'For a hello by name and confetti on your birthday. Kept on this device.'),
      body(panel) {
        panel.innerHTML = '<div class="setupGroup setupFields">' +
          `<label class="setupField"><span class="setupLabel">${esc(I18n.t('sync.yourName', 'Your name'))}</span>` +
          `<input id="setupName" class="input" maxlength="64" autocomplete="given-name" placeholder="${esc(I18n.t('settings.leave_blank_for_no_name', 'Leave blank for no name'))}" value="${esc(LS.getName())}"></label>` +
          `<label class="setupField"><span class="setupLabel">${esc(I18n.t('settings.birthday', 'Birthday'))}</span>` +
          `<input id="setupBirthday" class="input" type="date" value="${esc(LS.getBirthday())}"></label></div>`;
        // As Settings, You keeps them.
        panel.querySelector('#setupName').addEventListener('input', (e) => {
          LS.setName(e.target.value.trim());
          if (typeof updateGreeting === 'function') updateGreeting();
        });
        panel.querySelector('#setupBirthday').addEventListener('change', (e) => {
          LS.setBirthday(e.target.value);
          if (typeof updateGreeting === 'function') updateGreeting();
          if (typeof birthdayConfetti === 'function') birthdayConfetti();
        });
      },
    },
  };

  // ---------- the page ----------

  function bar() {
    const last = at === steps.length - 1;
    root.querySelector('.setupBack').hidden = at === 0;
    root.querySelector('.setupNext').textContent = last ? I18n.t('setup.done', 'Get started') : I18n.t('trip.next', 'Next');
    root.querySelector('.setupDots').innerHTML = steps.map((_, i) => `<span class="setupDot${i === at ? ' on' : ''}"></span>`).join('');
  }

  function render() {
    const s = STEPS[steps[at]];
    root.querySelector('.setupPill').textContent = I18n.t('setup.step', '{n} / {total}', { n: at + 1, total: steps.length });
    root.querySelector('.setupIcon').innerHTML = s.icon();
    root.querySelector('#setupTitle').textContent = s.title();
    root.querySelector('.setupOpt').hidden = !s.optional;
    root.querySelector('.setupSub').textContent = s.sub();
    const old = root.querySelector('.setupPanel');
    old._off?.();
    const panel = old.cloneNode(false);
    old.replaceWith(panel);
    panel.scrollTop = 0;
    s.body(panel);
    bar();
    root.querySelector('.setupSay').textContent = `${I18n.t('setup.stepSpoken', 'Step {n} of {total}', { n: at + 1, total: steps.length })}. ${s.title()}`;
    store.set(STEP_KEY, String(at + 1));
    (panel.querySelector('input:checked') || panel.querySelector('input, button') || root.querySelector('.setupNext')).focus({ preventScroll: true });
  }

  function go(to) {
    if (to < 0) return;
    if (to > at) STEPS[steps[at]].leave?.();
    if (to >= steps.length) return end();
    at = to;
    render();
  }

  function onKey(e) {
    if (!root) return;
    // A window over it, such as the place form, has its own Esc.
    if (e.key === 'Escape' && !document.body.classList.contains('modal-open')) {
      e.preventDefault();
      e.stopPropagation();
      if (at > 0) go(at - 1);
    }
  }

  function end() {
    // Skip puts away what How much was left on, if it was changed.
    if (steps[at] === 'amount' && amountTouched) STEPS.amount.leave();
    root.querySelector('.setupPanel')._off?.();
    root.remove();
    root = null;
    document.body.classList.remove('setup-open');
    document.removeEventListener('keydown', onKey, true);
    store.del(STEP_KEY);
    if (window.closeModal && document.getElementById('placeFormModal') && !document.getElementById('placeFormModal').classList.contains('hidden')) window.closeModal('placeFormModal');
    window.FirstRun?.finish();
    try { opener?.focus({ preventScroll: true }); } catch { /* gone */ }
    opener = null;
  }

  // Opens it at step 1, or at `step` (1 for the first) when the page has opened again in a new
  // language. `again` is Settings' Set up the app again: as someone who's used the app.
  function open({ again = false, step = 1 } = {}) {
    if (root) return true;
    used = again || window.FirstRun?.kind() === 'used';
    amount = used ? 'keep' : 'standard';
    applied = null;
    amountTouched = false;
    steps = ['lang', 'theme', 'amount', ...(permissions().length ? ['perm'] : []), 'places', 'you'];
    at = Math.min(Math.max(step - 1, 0), steps.length - 1);
    opener = document.activeElement;
    root = document.createElement('div');
    root.id = ID;
    root.className = 'setup';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-labelledby', 'setupTitle');
    root.innerHTML =
      '<div class="setupCol">' +
      `<div class="setupTop"><span class="setupPill"></span><button type="button" class="setupSkip">${esc(I18n.t('tour.skip', 'Skip'))}</button></div>` +
      '<div class="setupHead"><div class="setupIcon" aria-hidden="true"></div>' +
      `<div class="setupTitleRow"><h2 id="setupTitle"></h2><span class="setupOpt" hidden>${esc(I18n.t('setup.optional', 'Optional'))}</span></div>` +
      '<p class="setupSub"></p></div>' +
      '<div class="setupPanel"></div>' +
      `<div class="setupBar"><button type="button" class="setupBack" aria-label="${esc(I18n.t('trip.back', 'Back'))}">${window.icon('back')}</button>` +
      '<div class="setupDots" aria-hidden="true"></div><button type="button" class="btn setupNext"></button></div>' +
      '<p class="sr setupSay" aria-live="polite"></p></div>';
    root.addEventListener('click', (e) => {
      if (e.target.closest('.setupSkip')) end();
      else if (e.target.closest('.setupBack')) go(at - 1);
      else if (e.target.closest('.setupNext')) go(at + 1);
    });
    document.body.appendChild(root);
    document.body.classList.add('setup-open');
    document.addEventListener('keydown', onKey, true);
    render();
    return true;
  }

  // The page opened again in the language picked, in the middle of setup.
  function resume() {
    const step = parseInt(store.get(STEP_KEY), 10);
    if (!(step >= 1) || root) return;
    open({ again: !window.FirstRun?.pending(), step });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', resume, { once: true });
  else setTimeout(resume, 0);

  // Settings, Help and extras: Set up the app again.
  document.addEventListener('click', (e) => {
    if (!e.target.closest?.('#settingsSetup')) return;
    window.closeModal?.('settingsModal');
    open({ again: true });
  });

  window.Setup = { open, active: () => !!root };
})();
