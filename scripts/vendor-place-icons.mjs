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
// The Pixel animals are Wildicons', filled: see WILDICONS.
//
// The animals come from three more sets as well, through Iconify's packages of them (one JSON file
// each, pinned below), all on the same 24 grid with round strokes: IconOven (ov-), Lucide Lab
// (lb-) and UIX Icons (ux-). Their names start with those letters, so they never clash.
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
// The animal sets: prefix, Iconify package and its version.
const ICONIFY = {
  ov: ['iconoven', '1.2.1'], // IconOven (iconoven.com, by Appic Marketing), MIT licence
  lb: ['lucide-lab', '1.2.3'], // Lucide Lab (github.com/lucide-icons/lucide-lab), ISC licence
  ux: ['uix', '1.2.0'], // UIX Icons Regular (github.com/mdrakibshekh/uix-icons), MIT licence
};
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

// Wildicons (wildicons.fun, by Alejandro, @alelepd; MIT licence): 240 wildlife icons, solid
// pixel art on a 32 grid, not strokes, drawn filled (FILLED below). Their animals make the Pixel
// animals tab, and their plants the Pixel plants tab. Each is the file's name, or "file:name"
// where its name here reads better; stored as wi-<name>.
const WILD_NAMES = (list) => list.map((w) => { const [file, name] = w.split(':'); return [`wi-${(name || file).replace(/_/g, '-')}`, file]; });
const WILDICONS = WILD_NAMES([
  'cat', 'dog', 'dachshund', 'greyhound', 'rabbit', 'guinea_pig:guinea-pig', 'chinchilla', 'mouse', 'rat',
  'horse', 'donkey', 'cow', 'buffalo', 'yak', 'pig', 'sheep', 'goat', 'llama', 'camel', 'chicken', 'rooster',
  'duck', 'goose', 'turkey', 'monkey', 'gorilla', 'lemur', 'sloth', 'kinkajou', 'aardvark', 'anteater',
  'armadillo', 'pangolin', 'hedgehog', 'echidna', 'porcupine', 'mole', 'bat', 'squirrel', 'jerboa', 'hare',
  'beaver', 'capybara', 'raccoon', 'skunk', 'badger', 'weasel', 'suricate:meerkat', 'fox',
  'fox_fennec:fennec-fox', 'wolf', 'wild_dog:wild-dog', 'jackal', 'hyena', 'lion', 'lioness', 'tiger',
  'leopard', 'cheetah', 'bear', 'bear_panda:panda', 'koala', 'kangaroo', 'wombat',
  'tasmanian_devil:tasmanian-devil', 'platypus', 'elephant', 'rhino', 'hippo', 'tapir', 'giraffe', 'zebra',
  'deer', 'moose', 'reindeer', 'gazelle', 'saiga_antelope:saiga', 'bison', 'wildboar:wild-boar',
  'warhog:warthog', 'eagle', 'harpy_eagle:harpy-eagle', 'falcon', 'condor', 'vulture', 'owl', 'raven',
  'pigeon', 'robin', 'finch', 'swallow', 'lovebird', 'parrot', 'cockatoo', 'hummingbird', 'kingfisher',
  'woodpecker', 'toucan', 'hornbill', 'peacock', 'pheasant', 'monal', 'lapwing_queltehue:lapwing', 'seagull',
  'albatross', 'pelican', 'puffin', 'penguin', 'flamingo', 'stork', 'shoebill', 'swan', 'ostrich',
  'cassowary', 'kiwi', 'fish', 'gold_fish:goldfish', 'clownfish', 'angelfish', 'anglerfish', 'lumpfish',
  'blowfish:puffer-fish', 'catfish', 'knifefish', 'flyingfish:flying-fish', 'salmon', 'tuna', 'sturgeon',
  'swordfish', 'eel', 'shark', 'shark_hammer_head:hammerhead', 'stingray', 'seahorse', 'dolphin', 'orca',
  'whale', 'cachalot:sperm-whale', 'narwhal', 'seal', 'sealion:sea-lion', 'walrus', 'manatee', 'otter',
  'turtle_sea:sea-turtle', 'octopus', 'octopus_dumbo:dumbo-octopus', 'squid', 'jellyfish', 'coral', 'sea_sponge:sponge', 'crab', 'lobster',
  'shrimp', 'scallop_clam:scallop', 'sea_star:starfish', 'urchin:sea-urchin', 'anemone',
  'dragonslug:sea-slug', 'seamonk:sea-monkey', 'flatworn:flatworm', 'bee', 'wasp', 'ant', 'termite',
  'butterfly', 'caterpillar', 'caterpillar_dragon:dragon-caterpillar', 'ladybug', 'beetle_stag:stag-beetle',
  'beetle_rhinoceros:rhino-beetle', 'beetle_longhorn:longhorn-beetle', 'firefly', 'dragonfly', 'mosquito',
  'fly', 'cockroach', 'grasshopper', 'mantis', 'walkingstick:stick-insect', 'earwig', 'flea', 'tick', 'mite',
  'spider', 'scorpion', 'centipede', 'millipede', 'woodlouse', 'snail', 'slug', 'worm', 'turtle', 'lizard',
  'iguana', 'chameleon', 'axolotl', 'crocodile', 'snake', 'python', 'anaconda', 'frog', 'toad', 'tadpole',
  'trex:t-rex', 'velociraptor', 'triceraptops:triceratops', 'stegosaurus', 'dino_diplodocus:diplodocus',
  'parasaurolophus', 'pterodactyl', 'plesiosaurus', 'dragon', 'dragon_chinese:chinese-dragon', 'phoenix',
  'unicorn', 'pegasus', 'centaur', 'minotaur',
]);
const WILD_PLANTS = WILD_NAMES([
  'tree_big:big-tree', 'tree_simple:tree', 'tree_egg:round-tree', 'tree_pine:pine', 'tree_willow:willow', 'palm',
  'tree_cactus_big:cactus', 'tree_cactus_small:small-cactus', 'aloe', 'xerophile:succulent', 'trachyandra',
  'flower_big:flower', 'flower_small:small-flower', 'corpse_flower:corpse-flower', 'venus_flytrap:venus-flytrap',
  'cape_sundew:sundew', 'dolls_eye_plant:dolls-eye', 'ghost_pipe:ghost-pipe', 'mushroom_big:mushroom',
  'mushroom_small:small-mushroom', 'rocks',
]);
const WILD_FILE = Object.fromEntries([...WILDICONS, ...WILD_PLANTS]);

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
  // Animals, in five tabs, as nearly every animal as the icon sets below draw.
  // Pets and farm animals, with their things. The pets stay in Outdoors too.
  ['pets', [
    'paw-print', 'dog', 'cat', 'rabbit', 'tb-dog-bowl', 'doghouse', 'bone', 'ov-dog-sitting', 'ov-guide-dog',
    'ux-dog-breed-bulldog', 'ux-dog-breed-dachshund', 'ux-husky-dog', 'ov-cat-sleeping', 'ux-cat-breed-persian', 'ov-hamster',
    'ux-gerbil', 'ov-guinea-pig', 'ux-chinchilla', 'ov-ferret', 'ov-mouse-animal', 'rat', 'ov-bird-cage', 'ux-goldfish',
    'tb-horse', 'ov-donkey', 'tb-pig', 'ov-cow', 'lb-cow-head', 'ux-bull', 'ux-buffalo', 'ov-sheep', 'ov-goat', 'ov-llama',
    'ux-alpaca', 'ov-camel', 'ov-chicken', 'ux-cute-chick', 'ux-hen-with-chicks', 'ov-chicken-coop', 'ov-horse-stable',
  ]],
  // Wild animals, and two from stories.
  ['wild', [
    'ov-monkey', 'ov-gorilla', 'ov-orangutan', 'ov-lemur', 'ov-sloth', 'ov-anteater', 'ov-armadillo', 'lb-hedgehog',
    'ov-porcupine', 'ov-mole', 'tb-bat', 'squirrel', 'ov-beaver', 'ov-raccoon', 'ov-skunk', 'ov-badger', 'ov-meerkat', 'ov-fox',
    'ux-arctic-fox', 'ov-wolf', 'ov-hyena', 'ov-lion', 'ov-tiger', 'ov-leopard', 'ov-cheetah', 'ux-bobcat', 'ov-bear', 'panda',
    'ov-koala', 'ov-kangaroo', 'ov-elephant', 'ux-mammoth', 'ov-rhino', 'ov-hippo', 'ov-giraffe', 'ov-zebra', 'tb-deer',
    'ov-moose', 'ov-reindeer', 'ov-bison', 'ux-antelope', 'ux-bighorn-sheep', 'lb-unicorn-head', 'tb-dragon',
  ]],
  // Birds.
  ['birds', [
    'bird', 'tb-canary', 'birdhouse', 'feather', 'ov-birds-flying', 'ov-parrot', 'ux-budgie', 'ov-owl', 'ov-eagle',
    'ov-falcon-perch', 'ov-crow', 'ov-pigeon', 'ov-dove-peace', 'ov-sparrow', 'ux-chickadee', 'ux-darwin-finch', 'ov-seagull',
    'ov-pelican', 'ov-flamingo', 'ov-peacock', 'ux-pheasant', 'ux-guinea-fowl', 'ov-swan', 'ov-duck', 'ov-goose',
    'ov-thanksgiving-turkey', 'ov-kiwi-bird', 'ov-penguin',
  ]],
  // Sea life.
  ['sea', [
    'fish', 'ov-fish-school', 'ux-coral-reef-fish', 'shell', 'shrimp', 'ov-lobster', 'ov-crab', 'ov-octopus', 'ov-squid',
    'ux-cuttlefish', 'ov-jellyfish', 'ov-starfish', 'ov-sea-urchin', 'ov-seahorse', 'ux-eel', 'ov-shark', 'ov-manta-ray',
    'ov-dolphin', 'ov-whale', 'ov-narwhal', 'ov-seal', 'ov-walrus', 'ov-otter', 'ov-sea-turtle', 'ov-clam', 'ov-oyster-pearl',
    'ov-coral', 'ux-anemone',
  ]],
  // Bugs, then reptiles, amphibians and dinosaurs.
  ['bugs', [
    'bug', 'tb-butterfly', 'ov-bee', 'ov-ant', 'ov-ladybug', 'lb-beetle-scarab', 'ov-firefly', 'ov-dragonfly', 'ov-mosquito',
    'ux-fly', 'ux-cockroach', 'ux-cicada', 'tb-spider', 'snail', 'ux-pest-slug', 'worm', 'turtle', 'ov-snake', 'ov-lizard',
    'ux-gecko', 'ov-iguana', 'ov-chameleon', 'ux-komodo-dragon', 'ov-crocodile', 'ov-frog', 'ux-toad', 'ux-tadpole', 'ux-newt',
    'ov-salamander', 'ov-axolotl', 'ux-t-rex', 'ux-brontosaurus', 'ux-stegosaurus', 'ux-triceratops',
  ]],
  // Pixel animals: Wildicons', filled, in their own tab so the outline tabs keep one look.
  ['pixel', WILDICONS.map(([name]) => name)],
  // Pixel plants: Wildicons' trees, cacti, flowers, mushrooms and rocks.
  ['pixplants', WILD_PLANTS.map(([name]) => name)],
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

// A download, tried again after a busy or failing server's answer (unpkg's 503s, a 429).
async function get(url) {
  for (let i = 0; ; i++) {
    const res = await fetch(url);
    if (res.ok || i === 4 || (res.status < 500 && res.status !== 429)) return res;
    await new Promise((r) => setTimeout(r, 1000 * 2 ** i));
  }
}

const sets = {};
async function iconify(prefix, key) {
  const [pkg, ver] = ICONIFY[prefix];
  if (!sets[prefix]) {
    const res = await get(`https://unpkg.com/@iconify-json/${pkg}@${ver}/icons.json`);
    if (!res.ok) throw new Error(`${pkg}: ${res.status}`);
    sets[prefix] = await res.json();
  }
  const set = sets[prefix];
  const ic = set.icons[key];
  if (!ic) throw new Error(`${prefix}-${key}: not in ${pkg}`);
  if ((ic.width || set.width || 16) !== 24 || (ic.height || set.height || 16) !== 24 || ic.left || ic.top) throw new Error(`${prefix}-${key}: not on a 24 grid`);
  // Strokes only: the site and the app draw every path as a stroke, so a filled shape or a
  // transform would come out wrong.
  if (/fill="currentColor"|transform=|<use|<mask/.test(ic.body)) throw new Error(`${prefix}-${key}: not plain strokes`);
  return [...ic.body.matchAll(/<(\w+)\b([^>]*?)\/?>/g)].filter((m) => m[1] !== 'g' && !/stroke="none"/.test(m[2])).map((m) => toPath(m[1], attrs(m[2])));
}

// A Wildicon: its paths, each filled with the even-odd rule, on its own 32 grid. Its file must be
// that and nothing else (no strokes, no clipping but to the grid itself), or this stops. The
// coral and the sponge run off the grid and are clipped to it, as every filled one is drawn.
async function wildicon(name) {
  const res = await get(`https://wildicons.fun/_assets/_svg/${WILD_FILE[name]}.svg`);
  if (!res.ok) throw new Error(`${name}: ${res.status}`);
  const svg = await res.text();
  const gridClip = /<clipPath id="(\w+)">\s*<rect width="32" height="32" fill="white"\/>\s*<\/clipPath>/;
  const bare = svg.replace(/<\?xml[^>]*>/, '').replace(gridClip, '').replace(/<\/?(g|defs)\b[^>]*>/g, '').replace(/ clip-path="url\(#\w+\)"/g, '');
  if (!/viewBox="0 0 32 32"/.test(svg) || /clip-path|stroke=|transform=|<(?!svg|path|\/)/.test(bare)) throw new Error(`${name}: not plain filled paths on a 32 grid`);
  // A path without even-odd is always one outline, so even-odd draws it the same.
  return [...svg.matchAll(/<path\b([^>]*?)\/?>/g)].map((m) => attrs(m[1]).d.replace(/\s+/g, ' ').trim());
}

async function icon(name) {
  if (WILD_FILE[name]) return wildicon(name);
  const pre = name.slice(0, 2);
  if (name[2] === '-' && ICONIFY[pre]) return iconify(pre, name.slice(3));
  if (DRAWN[name]) return [...DRAWN[name].matchAll(/<(\w+)\b([^>]*?)\/?>/g)].map((m) => toPath(m[1], attrs(m[2])));
  const url = name.startsWith('tb-')
    ? `https://unpkg.com/@tabler/icons@${TABLER}/icons/outline/${name.slice(3)}.svg`
    : `https://unpkg.com/lucide-static@${VERSION}/icons/${name}.svg`;
  const res = await get(url);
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

// Words the picker's search finds an icon by, besides its name and its tabs' names: Lucide's and
// Tabler's own tags, and a few for those drawn here. The other sets have none.
const OWN_TAGS = {
  rice: 'chicken rice nasi hawker food', noodles: 'mee hawker ramen food', 'bubble-tea': 'boba milk tea drink',
  satay: 'skewer grill hawker food', dumpling: 'dim sum xiao long bao food', durian: 'fruit king of fruits',
  'picnic-basket': 'picnic park', 'picnic-blanket': 'picnic park', 'dharma-wheel': 'buddhist temple',
};
// And for the animals, whose sets have no tags: their kind, and other names they go by.
const ANIMAL_TAGS = [
  ['dinosaur dino prehistoric', ['ux-t-rex', 'ux-brontosaurus', 'ux-stegosaurus', 'ux-triceratops', 'ux-mammoth', 'wi-t-rex', 'wi-velociraptor', 'wi-triceratops', 'wi-stegosaurus', 'wi-diplodocus', 'wi-parasaurolophus', 'wi-pterodactyl', 'wi-plesiosaurus']],
  ['insect', ['ov-bee', 'ov-ant', 'ov-ladybug', 'lb-beetle-scarab', 'ov-firefly', 'ov-dragonfly', 'ov-mosquito', 'ux-fly', 'ux-cockroach', 'ux-cicada', 'tb-butterfly', 'wi-bee', 'wi-wasp', 'wi-ant', 'wi-termite', 'wi-butterfly', 'wi-ladybug', 'wi-stag-beetle', 'wi-rhino-beetle', 'wi-longhorn-beetle', 'wi-firefly', 'wi-dragonfly', 'wi-mosquito', 'wi-fly', 'wi-cockroach', 'wi-grasshopper', 'wi-mantis', 'wi-stick-insect', 'wi-earwig', 'wi-flea']],
  ['myth legend', ['tb-dragon', 'lb-unicorn-head', 'wi-dragon', 'wi-chinese-dragon', 'wi-phoenix', 'wi-unicorn', 'wi-pegasus', 'wi-centaur', 'wi-minotaur']],
  ['ape', ['ov-gorilla', 'ov-orangutan', 'wi-gorilla']],
  ['killer whale', ['wi-orca']],
  ['blowfish', ['wi-puffer-fish']],
  ['ladybird', ['ov-ladybug', 'wi-ladybug']],
  ['bunny', ['rabbit', 'wi-rabbit', 'wi-hare']],
  ['puppy', ['ov-dog-sitting', 'ov-guide-dog', 'ux-dog-breed-bulldog', 'ux-dog-breed-dachshund', 'ux-husky-dog', 'wi-dog', 'wi-dachshund', 'wi-greyhound']],
  ['kitten', ['ov-cat-sleeping', 'ux-cat-breed-persian', 'wi-cat']],
  ['bull', ['wi-buffalo', 'wi-bison']],
  ['hen', ['ov-chicken', 'wi-chicken', 'ux-hen-with-chicks']],
  ['cockerel', ['wi-rooster']],
  ['desert', ['wi-cactus', 'wi-small-cactus', 'wi-aloe', 'wi-succulent', 'wi-trachyandra']],
  ['carnivorous', ['wi-venus-flytrap', 'wi-sundew']],
  ['toadstool fungus', ['wi-mushroom', 'wi-small-mushroom']],
  ['stone', ['wi-rocks']],
];

async function tagsOf(names) {
  const lucide = await (await get(`https://unpkg.com/lucide-static@${VERSION}/tags.json`)).json();
  const tabler = await (await get(`https://unpkg.com/@tabler/icons@${TABLER}/icons.json`)).json();
  const out = {};
  const unknown = ANIMAL_TAGS.flatMap(([, list]) => list).filter((name) => !names.includes(name));
  if (unknown.length) throw new Error(`ANIMAL_TAGS: not icons: ${unknown.join(', ')}`);
  for (const name of names) {
    const raw = [...(OWN_TAGS[name] ? [OWN_TAGS[name]] : (name.startsWith('tb-') ? tabler[name.slice(3)]?.tags : lucide[name]) || []),
      ...ANIMAL_TAGS.filter(([, list]) => list.includes(name)).map(([words]) => words)];
    if (!raw.length) continue;
    // Each word once, lower case, leaving out those already in its name.
    const own = new Set(name.replace(/^(tb|ov|lb|ux|wi)-/, '').split('-'));
    const words = [...new Set(raw.join(' ').toLowerCase().split(/[^a-z0-9]+/))].filter((w) => w.length > 1 && !own.has(w));
    if (words.length) out[name] = words.join(' ');
  }
  return out;
}

const names = [...new Set([...ICON_CATEGORIES.flatMap(([, list]) => list), ...UI_ICONS])];
const paths = {};
for (const name of names) paths[name] = await icon(name);
const FILLED = names.filter((name) => WILD_FILE[name]);
const tags = await tagsOf(names);

const head = (c) => `${c} Made by scripts/vendor-place-icons.mjs from Lucide ${VERSION} (lucide.dev, ISC licence:
${c} Copyright (c) Lucide Icons and Contributors) and Tabler Icons ${TABLER} (tabler.io/icons, MIT
${c} licence: Copyright (c) Paweł Kuna), the tb- ones, with a few drawn for this project. The animals
${c} also come from IconOven ${ICONIFY.ov[1]} (iconoven.com, MIT licence), the ov- ones; Lucide Lab
${c} (lucide-icons/lucide-lab, ISC licence: Copyright (c) Lucide Icons and Contributors), the lb- ones;
${c} and UIX Icons (mdrakibshekh/uix-icons, MIT licence: MD Rakib Shekh), the ux- ones, through
${c} Iconify's packages; and Wildicons (wildicons.fun, MIT licence: Alejandro, @alelepd), the wi- ones.
${c} Never edit by hand: run the script again.`;

writeFileSync(join(ROOT, 'main-site/js/place-icons.js'), `${head('//')}
//
// The icons a saved place or a favourites list can wear: PlaceIcons.svg(name) draws one,
// PlaceIcons.CATEGORIES is what the picker shows (js/icon-pick.js). Plain script: exports go on window.
(function () {
  var CATEGORIES = ${JSON.stringify(ICON_CATEGORIES)};
  var PATHS = ${JSON.stringify(paths, null, 0).replace(/\],"/g, '],\n    "')};
  // Drawn filled on a 32 grid, not stroked on a 24 one: the Pixel animals.
  var FILLED = ${JSON.stringify(Object.fromEntries(FILLED.map((name) => [name, 1])))};
  // The search's words for each (js/icon-pick.js).
  var TAGS = ${JSON.stringify(tags, null, 0).replace(/","/g, '",\n    "')};
  function has(name) { return typeof name === 'string' && Object.prototype.hasOwnProperty.call(PATHS, name); }
  function filled(name) { return has(name) && FILLED[name] === 1; }
  function tags(name) { return has(name) && TAGS[name] || ''; }
  // Hidden from screen readers, as js/icons.js's are; '' for a name it doesn't know.
  function svg(name) {
    if (!has(name)) return '';
    if (filled(name)) {
      return '<svg viewBox="0 0 32 32" fill="currentColor" aria-hidden="true" focusable="false">' +
        PATHS[name].map(function (d) { return '<path fill-rule="evenodd" d="' + d + '"/>'; }).join('') + '</svg>';
    }
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' +
      PATHS[name].map(function (d) { return '<path d="' + d + '"/>'; }).join('') + '</svg>';
  }
  window.PlaceIcons = { CATEGORIES: CATEGORIES, has: has, svg: svg, filled: filled, tags: tags };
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

/// Drawn filled (each path with the even-odd rule) on a 32 grid, not stroked on a 24 one.
const placeIconFilled = <String>{
${FILLED.map((name) => `  ${dart(name)},`).join('\n')}
};

/// The search's words for each (lib/widgets/icon_pick.dart).
const placeIconTags = <String, String>{
${Object.entries(tags).map(([name, t]) => `  ${dart(name)}: ${dart(t)},`).join('\n')}
};

const placeIconPaths = <String, List<String>>{
${names.map((name) => `  ${dart(name)}: [${paths[name].map(dart).join(', ')}],`).join('\n')}
};
`);

console.log(`${names.length} icons in ${ICON_CATEGORIES.length} categories`);
