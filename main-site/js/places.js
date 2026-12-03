// Places, from their own button in the Edge Tray: Home, Work and any other place saved, each
// with a name of your own if you like ("Gym", "Mum's"), as Citymapper's Edit Home, Share Home
// and Save New Place.
//
// Tapping a place plans the way there from where you are (Navigate). Its menu edits it, shares
// it as a "How to get to" link (js/share.js), or deletes it (clears Home or Work). Every place
// is also a button under each end of Navigate, on both its tabs (js/nav.js, showSavedPlaces),
// after Home and Work, and is on the Saved tab of the search boxes (js/recents.js).
//
// Home and Work keep their own keys (LS.getPlace in script.js); the rest are one list, in the
// order you put them in (drag a row's handle), [{ id, name, label, lat, lng, stop?, icon? }],
// `name` empty for none, `stop` the stop code when the place is a bus stop, `icon` one of
// js/place-icons.js's names, picked in the form (js/icon-pick.js), none for the pin. Home and
// Work keep theirs and stay at the top. Kept in this browser; favourites sync (js/sync.js)
// offers them as the "Places" kind, and never replaces a Home or Work already set on the other
// device. Their order and icons go as one more item ("arrange", arrangeValue): taking it puts
// this device's in the other's order, with its icons.
//
// Loaded before script.js and uses its helpers ($, LS, escapeHtml, ...), so nothing here runs
// until script.js calls Places.init(). Plain script: exports go on window.
(function () {
  const KEY = 'sgbus_places';
  const MAX_PLACES = 100;
  const FIXED = { home: { name: I18n.t('places.home', 'Home'), icon: 'home' }, work: { name: I18n.t('places.work', 'Work'), icon: 'work' } };
  const SHARE_NOTE = I18n.t("places.shareNote", "Anyone with this link can see where this place is. Place links don't expire.");

  // ---------- storage ----------

  const isPoint = (p) => p && Number.isFinite(p.lat) && Number.isFinite(p.lng);

  function custom() {
    try {
      const v = JSON.parse(localStorage.getItem(KEY) || '[]');
      return Array.isArray(v) ? v.filter((p) => p && typeof p.id === 'string' && typeof p.label === 'string' && isPoint(p)) : [];
    } catch {
      return [];
    }
  }

  function storeCustom(list) {
    try {
      localStorage.setItem(KEY, JSON.stringify(list.slice(0, MAX_PLACES)));
    } catch (err) {
      console.warn("couldn't save places:", err);
    }
    changed();
  }

  // The icon a place or list wears: the one picked, as "li:<name>" for ico(), or `fallback`.
  // In step with the app's PlaceIcon.of (lib/widgets/place_icon.dart).
  const iconOf = (picked, fallback = 'pin') => (window.PlaceIcons?.has(picked) ? `li:${picked}` : fallback);
  const cleanIcon = (v) => (window.PlaceIcons?.has(v) ? v : '');

  // Every place, Home and Work first while they're set: { key, name, label, lat, lng, stop?,
  // icon, picked? }, with `key` "home", "work" or "p:<id>", `name` what it's called, `icon` for
  // ico() and `picked` the icon picked for one of your own, if any.
  function all({ unset = false } = {}) {
    const out = [];
    for (const [key, f] of Object.entries(FIXED)) {
      const p = LS.getPlace(key);
      if (p) out.push({ key, name: f.name, icon: f.icon, ...p });
      else if (unset) out.push({ key, name: f.name, icon: f.icon, unset: true });
    }
    for (const p of custom()) out.push({ key: `p:${p.id}`, name: p.name || p.label, icon: iconOf(p.icon), picked: cleanIcon(p.icon), label: p.label, lat: p.lat, lng: p.lng, ...(p.stop && { stop: p.stop }), id: p.id });
    return out;
  }

  const get = (key) => all().find((p) => p.key === key) || null;

  function set(key, place) {
    const clean = { label: place.label, lat: place.lat, lng: place.lng, ...(place.stop && { stop: place.stop }) };
    if (FIXED[key]) {
      LS.setPlace(key, clean);
      changed();
      return;
    }
    const list = custom();
    const id = key?.startsWith('p:') ? key.slice(2) : null;
    const i = list.findIndex((p) => p.id === id);
    const icon = cleanIcon(place.icon);
    const item = { id: id || crypto.randomUUID().slice(0, 8), name: (place.name || '').trim().slice(0, 40), ...clean, ...(icon && { icon }) };
    if (i >= 0) list[i] = item;
    else list.push(item);
    storeCustom(list);
  }

  function remove(key) {
    const was = get(key);
    if (was) window.Ways?.setPlaceBuses(was, []);
    if (FIXED[key]) {
      LS.setPlace(key, null);
      changed();
    } else {
      storeCustom(custom().filter((p) => `p:${p.id}` !== key));
    }
  }

  // One of your own places moved from `from` to `to`, counting only your own (Home and Work
  // don't move).
  function move(from, to) {
    const list = custom();
    if (from < 0 || from >= list.length || to < 0 || to >= list.length || from === to) return;
    const [item] = list.splice(from, 1);
    list.splice(to, 0, item);
    storeCustom(list);
  }

  function metres(a, b) {
    const rad = (d) => (d * Math.PI) / 180;
    const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
    return 6371000 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
  }

  // The name of the saved place within `within` metres of a point, nearest first, or null.
  function nameNear(point, within = 150) {
    if (!isPoint(point)) return null;
    let best = null;
    let bestM = within;
    for (const p of all()) {
      const m = metres(point, p);
      if (m <= bestM) [best, bestM] = [p.name, m];
    }
    return best;
  }

  // The saved place at a bus stop or a station, for Explorer's card (js/map-card.js): one saved
  // as that stop, or within `within` metres of the point. Nearest first; null for none.
  function at({ lat, lng, stop } = {}, within = 60) {
    const places = all();
    if (stop) {
      const same = places.find((p) => p.stop === stop);
      if (same) return same;
    }
    if (!isPoint({ lat, lng })) return null;
    let best = null;
    let bestM = within;
    for (const p of places) {
      const m = metres({ lat, lng }, p);
      if (m <= bestM) [best, bestM] = [p, m];
    }
    return best;
  }

  // Whatever shows the places redraws: the buttons under Navigate's and the planner's ends, and
  // Glance's places.
  function changed() {
    if (typeof showSavedPlaces === 'function') showSavedPlaces();
    if (!$('#placesSection').hidden) render();
    window.Glance?.favsChanged?.();
  }

  // ---------- sync (js/sync.js) ----------

  const pointKey = (p) => `${Number(p.lat).toFixed(5)},${Number(p.lng).toFixed(5)}`;
  const inSingapore = (p) => isPoint(p) && p.lat > 1.15 && p.lat < 1.5 && p.lng > 103.55 && p.lng < 104.1;
  const text = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

  // For sync: Home and Work as themselves, the rest by where they are.
  const syncKey = (p) => (FIXED[p.key] ? p.key : `place:${pointKey(p)}`);
  const syncList = () => all().map((p) => ({ key: p.key, name: FIXED[p.key] ? '' : (p.name === p.label ? '' : p.name), label: p.label, lat: p.lat, lng: p.lng, ...(p.stop && { stop: p.stop }), ...(p.picked && { icon: p.picked }) }));

  // Your own places' order and icons, as one value for sync's "arrange" item: a JSON list of
  // [where, icon], `where` as syncKey has it, `icon` '' for the pin. '' while there are none.
  // In step with the app's Places.arrangeValue and the bot's saved_places.arrange_value.
  function arrangeValue() {
    const list = custom();
    return list.length ? JSON.stringify(list.map((p) => [pointKey(p), cleanIcon(p.icon)])) : '';
  }

  // The other device's arrangement, checked: [[where, icon]], or null.
  function cleanArrange(value) {
    let v;
    try { v = JSON.parse(value); } catch { return null; }
    if (!Array.isArray(v) || !v.length || v.length > MAX_PLACES) return null;
    const out = v.filter((e) => Array.isArray(e) && typeof e[0] === 'string' && /^-?\d{1,3}\.\d{5},-?\d{1,3}\.\d{5}$/.test(e[0]))
      .map((e) => [e[0], cleanIcon(e[1])]);
    return out.length ? out : null;
  }

  // Takes it: this device's own places in the other's order, those it hasn't got after them as
  // they were, and each one the other has wearing the other's icon. Says whether it changed.
  function applyArrange(value) {
    const want = cleanArrange(value);
    if (!want) return false;
    const list = custom();
    const rank = new Map(want.map(([where], i) => [where, i]));
    const icons = new Map(want);
    const next = list
      .map((p, i) => ({ p, i, r: rank.has(pointKey(p)) ? rank.get(pointKey(p)) : want.length + i }))
      .sort((a, b) => a.r - b.r)
      .map(({ p }) => {
        if (!icons.has(pointKey(p))) return p;
        const { icon: _old, ...rest } = p;
        const icon = icons.get(pointKey(p));
        return icon ? { ...rest, icon } : rest;
      });
    if (JSON.stringify(next) === JSON.stringify(list)) return false;
    storeCustom(next);
    return true;
  }

  function clean(raw) {
    if (!raw || typeof raw !== 'object' || !inSingapore(raw) || !text(raw.label, 120)) return null;
    const key = raw.key === 'home' || raw.key === 'work' ? raw.key : 'place';
    const icon = key === 'place' ? cleanIcon(raw.icon) : '';
    return { key, name: key === 'place' ? text(raw.name, 40) : '', label: text(raw.label, 120), lat: raw.lat, lng: raw.lng, ...(/^\d{5}$/.test(raw.stop || '') && { stop: raw.stop }), ...(icon && { icon }) };
  }

  // Adds the places this device doesn't have. Home or Work only where it isn't set here; a
  // place already saved at the same spot is left as it is. Says how many were added.
  function merge(places) {
    let added = 0;
    const have = new Set(all().map(syncKey));
    const list = custom();
    for (const p of places) {
      if (p.key === 'home' || p.key === 'work') {
        if (LS.getPlace(p.key)) continue;
        LS.setPlace(p.key, { label: p.label, lat: p.lat, lng: p.lng, ...(p.stop && { stop: p.stop }) });
        added++;
      } else if (!have.has(`place:${pointKey(p)}`)) {
        have.add(`place:${pointKey(p)}`);
        list.push({ id: crypto.randomUUID().slice(0, 8), name: p.name, label: p.label, lat: p.lat, lng: p.lng, ...(p.stop && { stop: p.stop }), ...(cleanIcon(p.icon) && { icon: p.icon }) });
        added++;
      }
    }
    if (added) storeCustom(list);
    return added;
  }

  // ---------- the sgbus terminal (js/terminal.js) ----------

  // Your own places as a whole, as `place set` and `place rm` leave them: each keeps its id,
  // and a new one is given one.
  function setCustom(list) {
    storeCustom(list.filter(isPoint).map((p) => ({
      id: p.id || crypto.randomUUID().slice(0, 8),
      name: (p.name || '').trim().slice(0, 40),
      label: p.label, lat: p.lat, lng: p.lng, ...(p.stop && { stop: p.stop }), ...(cleanIcon(p.icon) && { icon: p.icon }),
    })));
  }

  // ---------- the panel ----------

  let menuFor = null; // the key whose menu is open
  let editing = null; // { key, place } while the form is open; key null for a new place

  function rowHtml(p) {
    if (p.unset) {
      return `<div class="placeRow unset">` +
        `<button type="button" class="placeMain" data-place-edit="${p.key}">${ico(p.icon)}<span><strong>${escapeHtml(p.name)}</strong><span class="sub">${escapeHtml(I18n.t('places.notSet', 'Not set yet. Tap to set your {place}.', { place: p.name.toLowerCase() }))}</span></span></button>` +
        `</div>`;
    }
    const open = menuFor === p.key;
    const fixed = !!FIXED[p.key];
    const key = escapeHtml(p.key);
    // Your own places move by their handle (wireReorder in js/ui.js), once there are two.
    const moves = !fixed && canMove;
    const handle = moves
      ? `<span class="reorderHandle" role="button" tabindex="0" data-reorder-handle aria-label="${escapeHtml(I18n.t('places.moveName', 'Move {place}. Drag, or use the up and down arrow keys.', { place: p.name }))}">${ico('grip')}</span>`
      : '';
    // The menu is always there, folded shut until the dots open it (toggleRowMenu in js/ui.js).
    return `<div class="placeRow${open ? ' open' : ''}${moves ? ' canMove' : ''}" data-menu-row="${key}"${moves ? ` data-reorder="${key}"` : ''}>` +
      handle +
      `<button type="button" class="placeMain" data-place-go="${key}" title="${escapeHtml(I18n.t('places.directionsTitle', 'Directions there from where you are'))}">${ico(p.icon)}` +
      `<span><strong>${escapeHtml(p.name)}</strong>${p.name !== p.label ? `<span class="sub">${escapeHtml(p.label)}</span>` : ''}</span></button>` +
      `<button type="button" class="iconBtn placeMore" data-place-menu="${key}" data-menu-toggle aria-expanded="${open}" aria-label="${escapeHtml(I18n.t('cal.moreFor', 'More for {title}', { title: p.name }))}">${ico('more')}</button>` +
      `<div class="rowMenu"><div><div class="placeMenu">` +
      `<button type="button" class="iconBtn" data-place-edit="${key}">${ico('edit')} ${escapeHtml(fixed ? I18n.t('places.editName', 'Edit {place}', { place: p.name }) : I18n.t('places.edit', 'Edit'))}</button>` +
      (fixed ? '' : `<button type="button" class="iconBtn" data-place-icon="${key}">${ico(p.icon)} ${escapeHtml(I18n.t('places.changeIcon', 'Change icon'))}</button>`) +
      `<button type="button" class="iconBtn" data-place-share="${key}">${ico('share')} ${escapeHtml(fixed ? I18n.t('places.shareName', 'Share {place}', { place: p.name }) : I18n.t('history.share', 'Share'))}</button>` +
      `<button type="button" class="iconBtn" data-place-delete="${key}">${ico('trash')} ${escapeHtml(fixed ? I18n.t('places.clear', 'Clear') : I18n.t('history.delete', 'Delete'))}</button>` +
      `</div></div></div>` +
      `</div>`;
  }

  let canMove = false;
  function render() {
    canMove = custom().length > 1;
    $('#placesList').innerHTML = all({ unset: true }).map(rowHtml).join('');
    renderForm();
  }

  // The icon picker, for a place of your own: from its menu, or the form's Icon button.
  async function pickIcon(current, title) {
    return window.IconPick ? IconPick.open({ title, current, fallback: 'pin' }) : null;
  }

  function showFormIcon() {
    $('#placeIcon').innerHTML = `${ico(iconOf(editing?.icon))} <span>${escapeHtml(editing?.icon ? I18n.t('places.changeIcon', 'Change icon') : I18n.t('places.pickIcon', 'Pick an icon'))}</span>`;
  }

  // The form is a window of its own (#placeFormModal), open while a place is being edited.
  function renderForm() {
    const modal = $('#placeFormModal');
    if (!editing) {
      if (!modal.classList.contains('hidden')) closeModal('placeFormModal');
      return;
    }
    const fixed = FIXED[editing.key];
    $('#placeFormTitle').textContent = editing.key ? I18n.t('places.editName', 'Edit {place}', { place: fixed ? fixed.name : get(editing.key)?.name || I18n.t('places.place', 'place') }) : I18n.t('places.saveNew', 'Save a new place');
    $('#placeNameRow').hidden = !!fixed;
    $('#placeIconRow').hidden = !!fixed;
    showFormIcon();
    $('#placeChosen').textContent = editing.place ? I18n.t('places.saving', 'Saving: {place}', { place: editing.place.label }) : I18n.t('places.searchOrHere', 'Search for the place, or use where you are.');
    $('#placeSave').disabled = !editing.place;
    if (modal.classList.contains('hidden')) openModal('placeFormModal');
  }

  // The form, for a new place (`key` null) or one saved, `place` filled in if given.
  function edit(key = null, place = null) {
    const saved = key ? get(key) : null;
    editing = { key, icon: cleanIcon(place?.icon) || saved?.picked || '', place: place || (saved ? { label: saved.label, lat: saved.lat, lng: saved.lng, ...(saved.stop && { stop: saved.stop }) } : null) };
    menuFor = null;
    $('#placeSearch').value = editing.place?.label || '';
    $('#placeName').value = place?.name || (saved && !FIXED[key] && saved.name !== saved.label ? saved.name : '');
    $('#placeName').placeholder = editing.place?.label ? I18n.t('places.eg', 'e.g. {place}', { place: editing.place.label }) : I18n.t("places.egDefault", "e.g. Gym, Mum's place");
    $('#placeBuses').value = editing.place ? Ways.placeBuses(editing.place).join(', ') : '';
    // A window over whatever's open: Places' list, Navigate, a past search, the calendar.
    renderForm();
    // The search box takes the focus for a place not set yet, the name for one that is. Home and
    // Work, set, have no name to type: nothing does, or the search's suggestions would cover the
    // form.
    const input = !editing.place ? $('#placeSearch') : $('#placeNameRow').hidden ? null : $('#placeName');
    input?.focus();
  }

  function choose(place) {
    if (!editing) return;
    editing.place = { label: place.label, lat: place.lat, lng: place.lng, ...(place.kind === 'stop' && place.code && { stop: place.code }), ...(place.stop && { stop: place.stop }) };
    $('#placeSearch').value = place.label;
    $('#placeName').placeholder = I18n.t('places.eg', 'e.g. {place}', { place: place.label });
    renderForm();
  }

  function save(e) {
    e.preventDefault();
    if (!editing?.place) return;
    // Its buses go with its point (js/ways.js): moved, they're taken off the old one.
    const was = editing.key ? get(editing.key) : null;
    if (was) Ways.setPlaceBuses(was, []);
    Ways.setPlaceBuses(editing.place, Ways.parseBuses($('#placeBuses').value));
    set(editing.key || null, { ...editing.place, name: $('#placeName').value, icon: editing.icon });
    editing = null;
    render();
  }

  async function useHere() {
    await withLocating($('#placeHere'), () => new Promise((resolve, reject) => {
      if (!navigator.geolocation) return reject(new Error(I18n.t("location.cantShare", "This browser can't share its location.")));
      navigator.geolocation.getCurrentPosition(async (pos) => {
        const { latitude: lat, longitude: lng } = pos.coords;
        let label = I18n.t('map.pinned', 'Pinned place');
        try {
          await ensureStopsIndex();
          const [near] = stopsNear(lat, lng, 1);
          if (near) label = I18n.t('history.near', 'Near {stop}', { stop: nameOf(near.code) || near.code });
        } catch { /* named plainly */ }
        choose({ label, lat, lng });
        resolve();
      }, (err) => reject(new Error(locationMessage(err, I18n.t('location.toSaveHere', 'to save where you are')))),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 });
    }));
  }

  function share(key) {
    const p = get(key);
    if (p) Share.place({ label: FIXED[key] ? p.label : p.name, lat: p.lat, lng: p.lng }, SHARE_NOTE);
  }

  function open() {
    showPanel('placesSection', true);
    render();
  }

  function close() {
    showPanel('placesSection', false);
    editing = null;
    menuFor = null;
    renderForm();
  }

  function init() {
    $('#placesBtn').addEventListener('click', () => ($('#placesSection').hidden ? open() : close()));
    $('#placesClose').addEventListener('click', close);
    wirePanel('placesSection', close);
    $('#placeNewBtn').addEventListener('click', () => edit());
    $('#placeCancel').addEventListener('click', () => {
      editing = null;
      render();
    });
    // Closed by its X, Esc or Back: nothing saved.
    $('#placeFormModal').addEventListener('modalclose', () => { editing = null; });
    $('#placeForm').addEventListener('submit', save);
    $('#placeHere').addEventListener('click', useHere);
    $('#placeIcon').addEventListener('click', async () => {
      if (!editing) return;
      const picked = await pickIcon(editing.icon, I18n.t('places.pickIcon', 'Pick an icon'));
      if (picked === null || !editing) return;
      editing.icon = picked;
      showFormIcon();
    });
    wireReorder($('#placesList'), (from, to) => {
      menuFor = null;
      move(from, to);
    });
    attachPlaceSearch($('#placeSearch'), $('#placeSearchAc'), choose, { recents: true });

    $('#placesList').addEventListener('click', (e) => {
      const go = e.target.closest('[data-place-go]');
      if (go) {
        const p = get(go.dataset.placeGo);
        if (!p) return;
        close();
        openNavAt('here', { label: p.name, lat: p.lat, lng: p.lng });
        return;
      }
      const menu = e.target.closest('[data-place-menu]');
      if (menu) {
        menuFor = menuFor === menu.dataset.placeMenu ? null : menu.dataset.placeMenu;
        toggleRowMenu($('#placesList'), menuFor);
        return;
      }
      const ed = e.target.closest('[data-place-edit]');
      if (ed) return edit(ed.dataset.placeEdit);
      const ic = e.target.closest('[data-place-icon]');
      if (ic) {
        const p = get(ic.dataset.placeIcon);
        if (!p || FIXED[p.key]) return;
        pickIcon(p.picked, I18n.t('places.iconFor', 'Icon for {place}', { place: p.name })).then((picked) => {
          if (picked === null) return;
          const now = get(p.key);
          if (!now) return;
          menuFor = null;
          set(now.key, { label: now.label, lat: now.lat, lng: now.lng, ...(now.stop && { stop: now.stop }), name: now.name === now.label ? '' : now.name, icon: picked });
        });
        return;
      }
      const sh = e.target.closest('[data-place-share]');
      if (sh) return share(sh.dataset.placeShare);
      const del = e.target.closest('[data-place-delete]');
      if (del) {
        const p = get(del.dataset.placeDelete);
        if (p && confirm(FIXED[p.key] ? I18n.t('places.clearConfirm', 'Clear your {place}?', { place: p.name.toLowerCase() }) : I18n.t('places.deleteConfirm', 'Delete {place} from your places?', { place: p.name }))) {
          menuFor = null;
          remove(p.key);
        }
      }
    });
  }

  window.Places = { init, open, all, get, at, set, remove, move, edit, nameNear, share, syncKey, syncList, clean, merge, setCustom, iconOf, cleanIcon, arrangeValue, cleanArrange, applyArrange, FIXED };
})();
