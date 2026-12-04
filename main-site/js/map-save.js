// Singapore's map saved for offline, from Explorer's Save the map button (js/map.js): every
// OpenFreeMap vector tile over Singapore from the zoom the live map opens out to down to the
// closest OpenFreeMap goes, and what the map needs to draw them (its styles, sprites, the fonts
// for its labels, its world overview and MapLibre itself), so the live map shows the streets
// with no connection, on a trip or a walk.
//
// Within OpenFreeMap's terms for an app's offline download: at most MAX_TILES tiles and
// MAX_BYTES a download, and PARALLEL requests at a time. The tiles are counted before anything's
// fetched, with an estimate of their size from the tiles already seen, and the download can be
// cancelled; a first one cancelled keeps nothing. One that comes to MAX_BYTES stops there and
// keeps what it has, every zoom out first, so only the closest-in of some places is missing.
//
// The service worker fetches and keeps each tile (sw.js, "map-save-tile"), in SAVED_CACHE, apart
// from the tiles kept as they're seen, so it never trims one; it serves them from there, this
// week's as they are and any week's when the network can't be reached. Remove deletes them all.
//
// OpenFreeMap's tiles are at a new address every week (its TileJSON names them): the one used
// is kept with the download, and once a newer one's out, Update map fetches that week's, keeping
// the old until each is replaced.
//
// Or the bigger map (3 December 2026): uwuMaps' "Malaysia, Singapore and Brunei" pack, rebuilt
// monthly, the whole of it as uwuMaps keeps it, about 540 MB in its parts: the basemap (a PMTiles
// file of the same OpenMapTiles tiles), Overture's buildings, and uwuMaps' routing and search data.
// Each part comes through api/mappack.js in 4 MiB pieces kept in PACK_CACHE. sw.js reads a tile
// from the basemap (js/pmtiles-lite.js) when the network can't give one and the Singapore map
// hasn't it, so it covers Malaysia and Brunei too. A download stopped keeps its pieces, to carry on
// from; a newer build, or one saved without all its parts, is offered as Update.
//
// Window.MapSave = { open(), close() }. Plain script: exports go on window.
(function () {
  const $ = (sel) => document.querySelector(sel);

  const OFM = 'https://tiles.openfreemap.org';
  const TILEJSON = `${OFM}/planet`;
  // The same name as SAVED_MAP_CACHE in sw.js.
  const SAVED_CACHE = 'sgbus-map-saved';
  const VECTOR_CACHE = 'sgbus-vector';
  const META_KEY = 'sgbus_map_saved';
  // OpenFreeMap's limits for one offline download.
  const MAX_TILES = 3000;
  const MAX_BYTES = 50 * 1024 * 1024;
  const PARALLEL = 4;
  // Stopped this far short of MAX_BYTES, as the tiles already asked for are still coming in.
  const BYTES_MARGIN = 1024 * 1024;
  // Singapore and the Johor Bahru stops its buses cross to: the box js/nav.js and api/nav.js
  // take for Singapore, [south, west, north, east].
  const BOX = [1.15, 103.55, 1.5, 104.1];
  // MapLibre's zooms: the live map opens out to 9 (js/map-engine.js, MIN_ZOOM 10 in Leaflet's)
  // and OpenFreeMap's tiles go to 14, drawn closer in from those.
  const MIN_ZOOM = 9;
  const MAX_ZOOM = 14;
  // A tile's size when none have been seen yet to go by, from Singapore's at each zoom.
  const GUESS_TILE_BYTES = 40 * 1024;
  // The label fonts' ranges fetched: every one a label in Singapore's tiles has a letter from.
  // MapLibre draws Chinese, Japanese and Korean letters itself, but not the rest: offline, one
  // label with a letter from a range not saved (a shop's "・" or "（", a Tamil or Russian name)
  // leaves the whole tile it's in undrawn, buildings and all, from the zoom that label shows.
  // So: Latin and its accents, Greek, Cyrillic, Arabic, Devanagari and Bengali, Tamil, Thai,
  // Vietnamese, punctuation (’ – …), letterlike symbols (℃ ™), CJK punctuation (、。・ー), the
  // emoji selector and full-width forms (（），): 45 files over the three fonts, about 3 MB.
  const GLYPH_RANGES = [
    '0-255', '256-511', '512-767', '768-1023', '1024-1279', '1536-1791', '2304-2559', '2816-3071', '3584-3839',
    '7680-7935', '8192-8447', '8448-8703', '12288-12543', '65024-65279', '65280-65535',
  ];
  const RENDER_MS = 150;

  // The bigger map: the same name as PACK_CACHE in sw.js, and its meta { id, build, size, at, built }.
  const PACK_CACHE = 'sgbus-map-pack';
  const PACK_KEY = 'sgbus_map_pack';
  const PACK_PARALLEL = 3;

  let state = null; // the download under way: { total, done, bytes, sent, failed, cancelled, tooBig, update }
  let pack = null; // the bigger map's download under way: { starting, total, done, bytes, size, cancelled, update }
  let packInfo = null; // the newest build, from api/mappack.js: { id, name, build, built, size, part, archives }
  let packMessage = '';
  let newer = null; // this week's tiles, when they're newer than the ones saved
  let message = '';
  let estimate = null;
  let lastRender = 0;

  function meta() {
    try {
      return JSON.parse(localStorage.getItem(META_KEY) || 'null');
    } catch {
      return null;
    }
  }
  // data-map-saved on <html> while a map's saved, which index.html's head sets again before
  // first paint: offline, Explorer's button stays for it (style.css).
  function setMeta(m) {
    try {
      if (m) localStorage.setItem(META_KEY, JSON.stringify(m));
      else localStorage.removeItem(META_KEY);
    } catch { /* shown as not saved next time; the tiles still serve */ }
    document.documentElement.toggleAttribute('data-map-saved', !!(m || packMeta()));
  }

  function packMeta() {
    try {
      return JSON.parse(localStorage.getItem(PACK_KEY) || 'null');
    } catch {
      return null;
    }
  }
  function setPackMeta(m) {
    try {
      if (m) localStorage.setItem(PACK_KEY, JSON.stringify(m));
      else localStorage.removeItem(PACK_KEY);
    } catch { /* shown as not saved next time; the pack still serves */ }
    document.documentElement.toggleAttribute('data-map-saved', !!(m || meta()));
    // sw.js opens the pack afresh, and the map's edges follow (js/map-engine.js).
    navigator.serviceWorker?.controller?.postMessage({ type: 'map-pack-changed' });
    window.dispatchEvent(new Event('sgbus:map-pack'));
  }

  // ---------- counting ----------

  const tileX = (lng, z) => Math.floor(((lng + 180) / 360) * 2 ** z);
  const tileY = (lat, z) => {
    const r = (lat * Math.PI) / 180;
    return Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** z);
  };

  // Every tile over the box at zooms `from` to `to`, from a {z}/{x}/{y} template.
  function tilesFor(template, from, to) {
    const out = [];
    const [s, w, n, e] = BOX;
    for (let z = from; z <= to; z++) {
      for (let x = tileX(w, z); x <= tileX(e, z); x++) {
        for (let y = tileY(n, z); y <= tileY(s, z); y++) out.push(template.replace('{z}', z).replace('{x}', x).replace('{y}', y));
      }
    }
    return out;
  }

  const vectorCount = () => tilesFor('{z}/{x}/{y}', MIN_ZOOM, MAX_ZOOM).length;

  // The tiles' likely size, from the tiles kept as they're seen (sw.js), or a guess.
  async function estimateBytes(count) {
    let each = GUESS_TILE_BYTES;
    try {
      if (await caches.has(VECTOR_CACHE)) {
        const cache = await caches.open(VECTOR_CACHE);
        const keys = (await cache.keys()).slice(-40);
        const sizes = await Promise.all(keys.map(async (k) => (await (await cache.match(k))?.blob())?.size || 0));
        const seen = sizes.filter(Boolean);
        if (seen.length >= 10) each = seen.reduce((a, b) => a + b, 0) / seen.length;
      }
    } catch { /* the guess */ }
    return Math.round(count * each);
  }

  const mb = (bytes) => `${(bytes / 1024 / 1024).toFixed(bytes < 10 * 1024 * 1024 ? 1 : 0)} MB`;
  const day = (ms) => new Date(ms).toLocaleDateString(I18n.lang() === 'en' ? 'en-SG' : I18n.lang(), { day: 'numeric', month: 'short', year: 'numeric' });

  // ---------- fetching ----------

  // This week's tiles, from OpenFreeMap's TileJSON, asked of the network (sw.js otherwise
  // answers it from its copy first).
  async function thisWeek() {
    const r = await fetch(TILEJSON, { cache: 'no-cache' });
    if (!r.ok) throw new Error(`OpenFreeMap replied ${r.status}`);
    const tj = await r.json();
    const template = tj.tiles?.[0];
    if (!template) throw new Error("OpenFreeMap's TileJSON names no tiles");
    return { template, maxzoom: Math.min(MAX_ZOOM, tj.maxzoom ?? MAX_ZOOM) };
  }

  // What the map needs besides the vector tiles, all fetched through sw.js, which keeps them
  // (MAP_CACHE): the styles, their sprites, the fonts for their labels, the world overview's
  // tiles over Singapore, and MapLibre. Each [url, isTile].
  async function extrasFor(styles) {
    const urls = new Set([TILEJSON, ...(window.MapEngine?.files || [])]);
    const tiles = new Set();
    for (const style of styles) {
      urls.add(style.url);
      const s = style.json;
      const sprites = typeof s.sprite === 'string' ? [s.sprite] : (s.sprite || []).map((x) => x.url);
      for (const sp of sprites) for (const suffix of ['.json', '.png', '@2x.json', '@2x.png']) urls.add(`${sp}${suffix}`);
      const stacks = new Set();
      for (const layer of s.layers || []) {
        let font = layer.layout?.['text-font'];
        if (Array.isArray(font) && font[0] === 'literal') font = font[1];
        if (Array.isArray(font) && font.length && font.every((f) => typeof f === 'string')) stacks.add(font.join(','));
      }
      if (s.glyphs) for (const stack of stacks) for (const range of GLYPH_RANGES) urls.add(s.glyphs.replace('{fontstack}', stack).replace('{range}', range));
      // A raster source (the world overview) at the closest zoom it goes, which the map draws
      // closer in from.
      for (const src of Object.values(s.sources || {})) {
        if (src.type === 'raster' && src.tiles?.[0]) for (const t of tilesFor(src.tiles[0], src.maxzoom ?? 6, src.maxzoom ?? 6)) tiles.add(t);
      }
    }
    return [...[...urls].map((u) => [u, false]), ...[...tiles].map((u) => [u, true])];
  }

  // One vector tile fetched and kept by sw.js: { ok, bytes, fetched }, `fetched` false when this
  // week's was kept already.
  function saveTile(url) {
    return new Promise((resolve) => {
      const channel = new MessageChannel();
      channel.port1.onmessage = ({ data }) => resolve(data);
      navigator.serviceWorker.controller.postMessage({ type: 'map-save-tile', url }, [channel.port2]);
    });
  }

  async function download() {
    if (state) return;
    message = '';
    if (!navigator.serviceWorker?.controller) {
      message = I18n.t("mapSave.noSw", "Saving the map needs the app's offline support, which isn't on here yet. Reload the app and try again.");
      return render();
    }
    if (window.Offline?.on()) {
      message = I18n.t('mapSave.offline', 'Saving the map needs a connection.');
      return render();
    }
    const had = meta();
    state = { total: 0, done: 0, bytes: 0, sent: 0, failed: 0, cancelled: false, tooBig: false, update: !!had, starting: true };
    render(true);
    try {
      const week = await thisWeek();
      const styles = await Promise.all((window.MapEngine?.styles || []).map(async (url) => {
        const r = await fetch(url);
        if (!r.ok) throw new Error(`OpenFreeMap replied ${r.status}`);
        return { url, json: await r.json() };
      }));
      const vector = tilesFor(week.template, MIN_ZOOM, week.maxzoom);
      const extras = await extrasFor(styles);
      const tileCount = vector.length + extras.filter(([, isTile]) => isTile).length;
      if (tileCount > MAX_TILES) throw new Error(I18n.t("mapSave.tooMany", "That's {n} tiles, more than the {max} OpenFreeMap allows in one download.", { n: tileCount, max: MAX_TILES }));
      Object.assign(state, { total: vector.length + extras.length, starting: false });
      render(true);

      // PARALLEL at a time, the extras through the page's own fetch (sw.js keeps them), then the
      // tiles through sw.js's map-save-tile, furthest out first; each tried twice.
      const jobs = [...extras.map(([url]) => ['extra', url]), ...vector.map((url) => ['tile', url])];
      let next = 0;
      const one = async ([kind, url]) => {
        if (kind === 'tile') return saveTile(url);
        const r = await fetch(url);
        if (!r.ok) return { ok: false };
        const bytes = (await r.blob()).size;
        // Only what comes from OpenFreeMap counts towards its limit: not MapLibre, the site's own.
        const sent = url.startsWith(OFM) ? Number(r.headers.get('content-length')) || bytes : 0;
        return { ok: true, bytes, sent };
      };
      const worker = async () => {
        while (!state.cancelled && !state.tooBig && next < jobs.length) {
          const job = jobs[next++];
          let r = await one(job).catch(() => ({ ok: false }));
          if (!r.ok && !state.cancelled) r = await one(job).catch(() => ({ ok: false }));
          state.done++;
          if (!r.ok) state.failed++;
          else {
            state.bytes += r.bytes || 0;
            state.sent += r.sent || 0;
          }
          if (state.sent >= MAX_BYTES - BYTES_MARGIN) state.tooBig = true;
          render();
        }
      };
      await Promise.all(Array.from({ length: PARALLEL }, worker));

      const run = state;
      state = null;
      if (run.cancelled) {
        // A first download cancelled keeps nothing; an update keeps what it had, the weeks mixed.
        if (!run.update) await caches.delete(SAVED_CACHE);
        message = run.update ? I18n.t('mapSave.updateCancelled', 'Update cancelled. The map saved before is still there.') : I18n.t('mapSave.cancelled', 'Cancelled. Nothing was kept.');
        return render(true);
      }
      // Stopped at MAX_BYTES: kept as it is, without offering to fetch the rest.
      const capped = run.tooBig ? run.total - run.done : 0;
      setMeta({ tiles: week.template, at: Date.now(), bytes: run.bytes, count: vector.length, missing: run.failed, capped });
      newer = null;
      message = capped
        ? I18n.t("mapSave.capped", "The map came near {mb}, OpenFreeMap's limit for one download, so it stopped there: the closest-in view of some places isn't saved.", { mb: mb(MAX_BYTES) })
        : run.failed ? I18n.t("mapSave.someFailed", "{n} of its {total} parts couldn't be saved. Try again to fill them in.", { n: run.failed, total: run.total }) : '';
    } catch (err) {
      const run = state;
      state = null;
      if (run && !run.update) await caches.delete(SAVED_CACHE).catch(() => {});
      message = I18n.t("mapSave.failed", "Couldn't save the map: {why}", { why: err.message });
    }
    render(true);
  }

  async function remove() {
    if (state) return;
    await caches.delete(SAVED_CACHE).catch(() => {});
    setMeta(null);
    newer = null;
    message = I18n.t('mapSave.removed', 'Removed. The map keeps what you look at, as before.');
    render(true);
  }

  // Whether OpenFreeMap has a newer week's tiles than the ones saved. Nothing, offline.
  async function checkWeek() {
    const m = meta();
    if (!m || window.Offline?.on() || navigator.onLine === false) return;
    try {
      const week = await thisWeek();
      newer = week.template !== m.tiles ? week.template : null;
      render(true);
    } catch { /* asked again next time it's opened */ }
  }

  // ---------- the bigger map ----------

  // A piece of the basemap at /__pack/<id>/<build>/<n>, where sw.js reads it, and of any other
  // part at /__pack/<id>/<build>/<archive>/<n>.
  const pieceUrl = (id, build, n, archive = 'base') => (archive === 'base' ? `/__pack/${id}/${build}/${n}` : `/__pack/${id}/${build}/${archive}/${n}`);

  async function packCatalogue() {
    const r = await fetch('/api/mappack', { cache: 'no-cache' });
    if (!r.ok) throw new Error(I18n.t('mapSave.packDown', "uwuMaps' map isn't answering right now"));
    const info = await r.json();
    // Every part, the basemap first: { name, size }.
    if (!Array.isArray(info.archives) || !info.archives.length) info.archives = [{ name: 'base', size: info.size }];
    return info;
  }

  async function downloadPack() {
    if (pack || state) return;
    packMessage = '';
    if (!navigator.serviceWorker?.controller) {
      packMessage = I18n.t("mapSave.noSw", "Saving the map needs the app's offline support, which isn't on here yet. Reload the app and try again.");
      return render(true);
    }
    if (window.Offline?.on()) {
      packMessage = I18n.t('mapSave.offline', 'Saving the map needs a connection.');
      return render(true);
    }
    pack = { starting: true, total: 0, done: 0, bytes: 0, size: 0, cancelled: false, update: !!packMeta() };
    render(true);
    try {
      const info = await packCatalogue();
      packInfo = info;
      // Room for it, and asked to be kept: a phone short of space can clear a site's storage.
      const room = await navigator.storage?.estimate?.().catch(() => null);
      if (room?.quota && room.quota - room.usage < info.size * 1.05) {
        throw new Error(I18n.t('mapSave.noRoom', 'there isn\'t room for it on this device: it needs about {mb}', { mb: mb(info.size) }));
      }
      navigator.storage?.persist?.().catch(() => {});
      // What the map draws with besides its tiles, as the Singapore download keeps them (sw.js
      // keeps each as it's fetched). Best done, not needed: one already seen is kept already.
      try {
        const styles = await Promise.all((window.MapEngine?.styles || []).map(async (url) => {
          const r = await fetch(url);
          if (!r.ok) throw new Error(`OpenFreeMap replied ${r.status}`);
          return { url, json: await r.json() };
        }));
        const extras = (await extrasFor(styles)).map(([url]) => url);
        for (let i = 0; i < extras.length && !pack.cancelled; i += 4) await Promise.all(extras.slice(i, i + 4).map((url) => fetch(url).catch(() => null)));
      } catch { /* the map's own, kept as it's used */ }

      // Every piece of every part, the basemap's first: [archive, n, its size].
      const jobs = info.archives.flatMap(({ name, size }) => Array.from({ length: Math.ceil(size / info.part) }, (_, n) => [name, n, Math.min(info.part, size - n * info.part)]));
      const total = jobs.length;
      Object.assign(pack, { starting: false, total, size: info.size });
      render(true);
      const cache = await caches.open(PACK_CACHE);
      const have = new Set((await cache.keys()).map((k) => new URL(k.url).pathname));
      let next = 0;
      let failure = null;
      const piece = async (archive, n, i) => {
        const url = `/api/mappack?part=${n}&v=${info.build}${archive === 'base' ? '' : `&a=${archive}`}`;
        let r = await fetch(url).catch(() => null);
        if (!r?.ok && r?.status !== 409) r = await fetch(url).catch(() => null);
        if (r?.status === 409) throw new Error(I18n.t('mapSave.rebuilt', 'the map was rebuilt as it came. Download it again.'));
        if (!r?.ok) throw new Error(I18n.t('mapSave.pieceFailed', 'part {n} of {total} didn\'t come', { n: i + 1, total }));
        return r.arrayBuffer();
      };
      const worker = async () => {
        while (!pack.cancelled && !failure && next < total) {
          const i = next++;
          const [archive, n, size] = jobs[i];
          const key = pieceUrl(info.id, info.build, n, archive);
          if (!have.has(key)) {
            try {
              const buf = await piece(archive, n, i);
              await cache.put(key, new Response(buf, { headers: { 'content-type': 'application/octet-stream' } }));
            } catch (err) {
              failure = err;
              return;
            }
          }
          pack.done++;
          pack.bytes += size;
          render();
        }
      };
      await Promise.all(Array.from({ length: PACK_PARALLEL }, worker));
      const run = pack;
      pack = null;
      if (failure) throw failure;
      if (run.cancelled) {
        packMessage = I18n.t('mapSave.packStopped', 'Stopped. What came is kept: download it again to carry on from there.');
        return render(true);
      }
      // sw.js reads the basemap by this: its size and pieces'.
      const base = info.archives.find((x) => x.name === 'base');
      await cache.put(pieceUrl(info.id, info.build, 'complete'), new Response(JSON.stringify({ size: base.size, part: info.part, archives: info.archives }), { headers: { 'content-type': 'application/json' } }));
      // An older build's pieces go, once this one's whole.
      for (const k of await cache.keys()) {
        if (!new URL(k.url).pathname.startsWith(`/__pack/${info.id}/${info.build}/`)) await cache.delete(k);
      }
      setPackMeta({ id: info.id, build: info.build, size: info.size, built: info.built, at: Date.now() });
      packMessage = '';
    } catch (err) {
      pack = null;
      packMessage = I18n.t('mapSave.failed', "Couldn't save the map: {why}", { why: err.message });
    }
    render(true);
  }

  async function removePack() {
    if (pack) return;
    await caches.delete(PACK_CACHE).catch(() => {});
    setPackMeta(null);
    packMessage = I18n.t('mapSave.removed', 'Removed. The map keeps what you look at, as before.');
    render(true);
  }

  // The newest build's size, and whether it's newer than the one saved. Nothing, offline.
  async function checkPack() {
    if (window.Offline?.on() || navigator.onLine === false) return;
    try {
      packInfo = await packCatalogue();
      render(true);
    } catch { /* asked again next time it's opened */ }
  }

  function packHtml() {
    const m = packMeta();
    const say = packMessage ? `<p class="mapSaveMsg">${escapeHtml(packMessage)}</p>` : '';
    const head = `<p class="mapSaveHeadline"><b>${escapeHtml(I18n.t('mapSave.packTitle', 'Malaysia, Singapore and Brunei'))}</b></p>`;
    if (pack) {
      return head + (pack.starting
        ? `<p>${escapeHtml(I18n.t('mapSave.packStarting', 'Getting ready…'))}</p>`
        : `<p>${escapeHtml(I18n.t('mapSave.packSaving', 'Saving the map… {got} of {mb}', { got: mb(pack.bytes), mb: mb(pack.size) }))}</p>` +
          `<progress max="${pack.total}" value="${pack.done}"></progress>`) +
        `<div class="mapActions"><button type="button" class="iconBtn" data-map-pack="cancel">${ico('close')} ${escapeHtml(I18n.t('mapSave.packStop', 'Stop'))}</button></div>`;
    }
    if (m) {
      // A newer build, or the same one now with more parts than were saved (before every part came).
      const newer = packInfo && (packInfo.build !== m.build || packInfo.size !== m.size) ? packInfo : null;
      return head + say +
        `<p>${ico('download')} <b>${escapeHtml(I18n.t('mapSave.saved', 'Map saved for offline'))}</b> (${escapeHtml(day(m.at))}, ${escapeHtml(mb(m.size))})</p>` +
        (newer ? `<p class="mapSaveMsg">${escapeHtml(I18n.t('mapSave.packNewer', "uwuMaps has rebuilt it since. Update to get the newer one; the one saved still works offline meanwhile."))}</p>` : '') +
        `<div class="mapActions">` +
        (newer ? `<button type="button" class="btn" data-map-pack="download">${ico('sync')} ${escapeHtml(I18n.t('mapSave.update', 'Update map'))}</button>` : '') +
        `<button type="button" class="iconBtn" data-map-pack="remove">${ico('close')} ${escapeHtml(I18n.t('mapSave.remove', 'Remove'))}</button></div>`;
    }
    return head + say +
      `<p>${escapeHtml(I18n.t('mapSave.packIntro', "Or the whole of Malaysia, Singapore and Brunei, from uwuMaps' map, rebuilt each month: for a trip across the Causeway or further."))}</p>` +
      `<p class="mapSaveMsg">${escapeHtml(I18n.t('mapSave.packSize', 'About {mb}. Best on Wi-Fi.', { mb: packInfo ? mb(packInfo.size) : '540 MB' }))}</p>` +
      `<div class="mapActions"><button type="button" class="btn" data-map-pack="download">${ico('download')} ${escapeHtml(I18n.t('mapSave.packDownload', 'Download Malaysia, Singapore and Brunei'))}</button></div>`;
  }

  // ---------- the sheet ----------

  function render(now = false) {
    const body = $('#mapSaveBody');
    if (!body || $('#mapSaveSheet').hidden) return;
    // At most every RENDER_MS while it's going.
    if (!now && (state || pack) && Date.now() - lastRender < RENDER_MS) return;
    lastRender = Date.now();
    body.innerHTML = `<div class="mapSavePart">${singaporeHtml()}</div><div class="mapSavePart">${packHtml()}</div>`;
  }

  // Singapore's own, tile by tile from OpenFreeMap.
  function singaporeHtml() {
    const m = meta();
    const head = `<p class="mapSaveHeadline"><b>${escapeHtml(I18n.t('mapSave.sgTitle', 'Just Singapore'))}</b></p>`;
    const say = message ? `<p class="mapSaveMsg">${escapeHtml(message)}</p>` : '';
    if (state) {
      return head + (state.starting
        ? `<p>${escapeHtml(I18n.t('mapSave.counting', 'Counting the tiles…'))}</p>`
        : `<p>${escapeHtml(state.update ? I18n.t('mapSave.updating', 'Updating the map… {done} of {total}', { done: state.done, total: state.total }) : I18n.t('mapSave.saving', 'Saving the map… {done} of {total}', { done: state.done, total: state.total }))} · ${mb(state.bytes)}</p>` +
          `<progress max="${state.total}" value="${state.done}"></progress>` +
          `<div class="mapActions"><button type="button" class="iconBtn" data-map-save="cancel">${ico('close')} ${escapeHtml(I18n.t('common.cancel', 'Cancel'))}</button></div>`);
    }
    if (m) {
      return head + say +
        `<p>${ico('download')} <b>${escapeHtml(I18n.t('mapSave.saved', 'Map saved for offline'))}</b> (${escapeHtml(day(m.at))}, ${escapeHtml(mb(m.bytes))})</p>` +
        (m.capped && !message ? `<p class="mapSaveMsg">${escapeHtml(I18n.t("mapSave.cappedNote", "It stopped at OpenFreeMap's {mb} limit, so the closest-in view of some places isn't saved.", { mb: mb(MAX_BYTES) }))}</p>` : '') +
        (newer ? `<p class="mapSaveMsg">${escapeHtml(I18n.t('mapSave.newer', 'OpenFreeMap has a newer map out. Update to get it; the one saved still works offline meanwhile.'))}</p>` : '') +
        `<div class="mapActions">` +
        (newer || m.missing ? `<button type="button" class="btn" data-map-save="download">${ico('sync')} ${escapeHtml(newer ? I18n.t('mapSave.update', 'Update map') : I18n.t('common.tryAgain', 'Try again'))}</button>` : '') +
        `<button type="button" class="iconBtn" data-map-save="remove">${ico('close')} ${escapeHtml(I18n.t('mapSave.remove', 'Remove'))}</button></div>`;
    }
    const count = vectorCount();
    return head + say +
      `<p>${escapeHtml(I18n.t("mapSave.intro", "Keep Singapore's map on this phone, so the live map shows the streets with no connection, on a trip or a walk."))}</p>` +
      `<p class="mapSaveMsg">${escapeHtml(I18n.t('mapSave.size', '{n} tiles from OpenFreeMap, about {mb}. Best on Wi-Fi.', { n: count, mb: estimate == null ? '…' : mb(estimate) }))}</p>` +
      `<div class="mapActions"><button type="button" class="btn" data-map-save="download">${ico('download')} ${escapeHtml(I18n.t('mapSave.download', 'Download the Singapore map'))}</button></div>`;
  }

  function open() {
    $('#mapSaveSheet').hidden = false;
    $('#mapPanel').classList.add('mapSaveOpen');
    $('#mapSave').setAttribute('aria-expanded', 'true');
    if (!state) message = '';
    render(true);
    if (estimate == null) estimateBytes(vectorCount()).then((b) => { estimate = b; render(true); });
    checkWeek();
    checkPack();
  }

  function close() {
    $('#mapSaveSheet').hidden = true;
    $('#mapPanel').classList.remove('mapSaveOpen');
    $('#mapSave').setAttribute('aria-expanded', 'false');
  }

  function init() {
    document.documentElement.toggleAttribute('data-map-saved', !!(meta() || packMeta()));
    $('#mapSave').addEventListener('click', () => ($('#mapSaveSheet').hidden ? open() : close()));
    $('#mapSaveClose').addEventListener('click', close);
    $('#mapSaveBody').addEventListener('click', (e) => {
      const action = e.target.closest('[data-map-save]')?.dataset.mapSave;
      if (action === 'download') download();
      else if (action === 'remove') remove();
      else if (action === 'cancel' && state) {
        state.cancelled = true;
        render(true);
      }
      const packAction = e.target.closest('[data-map-pack]')?.dataset.mapPack;
      if (packAction === 'download') downloadPack();
      else if (packAction === 'remove') removePack();
      else if (packAction === 'cancel' && pack) {
        pack.cancelled = true;
        render(true);
      }
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();

  window.MapSave = { open, close, saved: () => !!(meta() || packMeta()), busy: () => !!(state || pack) };
})();
