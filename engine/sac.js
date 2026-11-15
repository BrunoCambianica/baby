// Partir : la liste de ce qu'on emporte pour une sortie loin de chez soi ou une nuit ailleurs (1 à 3 nuits).
// Suggestions pratiques, sans portée sanitaire : les quantités suivent la durée, l'âge et les habitudes notées pour
// chaque enfant (biberons, cuillère, tétine, doudou, couches) ; ce que demande le temps vient du moteur (engine.js,
// evaluate), calculé avec la météo de là-bas. Rien ici n'est lu par les widgets : leur moteur ne change pas.
//
// La liste est rangée par contenant (rules.sac.groups) : le sac à langer, la valise (avec une nuit), le matériel (ce qui
// va dans le coffre ou sous la poussette), vos affaires (ajoutées par le parent, gardées d'une sortie à l'autre).
// Une habitude pas encore notée devient une question dans la liste, à la place de ce qu'elle ajouterait.
import { buildInput, outingWindow } from './adapter.js';
import { addDays, ageMonths, evaluate, fmtMin, toMin } from './engine.js';

const slotOf = (J, item) => Object.keys(J.slots).find((slot) => J.slots[slot].includes(item)) ?? null;
const uniq = (list) => [...new Set(list)];

// La sortie : son début et sa fin en minutes depuis le début du jour du départ, ses nuits, et ses heures éveillées
// (la durée moins les heures de nuit, rules.sac.night_hours par nuit).
export function tripSpan(trip, S) {
  const days = Math.round((Date.parse(`${trip.end_date}T00:00:00Z`) - Date.parse(`${trip.date}T00:00:00Z`)) / 86400000);
  const nights = Math.max(0, Math.min(S.max_nights, days));
  const from = toMin(trip.start);
  const to = days * 24 * 60 + toMin(trip.end);
  const hours = Math.max(0.5, (to - from) / 60);
  return { nights, from, to, hours, awake: Math.max(0.5, hours - nights * S.night_hours) };
}

// Les jours de la sortie, chacun avec ses heures : le départ jusqu'au soir, les jours pleins dans la plage horaire du
// foyer, le dernier jusqu'au retour. `window` : la plage horaire du foyer ({ from, to }).
export function tripDays(trip, S, window) {
  const { nights } = tripSpan(trip, S);
  if (!nights) return [{ date: trip.date, from: trip.start, to: trip.end }];
  return Array.from({ length: nights + 1 }, (_, k) => {
    const date = addDays(trip.date, k);
    const from = k === 0 ? trip.start : window.from;
    const to = k === nights ? trip.end : k === 0 ? (toMin(window.to) > toMin(trip.start) ? window.to : fmtMin(Math.min(23 * 60, toMin(trip.start) + 60))) : window.to;
    return { date, from, to: toMin(to) > toMin(from) ? to : fmtMin(Math.min(24 * 60 - 1, toMin(from) + 60)) };
  });
}

// Les repas à la cuillère pendant la sortie : les heures de rules.sac.spoon.meals comprises entre le départ et le retour.
function mealsDuring(trip, S, span) {
  const times = [];
  for (let d = 0; d <= span.nights; d++) {
    for (const at of S.spoon.meals) {
      const m = d * 24 * 60 + toMin(at);
      if (m >= span.from && m < span.to) times.push(at);
    }
  }
  return times;
}

const everyFor = (S, age) => (S.diapers.every_h.find((b) => b.until_months === null || age < b.until_months) ?? S.diapers.every_h.at(-1)).h;

// La liste d'un enfant. `kid` : { id, name, age_months, care, days: [{ date, main, carrier, car }], night, indoor }
// où `main` est la journée du moteur dans le mode principal sur place (poussette, porte-bébé, à pied), `carrier` celle
// en porte-bébé quand il s'ajoute à la poussette, `car` celle en voiture (dans le siège, puis en sortant) ; `night` la
// nuit du moteur pour la chambre de là-bas ; `indoor` sa tenue de la maison (le dessous de la tenue de rechange).
export function kidList(trip, kid, R) {
  const S = R.sac;
  const J = R.journee;
  const span = tripSpan(trip, S);
  const age = kid.age_months;
  const care = kid.care ?? {};
  const items = [];
  const questions = [];
  const add = (group, id, { qty = null, why = null, label = null } = {}) => items.push({ group, id, qty, why, label });
  const fixed = (item) => J.fixed_slots.includes(slotOf(J, item));

  // Questions, dans l'ordre où elles se posent ; une habitude pas notée n'ajoute rien, sauf les couches (supposées).
  const asks = [
    ['couches', age >= S.diapers.ask_from_months],
    ['biberon', true],
    ['cuillere', age >= S.spoon.ask_from_months],
    ['tetine', true],
    ['doudou', true],
  ];
  for (const [key, applies] of asks) if (applies && care[key] === undefined) questions.push(key);
  const diapers = age < S.diapers.ask_from_months || care.couches !== false;

  // Le sac à langer.
  if (diapers) {
    const every = everyFor(S, age);
    const qty = Math.ceil(span.awake / every) + span.nights * S.diapers.per_night + S.diapers.spare;
    add('sac', 'couches', { qty, why: span.nights ? ['pack.why.couches_nuits', { every }] : ['pack.why.couches', { every }] });
    add('sac', 'lingettes');
    add('sac', 'creme_change');
    add('sac', 'tapis_langer');
  }
  const under = uniq(kid.indoor.filter(fixed));
  add('sac', 'rechange', { why: ['pack.why.rechange', { items: under }] });
  add('sac', 'sac_linge');
  const bottle = care.biberon && Number(care.biberon.every_h) > 0 ? care.biberon : null;
  if (bottle) {
    const needed = Math.ceil(span.awake / bottle.every_h);
    if (span.nights) {
      add('sac', 'biberons', { qty: Math.min(needed, S.bottle.max_with_nights), why: ['pack.why.biberons_nuits', {}] });
      add('sac', 'lait', { why: ['pack.why.lait_nuits', {}] });
    } else {
      add('sac', 'biberons', { qty: needed, why: ['pack.why.biberons', { every: bottle.every_h }] });
      add('sac', 'lait', { why: ['pack.why.lait', { doses: needed + S.bottle.spare_doses }] });
    }
  }
  const spoon = age >= S.spoon.ask_from_months && care.cuillere === true;
  if (spoon) {
    const meals = mealsDuring(trip, S, span);
    if (meals.length) {
      add('sac', 'repas', { qty: meals.length, why: span.nights ? ['pack.why.repas_nuits', {}] : ['pack.why.repas', { times: uniq(meals) }] });
      add('sac', 'cuillere');
    }
  }
  if (bottle || spoon) add('sac', 'bavoir');
  if (age >= S.snack.from_months) {
    const m0 = toMin(S.snack.at);
    const snacks = Array.from({ length: span.nights + 1 }, (_, d) => d * 1440 + m0).filter((m) => m >= span.from && m < span.to).length;
    if (snacks) add('sac', 'gouter', { qty: snacks > 1 ? snacks : null, why: ['pack.why.gouter', {}] });
  }
  if (age >= S.water_from_months) add('sac', 'gourde');
  if (care.tetine === true) add('sac', 'tetine', { qty: S.pacifier.count, why: ['pack.why.tetine', {}] });
  if (care.doudou === true) add('sac', 'doudou');

  // Ce que demande le temps, jour après jour, dans le mode principal : une couche pour plus tard, un chapeau au soleil
  // (le sac) ; la protection contre la pluie ou le soleil de chaque mode (le matériel).
  const mains = kid.days.map((d) => d.main).filter(Boolean);
  const modes = trip.modes ?? [];
  const gearOf = (mode) => R.outfit.transport[mode] ?? {};
  const gear = new Set([...modes, ...mains.map((j) => j.transport)].flatMap((m) => [gearOf(m).rain_gear, gearOf(m).sun_gear]).filter(Boolean));
  const seen = new Set();
  for (const j of mains) {
    for (const b of j.bag) {
      if (seen.has(b.item) || gear.has(b.item) || b.reason === 'pluie') continue;
      if (b.reason === 'soleil' && !J.sun_hats.includes(b.item)) continue;
      seen.add(b.item);
      add('sac', b.item, { why: ['bag', { reason: b.reason, time: b.time ?? null, day: kid.days.find((d) => d.main === j)?.date }] });
    }
  }

  // Le matériel. En voiture, ce qu'il met en sortant : sa tenue du dehors (le mode principal, moins le siège auto).
  const first = kid.days[0];
  if (trip.car && first?.car?.car && first.main) {
    const seat = first.car.car.seat;
    const out = first.main.morning.filter((i) => !seat.includes(i));
    if (out.length) add('materiel', 'tenue_dehors', { why: ['pack.why.tenue_dehors', { items: out }] });
  }
  // Sans mode choisi sur place (dans les bras, ou rien de tout ça), la protection du mode de l'enfant reste.
  for (const mode of modes.length ? modes : [null]) {
    if (mode === 'poussette' || mode === 'porte_bebe') add('materiel', mode);
    const primary = mode === null || mode === modes[0];
    const dayOf = (j) => kid.days.find((d) => d.main === j || d.carrier === j)?.date;
    const journees = kid.days.map((d) => (primary ? d.main : mode === 'porte_bebe' ? d.carrier : null)).filter(Boolean);
    const sunGear = gearOf(mode ?? journees[0]?.transport).sun_gear;
    const rain = journees.flatMap((j) => j.bag.filter((b) => b.reason === 'pluie').map((b) => ({ ...b, day: dayOf(j) }))).at(0);
    if (rain && !items.some((x) => x.id === rain.item)) add('materiel', rain.item, { why: ['bag', { reason: 'pluie', time: rain.time ?? null, day: rain.day }] });
    const sun = journees.flatMap((j) => j.bag.filter((b) => b.reason === 'soleil' && b.item === sunGear).map((b) => ({ ...b, day: dayOf(j) }))).at(0);
    if (sun && !items.some((x) => x.id === sun.item)) add('materiel', sun.item, { why: ['bag', { reason: 'soleil', time: sun.time ?? null, day: sun.day }] });
    // Le porte-bébé en plus de la poussette : ce qu'il met à la place de la combinaison (manteau ou couverture de portage).
    if (mode === 'porte_bebe' && modes[0] !== 'porte_bebe') {
      const main = first?.main?.morning ?? [];
      const extra = (first?.carrier?.morning ?? []).filter((i) => !main.includes(i) && !fixed(i) && slotOf(J, i) === 'dessus');
      const combi = main.some((i) => slotOf(J, i) === 'dessus' && i.startsWith('combi'));
      for (const i of extra) add('materiel', i, { why: [combi ? 'pack.why.portage_au_lieu' : 'pack.why.portage', {}] });
    }
  }

  // La valise, avec une nuit : la gigoteuse de la chambre de là-bas, les vêtements par nuit, le lit s'il n'y en a pas.
  const relays = [];
  if (span.nights) {
    const n = kid.night;
    if (n && age < S.sleepbag_until_months) {
      add('valise', 'gigoteuse', { label: ['pack.label.gigoteuse', { tog: n.tog }], why: ['pack.why.gigoteuse', { room: trip.room_c, items: n.wear }] });
    }
    const clothes = uniq([...(n?.wear ?? []), ...under]);
    for (const i of clothes) add('valise', i, { qty: span.nights + 1, why: [n?.wear.includes(i) ? 'pack.why.par_nuit' : 'pack.why.par_jour', {}] });
    if (!trip.bed) add('valise', 'lit_parapluie', { why: ['pack.why.lit_parapluie', {}] });
    add('valise', 'thermometre', { why: ['pack.why.thermometre', {}] });
    add('valise', 'babyphone');
    add('valise', 'toilette', { why: ['pack.why.toilette', {}] });
    if (age < R.night.baby_until_months) relays.push(...S.valise_relays);
  }
  return { items, questions, relays };
}

// La liste de la sortie, tous enfants réunis : une même chose (mêmes contenant et objet) n'apparaît qu'une fois, avec
// la somme des quantités et, pour chaque enfant, sa part (`per`). Les objets communs (tapis, lit, babyphone…) ne se
// comptent pas deux fois. Renvoie { groups: [{ id, items }], questions: [{ kid, key }], relays }.
export function packList(trip, kids, R) {
  const S = R.sac;
  const shared = new Set(S.shared_items);
  const byKey = new Map();
  const questions = [];
  const relays = [];
  for (const kid of kids) {
    const list = kidList(trip, kid, R);
    // La cuillère d'un bébé devient, après 1 an, ses repas à emporter : même habitude, autre question.
    for (const key of list.questions) questions.push({ kid: kid.id, name: kid.name, key, ask: key === 'cuillere' && kid.age_months >= 12 ? 'repas' : key });
    relays.push(...list.relays);
    for (const x of list.items) {
      const key = `${x.group}:${x.id}`;
      const had = byKey.get(key);
      const part = { kid: kid.id, name: kid.name, qty: x.qty, why: x.why, label: x.label };
      if (!had) byKey.set(key, { key, group: x.group, id: x.id, qty: x.qty, why: x.why, label: x.label, per: [part] });
      else if (!shared.has(x.id)) {
        had.per.push(part);
        had.qty = (had.qty ?? 1) + (x.qty ?? 1);
      }
    }
  }
  const groups = S.groups.filter((g) => g !== 'vos').map((id) => ({ id, items: [...byKey.values()].filter((x) => x.group === id) }))
    .filter((g) => g.items.length);
  return { groups, questions, relays: uniq(relays) };
}

// Le mode principal sur place : la poussette d'abord (on l'habille pour elle, le porte-bébé ajoute son matériel), puis
// le porte-bébé, puis à pied.
const MODE_ORDER = ['poussette', 'porte_bebe', 'a_pied'];
export const orderModes = (modes) => MODE_ORDER.filter((m) => (modes ?? []).includes(m));

// La sortie calculée avec la météo de là-bas : pour chaque enfant, la journée du moteur de chaque jour (mode principal,
// porte-bébé en plus, voiture au départ), sa nuit dans la chambre de là-bas et sa tenue de la maison ; puis la liste.
// `children` : [{ id, name, profile, care }], `profile` étant le profil du moteur (voir main.js, engineProfile) ;
// `window` : la plage horaire du foyer ; `today`, `now` : le jour et l'heure (Paris), pour ne compter que ce qui vient.
// `sky` : le temps de là-bas à l'heure du départ, et ce qui demande une précaution pendant la sortie (premier jour).
// `weather` faux : la météo de là-bas n'est pas encore arrivée ; `forecast` (celle du foyer) ne sert qu'à la nuit et à
// la tenue de la maison, et la liste se fait sans ce que demande le temps.
export function planTrip({ trip, children, forecast, bundle, window, today, now, weather = true }) {
  const R = bundle.rules;
  const S = R.sac;
  const modes = orderModes(trip.modes);
  const days = tripDays(trip, S, window);
  const run = (profile, day, transport, extra = {}) => {
    try {
      const input = buildInput({
        forecast, profile: { ...profile, transport, outing_window: outingWindow(day.from, toMin(day.to)), ...extra },
        date: day.date, now: day.date === today ? now : '00:00', lat: trip.dest?.lat,
      });
      return evaluate(input, bundle);
    } catch (e) {
      return null;
    }
  };
  const kids = children.map((c) => {
    const main = modes[0] ?? c.profile.transport;
    const runs = days.map((day, k) => ({
      date: day.date,
      main: weather ? run(c.profile, day, main)?.journee ?? null : null,
      carrier: weather && modes.includes('porte_bebe') && main !== 'porte_bebe' ? run(c.profile, day, 'porte_bebe')?.journee ?? null : null,
      car: weather && trip.car && k === 0 ? run(c.profile, day, 'voiture')?.journee ?? null : null,
    }));
    const first = run(c.profile, days[0], main, { room_temp_c: trip.room_c ?? c.profile.room_temp_c });
    return {
      id: c.id, name: c.name, care: c.care ?? {},
      age_months: ageMonths(c.profile.birth, trip.date),
      days: runs,
      night: first?.night ?? null,
      indoor: first?.indoor.wear ?? [],
    };
  });
  // Le ciel de là-bas : l'heure du départ (l'heure pleine), et sur les heures de la sortie, la pluie, les rafales, l'UV.
  let sky = null;
  if (weather) try {
    const hourly = buildInput({ forecast, profile: children[0]?.profile ?? {}, date: trip.date, now: '00:00', lat: trip.dest?.lat }).forecast.hourly;
    const startH = `${trip.date}T${trip.start.slice(0, 2)}:00`;
    const at = hourly.find((h) => h.time === startH);
    const end = days[0].to;
    const span = hourly.filter((h) => h.time >= startH && h.time.slice(11, 16) < end);
    if (at) {
      const least = R.outfit.overlays.rain_cover_prob_at_least;
      const wet = span.find((h) => (h.precip_prob ?? 0) >= least);
      const top = (key) => Math.max(0, ...span.map((h) => h[key] ?? 0));
      sky = {
        time: at.time.slice(11, 16), temp_c: at.temp_c, feels_c: at.feels_c, weather_code: at.weather_code ?? null, precip_prob: at.precip_prob ?? 0,
        rain: wet ? { prob: top('precip_prob'), time: wet.time.slice(11, 16) } : null,
        gust_kmh: top('gust_kmh'), uv: top('uv'),
      };
    }
  } catch (e) {
    sky = null;
  }
  return { kids, days, sky, list: packList({ ...trip, modes }, kids, R) };
}

// Contrôle de la liste : chaque objet a son libellé et son dessin, chaque raison son message, chaque question son texte.
// `drawn` : les objets que l'app sait dessiner (vêtements du moteur et objets de app/js/objets.js).
export function lintSac(bundle, drawn) {
  const { rules: R, messages: M } = bundle;
  const S = R.sac;
  const errors = [];
  if (!S) return ['rules.sac manquant'];
  const objects = ['couches', 'lingettes', 'creme_change', 'tapis_langer', 'rechange', 'sac_linge', 'biberons', 'lait', 'repas', 'cuillere',
    'bavoir', 'gouter', 'gourde', 'tetine', 'doudou', 'tenue_dehors', 'poussette', 'porte_bebe', 'lit_parapluie', 'thermometre', 'babyphone', 'toilette', 'gigoteuse'];
  for (const id of objects) {
    if (!M.labels.pack_items?.[id]) errors.push(`objet sans libellé (labels.pack_items) : ${id}`);
    if (!drawn(id)) errors.push(`objet sans dessin : ${id}`);
  }
  for (const g of S.groups) if (!M.labels.pack_groups?.[g]) errors.push(`contenant sans libellé : ${g}`);
  for (const q of ['couches', 'biberon', 'cuillere', 'repas', 'tetine', 'doudou']) if (!M.labels.pack_questions?.[q]) errors.push(`question sans texte : ${q}`);
  const why = ['couches', 'couches_nuits', 'rechange', 'biberons', 'biberons_nuits', 'lait', 'lait_nuits', 'repas', 'repas_nuits', 'gouter', 'tetine',
    'tenue_dehors', 'portage', 'portage_au_lieu', 'gigoteuse', 'par_nuit', 'par_jour', 'lit_parapluie', 'thermometre', 'toilette'];
  for (const id of why) if (!M.messages[`pack.why.${id}`]) errors.push(`message manquant : pack.why.${id}`);
  if (!M.messages['pack.label.gigoteuse']) errors.push('message manquant : pack.label.gigoteuse');
  for (const id of S.valise_relays) if (M.messages[id]?.kind !== 'officiel') errors.push(`repère de la valise non officiel : ${id}`);
  for (const id of Object.keys(M.messages).filter((k) => k.startsWith('pack.'))) {
    if (M.messages[id].kind !== 'pratique') errors.push(`${id} : une suggestion de la liste est pratique`);
  }
  if (S.bottle.every_h.some((h) => !(h > 0))) errors.push('sac.bottle.every_h : intervalle invalide');
  return errors;
}
