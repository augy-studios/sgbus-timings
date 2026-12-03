// Builds the icons a saved place or a favourites list can wear (Places' and Favourites' Icon
// picker), from Lucide (lucide.dev, ISC licence): Feather's successor, drawn on the same 24
// grid as gftv-linktree's link icons, with food, shops, health and the rest Feather lacks.
// Vendored, never fetched at runtime.
//
// Every shape (circle, rect, line, polyline, polygon, ellipse) is turned into path data here,
// so the website and the app draw the same strokes from the same strings: the site as <path>s
// (main-site/js/place-icons.js), the app with its own small path reader
// (flutter/lib/widgets/place_icon.dart, data in flutter/lib/data/place_icons_data.dart).
//
// The categories and the icons in each are ICON_CATEGORIES below; an icon can be in more than one
// (a heart is general and love). DRAWN holds the few drawn here for what Lucide lacks. An icon is stored by its
// Lucide name ("utensils"); none stored is the default (a pin for a place, a star for a list).
//
// Run: node scripts/vendor-place-icons.mjs [lucide-static version] [@tabler/icons version]

import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const VERSION = process.argv[2] || '1.84.0';
// Tabler Icons (tabler.io/icons, MIT licence), for the place types Google Maps has and Lucide
// hasn't (places of worship, swimming, yoga, a grill, EV charging...): drawn on the same 24 grid
// with the same 2 px round strokes. Their names start tb- here, so they never clash with Lucide's.
const TABLER = process.argv[3] || '3.54.0';
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

// In step with the words for each category: icons.cat.<id> in main-site/js/place-icons.js's
// callers (js/icon-pick.js) and the app's icon_pick.dart.
const ICON_CATEGORIES = [
  ['general', ['map-pin', 'star', 'heart', 'flag', 'bookmark', 'house-heart', 'map-pin-house', 'users', 'user', 'smile', 'sparkles', 'crown', 'gem', 'key-round', 'baby']],
  ['food', [
    'utensils', 'utensils-crossed', 'chef-hat', 'hand-platter', 'cooking-pot', 'rice', 'noodles', 'bowl-chopsticks', 'dumpling', 'satay',
    'soup', 'salad', 'leafy-green', 'sandwich', 'hamburger', 'pizza', 'drumstick', 'beef', 'ham', 'fish', 'shrimp', 'egg-fried', 'croissant',
    'cake-slice', 'cake', 'cupcake', 'cookie', 'donut', 'ice-cream-cone', 'ice-cream-bowl', 'popsicle', 'candy', 'durian', 'apple', 'banana',
    'cherry', 'grape', 'citrus', 'carrot', 'coffee', 'bubble-tea', 'cup-soda', 'glass-water', 'milk', 'beer', 'wine', 'bottle-wine', 'martini', 'tb-grill', 'tb-meat', 'tb-baguette', 'tb-cheese', 'tb-avocado', 'tb-lemon', 'tb-melon', 'tb-pepper', 'tb-milkshake', 'tb-glass-cocktail', 'tb-mug',
  ]],
  ['shopping', ['shopping-bag', 'shopping-cart', 'shopping-basket', 'store', 'shirt', 'watch', 'gift', 'tag', 'receipt', 'credit-card', 'wallet-cards', 'glasses', 'smartphone', 'package', 'banknote', 'piggy-bank', 'scissors', 'tb-hanger', 'tb-shoe', 'tb-perfume', 'tb-tie', 'tb-cash', 'tb-building-bank']],
  ['health', ['hospital', 'heart-pulse', 'stethoscope', 'pill', 'pill-bottle', 'syringe', 'cross', 'briefcase-medical', 'toothbrush-sparkles', 'ambulance', 'activity', 'accessibility', 'hand-heart', 'tb-dental', 'tb-first-aid-kit', 'tb-vaccine', 'tb-wheelchair', 'tb-massage', 'tb-heartbeat']],
  ['study', ['school', 'school-2', 'graduation-cap', 'university', 'library', 'book-open', 'notebook', 'notebook-pen', 'pencil', 'backpack', 'briefcase-business', 'building', 'building-2', 'factory', 'laptop', 'presentation', 'microscope', 'id-card', 'tb-building-skyscraper', 'tb-building-community']],
  ['fun', [
    'dumbbell', 'biceps-flexed', 'bike', 'footprints', 'volleyball', 'basketball', 'goal', 'bowling', 'ice-skate', 'trophy', 'waves', 'music',
    'mic-vocal', 'guitar', 'piano', 'drum', 'headphones', 'film', 'popcorn', 'drama', 'gamepad', 'gamepad-2', 'dice-5', 'playing-cards', 'puzzle',
    'palette', 'camera', 'ticket', 'tickets', 'ferris-wheel', 'roller-coaster', 'party-popper',
    'tb-swimming', 'tb-pool', 'tb-yoga', 'tb-karate', 'tb-run', 'tb-stretching', 'tb-treadmill', 'tb-barbell', 'tb-golf', 'tb-ping-pong', 'tb-ball-tennis',
    'tb-ball-football', 'tb-ball-baseball', 'tb-kayak', 'tb-skateboard', 'tb-building-stadium', 'tb-movie', 'tb-microphone-2', 'tb-chess', 'tb-cards',
    'tb-building-carousel', 'tb-building-circus', 'tb-balloon',
  ]],
  ['outdoors', [
    'trees', 'tree-pine', 'tree-deciduous', 'tree-palm', 'tent', 'tent-tree', 'flame-kindling', 'picnic-basket', 'picnic-blanket', 'mountain',
    'mountain-snow', 'sunset', 'flower', 'flower-2', 'sprout', 'leaf', 'sun', 'umbrella', 'beach-ball', 'binoculars', 'fishing-rod', 'sailboat',
    'anchor', 'shell', 'paw-print', 'dog', 'doghouse', 'cat', 'bird',
    'tb-campfire', 'tb-camper', 'tb-beach', 'tb-butterfly', 'tb-plant', 'tb-mushroom', 'tb-building-lighthouse',
  ]],
  ['worship', ['tb-building-church', 'tb-building-mosque', 'tb-om', 'dharma-wheel', 'tb-yin-yang', 'tb-menorah', 'tb-torii', 'tb-pray', 'tb-candle']],
  ['love', ['heart', 'heart-handshake', 'message-circle-heart', 'calendar-heart', 'gem', 'flower', 'gift', 'wine', 'cake', 'party-popper', 'house-heart', 'hand-heart', 'baby', 'smile', 'tb-hearts', 'tb-diamond', 'tb-confetti', 'tb-balloon', 'tb-friends']],
  ['travel', [
    'plane', 'plane-takeoff', 'plane-landing', 'tickets-plane', 'luggage', 'hotel', 'bed', 'train-front', 'train-front-tunnel', 'tram-front', 'bus-front',
    'car', 'car-taxi-front', 'motorbike', 'scooter', 'bike', 'fuel', 'square-parking', 'ship', 'caravan', 'cable-car', 'landmark', 'castle', 'globe',
    'tb-ferry', 'tb-helicopter', 'tb-charging-pile', 'tb-building-airport', 'tb-building-monument', 'tb-building-bridge', 'tb-building-arch',
  ]],
  ['home', ['house', 'sofa', 'bed-double', 'lamp', 'bath', 'shower-head', 'washing-machine', 'broom-sparkles', 'recycle', 'wrench', 'hammer', 'paint-roller', 'mail', 'plug', 'wifi', 'flame', 'zap',
    'tb-building-cottage', 'tb-ironing', 'tb-vacuum-cleaner', 'tb-mailbox', 'tb-firetruck', 'tb-shield', 'tb-baby-carriage', 'tb-horse-toy']],
];

// Drawn here, in Lucide's way (a 24 grid, 2 px round strokes, kept 2 px in from the edge), for
// what Lucide hasn't got: Singapore's food and a picnic. This project's own, under its licence.
// The same shapes as Lucide's files, so they go through toPath like any other.
function ring(cx, cy, rx, ry, spikes, depth) {
  const pts = [];
  for (let i = 0; i < spikes * 2; i++) {
    const a = (Math.PI * i) / spikes - Math.PI / 2;
    const k = i % 2 ? 1 - depth : 1;
    pts.push(`${(cx + rx * k * Math.cos(a)).toFixed(2)},${(cy + ry * k * Math.sin(a)).toFixed(2)}`);
  }
  return `<polygon points="${pts.join(' ')}"/>`;
}
const DRAWN = {
  // A bowl with a mound of rice and a few grains.
  rice: '<path d="M3 12h18"/><path d="M4 12a8 7 0 0 0 16 0"/><path d="M9 21h6"/><path d="M5.5 12a6.5 4.5 0 0 1 13 0"/><path d="M10 9l.6-.6"/><path d="M13.4 8.2l.6.6"/><path d="M12 10.2h.01"/>',
  // A bowl, with noodles lifted out of it on chopsticks.
  noodles: '<path d="M3 13h18"/><path d="M4 13a8 7 0 0 0 16 0"/><path d="M9 21.5h6"/><path d="M15.5 2 12 8"/><path d="M20.5 3.5 14.5 9"/><path d="M8 6.5c1.5 0 1.5 2.2 0 2.2s-1.5 2.2 0 2.2V13"/><path d="M12 8c-1.4.9-1.4 1.8 0 2.6s1.4 1.6 0 2.4"/><path d="M14.5 9c-1.2.8-1.2 1.6 0 2.2s1.2 1.2 0 1.8"/>',
  // A cup with a domed lid, a fat straw and pearls at the bottom.
  'bubble-tea': '<path d="M5 8h14"/><path d="M6.5 8l1.4 12.2A2 2 0 0 0 9.9 22h4.2a2 2 0 0 0 2-1.8L17.5 8"/><path d="M7 8a5 4 0 0 1 10 0"/><path d="M12.5 4.6 14 2h2"/><circle cx="10" cy="18.5" r="1"/><circle cx="14" cy="18.5" r="1"/><circle cx="12" cy="15.6" r="1"/>',
  // A skewer through three pieces of grilled meat.
  satay: '<path d="M2.5 21.5l3.25-3.25"/><path d="M18.25 5.75 21.5 2.5"/><path d="M7.5 13l3.5 3.5-3.5 3.5L4 16.5z"/><path d="M12 8.5l3.5 3.5-3.5 3.5L8.5 12z"/><path d="M16.5 4l3.5 3.5-3.5 3.5L13 7.5z"/>',
  // A crescent dumpling with its pleats.
  dumpling: '<path d="M3 14.5c0 3.4 4 6 9 6s9-2.6 9-6c0-1.1-.9-1.6-2-1.6-1.4-4-4-6.4-7-6.4s-5.6 2.4-7 6.4c-1.1 0-2 .5-2 1.6z"/><path d="M8.6 8.4l.9 2.2"/><path d="M12 7.5v2.5"/><path d="M15.4 8.4l-.9 2.2"/><path d="M6 16.5c3.5 1.4 8.5 1.4 12 0"/>',
  // A durian, spiky, with its stalk.
  durian: `${ring(12, 14.2, 8, 7.8, 13, 0.16)}<path d="M12 6.4V2.5"/><path d="M12 2.5h2.5"/><path d="M12 9.5v9.5"/>`,
  // A picnic basket with its lid's checked cloth peeking out and a handle over it.
  'picnic-basket': '<path d="M7 10V8a5 5 0 0 1 10 0v2"/><path d="M3 10h18"/><path d="M4.5 10l1.4 9.3A2 2 0 0 0 7.9 21h8.2a2 2 0 0 0 2-1.7L19.5 10"/><path d="M8 14h8"/><path d="M8.5 17.5h7"/><path d="M12 10v11"/>',
  // The dharma wheel, for a Buddhist temple: a rim, a hub and eight spokes, with a knob at each.
  'dharma-wheel': '<circle cx="12" cy="12" r="7.5"/><circle cx="12" cy="12" r="2"/><path d="M12 10V4.5"/><path d="M12 14v5.5"/><path d="M10 12H4.5"/><path d="M14 12h5.5"/><path d="M10.6 10.6 6.7 6.7"/><path d="M13.4 13.4l3.9 3.9"/><path d="M13.4 10.6l3.9-3.9"/><path d="M10.6 13.4l-3.9 3.9"/><path d="M12 2.5h.01"/><path d="M12 21.5h.01"/><path d="M2.5 12h.01"/><path d="M21.5 12h.01"/><path d="M5.3 5.3h.01"/><path d="M18.7 18.7h.01"/><path d="M18.7 5.3h.01"/><path d="M5.3 18.7h.01"/>',
  // A checked blanket, laid out.
  'picnic-blanket': '<path d="M2 18 6 8h16l-4 10z"/><path d="M4 13h16"/><path d="M11.3 8l-4 10"/><path d="M16.7 8l-4 10"/>',
};


const n = (v) => {
  const x = Math.round(Number(v) * 100) / 100;
  return String(x);
};
const attrs = (tag) => Object.fromEntries([...tag.matchAll(/([\w-]+)="([^"]*)"/g)].map((m) => [m[1], m[2]]));

// One shape as path data.
function toPath(tag, a) {
  switch (tag) {
    case 'path':
      return a.d.replace(/\s+/g, ' ').trim();
    case 'line':
      return `M${n(a.x1)} ${n(a.y1)}L${n(a.x2)} ${n(a.y2)}`;
    case 'polyline':
    case 'polygon': {
      const pts = a.points.trim().split(/[\s,]+/).map(Number);
      let d = '';
      for (let i = 0; i < pts.length; i += 2) d += `${i ? 'L' : 'M'}${n(pts[i])} ${n(pts[i + 1])}`;
      return tag === 'polygon' ? `${d}Z` : d;
    }
    case 'circle':
    case 'ellipse': {
      const cx = +a.cx, cy = +a.cy;
      const rx = tag === 'circle' ? +a.r : +a.rx;
      const ry = tag === 'circle' ? +a.r : +a.ry;
      return `M${n(cx - rx)} ${n(cy)}A${n(rx)} ${n(ry)} 0 1 0 ${n(cx + rx)} ${n(cy)}A${n(rx)} ${n(ry)} 0 1 0 ${n(cx - rx)} ${n(cy)}Z`;
    }
    case 'rect': {
      const x = +(a.x || 0), y = +(a.y || 0), w = +a.width, h = +a.height;
      let rx = a.rx !== undefined ? +a.rx : a.ry !== undefined ? +a.ry : 0;
      let ry = a.ry !== undefined ? +a.ry : rx;
      rx = Math.min(rx, w / 2);
      ry = Math.min(ry, h / 2);
      if (!rx && !ry) return `M${n(x)} ${n(y)}H${n(x + w)}V${n(y + h)}H${n(x)}Z`;
      const arc = (ex, ey) => `A${n(rx)} ${n(ry)} 0 0 1 ${n(ex)} ${n(ey)}`;
      return `M${n(x + rx)} ${n(y)}H${n(x + w - rx)}${arc(x + w, y + ry)}V${n(y + h - ry)}${arc(x + w - rx, y + h)}H${n(x + rx)}${arc(x, y + h - ry)}V${n(y + ry)}${arc(x + rx, y)}Z`;
    }
    default:
      throw new Error(`unknown shape <${tag}>`);
  }
}

async function icon(name) {
  if (DRAWN[name]) return [...DRAWN[name].matchAll(/<(\w+)\b([^>]*?)\/?>/g)].map((m) => toPath(m[1], attrs(m[2])));
  const url = name.startsWith('tb-')
    ? `https://unpkg.com/@tabler/icons@${TABLER}/icons/outline/${name.slice(3)}.svg`
    : `https://unpkg.com/lucide-static@${VERSION}/icons/${name}.svg`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${name}: ${res.status}`);
  const svg = await res.text();
  const body = svg.slice(svg.indexOf('>', svg.indexOf('<svg')) + 1, svg.lastIndexOf('</svg>'));
  // Tabler's first path is its invisible 24 x 24 frame (stroke="none"): left out.
  return [...body.matchAll(/<(\w+)\b([^>]*?)\/?>/g)].filter((m) => !/stroke="none"/.test(m[2])).map((m) => toPath(m[1], attrs(m[2])));
}

// Icons the app's own buttons wear, vendored with the rest but not offered in the picker: the
// Telegram bot's button in the Edge Tray (js/icons.js's telegram is the same strokes). Lucide's
// coffee, Buy Augy a Coffee's, is in the picker already.
const UI_ICONS = ['tb-brand-telegram'];

const names = [...new Set([...ICON_CATEGORIES.flatMap(([, list]) => list), ...UI_ICONS])];
const paths = {};
for (const name of names) paths[name] = await icon(name);

const head = (c) => `${c} Made by scripts/vendor-place-icons.mjs from Lucide ${VERSION} (lucide.dev, ISC licence:
${c} Copyright (c) Lucide Icons and Contributors) and Tabler Icons ${TABLER} (tabler.io/icons, MIT
${c} licence: Copyright (c) Paweł Kuna), the tb- ones, with a few drawn for this project. Never
${c} edit by hand: run the script again.`;

writeFileSync(join(ROOT, 'main-site/js/place-icons.js'), `${head('//')}
//
// The icons a saved place or a favourites list can wear: PlaceIcons.svg(name) draws one,
// PlaceIcons.CATEGORIES is what the picker shows (js/icon-pick.js). Plain script: exports go on window.
(function () {
  var CATEGORIES = ${JSON.stringify(ICON_CATEGORIES)};
  var PATHS = ${JSON.stringify(paths, null, 0).replace(/\],"/g, '],\n    "')};
  function has(name) { return typeof name === 'string' && Object.prototype.hasOwnProperty.call(PATHS, name); }
  // Hidden from screen readers, as js/icons.js's are; '' for a name it doesn't know.
  function svg(name) {
    if (!has(name)) return '';
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' +
      PATHS[name].map(function (d) { return '<path d="' + d + '"/>'; }).join('') + '</svg>';
  }
  window.PlaceIcons = { CATEGORIES: CATEGORIES, has: has, svg: svg };
})();
`);

const dart = (s) => `'${s.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
writeFileSync(join(ROOT, 'flutter/lib/data/place_icons_data.dart'), `${head('//')}
//
// The icons a saved place or a favourites list can wear, as main-site/js/place-icons.js has
// them: drawn by PlaceIcon (lib/widgets/place_icon.dart), picked in lib/widgets/icon_pick.dart.

const placeIconCategories = <(String, List<String>)>[
${ICON_CATEGORIES.map(([id, list]) => `  (${dart(id)}, [${list.map(dart).join(', ')}]),`).join('\n')}
];

const placeIconPaths = <String, List<String>>{
${names.map((name) => `  ${dart(name)}: [${paths[name].map(dart).join(', ')}],`).join('\n')}
};
`);

console.log(`${names.length} icons in ${ICON_CATEGORIES.length} categories`);
