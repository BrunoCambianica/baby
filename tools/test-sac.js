// Tests de la liste « Partir » (engine/sac.js) : une sortie loin, une nuit ailleurs, deux enfants, les habitudes notées
// ou pas, sur la prévision enregistrée de Lyon (21 octobre 2026, 16 jours).
import { join } from 'node:path';
import { lintSac, packList, planTrip, tripDays, tripSpan } from '../engine/sac.js';
import { drawable } from '../app/js/illus.js';
import { loadRules, readJSON, ROOT } from './load-rules.js';

const forecast = readJSON(join(ROOT, 'tools', 'fixtures', 'forecast-lyon-2026-10-21.json'));
const bundle = loadRules();
const R = bundle.rules;
const WINDOW = { from: '09:00', to: '18:00' };
const DEST = { nom: 'Annecy', code: '74010', dep: '74', lat: 45.8992, lon: 6.1294 };

let failed = 0;
function test(name, fn) {
  try {
    fn();
    console.log(`✓ ${name}`);
  } catch (e) {
    failed++;
    console.log(`✗ ${name}\n    ${e.message}`);
  }
}
function assert(cond, message) {
  if (!cond) throw new Error(message);
}

const profile = (birth, extra = {}) => ({
  birth, transport: 'poussette', outing_window: WINDOW, outing_duration_h: 1, outing_short: false, outfit_offset: 0, day_style: null,
  car_climate: null, swaps: {}, night_options: {}, room_temp_c: null, day_room_temp_c: null, inventory: {}, wash_days: null, ...extra,
});
const LEO = { id: 'leo', name: 'Léo', profile: profile('2026-05'), care: { biberon: { every_h: 3 }, tetine: true, doudou: true } };
const ZOE = { id: 'zoe', name: 'Zoé', profile: profile('2024-03', { transport: 'a_pied' }), care: { biberon: false, cuillere: true, tetine: false, doudou: true } };
const DAY = { dest: DEST, date: '2026-10-25', start: '11:00', end_date: '2026-10-25', end: '15:00', car: true, modes: ['porte_bebe', 'poussette'], room_c: 19, bed: true };
const plan = (trip, children) => planTrip({ trip, children, forecast, bundle, window: WINDOW, today: '2026-10-21', now: '10:00' });
const find = (list, group, id) => list.groups.find((g) => g.id === group)?.items.find((x) => x.id === id);
const ids = (list, group) => list.groups.find((g) => g.id === group)?.items.map((x) => x.id) ?? [];

test('Règles de la liste : libellés, dessins, messages et repères en ordre', () => {
  const errors = lintSac(bundle, drawable);
  assert(!errors.length, errors.join(' ; '));
});

test('Durée : 4 h le jour même, 30 h avec une nuit (18 h éveillées)', () => {
  const d = tripSpan(DAY, R.sac);
  assert(d.nights === 0 && d.hours === 4 && d.awake === 4, JSON.stringify(d));
  const n = tripSpan({ ...DAY, end_date: '2026-10-26', end: '17:00' }, R.sac);
  assert(n.nights === 1 && n.hours === 30 && n.awake === 18, JSON.stringify(n));
  const days = tripDays({ ...DAY, end_date: '2026-10-26', end: '17:00' }, R.sac, WINDOW);
  assert(days.length === 2 && days[0].from === '11:00' && days[0].to === '18:00' && days[1].from === '09:00' && days[1].to === '17:00', JSON.stringify(days));
});

test('Sortie de 4 h en voiture, poussette et porte-bébé, au biberon (l\'exemple de Bruno)', () => {
  const { list, sky } = plan(DAY, [LEO]);
  const couches = find(list, 'sac', 'couches');
  assert(couches?.qty === 3, `couches : ${couches?.qty}`);
  assert(find(list, 'sac', 'biberons')?.qty === 2, 'deux biberons pour 4 h, un toutes les 3 h');
  assert(find(list, 'sac', 'lait')?.why[1].doses === 3, 'trois doses de lait, dont une de secours');
  assert(find(list, 'sac', 'tetine')?.qty === 2 && find(list, 'sac', 'doudou'), 'tétines et doudou');
  assert(find(list, 'sac', 'bavoir'), 'un bavoir avec les biberons');
  assert(list.questions.map((q) => q.key).join() === 'cuillere', `questions : ${list.questions.map((q) => q.key)}`);
  const gear = ids(list, 'materiel');
  for (const id of ['tenue_dehors', 'poussette', 'porte_bebe']) assert(gear.includes(id), `matériel sans ${id} : ${gear}`);
  assert(gear.indexOf('poussette') < gear.indexOf('porte_bebe'), 'la poussette d\'abord : habillé pour elle');
  assert(!ids(list, 'valise').length, 'pas de valise sans nuit');
  assert(sky && sky.time === '11:00' && Number.isFinite(sky.temp_c), `ciel : ${JSON.stringify(sky)}`);
});

test('Pluie à Annecy : l\'habillage pluie de la poussette et le parapluie du porte-bébé, au matériel', () => {
  const { list, sky } = plan(DAY, [LEO]);
  assert(sky.rain, 'pluie attendue sur la prévision enregistrée du 25 octobre');
  const gear = ids(list, 'materiel');
  assert(gear.includes('habillage_pluie') && gear.includes('parapluie'), `matériel : ${gear}`);
  assert(!ids(list, 'sac').includes('habillage_pluie'), 'la protection de pluie va au matériel, pas dans le sac');
});

test('En voiture : sa tenue du dehors, sans ce qu\'il porte dans le siège', () => {
  const { list, kids } = plan(DAY, [LEO]);
  const out = find(list, 'materiel', 'tenue_dehors');
  const seat = kids[0].days[0].car.car.seat;
  assert(out && out.why[1].items.length && out.why[1].items.every((i) => !seat.includes(i)), JSON.stringify(out?.why));
  const sans = plan({ ...DAY, car: false }, [LEO]).list;
  assert(!find(sans, 'materiel', 'tenue_dehors'), 'sans voiture, il part habillé de la maison');
});

test('Une nuit sur place : la valise, la gigoteuse de la chambre de là-bas, le lit parapluie, le repère officiel', () => {
  const trip = { ...DAY, end_date: '2026-10-26', end: '17:00', bed: false, room_c: 19 };
  const { list } = plan(trip, [LEO]);
  const valise = ids(list, 'valise');
  for (const id of ['gigoteuse', 'lit_parapluie', 'thermometre', 'babyphone', 'toilette']) assert(valise.includes(id), `valise sans ${id} : ${valise}`);
  const gig = find(list, 'valise', 'gigoteuse');
  assert(gig.label[0] === 'pack.label.gigoteuse' && gig.label[1].tog && gig.why[1].room === 19, JSON.stringify(gig));
  assert(find(list, 'sac', 'couches').qty === 9, `couches : ${find(list, 'sac', 'couches').qty} (18 h éveillées, une nuit)`);
  assert(find(list, 'sac', 'biberons').qty === 3 && find(list, 'sac', 'lait').why[0] === 'pack.why.lait_nuits', 'biberons lavés sur place, la boîte de lait');
  assert(list.relays.includes('relay.sleep.basics'), 'repère officiel du couchage');
  const withBed = plan({ ...trip, bed: true }, [LEO]).list;
  assert(!ids(withBed, 'valise').includes('lit_parapluie'), 'un lit là-bas : pas de lit parapluie');
  const warm = plan({ ...trip, room_c: 24 }, [LEO]).list;
  assert(find(warm, 'valise', 'gigoteuse').label[1].tog !== gig.label[1].tog, 'la gigoteuse suit la chambre de là-bas');
});

test('Deux enfants : les quantités s\'additionnent, chacun garde sa part, le commun ne compte qu\'une fois', () => {
  const { list } = plan({ ...DAY, end: '17:00' }, [LEO, { ...ZOE, care: { ...ZOE.care, couches: true } }]);
  const couches = find(list, 'sac', 'couches');
  assert(couches.per.length === 2 && couches.qty === couches.per[0].qty + couches.per[1].qty, JSON.stringify(couches));
  assert(find(list, 'sac', 'lingettes').per.length === 1, 'les lingettes servent aux deux');
  assert(find(list, 'sac', 'doudou').qty === 2, 'un doudou chacun');
  const gouter = find(list, 'sac', 'gouter');
  assert(gouter && gouter.per.map((p) => p.name).join() === 'Zoé', 'le goûter de 16 h pour Zoé seulement');
  assert(find(list, 'sac', 'gourde')?.per[0].name === 'Zoé', 'la gourde pour Zoé');
  assert(find(list, 'sac', 'repas')?.per[0].name === 'Zoé' && find(list, 'sac', 'repas').qty === 1, 'Zoé mange à la cuillère à 12 h');
});

test('Habitudes : sans réponse, une question à la place ; sans couches, rien du change', () => {
  const fresh = plan(DAY, [{ ...LEO, care: {} }]).list;
  assert(fresh.questions.map((q) => q.key).join() === 'biberon,cuillere,tetine,doudou', fresh.questions.map((q) => q.key).join());
  assert(!find(fresh, 'sac', 'biberons') && !find(fresh, 'sac', 'tetine'), 'rien de supposé pour une habitude pas notée');
  assert(find(fresh, 'sac', 'couches'), 'les couches restent avant 18 mois');
  const zoe = plan(DAY, [{ ...ZOE, care: { ...ZOE.care } }]).list;
  assert(zoe.questions.some((q) => q.key === 'couches') && find(zoe, 'sac', 'couches'), 'à 2 ans et demi : la question, et les couches en attendant');
  const clean = plan(DAY, [{ ...ZOE, care: { ...ZOE.care, couches: false } }]).list;
  for (const id of ['couches', 'lingettes', 'tapis_langer']) assert(!find(clean, 'sac', id), `${id} sans couches`);
});

test('Hors de la prévision : la liste sans ce que demande le temps, et sans ciel', () => {
  const far = { ...DAY, date: '2026-11-20', end_date: '2026-11-20' };
  const { list, sky } = plan(far, [LEO]);
  assert(sky === null, 'pas de ciel sans prévision');
  assert(find(list, 'sac', 'couches') && find(list, 'materiel', 'poussette'), 'la liste reste');
  assert(!find(list, 'materiel', 'habillage_pluie'), 'rien de la météo');
});

test('Liste vide de questions quand tout est noté, et sans doublon de clé', () => {
  const { list } = plan(DAY, [LEO, ZOE]);
  const keys = list.groups.flatMap((g) => g.items.map((x) => x.key));
  assert(new Set(keys).size === keys.length, 'clés en double');
  assert(packList(DAY, [], R).groups.length === 0, 'aucun enfant : rien');
});

if (failed) {
  console.log(`\n${failed} test(s) en échec`);
  process.exit(1);
}
console.log('\nListe « Partir » : tous les tests passent');
