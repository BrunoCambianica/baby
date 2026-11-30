// Stockage local : les réglages et l'historique restent sur le téléphone.
const KEYS = {
  // Le foyer (voir household.js) ; « sb.enfant » : l'enfant affiché sur ce téléphone.
  profile: 'sb.profil',
  child: 'sb.enfant',
  forecast: 'sb.meteo',
  // Qualité de l'air prévue (Open-Meteo, CAMS) : { code, at, data }.
  air: 'sb.air',
  climate: 'sb.normales',
  days: 'sb.jours',
  hidden: 'sb.masques',
  widget: 'sb.widget',
  promo: 'sb.promo',
  // Rappel du soir, propre à ce téléphone : { on, at: 'HH:MM' }.
  reminder: 'sb.rappel',
  // Famille partagée avec l'autre parent : { secret, version, dirty, synced_at } (voir famille.js).
  family: 'sb.famille',
  // Sorties choisies dans Dehors, propres à ce téléphone : { 'AAAA-MM-JJ': 'HH:MM' } (heure de départ).
  outings: 'sb.sorties',
  // Heure du coucher de bébé, propre à ce téléphone : après elle, l'app passe en sombre (« HH:MM »).
  bedtime: 'sb.coucher',
  // Partir : la sortie préparée (lieu, départ, retour, modes, cases cochées), la météo de là-bas, et « Vos affaires »
  // (ajoutées par le parent, reprises d'une sortie à l'autre).
  trip: 'sb.partir',
  placeForecast: 'sb.meteo-partir',
  packExtras: 'sb.partir-affaires',
  // Date du premier lancement sur ce téléphone (ms) : sert seulement à ranger l'usage en tranches (j0, j1, j2-3…).
  firstSeen: 'sb.premier',
};

function read(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch (e) {
    return fallback;
  }
}

function write(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch (e) {
    return false;
  }
}

export const store = {
  profile: () => read(KEYS.profile, null),
  saveProfile: (profile) => write(KEYS.profile, profile),
  forecast: () => read(KEYS.forecast, null),
  saveForecast: (entry) => write(KEYS.forecast, entry),
  air: () => read(KEYS.air, null),
  saveAir: (entry) => write(KEYS.air, entry),
  climate: () => read(KEYS.climate, null),
  saveClimate: (entry) => write(KEYS.climate, entry),
  days: () => read(KEYS.days, []),
  markDay(date) {
    const days = read(KEYS.days, []);
    if (!days.includes(date)) write(KEYS.days, [...days, date].slice(-180));
  },
  currentChild: () => read(KEYS.child, null),
  setCurrentChild: (id) => write(KEYS.child, id),
  // Suggestions d'achat masquées, par enfant : « identifiant|catégorie:taille ».
  hidden: () => read(KEYS.hidden, []),
  hide: (key) => write(KEYS.hidden, [...new Set([...read(KEYS.hidden, []), key])]),
  // Les suggestions masquées avant la 0.6 (un seul enfant) reviennent au premier enfant.
  adoptHidden: (childId) => write(KEYS.hidden, read(KEYS.hidden, []).map((key) => (key.includes('|') ? key : `${childId}|${key}`))),
  widgetCopied: () => read(KEYS.widget, null),
  markWidgetCopied: () => write(KEYS.widget, { at: Date.now() }),
  reminder: () => read(KEYS.reminder, { on: false, at: '20:00' }),
  family: () => read(KEYS.family, null),
  saveFamily: (value) => write(KEYS.family, value ?? null),
  saveReminder: (value) => write(KEYS.reminder, value),
  outings: () => read(KEYS.outings, {}),
  // Les sorties d'un jour (voir main.js, outingsOf) ; les jours passés sont oubliés.
  saveOutings(date, list, today) {
    const kept = Object.fromEntries(Object.entries(read(KEYS.outings, {})).filter(([day]) => day >= today && day !== date));
    write(KEYS.outings, list.length ? { ...kept, [date]: list } : kept);
  },
  bedtime: () => { const v = read(KEYS.bedtime, '19:30'); return /^\d{2}:\d{2}$/.test(v) ? v : '19:30'; },
  saveBedtime: (value) => write(KEYS.bedtime, value),
  trip: () => read(KEYS.trip, null),
  saveTrip: (trip) => write(KEYS.trip, trip ?? null),
  placeForecast: () => read(KEYS.placeForecast, null),
  savePlaceForecast: (entry) => write(KEYS.placeForecast, entry),
  packExtras: () => { const v = read(KEYS.packExtras, []); return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []; },
  savePackExtras: (list) => write(KEYS.packExtras, list),
  // Premier lancement : enregistré à l'appel, puis relu ; nombre de jours écoulés depuis.
  daysSinceFirst: () => {
    const now = Date.now();
    let at = read(KEYS.firstSeen, 0);
    if (!(at > 0)) { at = now; write(KEYS.firstSeen, at); }
    return Math.max(0, (now - at) / 86400000);
  },
  promoHidden: () => read(KEYS.promo, false),
  hidePromo: () => write(KEYS.promo, true),
  clear() {
    for (const key of [...Object.values(KEYS), 'sb.retours']) {
      try {
        localStorage.removeItem(key);
      } catch (e) {
        // Stockage indisponible : rien à effacer.
      }
    }
  },
};
