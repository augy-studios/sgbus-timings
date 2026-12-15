// Where Navigate plans: Singapore and Johor Bahru, Malaysia, roughly, as one box. A few bus
// services (160, 170, 170X, 950 and the Causeway Link ones) cross the Causeway or the Second
// Link into Johor Bahru, and the router rides them to its stops there (JB Sentral, Larkin
// Terminal), so a journey can end there. The box takes in the city and what its buses reach
// (Larkin Terminal, the furthest, is at 1.4955) with a margin, and stops short of the rest of
// Johor: a point outside it, such as Batam or Kuala Lumpur, is a mistake, not a journey.
// In step with the copies that only keep a place another device sends over: js/places.js,
// js/sync.js, js/recents.js, js/history.js, the app's features/sync/sync.dart and
// data/recents.dart, and the bot's sync_bot.py.
export const NAV_AREA = { lat: [1.15, 1.62], lng: [103.55, 104.1] };

export const inNavArea = ({ lat, lng }) =>
  Number.isFinite(lat) && Number.isFinite(lng)
  && lat > NAV_AREA.lat[0] && lat < NAV_AREA.lat[1] && lng > NAV_AREA.lng[0] && lng < NAV_AREA.lng[1];

// What the API says when a point isn't.
export const AREA_WORDS = "Singapore or Johor Bahru, Malaysia";
