// What the live map (js/map.js) draws with: MapLibre GL over OpenFreeMap's vector tiles, with
// the buildings in 3D, or failing that Leaflet over OpenStreetMap's own. Either way js/map.js
// asks for the same few things: lines, dots, discs and shapes in groups, the view, and turning.
//
//   MapEngine.open(el, hooks)  the map in `el`, once its code is in: a promise of the engine
//
// MapLibre (vendor/maplibre-4.7.1, 211 KB gzipped, only fetched when the map's first opened):
// - Styles: OpenFreeMap's Liberty in light mode, its Dark in dark mode with Liberty's 3D
//   buildings added (Dark has none). Two fingers dragged up or down tilt the map, and the
//   buildings stand up from zoom 15 or so; two fingers twisted turn it.
// - OpenStreetMap as the fallback: if OpenFreeMap's style doesn't come, or its tiles keep
//   failing while the phone's online, the map changes to OpenStreetMap's raster tiles (darkened
//   in dark mode) for the rest of this page view.
// - What it draws for js/map.js goes in three GeoJSON sources over the style, put back
//   whenever the style changes.
// Leaflet (vendor/leaflet) where there's no WebGL at all, or MapLibre won't start: the map as it
// was before, flat, north up, without turning.
//
// mark(group, at, { html, anchor, z }) puts HTML over the map at a point (js/map-marks.js: a
// trip's pins, a stop's speech bubble, you on what you're riding), `anchor` 'bottom' or 'center'
// on the point; it never takes a tap, which goes to the map under it (but for a bus on its route,
// js/map-route.js, a button). A dot's `far` is its radius zoomed out, for a route's many stops,
// growing to `radius` closer in; Leaflet keeps to `radius`.
//
// Explorer's stops and stations (js/map.js) are dots of their own, pois(list): every station
// from zoom 11, every stop from zoom 15. An interchange is a pill instead, its lines' colours
// side by side, left to right in the order js/map.js gives them. A tap on one, or on a dot drawn with a `pick`, goes to
// hooks.onPick(pick); a tap on the map elsewhere to hooks.onBlank(); hooks.onMove() as it moves,
// for a card kept on its dot (js/map-card.js), and hooks.onMoveEnd() once it stops; bounds() is
// what's in view then, [[south, west], [north, east]].
//
// Explorer's MRT and LRT lines, rails(list), go under those dots and over the map's own: each
// line's track in its colour, a little wider the closer in, edged in white so a dark line still
// shows on the dark map.
//
// Explorer's campus shuttles (js/campus.js), shuttles(list), go over the MRT's lines and under
// the dots: each route in its colour, thinner than a train line so the two aren't mistaken,
// edged in white the same way. credit(html) puts the credit for what's in view in the map's
// attribution, apart from the lines, so it changes without drawing them again. A campus stop
// LTA hasn't got is a poi of kind 'campus' (pois), a stop's dot edged in its university's colour,
// from zoom 14. A discontinued shuttle (`muted`, help desk #22) is dashed, over its white edge.
//
// Everything's cached by sw.js: the library, the styles, fonts, sprites and every tile seen.
//
// Zooms here are Leaflet's (OpenStreetMap's 256-pixel tiles): MapLibre's are one less for the
// same scale, and this turns them.
// Plain script: exports go on window.
(function () {
  // Reduced motion (help desk #6): the map jumps rather than glides.
  const still = () => !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  const ML_JS = '/vendor/maplibre-4.7.1/maplibre-gl.js';
  const ML_CSS = '/vendor/maplibre-4.7.1/maplibre-gl.css';
  const LEAFLET_JS = '/vendor/leaflet/leaflet.js';
  const LEAFLET_CSS = '/vendor/leaflet/leaflet.css';

  const OFM = 'https://tiles.openfreemap.org';
  const STYLE_LIGHT = `${OFM}/styles/liberty`;
  const STYLE_DARK = `${OFM}/styles/dark`;
  const OSM = {
    url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors',
    maxZoom: 19,
  };
  // Over Singapore and a little round it, [[south, west], [north, east]].
  const BOUNDS = [[0.9, 103.2], [1.8, 104.5]];
  const MIN_ZOOM = 10;
  // With the bigger offline map saved (js/map-save.js, sgbus_map_pack), all of Malaysia, Singapore
  // and Brunei, the pack's bounds, and zoomed out to see them. In step with the app's LiveMap.edges
  // (live_map.dart), whose zooms are one less. The 'sgbus:map-pack' event: saved or removed.
  const WIDE_BOUNDS = [[0.7, 99], [7.6, 119.5]];
  const WIDE_MIN_ZOOM = 5;
  function edges() {
    let saved = false;
    try { saved = !!JSON.parse(localStorage.getItem('sgbus_map_pack') || 'null')?.build; } catch { /* not saved */ }
    return saved ? { bounds: WIDE_BOUNDS, minZoom: WIDE_MIN_ZOOM } : { bounds: BOUNDS, minZoom: MIN_ZOOM };
  }
  // OpenFreeMap's style not in by then, or this many of its tiles failing in a row online:
  // OpenStreetMap instead.
  const STYLE_WAIT_MS = 10 * 1000;
  const FAILS_TO_FALL_BACK = 6;
  const TILE_RETRY_MS = 10 * 1000;
  // Drawn above everything else in its group: lines, then stops, marks and you.
  const ORDER = { lines: 0, stops: 1, marks: 2, me: 3 };
  // Explorer's dots: stations from here, stops from closer in (Leaflet's zooms).
  const POI_STATION_ZOOM = 11;
  const POI_STOP_ZOOM = 15;
  const POI_CAMPUS_ZOOM = 14;
  const STOP_DOT = { fill: '#ffffff', stroke: '#1f9d55' };
  // A station's ring for how crowded it is now (js/crowd.js, COLOURS; keep in step): low,
  // moderate, high.
  const CROWD_RING = { l: '#1e9e4a', m: '#e0a100', h: '#d93025' };
  // A station with a lift out of service (js/lifts.js): a dark badge at its top right, edged white.
  const LIFT_BADGE = { fill: '#1f2937', edge: '#ffffff' };
  // A stop some bus is skipping now (js/skips.js): a no-entry sign over its dot, seen from further
  // out than the stops are.
  const POI_SKIP_ZOOM = 12;
  const SKIP_SIGN = { fill: '#b42318', edge: '#ffffff' };
  const SKIP_H = 24;
  function skipCanvas(h, ratio) {
    const c = document.createElement('canvas');
    c.width = c.height = Math.round(h * ratio);
    const g = c.getContext('2d');
    g.scale(ratio, ratio);
    const disc = (r, colour) => { g.fillStyle = colour; g.beginPath(); g.arc(h / 2, h / 2, r, 0, 2 * Math.PI); g.fill(); };
    disc(h / 2, SKIP_SIGN.edge);
    disc(h / 2 - h / 12, SKIP_SIGN.fill);
    g.fillStyle = SKIP_SIGN.edge;
    g.fillRect(h * 0.24, h * 0.41, h * 0.52, h * 0.18);
    return c;
  }
  // An interchange's pill: as tall as a station's dot with its white edge, and longer by 60% of
  // that for each line after the first. MapLibre's is drawn this tall and scaled down with the
  // zoom, its edge 2px where a dot's is 17px across, as at zoom 15.
  const PILL_H = 24;
  const pillWidth = (n, h) => h * (1 + 0.6 * (n - 1));

  // The pill on a canvas, `h` CSS pixels tall, drawn `ratio` times as big for sharp screens.
  function pillCanvas(colours, h, edge, ratio) {
    const w = pillWidth(colours.length, h);
    const c = document.createElement('canvas');
    c.width = Math.round(w * ratio);
    c.height = Math.round(h * ratio);
    const g = c.getContext('2d');
    g.scale(ratio, ratio);
    const shape = (x, y, pw, ph) => {
      const r = ph / 2;
      g.beginPath();
      g.arc(x + r, y + r, r, Math.PI / 2, (3 * Math.PI) / 2);
      g.arc(x + pw - r, y + r, r, -Math.PI / 2, Math.PI / 2);
      g.closePath();
    };
    shape(0, 0, w, h);
    g.fillStyle = '#ffffff';
    g.fill();
    shape(edge, edge, w - 2 * edge, h - 2 * edge);
    g.clip();
    // Split on a slant, as the colours are on the MRT's signs: each boundary leans right, `lean`
    // either side of its middle. The ends run past the pill, and each colour a little past its
    // share, so no seam shows between them.
    const seg = (w - 2 * edge) / colours.length;
    const lean = h * 0.2;
    colours.forEach((colour, i) => {
      const x0 = i === 0 ? -h : edge + i * seg;
      const x1 = i === colours.length - 1 ? w + h : edge + (i + 1) * seg + 0.5;
      g.fillStyle = colour;
      g.beginPath();
      g.moveTo(x0 + lean, 0);
      g.lineTo(x1 + lean, 0);
      g.lineTo(x1 - lean, h);
      g.lineTo(x0 - lean, h);
      g.closePath();
      g.fill();
    });
    return c;
  }
  const pillRatio = () => Math.max(2, Math.ceil(window.devicePixelRatio || 1));
  // MapLibre's name for a pill's image, and the colours back from it.
  const pillId = (colours) => `sg-pill-${colours.map((c) => c.slice(1)).join('-')}`;
  const pillColours = (id) => id.slice('sg-pill-'.length).split('-').map((c) => `#${c}`);
  // Explorer's lines, at Leaflet's zooms: [zoom, px] for the line itself, its edge one each
  // side more. Thin enough out at the island not to hide the streets, and under a station's dot
  // close in.
  const RAIL_WIDTHS = [[11, 2], [13, 3], [15, 4], [19, 7]];
  const railWidth = (z) => {
    const at = RAIL_WIDTHS.findIndex(([zz]) => z <= zz);
    if (at === -1) return RAIL_WIDTHS[RAIL_WIDTHS.length - 1][1];
    if (at === 0) return RAIL_WIDTHS[0][1];
    const [[z0, w0], [z1, w1]] = [RAIL_WIDTHS[at - 1], RAIL_WIDTHS[at]];
    return w0 + ((z - z0) / (z1 - z0)) * (w1 - w0);
  };
  // A campus shuttle's line, as RAIL_WIDTHS: thinner than a train line at every zoom.
  const SHUTTLE_WIDTHS = [[11, 1], [13, 1.5], [15, 2.5], [19, 4.5]];
  const shuttleWidth = (z) => {
    const at = SHUTTLE_WIDTHS.findIndex(([zz]) => z <= zz);
    if (at === -1) return SHUTTLE_WIDTHS[SHUTTLE_WIDTHS.length - 1][1];
    if (at === 0) return SHUTTLE_WIDTHS[0][1];
    const [[z0, w0], [z1, w1]] = [SHUTTLE_WIDTHS[at - 1], SHUTTLE_WIDTHS[at]];
    return w0 + ((z - z0) / (z1 - z0)) * (w1 - w0);
  };

  function load(js, css) {
    return new Promise((resolve, reject) => {
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = css;
      document.head.appendChild(link);
      const script = document.createElement('script');
      script.src = js;
      script.onload = resolve;
      script.onerror = () => reject(new Error("Couldn't load the map. Check your connection and try again."));
      document.head.appendChild(script);
    });
  }

  function hasWebGL() {
    try {
      const c = document.createElement('canvas');
      return !!(c.getContext('webgl2') || c.getContext('webgl'));
    } catch {
      return false;
    }
  }

  const dark = () => document.documentElement.getAttribute('data-mode') === 'dark';

  // ---------- MapLibre ----------

  // OpenFreeMap's Dark, with Liberty's 3D buildings in its colours, over its flat ones.
  const BUILDINGS_3D = {
    id: 'building-3d', type: 'fill-extrusion', source: 'openmaptiles', 'source-layer': 'building', minzoom: 14,
    paint: {
      'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0], 'fill-extrusion-color': 'hsl(240,4%,16%)',
      'fill-extrusion-height': ['coalesce', ['get', 'render_height'], 0], 'fill-extrusion-opacity': 0.85,
    },
  };
  function addBuildings(map) {
    const layers = map.getStyle()?.layers || [];
    if (!map.getSource('openmaptiles')) return;
    // Liberty's own: a building with no height counts as flat, rather than a warning.
    if (map.getLayer('building-3d')) {
      map.setPaintProperty('building-3d', 'fill-extrusion-height', ['coalesce', ['get', 'render_height'], 0]);
      map.setPaintProperty('building-3d', 'fill-extrusion-base', ['coalesce', ['get', 'render_min_height'], 0]);
    }
    if (layers.some((l) => l.type === 'fill-extrusion')) return;
    const at = layers.findIndex((l) => l['source-layer'] === 'building');
    map.addLayer(BUILDINGS_3D, at === -1 ? undefined : layers[at + 1]?.id);
  }

  // OpenStreetMap's own tiles, as a style: the fallback. In dark mode, turned dark as the
  // Leaflet map's were, light for dark with the colours kept.
  function osmStyle() {
    const paint = dark() ? { 'raster-brightness-min': 0.9, 'raster-brightness-max': 0.1, 'raster-hue-rotate': 180, 'raster-contrast': -0.1 } : {};
    return {
      version: 8,
      sources: { osm: { type: 'raster', tiles: [OSM.url], tileSize: 256, maxzoom: OSM.maxZoom, attribution: OSM.attribution } },
      layers: [{ id: 'osm', type: 'raster', source: 'osm', paint }],
    };
  }

  function glEngine(el, hooks) {
    const ml = window.maplibregl;
    const ll = ([lat, lng]) => [lng, lat];
    const toGl = (z) => z - 1;
    const map = new ml.Map({
      container: el,
      style: dark() ? STYLE_DARK : STYLE_LIGHT,
      center: [103.8198, 1.3521],
      zoom: toGl(12),
      minZoom: toGl(edges().minZoom),
      maxZoom: toGl(20),
      maxBounds: [ll(edges().bounds[0]), ll(edges().bounds[1])],
      maxPitch: 60,
      attributionControl: false,
      dragRotate: true,
      pitchWithRotate: true,
      fadeDuration: 0,
    });
    map.addControl(new ml.AttributionControl({ compact: true }), 'bottom-right');
    window.addEventListener('sgbus:map-pack', () => {
      const e = edges();
      map.setMinZoom(toGl(e.minZoom));
      map.setMaxBounds([ll(e.bounds[0]), ll(e.bounds[1])]);
    });
    // An interchange's pill, drawn the first time it's wanted, and again after the style
    // changes. An icon OpenFreeMap's style names that its sprite hasn't got: nothing, rather
    // than a warning for each.
    map.on('styleimagemissing', (e) => {
      if (map.hasImage(e.id)) return;
      if (e.id.startsWith('sg-pill-') || e.id === 'sg-skip') {
        const ratio = pillRatio();
        const c = e.id === 'sg-skip' ? skipCanvas(SKIP_H, ratio) : pillCanvas(pillColours(e.id), PILL_H, (2 * PILL_H) / 17, ratio);
        map.addImage(e.id, c.getContext('2d').getImageData(0, 0, c.width, c.height), { pixelRatio: ratio });
        return;
      }
      map.addImage(e.id, { width: 1, height: 1, data: new Uint8Array(4) });
    });

    // What js/map.js has drawn: id -> { group, kind, geometry, props }; and its marks, as
    // MapLibre's markers, HTML kept on their point as the map moves.
    const items = new Map();
    const marks = new Set();
    let nextId = 1;
    let dirty = false;
    let flushing = null;
    let fallen = false;
    let fails = 0;
    let styled = false;

    const toFeature = (it, id) => ({ type: 'Feature', id, geometry: it.geometry, properties: { ...it.props, z: ORDER[it.group] ?? 0 } });

    // Into the sources as soon as they're there, tiles loading or not (isStyleLoaded() waits for
    // every tile, so a route cleared or a dot moved would wait on the map's streets). Mid-change
    // of style they aren't: addOverlays() flushes once it's in.
    function flush() {
      flushing = null;
      if (!dirty || !map.getSource('sg-dot')) return;
      dirty = false;
      const fc = { line: [], dot: [], fill: [] };
      for (const [id, it] of items) fc[it.kind].push(toFeature(it, id));
      for (const kind of Object.keys(fc)) map.getSource(`sg-${kind}`)?.setData({ type: 'FeatureCollection', features: fc[kind] });
    }
    function changed() {
      dirty = true;
      flushing ??= requestAnimationFrame(flush);
    }

    // Explorer's stops and stations, as one source under everything else drawn, and its lines
    // under them.
    let poiData = { type: 'FeatureCollection', features: [] };
    const poiPicks = new Map();
    let railData = { type: 'FeatureCollection', features: [] };
    let shuttleData = { type: 'FeatureCollection', features: [] };
    // The credit in the map's attribution (credit()): a source with nothing in it but the
    // credit, and a layer drawing nothing, as a source counts towards the attribution only while
    // a layer uses it.
    let creditHtml = '';
    function addCredit() {
      if (!creditHtml || map.getSource('sg-credit')) return;
      map.addSource('sg-credit', { type: 'geojson', data: { type: 'FeatureCollection', features: [] }, attribution: creditHtml });
      map.addLayer({ id: 'sg-credit', type: 'circle', source: 'sg-credit' });
    }

    // The sources and layers for what's drawn, over the style: put back each time it changes.
    function addOverlays() {
      const empty = { type: 'FeatureCollection', features: [] };
      for (const kind of ['fill', 'line', 'dot']) if (!map.getSource(`sg-${kind}`)) map.addSource(`sg-${kind}`, { type: 'geojson', data: empty });
      const add = (layer) => { if (!map.getLayer(layer.id)) map.addLayer(layer); };
      // Explorer's lines first, so every layer after is over them: the stops and stations, then
      // what's drawn.
      if (!map.getSource('sg-rail')) map.addSource('sg-rail', { type: 'geojson', data: railData });
      const railWidths = (more) => ['interpolate', ['linear'], ['zoom'], ...RAIL_WIDTHS.flatMap(([z, w]) => [toGl(z), w + more])];
      const railLayout = { 'line-cap': 'round', 'line-join': 'round' };
      add({
        id: 'sg-rail-edge', type: 'line', source: 'sg-rail', layout: railLayout,
        paint: { 'line-color': '#ffffff', 'line-width': railWidths(2), 'line-opacity': dark() ? 0.35 : 0.9 },
      });
      add({ id: 'sg-rail', type: 'line', source: 'sg-rail', layout: railLayout, paint: { 'line-color': ['get', 'color'], 'line-width': railWidths(0) } });
      // Campus shuttles over the trains' lines (js/campus.js).
      if (!map.getSource('sg-shuttle')) map.addSource('sg-shuttle', { type: 'geojson', data: shuttleData });
      const shuttleWidths = (more) => ['interpolate', ['linear'], ['zoom'], ...SHUTTLE_WIDTHS.flatMap(([z, w]) => [toGl(z), w + more])];
      add({
        id: 'sg-shuttle-edge', type: 'line', source: 'sg-shuttle', layout: railLayout,
        paint: { 'line-color': '#ffffff', 'line-width': shuttleWidths(2), 'line-opacity': dark() ? 0.35 : 0.9 },
      });
      add({ id: 'sg-shuttle', type: 'line', source: 'sg-shuttle', layout: railLayout, filter: ['!=', ['get', 'muted'], true], paint: { 'line-color': ['get', 'color'], 'line-width': shuttleWidths(0) } });
      // Discontinued (help desk #22): dashed, so it isn't taken for one still running.
      add({
        id: 'sg-shuttle-off', type: 'line', source: 'sg-shuttle', layout: { 'line-join': 'round' }, filter: ['==', ['get', 'muted'], true],
        paint: { 'line-color': ['get', 'color'], 'line-width': shuttleWidths(0), 'line-dasharray': [2, 1.5] },
      });
      if (!map.getSource('sg-poi')) map.addSource('sg-poi', { type: 'geojson', data: poiData });
      const grow = (small, big) => ['interpolate', ['linear'], ['zoom'], toGl(POI_STOP_ZOOM), small, toGl(19), big];
      add({
        id: 'sg-poi-stop', type: 'circle', source: 'sg-poi', minzoom: toGl(POI_STOP_ZOOM), filter: ['==', ['get', 'kind'], 'stop'],
        paint: { 'circle-radius': grow(3.5, 7), 'circle-color': STOP_DOT.fill, 'circle-stroke-color': STOP_DOT.stroke, 'circle-stroke-width': grow(2, 3) },
      });
      add({
        id: 'sg-poi-campus', type: 'circle', source: 'sg-poi', minzoom: toGl(POI_CAMPUS_ZOOM), filter: ['==', ['get', 'kind'], 'campus'],
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['zoom'], toGl(POI_CAMPUS_ZOOM), 3, toGl(19), 7],
          'circle-color': STOP_DOT.fill, 'circle-stroke-color': ['get', 'color'],
          'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], toGl(POI_CAMPUS_ZOOM), 2, toGl(19), 3.5],
        },
      });
      // How crowded each station is now: a ring round its dot or pill (js/crowd.js).
      add({
        id: 'sg-poi-crowd', type: 'circle', source: 'sg-poi', minzoom: toGl(POI_STATION_ZOOM),
        filter: ['all', ['==', ['get', 'kind'], 'station'], ['has', 'crowd']],
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['zoom'], toGl(POI_STATION_ZOOM), 6.5, toGl(15), 10, toGl(19), 14],
          'circle-color': 'rgba(0,0,0,0)', 'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], toGl(POI_STATION_ZOOM), 2, toGl(19), 3.5],
          'circle-stroke-color': ['match', ['get', 'crowd'], 'h', CROWD_RING.h, 'm', CROWD_RING.m, CROWD_RING.l],
        },
      });
      add({
        id: 'sg-poi-station', type: 'circle', source: 'sg-poi', minzoom: toGl(POI_STATION_ZOOM),
        filter: ['all', ['==', ['get', 'kind'], 'station'], ['!', ['has', 'pill']]],
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['zoom'], toGl(POI_STATION_ZOOM), 3.5, toGl(15), 6.5, toGl(19), 10],
          'circle-color': ['get', 'color'], 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 2,
        },
      });
      // A lift out of service: a badge at the top right of the dot or pill (js/lifts.js).
      add({
        id: 'sg-poi-lift', type: 'circle', source: 'sg-poi', minzoom: toGl(POI_STATION_ZOOM + 1),
        filter: ['all', ['==', ['get', 'kind'], 'station'], ['has', 'liftOff']],
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['zoom'], toGl(POI_STATION_ZOOM + 1), 3, toGl(19), 5],
          'circle-color': LIFT_BADGE.fill, 'circle-stroke-color': LIFT_BADGE.edge, 'circle-stroke-width': 1.5,
          'circle-translate': ['interpolate', ['linear'], ['zoom'], toGl(POI_STATION_ZOOM + 1), ['literal', [6, -6]], toGl(19), ['literal', [11, -11]]],
        },
      });
      // Interchanges: as tall as the dots beside them (radius and edge, 11px, 17px, 24px), and
      // level on the screen however the map's turned.
      add({
        id: 'sg-poi-pill', type: 'symbol', source: 'sg-poi', minzoom: toGl(POI_STATION_ZOOM),
        filter: ['all', ['==', ['get', 'kind'], 'station'], ['has', 'pill']],
        layout: {
          'icon-image': ['get', 'pill'],
          'icon-size': ['interpolate', ['linear'], ['zoom'], toGl(POI_STATION_ZOOM), 11 / PILL_H, toGl(15), 17 / PILL_H, toGl(19), 1],
          'icon-allow-overlap': true, 'icon-ignore-placement': true,
        },
      });
      add({
        id: 'sg-poi-skip', type: 'symbol', source: 'sg-poi', minzoom: toGl(POI_SKIP_ZOOM),
        filter: ['all', ['==', ['get', 'kind'], 'stop'], ['has', 'skipped']],
        layout: {
          'icon-image': 'sg-skip',
          'icon-size': ['interpolate', ['linear'], ['zoom'], toGl(POI_SKIP_ZOOM), 13 / SKIP_H, toGl(15), 18 / SKIP_H, toGl(19), 1],
          'icon-allow-overlap': true, 'icon-ignore-placement': true,
        },
      });
      add({ id: 'sg-fill', type: 'fill', source: 'sg-fill', paint: { 'fill-color': ['get', 'fill'], 'fill-opacity': ['get', 'opacity'] } });
      const line = (id, dash) => ({
        id, type: 'line', source: 'sg-line', filter: ['==', ['get', 'dash'], dash],
        layout: { 'line-cap': 'round', 'line-join': 'round', 'line-sort-key': ['get', 'z'] },
        paint: { 'line-color': ['get', 'color'], 'line-width': ['get', 'width'], 'line-opacity': ['get', 'opacity'], ...(dash && { 'line-dasharray': [0.4, 2.2] }) },
      });
      add(line('sg-line', false));
      add(line('sg-line-dash', true));
      add({
        id: 'sg-dot', type: 'circle', source: 'sg-dot',
        layout: { 'circle-sort-key': ['get', 'z'] },
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['zoom'], toGl(12), ['get', 'far'], toGl(15), ['get', 'radius']],
          'circle-color': ['get', 'fill'], 'circle-opacity': ['get', 'fillOpacity'],
          'circle-stroke-color': ['get', 'stroke'],
          'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], toGl(12), ['get', 'farWeight'], toGl(15), ['get', 'weight']],
        },
      });
      addCredit();
      dirty = true;
      flush();
    }
    map.on('style.load', () => {
      styled = true;
      fails = 0;
      addBuildings(map);
      addOverlays();
    });

    function fallBack(why) {
      if (fallen) return;
      fallen = true;
      console.warn('OpenFreeMap not answering, OpenStreetMap instead:', why);
      map.setStyle(osmStyle(), { diff: false });
    }
    // OpenFreeMap's style not in after a while (nothing cached and offline, or it's down).
    setTimeout(() => { if (!styled) fallBack('style'); }, STYLE_WAIT_MS);
    map.on('error', (e) => {
      if (fallen) return;
      const ofm = !e.sourceId || e.sourceId === 'openmaptiles' || e.sourceId === 'ne2_shaded';
      if (!styled) return fallBack(e.error?.message || 'style');
      if (ofm && navigator.onLine !== false && ++fails >= FAILS_TO_FALL_BACK) fallBack(e.error?.message || 'tiles');
    });
    map.on('sourcedata', (e) => { if (e.sourceId === 'openmaptiles' && e.tile) fails = 0; });

    // Tiles that failed are asked for again once the phone's back online, or a while after.
    let retry = null;
    function refetch() {
      clearTimeout(retry);
      retry = null;
      if (!el.isConnected || el.closest('[hidden]') || navigator.onLine === false) return;
      for (const [id, src] of Object.entries(map.getStyle()?.sources || {})) {
        if (id.startsWith('sg-')) continue;
        const s = map.getSource(id);
        if (s?.setTiles && src.tiles) s.setTiles(src.tiles);
        else if (s?.setUrl && src.url) s.setUrl(src.url);
      }
    }
    map.on('error', () => { retry ??= setTimeout(refetch, TILE_RETRY_MS); });
    window.addEventListener('online', refetch);

    // Light or dark with the page.
    new MutationObserver(() => {
      styled = false;
      if (fallen) map.setStyle(osmStyle(), { diff: false });
      else map.setStyle(dark() ? STYLE_DARK : STYLE_LIGHT, { diff: false });
    }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-mode'] });

    // A stop's or a place's name, on a tap (or under the pointer, with a mouse). A dot that says
    // what it is (a `pick`), or one of Explorer's, opens its card instead (hooks.onPick).
    const popup = new ml.Popup({ closeButton: false, closeOnClick: true, offset: 12, className: 'mapTip' });
    const tip = (e) => {
      const f = e.features?.find((x) => x.properties.label);
      if (!f) return;
      popup.setLngLat(f.geometry.coordinates).setText(f.properties.label).addTo(map);
    };
    const hover = matchMedia('(hover: hover)').matches;
    map.on('click', (e) => {
      const layers = ['sg-dot', 'sg-poi-station', 'sg-poi-pill', 'sg-poi-stop', 'sg-poi-skip', 'sg-poi-campus'].filter((id) => map.getLayer(id));
      // A finger's width round the tap, as the dots are small.
      const pad = 10;
      const hits = map.queryRenderedFeatures([[e.point.x - pad, e.point.y - pad], [e.point.x + pad, e.point.y + pad]], { layers });
      const dot = hits.find((f) => f.layer.id === 'sg-dot' && f.properties.pick);
      // A station first; otherwise the stop nearest the tap, an LTA stop or a campus one, as a
      // campus stop can be across the road from an LTA one.
      const off = (f) => { const p = map.project(f.geometry.coordinates); return Math.hypot(p.x - e.point.x, p.y - e.point.y); };
      const stopHits = hits.filter((f) => ['sg-poi-stop', 'sg-poi-skip', 'sg-poi-campus'].includes(f.layer.id)).sort((a, b) => off(a) - off(b));
      const poi = hits.find((f) => f.layer.id === 'sg-poi-station' || f.layer.id === 'sg-poi-pill') || stopHits[0];
      if (dot) return hooks.onPick?.(JSON.parse(dot.properties.pick));
      if (poi) return hooks.onPick?.(poiPicks.get(poi.properties.id));
      const label = hits.find((f) => f.layer.id === 'sg-dot' && f.properties.label);
      if (label) return tip({ features: [label] });
      hooks.onBlank?.();
    });
    if (hover) {
      map.on('mouseenter', 'sg-dot', (e) => { map.getCanvas().style.cursor = 'pointer'; if (!e.features?.[0]?.properties.pick) tip(e); });
      map.on('mouseleave', 'sg-dot', () => { map.getCanvas().style.cursor = ''; popup.remove(); });
      for (const id of ['sg-poi-station', 'sg-poi-pill', 'sg-poi-stop', 'sg-poi-skip', 'sg-poi-campus']) {
        map.on('mouseenter', id, () => { map.getCanvas().style.cursor = 'pointer'; });
        map.on('mouseleave', id, () => { map.getCanvas().style.cursor = ''; });
      }
    }
    map.on('move', () => hooks.onMove?.());
    map.on('moveend', () => hooks.onMoveEnd?.());

    map.on('dragstart', () => hooks.onUserMove?.());
    map.on('zoomstart', (e) => { if (e.originalEvent) hooks.onUserZoom?.(); });
    map.on('rotate', () => hooks.onTurn?.(map.getBearing()));

    // A thing drawn: its id kept, so it can be moved or taken away.
    function item(group, kind, geometry, props) {
      const id = nextId++;
      items.set(id, { group, kind, geometry, props });
      changed();
      return {
        get alive() { return items.has(id); },
        set(geometryNext) { const it = items.get(id); if (it) { it.geometry = geometryNext; changed(); } },
        remove() { if (items.delete(id)) changed(); },
      };
    }
    const lineGeo = (pts) => ({ type: 'LineString', coordinates: pts.map(ll) });
    const polyGeo = (pts) => ({ type: 'Polygon', coordinates: [[...pts.map(ll), ll(pts[0])]] });
    // A circle `metres` across the ground, as a 48-sided shape.
    const discGeo = ([lat, lng], m) => {
      const ky = 110540, kx = 111320 * Math.cos((lat * Math.PI) / 180);
      const ring = [];
      for (let i = 0; i <= 48; i++) {
        const a = (i / 48) * 2 * Math.PI;
        ring.push([lng + (Math.sin(a) * m) / kx, lat + (Math.cos(a) * m) / ky]);
      }
      return { type: 'Polygon', coordinates: [ring] };
    };

    return {
      kind: 'gl',
      canTurn: true,
      line(group, pts, s) {
        const h = item(group, 'line', lineGeo(pts), { color: s.color, width: s.weight, opacity: s.opacity ?? 1, dash: !!s.dash });
        return { ...h, set: (p) => h.set(lineGeo(p)), get alive() { return h.alive; } };
      },
      dot(group, at, s) {
        const h = item(group, 'dot', { type: 'Point', coordinates: ll(at) }, {
          radius: s.radius, far: s.far ?? s.radius, farWeight: s.far ? s.weight / 2 : s.weight ?? 0, fill: s.fill, fillOpacity: s.fillOpacity ?? 1, stroke: s.stroke || '#fff', weight: s.weight ?? 0, label: s.label || '',
          ...(s.pick && { pick: JSON.stringify(s.pick) }),
        });
        return { ...h, set: (p) => h.set({ type: 'Point', coordinates: ll(p) }), get alive() { return h.alive; } };
      },
      disc(group, at, m, s) {
        const h = item(group, 'fill', discGeo(at, m), { fill: s.fill, opacity: s.opacity });
        return { ...h, set: (p, mm) => h.set(discGeo(p, mm)), get alive() { return h.alive; } };
      },
      poly(group, pts, s) {
        const h = item(group, 'fill', polyGeo(pts), { fill: s.fill, opacity: s.opacity });
        return { ...h, set: (p) => h.set(polyGeo(p)), get alive() { return h.alive; } };
      },
      mark(group, at, m) {
        const el = document.createElement('div');
        el.className = 'sgMark';
        el.innerHTML = m.html;
        el.style.zIndex = String(m.z || 0);
        const marker = new ml.Marker({ element: el, anchor: m.anchor || 'center', pitchAlignment: 'viewport', rotationAlignment: 'viewport' }).setLngLat(ll(at)).addTo(map);
        const it = { group, marker };
        marks.add(it);
        return {
          get alive() { return marks.has(it); },
          set(p) { marker.setLngLat(ll(p)); },
          remove() { if (marks.delete(it)) marker.remove(); },
        };
      },
      clear(group) {
        for (const [id, it] of items) if (it.group === group) items.delete(id);
        for (const it of marks) if (it.group === group) { it.marker.remove(); marks.delete(it); }
        changed();
      },
      // Explorer's dots, [{ kind: 'stop' | 'station' | 'campus', lat, lng, color?, colors?, pick }],
      // a pill where `colors` has more than one; [] takes them away.
      pois(list) {
        poiPicks.clear();
        poiData = {
          type: 'FeatureCollection',
          features: list.map((p, i) => {
            poiPicks.set(i, p.pick);
            const props = { id: i, kind: p.kind, color: p.color || '#7a4fd6', ...(p.colors?.length > 1 && { pill: pillId(p.colors) }), ...(p.crowd && { crowd: p.crowd }), ...(p.liftOff && { liftOff: true }), ...(p.skipped && { skipped: true }) };
            return { type: 'Feature', geometry: { type: 'Point', coordinates: [p.lng, p.lat] }, properties: props };
          }),
        };
        map.getSource('sg-poi')?.setData(poiData);
      },
      // Explorer's lines, [{ color, points }] with points [lat, lng]; [] takes them away.
      rails(list) {
        railData = { type: 'FeatureCollection', features: list.map((r) => ({ type: 'Feature', geometry: lineGeo(r.points), properties: { color: r.color } })) };
        map.getSource('sg-rail')?.setData(railData);
      },
      // Explorer's campus shuttles, [{ color, muted?, points }], `muted` dashed; [] takes them away.
      shuttles(list) {
        shuttleData = { type: 'FeatureCollection', features: list.map((r) => ({ type: 'Feature', geometry: lineGeo(r.points), properties: { color: r.color, muted: !!r.muted } })) };
        map.getSource('sg-shuttle')?.setData(shuttleData);
      },
      // The credit for the data in view, as HTML ready for the attribution ('' for none). A
      // source's attribution is set as it's made, so the credit's source is made again for a new
      // one; mid-change of style, addOverlays() makes it once the style's in.
      credit(html = '') {
        if (html === creditHtml) return;
        creditHtml = html;
        if (map.getLayer('sg-credit')) map.removeLayer('sg-credit');
        if (map.getSource('sg-credit')) map.removeSource('sg-credit');
        if (map.getSource('sg-dot')) addCredit();
      },
      bounds() {
        const b = map.getBounds();
        return [[b.getSouth(), b.getWest()], [b.getNorth(), b.getEast()]];
      },
      setView(at, z, animate = false) {
        map.easeTo({ center: ll(at), zoom: toGl(z), duration: animate && !still() ? 500 : 0 });
      },
      // Straight there, flat and north up, however it was left; without `at`, only flat and
      // north up.
      jump(at, z) {
        map.stop();
        map.jumpTo({ ...(at && { center: ll(at), zoom: toGl(z) }), bearing: 0, pitch: 0 });
      },
      panTo(at, ms) { map.easeTo({ center: ll(at), duration: still() ? 0 : ms }); },
      // The whole of `pts`, flat and north up, clear of the bars by `pad`.
      fit(pts, pad, maxZ) {
        const b = new ml.LngLatBounds();
        pts.forEach((p) => b.extend(ll(p)));
        map.jumpTo({ bearing: 0, pitch: 0 });
        map.fitBounds(b, { padding: pad, maxZoom: toGl(maxZ), duration: still() ? 0 : 500 });
      },
      zoom: () => map.getZoom() + 1,
      toScreen: (at) => map.project(ll(at)),
      size: () => ({ x: el.clientWidth, y: el.clientHeight }),
      resize: () => map.resize(),
      refetch,
      // Turned with the way you face: kept on `at`, `bearing` up, not dragged, zoomed about you.
      turn(at, bearing) { map.jumpTo({ ...(at && { center: ll(at) }), bearing }); },
      setTurning(on) {
        if (on) {
          map.dragPan.disable();
          map.touchZoomRotate.disableRotation();
          map.touchZoomRotate.enable({ around: 'center' });
          map.scrollZoom.enable({ around: 'center' });
        } else {
          map.dragPan.enable();
          map.touchZoomRotate.enable();
          map.touchZoomRotate.enableRotation();
          map.scrollZoom.enable();
          map.easeTo({ bearing: 0, duration: still() ? 0 : 400 });
        }
      },
      upright() { map.easeTo({ bearing: 0, pitch: 0, duration: still() ? 0 : 400 }); },
      source: () => (fallen ? 'osm' : 'openfreemap'),
    };
  }

  // ---------- Leaflet, the fallback ----------

  function leafletEngine(el, hooks) {
    const L = window.L;
    const map = L.map(el, {
      preferCanvas: true,
      zoomControl: false,
      attributionControl: true,
      markerZoomAnimation: false,
      // Pinch zooms about the fingers, and a double tap doesn't fight a tap on a stop.
      tap: false,
      maxBounds: edges().bounds,
      minZoom: edges().minZoom,
    }).setView([1.3521, 103.8198], 12);
    window.addEventListener('sgbus:map-pack', () => {
      const e = edges();
      map.setMinZoom(e.minZoom);
      map.setMaxBounds(e.bounds);
    });
    map.attributionControl.setPrefix(false);
    // OpenStreetMap's tiles. One that fails stays blank until asked for again: once tiles stop
    // failing for TILE_RETRY_MS, or the phone's back online, or the map's opened again.
    const tiles = L.tileLayer(OSM.url, {
      attribution: OSM.attribution, maxZoom: OSM.maxZoom,
      // CORS (OpenStreetMap sends it), so sw.js can keep them without the size an opaque
      // response costs.
      crossOrigin: true, updateWhenIdle: true, updateWhenZooming: false, keepBuffer: 3, detectRetina: false,
    }).addTo(map);
    let retry = null;
    const refetch = () => {
      clearTimeout(retry);
      retry = null;
      if (el.closest('[hidden]') || navigator.onLine === false) return;
      tiles.redraw();
    };
    tiles.on('tileerror', () => {
      clearTimeout(retry);
      retry = setTimeout(refetch, TILE_RETRY_MS);
    });
    window.addEventListener('online', refetch);
    // Explorer's dots under the rest, and only those in view: thousands of stops at once would
    // make a canvas map crawl.
    const poiLayer = L.layerGroup().addTo(map);
    let pois = [];
    // An interchange's pill, as tall as a station's dot (radius 7 and its edge), one image per
    // set of colours.
    const pillIcons = new Map();
    let skipIcon = null;
    const pillIcon = (colours) => {
      const key = colours.join();
      if (!pillIcons.has(key)) {
        const h = 16;
        const url = pillCanvas(colours, h, 2, pillRatio()).toDataURL();
        pillIcons.set(key, L.icon({ iconUrl: url, iconSize: [pillWidth(colours.length, h), h] }));
      }
      return pillIcons.get(key);
    };
    function drawPois() {
      poiLayer.clearLayers();
      const z = map.getZoom();
      if (!pois.length || z < POI_STATION_ZOOM) return;
      const view = map.getBounds().pad(0.2);
      for (const p of pois) {
        if (p.kind === 'stop' && z < (p.skipped ? POI_SKIP_ZOOM : POI_STOP_ZOOM)) continue;
        if (p.kind === 'campus' && z < POI_CAMPUS_ZOOM) continue;
        if (!view.contains([p.lat, p.lng])) continue;
        const style = p.kind === 'stop'
          ? { radius: 5, color: STOP_DOT.stroke, weight: 2, fillColor: STOP_DOT.fill, fillOpacity: 1 }
          : p.kind === 'campus'
            ? { radius: 5, color: p.color || '#7a4fd6', weight: 2.5, fillColor: STOP_DOT.fill, fillOpacity: 1 }
            : { radius: 7, color: '#ffffff', weight: 2, fillColor: p.color || '#7a4fd6', fillOpacity: 1 };
        // How crowded it is now, a ring under it (js/crowd.js).
        if (p.kind === 'station' && CROWD_RING[p.crowd]) {
          L.circleMarker([p.lat, p.lng], { radius: p.colors?.length > 1 ? 12 : 10, color: CROWD_RING[p.crowd], weight: 3, fill: false, interactive: false }).addTo(poiLayer);
        }
        const marker = p.skipped
          ? L.marker([p.lat, p.lng], { icon: (skipIcon ??= L.icon({ iconUrl: skipCanvas(18, pillRatio()).toDataURL(), iconSize: [18, 18] })), keyboard: false })
          : p.kind === 'station' && p.colors?.length > 1
          ? L.marker([p.lat, p.lng], { icon: pillIcon(p.colors), keyboard: false })
          : L.circleMarker([p.lat, p.lng], style);
        marker.on('click', (e) => {
          L.DomEvent.stopPropagation(e);
          hooks.onPick?.(p.pick);
        }).addTo(poiLayer);
        // A lift out of service: a badge at its top right (js/lifts.js).
        if (p.kind === 'station' && p.liftOff && z >= POI_STATION_ZOOM + 1) {
          const at = map.latLngToLayerPoint([p.lat, p.lng]).add([8, -8]);
          L.circleMarker(map.layerPointToLatLng(at), { radius: 4, color: LIFT_BADGE.edge, weight: 1.5, fillColor: LIFT_BADGE.fill, fillOpacity: 1, interactive: false }).addTo(poiLayer);
        }
      }
    }
    map.on('moveend zoomend', drawPois);
    // Explorer's lines, in a pane of their own between the tiles and the rest (overlayPane is
    // 400), drawn on a canvas of their own: all of them at once, as they're few.
    map.createPane('sgRails').style.zIndex = 350;
    const railLayer = L.layerGroup().addTo(map);
    const railRenderer = L.canvas({ pane: 'sgRails' });
    const railStyle = () => {
      const w = railWidth(map.getZoom());
      return { edge: { weight: w + 2, opacity: dark() ? 0.35 : 0.9 }, line: { weight: w } };
    };
    // Campus shuttles over them, on the same canvas.
    const shuttleLayer = L.layerGroup().addTo(map);
    let creditHtml = '';
    const shuttleStyle = () => {
      const w = shuttleWidth(map.getZoom());
      return { edge: { weight: w + 2, opacity: dark() ? 0.35 : 0.9 }, line: { weight: w } };
    };
    map.on('zoomend', () => {
      const s = railStyle();
      railLayer.eachLayer((l) => l.setStyle(l.options.sgEdge ? s.edge : s.line));
      const t = shuttleStyle();
      shuttleLayer.eachLayer((l) => l.setStyle(l.options.sgEdge ? t.edge : t.line));
    });
    map.on('move', () => hooks.onMove?.());
    map.on('moveend', () => hooks.onMoveEnd?.());
    map.on('click', () => hooks.onBlank?.());

    const groups = {};
    const group = (name) => (groups[name] ??= L.layerGroup().addTo(map));
    Object.keys(ORDER).forEach(group);
    map.on('dragstart', () => hooks.onUserMove?.());
    map.on('zoomstart', (e) => { if (e.originalEvent) hooks.onUserZoom?.(); });

    const wrap = (layer, g, set) => ({ get alive() { return group(g).hasLayer(layer); }, set, remove: () => group(g).removeLayer(layer) });
    return {
      kind: 'leaflet',
      canTurn: false,
      line(g, pts, s) {
        const l = L.polyline(pts, { color: s.color, weight: s.weight, opacity: s.opacity ?? 1, dashArray: s.dash ? '2 9' : null, lineCap: 'round', interactive: false }).addTo(group(g));
        return wrap(l, g, (p) => l.setLatLngs(p));
      },
      dot(g, at, s) {
        const d = L.circleMarker(at, { radius: s.radius, color: s.stroke || '#fff', weight: s.weight ?? 0, fillColor: s.fill, fillOpacity: s.fillOpacity ?? 1, interactive: !!(s.label || s.pick) });
        if (s.pick) {
          d.on('click', (e) => {
            L.DomEvent.stopPropagation(e);
            hooks.onPick?.(s.pick);
          });
        } else if (s.label) d.bindTooltip(String(s.label).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`), { direction: 'top', offset: [0, -8] });
        d.addTo(group(g));
        return wrap(d, g, (p) => d.setLatLng(p));
      },
      disc(g, at, m, s) {
        const c = L.circle(at, { radius: m, stroke: false, fillColor: s.fill, fillOpacity: s.opacity, interactive: false }).addTo(group(g));
        return wrap(c, g, (p, mm) => c.setLatLng(p).setRadius(mm));
      },
      poly(g, pts, s) {
        const p = L.polygon(pts, { stroke: false, fillColor: s.fill, fillOpacity: s.opacity, interactive: false }).addTo(group(g));
        return wrap(p, g, (q) => p.setLatLngs(q));
      },
      mark(g, at, m) {
        const icon = L.divIcon({ className: 'sgMark', html: `<div class="sgMarkAt ${m.anchor === 'bottom' ? 'onBottom' : 'onCentre'}">${m.html}</div>`, iconSize: [0, 0] });
        const k = L.marker(at, { icon, interactive: false, keyboard: false, zIndexOffset: (m.z || 0) * 100 }).addTo(group(g));
        return wrap(k, g, (p) => k.setLatLng(p));
      },
      clear: (g) => group(g).clearLayers(),
      pois(list) {
        pois = list;
        drawPois();
      },
      rails(list) {
        railLayer.clearLayers();
        const s = railStyle();
        const opts = { pane: 'sgRails', renderer: railRenderer, lineCap: 'round', lineJoin: 'round', interactive: false };
        for (const r of list) L.polyline(r.points, { ...opts, ...s.edge, color: '#ffffff', sgEdge: true }).addTo(railLayer);
        for (const r of list) L.polyline(r.points, { ...opts, ...s.line, color: r.color, opacity: 1 }).addTo(railLayer);
      },
      shuttles(list) {
        shuttleLayer.clearLayers();
        const s = shuttleStyle();
        const opts = { pane: 'sgRails', renderer: railRenderer, lineCap: 'round', lineJoin: 'round', interactive: false };
        for (const r of list) L.polyline(r.points, { ...opts, ...s.edge, color: '#ffffff', sgEdge: true }).addTo(shuttleLayer);
        // Discontinued (`muted`, help desk #22): dashed.
        for (const r of list) L.polyline(r.points, { ...opts, ...s.line, color: r.color, opacity: 1, ...(r.muted && { dashArray: '6 5', lineCap: 'butt' }) }).addTo(shuttleLayer);
      },
      credit(html = '') {
        if (html === creditHtml) return;
        if (creditHtml) map.attributionControl.removeAttribution(creditHtml);
        creditHtml = html;
        if (html) map.attributionControl.addAttribution(html);
      },
      bounds() {
        const b = map.getBounds();
        return [[b.getSouth(), b.getWest()], [b.getNorth(), b.getEast()]];
      },
      setView: (at, z, animate = false) => map.setView(at, z, { animate }),
      jump(at, z) { if (at) map.setView(at, z, { animate: false }); },
      panTo: (at, ms) => map.panTo(at, { animate: !still(), duration: ms / 1000 }),
      fit: (pts, pad, maxZ) => map.fitBounds(L.latLngBounds(pts), { paddingTopLeft: [pad.left, pad.top], paddingBottomRight: [pad.right, pad.bottom], maxZoom: maxZ }),
      zoom: () => map.getZoom(),
      toScreen: (at) => map.latLngToContainerPoint(at),
      size: () => map.getSize(),
      resize: () => map.invalidateSize(),
      refetch,
      turn() {},
      setTurning() {},
      upright() {},
      source: () => 'osm',
    };
  }

  // ---------- opening ----------

  let loading = null;
  async function open(el, hooks = {}) {
    if (hasWebGL()) {
      try {
        loading ??= load(ML_JS, ML_CSS);
        await loading;
        return glEngine(el, hooks);
      } catch (err) {
        loading = null;
        console.warn('MapLibre would not start, Leaflet instead:', err);
        el.innerHTML = '';
      }
    }
    if (!window.L) await load(LEAFLET_JS, LEAFLET_CSS);
    return leafletEngine(el, hooks);
  }

  // `styles` and `files`, for saving the map for offline (js/map-save.js): OpenFreeMap's styles
  // and MapLibre's own files.
  window.MapEngine = { open, styles: [STYLE_LIGHT, STYLE_DARK], files: [ML_JS, ML_CSS] };
})();
