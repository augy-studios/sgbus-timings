// The icon picker: a window of the icons a saved place (js/places.js) or a favourites list
// (script.js) can wear, by category, as gftv-linktree's link icon picker. The icons are
// Lucide's (js/place-icons.js); Default is the place's pin or the list's star.
//
// IconPick.open({ title, current, fallback }) opens it over whatever's open and answers a
// Promise: the name picked ("utensils"), '' for Default, or null when it's closed unpicked.
// IconPick.label(id) is a category's name. Its search box finds icons by name, by their sets'
// tags (PlaceIcons.tags) and by their tabs' names, in step with the app's icon_pick.dart.
// Plain script: exports go on window.
(function () {
  // In step with the app's icon_pick.dart, and scripts/vendor-place-icons.mjs's categories.
  const CAT_WORDS = {
    general: () => I18n.t('icons.cat.general', 'General'),
    food: () => I18n.t('icons.cat.food', 'Food and drink'),
    shopping: () => I18n.t('icons.cat.shopping', 'Shopping'),
    health: () => I18n.t('icons.cat.health', 'Health'),
    study: () => I18n.t('icons.cat.study', 'School and work'),
    fun: () => I18n.t('icons.cat.fun', 'Sport and fun'),
    outdoors: () => I18n.t('icons.cat.outdoors', 'Outdoors and pets'),
    pets: () => I18n.t('icons.cat.pets', 'Pets and farm'),
    wild: () => I18n.t('icons.cat.wild', 'Wild animals'),
    birds: () => I18n.t('icons.cat.birds', 'Birds'),
    sea: () => I18n.t('icons.cat.sea', 'Sea life'),
    bugs: () => I18n.t('icons.cat.bugs', 'Bugs and reptiles'),
    pixel: () => I18n.t('icons.cat.pixel', 'Pixel animals'),
    pixplants: () => I18n.t('icons.cat.pixplants', 'Pixel plants'),
    love: () => I18n.t('icons.cat.love', 'Love and dates'),
    worship: () => I18n.t('icons.cat.worship', 'Places of worship'),
    travel: () => I18n.t('icons.cat.travel', 'Travel'),
    home: () => I18n.t('icons.cat.home', 'Home and errands'),
  };
  const label = (id) => (CAT_WORDS[id] ? CAT_WORDS[id]() : id);
  // Each icon's name read out, from its set's name for it: "ice-cream-cone" is "ice cream cone",
  // "tb-building-church" is "church", "lb-cow-head" is "cow". In step with the app's _spoken.
  const iconName = (name) => name.replace(/^(tb|ov|lb|ux|wi)-/, '').replace(/^(building|pest)-(?=.)/, '').replace(/-(\d+|head|face|animal)$/, '').replace(/-/g, ' ');

  // The icons a search finds, each once: every word typed is in its name, starts one of its
  // tags, or is in the name of a tab it's in. Sorted by how the first word matched, then in the
  // tabs' order: a word of its name starting with it ("fish"), a tag ("pet" for a dog), inside its
  // name ("goldfish"), then only a tab's name (the rest of "Pets and farm"). In step with the
  // app's iconSearch.
  function search(query) {
    const words = String(query).toLowerCase().trim().split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    const cats = window.PlaceIcons.CATEGORIES.map(([id, names]) => [label(id).toLowerCase(), names]);
    const seen = new Set();
    const ranks = [[], [], [], []];
    for (const [, names] of cats) {
      for (const name of names) {
        if (seen.has(name)) continue;
        seen.add(name);
        const spoken = iconName(name).toLowerCase();
        const tags = ` ${window.PlaceIcons.tags(name)}`;
        const tabs = cats.filter(([, list]) => list.includes(name)).map(([words]) => words).join(' | ');
        const how = (w) => (` ${spoken}`.includes(` ${w}`) ? 0 : tags.includes(` ${w}`) ? 1 : spoken.includes(w) ? 2 : tabs.includes(w) ? 3 : -1);
        if (words.some((w) => how(w) < 0)) continue;
        ranks[how(words[0])].push(name);
      }
    }
    return ranks.flat();
  }

  let answer = null; // the open Promise's resolve
  let state = { cat: 'all', current: '', query: '' };

  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

  function tile(name, picked) {
    return `<button type="button" class="iconTile${picked ? ' picked' : ''}" data-icon-pick="${esc(name)}" aria-pressed="${picked}" title="${esc(iconName(name))}" aria-label="${esc(iconName(name))}">${window.PlaceIcons.svg(name)}</button>`;
  }

  function render() {
    const cats = window.PlaceIcons.CATEGORIES;
    const searching = !!state.query.trim();
    $('#iconPickCats').classList.toggle('hidden', searching);
    if (searching) {
      const found = search(state.query);
      $('#iconPickGrid').innerHTML = found.length
        ? `<p class="iconPickHead">${esc(I18n.t('icons.results', 'Results'))}</p><div class="iconPickRow">${found.map((n) => tile(n, n === state.current)).join('')}</div>`
        : `<p class="iconPickNone">${esc(I18n.t('icons.none', 'No icon matches that. Try another word, such as a food or an animal.'))}</p>`;
      $('#iconPickDefault').classList.toggle('picked', !state.current);
      $('#iconPickDefault').setAttribute('aria-pressed', String(!state.current));
      return;
    }
    $('#iconPickCats').innerHTML = [['all', I18n.t('icons.cat.all', 'All')], ...cats.map(([id]) => [id, label(id)])]
      .map(([id, words]) => `<button type="button" class="tab${state.cat === id ? ' active' : ''}" data-icon-cat="${esc(id)}" aria-pressed="${state.cat === id}">${esc(words)}</button>`).join('');
    const shown = state.cat === 'all' ? cats : cats.filter(([id]) => id === state.cat);
    $('#iconPickGrid').innerHTML = shown.map(([id, names]) =>
      `<p class="iconPickHead">${esc(label(id))}</p><div class="iconPickRow">${names.map((n) => tile(n, n === state.current)).join('')}</div>`).join('');
    $('#iconPickDefault').classList.toggle('picked', !state.current);
    $('#iconPickDefault').setAttribute('aria-pressed', String(!state.current));
  }

  function done(value) {
    const resolve = answer;
    answer = null;
    if (resolve) resolve(value);
    closeModal('iconPickModal');
  }

  function open({ title, current = '', fallback = 'pin' } = {}) {
    if (answer) answer(null);
    state = { cat: 'all', current: window.PlaceIcons.has(current) ? current : '', query: '' };
    $('#iconPickSearch').value = '';
    $('#iconPickTitle').textContent = title || I18n.t('icons.pick', 'Pick an icon');
    $('#iconPickDefault').innerHTML = `${ico(fallback)} <span>${esc(I18n.t('icons.default', 'Default'))}</span>`;
    render();
    openModal('iconPickModal');
    $('#iconPickGrid').scrollTop = 0;
    return new Promise((resolve) => { answer = resolve; });
  }

  function init() {
    $('#iconPickCats').addEventListener('click', (e) => {
      const cat = e.target.closest('[data-icon-cat]');
      if (!cat) return;
      state.cat = cat.dataset.iconCat;
      render();
      $('#iconPickGrid').scrollTop = 0;
    });
    $('#iconPickGrid').addEventListener('click', (e) => {
      const t = e.target.closest('[data-icon-pick]');
      if (t) done(t.dataset.iconPick);
    });
    $('#iconPickDefault').addEventListener('click', () => done(''));
    $('#iconPickSearch').addEventListener('input', (e) => {
      state.query = e.target.value;
      render();
      $('#iconPickGrid').scrollTop = 0;
    });
    // Closed by its X, Esc or Back: nothing picked.
    $('#iconPickModal').addEventListener('modalclose', () => {
      const resolve = answer;
      answer = null;
      if (resolve) resolve(null);
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
  window.IconPick = { open, label, search };
})();
