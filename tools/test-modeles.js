// Modèles cités sous « Comment la choisir » (rules/v0/modeles.json) : fiche complète pour chaque modèle (fabricant,
// norme citée avec sa page, rappels, date de vérification), TOG de la liste de l'app, aucune marque écartée, et au moins
// un modèle pour chaque gigoteuse et chaque taille qui en ont dans la sélection de l'app.
// Usage : node tools/test-modeles.js (lancé par npm test).
import { join } from 'node:path';
import { loadRules, readJSON, RULES_DIR } from './load-rules.js';

const { rules } = loadRules();
const book = readJSON(join(RULES_DIR, 'modeles.json'));
const P = rules.purchases;
const isDay = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s ?? '');
const days = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / 86400000);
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

test('Chaque modèle a sa fiche : fabricant, page, norme citée avec sa page, rappels, vérification lue et datée', () => {
  assert(isDay(book.checked) && book.max_age_days > 0 && book.policy, 'en-tête incomplet');
  const ids = new Set();
  for (const m of book.sleepbags) {
    assert(!ids.has(m.id), `${m.id} en double`);
    ids.add(m.id);
    for (const field of ['brand', 'name', 'sizes', 'maker', 'norm', 'recalls']) assert(m[field], `${m.id} : ${field} manquant`);
    for (const field of ['url', 'norm_url']) assert(/^https:\/\//.test(m[field] ?? ''), `${m.id} : ${field} sans https`);
    assert(/16781/.test(m.norm), `${m.id} : la norme EN 16781 n'est pas citée`);
    assert(m.verification === 'lu', `${m.id} : page non lue (${m.verification})`);
    assert(isDay(m.verified) && m.verified <= book.checked && days(m.verified, book.checked) <= book.max_age_days,
      `${m.id} : vérifié le ${m.verified}, à relire`);
    const [a, b] = m.ages_m ?? [];
    assert(Number.isInteger(a) && Number.isInteger(b) && a >= 0 && a < b && b <= 36, `${m.id} : âges ${m.ages_m}`);
  }
});

test('Les TOG sont écrits comme dans l\'app, et chaque modèle en a au moins un de sa liste', () => {
  for (const m of book.sleepbags) {
    assert(m.togs.length && m.togs.every((t) => /^\d+(,\d+)?$/.test(t)), `${m.id} : TOG ${m.togs}`);
    assert(m.togs.some((t) => P.sleepbags.togs.includes(t)), `${m.id} : aucun TOG de la liste de l'app`);
  }
});

test('Aucune marque écartée n\'est citée, et chaque écart dit pourquoi', () => {
  const cited = new Set(book.sleepbags.map((m) => m.brand.toLowerCase()));
  for (const x of book.excluded) {
    assert(x.reason && isDay(x.checked), `${x.brand} : écart sans raison ou sans date`);
    assert(!cited.has(x.brand.toLowerCase()), `${x.brand} est écartée mais citée`);
  }
});

test('Chaque gigoteuse à prévoir a au moins un modèle, dans chaque taille', () => {
  const system = P.size_systems.gigoteuse;
  const gaps = [];
  for (const cat of P.categories.filter((c) => c.togs)) {
    system.forEach((size, i) => {
      const from = i > 0 ? system[i - 1].max_age_m : 0;
      const n = book.sleepbags.filter((m) => m.togs.some((t) => cat.togs.includes(t)) && m.ages_m[0] <= from && m.ages_m[1] >= size.max_age_m).length;
      if (!n) gaps.push(`${cat.id} ${size.code}`);
    });
  }
  assert(!gaps.length, `sans modèle : ${gaps.join(', ')}`);
});

console.log(failed ? `\n${failed} test(s) des modèles en échec` : '\nModèles cités : tous les tests OK');
process.exit(failed ? 1 : 0);
